import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { buildAssetApiUrl, getProjectAssetDir, getProjectDir } from "../storage";
import { hasFfmpegFilter, resolveFfmpegBin } from "../ffmpeg-bin";
import { inspectLocalImage, localFile } from "../media";
import {
  castForShot,
  characterLook,
  isUsableRemoteImage,
  planShotReferences,
  visualDirection,
  type ReferenceImage,
} from "../references";
import { seedanceBaseUrl, seedanceOutput } from "../seedance";
import type {
  VideoInputRecord,
  DramaProject,
  Episode,
  ProviderSettings,
  ShotItem,
} from "../types";

const execFileAsync = promisify(execFile);

export interface ShotVideoResult {
  localVideoPath: string;
  videoUrl: string;
  remoteVideoUrl?: string;
  lastFrameUrl?: string;
  videoTaskId?: string;
  input?: VideoInputRecord;
  completionTokens?: number;
}

// Terminal responses are distinct from polling or download interruptions.
export class SeedanceTaskFailed extends Error {}

const MAC_CJK_FONTS = [
  "/System/Library/Fonts/PingFang.ttc",
  "/System/Library/Fonts/STHeiti Medium.ttc",
  "/System/Library/Fonts/Hiragino Sans GB.ttc",
  "/Library/Fonts/Arial Unicode.ttf",
];

async function resolveCjkFont(): Promise<string | null> {
  for (const fontPath of MAC_CJK_FONTS) {
    try {
      await fs.access(fontPath);
      return fontPath;
    } catch {
      // continue
    }
  }
  return null;
}

function escapeDrawtext(input: string): string {
  return input
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%")
    .replace(/\n/g, " ");
}

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const lines: string[] = [];
  let cursor = 0;
  while (cursor < clean.length && lines.length < 3) {
    lines.push(clean.slice(cursor, cursor + maxCharsPerLine));
    cursor += maxCharsPerLine;
  }
  return lines;
}

function assembleSeedancePrompt(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  hasPrevFrame: boolean,
  references: ReferenceImage[]
): string {
  const characterNotes = castForShot(project, shot).map(characterLook).join("；");
  const mapping = references
    .map((ref, index) => `参考图${index + 1}=${ref.label}`)
    .join("；");

  const dialogueMode =
    shot.dialogueMode ||
    (shot.speakerName === "旁白" ? "voiceover" : "spoken");

  let dialogueCue = "";
  if (shot.dialogue?.trim()) {
    if (dialogueMode === "spoken") {
      dialogueCue = `【中文人声台词（口型同步）】${
        shot.speakerName || "主角"
      }情绪饱满且清晰说出中文：“${shot.dialogue.trim()}”。人声靠前清晰。`;
    } else if (dialogueMode === "voiceover") {
      dialogueCue = `【中文画外旁白】人物不开口，配沉稳清晰的中文旁白：“${shot.dialogue.trim()}”。`;
    }
  }

  return [
    `【本镜画面】${shot.visualPrompt}`,
    `【运镜与景别】${shot.shotSize}，${shot.cameraMovement}`,
    shot.seedancePrompt?.trim() && `【运镜与动作时间轴】\n${shot.seedancePrompt.trim()}`,
    `【场景空间】${shot.location || episode.primaryLocation || "主场景"}`,
    hasPrevFrame && "【首帧接力】从首帧姿态自然衔接动作，延续空间和光影。",
    mapping && `【图片对应】${mapping}。有定妆图的人物优先按对应图片呈现面容、发型和服饰，不互换角色。`,
    characterNotes && `【本镜人物】${characterNotes}。以本镜名单为准，人物描述仅用于外貌、服装和道具，动作和构图遵循本镜分镜。`,
    `【统一画风与本镜光影】${visualDirection(project)}；${shot.lightingAndMood}`,
    dialogueCue,
    shot.audioPrompt ? `【音效与节奏】${shot.audioPrompt}` : "",
    "【动态与安全约束】物理运动自然顺滑、电影级动态模糊、骨骼结构严谨无穿模无卡顿；完全原创虚构角色与场景，无商标无水印文字。",
  ]
    .filter(Boolean)
    .join("\n");
}

async function resolveImage(projectId: string, image: ReferenceImage) {
  const mime = await inspectLocalImage(projectId, image.localPath);
  if (image.localPath && mime) {
    const buf = await fs.readFile(path.join(getProjectDir(projectId), image.localPath));
    return { url: `data:image/${mime};base64,${buf.toString("base64")}`, source: "本地" };
  }
  if (isUsableRemoteImage(image.remoteUrl)) {
    return { url: image.remoteUrl, source: "远程" };
  }
  throw new Error(`${image.label}不可用，请刷新后检查参考图再生成。`);
}

