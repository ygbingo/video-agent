const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// storage resolves its data directory on import. Keep all fixtures in this
// test process's temporary root and stub every generation and download.
const cwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dramaforge-refs-"));
process.chdir(tmp);
after(() => {
  process.chdir(cwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const { buildSeedanceRequest, generateShotVideo, SeedanceTaskFailed } = require("../src/lib/providers/video.ts");
const { generateCharacterImage, generateEpisodeSceneImage } = require("../src/lib/providers/image.ts");
const { generateEpisodeStoryboard, optimizeShotPromptForSeedance } = require("../src/lib/providers/llm.ts");
const { planShotReferences, isUsableRemoteImage } = require("../src/lib/references.ts");
const { getProjectDir } = require("../src/lib/storage.ts");
const { inspectMedia } = require("../src/lib/media.ts");
const { seedanceOutput } = require("../src/lib/seedance.ts");
assert.ok(getProjectDir("fiction").startsWith(fs.realpathSync(tmp) + path.sep));

const settings = {
  videoProvider: "ark", imageProvider: "ark", llmProvider: "ark",
  arkVideoModel: "doubao-seedance-2-5-260628", arkApiKey: "fixture",
  arkBaseUrl: "https://provider.invalid", useCharacterReference: true,
  useSceneAnchor: true, enableFrameContinuity: true, generateAudio: true,
};

function fixture() {
  const characters = [
    { id: "a", name: "甲", appearancePrompt: "长发", costumeNotes: "蓝衣", remoteImageUrl: "https://img.invalid/a" },
    { id: "b", name: "乙", appearancePrompt: "短发", costumeNotes: "红衣", remoteImageUrl: "https://img.invalid/b" },
    { id: "c", name: "丙", appearancePrompt: "金发", costumeNotes: "白衣", remoteImageUrl: "https://img.invalid/c" },
  ];
  const shot = {
    id: "s", characterIds: ["b", "a"], shotNumber: 2, shotSize: "远景", durationSec: 5,
    cameraMovement: "推镜", visualPrompt: "握手", seedancePrompt: "镜头右移", lightingAndMood: "微光",
  };
  const episode = { primaryLocation: "车站", remoteSceneImageUrl: "https://img.invalid/scene", shots: [shot] };
  const project = {
    id: "fiction", visualStyle: "水彩", script: { visualBible: "暖色调" },
    characters, episodes: [episode], aspectRatio: "9:16",
  };
  return { project, episode, shot };
}

test("按镜头选角顺序绑定参考图，优先本地定妆，保留原描述、运镜、服饰和统一画风", async () => {
  const { project, episode, shot } = fixture();
  const selected = project.characters[1];
  selected.localImagePath = "assets/characters/selected.png";
  const file = path.join(getProjectDir(project.id), selected.localImagePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from("ffd8ffe00102030405060708", "hex"));
  await inspectMedia(project);
  const { payload, input } = await buildSeedanceRequest(project, episode, shot, settings);
  const [prompt, b, a, scene] = payload.content;
  assert.equal(b.role, "reference_image");
  assert.match(b.image_url.url, /^data:image\/jpeg;base64,/);
  assert.equal(a.image_url.url, "https://img.invalid/a");
  assert.equal(scene.image_url.url, episode.remoteSceneImageUrl);
  for (const term of ["参考图1=角色「乙」", "参考图2=角色「甲」", "参考图3=主场景", "水彩", "暖色调", "长发", "红衣", "握手", "镜头右移"]) {
    assert.ok(prompt.text.includes(term), term);
  }
  assert.doesNotMatch(prompt.text, /丙|金发/);
  assert.deepEqual(input.referencePaths, [selected.localImagePath]);
  assert.doesNotMatch(JSON.stringify(input), /https:|base64/);
  const spec = seedanceOutput(settings, project.aspectRatio, shot.durationSec);
  assert.deepEqual([payload.ratio, payload.duration, payload.resolution], [spec.ratio, spec.duration, spec.resolution]);
});

test("缺图、过期签名、SVG 占位及停用参考时显式提示，未随图发送的人物仍保留文字", async () => {
  const { project, episode, shot } = fixture();
  project.characters[0].remoteImageUrl += "?X-Tos-Date=20200101T000000Z&X-Tos-Expires=3600";
  project.characters[1].remoteImageUrl = undefined;
  project.characters[1].localImagePath = "assets/characters/mock.svg";
  shot.characterIds.push("deleted");
  await inspectMedia(project);
  assert.equal(isUsableRemoteImage(project.characters[0].remoteImageUrl), false);
  const { payload, input } = await buildSeedanceRequest(project, episode, shot, settings);
  assert.equal(input.references.length, 1);
  assert.match(payload.content[0].text, /参考图1=主场景/);
  assert.doesNotMatch(payload.content[0].text, /参考图2/);
  assert.match(input.warnings.join(""), /档案.*乙.*甲/);
  const text = await buildSeedanceRequest(project, episode, shot, {
    ...settings, useCharacterReference: false, useSceneAnchor: false,
  });
  assert.equal(text.input.mode, "text");
  assert.match(text.input.warnings.join(""), /关闭人物/);
  assert.match(text.payload.content[0].text, /短发.*红衣.*长发.*蓝衣/);
  assert.doesNotMatch(text.payload.content[0].text, /参考图/);
});

test("首帧接力与参考图互斥，增加角色或上镜依赖已变时使用当前定妆", async () => {
  const { project, episode, shot } = fixture();
  const prev = {
    shotNumber: 1, characterIds: ["a", "b"], videoStatus: "completed",
    lastFrameUrl: "https://img.invalid/tail", localVideoPath: "assets/shots/prev.mp4",
  };
  episode.shots.unshift(prev);
  shot.continuityMode = "continue_prev_frame";
  const { payload, input } = await buildSeedanceRequest(project, episode, shot, settings);
  assert.equal(input.previousVideoPath, prev.localVideoPath);
  assert.equal(payload.ratio, "adaptive");
  assert.equal(payload.content.length, 2);
  assert.equal(payload.content[1].role, "first_frame");
  assert.match(payload.content[0].text, /短发.*蓝衣/);
  assert.match(payload.content[0].text, /水彩.*暖色调/);
  assert.match(input.warnings.join(""), /只传上一镜尾帧/);
  prev.videoWarning = "旧定妆";
  const stalePlan = planShotReferences(project, episode, shot, settings);
  assert.equal(stalePlan.previous, undefined);
  assert.match(stalePlan.warnings.join(""), /参考或衔接已变更/);
  prev.videoWarning = undefined;
  shot.characterIds.push("c");
  const next = await buildSeedanceRequest(project, episode, shot, settings);
  assert.equal(next.input.mode, "reference");
  assert.equal(next.input.references.length, 4);
  assert.ok(next.payload.content.slice(1).every((item) => item.role === "reference_image"));
  const legacy = planShotReferences(project, episode, shot, { ...settings, arkVideoModel: "legacy" });
  assert.equal(legacy.images.length, 3);
  assert.match(legacy.warnings.join(""), /未附主场景/);
});

test("创建时持久化真实输入元数据，未返回 usage 时不填估算值", async (t) => {
  const { project, episode, shot } = fixture();
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    if (options?.method === "POST") return Response.json({ id: "new" });
    if (url.endsWith("/new")) {
      return Response.json({ status: "succeeded", video_url: "https://asset.invalid/result" });
    }
    return new Response("fixture");
  });
  let submitted;
  const result = await generateShotVideo(project, episode, shot, settings, async (id, input) => {
    assert.equal(id, "new");
    assert.equal(requests.length, 1);
    submitted = input;
  });
  assert.equal(requests.length, 3);
  assert.deepEqual(result.input, submitted);
  assert.equal(submitted.mode, "reference");
  assert.equal(result.completionTokens, undefined);
});

test("任务失败不移除定妆、不更换草稿参数、不自动重提，续查只记录实际 usage", async (t) => {
  const { project, episode, shot } = fixture();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_, options) => {
    calls++;
    if (calls === 1) {
      const payload = JSON.parse(options.body);
      assert.equal(payload.draft, true);
      assert.equal(payload.content[1].role, "reference_image");
      return new Response("reference or draft unsupported", { status: 400 });
    }
    assert.equal(options?.method, undefined);
    if (calls === 2) return Response.json({ status: "failed", error: "copyright" });
    if (calls === 3) return Response.json({
      status: "succeeded", usage: { completion_tokens: 9876 },
      content: { video_url: "https://asset.invalid/video" },
    });
    return new Response("fixture");
  });
  await assert.rejects(generateShotVideo(project, episode, shot, { ...settings, seedanceDraftMode: true }), /400/);
  assert.equal(calls, 1);
  shot.videoTaskId = "existing";
  await assert.rejects(generateShotVideo(project, episode, shot, settings), SeedanceTaskFailed);
  assert.equal(calls, 2);
  const result = await generateShotVideo(project, episode, shot, settings);
  assert.equal(calls, 4);
  assert.equal(result.completionTokens, 9876);
  assert.equal(result.input, undefined);
});

