const test = require("node:test");
const assert = require("node:assert/strict");
const {
  estimateImage, estimateSeedance, maxReferenceImages, seedanceOutput, seedanceTokens,
  supportsSeedanceDraft, PRICE_SOURCE, PRICE_CHECKED_AT,
} = require("../src/lib/seedance.ts");

const settings = {
  imageProvider: "ark",
  videoProvider: "ark",
  arkBaseUrl: "https://ark.cn-beijing.volces.com/api/v3/",
  arkVideoModel: "doubao-seedance-2-5-260628",
  arkImageModel: "doubao-seedream-5-5-261028",
  seedanceDraftMode: false,
};

test("Seedance 按请求规格和实际输出秒数估算，参考图片不计输入视频", () => {
  const vertical = estimateSeedance(settings, "9:16", 5);
  assert.deepEqual([vertical.width, vertical.height, vertical.fps], [720, 1280, 24]);
  assert.equal(vertical.tokens, 108000);
  assert.equal(vertical.costCny, 7.56);
  assert.equal(vertical.source, PRICE_SOURCE);
  assert.match(PRICE_CHECKED_AT, /^\d{4}-\d{2}-\d{2}$/);
  for (const [raw, duration] of [[2, 4], [4.5, 5], [30, 12]]) {
    const requested = seedanceOutput(settings, "16:9", raw);
    const estimate = estimateSeedance(settings, "16:9", raw);
    assert.equal(requested.duration, duration);
    assert.equal(estimate.duration, duration);
    assert.equal(estimate.tokens, duration * 21600);
  }
});

test("Seedance 含视频时使用对应单价和输入秒数，最低计费用量不明时不报总价", () => {
  assert.equal(seedanceTokens(3, 5, 1920, 1080, 24), 388800);
  const withVideo = estimateSeedance(settings, "16:9", 5, 3);
  assert.equal(withVideo.tokens, 172800);
  assert.equal(withVideo.cnyPerMillion, 42);
  assert.equal(withVideo.costCny, undefined);
  assert.match(withVideo.reason, /最低/);
  assert.equal(estimateSeedance(settings, "16:9", 5, -1).costCny, undefined);
});

test("2.5 样片按 480p 估计；不同模型匹配各自的价格和参考图上限", () => {
  const draft = estimateSeedance({ ...settings, seedanceDraftMode: true }, "16:9", 5);
  assert.equal(draft.resolution, "480p");
  assert.equal(draft.tokens, 48037.5);
  assert.equal(draft.costCny, 3.362625);
  assert.equal(maxReferenceImages(settings.arkVideoModel), 30);
  assert.equal(supportsSeedanceDraft(settings.arkVideoModel), true);
  assert.equal(supportsSeedanceDraft("ep-custom"), undefined);
  for (const [arkVideoModel, rate, images] of [
    ["doubao-seedance-2-6-261215", 70, 30],
    ["doubao-seedance-2-5-flash-261115", 46, 10],
    ["doubao-seedance-2-0-260128", 46, 9],
    ["doubao-seedance-2-0-fast-260128", 37, 9],
    ["doubao-seedance-2-0-mini-260615", 23, 9],
  ]) {
    const model = { ...settings, arkVideoModel };
    assert.equal(maxReferenceImages(arkVideoModel), images);
    assert.equal(supportsSeedanceDraft(arkVideoModel), false);
    assert.equal(estimateSeedance(model, "9:16", 5).cnyPerMillion, rate);
    assert.equal(estimateSeedance({ ...model, seedanceDraftMode: true }, "9:16", 5).costCny, undefined);
  }
});

test("套餐、自定义地址、未知模型和自适应输出不套用定价；独立视频路由优先", () => {
  const plan = { ...settings, arkBaseUrl: "https://ark.cn-beijing.volces.com/api/plan/v3" };
  for (const input of [
    plan,
    { ...settings, arkVideoBaseUrl: "https://third-party.invalid/api/v3" },
    { ...settings, arkVideoModel: "ep-custom" },
    { ...settings, arkVideoModel: "doubao-seedance-2-5-260628-new" },
  ]) {
    const estimate = estimateSeedance(input, "16:9", 5);
    assert.equal(estimate.costCny, undefined);
    assert.ok(estimate.reason);
  }
  assert.equal(estimateSeedance(settings, "16:9", 5, 0, true).costCny, undefined);
  const independent = { ...plan, arkVideoApiKey: "fixture" };
  assert.equal(estimateSeedance(independent, "16:9", 5).costCny, 7.56);
  assert.equal(estimateImage(independent, 1).costCny, undefined);
});

test("文生图按张估算，数量或模型未知不报零元", () => {
  assert.equal(estimateImage(settings, 3).costCny, 0.39);
  assert.equal(estimateImage(settings, 0).costCny, undefined);
  assert.equal(estimateImage({ ...settings, arkImageModel: "ep-image" }, 1).costCny, undefined);
  assert.equal(estimateImage({ ...settings, imageProvider: "openai" }, 1).costCny, undefined);
});
