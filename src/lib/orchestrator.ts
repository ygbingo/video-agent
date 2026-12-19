import {
  appendLog,
  getProject,
  loadSettings,
  saveProject,
} from "./storage";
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
import { generateShotVideo } from "./providers/video";
import { composeEpisodeVideo } from "./composer";
import type { DramaProject } from "./types";

async function requireProject(projectId: string): Promise<DramaProject> {
  const project = await getProject(projectId);
  if (!project) {
    throw new Error("未找到对应的短剧项目");
  }
  return project;
}

export async function runScriptStage(projectId: string): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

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

  project.script = script;
  project.title = script.title || project.title;
  project.characters = characters;
  project.currentStage = "characters";
  appendLog(
    project,
    "script",
    "success",
    `剧本圣经《${script.title}》构建完成，同步创建 ${characters.length} 位核心角色档案`
  );
  return saveProject(project);
}

export async function runCharacterImageStage(
  projectId: string,
  characterId?: string
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const targets = characterId
    ? project.characters.filter((c) => c.id === characterId)
    : project.characters;

  if (targets.length === 0) {
    throw new Error("没有可生成定妆照的角色，请先完成剧本构建。");
  }

  appendLog(
    project,
    "characters",
    "info",
    characterId
      ? `开始重绘角色「${targets[0].name}」定妆形象（${settings.imageProvider.toUpperCase()}）`
      : `开始批量生成 ${targets.length} 位角色定妆照（${settings.imageProvider.toUpperCase()}）`
  );

  for (const ch of targets) {
    ch.imageStatus = "generating";
    ch.imageError = undefined;
  }
  await saveProject(project);

  for (const ch of targets) {
    try {
      const result = await generateCharacterImage(project, ch, settings);
      ch.imageStatus = "completed";
      ch.localImagePath = result.localImagePath;
      ch.imageUrl = result.imageUrl;
      ch.remoteImageUrl = result.remoteImageUrl;
      ch.imageError = undefined;
      appendLog(
        project,
        "characters",
        "success",
        `角色「${ch.name}」定妆形象生成完毕，已锁定为视频参考锚点`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ch.imageStatus = "failed";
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

export async function runEpisodesStage(projectId: string): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  appendLog(
    project,
    "episodes",
    "info",
    `启动分集编剧 Agent，规划 ${project.episodeCount} 集剧情大纲`
  );
  await saveProject(project);

  const episodes = await generateEpisodesOutline(project, settings);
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

export async function runSceneImageStage(
  projectId: string,
  episodeId?: string
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const episode =
    project.episodes.find((e) => e.id === (episodeId || project.activeEpisodeId)) ||
    project.episodes[0];
  if (!episode) {
    throw new Error("未找到对应分集，无法生成主场景定妆图。");
  }

  episode.sceneImageStatus = "generating";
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
    episode.sceneImageStatus = "completed";
    episode.localSceneImagePath = res.localImagePath;
    episode.sceneImageUrl = res.imageUrl;
    episode.remoteSceneImageUrl = res.remoteImageUrl;
    episode.sceneImageError = undefined;
    appendLog(
      project,
      "storyboard",
      "success",
      `第 ${episode.episodeNumber} 集主场景定妆图已就绪，将与人物定妆照协同锁定空间一致性`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    episode.sceneImageStatus = "failed";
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

export async function runStoryboardStage(
  projectId: string,
  episodeId?: string
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const episode =
    project.episodes.find((e) => e.id === (episodeId || project.activeEpisodeId)) ||
    project.episodes[0];

  if (!episode) {
    throw new Error("请先生成分集剧情大纲，再拆解分段镜头。");
  }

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
  episode.shots = shots;
  episode.qualityReview = qualityReview;
  episode.composed = undefined;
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

export async function runOptimizePromptsStage(
  projectId: string,
  episodeId?: string,
  shotId?: string
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const episode =
    project.episodes.find((e) => e.id === (episodeId || project.activeEpisodeId)) ||
    project.episodes[0];
  if (!episode) {
    throw new Error("未找到指定分集");
  }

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

export async function runShotVideoStage(
  projectId: string,
  episodeId: string,
  shotId?: string,
  forceRegenerate = false
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const episode =
    project.episodes.find((e) => e.id === episodeId) || project.episodes[0];
  if (!episode) {
    throw new Error("未找到指定分集");
  }

  const targets = shotId
    ? episode.shots.filter((s) => s.id === shotId)
    : episode.shots.filter(
        (s) => forceRegenerate || s.videoStatus !== "completed"
      );

  if (targets.length === 0) {
    appendLog(
      project,
      "videos",
      "info",
      `第 ${episode.episodeNumber} 集所有镜头均已生成完成，无需重复生成。`
    );
    return saveProject(project);
  }

  appendLog(
    project,
    "videos",
    "info",
    shotId
      ? `开始生成第 ${episode.episodeNumber} 集 · 镜头 #${targets[0].shotNumber}（${settings.videoProvider.toUpperCase()}）`
      : `开始批量生成第 ${episode.episodeNumber} 集 ${targets.length} 个分段视频（${settings.videoProvider.toUpperCase()}）`
  );

  for (const shot of targets) {
    // Clear stale failed taskId so retrying a failed shot submits a brand-new Seedance task
    // (only preserve taskId when resuming an interrupted queued/generating task)
    if (forceRegenerate || shot.videoStatus === "failed") {
      shot.videoTaskId = undefined;
    }
    shot.videoStatus = "generating";
    shot.videoError = undefined;
  }
  await saveProject(project);

  for (const shot of targets) {
    try {
      const result = await generateShotVideo(
        project,
        episode,
        shot,
        settings,
        async (taskId) => {
          shot.videoTaskId = taskId;
          shot.videoStatus = "queued";
          appendLog(
            project,
            "videos",
            "info",
            `镜头 #${shot.shotNumber} 已提交 Seedance 任务（ID: ${taskId}），轮询渲染中...`
          );
          await saveProject(project);
        }
      );

      shot.videoStatus = "completed";
      shot.localVideoPath = result.localVideoPath;
      shot.videoUrl = result.videoUrl;
      shot.remoteVideoUrl = result.remoteVideoUrl;
      shot.lastFrameUrl = result.lastFrameUrl;
      shot.videoTaskId = result.videoTaskId;
      shot.videoError = undefined;
      shot.updatedAt = new Date().toISOString();

      appendLog(
        project,
        "videos",
        "success",
        `镜头 #${shot.shotNumber}「${shot.title}」分段视频生成完成`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      shot.videoStatus = "failed";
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
    episode.shots.every((s) => s.videoStatus === "completed")
  ) {
    project.currentStage = "compose";
  }

  return saveProject(project);
}

export async function runComposeStage(
  projectId: string,
  episodeId?: string
): Promise<DramaProject> {
  const project = await requireProject(projectId);
  const settings = await loadSettings();

  const episode =
    project.episodes.find((e) => e.id === (episodeId || project.activeEpisodeId)) ||
    project.episodes[0];
  if (!episode) {
    throw new Error("未找到可拼接的分集");
  }

  episode.composed = {
    ...(episode.composed || {}),
    status: "generating",
    error: undefined,
  };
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
    episode.composed = composed;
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
      status: "failed",
      error: msg,
    };
    appendLog(project, "compose", "error", `FFmpeg 合成失败：${msg}`);
  }

  return saveProject(project);
}

/**
 * Full end-to-end automated pipeline (断点续传：自动跳过已完成的步骤，一路跑通到成片导出)
 */
export async function runAutoPipeline(
  projectId: string,
  episodeId?: string
): Promise<DramaProject> {
  let project = await requireProject(projectId);
  appendLog(
    project,
    "system",
    "info",
    "启动一键全自动短剧生产 Agent（断点续传模式）"
  );
  await saveProject(project);

  if (!project.script || project.characters.length === 0) {
    project = await runScriptStage(projectId);
  }

  const needsCharImages = project.characters.some(
    (c) => c.imageStatus !== "completed"
  );
  if (needsCharImages) {
    project = await runCharacterImageStage(projectId);
  }

  if (project.episodes.length === 0) {
    project = await runEpisodesStage(projectId);
  }

  const targetEp =
    project.episodes.find((e) => e.id === (episodeId || project.activeEpisodeId)) ||
    project.episodes[0];
  if (!targetEp) {
    throw new Error("自动流水线未能生成有效分集");
  }

  if (targetEp.shots.length === 0) {
    project = await runStoryboardStage(projectId, targetEp.id);
  }

  const settings = await loadSettings();
  const epBeforeVideo =
    project.episodes.find((e) => e.id === targetEp.id) || project.episodes[0];
  if (settings.useSceneAnchor && epBeforeVideo.sceneImageStatus !== "completed") {
    project = await runSceneImageStage(projectId, epBeforeVideo.id);
  }

  const refreshedEp =
    project.episodes.find((e) => e.id === targetEp.id) || project.episodes[0];
  if (refreshedEp.shots.some((s) => s.videoStatus !== "completed")) {
    project = await runShotVideoStage(projectId, refreshedEp.id, undefined, false);
  }

  const epAfterVideo =
    project.episodes.find((e) => e.id === targetEp.id) || project.episodes[0];
  if (epAfterVideo.shots.some((s) => s.videoStatus === "completed")) {
    project = await runComposeStage(projectId, epAfterVideo.id);
    appendLog(
      project,
      "system",
      "success",
      `一键全自动流水线执行完毕！第 ${epAfterVideo.episodeNumber} 集已就绪。`
    );
  } else {
    appendLog(
      project,
      "system",
      "warn",
      `流水线停在分段视频阶段：当前尚无成功生成的镜头，请修复视频配置后在「05 分段视频」重试。`
    );
  }
  return saveProject(project);
}
