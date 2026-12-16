import fs from "fs/promises";
import path from "path";
import { buildAssetApiUrl, getProjectAssetDir } from "../storage";
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  ProviderSettings,
} from "../types";

export interface CharacterImageResult {
  localImagePath: string; // relative to data/projects/<projectId>/
  imageUrl: string;
  remoteImageUrl?: string;
}

export async function generateCharacterImage(
  project: DramaProject,
  character: CharacterProfile,
  settings: ProviderSettings
): Promise<CharacterImageResult> {
  const dir = getProjectAssetDir(project.id, "characters");
  await fs.mkdir(dir, { recursive: true });

  if (settings.imageProvider === "mock") {
    return generateMockCharacterPortrait(project, character, dir);
  }

  const isArk = settings.imageProvider === "ark";
  const apiKey = isArk ? settings.arkApiKey : settings.openaiApiKey;
  const baseUrl = (isArk ? settings.arkBaseUrl : settings.openaiBaseUrl).replace(
    /\/+$/,
    ""
  );
  const model = isArk ? settings.arkImageModel : settings.openaiImageModel;

  if (!apiKey?.trim()) {
    throw new Error(
      isArk
        ? "未配置火山方舟 ARK_API_KEY，无法调用 Seedream 生成人物形象。"
        : "未配置 OpenAI API Key，无法生成人物形象。"
    );
  }

  const fullPrompt = [
    character.appearancePrompt,
    project.script?.visualBible ? `整体美术风格：${project.script.visualBible}` : "",
    "角色定妆照，高清晰度，五官端正稳定，适合作为视频生成人物参考图，无文字水印",
  ]
    .filter(Boolean)
    .join("；");

  const payload: Record<string, unknown> = {
    model,
    prompt: fullPrompt,
    size: "1024x1024",
    response_format: "url",
  };

  if (isArk) {
    payload.watermark = false;
  }

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`生图 API 调用失败 (${res.status}): ${text.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    data?: Array<{ url?: string; b64_json?: string }>;
  };

  const first = json.data?.[0];
  if (!first) {
    throw new Error("生图 API 未返回图片数据");
  }

  const fileName = `${character.id}_${Date.now()}.png`;
  const absPath = path.join(dir, fileName);

  if (first.b64_json) {
    const buffer = Buffer.from(first.b64_json, "base64");
    await fs.writeFile(absPath, buffer);
  } else if (first.url) {
    const imgRes = await fetch(first.url);
    if (!imgRes.ok) {
      throw new Error(`下载生成图片失败 (${imgRes.status})`);
    }
    const arrayBuf = await imgRes.arrayBuffer();
    await fs.writeFile(absPath, Buffer.from(arrayBuf));
  } else {
    throw new Error("生图 API 返回结果缺少 url 或 b64_json");
  }

  const relPath = `assets/characters/${fileName}`;
  return {
    localImagePath: relPath,
    imageUrl: buildAssetApiUrl(project.id, relPath),
    remoteImageUrl: first.url,
  };
}

function escapeXml(str: string) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function generateMockCharacterPortrait(
  project: DramaProject,
  character: CharacterProfile,
  dir: string
): Promise<CharacterImageResult> {
  // Brief realistic processing delay
  await new Promise((r) => setTimeout(r, 450));

  const accent = character.accentColor || "#E5A03C";
  const initial = character.name.slice(0, 1) || "角";
  const safeName = escapeXml(character.name);
  const safeRole = escapeXml(character.role);
  const safeIdentity = escapeXml(character.ageAndIdentity.slice(0, 26));
  const safeCostume = escapeXml((character.costumeNotes || character.personality).slice(0, 28));
  const safeDrama = escapeXml(project.script?.title || project.title);

  // Stylized cinema character casting sheet SVG portrait
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="1024" viewBox="0 0 768 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#11131A"/>
      <stop offset="55%" stop-color="#1A1E29"/>
      <stop offset="100%" stop-color="#0B0C10"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="46%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="65%" stop-color="${accent}" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#0B0C10" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="silhouette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#151822" stop-opacity="0.96"/>
    </linearGradient>
    <linearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0C0D12" stop-opacity="0"/>
      <stop offset="100%" stop-color="#0C0D12" stop-opacity="0.96"/>
    </linearGradient>
  </defs>

  <rect width="768" height="1024" fill="url(#bg)"/>
  <rect width="768" height="1024" fill="url(#glow)"/>

  <!-- Subtle cinema framing guides -->
  <g stroke="${accent}" stroke-opacity="0.22" stroke-width="1.5" fill="none">
    <path d="M44 80 L44 44 L80 44"/>
    <path d="M688 44 L724 44 L724 80"/>
    <path d="M44 944 L44 980 L80 980"/>
    <path d="M688 980 L724 980 L724 944"/>
    <circle cx="384" cy="390" r="230" stroke-dasharray="6 10" stroke-opacity="0.16"/>
  </g>

  <!-- Stylized Studio Portrait Silhouette -->
  <g transform="translate(0, 20)">
    <circle cx="384" cy="335" r="118" fill="url(#silhouette)" fill-opacity="0.22" stroke="${accent}" stroke-opacity="0.45" stroke-width="2"/>
    <circle cx="384" cy="320" r="84" fill="#232838" stroke="${accent}" stroke-opacity="0.55" stroke-width="2"/>
    <path d="M190 760 C205 560, 285 485, 384 485 C483 485, 563 560, 578 760 Z" fill="#1D2230" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
    <path d="M322 490 L384 585 L446 490" fill="none" stroke="${accent}" stroke-opacity="0.7" stroke-width="3"/>
    <text x="384" y="348" text-anchor="middle" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="76" font-weight="600" fill="${accent}" fill-opacity="0.92">${escapeXml(initial)}</text>
  </g>

  <rect x="0" y="610" width="768" height="414" fill="url(#fadeBottom)"/>

  <!-- Top framing accent below UI overlay badges -->
  <text x="58" y="136" font-family="ui-monospace, Menlo, monospace" font-size="16" fill="${accent}" fill-opacity="0.72" letter-spacing="2.5">SEEDREAM CASTING SHEET</text>
  <text x="710" y="136" text-anchor="end" font-family="PingFang SC, sans-serif" font-size="16" fill="#94A3B8">${safeDrama}</text>

  <!-- Character typography -->
  <rect x="58" y="704" width="96" height="32" rx="6" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.55"/>
  <text x="106" y="726" text-anchor="middle" font-family="PingFang SC, sans-serif" font-size="16" font-weight="600" fill="${accent}">${safeRole}</text>

  <text x="58" y="800" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="64" font-weight="700" fill="#F8FAFC">${safeName}</text>
  <text x="58" y="848" font-family="PingFang SC, sans-serif" font-size="24" fill="#CBD5E1">${safeIdentity}</text>
  <line x1="58" y1="882" x2="710" y2="882" stroke="#334155" stroke-width="1"/>
  <text x="58" y="922" font-family="PingFang SC, sans-serif" font-size="20" fill="#94A3B8">${safeCostume}</text>
  <text x="58" y="958" font-family="ui-monospace, Menlo, monospace" font-size="15" fill="#64748B">ID: ${escapeXml(character.id)} · REF ANCHOR READY</text>
</svg>`;

  const fileName = `${character.id}_${Date.now()}.svg`;
  const absPath = path.join(dir, fileName);
  await fs.writeFile(absPath, svg, "utf-8");

  const relPath = `assets/characters/${fileName}`;
  return {
    localImagePath: relPath,
    imageUrl: buildAssetApiUrl(project.id, relPath),
  };
}

