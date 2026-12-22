import { appendLog, saveProject } from "./storage";
import { hasVideo, imageModel, pendingId } from "./assets";
import { autoPlan, episodeFor, videoTargets, type RunRequest } from "./estimate";
import { inspectMedia } from "./media";
import { snapshotProject } from "./revisions";
import {
  applyCharacterVersion, applySceneVersion, applyVideoVersion, applyComposedVersion,
} from "./versions";
import {
  generateEpisodesOutline,
  generateEpisodeStoryboard,
  generateScriptAndCharacters,
  optimizeShotPromptForSeedance,
} from "./providers/llm";
import {
  generateCharacterImage,
  generateEpisodeSceneImage,
} from "./providers/image";
import { generateShotVideo, SeedanceTaskFailed } from "./providers/video";
import { composeEpisodeVideo } from "./composer";
import type { DramaProject, Episode, ProviderSettings, CharacterProfile, ShotItem } from "./types";

async function runScriptStage(project: DramaProject, settings: ProviderSettings, auto = false) {
  appendLog(
    project,
    "script",
    "info",
    `启动剧本构建 Agent（模型引擎：${settings.llmProvider.toUpperCase()}）`
  );
  await saveProject(project);

  const { script, characters } = await generateScriptAndCharacters(
    project,
    settings
  );

  if (!script || !characters.length) throw new Error("剧本或角色档案为空，已保留原项目");
  if (project.script || project.characters.length) await snapshotProject(project, "重建剧本前");
  project.script = script;
  project.title = script.title || project.title;
  if (!auto || !project.characters.length) project.characters = characters;
  project.currentStage = "characters";
  appendLog(
    project,
    "script",
    "success",
    `剧本圣经《${script.title}》构建完成，当前共有 ${project.characters.length} 位核心角色`
  );
  return saveProject(project);
}

async function runCharacterImageStage(
  project: DramaProject,
  settings: ProviderSettings,
  targets: CharacterProfile[]
) {
  if (targets.length === 0) {
    throw new Error("没有可生成定妆照的角色，请先完成剧本构建。");
  }

  appendLog(
    project,
    "characters",
    "info",
    targets.length === 1
      ? `开始重绘角色「${targets[0].name}」定妆形象（${settings.imageProvider.toUpperCase()}）`
      : `开始批量生成 ${targets.length} 位角色定妆照（${settings.imageProvider.toUpperCase()}）`
  );

  for (const ch of targets) {
    if (!ch.imageUrl) ch.imageStatus = "generating";
    ch.imageError = undefined;
  }
  await saveProject(project);

  for (const ch of targets) {
    try {
      const result = await generateCharacterImage(project, ch, settings);
      applyCharacterVersion(project, ch, {
        ...result, imageSource: imageModel(settings), imageCreatedAt: new Date().toISOString(),
      });
      appendLog(
        project,
        "characters",
        "success",
        `角色「${ch.name}」定妆形象生成完毕，已选为当前版本`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!ch.imageUrl) ch.imageStatus = "failed";
      ch.imageError = msg;
      appendLog(
        project,
        "characters",
        "error",
        `角色「${ch.name}」生图失败：${msg}`
      );
    }
    await saveProject(project);
  }

  if (
    project.characters.length > 0 &&
    project.characters.every((c) => c.imageStatus === "completed") &&
    project.currentStage === "characters"
  ) {
    project.currentStage = "episodes";
  }

  return saveProject(project);
}

async function runEpisodesStage(project: DramaProject, settings: ProviderSettings) {
  appendLog(
    project,
    "episodes",
    "info",
    `启动分集编剧 Agent，规划 ${project.episodeCount} 集剧情大纲`
  );
  await saveProject(project);

  const episodes = await generateEpisodesOutline(project, settings);
  if (!episodes.length) throw new Error("未生成有效分集，已保留原有大纲");
  if (project.episodes.length) await snapshotProject(project, "重写大纲前");
  project.episodes = episodes;
  project.activeEpisodeId = episodes[0]?.id;
  project.currentStage = "storyboard";

  appendLog(
    project,
    "episodes",
    "success",
    `完成 ${episodes.length} 集剧情大纲与黄金三秒钩子拆解`
  );
  return saveProject(project);
}

