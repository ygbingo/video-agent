import { NextResponse } from "next/server";
import { z } from "zod";
import {
  runAutoPipeline,
  runCharacterImageStage,
  runComposeStage,
  runEpisodesStage,
  runOptimizePromptsStage,
  runSceneImageStage,
  runScriptStage,
  runShotVideoStage,
  runStoryboardStage,
} from "@/lib/orchestrator";
import { getProject } from "@/lib/storage";

export const maxDuration = 300;

const runSchema = z.object({
  action: z.enum([
    "script",
    "characters",
    "episodes",
    "scene",
    "storyboard",
    "optimize_prompts",
    "videos",
    "compose",
    "auto",
  ]),
  characterId: z.string().optional(),
  episodeId: z.string().optional(),
  shotId: z.string().optional(),
  forceRegenerate: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = runSchema.parse(body);

    let project;
    switch (parsed.action) {
      case "script":
        project = await runScriptStage(id);
        break;
      case "characters":
        project = await runCharacterImageStage(id, parsed.characterId);
        break;
      case "episodes":
        project = await runEpisodesStage(id);
        break;
      case "scene":
        project = await runSceneImageStage(id, parsed.episodeId);
        break;
      case "storyboard":
        project = await runStoryboardStage(id, parsed.episodeId);
        break;
      case "optimize_prompts":
        project = await runOptimizePromptsStage(
          id,
          parsed.episodeId,
          parsed.shotId
        );
        break;
      case "videos":
        project = await runShotVideoStage(
          id,
          parsed.episodeId || "",
          parsed.shotId,
          Boolean(parsed.forceRegenerate)
        );
        break;
      case "compose":
        project = await runComposeStage(id, parsed.episodeId);
        break;
      case "auto":
        project = await runAutoPipeline(id, parsed.episodeId);
        break;
    }

    return NextResponse.json({ project });
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? err.errors[0]?.message || "请求参数错误"
        : err instanceof Error
          ? err.message
          : "执行 Agent 阶段失败";
    const latestProject = await getProject(id).catch(() => null);
    return NextResponse.json(
      { error: message, project: latestProject },
      { status: 500 }
    );
  }
}
