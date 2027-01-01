---
name: topic-synthesis-finalize
description: Assess library coverage & evidence reliability, propose collection supplementation, and generate the final summary of a topic. Use this skill after topic-synthesis-core-enrichment. DO NOT invoke this skill directly.
---

<!-- 本文件由 skills_src/topic-synthesis 生成，请勿手工修改。 -->

# Topic Synthesis Finalization

## 范围

Assess library coverage & evidence reliability, propose collection supplementation, and generate the final summary of a topic. Use this skill after topic-synthesis-core-enrichment. DO NOT invoke this skill directly.

本包由 `skills_src/topic-synthesis/` 生成。执行时以包内 `SKILL.md`、
`scripts/` 和 `assets/schemas/` 作为当前技能的执行合同。

## 产品目标与质量标准

Topic Synthesis 是 Zotero 中的信息密集型 topic 知识窗口，也是 Introduction / Related Work 等写作 workflow 的上游证据材料。它的目标不是字段填空，也不是把论文摘要拼在一起，而是帮助用户理解一个 topic 的概念边界、研究路线、历史沿革、主要结论、争议、缺口、库内覆盖状态、库外补充方向和综述写作角度。

本技能的最低质量目标：

- coverage verdict 必须解释当前库内材料的覆盖档位，并区分领域真实空白、库内覆盖不足、artifact 证据不足和评价口径缺口。
- coverage caveats 必须说明本次 synthesis 的证据边界，不能把文献数量或 citation metrics 机械当作可靠性。
- external context summary 和 collection suggestions 只服务覆盖判断和入库建议，不能重写 core synthesis。
- final summary 必须基于 runtime 已渲染的 synthesis report，不新增未在 report 中出现的 claim。

## 必需运行输入

- runtime/topic-synthesis.sqlite
- runtime/handoff/core-enrichment.json

## 执行合同

- `Host <能力> <JSON>` 表示读取请求。在 ACP 中使用当前 MCP 工具清单中对应的能力，在内置 Agent 中分别用 `zotero_topics_list`、`zotero_library_index_get` 和 `zotero_concepts_query` 调用 `topics.list`、`library_index.get` 和 `concepts.query`。按工具 schema 传入 JSON，不能把请求作为 Shell 命令执行。
- 仅在运行环境没有对应工具且明确提供 Host Bridge CLI 时，才按下方 CLI 专用说明选择命令。工具已拒绝、超时或返回不完整时，不得切换通道绕过限制。保留错误码和已读分页边界，必需证据不足时停止当前阶段。
- Pi 准备阶段在 bash 中直接执行 `host-gate` 获取指令，执行 `host-gate run` 处理 command，执行 `host-gate submit` 并把指定的 payload 文件路径填入独立的 `gatePayload` 参数。命令文本不追加参数。每次等待回执再继续。普通 Shell 不提供任务凭据。
- Pi 核心分析和收尾阶段从 `workflow_execution_acquire` 返回的 `input.handoff.db_path` 读取数据库路径。首次和后续查询均用 bash 工具说明中的 Skill Python 运行 `scripts/gate.py --db "<db_path>"`，用该字段原值替换占位符。工作目录保持在当前任务根目录。执行 gate 返回的命令时也用同一 Skill Python 和脚本，保留返回的全部参数。缺少路径时报告交接输入缺失，不探查 `.acp`、审计目录或环境变量清单。

- `scripts/gate.py` 是唯一面向执行代理的 CLI。
- 不要直接调用 `scripts/topic_synthesis_db.py`。
- 初次查询不传 stage 或 action 名称。
- 命令型 stage 只执行 gate 返回 JSON 的 `command` 字段，不写 JSON payload。
- payload 型 stage 需要把一个 JSON payload 写入 gate 指定的 `payload_path`，
  然后用 gate 返回 JSON 的 `submit_command` 提交。
- gate 返回的 `command` / `submit_command` 是执行真源；本文档中的命令模板只用于解释等价形态。

## zotero-bridge CLI 使用说明

Host Bridge CLI 的完整命令映射由内置 `zotero-bridge-cli` wrapper skill 维护。
各阶段的 Python 脚本通过任务连接直接读取 Zotero。需要手动使用可选 CLI 时，先阅读该 wrapper skill，再从
`references/command-catalog.md` 按意图选择命令，并只读取所选命令的
`references/commands/<command-path>.md` 命令卡。

