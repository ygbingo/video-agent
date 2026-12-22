import { hasCut, hasVideo, imageModel, needsPortrait, needsScene, pendingId } from "./assets";
import { planShotReferences } from "./references";
import { estimateImage, estimateSeedance, IMAGE_SIZE, PRICE_CHECKED_AT, supportsSeedanceDraft } from "./seedance";
import { characterImpact, sceneImpact, videoImpact } from "./versions";
import type { DramaProject, Episode, ProviderSettings, ShotItem } from "./types";

export const actions = [
  "script", "characters", "episodes", "scene", "storyboard", "optimize_prompts",
  "videos", "compose", "auto",
] as const;

export interface RunRequest {
  action: (typeof actions)[number];
  episodeId?: string;
  characterId?: string;
  shotId?: string;
  forceRegenerate?: boolean;
}

interface EstimateLine {
  label: string;
  model: string;
  detail: string;
  costCny?: number;
  local?: boolean;
  source?: string;
}

export interface Estimate {
  heading: string;
  lines: EstimateLine[];
  notes: string[];
  totalCny?: number;
  subtotalCny?: number;
  localOnly: boolean;
  priceDate: string;
  staged: boolean;
}

export function episodeFor(project: DramaProject, id?: string) {
  const episode = project.episodes.find((e) => e.id === (id || project.activeEpisodeId));
  if (id && !episode) throw new Error("未找到指定分集，请刷新项目");
  return episode || project.episodes[0];
}

export function videoTargets(ep: Episode, req: RunRequest) {
  return ep.shots.filter((shot) => req.shotId ? shot.id === req.shotId
    : req.forceRegenerate || !hasVideo(shot) || !!pendingId(shot));
}

// One-click generation and its preview share skip rules. Never redraw a selected
// asset just because another portrait is missing.
export function autoPlan(p: DramaProject, ep: Episode | undefined, s: ProviderSettings) {
  const storyboard = !ep?.shots.length;
  const script = (!p.script || !p.characters.length) && storyboard;
  const videos = ep ? videoTargets(ep, { action: "auto" }) : [];
  const needsVideos = storyboard || videos.length > 0;
  const portraits = p.characters.filter((c) => s.useCharacterReference && needsPortrait(c, s));
  const scene = s.useSceneAnchor && (!ep || needsScene(ep, s));
  const compose = needsVideos || !hasCut(ep?.composed) || !!ep?.composed?.stale;
  // When a model will determine a subsequent paid quantity, review the actual
  // storyboard before any media work. Mock-only projects still run end to end.
  const staged = (script && s.useCharacterReference && s.imageProvider !== "mock") ||
    (storyboard && (s.videoProvider !== "mock" || s.ttsProvider === "openai"));
  return { script, episodes: !p.episodes.length, storyboard, portraits, scene, videos, compose, staged };
}

