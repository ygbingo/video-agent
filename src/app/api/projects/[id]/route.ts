import { NextResponse } from "next/server";
import {
  appendLog,
  deleteProject,
  getProject,
  saveProject,
} from "@/lib/storage";
import type { DramaProject } from "@/lib/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  }
  return NextResponse.json({ project });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProject(id);
    if (!project) {
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });
    }

    const patch = (await request.json()) as Partial<DramaProject> & {
      logMessage?: string;
    };

    if (typeof patch.title === "string") project.title = patch.title;
    if (typeof patch.premise === "string") project.premise = patch.premise;
    if (typeof patch.genre === "string") project.genre = patch.genre;
    if (typeof patch.visualStyle === "string")
      project.visualStyle = patch.visualStyle;
    if (patch.aspectRatio) project.aspectRatio = patch.aspectRatio;
    if (typeof patch.episodeCount === "number")
      project.episodeCount = patch.episodeCount;
    if (typeof patch.shotsPerEpisode === "number")
      project.shotsPerEpisode = patch.shotsPerEpisode;
    if (patch.currentStage) project.currentStage = patch.currentStage;
    if (patch.activeEpisodeId !== undefined)
      project.activeEpisodeId = patch.activeEpisodeId;
    if (patch.script !== undefined) project.script = patch.script;
    if (Array.isArray(patch.characters)) project.characters = patch.characters;
    if (Array.isArray(patch.episodes)) project.episodes = patch.episodes;

    if (patch.logMessage) {
      appendLog(project, project.currentStage, "info", patch.logMessage);
    }

    const saved = await saveProject(project);
    return NextResponse.json({ project: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存修改失败" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = await deleteProject(id);
  return NextResponse.json({ deleted: ok });
}
