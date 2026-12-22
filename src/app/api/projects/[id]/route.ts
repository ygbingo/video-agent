import { NextResponse } from "next/server";
import { appendLog, deleteProject, getProject, saveProject } from "@/lib/storage";
import { mutateProject } from "@/lib/project-mutation";
import { inspectMedia } from "@/lib/media";
import { hasCut, hasVideo } from "@/lib/assets";
import { restoreProject, snapshotProject } from "@/lib/revisions";
import { selectVersion, type VersionTarget } from "@/lib/versions";
import type { DramaProject } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  }
  return NextResponse.json({ project });
}

type ProjectPatch = Partial<DramaProject> & {
  logMessage?: string;
  expectedUpdatedAt?: string;
  selectVersion?: VersionTarget;
  restoreRevision?: string;
};

async function applyEdits(project: DramaProject, patch: ProjectPatch) {
  const { characters, episodes } = patch;
  const removedCharacter = Array.isArray(characters) && project.characters.some((c) =>
    !characters.some((next) => next.id === c.id));
  const removedShot = Array.isArray(episodes) && project.episodes.some((ep) => {
    const next = episodes.find((e) => e.id === ep.id);
    return !next || ep.shots.some((s) => !next.shots.some((v) => v.id === s.id));
  });
  if (removedCharacter || removedShot) {
    await snapshotProject(project, "移除角色或镜头前");
  }
  if (typeof patch.title === "string") project.title = patch.title;
  if (typeof patch.premise === "string") project.premise = patch.premise;
  if (typeof patch.genre === "string") project.genre = patch.genre;
  if (typeof patch.visualStyle === "string") project.visualStyle = patch.visualStyle;
  if (patch.aspectRatio) project.aspectRatio = patch.aspectRatio;
  if (typeof patch.episodeCount === "number") project.episodeCount = patch.episodeCount;
  if (typeof patch.shotsPerEpisode === "number") project.shotsPerEpisode = patch.shotsPerEpisode;
  if (patch.currentStage) project.currentStage = patch.currentStage;
  if (patch.activeEpisodeId !== undefined) project.activeEpisodeId = patch.activeEpisodeId;
  if (patch.script !== undefined) project.script = patch.script;
  if (Array.isArray(patch.characters)) project.characters = patch.characters;
  if (Array.isArray(patch.episodes)) project.episodes = patch.episodes;
  if (patch.logMessage) appendLog(project, project.currentStage, "info", patch.logMessage);
}

function selectionAvailable(p: DramaProject, target: VersionTarget) {
  if (target.kind === "character") {
    const ch = p.characters.find((c) => c.id === target.characterId);
    return ch?.imageAvailable || ch?.mockPreview;
  }
  const ep = p.episodes.find((e) => e.id === target.episodeId);
  if (target.kind === "scene") return ep?.sceneImageAvailable || ep?.mockScenePreview;
  if (target.kind === "compose") return hasCut(ep?.composed);
  return ep?.shots.some((shot) => shot.id === target.shotId && hasVideo(shot));
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  return mutateProject(id, async () => {
    try {
      let project = await getProject(id);
      if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
      const patch = await request.json() as ProjectPatch;
      if ((patch.expectedUpdatedAt || patch.selectVersion || patch.restoreRevision) &&
          patch.expectedUpdatedAt !== project.updatedAt) {
        return NextResponse.json({ error: "项目已更新，请刷新后再操作" }, { status: 409 });
      }
      if (patch.selectVersion) {
        selectVersion(project, patch.selectVersion);
        appendLog(project, "system", "info", "已切换素材版本，未调用模型");
      } else if (patch.restoreRevision) {
        project = await restoreProject(project, patch.restoreRevision);
        appendLog(project, "system", "info", "已恢复项目快照，恢复前的状态已保留");
      } else {
        await applyEdits(project, patch);
      }
      await inspectMedia(project);
      if (patch.selectVersion && !selectionAvailable(project, patch.selectVersion)) {
        throw new Error("所选历史文件缺失或已失效，已保留当前版本");
      }
      await saveProject(project);
      return NextResponse.json({ project });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "保存修改失败" },
        { status: 400 }
      );
    }
  });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  return mutateProject(id, async () => NextResponse.json({ deleted: await deleteProject(id) }));
}