<!-- host-bridge-surface:topic-synthesis-fragment:start -->

Host Bridge CLI 使用说明由内置 `zotero-bridge-cli` wrapper skill 维护。
从 wrapper skill 直接链接的 `references/command-catalog.md` 选择最小语义命令；
命令名、参数、payload、分页、权限和恢复规则只以所选命令卡与当前二进制的
`surface describe '<canonical command>'` 为准。静态命令卡与 live descriptor
不一致时，停止并报告 release identity 漂移，不要根据相似命令猜字段。

Topic synthesis 读取如果要用“没有匹配项”作为证据，必须按命令卡声明的
`outputBoundary` 完整遍历对应分页 section。保留原查询条件，只把
`pagination.<section>.nextCursor` 作为同一 section 的下一页 cursor；不要把第一
页为空、短页或截断结果当作全量不存在。

所有 CLI stdout 都按单一 JSON envelope 处理。失败时保留 canonical command、
脱敏后的输入摘要、`error.code`、`error.details.phase`、`argumentId`、bounded
violations、`retryable`、`stateChange`、`handleConsumption` 和
`safeNextActions`。`argv`、JSON source/syntax 与 `command_input` 错误只按
命令卡或同一 leaf 的 `--schema` 修复已指明的边界；`payload_composition`、
`payload_contract` 或 `command_result` 表示 executable contract 路径不一致，
不得通过改用相似命令、raw capability 或 MCP 绕过。若 `stateChange` 或 handle
状态不是明确安全值，先执行 descriptor 给出的 receipt/live-state 检查，再决定
是否继续。

不要绕过 Host Bridge 直接读取 Zotero DB/storage；除非用户明确要求 MCP 诊断，否则不要切换到 MCP。

<!-- host-bridge-surface:topic-synthesis-fragment:end -->

在 ACP run workspace 中，优先使用工作区注入的 Host Bridge shim：

- Windows：`.\.zotero-bridge\bin\zotero-bridge.cmd`
- POSIX：`./.zotero-bridge/bin/zotero-bridge`

只有找不到 workspace shim 时，才使用裸命令 `zotero-bridge`。无论使用哪种入口，
都只能通过 Host Bridge 合同读取 Zotero 数据；不要直接读取 Zotero DB/storage，
也不要在用户未要求 MCP 诊断时切换到 MCP。

## 运行状态

- SQLite 只保存 stage state 和必要的跨 stage 上下文。
- 跨 skill 业务状态来自 SQLite 与 handoff/files，不从 prompt 文本传递。
- 命令型入口 stage 负责处理本包的 runtime 初始化或状态校验。

## LLM 与脚本职责边界

必须由 LLM 完成：

- coverage verdict、coverage reason、coverage caveats。
- external context summary 和 collection suggestions。
- 最终 summary_brief、summary_overview 和 key_takeaways。

必须由脚本/runtime 完成：

- 校验 core handoff、sidecars、finalize context 和 report context。
- 校验 coverage 和 summary payload。
- 生成完整 Host apply-ready result sections、synthesis report、topic-analysis manifest 和 final-output candidate。

绝对禁止：

- 手写 SQLite rows、handoff manifest 或 runtime-owned files。
- 用临时脚本生成语义分析 payload。
- 把 citation metrics 或外部文献当作 core claim/timeline 的主 evidence。
- 修改 gate 返回的 command 或 submit command 来跳 stage。

## 阶段循环

1. 运行 gate，读取返回 JSON。
2. 只处理返回 JSON 中的当前 `stage`，不得跳 stage。
3. command stage 执行返回 JSON 的 `command` 字段。
4. payload stage 先按返回 JSON 的 `required_reads` 获取材料，再写 `payload_path`，最后执行 `submit_command`。
5. 每次 command 或 submit 成功后，都必须重新运行 gate。
6. gate 返回 `stage: "completed"` 时，按当前交付方式选择结果。`status: "canceled"` 同样是终态，不再执行 Host 探针、根因排查或后续 stage。
   - Pi 调用 `workflow_execution_submit_result` 时直接提交 `managed_output` 业务对象，由 Host 复制声明的工作区文件。
   - ACP 的 `managed_output` 引用文件时，首次提交前就要上传 ZIP。按 acquire 指定的位置写入结果和包清单，结果 JSON 原样使用 `managed_output`，不添加 `namespace` 或完成信号。按工作区相对路径收录该对象声明的文件、清单及清单内全部文件，不改写原件。核对 ZIP 条目后上传，调用 `workflow_execution_submit_result` 时将 `result` 设为 `{"kind":"managed_file","fileId":"<上传返回的 fileId>"}`。直接提交业务对象无法交付文件。
   - 本机直接交接使用 `output`，按运行器约定附带完成信号。

