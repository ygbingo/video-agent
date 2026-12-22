import { NextResponse } from "next/server";
import { loadSettings } from "@/lib/storage";
import type { ProviderSettings } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<ProviderSettings> & {
      confirmed?: boolean;
      confirmedModel?: string;
    };
    const arkLlmModel = typeof body?.arkLlmModel === "string" ? body.arkLlmModel.trim() : "";
    if (!arkLlmModel || body.confirmed !== true || body.confirmedModel !== arkLlmModel) {
      return NextResponse.json(
        { ok: false, error: "请先确认当前文本模型的调用和费用估算。" },
        { status: 409 }
      );
    }
    const saved = await loadSettings();

    const arkApiKey =
      typeof body.arkApiKey === "string" && !body.arkApiKey.includes("••••")
        ? body.arkApiKey.trim()
        : saved.arkApiKey.trim();

    const arkBaseUrl = (body.arkBaseUrl || saved.arkBaseUrl)
      .trim()
      .replace(/\/+$/, "");

    if (!arkApiKey) {
      return NextResponse.json(
        { ok: false, error: "请先填写 ARK_API_KEY 再测试连接。" },
        { status: 400 }
      );
    }

    const res = await fetch(`${arkBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${arkApiKey}`,
      },
      body: JSON.stringify({
        model: arkLlmModel,
        messages: [{ role: "user", content: "请仅回复 OK" }],
        max_tokens: 16,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      let hint = "";
      if (res.status === 401) {
        hint =
          "（鉴权失败：请确认 API Key 与 Base URL 匹配，Agent Plan 套餐请核对控制台是 /api/plan/v3 还是 /api/v3）";
      } else if (res.status === 404) {
        hint = "（模型或路径不存在：请核对控制台模型 ID 与 Base URL）";
      }
      return NextResponse.json(
        {
          ok: false,
          status: res.status,
          error: `连接失败 (${res.status})${hint}: ${errText.slice(0, 240)}`,
        },
        { status: 200 }
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
    };

    return NextResponse.json({
      ok: true,
      model: data.model || arkLlmModel,
      reply: data.choices?.[0]?.message?.content?.trim() || "OK",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "网络请求失败",
      },
      { status: 200 }
    );
  }
}
