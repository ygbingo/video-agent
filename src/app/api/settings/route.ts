import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  loadSettings,
  maskSettingsForClient,
  saveSettings,
} from "@/lib/storage";
import { resolveFfmpegBin } from "@/lib/ffmpeg-bin";
import type { ProviderSettings } from "@/lib/types";

const execFileAsync = promisify(execFile);

async function checkFfmpegStatus(): Promise<{ available: boolean; version?: string }> {
  try {
    const ffmpegBin = resolveFfmpegBin();
    const { stdout } = await execFileAsync(ffmpegBin, ["-version"], {
      timeout: 3000,
    });
    const firstLine = stdout.split("\n")[0]?.trim();
    return { available: true, version: firstLine };
  } catch {
    return { available: false };
  }
}

export async function GET() {
  const [settings, ffmpeg] = await Promise.all([
    loadSettings(),
    checkFfmpegStatus(),
  ]);
  return NextResponse.json({
    settings: maskSettingsForClient(settings),
    ffmpeg,
  });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Partial<ProviderSettings>;
    const current = await loadSettings();

    const patch: Partial<ProviderSettings> = { ...body };

    // Preserve existing secrets if client sent back the masked placeholder
    if (typeof body.arkApiKey === "string" && body.arkApiKey.includes("••••")) {
      patch.arkApiKey = current.arkApiKey;
    }
    if (
      typeof body.arkVideoApiKey === "string" &&
      body.arkVideoApiKey.includes("••••")
    ) {
      patch.arkVideoApiKey = current.arkVideoApiKey;
    }
    if (
      typeof body.openaiApiKey === "string" &&
      body.openaiApiKey.includes("••••")
    ) {
      patch.openaiApiKey = current.openaiApiKey;
    }

    const updated = await saveSettings(patch);
    return NextResponse.json({
      settings: maskSettingsForClient(updated),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存设置失败" },
      { status: 400 }
    );
  }
}