## 严格执行顺序

每个 stage 都按 gate JSON 驱动执行。不要根据记忆跳 stage。

先从运行器提供的 run workspace 启动 gate。不要 `cd` 到 skill package；
不要自行拼接 `runtime/topic-synthesis.sqlite`。gate JSON 返回的 `db_path`、
`command`、`submit_command` 和 runtime 文件路径是执行真源。

如果 gate 返回 `needs_payload: false`：

1. 确认 `stage` 是当前 `SKILL.md` 中的本地 stage。
2. 复制并执行 gate JSON 的 `command` 字段。
3. 命令成功后，立刻重新运行初始 gate。

如果 gate 返回 `needs_payload: true`：

1. 确认 `stage` 是当前 `SKILL.md` 中的本地 stage。
2. 读取 gate JSON 的 `required_reads`、`payload_path`、`payload_schema` 和 `submit_command`。
3. 按本 stage 的“上下文获取方式”执行 Host read 命令或读取 runtime 文件。
4. 只手写 `payload_path` 指向的 JSON payload，不写 runtime-owned 文件。
5. 复制并执行 gate JSON 的 `submit_command`。
6. submit 成功后，立刻重新运行初始 gate。

## 阶段

### stage_00_runtime_state_check

- stage 类型：command
- 任务：校验既有 DB、core enrichment handoff、sidecars 和收尾上下文。
- 语义目标：校验上一 skill 产生的 DB、handoff 和必需 artifacts，确保当前 skill 只基于持久化状态继续。

本 stage 精确执行序列：

1. 在运行器提供的 run workspace 中启动 gate；不要 `cd` 到 skill package，不要自行拼接 `runtime/topic-synthesis.sqlite`。
2. 确认 gate JSON 的 `stage` 是 `stage_00_runtime_state_check`。
3. 确认 `needs_payload` 是 `false`。
4. 复制并执行 gate JSON 的 `command` 字段。
5. command 成功后，立刻重新运行 gate，读取下一条指令。

语义处理步骤：

1. 读取 gate 返回的 command，并只执行该 command。
2. 命令成功后重新运行 gate，进入当前 skill 的第一个 payload stage。

质量检查：

- 当前 skill 的输入必须来自 SQLite、handoff 和文件，不从聊天上下文继承业务状态。
- 不要写 payload 来绕过 state check。

常见错误：

- 不要重新生成上游 handoff。
- 只依据 gate JSON、当前 stage 指令和当前 runtime 文件判断下一步。

### stage_60_coverage_and_collection_suggestions

- stage 类型：payload
- 任务：编写 coverage verdict、reliability interpretation、external context summary 和 collection suggestions。
- 语义目标：基于 core handoff、finalize context 和 external literature context 判断库内覆盖、可靠性和后续入库方向。

本 stage 精确执行序列：

1. 在运行器提供的 run workspace 中启动 gate；不要 `cd` 到 skill package，不要自行拼接 `runtime/topic-synthesis.sqlite`。
2. 确认 gate JSON 的 `stage` 是 `stage_60_coverage_and_collection_suggestions`。
3. 确认 `needs_payload` 是 `true`。
4. 读取 gate JSON 的 `required_reads`、`payload_path`、`payload_schema` 和 `submit_command`。
5. 按下面的“上下文获取方式”取得材料，只写当前 stage payload。
6. 手写且只手写 `runtime/payloads/coverage-and-collection-suggestions.json`；不要写 runtime-owned 文件。
7. 复制并执行 gate JSON 的 `submit_command`。
8. submit 成功后，立刻重新运行 gate，读取下一条指令。

