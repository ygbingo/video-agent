# 剧片工坊 · DramaForge AI 短剧生产 Agent 工作台

基于 **Next.js (App Router) + TypeScript + FFmpeg** 构建的全流程 AI 短剧生产 Agent 工作台。从一句话创意出发，覆盖**剧本构建 → 人物定妆照 → 分集剧情 → 导演分镜与审稿自检 → 分段视频生成 → FFmpeg 转场/硬字幕拼接成片**全链路，支持**分步人机协同精修**与**一键全自动断点续传**双模式。

---

## 真实生成效果展示（案例：《暴雨怀表》第 1 集）

> 以下角色定妆照、分镜与 38.5 秒完整成片均由本工作台真实串联 **火山方舟 Agent Plan（LLM + Seedream 5.0）+ Seedance 2.5 Flash + 本地 FFmpeg 硬字幕拼接** 端到端产出。

### 1. 角色定妆照（Seedream 生成，可作为 Seedance 人物参考）

| 主角 · 林深 | 关键同盟 · 苏晚 | 核心反派 · 顾承泽 |
| :---: | :---: | :---: |
| <img src="docs/showcase/char-linshen.png" width="240" alt="林深定妆照" /> | <img src="docs/showcase/char-suwan.png" width="240" alt="苏晚定妆照" /> | <img src="docs/showcase/char-guchengze.png" width="240" alt="顾承泽定妆照" /> |

### 2. 成片拼接与中文硬字幕实测效果

<table>
  <tr>
    <td align="center" width="360">
      <img src="docs/showcase/ep1-preview.gif" width="280" alt="《暴雨怀表》第1集动图预览" />
      <br />
      <sub>动态预览（含底部中文硬字幕与人物一致性效果）</sub>
    </td>
    <td>
      <ul>
        <li><strong>成片时长</strong>：38.5 秒（8 个 5s 镜头拼接）</li>
        <li><strong>画幅比例</strong>：9:16 竖屏短剧（720×1280，24fps）</li>
        <li><strong>人物参考</strong>：使用定妆图与统一画风引导，实际跨镜效果需逐镜检查</li>
        <li><strong>后期合成</strong>：FFmpeg <code>xfade</code> + <code>acrossfade</code> 平滑转场 + 居中描边中文硬字幕 + 原生人声/音效保留</li>
      </ul>
      <p>
        🎬 <a href="docs/showcase/ep1-baoyu-huaibiao.mp4"><strong>点击查看 / 下载完整带声音成片 MP4（38.5s · 7.0MB）</strong></a>
      </p>
    </td>
  </tr>
</table>

---

## 工作台界面截图

| 02 人物形象定妆工作台 | 04 导演分镜、主场景锚点与审稿自检 |
| :---: | :---: |
| <img src="docs/showcase/ui-02-characters.png" alt="人物形象定妆工作台" /> | <img src="docs/showcase/ui-04-storyboard.png" alt="导演分镜与审稿自检" /> |

| 05 Seedance 分段视频审片网格 | 06 FFmpeg 成片拼接与导出 |
| :---: | :---: |
| <img src="docs/showcase/ui-05-videos.png" alt="分段视频审片网格" /> | <img src="docs/showcase/ui-06-compose.png" alt="成片拼接与导出" /> |

---

## 核心特性

1. **六阶段短剧 Agent 流水线（支持断点续传）**
   - **01 剧本构建**：自动构建剧名、Logline、世界观、全剧统一视觉指导（Visual Bible）及核心人物外貌锚点。
   - **02 人物形象**：调用 **Seedream** 生成角色定妆参考图，支持单角色修改外貌提示词后独立重绘。
   - **03 分集剧情**：遵循「单场景聚焦 + 黄金三秒钩子 + 当场反杀爽点 + 结尾悬念卡点」短剧叙事法则。
   - **04 分段镜头 & 导演审稿 Critic**：一镜一动一意、6–16 字短狠口语台词，内置自动审稿 Agent 打分并在不达标时自动精修重写；支持生成**本集主场景定妆图（Scene Anchor）**锁定空间与光影。
   - **05 分段视频**：对接火山方舟 **Seedance**（`/contents/generations/tasks`），支持多图参考（主场景图 + 出镜角色定妆照）、**上一镜尾帧接力（`first_frame`）**、原生中文人声与音效生成（`generate_audio`）、任务 ID 持久化与单镜头失败重试。
   - **06 成片拼接**：FFmpeg 统一分辨率/帧率/立体声音轨、支持 `xfade` 淡入淡出或硬切、自动导出 `.srt`/`.vtt` 并支持**无 `libass` 依赖的原生高清中文硬字幕烧录**，同时预留可选 TTS 配音轨混音。

2. **灵活的模型路由与混搭（省钱方案）**
   - **Mock 演示模式**：零成本、免 Key 开箱即用，本地 FFmpeg 真实渲染可播放 MP4 跑通全流程。
   - **火山方舟 Agent Plan + 按量视频 Key 混搭**：支持剧本/分镜 LLM 与 Seedream 人物生图走 **Agent Plan 套餐（`/api/plan/v3`）**，同时为 **Seedance 视频生成单独配置按量付费 API Key（`/api/v3`）**。
   - **OpenAI 兼容接口**：支持接入任意 OpenAI 兼容 LLM、生图与 TTS 接口。

