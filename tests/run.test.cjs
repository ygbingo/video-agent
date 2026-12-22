const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-run-"));
process.chdir(tmp);
after(() => {
  process.chdir(cwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const store = require("../src/lib/storage.ts");
const { POST: run } = require("../src/app/api/projects/[id]/run/route.ts");
const { PATCH: edit } = require("../src/app/api/projects/[id]/route.ts");
const { POST: check } = require("../src/app/api/settings/test/route.ts");
assert.equal(store.getProjectDir("x"), path.join(fs.realpathSync(tmp), "data/projects/x"));

const request = (body) => new Request("http://studio.invalid", { method: "POST", body: JSON.stringify(body) });
const context = (id) => ({ params: Promise.resolve({ id }) });
const post = async (id, body) => {
  const result = await run(request(body), context(id));
  return { status: result.status, ...await result.json() };
};
const preview = (id, body) => post(id, { ...body, preview: true });
async function confirmed(id, body) {
  const quote = await preview(id, body);
  assert.equal(quote.status, 200, quote.error);
  const result = await post(id, { ...body, confirmation: quote.confirmation });
  assert.equal(result.status, 200, result.error);
  return result;
}
async function fixture() {
  await store.saveSettings({
    llmProvider: "mock", imageProvider: "mock", videoProvider: "ark", ttsProvider: "none",
    arkBaseUrl: "https://service.invalid", arkVideoBaseUrl: "https://service.invalid",
    arkApiKey: "offline-fixture", arkVideoApiKey: "offline-fixture", arkVideoModel: "doubao-seedance-2-5-260628",
    useSceneAnchor: false, enableFrameContinuity: false, burnSubtitles: false,
  });
  return store.createProject({
    title: "离线测试", premise: "只读测试用的故事", genre: "剧情", aspectRatio: "9:16",
    visualStyle: "淡彩", episodeCount: 1, shotsPerEpisode: 2,
  });
}

test("直接运行、变更参数或配置后的旧确认、未确认的连接测试均无法调用模型", async (t) => {
  const p = await fixture();
  const fetch = t.mock.method(global, "fetch", () => { throw new Error("unexpected network"); });
  const body = { action: "auto" };
  const before = fs.readFileSync(store.getProjectFilePath(p.id), "utf8");
  assert.equal((await post(p.id, body)).status, 428);
  const quote = await preview(p.id, body);
  assert.equal(quote.estimate.staged, true);
  assert.doesNotMatch(JSON.stringify(quote), /offline-fixture|service\.invalid/);
  assert.equal((await post(p.id, { action: "script", confirmation: quote.confirmation })).status, 409);
  await store.saveSettings({ generateAudio: false });
  assert.equal((await post(p.id, { ...body, confirmation: quote.confirmation })).status, 409);
  assert.equal((await check(request({ arkLlmModel: "model" }))).status, 409);
  assert.equal((await check(request({ arkLlmModel: "model", confirmed: true, confirmedModel: "other" }))).status, 409);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(fs.readFileSync(store.getProjectFilePath(p.id), "utf8"), before);
});

test("自动流程在付费媒体前停下重估，重拆镜头仍可恢复旧项目", async (t) => {
  const p = await fixture();
  const fetch = t.mock.method(global, "fetch", () => { throw new Error("unexpected network"); });
  const first = await confirmed(p.id, { action: "auto" });
  assert.equal(first.continueAuto, true);
  const ep = first.project.episodes[0];
  assert.equal(ep.shots.length, 2);
  assert.ok(first.project.characters.every((c) => !c.imageUrl));
  const quote = await preview(p.id, { action: "auto" });
  assert.equal(quote.estimate.staged, false);
  assert.equal(quote.estimate.lines.filter((l) => l.label.startsWith("视频")).length, 2);
  const result = await confirmed(p.id, { action: "storyboard", episodeId: ep.id });
  assert.notEqual(result.project.episodes[0].shots[0].id, ep.shots[0].id);
  const response = await edit(request({
    expectedUpdatedAt: result.project.updatedAt,
    restoreRevision: result.project.revisions[0].id,
  }), context(p.id));
  const { project } = await response.json();
  assert.equal(project.episodes[0].shots[0].id, ep.shots[0].id);
  assert.equal(project.revisions.length, 2);
  assert.equal(fetch.mock.callCount(), 0);
});

test("重绘超时保留当前版，续查不重复提交，成功后可切回含旧任务的片段", async (t) => {
  const p = await fixture();
  const dir = store.getProjectAssetDir(p.id, "shots");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "old.mp4"), "old");
  const old = "assets/shots/old.mp4";
  p.episodes = [{ id: "e", episodeNumber: 1, shots: [{
    id: "s", shotNumber: 1, videoStatus: "completed", videoTaskId: "old",
    localVideoPath: old, characterIds: [], durationSec: 5, title: "测试",
  }], composed: { status: "completed", localVideoPath: old, shotPaths: [old] } }];
  await store.saveProject(p);
  let fail = true;
  let submitted = 0;
  t.mock.method(global, "fetch", async (url, opts) => {
    if (opts?.method === "POST") {
      submitted++;
      return Response.json({ id: "new" });
    }
    if (url.endsWith("/new")) {
      if (fail) throw new Error("poll timeout");
      return Response.json({ status: "succeeded", video_url: "https://media.invalid/clip", usage: { completion_tokens: 234 } });
    }
    assert.equal(url, "https://media.invalid/clip");
    return new Response("new video");
  });
  const body = { action: "videos", shotId: "s", episodeId: "e" };
  const result = await confirmed(p.id, { ...body, forceRegenerate: true });
  const current = result.project.episodes[0].shots[0];
  assert.equal(current.pendingTaskId, "new");
  assert.equal(current.videoTaskId, "old");
  assert.equal(current.localVideoPath, old);
  assert.equal(current.videoStatus, "completed");
  assert.equal(current.videoVersions, undefined);
  fail = false;
  const done = await confirmed(p.id, body);
  const shot = done.project.episodes[0].shots[0];
  assert.equal(shot.completionTokens, 234);
  assert.equal(shot.videoInput.mode, "text");
  assert.equal(shot.videoVersions[0].videoTaskId, "old");
  assert.equal(done.project.episodes[0].composed.stale, true);
  assert.equal(fs.readFileSync(path.join(dir, "old.mp4"), "utf8"), "old");
  const patch = { expectedUpdatedAt: done.project.updatedAt, selectVersion: { kind: "video", episodeId: "e", shotId: "s", index: 0 } };
  const restored = await (await edit(request(patch), context(p.id))).json();
  assert.equal(restored.project.episodes[0].shots[0].videoTaskId, "old");
  assert.equal(restored.project.episodes[0].composed.stale, false);
  assert.equal(submitted, 1);
});

test("旧项目缺失素材时分开统计定妆、镜头和成片，不覆写旧 JSON", async () => {
  const p = await fixture();
  const dir = store.getProjectAssetDir(p.id, "shots");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "clip.mp4"), "local");
  p.characters = [{ id: "c", imageStatus: "completed", localImagePath: "assets/characters/missing.png" }];
  p.episodes = [{ id: "e", shots: [
    { id: "s", videoStatus: "completed", localVideoPath: "assets/shots/clip.mp4" },
    { id: "missing", videoStatus: "completed", localVideoPath: "assets/shots/absent.mp4" },
  ], composed: { status: "completed", localVideoPath: "assets/composed/gone.mp4" } }];
  await store.saveProject(p);
  const before = fs.readFileSync(store.getProjectFilePath(p.id), "utf8");
  const checked = await store.getProject(p.id);
  assert.equal(checked.characters[0].imageAvailable, false);
  assert.equal(checked.episodes[0].shots[0].videoInput, undefined);
  const summary = (await store.listProjects()).find((entry) => entry.id === p.id);
  assert.equal(summary.completedShots, 1);
  assert.equal(summary.hasComposedVideo, false);
  assert.equal(fs.readFileSync(store.getProjectFilePath(p.id), "utf8"), before);
});

