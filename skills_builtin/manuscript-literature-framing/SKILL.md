---
name: manuscript-literature-framing
description: Draft evidence-grounded LaTeX Introduction and Related Work sections from confirmed manuscript intent and Zotero literature. Use when a research paper needs literature framing and positioning.
---

# Manuscript Literature Framing

本交互式 skill 用于为科研论文起草 Introduction 与 Related Work。它从 `paperTitle` 启动，但不会直接写正文；必须先澄清本文意图，再收集和确认文献材料，随后完成多角度 framing analysis，最后才生成写作计划与 LaTeX 草稿。

目标不是泛泛补背景，而是完成结构化定位：说明问题为什么重要、为什么现在值得研究、现有工作有哪些稳定路线、关键 gap 在哪里、本文贡献如何与 gap 对齐，以及 Related Work 应如何按 taxonomy / method lines / benchmark dimensions / debates 组织。

## 输入契约

参数：

- `paperTitle`（必填）：论文工作标题。
- `language`（可选）：`auto`、`zh-CN`、`en-US` 或用户指定的写作语言。
- `targetVenue`（可选）：目标期刊、会议或风格族。
- `articleType`（可选）：v1 优先服务原始研究论文。
- `stylePreference`（可选）：concise、IEEE-like、Nature-like、中文初稿等。

## Runtime model

本 skill 使用轻量 **JSON state SSOT & gate-driven** 范式。

- 唯一运行态真源是 `runtime/manuscript-literature-framing.json`。
- 所有状态写入必须通过 `scripts/stage_runtime.py` 完成。
- 每次 stage action 后必须重新运行 `scripts/gate_runtime.py`。
- 不要 `cd` 到 skill package；从 run workspace 调用 gate，并以 gate 返回的绝对路径和绝对 `command_example` 为准。
- 只能执行 gate 返回的 `next_action` 与 `command_example`。
- 只读运行态视图会写入 `runtime/views/`，用于恢复执行和审阅；不要把这些 Markdown 视图当作真源直接编辑。
- 最终正文由 LLM 基于已确认的 intent、evidence、analysis 与 writing plan 撰写；脚本只负责接收、校验、落盘和生成 run workspace 根目录下的 `manuscript-literature-framing.result.json` 业务结果文件。
- `result/result.json` 由 ACP runner 在 final assistant envelope 校验通过后写入；本 skill 的脚本不得写入或要求 agent 手写该文件。
- `scripts/stage_runtime.py` stdout 只是 stage action 回执，例如 `{"ok": true, ...}`，不是最终 assistant output。
- `__SKILL_DONE__` 只属于 ACP assistant turn envelope，不得写入 `manuscript-literature-framing.result.json` 或 `assets/output.schema.json`。

正式入口：

```powershell
python "<skill_package>/scripts/gate_runtime.py" --state "<run_workspace>/runtime/manuscript-literature-framing.json"
```

## LLM / script responsibilities

LLM 负责所有语义任务：

- 与用户澄清 manuscript intent。
- 判断哪些 Topic Synthesis 和 Zotero 资料值得使用。
- 阅读 review input、paper digest、citation graph 与必要原文上下文。
- 形成领域/路线、时间演化、gap 对齐和 framing synthesis。
- 设计 writing plan。
- 在最终阶段撰写 Introduction 与 Related Work 的 LaTeX 正文。

Scripts 只负责机械任务：

- gate 判断下一步动作。
- 校验 payload 基本结构。
- 把 LLM 产出的状态写入 JSON SSOT。
- 生成只读 runtime views。
- 把 LLM 撰写的 final draft 写入 `result/introduction.tex` 与 `result/related-work.tex`。
- 生成 `result/manuscript-literature-framing-artifacts.json`、`manuscript-literature-framing.result.json` 和审计资产；manifest 与业务结果中的跨任务文件路径必须是绝对路径；`result/result.json` 由 ACP runner 生成。

不要让脚本承担分类、gap 判断、贡献对齐、段落设计或最终正文撰写；这些都是 LLM 在理解证据后的核心工作。

## Stage overview

### Stage 1: Intent clarification

Purpose：明确本文自己的写作真源，不让 Topic Synthesis 替代 manuscript context。

Actions：

- `persist_intent_brief`
- `confirm_intent`

必须收集并确认：

- 研究问题
- 目标对象/场景
- 方法或系统
- main contributions
- target venue / style
- 是否单列 Related Work
- 希望采用的组织模式

Done when：`intent_brief` 已写入且 `intent_confirmed=true`。

### Stage 2: Material collection scope

Purpose：先确定要用哪些 Topic Synthesis 和辅助 Zotero 资料，再读取 review input。

Actions：

- `persist_material_plan`
- `confirm_material_scope`
- `persist_evidence_inventory`

按业务需要使用：

