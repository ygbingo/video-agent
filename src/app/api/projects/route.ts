import { NextResponse } from "next/server";
import { z } from "zod";
import { createProject, listProjects } from "@/lib/storage";

const createProjectSchema = z.object({
  title: z.string().max(60).optional(),
  premise: z.string().min(4, "请至少输入 4 个字的剧情创意或梗概").max(2000),
  genre: z.string().default("都市逆袭"),
  visualStyle: z.string().default("电影写实光影"),
  aspectRatio: z.enum(["9:16", "16:9"]).default("9:16"),
  episodeCount: z.number().int().min(1).max(10).default(3),
  shotsPerEpisode: z.number().int().min(2).max(12).default(4),
});

export async function GET() {
  const projects = await listProjects();
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createProjectSchema.parse(body);
    const project = await createProject(parsed);
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? err.errors[0]?.message || "参数校验失败"
        : err instanceof Error
          ? err.message
          : "创建项目失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