---

## 生成确认与版本管理

工作台分别显示全剧可用定妆、已生成镜头、本集可拼接片段和成片。旧项目没有生成记录时，来源显示为未知。角色图缺失不会删除已经生成的视频。Mock 的 SVG 仅供预览，远程参考只检查地址和已知签名有效期，不探测远端服务。

在分镜中选择出镜角色，开启人物参考后，工作台按选角顺序使用当前定妆，并按模型上限补充主场景图。首帧接力与多图参考互斥，接力时只提交上一镜尾帧，同时保留人物和画风文字。模型拒绝参考图时不会静默改成纯文本重试。

生成前会先保存当前编辑并展示估算。一键流程处理当前集，新项目从第一集开始。如果角色数、片段时长或配音段数取决于待生成的文本，会先确认文本步骤，再按实际媒体任务重新确认。取消保留已保存的内容。已提交任务可以续查，另提新任务不会取消原任务。

- 方舟的[模型价格](https://docs.volcengine.com/docs/ark/model-pricing?lang=zh)与[模型 ID](https://docs.volcengine.com/docs/ark/model-list?lang=zh)于 2026-12-22 核对，支持的规格和单价集中在 [seedance.ts](src/lib/seedance.ts)。Seedance 2.x 估算 token 数为 `(输入视频秒数 + 输出秒数) × 输出宽 × 输出高 × 帧率 / 1024`。当前仅传文字和图片，输入视频为 0 秒。首帧自适应尺寸无法确认时，金额显示未知。
- 文本、配音、套餐或自定义接口等缺少可靠依据的项目分别标为未知。只要有未知费用，就只列已知小计。耗时无依据时显示未知。接口返回的 `usage.completion_tokens` 是该次任务的实际用量，扣费以服务商账单为准。
- 人物、场景、片段和成片成功重绘后可切换旧版本。切换保留当前编辑文字，已有片段不会跟随定妆更新。更换镜头后应核对后续尾帧衔接，重新合成才能更新旧成片。重新生成剧本、大纲或分镜前会保留可恢复的项目快照。快照和版本引用原素材文件，请保留项目目录。
- 离线验证可运行 `npm test` 和 `npm run typecheck`。测试使用临时目录和模拟响应，无需模型密钥。

## 快速开始

### 1. 环境要求
- Node.js >= 20
- `pnpm`（或 `npm`）
- 本机安装 `ffmpeg` / `ffprobe`（macOS：`brew install ffmpeg`）

### 2. 安装与运行

```bash
pnpm install
pnpm dev
```

浏览器访问 `http://localhost:3000`。

### 3. 配置模型 API（两种方式任选）

- **方式 A（推荐）：页面可视化配置**
  点击页面右上角引擎状态按钮打开「模型 API 与视频合成设置」弹窗：
  - 一键切换 **Mock 演示** / **豆包 Agent Plan** / **火山方舟按量** / **OpenAI 混合**
  - 内置 **「测试连接」** 按钮即时校验 Key 与 Base URL
  - 若购买的 Agent Plan 档位（如 Small）不含视频额度，可在弹窗底部的 **「Seedance 视频独立 Key 与地址」** 中单独填入普通按量付费方舟 Key（`/api/v3`）实现混搭
- **方式 B：环境变量配置**
  ```bash
  cp .env.example .env.local
  ```
  按 [.env.example](.env.example) 填入 `ARK_API_KEY`、`ARK_VIDEO_API_KEY` 等配置即可。

---

## 目录结构

```text
├── docs/showcase/                  # README 展示截图、角色定妆照与演示成片
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── projects/           # 项目 CRUD 与全流程 Agent 触发 API
│   │   │   ├── settings/           # 模型路由配置、FFmpeg 探测与连通性测试 API
│   │   │   └── assets/[projectId]/ # 支持 HTTP 206 Range 的本地媒体流式接口
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── DramaStudio.tsx         # 导演工作台主框架、左侧六阶段导航与实时日志
│   │   ├── NewProjectView.tsx      # 快捷立项页与短剧题材预设
│   │   ├── SettingsModal.tsx       # 模型路由、独立视频 Key 与合成参数弹窗
│   │   └── stages/                 # 01–06 阶段可视化编辑与监视器面板
│   └── lib/
│       ├── types.ts                # 核心领域模型定义
│       ├── storage.ts              # 本地 JSON 持久化与资产路径管理
│       ├── orchestrator.ts         # 分步 & 全自动 Agent 编排器（断点续传）
│       ├── composer.ts             # FFmpeg 标准化、xfade 转场与混音合成引擎
│       ├── subtitle-burner.ts      # 无 libass 依赖的高清中文硬字幕 PNG 烧录器
│       ├── ffmpeg-bin.ts           # FFmpeg / FFprobe 自动路径与滤镜能力探测
│       └── providers/
│           ├── llm.ts              # 爆款短剧编剧、分镜导演与 Critic 自检引擎
│           ├── image.ts            # Seedream / OpenAI / Mock 人物与主场景生图
│           ├── video.ts            # Seedance 多图参考 & 尾帧接力异步轮询引擎
│           └── tts.ts              # 可选配音轨引擎（原生音轨 / OpenAI TTS）
└── .env.example
```

## License

MIT
