import type { CharacterProfile, ComposedOutput, Episode, ProviderSettings, ShotItem } from "./types";

export function hasVideo(shot: ShotItem) {
  return shot.videoStatus === "completed" && !!shot.localVideoPath && shot.videoAvailable !== false;
}

export function hasCut(cut?: ComposedOutput) {
  return cut?.status === "completed" && !!cut.localVideoPath && cut.videoAvailable !== false;
}

export function pendingId(shot: ShotItem) {
  // Old projects saved queued tasks in videoTaskId, which now belongs to the selected version.
  return shot.pendingTaskId || (
    shot.videoStatus === "queued" || shot.videoStatus === "generating"
      ? shot.videoTaskId : undefined
  );
}

export function needsPortrait(ch: CharacterProfile, settings: ProviderSettings) {
  return !ch.imageAvailable && !(settings.imageProvider === "mock" && ch.mockPreview);
}

export function needsScene(ep: Episode, settings: ProviderSettings) {
  return !ep.sceneImageAvailable && !(settings.imageProvider === "mock" && ep.mockScenePreview);
}

export function imageModel(s: ProviderSettings) {
  if (s.imageProvider === "mock") return "Mock · 本地 SVG";
  return s.imageProvider === "ark" ? `方舟 · ${s.arkImageModel}` : `OpenAI 兼容 · ${s.openaiImageModel}`;
}

export function videoSource(input: ShotItem["videoInput"]) {
  if (!input) return "生成来源及参考未知";
  const mode = { first_frame: "前镜尾帧", reference: "图片参考", text: "纯文本", mock: "本地演示" }[input.mode];
  return `${input.provider} · ${input.model} · ${mode}`;
}
