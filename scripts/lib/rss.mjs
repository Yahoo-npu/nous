import crypto from "node:crypto";

const HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeEntities(input = "") {
  return String(input)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return "";
      }
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITIES[name] ?? full);
}

export function stripHtml(raw = "") {
  const withoutCdata = String(raw).replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1");
  const withoutScripts = withoutCdata
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const text = withoutScripts
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function unwrapCdata(str = "") {
  const trimmed = String(str).trim();
  const match = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return match ? match[1] : trimmed;
}

function extractTag(block, tagNames) {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const m = block.match(regex);
    if (m && m[1] != null) {
      return unwrapCdata(m[1]).trim();
    }
  }
  return "";
}

function extractAtomLink(block) {
  const linkTags = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)];
  let fallback = "";
  for (const [, attrs] of linkTags) {
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const href = decodeEntities(hrefMatch[1].trim());
    const relMatch = attrs.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const rel = relMatch ? relMatch[1].toLowerCase() : "alternate";
    if (rel === "alternate" || !relMatch) return href;
    if (!fallback) fallback = href;
  }
  return fallback;
}

function normalizeUrl(url = "") {
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"].forEach((k) =>
      parsed.searchParams.delete(k)
    );
    return parsed.toString();
  } catch {
    return url.trim();
  }
}

export function makeItemId(sourceId, link, guid, title) {
  const key = `${sourceId}::${normalizeUrl(link) || guid || title}`;
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function parseDate(raw) {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString();
  }
  return null;
}

function truncateExcerpt(text, maxLen = 140) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen).replace(/\s+\S*$/, "") + "…";
}

function isUsableImageUrl(url = "") {
  const u = String(url).trim();
  if (!/^https?:\/\//i.test(u)) return false;
  if (
    /(pixel|tracker|beacon|1x1|spacer|gravatar|emoji|smiley|doubleclick|feedburner|favicon|avatar|icon|logo|badge|button|subscribe|apple-touch|twitter-card-default)/i.test(
      u
    )
  ) {
    return false;
  }
  if (/\.svg(\?|$)/i.test(u)) return false;
  return true;
}

function extractAttr(tagStr, attrName) {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']+)["']`, "i");
  const m = tagStr.match(regex);
  return m ? decodeEntities(m[1].trim()) : "";
}

function isTinyImgTag(imgTag) {
  const w = parseInt(extractAttr(imgTag, "width"), 10);
  const h = parseInt(extractAttr(imgTag, "height"), 10);
  if ((w && w < 180) || (h && h < 120)) return true;
  return false;
}

function extractItemImage(block, rawBody, ytVideoId) {
  if (ytVideoId) {
    return `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;
  }

  // 1) Item-level media:thumbnail / media:content / enclosure / itunes:image
  const mediaTags = [
    ...block.matchAll(/<(?:media:thumbnail|media:content|enclosure|itunes:image)\b[^>]*>/gi),
  ];
  for (const [tag] of mediaTags) {
    const isEnclosure = /^<enclosure/i.test(tag);
    const type = extractAttr(tag, "type");
    const medium = extractAttr(tag, "medium");
    if (isEnclosure && type && !type.toLowerCase().startsWith("image/")) continue;
    if (
      /^<media:content/i.test(tag) &&
      medium &&
      medium.toLowerCase() !== "image" &&
      !type.toLowerCase().startsWith("image/")
    ) {
      continue;
    }
    const candidate = extractAttr(tag, "url") || extractAttr(tag, "href");
    if (isUsableImageUrl(candidate)) return candidate;
  }

  // 2) First usable, non-tiny <img src="..."> inside the article body
  const decodedBody = decodeEntities(unwrapCdata(rawBody || ""));
  const imgTags = [...decodedBody.matchAll(/<img\b[^>]*>/gi)];
  for (const [imgTag] of imgTags) {
    if (isTinyImgTag(imgTag)) continue;
    const src = extractAttr(imgTag, "src") || extractAttr(imgTag, "data-src");
    if (isUsableImageUrl(src)) return src;
  }

  // No weird fallback image: frontend will render a clean typographic title cover
  return "";
}

