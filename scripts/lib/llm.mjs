import fs from "node:fs/promises";
import path from "node:path";

export async function loadDotEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, ".env");
  try {
    const content = await fs.readFile(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // No .env file; rely on process.env (e.g. GitHub Actions Secrets)
  }
}

export function getLlmConfig() {
  if (process.env.LLM_DISABLED === "1" || process.env.LLM_DISABLED === "true") {
    return { enabled: false, reason: "已通过 LLM_DISABLED 手动关闭大模型处理" };
  }
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  if (!apiKey) {
    return {
      enabled: false,
      reason: "未配置 LLM_API_KEY（当前展示原文标题与摘要；配置后将自动生成中文翻译、核心观点与每日简报）",
    };
  }

  const provider = (process.env.LLM_PROVIDER || "openai-compatible").trim().toLowerCase();
  const model =
    (process.env.LLM_MODEL || "").trim() ||
    (provider === "gemini" ? "gemini-2.5-flash" : "deepseek-chat");
  const baseUrl = (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, "");
  const maxItemsPerRun = Math.max(1, parseInt(process.env.LLM_MAX_ITEMS_PER_RUN || "25", 10) || 25);

  return {
    enabled: true,
    provider,
    model,
    baseUrl,
    apiKey,
    maxItemsPerRun,
  };
}

function extractJsonBlock(text = "") {
  const trimmed = String(text).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("大模型返回内容不是有效 JSON");
  }
}

async function callLlmJson(config, systemPrompt, userPrompt) {
  if (config.provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.model
    )}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 240)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return extractJsonBlock(text);
  }

  // Default: OpenAI-compatible Chat Completions (DeepSeek / OpenAI / OpenRouter / Bailian / etc.)
  const url = `${config.baseUrl}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  return extractJsonBlock(text);
}

const ITEM_SYSTEM_PROMPT = `你是一位专注「AI 前沿趋势、AI 哲学思辨（智能与意识本质、人类意义、技术哲学）、AI 对经济社会与职业/地缘能源的影响」的高级研究编辑。
请严格审查并处理输入的每条内容，返回 JSON 对象。

严格相关性规则（宁缺毋滥）：
- 只有当文章/视频的核心主题直接围绕 AI、大模型、智能与意识本质、算力芯片、自动化、技术哲学或 AI 对经济社会/职业/商业/地缘的影响时，isRelevant 才为 true。
- 如果只是泛泛的传统政治、历史掌故、文学书评、普通医学/物理/生物科普、或与 AI/智能无直接关联的内容，isRelevant 必须为 false！

字段要求：
1. isRelevant：boolean（是否严格契合用户关注的 AI 主题）。
2. titleZh：自然准确的中文标题（若原文已是中文，保留或微调得更清晰）。
3. summaryZh：1-2 句极度凝练的中文核心摘要（45-80字），一针见血点出核心结论或思辨价值，严禁废话套话。
4. relevance：0-100 的整数，评估与用户关注主题的契合度（不相关给 0-40，高度相关给 75-100）。
5. depth：0-100 的整数，评估思想深度、原创性与洞察含金量。
6. heat：0-100 的整数，评估话题热度、时效关注度与行业讨论影响力。
7. domain：从 ["前沿趋势", "哲学思辨", "经济社会"] 中选择最贴切的一个领域标签。

返回格式：
{
  "items": [
    {
      "id": "条目id",
      "isRelevant": true,
      "titleZh": "...",
      "summaryZh": "...",
      "domain": "前沿趋势",
      "relevance": 88,
      "depth": 85,
      "heat": 82
    }
  ]
}`;

export async function enrichItemsWithLlm(items, config, { batchSize = 5 } = {}) {
  const enrichedMap = new Map();
  const errors = [];

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const payload = batch.map((it) => ({
      id: it.id,
      source: it.sourceName,
      section: it.section,
      lang: it.lang,
      title: it.title,
      content: (it._llmContext || it.excerpt || "").slice(0, 1200),
    }));

    try {
      const result = await callLlmJson(
        config,
        ITEM_SYSTEM_PROMPT,
        `请严格筛选并评分以下 ${payload.length} 条内容：\n${JSON.stringify(payload, null, 2)}`
      );
      const list = Array.isArray(result?.items) ? result.items : [];
      for (const entry of list) {
        if (!entry?.id) continue;
        const clamp100 = (v, fb = 70) => Math.min(100, Math.max(0, Math.round(Number(v) || fb)));
        const relevance = clamp100(entry.relevance, entry.isRelevant === false ? 25 : 75);
        const validDomains = new Set(["前沿趋势", "哲学思辨", "经济社会"]);
        const domain = validDomains.has(entry.domain) ? entry.domain : "";
        enrichedMap.set(entry.id, {
          isRelevant: entry.isRelevant !== false && relevance >= 55,
          titleZh: String(entry.titleZh || "").trim(),
          summaryZh: String(entry.summaryZh || "").trim(),
          domain,
          relevance,
          depth: clamp100(entry.depth, 75),
          heat: clamp100(entry.heat, 72),
          model: config.model,
          processedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      errors.push(`批次 ${Math.floor(i / batchSize) + 1} 失败: ${err?.message || err}`);
    }
  }

  return { enrichedMap, errors };
}

const DIGEST_SYSTEM_PROMPT = `你是一位《经济学人》与《MIT 科技评论》水准的 AI 思想与趋势专栏主编。
请根据近期精选的 AI 领域高质量文章/播客列表，撰写一份高密度、有洞见的中文《每日思想与趋势简报》，严格返回 JSON。
要求：
1. headline：一句凝练有力的今日主题标题（16-30字）。
2. overview：160-260 字的全局脉络综述，将分散在技术趋势、哲学思辨、经济社会中的最新信号串联起来，提炼真正的底层变化，避免流水账。
3. highlights：3-5 条最值得精读的焦点，每条包含：
   - itemId：对应的文章 id（必须来自输入列表）
   - theme：简短主题标签（4-8字）
   - insight：1-2 句犀利解读，说明“为什么值得看”（50-90字）
4. reflectionQuestion：1 个由近期内容引发的深度哲学或社会思考题（30-70字），启发读者独立思考。

返回格式：
{
  "headline": "...",
  "overview": "...",
  "highlights": [
    { "itemId": "...", "theme": "...", "insight": "..." }
  ],
  "reflectionQuestion": "..."
}`;

export async function generateDailyDigest(recentItems, config, dateStr) {
  const candidates = recentItems.slice(0, 18).map((it) => ({
    id: it.id,
    source: it.sourceName,
    category: it.category,
    publishedAt: it.publishedAt,
    title: it.ai?.titleZh || it.title,
    summary: it.ai?.summaryZh || it.excerpt,
  }));

  if (candidates.length === 0) return null;

  const result = await callLlmJson(
    config,
    DIGEST_SYSTEM_PROMPT,
    `日期：${dateStr}\n以下是最新精选条目：\n${JSON.stringify(candidates, null, 2)}`
  );

  return {
    date: dateStr,
    generatedByAi: true,
    model: config.model,
    headline: String(result?.headline || `${dateStr} AI 前沿与思辨简报`).trim(),
    overview: String(result?.overview || "").trim(),
    highlights: Array.isArray(result?.highlights)
      ? result.highlights
          .filter((h) => h && h.insight)
          .slice(0, 5)
          .map((h) => ({
            itemId: String(h.itemId || ""),
            theme: String(h.theme || "焦点观察").trim(),
            insight: String(h.insight || "").trim(),
          }))
      : [],
    reflectionQuestion: String(result?.reflectionQuestion || "").trim(),
  };
}
