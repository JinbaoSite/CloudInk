<h1 align="center">CloudInk</h1>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a>
</p>

<p align="center">
  面向团队和个人的多用户 AI Agent Web 工作空间<br />
  在浏览器中统一使用 Claude Code、Codex、项目、定时任务与文件编辑器
</p>

<p align="center">
  <img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js-20%2B-43853d?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-TypeScript-3178c6?style=flat-square" />
  <img alt="Claude Code and Codex CLI" src="https://img.shields.io/badge/Runtime-Claude_Code_%2B_Codex_CLI-c15f3c?style=flat-square" />
  <img alt="Multi-user" src="https://img.shields.io/badge/Mode-Multi--user-5f5a52?style=flat-square" />
</p>

![CloudInk 桌面端界面](docs/images/desktop-ui.png)

CloudInk 是一个基于 React、Express、SQLite、Claude Code CLI 和 Codex CLI 的多用户 AI 工作空间。它不仅展示最终回复，还会按真实执行顺序呈现 Thinking、WebSearch、Read、Bash、Agent、Skill 等过程，并为每位用户隔离会话、消息、项目和工作区。

## 为什么选择它

- **双 Agent 后端**：直接驱动本机 Claude Code CLI 或 Codex CLI，可在输入框底部切换后端和真实模型。
- **完整执行过程**：分开展示 Thinking、工具描述、输入与输出，最终正文不会混入工具轮的过程叙述。
- **多用户隔离**：用户拥有独立的登录身份、聊天记录、CLI session 和工作区目录。
- **项目与自动化**：项目拥有独立目录和会话集合；定时任务可以选择后端、模型、Cron、时区和重叠策略，并保留每次执行记录。
- **面向实际使用**：支持流式输出、中止、重试、附件、文件引用、Markdown、MathJax 和响应式布局。
- **可刷新、可分享的会话地址**：每个会话拥有独立 URL，刷新或浏览器前进/后退不会丢失当前位置。

## 核心功能

| 能力                  | 说明                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| 多后端 Agent 对话     | 支持 Claude Code 与 Codex；按后端展示真实模型、Commands/Skills、Thinking、Agent 和完整工具调用过程。        |
| 专业聊天输入区        | 支持后端/模型、执行模式、动态 Commands/Skills、`@` 文件引用、500MB 附件、拖拽上传、截图粘贴和多行输入。     |
| 可恢复会话            | 每个会话拥有独立 URL，支持刷新恢复、收藏置顶、删除、中止、继续、复制和重试。                                |
| 项目管理              | 新建、编辑、置顶和删除项目；每个项目绑定独立目录，并可创建、展开和移动项目会话。                            |
| 定时任务              | 支持 Cron、时区、Claude/Codex、模型、执行模式和并发策略；每次运行生成可查看的独立聊天会话。                 |
| VS Code 式 Workspace  | 侧边栏、文件树、多标签编辑器与 Chat 三栏协作；支持代码高亮、保存状态和可拖拽宽度。                          |
| Markdown 与 HTML 预览 | Markdown 支持 GFM、代码高亮和 MathJax；HTML 使用 sandbox 实时预览，并加载相对 CSS、JavaScript、图片和字体。 |
| 完整文件管理          | 支持新建、重命名、删除文件夹、剪切、复制、粘贴、下载和按落点目录拖拽上传。                                  |
| 静态网页发布          | 可发布单个 HTML 或包含 `index.html` 的完整文件夹网站，通过带 token 的公开地址访问。                         |
| 桌面与移动端          | 桌面端支持可伸缩三栏和图标侧栏；移动端提供顶部导航、历史抽屉与安全区域输入框。                              |

### 对话与 Agent 执行

