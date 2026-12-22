import type { CharacterVersion, SceneVersion, VideoVersion } from "./versions";

export type PipelineStage =
  | "script"
  | "characters"
  | "episodes"
  | "storyboard"
  | "videos"
  | "compose";

export type AspectRatio = "9:16" | "16:9";

export type AssetStatus = "idle" | "queued" | "generating" | "completed" | "failed";

export interface ProviderSettings {
  llmProvider: "mock" | "ark" | "openai";
  imageProvider: "mock" | "ark" | "openai";
  videoProvider: "mock" | "ark";
  ttsProvider: "none" | "openai" | "mock";

  // Volcengine Ark (火山方舟)
  arkApiKey: string;
  arkBaseUrl: string;
  arkLlmModel: string;
  arkImageModel: string;
  arkVideoModel: string;
  // Optional separate credentials/endpoint for Seedance video (e.g. Agent Plan for LLM+Image + pay-as-you-go /api/v3 for Video)
  arkVideoApiKey: string;
  arkVideoBaseUrl: string;

  // OpenAI compatible
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiLlmModel: string;
  openaiImageModel: string;
  openaiTtsModel: string;
  openaiTtsVoice: string;

  // Seedance & Compose options
  generateAudio: boolean;
  useCharacterReference: boolean;
  useSceneAnchor: boolean;
  enableFrameContinuity: boolean;
  seedanceDraftMode: boolean;
  burnSubtitles: boolean;
  transitionType: "none" | "fade";
  transitionDuration: number;
}

export interface ScriptBible {
  title: string;
  logline: string;
  worldSetting: string;
  visualBible: string; // Global visual prompt suffix/prefix to unify cinematography
  tone: string;
  storyArc: string;
  targetAudience: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: string; // 主角 / 反派 / 配角
  ageAndIdentity: string;
  personality: string;
  appearancePrompt: string; // Detailed visual anchor for Seedream + Seedance consistency
  costumeNotes: string;
  accentColor: string; // Hex color for studio UI & mock rendering
  imageStatus: AssetStatus;
  imageUrl?: string; // API URL exposed to frontend, e.g. /api/assets/...
  remoteImageUrl?: string; // Remote URL returned by Seedream (usable directly as Seedance reference_image)
  localImagePath?: string; // Relative path under data/projects/<projectId>/
  imageError?: string;
  imageSource?: string;
  imageCreatedAt?: string;
  imageAvailable?: boolean;
  mockPreview?: boolean;
  imageRemoteOnly?: boolean;
  imageVersions?: CharacterVersion[];
}

export type ShotBeatType =
  | "hook"
  | "escalate"
  | "turn"
  | "payoff"
  | "cliffhanger";

export type DialogueMode = "spoken" | "voiceover" | "silent";

export type ContinuityMode = "scene_ref" | "continue_prev_frame";

export interface VideoInputRecord {
  provider: string;
  model: string;
  mode: "first_frame" | "reference" | "text" | "mock";
  references: string[];
  referencePaths?: string[];
  previousVideoPath?: string;
  warnings: string[];
}

export interface ShotItem {
  id: string;
  shotNumber: number;
  title: string;
  beatType?: ShotBeatType; // 4拍爽感节拍：钩子 / 压迫升级 / 底牌触发 / 反杀爽点 / 结尾卡点
  shotSize: string; // 特写 / 近景 / 中景 / 全景 / 大远景
  cameraMovement: string; // 推镜头 / 拉镜头 / 缓摇 / 跟拍 / 固定机位 / 环绕
  durationSec: number; // 4 | 5 | 6 | 8
  location: string;
  lightingAndMood: string;
  characterIds: string[];
  visualPrompt: string; // Rich visual description for Seedance
  seedancePrompt?: string; // Motion/camera-optimized S-A-C-S + timeline prompt for Seedance 2.5
  dialogue: string; // Spoken line or narration
  dialogueMode?: DialogueMode; // spoken: 开口口型同步 | voiceover: 画外旁白 | silent: 纯动作
  continuityMode?: ContinuityMode; // continue_prev_frame: 截取上一镜尾帧作为首帧接力
  speakerName?: string;
  audioPrompt: string; // Ambience / SFX / BGM cue
  videoStatus: AssetStatus;
  videoTaskId?: string; // Volcengine Ark task id for resumable polling
  videoUrl?: string; // Frontend playable URL /api/assets/...
  remoteVideoUrl?: string;
  lastFrameUrl?: string; // Official Volcengine cloud last_frame_url returned by return_last_frame: true
  localVideoPath?: string;
  ttsAudioPath?: string;
  videoError?: string;
  videoInput?: VideoInputRecord;
  completionTokens?: number;
  videoAvailable?: boolean;
  videoVersions?: VideoVersion[];
  videoWarning?: string;
  pendingTaskId?: string;
  pendingInput?: VideoInputRecord;
  updatedAt?: string;
}

export interface ComposedOutput {
  status: AssetStatus;
  source?: string;
  stale?: boolean;
  shotPaths?: string[];
  videoAvailable?: boolean;
  videoUrl?: string;
  localVideoPath?: string;
  subtitleUrl?: string;
  vttUrl?: string;
  localSubtitlePath?: string;
  durationSec?: number;
  composedAt?: string;
  error?: string;
  options?: {
    burnSubtitles: boolean;
    transitionType: "none" | "fade";
    transitionDuration: number;
    ttsProvider: "none" | "openai" | "mock";
  };
}

export interface StoryboardQualityReview {
  score: number;
  summary: string;
  issues: string[];
  refined: boolean;
  reviewedAt: string;
}

export interface Episode {
  id: string;
  episodeNumber: number;
  title: string;
  primaryLocation?: string; // 本集唯一核心封闭主场景（杜绝频繁转场）
  sceneAnchorPrompt?: string; // 主场景空镜提示词（用于 Seedream 生成场景锚点图）
  sceneImageStatus?: AssetStatus;
  sceneImageUrl?: string;
  remoteSceneImageUrl?: string;
  localSceneImagePath?: string;
  sceneImageError?: string;
  sceneImageSource?: string;
  sceneImageCreatedAt?: string;
  sceneImageAvailable?: boolean;
  mockScenePreview?: boolean;
  sceneRemoteOnly?: boolean;
  sceneImageVersions?: SceneVersion[];
  hook: string; // 黄金三秒开场钩子
  synopsis: string;
  payoffMoment?: string; // 本集必给的当场反杀/反转爽点
  cliffhanger: string; // 结尾卡点悬念
  featuredCharacterIds: string[];
  shots: ShotItem[];
  qualityReview?: StoryboardQualityReview;
  composed?: ComposedOutput;
  composedVersions?: ComposedOutput[];
}

export interface AgentLogEntry {
  id: string;
  timestamp: string;
  stage: PipelineStage | "system";
  level: "info" | "success" | "warn" | "error";
  message: string;
  detail?: string;
}

export interface DramaProject {
  id: string;
  title: string;
  premise: string;
  genre: string;
  visualStyle: string;
  aspectRatio: AspectRatio;
  episodeCount: number;
  shotsPerEpisode: number;
  currentStage: PipelineStage;
  activeEpisodeId?: string;
  script: ScriptBible | null;
  characters: CharacterProfile[];
  episodes: Episode[];
  logs: AgentLogEntry[];
  revisions?: { id: string; label: string; savedAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  title: string;
  genre: string;
  aspectRatio: AspectRatio;
  currentStage: PipelineStage;
  characterCount: number;
  episodeCount: number;
  completedShots: number;
  totalShots: number;
  hasComposedVideo: boolean;
  updatedAt: string;
}
