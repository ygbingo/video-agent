import type { CharacterProfile, ComposedOutput, DramaProject, Episode, ShotItem } from "./types";
import { hasVideo, pendingId } from "./assets";

// Archive only the asset and its provenance. Edited script, cast and shot text stay in place.
const characterKeys = [
  "imageUrl", "localImagePath", "remoteImageUrl", "imageSource", "imageCreatedAt",
] as const;
const sceneKeys = [
  "sceneImageUrl", "localSceneImagePath", "remoteSceneImageUrl", "sceneImageSource", "sceneImageCreatedAt",
] as const;
const videoKeys = [
  "videoUrl", "localVideoPath", "remoteVideoUrl", "lastFrameUrl", "videoTaskId", "videoInput",
  "completionTokens", "ttsAudioPath", "updatedAt", "videoWarning",
] as const;

export type CharacterVersion = Pick<CharacterProfile, (typeof characterKeys)[number]>;
export type SceneVersion = Pick<Episode, (typeof sceneKeys)[number]>;
export type VideoVersion = Pick<ShotItem, (typeof videoKeys)[number]>;

export interface VersionTarget {
  kind: "character" | "scene" | "video" | "compose";
  characterId?: string;
  episodeId?: string;
  shotId?: string;
  index: number;
}

function snapshot<T, K extends keyof T>(item: T, keys: readonly K[]): Pick<T, K> {
  // Explicit undefined also clears metadata absent in legacy versions, e.g. task ID or usage.
  return Object.fromEntries(keys.map((key) => [key, item[key]])) as Pick<T, K>;
}

function archive<T>(
  versions: T[] = [],
  current: T | undefined,
  next: T,
  pathOf: (asset: T) => string | undefined
): T[] {
  const path = pathOf(next);
  if (!path) throw new Error("所选版本缺少素材地址");
  const remaining = versions.filter((asset) => pathOf(asset) !== path);
  return current && pathOf(current) && pathOf(current) !== path
    ? [current, ...remaining]
    : remaining;
}

const videoPath = (v: VideoVersion) => v.localVideoPath || v.videoUrl || v.remoteVideoUrl;

function usesTail(shot: ShotItem) {
  return shot.videoInput
    ? shot.videoInput.mode === "first_frame"
    : shot.continuityMode === "continue_prev_frame";
}

function refreshComposition(episode: Episode, changed = false) {
  const film = episode.composed;
  if (!film) return;
  const recorded = film.shotPaths;
  if (!recorded) {
    if (changed) film.stale = true;
    return;
  }
  const current = episode.shots.filter(hasVideo).sort((a, b) => a.shotNumber - b.shotNumber);
  film.stale = current.length !== recorded.length ||
    current.some((shot, i) => shot.localVideoPath !== recorded[i]);
}

function refreshTail(episode: Episode, shot: ShotItem, changed = false) {
  if (!usesTail(shot) || !videoPath(shot)) return;
  const original = shot.videoInput?.previousVideoPath;
  if (!original) {
    if (changed) shot.videoWarning = "上一镜已更换，原接力来源未知，请核对衔接。";
    return;
  }
  const prev = episode.shots.find((s) => s.shotNumber === shot.shotNumber - 1);
  shot.videoWarning = prev?.localVideoPath === original && prev.videoAvailable !== false
    ? undefined
    : "本镜使用的上一镜尾帧来源已更换或缺失，请核对衔接。";
}

/** Only compare known inputs. Missing records on legacy assets do not prove a match. */
export function refreshDependencies(project: DramaProject) {
  for (const ep of project.episodes) {
    refreshComposition(ep);
    for (const shot of ep.shots) {
      refreshTail(ep, shot);
      const paths = shot.videoInput?.referencePaths;
      if (shot.videoInput?.mode !== "reference" || !paths?.length) continue;
      const current = project.characters
        .filter((c) => shot.characterIds?.includes(c.id) && c.imageAvailable !== false)
        .map((c) => c.localImagePath);
      if (ep.sceneImageAvailable !== false) current.push(ep.localSceneImagePath);
      if (paths.some((path) => !current.includes(path))) {
        shot.videoWarning = "本镜使用的参考图已更换或缺失，原视频仍保留。";
      } else if ((shot.videoInput.references?.length || 0) <= paths.length) {
        // Matching only the local subset cannot clear a warning for a remote reference.
        shot.videoWarning = undefined;
      }
    }
  }
}

function warnUnknownReference(shot: ShotItem) {
  if (videoPath(shot) && (!shot.videoInput || shot.videoInput.mode === "reference")) {
    shot.videoWarning = "定妆已更新，原视频保持不变，请核对画面。";
  }
}

export function applyCharacterVersion(
  project: DramaProject,
  character: CharacterProfile,
  next: CharacterVersion
) {
  character.imageVersions = archive(
    character.imageVersions, snapshot(character, characterKeys), next,
    (v) => v.localImagePath || v.imageUrl || v.remoteImageUrl
  );
  Object.assign(character, snapshot(next, characterKeys));
  character.imageAvailable = undefined;
  character.mockPreview = undefined;
  character.imageRemoteOnly = undefined;
  character.imageStatus = "completed";
  character.imageError = undefined;
  for (const ep of project.episodes) {
    for (const shot of ep.shots) {
      if (shot.characterIds?.includes(character.id)) warnUnknownReference(shot);
    }
  }
  refreshDependencies(project);
}