- NDJSON 实时流式回复，可随时强制中止并保留已生成内容。
- Claude Code 或 Codex 在工具调用前输出的过程说明会直接打印在对应工具之前；Thinking、WebSearch、Read、Write、Edit、Bash、Skill 和工具结果按真实执行顺序展示。
- Codex 的多次进度说明分别保存和展示；即使中间只有等待或轮询，也不会合并进同一条说明或最终回答。
- Codex 的 Edit Files 在 IN 中展示文件变更列表，保留文件路径、操作类型及事件提供的其他变更信息。
- Codex Edit 可从当前线程的原始补丁事件或 `exec → tools.apply_patch(...)` 静态字符串日志补齐逐行差异，按文件、操作和执行时间匹配；历史会话需要回填此前未保存的补丁内容。
- Edit Files 使用 GitHub 风格的差异视图：多个文件分别折叠、展示路径、变更类型和增删统计。新增行使用绿色背景，删除行使用红色背景；`@@` 显示为蓝色变更区块，有原始行号时显示新旧行号，没有行号时不补造。支持查看原始内容。
- Bash/Edit 内部内容滚动到顶部或底部后，继续滚动会带动外层聊天区域。
- WebSearch 标题统一显示工具名和搜索词，展开后单独展示搜索内容及实际返回内容；兼容旧 Codex 将搜索词存入 OUT 的记录，避免重复标题和空对象输入。
- 工具卡片直接显示文件路径或 Bash description，详情中展示折叠的 `IN` / `OUT`。
- 工具调用轮文本自动归入 Thinking，只有最终回答保存为助手正文。
- Claude Code / Codex 需要确认时，在输入框上方显示 Submit answer 面板，并暂停当前执行；提交选择或自定义答案后继续同一会话。提交失败保留答案供重试，刷新可恢复待回答的问题，自定义答案内按 Enter 可提交完整答案。
- 消息提交失败时保留输入供重试；参数校验失败与消息/附件为空分别提示。更新聊天权限等接口配置时，需要同步更新后端服务。
- 回答支持复制、重试、耗时及输入/输出/缓存 Token 统计。
- 中断后的会话可以通过“继续”恢复，避免返回 `No response requested.`。
- 刷新正在执行的会话时会从后台运行状态恢复 Working 提示，并继续增量获取活动和最终回复；刷新浏览器不会主动中止 CLI 进程。

### 输入与内容

- Markdown、GFM、自动语言识别的代码语法高亮和 MathJax 数学公式渲染。
- Claude Code 提供 `Auto`、`Plan`、`Manual`、`Edit automatically` 四种执行模式；Codex 提供「完全访问」「请求批准」「帮我批准」。完全访问跳过沙箱和批准，请求批准使用工作区沙箱及 `on-request` 策略，帮我批准使用 CLI 自动审查。权限批准交互取决于 CLI，当前 `exec` 流不提供 Web 批准按钮。
- 输入框底部提供轻度 / 中 / 高 / 极高 / MAX 五档模型强度，分别传给 Claude 的 `--effort` 和 Codex 的 `model_reasoning_effort`。强度和权限选择按后端分别保留，切换模型后端或历史会话时自动切换；具体档位支持取决于所选模型。
- 输入框底部可切换 Claude Code / Codex 及各自真实配置的模型；Claude 模型来自 CLI 初始化信息，Codex 模型来自 `models_cache.json`、`config.toml` 或服务端配置。
- Codex 的 Auto / Accept Edits 使用 `cloudink_workspace` 权限配置，允许读写当前用户工作区及项目内的 `.git`，支持暂存、提交等 Git 操作；Plan / Manual 继续只读。该配置继承 `:workspace` 的其他保护，网络访问沿用 `config.toml` 中的 `sandbox_workspace_write.network_access`。需要支持权限配置继承的 Codex CLI（当前验证版本 0.161.0）；不要在全局配置中另外设置 `sandbox_mode`，以免覆盖此权限配置。
- `/` 菜单按当前后端动态读取 CLI、用户配置、插件和工作区中的 Commands/Skills 及真实 description。
- `@` 搜索并引用当前用户工作区文件。
- `/` 和 `@` 候选菜单支持方向键上下循环选择、`Enter` 确认及 `Esc` 关闭，当前项会自动滚动到可见区域。
- 点击、拖拽或粘贴剪贴板截图上传附件；新附件直接保存到当前用户的工作区根目录，每条消息最多 10 个文件，单文件最大 500MB。
- 普通 `Enter` 发送，`Ctrl+Enter` 或 `Shift+Enter` 换行。

