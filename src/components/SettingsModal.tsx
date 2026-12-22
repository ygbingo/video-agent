"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Cpu, KeyRound, Layers, PlugZap, X } from "lucide-react";
import { PRICE_CHECKED_AT, PRICE_SOURCE, supportsSeedanceDraft } from "@/lib/seedance";
import type { ProviderSettings } from "@/lib/types";

export interface ClientSettings extends ProviderSettings {
  arkApiKeyConfigured?: boolean;
  arkVideoApiKeyConfigured?: boolean;
  openaiApiKeyConfigured?: boolean;
}

interface SettingsModalProps {
  open: boolean;
  settings: ClientSettings;
  ffmpeg: { available: boolean; version?: string };
  onClose: () => void;
  onSave: (patch: Partial<ProviderSettings>) => Promise<void>;
}

export function SettingsModal({
  open,
  settings,
  ffmpeg,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [form, setForm] = useState<ClientSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setTestResult(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const applyPreset = (mode: "mock" | "ark-plan" | "ark" | "openai") => {
    setTestResult(null);
    if (mode === "mock") {
      setForm((prev) => ({
        ...prev,
        llmProvider: "mock",
        imageProvider: "mock",
        videoProvider: "mock",
      }));
    } else if (mode === "ark-plan") {
      setForm((prev) => ({
        ...prev,
        llmProvider: "ark",
        imageProvider: "ark",
        videoProvider: "ark",
        arkBaseUrl: "https://ark.cn-beijing.volces.com/api/plan/v3",
        arkLlmModel: prev.arkLlmModel || "doubao-seed-2.0-pro",
        arkImageModel: prev.arkImageModel || "doubao-seedream-5.0-flash",
        arkVideoBaseUrl:
          prev.arkVideoBaseUrl || "https://ark.cn-beijing.volces.com/api/v3",
      }));
    } else if (mode === "ark") {
      setForm((prev) => ({
        ...prev,
        llmProvider: "ark",
        imageProvider: "ark",
        videoProvider: "ark",
        arkBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        llmProvider: "openai",
        imageProvider: "openai",
        videoProvider: prev.arkApiKeyConfigured ? "ark" : "mock",
      }));
    }
  };

  const handleTestArk = async () => {
    const model = form.arkLlmModel.trim();
    if (!model) {
      setTestResult({ ok: false, message: "请先填写豆包文本模型或接入点 ID。" });
      return;
    }
    const estimate = [
      "确认测试方舟文本模型连接？",
      `将实际调用 ${model} 1 次，发送“请仅回复 OK”，最多输出 16 个 token。`,
      "文本费用未知，合计估算未知。预计耗时未知。",
      "估算仅供参考，实际费用以服务商账单为准。",
    ].join("\n");
    if (!window.confirm(estimate)) return;

    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          arkApiKey: form.arkApiKey,
          arkBaseUrl: form.arkBaseUrl,
          arkLlmModel: model,
          confirmed: true,
          confirmedModel: model,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setTestResult({
          ok: true,
          message: `连接成功！模型 ${data.model} 已响应：${data.reply}`,
        });
      } else {
        setTestResult({
          ok: false,
          message: data.error || "连接失败",
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "测试请求失败",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const {
        arkApiKeyConfigured: _a,
        arkVideoApiKeyConfigured: _av,
        openaiApiKeyConfigured: _o,
        ...payload
      } = form;
      void _a;
      void _av;
      void _o;
      await onSave(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="模型 API 与视频合成设置"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#13161F] ring-1 ring-white/12">
        <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">
              模型 API 与视频合成设置
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              设置用于后续生成。已有素材按生成记录显示来源，未记录的来源显示为未知。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-white/6 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">

        {/* One-click Mode Presets */}
        <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => applyPreset("mock")}
            className={`rounded-xl p-3 text-left text-xs transition ring-1 ${
              form.llmProvider === "mock" &&
              form.imageProvider === "mock" &&
              form.videoProvider === "mock"
                ? "bg-[#E5A03C]/15 text-[#E5A03C] ring-[#E5A03C]/60"
                : "bg-[#0D0F15] text-[#CBD5E1] ring-white/8 hover:bg-[#191D29]"
            }`}
          >
            <div className="font-semibold">Mock 演示</div>
            <div className="mt-0.5 text-[11px] opacity-75">
              本地渲染，配音另选
            </div>
          </button>
          <button
            type="button"
            onClick={() => applyPreset("ark-plan")}
            className={`rounded-xl p-3 text-left text-xs transition ring-1 ${
              form.llmProvider === "ark" &&
              form.arkBaseUrl.includes("/api/plan")
                ? "bg-[#E5A03C]/15 text-[#E5A03C] ring-[#E5A03C]/60"
                : "bg-[#0D0F15] text-[#CBD5E1] ring-white/8 hover:bg-[#191D29]"
            }`}
          >
            <div className="font-semibold">豆包 Agent Plan</div>
            <div className="mt-0.5 text-[11px] opacity-75">
              专属 /api/plan/v3
            </div>
          </button>
          <button
            type="button"
            onClick={() => applyPreset("ark")}
            className={`rounded-xl p-3 text-left text-xs transition ring-1 ${
              form.videoProvider === "ark" &&
              form.llmProvider === "ark" &&
              !form.arkBaseUrl.includes("/api/plan")
                ? "bg-[#E5A03C]/15 text-[#E5A03C] ring-[#E5A03C]/60"
                : "bg-[#0D0F15] text-[#CBD5E1] ring-white/8 hover:bg-[#191D29]"
            }`}
          >
            <div className="font-semibold">火山方舟按量</div>
            <div className="mt-0.5 text-[11px] opacity-75">
              标准 /api/v3
            </div>
          </button>
          <button
            type="button"
            onClick={() => applyPreset("openai")}
            className={`rounded-xl p-3 text-left text-xs transition ring-1 ${
              form.llmProvider === "openai"
                ? "bg-[#E5A03C]/15 text-[#E5A03C] ring-[#E5A03C]/60"
                : "bg-[#0D0F15] text-[#CBD5E1] ring-white/8 hover:bg-[#191D29]"
            }`}
          >
            <div className="font-semibold">OpenAI 混合</div>
            <div className="mt-0.5 text-[11px] opacity-75">
              自定义接口混搭
            </div>
          </button>
        </div>

        {/* Per-capability routing */}
        <div className="mb-5 grid gap-3 rounded-xl bg-[#0D0F15] p-4 ring-1 ring-white/6 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              剧本 / 分镜 LLM 引擎
            </label>
            <select
              value={form.llmProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  llmProvider: e.target.value as ProviderSettings["llmProvider"],
                })
              }
              className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
            >
              <option value="mock">Mock 演示编剧（免 Key）</option>
              <option value="ark">火山方舟 · 豆包大模型</option>
              <option value="openai">OpenAI 兼容接口</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              人物定妆照生图引擎
            </label>
            <select
              value={form.imageProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  imageProvider: e.target.value as ProviderSettings["imageProvider"],
                })
              }
              className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
            >
              <option value="mock">Mock 定妆海报（免 Key）</option>
              <option value="ark">火山方舟 · Seedream</option>
              <option value="openai">OpenAI Images 兼容</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              分段视频生成引擎
            </label>
            <select
              value={form.videoProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  videoProvider: e.target.value as ProviderSettings["videoProvider"],
                })
              }
              className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
            >
              <option value="mock">Mock FFmpeg 动态视频（免 Key）</option>
              <option value="ark">火山方舟 · Seedance 视频模型</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              合成配音轨 (TTS)
            </label>
            <select
              value={form.ttsProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  ttsProvider: e.target.value as ProviderSettings["ttsProvider"],
                })
              }
              className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
            >
              <option value="none">保留视频原生音轨（推荐 Seedance）</option>
              <option value="mock">本机演示配音（macOS 语音）</option>
              <option value="openai">OpenAI TTS 接口配音</option>
            </select>
          </div>
        </div>

        {/* Volcengine Ark Config */}
        <div className="mb-4 rounded-xl bg-[#0D0F15] p-4 ring-1 ring-white/6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E5A03C]">
              <KeyRound className="h-3.5 w-3.5" />
              <span>火山引擎方舟 (Volcengine Ark / Agent Plan) 配置</span>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={handleTestArk}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1A1E2A] px-2.5 py-1 text-[11px] text-[#E5A03C] ring-1 ring-[#E5A03C]/35 hover:bg-[#E5A03C] hover:text-[#0B0C10] disabled:opacity-50"
            >
              <PlugZap className="h-3 w-3" />
              {testing ? "测试中..." : "测试连接"}
            </button>
          </div>
          {testResult && (
            <div
              className={`mb-3 rounded-lg px-3 py-2 text-[11px] ${
                testResult.ok
                  ? "bg-[#34D399]/12 text-[#34D399]"
                  : "bg-[#F87171]/12 text-[#FCA5A5]"
              }`}
            >
              {testResult.message}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                ARK_API_KEY
              </label>
              <input
                type="password"
                value={form.arkApiKey}
                onChange={(e) => setForm({ ...form, arkApiKey: e.target.value })}
                placeholder="输入火山方舟 API Key"
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                Base URL
              </label>
              <input
                value={form.arkBaseUrl}
                onChange={(e) => setForm({ ...form, arkBaseUrl: e.target.value })}
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                豆包 LLM 模型 / Endpoint ID
              </label>
              <input
                value={form.arkLlmModel}
                onChange={(e) => setForm({ ...form, arkLlmModel: e.target.value })}
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                Seedream 人物生图模型
              </label>
              <input
                value={form.arkImageModel}
                onChange={(e) =>
                  setForm({ ...form, arkImageModel: e.target.value })
                }
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                Seedance 视频生成模型
              </label>
              <input
                value={form.arkVideoModel}
                onChange={(e) =>
                  setForm({ ...form, arkVideoModel: e.target.value })
                }
                placeholder="如 doubao-seedance-2-5-260628 或接入点 ep-xxxx"
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>

            {/* Optional independent credentials for Seedance video */}
            <div className="mt-1 rounded-lg bg-[#12151E] p-3 ring-1 ring-[#E5A03C]/20 sm:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#FDE68A]">
                  Seedance 视频独立 Key 与地址（选填 · 混搭模式）
                </span>
                <span className="text-[10px] text-[#6B7280]">
                  留空则复用上方主 Key 与地址
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    视频独立 API Key（填普通按量方舟 Key）
                  </label>
                  <input
                    type="password"
                    value={form.arkVideoApiKey || ""}
                    onChange={(e) =>
                      setForm({ ...form, arkVideoApiKey: e.target.value })
                    }
                    placeholder="留空则沿用上方 ARK_API_KEY"
                    className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    视频独立 Base URL（按量付费默认 /api/v3）
                  </label>
                  <input
                    value={form.arkVideoBaseUrl || ""}
                    onChange={(e) =>
                      setForm({ ...form, arkVideoBaseUrl: e.target.value })
                    }
                    placeholder="https://ark.cn-beijing.volces.com/api/v3"
                    className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none focus:ring-[#E5A03C]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 pt-2 text-xs text-[#CBD5E1]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.useCharacterReference}
                onChange={(e) =>
                  setForm({ ...form, useCharacterReference: e.target.checked })
                }
                className="accent-[#E5A03C]"
              />
              <span>挂载人物定妆照参考图</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.useSceneAnchor ?? true}
                onChange={(e) =>
                  setForm({ ...form, useSceneAnchor: e.target.checked })
                }
                className="accent-[#E5A03C]"
              />
              <span>挂载本集主场景定妆图</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.enableFrameContinuity ?? true}
                onChange={(e) =>
                  setForm({ ...form, enableFrameContinuity: e.target.checked })
                }
                className="accent-[#E5A03C]"
              />
              <span>允许用上一镜尾帧作为首帧</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.generateAudio}
                onChange={(e) =>
                  setForm({ ...form, generateAudio: e.target.checked })
                }
                className="accent-[#E5A03C]"
              />
              <span>开启 Seedance 原生音效/中文人声</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.seedanceDraftMode)}
                disabled={
                  supportsSeedanceDraft(form.arkVideoModel.trim()) === false &&
                  !form.seedanceDraftMode
                }
                onChange={(e) =>
                  setForm({ ...form, seedanceDraftMode: e.target.checked })
                }
                className="accent-[#E5A03C] disabled:opacity-45"
              />
              <span
                className={
                  supportsSeedanceDraft(form.arkVideoModel.trim()) === false
                    ? "text-[#9CA3AF]"
                    : "text-[#FDE68A]"
                }
              >
                生成样片（Draft，仅部分模型支持）
              </span>
            </label>
          </div>
          {supportsSeedanceDraft(form.arkVideoModel.trim()) === false && (
            <p className="mt-2 text-xs leading-5 text-[#FDE68A]">
              {form.seedanceDraftMode
                ? `当前视频模型 ${form.arkVideoModel.trim()} 不支持样片模式，生成视频前请取消勾选或改用 2.5。`
                : `当前视频模型 ${form.arkVideoModel.trim()} 不支持样片模式（仅 2.5 等支持 Draft 的模型可用）。`}
            </p>
          )}
          <p className="mt-3 text-xs leading-5 text-[#9CA3AF]">
            实际接力时仅传上一镜尾帧，人物和场景通过文字描述。参考图和尾帧都无法保证跨镜头一致。
          </p>
          <p className="mt-1 text-xs leading-5 text-[#9CA3AF]">
            样片也可能计费。生成前按所选模型和设置估算，套餐或自定义接口的价格可能未知。
            <a
              className="ml-1 text-[#E5A03C] underline-offset-2 hover:underline"
              href={PRICE_SOURCE}
              target="_blank"
              rel="noopener noreferrer"
            >
              方舟官方单价（{PRICE_CHECKED_AT} 核对）
            </a>
          </p>
        </div>

        {/* OpenAI Compatible Config */}
        <div className="mb-4 rounded-xl bg-[#0D0F15] p-4 ring-1 ring-white/6">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#9CA3AF]">
            <Cpu className="h-3.5 w-3.5" />
            <span>OpenAI 兼容接口（可选，用于 LLM / 生图 / TTS）</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                OPENAI_API_KEY
              </label>
              <input
                type="password"
                value={form.openaiApiKey}
                onChange={(e) =>
                  setForm({ ...form, openaiApiKey: e.target.value })
                }
                placeholder="sk-..."
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                Base URL
              </label>
              <input
                value={form.openaiBaseUrl}
                onChange={(e) =>
                  setForm({ ...form, openaiBaseUrl: e.target.value })
                }
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                LLM 模型名
              </label>
              <input
                value={form.openaiLlmModel}
                onChange={(e) =>
                  setForm({ ...form, openaiLlmModel: e.target.value })
                }
                className="w-full rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                TTS 模型 / 音色
              </label>
              <div className="flex gap-2">
                <input
                  value={form.openaiTtsModel}
                  onChange={(e) =>
                    setForm({ ...form, openaiTtsModel: e.target.value })
                  }
                  className="w-1/2 rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
                />
                <input
                  value={form.openaiTtsVoice}
                  onChange={(e) =>
                    setForm({ ...form, openaiTtsVoice: e.target.value })
                  }
                  className="w-1/2 rounded-lg bg-[#161923] px-3 py-2 text-xs text-white ring-1 ring-white/10 outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* FFmpeg status footer */}
        <div className="flex items-center justify-between rounded-xl bg-[#0D0F15] px-4 py-3 text-xs ring-1 ring-white/6">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#E5A03C]" />
            <span className="text-[#CBD5E1]">本地 FFmpeg 视频合成引擎</span>
          </div>
          {ffmpeg.available ? (
            <span className="inline-flex items-center gap-1.5 text-[#34D399]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              已就绪
            </span>
          ) : (
            <span className="text-[#F87171]">未检测到 FFmpeg，请先安装</span>
          )}
        </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2.5 border-t border-white/8 bg-[#10131B] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#1C202B] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#262B3A]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-xl bg-[#E5A03C] px-5 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355] disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存配置"}
          </button>
        </div>
      </div>
    </div>
  );
}