export function buildEstimate(p: DramaProject, s: ProviderSettings, req: RunRequest): Estimate {
  const { action, characterId, shotId } = req;
  const ep = episodeFor(p, req.episodeId);
  const auto = action === "auto" ? autoPlan(p, ep, s) : undefined;
  const lines: EstimateLine[] = [];
  const notes: string[] = [];
  const llm = s.llmProvider === "mock" ? "Mock · 本地模板"
    : s.llmProvider === "ark" ? `方舟 · ${s.arkLlmModel}` : `OpenAI 兼容 · ${s.openaiLlmModel}`;
  function text(label: string, detail: string) {
    lines.push({ label: "文本 · " + label, model: llm, detail, local: s.llmProvider === "mock" });
  }
  function images(label: string, count?: number) {
    const price = count && s.imageProvider !== "mock" ? estimateImage(s, count) : undefined;
    lines.push({
      label: "图像 · " + label, model: imageModel(s), local: s.imageProvider === "mock",
      detail: [count ? `${count} 张` : "数量待剧本确定", s.imageProvider !== "mock" && IMAGE_SIZE.replace("x", "×"),
        price?.cnyPerImage && `¥${price.cnyPerImage}/张`, price?.reason].filter(Boolean).join(" · "),
      costCny: price?.costCny, source: price?.source,
    });
  }
  if (action === "script" || auto?.script) {
    text("剧本与角色", "1 次");
    if (p.script || p.characters.length) notes.push("重写剧本前保留项目快照。原有分镜可能需要重新绑定角色。");
  }
  if (action === "episodes" || auto?.episodes) {
    text("分集大纲", `1 次 · 规划 ${p.episodeCount} 集`);
    if (p.episodes.length) notes.push("新大纲会替换全部分集，原分镜、视频和成片可从项目快照恢复。");
  }
  if (action === "storyboard" || auto?.storyboard) {
    text("分镜", `计划 ${p.shotsPerEpisode} 镜 · ${s.llmProvider === "mock" ? "1 次" : "2–3 次，含审稿与可选精修"}`);
    if (ep?.shots.length) notes.push("本集分镜将重拆，原分镜、视频和成片可从项目快照恢复。");
  }
  if (!auto && !ep && !["script", "characters", "episodes"].includes(action)) {
    throw new Error("请先生成分集大纲");
  }
  if (shotId && !ep?.shots.some((shot) => shot.id === shotId)) throw new Error("未找到指定镜头");
  if (action === "optimize_prompts" && ep) {
    if (!ep.shots.length) throw new Error("请先生成分镜");
    text("运镜优化", shotId ? "选中镜头 1 次" : `${ep.shots.length} 镜，每镜 1 次`);
    notes.push("只更新运镜提示，现有视频不变。");
  }
  if (action === "characters" || auto) {
    const targets = auto?.portraits ?? p.characters.filter((ch) => !characterId || ch.id === characterId);
    if (auto?.script && s.useCharacterReference && !p.characters.length) images("人物定妆");
    else if (targets.length) {
      images(targets.map((c) => c.name).join("、") + " · 定妆", targets.length);
      notes.push(characterImpact(p, characterId));
    } else if (!auto) throw new Error("没有可生成定妆的角色");
  }
  if (action === "scene" || auto?.scene) {
    images("主场景", 1);
    if (ep) notes.push(sceneImpact(ep));
  }
  const targets = auto?.videos ?? (action === "videos" && ep ? videoTargets(ep, req) : []);
  const videoModel = s.videoProvider === "mock" ? "Mock · FFmpeg" : `方舟 · ${s.arkVideoModel}`;
  let newVideos = 0;
  function addVideo(episode: Episode, shot: ShotItem) {
    const label = `视频 · #${shot.shotNumber}`;
    const pending = pendingId(shot);
    if (pending && !req.forceRegenerate) {
      if (s.videoProvider !== "ark") throw new Error("尚有方舟任务，请先切回方舟续查，或明确选择重绘。");
      lines.push({ label, model: shot.pendingInput?.model || "原任务模型未知", detail: "仅续查已提交任务，不新建。原任务费用未知。" });
      return;
    }
    if (pending) notes.push(`#${shot.shotNumber} 会新建任务，原任务不会取消，仍可能产生费用。`);
    newVideos++;
    if (s.videoProvider === "mock") {
      lines.push({ label, model: videoModel, local: true, detail: `1 段 · ${Math.max(3, Math.min(8, shot.durationSec || 5))} 秒` });
      return;
    }
    if (s.seedanceDraftMode && supportsSeedanceDraft(s.arkVideoModel) === false) {
      throw new Error(`当前视频模型 ${s.arkVideoModel} 不支持样片模式（Draft），请在模型设置中关闭样片模式或切换支持样片的模型。`);
    }
    const plan = planShotReferences(p, episode, shot, s);
    const adaptive = !!plan.previous || (plan.canRelay && targets.some((v) => v.shotNumber === shot.shotNumber - 1));
    // Tail frames are still images. This provider sends no input video.
    const price = estimateSeedance(s, p.aspectRatio, shot.durationSec, 0, adaptive);
    const detail = [
      `1 段 · 输出 ${price.duration} 秒`,
      price.width && price.height && price.fps && `${price.width}×${price.height} · ${price.fps} fps`,
      price.tokens != null && `约 ${price.tokens.toLocaleString("zh-CN")} token`,
      price.cnyPerMillion && `¥${price.cnyPerMillion}/百万 token`,
      price.reason, plan.previous ? "上一镜尾帧" : plan.images.map((i) => i.label).join("、"),
      ...plan.warnings,
    ].filter(Boolean).join(" · ");
    lines.push({ label, model: videoModel, detail, costCny: price.costCny, source: price.source });
  }
  if (auto?.storyboard) {
    lines.push({ label: "视频 · 待分镜", model: videoModel, local: s.videoProvider === "mock",
      detail: `计划 ${p.shotsPerEpisode} 镜，实际数量、时长和参考输入待定` });
  } else if (ep && targets.length) {
    for (const shot of targets) addVideo(ep, shot);
    if (action === "videos") notes.push(videoImpact(ep, shotId));
    else if (ep.composed) notes.push("保留原片段与成片。镜头全部就绪后，将用当前片段重新合成。");
  }
  if (newVideos || auto?.storyboard) {
    notes.push(s.videoProvider === "mock" ? "本地演示只渲染预览，不使用定妆图。" :
      `${p.aspectRatio} · ${s.seedanceDraftMode ? "草稿" : "正式"} · 原生音频${s.generateAudio ? "开" : "关"} · 人物参考${s.useCharacterReference ? "开" : "关"} · 场景参考${s.useSceneAnchor ? "开" : "关"} · 尾帧接力${s.enableFrameContinuity ? "开" : "关"}。输入视频 0 秒，参考图和尾帧均为图片。参考仅用于引导，无法保证跨镜一致。`);
    if (auto && (auto.scene || auto.portraits.length)) notes.push("参考状态按当前素材显示。自动流程先补缺图，已有镜头不会随定妆重绘。");
  }
  if (action === "compose" || auto?.compose) {
    const shots = auto?.storyboard ? undefined : ep?.shots.filter((v) => auto || hasVideo(v));
    if (shots && !shots.length) throw new Error("没有可合成的本地片段");
    const count = shots?.filter((v) => v.dialogue?.trim()).length;
    if (s.ttsProvider !== "none" && count !== 0) {
      lines.push({ label: "音频 · 配音", model: s.ttsProvider === "mock" ? "Mock · macOS"
        : `OpenAI 兼容 · ${s.openaiTtsModel || "tts-1"} · ${s.openaiTtsVoice || "alloy"}`,
        detail: count == null ? "待分镜确定台词数量" : `${count} 段台词，每段 1 次`, local: s.ttsProvider === "mock" });
    }
    lines.push({ label: "合成", model: "本地 FFmpeg", local: true,
      detail: [shots ? `${shots.length} 段` : "片段数待定", s.transitionType === "fade" ? `淡入淡出 ${s.transitionDuration} 秒` : "硬切",
        s.burnSubtitles ? "硬字幕" : "外挂字幕", s.ttsProvider === "none" ? "不加配音" : null].filter(Boolean).join(" · ") });
    if (ep?.composed?.videoUrl) notes.push("重新合成后保留原成片与字幕。");
    if (shots && ep && shots.length < ep.shots.length) notes.push(`缺少 ${ep.shots.length - shots.length} 镜，将只合成可用片段。`);
  }
  if (!lines.length) throw new Error("本次无需生成，已有素材可用。");
  if (auto?.staged) notes.unshift("本次仅执行文本步骤。得到实际分镜后，会重新列出媒体数量和费用，确认后继续。");
  const remote = lines.filter((l) => !l.local);
  const priced = remote.filter((l) => l.costCny != null);
  const subtotal = priced.reduce((sum, line) => sum + line.costCny!, 0);
  return {
    heading: [auto ? "一键成片" : "生成确认", ep && !["script", "characters", "episodes"].includes(action) && `第 ${ep.episodeNumber} 集`].filter(Boolean).join(" · "),
    lines, notes, staged: !!auto?.staged, localOnly: !remote.length, priceDate: PRICE_CHECKED_AT,
    totalCny: remote.length > 0 && priced.length === remote.length ? subtotal : undefined,
    subtotalCny: priced.length ? subtotal : undefined,
  };
}