Stage 2 优先使用当前运行环境列出的 MCP 或内置 Zotero 工具。下列名称和 gate 的 `required_reads` 表示读取意图。
按工具描述选择相应能力，依照实际 schema 传参，核对分页边界和文件回执。工具拒绝时保留原因，不要换通道规避。
在 Pi 中读取较大的主题上下文或 review input 时，若工具声明支持 `delivery=file`，使用该参数并按回执读取当前任务的文件。
只有没有对应工具且运行环境明确提供 CLI 时才执行下列 CLI 命令。此时第一次访问 Zotero 前，读取内置 `zotero-bridge-cli` wrapper skill，
从 `references/command-catalog.md` 选择语义命令，读取每个所选命令的生成命令卡，
并用当前二进制的 `surface describe '<canonical command>'` 确认参数、分页和结果
边界。禁止把同名 MCP tool 或 raw capability 当成 CLI 命令；静态命令卡与 live
descriptor 不一致时停止并报告 release identity 漂移。

- `synthesis topic list`：列出已有 Topic Synthesis 候选。
- `synthesis topic get-review-input`：读取已确认 Topic Synthesis 的写作上下文。
- `synthesis index reference get`：检查论文 artifact/reference cache readiness 与 citekey 相关元数据。
- `synthesis graph get-metrics`：识别 core / foundation / frontier papers。
- `synthesis graph get-slice`：检查局部引用邻域。
- `synthesis artifact resolve-topic-digest`：核验特定 topic evidence digest。
- `synthesis artifact manifest`：为确认范围内每篇论文读取四件套状态和 `literature_quality` 快照。
- `library items list`、`library item search`、`library item get`：直接查询 Zotero 文献库。
- `library item notes`、`library note payloads`、`library note payload`：检查选定论文 notes 与 workflow payload。
- `library item attachments`：检查原文附件是否存在以及可用的下载句柄。

需要少量核验关键论文原文时，先用 `library item get` 确认父条目身份，再用
`library item attachments` 选择匹配的 PDF attachment。只有 attachment 结果或
命令卡声明可下载的 `fileId` 时才调用 `file download`，并校验返回的 byte count
与 SHA-256；不得把 Zotero storage path 当作 agent 本地路径。文件句柄过期时从
原 attachment read 重新取得，不要猜路径或复用已消费句柄。

需要以“没有 topic、条目、note、payload、attachment 或 reference entry”为证据
时，必须按所选命令卡的 `outputBoundary` 读完对应 cursor/offset；第一页面为空、
短页或被截断都不构成全量不存在。

如果正式执行中必需的 Zotero 或 Synthesis host 调用不可用，允许绕过当前 gate 执行 `cancel` action。该例外只用于真实 host call 不可用或无法完成的情况；其它阶段仍必须遵循 gate 返回的 `next_action`。

Cancel payload 示例：

```json
{
  "reason": "host_unavailable",
  "message": "Required Zotero or Synthesis host tools are unavailable, so manuscript literature framing cannot proceed.",
  "paperTitle": "Paper title"
}
```

`evidence_inventory` 必须使用 `writing.manuscript_evidence_inventory` `1.0.0`，并为确认范围内每篇论文写入 `paper_ref`、Host 返回的完整 `literature_quality` 快照、`evidence_role`、理由和 caveats。`evidence_role` 只能是 `primary`、`supporting`、`background`、`counterevidence` 或 `limitation`。

文献质量用于校准主证据、辅助证据、背景、反证和局限材料的措辞强度。不得按质量生成综合排名，也不得仅因低分排除论文。`persist_evidence_inventory` 成功后，该快照就是后续分析与写作的内在质量真源；Stage 3–5 不得重新主观评分。

Done when：用户确认 topic ids 和资料边界，且上述正式 `evidence_inventory` 已写入。

### Stage 3: Multi-angle framing analysis

Purpose：在 writing plan 之前形成可审查的分析真源。

Actions：

- `persist_domain_route_analysis`
- `persist_timeline_analysis`
- `persist_gap_alignment_analysis`
- `persist_framing_synthesis`

分析要求：

- 领域/路线角度：建立稳定 taxonomy、method lines、benchmark dimensions、debates 与代表性引用。
- 时间角度：只在时间演化能解释领域现状时使用，识别 foundation、turning point、frontier 与 timely rationale。
- gap 对齐角度：每个 gap 必须绑定数据、方法、场景、评价、理论或集成边界中的至少一类具体差距。
- framing synthesis：总结 Introduction 功能链、Related Work 组织轴、survey-of-surveys 决策、引用平衡风险与本文贡献对应关系。
  在该分析对象顶层用非空的 `citation_risks` 记录引用风险和处理方式。
- 所有质量相关判断只使用 Stage 2 固化的 `evidence_inventory.papers[].literature_quality`，不得重新评价文献内在质量。

Done when：四个 analysis payload 都已写入。

每个 analysis payload 必须包含对应阶段的最小结构字段；脚本只校验字段存在和非空，不判断 taxonomy、gap 或 contribution alignment 的语义质量。

### Stage 4: Writing plan

Purpose：先形成可确认的段落级计划，不直接落稿。

Actions：

- `persist_writing_plan`
- `confirm_writing_plan`

写作计划前必须阅读 `references/scientific_introduction_related_work_writing_guide_zh.md`。

每个段落必须包含：

- 段落功能
- 核心论点
- 证据来源
- 候选引用（每段填写非空的 `citation_candidates`，缺少 citekey 时用已确认的 paper_ref）
- topic provenance
- 与用户 manuscript contribution 的对应关系

