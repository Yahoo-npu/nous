import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchAllFeeds } from "./lib/rss.mjs";
import { loadDotEnv, getLlmConfig, enrichItemsWithLlm } from "./lib/llm.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT_DIR, "config", "sources.json");
const DATA_DIR = path.join(ROOT_DIR, "site", "data");
const ARCHIVE_DIR = path.join(DATA_DIR, "archive");
const LATEST_PATH = path.join(DATA_DIR, "latest.json");
const META_PATH = path.join(DATA_DIR, "meta.json");

// Strict topic filter for generalist publications (Aeon, Quanta, Noema, ACX, Noahpinion, etc.)
const AI_TOPIC_PATTERNS = [
  /\b(?:ai|a\.i\.|agi|asi|llm|llms|gpt|gpt-\d|chatgpt|claude|gemini|deepseek|openai|anthropic|deepmind|nvidia|gpu|gpus|tpu|transformer|transformers)\b/i,
  /\b(?:artificial intelligence|machine learning|deep learning|neural net|neural network|foundation model|language model|reasoning model|ai agent|ai agents|agentic|superintelligence|alignment|mechanistic interpretability)\b/i,
  /\b(?:compute|data center|data centers|datacenter|semiconductor|semiconductors|tsmc|chip war|chips|robotics|humanoid|automation|autonomous)\b/i,
  /\b(?:consciousness|sentience|cognition|cognitive|artificial mind|machine mind|philosophy of mind|turing test|technological singularity|post-labor|universal basic income)\b/i,
  /(人工智能|大模型|生成式|具身智能|超级智能|智能体|算力|芯片|半导体|英伟达|数据中心|深度学习|神经网络|机器意识|认知科学|技术哲学|自动化|机器人|通用人工智能)/,
];

function matchesAiTopic(item) {
  const titleText = `${item.title || ""} ${item.ai?.titleZh || ""}`;
  const bodyText = `${item.excerpt || ""} ${(item._llmContext || "").slice(0, 900)}`;

  // Title hit is a strong signal
  if (AI_TOPIC_PATTERNS.some((re) => re.test(titleText))) return true;

  // For body-only matches, require at least 2 distinct pattern hits to avoid incidental mentions
  let hits = 0;
  for (const re of AI_TOPIC_PATTERNS) {
    if (re.test(bodyText)) hits++;
    if (hits >= 2) return true;
  }
  return false;
}

function computeEngagementScore(metrics) {
  if (!metrics) return null;
  const parts = [];
  if (typeof metrics.views === "number" && metrics.views > 0) {
    // Log scale: 1k -> ~55, 10k -> ~70, 100k -> ~85, 500k+ -> ~96
    const vScore = Math.min(100, Math.max(35, 25 + Math.log10(metrics.views) * 15));
    parts.push(vScore);
  }
  if (typeof metrics.likes === "number" && metrics.likes > 0) {
    const lScore = Math.min(100, Math.max(40, 35 + Math.log10(metrics.likes + 1) * 16));
    parts.push(lScore);
  }
  if (typeof metrics.comments === "number" && metrics.comments > 0) {
    const cScore = Math.min(100, Math.max(45, 45 + Math.log10(metrics.comments + 1) * 18));
    parts.push(cScore);
  }
  if (parts.length === 0) return null;
  return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
}

function computeFreshnessScore(publishedAt) {
  const ageDays = Math.max(0, (Date.now() - Date.parse(publishedAt)) / (24 * 3600 * 1000));
  if (Number.isNaN(ageDays)) return 60;
  // Gentle decay: 0d -> 100, 3d -> 91, 7d -> 80, 14d -> 65, 30d -> 45
  return Math.round(Math.max(35, 100 * Math.exp(-ageDays / 32)));
}