async function resolveLastFrame(projectId: string, previous: ShotItem) {
  if (isUsableRemoteImage(previous.lastFrameUrl)) {
    return { url: previous.lastFrameUrl, source: "远程" };
  }
  const file = await localFile(projectId, previous.localVideoPath);
  if (file) {
    const { stdout } = await execFileAsync(resolveFfmpegBin(), [
      "-sseof", "-0.15", "-i", file,
      "-frames:v", "1", "-q:v", "2", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
    ], { encoding: "buffer", maxBuffer: 16 * 1024 * 1024, timeout: 15000 });
    if (stdout.length) {
      return { url: `data:image/jpeg;base64,${stdout.toString("base64")}`, source: "本地" };
    }
  }
  throw new Error("无法读取上一镜尾帧，请检查前镜或关闭接力后重试。");
}

export async function buildSeedanceRequest(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
) {
  const { images, previous, warnings } = planShotReferences(project, episode, shot, settings);
  const content: Array<Record<string, unknown>> = [
    { type: "text", text: assembleSeedancePrompt(project, episode, shot, Boolean(previous), images) },
  ];
  const references: string[] = [];
  const referencePaths: string[] = [];
  if (previous) {
    const { url, source } = await resolveLastFrame(project.id, previous);
    content.push({ type: "image_url", image_url: { url }, role: "first_frame" });
    references.push(`镜头 #${previous.shotNumber} 尾帧（${source}）`);
  } else {
    for (const image of images) {
      const { url, source } = await resolveImage(project.id, image);
      content.push({ type: "image_url", image_url: { url }, role: "reference_image" });
      references.push(`${image.label}（${source}）`);
      if (source === "本地" && image.localPath) referencePaths.push(image.localPath);
    }
  }

  const input: VideoInputRecord = {
    provider: "ark",
    model: settings.arkVideoModel,
    mode: previous ? "first_frame" : images.length ? "reference" : "text",
    references,
    referencePaths,
    previousVideoPath: previous?.localVideoPath,
    warnings,
  };
  const { duration, resolution, ratio } = seedanceOutput(settings, project.aspectRatio, shot.durationSec);
  const payload = {
    model: settings.arkVideoModel,
    content,
    ratio: previous ? "adaptive" : ratio,
    duration,
    resolution,
    generate_audio: settings.generateAudio,
    return_last_frame: true,
    ...(settings.seedanceDraftMode ? { draft: true } : {}),
  };
  return { payload, input };
}

