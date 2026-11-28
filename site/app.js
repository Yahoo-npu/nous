const STORAGE_KEYS = {
  theme: "sh_theme_v1",
};

const DEFAULT_SECTIONS = [
  { id: "article", name: "文章" },
  { id: "video", name: "视频" },
  { id: "blog", name: "博客" },
];

const state = {
  meta: null,
  data: null,
  activeDate: "latest",
  activeSection: "all",
  activeRegion: "all", // all | zh | intl
  activeSource: "all",
  timeDays: "all",
  search: "",
};

const el = {
  archiveSelect: document.getElementById("archiveSelect"),
  sourcesBtn: document.getElementById("sourcesBtn"),
  sourceHealthBadge: document.getElementById("sourceHealthBadge"),
  themeToggle: document.getElementById("themeToggle"),
  themeIcon: document.getElementById("themeIcon"),
  updatedAtText: document.getElementById("updatedAtText"),
  statsSummaryText: document.getElementById("statsSummaryText"),
  aiModeBadge: document.getElementById("aiModeBadge"),
  categoryTabs: document.getElementById("categoryTabs"),
  regionTabs: document.getElementById("regionTabs"),
  searchInput: document.getElementById("searchInput"),
  sourceFilter: document.getElementById("sourceFilter"),
  timeFilter: document.getElementById("timeFilter"),
  resultCountText: document.getElementById("resultCountText"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  feedGrid: document.getElementById("feedGrid"),
  emptyState: document.getElementById("emptyState"),
  sourcesModal: document.getElementById("sourcesModal"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  sourcesList: document.getElementById("sourcesList"),
  backToTopBtn: document.getElementById("backToTopBtn"),
  readingProgress: document.getElementById("readingProgress"),
};

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTimeCN(iso) {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "--";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ts));
}

function formatRelativeDate(iso) {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffHr = Math.floor((Date.now() - ts) / 3600000);
  if (diffHr < 1) return "刚刚";
  if (diffHr < 24) return `${diffHr}h前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 10) return `${diffDay}天前`;
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatViews(views) {
  if (typeof views !== "number" || views <= 0) return "";
  if (views >= 10000) return `${(views / 10000).toFixed(1)}万浏览`;
  if (views >= 1000) return `${(views / 1000).toFixed(1)}k浏览`;
  return `${views}浏览`;
}

function getDomainClass(domain = "") {
  if (domain.includes("哲学")) return "domain-philosophy";
  if (domain.includes("经济")) return "domain-economy";
  return "domain-trends";
}

const SUBSTACK_SOURCE_IDS = new Set([
  "epoch-ai",
  "semianalysis",
  "import-ai",
  "the-zvi",
  "one-useful-thing",
  "exponential-view",
  "noahpinion",
  "chinatalk",
  "astral-codex-ten",
  "gary-marcus",
  "interconnects",
  "derek-thompson",
]);

const MAGAZINE_SOURCE_LABELS = {
  "noema-magazine": "Noema",
  "the-new-atlantis": "New Atlantis",
  "asterisk-mag": "Asterisk",
  "mit-tr-ai": "MIT TR",
  aeon: "Aeon",
  "quanta-magazine": "Quanta",
};

const PLATFORM_ICONS = {
  youtube: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg>`,
  substack: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.5 5.5H1.5V8h21V5.5zm0 4.5H1.5v12.5l10.5-5.7 10.5 5.7V10zm0-8.5H1.5V4h21V1.5z"/></svg>`,
  magazine: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  wechat: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.7 4C4.5 4 1 6.9 1 10.5c0 2 1.1 3.8 2.8 5l-.7 2.2 2.4-1.2c1 .3 2.1.5 3.2.5h.6c-.2-.7-.3-1.4-.3-2.1 0-3.5 3.2-6.3 7.2-6.3h.5C15.9 5.9 12.6 4 8.7 4zm-2.5 5.1a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2zm5 0a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2zM16.2 9.8c-3.5 0-6.3 2.4-6.3 5.3s2.8 5.3 6.3 5.3c.9 0 1.8-.2 2.6-.5l2 .9-.5-1.8c1.4-1 2.2-2.4 2.2-3.9 0-2.9-2.8-5.3-6.3-5.3zm-2 4.3a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8zm4 0a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8z"/></svg>`,
  zhihu: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.1 14.3H8.7l-.5 1.8H6.5l1.2-3.9H6.2v-1.4h1.9l.5-2.1H6.6V9.3h2.3l.4-1.8h1.6l-.4 1.8h1.5v1.4h-1.8l-.5 2.1h1.9v1.4H9.4l-.4 1.2 1.9.9zm6.6 1.5h-4.6V7.7h4.6v10.1zm-1.6-8.6h-1.4v7.1h1.4V9.2z"/></svg>`,
  xiaohongshu: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="4"/><path d="M7 9.5h2.2v5H7v-5zm3.8 0H13v5h-2.2v-5zm3.8 0h2.4v5h-2.4v-5z" fill="#fff"/></svg>`,
  bilibili: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 5.5l1.4-1.4a.8.8 0 1 0-1.1-1.1l-2.2 2.2H8.1L5.9 3a.8.8 0 1 0-1.1 1.1l1.4 1.4A3.5 3.5 0 0 0 3 9v8.5A3.5 3.5 0 0 0 6.5 21h11a3.5 3.5 0 0 0 3.5-3.5V9a3.5 3.5 0 0 0-3.2-3.5zM8.5 14a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6zm7 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6z"/></svg>`,
  web: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
};

