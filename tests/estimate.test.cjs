const test = require("node:test");
const assert = require("node:assert/strict");
const { buildEstimate } = require("../src/lib/estimate.ts");

const settings = {
  llmProvider: "ark", imageProvider: "ark", videoProvider: "ark", ttsProvider: "none",
  arkBaseUrl: "https://ark.cn-beijing.volces.com/api/v3", arkLlmModel: "fixture-llm",
  arkVideoModel: "doubao-seedance-2-5-260628", arkImageModel: "doubao-seedream-5-5-261028",
  useCharacterReference: true, useSceneAnchor: true, generateAudio: true,
};

function project() {
  return {
    script: {}, aspectRatio: "9:16", activeEpisodeId: "b", episodeCount: 2, shotsPerEpisode: 2,
    characters: [
      { id: "a", name: "甲", imageAvailable: true, localImagePath: "a.png" },
      { id: "b", name: "乙", imageAvailable: false },
    ],
    episodes: [
      { id: "a", episodeNumber: 1, shots: [{ id: "other", shotNumber: 1, durationSec: 8 }] },
      {
        id: "b", episodeNumber: 2, sceneImageAvailable: true, localSceneImagePath: "scene.png",
        shots: [
          { id: "one", shotNumber: 1, durationSec: 4, characterIds: ["a"], dialogue: "走。",
            videoStatus: "completed", localVideoPath: "one.mp4" },
          { id: "two", shotNumber: 2, durationSec: 5, characterIds: ["a"], dialogue: "等等。", videoStatus: "idle" },
        ],
      },
    ],
  };
}

