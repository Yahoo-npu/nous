# Signal & Horizon · AI 趋势、哲学与经济社会每日情报站

一个零广告、高信噪比、面向静态托管的个人 AI 思想与趋势聚合站，每天自动抓取全球顶级 AI 趋势研究、哲学思辨、经济社会分析与深度访谈信源，并支持接入大模型自动生成**中文标题翻译、核心观点提炼、每日思想简报与思辨一问**。

## 核心特性

- **零外部依赖抓取**：基于 Node.js 20+ 原生 `fetch` 与内置 RSS 2.0 / Atom / Podcast / YouTube XML 解析器，抓取极快、维护成本极低。
- **增量 AI 处理（省钱不重复翻译）**：每次更新仅对新增文章调用大模型，已翻译/摘要的文章自动复用 `site/data/latest.json` 中的缓存。
- **多模型自由切换**：原生支持 **DeepSeek / OpenAI / OpenRouter / 硅基流动 / 阿里云百炼** 等 OpenAI 兼容接口，以及 **Google Gemini** 原生接口；未配置 API Key 时自动优雅降级为纯净 RSS 模式。
- **每日全自动更新与归档**：内置 GitHub Actions 工作流，每天北京时间 **08:00** 自动抓取、生成日报并归档到 `site/data/archive/YYYY-MM-DD.json`。
- **阅读体验**：纸质思想刊物风格，支持明暗主题切换、四大主题分类、信源与时间筛选、即时搜索、中英双语对照、本地收藏与已读标记、历史期号回看。

---

## 快速上线（3 分钟完成）

### 方式一：GitHub Pages（最省心，全自动）

1. 在 GitHub 创建一个新仓库，将本项目推送到 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "init: AI Signal & Horizon"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 打开仓库 **Settings → Pages**，将 **Source** 设置为 **GitHub Actions**。
3. 打开仓库 **Settings → Secrets and variables → Actions → New repository secret**，按需配置大模型 API（不配也能运行，只是不生成中文翻译和 AI 简报）：
   - **推荐配置（DeepSeek）**：
     - `LLM_PROVIDER` = `openai-compatible`
     - `LLM_BASE_URL` = `https://api.deepseek.com/v1`
     - `LLM_MODEL` = `deepseek-chat`
     - `LLM_API_KEY` = `你的 DeepSeek API Key`
   - **或使用 Google Gemini**：
     - `LLM_PROVIDER` = `gemini`
     - `LLM_MODEL` = `gemini-2.5-flash`
     - `LLM_API_KEY` = `你的 Gemini API Key`
4. 进入仓库 **Actions** 页面，选择 **Daily AI Signal Update & Deploy**，点击 **Run workflow** 立即触发首次更新与发布。之后每天早上 8:00 会自动更新。

### 方式二：Cloudflare Pages（国内访问更快）

1. 完成上述第 1、3 步（使用 GitHub Actions 负责每日抓取并把新数据自动提交回仓库的 `site/data/`）。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Connect to Git**，选择你的仓库。
3. 构建配置：
   - **Build command**：留空
   - **Build output directory**：`site`
4. 以后每天 GitHub Actions 更新提交 `site/data/` 后，Cloudflare Pages 会自动秒级重新部署。

---

## 本地运行与调试

```bash
# 1. （可选）复制环境变量模板并填入 API Key
cp .env.example .env

# 2. 抓取最新信源并生成数据（若未配置 .env，则以纯净 RSS 模式运行）
npm run update

# 3. 本地预览网站（打开 http://localhost:4173）
npm run preview
```

---

## 自定义你的信源

编辑 [`config/sources.json`](config/sources.json)，按格式增删任意博客、Substack（域名后加 `/feed`）、播客 RSS 或 YouTube 频道（`https://www.youtube.com/feeds/videos.xml?channel_id=频道ID`），推送后下次更新即自动生效。

### 如何接入微信公众号、知乎、小红书？

这三个平台没有官方公开 RSS，公共抓取接口通常会被限制；推荐使用开源自托管桥接工具生成专属 RSS 后填入 `config/sources.json`（前端已内置**公众号 / 知乎 / 小红书 / B站**专属图标，填入即自动识别显示）：

- **微信公众号**：部署开源项目 [WeWe-RSS](https://github.com/cooderl/wewe-rss)（支持 Zeabur / Docker 一键免费部署，扫码绑定微信读书即可为任意公众号如「晚点 LatePost」「返朴」「机器之心」生成标准 RSS 地址）。
- **知乎 / 小红书**：使用 Docker 部署私有 [RSSHub](https://docs.rsshub.app/) 实例并按官方文档配置个人 Cookie，即可生成知乎专栏/用户、小红书博主的 RSS 地址填入 `config/sources.json`。

