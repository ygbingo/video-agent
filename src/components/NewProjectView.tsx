"use client";

import { useState } from "react";
import { Clapperboard, Film, Sparkles, Wand2 } from "lucide-react";
import type { AspectRatio } from "@/lib/types";

interface NewProjectViewProps {
  onCreate: (
    payload: {
      title: string;
      premise: string;
      genre: string;
      visualStyle: string;
      aspectRatio: AspectRatio;
      episodeCount: number;
      shotsPerEpisode: number;
    },
    autoRunAfterCreate: boolean
  ) => Promise<void>;
  busy: boolean;
}

const PRESETS = [
  {
    label: "都市逆袭 · 十秒怀表",
    title: "十秒逆局",
    genre: "都市逆袭",
    visualStyle: "电影写实新黑色光影",
    aspectRatio: "9:16" as AspectRatio,
    premise:
      "暴雨夜，被财阀陷害背上巨额黑锅的天才钟表修复师林深，意外激活一枚能回溯十秒记忆的古董怀表，联手调查记者苏晚在顶级晚宴上步步反杀幕后掌舵人顾承泽。",
  },
  {
    label: "古风悬疑 · 长安机关",
    title: "长安拾光录",
    genre: "古风悬疑",
    visualStyle: "国风电影实拍暗调美学",
    aspectRatio: "9:16" as AspectRatio,
    premise:
      "盛世京城暗潮汹涌，隐世机关修复师沈青砚因一桩十年前灭门旧案被卷入朝堂阴谋，与暗阁情报掌柜谢明凰携手破解青铜罗盘密局，当众揭穿权臣少卿裴玄策的假面。",
  },
  {
    label: "赛博科幻 · 记忆黑市",
    title: "零点倒带：2099",
    genre: "赛博科幻",
    visualStyle: "赛博雨夜霓虹 IMAX 质感",
    aspectRatio: "16:9" as AspectRatio,
    premise:
      "2099年记忆成为最高昂的黑市筹码，记忆回溯工程师林深在修复一段禁区影像时发现自己被抹去的真实身份，与地下黑客苏晚潜入穹顶财团展开限时逆袭。",
  },
];

const GENRES = ["都市逆袭", "古风悬疑", "赛博科幻", "甜宠重生", "悬疑反转", "末世求生"];
const STYLES = [
  "电影写实新黑色光影",
  "国风电影实拍暗调美学",
  "赛博雨夜霓虹 IMAX 质感",
  "日系剧场版高精度动画",
  "港风胶片复古高对比",
];

export function NewProjectView({ onCreate, busy }: NewProjectViewProps) {
  const [title, setTitle] = useState(PRESETS[0].title);
  const [premise, setPremise] = useState(PRESETS[0].premise);
  const [genre, setGenre] = useState(PRESETS[0].genre);
  const [visualStyle, setVisualStyle] = useState(PRESETS[0].visualStyle);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("9:16");
  const [episodeCount, setEpisodeCount] = useState(3);
  const [shotsPerEpisode, setShotsPerEpisode] = useState(5);

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setTitle(preset.title);
    setPremise(preset.premise);
    setGenre(preset.genre);
    setVisualStyle(preset.visualStyle);
    setAspectRatio(preset.aspectRatio);
  };

  const handleSubmit = async (autoRun: boolean) => {
    if (!premise.trim() || busy) return;
    await onCreate(
      {
        title: title.trim(),
        premise: premise.trim(),
        genre,
        visualStyle,
        aspectRatio,
        episodeCount,
        shotsPerEpisode,
      },
      autoRun
    );
  };

  return (
    <div className="mx-auto max-w-4xl py-6 animate-stage-enter">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium tracking-wider text-[#E5A03C] uppercase font-mono-code">
            <Clapperboard className="h-3.5 w-3.5" />
            <span>NEW PRODUCTION BRIEF</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F4F5F7]">
            立项一部新的 AI 短剧
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="rounded-lg bg-[#171A23] px-3 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/8 transition hover:bg-[#1E222E] hover:text-white hover:ring-[#E5A03C]/40"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-[#141720] p-6 ring-1 ring-white/8">
        <div className="grid gap-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
                剧名（选填，留空由编剧 Agent 自动命名）
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：十秒逆局"
                className="w-full rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm text-white placeholder-[#6B7280] ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
                短剧画幅
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["9:16", "16:9"] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`rounded-xl px-3 py-2.5 text-xs font-medium transition font-mono-code ${
                      aspectRatio === ratio
                        ? "bg-[#E5A03C]/18 text-[#E5A03C] ring-1 ring-[#E5A03C]/60"
                        : "bg-[#0D0F15] text-[#9CA3AF] ring-1 ring-white/10 hover:text-white"
                    }`}
                  >
                    {ratio === "9:16" ? "9:16 竖屏" : "16:9 横屏"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
              故事创意 / 核心梗概
            </label>
            <textarea
              rows={4}
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="输入一句或一段短剧核心设定：主角身份、核心冲突、爽点/反转机制..."
              className="w-full resize-none rounded-xl bg-[#0D0F15] px-3.5 py-3 text-sm leading-relaxed text-white placeholder-[#6B7280] ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
                题材类型
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                      genre === g
                        ? "bg-[#E5A03C] font-medium text-[#0B0C10]"
                        : "bg-[#0D0F15] text-[#9CA3AF] ring-1 ring-white/8 hover:text-white"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9CA3AF]">
                统一视觉美术风格
              </label>
              <select
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value)}
                className="w-full rounded-xl bg-[#0D0F15] px-3.5 py-2.5 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
              >
                {STYLES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 rounded-xl bg-[#0D0F15] p-4 ring-1 ring-white/6 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">规划集数</span>
                <span className="font-mono-code text-[#E5A03C]">
                  {episodeCount} 集
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                value={episodeCount}
                onChange={(e) => setEpisodeCount(Number(e.target.value))}
                className="w-full accent-[#E5A03C]"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">每集分段镜头数</span>
                <span className="font-mono-code text-[#E5A03C]">
                  {shotsPerEpisode} 镜头 / 集
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                value={shotsPerEpisode}
                onChange={(e) => setShotsPerEpisode(Number(e.target.value))}
                className="w-full accent-[#E5A03C]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex max-w-sm items-start gap-2 text-xs leading-5 text-[#9CA3AF]">
              <Film className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A03C]/80" />
              <span>
                一键成片会先保存项目，再显示首集费用和耗时估算。确认后才开始生成，取消仍保留项目。
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy || premise.trim().length < 4}
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1C202B] px-4 py-2.5 text-sm font-medium text-[#E2E8F0] ring-1 ring-white/10 transition hover:bg-[#252A38] disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4 text-[#E5A03C]" />
                分步进入剧本工坊
              </button>
              <button
                type="button"
                disabled={busy || premise.trim().length < 4}
                onClick={() => handleSubmit(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5A03C] px-5 py-2.5 text-sm font-semibold text-[#0B0C10] transition hover:bg-[#F1B355] disabled:opacity-40"
              >
                <Wand2 className="h-4 w-4" />
                {busy ? "正在立项…" : "立项并查看成片估算"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
