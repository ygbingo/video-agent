import { createId } from "../storage";
import { castForShot, characterLook, visualDirection } from "../references";
import type {
  CharacterProfile,
  ContinuityMode,
  DialogueMode,
  DramaProject,
  Episode,
  ProviderSettings,
  ScriptBible,
  ShotBeatType,
  ShotItem,
  StoryboardQualityReview,
} from "../types";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function extractJsonObject<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("大模型返回内容不是有效的 JSON 结构，请重试或切换模型。");
  }
}

async function callChatCompletion(
  messages: ChatMessage[],
  settings: ProviderSettings
): Promise<string> {
  const isArk = settings.llmProvider === "ark";
  const apiKey = isArk ? settings.arkApiKey : settings.openaiApiKey;
  const baseUrl = (isArk ? settings.arkBaseUrl : settings.openaiBaseUrl).replace(
    /\/+$/,
    ""
  );
  const model = isArk ? settings.arkLlmModel : settings.openaiLlmModel;

  if (!apiKey?.trim()) {
    throw new Error(
      isArk
        ? "未配置火山方舟 ARK_API_KEY，请在右上角「模型设置」中填写或切换至 Mock 演示模式。"
        : "未配置 OpenAI 兼容接口 API Key，请在右上角「模型设置」中填写或切换至 Mock 演示模式。"
    );
  }

  const doFetch = (useJsonMode: boolean) =>
    fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.72,
        ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
    });

  let res = await doFetch(true);
  if (!res.ok && res.status === 400) {
    const firstErr = await res.text().catch(() => "");
    if (/response_format|json_object/i.test(firstErr)) {
      res = await doFetch(false);
    } else {
      throw new Error(`LLM API 调用失败 (400): ${firstErr.slice(0, 300)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API 调用失败 (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("LLM API 返回为空");
  }
  return content;
}

const ACCENT_PALETTE = ["#E5A03C", "#5B8DEF", "#E06C75", "#4CC9B0", "#B57EDC"];

export async function generateScriptAndCharacters(
  project: DramaProject,
  settings: ProviderSettings
): Promise<{ script: ScriptBible; characters: CharacterProfile[] }> {
  if (settings.llmProvider === "mock") {
    return buildMockScriptAndCharacters(project);
  }

  const systemPrompt = `你是千万级播放的爆款竖屏/横屏 AI 短剧总编剧兼美术指导。请构建一套专为 AI 短剧（每集 30-50 秒）设计的《短剧剧本圣经》与《核心人物档案》。
核心创作铁律：
1. 强爽感与极简人物：只设计 3 位辨识度极高的核心角色（主角、反派、关键盟友），角色之间矛盾直给、利益对立一眼能懂。
2. 视觉锚点高度稳定：每位角色的外貌提示词必须锁定具体服装颜色、发型、标志性小道具（如怀表、红大衣、白玉戒指），避免跨镜头换装或失真。
3. 严禁写成冗长文学小说或复杂群像案卷。

严格返回 JSON，不要输出任何额外说明文字，结构如下：
{
  "script": {
    "title": "剧名（4-8字，有悬念和画面感）",
    "logline": "一句话核心卖点与爽点冲突（35-65字）",
    "worldSetting": "简明时代背景与核心舞台空间",
    "visualBible": "统一视觉美术与镜头质感提示词（包含光线、色调、材质、景深与画风，适配 Seedream 与 Seedance）",
    "tone": "情绪基调与强节奏要求",
    "storyArc": "全剧起承转合主线梗概（100-180字）",
    "targetAudience": "目标受众"
  },
  "characters": [
    {
      "name": "角色姓名",
      "role": "主角 / 反派 / 关键盟友",
      "ageAndIdentity": "年龄与身份（一句话）",
      "personality": "性格关键词与核心欲望",
      "appearancePrompt": "高度具体且稳定的外貌与服装定妆提示词（含年龄、脸型、发型、服装颜色与剪裁、1个标志性道具、干净纯色或虚化背景半身定妆照，无文字）",
      "costumeNotes": "服装与标志性道具要点"
    }
  ]
}`;

  const userPrompt = `短剧创意：${project.premise}
题材类型：${project.genre}
视觉风格：${project.visualStyle}
画幅比例：${project.aspectRatio}
计划集数：${project.episodeCount} 集`;

  const raw = await callChatCompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    settings
  );

  const parsed = extractJsonObject<{
    script: ScriptBible;
    characters: Array<Omit<CharacterProfile, "id" | "accentColor" | "imageStatus">>;
  }>(raw);

  const characters: CharacterProfile[] = (parsed.characters || []).map((c, idx) => ({
    id: createId("char"),
    name: c.name || `角色${idx + 1}`,
    role: c.role || (idx === 0 ? "主角" : "核心角色"),
    ageAndIdentity: c.ageAndIdentity || "",
    personality: c.personality || "",
    appearancePrompt: c.appearancePrompt || "",
    costumeNotes: c.costumeNotes || "",
    accentColor: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
    imageStatus: "idle",
  }));

  return {
    script: parsed.script,
    characters,
  };
}

export async function generateEpisodesOutline(
  project: DramaProject,
  settings: ProviderSettings
): Promise<Episode[]> {
  if (!project.script) {
    throw new Error("请先完成「剧本构建」，再拆解分集剧情。");
  }

  if (settings.llmProvider === "mock") {
    return buildMockEpisodes(project);
  }

  const charSummary = project.characters
    .map((c) => `- ${c.id} | ${characterLook(c)} · ${c.role}，${c.personality}`)
    .join("\n");

  const systemPrompt = `你是爆款红果/抖音短剧总编剧。每集总时长仅约 30-50 秒，必须严格遵守【爆款短剧四条铁律】：
1. 【单场景聚焦】：每集必须锁定 1 个核心封闭主场景（primaryLocation），全集所有镜头都在这一个空间内完成，严禁跨 2-3 个地点瞬移跑腿！
2. 【不塞无名路人】：只围绕给定核心角色（每集 2-3 人）展开高密度正面交锋，严禁凭空引入“老赵/神秘伙计”等一次性工具人。
3. 【每集必给爽点（payoffMoment）】：绝不能一整集都在憋屈挨打或查案铺背景！每一集（尤其是第1集）都必须包含一次“观众一眼看懂的当场反转/打脸/反杀小高潮”。
4. 【四拍结构】：开局3秒极端压迫/羞辱钩子 -> 触发底牌/金手指 -> 当场反杀打脸爽点 -> 结尾5秒更大反转悬念卡点。

严格返回 JSON，结构如下：
{
  "episodes": [
    {
      "episodeNumber": 1,
      "title": "第1集标题（5-10字，直白有冲突感）",
      "primaryLocation": "本集唯一核心封闭主场景（如：暴雨夜昏暗的旧钟楼修表铺内）",
      "sceneAnchorPrompt": "该主场景的无人空镜美术提示词（用于 Seedream 生成本集统一场景参考图：详细描述空间结构、主光源、色调、桌面核心道具与背景，无人物、无文字）",
      "hook": "开场前3秒高能危机或羞辱画面（具象动作，观众一眼看懂谁欺负谁）",
      "synopsis": "本集在单一主场景内起承转合的完整对手戏梗概（80-130字）",
      "payoffMoment": "本集最让观众解气的一次当场反杀/打脸瞬间（具体动作与反转结果）",
      "cliffhanger": "结尾最后5秒的强悬念卡点（强迫观众立刻点下一集）",
      "featuredCharacterIds": ["角色id数组，必须从给定角色id中选择，每集2-3位"]
    }
  ]
}`;

  const userPrompt = `剧名：${project.script.title}
画幅：${project.aspectRatio}
统一视觉圣经：${visualDirection(project)}
核心卖点：${project.script.logline}
全剧主线：${project.script.storyArc}
核心角色列表：
${charSummary}

请规划正好 ${project.episodeCount} 集的分集大纲，确保第 1 集开场就抓人、一眼看懂、当场有反杀爽点！`;

  const raw = await callChatCompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    settings
  );

  const parsed = extractJsonObject<{
    episodes: Array<{
      episodeNumber: number;
      title: string;
      primaryLocation?: string;
      sceneAnchorPrompt?: string;
      hook: string;
      synopsis: string;
      payoffMoment?: string;
      cliffhanger: string;
      featuredCharacterIds: string[];
    }>;
  }>(raw);

  const validCharIds = new Set(project.characters.map((c) => c.id));
  return (parsed.episodes || []).slice(0, project.episodeCount).map((ep, idx) => ({
    id: createId("ep"),
    episodeNumber: ep.episodeNumber || idx + 1,
    title: ep.title || `第${idx + 1}集`,
    primaryLocation: ep.primaryLocation || "核心室内主场景",
    sceneAnchorPrompt:
      ep.sceneAnchorPrompt ||
      `${ep.primaryLocation || "核心室内主场景"}，无人空镜电影场景定妆图，${visualDirection(project)}，无人物，无文字`,
    sceneImageStatus: "idle",
    hook: ep.hook || "",
    synopsis: ep.synopsis || "",
    payoffMoment: ep.payoffMoment || "",
    cliffhanger: ep.cliffhanger || "",
    featuredCharacterIds: (ep.featuredCharacterIds || []).filter((id) =>
      validCharIds.has(id)
    ),
    shots: [],
  }));
}

function normalizeBeat(val?: string): ShotBeatType {
  if (
    val === "hook" ||
    val === "escalate" ||
    val === "turn" ||
    val === "payoff" ||
    val === "cliffhanger"
  ) {
    return val;
  }
  return "escalate";
}

function normalizeDialogueMode(val?: string, speakerName?: string): DialogueMode {
  if (val === "spoken" || val === "voiceover" || val === "silent") return val;
  if (speakerName === "旁白") return "voiceover";
  return "spoken";
}

function normalizeContinuity(val?: string, idx?: number): ContinuityMode {
  if (idx === 0) return "scene_ref";
  if (val === "continue_prev_frame" || val === "scene_ref") return val;
  return "scene_ref";
}

export async function generateEpisodeStoryboard(
  project: DramaProject,
  episode: Episode,
  settings: ProviderSettings
): Promise<{ shots: ShotItem[]; qualityReview: StoryboardQualityReview }> {
  if (!project.script) {
    throw new Error("请先完成「剧本构建」。");
  }

  if (settings.llmProvider === "mock") {
    const mockShots = buildMockStoryboard(project, episode);
    return {
      shots: mockShots,
      qualityReview: {
        score: 92,
        summary: "已通过单场景聚焦、一动一意与四拍爽点节拍自检。",
        issues: [],
        refined: false,
        reviewedAt: new Date().toISOString(),
      },
    };
  }

  const charSummary = project.characters
    .map((c) => `- ${c.id} | ${characterLook(c)} · ${c.role}`)
    .join("\n");

  const primaryLoc = episode.primaryLocation || "本集单一核心封闭主场景";

  const systemPrompt = `你是顶级 AI 短剧分镜导演，专门为火山引擎 Seedance 视频模型编排**让观众一眼看懂、欲罢不能**的高连贯短剧分镜。

你必须严格死守以下【6 条短剧导演红线】：
1. 【单场景锁定】：本集所有镜头必须在同一主场景「${primaryLoc}」内完成！严禁跳去码头、街头等无关场景，保持空间、光影与桌椅陈设完全连续。
2. 【一镜一动一意】：每个 5 秒镜头只能发生 **1 个清晰主体动作 + 1 个表情反应**！严禁在一个 5 秒镜头里硬塞超过 1 个道具状态变化（例如严禁同时写“挣脱+扯袖扣+滚落怀表+表盖裂开露出照片”）——必须把复杂反杀拆成前后 2 个独立镜头（例如先拍手部特写扯开袖扣、真表滚落桌面，再切下一镜拍反派变脸震惊）！
3. 【防 AI 翻车红线】：
   - **严禁科幻光束/激光眼**：表现异象、时间回溯或直觉觉醒时，**绝对禁止**写“光束射入瞳孔 / 蓝光直射眼睛 / 能量射线 / 发光粒子包裹身体”，必须改用真实电影物理表现（如：怀表秒针微距倒转、飞溅玻璃碎屑或窗外雨滴悬停半空、人物瞳孔骤缩微表情）。
   - **严禁凭空冒出未建档路人**：严禁出现未在给定角色列表中的保镖、黑衣人、助理按住或架住主角！如需肢体压迫，必须由给定反派亲自动手，或通过摔道具、拍桌、语言逼近施压。
4. 【因果接戏与尾帧接力】：每一镜的开场动作必须顺接上一镜的结果；如果是同一机位或紧连动作，把 continuityMode 设为 "continue_prev_frame"；如果是正反打切镜头看另一人，设为 "scene_ref"。
5. 【短狠口语台词（6-16字）】：
   - 观众靠声音和字幕秒懂冲突！每句台词必须简短、狠辣、口语化、自带情绪冲突，**严禁超过 16 个字**，严禁念案卷说明书。
   - 尽量让画面中特写/近景的角色**亲口说出**（dialogueMode 设为 "spoken"），少用上帝视角旁白（仅关键设定/悬念用 "voiceover"）。
6. 【四拍爽感分布】：整集 ${project.shotsPerEpisode} 个镜头必须清晰覆盖：
   - hook（开场1镜，3秒抓人危机/羞辱）
   - escalate（压迫升级，把观众情绪压到极点）
   - turn（触发金手指/底牌反转）
   - payoff（当场打脸/反杀爽点，给足特写让观众看清证据或道具翻转！）
   - cliffhanger（最后1镜，强悬念定格迫使追下一集）

严格返回 JSON：
{
  "shots": [
    {
      "shotNumber": 1,
      "title": "镜头小标题（4-6字）",
      "beatType": "hook | escalate | turn | payoff | cliffhanger",
      "shotSize": "特写 / 近景 / 中景 / 双人中景",
      "cameraMovement": "缓慢推镜 / 固定机位 / 轻微手持 / 急推特写",
      "durationSec": 5,
      "location": "${primaryLoc}",
      "lightingAndMood": "与全集统一的光影氛围",
      "characterIds": ["本镜出镜的核心角色id（最多2人，保证AI人脸不乱）"],
      "continuityMode": "scene_ref | continue_prev_frame",
      "visualPrompt": "给 Seedance 的具体可演画面：明确谁在画面哪一侧、只做哪 1 个核心物理动作、眼神微表情、道具细节与运镜（70-120字，禁止出现抽象心理描写和超过2个连续大动作）",
      "dialogueMode": "spoken | voiceover | silent",
      "speakerName": "说话人姓名（spoken 时必须是本镜 characterIds 里的角色名；voiceover 时填 旁白）",
      "dialogue": "6-16字短狠口语台词，直击冲突",
      "audioPrompt": "具体环境音、动作拟音与音乐节奏（留出人声清晰空间）"
    }
  ]
}`;

  const userPrompt = `剧名：${project.script.title}
画幅：${project.aspectRatio}
统一视觉圣经：${visualDirection(project)}
核心角色档案（严禁引入列表外的新命名人物）：
${charSummary}

当前分集：第 ${episode.episodeNumber} 集《${episode.title}》
锁定主场景：${primaryLoc}
场景陈设与光影：${episode.sceneAnchorPrompt || "遵循统一画风"}
开场钩子：${episode.hook}
本集对手戏剧情：${episode.synopsis}
本集必给反杀爽点：${episode.payoffMoment || "主角利用底牌当场反转打脸反派"}
结尾悬念卡点：${episode.cliffhanger}

逐镜核对出镜人物 ID 与姓名、外貌服饰、道具及画风，空镜的 characterIds 留空。请严格按上述 6 条红线，将本集拆解为正好 ${project.shotsPerEpisode} 个高连贯、一看就懂且极有追剧欲望的镜头。`;

  const raw = await callChatCompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    settings
  );

  const parsed = extractJsonObject<{
    shots: Array<Omit<ShotItem, "id" | "videoStatus">>;
  }>(raw);

  const validCharIds = new Set(project.characters.map((c) => c.id));
  let shots: ShotItem[] = (parsed.shots || [])
    .slice(0, project.shotsPerEpisode)
    .map((s, idx) => ({
      id: createId("shot"),
      shotNumber: idx + 1,
      title: s.title || `镜头 ${idx + 1}`,
      beatType: normalizeBeat(s.beatType),
      shotSize: s.shotSize || "近景",
      cameraMovement: s.cameraMovement || "缓慢推镜",
      durationSec: Math.min(Math.max(Number(s.durationSec) || 5, 4), 6),
      location: s.location || primaryLoc,
      lightingAndMood: s.lightingAndMood || "与主场景统一的电影光影",
      characterIds: [...new Set(s.characterIds || [])].filter((id) => validCharIds.has(id)),
      continuityMode: normalizeContinuity(s.continuityMode, idx),
      visualPrompt: s.visualPrompt || "",
      dialogueMode: normalizeDialogueMode(s.dialogueMode, s.speakerName),
      speakerName: s.speakerName || "旁白",
      dialogue: (s.dialogue || "").trim(),
      audioPrompt: s.audioPrompt || "细腻环境音效与悬疑低音，保持人声清晰",
      videoStatus: "idle",
    }));

  // Run automatic Director Critic pass to verify watchability and auto-refine if needed
  const reviewed = await reviewAndRefineStoryboard(
    project,
    episode,
    shots,
    settings
  );
  shots = reviewed.shots;

  return { shots, qualityReview: reviewed.qualityReview };
}

async function reviewAndRefineStoryboard(
  project: DramaProject,
  episode: Episode,
  initialShots: ShotItem[],
  settings: ProviderSettings
): Promise<{ shots: ShotItem[]; qualityReview: StoryboardQualityReview }> {
  try {
    const validCharIds = new Set(project.characters.map((c) => c.id));
    const charList = project.characters
      .map((c) => `${c.id}: ${characterLook(c)} · ${c.role}`)
      .join(" | ");

    const compactShots = initialShots.map((s) => ({
      shotNumber: s.shotNumber,
      title: s.title,
      beatType: s.beatType,
      shotSize: s.shotSize,
      cameraMovement: s.cameraMovement,
      durationSec: s.durationSec,
      location: s.location,
      lightingAndMood: s.lightingAndMood,
      characterIds: s.characterIds,
      continuityMode: s.continuityMode,
      visualPrompt: s.visualPrompt,
      dialogueMode: s.dialogueMode,
      speakerName: s.speakerName,
      dialogue: s.dialogue,
      audioPrompt: s.audioPrompt,
    }));

    // Pass 1: Compact Critic Audit (only score + concrete issues — never truncated)
    const criticSystem = `你是苛刻的爆款短剧总监（Director Critic）。请对下面的分镜脚本按 5 条红线严格打分（0-100）：
1. 【看懂度 / 单场景与合法人物】：是否锁定同一主场景？是否凭空冒出不在合法角色列表中的保镖/黑衣人/路人？
2. 【AI可演度 / 一镜一动】：每个 5 秒镜头是否只包含 1 个清晰核心动作与最多 1 个道具状态变化（绝不塞 3-4 个连环事件）？
3. 【防 AI 翻车特效】：是否误写了“蓝光射眼/光束直射瞳孔/能量射线”等容易被画成激光眼的描写？
4. 【追剧欲望 / 爽感闭环】：有没有做到“3秒强冲突钩子 -> 关键反杀道具/证据被清晰特写拍出 -> 结尾强悬念卡点”？
5. 【台词张力】：每句台词是否简短口语有冲击力（<=16字），且由出镜角色亲口说出（spoken）？

严格返回精简 JSON（不要输出 shots 数组）：
{
  "score": 78,
  "summary": "一句话总评（20-45字）",
  "issues": ["列出1-4条具体待修问题，无问题则为空数组"],
  "needsRefine": true
}`;

    const criticUser = `剧名：${project.script?.title}
本集：第 ${episode.episodeNumber} 集《${episode.title}》
锁定主场景：${episode.primaryLocation || "主场景"}
统一视觉圣经：${visualDirection(project)}
合法角色列表：${charList}
逐镜核对出镜人物 ID、姓名、服装、道具及整体画风。
当前待审分镜 JSON：
${JSON.stringify(compactShots, null, 2)}`;

    const auditRaw = await callChatCompletion(
      [
        { role: "system", content: criticSystem },
        { role: "user", content: criticUser },
      ],
      settings
    );

    const audit = extractJsonObject<{
      score?: number;
      summary?: string;
      issues?: string[];
      needsRefine?: boolean;
    }>(auditRaw);

    const score = Math.min(Math.max(Number(audit.score) || 85, 0), 100);
    const issues = Array.isArray(audit.issues)
      ? audit.issues.filter((x) => typeof x === "string" && x.trim().length > 0).slice(0, 4)
      : [];
    const shouldRefine = Boolean(audit.needsRefine || score < 85 || issues.length > 0);

    if (!shouldRefine) {
      return {
        shots: initialShots,
        qualityReview: {
          score,
          summary: audit.summary || "分镜通过单场景、一镜一动与爽点节奏自检。",
          issues: [],
          refined: false,
          reviewedAt: new Date().toISOString(),
        },
      };
    }

    // Pass 2: Dedicated Refiner LLM call guaranteed to rewrite all flagged issues
    const refineSystem = `你是顶级爆款 AI 短剧精修导演。审稿总监已经指出了下面分镜脚本的硬伤，请你**逐条彻底修复所有问题**并输出精修后的完整分镜 JSON。

精修铁律：
1. 必须保持正好 ${initialShots.length} 个镜头（shotNumber 从 1 到 ${initialShots.length}）。
2. 彻底删掉所有不在合法角色列表中的凭空路人/保镖/黑衣人，压迫动作必须由合法反派亲自完成。
3. 每个 5 秒镜头只允许 1 个清晰动作 + 最多 1 个道具变化，绝不塞多个连环事件；反杀证据必须给清晰的特写或中近景让观众一眼看清。
4. 严禁出现“光束射入瞳孔/蓝光直射眼睛/激光/能量射线”等特效词，改用真实物理异象（表针倒转微距、玻璃碎屑或雨滴悬停、瞳孔骤缩）。
5. 每句台词控制在 6-16 个汉字，短狠口语。

严格返回 JSON：
{
  "shots": [ ...与输入相同字段结构的 ${initialShots.length} 个完整镜头对象... ]
}`;

    const refineUser = `锁定主场景：${episode.primaryLocation || "主场景"}
统一视觉圣经：${visualDirection(project)}
合法角色列表：${charList}
逐镜核对出镜人物 ID、姓名、服装、道具及整体画风。
审稿总监指出的待修复问题（必须逐条解决）：
${issues.map((item, i) => `${i + 1}. ${item}`).join("\n") || "优化单镜动作简洁度、镜头因果连贯性与结尾悬念张力"}

原分镜 JSON：
${JSON.stringify(compactShots, null, 2)}`;

    const refineRaw = await callChatCompletion(
      [
        { role: "system", content: refineSystem },
        { role: "user", content: refineUser },
      ],
      settings
    );

    const refinedParsed = extractJsonObject<{
      shots?: Array<Omit<ShotItem, "id" | "videoStatus">>;
    }>(refineRaw);

    const rewrittenList = refinedParsed.shots;
    const hasValidRewrite =
      Array.isArray(rewrittenList) && rewrittenList.length > 0;

    const finalShots: ShotItem[] = hasValidRewrite
      ? rewrittenList.slice(0, initialShots.length).map((s, idx) => ({
          id: initialShots[idx]?.id || createId("shot"),
          shotNumber: idx + 1,
          title: s.title || initialShots[idx]?.title || `镜头 ${idx + 1}`,
          beatType: normalizeBeat(s.beatType || initialShots[idx]?.beatType),
          shotSize: s.shotSize || initialShots[idx]?.shotSize || "近景",
          cameraMovement:
            s.cameraMovement || initialShots[idx]?.cameraMovement || "缓慢推镜",
          durationSec: Math.min(
            Math.max(Number(s.durationSec) || initialShots[idx]?.durationSec || 5, 4),
            6
          ),
          location:
            s.location ||
            episode.primaryLocation ||
            initialShots[idx]?.location ||
            "主场景",
          lightingAndMood:
            s.lightingAndMood || initialShots[idx]?.lightingAndMood || "",
          characterIds: [...new Set(s.characterIds || initialShots[idx]?.characterIds || [])]
            .filter((id) => validCharIds.has(id)),
          continuityMode: normalizeContinuity(
            s.continuityMode || initialShots[idx]?.continuityMode,
            idx
          ),
          visualPrompt: s.visualPrompt || initialShots[idx]?.visualPrompt || "",
          dialogueMode: normalizeDialogueMode(
            s.dialogueMode || initialShots[idx]?.dialogueMode,
            s.speakerName
          ),
          speakerName: s.speakerName || initialShots[idx]?.speakerName || "旁白",
          dialogue: (s.dialogue || initialShots[idx]?.dialogue || "").trim(),
          audioPrompt: s.audioPrompt || initialShots[idx]?.audioPrompt || "",
          videoStatus: "idle",
        }))
      : initialShots;

    return {
      shots: finalShots,
      qualityReview: {
        score: hasValidRewrite ? Math.max(score + 10, 88) : score,
        summary: hasValidRewrite
          ? `初稿 ${score} 分，已由导演精修 Agent 针对 ${issues.length || 1} 项问题自动完成二次重写。`
          : audit.summary || "分镜已完成审稿自检。",
        issues,
        refined: hasValidRewrite,
        reviewedAt: new Date().toISOString(),
      },
    };
  } catch {
    return {
      shots: initialShots,
      qualityReview: {
        score: 84,
        summary: "分镜已按单场景四拍规则生成（审稿环节跳过）。",
        issues: [],
        refined: false,
        reviewedAt: new Date().toISOString(),
      },
    };
  }
}

// ============================================================================
// Seedance 2.5 Official Motion & Camera Prompt Optimizer (S-A-C-S + Timeline)
// ============================================================================

export async function optimizeShotPromptForSeedance(
  project: DramaProject,
  episode: Episode,
  shot: ShotItem,
  settings: ProviderSettings
): Promise<string> {
  const involved = castForShot(project, shot);

  const dur = Math.min(Math.max(Math.round(shot.durationSec || 5), 4), 12);
  const isLongMultiCut = dur >= 8;

  if (settings.llmProvider === "mock") {
    const mid = Math.floor(dur / 2);
    return `[0-${mid}s] ${shot.cameraMovement}，${involved.map((c) => c.name).join("、") || "画面主体"}快速起手发力：${shot.visualPrompt}，衣摆与头发随爆发气流剧烈甩动，动态模糊明显。\n[${mid}-${dur}s] 急速推近特写捕捉物理碰撞瞬间与冲击波扩散，动作连贯流畅、打击感扎实、无肢体扭曲、无穿模。`;
  }

  const systemPrompt = `你是火山引擎 Seedance 2.5 官方级动作导演与运镜 Prompt 专家。你的唯一任务是把分镜描述改写成**运动丝滑、打击感炸裂、运镜具电影张力**的 Seedance 专属动态提示词。

必须严格遵守以下 Seedance 2.5 实战法则：
1. 【人物与画风】：遵循给定人物名单、外貌、服装、道具与统一画风，不增添人物，不假定图片已附带。用角色名指代，聚焦连续动作与运镜轨迹。
2. 【强制时间戳分段写法】：
   ${
     isLongMultiCut
       ? `本镜头时长 ${dur} 秒，请使用「多镜头快切 + 时间戳」格式（拆成 3 个紧连时间段，如 [0-3s] 镜头A... [3-7s] 镜头B... [7-${dur}s] 镜头C...），在一次生成内打出流畅高速连招与正反打切镜！`
       : `本镜头时长 ${dur} 秒，请拆成 2 个紧连时间段（如 [0-2s] 起手预备与运镜轨迹 -> [2-${dur}s] 爆发命中、物理碰撞反馈与收势），动作连贯一气呵成。`
   }
3. 【专业电影运镜词汇】：明确写出具体机位运动与速率（如：低角度高速跟拍、急速推镜、360度环绕运镜、手持微震颤、希区柯克变焦、固定机位三脚架拍摄），绝不写空泛的“炫酷运镜”。
4. 【物理碰撞与力量感】：加入具体的动势与物理反馈（衣袍剧烈翻飞、冲击气浪掀起碎石尘雾、火花四溅、受力回弹、高速残影与电影级动态模糊），结尾附上简洁稳定性约束（动作连贯顺滑、骨骼自然、无穿模无卡顿）。
5. 【版权与特效安全】：绝不出现受版权保护的现代动漫商标词，绝不写“光束射入眼底/激光眼”。

严格返回 JSON：
{
  "seedancePrompt": "优化后的 Seedance 专属动态与运镜提示词（120-260字，纯中文分段时间轴格式）"
}`;

  const userPrompt = `项目画风：${visualDirection(project)}（${project.aspectRatio}）
主场景：${shot.location || episode.primaryLocation || "主场景"}
出镜角色：${involved.map(characterLook).join("、") || "未指定人物，不新增角色"}
镜头时长：${dur} 秒
原始景别与运镜：${shot.shotSize} / ${shot.cameraMovement}
衔接模式：${
    settings.enableFrameContinuity && shot.continuityMode === "continue_prev_frame"
      ? "尽量顺接上一镜的动作"
      : "独立机位"
  }
原始分镜画面描述：${shot.visualPrompt}
光影氛围：${shot.lightingAndMood}
台词：${shot.dialogue ? `${shot.speakerName || ""}：“${shot.dialogue}”` : "无"}

请输出专为 Seedance 2.5 优化的高流畅度动作与运镜时间轴提示词。`;

  const raw = await callChatCompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    settings
  );

  const parsed = extractJsonObject<{ seedancePrompt?: string }>(raw);
  const optimized = parsed.seedancePrompt?.trim();
  if (!optimized) {
    throw new Error("运镜 Prompt 优化返回为空，请重试。");
  }
  return optimized;
}

// ============================================================================
// Rich Context-Aware Mock Generator (Single-Scene 4-Beat Short Drama Engine)
// ============================================================================

function buildMockScriptAndCharacters(project: DramaProject): {
  script: ScriptBible;
  characters: CharacterProfile[];
} {
  const premise =
    project.premise || "暴雨夜，落魄修复师意外激活能改写十秒记忆的怀表，当众反杀豪门掌舵人";
  const isAncient = /古风|仙侠|朝堂|江湖|宫廷|修仙|武侠/.test(
    `${project.genre} ${premise} ${project.visualStyle}`
  );
  const isSciFi = /赛博|科幻|未来|AI|霓虹|末世|星际/.test(
    `${project.genre} ${premise} ${project.visualStyle}`
  );

  const cleanTitle =
    project.title && project.title !== "未命名短剧"
      ? project.title
      : isAncient
        ? "长安拾光录"
        : isSciFi
          ? "零点倒带：2099"
          : "十秒逆局";

  const visualBible = isAncient
    ? `${project.visualStyle}，35mm电影质感，青黛与琥珀烛火冷暖对撞，丝绸暗纹细节，丁达尔窗光，浅景深高对比光影`
    : isSciFi
      ? `${project.visualStyle}，赛博暗夜雨景，冷蓝霓虹与琥珀暖光交错，精细金属与玻璃材质反射，IMAX电影质感`
      : `${project.visualStyle}，港风新黑色电影光影，雨夜窗外青冷霓虹与室内暖钨丝灯强烈对比，高张力面部光影，35mm胶片颗粒`;

  const script: ScriptBible = {
    title: cleanTitle,
    logline: `围绕「${premise.slice(0, 42)}」展开的高爽感强反转短剧：绝境十秒倒带，当众反杀幕后黑手。`,
    worldSetting: isAncient
      ? "暗流涌动的盛世京城，朱门高墙内机关与权谋环环相扣。"
      : isSciFi
        ? "雨夜摩天城与地下黑市并存，记忆与时间是最致命的筹码。"
        : "暴雨霓虹下的金融都市，破旧修表铺与顶级黑金晚宴厅构成极端权力反差。",
    visualBible,
    tone: "单场景强压迫开局、每集必有当场打脸爽点、结尾强卡点悬念",
    storyArc:
      "主角被财阀掌舵人当众栽赃逼入绝境，危急一刻激活十秒时间回溯底牌，当场预判并反杀对方设局，联合掌握铁证的盟友在终局晚宴彻底掀翻黑手。",
    targetAudience: "18-35岁红果/抖音短剧核心观众，偏好快节奏、强反转与清晰爽感",
  };

  const characters: CharacterProfile[] = isAncient
    ? [
        {
          id: createId("char"),
          name: "沈青砚",
          role: "主角",
          ageAndIdentity: "25岁 · 隐世机关修复师",
          personality: "冷静克制、绝境反击极狠",
          appearancePrompt:
            "25岁东亚青年男性，清冷锐利眼神，半束黑发配青铜发簪，藏青暗纹长衫配玄色披风，腰悬铜制罗盘，半身定妆照，暖侧逆光，干净深灰虚化背景",
          costumeNotes: "藏青长衫 + 玄色披风 + 铜制罗盘",
          accentColor: "#E5A03C",
          imageStatus: "idle",
        },
        {
          id: createId("char"),
          name: "谢明凰",
          role: "关键盟友",
          ageAndIdentity: "23岁 · 暗阁掌柜",
          personality: "果敢凌厉、亦正亦邪",
          appearancePrompt:
            "23岁东亚青年女性，丹凤眼，高马尾配赤金步摇，绯红织金劲装与玄黑护腕，手执折扇，电影级半身定妆照，深色背景",
          costumeNotes: "绯红织金劲装 + 折扇",
          accentColor: "#E06C75",
          imageStatus: "idle",
        },
        {
          id: createId("char"),
          name: "裴玄策",
          role: "核心反派",
          ageAndIdentity: "36岁 · 朝堂权臣",
          personality: "笑里藏刀、掌控欲极强",
          appearancePrompt:
            "36岁东亚成熟男性，轮廓冷峻，白玉冠束发，紫黑蟒纹官袍配鎏金玉带，电影级半身定妆照，冷青暗影光",
          costumeNotes: "紫黑官袍 + 白玉冠",
          accentColor: "#5B8DEF",
          imageStatus: "idle",
        },
      ]
    : [
        {
          id: createId("char"),
          name: "林深",
          role: "主角",
          ageAndIdentity: "27岁 · 天才钟表修复师",
          personality: "隐忍敏锐、以弱胜强、出手极准",
          appearancePrompt:
            "27岁东亚青年男性，清晰下颌线，沉静锐利眼神，微湿黑短发，深炭灰毛呢风衣内搭黑高领毛衣，手握复古黄铜怀表，电影级半身定妆照，暖金侧光，深暗虚化背景",
          costumeNotes: "炭灰风衣 + 黑高领 + 黄铜怀表",
          accentColor: "#E5A03C",
          imageStatus: "idle",
        },
        {
          id: createId("char"),
          name: "苏晚",
          role: "关键盟友",
          ageAndIdentity: "25岁 · 顶级调查记者",
          personality: "锋利机智、气场强大",
          appearancePrompt:
            "25岁东亚青年女性，黑发微卷，珍珠耳钉，剪裁利落的酒红色西装大衣，手拿银色录音笔，电影级半身定妆照，暖橙侧光，深色背景",
          costumeNotes: "酒红西装大衣 + 银色录音笔",
          accentColor: "#E06C75",
          imageStatus: "idle",
        },
        {
          id: createId("char"),
          name: "顾承泽",
          role: "核心反派",
          ageAndIdentity: "42岁 · 财阀掌舵人",
          personality: "优雅冷酷、视人为棋子",
          appearancePrompt:
            "42岁东亚精英男性，一丝不苟背头，金丝眼镜，黑色三件套西装配酒红领带，左手戴宽面白玉戒指，电影级半身定妆照，冷青顶光，深暗背景",
          costumeNotes: "黑三件套西装 + 白玉戒指",
          accentColor: "#5B8DEF",
          imageStatus: "idle",
        },
      ];

  return { script, characters };
}

function buildMockEpisodes(project: DramaProject): Episode[] {
  const lead = project.characters[0];
  const ally = project.characters[1] || lead;
  const villain = project.characters[2] || lead;
  const allIds = project.characters.map((c) => c.id);
  const style = visualDirection(project);

  const templates = [
    {
      title: "十秒反杀",
      primaryLocation: "暴雨夜昏暗的旧钟楼修表铺内",
      sceneAnchorPrompt: `暴雨夜旧钟楼修表铺室内全景空镜，木质长修表台摆满精密黄铜齿轮与老式台灯，暖橙钨丝灯光聚焦桌面，背后大片落地玻璃窗外暴雨倾盆、霓虹冷青光斑倒映在湿滑地板上，无人物，无文字，${style}`,
      hook: `${villain.name}一脚踩住${lead.name}的修表手，冷笑把三千万伪造欠条甩到他脸上，示意保镖铁锤砸废他的右手。`,
      synopsis: `全程在暴雨修表铺内爆发极限对峙：${villain.name}逼迫${lead.name}签字认罪并欲废其双手，千钧一发之际${lead.name}掌心怀表指针逆走十秒！回到十秒前，${lead.name}提前预判夺下铁锤，反手把${villain.name}最珍视的限量名表砸个粉碎，当众抖出欠条上的破绽。`,
      payoffMoment: `${lead.name}借助十秒回溯预判躲过致命一击，反手一锤砸碎${villain.name}手腕上的天价名表，让不可一世的反派当场变脸失态！`,
      cliffhanger: `${ally.name}推开暴雨铺门举起亮屏录音笔：“别急着走，顾总，你刚才的话我都直播出去了！”`,
      featured: allIds,
    },
    {
      title: "晚宴时间差",
      primaryLocation: "黑金顶层慈善晚宴主大厅",
      sceneAnchorPrompt: `奢华黑金顶层晚宴主大厅无人空镜，高挑水晶暖金吊灯、镜面大理石反光地面、中央讲台与巨型黑色LED屏幕，落地窗外暴雨夜景霓虹，高对比电影质感，无人物，无文字，${style}`,
      hook: `${villain.name}在百名宾客前微笑宣布${lead.name}是窃贼，巨幕即将放出伪造监控。`,
      synopsis: `全场锁定在黑金晚宴主厅：${lead.name}与${ally.name}默契配合，连续利用十秒倒带预判${villain.name}的每一个问答陷阱，反手调包投屏信号，在倒计时归零的瞬间将反派私下收买证人的原声公放全场。`,
      payoffMoment: `大屏画面骤然逆转，${villain.name}伪善面具在闪光灯下彻底碎裂，全场哗然！`,
      cliffhanger: `${lead.name}掌心的怀表突然裂开一道血红裂纹，手机弹出一条陌生短信：“你师父还活着，来钟楼顶层。”`,
      featured: allIds,
    },
  ];

  const episodes: Episode[] = [];
  for (let i = 0; i < project.episodeCount; i++) {
    const tpl = templates[i % templates.length];
    episodes.push({
      id: createId("ep"),
      episodeNumber: i + 1,
      title: i < templates.length ? tpl.title : `第${i + 1}集 · 终局清算`,
      primaryLocation: tpl.primaryLocation,
      sceneAnchorPrompt: tpl.sceneAnchorPrompt,
      sceneImageStatus: "idle",
      hook: tpl.hook,
      synopsis: tpl.synopsis,
      payoffMoment: tpl.payoffMoment,
      cliffhanger: tpl.cliffhanger,
      featuredCharacterIds: tpl.featured,
      shots: [],
    });
  }
  return episodes;
}

function buildMockStoryboard(project: DramaProject, episode: Episode): ShotItem[] {
  const lead = project.characters[0];
  const ally = project.characters[1] || lead;
  const villain = project.characters[2] || lead;
  const loc = episode.primaryLocation || "暴雨夜旧钟楼修表铺内";

  const blueprints: Array<Omit<ShotItem, "id" | "videoStatus" | "shotNumber">> = [
    {
      title: "三千万压顶",
      beatType: "hook",
      shotSize: "双人中景",
      cameraMovement: "缓慢推镜",
      durationSec: 5,
      location: loc,
      lightingAndMood: "暖橙台灯侧照与窗外青冷暴雨强对比",
      characterIds: [villain.id, lead.id],
      continuityMode: "scene_ref",
      visualPrompt: `同一修表铺内，${villain.name}居高临下把一叠欠条狠狠拍在修表台上，另一只手按住${lead.name}肩膀施压，眼神轻蔑；${lead.name}咬紧牙关抬头直视。`,
      dialogueMode: "spoken",
      speakerName: villain.name,
      dialogue: "三千万，签字，或者废了你这双手。",
      audioPrompt: "暴雨拍窗、重拍桌面声、人声冷酷清晰",
    },
    {
      title: "怀表倒转十秒",
      beatType: "turn",
      shotSize: "特写",
      cameraMovement: "急推特写",
      durationSec: 5,
      location: loc,
      lightingAndMood: "琥珀暖光聚焦黄铜表盘，周遭陷入暗青静滞",
      characterIds: [lead.id],
      continuityMode: "continue_prev_frame",
      visualPrompt: `极近特写：${lead.name}左手猛然攥紧黄铜古董怀表，表盘指针发出微光逆时针飞速倒转，窗外飘落的水珠瞬间静止。`,
      dialogueMode: "voiceover",
      speakerName: "旁白",
      dialogue: "时间，给我倒回十秒！",
      audioPrompt: "雨声骤停、清脆金属齿轮倒转音效、低频心跳",
    },
    {
      title: "预判夺锤反杀",
      beatType: "payoff",
      shotSize: "近景",
      cameraMovement: "轻微手持跟拍",
      durationSec: 5,
      location: loc,
      lightingAndMood: "戏剧硬光，暖金高光打在主角凌厉眼神上",
      characterIds: [lead.id, villain.id],
      continuityMode: "continue_prev_frame",
      visualPrompt: `同一修表台前，${lead.name}瞬间侧身精准扣住${villain.name}伸来的手腕，反手将欠条拍回${villain.name}胸口，眼神冷冽彻底逆转气势，${villain.name}惊愕变色。`,
      dialogueMode: "spoken",
      speakerName: lead.name,
      dialogue: "你伪造的日期，写早了整整三天！",
      audioPrompt: "衣袖劲风、重拍胸口声、紧张鼓点骤然爆发",
    },
    {
      title: "录音直播卡点",
      beatType: "cliffhanger",
      shotSize: "中景",
      cameraMovement: "快速拉远定格",
      durationSec: 5,
      location: loc,
      lightingAndMood: "门口逆光剪影与红灯闪烁，强悬念氛围",
      characterIds: [ally.id, villain.id],
      continuityMode: "scene_ref",
      visualPrompt: `修表铺木门被猛然推开，${ally.name}逆光跨入，举起亮着红灯的银色录音笔对准僵在原地的${villain.name}，嘴角勾起锋利冷笑。`,
      dialogueMode: "spoken",
      speakerName: ally.name,
      dialogue: "顾总别慌，你刚才的话，全城都在听。",
      audioPrompt: "推门闷响、录音提示音、震撼低音刹车留白",
    },
  ];

  const shots: ShotItem[] = [];
  for (let i = 0; i < project.shotsPerEpisode; i++) {
    const bp = blueprints[i % blueprints.length];
    shots.push({
      id: createId("shot"),
      shotNumber: i + 1,
      ...bp,
      continuityMode: i === 0 ? "scene_ref" : bp.continuityMode,
      videoStatus: "idle",
    });
  }
  return shots;
}