export async function generateShotVideo(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings,
  onTaskCreated?: (taskId: string, input: VideoInputRecord) => Promise<void>
): Promise<ShotVideoResult> {
  const dir = getProjectAssetDir(project.id, "shots");
  await fs.mkdir(dir, { recursive: true });

  if (settings.videoProvider === "mock") {
    return generateMockFfmpegShotVideo(project, episode, shot, dir);
  }

  const apiKey =
    settings.arkVideoApiKey?.trim() || settings.arkApiKey?.trim() || "";
  if (!apiKey) {
    throw new Error(
      "未配置火山方舟视频 API Key，请在「模型设置」中填写 Seedance 独立 API Key（或主 ARK_API_KEY）。"
    );
  }

  const baseUrl = seedanceBaseUrl(settings);
  let taskId = shot.videoTaskId;
  let input: VideoInputRecord | undefined;

  // Never replace the confirmed image inputs or draft setting on failure.
  // A resumed task keeps its original input record, if one was captured.
  if (!taskId) {
    const request = await buildSeedanceRequest(project, episode, shot, settings);
    input = request.input;
    const createRes = await fetch(`${baseUrl}/contents/generations/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(request.payload),
    });
    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw new Error(
        `Seedance 任务创建失败 (${createRes.status})，请检查参考图与模型参数后重试：${errText.slice(0, 350)}`
      );
    }

    const createJson = (await createRes.json()) as { id?: string };
    if (!createJson.id) {
      throw new Error("Seedance 接口未返回任务 ID");
    }

    taskId = createJson.id;
    if (onTaskCreated) {
      await onTaskCreated(taskId, input);
    }
  }

  // Poll task status until succeeded or failed (max ~8 minutes)
  const maxAttempts = 96;
  let remoteVideoUrl: string | undefined;
  let lastFrameUrl: string | undefined;
  let completionTokens: number | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const pollRes = await fetch(
      `${baseUrl}/contents/generations/tasks/${encodeURIComponent(taskId)}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      }
    );

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      throw new Error(
        `Seedance 轮询失败 (${pollRes.status}): ${errText.slice(0, 250)}`
      );
    }

    const taskData = (await pollRes.json()) as {
      status?: string;
      usage?: { completion_tokens?: number };
      error?: { message?: string } | string;
      content?:
        | { video_url?: string; last_frame_url?: string }
        | Array<{ video_url?: string; url?: string; last_frame_url?: string }>;
      video_url?: string;
      last_frame_url?: string;
    };

    const status = (taskData.status || "").toLowerCase();
    if (status === "succeeded" || status === "completed") {
      const tokens = taskData.usage?.completion_tokens;
      if (typeof tokens === "number" && Number.isSafeInteger(tokens) && tokens >= 0) {
        completionTokens = tokens;
      }
      if (taskData.video_url) {
        remoteVideoUrl = taskData.video_url;
      } else if (
        taskData.content &&
        !Array.isArray(taskData.content) &&
        taskData.content.video_url
      ) {
        remoteVideoUrl = taskData.content.video_url;
      } else if (Array.isArray(taskData.content)) {
        const item = taskData.content.find((c) => c.video_url || c.url);
        remoteVideoUrl = item?.video_url || item?.url;
      }

      if (taskData.last_frame_url) {
        lastFrameUrl = taskData.last_frame_url;
      } else if (
        taskData.content &&
        !Array.isArray(taskData.content) &&
        taskData.content.last_frame_url
      ) {
        lastFrameUrl = taskData.content.last_frame_url;
      } else if (Array.isArray(taskData.content)) {
        const lfItem = taskData.content.find((c) => c.last_frame_url);
        lastFrameUrl = lfItem?.last_frame_url;
      }
      break;
    }

    if (status === "failed" || status === "cancelled" || status === "expired") {
      const reason =
        typeof taskData.error === "string"
          ? taskData.error
          : taskData.error?.message || status;
      throw new SeedanceTaskFailed(`Seedance 视频生成失败: ${reason}`);
    }

    await new Promise((r) => setTimeout(r, 5000));
  }

  if (!remoteVideoUrl) {
    throw new Error("Seedance 任务超时或未返回 video_url，可稍后点击重试继续轮询。");
  }

  const dlRes = await fetch(remoteVideoUrl);
  if (!dlRes.ok) {
    throw new Error(`下载 Seedance 视频失败 (${dlRes.status})`);
  }

  const fileName = `${randomUUID()}.mp4`;
  const absPath = path.join(dir, fileName);
  await fs.writeFile(absPath, Buffer.from(await dlRes.arrayBuffer()));

  const relPath = `assets/shots/${fileName}`;
  return {
    localVideoPath: relPath,
    videoUrl: buildAssetApiUrl(project.id, relPath),
    remoteVideoUrl,
    lastFrameUrl,
    videoTaskId: taskId,
    input,
    completionTokens,
  };
}

/**
 * Uses local FFmpeg to render a genuine, animated, playable MP4 shot preview
 * with cinema framing, moving light bars, shot metadata, and synthesized ambient audio.
 */