语义处理步骤：

1. 读取 core handoff、finalize context manifest 和 `external-literature-context.md`。
2. 判断当前库内材料对 topic 的覆盖档位和证据可靠性。
3. 如果 workset 集中在 topic 的某个子域，把它写成库内样本偏置和 coverage caveat，而不是降低 topic 的语义范围。
4. 写出 external context summary 和可执行的 collection suggestions。
5. 提交后 runtime 登记 coverage payload；完整 result sections、synthesis report section 和 manifest 会在 Stage 70 submit 后由 runtime 统一物化。

上下文获取方式：

- Runtime read：`runtime/views/external-literature-context.md`。来源：prepare runtime 在 paper triage submit 后生成，并经 core handoff 暴露给 finalize。用途：用于 coverage、external context summary 和 collection suggestions。
- Runtime read：`runtime/views/finalize-context.manifest.json`。来源：Stage 50 KG enrichment submit 后的 runtime materialization。用途：定位 sidecars 和 finalize 输入 artifact。

材料使用说明：

- `runtime/views/external-literature-context.md` 只服务 finalize 的 coverage、statistics 和入库建议。
- `runtime/views/finalize-context.manifest.json` 用于定位 sidecars 和 finalize 输入。
- payload 路径：runtime/payloads/coverage-and-collection-suggestions.json
- schema 文件：assets/schemas/stage-60-coverage-and-collection-suggestions.schema.json

字段说明：

- `coverage_verdict`：`sufficient`、`partial`、`insufficient`、`severely_missing` 或 `unknown`。
- `coverage_reason`：解释 verdict，区分领域真实空白、库内覆盖不足和 artifact 证据不足。
- `coverage_caveats`：结构化记录证据范围、workset 子域偏置、artifact 缺失、外部文献不足、topic 边界不确定或 graph uncertainty。
- `external_context_summary`：总结外部/邻近文献对 coverage verdict 和 collection suggestions 的影响。
- `suggested_collection_directions`：给出具体补充方向、理由、示例标题或关键词、优先级。

质量检查：

- coverage 是对当前库和证据链的解释，不是对整个领域成熟度的绝对判断。
- 宏观 topic 的 coverage 要按 topic scope 判断；库内文献集中于 DETR/检测时，应明确 Computer Vision 的其他方向覆盖不足。
- coverage_caveats 描述覆盖限制；基于 source papers 的研究局限和未来方向由 core synthesis 的 future_directions 承担。
- collection suggestions 要具体到方向或示例 term，不能只写“增加更多论文”。

常见错误：

- 不要把 core taxonomy/claims 整段复制到 external_context_summary。
- 不要从代表文献数量机械推断统计结论。

Payload JSON 示例（可提交结构样例）：

```json
{
  "coverage_verdict": "partial",
  "coverage_reason": "库内已经覆盖 DETR 公式和若干收敛改进变体，但部署与更广 benchmark 覆盖仍不均衡。",
  "coverage_caveats": [
    {
      "type": "library_coverage_gap",
      "note": "效率导向和部署导向的变体覆盖不足。"
    }
  ],
  "external_context_summary": "外部 context 指向若干邻近 DETR variants 和 surveys，可补强效率与 benchmark comparison 覆盖。",
  "suggested_collection_directions": [
    {
      "direction": "补充效率导向的 DETR variants。",
      "reason": "这些文献能改善部署和 latency tradeoff 的覆盖。",
      "example_titles_or_terms": ["DAB-DETR", "Deformable DETR"],
      "priority": "medium"
    }
  ]
}
```

### stage_70_summary

- stage 类型：payload
- 任务：基于 core handoff、coverage payload 和 finalize context 编写最终 summary。
- 语义目标：基于 core handoff、coverage payload 和 finalize context 写最终用户可读 summary。

本 stage 精确执行序列：

1. 在运行器提供的 run workspace 中启动 gate；不要 `cd` 到 skill package，不要自行拼接 `runtime/topic-synthesis.sqlite`。
2. 确认 gate JSON 的 `stage` 是 `stage_70_summary`。
3. 确认 `needs_payload` 是 `true`。
4. 读取 gate JSON 的 `required_reads`、`payload_path`、`payload_schema` 和 `submit_command`。
5. 按下面的“上下文获取方式”取得材料，只写当前 stage payload。
6. 手写且只手写 `runtime/payloads/summary.json`；不要写 runtime-owned 文件。
7. 复制并执行 gate JSON 的 `submit_command`。
8. submit 成功后，立刻重新运行 gate，读取下一条指令。

