"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Film,
  FolderPlus,
  ListVideo,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  Terminal,
  Trash2,
  Users,
  Video,
  Wand2,
} from "lucide-react";
import type {
  AspectRatio,
  DramaProject,
  PipelineStage,
  ProjectSummary,
  ProviderSettings,
} from "@/lib/types";
import { hasCut, hasVideo } from "@/lib/assets";
import type { Estimate, RunRequest } from "@/lib/estimate";
import type { VersionTarget } from "@/lib/versions";
import { EstimateDialog } from "./EstimateDialog";
import { AssetSummary } from "./AssetSummary";
import { NewProjectView } from "./NewProjectView";
import { SettingsModal, type ClientSettings } from "./SettingsModal";
import { ScriptStage } from "./stages/ScriptStage";
import { CharactersStage } from "./stages/CharactersStage";
import { EpisodesStage } from "./stages/EpisodesStage";
import { StoryboardStage } from "./stages/StoryboardStage";
import { VideosStage } from "./stages/VideosStage";
import { ComposeStage } from "./stages/ComposeStage";

const STAGES: Array<{
  id: PipelineStage;
  num: string;
  label: string;
  sub: string;
  icon: typeof BookOpen;
}> = [
  { id: "script", num: "01", label: "剧本构建", sub: "总纲与视觉圣经", icon: BookOpen },
  { id: "characters", num: "02", label: "人物形象", sub: "Seedream 定妆图", icon: Users },
  { id: "episodes", num: "03", label: "分集剧情", sub: "钩子与悬念拆解", icon: ListVideo },
  { id: "storyboard", num: "04", label: "分段镜头", sub: "运镜与台词脚本", icon: Clapperboard },
  { id: "videos", num: "05", label: "分段视频", sub: "Seedance 生成", icon: Video },
  { id: "compose", num: "06", label: "成片拼接", sub: "FFmpeg 字幕导出", icon: Scissors },
];

const DEFAULT_CLIENT_SETTINGS: ClientSettings = {
  llmProvider: "mock",
  imageProvider: "mock",
  videoProvider: "mock",
  ttsProvider: "none",
  arkApiKey: "",
  arkBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
  arkLlmModel: "doubao-1-5-pro-32k-250115",
  arkImageModel: "doubao-seedream-5-5-261028",
  arkVideoModel: "doubao-seedance-2-5-260628",
  arkVideoApiKey: "",
  arkVideoBaseUrl: "",
  openaiApiKey: "",
  openaiBaseUrl: "https://api.openai.com/v1",
  openaiLlmModel: "gpt-4o-mini",
  openaiImageModel: "gpt-image-1",
  openaiTtsModel: "tts-1",
  openaiTtsVoice: "alloy",
  generateAudio: true,
  useCharacterReference: true,
  useSceneAnchor: true,
  enableFrameContinuity: true,
  seedanceDraftMode: false,
  burnSubtitles: true,
  transitionType: "fade",
  transitionDuration: 0.4,
};

