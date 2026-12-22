"use client";

import {
  CheckCircle2,
  Download,
  FileText,
  Film,
  Layers,
  RefreshCw,
  Scissors,
} from "lucide-react";
import type { DramaProject, Episode, ProviderSettings } from "@/lib/types";
import { hasCut, hasVideo, pendingId, videoSource } from "@/lib/assets";
import type { VersionTarget } from "@/lib/versions";
import { VersionPicker } from "../VersionPicker";

interface ComposeStageProps {
  project: DramaProject;
  activeEpisode: Episode | undefined;
  settings: ProviderSettings;
  busyAction: string | null;
  onSelectEpisode: (episodeId: string) => void;
  onUpdateSettings: (patch: Partial<ProviderSettings>) => Promise<void>;
  onCompose: (episodeId: string) => Promise<void>;
  onSelectVersion: (target: VersionTarget) => Promise<void>;
}

export function ComposeStage({
  project,
  activeEpisode,
  settings,
  busyAction,
  onSelectEpisode,
  onUpdateSettings,
  onCompose,
  onSelectVersion,
}: ComposeStageProps) {
  const shots = (activeEpisode?.shots || []).slice().sort((a, b) => a.shotNumber - b.shotNumber);
  const readyShots = shots.filter(hasVideo);
  const missing = shots.filter((s) => !hasVideo(s));
  const composed = activeEpisode?.composed;
  const playable = hasCut(composed);
  const isVertical = project.aspectRatio === "9:16";
  const isComposing = busyAction === "compose";

  return (
    <div className="space-y-5 animate-stage-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            STAGE 06 · FINAL CUT & FFMPEG COMPOSITION
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            成片拼接、转场、字幕烧录与导出
          </h2>
        </div>

        {activeEpisode && (
          <button
            type="button"
            disabled={Boolean(busyAction) || readyShots.length === 0}
            onClick={() => onCompose(activeEpisode.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-5 py-2.5 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-45"
          >
            {isComposing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Scissors className="h-3.5 w-3.5" />
            )}
            {playable ? "重新合成" : `拼接第 ${activeEpisode.episodeNumber} 集`}
            （{readyShots.length}/{shots.length} 镜）
          </button>
        )}
      </div>

      {/* Episode tabs */}
      {project.episodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#141720] px-4 py-2.5 ring-1 ring-white/8">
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
              {hasCut(ep.composed) ? ep.composed?.stale ? " · 待复核" : " · 有成片" : ""}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Master Preview Monitor */}
        <div className="lg:col-span-7">
          <div className="flex flex-col items-center justify-center rounded-2xl bg-[#11131A] p-5 ring-1 ring-white/8">
            <div
              className={`relative overflow-hidden rounded-xl bg-black ring-1 ring-white/10 ${
                isVertical ? "aspect-[9/16] w-full max-w-[330px]" : "aspect-video w-full"
              }`}
            >
              {playable && composed?.videoUrl ? (
                <video
                  key={composed.videoUrl}
                  src={composed.videoUrl}
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                >
                  {composed.vttUrl && !composed.options?.burnSubtitles && (
                    <track
                      kind="subtitles"
                      src={composed.vttUrl}
                      srcLang="zh"
                      label="中文字幕"
                      default
                    />
                  )}
                </video>
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <Film className="mb-3 h-10 w-10 text-[#374151]" />
                  <div className="text-sm font-medium text-[#E2E8F0]">
                    {composed?.status === "completed" ? "成片文件缺失或不可用" : "主监视器待出片"}
                  </div>
                  <p className="mt-1.5 text-xs text-[#6B7280]">
                    {readyShots.length > 0
                      ? `可拼接 ${readyShots.length} 个片段`
                      : "请先在「分段视频」阶段生成至少 1 个镜头视频"}
                  </p>
                </div>
              )}

              {isComposing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 backdrop-blur-xs">
                  <RefreshCw className="mb-2.5 h-7 w-7 animate-spin text-[#E5A03C]" />
                  <span className="text-xs text-[#FDE68A]">
                    正在标准化分辨率、转场混音与字幕烧录...
                  </span>
                </div>
              )}
            </div>

            {playable && composed?.videoUrl && (
              <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl bg-[#171A24] px-4 py-3 ring-1 ring-white/8">
                <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {composed.source || "成片来源未知"}
                    {composed.composedAt && ` · ${new Date(composed.composedAt).toLocaleString("zh-CN")}`}
                    {composed.durationSec != null && ` · ${composed.durationSec}s`}
                    {composed.shotPaths ? ` · ${composed.shotPaths.length} 个片段` : " · 镜头版本未知"}
                    {composed.options?.burnSubtitles ? " · 已烧录硬字幕" : ""}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {composed.subtitleUrl && (
                    <a
                      href={`${composed.subtitleUrl}?download=1`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D0F15] px-3 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/10 hover:text-white"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      下载 SRT 字幕
                    </a>
                  )}
                  <a
                    href={`${composed.videoUrl}?download=1`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A03C] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载成片 MP4
                  </a>
                </div>
              </div>
            )}

            {playable && composed?.stale && (
              <p className="mt-3 w-full text-xs leading-relaxed text-[#FDE68A]">
                镜头已变更或缺失，当前成片可能与所选片段不符。请核对后重新合成。
              </p>
            )}
            {activeEpisode && activeEpisode.composedVersions?.length ? (
              <div className="mt-3 w-full">
                <VersionPicker
                  key={activeEpisode.id}
                  options={activeEpisode.composedVersions.map((v) =>
                    [v.composedAt ? new Date(v.composedAt).toLocaleString("zh-CN") : "时间未知",
                      v.source || "来源未知", v.durationSec != null && `${v.durationSec}s`].filter(Boolean).join(" · ")
                  )}
                  target={{ kind: "compose", episodeId: activeEpisode.id }}
                  onSelect={onSelectVersion}
                  disabled={Boolean(busyAction)}
                  impact="同时切换该版字幕，当前分段视频不变。"
                />
              </div>
            ) : null}
            {composed?.error && (
              <div className="mt-4 w-full rounded-xl bg-[#F87171]/10 px-4 py-3 text-xs text-[#F87171]">
                上次合成失败。{playable && "已保留原成片。"}{composed.error}
              </div>
            )}
          </div>
        </div>

        {/* FFmpeg Composition Controls & Timeline Strip */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8">
            <div className="mb-3.5 flex items-center gap-2 text-xs font-semibold text-[#E5A03C]">
              <Layers className="h-4 w-4" />
              <span>FFmpeg 后期合成参数</span>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1.5 block text-[#9CA3AF]">镜头转场方式</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "fade", label: "柔和淡入淡出 (xfade)" },
                      { value: "none", label: "快节奏硬切 (concat)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        onUpdateSettings({ transitionType: opt.value })
                      }
                      className={`rounded-xl px-3 py-2 text-left transition ring-1 ${
                        settings.transitionType === opt.value
                          ? "bg-[#E5A03C]/15 text-[#E5A03C] ring-[#E5A03C]/60"
                          : "bg-[#0D0F15] text-[#9CA3AF] ring-white/8 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[#9CA3AF]">
                  配音轨模式（兼容 Seedance 原生音画）
                </label>
                <select
                  value={settings.ttsProvider}
                  disabled={Boolean(busyAction)}
                  onChange={(e) =>
                    onUpdateSettings({
                      ttsProvider: e.target.value as ProviderSettings["ttsProvider"],
                    })
                  }
                  className="w-full rounded-xl bg-[#0D0F15] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
                >
                  <option value="none">保留片段原生音轨（不叠额外 TTS）</option>
                  <option value="mock">混入本机演示中文配音 (macOS)</option>
                  <option value="openai">混入 OpenAI TTS 配音轨</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[#0D0F15] px-3.5 py-2.5 ring-1 ring-white/6">
                <span className="text-[#CBD5E1]">
                  根据分镜台词自动生成 SRT 并烧录硬字幕
                </span>
                <input
                  type="checkbox"
                  disabled={Boolean(busyAction)}
                  checked={settings.burnSubtitles}
                  onChange={(e) =>
                    onUpdateSettings({ burnSubtitles: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#E5A03C]"
                />
              </label>
            </div>
          </div>

          {/* Timeline Sequence Strip */}
          <div className="rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-medium text-white">下次合成使用的镜头</span>
              <span className="font-mono-code text-[#9CA3AF]">
                {readyShots.length} / {shots.length} 片段就绪
              </span>
            </div>

            {missing.length > 0 && (
              <p className="mb-3 text-xs leading-relaxed text-[#FDE68A]">
                {missing.map((s) => `#${s.shotNumber}`).join("、")} 暂无可用片段。
                {readyShots.length > 0 && "现在合成将跳过这些镜头。"}
              </p>
            )}
            <div className="space-y-2">
              {shots.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#0D0F15] px-3 py-2 text-xs ring-1 ring-white/6"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono-code text-[11px] text-[#E5A03C]">
                      #{String(s.shotNumber).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[#E2E8F0]">
                        {s.title}
                      </div>
                      <div className="truncate text-[11px] text-[#6B7280]">
                        {s.dialogue || s.shotSize}
                      </div>
                      <div className="break-words text-[11px] text-[#9CA3AF]">
                        {hasVideo(s) ? videoSource(s.videoInput)
                          : s.videoStatus === "completed" ? "文件缺失" : "暂无片段"}
                        {pendingId(s) && " · 新任务待续查"}
                      </div>
                      {s.videoWarning && <p className="text-[11px] text-[#FDE68A]">{s.videoWarning}</p>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono-code text-[11px] text-[#9CA3AF]">
                      计划 {s.durationSec}s
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        hasVideo(s)
                          ? "bg-[#34D399]"
                          : s.videoStatus === "failed"
                            ? "bg-[#F87171]"
                            : "bg-[#374151]"
                      }`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
