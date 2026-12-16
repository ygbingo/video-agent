import fs from "fs";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const FFMPEG_CANDIDATES = [
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
];

const FFPROBE_CANDIDATES = [
  "/opt/homebrew/bin/ffprobe",
  "/usr/local/bin/ffprobe",
  "/usr/bin/ffprobe",
];

let cachedFilters: Set<string> | null = null;

export function resolveFfmpegBin(): string {
  if (process.env.FFMPEG_PATH?.trim()) {
    return process.env.FFMPEG_PATH.trim();
  }
  for (const candidate of FFMPEG_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return "ffmpeg";
}

export function resolveFfprobeBin(): string {
  if (process.env.FFPROBE_PATH?.trim()) {
    return process.env.FFPROBE_PATH.trim();
  }
  for (const candidate of FFPROBE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return "ffprobe";
}

export async function hasFfmpegFilter(filterName: string): Promise<boolean> {
  if (!cachedFilters) {
    cachedFilters = new Set<string>();
    try {
      const { stdout } = await execFileAsync(resolveFfmpegBin(), ["-filters"], {
        timeout: 5000,
      });
      for (const line of stdout.split("\n")) {
        const match = /^\s*[T.S.C]{3}\s+([a-zA-Z0-9_]+)\s+/.exec(line);
        if (match) cachedFilters.add(match[1]);
      }
    } catch {
      // keep empty set
    }
  }
  return cachedFilters.has(filterName);
}