export async function generateEpisodeSceneImage(
  project: DramaProject,
  episode: Episode,
  settings: ProviderSettings
): Promise<CharacterImageResult> {
  const dir = getProjectAssetDir(project.id, "scenes");
  await fs.mkdir(dir, { recursive: true });

  if (settings.imageProvider === "mock") {
    await new Promise((r) => setTimeout(r, 350));
    const safeLoc = escapeXml((episode.primaryLocation || episode.title).slice(0, 26));
    const safeDrama = escapeXml(project.script?.title || project.title);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0E1522"/>
      <stop offset="50%" stop-color="#1A2232"/>
      <stop offset="100%" stop-color="#1E1812"/>
    </linearGradient>
    <radialGradient id="lamp" cx="68%" cy="32%" r="48%">
      <stop offset="0%" stop-color="#E5A03C" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#0E1522" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="960" height="540" fill="url(#sbg)"/>
  <rect width="960" height="540" fill="url(#lamp)"/>
  <rect x="36" y="36" width="888" height="468" fill="none" stroke="#E5A03C" stroke-opacity="0.28" stroke-width="1.5"/>
  <text x="64" y="84" font-family="ui-monospace, Menlo, monospace" font-size="16" fill="#E5A03C" letter-spacing="3">SCENE ANCHOR · EP ${String(episode.episodeNumber).padStart(2, "0")}</text>
  <text x="896" y="84" text-anchor="end" font-family="PingFang SC, sans-serif" font-size="16" fill="#94A3B8">${safeDrama}</text>
  <text x="480" y="268" text-anchor="middle" font-family="PingFang SC, Hiragino Sans GB, sans-serif" font-size="40" font-weight="700" fill="#F8FAFC">${safeLoc}</text>
  <text x="480" y="318" text-anchor="middle" font-family="PingFang SC, sans-serif" font-size="20" fill="#CBD5E1">全集统一主场景参考锚点 · 锁定空间陈设与电影光影</text>
</svg>`;
    const fileName = `${episode.id}_scene_${Date.now()}.svg`;
    await fs.writeFile(path.join(dir, fileName), svg, "utf-8");
    const relPath = `assets/scenes/${fileName}`;
    return {
      localImagePath: relPath,
      imageUrl: buildAssetApiUrl(project.id, relPath),
    };
  }

  const isArk = settings.imageProvider === "ark";
  const apiKey = isArk ? settings.arkApiKey : settings.openaiApiKey;
  const baseUrl = (isArk ? settings.arkBaseUrl : settings.openaiBaseUrl).replace(
    /\/+$/,
    ""
  );
  const model = isArk ? settings.arkImageModel : settings.openaiImageModel;

  if (!apiKey?.trim()) {
    throw new Error("未配置生图 API Key，无法生成主场景定妆图。");
  }

  const fullPrompt = [
    episode.sceneAnchorPrompt ||
      `${episode.primaryLocation || "电影室内主场景"}，全景空镜`,
    project.script?.visualBible ? `统一美术风格：${project.script.visualBible}` : "",
    "无人空镜电影布景参考图，锁定空间结构、光源与色调，无人物、无文字水印",
  ]
    .filter(Boolean)
    .join("；");

  const payload: Record<string, unknown> = {
    model,
    prompt: fullPrompt,
    size: "1024x1024",
    response_format: "url",
  };
  if (isArk) payload.watermark = false;

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`主场景图生图失败 (${res.status}): ${text.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    data?: Array<{ url?: string; b64_json?: string }>;
  };
  const first = json.data?.[0];
  if (!first) throw new Error("主场景生图 API 未返回图片数据");

  const fileName = `${episode.id}_scene_${Date.now()}.png`;
  const absPath = path.join(dir, fileName);

  if (first.b64_json) {
    await fs.writeFile(absPath, Buffer.from(first.b64_json, "base64"));
  } else if (first.url) {
    const imgRes = await fetch(first.url);
    if (!imgRes.ok) {
      throw new Error(`下载主场景图失败 (${imgRes.status})`);
    }
    await fs.writeFile(absPath, Buffer.from(await imgRes.arrayBuffer()));
  } else {
    throw new Error("主场景生图 API 返回结果缺少 url 或 b64_json");
  }

  const relPath = `assets/scenes/${fileName}`;
  return {
    localImagePath: relPath,
    imageUrl: buildAssetApiUrl(project.id, relPath),
    remoteImageUrl: first.url,
  };
}
