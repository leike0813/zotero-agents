<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/zh-CN/">在线文档站</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **仓库历史**：Zotero Agents 原名 **Zotero Skills**。旧仓库保留在 https://github.com/leike0813/Zotero-Skills，仅用于查阅历史版本与迁移记录。

---

<p align="center">
  <strong>用 AI Agent 驱动你的 Zotero 文献库。</strong><br/>
  <sub>把文献检索、阅读、整理、主题综合与写作准备沉淀为可审校、可复用的研究知识。</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/zh-CN/getting-started">
    <img src="https://img.shields.io/badge/快速开始-4_步上手-2ea44f?style=for-the-badge" alt="快速开始" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/下载安装-最新_Release-0366d6?style=for-the-badge" alt="下载" />
  </a>
</p>

---

Zotero Agents 把 AI Agent 直接带入 Zotero，让整个文献库变成一套端到端的研究工作台。论文不再只是一堆彼此孤立的 PDF：每一次精读、引用匹配、标签审校和主题梳理，都会以结构化、可溯源的形态留在你的文献库里。

你负责研究判断，琐碎的检索、提取和整理交给 Agent。运行一次**文献分析**，自动产出摘要、参考文献表、引文分析与文献评分四份笔记；用**文献搜索与入库**联网检索候选论文，经你确认后逐篇写入库中；按受控词表规整标签、核校修复书目元数据；用**深度阅读**生成可交互的 HTML 精读文档；再用**主题规划**和**主题综合**梳理奠基文献、方法分歧与研究空白，直接输出专题报告与演示幻灯片。

整套插件由四个子系统协同运转：

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **可插拔 Workflow** | **Assistant 侧边栏与工作区** | **Synthesis 文献综合工作台** | **Host Bridge 外部生态** |
| 业务逻辑以独立工作流包发布安装，插件本体零耦合，支持内置 Agent、ACP、Skill-Runner、HTTP 与本地流程 | 通过内置 Agent 或 ACP 围绕实时文献上下文对话、跟踪技能执行、分组切换模型并审批写操作 | 由内置 Rust 原生 Sidecar 驱动，承载引文图谱、规范索引、概念库、标签、主题报告/幻灯片与可选向量搜索 | 提供 `zotero-bridge` CLI、MCP Server、内置 Library Agent 技能包与 Hermes Librarian 常驻配置 |

---

## 快速导航

