import { maxReferenceImages } from "./seedance";
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  ProviderSettings,
  ShotItem,
} from "./types";

export function visualDirection(project: DramaProject) {
  const style = project.visualStyle?.trim();
  const bible = project.script?.visualBible?.trim();
  return [style && !bible?.includes(style) ? style : "", bible].filter(Boolean).join("；");
}

export function characterLook(character: CharacterProfile) {
  const details = [character.ageAndIdentity, character.appearancePrompt, character.costumeNotes].filter(Boolean);
  return `${character.name}（${details.join("；") || character.role}）`;
}

/** Follow the shot's casting order, never the order on the project roster. */
export function castForShot(project: DramaProject, shot: ShotItem) {
  return [...new Set(shot.characterIds || [])]
    .map((id) => project.characters.find((c) => c.id === id))
    .filter((c): c is CharacterProfile => Boolean(c));
}

// Allow ten minutes for an Ark task to start reading a signed TOS URL.
export function isUsableRemoteImage(url?: string): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol) || /\.svg$/i.test(parsed.pathname)) return false;
    const date = parsed.searchParams.get("X-Tos-Date");
    const expires = parsed.searchParams.get("X-Tos-Expires");
    if (!date && !expires) return true;
    const match = date?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (!match || !expires) return false;
    const [, year, month, day, hour, minute, second] = match.map(Number);
    const issued = Date.UTC(year, month - 1, day, hour, minute, second);
    return Date.now() < issued + (Number(expires) - 600) * 1000;
  } catch {
    return false;
  }
}

export interface ReferenceImage {
  label: string;
  localPath?: string;
  remoteUrl?: string;
}

// Preview and submission must agree about exclusive first-frame vs image inputs.
export function planShotReferences(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
) {
  const warnings: string[] = [];
  const images: ReferenceImage[] = [];
  const cast = castForShot(project, shot);
  const ids = new Set(shot.characterIds || []);
  const limit = maxReferenceImages(settings.arkVideoModel);
  if (!ids.size) warnings.push("未选择出镜角色，不会附带人物定妆。");
  if (cast.length < ids.size) warnings.push("部分出镜角色档案已缺失，请重新选择。");
  if (settings.videoProvider === "mock") {
    warnings.push("本地演示仅渲染预览，不使用参考图或上一镜尾帧。");
    return { images, warnings, canRelay: false, previous: undefined };
  }

  const prev = episode.shots.find((s) => s.shotNumber === shot.shotNumber - 1);
  const wantsRelay = settings.enableFrameContinuity && shot.continuityMode === "continue_prev_frame";
  const canRelay = Boolean(
    wantsRelay && prev && prev.continuityMode !== "continue_prev_frame" &&
    !/特写/.test(prev.shotSize) && [...ids].every((id) => prev.characterIds?.includes(id))
  );
  const prevStale = Boolean(canRelay && prev?.videoWarning);
  const previous = canRelay && prev?.videoStatus === "completed" &&
    prev.videoInput?.mode !== "mock" && !prev.videoTaskId?.startsWith("mock_task_") &&
    !prevStale &&
    (isUsableRemoteImage(prev.lastFrameUrl) || (prev.localVideoPath && prev.videoAvailable !== false))
    ? prev : undefined;
  if (previous) {
    warnings.push("首帧接力只传上一镜尾帧，人物与场景通过文字提示，不另传参考图。");
    return { images, warnings, canRelay, previous };
  }
  if (wantsRelay) {
    warnings.push(
      prevStale
        ? "上一镜所依赖的参考或衔接已变更，本镜改用当前参考图独立输入。"
        : canRelay
          ? "上一镜尾帧暂不可用，若生成时可接力则只传尾帧。"
          : "前镜缺失、引入新角色、前镜特写或连续接力，本镜改用独立输入。"
    );
  }

  function addImage(image: ReferenceImage, available?: boolean) {
    const { label, localPath, remoteUrl } = image;
    if (available === false || (!/\.(png|jpe?g|webp)$/i.test(localPath || "") && !isUsableRemoteImage(remoteUrl))) {
      warnings.push(`${label}缺失、失效或格式不支持，仅使用文字描述。`);
    } else if (images.length >= limit) {
      warnings.push(`当前模型每镜最多附 ${limit} 张参考图，未附${label}。`);
    } else {
      images.push(image);
    }
  }
  if (settings.useCharacterReference) {
    for (const c of cast) {
      addImage({
        label: `角色「${c.name}」定妆照`,
        localPath: c.localImagePath,
        remoteUrl: c.remoteImageUrl,
      }, c.imageAvailable);
    }
  } else if (cast.length) {
    warnings.push("已关闭人物参考图，角色仅使用文字描述。");
  }
  if (settings.useSceneAnchor) {
    addImage({
      label: `主场景「${episode.primaryLocation || episode.title}」空镜`,
      localPath: episode.localSceneImagePath,
      remoteUrl: episode.remoteSceneImageUrl,
    }, episode.sceneImageAvailable);
  }
  return { images, warnings, canRelay, previous };
}

export function referenceWarnings(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
) {
  return planShotReferences(project, episode, shot, settings).warnings;
}