function getPlatformMeta(item) {
  const link = (item.link || "").toLowerCase();
  if (link.includes("mp.weixin.qq.com")) {
    return { cls: "platform-wechat", label: "公众号", icon: PLATFORM_ICONS.wechat };
  }
  if (link.includes("zhihu.com")) {
    return { cls: "platform-zhihu", label: "知乎", icon: PLATFORM_ICONS.zhihu };
  }
  if (link.includes("xiaohongshu.com") || link.includes("xhslink.com")) {
    return { cls: "platform-xiaohongshu", label: "小红书", icon: PLATFORM_ICONS.xiaohongshu };
  }
  if (link.includes("bilibili.com") || link.includes("b23.tv")) {
    return { cls: "platform-bilibili", label: "B站", icon: PLATFORM_ICONS.bilibili };
  }
  if (link.includes("youtube.com") || link.includes("youtu.be") || item.section === "video") {
    return { cls: "platform-youtube", label: "YouTube", icon: PLATFORM_ICONS.youtube };
  }
  if (MAGAZINE_SOURCE_LABELS[item.sourceId]) {
    return {
      cls: "platform-magazine",
      label: MAGAZINE_SOURCE_LABELS[item.sourceId],
      icon: PLATFORM_ICONS.magazine,
    };
  }
  if (link.includes("substack.com") || SUBSTACK_SOURCE_IDS.has(item.sourceId)) {
    return { cls: "platform-substack", label: "Substack", icon: PLATFORM_ICONS.substack };
  }
  return {
    cls: "platform-web",
    label: item.sourceName || "Web",
    icon: PLATFORM_ICONS.web,
  };
}

function isZhItem(it) {
  return (it.lang || "").toLowerCase() === "zh";
}

function buildTypoCoverHtml(title, indexNum = 1) {
  const idxText = String(indexNum).padStart(2, "0");
  return `<div class="card-typo-cover">
    <span class="card-typo-index" aria-hidden="true">${idxText}</span>
    <span class="card-typo-rule" aria-hidden="true"></span>
    <span class="card-typo-title">${escapeHtml(title)}</span>
  </div>`;
}

function conciseSummary(text = "", maxLen = 92) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen).replace(/[，,、；;：\s]+$/, "") + "…";
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme);
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  el.themeIcon.textContent = theme === "dark" ? "☀" : "☾";
  localStorage.setItem(STORAGE_KEYS.theme, theme);
}

async function fetchJson(url) {
  const res = await fetch(`${url}?t=${Date.now()}`);
  if (!res.ok) throw new Error(`加载 ${url} 失败 (${res.status})`);
  return res.json();
}