| 我想… | 从这里开始 |
| --- | --- |
| 安装插件并跑通第一个工作流 | → [4 步快速上手](#4-步快速上手) |
| 处理单篇论文（摘要、评分、翻译、精读） | → [核心工作流](#核心工作流) · [官方完整 Workflow 清单](#官方完整-workflow-清单) |
| 构建引文图谱、概念库、向量搜索与主题综述 | → [文献综合工作台](#文献综合工作台) |
| 在 Zotero 内围绕文献与 AI 对话 | → [Assistant 工作区与侧边栏](#assistant-工作区与侧边栏) |
| 接入外部 Agent（CLI、MCP、Library Agent、Hermes） | → [Host Bridge、MCP 与外部 Agent](#host-bridgemcp-与外部-agent) |
| 比较不同 Agent 引擎与 Token 成本 | → [AI 引擎与费用](#ai-引擎与费用) |
| 了解内部架构或参与本地开发 | → [架构概览](#架构概览) · [开发者文档](#开发者文档) |
| 阅读完整用户手册（9 种语言） | → [在线文档站](https://leike0813.github.io/zotero-agents/zh-CN/) |

---

## 安装与系统要求

### 系统要求

- [Zotero 7、9 或 10](https://www.zotero.org/download/)（版本 `≥ 7.0`）
- **内置 Agent（推荐）**：在 Zotero 内直接使用 ChatGPT 方案或模型服务 API Key，无需安装本机 Agent CLI 或单独的后端服务
- **ACP 后端（可选）**：本机已安装任意支持 ACP 的 Agent CLI，或具备 Node.js / npm 以通过 `npx` 启动预设
- **Skill-Runner 后端（可选）**：已部署 [Skill-Runner](https://github.com/leike0813/Skill-Runner) 实例（推荐 Docker）
- **MinerU PDF 解析（可选）**：[MinerU](https://mineru.net) API Token（或兼容的自建 HTTP 端点）

> **关于 Zotero 版本支持**：正式清单面向 Zotero 7 至 10。自动化实机门禁在 Windows x64 与 Linux x64 上固定验证代表版本 **7.0.32**、**9.0.6** 和 **10.0.1**；macOS Intel 与 Apple Silicon 提供非阻塞的 Zotero 10 正式 XPI smoke 证据。代表版本通过验证不意味着覆盖全部历史补丁版本。
>
> 开发版清单已允许 Zotero 11，11.0.1 实机验收尚未完成。已发布的插件和官方工作流仍要求 Zotero 10 或更早版本。

### 后端类型

| 后端类型 | 推荐度 | 适用场景 | 配置方式 |
| --- | --- | --- | --- |
| **内置 Agent** | 🥇 首选 | 在 Zotero 内连接 ChatGPT 方案或模型服务 API Key，无需安装本机 CLI 即可用于对话和兼容的工作流 | `Zotero → 设置 → Zotero Agents` → **打开内置 Agent 设置**（或后端管理器 → Built-in Agent） |
| **ACP** | 外部选项 | 直连本机 Agent CLI，内置 **38 个预设**（OpenCode、Codex、Claude Code、Gemini CLI、Hermes、Qwen Code、Copilot、Kilo、Cursor 等），支持托管 `npx` 缓存与按需目录隔离 | 后端管理器 → ACP → **从预设添加** |
| **Skill-Runner（Docker）** | 常驻外部选项 | 独立于 Zotero 生命周期的常驻服务，支持后台持续运行与局域网共享 | Docker Compose 启动后，在后端管理器填入 Base URL |
| **Skill-Runner（一键本地）** | 本地备选 | 随插件启停，关闭 Zotero 即终止所有进行中的任务 | 偏好设置中一键部署 |

> 内置 Agent 使用你的 ChatGPT 方案或模型服务 API Key，适用对应服务商的使用规则。此外，插件还内置了两种几乎零负担的后端类型：**Generic HTTP**（调用外部 HTTP API，如 **MinerU**，已提供 `MinerU Official` 一键预设）和 **Pass-Through**（纯本地操作，如笔记导入导出、文献 Bundle 迁移、标签合规审计）。

---

## 4 步快速上手

### 1️⃣ 安装插件

从 [Releases](https://github.com/leike0813/zotero-agents/releases) 下载 `.xpi` 文件 → Zotero `工具` → `附加组件` → ⚙️ → `从文件安装附加组件…` → 重启 Zotero。

### 2️⃣ 安装官方工作流包

插件本体是通用执行外壳，不硬编码具体业务逻辑。安装完插件后，先安装官方内容包：

- 在文献列表右键任意条目 → `Zotero Agents` → **安装官方工作流包**
- 或随时在 `Zotero → 设置 → Zotero Agents` 中安装与更新

官方内容包独立于插件发版，提供 `stable` / `beta` / `dev` 三个更新频道，插件启动时会自动检查更新。

### 3️⃣ 配置后端

**方案 A — 内置 Agent（推荐）**

打开 `Zotero → 设置 → Zotero Agents` → **打开内置 Agent 设置**（或 `工具 → 后端管理器 → Built-in Agent`）。选择 **使用 ChatGPT 方案** 并完成浏览器登录与方案确认，或选择 **使用 API Key**，选定服务并保存 API Key。如有需要可添加模型，再为会话和 Skill Run 选择默认模型，然后关闭设置。无需安装本机 Agent CLI。

**方案 B — 连接外部 ACP Agent**

打开 `工具` → `后端管理器` → **ACP** 标签页 → 点击 **从预设添加** → 选择你的 Agent（如 OpenCode、Codex、Claude Code、Gemini CLI、Kilo Code 等）→ 按需勾选 `使用 npx` 或 `隔离环境` → **保存**。

**方案 C — 配置 MinerU 用于 PDF 转 Markdown（可选，强烈推荐）**

在 [mineru.net](https://mineru.net) 注册并获取 API Token → 打开 `工具` → `后端管理器` → **Generic HTTP** 标签页 → **从预设添加 Generic HTTP 配置** → 选择 `MinerU Official` → 填入 Token → **保存**。

**方案 D — Docker 部署 Skill-Runner（需要后台常驻时）**

参考 [Docker 常驻部署指南](https://leike0813.github.io/zotero-agents/zh-CN/backends/skill-runner#推荐docker-常驻部署) 启动服务，再在后端管理器的 **SkillRunner** 标签页填入 Base URL。

### 4️⃣ 开始首次对话并运行工作流

从工具栏或 `工具 → 打开侧边栏` 打开侧边栏，保持在 **会话** 通道，选中一篇文献后向 **Zotero Agent** 提问，或直接询问当前文献库。尚未配置可用模型时，点击 **配置** 打开内置 Agent 设置。

随后右键一篇论文（或其 Markdown 附件）→ `Zotero Agents` → **文献分析**。提交前在运行设置中确认后端与模型。未显式选择后端时，支持内置 Agent 的工作流会在存在可用模型时优先使用它；已保存或显式选择的外部后端仍然可用。没有可用模型时，可从工作流内进入设置，配置完成后返回，未保存草稿会保留。执行完成后，该条目下会生成四份结构化笔记：**摘要（Digest）**、**参考文献（References）**、**引文分析（Citation Analysis）** 和 **文献评分（Literature Score）**。

> 完整的新手演练见 [快速开始文档](https://leike0813.github.io/zotero-agents/zh-CN/getting-started)。

---

## 核心工作流

日常高频能力均可直接从 Zotero 右键菜单或 Dashboard 触发：

| 工作流 | 功能说明 | 触发方式 |
| --- | --- | --- |
| **文献分析（Literature Analysis）** ⭐ | 一次产出**摘要**、**参考文献**、**引文分析**与**文献评分**四份笔记，支持自动级联标签规范化 | 右键论文 / `.md` → `文献分析` |
| **交互式文献解读（Literature Explainer）** | 多轮深度问答，回答附带原文依据与不确定性提示，结束后可沉淀为学习笔记 | 右键论文 → `文献解读` |
| **深度阅读（Literature Deep Reading）** | 生成独立的交互式 HTML 精读文档，整合章节解析、概念覆盖、引文上下文与库内背景 | 右键论文 → `深度阅读` |
| **文献翻译（Literature Translator）** | 保留学术排版与结构，配合术语表与质量门禁完成论文翻译 | 右键论文 → `文献翻译` |
| **文献元数据修复（Metadata Curator）** | 依据标识符与学术检索证据，核查并修复缺失或错误的书目元数据 | 右键条目 → `文献元数据修复` |
| **文献搜索与入库（Search & Ingest）** | 联网检索学术文献、经人工筛选确认后调研并批量写入 Zotero | Dashboard → `文献搜索与入库` |
| **标签词表 / 规范化 / 审计** | 交互式建立受控标签词表、自动规范与推断标签，或只读审计全库标签合规度 | Dashboard / 右键条目 |
| **主题规划与主题综合（Topic Synthesis）** | 增量规划候选主题，运行三步流水线（准备 → 核心增强 → 定稿），并随新文献增量更新 | Dashboard → `主题规划` / `创建或更新主题综合` |
| **文稿文献框架与研究材料包** | 交互生成 Introduction / Related Work 的 LaTeX 草稿，或打包导出含报告与原文证据的研究材料包 | Dashboard → `文稿文献框架` / `导出研究材料包` |
| **MinerU PDF 解析** | 调用 MinerU 将 PDF 转为结构化 Markdown 与图片附件 | 右键 PDF → `MinerU` |
| **笔记与文献 Bundle 迁移** | 批量导出/导入可编辑 Markdown 笔记，或通过 ZIP 跨 Zotero 实例迁移完整条目、附件与分析数据 | 右键条目 / Workflow 菜单 |

> **关于产物笔记**：文献分析的笔记由随条目保存的结构化数据渲染生成。直接在 Zotero 里编辑笔记 HTML 不会改写底层数据；如需修改，请使用 **导出笔记** → 编辑 Markdown → **导入笔记** 保持同步。

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="摘要笔记" width="100%" /><br/><sub>Digest — 文献摘要</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="参考文献笔记" width="100%" /><br/><sub>References — 参考文献</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="引文分析笔记" width="100%" /><br/><sub>Citation Analysis — 引文分析</sub></td>
</tr>
</table>
</p>

---

## 推荐研究流程

从零散 PDF 到成体系的文献综述，建议按以下顺序推进：

### 1. 建立受控标签词表

先运行 **Tag Bootstrapper**，让后续每一篇论文分析都能对齐同一套领域分类：

```text
Dashboard → Tag Bootstrapper → 与 Agent 交互定义研究领域的受控标签词表
```

### 2. 入库、核校与单篇分析

**文献分析**产出的结构化数据是下游引文图谱和主题综合的地基：

```text
导入 PDF（或通过「文献搜索与入库」批量检索入库）
  → 右键条目 → 文献元数据修复（可选，补全并修正题录信息）
  → 右键 PDF → MinerU（转为 Markdown，提取质量最佳）
  → 右键论文 → 文献分析
     ├── 自动生成摘要 + 参考文献 + 引文分析 + 文献评分
     └── 若已开启，自动级联执行标签规范化
```

### 3. 引文去重与图谱构建

积累一定数量的已分析文献后：

```text
打开 Synthesis Workbench → 索引（Index）
  → 刷新 Reference Sidecar 并运行 Advance Matching（引文去重与匹配）
  → 进入审阅（Review）页面确认或驳回不确定的匹配，并点击「应用」
  → 打开图谱（Graph）查看引文网络、PageRank 与前沿度指标
```

### 4. 主题规划与专题综合

把已分析文献组织成清晰的研究主题并生成深度综述：

```text
Dashboard → 主题规划（Topic Planner，可选：将库内文献增量聚类为规划主题与主题图关系）
  → Dashboard → 创建主题综合（已有主题出现新文献时，改用「更新主题综合」）
  → Agent 自动执行三步流水线（准备 → 核心增强 → 定稿）
  → 在 Synthesis Workbench → 主题（Topics）打开阅读器或 Topic Slides 演示视图
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Topic 综合 — 概览页面" width="640" />
</p>

### 5. 写作起草或打包研究材料

```text
选定相关主题与已分析文献
  → Dashboard → 文稿文献框架 → 与 Agent 协同生成 Introduction 与 Related Work 的 LaTeX 草稿
  → 或运行「导出研究材料包」→ 一键导出报告、元数据、核心原文与分析证据包
```

### 更多实用场景

<details>
<summary><b>针对单篇论文深度追问 — 交互式文献解读</b></summary>

右键论文 → `文献解读`。侧边栏会打开交互对话，回答均经过原文证据核验，不确定处会显式标记；讨论结束后可直接生成学习笔记挂载到该条目下。

</details>

<details>
<summary><b>以库内文献为上下文自由对话 — ACP Chat</b></summary>

选中一篇或多篇论文 → 打开侧边栏 **ACP Chat** → 选择任意已配置的 ACP 后端与模型 → 自由提问。Host Bridge 会自动提供结构化文献上下文。

</details>

<details>
<summary><b>跨论文与主题的语义检索 — 向量搜索（Vector Search）</b></summary>

在 `设置 → Zotero Agents` 中配置 Embedding 连接（支持 6 类协议、13 个预设，包含主流 OpenAI 兼容服务及本地 Qwen3 模型）→ 打开 `Synthesis Workbench → 向量搜索` → 构建索引后即可对论文和主题章节进行词法 + 语义混合检索。

</details>

<details>
<summary><b>合集智能归集与全库标签合规体检</b></summary>

使用 **Collection Collector** 按合集主题筛选库内文献，经你审核后归入对应合集；随时运行 **Tag Auditor** 检查全库标签与受控词表的一致性，且不会静默修改条目元数据。

</details>

---

## 官方完整 Workflow 清单

<details>
<summary>展开查看全部 21 个官方工作流 + 调试探针</summary>

采用 Skill-Runner 契约的工作流可在**内置 Agent、ACP 或 Skill-Runner 后端**上运行——提交前在运行设置中选择具体后端、模型与模式即可。下表的「支持后端」列列出各工作流的外部后端选项。

### 文献处理

| Workflow | 支持后端 | 说明 |
| --- | --- | --- |
| **文献分析（Literature Analysis）** ⭐ | `ACP / Skill-Runner` | 生成摘要、参考文献、引文分析与文献评分四份笔记，支持级联标签规范化 |
| **文献解读（Literature Explainer）** | `ACP / Skill-Runner` | 有状态多轮论文问答，带证据核验与学习笔记导出 |
| **深度阅读（Literature Deep Reading）** | `ACP / Skill-Runner` | 生成独立交互式 HTML 精读文档，整合概念、引文上下文与库内背景 |
| **文献翻译（Literature Translator）** | `ACP / Skill-Runner` | 结合术语表与质量门禁翻译学术文献，保留原有结构 |
| **文献元数据修复（Metadata Curator）** | `ACP / Skill-Runner` | 结合标识符与学术检索证据审计并修复书目元数据 |
| **文献搜索与入库（Search & Ingest）** | `ACP / Skill-Runner` | 检索学术文献、筛选候选、并行调研获批论文并串行入库 Zotero |
| **MinerU** | `Generic HTTP` | 将 PDF 附件解析为结构化 Markdown 与图片资源 |

### 综合与写作

| Workflow | 支持后端 | 说明 |
| --- | --- | --- |
| **主题规划（Topic Planner）** | `ACP / Skill-Runner` | 增量梳理当前文献库，生成规划主题（Planned Topics）与主题图关系 |
| **创建主题综合（Create Topic Synthesis）** | `ACP / Skill-Runner` | 三步 Sequence（准备 → 核心增强 → 定稿），产出完整主题综合 |
| **更新主题综合（Update Topic Synthesis）** | `ACP / Skill-Runner` | 基于当前范围与文献变更状态增量更新已有主题 |
| **文稿文献框架（Manuscript Literature Framing）** | `ACP / Skill-Runner` | 基于选定主题与证据交互生成 Introduction 与 Related Work 的 LaTeX 草稿 |
| **导出研究材料包（Export Research Bundle）** | `ACP / Skill-Runner` | 按文稿意图自动汇聚主题报告、元数据、核心原文与分析 payload 导出为便携包 |

### 整理与工具

| Workflow | 支持后端 | 说明 |
| --- | --- | --- |
| **标签词表初始化（Tag Bootstrapper）** | `ACP / Skill-Runner` | 基于库内文献与 Agent 交互建立受控标签词表 |
| **标签规范化（Tag Regulator）** | `ACP / Skill-Runner` | 按受控词表规范既有标签，并推断新标签送审 |
| **标签审计（Tag Auditor）** | `Pass-Through` | 只读审计全库标签与受控词表的合规情况 |
| **合集归集（Collection Collector）** | `ACP / Skill-Runner` | 按合集语义筛选库内文献，经确认后加入目标合集 |
| **添加摘要代表图（Add Digest Representative Image）** | `Pass-Through` | 从已分析文献的提取图片中挑选并挂载为摘要代表图 |
| **笔记导出（Export Notes）** | `Pass-Through` | 批量将生成笔记导出为可编辑的外部 Markdown 文件 |
| **笔记导入（Import Notes）** | `Pass-Through` | 导入修改后的外部 Markdown 文件并更新对应 Zotero 笔记 |
| **文献 Bundle 导出（Export Literature Bundle）** | `Pass-Through` | 将选中条目、合集或整库及其附件、笔记与分析数据打包为单个 ZIP |
| **文献 Bundle 导入（Import Literature Bundle）** | `Pass-Through` | 校验文献 Bundle ZIP 并将条目、附件与笔记协调导入目标文献库 |

### 调试诊断

| Workflow | 支持后端 | 说明 |
| --- | --- | --- |
| **Debug Probe** | 多种 | 一组调试探针，用于验证序列交接、apply 合约、交互选择、Host Queue 与 Host Bridge 连通性 |

</details>

---

## 文献综合工作台

核心工作流帮你读透单篇论文，**文献综合工作台（Synthesis Workbench）** 则把单篇产出组织成持续增长的知识网络。

底层引擎已全面由 **XPI 内嵌的七平台 Rust 原生 Sidecar** 承接。参考文献扫描、图谱重建、向量索引与 WebDAV 同步均在 Zotero UI 线程之外以持久化 **Public Maintenance Operation** 方式运行，提供明确的进度反馈、取消、重试与恢复控制；重启后未完成任务需显式继续，不会静默重放外部副作用。

工作台以完整的 Workspace Tab 形式打开，包含 **8 个主导航面** 以及 **主题阅读器（Reader）**：

| 视图 | 功能 |
| --- | --- |
| **首页（Home）** | 文献库概览：库洞察卡片、同步与维护状态面板、待审阅摘要与热门主题入口 |
| **主题（Topics）** | 主题全生命周期管理（创建 / 更新 / 检索 / 浏览），支持图、网格、列表三种视图 |
| **概念（Concepts）** | 概念知识库：概念 / 义项 / 别名 / 关系四层结构，可叠加到主题图与阅读器 |
| **图谱（Graph）** | 引文图谱可视化（力导向 / 径向 / 连通分量布局），支持主题过滤、PageRank/前沿度分析与独立 HTML 导出 |
| **索引（Index）** | 规范参考文献索引：论文注册表、引用绑定、全局检索与合并 / 去重 / 重定向 |
| **向量搜索（Vector Search）** | 可选的语义与混合检索工作台：跨论文与主题章节搜索，支持 6 类 Embedding 协议、13 个预设（含本地 Qwen3 模型）与索引维护 |
| **标签（Tags）** | 受控标签词表管理与 AI 标签建议审批（提升入词表 / 丢弃） |
| **审阅（Review）** | 统一审阅中心：引用匹配、概念提案与主题图关系的逐条或批量审批与应用 |

点开任意主题即可进入 **主题阅读器（Reader）**，包含 8 个结构化分栏（*概览*、*分类体系*、*核心论断*、*对比*、*未来方向*、*覆盖度*、*参考文献*、*完整报告*），支持切换 **Topic Slides 演示模式**，并可将主题报告、幻灯片与引文图谱**导出为独立离线 HTML**。

工作台内置 **WebDAV 持久化资产同步**，以确定性资产包的形式在多设备间同步标签词表、主题综合、概念知识库与已确认绑定，不直接拷贝运行中的 SQLite 数据库文件。

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Synthesis 工作台首页" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="引文图谱" width="100%" /></td>
</tr>
</table>

---

## Assistant 工作区与侧边栏

无需切出 Zotero，即可在侧边栏与工作区通过三种模式与 Agent 协作，配备**按提供方分组的可搜索模型选择器与收藏夹**、**静默执行模式**、可折叠状态头卡以及结构化写权限审批：

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — 围绕实时文献库上下文的持续对话</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — 全程跟踪本地 ACP Agent 工作流、转写与审批</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — 监控并与托管式 Skill-Runner 任务交互</sub></td>
</tr>
</table>

---

## Host Bridge、MCP 与外部 Agent

Zotero 启动后，插件会自动运行本地 **Host Bridge** 服务，让外部 AI 工具（Codex、OpenCode、Claude Code、Hermes、自定义脚本或自动化流水线）安全地读写你的文献库、查询 Synthesis 索引并触发工作流。

| 能力 | 说明 |
| --- | --- |
| **文献库与全文访问** | 读取条目、笔记、附件、标签、合集，支持词法搜索与受授权的原生全文获取 |
| **工作流与队列控制** | 通过原生 Host Queue 发现、校验、触发并监控 Zotero 工作流 |
| **Synthesis 查询** | 查询引文图谱、规范参考文献、概念库、主题、标签以及词法/语义证据 |
| **MCP Server** | 内嵌 MCP 服务，将 **100 项公开能力**镜像为结构化 MCP 工具 |
| **原生 CLI（`zotero-bridge`）** | 提供 **146 个子命令**，随七平台预编译 Rust 二进制发布（`win32-x64`、`darwin-x64`、`darwin-arm64`、`linux-x86`、`linux-x64`、`linux-arm`、`linux-arm64`） |
| **本地安全边界** | Token 认证 + Zotero 侧写操作审批 + 作用域句柄，文献数据不离开本机 |

```mermaid
graph TD
    Agent([外部 Agent <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP（认证 + 审批）"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero 宿主进程]
        HB --> API[文献库与队列 API <br/> 条目 / 笔记 / 附件 / 工作流]
        HB --> Synth[Synthesis 原生 Sidecar <br/> 引文图谱 / 索引 / 概念 / 主题 / 检索]
        HB --> MCP[MCP Server <br/> 100 项公开能力镜像]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### 三层面向 Agent 的发布面

Host Bridge 将外部接入划分为三层，方便按需控制自动化程度：

| 层级 | 发布面 | 职责 |
| --- | --- | --- |
| **Minimum（机制层）** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/zh-CN/backends/host-bridge) | 原生 `zotero-bridge` CLI 与离线机器可读契约（`surface describe` / `surface search`） |
| **Generic（任务层）** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/zh-CN/backends/zotero-library-agent) | 随 XPI 内置的 6 个研究任务 Skill 组合包（协调器 + 查询 / 获取 / 分析 / 综合 / 整理） |
| **Hosted（常驻层）** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/zh-CN/backends/hermes-profiles) | 面向 Hermes 的常驻 Librarian Profile，自带本地索引缓存、运行看护、通知同步与定时维护 |

---

## 可插拔的 Workflow 引擎

插件本体是一个**通用执行外壳**，所有具体业务流程均由外部工作流包提供：

- **独立内容包分发**：官方工作流通过 Content Package 在 `stable` / `beta` / `dev` 三个频道独立发布更新，无需等待插件发版
- **声明式清单与 Hook**：使用 `workflow.json` 声明元数据、参数和 `validateSelection` 规则，配合轻量级 `preflight` / `buildRequest` / `applyResult` 脚本
- **Sequence 编排**：多步 Skill 顺序串联，支持文件交接、工作区隔离与失败恢复
- **多后端路由**：同一套 Skill-Runner 契约工作流可在内置 Agent、ACP 与 Skill-Runner 之间自由切换，并兼容 Generic HTTP 与 Pass-Through
- **11 种界面与工作流语言**：完整支持 `en-US`、`zh-CN`、`zh-TW`、`fr-FR`、`ja-JP`、`de`、`es-ES`、`pt-BR`、`ko-KR`、`it-IT`、`ru-RU`

> 编写自定义工作流请参考 [自定义 Workflow 开发指南](https://leike0813.github.io/zotero-agents/zh-CN/workflows/custom/)。

---

## 内置 Markdown 阅读器

在 Zotero 中**双击任意 `.md` 附件**即可直接打开内置阅读器，无需跳出到外部编辑器。

| 功能 | 说明 |
| --- | --- |
| **大纲导航** | 自动解析 `h1`–`h4` 标题层级，左侧边栏一键跳转 |
| **全文搜索** | 关键词检索与命中高亮 |
| **数学公式** | KaTeX 渲染行内与块级 LaTeX 公式 |
| **代码高亮** | `highlight.js` 支持主流编程语言语法高亮 |
| **阅读调节** | 12px–24px 字号可调，支持窄栏（860px）与宽栏（1160px）切换 |
| **快捷操作** | 复制 Markdown 原文或文件路径，或一键交由系统默认应用打开 |
| **自动主题** | 跟随 Zotero 亮色 / 暗色主题自动切换 |

阅读器基于 `markdown-it` 渲染并内置 HTML 净化；若更习惯外部编辑器，可在偏好设置中关闭，恢复系统默认打开方式。

<p align="center">
  <img src="assets/markdown-reader.png" alt="内置 Markdown 阅读器" width="640" />
</p>

---

## AI 引擎与费用

本插件不绑定任何 AI 服务商。你可以在 Zotero 内用内置 Agent 连接 ChatGPT 方案或模型服务 API Key，也可以通过外部后端连接自己的 Agent 订阅、Coding Plan、免费额度或 API Key——**无中间商，无 per-token 加价**。后端管理器内置 **38 个 ACP 预设**，覆盖主流 Coding Agent 与命令行工具。

### 担心 Token 费用过高？

所有官方 Skill 都围绕结构化输出契约和校验门禁做了专门打磨，**较轻量的模型乃至本地部署的模型也能给出稳定、可用的结果**，日常处理文献并不需要一直使用最贵的旗舰模型。

### 费用参考

| 方案 | 费用 | 说明 |
| --- | --- | --- |
| **Kilo Code Auto Free** | 免费 | 内置 Auto Free 模式，自动路由至可用免费模型，无需 API Key 或账号 |
| **OpenCode Zen / OpenRouter 免费模型** | 免费 | OpenCode Zen 内置免费模型，OpenRouter 也提供免费层模型（限速但零费用） |
| **DeepSeek V4 Flash** | 约 ￥2 / 篇 | 按量计费，单篇完整的文献分析通常低于 ￥2 |
| **Coding Plan** | 包月固定价 | 若持有按次计费的 Coding Plan（如百炼、智谱等），通过 Coding Agent 调用可低成本批量处理文献 |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | \$10/月（首月 \$5） | 充裕的 DeepSeek V4 Flash 额度；通过[此链接](https://opencode.ai/go?ref=SZDFT9GZKW)订阅，你和作者各获 $5 抵扣 |

### 免费方案的局限性

| 限制 | 实际情况 |
| --- | --- |
| **速率限制** | 随上游负载波动，通常限制在每分钟 5–20 次请求，批量跑多篇论文会明显变慢 |
| **并发限制** | 通常仅支持单并发，同时提交多个工作流容易排队或报错 |
| **模型可用性** | 高峰期免费池可能耗尽，出现“模型不可用”或“容量已满”提示 |
| **模型轮换** | 服务商可能静默切换底层免费模型，导致不同批次输出质量有波动 |
| **无 SLA** | 免费层不提供可用性承诺 |

> 如果需要稳定的批量处理能力，低成本付费方案（如 OpenCode Go 或 Coding Plan）省下的时间远超单篇开销。

### 常用引擎对比

| 引擎 | 适合场景 | 费用 | 推荐度 |
| --- | --- | --- | --- |
| **Codex** | 综合表现均衡，兼顾速度与分析质量，支持思维流式展示 | 免费版（模型受限）/ 付费 | ⭐⭐⭐ 首选 |
| **Kilo Code** | 内置 Auto Free 模式并支持 XDG 配置隔离，也可接入付费 API Key | **免费**（Auto Free）/ 付费 | ⭐⭐⭐ 优秀免费方案 |
| **OpenCode** | 搭配 Qwen3.5-Plus / Kimi-K2.5 / GLM-5 处理文献表现突出，支持 Zen 免费层、OpenRouter 与 [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | 免费（Zen / OpenRouter）或低成本（Go） | ⭐⭐⭐ 强推 |
| **Qwen Code** | 阿里生态用户，适合搭配百炼 Coding Plan | 视 Plan 而定 | ⭐⭐ 可选 |
| **Gemini CLI** | 轻量级或探索性任务 | 提供免费额度 | ⭐ 常规 |
| **Claude Code** | 指令遵循精度高，但批量处理效率与成本相对偏高 | 付费 | 按需选择 |

> 完整 38 个 ACP 预设说明见 [ACP 后端配置](https://leike0813.github.io/zotero-agents/zh-CN/backends/acp)，托管引擎说明见 [Skill-Runner 引擎系统](https://leike0813.github.io/zotero-agents/zh-CN/backends/skill-runner#引擎系统)。

---

## 架构概览

<details>
<summary>展开架构图</summary>

```mermaid
flowchart TD
    Trigger([用户 / 外部触发: 右键菜单 · Dashboard · 侧边栏 · Host Bridge]) --> Context[选择上下文]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Workflow 引擎]

    subgraph Metadata [解耦内容包]
        Manifest[workflow.json + hook 脚本]
        Config[后端路由: 内置 Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Provider 注册中心] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[解析 Provider]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(任务队列 <br/> FIFO + 并发控制)]

    Queue --> RunType{执行类型}
    RunType -->|Single| Single[Single Run]
    RunType -->|Sequence| Seq[Sequence Run]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero Host Handlers <br/> 笔记 · 标签 · 附件 · 条目]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis Sidecar <br/> SQLite · 引文图谱 · 主题 · 向量索引]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**核心原则**：Zotero 文献库始终是条目事实的唯一来源；工作流包声明具体领域逻辑；插件本体负责编排执行与权限审批；内置 Rust Sidecar 负责 Synthesis 持久化与重计算。

</details>

---

## 当前边界与注意事项

| 领域 | 当前状态 |
| --- | --- |
| **Zotero 平台验证矩阵** | Windows x64 与 Linux x64 的阻塞 CI 覆盖 Zotero 7.0.32、9.0.6 与 10.0.1；macOS Intel / Apple Silicon 的 Zotero 10 为非阻塞正式 XPI smoke 证据 |
| **向量检索（可选能力）** | Embedding 配置（6 类协议、13 个预设）、本地向量索引与混合检索已实现，未配置前默认关闭；真实在线服务商与大规模冷盘性能基准仍在持续完善 |
| **WebDAV 同步** | 通过确定性资产包跨设备同步，不直接复制运行期 SQLite；建议以手动同步为主，并定期备份 `<Zotero Data>/zotero-agents/` |
| **超大规模文献库** | Rust Sidecar 已将重计算移出 UI 线程，万级条目规模的深度性能基准与调优仍在持续推进 |

> 遇到问题或边界情况，欢迎在 [GitHub Issues](https://github.com/leike0813/zotero-agents/issues) 反馈。

---

## 开发者文档

<details>
<summary>展开本地开发指南与文档索引</summary>

### 环境要求

- **Node.js ≥ 24**（见 `package.json` `engines.node`）
- **Rust 工具链**（本地构建 Synthesis Sidecar、`zotero-bridge` CLI 或 Windows ACP WebSocket Bridge 时需要）
- 在 `.env` 中配置本机 Zotero 路径与开发 profile（用于实机调试与 Zotero E2E）

### 常用命令

```bash
npm install               # 安装依赖
npm start                 # 监听源码构建 + 自动托管 Mock Skill-Runner + 启动 Zotero
npm run start:direct      # 直接使用已构建产物启动 Zotero（不监听、不启动 Mock）
npm run harness:ui        # 启动浏览器只读 UI Harness（http://127.0.0.1:5177，无需 Zotero）
npm run lint:check        # Prettier + ESLint 检查
npm run test:node         # 分片运行 Node 单元与契约测试（快速本地回归）
npm run test:lite         # 真实 Zotero lite 回归（core / ui / workflow）
npm run test:full         # 完整 Zotero 回归 + System E2E
npm test                  # 完整常规门禁（治理 + native stage1 + Node + Rust + Zotero full/E2E）
npm run build             # freshness 核验 + 内嵌帮助文档 + 插件/XPI 构建 + 全量类型检查
```

完整分组脚本说明见 [package.json](package.json) 中的 `scriptComments`（维护者入口在前，Agent/内部入口在后）。

### 架构与开发文档索引

| 文档 | 说明 |
| --- | --- |
| [架构流程](docs/architecture-flow.md) | 端到端执行管线总览 |
| [开发指南](docs/dev_guide.md) | 核心模块、配置模型与执行链路 |
| [工作流组件](docs/components/workflows.md) | Manifest Schema、hooks、`validateSelection` 与执行语义 |
| [Provider 组件](docs/components/providers.md) | Provider 契约体系与请求类型 |
| [ACP 后端预设](docs/components/acp-backend-presets.md) | 38 个 ACP 预设、托管 `npx` 缓存与环境隔离规则 |
| [Host Bridge CLI 手册](docs/host-bridge-cli.md) | 连接方式、子命令、句柄、审批与协议细节 |
| [Host Bridge Agent 发布面](docs/components/host-bridge-agent-surfaces.md) | 三层 Agent-facing 架构与内容治理 |
| [Synthesis 层设计](docs/synthesis-layer/README.md) | Rust 原生 Sidecar、领域模型、引文图谱、概念库、向量检索与 WebDAV |
| [测试框架](docs/testing-framework.md) | 双运行环境、Node 分片、深度压力探针与 CI 门禁 |
| [Zotero E2E 指南](docs/dev/zotero-e2e.md) | 实机 E2E 配置、压力测试与原生崩溃取证 |

</details>

---

## 用户文档

完整的使用手册托管在在线文档站：[https://leike0813.github.io/zotero-agents/zh-CN/](https://leike0813.github.io/zotero-agents/zh-CN/)（支持 9 种语言）。

涵盖安装、官方内容包、内置 Agent / ACP / Skill-Runner / Generic HTTP 后端配置、后端管理器、全部官方工作流、Dashboard、侧边栏、Synthesis 文献综合工作台、向量搜索、WebDAV 同步、Host Bridge / MCP / Hermes Librarian、偏好设置与自定义 Workflow 开发。

---

## 许可证

[AGPL-3.0-or-later](LICENSE)

## 致谢

- 基于 [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) 构建
- 使用 [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- 受益于 [@windingwind](https://github.com/windingwind) 的 Zotero 插件生态支持
