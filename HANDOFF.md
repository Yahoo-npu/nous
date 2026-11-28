# Nous — 项目交接与二次开发指南（HANDOFF）

> 本文档供后续新的会话或其他 AI Agent 快速接手开发使用。在修改任何代码或设计前，请先完整阅读本文件中的「用户偏好与设计红线」。

---

## 1. 项目定位与核心设计红线

- **项目名称**：**Nous.**（`AI, Mind & Society`）
- **项目根目录**：`/Users/asusual/Documents/Gemini/高质量信息`
- **产品目标**：面向静态托管（GitHub Pages / Cloudflare Pages）的高信噪比个人 AI 情报站，通过 GitHub Actions 每日自动抓取、去噪过滤、大模型中文凝练摘要、综合评分排序并发布。
- **用户核心关注领域**：
  1. **前沿趋势**：硬数据预测、模型能力边界、行业演进（非纯代码教程/调参）。
  2. **哲学思辨**：人文反思、人类意义、技术哲学、认知主权、智能与意识本质（**避免**纯安全/末日对齐圈内部争论）。
  3. **经济社会**：个人职业重构、宏观分配格局、商业与组织范式、地缘政治与算力能源。

### 视觉与交互红线（二次开发务必遵守）
1. **极简艺术画报风格**：追求东方宣纸/松烟墨 × 实体艺术画册（Kinfolk / 原研哉式留白）的极简、创意与艺术感；**避免**常规 SaaS 大圆角、厚重阴影、花哨仪表盘或多余装饰元素。
2. **不要顶部简报**：已明确移除顶部的 Daily Digest 简报模块，保持极简单行刊头 + 轻量毛玻璃吸顶筛选栏，首屏直接展示四列卡片。
3. **四列网格布局**：桌面端固定每行 **4 张卡片**（`repeat(4, minmax(0, 1fr))`），按屏幕宽度依次降级为 3 / 2 / 1 列。
4. **卡片信息克制**：每张卡片仅包含——顶部 16:10 配图（左上角领域标签、右上角综合评分）+ 标题 + 极凝练摘要（45–80 字）+ 底部一行（带品牌 SVG 图标的来源平台标签 + 发布时间与浏览量）。
5. **配图原则**：仅提取文章正文真实插图或 YouTube 视频缩略图（严禁拿站点 Logo/头像/小图标充数）；无配图或图片加载失败时，展示**非对称排版风格的纯标题艺术封面**（`.card-typo-cover`），不生成花哨随机图形。

---

## 2. 目录结构与模块职责

```text
/Users/asusual/Documents/Gemini/高质量信息/
├── config/
│   └── sources.json                 # 35 个精选信源配置（含板块、领域、语言、权威度、strictFilter）
├── scripts/
│   ├── update.mjs                   # 每日更新主入口：并发抓取 -> 规则初筛 -> 增量 LLM -> 综合评分排序 -> 写 JSON 归档
│   └── lib/
│       ├── rss.mjs                  # 零依赖 RSS 2.0 / Atom / Podcast / YouTube XML 解析器（含图片与浏览量/点赞/评论提取）
│       └── llm.mjs                  # 多模型适配器（OpenAI 兼容接口如 DeepSeek / OpenAI，及 Gemini 原生接口）
├── site/                            # 纯静态发布目录（零构建步骤，直接作为 Pages 根目录）
│   ├── index.html                   # 页面结构（Nous. 单行刊头 + 吸顶筛选栏 + 四列卡片 + 信源弹窗）
│   ├── styles.css                   # 宣纸肌理、朱砂阅读进度条、胶片悬浮影像、艺术标题封面与明暗双主题
│   ├── app.js                       # 前端渲染与筛选（三大板块、中文/国际区、来源图标映射、归档切换）
│   ├── favicon.svg                  # Nous 极简几何轨道 + 朱砂焦点图标
│   └── data/
│       ├── latest.json              # 最新一期完整数据（兼作增量 AI 翻译缓存）
│       ├── meta.json                # 历史归档期号索引
│       └── archive/YYYY-MM-DD.json  # 每日快照（保留最近 60 期）
├── .github/workflows/
│   └── daily-update.yml             # GitHub Actions：每天北京时间 08:00 抓取提交 + 部署 GitHub Pages
├── .env                             # 本地私钥（已被 .gitignore 忽略，严禁提交或打印）
├── .env.example                     # 环境变量模板
├── DEPLOY.md                        # 给 Codex/Agent 执行的自动化上线手册
├── HANDOFF.md                       # 本交接文档
└── README.md                        # 使用与自建桥接说明
```

