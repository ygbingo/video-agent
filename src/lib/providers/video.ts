import fs from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { buildAssetApiUrl, getProjectAssetDir, getProjectDir } from "../storage";
import { hasFfmpegFilter, resolveFfmpegBin } from "../ffmpeg-bin";
import type {
  CharacterProfile,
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
}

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
  characters: CharacterProfile[],
  hasPrevFrame: boolean,
  hasReferenceImages: boolean
): string {
  const involved = characters.filter((c) => shot.characterIds.includes(c.id));
  const charNames = involved.map((c) => c.name).join("、");
  // Official Seedance best practice: when reference images / first_frame are supplied,
  // avoid repeating 200+ chars of static appearance prose (which locks the model into stiff poster poses).
  // Keep 85% of the prompt focused on dynamic action trajectory, camera movement, and physics!
  const charDesc =
    hasPrevFrame || hasReferenceImages
      ? charNames
        ? `画面主体为参考图中的${charNames}，严格保持参考图人物外观与服装一致，全身肢体自由舒展、动作连贯流畅。`
        : ""
      : involved
          .map((c) => `${c.name}（${c.appearancePrompt}）`)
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

  const continuityCue = hasPrevFrame
    ? "【首帧无缝接力】动作严格顺接首帧姿态与空间光线自然延续发力，不跳切、不僵硬停顿。"
    : `【场景空间】「${shot.location || episode.primaryLocation || "主场景"}」，保持与参考场景一致的光影与材质。`;

  const coreMotion = shot.seedancePrompt?.trim()
    ? `【运镜与动作时间轴】\n${shot.seedancePrompt.trim()}`
    : `【运镜与景别】${shot.shotSize}，${shot.cameraMovement}，动作过程流畅有爆发力与物理碰撞反馈。\n【核心动态】${shot.visualPrompt}`;

  const compactStyle =
    hasPrevFrame || hasReferenceImages
      ? project.visualStyle
      : project.script?.visualBible || project.visualStyle;

  return [
    coreMotion,
    continuityCue,
    charDesc,
    `【光影与画风】${shot.lightingAndMood}；${compactStyle}`,
    dialogueCue,
    shot.audioPrompt ? `【音效与节奏】${shot.audioPrompt}` : "",
    "【动态与安全约束】物理运动自然顺滑、电影级动态模糊、骨骼结构严谨无穿模无卡顿；完全原创虚构角色与场景，无商标无水印文字。",
  ]
    .filter(Boolean)
    .join("\n");
}

async function resolveImageAsUrlOrDataUri(
  projectId: string,
  remoteUrl?: string,
  localRelPath?: string
): Promise<string | null> {
  if (remoteUrl && /^https?:\/\//i.test(remoteUrl)) {
    return remoteUrl;
  }
  if (localRelPath && /\.(png|jpe?g|webp)$/i.test(localRelPath)) {
    try {
      const abs = path.join(getProjectDir(projectId), localRelPath);
      const buf = await fs.readFile(abs);
      const ext = path.extname(localRelPath).toLowerCase().replace(".", "");
      const mime = ext === "jpg" ? "jpeg" : ext;
      return `data:image/${mime};base64,${buf.toString("base64")}`;
    } catch {
      return null;
    }
  }
  return null;
}

async function resolveReferenceImageUrls(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
): Promise<string[]> {
  const urls: string[] = [];

  // 1. Include Episode Scene Anchor image first so spatial lighting & set stay unified
  if (settings.useSceneAnchor) {
    const sceneUrl = await resolveImageAsUrlOrDataUri(
      project.id,
      episode.remoteSceneImageUrl,
      episode.localSceneImagePath
    );
    if (sceneUrl) urls.push(sceneUrl);
  }

  // 2. Include up to 2 involved character reference portraits
  if (settings.useCharacterReference) {
    const involved = project.characters.filter((c) =>
      shot.characterIds.includes(c.id)
    );
    for (const ch of involved.slice(0, 2)) {
      const url = await resolveImageAsUrlOrDataUri(
        project.id,
        ch.remoteImageUrl,
        ch.localImagePath
      );
      if (url) urls.push(url);
    }
  }

  return urls.slice(0, 3);
}

