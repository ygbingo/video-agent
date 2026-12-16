import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { getProjectDir } from "@/lib/storage";

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".srt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
};

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; assetPath: string[] }> }
) {
  const { projectId, assetPath } = await context.params;
  const projectRoot = path.resolve(getProjectDir(projectId));
  const targetPath = path.resolve(projectRoot, ...assetPath);

  if (!targetPath.startsWith(projectRoot + path.sep)) {
    return NextResponse.json({ error: "非法路径" }, { status: 403 });
  }

  let stat: fs.Stats;
  try {
    stat = await fsp.stat(targetPath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: "资源不存在" }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ error: "资源不存在" }, { status: 404 });
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";
  const range = request.headers.get("range");
  const isDownload = new URL(request.url).searchParams.get("download") === "1";

  const extraHeaders: Record<string, string> = {
    "Cache-Control": "no-store",
    "Accept-Ranges": "bytes",
  };
  if (isDownload) {
    extraHeaders["Content-Disposition"] = `attachment; filename="${path.basename(
      targetPath
    )}"`;
  }

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start >= stat.size) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${stat.size}` },
        });
      }
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(targetPath, { start, end });
      const webStream = new ReadableStream({
        start(controller) {
          stream.on("data", (chunk) => controller.enqueue(chunk));
          stream.on("end", () => controller.close());
          stream.on("error", (err) => controller.error(err));
        },
        cancel() {
          stream.destroy();
        },
      });

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          ...extraHeaders,
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Content-Length": String(chunkSize),
        },
      });
    }
  }

  const fileBuffer = await fsp.readFile(targetPath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      ...extraHeaders,
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
    },
  });
}
