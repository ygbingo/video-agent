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
import { hasVideo, pendingId, videoSource } from "@/lib/assets";
import { referenceWarnings } from "@/lib/references";
import type { DramaProject, Episode, ProviderSettings } from "@/lib/types";
import { videoImpact, type VersionTarget } from "@/lib/versions";
import { VersionPicker } from "../VersionPicker";

interface VideosStageProps {
  project: DramaProject;
  activeEpisode: Episode | undefined;
  busyAction: string | null;
  settings: ProviderSettings;
  onSelectVersion: (target: VersionTarget) => Promise<void>;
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
  settings,
  onSelectVersion,
  onSelectEpisode,
  onGenerateScene,
  onGenerateVideos,
  onGoNext,
}: VideosStageProps) {
  const shots = activeEpisode?.shots || [];
  const { videoProvider, seedanceDraftMode } = settings;
  const completedCount = shots.filter(hasVideo).length;
  const pendingCount = shots.filter(pendingId).length;
  const missingCount = shots.filter((s) => !hasVideo(s) && !pendingId(s)).length;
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
                已请求草稿模式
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
              {activeEpisode.sceneImageUrl ? "重绘主场景图" : "生成主场景图"}
            </button>
          )}
          {activeEpisode && shots.length > 0 && (
            <>
              {missingCount + pendingCount > 0 && (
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
                  {[
                    missingCount ? `生成 ${missingCount} 镜` : "",
                    pendingCount ? `续查 ${pendingCount} 镜` : "",
                  ].filter(Boolean).join(" · ")}
                </button>
              )}
              {completedCount > 0 && !pendingCount && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onGenerateVideos(activeEpisode.id, undefined, true)}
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
                disabled={Boolean(busyAction)}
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
              可用片段 {completedCount} / {shots.length}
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
            const ready = hasVideo(shot);
            const pending = pendingId(shot);
            const isBusy = busyAction === `shot:${shot.id}` ||
              ((busyAction === "videos" || busyAction === "auto") && !!pending);
            const input = shot.videoInput;
            const planned = pending || (ready && input?.mode === "mock" && videoProvider === "mock")
              ? []
              : referenceWarnings(project, activeEpisode, shot, settings)
                .filter((warning) => !input?.warnings?.includes(warning));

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
                  {ready && shot.videoUrl ? (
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
                      {pending && (
                        <div className="mt-1 font-mono-code text-[10px] text-[#9CA3AF]">
                          TASK: {pending}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Top status pill */}
                  <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <span className="rounded-md bg-black/75 px-2 py-0.5 font-mono-code text-[11px] font-semibold text-[#E5A03C] backdrop-blur-sm">
                        #{String(shot.shotNumber).padStart(2, "0")} · 计划 {shot.durationSec}s
                      </span>
                      {ready && input?.mode === "first_frame" && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] text-[#93C5FD]">
                          <Link2 className="h-2.5 w-2.5" />
                          尾帧接力
                        </span>
                      )}
                    </div>
                    {ready && (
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

                  {(shot.localVideoPath || shot.videoStatus === "completed") && (
                    <div className="space-y-1 break-words text-[11px] leading-relaxed text-[#CBD5E1]">
                      <div>{videoSource(input)}</div>
                      {shot.updatedAt && (
                        <p className="text-[#9CA3AF]">当前版本 · {new Date(shot.updatedAt).toLocaleString("zh-CN")}</p>
                      )}
                      {input?.references?.length ? <p>已传入 {input.references.join("、")}</p> : null}
                      {input?.warnings?.length ? (
                        <p className="text-[#9CA3AF]">生成时 · {input.warnings.join(" ")}</p>
                      ) : null}
                      {shot.completionTokens != null && (
                        <p title="usage.completion_tokens">
                          实际用量 {shot.completionTokens.toLocaleString("zh-CN")} tokens · 非账单
                        </p>
                      )}
                      {!ready && (
                        <p className="text-[#FDE68A]">已有生成记录，当前片段不可用，请切换版本或重新生成。</p>
                      )}
                      {shot.videoWarning && <p className="text-[#FDE68A]">{shot.videoWarning}</p>}
                    </div>
                  )}
                  {pending && (
                    <div className="break-all text-[11px] text-[#93C5FD]">
                      已提交，待续查 · {pending}
                    </div>
                  )}
                  {planned.length > 0 && (
                    <div className="text-[11px] leading-relaxed text-[#FDE68A]">
                      {ready ? "重绘时" : "生成时"} · {planned.join(" ")}
                    </div>
                  )}
                  {shot.videoError && (
                    <div className="break-words rounded-lg bg-[#F87171]/10 px-2.5 py-1.5 text-[11px] text-[#F87171]">
                      {ready && "已保留原片段。"}{shot.videoError}
                    </div>
                  )}

                  <VersionPicker
                    options={(shot.videoVersions || []).map((v) =>
                      `${v.updatedAt ? new Date(v.updatedAt).toLocaleString("zh-CN") : "时间未知"} · ${videoSource(v.videoInput)}`
                    )}
                    target={{ kind: "video", episodeId: activeEpisode.id, shotId: shot.id }}
                    onSelect={onSelectVersion}
                    disabled={Boolean(busyAction)}
                    impact={videoImpact(activeEpisode, shot.id) + (pending ? "已提交任务仍可续查。" : "")}
                  />
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      onGenerateVideos(
                        activeEpisode.id,
                        shot.id,
                        ready && !pending
                      )
                    }
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C202C] py-2 text-xs font-medium text-[#E5A03C] ring-1 ring-[#E5A03C]/25 transition hover:bg-[#E5A03C] hover:text-[#0B0C10] disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                    />
                    {pending ? "继续查询已提交任务"
                      : ready ? "重绘此镜头视频"
                      : shot.videoStatus === "failed" ? "重新提交生成任务"
                      : "生成此镜头视频"}
                  </button>
                  {pending && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => onGenerateVideos(activeEpisode.id, shot.id, true)}
                      className="text-xs text-[#CBD5E1] underline underline-offset-4 disabled:opacity-45"
                    >
                      放弃续查，另提交新任务
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