> **零外部依赖设计**：`scripts/` 完全基于 Node.js 20+ 原生 `fetch` 与内置模块，无需 `npm install`，本地与 GitHub Actions 均秒级启动。

---

## 3. 数据管道、过滤与评分机制

### 3.1 双层严格去噪（`scripts/update.mjs` & `scripts/lib/llm.mjs`）
- **第一层（规则初筛）**：`strictFilter: true` 的综合刊物（如 *Aeon*、*Noema*、*Quanta*、*Astral Codex Ten*、*Noahpinion* 等）会用 `AI_TOPIC_PATTERNS` 过滤非 AI/智能/认知/算力经济文章。
- **第二层（LLM 相关性把关）**：大模型对每条候选返回 `isRelevant: boolean` 与 `relevance`（0–100）；凡 `isRelevant === false` 或 `relevance < 55` 的条目自动丢弃。

### 3.2 综合评分与排序（`computeCompositeScore` in `scripts/update.mjs`）
所有保留条目按 0–100 综合分从高到低排序（最多保留 180 条），权重如下：
- **有公开互动数据时（如 YouTube 播放量/点赞、博客评论数）**：
  - 互动热度 `35%` + 信源权威度 `25%` + 时效新鲜度 `15%` + AI 思想深度 `15%` + AI 话题热度 `10%`
- **无公开互动数据时（如 Substack、思想刊物、实验室博客）**：
  - 信源权威度 `45%` + 时效新鲜度 `20%` + AI 思想深度 `20%` + AI 话题热度 `15%`
- **主题契合度修正**：`relevance >= 80` 乘 `1.00`，`65–79` 乘 `0.94`，`< 65` 乘 `0.85`。

### 3.3 增量 AI 缓存
- `update.mjs` 会读取现有 `site/data/latest.json`，凡已有完整 `ai` 对象（含 `isRelevant` 和 `depth`）的条目不会重复调用大模型。
- 单次运行最多处理 `LLM_MAX_ITEMS_PER_RUN` 条新内容（本地 `.env` 默认 `15`，GitHub Actions 默认 `30`）。

---

## 4. 板块与信源现状

- **三大板块**：`article`（文章）、`video`（视频）、`blog`（博客）。
- **语言分区**：通过每条目的 `lang` 字段（`zh` / `en`）分为 **中文区** 与 **国际区**。
- **当前 35 个精选信源**：
  - 全部通过实测连通，零报错。
  - 中文区目前保留 2 个高质量 YouTube 视频信源（**李宏毅 Hung-yi Lee**、**跟李沐学AI**）；此前用户明确移除了「硅谷101」及文章/博客区的普通中文科技媒体。
  - **微信公众号 / 知乎 / 小红书**：前端已预置 4 个平台的专属品牌 SVG 图标与配色（`site/app.js` 的 `PLATFORM_ICONS` 与 `getPlatformMeta`），但因官方无公开 RSS，建议通过开源自托管 **WeWe-RSS**（公众号）或私有 **RSSHub**（知乎/小红书）生成 RSS 后直接填入 `config/sources.json`。

---

## 5. 本地开发与验证命令

```bash
cd "/Users/asusual/Documents/Gemini/高质量信息"

# 仅刷新 RSS 抓取与重新排序（不消耗大模型 Token，保留已有 AI 缓存）
LLM_DISABLED=1 node scripts/update.mjs

# 完整更新（含 DeepSeek 翻译、去噪与评分，需本地 .env 已配 LLM_API_KEY）
npm run update

# 启动本地静态预览
python3 -m http.server 4179 --directory site
# 或：npm run preview

# 语法校验
node --check scripts/update.mjs && node --check scripts/lib/rss.mjs && node --check scripts/lib/llm.mjs && node --check site/app.js
```

---

## 6. 后续开发注意事项

1. **增删信源**：只需修改 `config/sources.json`（务必先实测 `feedUrl` 返回 HTTP 200 且含 `<item>`/`<entry>`）。删除信源后，`update.mjs` 会自动清理该信源的旧缓存条目。
2. **修改平台图标**：新增特殊域名平台时，在 `site/app.js` 的 `SUBSTACK_SOURCE_IDS` / `MAGAZINE_SOURCE_LABELS` / `getPlatformMeta()` 中补充即可。
3. **不要提交 `.env`**：任何自动化操作或脚本调试中，严禁读取并打印 `.env` 中的 `LLM_API_KEY`，严禁修改 `.gitignore` 移除 `.env`。
4. **部署流程**：完整上线操作已沉淀在 `DEPLOY.md`，可直接按步骤执行。
