import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { getProjectAssetDir } from "../storage";
import { resolveFfmpegBin } from "../ffmpeg-bin";
import type { DramaProject, ProviderSettings, ShotItem } from "../types";

const execFileAsync = promisify(execFile);

/**
 * Generates an optional narration / dialogue TTS audio track for a shot.
 * Returns the relative path under data/projects/<projectId>/ or undefined when skipped.
 */
export async function generateShotTtsAudio(
  project: DramaProject,
  shot: ShotItem,
  settings: ProviderSettings
): Promise<string | undefined> {
  if (settings.ttsProvider === "none") return undefined;
  const text = shot.dialogue?.trim();
  if (!text) return undefined;

  const dir = getProjectAssetDir(project.id, "audio");
  await fs.mkdir(dir, { recursive: true });
  const baseName = `tts_${randomUUID()}`;

  if (settings.ttsProvider === "openai") {
    if (!settings.openaiApiKey?.trim()) {
      throw new Error("启用了 OpenAI TTS 配音，但未配置 OPENAI_API_KEY。");
    }
    const baseUrl = settings.openaiBaseUrl.replace(/\/+$/, "");
    const res = await fetch(`${baseUrl}/audio/speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.openaiApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: settings.openaiTtsModel || "tts-1",
        voice: settings.openaiTtsVoice || "alloy",
        input: text,
        response_format: "mp3",
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`TTS 配音 API 失败 (${res.status}): ${errText.slice(0, 200)}`);
    }

    const fileName = `${baseName}.mp3`;
    const absPath = path.join(dir, fileName);
    await fs.writeFile(absPath, Buffer.from(await res.arrayBuffer()), { flag: "wx" });
    return `assets/audio/${fileName}`;
  }

  // Mock TTS: on macOS attempt native `say` to generate real Chinese voiceover, fallback silently if unavailable
  if (settings.ttsProvider === "mock" && process.platform === "darwin") {
    const aiffPath = path.join(dir, `${baseName}.aiff`);
    const mp3Name = `${baseName}.m4a`;
    const mp3Path = path.join(dir, mp3Name);
    try {
      await execFileAsync("say", ["-v", "Tingting", "-o", aiffPath, text], {
        timeout: 15000,
      });
      const ffmpegBin = resolveFfmpegBin();
      await execFileAsync(
        ffmpegBin,
        ["-y", "-i", aiffPath, "-c:a", "aac", "-b:a", "128k", mp3Path],
        { timeout: 15000 }
      );
      await fs.rm(aiffPath, { force: true });
      return `assets/audio/${mp3Name}`;
    } catch {
      await fs.rm(aiffPath, { force: true }).catch(() => {});
      return undefined;
    }
  }

  return undefined;
}