async function loadData(dateKey = "latest") {
  const targetUrl =
    dateKey === "latest" ? "./data/latest.json" : `./data/archive/${dateKey}.json`;
  state.data = await fetchJson(targetUrl);
  state.activeDate = dateKey;
  renderAll();
}

function getSections() {
  return state.data?.sections?.length ? state.data.sections : DEFAULT_SECTIONS;
}

function renderArchiveOptions() {
  const dates = state.meta?.archiveDates || [];
  const options = [`<option value="latest">最新一期 (${state.meta?.latestDate || ""})</option>`];
  for (const d of dates) {
    options.push(`<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`);
  }
  el.archiveSelect.innerHTML = options.join("");
  el.archiveSelect.value = state.activeDate;
}

function renderMastheadMeta() {
  const { updatedAt, stats } = state.data;
  if (el.sourceHealthBadge) {
    el.sourceHealthBadge.textContent = `${stats.healthySources}/${stats.totalSources}`;
  }
  if (el.sourcesBtn && updatedAt) {
    el.sourcesBtn.title = `更新于 ${formatDateTimeCN(updatedAt)} · 点击查看全部信源`;
  }
}

function renderSectionTabs() {
  const items = (state.data.items || []).filter((it) => {
    if (state.activeRegion === "zh") return isZhItem(it);
    if (state.activeRegion === "intl") return !isZhItem(it);
    return true;
  });
  const sections = getSections();
  const counts = new Map();
  for (const it of items) {
    const sec = it.section || "article";
    counts.set(sec, (counts.get(sec) || 0) + 1);
  }

  const tabs = [
    { id: "all", name: "全部", count: items.length },
    ...sections.map((s) => ({ id: s.id, name: s.name, count: counts.get(s.id) || 0 })),
  ];

  el.categoryTabs.innerHTML = tabs
    .map(
      (t) => `
      <button
        type="button"
        role="tab"
        class="tab-btn ${state.activeSection === t.id ? "active" : ""}"
        data-section="${escapeHtml(t.id)}"
      >
        <span>${escapeHtml(t.name)}</span>
        <span class="tab-count">${t.count}</span>
      </button>
    `
    )
    .join("");
}

function renderRegionTabs() {
  const items = state.data.items || [];
  const zhCount = items.filter((it) => isZhItem(it)).length;
  const intlCount = items.length - zhCount;

  const regions = [
    { id: "all", name: "全部地区", count: items.length },
    { id: "zh", name: "中文区", count: zhCount },
    { id: "intl", name: "国际区", count: intlCount },
  ];

  el.regionTabs.innerHTML = regions
    .map(
      (r) => `
      <button
        type="button"
        role="tab"
        class="region-btn ${state.activeRegion === r.id ? "active" : ""}"
        data-region="${escapeHtml(r.id)}"
      >
        <span>${escapeHtml(r.name)}</span>
        <span class="tab-count">${r.count}</span>
      </button>
    `
    )
    .join("");
}

function renderSourceFilter() {
  const sources = state.data.sources || [];
  const sections = getSections();
  const visibleSources = sources.filter((s) => {
    if (state.activeSection !== "all" && s.section !== state.activeSection) return false;
    if (state.activeRegion === "zh" && !isZhItem(s)) return false;
    if (state.activeRegion === "intl" && isZhItem(s)) return false;
    return true;
  });

  const grouped = new Map();
  for (const s of visibleSources) {
    const key = s.section || "article";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(s);
  }

  const parts = [`<option value="all">全部信源 (${visibleSources.length})</option>`];
  for (const sec of sections) {
    const list = grouped.get(sec.id);
    if (!list?.length) continue;
    parts.push(
      `<optgroup label="${escapeHtml(sec.name)}">${list
        .map(
          (s) =>
            `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${s.count})</option>`
        )
        .join("")}</optgroup>`
    );
  }
  el.sourceFilter.innerHTML = parts.join("");
  if (visibleSources.some((s) => s.id === state.activeSource)) {
    el.sourceFilter.value = state.activeSource;
  } else {
    state.activeSource = "all";
    el.sourceFilter.value = "all";
  }
}