function extractEngagementMetrics(block) {
  let views = null;
  let likes = null;
  let comments = null;

  const statsTag = block.match(/<media:statistics\b[^>]*>/i);
  if (statsTag) {
    const v = parseInt(extractAttr(statsTag[0], "views"), 10);
    if (!Number.isNaN(v) && v >= 0) views = v;
  }

  const ratingTag = block.match(/<media:starRating\b[^>]*>/i);
  if (ratingTag) {
    const c = parseInt(extractAttr(ratingTag[0], "count"), 10);
    if (!Number.isNaN(c) && c >= 0) likes = c;
  }

  const commentStr = extractTag(block, ["slash:comments", "thr:total"]);
  if (commentStr) {
    const c = parseInt(commentStr, 10);
    if (!Number.isNaN(c) && c >= 0) comments = c;
  }

  return { views, likes, comments };
}

export function parseFeedXml(xml, source) {
  const items = [];
  const isAtom = /<feed\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2005\/Atom["']/i.test(xml) || /<entry\b/i.test(xml);

  const blocks = isAtom
    ? [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((m) => m[1])
    : [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);

  for (const block of blocks) {
    const rawTitle = extractTag(block, ["title"]);
    const title = stripHtml(rawTitle);
    if (!title) continue;

    let link = isAtom
      ? extractAtomLink(block) || extractTag(block, ["link"])
      : extractTag(block, ["link"]) || extractAtomLink(block);
    link = normalizeUrl(decodeEntities(link));

    const guid = stripHtml(extractTag(block, ["id", "guid"]));
    const ytVideoId = extractTag(block, ["yt:videoId"]);
    if (!link && ytVideoId) {
      link = `https://www.youtube.com/watch?v=${ytVideoId}`;
    }

    const publishedRaw = extractTag(block, [
      "pubDate",
      "published",
      "updated",
      "dc:date",
      "a10:updated",
    ]);
    const publishedAt = parseDate(publishedRaw) || new Date().toISOString();

    const author =
      stripHtml(extractTag(block, ["dc:creator", "author", "itunes:author"]))
        .replace(/\s+/g, " ")
        .trim() || source.author;

    const rawBody =
      extractTag(block, [
        "content:encoded",
        "content",
        "media:description",
        "itunes:summary",
        "description",
        "summary",
      ]) || "";

    const plainBody = stripHtml(rawBody);
    const excerpt = truncateExcerpt(plainBody, 140);
    const fullTextForLlm = plainBody.slice(0, 2200);
    const image = extractItemImage(block, rawBody, ytVideoId);
    const metrics = extractEngagementMetrics(block);

    const id = makeItemId(source.id, link, guid, title);

    items.push({
      id,
      sourceId: source.id,
      sourceName: source.name,
      author,
      section: source.section || "article",
      domain: source.domain || "前沿趋势",
      lang: source.lang,
      title,
      link: link || source.siteUrl,
      image,
      metrics,
      publishedAt,
      excerpt,
      _llmContext: fullTextForLlm,
    });
  }

  return items
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, source.maxItems || 10);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchFeed(source, { timeoutMs = 15000, maxRetries = 2 } = {}) {
  const startedAt = Date.now();
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        await sleep(1800 * attempt + Math.floor(Math.random() * 600));
      }

      const res = await fetch(source.feedUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; NousReader/1.0; +https://github.com/yahoo-npu/nous)",
          Accept:
            "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} ${res.statusText}`);
        const retryable = res.status === 429 || res.status === 403 || res.status >= 500;
        if (retryable && attempt < maxRetries) {
          lastErr = err;
          continue;
        }
        throw err;
      }

      const xml = await res.text();
      const items = parseFeedXml(xml, source);
      return {
        sourceId: source.id,
        ok: true,
        count: items.length,
        durationMs: Date.now() - startedAt,
        items,
        error: null,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) continue;
    }
  }

  return {
    sourceId: source.id,
    ok: false,
    count: 0,
    durationMs: Date.now() - startedAt,
    items: [],
    error: lastErr?.message || String(lastErr),
  };
}

export async function fetchAllFeeds(sources, { concurrency = 3 } = {}) {
  const results = new Array(sources.length);
  let cursor = 0;

  async function worker() {
    while (cursor < sources.length) {
      const idx = cursor++;
      results[idx] = await fetchFeed(sources[idx]);
      if (cursor < sources.length) {
        await sleep(220 + Math.floor(Math.random() * 250));
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, sources.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