### 会话与工作区

- 使用邮箱、用户名和密码提交注册申请，Root 在侧边栏 Messages 中批准后方可登录；Messages 会永久保留待处理、已通过和已拒绝记录及处理时间。登录时可输入用户名或邮箱，密码使用 bcrypt 哈希保存。
- 用户之间的会话、消息、附件和工作区相互隔离。
- 会话地址为 `/sessions/:sessionId`，支持刷新恢复和 History API 导航。
- 历史会话支持收藏置顶、取消收藏和删除；收藏状态按用户持久化，刷新或重新登录后仍然保留。
- 新对话仅在首次发送真实内容时写入历史记录，不产生空白会话。
- 侧边栏最左侧使用首页、定时任务、文件三个图标 Tab；首页包含新对话、项目和最近会话。侧边栏支持拖拽调宽，桌面端收起后保留 56px 图标栏，移动端仍使用抽屉。
- 顶部“新对话”创建的是用户根工作区会话；项目中的新建对话使用该项目绑定的目录。普通历史会话默认不属于任何项目，只有显式创建于项目或通过“移至项目”操作后才会归属项目。
- 项目支持创建、编辑、置顶和删除，可选择已有目录或创建新目录；项目会话支持单击整行切换、重命名、收藏、移动和删除。
- 点击文件可展开类似 VS Code 的中间 Workspace；CodeMirror 根据文件类型提供代码高亮、行号、括号匹配、折叠与自动补全，并支持多标签编辑、未保存状态提示、标签关闭，以及按钮或 `Ctrl/Cmd+S` 保存。Markdown 文件可在渲染预览与源码编辑之间切换，预览支持 GFM、代码高亮和 MathJax 公式；HTML 文件也支持隔离预览与源码编辑，并可加载工作区内相对引用的 CSS、JavaScript、图片和字体。没有打开文件时 Workspace 自动隐藏，对话区域恢复完整宽度。
- 桌面端首次打开 Workspace 时，侧边栏、Workspace、Chat 默认按 `25% / 45% / 30%` 分配宽度，仍可拖拽分隔线调整；双击分隔线可恢复默认比例。文件区域支持右键打开、重命名、删除、剪切、复制、粘贴、下载和新建文件；文件夹右键 Delete 会递归删除其中的所有文件和子目录，并关闭该目录下已经打开的编辑器标签。文件与文件夹的 Rename、New File 和 New Folder 都在文件树中直接内联命名，提供 ✓ 保存和 × 取消，也支持 `Enter` 确认、`Esc` 取消，不使用浏览器弹窗。Rename 使用独立状态和专用接口，提交期间会锁定当前命名行，成功后按服务端返回路径刷新文件树，失败则保留输入并在原位展示原因。右击文件夹后创建的文件或文件夹会放入该目录，空白区域也支持粘贴及上传，并可直接拖入文件上传。
- Agent 回复中的工作区相对路径和 CloudInk 工作区绝对路径可以直接点击，并在中间 Workspace 打开；`http(s)` 等外部链接仍按普通网页链接处理。
- Cut/Copy 会在源文件上显示状态，Paste 到目录后自动刷新文件树；Cut 同时同步已打开标签的新路径。外部文件拖到文件夹节点时上传到该文件夹，拖到文件时上传到其所在目录，拖到空白处则上传到工作区根目录。
- HTML 文件支持通过右键菜单发布为公开网页；包含 `index.html` 的文件夹也可发布为完整静态网站，目录内的 HTML、CSS、JavaScript、图片和字体按原相对路径访问。单页地址格式为 `/<username>/published/<page.html>?token=<token>`，文件夹首页使用 `/<username>/published/<folder>/?token=<token>`，无需在 URL 中写 `index.html`；已发布页面可以打开、复制链接或取消发布。公开页面无需登录，始终读取工作区文件的最新内容，并使用浏览器沙箱与登录态隔离。
- 根会话的 Agent 工作目录为 `<WORKSPACE_DIR>/<username>`；项目会话使用项目绑定的目录。

