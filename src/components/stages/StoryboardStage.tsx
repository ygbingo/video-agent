"use client";

import { useEffect, useImperativeHandle, useState, type Ref } from "react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clapperboard,
  Image as ImageIcon,
  Link2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import type {
  ContinuityMode,
  DialogueMode,
  DramaProject,
  Episode,
  ShotBeatType,
  ProviderSettings,
  ShotItem,
} from "@/lib/types";

import { sceneImpact, type VersionTarget } from "@/lib/versions";
import { referenceWarnings } from "@/lib/references";
import { VersionPicker } from "../VersionPicker";

interface StoryboardStageProps {
  settings: ProviderSettings;
  onSelectVersion: (target: VersionTarget) => Promise<void>;
  project: DramaProject;
  activeEpisode: Episode | undefined;
  busyAction: string | null;
  onSelectEpisode: (episodeId: string) => void;
  onGenerateScene: (episodeId: string) => Promise<void>;
  onGenerateStoryboard: (episodeId: string) => Promise<void>;
  onOptimizePrompts: (episodeId: string, shotId?: string) => Promise<void>;
  onSaveProject: (patch: Partial<DramaProject>, logMsg?: string) => Promise<boolean>;
  saveDraft: Ref<() => Promise<boolean>>;
  onGoNext: () => void;
}

const BEAT_META: Record<
  ShotBeatType,
  { label: string; color: string; bg: string }
> = {
  hook: { label: "3秒钩子", color: "#F59E0B", bg: "rgba(245,158,11,0.16)" },
  escalate: { label: "压迫升级", color: "#94A3B8", bg: "rgba(148,163,184,0.14)" },
  turn: { label: "底牌触发", color: "#60A5FA", bg: "rgba(96,165,250,0.16)" },
  payoff: { label: "反杀爽点", color: "#34D399", bg: "rgba(52,211,153,0.16)" },
  cliffhanger: { label: "悬念卡点", color: "#F87171", bg: "rgba(248,113,113,0.16)" },
};

