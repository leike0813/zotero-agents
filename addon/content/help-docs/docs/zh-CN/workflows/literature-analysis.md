# 文献分析

## 用途

从 PDF 或 Markdown 附件生成文献摘要、参考文献列表、引文分析报告和论文评分。

**Literature Analysis 是 Agentic 文献管理的核心** — 所有入库文献都应该运行一次此 workflow。它会为每篇文献建立结构化的知识基础，后续的引文图谱、Topic 综合等高阶功能都依赖此 workflow 的产出。

该 workflow 通过运行设置所选的 Skill-Runner 或 ACP 后端调用 `literature-analysis` skill，对学术文献进行结构化分析。

:::tip 最佳实践
- **先提取 Markdown**：在执行文献分析前，建议先用 [MinerU](#doc/workflows%2Fmineru) 将 PDF 转为 Markdown。Markdown 原文能显著提升 AI 对论文结构的理解质量。
- **先初始化标签词表**：建议在首次执行文献分析前，先运行 [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) 初始化一个受控标签词表。这样分析流程中的自动标签规范化才能发挥最大效果。
:::

## 适用场景

- 阅读新论文时快速获取核心内容摘要
- 收集文献的完整参考文献列表
- 分析论文的引文上下文和引用意图

## 输入约束

| 约束类型 | 说明 |
|---------|------|
| 输入单元 | 附件（attachment） |
| 接受类型 | `text/markdown`、`text/x-markdown`、`text/plain`、`application/pdf` |
| 每父条目限制 | 最多 1 个附件 |
| 来源选择 | 同时选中父条目与附件时以父条目为准。优先 Markdown；同类文件按 `createdAt` 最早、文件名稳定排序。多个 Markdown 中，与最早 PDF basename 相同者优先，否则取最早 Markdown；无 Markdown 时取最早 PDF。每个父条目只处理一个来源。 |

### 触发方式

- 需要指定确切来源时，直接选中一个 PDF 或 Markdown 附件
- 选中父条目时按上述规则确定来源；每个父条目只处理一个附件

## 运行过程

```
1. 构建请求
   └── 上传源文件到所选的 Skill-Runner 或 ACP 后端
       └── 调用 skill_id: "literature-analysis"

2. 后端处理
   └── 解析文档内容
       └── 生成四个输出：
           ├── digest.md          (文献摘要)
           ├── references.json    (参考文献列表)
           ├── citation_analysis.json (引文分析)
           └── literature_score.json (论文评分)

3. 返回结果
   └── 下载 bundle (zip)
       └── 包含 result.json 和 artifacts/
```

### 执行方式

全自动，无需用户干预。提交后等待完成即可。

### 跳过与补跑

- 四项有效产物都已存在时，跳过执行。
- 摘要、参考文献和引文分析都已存在，但评分缺失或无效时，只重新生成评分；前三份笔记保持不变，也不运行标签规范化。
- 前三项任一缺失时，运行完整分析。

### 执行模式

- `execution.mode`: `auto` — 自动执行，无需用户干预
- `skillrunner_mode`: `auto` — 非交互模式

## 预估耗时

| 场景 | 预估耗时 |
|------|---------|
| 参考文献格式规范 | 6-10 分钟 |
| 参考文献格式不规则 | 12-18 分钟 |

耗时主要取决于参考文献的格式是否规范——格式越标准（如 ScienceDirect、IEEE 等主流期刊的引用格式），AI 解析越快。论文篇幅的影响相对较小。

## 运行产物

完整执行后，在父条目下创建或更新 **4 个 Zotero Note**：

### 1. 摘要笔记（Digest Note）

- 类型：`data-zs-note-kind="digest"`
- 内容：HTML 渲染的文献摘要，包含研究背景、方法、结果和结论

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_digest.webp" alt="文献分析摘要笔记" title="文献分析摘要笔记" loading="lazy" /><figcaption>文献分析摘要笔记</figcaption></figure>

:::info 关于笔记内容
笔记中显示的内容是从后台数据**渲染**出来的，直接在 Zotero 中修改笔记内容**不会**改变后台的真实数据。如需编辑分析结果，请使用[导出笔记](#doc/workflows%2Fexport-import-notes)功能导出、修改后再重新导入。
:::

### 2. 参考文献笔记（References Note）

- 类型：`data-zs-note-kind="references"`
- 内容：参考文献 HTML 表格（#、Year、Title、Authors、Source、Locator）

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_references.webp" alt="文献分析参考文献笔记" title="文献分析参考文献笔记" loading="lazy" /><figcaption>文献分析参考文献笔记</figcaption></figure>

### 3. 引文分析笔记（Citation Analysis Note）

- 类型：`data-zs-note-kind="citation-analysis"`
- 内容：引文分析报告，包含引用上下文和引用意图分类

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_citation-analysis.webp" alt="文献分析引文分析笔记" title="文献分析引文分析笔记" loading="lazy" /><figcaption>文献分析引文分析笔记</figcaption></figure>

### 4. 论文评分笔记（Literature Score Note）

- 类型：`data-zs-note-kind="literature-score"`
- 内容：总分、五星评分、置信度、置信度调整分和评分维度；具备图像能力时附带雷达图
- 更新策略：完整运行更新同名 note；仅补评分时只修复此 note，不改写前三份

## 参数

| 参数 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `language` | string | 输出语言 | `zh-CN` |
| `auto_tag_regulator` | boolean | 是否在文献分析后自动级联执行[标签规范化](#doc/workflows%2Ftag-regulator)。**建议开启** | `true` |
| `auto_tag_infer_tag` | boolean | 级联标签规范化时，是否让 AI 推断新标签（仅当 `auto_tag_regulator` 开启时可见） | `true` |

`language` 可选值：`zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`de-DE`、`fr-FR`、`es-ES`、`ru-RU`，也支持自定义输入。

## 模型建议

🔴 建议使用**强文本理解能力**的模型。如果后端支持 subagent 委派能力（如 Claude Code、Codex），可以并行处理各分析阶段，显著缩短总耗时。

## 依赖

- **后端**：Skill-Runner 或 ACP，在 workflow 运行设置中选择
- **Skill**：所选后端需可用 `literature-analysis` skill

## 相关工作流

- [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) — 在首次分析前初始化受控标签词表
- [MinerU](#doc/workflows%2Fmineru) — 先将 PDF 转为 Markdown 以获得最佳分析质量
- [交互式文献解读](#doc/workflows%2Fliterature-explainer) — 与 AI 对话深入理解文献
- [导出/导入笔记](#doc/workflows%2Fexport-import-notes) — 导出分析产物进行编辑，或在 Zotero 实例间迁移
- [标签规范化](#doc/workflows%2Ftag-regulator) — 单独执行标签规范化（文献分析可自动级联）