### 定时任务

- 定时任务使用五段 Cron 表达式，并支持 IANA 时区，例如 `Asia/Shanghai`。
- 每个任务独立保存 Claude Code / Codex 后端、模型、执行模式，以及重叠时跳过或排队的策略。
- 可选择项目（或用户根工作区）作为执行目录，并选择每次新建会话或固定会话。固定会话可选择同项目、同后端的已有会话，也可在首次执行时创建并持续复用上下文；旧任务默认每次新建。
- 创建后由 CloudInk 在后台调度，可以从执行记录进入聊天区域查看完整输入、Thinking、工具调用和最终回复。
- 任务可以立即运行、启用、暂停、编辑或删除；删除任务时会同时清理执行记录和关联的定时会话。
- Claude Code 会话也可以通过内置的 CloudInk MCP 工具自然语言创建和管理同一套定时任务，页面与 Agent 操作共享数据库。

### 响应式体验

桌面端提供完整的历史会话、文件目录和可调节侧边栏；手机端使用顶部导航、抽屉式历史记录和适配安全区域的底部输入框。

<p align="center">
  <img src="docs/images/mobile-ui.jpg" alt="CloudInk 手机端界面" width="360" />
</p>

## 技术架构

| 层级      | 技术                                                    |
| --------- | ------------------------------------------------------- |
| Web       | React、TypeScript、Vite、CodeMirror、Font Awesome       |
| API       | Express、TypeScript、Zod、Multer                        |
| 数据      | SQLite、better-sqlite3                                  |
| 认证      | JWT HttpOnly Cookie、bcrypt                             |
| AI 运行时 | Claude Code CLI、Codex CLI、`stream-json` / JSONL、MCP  |
| 内容渲染  | react-markdown、remark-gfm、remark-math、rehype-mathjax |

```text
Browser
  ├── React UI ─────────────── NDJSON stream ──────────────┐
  └── HttpOnly session cookie                              │
                                                          ▼
Express API ── SQLite (users / projects / sessions / tasks / messages)
     │                                      │
     │                                      ├── Claude Code CLI
     │                                      └── Codex CLI
     └── <WORKSPACE_DIR>/<username> ◀── Read / Edit / Bash
```

## 快速开始

### 环境要求

- Node.js 20 或更高版本
- npm
- 至少安装并完成认证的 Claude Code CLI 或 Codex CLI

先确认 CLI 可以正常运行：

```bash
claude --version
claude

# 使用 Codex 时
codex --version
codex
```

### 安装与启动

```bash
git clone https://github.com/JinbaoSite/CloudInk.git
cd CloudInk
npm install
cp .env.example .env
npm run dev
```

默认地址：

- Web UI：<http://localhost:5173>（以 `WEB_PORT` 为准）
- API：<http://localhost:3001>

开发模式下 Vite 会将 `/api` 代理到 Express。首次访问后注册账号即可开始使用。

## 配置

```dotenv
PORT=3001
WEB_PORT=5173
COOKIE_SECURE=false
APP_NAME=CloudInk
ROOT_EMAIL=root@cloudink.com
ROOT_PASSWORD=replace-with-a-strong-root-password
JWT_SECRET=replace-with-at-least-32-random-characters
CLAUDE_CLI_PATH=claude
CLAUDE_ALLOWED_TOOLS=Bash
CODEX_CLI_PATH=codex
WORKSPACE_DIR=/absolute/path/to/workspaces
# CLAUDE_MODEL=sonnet
# CODEX_MODEL=<model-id>
# SCHEDULED_TASK_CONCURRENCY=2
# DATA_DIR=data
```

