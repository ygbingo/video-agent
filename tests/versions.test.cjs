const test = require("node:test");
const assert = require("node:assert/strict");
const {
  applyCharacterVersion, applySceneVersion, applyVideoVersion, applyComposedVersion,
  selectVersion, refreshDependencies, videoImpact, characterImpact,
} = require("../src/lib/versions.ts");

function fixture() {
  const character = { id: "c1", imageStatus: "completed", localImagePath: "old.png", imageAvailable: true };
  const first = {
    id: "s1", shotNumber: 1, characterIds: ["c1"], videoStatus: "completed",
    localVideoPath: "a.mp4", videoUrl: "/a.mp4", title: "保留的分镜",
  };
  const tail = {
    id: "s2", shotNumber: 2, characterIds: [], videoStatus: "completed", localVideoPath: "b.mp4",
    videoInput: { mode: "first_frame", previousVideoPath: "a.mp4" },
  };
  const ep = {
    id: "ep", shots: [first, tail], localSceneImagePath: "room.jpg",
    composed: { status: "completed", localVideoPath: "film.mp4", subtitleUrl: "/film.srt" },
  };
  const project = { characters: [character], episodes: [ep] };
  return { project, character, ep, first, tail };
}

test("redraw archives the active video and switches back even with incomplete legacy metadata", () => {
  const { project, ep, first, tail } = fixture();
  first.pendingTaskId = "new-task";
  first.videoStatus = "queued";
  const input = { mode: "reference", referencePaths: ["old.png"], provider: "ark", model: "model" };
  const next = {
    localVideoPath: "new.mp4", videoUrl: "/new.mp4", videoTaskId: "new-task",
    lastFrameUrl: "new.jpg", videoInput: input, completionTokens: 108000,
  };
  assert.match(videoImpact(ep, first.id), /#2.*尾帧.*现有成片/);
  applyVideoVersion(ep, first, next);
  assert.equal(first.videoVersions[0].localVideoPath, "a.mp4");
  assert.equal(first.pendingTaskId, undefined);
  assert.match(tail.videoWarning, /尾帧/);
  assert.equal(tail.videoStatus, "completed");
  assert.equal(ep.composed.stale, true);
  const target = { kind: "video", episodeId: "ep", shotId: "s1", index: 0 };
  selectVersion(project, target);
  assert.equal(first.localVideoPath, "a.mp4");
  assert.equal(first.title, "保留的分镜");
  for (const key of ["lastFrameUrl", "videoTaskId", "completionTokens", "videoInput"]) {
    assert.equal(first[key], undefined);
  }
  assert.equal(tail.videoWarning, undefined);
  assert.equal(ep.composed.stale, true); // no historical shot list to confirm a match
  selectVersion(project, target);
  assert.equal(first.videoVersions.length, 1);
  for (const [key, value] of Object.entries(next)) assert.deepEqual(first[key], value);
});

test("cut selection retains matching subtitle files and checks the exact shot sequence", () => {
  const { project, ep, first } = fixture();
  ep.composed.shotPaths = ["a.mp4", "b.mp4"];
  applyVideoVersion(ep, first, { localVideoPath: "a2.mp4" });
  assert.equal(ep.composed.stale, true);
  applyComposedVersion(ep, {
    status: "completed", localVideoPath: "film2.mp4", shotPaths: ["a2.mp4", "b.mp4"],
    vttUrl: "/film2.vtt", subtitleUrl: "/film2.srt", source: "FFmpeg",
  });
  assert.equal(ep.composed.stale, false);
  selectVersion(project, { kind: "compose", episodeId: "ep", index: 0 });
  assert.equal(ep.composed.subtitleUrl, "/film.srt");
  assert.equal(ep.composed.vttUrl, undefined);
  assert.equal(ep.composed.source, undefined);
  assert.equal(ep.composedVersions[0].vttUrl, "/film2.vtt");
  assert.equal(ep.composed.stale, true);
  selectVersion(project, { kind: "video", episodeId: "ep", shotId: "s1", index: 0 });
  assert.equal(ep.composed.stale, false);
  first.videoAvailable = false;
  refreshDependencies(project);
  assert.equal(ep.composed.stale, true);
});

test("portrait and scene rollback preserve video files and compare the active references", () => {
  const { project, character, ep, first, tail } = fixture();
  first.videoInput = { mode: "reference", referencePaths: ["old.png", "room.jpg"] };
  assert.match(characterImpact(project, character.id), /1 个/);
  applyCharacterVersion(project, character, { localImagePath: "new.png", imageSource: "Seedream" });
  assert.match(first.videoWarning, /参考图/);
  applySceneVersion(ep, { localSceneImagePath: "room2.jpg", remoteSceneImageUrl: "https://example.test" });
  selectVersion(project, { kind: "character", characterId: "c1", index: 0 });
  assert.equal(character.imageSource, undefined);
  assert.equal(character.localImagePath, "old.png");
  assert.match(first.videoWarning, /参考图/);
  selectVersion(project, { kind: "scene", episodeId: "ep", index: 0 });
  assert.equal(ep.localSceneImagePath, "room.jpg");
  assert.equal(ep.remoteSceneImageUrl, undefined);
  assert.equal(first.localVideoPath, "a.mp4");
  assert.equal(first.videoWarning, undefined);
  assert.equal(tail.videoWarning, undefined);
  assert.equal(ep.composed.localVideoPath, "film.mp4");
});

test("invalid targets and pending jobs never discard the selected asset or history", () => {
  const { project, ep, first } = fixture();
  applyVideoVersion(ep, first, { localVideoPath: "a2.mp4" });
  const target = { kind: "video", episodeId: "ep", shotId: "s1", index: 0 };
  const before = JSON.stringify(project);
  for (const patch of [{index: -1}, {index: 9}, {shotId: "unknown"}, {episodeId: "other"}]) {
    assert.throws(() => selectVersion(project, { ...target, ...patch }));
  }
  assert.throws(() => applyVideoVersion(ep, first, {}));
  assert.equal(JSON.stringify(project), before);
  first.pendingTaskId = "running";
  first.pendingInput = { model: "pending-model" };
  selectVersion(project, target);
  assert.equal(first.pendingTaskId, "running");
  assert.equal(first.pendingInput.model, "pending-model");
  assert.equal(first.localVideoPath, "a.mp4");
  assert.equal(first.videoVersions[0].localVideoPath, "a2.mp4");
  assert.equal(first.videoVersions.length, 1);
});

test("review panels distinguish recorded inputs, actual token usage, missing files and stale cuts", () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { VideosStage } = require("../src/components/stages/VideosStage.tsx");
  const { ComposeStage } = require("../src/components/stages/ComposeStage.tsx");
  const { project, ep, first, tail } = fixture();
  first.videoInput = {
    provider: "ark", model: "past-model", mode: "reference",
    references: ["角色甲（本地）"], warnings: [],
  };
  first.completionTokens = 1234;
  first.pendingTaskId = "another-task";
  tail.videoAvailable = false;
  tail.videoUrl = "/missing.mp4";
  ep.composed.stale = true;
  ep.composed.videoUrl = "/film.mp4";
  const props = {
    project, activeEpisode: ep, busyAction: null,
    settings: { videoProvider: "ark", arkVideoModel: "future-model" },
  };
  const videos = renderToStaticMarkup(createElement(VideosStage, props));
  assert.match(videos, /past-model/);
  assert.match(videos, /角色甲（本地）/);
  assert.match(videos, /实际用量 1,234 tokens · 非账单/);
  assert.match(videos, /继续查询已提交任务/);
  assert.doesNotMatch(videos, /全部重绘本集|missing\.mp4/);
  const cut = renderToStaticMarkup(createElement(ComposeStage, props));
  assert.match(cut, /成片来源未知/);
  assert.match(cut, /当前成片可能与所选片段不符/);
  assert.match(cut, /#2 暂无可用片段/);
  assert.match(cut, /\/film\.mp4/);
});
