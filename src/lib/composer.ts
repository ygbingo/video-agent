import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { buildAssetApiUrl, getProjectAssetDir, getProjectDir } from "./storage";
import { hasFfmpegFilter, resolveFfmpegBin, resolveFfprobeBin } from "./ffmpeg-bin";
import { generateShotTtsAudio } from "./providers/tts";
import { burnSubtitlesViaPngOverlay } from "./subtitle-burner";
import { hasVideo } from "./assets";
import type {
  ComposedOutput,
  DramaProject,
  Episode,
  ProviderSettings,
  ShotItem,
} from "./types";

const execFileAsync = promisify(execFile);

interface ProbeInfo {
  duration: number;
  hasAudio: boolean;
}

async function probeVideo(absPath: string): Promise<ProbeInfo> {
  const ffprobeBin = resolveFfprobeBin();
  const { stdout } = await execFileAsync(ffprobeBin, [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=codec_type",
    "-of",
    "json",
    absPath,
  ]);
  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string }>;
  };
  const duration = Math.max(Number(parsed.format?.duration) || 4, 0.5);
  const hasAudio = Boolean(
    parsed.streams?.some((s) => s.codec_type === "audio")
  );
  return { duration, hasAudio };
}

function formatSrtTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0"
  )}:${String(seconds).padStart(2, "0")},${String(Math.min(ms, 999)).padStart(
    3,
    "0"
  )}`;
}

interface SpeechWindow {
  startOffset: number;
  endOffset: number;
}

/**
 * Analyzes voice-band audio (250Hz–3000Hz) via FFmpeg silencedetect to find when
 * spoken dialogue actually starts & ends inside a shot, avoiding premature subtitles
 * during opening physical action / SFX.
 */
async function detectSpeechWindow(
  absPath: string,
  clipDuration: number
): Promise<SpeechWindow> {
  const fallback: SpeechWindow = {
    startOffset: 0.15,
    endOffset: Math.max(0.8, clipDuration - 0.12),
  };

  try {
    const ffmpegBin = resolveFfmpegBin();
    const { stderr } = await execFileAsync(
      ffmpegBin,
      [
        "-i",
        absPath,
        "-af",
        "highpass=f=250,lowpass=f=3000,silencedetect=noise=-26dB:d=0.25",
        "-f",
        "null",
        "-",
      ],
      { timeout: 15000 }
    );

    const silences: Array<{ start: number; end: number }> = [];
    let openStart: number | null = null;
    for (const line of stderr.split("\n")) {
      const mStart = /silence_start:\s*([0-9.]+)/.exec(line);
      if (mStart) {
        openStart = parseFloat(mStart[1]);
        continue;
      }
      const mEnd = /silence_end:\s*([0-9.]+)/.exec(line);
      if (mEnd) {
        const end = parseFloat(mEnd[1]);
        silences.push({ start: openStart ?? 0, end });
        openStart = null;
      }
    }
    if (openStart !== null) {
      silences.push({ start: openStart, end: clipDuration });
    }

    if (silences.length === 0) return fallback;

    // Invert silence intervals to get active voice-band sound segments
    const active: Array<{ start: number; end: number }> = [];
    let pos = 0;
    for (const sil of silences) {
      if (sil.start > pos + 0.05) {
        active.push({ start: pos, end: Math.min(sil.start, clipDuration) });
      }
      pos = Math.max(pos, sil.end);
    }
    if (pos < clipDuration - 0.05) {
      active.push({ start: pos, end: clipDuration });
    }

    if (active.length === 0) return fallback;

    // Ignore ultra-short transient SFX hits (< 0.45s, e.g. watch smash/door slam) when real speech follows
    const speechCandidates = active.filter((seg) => seg.end - seg.start >= 0.45);
    const segments = speechCandidates.length > 0 ? speechCandidates : active;

    // Merge nearby segments separated by short natural breathing pauses (<= 0.9s)
    const merged: Array<{ start: number; end: number }> = [];
    for (const seg of segments) {
      const last = merged[merged.length - 1];
      if (last && seg.start - last.end <= 0.9) {
        last.end = seg.end;
      } else {
        merged.push({ ...seg });
      }
    }

    // Choose the primary spoken block (prefer longest; slight preference for later span on near-ties)
    let best = merged[0];
    for (const cand of merged.slice(1)) {
      const candLen = cand.end - cand.start;
      const bestLen = best.end - best.start;
      if (candLen > bestLen - 0.25) {
        best = cand;
      }
    }

    const startOffset = Math.max(0.1, best.start - 0.12);
    const minEnd = Math.min(clipDuration - 0.06, startOffset + 1.4);
    const endOffset = Math.min(
      clipDuration - 0.06,
      Math.max(minEnd, best.end + 0.1)
    );

    if (endOffset - startOffset < 0.6) return fallback;
    return { startOffset, endOffset };
  } catch {
    return fallback;
  }
}

function buildSrtContent(
  entries: Array<{ shot: ShotItem; start: number; end: number }>
): string {
  const blocks: string[] = [];
  let index = 1;
  for (const item of entries) {
    const line = item.shot.dialogue?.trim();
    if (!line) continue;
    const prefix =
      item.shot.speakerName && item.shot.speakerName !== "旁白"
        ? `${item.shot.speakerName}：`
        : "";
    blocks.push(
      `${index}\n${formatSrtTime(item.start)} --> ${formatSrtTime(
        Math.max(item.start + 0.6, item.end)
      )}\n${prefix}${line}\n`
    );
    index++;
  }
  return blocks.join("\n");
}

function buildVttContent(
  entries: Array<{ shot: ShotItem; start: number; end: number }>
): string {
  const blocks: string[] = ["WEBVTT\n"];
  for (const item of entries) {
    const line = item.shot.dialogue?.trim();
    if (!line) continue;
    const prefix =
      item.shot.speakerName && item.shot.speakerName !== "旁白"
        ? `${item.shot.speakerName}：`
        : "";
    const start = formatSrtTime(item.start).replace(",", ".");
    const end = formatSrtTime(Math.max(item.start + 0.6, item.end)).replace(
      ",",
      "."
    );
    blocks.push(`${start} --> ${end}\n${prefix}${line}\n`);
  }
  return blocks.join("\n");
}

function escapeSubtitlesFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

export async function composeEpisodeVideo(
  project: DramaProject,
  episode: Episode,
  settings: ProviderSettings
): Promise<ComposedOutput> {
  const ffmpegBin = resolveFfmpegBin();
  const readyShots = episode.shots
    .slice()
    .sort((a, b) => a.shotNumber - b.shotNumber)
    .filter(hasVideo);

  if (readyShots.length === 0) {
    throw new Error("当前分集尚无已生成的分段视频，请先在「分段视频」阶段生成镜头视频。");
  }

  const outputDir = getProjectAssetDir(project.id, "composed");
  await fs.mkdir(outputDir, { recursive: true });
  const workDir = await fs.mkdtemp(path.join(outputDir, "work_"));

  const isVertical = project.aspectRatio === "9:16";
  const targetW = isVertical ? 720 : 1280;
  const targetH = isVertical ? 1280 : 720;

  const normalizedClips: Array<{
    shot: ShotItem;
    absPath: string;
    duration: number;
    speechWindow: SpeechWindow;
  }> = [];

  try {
    // 1. Normalize each shot clip (uniform resolution, 24fps, stereo AAC audio, optional TTS mix)
    for (let i = 0; i < readyShots.length; i++) {
      const shot = readyShots[i];
      const srcAbs = path.join(getProjectDir(project.id), shot.localVideoPath!);
      const info = await probeVideo(srcAbs);

      // Optional TTS track
      let ttsAbs: string | undefined;
      if (settings.ttsProvider !== "none") {
        const ttsRel = await generateShotTtsAudio(project, shot, settings);
        if (ttsRel) {
          shot.ttsAudioPath = ttsRel;
          ttsAbs = path.join(getProjectDir(project.id), ttsRel);
        }
      }

      const normPath = path.join(workDir, `norm_${String(i).padStart(3, "0")}.mp4`);
      const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=black,fps=24,setsar=1,format=yuv420p`;

      const args: string[] = ["-y", "-i", srcAbs];
      if (!info.hasAudio) {
        args.push(
          "-f",
          "lavfi",
          "-t",
          String(info.duration),
          "-i",
          "anullsrc=channel_layout=stereo:sample_rate=44100"
        );
      }
      if (ttsAbs) {
        args.push("-i", ttsAbs);
      }

      if (ttsAbs && info.hasAudio) {
        args.push(
          "-filter_complex",
          `[0:a]volume=0.25,aformat=sample_rates=44100:channel_layouts=stereo[bg];[1:a]volume=1.0,aformat=sample_rates=44100:channel_layouts=stereo[vo];[bg][vo]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          "-map",
          "0:v:0",
          "-map",
          "[aout]"
        );
      } else if (ttsAbs && !info.hasAudio) {
        args.push(
          "-filter_complex",
          `[1:a]aformat=sample_rates=44100:channel_layouts=stereo[sil];[2:a]aformat=sample_rates=44100:channel_layouts=stereo[vo];[sil][vo]amix=inputs=2:duration=first[aout]`,
          "-map",
          "0:v:0",
          "-map",
          "[aout]"
        );
      } else if (!info.hasAudio) {
        args.push("-map", "0:v:0", "-map", "1:a:0");
      } else {
        args.push("-map", "0:v:0", "-map", "0:a:0");
      }

      args.push(
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "128k",
        "-shortest",
        normPath
      );

      await execFileAsync(ffmpegBin, args, { timeout: 90000 });
      const normInfo = await probeVideo(normPath);
      const speechWindow = await detectSpeechWindow(normPath, normInfo.duration);
      normalizedClips.push({
        shot,
        absPath: normPath,
        duration: normInfo.duration,
        speechWindow,
      });
    }

    // 2. Stitch normalized clips with optional xfade transitions
    const useFade =
      settings.transitionType === "fade" && normalizedClips.length > 1;
    const minDur = Math.min(...normalizedClips.map((c) => c.duration));
    const fadeDur = useFade
      ? Math.min(Math.max(settings.transitionDuration || 0.4, 0.2), minDur / 3)
      : 0;

    const stitchedPath = path.join(workDir, "stitched.mp4");

    if (normalizedClips.length === 1) {
      await fs.copyFile(normalizedClips[0].absPath, stitchedPath);
    } else if (useFade) {
      const inputs: string[] = [];
      normalizedClips.forEach((c) => inputs.push("-i", c.absPath));

      const filterLines: string[] = [];
      let prevV = "[0:v]";
      let prevA = "[0:a]";
      let runningDuration = normalizedClips[0].duration;

      for (let i = 1; i < normalizedClips.length; i++) {
        const offset = Math.max(0.1, runningDuration - fadeDur);
        const outV = i === normalizedClips.length - 1 ? "[vout]" : `[v${i}]`;
        const outA = i === normalizedClips.length - 1 ? "[aout]" : `[a${i}]`;
        filterLines.push(
          `${prevV}[${i}:v]xfade=transition=fade:duration=${fadeDur.toFixed(
            2
          )}:offset=${offset.toFixed(2)}${outV}`
        );
        filterLines.push(
          `${prevA}[${i}:a]acrossfade=d=${fadeDur.toFixed(2)}${outA}`
        );
        prevV = outV;
        prevA = outA;
        runningDuration = offset + normalizedClips[i].duration;
      }

      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          ...inputs,
          "-filter_complex",
          filterLines.join(";"),
          "-map",
          "[vout]",
          "-map",
          "[aout]",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "160k",
          "-movflags",
          "+faststart",
          stitchedPath,
        ],
        { timeout: 180000 }
      );
    } else {
      const listPath = path.join(workDir, "concat.txt");
      const listContent = normalizedClips
        .map((c) => `file '${c.absPath.replace(/'/g, "'\\''")}'`)
        .join("\n");
      await fs.writeFile(listPath, listContent, "utf-8");

      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          listPath,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "160k",
          "-movflags",
          "+faststart",
          stitchedPath,
        ],
        { timeout: 180000 }
      );
    }

    // 3. Build audio-aligned SRT & VTT subtitle tracks
    const subtitleEntries: Array<{ shot: ShotItem; start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < normalizedClips.length; i++) {
      const clip = normalizedClips[i];
      const clipStart = i === 0 ? 0 : Math.max(0, cursor - fadeDur);
      const clipEnd = clipStart + clip.duration;
      const cueStart = Math.min(
        clipEnd - 0.4,
        clipStart + clip.speechWindow.startOffset
      );
      const cueEnd = Math.min(
        clipEnd - 0.05,
        Math.max(cueStart + 0.6, clipStart + clip.speechWindow.endOffset)
      );
      subtitleEntries.push({ shot: clip.shot, start: cueStart, end: cueEnd });
      cursor = clipEnd;
    }

    const srtContent = buildSrtContent(subtitleEntries);
    const vttContent = buildVttContent(subtitleEntries);
    const stamp = randomUUID();
    const srtFileName = `ep${episode.episodeNumber}_${stamp}.srt`;
    const vttFileName = `ep${episode.episodeNumber}_${stamp}.vtt`;
    const srtAbsPath = path.join(outputDir, srtFileName);
    const vttAbsPath = path.join(outputDir, vttFileName);
    await fs.writeFile(srtAbsPath, srtContent, "utf-8");
    await fs.writeFile(vttAbsPath, vttContent, "utf-8");

    const finalFileName = `ep${episode.episodeNumber}_${stamp}.mp4`;
    const finalAbsPath = path.join(outputDir, finalFileName);

    // 4. Optional burn-in hard subtitles:
    //    (a) Prefer native libass `subtitles` filter when compiled into FFmpeg;
    //    (b) Otherwise use native macOS PNG Overlay burner (works on minimal Homebrew FFmpeg!)
    let burned = false;
    if (settings.burnSubtitles && srtContent.trim().length > 0) {
      const hasLibass = await hasFfmpegFilter("subtitles");
      if (hasLibass) {
        try {
          const subFilter = `subtitles='${escapeSubtitlesFilterPath(
            srtAbsPath
          )}':force_style='FontName=PingFang SC,FontSize=${
            isVertical ? 14 : 18
          },PrimaryColour=&H00FFFFFF,OutlineColour=&H00101218,BorderStyle=1,Outline=2,Shadow=1,MarginV=${
            isVertical ? 38 : 26
          }'`;

          await execFileAsync(
            ffmpegBin,
            [
              "-y",
              "-i",
              stitchedPath,
              "-vf",
              subFilter,
              "-c:v",
              "libx264",
              "-preset",
              "veryfast",
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "copy",
              "-movflags",
              "+faststart",
              finalAbsPath,
            ],
            { timeout: 180000 }
          );
          burned = true;
        } catch {
          burned = false;
        }
      }

      if (!burned) {
        try {
          burned = await burnSubtitlesViaPngOverlay({
            inputVideoPath: stitchedPath,
            outputVideoPath: finalAbsPath,
            workDir,
            videoWidth: targetW,
            videoHeight: targetH,
            cues: subtitleEntries
              .filter((e) => e.shot.dialogue?.trim())
              .map((e) => ({
                speaker: e.shot.speakerName,
                text: e.shot.dialogue.trim(),
                start: e.start,
                end: Math.max(e.start + 0.6, e.end),
              })),
          });
        } catch {
          burned = false;
        }
      }
    }

    if (!burned) {
      await fs.copyFile(stitchedPath, finalAbsPath);
    }

    const finalProbe = await probeVideo(finalAbsPath);
    const relVideo = `assets/composed/${finalFileName}`;
    const relSrt = `assets/composed/${srtFileName}`;
    const relVtt = `assets/composed/${vttFileName}`;

    return {
      status: "completed",
      shotPaths: readyShots.map((shot) => shot.localVideoPath!),
      localVideoPath: relVideo,
      videoUrl: buildAssetApiUrl(project.id, relVideo),
      localSubtitlePath: relSrt,
      subtitleUrl: buildAssetApiUrl(project.id, relSrt),
      vttUrl: buildAssetApiUrl(project.id, relVtt),
      durationSec: Number(finalProbe.duration.toFixed(1)),
      composedAt: new Date().toISOString(),
      options: {
        burnSubtitles: burned,
        transitionType: settings.transitionType,
        transitionDuration: fadeDur,
        ttsProvider: settings.ttsProvider,
      },
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