| 变量                         | 说明                               | 默认值                    |
| ---------------------------- | ---------------------------------- | ------------------------- |
| `PORT`                       | Express API 端口                   | `3001`                    |
| `WEB_PORT`                   | Vite Web UI 端口                   | `80`（示例配置为 `5173`） |
| `COOKIE_SECURE`              | 仅通过 HTTPS 发送登录 Cookie       | `false`                   |
| `APP_NAME`                   | 登录页、侧边栏与浏览器标题的品牌名 | `CloudInk`                |
| `ROOT_EMAIL`                 | Root 管理员登录邮箱                | `root@cloudink.local`     |
| `ROOT_PASSWORD`              | 首次创建 Root 管理员使用的强密码   | 不创建 Root               |
| `JWT_SECRET`                 | JWT 密钥；生产环境必须使用强随机值 | 开发占位值                |
| `CLAUDE_CLI_PATH`            | Claude CLI 命令或绝对路径          | `claude`                  |
| `CLAUDE_ALLOWED_TOOLS`       | 自动允许的 Claude 工具             | `Bash`                    |
| `WORKSPACE_DIR`              | 所有用户工作区的根目录             | `<DATA_DIR>/workspaces`   |
| `CLAUDE_MODEL`               | 可选的固定 Claude 模型             | CLI 默认模型              |
| `CODEX_CLI_PATH`             | Codex CLI 命令或绝对路径           | `codex`                   |
| `CODEX_MODEL`                | 可选的固定 Codex 模型              | Codex 配置中的默认模型    |
| `CODEX_HOME`                 | Codex 配置和模型缓存目录           | `~/.codex`                |
| `SCHEDULED_TASK_CONCURRENCY` | 定时任务最大并发数                 | `2`                       |
| `DATA_DIR`                   | SQLite 与默认工作区的数据目录      | `data`                    |

修改 `WORKSPACE_DIR` 不会自动迁移已有数据。请先停止服务，将旧工作区移动到新位置并确保运行服务的系统账号拥有读写权限。

配置 `ROOT_PASSWORD` 后，服务会创建保留用户名 `root`；该密码只用于首次创建，之后可从侧边栏账户菜单修改并持久保存。服务仍会在启动时同步 `ROOT_EMAIL`。Root 可按用户名分组查看所有历史会话，并从文件树的用户一级目录访问所有工作区；其他用户的历史会话为只读。不要将真实 Root 密码提交到仓库。

## 生产部署

```bash
npm run build
NODE_ENV=production npm start
```

生产模式下 Express 同时提供 `dist` 静态文件和 API。建议使用 Nginx、Caddy 等反向代理：

- 启用 HTTPS；生产 Cookie 设置了 `Secure`，普通 HTTP 下不会发送。
- 将请求体大小和超时设置为能够容纳最长 500MB 的附件上传。
- 保持流式响应不被代理缓冲。
- 配置数据库和用户工作区的持久化存储及备份。

## 数据与会话

默认目录结构：

```text
data/
├── app.db
├── app.db-shm
├── app.db-wal
└── workspaces/
    └── <username>/
        └── <uploaded-files>
```

数据库保存 users、projects、sessions、messages、scheduled_tasks 和 scheduled_task_runs。所有会话、项目、任务与消息查询都会校验当前用户。Claude Code 会话通过 session ID 续接；Codex 会话保存 thread ID，并在后续请求中恢复同一线程。

未设置 `CLAUDE_MODEL` 时，服务会执行一次无工具、无会话持久化的轻量探测，从 Claude CLI 初始化事件读取实际模型；失败或超时后显示 `CLI default`。Codex 模型列表会读取 `CODEX_MODEL`、`$CODEX_HOME/config.toml` 和 `models_cache.json`，页面按后端分别展示可用模型。