async function extractPrevShotLastFrameDataUrl(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
): Promise<string | null> {
  if (!settings.enableFrameContinuity) return null;
  if (shot.continuityMode !== "continue_prev_frame") return null;
  if (shot.shotNumber <= 1) return null;

  const prevShot = episode.shots.find(
    (s) => s.shotNumber === shot.shotNumber - 1
  );
  if (!prevShot || prevShot.videoStatus !== "completed") {
    return null;
  }

  // Prefer official Volcengine cloud last_frame_url returned by return_last_frame: true
  // (carries ByteDance provenance so it avoids real-person privacy false positives!)
  if (prevShot.lastFrameUrl && /^https?:\/\//i.test(prevShot.lastFrameUrl)) {
    return prevShot.lastFrameUrl;
  }

  if (!prevShot.localVideoPath) {
    return null;
  }

  const prevAbs = path.join(getProjectDir(project.id), prevShot.localVideoPath);
  const frameDir = getProjectAssetDir(project.id, "frames");
  await fs.mkdir(frameDir, { recursive: true });
  const framePath = path.join(frameDir, `tail_${prevShot.id}_${Date.now()}.jpg`);

  try {
    const ffmpegBin = resolveFfmpegBin();
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-sseof",
        "-0.15",
        "-i",
        prevAbs,
        "-frames:v",
        "1",
        "-q:v",
        "2",
        framePath,
      ],
      { timeout: 15000 }
    );
    const buf = await fs.readFile(framePath);
    await fs.rm(framePath, { force: true }).catch(() => {});
    return `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    await fs.rm(framePath, { force: true }).catch(() => {});
    return null;
  }
}

export async function generateShotVideo(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings,
  onTaskCreated?: (taskId: string) => Promise<void>
): Promise<ShotVideoResult> {
  const dir = getProjectAssetDir(project.id, "shots");
  await fs.mkdir(dir, { recursive: true });

  if (settings.videoProvider === "mock") {
    return generateMockFfmpegShotVideo(project, episode, shot, dir);
  }

  return generateArkSeedanceVideoWithRetry(
    project,
    episode,
    shot,
    settings,
    dir,
    onTaskCreated
  );
}

async function generateArkSeedanceVideoWithRetry(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings,
  dir: string,
  onTaskCreated?: (taskId: string) => Promise<void>
): Promise<ShotVideoResult> {
  try {
    return await generateArkSeedanceVideo(
      project,
      episode,
      shot,
      settings,
      dir,
      onTaskCreated,
      false
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Seedance post-generation copyright filter occasionally false-positives on random seeds/faces;
    // automatically clear failed taskId and retry once with a fresh seed & neutral framing cue
    if (/copyright/i.test(msg)) {
      const freshShot: ShotItem = { ...shot, videoTaskId: undefined };
      return generateArkSeedanceVideo(
        project,
        episode,
        freshShot,
        settings,
        dir,
        onTaskCreated,
        true
      );
    }
    throw err;
  }
}

async function generateArkSeedanceVideo(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings,
  dir: string,
  onTaskCreated?: (taskId: string) => Promise<void>,
  safeRetry = false
): Promise<ShotVideoResult> {
  const apiKey =
    settings.arkVideoApiKey?.trim() || settings.arkApiKey?.trim() || "";
  if (!apiKey) {
    throw new Error(
      "未配置火山方舟视频 API Key，请在「模型设置」中填写 Seedance 独立 API Key（或主 ARK_API_KEY）。"
    );
  }

  const baseUrl = (
    settings.arkVideoBaseUrl?.trim() ||
    (settings.arkVideoApiKey?.trim()
      ? "https://ark.cn-beijing.volces.com/api/v3"
      : settings.arkBaseUrl)
  ).replace(/\/+$/, "");
  let taskId = shot.videoTaskId;

  // Resume existing Seedance task if we already submitted one (断点续传)
  if (!taskId) {
    const prevFrameDataUrl = await extractPrevShotLastFrameDataUrl(
      project,
      episode,
      shot,
      settings
    );
    const refUrls = await resolveReferenceImageUrls(
      project,
      episode,
      shot,
      settings
    );
    const basePrompt = assembleSeedancePrompt(
      project,
      episode,
      shot,
      project.characters,
      Boolean(prevFrameDataUrl),
      refUrls.length > 0
    );
    const prompt = safeRetry
      ? `${basePrompt}\n【重绘要求】更换构图角度与随机人物长相，确保画面为100%原创无版权风险的影视画面，避免特写文字或任何品牌标志。`
      : basePrompt;

    const duration = Math.min(Math.max(Math.round(shot.durationSec || 5), 4), 12);

    const buildPayload = (
      mode: "first_frame_only" | "first_frame_no_role" | "reference" | "single_i2v" | "text_only",
      opts?: { includeLastFrame?: boolean; includeDraft?: boolean }
    ) => {
      const content: Array<Record<string, unknown>> = [
        {
          type: "text",
          text: prompt,
        },
      ];
      if (mode === "first_frame_only" && prevFrameDataUrl) {
        content.push({
          type: "image_url",
          image_url: { url: prevFrameDataUrl },
          role: "first_frame",
        });
      } else if (mode === "first_frame_no_role" && prevFrameDataUrl) {
        content.push({
          type: "image_url",
          image_url: { url: prevFrameDataUrl },
        });
      } else if (mode === "reference" && refUrls.length > 0) {
        for (const refUrl of refUrls) {
          content.push({
            type: "image_url",
            image_url: { url: refUrl },
            role: "reference_image",
          });
        }
      } else if (mode === "single_i2v" && refUrls.length > 0) {
        content.push({
          type: "image_url",
          image_url: { url: refUrls[0] },
        });
      }
      const payload: Record<string, unknown> = {
        model: settings.arkVideoModel,
        content,
        ratio:
          mode === "first_frame_only" ||
          mode === "first_frame_no_role" ||
          mode === "single_i2v"
            ? "adaptive"
            : project.aspectRatio,
        duration,
        generate_audio: settings.generateAudio,
      };
      if (opts?.includeLastFrame !== false) {
        payload.return_last_frame = true;
      }
      if (opts?.includeDraft !== false && settings.seedanceDraftMode) {
        payload.draft = true;
      }
      return payload;
    };

    const submitTask = (payload: Record<string, unknown>) =>
      fetch(`${baseUrl}/contents/generations/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

    const primaryMode = prevFrameDataUrl
      ? "first_frame_only"
      : refUrls.length > 0
        ? "reference"
        : "text_only";

    let includeLastFrame = true;
    let includeDraft = Boolean(settings.seedanceDraftMode);

    let createRes = await submitTask(
      buildPayload(primaryMode, { includeLastFrame, includeDraft })
    );

    // If model doesn't support return_last_frame or draft, strip unsupported flag & retry once
    if (!createRes.ok && createRes.status === 400) {
      let lastErr = await createRes.text().catch(() => "");
      if (/return_last_frame|draft/i.test(lastErr)) {
        if (/return_last_frame/i.test(lastErr)) includeLastFrame = false;
        if (/draft/i.test(lastErr)) includeDraft = false;
        createRes = await submitTask(
          buildPayload(primaryMode, { includeLastFrame, includeDraft })
        );
        if (!createRes.ok) {
          lastErr = await createRes.text().catch(() => "");
        }
      }

      if (!createRes.ok && createRes.status === 400) {
        const isPrivacyBlock =
          /PrivacyInformation|real person|InputImageSensitiveContentDetected/i.test(
            lastErr
          );
        const isParamIssue =
          /role|reference|first\/last|first_frame|image_url|ratio|mixed/i.test(
            lastErr
          );

        const fallbackModes: Array<
          "first_frame_no_role" | "reference" | "single_i2v" | "text_only"
        > = [];

        if (primaryMode === "first_frame_only") {
          if (!isPrivacyBlock && isParamIssue) {
            fallbackModes.push("first_frame_no_role");
          }
          if (refUrls.length > 0) {
            fallbackModes.push("reference", "single_i2v");
          }
          fallbackModes.push("text_only");
        } else if (primaryMode === "reference") {
          if (!isPrivacyBlock && isParamIssue && refUrls.length > 0) {
            fallbackModes.push("single_i2v");
          }
          fallbackModes.push("text_only");
        }

        for (const nextMode of fallbackModes) {
          if (!isPrivacyBlock && !isParamIssue) break;
          createRes = await submitTask(
            buildPayload(nextMode, { includeLastFrame, includeDraft })
          );
          if (createRes.ok) break;
          lastErr = await createRes.text().catch(() => "");
          if (createRes.status !== 400) break;
        }
      }

      if (!createRes.ok) {
        throw new Error(
          `Seedance 任务创建失败 (${createRes.status}): ${lastErr.slice(0, 350)}`
        );
      }
    }

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw new Error(
        `Seedance 任务创建失败 (${createRes.status}): ${errText.slice(0, 350)}`
      );
    }

    const createJson = (await createRes.json()) as { id?: string };
    if (!createJson.id) {
      throw new Error("Seedance 接口未返回任务 ID");
    }

    taskId = createJson.id;
    if (onTaskCreated) {
      await onTaskCreated(taskId);
    }
  }

  // Poll task status until succeeded or failed (max ~8 minutes)
  const maxAttempts = 96;
  let remoteVideoUrl: string | undefined;
  let lastFrameUrl: string | undefined;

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
      error?: { message?: string } | string;
      content?:
        | { video_url?: string; last_frame_url?: string }
        | Array<{ video_url?: string; url?: string; last_frame_url?: string }>;
      video_url?: string;
      last_frame_url?: string;
    };

    const status = (taskData.status || "").toLowerCase();
    if (status === "succeeded" || status === "completed") {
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
      throw new Error(`Seedance 视频生成失败: ${reason}`);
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

  const fileName = `${shot.id}_${Date.now()}.mp4`;
  const absPath = path.join(dir, fileName);
  await fs.writeFile(absPath, Buffer.from(await dlRes.arrayBuffer()));

  const relPath = `assets/shots/${fileName}`;
  return {
    localVideoPath: relPath,
    videoUrl: buildAssetApiUrl(project.id, relPath),
    remoteVideoUrl,
    lastFrameUrl,
    videoTaskId: taskId,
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

  const charNames = project.characters
    .filter((c) => shot.characterIds.includes(c.id))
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

  const fileName = `${shot.id}_${Date.now()}.mp4`;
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
  };
}