async function runSceneImageStage(project: DramaProject, settings: ProviderSettings, episode: Episode) {
  if (!episode.sceneImageUrl) episode.sceneImageStatus = "generating";
  episode.sceneImageError = undefined;
  appendLog(
    project,
    "storyboard",
    "info",
    `正在生成第 ${episode.episodeNumber} 集统一主场景定妆图「${
      episode.primaryLocation || episode.title
    }」（${settings.imageProvider.toUpperCase()}）`
  );
  await saveProject(project);

  try {
    const res = await generateEpisodeSceneImage(project, episode, settings);
    applySceneVersion(episode, {
      localSceneImagePath: res.localImagePath,
      sceneImageUrl: res.imageUrl,
      remoteSceneImageUrl: res.remoteImageUrl,
      sceneImageSource: imageModel(settings),
      sceneImageCreatedAt: new Date().toISOString(),
    });
    appendLog(
      project,
      "storyboard",
      "success",
      `第 ${episode.episodeNumber} 集主场景定妆图已就绪，已选为当前版本`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!episode.sceneImageUrl) episode.sceneImageStatus = "failed";
    episode.sceneImageError = msg;
    appendLog(
      project,
      "storyboard",
      "error",
      `第 ${episode.episodeNumber} 集主场景定妆图生成失败：${msg}`
    );
  }

  return saveProject(project);
}

async function runStoryboardStage(project: DramaProject, settings: ProviderSettings, episode: Episode) {
  project.activeEpisodeId = episode.id;
  appendLog(
    project,
    "storyboard",
    "info",
    `启动爆款短剧导演 Agent，为第 ${episode.episodeNumber} 集《${episode.title}》拆解 ${project.shotsPerEpisode} 个高连贯分镜并进行自动审稿自检`
  );
  await saveProject(project);

  const { shots, qualityReview } = await generateEpisodeStoryboard(
    project,
    episode,
    settings
  );
  if (!shots.length) throw new Error("没有生成有效镜头，已保留原分镜");
  if (episode.shots.length || episode.composed) {
    await snapshotProject(project, `重拆第 ${episode.episodeNumber} 集前`);
  }
  episode.shots = shots;
  episode.qualityReview = qualityReview;
  episode.composed = undefined;
  episode.composedVersions = undefined;
  project.currentStage = "videos";

  appendLog(
    project,
    "storyboard",
    "success",
    `第 ${episode.episodeNumber} 集分镜拆解完成（${shots.length} 镜 · 导演自检 ${qualityReview.score} 分${
      qualityReview.refined ? " · 已自动精修重写" : ""
    }）：${qualityReview.summary}`
  );
  return saveProject(project);
}

async function runOptimizePromptsStage(
  project: DramaProject,
  settings: ProviderSettings,
  episode: Episode,
  shotId?: string
) {
  const targets = shotId
    ? episode.shots.filter((s) => s.id === shotId)
    : episode.shots;
  if (targets.length === 0) {
    throw new Error("当前分集没有可优化的镜头，请先拆解分镜。");
  }

  appendLog(
    project,
    "storyboard",
    "info",
    shotId
      ? `正在为镜头 #${targets[0].shotNumber} 优化 Seedance 运镜与动作时间轴 Prompt`
      : `正在批量为第 ${episode.episodeNumber} 集 ${targets.length} 个镜头优化 Seedance 运镜与动作时间轴 Prompt`
  );
  await saveProject(project);

  for (const shot of targets) {
    const optimized = await optimizeShotPromptForSeedance(
      project,
      episode,
      shot,
      settings
    );
    shot.seedancePrompt = optimized;
    appendLog(
      project,
      "storyboard",
      "success",
      `镜头 #${shot.shotNumber}「${shot.title}」Seedance 运镜与动作时间轴 Prompt 已生成`
    );
    await saveProject(project);
  }

  return saveProject(project);
}