写作计划必须判断是否需要 survey-of-surveys 段，以及 Related Work 的分类轴。

Done when：用户确认或修订 writing plan，且 `writing_plan_confirmed=true`。

### Stage 5: Final drafting

Purpose：LLM 根据 confirmed writing plan、evidence inventory 与 framing analysis 撰写最终 Introduction 与 Related Work LaTeX。该步骤不是模板渲染、材料拼接或简单重组。

Action：

- `persist_final_draft`

LLM 必须：

- 先回读 `intent_brief`、`evidence_inventory`、`framing_analysis` 和 `writing_plan`。
- 证据角色和措辞强度必须服从固化的 evidence inventory；不得在草稿阶段按主观质量重新排序或硬过滤论文。
- 按 confirmed writing plan 的结构写出连续、可投稿方向的 LaTeX 段落。
- 在必要时将 plan 中的要点转化为自然论证，而不是逐条复述。
- 用 Topic Synthesis 支撑领域判断，用 intent brief 支撑本文贡献主张。
- 对 plan 的任何偏离写入 diagnostics。

脚本只负责把 LLM 提交的 final draft payload 写入以下产物：

- `result/introduction.tex`
- `result/related-work.tex`
- `result/intent-brief.json`
- `result/evidence-inventory.json`
- `result/framing-analysis.json`
- `result/writing-plan.json`
- `result/citation-map.json`
- `result/diagnostics.json`
- `result/manuscript-literature-framing-artifacts.json`
- `manuscript-literature-framing.result.json`

Introduction 与 Related Work 必须遵循 confirmed writing plan；若 LLM 在最终撰写时因连贯性或证据约束需要调整结构，必须在 diagnostics 中说明。

## Writing rules

- Topic Synthesis 只能作为文献定位与领域证据，不能作为本文方法、实验或贡献主张的来源。
- 用户提供并确认的 intent brief 是本文研究问题、方法、实验、贡献与目标 venue 的真源。
- Introduction 默认采用“背景动机 → 具体问题 → 现有路线 → gap → 本文定位/贡献 → 结构引导”的功能链。
- gap 必须绑定数据、方法、场景、评价、理论或集成边界中的至少一类具体差距，不能只写 “still challenging”。
- Related Work 默认按 taxonomy / method lines / benchmark dimensions / debates 组织，不按年份流水账组织。
- 若近 3-5 年已有相关综述，writing plan 必须考虑 survey-of-surveys 段，说明已有综述边界和本文新增视角。
- LaTeX citations 必须使用 `\cite{zotero_citekey}`。
- 不得伪造 citekeys。缺 citekey 时使用 `% TODO citation: paper_ref`，并写入 diagnostics。
- 引用必须支撑具体判断；分类判断每类给代表作即可，不追求堆砌。
- 写作计划与最终 LaTeX 必须参考 `references/scientific_introduction_related_work_writing_guide_zh.md`。

## Final output

使用 `workflow_execution_submit_result` 时，保留本机结果和绝对路径清单原件。成功时复制业务对象，将 `artifact_manifest_path` 设为 `result/manuscript-literature-framing-artifacts.json`，省略完成标记。取消时直接提交取消业务对象。

- Pi 直接提交上述业务对象。Host 会将原清单中的引用转换成工作区相对路径并打包，不要改写原件。
- ACP 把业务对象写入 acquire 指定的 ZIP 结果位置。在上述固定清单位置放入独立 JSON 副本，逐项将文件路径转成工作区相对路径，按原相对位置收录八个文件，并写入指定的包清单。文件缺失或越界时停止。上传 ZIP 后提交其 `managed_file` 引用。

直接通过 assistant 交付时按以下格式输出。

Final assistant output 必须且只能是合法 JSON object，不得追加解释或 Markdown fence。最终输出不是 `scripts/stage_runtime.py` 的 action 回执，也不是原样输出无 marker 的业务结果文件。

完成或取消后，必须读取 run workspace 根目录下的 `manuscript-literature-framing.result.json`，再输出 ACP final envelope：

- 根字段必须包含 `"__SKILL_DONE__": true`。
- 其余业务字段逐项来自 `manuscript-literature-framing.result.json`。
- 不得把 `"__SKILL_DONE__"` 写回 `manuscript-literature-framing.result.json`。
- 不得手写或修改 `result/result.json`；该文件由 ACP runner 在 final output 校验通过后生成。
- completed final output 只暴露真正重要的业务字段和 `artifact_manifest_path`；多文件产物路径只放在 `result/manuscript-literature-framing-artifacts.json` 中。

Completed final branch 使用：

```json
{
  "__SKILL_DONE__": true,
  "kind": "writing.manuscript_literature_framing",
  "title": "Paper title",
  "language": "en-US",
  "topic_ids": ["topic-id"],
  "artifact_manifest_path": "C:/run-workspace/result/manuscript-literature-framing-artifacts.json"
}
```

Canceled final branch 使用 `kind: "manuscript_literature_framing_canceled"`，同样必须包含 `"__SKILL_DONE__": true`。
