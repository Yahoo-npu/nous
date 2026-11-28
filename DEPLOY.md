# Nous — 上线与自动每日更新部署手册（Agent / Codex 执行版）

本文档用于指导完成 **Nous**（`AI, Mind & Society` 静态情报站）的 GitHub 仓库初始化、Secrets 配置、GitHub Pages 发布与每日自动更新验证。

---

## 0. 项目概况与安全红线

- **项目目录**：`/Users/asusual/Documents/Gemini/高质量信息`
- **静态站点发布目录**：`site/`（纯静态 HTML/CSS/JS，零构建步骤）
- **每日自动更新工作流**：`.github/workflows/daily-update.yml`（每天北京时间 `08:00` / `UTC 00:00` 自动运行，支持 `workflow_dispatch` 手动触发）
- **安全红线**：
  1. 本地 `.env` 包含真实 `LLM_API_KEY`，已在 `.gitignore` 中忽略，**严禁提交到 Git，严禁在日志/终端中明文打印 Key**。
  2. 推送前必须检查 `git status` 与 `git diff --cached`，确保 `.env` 未被跟踪。

---

## 1. 上线前检查

在项目根目录执行：

```bash
cd "/Users/asusual/Documents/Gemini/高质量信息"

# 1) 验证脚本语法
node --check scripts/update.mjs
node --check scripts/lib/rss.mjs
node --check scripts/lib/llm.mjs
node --check site/app.js

# 2) 验证 gh CLI 是否已登录（若未登录，先执行 gh auth login）
gh auth status
```

---

## 2. 初始化 Git 并创建/推送 GitHub 仓库

> 若用户未指定仓库名，默认使用 `nous`（公开或私有均可；公开仓库 GitHub Pages 与 Actions 均完全免费）。

```bash
cd "/Users/asusual/Documents/Gemini/高质量信息"

git init
git branch -M main

# 确认 .env 不在待提交列表中
git add .
git status --short

# 若确认无 .env 泄露，提交首次代码
git commit -m "feat: launch Nous AI journal"

# 创建 GitHub 仓库并推送（如需私有仓库，将 --public 改为 --private）
gh repo create nous --public --source=. --remote=origin --push
```

> 如果用户已提前建好空仓库，改为：
> ```bash
> git remote add origin https://github.com/<OWNER>/<REPO>.git
> git push -u origin main
> ```

---

## 3. 配置 GitHub Actions Secrets（从本地 `.env` 安全读取）

工作流需要以下 4 个 Repository Secrets：
- `LLM_PROVIDER`（默认 `openai-compatible`）
- `LLM_BASE_URL`（DeepSeek 为 `https://api.deepseek.com/v1`）
- `LLM_MODEL`（DeepSeek 为 `deepseek-chat`）
- `LLM_API_KEY`（来自本地 `.env`，勿打印明文）

使用脚本从本地 `.env` 直接通过 stdin 写入 GitHub Secrets（不回显密钥）：

```bash
cd "/Users/asusual/Documents/Gemini/高质量信息"

set -a
source .env
set +a

printf "%s" "$LLM_PROVIDER" | gh secret set LLM_PROVIDER
printf "%s" "$LLM_BASE_URL" | gh secret set LLM_BASE_URL
printf "%s" "$LLM_MODEL"    | gh secret set LLM_MODEL
printf "%s" "$LLM_API_KEY"  | gh secret set LLM_API_KEY

# 确认 4 个 Secret 名称已存在（仅显示名称，不显示值）
gh secret list
```

---

## 4. 开启 GitHub Pages（Source = GitHub Actions）

```bash
REPO_FULL=$(gh repo view --json nameWithOwner -q .nameWithOwner)

# 启用 GitHub Pages 并设置为 GitHub Actions 构建模式
gh api -X POST "repos/${REPO_FULL}/pages" -f build_type="workflow" 2>/dev/null \
  || gh api -X PUT "repos/${REPO_FULL}/pages" -f build_type="workflow"

# 确认仓库 Actions 具备读写权限（工作流需回写 site/data/）
gh api -X PUT "repos/${REPO_FULL}/actions/permissions/workflow" \
  -f default_workflow_permissions="write" \
  -F can_approve_pull_request_reviews=false
```

---

## 5. 触发首次自动更新与发布，并验收

```bash
# 手动触发工作流
gh workflow run "Daily Nous Update & Deploy"

# 等待几秒后查看最新运行并跟踪至完成
sleep 5
RUN_ID=$(gh run list --workflow="Daily Nous Update & Deploy" --limit 1 --json databaseId -q '.[0].databaseId')
gh run watch "$RUN_ID" --exit-status

# 获取线上 GitHub Pages 访问地址并校验 HTTP 200
PAGE_URL=$(gh api "repos/${REPO_FULL}/pages" -q .html_url)
echo "Live URL: ${PAGE_URL}"
curl -sI "${PAGE_URL}" | head -n 5
curl -sI "${PAGE_URL}data/latest.json" | head -n 5
```

### 验收标准
1. `update-data` 与 `deploy-pages` 两个 Job 均成功（绿色 `completed / success`）。
2. `PAGE_URL` 与 `${PAGE_URL}data/latest.json` 均返回 `HTTP 200`。
3. 浏览器打开 `PAGE_URL`，页面正常展示「Nous.」刊头、四列卡片、中文摘要、领域标签、综合评分与来源平台图标。
4. 确认仓库中不存在 `.env` 文件（`gh api "repos/${REPO_FULL}/contents/.env"` 应返回 404）。

---

## 6. 可选：同时接入 Cloudflare Pages（国内访问更快）

若希望获得更快的国内访问速度，可在完成上述第 2–3 步后额外绑定 Cloudflare Pages：
1. 登录 Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**，选择同一仓库。
2. 构建设置：
   - **Production branch**：`main`
   - **Build command**：留空
   - **Build output directory**：`site`
3. 每天北京时间 08:00 GitHub Actions 提交 `site/data/` 后，Cloudflare Pages 会自动触发秒级部署。