async function generateMockFfmpegShotVideo(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  dir: string
): Promise<ShotVideoResult> {
  const ffmpegBin = resolveFfmpegBin();
  const isVertical = project.aspectRatio === "9:16";
  const width = isVertical ? 540 : 960;
  const height = isVertical ? 960 : 540;
  const duration = Math.min(Math.max(shot.durationSec || 5, 3), 8);

  const palettes = [
    { bg: "0x121622", accent: "0xE5A03C", freq: 220 },
    { bg: "0x18131E", accent: "0xE06C75", freq: 246.94 },
    { bg: "0x101A24", accent: "0x5B8DEF", freq: 261.63 },
    { bg: "0x111D1B", accent: "0x4CC9B0", freq: 293.66 },
    { bg: "0x1B1714", accent: "0xD97706", freq: 329.63 },
  ];
  const palette = palettes[(shot.shotNumber - 1) % palettes.length];
  const canDrawText = await hasFfmpegFilter("drawtext");
  const fontPath = canDrawText ? await resolveCjkFont() : null;
  const fontArg = fontPath ? `fontfile='${fontPath}':` : "";

  const charNames = castForShot(project, shot)
    .map((c) => c.name)
    .join(" · ");

  const headerLine = escapeDrawtext(
    `EP${String(episode.episodeNumber).padStart(2, "0")}  SHOT ${String(
      shot.shotNumber
    ).padStart(2, "0")}  |  ${shot.shotSize} · ${shot.cameraMovement}`
  );
  const titleLine = escapeDrawtext(shot.title);
  const metaLine = escapeDrawtext(
    `${shot.location}${charNames ? `  ·  ${charNames}` : ""}`
  );
  const dialogueLines = wrapTextLines(
    shot.dialogue ? `“${shot.dialogue}”` : shot.visualPrompt,
    isVertical ? 16 : 28
  );

  // Build animated cinema canvas with moving light sweep, aperture framing & progress bar
  const vfParts: string[] = [
    // Subtle moving vertical light sweep
    `drawbox=x='mod(t*140,iw+240)-240':y=0:w=220:h=ih:color=${palette.accent}@0.11:t=fill`,
    // Secondary parallax glow band
    `drawbox=x=0:y='mod(t*60,ih+140)-140':w=iw:h=90:color=${palette.accent}@0.06:t=fill`,
    // Top & bottom cinema framing bands
    `drawbox=x=0:y=0:w=iw:h=${isVertical ? 96 : 64}:color=0x090A0E@0.88:t=fill`,
    `drawbox=x=0:y=ih-${isVertical ? 180 : 120}:w=iw:h=${isVertical ? 180 : 120}:color=0x090A0E@0.88:t=fill`,
    // Accent horizontal rule
    `drawbox=x=36:y=${isVertical ? 114 : 78}:w=iw-72:h=2:color=${palette.accent}@0.7:t=fill`,
    // Dynamic progress bar across the shot duration
    `drawbox=x=36:y=ih-28:w='(iw-72)*min(1,t/${duration})':h=4:color=${palette.accent}@0.95:t=fill`,
    // Center visual stage frame with animated focus aperture
    `drawbox=x=36:y=${isVertical ? 230 : 125}:w=iw-72:h=${isVertical ? 410 : 210}:color=0x1E2433@0.65:t=fill`,
    `drawbox=x=36:y=${isVertical ? 230 : 125}:w=iw-72:h=${isVertical ? 410 : 210}:color=${palette.accent}@0.4:t=2`,
    // Animated camera focus reticle inside the stage
    `drawbox=x='iw/2-60+sin(t*1.8)*32':y='${isVertical ? 385 : 195}+cos(t*1.4)*18':w=120:h=80:color=${palette.accent}@0.65:t=2`,
  ];

  // Add shot number pip indicators in top bar (works without drawtext)
  for (let p = 0; p < Math.min(shot.shotNumber, 8); p++) {
    vfParts.push(
      `drawbox=x=${36 + p * 22}:y=${isVertical ? 44 : 26}:w=14:h=14:color=${palette.accent}@0.9:t=fill`
    );
  }

  if (canDrawText) {
    vfParts.push(
      `drawtext=${fontArg}text='${headerLine}':fontcolor=0xE5A03C:fontsize=${isVertical ? 18 : 17}:x=36:y=${isVertical ? 44 : 24}`,
      `drawtext=${fontArg}text='${titleLine}':fontcolor=0xF8FAFC:fontsize=${isVertical ? 34 : 32}:x=(w-text_w)/2:y=${isVertical ? 340 : 185}`,
      `drawtext=${fontArg}text='${metaLine}':fontcolor=0xCBD5E1:fontsize=${isVertical ? 20 : 19}:x=(w-text_w)/2:y=${isVertical ? 404 : 238}`,
      `drawtext=${fontArg}text='SEEDANCE MOCK PREVIEW  ·  ${duration}s':fontcolor=0x94A3B8:fontsize=15:x=(w-text_w)/2:y=${isVertical ? 580 : 300}`
    );

    dialogueLines.forEach((line, i) => {
      const yBase = isVertical ? height - 150 : height - 96;
      vfParts.push(
        `drawtext=${fontArg}text='${escapeDrawtext(line)}':fontcolor=0xF8FAFC:fontsize=${isVertical ? 22 : 21}:x=(w-text_w)/2:y=${yBase + i * 32}`
      );
    });
  }

  const fileName = `${randomUUID()}.mp4`;
  const absPath = path.join(dir, fileName);

  const audioExpr = `0.06*sin(2*PI*${palette.freq}*t)+0.03*sin(2*PI*${(
    palette.freq * 1.5
  ).toFixed(2)}*t)`;

  const args = [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=${palette.bg}:s=${width}x${height}:r=24:d=${duration}`,
    "-f",
    "lavfi",
    "-i",
    `aevalsrc=${audioExpr}:s=44100:d=${duration}`,
    "-vf",
    vfParts.join(","),
    "-af",
    `afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(duration - 0.4, 0.5)}:d=0.4`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    absPath,
  ];

  await execFileAsync(ffmpegBin, args, { timeout: 60000 });

  const relPath = `assets/shots/${fileName}`;
  return {
    localVideoPath: relPath,
    videoUrl: buildAssetApiUrl(project.id, relPath),
    videoTaskId: `mock_task_${shot.id}`,
    input: {
      provider: "mock",
      model: "FFmpeg",
      mode: "mock",
      references: [],
      warnings: ["演示视频仅渲染预览，不使用参考图或上一镜尾帧。"],
    },
  };
}