async function runShotVideoStage(
  project: DramaProject,
  settings: ProviderSettings,
  episode: Episode,
  targets: ShotItem[],
  force = false
) {
  appendLog(project, "videos", "info", `处理第 ${episode.episodeNumber} 集 ${targets.length} 个镜头`);
  for (const shot of targets) {
    try {
      const task = force ? undefined : pendingId(shot);
      if (!task) {
        shot.pendingTaskId = undefined;
        shot.pendingInput = undefined;
      }
      const result = await generateShotVideo(
        project,
        episode,
        { ...shot, videoTaskId: task },
        settings,
        async (taskId, input) => {
          shot.pendingTaskId = taskId;
          shot.pendingInput = input;
          if (!hasVideo(shot)) shot.videoStatus = "queued";
          appendLog(
            project,
            "videos",
            "info",
            `镜头 #${shot.shotNumber} 已提交 Seedance 任务（ID: ${taskId}），轮询渲染中...`
          );
          await saveProject(project);
        }
      );

      const videoInput = result.input || shot.pendingInput;
      applyVideoVersion(episode, shot, {
        ...result, videoInput, updatedAt: new Date().toISOString(),
      });
      if (videoInput?.warnings.length) {
        appendLog(project, "videos", "warn", `镜头 #${shot.shotNumber} · ${videoInput.warnings.join(" ")}`);
      }
      appendLog(
        project,
        "videos",
        "success",
        `镜头 #${shot.shotNumber}「${shot.title}」分段视频生成完成`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // A timeout or download error does not mean the provider task failed.
      const resume = err instanceof SeedanceTaskFailed ? undefined : pendingId(shot);
      shot.pendingTaskId = resume;
      if (!resume) shot.pendingInput = undefined;
      if (!hasVideo(shot)) shot.videoStatus = resume ? "queued" : "failed";
      shot.videoError = msg;
      appendLog(
        project,
        "videos",
        "error",
        `镜头 #${shot.shotNumber} 生成失败：${msg}`
      );
    }
    await saveProject(project);
  }

  if (
    episode.shots.length > 0 &&
    episode.shots.every(hasVideo)
  ) {
    project.currentStage = "compose";
  }

  return saveProject(project);
}

async function runComposeStage(project: DramaProject, settings: ProviderSettings, episode: Episode) {
  appendLog(
    project,
    "compose",
    "info",
    `启动 FFmpeg 合成引擎：拼接第 ${episode.episodeNumber} 集（转场：${
      settings.transitionType === "fade" ? "淡入淡出" : "硬切"
    }，字幕烧录：${settings.burnSubtitles ? "开" : "关"}，TTS：${
      settings.ttsProvider
    }）`
  );
  await saveProject(project);

  try {
    const composed = await composeEpisodeVideo(project, episode, settings);
    applyComposedVersion(episode, { ...composed, source: "本地 FFmpeg" });
    project.currentStage = "compose";
    appendLog(
      project,
      "compose",
      "success",
      `第 ${episode.episodeNumber} 集成片合成成功！总时长 ${composed.durationSec}s，已生成可下载 MP4 与 SRT 字幕`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    episode.composed = {
      ...episode.composed,
      status: episode.composed?.videoUrl ? "completed" : "failed",
      error: msg,
    };
    appendLog(project, "compose", "error", `FFmpeg 合成失败：${msg}`);
  }

  return saveProject(project);
}

// Use a single settings snapshot from the confirmed preview, including for
// long-running automatic jobs. Later settings edits apply to the next run.
export async function executeRun(p: DramaProject, s: ProviderSettings, req: RunRequest) {
  const ep = episodeFor(p, req.episodeId);
  const { action } = req;
  if (action === "script") return runScriptStage(p, s);
  if (action === "episodes") return runEpisodesStage(p, s);
  if (action === "characters") {
    return runCharacterImageStage(p, s, p.characters.filter((c) => !req.characterId || c.id === req.characterId));
  }
  if (action === "auto") {
    const plan = autoPlan(p, ep, s);
    if (plan.script) await runScriptStage(p, s, true);
    if (plan.episodes) await runEpisodesStage(p, s);
    const current = episodeFor(p, req.episodeId);
    if (!current) throw new Error("未生成有效分集");
    if (plan.storyboard) await runStoryboardStage(p, s, current);
    if (plan.staged) return p;

    const media = autoPlan(p, current, s);
    if (media.portraits.length) await runCharacterImageStage(p, s, media.portraits);
    if (media.scene) await runSceneImageStage(p, s, current);
    await inspectMedia(p);
    if (media.portraits.some((c) => c.imageError) || (media.scene && current.sceneImageError)) {
      throw new Error("定妆生成失败，已保存成功的素材。请检查参考图后再继续。");
    }
    if (media.videos.length) {
      await runShotVideoStage(p, s, current, media.videos);
      await inspectMedia(p);
      if (!current.shots.every(hasVideo) || media.videos.some((v) => v.pendingTaskId || v.videoError)) {
        throw new Error("有镜头未完成，未自动拼接。可在分段视频页检查失败原因或继续轮询。");
      }
    }
    if (media.compose) await runComposeStage(p, s, current);
    return p;
  }
  if (!ep) throw new Error("未找到指定分集");
  switch (action) {
    case "scene": return runSceneImageStage(p, s, ep);
    case "storyboard": return runStoryboardStage(p, s, ep);
    case "optimize_prompts": return runOptimizePromptsStage(p, s, ep, req.shotId);
    case "videos": return runShotVideoStage(p, s, ep, videoTargets(ep, req), req.forceRegenerate);
    case "compose": return runComposeStage(p, s, ep);
  }
}