工作区编辑器通过 `GET /api/workspace/file?path=...` 读取文件，通过 `PUT /api/workspace/file` 保存内容；文件管理接口位于 `/api/workspace/entry`、`/api/workspace/rename`、`/api/workspace/paste` 和 `/api/workspace/download`。接口只接受当前登录用户工作区内的路径，在线编辑上限为 5MB；聊天区上传的附件直接写入工作区根目录，文件区上传则按拖放目标目录写入，单文件上限均为 500MB。

网页发布通过 `/api/workspace/publications` 和 `/api/workspace/publish` 管理。单个 HTML 的公开入口为 `/:username/published/:pagePath?token=:token`；文件夹站点入口为 `/:username/published/:folderPath/?token=:token`，服务端自动读取根目录中的 `index.html`。缺少末尾 `/` 时会保留 token 并跳转到规范目录地址，避免相对资源解析错误。页面由全屏沙箱容器加载内部 token 资源路径，因此相对资源无需重复携带 query token，也不存在首次加载竞态。

## 流式事件

`POST /api/sessions/:id/messages` 返回 `application/x-ndjson`：

| 事件             | 用途                                         |
| ---------------- | -------------------------------------------- |
| `delta`          | 追加当前候选回答文本                         |
| `replace_answer` | 工具轮结束后撤回过程叙述，只保留确认后的正文 |
| `activity`       | Thinking、工具调用和工具结果                 |
| `question`       | 请求用户提交结构化答案                       |
| `model`          | 当前 CLI 实际模型                            |
| `metrics`        | 耗时及输入、输出、缓存 Token 统计            |
| `done` / `error` | 流正常结束或异常结束                         |

## 开发

```bash
npm run dev          # 同时启动 Web 与 API
npm run dev:web      # 仅启动 Vite
npm run dev:server   # 仅启动 Express
npm test             # 运行 Node 测试
npm run build        # TypeScript 检查并构建前端
npm start            # 启动生产服务
```

主要目录：

```text
src/                 React 页面、消息渲染、输入区与响应式样式
server/              认证、SQLite、上传、调度器、Claude/Codex CLI 与流事件解析
docs/images/         README 产品截图
data/                本地数据库和默认用户工作区（运行时生成）
Agent.md             后续开发代理的实现约束与验证清单
```

提交修改前至少运行：

```bash
npm test
npm run build
```

涉及 UI 时还应分别使用桌面视口和约 `390 × 844` 的手机视口验证登录、会话切换、消息发送、侧栏/抽屉和输入框。

历史 Codex Edit Files 若显示 `[object Object]`，可用本地日志修复工具。默认仅扫描；实际写入会先备份数据库和受影响记录，再按会话、工具执行时间及文件数量匹配原始补丁：

```bash
python3 scripts/repair_edit_history.py --db data/app.db --logs ~/.codex/sessions
python3 scripts/repair_edit_history.py --db data/app.db --logs ~/.codex/sessions --apply --backup-dir ~/.codex/backups
python3 -m unittest discover -s scripts -p 'test_repair_edit_history.py'
```

修复工具不会执行日志中的代码；动态补丁未记录最终内容时仅恢复文件列表，不推测历史差异。已修复的记录再次扫描不会重复修改。

## 安全边界

当前多用户能力提供的是**应用层的数据和目录隔离**，不是操作系统级沙箱。Claude Code 的 Bash 工具理论上可以访问运行服务账号有权限读取的其他路径。

面向公网或不受信任用户部署时，建议额外配置：

- 每用户独立容器或微虚拟机
- HTTPS、CSRF 防护、限流和登录风控
- 命令、文件路径与网络访问策略
- 上传文件扫描、磁盘配额和过期清理
- 审计日志、日志轮换与数据库备份

## 项目状态

项目仍处于快速迭代阶段，API、数据库结构和 UI 可能继续调整。升级前请备份 `DATA_DIR` 与 `WORKSPACE_DIR`。