function getFilteredItems() {
  const items = state.data?.items || [];
  const q = state.search.trim().toLowerCase();
  const now = Date.now();

  return items
    .filter((it) => {
      if (state.activeRegion === "zh" && !isZhItem(it)) return false;
      if (state.activeRegion === "intl" && isZhItem(it)) return false;

      if (state.activeSection !== "all" && (it.section || "article") !== state.activeSection) {
        return false;
      }

      if (state.activeSource !== "all" && it.sourceId !== state.activeSource) {
        return false;
      }

      if (state.timeDays !== "all") {
        const days = Number(state.timeDays);
        if (now - Date.parse(it.publishedAt) > days * 24 * 3600 * 1000) {
          return false;
        }
      }

      if (q) {
        const haystack = [it.title, it.excerpt, it.ai?.titleZh, it.ai?.summaryZh]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const sa = a.score ?? 0;
      const sb = b.score ?? 0;
      if (sb !== sa) return sb - sa;
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    });
}

function renderFeed() {
  const filtered = getFilteredItems();
  const total = (state.data?.items || []).length;
  el.resultCountText.textContent = `显示 ${filtered.length} / ${total} 条内容 · 按综合评分从高到低排序`;

  const hasActiveFilter =
    state.activeSection !== "all" ||
    state.activeRegion !== "all" ||
    state.activeSource !== "all" ||
    state.timeDays !== "all" ||
    state.search.trim() !== "";
  el.resetFiltersBtn.hidden = !hasActiveFilter;

  if (filtered.length === 0) {
    el.feedGrid.innerHTML = "";
    el.emptyState.hidden = false;
    return;
  }

  el.emptyState.hidden = true;
  el.feedGrid.innerHTML = filtered
    .map((it, idx) => {
      const title = it.ai?.titleZh || it.title;
      const summary = conciseSummary(it.ai?.summaryZh || it.excerpt, 78);
      const domain = it.ai?.domain || it.domain || "前沿趋势";
      const domainCls = getDomainClass(domain);
      const scoreText = typeof it.score === "number" ? `${it.score}分` : "";
      const timeText = formatRelativeDate(it.publishedAt);
      const viewsText = formatViews(it.metrics?.views);
      const platform = getPlatformMeta(it);
      const statsText = [timeText, viewsText].filter(Boolean).join(" · ");

      const mediaHtml = it.image
        ? `<img
            class="card-image"
            src="${escapeHtml(it.image)}"
            alt="${escapeHtml(title)}"
            loading="lazy"
            referrerpolicy="no-referrer"
            data-title="${escapeHtml(title)}"
            data-idx="${idx + 1}"
          />`
        : buildTypoCoverHtml(title, idx + 1);

      return `
        <a class="article-card" style="--idx:${idx}" href="${escapeHtml(it.link)}" target="_blank" rel="noopener noreferrer">
          <div class="card-media">
            <span class="card-badge-domain ${domainCls}">${escapeHtml(domain)}</span>
            ${scoreText ? `<span class="card-badge-score">★ ${escapeHtml(scoreText)}</span>` : ""}
            <div class="card-media-inner" style="width:100%;height:100%">${mediaHtml}</div>
          </div>
          <div class="card-body">
            <h3 class="card-title">${escapeHtml(title)}</h3>
            ${summary ? `<p class="card-summary">${escapeHtml(summary)}</p>` : ""}
            <div class="card-meta-footer">
              <span class="platform-pill ${platform.cls}" title="${escapeHtml(it.sourceName || platform.label)}">
                ${platform.icon}
                <span>${escapeHtml(platform.label)}</span>
              </span>
              <span class="card-stats-text">${escapeHtml(statsText)}</span>
            </div>
          </div>
        </a>
      `;
    })
    .join("");

  el.feedGrid.querySelectorAll("img.card-image").forEach((img) => {
    img.addEventListener(
      "error",
      () => {
        const inner = img.parentElement;
        if (inner) {
          inner.innerHTML = buildTypoCoverHtml(
            img.dataset.title || img.alt || "",
            Number(img.dataset.idx) || 1
          );
        }
      },
      { once: true }
    );
  });
}

function renderSourcesModal() {
  const sources = state.data?.sources || [];
  const sections = getSections();
  const grouped = new Map();
  for (const s of sources) {
    const key = s.section || "article";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(s);
  }

  const blocks = [];
  for (const sec of sections) {
    const list = grouped.get(sec.id);
    if (!list?.length) continue;
    blocks.push(`
      <section class="source-group">
        <div class="source-group-header">
          <h4 class="source-group-title">${escapeHtml(sec.name)}</h4>
          <span class="source-group-count">${list.length} 个信源</span>
        </div>
        <div class="source-group-grid">
          ${list
            .map(
              (s) => `
              <div class="source-row">
                <div class="source-row-top">
                  <a class="source-row-name" href="${escapeHtml(s.siteUrl)}" target="_blank" rel="noopener noreferrer">
                    ${escapeHtml(s.name)} ↗
                  </a>
                  <span class="status-dot ${s.ok ? "ok" : s.count > 0 ? "cached" : "fail"}">
                    ${s.ok ? `✓ ${s.count} 篇` : s.count > 0 ? `缓存 ${s.count} 篇` : "× 暂不可达"}
                  </span>
                </div>
                <p class="source-row-desc">${escapeHtml(s.description || "")}</p>
              </div>
            `
            )
            .join("")}
        </div>
      </section>
    `);
  }

  el.sourcesList.innerHTML = blocks.join("");
}

function renderAll() {
  renderMastheadMeta();
  renderRegionTabs();
  renderSectionTabs();
  renderSourceFilter();
  renderFeed();
  renderSourcesModal();
}

function bindEvents() {
  el.themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  el.archiveSelect.addEventListener("change", (e) => {
    loadData(e.target.value).catch((err) => alert(err.message));
  });

  el.categoryTabs.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-section]");
    if (!btn) return;
    state.activeSection = btn.dataset.section;
    renderSectionTabs();
    renderSourceFilter();
    renderFeed();
  });

  el.regionTabs.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-region]");
    if (!btn) return;
    state.activeRegion = btn.dataset.region;
    renderRegionTabs();
    renderSectionTabs();
    renderSourceFilter();
    renderFeed();
  });

  el.searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderFeed();
  });

  el.sourceFilter.addEventListener("change", (e) => {
    state.activeSource = e.target.value;
    renderFeed();
  });

  el.timeFilter.addEventListener("change", (e) => {
    state.timeDays = e.target.value;
    renderFeed();
  });

  el.resetFiltersBtn.addEventListener("click", () => {
    state.activeSection = "all";
    state.activeRegion = "all";
    state.activeSource = "all";
    state.timeDays = "all";
    state.search = "";
    el.searchInput.value = "";
    renderRegionTabs();
    renderSourceFilter();
    el.timeFilter.value = "all";
    renderSectionTabs();
    renderFeed();
  });

  el.sourcesBtn.addEventListener("click", () => el.sourcesModal.showModal());
  el.closeModalBtn.addEventListener("click", () => el.sourcesModal.close());
  el.sourcesModal.addEventListener("click", (e) => {
    if (e.target === el.sourcesModal) el.sourcesModal.close();
  });

  window.addEventListener(
    "scroll",
    () => {
      if (el.backToTopBtn) {
        el.backToTopBtn.hidden = window.scrollY < 420;
      }
      if (el.readingProgress) {
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        const pct = docHeight > 0 ? Math.min(100, (window.scrollY / docHeight) * 100) : 0;
        el.readingProgress.style.width = `${pct.toFixed(2)}%`;
      }
    },
    { passive: true }
  );

  if (el.backToTopBtn) {
    el.backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
}

async function boot() {
  initTheme();
  bindEvents();
  try {
    state.meta = await fetchJson("./data/meta.json").catch(() => null);
    await loadData("latest");
    renderArchiveOptions();
  } catch (err) {
    if (el.resultCountText) {
      el.resultCountText.textContent = `加载提示：${err.message}`;
    }
  }
}

boot();
