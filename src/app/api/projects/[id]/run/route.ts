import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { actions, buildEstimate } from "@/lib/estimate";
import { inspectMedia } from "@/lib/media";
import { executeRun } from "@/lib/orchestrator";
import { mutateProject } from "@/lib/project-mutation";
import { getProject, loadSettings } from "@/lib/storage";

export const maxDuration = 300;

const runSchema = z.object({
  action: z.enum(actions),
  characterId: z.string().min(1).optional(),
  episodeId: z.string().min(1).optional(),
  shotId: z.string().min(1).optional(),
  forceRegenerate: z.boolean().optional(),
  preview: z.boolean().optional(),
  confirmation: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return mutateProject(id, async () => {
    let running = false;
    try {
      const { preview, confirmation, ...req } = runSchema.parse(await request.json());
      const project = await getProject(id);
      if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
      const settings = await loadSettings();
      const estimate = buildEstimate(project, settings, req);
      // Bind consent to the exact inputs, asset availability, settings and price
      // schedule. Never return the server settings or signed source URLs in a quote.
      const fingerprint = createHash("sha256")
        .update(JSON.stringify([project, settings, req, estimate])).digest("hex");
      if (preview) return NextResponse.json({ estimate, confirmation: fingerprint });
      if (!confirmation || confirmation !== fingerprint) {
        return NextResponse.json(
          { error: "请先查看费用并确认。项目、素材或设置变更后须重新估算。" },
          { status: confirmation ? 409 : 428 }
        );
      }
      running = true;
      await executeRun(project, settings, req);
      await inspectMedia(project);
      return NextResponse.json({ project, continueAuto: estimate.staged });
    } catch (err) {
      const error = err instanceof z.ZodError ? "请求参数错误"
        : err instanceof Error ? err.message : "执行失败";
      const project = running ? await getProject(id).catch(() => null) : undefined;
      return NextResponse.json({ error, project }, { status: running ? 500 : 400 });
    }
  });
}
