import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { hasCut, hasVideo } from "./assets";
import { inspectMedia } from "./media";
import type {
  AgentLogEntry,
  DramaProject,
  PipelineStage,
  ProjectSummary,
  ProviderSettings,
} from "./types";

const DATA_ROOT = path.join(process.cwd(), "data");
const PROJECTS_DIR = path.join(DATA_ROOT, "projects");
const SETTINGS_FILE = path.join(DATA_ROOT, "settings.json");

export async function ensureDataDirs() {
  await fs.mkdir(PROJECTS_DIR, { recursive: true });
}

export function getProjectDir(projectId: string) {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(PROJECTS_DIR, safeId);
}

export function getProjectAssetDir(projectId: string, subDir: string) {
  return path.join(getProjectDir(projectId), "assets", subDir);
}

export function getProjectFilePath(projectId: string) {
  return path.join(getProjectDir(projectId), "project.json");
}

export function buildAssetApiUrl(projectId: string, relativeAssetPath: string) {
  const normalized = relativeAssetPath.replace(/\\/g, "/").replace(/^\/+/, "");
  return `/api/assets/${encodeURIComponent(projectId)}/${normalized
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export function getDefaultSettings(): ProviderSettings {
  const aiMode = (process.env.AI_MODE || "mock").toLowerCase();
  const hasArkKey = Boolean(process.env.ARK_API_KEY?.trim());
  const hasOpenAiKey = Boolean(process.env.OPENAI_API_KEY?.trim());

  const defaultLlm: ProviderSettings["llmProvider"] =
    aiMode === "ark" && hasArkKey
      ? "ark"
      : aiMode === "openai" && hasOpenAiKey
        ? "openai"
        : "mock";

  const defaultImage: ProviderSettings["imageProvider"] =
    aiMode === "ark" && hasArkKey
      ? "ark"
      : aiMode === "openai" && hasOpenAiKey
        ? "openai"
        : "mock";

  const defaultVideo: ProviderSettings["videoProvider"] =
    aiMode === "ark" && hasArkKey ? "ark" : "mock";

  return {
    llmProvider: defaultLlm,
    imageProvider: defaultImage,
    videoProvider: defaultVideo,
    ttsProvider: "none",

    arkApiKey: process.env.ARK_API_KEY || "",
    arkBaseUrl: process.env.ARK_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3",
    arkLlmModel: process.env.ARK_LLM_MODEL || "doubao-1-5-pro-32k-250115",
    arkImageModel: process.env.ARK_IMAGE_MODEL || "doubao-seedream-5-5-261028",
    arkVideoModel: process.env.ARK_VIDEO_MODEL || "doubao-seedance-2-5-260628",
    arkVideoApiKey: process.env.ARK_VIDEO_API_KEY || "",
    arkVideoBaseUrl: process.env.ARK_VIDEO_BASE_URL || "",

    openaiApiKey: process.env.OPENAI_API_KEY || "",
    openaiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    openaiLlmModel: process.env.OPENAI_LLM_MODEL || "gpt-4o-mini",
    openaiImageModel: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
    openaiTtsModel: process.env.OPENAI_TTS_MODEL || "tts-1",
    openaiTtsVoice: process.env.OPENAI_TTS_VOICE || "alloy",

    generateAudio: true,
    useCharacterReference: true,
    useSceneAnchor: true,
    enableFrameContinuity: false,
    seedanceDraftMode: false,
    burnSubtitles: true,
    transitionType: "fade",
    transitionDuration: 0.4,
  };
}

export async function loadSettings(): Promise<ProviderSettings> {
  await ensureDataDirs();
  const defaults = getDefaultSettings();
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<ProviderSettings>;
    return {
      ...defaults,
      ...parsed,
      arkApiKey: parsed.arkApiKey ?? defaults.arkApiKey,
      arkVideoApiKey: parsed.arkVideoApiKey ?? defaults.arkVideoApiKey,
      arkVideoBaseUrl: parsed.arkVideoBaseUrl ?? defaults.arkVideoBaseUrl,
      openaiApiKey: parsed.openaiApiKey ?? defaults.openaiApiKey,
    };
  } catch {
    return defaults;
  }
}

export async function saveSettings(
  patch: Partial<ProviderSettings>
): Promise<ProviderSettings> {
  await ensureDataDirs();
  const current = await loadSettings();
  const next: ProviderSettings = {
    ...current,
    ...patch,
  };
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

export function maskSettingsForClient(settings: ProviderSettings) {
  return {
    ...settings,
    arkApiKeyConfigured: Boolean(settings.arkApiKey?.trim()),
    arkVideoApiKeyConfigured: Boolean(settings.arkVideoApiKey?.trim()),
    openaiApiKeyConfigured: Boolean(settings.openaiApiKey?.trim()),
    arkApiKey: settings.arkApiKey ? maskSecret(settings.arkApiKey) : "",
    arkVideoApiKey: settings.arkVideoApiKey
      ? maskSecret(settings.arkVideoApiKey)
      : "",
    openaiApiKey: settings.openaiApiKey ? maskSecret(settings.openaiApiKey) : "",
  };
}

function maskSecret(val: string) {
  const trimmed = val.trim();
  if (trimmed.length <= 8) return "••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function createId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(4).toString("hex")}`;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  await ensureDataDirs();
  const entries = await fs.readdir(PROJECTS_DIR, { withFileTypes: true });
  const summaries: ProjectSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const project = await getProject(entry.name);
    if (!project) continue;
    const totalShots = project.episodes.reduce((sum, ep) => sum + ep.shots.length, 0);
    const completedShots = project.episodes.reduce(
      (sum, ep) =>
        sum + ep.shots.filter(hasVideo).length,
      0
    );
    const hasComposedVideo = project.episodes.some(
      (ep) => hasCut(ep.composed)
    );

    summaries.push({
      id: project.id,
      title: project.title,
      genre: project.genre,
      aspectRatio: project.aspectRatio,
      currentStage: project.currentStage,
      characterCount: project.characters.length,
      episodeCount: project.episodes.length,
      completedShots,
      totalShots,
      hasComposedVideo,
      updatedAt: project.updatedAt,
    });
  }

  return summaries.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function getProject(projectId: string): Promise<DramaProject | null> {
  let project: DramaProject;
  try {
    const raw = await fs.readFile(getProjectFilePath(projectId), "utf-8");
    project = JSON.parse(raw) as DramaProject;
  } catch {
    return null;
  }
  return inspectMedia(project);
}