function computeCompositeScore(item, source) {
  const authority = source?.authority || 85;
  const engagement = computeEngagementScore(item.metrics);
  const freshness = computeFreshnessScore(item.publishedAt);
  const depth = item.ai?.depth ?? Math.round(authority * 0.92);
  const heat = item.ai?.heat ?? Math.round(freshness * 0.5 + authority * 0.45);
  const relevance = item.ai?.relevance ?? 82;

  let rawScore;
  if (engagement !== null) {
    rawScore =
      engagement * 0.35 +
      authority * 0.25 +
      depth * 0.15 +
      heat * 0.10 +
      freshness * 0.15;
  } else {
    rawScore =
      authority * 0.45 +
      depth * 0.20 +
      heat * 0.15 +
      freshness * 0.20;
  }

  // Slight boost/penalty based on topic relevance
  const relevanceFactor = relevance >= 80 ? 1.0 : relevance >= 65 ? 0.94 : 0.85;
  const finalScore = Math.min(100, Math.max(1, Math.round(rawScore * relevanceFactor)));

  return {
    score: finalScore,
    scoreBreakdown: {
      engagement,
      authority,
      depth,
      heat,
      freshness,
      relevance,
    },
  };
}

function getBeijingDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function main() {
  await loadDotEnv(ROOT_DIR);

  const config = await readJsonSafe(CONFIG_PATH);
  if (!config?.sources?.length) {
    throw new Error("未找到有效的 config/sources.json");
  }

  const sourceById = new Map(config.sources.map((s) => [s.id, s]));
  const previousLatest = await readJsonSafe(LATEST_PATH, { items: [] });
  const prevById = new Map((previousLatest?.items || []).map((it) => [it.id, it]));

  console.log(`📡 开始抓取 ${config.sources.length} 个精选信源...`);
  const feedResults = await fetchAllFeeds(config.sources, { concurrency: 3 });

  const sourceHealth = [];
  const freshItems = [];
  let preFilteredOut = 0;

  for (const res of feedResults) {
    const src = sourceById.get(res.sourceId);
    let keptItems = res.items;

    if (res.ok && src?.strictFilter) {
      keptItems = res.items.filter((it) => matchesAiTopic(it));
      preFilteredOut += res.items.length - keptItems.length;
    }

    sourceHealth.push({
      id: res.sourceId,
      name: src?.name || res.sourceId,
      section: src?.section || "article",
      siteUrl: src?.siteUrl || "",
      feedUrl: src?.feedUrl || "",
      description: src?.description || "",
      lang: src?.lang || "en",
      authority: src?.authority || 85,
      ok: res.ok,
      count: keptItems.length,
      rawCount: res.count,
      durationMs: res.durationMs,
      error: res.error,
    });

    if (res.ok) {
      const note = src?.strictFilter ? ` (初筛保留 ${keptItems.length}/${res.count})` : ` (${keptItems.length} 条)`;
      console.log(`  ✓ ${src.name}${note}, ${res.durationMs}ms`);
      freshItems.push(...keptItems);
    } else {
      console.warn(`  ✗ ${src.name} 失败: ${res.error}`);
    }
  }

  // Merge fresh items with existing active-source items (up to 45 days)
  const mergedMap = new Map();
  const cutoffMs = Date.now() - 45 * 24 * 3600 * 1000;

  for (const prev of previousLatest?.items || []) {
    const src = sourceById.get(prev.sourceId);
    if (!src || Date.parse(prev.publishedAt) < cutoffMs) continue;
    if (src.strictFilter && !matchesAiTopic(prev)) continue;
    mergedMap.set(prev.id, {
      ...prev,
      section: src.section,
      domain: prev.ai?.domain || src.domain || "前沿趋势",
    });
  }

  for (const item of freshItems) {
    const existing = prevById.get(item.id);
    // Keep cached AI only if it already has the new v2 scoring fields (depth/heat/isRelevant)
    const reusableAi =
      existing?.ai && typeof existing.ai.isRelevant === "boolean" && typeof existing.ai.depth === "number"
        ? existing.ai
        : null;

    mergedMap.set(item.id, {
      ...item,
      ai: reusableAi,
    });
  }

  let mergedItems = [...mergedMap.values()].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  // Layer 2: LLM relevance gate, concise translation, and depth/heat scoring
  const llmConfig = getLlmConfig();
  const dateStr = getBeijingDateString();
  const llmStatus = {
    enabled: llmConfig.enabled,
    provider: llmConfig.provider || null,
    model: llmConfig.model || null,
    newlyProcessed: 0,
    filteredByLlm: 0,
    preFilteredOut,
    errors: [],
    note: llmConfig.reason || "大模型相关性筛选、中文摘要与综合评分已启用",
  };

  if (llmConfig.enabled) {
    const needAi = mergedItems
      .filter((it) => !it.ai)
      .slice(0, llmConfig.maxItemsPerRun);

    if (needAi.length > 0) {
      console.log(`🤖 调用 ${llmConfig.model} 审查、翻译并评分 ${needAi.length} 条新增内容...`);
      const { enrichedMap, errors } = await enrichItemsWithLlm(needAi, llmConfig, {
        batchSize: 5,
      });
      llmStatus.newlyProcessed = enrichedMap.size;
      llmStatus.errors.push(...errors);

      mergedItems = mergedItems.map((it) =>
        enrichedMap.has(it.id) ? { ...it, ai: enrichedMap.get(it.id) } : it
      );
      console.log(`  ✓ 完成 ${enrichedMap.size}/${needAi.length} 条审查与评分`);
    } else {
      console.log("🤖 所有条目均已有最新 AI 评分缓存，跳过重复调用。");
    }
  } else {
    console.log(`ℹ️  ${llmConfig.reason}`);
  }

  // Filter out items rejected by LLM relevance gate
  const beforeLlmFilter = mergedItems.length;
  mergedItems = mergedItems.filter((it) => {
    if (it.ai && it.ai.isRelevant === false) return false;
    return true;
  });
  llmStatus.filteredByLlm = beforeLlmFilter - mergedItems.length;

  // Compute composite score & sort descending by score
  const scoredItems = mergedItems
    .map(({ _llmContext, ...rest }) => {
      const src = sourceById.get(rest.sourceId);
      const { score, scoreBreakdown } = computeCompositeScore(rest, src);
      return {
        ...rest,
        domain: rest.ai?.domain || src?.domain || rest.domain || "前沿趋势",
        score,
        scoreBreakdown,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    })
    .slice(0, 180);

  // Recalculate per-source final kept counts
  const finalCounts = new Map();
  for (const it of scoredItems) {
    finalCounts.set(it.sourceId, (finalCounts.get(it.sourceId) || 0) + 1);
  }
  for (const s of sourceHealth) {
    s.count = finalCounts.get(s.id) || 0;
  }

  const outputPayload = {
    date: dateStr,
    updatedAt: new Date().toISOString(),
    sections: config.sections,
    llmStatus,
    stats: {
      totalItems: scoredItems.length,
      totalSources: config.sources.length,
      healthySources: sourceHealth.filter((s) => s.ok).length,
      aiCoveredItems: scoredItems.filter((it) => Boolean(it.ai)).length,
      filteredOutTotal: preFilteredOut + llmStatus.filteredByLlm,
    },
    sources: sourceHealth,
    items: scoredItems,
  };

  await fs.mkdir(ARCHIVE_DIR, { recursive: true });
  await fs.writeFile(LATEST_PATH, JSON.stringify(outputPayload, null, 2), "utf8");
  await fs.writeFile(
    path.join(ARCHIVE_DIR, `${dateStr}.json`),
    JSON.stringify(outputPayload, null, 2),
    "utf8"
  );

  const archiveFiles = (await fs.readdir(ARCHIVE_DIR))
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.replace(/\.json$/, ""))
    .sort()
    .reverse()
    .slice(0, 60);

  await fs.writeFile(
    META_PATH,
    JSON.stringify(
      {
        latestDate: dateStr,
        updatedAt: outputPayload.updatedAt,
        archiveDates: archiveFiles,
      },
      null,
      2
    ),
    "utf8"
  );

  console.log(
    `\n✅ 更新完成！共保留 ${outputPayload.stats.totalItems} 条高相关内容（过滤掉 ${outputPayload.stats.filteredOutTotal} 条无关内容），已按综合评分从高到低排序。`
  );
}

main().catch((err) => {
  console.error("❌ 更新脚本执行失败:", err);
  process.exit(1);
});