export function DramaStudio() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState<DramaProject | null>(null);
  const [viewMode, setViewMode] = useState<"studio" | "new">("new");
  const [activeStage, setActiveStage] = useState<PipelineStage>("script");
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_CLIENT_SETTINGS);
  const [ffmpeg, setFfmpeg] = useState<{ available: boolean; version?: string }>({
    available: true,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const saveDraft = useRef<(() => Promise<boolean>) | null>(null);
  const latestUpdatedAt = useRef<string | undefined>(undefined);
  latestUpdatedAt.current = project?.updatedAt;
  const [review, setReview] = useState<{
    estimate: Estimate;
    resolve: (approved: boolean) => void;
  } | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const loadSettingsData = useCallback(async () => {
    const res = await fetch("/api/settings");
    if (res.ok) {
      const data = await res.json();
      setSettings(data.settings);
      setFfmpeg(data.ffmpeg || { available: true });
    }
  }, []);

  const refreshProjectList = useCallback(async () => {
    const res = await fetch("/api/projects");
    if (res.ok) {
      const data = await res.json();
      setProjects(data.projects || []);
      return (data.projects || []) as ProjectSummary[];
    }
    return [];
  }, []);

  const openProject = useCallback(async (projectId: string) => {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (!res.ok) return;
    const data = await res.json();
    const loaded = data.project as DramaProject;
    setProject(loaded);
    setActiveStage(loaded.currentStage || "script");
    setViewMode("studio");
    setErrorBanner(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await loadSettingsData();
        const list = await refreshProjectList();
        if (!active) return;
        if (list.length > 0) {
          await openProject(list[0].id);
        } else {
          setViewMode("new");
        }
      } finally {
        if (active) setBootLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadSettingsData, refreshProjectList, openProject]);

  const activeEpisode = useMemo(() => {
    if (!project || project.episodes.length === 0) return undefined;
    return (
      project.episodes.find((e) => e.id === project.activeEpisodeId) ||
      project.episodes[0]
    );
  }, [project]);

  const engineLabel = useMemo(() => {
    if (
      settings.llmProvider === "mock" &&
      settings.imageProvider === "mock" &&
      settings.videoProvider === "mock"
    ) {
      return "Mock 演示引擎";
    }
    if (settings.videoProvider === "ark" || settings.llmProvider === "ark") {
      return "火山方舟 Ark";
    }
    return "混合 API 模式";
  }, [settings]);

  const handleSaveSettings = async (patch: Partial<ProviderSettings>) => {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setSettings(data.settings);
    }
  };

  const handleSaveProject = async (
    patch: Partial<DramaProject> & { selectVersion?: VersionTarget; restoreRevision?: string },
    logMessage?: string
  ) => {
    if (!project) return false;
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patch,
          logMessage,
          expectedUpdatedAt: latestUpdatedAt.current ?? project.updatedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      latestUpdatedAt.current = data.project.updatedAt;
      setProject(data.project);
      if (patch.restoreRevision) setActiveStage(data.project.currentStage);
      await refreshProjectList();
      return true;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "保存失败");
      return false;
    }
  };

  const onSelectVersion = async (selectVersion: VersionTarget) => {
    if (saveDraft.current && !(await saveDraft.current())) return;
    await handleSaveProject({ selectVersion });
  };

  const runAction = async (
    projectId: string,
    payload: RunRequest,
    busyKey: string,
    nextStageOnSuccess?: PipelineStage
  ) => {
    setBusyAction("preview");
    setErrorBanner(null);
    const post = async (approval: { preview: true } | { confirmation: string }) => {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, ...approval }),
      });
      const data = await res.json();
      if (data.project) {
        setProject(data.project);
        if (!res.ok || data.continueAuto) setActiveStage(data.project.currentStage);
        await refreshProjectList();
      }
      if (!res.ok) throw new Error(data.error || "执行失败");
      return data;
    };
    try {
      // Price the saved cast, prompts and durations, including edits made just
      // before clicking the global one-click action.
      if (saveDraft.current && !(await saveDraft.current())) return;
      // The second review is only needed when the first model determines
      // actual paid media quantities, e.g. shot durations or dialogue count.
      for (;;) {
        setBusyAction("preview");
        const { estimate, confirmation } = await post({ preview: true });
        const approved = await new Promise<boolean>((resolve) => setReview({ estimate, resolve }));
        if (!approved) return;
        setBusyAction(busyKey);
        const result = await post({ confirmation });
        if (!result.continueAuto) break;
      }
      if (nextStageOnSuccess) setActiveStage(nextStageOnSuccess);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "网络请求失败");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateProject = async (
    input: {
      title: string;
      premise: string;
      genre: string;
      visualStyle: string;
      aspectRatio: AspectRatio;
      episodeCount: number;
      shotsPerEpisode: number;
    },
    autoRunAfterCreate: boolean
  ) => {
    setBusyAction("create");
    setErrorBanner(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || "创建项目失败");
        return;
      }
      const created = data.project as DramaProject;
      setProject(created);
      setViewMode("studio");
      setActiveStage("script");
      await refreshProjectList();

      if (autoRunAfterCreate) {
        await runAction(created.id, { action: "auto" }, "auto", "compose");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteProject = async (id: string) => {
    await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const nextList = await refreshProjectList();
    if (project?.id === id) {
      if (nextList.length > 0) {
        await openProject(nextList[0].id);
      } else {
        setProject(null);
        setViewMode("new");
      }
    }
  };

  const getStageDone = (stage: PipelineStage): boolean => {
    if (!project) return false;
    switch (stage) {
      case "script":
        return Boolean(project.script);
      case "characters":
        return (
          project.characters.length > 0 &&
          project.characters.every((c) => c.imageAvailable)
        );
      case "episodes":
        return project.episodes.length > 0;
      case "storyboard":
        return Boolean(activeEpisode && activeEpisode.shots.length > 0);
      case "videos":
        return Boolean(
          activeEpisode &&
            activeEpisode.shots.length > 0 &&
            activeEpisode.shots.every(hasVideo)
        );
      case "compose":
        return hasCut(activeEpisode?.composed) && !activeEpisode?.composed?.stale;
    }
  };

  return (
    <div className="flex h-screen flex-col bg-[#0B0C10] text-[#F4F5F7]">
      {/* Compact Single-Row Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-[#101219] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (project) setViewMode("studio");
            }}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E5A03C] text-[#0B0C10]">
              <Film className="h-4 w-4" />
            </div>
            <div className="text-left">
              <div className="text-sm font-semibold tracking-tight text-white">
                剧片工坊
              </div>
              <div className="font-mono-code text-[10px] tracking-wider text-[#6B7280]">
                DRAMAFORGE AGENT
              </div>
            </div>
          </button>

          {project && viewMode === "studio" && (
            <>
              <div className="h-5 w-px bg-white/10" />
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-medium text-[#E2E8F0]">
                  《{project.title}》
                </span>
                <span className="hidden rounded bg-[#1A1E2A] px-1.5 py-0.5 font-mono-code text-[10px] text-[#E5A03C] sm:inline-block">
                  {project.aspectRatio}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {project && viewMode === "studio" && (
            <button
              type="button"
              onClick={() => setLogsOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ring-1 transition ${
                logsOpen
                  ? "bg-[#E5A03C]/16 text-[#E5A03C] ring-[#E5A03C]/45"
                  : "bg-[#171A24] text-[#CBD5E1] ring-white/10 hover:bg-[#1F2330] hover:text-white"
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">运行日志</span>
              <span className="font-mono-code text-[10px] opacity-80">
                {project.logs.length}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#171A24] px-3 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/10 transition hover:bg-[#1F2330] hover:text-white"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                settings.videoProvider === "ark" ? "bg-[#34D399]" : "bg-[#E5A03C]"
              }`}
            />
            <span className="hidden sm:inline">{engineLabel}</span>
            <Settings className="h-3.5 w-3.5 text-[#9CA3AF]" />
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => setViewMode("new")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#171A24] px-3 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/10 hover:bg-[#1F2330] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden md:inline">新建短剧</span>
          </button>

          {project && viewMode === "studio" && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                runAction(
                  project.id,
                  { action: "auto", episodeId: activeEpisode?.id },
                  "auto",
                  "compose"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A03C] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#F1B355] disabled:opacity-50"
            >
              {busyAction === "auto" ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              <span>
                {busyAction === "auto" ? "Agent 全自动执行中..." : "一键全自动成片"}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Navigation Rail */}
        <aside className="flex w-60 shrink-0 flex-col border-r border-white/8 bg-[#101219]">
          {/* 6-Stage Agent Pipeline Track */}
          <div className="p-3">
            <div className="mb-2 px-2 font-mono-code text-[10px] tracking-widest text-[#6B7280] uppercase">
              AGENT PIPELINE
            </div>
            <nav className="space-y-1">
              {STAGES.map((st) => {
                const Icon = st.icon;
                const active = viewMode === "studio" && activeStage === st.id;
                const done = getStageDone(st.id);

                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={!project}
                    onClick={() => {
                      setViewMode("studio");
                      setActiveStage(st.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                      active
                        ? "bg-[#E5A03C]/14 text-white ring-1 ring-[#E5A03C]/45"
                        : "text-[#9CA3AF] hover:bg-white/4 hover:text-[#E2E8F0]"
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-[#E5A03C]" : "text-[#6B7280]"
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium">
                          <span className="font-mono-code text-[10px] opacity-60">
                            {st.num}
                          </span>
                          <span>{st.label}</span>
                        </div>
                        <div className="text-[10px] text-[#6B7280]">{st.sub}</div>
                      </div>
                    </div>
                    {done && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Project History Switcher */}
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-white/8 p-3">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="font-mono-code text-[10px] tracking-widest text-[#6B7280] uppercase">
                PROJECTS ({projects.length})
              </span>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setViewMode("new")}
                title="新建短剧项目"
                className="text-[#9CA3AF] hover:text-[#E5A03C]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="px-2 py-4 text-xs text-[#6B7280]">
                暂无已保存短剧项目
              </div>
            ) : (
              <div className="space-y-1">
                {projects.map((item) => {
                  const selected = viewMode === "studio" && project?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition ${
                        selected
                          ? "bg-[#1A1E2A] text-white"
                          : "text-[#9CA3AF] hover:bg-white/4 hover:text-[#E2E8F0]"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => openProject(item.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-medium">{item.title}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono-code text-[10px] text-[#6B7280]">
                          <span>{item.aspectRatio}</span>
                          <span>·</span>
                          <span>
                            {item.completedShots}/{item.totalShots || 0} 镜头
                          </span>
                          {item.hasComposedVideo && (
                            <span className="text-[#34D399]">· 成片</span>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleDeleteProject(item.id)}
                        title="删除项目"
                        className="ml-1 rounded p-1 text-[#6B7280] opacity-0 transition hover:text-[#F87171] group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom rail spacer to stay clear of floating dev badges */}
          <div className="border-t border-white/8 px-3 py-2.5 text-[11px] font-mono-code text-[#4B5563]">
            LOCAL STORE · READY
          </div>
        </aside>

        {/* Center Main Stage Canvas */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {errorBanner && (
            <div className="flex items-center justify-between gap-3 border-b border-[#F87171]/30 bg-[#F87171]/12 px-5 py-2.5 text-xs text-[#FCA5A5]">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#F87171]" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-[#FCA5A5] hover:text-white"
              >
                关闭
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {bootLoading ? (
              <div className="flex h-64 items-center justify-center text-xs text-[#9CA3AF]">
                <RefreshCw className="mr-2 h-4 w-4 animate-spin text-[#E5A03C]" />
                正在加载工作台...
              </div>
            ) : viewMode === "new" || !project ? (
              <NewProjectView
                onCreate={handleCreateProject}
                busy={Boolean(busyAction)}
              />
            ) : (
              <div className="mx-auto max-w-6xl">
                <AssetSummary project={project} episode={activeEpisode} busy={Boolean(busyAction)}
                  onRestore={async (restoreRevision) => { await handleSaveProject({ restoreRevision }); }} />
                {activeStage === "script" && (
                  <ScriptStage
                    project={project}
                    busyAction={busyAction}
                    onRunScript={() =>
                      runAction(project.id, { action: "script" }, "script")
                    }
                    saveDraft={saveDraft}
                    onSaveProject={handleSaveProject}
                    onGoNext={() => setActiveStage("characters")}
                  />
                )}

                {activeStage === "characters" && (
                  <CharactersStage
                    onSelectVersion={onSelectVersion}
                    project={project}
                    busyAction={busyAction}
                    onGenerateImages={(characterId) =>
                      runAction(
                        project.id,
                        { action: "characters", characterId },
                        characterId ? `char:${characterId}` : "characters"
                      )
                    }
                    saveDraft={saveDraft}
                    onSaveProject={handleSaveProject}
                    onGoNext={() => setActiveStage("episodes")}
                  />
                )}

                {activeStage === "episodes" && (
                  <EpisodesStage
                    project={project}
                    busyAction={busyAction}
                    onGenerateEpisodes={() =>
                      runAction(project.id, { action: "episodes" }, "episodes")
                    }
                    saveDraft={saveDraft}
                    onSaveProject={handleSaveProject}
                    onSelectEpisodeForStoryboard={async (episodeId, episodes) => {
                      if (await handleSaveProject({ activeEpisodeId: episodeId, episodes })) setActiveStage("storyboard");
                    }}
                  />
                )}

                {activeStage === "storyboard" && (
                  <StoryboardStage
                    settings={settings}
                    onSelectVersion={onSelectVersion}
                    project={project}
                    activeEpisode={activeEpisode}
                    busyAction={busyAction}
                    onSelectEpisode={(episodeId) =>
                      handleSaveProject({ activeEpisodeId: episodeId })
                    }
                    onGenerateScene={(episodeId) =>
                      runAction(
                        project.id,
                        { action: "scene", episodeId },
                        "scene"
                      )
                    }
                    onGenerateStoryboard={(episodeId) =>
                      runAction(
                        project.id,
                        { action: "storyboard", episodeId },
                        "storyboard"
                      )
                    }
                    onOptimizePrompts={(episodeId, shotId) =>
                      runAction(
                        project.id,
                        { action: "optimize_prompts", episodeId, shotId },
                        shotId ? `opt:${shotId}` : "optimize_prompts"
                      )
                    }
                    saveDraft={saveDraft}
                    onSaveProject={handleSaveProject}
                    onGoNext={() => setActiveStage("videos")}
                  />
                )}

                {activeStage === "videos" && (
                  <VideosStage
                    onSelectVersion={onSelectVersion}
                    project={project}
                    activeEpisode={activeEpisode}
                    busyAction={busyAction}
                    settings={settings}
                    onSelectEpisode={(episodeId) =>
                      handleSaveProject({ activeEpisodeId: episodeId })
                    }
                    onGenerateScene={(episodeId) =>
                      runAction(
                        project.id,
                        { action: "scene", episodeId },
                        "scene"
                      )
                    }
                    onGenerateVideos={(episodeId, shotId, forceRegenerate) =>
                      runAction(
                        project.id,
                        {
                          action: "videos",
                          episodeId,
                          shotId,
                          forceRegenerate,
                        },
                        shotId ? `shot:${shotId}` : "videos"
                      )
                    }
                    onGoNext={() => setActiveStage("compose")}
                  />
                )}

                {activeStage === "compose" && (
                  <ComposeStage
                    onSelectVersion={onSelectVersion}
                    project={project}
                    activeEpisode={activeEpisode}
                    settings={settings}
                    busyAction={busyAction}
                    onSelectEpisode={(episodeId) =>
                      handleSaveProject({ activeEpisodeId: episodeId })
                    }
                    onUpdateSettings={handleSaveSettings}
                    onCompose={(episodeId) =>
                      runAction(
                        project.id,
                        { action: "compose", episodeId },
                        "compose"
                      )
                    }
                  />
                )}
              </div>
            )}
          </div>

          {/* Bottom Compact Live Agent Trace Bar */}
          {logsOpen && project && viewMode === "studio" && (
            <div className="h-32 shrink-0 overflow-y-auto border-t border-white/8 bg-[#0E1016] px-5 py-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono-code text-[10px] tracking-widest text-[#6B7280] uppercase">
                  AGENT TRACE LOG · LIVE
                </span>
                {busyAction && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#E5A03C] animate-film-pulse">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#E5A03C]" />
                    正在执行任务...
                  </span>
                )}
              </div>
              <div className="space-y-1 font-mono-code text-[11px]">
                {project.logs.slice(0, 12).map((log) => (
                  <div key={log.id} className="flex items-start gap-2.5">
                    <span className="shrink-0 text-[#4B5563]">
                      {new Date(log.timestamp).toLocaleTimeString("zh-CN", {
                        hour12: false,
                      })}
                    </span>
                    <span className="shrink-0 uppercase text-[#6B7280]">
                      [{log.stage}]
                    </span>
                    <span
                      className={
                        log.level === "error"
                          ? "text-[#F87171]"
                          : log.level === "success"
                            ? "text-[#34D399]"
                            : "text-[#CBD5E1]"
                      }
                    >
                      {log.message}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {review && (
        <EstimateDialog estimate={review.estimate} onDecision={(approved) => {
          setReview(null);
          review.resolve(approved);
        }} />
      )}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        ffmpeg={ffmpeg}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