test("人物、场景和运镜优化按同一套美术指导请求，运镜只传本镜角色", async (t) => {
  const { project, episode, shot } = fixture();
  const prompts = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const body = JSON.parse(options.body);
    prompts.push(body.prompt ?? body.messages[1].content);
    return body.prompt
      ? Response.json({ data: [{ b64_json: "AQ==" }] })
      : Response.json({ choices: [{ message: { content: '{"seedancePrompt":"推镜"}' } }] });
  });
  await generateCharacterImage(project, project.characters[0], settings);
  await generateEpisodeSceneImage(project, episode, settings);
  await optimizeShotPromptForSeedance(project, episode, shot, settings);
  for (const prompt of prompts) assert.match(prompt, /水彩.*暖色调/);
  assert.match(prompts[0], /长发.*蓝衣/);
  assert.match(prompts[2], /短发.*红衣.*长发.*蓝衣/);
  assert.doesNotMatch(prompts[2], /丙|已挂载/);
});

test("拆镜、审稿、精修保留人物与画风，合法出镜角色不被静默截断", async (t) => {
  const { project, episode, shot } = fixture();
  project.shotsPerEpisode = 1;
  const prompts = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    prompts.push(JSON.parse(options.body).messages[1].content);
    const data = prompts.length === 2 ? { score: 75, needsRefine: true }
      : { shots: [{ ...shot, characterIds: ["b", "c", "a", "b", "deleted"] }] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
  });
  const result = await generateEpisodeStoryboard(project, episode, settings);
  assert.equal(prompts.length, 3);
  for (const prompt of prompts) {
    assert.match(prompt, /水彩.*暖色调/);
    assert.match(prompt, /长发.*蓝衣/);
  }
  assert.deepEqual(result.shots[0].characterIds, ["b", "c", "a"]);
});
