# DramaForge · AI Short-Drama Production Agent Workbench

[![CI](https://github.com/ygbingo/video-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/ygbingo/video-agent/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node.js >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933)
![Next.js 15](https://img.shields.io/badge/Next.js-15-black)

**English** | [简体中文](README_ZH_CN.md)

An end-to-end AI short-drama production workbench built with **Next.js (App Router) + TypeScript + FFmpeg**. Starting from a one-sentence premise, DramaForge orchestrates a 6-stage pipeline — **Script & Visual Bible → Character Sheets → Episode Outlines → Storyboard & Critic Self-Review → Multi-Reference Shot Video Generation → FFmpeg Final Cut & Subtitle Composition** — with both step-by-step human-in-the-loop editing and resumable one-click automation.

No database, Redis, or Docker required. Run locally with a built-in **zero-key Mock mode** (rendering real playable MP4s via local FFmpeg), or plug in **Volcengine Ark (Doubao LLM + Seedream + Seedance)** and **OpenAI-compatible APIs**.

---

## Real End-to-End Showcase (*The Storm Watch*, Episode 1)

> The character sheets, storyboard, and 38.5-second final cut below were produced end to end in this workbench using **Volcengine Ark Agent Plan (LLM + Seedream 5.0) + Seedance 2.5 Flash + local FFmpeg composition**.

### 1. Character Sheets (Seedream, used as Seedance character references)

| Protagonist · Lin Shen | Key Ally · Su Wan | Antagonist · Gu Chengze |
| :---: | :---: | :---: |
| <img src="docs/showcase/char-linshen.png" width="240" alt="Lin Shen character sheet" /> | <img src="docs/showcase/char-suwan.png" width="240" alt="Su Wan character sheet" /> | <img src="docs/showcase/char-guchengze.png" width="240" alt="Gu Chengze character sheet" /> |

### 2. Final Cut with Transitions & Hard Subtitles

<table>
  <tr>
    <td align="center" width="360">
      <img src="docs/showcase/ep1-preview.gif" width="280" alt="Episode 1 animated preview" />
      <br />
      <sub>Animated preview with centered hard subtitles and character continuity</sub>
    </td>
    <td>
      <ul>
        <li><strong>Duration</strong>: 38.5s (8 × 5s shots stitched)</li>
        <li><strong>Aspect Ratio</strong>: 9:16 vertical short drama (720×1280, 24fps)</li>
        <li><strong>Character Guidance</strong>: Driven by character sheets and a shared visual bible; actual shot-to-shot consistency should be reviewed per clip</li>
        <li><strong>Post-Production</strong>: FFmpeg <code>xfade</code> + <code>acrossfade</code> transitions, outlined hard subtitles, and preserved native dialogue/SFX audio</li>
      </ul>
      <p>
        🎬 <a href="docs/showcase/ep1-baoyu-huaibiao.mp4"><strong>Watch / Download Full MP4 with Audio (38.5s · 7.0MB)</strong></a>
      </p>
    </td>
  </tr>
</table>

---

## Workbench UI

| 02 · Character Casting & Reference Sheets | 04 · Storyboard, Scene Anchor & Director Critic |
| :---: | :---: |
| <img src="docs/showcase/ui-02-characters.png" alt="Character casting workbench" /> | <img src="docs/showcase/ui-04-storyboard.png" alt="Storyboard and director critic" /> |

| 05 · Seedance Shot Video Review Grid | 06 · FFmpeg Final Cut & Export |
| :---: | :---: |
| <img src="docs/showcase/ui-05-videos.png" alt="Shot video review grid" /> | <img src="docs/showcase/ui-06-compose.png" alt="FFmpeg final cut composition" /> |

---

## Key Features

1. **6-Stage Short-Drama Agent Pipeline**
   - **01 Script Bible**: Generates title, logline, world-building, unified visual bible, and character appearance profiles.
   - **02 Character Sheets**: Generates portrait references via **Seedream** / OpenAI-compatible image APIs / local SVG mock previews, with per-character prompt editing and redrawing.
   - **03 Episode Outlines**: Structured around short-drama pacing (single primary location, 3-second hook, payoff moment, and cliffhanger).
   - **04 Storyboard & Director Critic**: Breaks episodes into concise shots with a built-in 2-pass director critic that scores and auto-refines weak storyboards; supports generating a **Scene Anchor** image per episode and Seedance motion/camera timeline prompt optimization.
   - **05 Shot Videos**: Integrates Volcengine Ark **Seedance** (`/contents/generations/tasks`) with explicit casting-order multi-image references (characters + scene anchor), optional **previous-shot last-frame relay (`first_frame`, mutually exclusive with multi-image references)**, native audio (`generate_audio`), task-ID persistence, and non-duplicative polling resume.
   - **06 Final Cut Composition**: Local FFmpeg standardization (resolution, fps, stereo audio), `xfade`/`acrossfade` or hard cuts, `.srt`/`.vtt` export, optional TTS voiceover track mixing, and hard-subtitle burning.

2. **Flexible Model Routing & Cost-Saving Mix-and-Match**
   - **Zero-Key Mock Mode**: Run the entire 6-stage pipeline locally with real FFmpeg-rendered MP4 previews and zero API spend.
   - **Volcengine Ark Plan + Pay-as-you-go Video Key**: Route LLM and Seedream through an **Agent Plan endpoint (`/api/plan/v3`)** while configuring a **dedicated pay-as-you-go Ark Video Key (`/api/v3`)** for Seedance.
   - **OpenAI-Compatible Endpoints**: Plug in any OpenAI-compatible provider for LLM, image generation, and TTS.

---

## Cost Confirmation, Provenance & Version Management

DramaForge is designed to prevent silent billing surprises and irreversible overwrites:

- **Pre-run Estimate & Fingerprint-Bound Confirmation**: Before any model call (including connection tests), the server computes a structured estimate and binds approval to a SHA-256 fingerprint of the project state, settings, request, and quote. Any edit or asset change invalidates the quote and requires re-confirmation. In one-click mode, if pending text stages will determine paid media counts (characters, shot durations, dialogue lines), execution pauses after text generation to re-quote actual media tasks.
- **Honest Pricing Rules**: Volcengine Ark on-demand rates and model IDs (verified `2026-12-22`) live in [src/lib/seedance.ts](src/lib/seedance.ts). Seedance 2.x token estimates follow `(inputVideoSeconds + outputSeconds) × width × height × fps / 1024` (input video is `0s` since only text and still images are sent). Items without a verified rate (text, TTS, plan/custom endpoints, unknown models, or adaptive first-frame sizes) are explicitly marked **unknown** and excluded from any guessed total; actual `usage.completion_tokens` returned by the provider is stored per clip without being presented as a bill.
- **True Asset Verification & No Silent Fallback**: Reading a project verifies local file existence and image magic bytes (distinguishing local images, Mock SVG previews, and unexpired signed URLs). Failed video tasks never silently drop character references, strip draft settings, or re-submit behind your back — interrupted tasks retain `pendingTaskId` for resuming without double-billing.
- **Asset Version Stacks & Project Snapshots**: Redrawing characters, scenes, shot videos, or final cuts archives previous versions with UUID filenames so you can switch back anytime while keeping current text edits intact. Dependency tracking flags downstream stale tail-frame links and outdated final cuts (`stale`). Destructive edits (regenerating script/outlines/storyboard or deleting characters/shots) automatically snapshot the full project for one-click rollback.

---

## Quick Start

### 1. Prerequisites
- **Node.js >= 20**
- **pnpm** (or `npm`)
- **FFmpeg & FFprobe** installed locally:
  - macOS: `brew install ffmpeg`
  - Ubuntu / Debian: `sudo apt install ffmpeg`
  - Windows: `winget install Gyan.FFmpeg` (ensure `ffmpeg` and `ffprobe` are in `PATH`, or set `FFMPEG_PATH` / `FFPROBE_PATH` in `.env.local`)

> **Platform Notes**: On macOS, hard-subtitle burning works even without `libass` (via a native PNG overlay renderer) and Mock TTS can use the built-in `say` command. On Linux/Windows, install an FFmpeg build with `libass` for hard subtitles or use the exported `.srt`/`.vtt` files.

### 2. Install & Run

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000` in your browser. (The UI is currently localized in Chinese.)

### 3. Configure Providers

- **Option A (Recommended) — In-App Settings Modal**:
  Click the engine status button in the top-right corner to switch between **Mock Demo**, **Volcengine Ark (Agent Plan / Pay-as-you-go)**, and **OpenAI-compatible** providers, test LLM connectivity (with explicit confirmation), or set a separate Seedance video key/base URL.
- **Option B — Environment Variables**:
  ```bash
  cp .env.example .env.local
  ```
  Fill in `ARK_API_KEY`, `ARK_VIDEO_API_KEY`, or `OPENAI_API_KEY` following [.env.example](.env.example).

### 4. Offline Verification (No API Keys Required)

```bash
pnpm typecheck
pnpm test
```

All 30 unit tests run completely offline using temporary directories and mocked responses.

---

## Project Structure

```text
├── .github/workflows/ci.yml        # GitHub Actions CI (typecheck + offline tests)
├── docs/showcase/                  # Character sheets, UI screenshots, preview GIF & MP4
├── src/
│   ├── app/api/
│   │   ├── projects/               # Project CRUD, optimistic-locked PATCH & confirmed run API
│   │   ├── settings/               # Provider config, FFmpeg probe & confirmed connection test
│   │   └── assets/[projectId]/     # Local media streaming with HTTP 206 Range support
│   ├── components/
│   │   ├── DramaStudio.tsx         # Main 6-stage workbench shell, draft sync & live log bar
│   │   ├── AssetSummary.tsx        # Real asset status bar & project snapshot restore picker
│   │   ├── EstimateDialog.tsx      # Pre-run cost & impact confirmation modal
│   │   ├── VersionPicker.tsx       # Inline asset version switcher with impact warnings
│   │   ├── NewProjectView.tsx      # Quick project creation & genre presets
│   │   ├── SettingsModal.tsx       # Provider routing, dedicated video key & composition config
│   │   └── stages/                 # Stage 01–06 interactive editors and review monitors
│   └── lib/
│       ├── types.ts                # Core domain models & provenance metadata
│       ├── storage.ts              # Atomic JSON persistence & local asset paths
│       ├── project-mutation.ts     # Per-project in-process mutation lock
│       ├── media.ts                # Local file & image magic-byte inspection
│       ├── assets.ts               # Shared asset availability & pending-task helpers
│       ├── references.ts           # Unified visual direction & shot reference planner
│       ├── seedance.ts             # Ark Seedance/Seedream pricing table & output specs
│       ├── estimate.ts             # Pre-run cost & staged-execution estimator
│       ├── versions.ts             # Asset version stacks & stale dependency tracking
│       ├── revisions.ts            # Full-project snapshot & restore engine
│       ├── orchestrator.ts         # Step-by-step & staged one-click pipeline orchestrator
│       ├── composer.ts             # FFmpeg normalization, xfade transitions & audio mixing
│       ├── subtitle-burner.ts      # Native PNG-overlay hard subtitle burner (macOS)
│       ├── ffmpeg-bin.ts           # FFmpeg / FFprobe binary & filter detection
│       └── providers/              # LLM + Critic, Image (Seedream/OpenAI/Mock), Video (Seedance/Mock), TTS
├── tests/                          # 30 offline unit tests (pricing, refs, versions, confirmation)
├── LICENSE                         # MIT License
└── .env.example
```

---

## License

[MIT](LICENSE)