test("自动续做保留已有定妆，补图后只向本镜提交选定的人物和统一风格", async (t) => {
  const p = await fixture();
  await store.saveSettings({ imageProvider: "ark", useCharacterReference: true });
  const dir = store.getProjectAssetDir(p.id, "characters");
  fs.mkdirSync(dir, { recursive: true });
  const original = Buffer.from("ffd8ff111111", "hex");
  const fresh = Buffer.from("ffd8ff222222", "hex");
  fs.writeFileSync(path.join(dir, "a.jpg"), original);
  p.script = { visualBible: "蓝色背光" };
  p.characters = [
    { id: "a", name: "小甲", imageStatus: "completed", localImagePath: "assets/characters/a.jpg" },
    { id: "b", name: "小乙", imageStatus: "idle", appearancePrompt: "红衣" },
  ];
  p.episodes = [{ id: "ep", episodeNumber: 1, shots: [
    { id: "shot", shotNumber: 1, videoStatus: "idle", characterIds: ["b", "a"], durationSec: 5, visualPrompt: "对视" },
  ] }];
  await store.saveProject(p);
  const submitted = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    if (opts?.method === "POST") submitted.push(JSON.parse(opts.body));
    if (url.endsWith("/images/generations")) return Response.json({ data: [{ b64_json: fresh.toString("base64") }] });
    if (url.endsWith("/tasks")) return Response.json({ id: "fake" });
    if (url.endsWith("/tasks/fake")) return Response.json({ status: "succeeded", video_url: "https://media.invalid/one" });
    return new Response("fixture");
  });
  t.mock.method(require("../src/lib/composer.ts"), "composeEpisodeVideo", async (_, ep) => ({
    status: "completed", localVideoPath: ep.shots[0].localVideoPath, shotPaths: [ep.shots[0].localVideoPath],
  }));
  const result = await confirmed(p.id, { action: "auto" });
  assert.equal(submitted.length, 2);
  assert.match(submitted[0].prompt, /小乙.*红衣.*淡彩.*蓝色背光/);
  const [prompt, b, a] = submitted[1].content;
  assert.match(prompt.text, /参考图1=角色「小乙」.*参考图2=角色「小甲」/);
  assert.match(prompt.text, /淡彩.*蓝色背光/);
  assert.equal(b.image_url.url, "data:image/jpeg;base64," + fresh.toString("base64"));
  assert.equal(a.image_url.url, "data:image/jpeg;base64," + original.toString("base64"));
  assert.equal(result.project.characters[0].localImagePath, "assets/characters/a.jpg");
  assert.equal(result.project.characters[0].imageVersions, undefined);
  assert.deepEqual(fs.readFileSync(path.join(dir, "a.jpg")), original);
});