export function applySceneVersion(episode: Episode, next: SceneVersion) {
  episode.sceneImageVersions = archive(
    episode.sceneImageVersions, snapshot(episode, sceneKeys), next,
    (v) => v.localSceneImagePath || v.sceneImageUrl || v.remoteSceneImageUrl
  );
  Object.assign(episode, snapshot(next, sceneKeys));
  episode.sceneImageAvailable = undefined;
  episode.mockScenePreview = undefined;
  episode.sceneRemoteOnly = undefined;
  episode.sceneImageStatus = "completed";
  episode.sceneImageError = undefined;
  episode.shots.forEach(warnUnknownReference);
}

export function applyVideoVersion(episode: Episode, shot: ShotItem, next: VideoVersion) {
  shot.videoVersions = archive(shot.videoVersions, snapshot(shot, videoKeys), next, videoPath);
  Object.assign(shot, snapshot(next, videoKeys));
  shot.videoAvailable = undefined;
  shot.videoStatus = "completed";
  shot.videoError = undefined;
  shot.pendingTaskId = undefined;
  shot.pendingInput = undefined;
  refreshTail(episode, shot);
  const following = episode.shots.find((s) => s.shotNumber === shot.shotNumber + 1);
  if (following) refreshTail(episode, following, true);
  refreshComposition(episode, true);
}

export function applyComposedVersion(episode: Episode, next: ComposedOutput) {
  const previous = episode.composed;
  episode.composedVersions = archive(
    episode.composedVersions,
    previous && { ...previous, status: "completed", error: undefined, videoAvailable: undefined },
    next,
    (v) => v.localVideoPath || v.videoUrl
  );
  episode.composed = { ...next, status: "completed", error: undefined, videoAvailable: undefined };
  refreshComposition(episode);
}

function versionAt<T>(versions: T[] | undefined, index: number): T {
  if (!Number.isInteger(index) || index < 0 || !versions?.[index]) {
    throw new Error("未找到指定版本，请刷新项目");
  }
  return versions[index];
}

export function selectVersion(project: DramaProject, target: VersionTarget) {
  const { kind, index } = target;
  if (kind === "character") {
    const character = project.characters.find((c) => c.id === target.characterId);
    if (!character) throw new Error("未找到指定角色");
    applyCharacterVersion(project, character, versionAt(character.imageVersions, index));
    return;
  }
  const ep = project.episodes.find((e) => e.id === target.episodeId);
  if (!ep) throw new Error("未找到指定分集");
  if (kind === "scene") {
    applySceneVersion(ep, versionAt(ep.sceneImageVersions, index));
  } else if (kind === "video") {
    const shot = ep.shots.find((s) => s.id === target.shotId);
    if (!shot) throw new Error("未找到指定镜头");
    // A manual selection changes the playable clip, not a pending provider job.
    const task = pendingId(shot);
    const input = shot.pendingInput;
    applyVideoVersion(ep, shot, versionAt(shot.videoVersions, index));
    if (task) {
      shot.pendingTaskId = task;
      shot.pendingInput = input;
    }
  } else if (kind === "compose") {
    applyComposedVersion(ep, versionAt(ep.composedVersions, index));
    refreshComposition(ep, true);
  } else {
    throw new Error("未知素材类型");
  }
  refreshDependencies(project);
}

const stillImpact = "保留旧图。已有视频和成片不会随定妆更新，如需应用新图，请重绘相关镜头并重新合成。";

export function characterImpact(project: DramaProject, characterId?: string): string {
  const count = project.episodes.flatMap((ep) => ep.shots).filter((s) =>
    videoPath(s) && s.characterIds?.some((id) => !characterId || id === characterId)
  ).length;
  return count ? `涉及 ${count} 个已有出镜片段。${stillImpact}` : "新图可供后续镜头参考，已有定妆将保留。";
}

export function sceneImpact(episode: Episode): string {
  return episode.shots.some(videoPath) ? stillImpact : "新图可供本集后续镜头参考，已有场景图将保留。";
}

export function videoImpact(episode: Episode, shotId?: string): string {
  const shot = episode.shots.find((s) => s.id === shotId);
  const next = shot && episode.shots.find((s) => s.shotNumber === shot.shotNumber + 1);
  const relay = next && usesTail(next)
    ? `#${next.shotNumber} 可能依赖原尾帧，请核对衔接，必要时单独重绘。`
    : "";
  return [
    "保留旧片段。",
    shot ? "其他镜头不会自动重绘。" : "请核对后续镜头的尾帧衔接。",
    relay,
    episode.composed?.videoUrl || episode.composed?.localVideoPath
      ? "现有成片保留，需重新合成才能使用新片段。"
      : "下次合成使用当前选中的片段。",
  ].join("");
}
