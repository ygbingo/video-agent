"use client";

import { useEffect, useImperativeHandle, useState, type Ref } from "react";
import { ArrowRight, RefreshCw, Save, Sparkles } from "lucide-react";
import type { DramaProject, ScriptBible } from "@/lib/types";

interface ScriptStageProps {
  project: DramaProject;
  busyAction: string | null;
  onRunScript: () => Promise<void>;
  onSaveProject: (patch: Partial<DramaProject>, logMsg?: string) => Promise<boolean>;
  saveDraft: Ref<() => Promise<boolean>>;
  onGoNext: () => void;
}

export function ScriptStage({
  project,
  busyAction,
  onRunScript,
  onSaveProject,
  saveDraft,
  onGoNext,
}: ScriptStageProps) {
  const [premise, setPremise] = useState(project.premise);
  const [script, setScript] = useState<ScriptBible | null>(project.script);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setPremise(project.premise);
    setScript(project.script);
    setDirty(false);
  }, [project.id, project.updatedAt, project.premise, project.script]);

  const updateField = <K extends keyof ScriptBible>(key: K, value: ScriptBible[K]) => {
    setScript((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  };

  const handleSave = async () => {
    const saved = await onSaveProject(
      {
        premise,
        title: script?.title || project.title,
        script,
      },
      "人工保存了剧本圣经与视觉指导修改"
    );
    if (saved) setDirty(false);
    return saved;
  };

  useImperativeHandle(saveDraft, () => async () => !dirty || handleSave());

  const isRunning = busyAction === "script" || busyAction === "auto";

  return (
    <div className="space-y-5 animate-stage-enter">
      {/* Stage header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            STAGE 01 · SCRIPT BIBLE
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            剧本构建与视觉美术圣经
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
            disabled={Boolean(busyAction)}
            onClick={onRunScript}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-4 py-2 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#F1B355] disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {script ? "重新生成剧本与角色" : "AI 构建短剧剧本"}
          </button>
          {script && (
            <button
              type="button"
              onClick={async () => { if (!dirty || await handleSave()) onGoNext(); }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] ring-1 ring-white/10 hover:bg-[#232838]"
            >
              人物形象
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Original Premise */}
      <div className="rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-[#9CA3AF]">
            原始创意 / 剧集梗概
          </span>
          <span className="text-[11px] font-mono-code text-[#6B7280]">
            {project.genre} · {project.aspectRatio} · 规划 {project.episodeCount} 集
          </span>
        </div>
        <textarea
          rows={2}
          value={premise}
          onChange={(e) => {
            setPremise(e.target.value);
            setDirty(true);
          }}
          className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm leading-relaxed text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
        />
      </div>

      {!script ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <Sparkles className="mb-3 h-8 w-8 text-[#E5A03C]" />
          <div className="text-base font-medium text-white">
            尚未生成《短剧剧本圣经》
          </div>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#9CA3AF]">
            点击右上角「AI 构建短剧剧本」，编剧 Agent 将自动拆解剧名、一句话卖点、世界观、全剧统一视觉美术 Prompt 以及核心人物外貌锚点。
          </p>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onRunScript}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#E5A03C] px-5 py-2.5 text-sm font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            立即构建剧本
          </button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8">
            <div>
              <label className="mb-1.5 block text-xs text-[#9CA3AF]">剧名</label>
              <input
                value={script.title}
                onChange={(e) => updateField("title", e.target.value)}
                className="w-full rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-base font-semibold text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#9CA3AF]">
                一句话核心卖点 (Logline)
              </label>
              <textarea
                rows={2}
                value={script.logline}
                onChange={(e) => updateField("logline", e.target.value)}
                className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm leading-relaxed text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#9CA3AF]">
                全剧起承转合主线
              </label>
              <textarea
                rows={5}
                value={script.storyArc}
                onChange={(e) => updateField("storyArc", e.target.value)}
                className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm leading-relaxed text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl bg-[#141720] p-5 ring-1 ring-white/8">
            <div>
              <label className="mb-1.5 block text-xs text-[#9CA3AF]">
                世界观与空间设定
              </label>
              <textarea
                rows={3}
                value={script.worldSetting}
                onChange={(e) => updateField("worldSetting", e.target.value)}
                className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm leading-relaxed text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs text-[#9CA3AF]">
                <span>全剧统一视觉指导（自动注入 Seedream 与 Seedance 提示词）</span>
                <span className="font-mono-code text-[10px] text-[#E5A03C]">
                  VISUAL BIBLE
                </span>
              </label>
              <textarea
                rows={4}
                value={script.visualBible}
                onChange={(e) => updateField("visualBible", e.target.value)}
                className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm leading-relaxed text-[#FDE68A] ring-1 ring-[#E5A03C]/25 outline-none focus:ring-[#E5A03C]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs text-[#9CA3AF]">
                  情绪节奏基调
                </label>
                <input
                  value={script.tone}
                  onChange={(e) => updateField("tone", e.target.value)}
                  className="w-full rounded-xl bg-[#0D0F15] px-3 py-2 text-xs text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#9CA3AF]">
                  目标受众画像
                </label>
                <input
                  value={script.targetAudience}
                  onChange={(e) => updateField("targetAudience", e.target.value)}
                  className="w-full rounded-xl bg-[#0D0F15] px-3 py-2 text-xs text-[#E2E8F0] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
