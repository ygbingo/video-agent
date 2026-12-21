"use client";

import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Link2,
  Play,
  RefreshCw,
} from "lucide-react";
import type { DramaProject, Episode } from "@/lib/types";

interface VideosStageProps {
  project: DramaProject;
  activeEpisode: Episode | undefined;
  busyAction: string | null;
  videoProvider: "mock" | "ark";
  seedanceDraftMode?: boolean;
  onSelectEpisode: (episodeId: string) => void;
  onGenerateScene: (episodeId: string) => Promise<void>;
  onGenerateVideos: (
    episodeId: string,
    shotId?: string,
    forceRegenerate?: boolean
  ) => Promise<void>;
  onGoNext: () => void;
}

export function VideosStage({
  project,
  activeEpisode,
  busyAction,
  videoProvider,
  seedanceDraftMode,
  onSelectEpisode,
  onGenerateScene,
  onGenerateVideos,
  onGoNext,
}: VideosStageProps) {
  const shots = activeEpisode?.shots || [];
  const completedCount = shots.filter((s) => s.videoStatus === "completed").length;
  const isVertical = project.aspectRatio === "9:16";

  return (
    <div className="space-y-5 animate-stage-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            <span>
              STAGE 05 · SHOT VIDEO GENERATION (
              {videoProvider === "ark" ? "VOLCENGINE SEEDANCE" : "FFMPEG MOCK PREVIEW"})
            </span>
            {videoProvider === "ark" && seedanceDraftMode && (
              <span className="rounded bg-[#E5A03C]/20 px-2 py-0.5 text-[10px] font-semibold text-[#FDE68A]">
                480P 草稿试拍模式
              </span>
            )}
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            分段视频生成与单镜头审片重绘
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeEpisode && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onGenerateScene(activeEpisode.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3 py-2 text-xs text-[#CBD5E1] ring-1 ring-white/10 hover:bg-[#232838] disabled:opacity-50"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#E5A03C]" />
              {activeEpisode.sceneImageStatus === "completed"
                ? "主场景图已锁定"
                : "先生成主场景参考图"}
            </button>
          )}
          {activeEpisode && shots.length > 0 && (
            <>
              {completedCount < shots.length && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    onGenerateVideos(activeEpisode.id, undefined, false)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-4 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
                >
                  {busyAction === "videos" || busyAction === "auto" ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  批量生成待完成镜头 ({completedCount}/{shots.length})
                </button>
              )}
              {completedCount > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    if (
                      window.confirm(
                        `确定要使用当前视频模型重新生成本集全部 ${shots.length} 个镜头吗？（将覆盖已有分段视频并消耗对应额度）`
                      )
                    ) {
                      onGenerateVideos(activeEpisode.id, undefined, true);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                    completedCount === shots.length
                      ? "bg-[#E5A03C] text-[#0B0C10] hover:bg-[#F1B355]"
                      : "bg-[#191D29] text-[#E5A03C] ring-1 ring-[#E5A03C]/35 hover:bg-[#232838]"
                  }`}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      busyAction === "videos" ? "animate-spin" : ""
                    }`}
                  />
                  全部重绘本集 ({shots.length} 镜)
                </button>
              )}
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={onGoNext}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] ring-1 ring-white/10 hover:bg-[#232838]"
                >
                  前往拼接成片
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Episode selector + progress bar */}
      {project.episodes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#141720] px-4 py-2.5 ring-1 ring-white/8">
          <div className="flex flex-wrap items-center gap-1.5">
            {project.episodes.map((ep) => (
              <button
                key={ep.id}
                type="button"
                onClick={() => onSelectEpisode(ep.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  ep.id === activeEpisode?.id
                    ? "bg-[#E5A03C] text-[#0B0C10]"
                    : "bg-[#0D0F15] text-[#9CA3AF] hover:text-white"
                }`}
              >
                第{ep.episodeNumber}集 · {ep.title}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs font-mono-code">
            <span className="text-[#9CA3AF]">
              已完成 {completedCount} / {shots.length}
            </span>
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[#0D0F15]">
              <div
                className="h-full bg-[#E5A03C] transition-all duration-300"
                style={{
                  width: `${
                    shots.length > 0 ? (completedCount / shots.length) * 100 : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {!activeEpisode || shots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <Film className="mb-3 h-8 w-8 text-[#6B7280]" />
          <div className="text-sm font-medium text-white">当前分集暂无镜头</div>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            请先在「分段镜头」阶段拆解本集分镜脚本。
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-5 ${
            isVertical
              ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              : "md:grid-cols-2"
          }`}
        >
          {shots.map((shot) => {
            const isBusy =
              shot.videoStatus === "generating" ||
              shot.videoStatus === "queued" ||
              busyAction === `shot:${shot.id}`;

            return (
              <div
                key={shot.id}
                className="flex flex-col overflow-hidden rounded-2xl bg-[#141720] ring-1 ring-white/8"
              >
                {/* Video Monitor */}
                <div
                  className={`relative w-full bg-[#0A0B0F] ${
                    isVertical ? "aspect-[9/16]" : "aspect-video"
                  }`}
                >
                  {shot.videoUrl ? (
                    <video
                      key={shot.videoUrl}
                      src={shot.videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-5 text-center">
                      <Film className="mb-2.5 h-8 w-8 text-[#374151]" />
                      <div className="text-xs font-medium text-[#CBD5E1]">
                        SHOT {String(shot.shotNumber).padStart(2, "0")} ·{" "}
                        {shot.title}
                      </div>
                      <div className="mt-1 text-[11px] text-[#6B7280]">
                        {shot.shotSize} · {shot.cameraMovement} · {shot.durationSec}s
                      </div>
                    </div>
                  )}

                  {isBusy && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 p-4 text-center backdrop-blur-xs">
                      <RefreshCw className="mb-2.5 h-6 w-6 animate-spin text-[#E5A03C]" />
                      <div className="text-xs font-medium text-[#FDE68A]">
                        {videoProvider === "ark"
                          ? "Seedance 云端渲染中..."
                          : "FFmpeg 渲染分段预览中..."}
                      </div>
                      {shot.videoTaskId && (
                        <div className="mt-1 font-mono-code text-[10px] text-[#9CA3AF]">
                          TASK: {shot.videoTaskId}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Top status pill */}
                  <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <span className="rounded-md bg-black/75 px-2 py-0.5 font-mono-code text-[11px] font-semibold text-[#E5A03C] backdrop-blur-sm">
                        #{String(shot.shotNumber).padStart(2, "0")} · {shot.durationSec}s
                      </span>
                      {shot.continuityMode === "continue_prev_frame" && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] text-[#93C5FD]">
                          <Link2 className="h-2.5 w-2.5" />
                          尾帧接力
                        </span>
                      )}
                    </div>
                    {shot.videoStatus === "completed" && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[11px] text-[#34D399]">
                        <CheckCircle2 className="h-3 w-3" />
                        已生成
                      </span>
                    )}
                    {shot.videoStatus === "failed" && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 text-[11px] text-[#F87171]">
                        <AlertCircle className="h-3 w-3" />
                        失败
                      </span>
                    )}
                  </div>
                </div>

                {/* Metadata & Regenerate button */}
                <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                  <div>
                    <div className="truncate text-sm font-medium text-white">
                      {shot.title}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#9CA3AF]">
                      {shot.dialogue ? `“${shot.dialogue}”` : shot.visualPrompt}
                    </p>
                  </div>

                  {shot.videoError && (
                    <div className="rounded-lg bg-[#F87171]/10 px-2.5 py-1.5 text-[11px] text-[#F87171]">
                      {shot.videoError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      onGenerateVideos(
                        activeEpisode.id,
                        shot.id,
                        shot.videoStatus === "completed"
                      )
                    }
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C202C] py-2 text-xs font-medium text-[#E5A03C] ring-1 ring-[#E5A03C]/25 transition hover:bg-[#E5A03C] hover:text-[#0B0C10] disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                    />
                    {shot.videoStatus === "completed"
                      ? "重绘此镜头视频"
                      : shot.videoStatus === "failed"
                        ? "断点重试生成"
                        : "生成此镜头视频"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
