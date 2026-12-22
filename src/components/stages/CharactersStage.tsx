"use client";

import { useEffect, useImperativeHandle, useState, type Ref } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCircle2,
} from "lucide-react";
import type { CharacterProfile, DramaProject } from "@/lib/types";

import { characterImpact, type VersionTarget } from "@/lib/versions";
import { VersionPicker } from "../VersionPicker";

interface CharactersStageProps {
  onSelectVersion: (target: VersionTarget) => Promise<void>;
  project: DramaProject;
  busyAction: string | null;
  onGenerateImages: (characterId?: string) => Promise<void>;
  onSaveProject: (patch: Partial<DramaProject>, logMsg?: string) => Promise<boolean>;
  saveDraft: Ref<() => Promise<boolean>>;
  onGoNext: () => void;
}

export function CharactersStage({
  project,
  busyAction,
  onGenerateImages,
  onSelectVersion,
  onSaveProject,
  saveDraft,
  onGoNext,
}: CharactersStageProps) {
  const [characters, setCharacters] = useState<CharacterProfile[]>(
    project.characters
  );
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setCharacters(project.characters);
    setDirty(false);
  }, [project.id, project.updatedAt, project.characters]);

  const updateChar = (
    id: string,
    patch: Partial<CharacterProfile>
  ) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
    setDirty(true);
  };

  const addCharacter = () => {
    const newChar: CharacterProfile = {
      id: `char_${Math.random().toString(16).slice(2, 10)}`,
      name: "新角色",
      role: "关键配角",
      ageAndIdentity: "28岁 · 神秘人物",
      personality: "沉稳冷静",
      appearancePrompt:
        "28岁东亚人物，清晰五官，电影级半身定妆照，暖侧逆光，服装质感精致",
      costumeNotes: "深色长风衣",
      accentColor: "#4CC9B0",
      imageStatus: "idle",
    };
    setCharacters((prev) => [...prev, newChar]);
    setDirty(true);
  };

  const removeCharacter = (id: string) => {
    setCharacters((prev) => prev.filter((c) => c.id !== id));
    setDirty(true);
  };

  const handleSave = async () => {
    const saved = await onSaveProject({ characters }, "保存了角色档案与外貌一致性提示词修改");
    if (saved) setDirty(false);
    return saved;
  };

  useImperativeHandle(saveDraft, () => async () => !dirty || handleSave());

  const completedCount = characters.filter((c) => c.imageAvailable).length;

  return (
    <div className="space-y-5 animate-stage-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-code tracking-wider text-[#E5A03C] uppercase">
            STAGE 02 · CHARACTER CASTING (SEEDREAM)
          </div>
          <h2 className="mt-0.5 text-xl font-semibold text-white">
            人物形象定妆照
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addCharacter}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3 py-2 text-xs text-[#CBD5E1] ring-1 ring-white/10 hover:bg-[#232838]"
          >
            <Plus className="h-3.5 w-3.5" />
            新增角色
          </button>
          {dirty && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E222E] px-3.5 py-2 text-xs font-medium text-white ring-1 ring-[#E5A03C]/40 hover:bg-[#272C3B]"
            >
              <Save className="h-3.5 w-3.5 text-[#E5A03C]" />
              保存档案
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(busyAction) || characters.length === 0}
            onClick={() => onGenerateImages()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A03C] px-4 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
          >
            {busyAction === "characters" || busyAction === "auto" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5" />
            )}
            全部生成 · {characters.length} 张（当前可用 {completedCount} 张）
          </button>
          {characters.length > 0 && (
            <button
              type="button"
              onClick={async () => { if (!dirty || await handleSave()) onGoNext(); }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#191D29] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] ring-1 ring-white/10 hover:bg-[#232838]"
            >
              分集剧情
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[#CBD5E1]">
        当前版本用于后续生成。请在分镜中选择出镜人物，开启人物参考后可随镜头提交定妆图。首帧接力仅传尾帧，演示图仅供预览。参考图无法保证跨镜一致。
      </p>
      {characters.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#141720] px-6 py-16 text-center ring-1 ring-white/8">
          <UserCircle2 className="mb-3 h-9 w-9 text-[#6B7280]" />
          <div className="text-sm font-medium text-white">暂无角色档案</div>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            请先完成「剧本构建」，或点击右上角「新增角色」手动添加人物。
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {characters.map((ch) => {
            const isGenerating =
              ch.imageStatus === "generating" ||
              busyAction === `char:${ch.id}`;

            return (
              <div
                key={ch.id}
                className="flex flex-col overflow-hidden rounded-2xl bg-[#141720] ring-1 ring-white/8"
              >
                {/* Portrait preview area */}
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#0D0F15]">
                  {ch.imageUrl && (ch.mockPreview || (ch.imageAvailable && !ch.imageRemoteOnly)) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ch.imageUrl}
                      alt={ch.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                      <div
                        className="mb-3 flex h-16 w-16 items-center justify-center rounded-full text-2xl font-bold"
                        style={{
                          backgroundColor: `${ch.accentColor}22`,
                          color: ch.accentColor,
                        }}
                      >
                        {ch.name.slice(0, 1)}
                      </div>
                      <span className="text-xs text-[#9CA3AF]">
                        {ch.imageRemoteOnly ? "仅远程参考，未验证可访问性" : ch.imageUrl ? "定妆文件缺失或格式不可用" : "尚未生成定妆照"}
                      </span>
                    </div>
                  )}

                  {/* Top overlay status */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <span
                      className="rounded-md px-2 py-0.5 text-[11px] font-medium backdrop-blur-md"
                      style={{
                        backgroundColor: "rgba(11,12,16,0.78)",
                        color: ch.accentColor,
                      }}
                    >
                      {ch.role}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {ch.imageAvailable && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-[#34D399] backdrop-blur-md">
                          <CheckCircle2 className="h-3 w-3" />
                          当前参考
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeCharacter(ch.id)}
                        title="删除角色"
                        className="rounded-md bg-black/65 p-1 text-[#9CA3AF] hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isGenerating && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-xs">
                      <RefreshCw className="mb-2 h-6 w-6 animate-spin text-[#E5A03C]" />
                      <span className="text-xs text-[#FDE68A]">
                        正在渲染角色定妆照...
                      </span>
                    </div>
                  )}
                </div>

                {/* Editable character details */}
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="break-all text-xs text-[#CBD5E1]">
                    {ch.imageSource || (ch.imageUrl || ch.imageAvailable ? "定妆来源未知" : "暂无定妆")}
                    {ch.mockPreview ? " · 仅演示" : ch.imageAvailable && !ch.imageRemoteOnly ? " · 本地可用" : ""}
                  </div>
                  <VersionPicker
                    target={{ kind: "character", characterId: ch.id }}
                    options={(ch.imageVersions || []).map((v) => [v.imageSource || "来源未知",
                      v.imageCreatedAt && new Date(v.imageCreatedAt).toLocaleString("zh-CN")].filter(Boolean).join(" · "))}
                    onSelect={onSelectVersion} disabled={!!busyAction || dirty}
                    impact={characterImpact(project, ch.id)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={ch.name}
                      onChange={(e) => updateChar(ch.id, { name: e.target.value })}
                      className="rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-sm font-semibold text-white ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                    />
                    <input
                      value={ch.ageAndIdentity}
                      onChange={(e) =>
                        updateChar(ch.id, { ageAndIdentity: e.target.value })
                      }
                      className="rounded-lg bg-[#0D0F15] px-2.5 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                      外貌与服装提示词（Seedream / Seedance 人物一致性锚点）
                    </label>
                    <textarea
                      rows={3}
                      value={ch.appearancePrompt}
                      onChange={(e) =>
                        updateChar(ch.id, { appearancePrompt: e.target.value })
                      }
                      className="w-full resize-none rounded-lg bg-[#0D0F15] p-2.5 text-xs leading-relaxed text-[#CBD5E1] ring-1 ring-white/8 outline-none focus:ring-[#E5A03C]"
                    />
                  </div>

                  <label className="text-[11px] text-[#9CA3AF]">
                    服装与道具
                    <input className="mt-1 w-full rounded-lg bg-[#0D0F15] p-2 text-xs text-[#CBD5E1] ring-1 ring-white/10"
                      value={ch.costumeNotes || ""} onChange={(e) => updateChar(ch.id, { costumeNotes: e.target.value })} />
                  </label>
                  {ch.imageError && (
                    <div className="rounded-lg bg-[#F87171]/10 px-2.5 py-2 text-[11px] text-[#F87171]">
                      {ch.imageError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => onGenerateImages(ch.id)}
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C202C] py-2 text-xs font-medium text-[#E5A03C] ring-1 ring-[#E5A03C]/30 transition hover:bg-[#E5A03C] hover:text-[#0B0C10] disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`}
                    />
                    {ch.imageUrl ? "按新提示词重绘定妆照" : "生成此角色定妆照"}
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
