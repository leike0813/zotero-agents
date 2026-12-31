# 快速开始

## 1. 安装官方 Workflow 包

插件本身不含业务逻辑。安装插件后，先安装官方内容包（Workflow 包）：

1. 在任意 Zotero 条目上右键 → **Zotero Agents** → **📦 安装官方 Workflow 包**
2. 等待下载和安装完成
3. 安装成功后可在 Dashboard 中看到所有官方 Workflow

也可以随时在 **Zotero → 设置 → Zotero Agents** 中安装或更新官方包。

官方内容包通过 `stable` / `beta` / `dev` 三个频道独立发布，插件启动时会自动检查更新。

## 2. 配置后端

### 内置 Agent（推荐）

无需安装本机 Agent CLI 或单独的后端服务。内置 Agent 在 Zotero 内直接连接模型服务，可使用 ChatGPT 方案或 API Key。

1. 打开 **Zotero → 设置 → Zotero Agents**，点击 **打开内置 Agent 设置**（或 **工具 → 后端管理器 → Built-in Agent**）
2. 在 **开始使用** 中，选择 **使用 ChatGPT 方案** 并完成浏览器登录与方案确认，或选择 **使用 API Key**，选定服务并保存 API Key
3. 如有需要添加模型，再为会话和 Skill Run 选择默认模型，然后关闭设置窗口

对话、工作流与连接测试会消耗 ChatGPT 方案额度或产生模型服务费用。

外部后端仍可在后端管理器中配置：

### ACP 后端

如果你已经在用兼容 ACP 的 Agent，可以直接选用对应预设。添加前先查看该预设需要安装哪些工具，以及是否需要登录。

