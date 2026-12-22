"use client";

import { useEffect, useImperativeHandle, useState, type Ref } from "react";
import {
  ArrowRight,
  Flame,
  ListVideo,
  RefreshCw,
  Save,
  Sparkles,
  Zap,
} from "lucide-react";
import { hasVideo } from "@/lib/assets";
import type { DramaProject, Episode } from "@/lib/types";

interface EpisodesStageProps {
  project: DramaProject;
  busyAction: string | null;
  onGenerateEpisodes: () => Promise<void>;
  onSaveProject: (patch: Partial<DramaProject>, logMsg?: string) => Promise<boolean>;
  saveDraft: Ref<() => Promise<boolean>>;
  onSelectEpisodeForStoryboard: (episodeId: string, edits?: Episode[]) => void;
}

export function EpisodesStage({
  project,
  busyAction,
  onGenerateEpisodes,
  onSaveProject,
  saveDraft,
  onSelectEpisodeForStoryboard,
}: EpisodesStageProps) {
  const [episodes, setEpisodes] = useState<Episode[]>(project.episodes);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setEpisodes(project.episodes);
    setDirty(false);
  }, [project.id, project.updatedAt, project.episodes]);

  const updateEp = (id: string, patch: Partial<Episode>) => {
    setEpisodes((prev) =>
      prev.map((ep) => (ep.id === id ? { ...ep, ...patch } : ep))
    );
    setDirty(true);
  };

  const handleSave = async () => {
    const saved = await onSaveProject({ episodes }, "保存了分集剧情与卡点悬念修改");
    if (saved) setDirty(false);
    return saved;
  };

  useImperativeHandle(saveDraft, () => async () => !dirty || handleSave());

  const isRunning = busyAction === "episodes" || busyAction === "auto";

  return (
    <div className="space-y-5 animate-stage-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            STAGE 03 · EPISODE OUTLINE
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            分集剧情拆解（黄金三秒钩子与结尾卡点）
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E222E] px-3.5 py-2 text-xs font-medium text-white ring-1 ring-[#E5A03C]/40 hover:bg-[#272C3B]"
            >
              <Save className="h-3.5 w-3.5 text-[#E5A03C]" />
              保存修改
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(busyAction) || !project.script}
            onClick={onGenerateEpisodes}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-4 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {episodes.length > 0
              ? `重新规划 ${project.episodeCount} 集大纲`
              : `AI 拆解 ${project.episodeCount} 集剧情`}
          </button>
        </div>
      </div>

      {episodes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <ListVideo className="mb-3 h-9 w-9 text-[#E5A03C]" />
          <div className="text-base font-medium text-white">尚未拆解分集剧情</div>
          <p className="mt-1.5 max-w-md text-xs text-[#9CA3AF]">
            基于《剧本圣经》与核心人物关系，自动生成每集的黄金三秒开场钩子、冲突推进与结尾悬念。
          </p>
          <button
            type="button"
            disabled={Boolean(busyAction) || !project.script}
            onClick={onGenerateEpisodes}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#E5A03C] px-5 py-2.5 text-sm font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-45"
          >
            <Sparkles className="h-4 w-4" />
            立即拆解分集大纲
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {episodes.map((ep) => {
            const doneShots = ep.shots.filter(hasVideo).length;

            return (
              <div
                key={ep.id}
                className="rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8 transition hover:ring-white/14"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-1 items-center gap-3">
                    <span className="rounded-lg bg-[#E5A03C]/15 px-2.5 py-1 text-xs font-semibold font-mono-code text-[#E5A03C]">
                      EP {String(ep.episodeNumber).padStart(2, "0")}
                    </span>
                    <input
                      value={ep.title}
                      onChange={(e) => updateEp(ep.id, { title: e.target.value })}
                      className="w-full max-w-md rounded-lg bg-[#0D0F15] px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono-code text-[#9CA3AF]">
                      可用片段 {doneShots}/{ep.shots.length || project.shotsPerEpisode}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectEpisodeForStoryboard(ep.id, dirty ? episodes : undefined)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D2230] px-3.5 py-2 text-xs font-medium text-[#E5A03C] ring-1 ring-[#E5A03C]/30 hover:bg-[#E5A03C] hover:text-[#0B0C10]"
                    >
                      进入本集分镜
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {ep.primaryLocation && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#0D0F15] px-3.5 py-2 text-xs ring-1 ring-white/6">
                    <span className="font-mono-code text-[10px] text-[#E5A03C]">
                      锁定单一主场景
                    </span>
                    <input
                      value={ep.primaryLocation}
                      onChange={(e) =>
                        updateEp(ep.id, { primaryLocation: e.target.value })
                      }
                      className="flex-1 bg-transparent text-xs text-[#E2E8F0] outline-none"
                    />
                  </div>
                )}

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-xl bg-[#0D0F15] p-3.5 ring-1 ring-white/6">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#E5A03C]">
                      <Zap className="h-3.5 w-3.5" />
                      开场黄金三秒钩子
                    </div>
                    <textarea
                      rows={2}
                      value={ep.hook}
                      onChange={(e) => updateEp(ep.id, { hook: e.target.value })}
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#E2E8F0] outline-none"
                    />
                  </div>

                  <div className="rounded-xl bg-[#0D0F15] p-3.5 ring-1 ring-white/6">
                    <div className="mb-1.5 text-[11px] font-medium text-[#34D399]">
                      ✦ 本集当场反杀 / 反转爽点
                    </div>
                    <textarea
                      rows={2}
                      value={ep.payoffMoment || ""}
                      placeholder="本集必须让观众解气的一次当场反转或打脸瞬间"
                      onChange={(e) =>
                        updateEp(ep.id, { payoffMoment: e.target.value })
                      }
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#E2E8F0] outline-none"
                    />
                  </div>

                  <div className="rounded-xl bg-[#0D0F15] p-3.5 ring-1 ring-white/6">
                    <div className="mb-1.5 text-[11px] font-medium text-[#9CA3AF]">
                      本集单场景对手戏推进
                    </div>
                    <textarea
                      rows={3}
                      value={ep.synopsis}
                      onChange={(e) =>
                        updateEp(ep.id, { synopsis: e.target.value })
                      }
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#E2E8F0] outline-none"
                    />
                  </div>

                  <div className="rounded-xl bg-[#0D0F15] p-3.5 ring-1 ring-white/6">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#F87171]">
                      <Flame className="h-3.5 w-3.5" />
                      结尾卡点悬念
                    </div>
                    <textarea
                      rows={3}
                      value={ep.cliffhanger}
                      onChange={(e) =>
                        updateEp(ep.id, { cliffhanger: e.target.value })
                      }
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#E2E8F0] outline-none"
                    />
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