export async function saveProject(project: DramaProject): Promise<DramaProject> {
  await ensureDataDirs();
  const dir = getProjectDir(project.id);
  await fs.mkdir(dir, { recursive: true });
  project.updatedAt = new Date().toISOString();
  const target = getProjectFilePath(project.id);
  const temp = target + "." + crypto.randomUUID() + ".tmp";
  await fs.writeFile(temp, JSON.stringify(project, null, 2), { flag: "wx" });
  await fs.rename(temp, target);
  return project;
}

export async function deleteProject(projectId: string): Promise<boolean> {
  try {
    await fs.rm(getProjectDir(projectId), { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export async function createProject(input: {
  title?: string;
  premise: string;
  genre: string;
  visualStyle: string;
  aspectRatio: "9:16" | "16:9";
  episodeCount: number;
  shotsPerEpisode: number;
}): Promise<DramaProject> {
  const now = new Date().toISOString();
  const id = createId("drama");
  const title =
    input.title?.trim() ||
    input.premise.trim().slice(0, 14).replace(/[，。！？\s]+$/g, "") ||
    "未命名短剧";

  const project: DramaProject = {
    id,
    title,
    premise: input.premise.trim(),
    genre: input.genre,
    visualStyle: input.visualStyle,
    aspectRatio: input.aspectRatio,
    episodeCount: Math.min(Math.max(input.episodeCount, 1), 10),
    shotsPerEpisode: Math.min(Math.max(input.shotsPerEpisode, 2), 12),
    currentStage: "script",
    script: null,
    characters: [],
    episodes: [],
    logs: [
      {
        id: createId("log"),
        timestamp: now,
        stage: "system",
        level: "info",
        message: `创建短剧项目「${title}」（${input.aspectRatio} · ${input.genre} · 规划 ${input.episodeCount} 集）`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return saveProject(project);
}

export function appendLog(
  project: DramaProject,
  stage: PipelineStage | "system",
  level: AgentLogEntry["level"],
  message: string,
  detail?: string
) {
  project.logs.unshift({
    id: createId("log"),
    timestamp: new Date().toISOString(),
    stage,
    level,
    message,
    detail,
  });
  if (project.logs.length > 150) {
    project.logs = project.logs.slice(0, 150);
  }
}