1. 打开 **工具 → [后端管理器](#doc/backends%2Fbackend-manager)**
2. 切换到 **ACP** Tab
3. 从 **Add from Preset** 下拉菜单选择你的 Agent 工具（Codex / OpenCode / Claude Code 等）
4. 预置自动填充命令，点击右下角 **保存**

**首次使用 Agent 工具？** 请参照对应工具的官方文档完成安装：

| Agent | 安装指引 |
|-------|---------|
| **OpenCode** | [opencode.ai 文档](https://opencode.ai/docs) |
| **Codex** | [OpenAI Codex 文档](https://platform.openai.com/docs) |
| **Claude Code** | [Anthropic 文档](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Google 文档](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [阿里云文档](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ 详见 [ACP 后端配置](#doc/backends%2Facp)

### MinerU 后端（用于 PDF 解析）

MinerU workflow 可以将 PDF 转为 Markdown，是后续所有文献分析的最佳前置步骤。配置很简单：

1. 访问 [mineru.net](https://mineru.net) 注册账号，在 **API → API 管理** 获取 API Token
2. 打开 **工具 → [后端管理器](#doc/backends%2Fbackend-manager)**
3. 切换到 **Generic HTTP** Tab，点击 **从预设添加 Generic HTTP Profile**，选择 `MinerU Official`
4. 将令牌占位符替换为 API Token，并保持认证方式 `bearer`、超时 `600000`
5. 点击右下角 **保存**

→ 详见 [MinerU 使用文档](#doc/workflows%2Fmineru)

### 备选：Docker 部署 Skill-Runner

如果需要后台持续执行或局域网共享，可以 [Docker 部署 Skill-Runner](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment)。部署后在 SkillRunner Tab 中添加后端实例。

> 详细的对话操作指南参见 [后端管理器](#doc/backends%2Fbackend-manager)。

## 3. 首次对话与工作流

### 开始首次对话

从工具栏或 **工具 → 打开侧边栏** 打开侧边栏。在 **会话** 中选择 **Zotero Agent**，必要时在工具栏选择默认模型，选中一篇文献后直接提问。尚未配置可用模型时，点击 **配置** 打开内置 Agent 设置。

### 运行第一个工作流

右键一篇论文（或其 `.md` 附件）→ **Zotero Agents → 文献分析**。提交前在运行设置中确认后端与模型。未显式选择后端时，支持内置 Agent 的工作流会在存在可用模型时优先使用它；已保存或显式选择的外部后端仍然可用。没有可用模型时，可从工作流内进入设置，配置完成后返回，未保存草稿会保留。完整运行会创建或更新四个笔记：**摘要**、**参考文献**、**引文分析** 与 **文献评分**。

## 4. 完整操作流程

以下是一个从零到一的完整流程，建议按顺序逐步体验。首先，在文献库中挑选一篇有 PDF 附件的文献。

### 第一步：PDF → Markdown（MinerU）

右键这篇文献（或直接右键其 PDF 附件），选择 **Zotero Agents → MinerU**。稍作等待后，PDF 同目录下会生成一篇 `.md` 格式的论文原文。

### 第二步：体验内置 Markdown 阅读器

在 Zotero 附件列表中找到刚生成的 `.md` 文件，**双击即可在内置阅读器中打开**——支持大纲导航、搜索、数学公式和代码高亮渲染。如果不习惯内置阅读器，可以在偏好设置中关闭，改回系统默认打开方式。

→ 详见 [内置 Markdown 阅读器](#doc/markdown-reader)

运行 workflow 前，先在其运行设置中确认后端、模型和模式。首次使用 MinerU 时，先处理一篇论文并打开生成的 Markdown 附件确认成功，再批量处理。

### 第三步：执行文献分析

右键这篇文献（或直接右键 `.md` 附件），选择 **Zotero Agents → 文献分析**。完整运行会生成四份产物，并在条目下创建或更新四个笔记：

| 笔记 | 内容 |
|------|------|
| **Digest** | 文献摘要——研究背景、方法、结果和结论 |
| **References** | 结构化参考文献——表格形式的引用清单 |
| **Citation Analysis** | 引文分析报告——引用上下文和引用意图分类 |
| **Literature Score** | 论文评分——总分、置信度和评分维度 |

四项有效产物都已存在时，workflow 会跳过；若仅评分缺失或无效，只重新生成评分，其余笔记保持不变；若前三项任一缺失，则运行完整分析。

→ 详见 [文献分析](#doc/workflows%2Fliterature-analysis)

### 第四步：交互式文献解读

如果对这篇文献有任何疑问，右键选择 **Zotero Agents → 文献解读**。侧边栏会打开聊天面板，你可以与 Agent 围绕文献内容自由对话。回答会对照来源证据核验，引用和不确定性标记便于你查看依据并判断可信度。需要保留学习笔记时，在对话中提出。

→ 详见 [文献解读](#doc/workflows%2Fliterature-explainer)

### 第五步：深度阅读

当你需要全面、系统地精读一篇重要论文时，右键选择 **Zotero Agents → 深度阅读**。Agent 会产出一份精美的独立 HTML 文档——包含章节分析、关键概念、参考文献和双语翻译。叠加你的文献库信息后（如有），这份文档还会携带领域研究脉络、相关概念和关键问题等更丰富的内容。

→ 详见 [深度阅读](#doc/workflows%2Fliterature-deep-reading)

### 第六步：Topic 综合——从单篇到全局

当文献库拥有一定规模，且相关文献都已经执行过文献分析和标签规范化之后，就可以创建 Topic 综合了。

从 Dashboard 运行 **Create Topic Synthesis**，输入想研究的问题。报告生成后，打开其中的参考文献，核对每个判断由哪些论文支持，以及哪些问题在当前文献库中还缺少证据。

→ 详见 [Topic 综合创建](#doc/workflows%2Ftopic-synthesis)

## 下一步

- **批量化处理**：对库内文献批量执行 [文献分析](#doc/workflows%2Fliterature-analysis)，为 Synthesis 打基础
- **标签体系**：用 [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) 创建受控词表，让元数据更规范
- **图谱探索**：在 [Synthesis Workbench](#doc/synthesis%2Findex) 中可视化你的引文网络
- **自定义开发**：参考 [自定义 Workflow](#doc/workflows%2Fcustom%2Findex) 创建专属工作流
- **反馈问题**：在 [GitHub](https://github.com/leike0813/zotero-agents/issues) 或 [Gitee](https://gitee.com/leike0813/zotero-agents/issues) 报告问题