test("一键成片只补缺失定妆和当前集未完成镜头，已知项可合计", () => {
  const p = project();
  const before = structuredClone(p);
  const estimate = buildEstimate(p, settings, { action: "auto" });
  assert.equal(estimate.staged, false);
  assert.equal(estimate.lines.length, 3);
  const [image, video, compose] = estimate.lines;
  assert.match(image.label, /乙/);
  assert.doesNotMatch(image.label, /甲/);
  assert.equal(image.costCny, 0.13);
  assert.match(video.label, /#2/);
  assert.equal(video.costCny, 7.56);
  assert.equal(compose.local, true);
  assert.equal(estimate.totalCny, 0.13 + 7.56);
  assert.deepEqual(p, before);

  // 0/2 定妆、2/2 镜头且成片可用时，不向用户重复估算已有视频。
  p.characters[0].imageAvailable = false;
  const episode = p.episodes[1];
  Object.assign(episode.shots[1], { videoStatus: "completed", localVideoPath: "two.mp4" });
  episode.composed = { status: "completed", localVideoPath: "cut.mp4" };
  const missingPortraits = buildEstimate(p, settings, { action: "auto" });
  assert.equal(missingPortraits.lines.length, 1);
  assert.equal(missingPortraits.totalCny, 0.26);
});

test("新项目先确认文本阶段，角色数和镜头时长待定时不猜总价", () => {
  const p = { ...project(), script: null, characters: [], episodes: [], activeEpisodeId: undefined };
  const estimate = buildEstimate(p, settings, { action: "auto" });
  assert.equal(estimate.staged, true);
  const text = estimate.lines.filter((line) => line.model.includes("fixture-llm"));
  assert.equal(text.length, 3);
  assert.ok(text.every((line) => line.costCny === undefined));
  assert.equal(estimate.lines.find((line) => line.label.includes("人物")).costCny, undefined);
  assert.equal(estimate.lines.find((line) => line.label.includes("视频")).costCny, undefined);
  assert.equal(estimate.totalCny, undefined);
});

test("配音只计入本次可合成的台词，音频和自定义图像费用未知时仅列已知小计", () => {
  const p = project();
  const mixed = {
    ...settings, imageProvider: "openai", openaiImageModel: "fixture-image",
    ttsProvider: "openai", openaiTtsModel: "fixture-tts", openaiTtsVoice: "voice",
  };
  const auto = buildEstimate(p, mixed, { action: "auto" });
  assert.equal(auto.lines.find((line) => line.model.includes("fixture-image")).costCny, undefined);
  const audio = auto.lines.find((line) => line.model.includes("fixture-tts"));
  assert.match(audio.detail, /2 段/);
  assert.equal(audio.costCny, undefined);
  assert.equal(auto.subtotalCny, 7.56);
  assert.equal(auto.totalCny, undefined);
  const compose = buildEstimate(p, mixed, { action: "compose" });
  assert.match(compose.lines.find((line) => line.model.includes("fixture-tts")).detail, /1 段/);
  assert.equal(compose.subtotalCny, undefined);
  p.episodes[1].shots[0].dialogue = "  ";
  assert.equal(buildEstimate(p, mixed, { action: "compose" }).localOnly, true);
});

test("跨集单镜重绘按指定片段计价并提示衔接、成片影响，错误目标不回落到其他集", () => {
  const p = project();
  p.activeEpisodeId = "a";
  p.episodes[1].shots[1].continuityMode = "continue_prev_frame";
  p.episodes[1].composed = { status: "completed", localVideoPath: "cut.mp4" };
  const req = { action: "videos", episodeId: "b", shotId: "one", forceRegenerate: true };
  const estimate = buildEstimate(p, settings, req);
  assert.equal(estimate.lines.length, 1);
  assert.equal(estimate.totalCny, 6.048);
  assert.match(estimate.notes.join(""), /#2.*成片/);
  assert.throws(() => buildEstimate(p, settings, { ...req, episodeId: "missing" }));
  assert.throws(() => buildEstimate(p, settings, { ...req, shotId: "other" }));
});

test("续查新旧任务不重复计价，明确重绘才估算新任务并提示旧任务影响", () => {
  const p = project();
  const shot = p.episodes[1].shots[1];
  const req = { action: "videos", shotId: "two" };
  Object.assign(shot, { videoStatus: "queued", videoTaskId: "legacy" });
  assert.equal(buildEstimate(p, settings, req).totalCny, undefined);
  Object.assign(shot, {
    videoStatus: "idle", videoTaskId: undefined, pendingTaskId: "pending",
    pendingInput: { model: "original-model" },
  });
  const resumed = buildEstimate(p, settings, req);
  assert.equal(resumed.lines[0].model, "original-model");
  assert.equal(resumed.lines[0].costCny, undefined);
  const redraw = buildEstimate(p, settings, { ...req, forceRegenerate: true });
  assert.equal(redraw.lines[0].costCny, 7.56);
  assert.match(redraw.notes.join(""), /原任务/);
});

test("确认弹窗注明估算、未知耗时和未知合计；素材栏区分旧项目 0/3、6/6 与成片", () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { EstimateDialog } = require("../src/components/EstimateDialog.tsx");
  const { AssetSummary } = require("../src/components/AssetSummary.tsx");
  const p = project();
  const estimate = buildEstimate(p, { ...settings, imageProvider: "openai", openaiImageModel: "custom-image" }, { action: "auto" });
  const dialog = renderToStaticMarkup(createElement(EstimateDialog, { estimate }));
  assert.match(dialog, /估算，非账单/);
  assert.match(dialog, /费用未知/);
  assert.match(dialog, /已知项目小计 约 ¥7.56/);
  assert.match(dialog, /总费用估算[^]*?>未知</);
  assert.match(dialog, /预计耗时未知/);
  assert.doesNotMatch(dialog, /¥0\b/);

  p.characters = ["甲", "乙", "丙"].map((name) => ({ name, imageStatus: "idle" }));
  const ep = p.episodes[1];
  ep.shots = Array.from({length: 6}, (_, i) => ({ videoStatus: "completed", localVideoPath: i + ".mp4" }));
  ep.composed = { status: "completed", localVideoPath: "cut.mp4" };
  p.episodes = [ep];
  const summary = renderToStaticMarkup(createElement(AssetSummary, { project: p, episode: ep }));
  assert.match(summary, /全剧可用定妆 [^]*?>0\/3</);
  assert.match(summary, /全剧已生成镜头 [^]*?>6\/6</);
  assert.match(summary, /本集成片 [^]*?>已导出</);
  assert.match(summary, /当时参考未知/);
});

test("关闭人物和场景参考时，一键流程不发起额外生图", () => {
  const quote = buildEstimate(project(), { ...settings, useCharacterReference: false, useSceneAnchor: false }, { action: "auto" });
  assert.equal(quote.lines.some((l) => l.label.startsWith("图像")), false);
  assert.match(quote.lines[0].detail, /关闭人物参考图/);
  assert.equal(quote.totalCny, 7.56);
});

test("已知不支持样片的视频模型启用 Draft 时在估算阶段拦截，自定义接入点仍放行", () => {
  const p = project();
  assert.throws(
    () => buildEstimate(p, {
      ...settings,
      arkVideoModel: "doubao-seedance-2-5-flash-261115",
      seedanceDraftMode: true,
    }, { action: "videos", shotId: "two" }),
    /不支持样片模式/
  );
  const custom = buildEstimate(p, {
    ...settings,
    arkVideoModel: "ep-custom",
    seedanceDraftMode: true,
  }, { action: "videos", shotId: "two" });
  assert.equal(custom.lines.length, 1);
  assert.equal(custom.totalCny, undefined);
});