export function StoryboardStage({
  project,
  settings,
  onSelectVersion,
  activeEpisode,
  busyAction,
  onSelectEpisode,
  onGenerateScene,
  onGenerateStoryboard,
  onOptimizePrompts,
  onSaveProject,
  saveDraft,
  onGoNext,
}: StoryboardStageProps) {
  const [shots, setShots] = useState<ShotItem[]>(activeEpisode?.shots || []);
  const [scenePrompt, setScenePrompt] = useState(
    activeEpisode?.sceneAnchorPrompt || ""
  );
  const [primaryLocation, setPrimaryLocation] = useState(
    activeEpisode?.primaryLocation || ""
  );
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setShots(activeEpisode?.shots || []);
    setScenePrompt(activeEpisode?.sceneAnchorPrompt || "");
    setPrimaryLocation(activeEpisode?.primaryLocation || "");
    setDirty(false);
  }, [
    activeEpisode?.id,
    project.updatedAt,
    activeEpisode?.shots,
    activeEpisode?.sceneAnchorPrompt,
    activeEpisode?.primaryLocation,
  ]);

  const updateShot = (shotId: string, patch: Partial<ShotItem>) => {
    setShots((prev) =>
      prev.map((s) => (s.id === shotId ? { ...s, ...patch } : s))
    );
    setDirty(true);
  };

  const toggleCharacterOnShot = (shotId: string, charId: string) => {
    setShots((prev) =>
      prev.map((s) => {
        if (s.id !== shotId) return s;
        const exists = s.characterIds.includes(charId);
        return {
          ...s,
          characterIds: exists
            ? s.characterIds.filter((id) => id !== charId)
            : [...s.characterIds, charId],
        };
      })
    );
    setDirty(true);
  };

  const addShot = () => {
    const nextNum = shots.length + 1;
    const newShot: ShotItem = {
      id: `shot_${Math.random().toString(16).slice(2, 10)}`,
      shotNumber: nextNum,
      title: `新增镜头 ${nextNum}`,
      beatType: "escalate",
      shotSize: "近景",
      cameraMovement: "缓慢推镜",
      durationSec: 5,
      location: primaryLocation || "主场景",
      lightingAndMood: "电影级高对比光影",
      characterIds: project.characters[0] ? [project.characters[0].id] : [],
      continuityMode: nextNum > 1 ? "continue_prev_frame" : "scene_ref",
      visualPrompt: "单一清晰主体动作与表情反应，保持同一主场景光影连贯",
      dialogueMode: "spoken",
      speakerName: project.characters[0]?.name || "主角",
      dialogue: "在这里写 6-16 字短狠台词。",
      audioPrompt: "清晰人声与克制环境音效",
      videoStatus: "idle",
    };
    setShots((prev) => [...prev, newShot]);
    setDirty(true);
  };

  const deleteShot = (shotId: string) => {
    setShots((prev) =>
      prev
        .filter((s) => s.id !== shotId)
        .map((s, idx) => ({
          ...s,
          shotNumber: idx + 1,
          continuityMode: idx === 0 ? "scene_ref" : s.continuityMode,
        }))
    );
    setDirty(true);
  };

  const handleSave = async () => {
    if (!activeEpisode) return false;
    const nextEpisodes = project.episodes.map((ep) =>
      ep.id === activeEpisode.id
        ? {
            ...ep,
            primaryLocation: primaryLocation || ep.primaryLocation,
            sceneAnchorPrompt: scenePrompt || ep.sceneAnchorPrompt,
            shots,
          }
        : ep
    );
    const saved = await onSaveProject(
      { episodes: nextEpisodes },
      `保存了第 ${activeEpisode.episodeNumber} 集的主场景设定与分段镜头修改`
    );
    if (saved) setDirty(false);
    return saved;
  };

  useImperativeHandle(saveDraft, () => async () => !dirty || handleSave());

  const handleGenerateSceneClick = async () => {
    if (!activeEpisode) return;
    await onGenerateScene(activeEpisode.id);
  };

  const totalSec = shots.reduce((acc, s) => acc + (s.durationSec || 5), 0);
  const review = activeEpisode?.qualityReview;

  return (
    <div className="space-y-5 animate-stage-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            STAGE 04 · DIRECTOR STORYBOARD & SCENE ANCHOR
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            分段镜头导演脚本（单场景聚焦 · 一镜一动 · 尾帧接力）
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeEpisode && (
            <>
              <button
                type="button"
                onClick={addShot}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3 py-2 text-xs text-[#CBD5E1] ring-1 ring-white/10 hover:bg-[#232838]"
              >
                <Plus className="h-3.5 w-3.5" />
                加镜头
              </button>
              {dirty && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E222E] px-3.5 py-2 text-xs font-medium text-white ring-1 ring-[#E5A03C]/40 hover:bg-[#272C3B]"
                >
                  <Save className="h-3.5 w-3.5 text-[#E5A03C]" />
                  保存分镜
                </button>
              )}
              {shots.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={async () => {
                    await onOptimizePrompts(activeEpisode.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D2230] px-3.5 py-2 text-xs font-medium text-[#93C5FD] ring-1 ring-[#60A5FA]/35 hover:bg-[#252C3F] disabled:opacity-50"
                >
                  {busyAction === "optimize_prompts" ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  一键优化运镜 Prompt
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onGenerateStoryboard(activeEpisode.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-4 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
              >
                {busyAction === "storyboard" || busyAction === "auto" ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {shots.length > 0
                  ? "按爆款导演规则重拆本集"
                  : "AI 生成本集分段镜头"}
              </button>
              {shots.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!dirty || await handleSave()) onGoNext();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] ring-1 ring-white/10 hover:bg-[#232838]"
                >
                  分段视频
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Episode switcher tabs */}
      {project.episodes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#141720] px-4 py-2.5 ring-1 ring-white/8">
          <div className="flex flex-wrap items-center gap-1.5">
            {project.episodes.map((ep) => {
              const active = ep.id === activeEpisode?.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => onSelectEpisode(ep.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#E5A03C] text-[#0B0C10]"
                      : "bg-[#0D0F15] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  第{ep.episodeNumber}集 · {ep.title}
                </button>
              );
            })}
          </div>
          <span className="text-xs font-mono-code text-[#9CA3AF]">
            共 {shots.length} 镜头 · 计划片长 {totalSec}s
          </span>
        </div>
      )}

      {/* Scene Anchor Panel + Director Critic Score */}
      {activeEpisode && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-2xl bg-[#141720] p-4 ring-1 ring-white/8 sm:flex-row lg:col-span-8">
            <div className="relative h-32 w-full shrink-0 overflow-hidden rounded-xl bg-[#0D0F15] ring-1 ring-white/8 sm:w-44">
              {activeEpisode.sceneImageUrl && (activeEpisode.mockScenePreview || (activeEpisode.sceneImageAvailable && !activeEpisode.sceneRemoteOnly)) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeEpisode.sceneImageUrl}
                  alt="主场景定妆图"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-3 text-center">
                  <ImageIcon className="mb-1.5 h-6 w-6 text-[#4B5563]" />
                  <span className="text-[11px] text-[#6B7280]">
                    {activeEpisode.sceneRemoteOnly ? "仅远程，未验证可访问性" : "暂无可用主场景图"}
                  </span>
                </div>
              )}
              {activeEpisode.sceneImageAvailable && (
                <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-[#34D399]">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  当前参考
                </span>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-[10px] tracking-wider text-[#E5A03C] uppercase">
                    SCENE ANCHOR · 主场景定妆图
                  </span>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={handleGenerateSceneClick}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D2230] px-3 py-1 text-[11px] font-medium text-[#E5A03C] ring-1 ring-[#E5A03C]/35 hover:bg-[#E5A03C] hover:text-[#0B0C10] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${
                      busyAction === "scene" ? "animate-spin" : ""
                    }`}
                  />
                  {activeEpisode.sceneImageUrl
                    ? "重绘主场景图"
                    : "生成主场景参考图"}
                </button>
              </div>
              <input
                value={primaryLocation}
                onChange={(e) => {
                  setPrimaryLocation(e.target.value);
                  setDirty(true);
                }}
                placeholder="锁定本集唯一主场景（如：暴雨夜旧钟楼修表铺内）"
                className="w-full rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-xs font-medium text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
              <textarea
                rows={2}
                value={scenePrompt}
                onChange={(e) => {
                  setScenePrompt(e.target.value);
                  setDirty(true);
                }}
                placeholder="本集无人空镜场景描述（自动作为 Seedance 空间与光影参考图）"
                className="w-full resize-none rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#9CA3AF] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
              <div className="break-all text-xs text-[#CBD5E1]">
                {activeEpisode.sceneImageSource || (activeEpisode.sceneImageUrl || activeEpisode.sceneImageAvailable ? "场景图来源未知" : "暂无场景图")}
                {activeEpisode.mockScenePreview && " · 仅演示"}
              </div>
              <VersionPicker
                key={activeEpisode.id}
                target={{ kind: "scene", episodeId: activeEpisode.id }}
                options={(activeEpisode.sceneImageVersions || []).map((v) => [v.sceneImageSource || "来源未知",
                  v.sceneImageCreatedAt && new Date(v.sceneImageCreatedAt).toLocaleString("zh-CN")].filter(Boolean).join(" · "))}
                onSelect={onSelectVersion} disabled={!!busyAction || dirty} impact={sceneImpact(activeEpisode)}
              />
              {activeEpisode.sceneImageError && (
                <div className="text-[11px] text-[#F87171]">
                  {activeEpisode.sceneImageError}
                </div>
              )}
            </div>
          </div>

          {/* Director Critic Quality Card */}
          <div className="flex flex-col justify-between rounded-2xl bg-[#141720] p-4 ring-1 ring-white/8 lg:col-span-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#E2E8F0]">
                <ShieldCheck className="h-4 w-4 text-[#34D399]" />
                <span>导演审稿自检 (Critic)</span>
              </div>
              {review && (
                <span className="rounded-md bg-[#34D399]/15 px-2 py-0.5 font-mono-code text-xs font-semibold text-[#34D399]">
                  {review.score} 分
                </span>
              )}
            </div>
            {review ? (
              <div className="mt-2 space-y-1.5 text-[11px]">
                <p className="leading-relaxed text-[#CBD5E1]">{review.summary}</p>
                {review.refined && (
                  <div className="text-[#E5A03C]">
                    ✦ 已由审稿 Agent 自动润色重写以提升看懂度与爽点节奏
                  </div>
                )}
                {review.issues.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-[#9CA3AF]">
                    {review.issues.map((iss, i) => (
                      <li key={i}>{iss}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-[#6B7280]">
                点击右上角「按爆款导演规则重拆本集」，系统将按「单场景 + 一镜一动 + 4拍爽感」重新编排分镜并自动审稿打分。
              </p>
            )}
          </div>
        </div>
      )}

      {!activeEpisode ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <Clapperboard className="mb-3 h-8 w-8 text-[#6B7280]" />
          <div className="text-sm font-medium text-white">请先拆解分集剧情</div>
        </div>
      ) : shots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <Camera className="mb-3 h-8 w-8 text-[#E5A03C]" />
          <div className="text-base font-medium text-white">
            第 {activeEpisode.episodeNumber} 集《{activeEpisode.title}》尚未拆解分镜
          </div>
          <p className="mt-1.5 max-w-md text-xs text-[#9CA3AF]">
            分镜导演 Agent 将按单场景连贯法则、一镜一动与短狠口语台词生成逐镜脚本，并自动审稿精修。
          </p>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onGenerateStoryboard(activeEpisode.id)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#E5A03C] px-5 py-2.5 text-sm font-semibold text-[#0B0C10] hover:bg-[#F1B355]"
          >
            <Sparkles className="h-4 w-4" />
            拆解本集 {project.shotsPerEpisode} 个分段镜头
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {shots.map((shot, idx) => {
            const beat = BEAT_META[shot.beatType || "escalate"];
            const continuity = shot.continuityMode || "scene_ref";
            const dialogueMode =
              shot.dialogueMode ||
              (shot.speakerName === "旁白" ? "voiceover" : "spoken");

            return (
              <div
                key={shot.id}
                className="rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8"
              >
                {/* Shot header */}
                <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#E5A03C]/15 px-2.5 py-1 text-xs font-semibold font-mono-code text-[#E5A03C]">
                      SHOT {String(shot.shotNumber).padStart(2, "0")}
                    </span>

                    <select
                      value={shot.beatType || "escalate"}
                      onChange={(e) =>
                        updateShot(shot.id, {
                          beatType: e.target.value as ShotBeatType,
                        })
                      }
                      style={{ backgroundColor: beat.bg, color: beat.color }}
                      className="rounded-lg px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      {Object.entries(BEAT_META).map(([k, v]) => (
                        <option
                          key={k}
                          value={k}
                          className="bg-[#141720] text-white"
                        >
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <input
                      value={shot.title}
                      onChange={(e) =>
                        updateShot(shot.id, { title: e.target.value })
                      }
                      className="w-36 rounded-lg bg-[#0D0F15] px-2.5 py-1 text-sm font-semibold text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                    />
                    <input
                      value={shot.shotSize}
                      onChange={(e) =>
                        updateShot(shot.id, { shotSize: e.target.value })
                      }
                      title="景别"
                      className="w-20 rounded-lg bg-[#0D0F15] px-2 py-1 text-xs text-[#CBD5E1] ring-1 ring-white/8 outline-none"
                    />
                    <input
                      value={shot.cameraMovement}
                      onChange={(e) =>
                        updateShot(shot.id, { cameraMovement: e.target.value })
                      }
                      title="运镜方式"
                      className="w-24 rounded-lg bg-[#0D0F15] px-2 py-1 text-xs text-[#CBD5E1] ring-1 ring-white/8 outline-none"
                    />
                    <select
                      value={shot.durationSec}
                      onChange={(e) =>
                        updateShot(shot.id, {
                          durationSec: Number(e.target.value),
                        })
                      }
                      className="rounded-lg bg-[#0D0F15] px-2 py-1 text-xs font-mono-code text-[#E5A03C] ring-1 ring-white/8 outline-none"
                    >
                      {[4, 5, 6, 8, 10, 12].map((sec) => (
                        <option key={sec} value={sec}>
                          {sec >= 8 ? `${sec}s 连招长镜` : `${sec}s`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={async () => {
                        if (activeEpisode) {
                          await onOptimizePrompts(activeEpisode.id, shot.id);
                        }
                      }}
                      title="按 Seedance 2.5 官方时间戳与运镜公式改写本镜头动作 Prompt（去静态摆拍感）"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1A2030] px-2.5 py-1 text-[11px] text-[#93C5FD] ring-1 ring-[#60A5FA]/35 hover:bg-[#232B42] disabled:opacity-45"
                    >
                      {busyAction === `opt:${shot.id}` ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wand2 className="h-3 w-3" />
                      )}
                      {shot.seedancePrompt ? "重优化运镜" : "优化运镜"}
                    </button>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateShot(shot.id, {
                            continuityMode: (
                              continuity === "continue_prev_frame"
                                ? "scene_ref"
                                : "continue_prev_frame"
                            ) as ContinuityMode,
                          })
                        }
                        title="开启后将自动截取上一镜视频的最后一帧作为本镜首帧，确保连续动作不跳戏"
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] ring-1 transition ${
                          continuity === "continue_prev_frame"
                            ? "bg-[#60A5FA]/15 text-[#93C5FD] ring-[#60A5FA]/50"
                            : "bg-[#0D0F15] text-[#6B7280] ring-white/8 hover:text-[#CBD5E1]"
                        }`}
                      >
                        <Link2 className="h-3 w-3" />
                        {continuity === "continue_prev_frame"
                          ? "接续上一镜尾帧"
                          : "独立切机位"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => deleteShot(shot.id)}
                      title="删除镜头"
                      className="rounded-lg p-1.5 text-[#6B7280] hover:bg-white/6 hover:text-[#F87171]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Character Reference Binding */}
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[#9CA3AF]">出镜人物：</span>
                  {project.characters.map((ch) => {
                    const selected = shot.characterIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleCharacterOnShot(shot.id, ch.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition ring-1 ${
                          selected
                            ? "bg-[#E5A03C]/18 text-[#FDE68A] ring-[#E5A03C]/60"
                            : "bg-[#0D0F15] text-[#6B7280] ring-white/8 hover:text-[#CBD5E1]"
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: ch.accentColor }}
                        />
                        {ch.name}{!ch.imageAvailable && " · 缺定妆"}
                      </button>
                    );
                  })}
                </div>

                <p className="mb-3 text-xs leading-relaxed text-[#E6C589]">
                  {referenceWarnings(project, { ...activeEpisode, shots }, shot, settings).join(" ")}
                </p>

                {/* Visual Prompt + Dialogue */}
                <div className="grid gap-3 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                        分镜画面动作描述
                      </label>
                      <textarea
                        rows={3}
                        value={shot.visualPrompt}
                        onChange={(e) =>
                          updateShot(shot.id, { visualPrompt: e.target.value })
                        }
                        className="w-full resize-none rounded-xl bg-[#0D0F15] p-3 text-xs leading-relaxed text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                      />
                    </div>
                    {shot.seedancePrompt && (
                      <div>
                        <label className="mb-1 flex items-center justify-between text-[11px] text-[#93C5FD]">
                          <span>
                            ✨ Seedance 2.5 专属运镜与时间轴 Prompt（生视频时优先使用）
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateShot(shot.id, { seedancePrompt: "" })
                            }
                            className="text-[10px] text-[#6B7280] hover:text-[#F87171]"
                          >
                            清除恢复默认
                          </button>
                        </label>
                        <textarea
                          rows={3}
                          value={shot.seedancePrompt}
                          onChange={(e) =>
                            updateShot(shot.id, {
                              seedancePrompt: e.target.value,
                            })
                          }
                          className="w-full resize-none rounded-xl bg-[#0D1322] p-3 text-xs leading-relaxed text-[#DBEAFE] ring-1 ring-[#60A5FA]/35 outline-none focus:ring-[#60A5FA]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                        <span>台词 / 旁白（烧录硬字幕 + Seedance 发声）</span>
                        <select
                          value={dialogueMode}
                          onChange={(e) =>
                            updateShot(shot.id, {
                              dialogueMode: e.target.value as DialogueMode,
                            })
                          }
                          className="rounded bg-[#0D0F15] px-1.5 py-0.5 text-[10px] text-[#E5A03C] outline-none"
                        >
                          <option value="spoken">开口口型台词</option>
                          <option value="voiceover">画外旁白</option>
                          <option value="silent">纯动作无台词</option>
                        </select>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          value={shot.speakerName || ""}
                          onChange={(e) =>
                            updateShot(shot.id, { speakerName: e.target.value })
                          }
                          placeholder="角色"
                          className="w-20 rounded-lg bg-[#0D0F15] px-2 py-1.5 text-xs text-[#E5A03C] ring-1 ring-white/8 outline-none"
                        />
                        <input
                          value={shot.dialogue}
                          onChange={(e) =>
                            updateShot(shot.id, { dialogue: e.target.value })
                          }
                          placeholder="6-16字短狠台词"
                          className="flex-1 rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-xs text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                        音效 / BGM 氛围提示
                      </label>
                      <input
                        value={shot.audioPrompt}
                        onChange={(e) =>
                          updateShot(shot.id, { audioPrompt: e.target.value })
                        }
                        className="w-full rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-xs text-[#9CA3AF] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
