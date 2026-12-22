import type { AspectRatio, ProviderSettings } from "./types";

// 火山方舟在线推理刊例价，按模型 ID 精确匹配，不能用于推断接入点或套餐价格。
// 型号 https://docs.volcengine.com/docs/ark/model-list?lang=zh
// 输出规格及参考图上限 https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh
// 尺寸和帧率 https://docs.volcengine.com/docs/ark/video-generation-tutorial?lang=zh
export const PRICE_SOURCE = "https://docs.volcengine.com/docs/ark/model-pricing?lang=zh";
export const PRICE_CHECKED_AT = "2026-12-22";
const ARK_ON_DEMAND = "https://ark.cn-beijing.volces.com/api/v3";

// 仅列出工作台实际提交的 720p 和 2.5 的 480p 样片规格，单位元/百万 token。
const SEEDANCE = new Map([
  ["doubao-seedance-2-6-261215", { noVideo: 70, withVideo: 42, images: 30, draft: false }],
  ["doubao-seedance-2-5-260628", { noVideo: 70, withVideo: 42, images: 30, draft: true }],
  ["doubao-seedance-2-5-flash-261115", { noVideo: 46, withVideo: 28, images: 10, draft: false }],
  ["doubao-seedance-2-0-260128", { noVideo: 46, withVideo: 28, images: 9, draft: false }],
  ["doubao-seedance-2-0-fast-260128", { noVideo: 37, withVideo: 22, images: 9, draft: false }],
  ["doubao-seedance-2-0-mini-260615", { noVideo: 23, withVideo: 14, images: 9, draft: false }],
]);

export function maxReferenceImages(modelId: string): number {
  return SEEDANCE.get(modelId)?.images ?? 3;
}

export function supportsSeedanceDraft(modelId: string): boolean | undefined {
  return SEEDANCE.get(modelId)?.draft;
}

// 复用视频提交的独立地址 / 独立 Key 优先规则，不向前端传送地址或密钥。
export function seedanceBaseUrl(settings: ProviderSettings): string {
  return (
    settings.arkVideoBaseUrl?.trim() ||
    (settings.arkVideoApiKey?.trim() ? ARK_ON_DEMAND : settings.arkBaseUrl || "")
  ).replace(/\/+$/, "");
}

interface SeedanceOutput {
  duration: number;
  ratio: AspectRatio;
  resolution?: "720p" | "480p";
  width?: number;
  height?: number;
  fps?: number;
}

export function seedanceOutput(
  settings: ProviderSettings,
  ratio: AspectRatio,
  durationSec: number
): SeedanceOutput {
  const duration = Math.min(Math.max(Math.round(durationSec || 5), 4), 12);
  const model = SEEDANCE.get(settings.arkVideoModel);
  const draft = settings.seedanceDraftMode;
  if (!model || (draft && !model.draft) || !["9:16", "16:9"].includes(ratio)) {
    return { duration, ratio };
  }
  const [long, short] = draft ? [854, 480] : [1280, 720];
  return {
    duration,
    ratio,
    resolution: draft ? "480p" : "720p",
    width: ratio === "9:16" ? short : long,
    height: ratio === "9:16" ? long : short,
    fps: 24,
  };
}

// 保留公式产生的小数，汇总前不对单镜头的费用或 token 取整。
export function seedanceTokens(
  inputVideoSeconds: number,
  outputSeconds: number,
  width: number,
  height: number,
  fps: number
): number {
  return ((inputVideoSeconds + outputSeconds) * width * height * fps) / 1024;
}

interface Estimate {
  source?: string;
  reason?: string;
  costCny?: number;
}

export function estimateSeedance(
  settings: ProviderSettings,
  ratio: AspectRatio,
  durationSec: number,
  inputVideoSeconds = 0,
  adaptive = false
): SeedanceOutput & Estimate & { tokens?: number; cnyPerMillion?: number } {
  const output = seedanceOutput(settings, ratio, durationSec);
  const model = SEEDANCE.get(settings.arkVideoModel);
  if (adaptive) {
    return {
      ...output,
      width: undefined,
      height: undefined,
      reason: "自适应画幅，输出尺寸未知",
    };
  }
  if (settings.videoProvider !== "ark" || seedanceBaseUrl(settings) !== ARK_ON_DEMAND) {
    return { ...output, reason: "套餐或其他接口，无法确认方舟按量单价" };
  }
  if (!model) return { ...output, reason: "未核实该视频模型或接入点的单价" };
  if (!output.width || !output.height || !output.fps) {
    return { ...output, reason: "模型不支持所选样片模式，或画幅未知" };
  }
  if (!Number.isFinite(inputVideoSeconds) || inputVideoSeconds < 0) {
    return { ...output, reason: "输入视频时长未知" };
  }
  const tokens = seedanceTokens(
    inputVideoSeconds,
    output.duration,
    output.width,
    output.height,
    output.fps
  );
  // 项目只传文字和图片（包括上一镜尾帧）。未来支持参考视频时还需核对最低计费用量表。
  if (inputVideoSeconds > 0) {
    return {
      ...output,
      source: PRICE_SOURCE,
      tokens,
      cnyPerMillion: model.withVideo,
      reason: "含输入视频，未核实对应的最低计费 token 用量",
    };
  }
  return {
    ...output,
    source: PRICE_SOURCE,
    tokens,
    cnyPerMillion: model.noVideo,
    costCny: (tokens * model.noVideo) / 1_000_000,
  };
}

// 单张文生图、无图片输入，输出像素 ≤ 2.61M。价格单位为元/张。
// https://docs.volcengine.com/docs/ark/image-generation-tutorial?lang=zh
export const IMAGE_SIZE = "1024x1024";
const SEEDREAM = new Map([
  ["doubao-seedream-5-5-261028", 0.13],
  ["doubao-seedream-5-0-pro-260628", 0.30],
  ["doubao-seedream-5-0-flash-260915", 0.12],
  ["doubao-seedream-4-0-260415", 0.20],
  ["doubao-seedream-4-0-20260415", 0.20],
]);

export function estimateImage(
  settings: ProviderSettings,
  count: number
): Estimate & { cnyPerImage?: number } {
  if (
    settings.imageProvider !== "ark" ||
    settings.arkBaseUrl?.replace(/\/+$/, "") !== ARK_ON_DEMAND
  ) {
    return { reason: "套餐或其他接口，无法确认按量图片单价" };
  }
  const cnyPerImage = SEEDREAM.get(settings.arkImageModel);
  if (!cnyPerImage) return { reason: "未核实该生图模型或接入点的单价" };
  if (!Number.isSafeInteger(count) || count < 1) {
    return { source: PRICE_SOURCE, cnyPerImage, reason: "图片数量未知" };
  }
  return { source: PRICE_SOURCE, cnyPerImage, costCny: count * cnyPerImage };
}