语义处理步骤：

1. 读取 core handoff、Stage 60 coverage payload 和 finalize context manifest。
2. 写一个短摘要、一个概览段落和若干 key takeaways。
3. 保持总结面向用户理解 topic，不新增未在 core/coverage/finalize context 中出现的 claim。
4. 提交后 runtime 生成完整 Host apply-ready sections、`result/topic-analysis.json` 和最终 `topic_synthesis` 或 canceled 输出。

上下文获取方式：

- Runtime read：`runtime/handoff/core-enrichment.json`。来源：core enrichment skill Stage 50 submit。用途：确认 core handoff、sidecars 和 finalize context 已生成。
- Runtime read：`runtime/payloads/coverage-and-collection-suggestions.json`。来源：finalize skill Stage 60 payload submit。用途：复用已 gate 的 coverage verdict、external context summary 和 collection suggestions。
- Runtime read：`runtime/views/finalize-context.manifest.json`。来源：core enrichment skill Stage 50 submit。用途：确认 finalize 可读材料和 sidecar 范围。

材料使用说明：

- `runtime/handoff/core-enrichment.json` 提供 core synthesis 与 KG enrichment 的 handoff 边界。
- `runtime/payloads/coverage-and-collection-suggestions.json` 是 Stage 60 已提交的 coverage 与 external context 结论。
- `runtime/views/finalize-context.manifest.json` 说明 finalize 可用的 sections、sidecars 和上下文文件。
- payload 路径：runtime/payloads/summary.json
- schema 文件：assets/schemas/stage-70-summary.schema.json

字段说明：

- `summary_brief`：一到两句，说明 topic 的核心定位和当前 synthesis 结论。
- `summary_overview`：一个较完整段落，连接路线、演进、覆盖和可靠性。
- `key_takeaways`：面向用户行动或理解的要点，每条应具体。

质量检查：

- summary 不应替代 result sections，也不应引入新证据。
- key takeaways 要能帮助用户决定如何阅读或补充该 topic。
- 不要手写 sections、manifest、sidecars 或 final candidate；这些都是 runtime-owned 输出。

常见错误：

- 不要输出 Markdown fence 或解释性尾注。
- 不要手写 final-output candidate。

Payload JSON 示例（可提交结构样例）：

```json
{
  "summary_brief": "DETR-style object detection 以 query-based set prediction 为中心，并围绕如何让该公式更易训练和部署展开。",
  "summary_overview": "当前 synthesis 将该 topic 组织为公式、收敛和效率三条路线。库内材料支持核心公式和若干改进方向，但对部署导向变体和更广 benchmark comparison 的覆盖仍是 partial。",
  "key_takeaways": [
    "理解该 topic 时应以 set prediction 和 object queries 作为概念入口。",
    "后续 variants 主要应从收敛、query 设计和效率 tradeoff 解释。",
    "在判断 collection coverage 充分之前，应补充更多效率导向 variants。"
  ]
}
```

## 输出合同

本技能输出一个 `topic_synthesis` JSON 对象，或一个 `topic_synthesis_canceled` JSON 对象。

- 返回对象必须符合 `assets/output.schema.json`。
- 本机交接使用 `result/final-output.candidate.json`。受管交付使用 gate 返回的 `managed_output` 及其独立清单。两种交付均须保留 runtime 写入的 `base_hashes`（如有）和 topic 字段。
- Host apply 以 `artifact_manifest_path` 指向的 manifest 中 `final_output_candidate` 为保存输入。
- 运行器负责把通过校验的结果接受为 `result/result.json`。

## 失败规则

- 如果 gate 返回 error JSON，保留错误码和诊断并停止当前技能；只有明确的新输入或外部状态修复后才重新运行，不在当前技能内扩展为自主根因调查。
- 不要手动修改 SQLite。
- 不要绕过 `gate.py` 调用内部 helper。
- 只依据 gate JSON、当前 stage 指令和当前 runtime 文件判断恢复方式。
