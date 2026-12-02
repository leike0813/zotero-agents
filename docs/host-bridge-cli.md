# Host Bridge CLI 说明书

本文档描述 Host Bridge 与 `zotero-bridge` CLI 的机制层接口。它面向开发者、
workflow 作者以及需要理解 ACP run workspace 行为的维护者。三层发布面的
所有权、组合、Skill 包约束和发布身份由
[Host Bridge Agent-facing Surfaces](components/host-bridge-agent-surfaces.md)
统一定义；本文只覆盖其中的 Minimum 机制层。

## 1. 定位

Host Bridge CLI 是 ACP agent 访问 Zotero host 能力的默认路径。ACP run
启动时，插件会准备 Host Bridge server、连接 profile、运行时环境变量和
`zotero-bridge` CLI 可执行文件路径，使 agent 能通过普通命令行访问
Zotero 的只读能力、workflow 控制、task 状态和已登记文件下载。

MCP server/protocol 作为面向第三方 Agent 的另一种 Host capability broker
保留并默认启动。它使用与 Host Bridge CLI 相同的 bearer token 鉴权方式，
并暴露与 Host Bridge capabilities 对等的工具语义。ACP skill run 内部的
默认 host access 路径仍是 Host Bridge CLI；CLI 不可用时，默认记录诊断并
继续当前 run 流程，不自动切换到显式 MCP 兼容路径。

Minimum 通过 `host-bridge.agent-surface.v6` 发布命令路径、完整参数元数据、结构化输入 schema、示例与命令级输出
schema、副作用、审批、handle、恢复、目标和操作别名。研究任务选择属于
Generic 层，常驻自动化属于 Hermes 层；两者不进入 CLI 的机制描述符或构建
身份。

### 1.1 Generated Host Bridge Surface

<!-- host-bridge-surface:doc-surface:start -->
This section is generated from the executable Host Bridge capability and CLI command contracts plus the Rust CLI runtime descriptor. Edit those sources, then run `npm run render:host-bridge-content`.

#### Public capabilities

| Capability | Category | Approval | Input | CLI exposure | Flags |
| --- | --- | --- | --- | --- | --- |
| `acquisition.activate` | acquisition | `none` | `object required` | `acquisition activate` | response:limit-bounded, mcp-mirror |
| `acquisition.cancel_download` | acquisition | `none` | `object required` | `acquisition cancel-download` | response:limit-bounded, mcp-mirror |
| `acquisition.download` | acquisition | `none` | `object required` | `acquisition download` | response:limit-bounded, mcp-mirror |
| `acquisition.get_download` | acquisition | `none` | `object required` | `acquisition get-download` | response:limit-bounded, mcp-mirror |
| `acquisition.navigate` | acquisition | `none` | `object required` | `acquisition navigate` | response:limit-bounded, mcp-mirror |
| `acquisition.observe` | acquisition | `none` | `object required` | `acquisition observe` | response:limit-bounded, mcp-mirror |
| `acquisition.open` | acquisition | `none` | `object required` | `acquisition open` | response:limit-bounded, mcp-mirror |
| `acquisition.profiles` | acquisition | `none` | `object` | `acquisition profiles` | response:limit-bounded, mcp-mirror |
| `acquisition.release` | acquisition | `none` | `object required` | `acquisition release` | response:limit-bounded, mcp-mirror |
| `items.export_research_bundle` | items | `none` | `object required` | `library items export-research-bundle` | response:file-output, mcp-mirror |
| `workflow_products.export` | workflow_products | `none` | `object required` | `product download` | response:file-output, mcp-mirror |
| `workflow_products.get` | workflow_products | `none` | `object required` | `product get` | response:selector-bounded, mcp-mirror |
| `workflow_products.list` | workflow_products | `none` | `object` | `product list` | response:paged, mcp-mirror |
| `workflow_products.read_asset` | workflow_products | `none` | `object required` | `raw call only` | raw-only, response:file-output, mcp-mirror |
| `context.get_current_view` | context | `none` | `object` |  | response:limit-bounded, mcp-mirror |
| `context.get_selected_items` | context | `none` | `object` |  | response:paged, mcp-mirror |
| `navigation.focus_zotero` | context | `none` | `object` | `navigation focus-zotero` | response:limit-bounded, mcp-mirror |
| `navigation.open_item` | context | `none` | `object required` | `navigation open-item` | response:limit-bounded, mcp-mirror |
| `navigation.open_reader_location` | context | `none` | `object required` | `navigation open-reader-location` | response:limit-bounded, mcp-mirror |
| `navigation.reveal_items` | context | `none` | `object required` | `navigation reveal-items` | response:selector-bounded, mcp-mirror |
| `navigation.select_collection` | context | `none` | `object required` | `navigation select-collection` | response:limit-bounded, mcp-mirror |
| `navigation.select_library_view` | context | `none` | `object required` | `navigation select-library-view` | response:limit-bounded, mcp-mirror |
| `navigation.select_saved_search` | context | `none` | `object required` | `navigation select-saved-search` | response:limit-bounded, mcp-mirror |
| `library.export_annotations` | library | `none` | `object` | `library annotation export` | response:selector-bounded, mcp-mirror |
| `library.get_item_attachments` | library | `none` | `object` | `library item attachments` | response:paged, mcp-mirror |
| `library.get_item_detail` | library | `none` | `object required` | `library item get` | response:selector-bounded, mcp-mirror |
| `library.get_item_notes` | library | `none` | `object` | `library item notes` | response:paged, mcp-mirror |
| `library.get_note_detail` | library | `none` | `object` | `library note get` | response:paged, mcp-mirror |
| `library.get_note_payload` | library | `none` | `object required` | `library note payload` | response:selector-bounded, mcp-mirror |
| `library.list_annotations` | library | `none` | `object` | `library annotation list` | response:paged, mcp-mirror |
| `library.list_items` | library | `none` | `object` | `library items list` | response:paged, mcp-mirror |
| `library.list_note_payloads` | library | `none` | `object` | `library note payloads` | response:paged, mcp-mirror |
| `library.list_saved_searches` | library | `none` | `object` | `library saved-searches list` | response:paged, mcp-mirror |
| `library.readiness_audit` | library | `none` | `object` | `library readiness audit`, `library readiness missing-analysis`, `library readiness missing-markdown`, `library readiness missing-pdf` | response:paged, mcp-mirror |
| `library.search_items` | library | `none` | `object required` | `library item search` | response:paged, mcp-mirror |
| `library.sync_snapshot` | library | `none` | `object required` | `library snapshot` | response:paged, mcp-mirror |
| `synthesis.read_semantic_context` | library | `none` | `object required` | `synthesis evidence context` | response:limit-bounded, mcp-mirror |
| `synthesis.search_evidence` | library | `none` | `object required` | `synthesis evidence search` | response:limit-bounded, mcp-mirror |
| `synthesis.search_semantic_evidence` | library | `none` | `object required` | `synthesis evidence semantic-search` | response:limit-bounded, mcp-mirror |
| `topics.export_research_bundle` | topics | `none` | `object required` | `synthesis topic export-research-bundle` | response:file-output, mcp-mirror |
| `topics.find_by_paper_ref` | topics | `none` | `object` | `synthesis topic find-by-paper-ref` | response:selector-bounded, mcp-mirror |
| `topics.get_context` | topics | `none` | `object` | `synthesis topic get-context` | response:file-output, mcp-mirror |
| `topics.get_planning_context` | topics | `none` | `object` | `synthesis topic get-planning-context` | response:file-output, mcp-mirror |
| `topics.get_report` | topics | `none` | `object` | `synthesis topic get-report` | response:selector-bounded, mcp-mirror |
| `topics.get_review_input` | topics | `none` | `object` | `synthesis topic get-review-input` | response:limit-bounded, mcp-mirror |
| `topics.list` | topics | `none` | `object` | `synthesis topic list` | response:paged, mcp-mirror |
| `topics.search` | topics | `none` | `object required` | `synthesis topic search` | response:paged, mcp-mirror |
| `schemas.get` | schemas | `none` | `object` | `synthesis schema get` | response:bounded-diagnostic, mcp-mirror |
| `concepts.query` | concepts | `none` | `object` | `synthesis concept query` | response:limit-bounded, mcp-mirror |
| `citation_graph.get_layout` | citation_graph | `none` | `object` | `synthesis graph get-layout` | cache-view, response:limit-bounded, mcp-mirror |
| `citation_graph.get_metrics` | citation_graph | `none` | `object` | `synthesis graph get-metrics` | cache-view, response:paged, mcp-mirror |
| `citation_graph.get_overview` | citation_graph | `none` | `object` | `synthesis graph overview` | cache-view, response:paged, mcp-mirror |
| `citation_graph.get_slice` | citation_graph | `none` | `object` | `synthesis graph get-slice` | cache-view, response:limit-bounded, mcp-mirror |
| `citation_graph.query_cluster` | citation_graph | `none` | `object` | `synthesis graph query-cluster` | cache-view, response:limit-bounded, mcp-mirror |
| `citation_graph.rank_external_references` | citation_graph | `none` | `object` | `synthesis graph rank-external-references` | cache-view, response:paged, mcp-mirror |
| `citation_graph.rank_library_papers` | citation_graph | `none` | `object` | `synthesis graph rank-library-papers` | cache-view, response:paged, mcp-mirror |
| `citation_graph.refresh_metrics` | citation_graph | `zotero-ui-required` | `object` | `synthesis graph refresh-metrics` | dangerous, mcp-mirror |
| `citation_graph.update` | citation_graph | `zotero-ui-required` | `object` | `synthesis graph update` | dangerous, mcp-mirror |
| `library_index.get` | library_index | `none` | `object` | `synthesis index library get` | cache-view, response:paged, mcp-mirror |
| `resolvers.resolve` | resolvers | `none` | `object` | `synthesis resolver resolve` | response:paged, mcp-mirror |
| `reference_index.get` | reference_index | `none` | `object` | `synthesis index reference get` | cache-view, response:paged, mcp-mirror |
| `reference_sidecar.refresh` | reference_index | `zotero-ui-required` | `object` | `synthesis cache refresh-reference-sidecar` | dangerous, mcp-mirror |
| `paper_artifacts.export_filtered` | paper_artifacts | `none` | `object` | `synthesis artifact export-filtered` | response:file-output, mcp-mirror |
| `paper_artifacts.get_manifest` | paper_artifacts | `none` | `object` | `synthesis artifact manifest` | response:selector-bounded, mcp-mirror |
| `paper_artifacts.read` | paper_artifacts | `none` | `object` | `synthesis artifact read` | response:selector-bounded, mcp-mirror |
| `paper_artifacts.resolve_topic_digest` | paper_artifacts | `none` | `object` | `synthesis artifact resolve-topic-digest` | response:selector-bounded, mcp-mirror |
| `insights.get_attention_queue` | insights | `none` | `object` | `synthesis insight attention-queue` | response:limit-bounded, mcp-mirror |
| `attachments.create` | mutation | `zotero-ui-required` | `object required` | `mutation item attach-file` | mcp-mirror |
| `attachments.move` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `attachments.remove` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `attachments.replaceFile` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `attachments.updateMetadata` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `collection.create` | mutation | `zotero-ui-required` | `object required` | `mutation collection create` | mcp-mirror |
| `collection.remove` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `collection.update` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `collection.updateMembership` | mutation | `zotero-ui-required` | `object required` | `mutation collection add-items`, `mutation collection remove-items` | mcp-mirror |
| `item.addRelated` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `item.changeType` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `item.create` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `item.remove` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `item.removeRelated` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `item.updateMetadata` | mutation | `zotero-ui-required` | `object required` | `mutation item update` | mcp-mirror |
| `item.updateTags` | mutation | `zotero-ui-required` | `object required` | `mutation tag add`, `mutation tag remove` | mcp-mirror |
| `literature_artifact.upsert_citation_analysis` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `literature_artifact.upsert_digest` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `literature_artifact.upsert_references` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `literature_artifact.upsert_score` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `literature.ingest` | mutation | `zotero-ui-required` | `object required` | `mutation literature-ingest` | mcp-mirror |
| `managed_note.write_conversation` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `managed_note.write_custom` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `mutation.get_operation` | mutation | `none` | `object required` | `mutation get-operation` | mcp-mirror |
| `notes.create` | mutation | `zotero-ui-required` | `object required` | `mutation note create` | mcp-mirror |
| `notes.remove` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `notes.updateContent` | mutation | `zotero-ui-required` | `object required` | `mutation note update` | mcp-mirror |
| `notes.upsertPayload` | mutation | `zotero-ui-required` | `object required` | `mutation note upsert-payload` | mcp-mirror |
| `statusTags.transition` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `trash.setItemsState` | mutation | `zotero-ui-required` | `object required` |  | mcp-mirror |
| `workflow_products.remove` | mutation | `zotero-ui-required` | `object required` | `product remove` | mcp-mirror |
| `diagnostic.get_status` | diagnostic | `none` | `object` | `raw call only` | raw-only, mcp-mirror |
| `synthesis.operation.get` | diagnostic | `none` | `object` |  | mcp-mirror |

#### CLI mappings

| CLI command | Target | Kind | Flags |
| --- | --- | --- | --- |
| `bridge backend list` | `GET /bridge/v2/diagnostics/backends` | endpoint | - |
| `bridge backend status` | `GET /bridge/v2/diagnostics/backends/{backendId}` | endpoint | - |
| `bridge manifest` | `GET /bridge/v2/manifest` | endpoint | - |
| `bridge profile diagnose` | `GET /bridge/v2/diagnostics/profile/diagnose` | endpoint | - |
| `bridge profile inspect` | `GET /bridge/v2/diagnostics/profile` | endpoint | - |
| `bridge status` | `GET /bridge/v2/health` | endpoint | - |
| `library annotation export` | `library.export_annotations` | capability | - |
| `library annotation list` | `library.list_annotations` | capability | - |
| `library item attachments` | `library.get_item_attachments` | capability | - |
| `library item get` | `library.get_item_detail` | capability | - |
| `library item notes` | `library.get_item_notes` | capability | - |
| `library item search` | `library.search_items` | capability | - |
| `library items export-research-bundle` | `items.export_research_bundle` | capability | - |
| `library items list` | `library.list_items` | capability | - |
| `library note get` | `library.get_note_detail` | capability | - |
| `library note payload` | `library.get_note_payload` | capability | - |
| `library note payloads` | `library.list_note_payloads` | capability | - |
| `library readiness audit` | `library.readiness_audit` | capability | - |
| `library readiness missing-analysis` | `library.readiness_audit` | capability | - |
| `library readiness missing-markdown` | `library.readiness_audit` | capability | - |
| `library readiness missing-pdf` | `library.readiness_audit` | capability | - |
| `library saved-searches list` | `library.list_saved_searches` | capability | - |
| `library snapshot` | `library.sync_snapshot` | capability | - |
| `synthesis artifact export-filtered` | `paper_artifacts.export_filtered` | capability | - |
| `synthesis artifact manifest` | `paper_artifacts.get_manifest` | capability | - |
| `synthesis artifact read` | `paper_artifacts.read` | capability | - |
| `synthesis artifact resolve-topic-digest` | `paper_artifacts.resolve_topic_digest` | capability | - |
| `synthesis cache invalidate` | `POST /bridge/v2/synthesis/cache/invalidate` | endpoint | - |
| `synthesis cache refresh-reference-sidecar` | `reference_sidecar.refresh` | capability | dangerous |
| `synthesis cache status` | `GET /bridge/v2/synthesis/cache/status` | endpoint | - |
| `synthesis concept query` | `concepts.query` | capability | - |
| `synthesis evidence context` | `synthesis.read_semantic_context` | capability | - |
| `synthesis evidence search` | `synthesis.search_evidence` | capability | - |
| `synthesis evidence semantic-search` | `synthesis.search_semantic_evidence` | capability | - |
| `synthesis graph get-layout` | `citation_graph.get_layout` | capability | cache-view |
| `synthesis graph get-metrics` | `citation_graph.get_metrics` | capability | cache-view |
| `synthesis graph get-slice` | `citation_graph.get_slice` | capability | cache-view |
| `synthesis graph overview` | `citation_graph.get_overview` | capability | cache-view |
| `synthesis graph query-cluster` | `citation_graph.query_cluster` | capability | cache-view |
| `synthesis graph rank-external-references` | `citation_graph.rank_external_references` | capability | cache-view |
| `synthesis graph rank-library-papers` | `citation_graph.rank_library_papers` | capability | cache-view |
| `synthesis graph refresh-metrics` | `citation_graph.refresh_metrics` | capability | dangerous |
| `synthesis graph update` | `citation_graph.update` | capability | dangerous |
| `synthesis index library get` | `library_index.get` | capability | cache-view |
| `synthesis index reference get` | `reference_index.get` | capability | cache-view |
| `synthesis index status` | `GET /bridge/v2/synthesis/index/status` | endpoint | - |
| `synthesis insight attention-queue` | `insights.get_attention_queue` | capability | - |
| `synthesis resolver resolve` | `resolvers.resolve` | capability | - |
| `synthesis schema get` | `schemas.get` | capability | - |
| `synthesis topic export-research-bundle` | `topics.export_research_bundle` | capability | - |
| `synthesis topic find-by-paper-ref` | `topics.find_by_paper_ref` | capability | - |
| `synthesis topic get-context` | `topics.get_context` | capability | - |
| `synthesis topic get-planning-context` | `topics.get_planning_context` | capability | - |
| `synthesis topic get-report` | `topics.get_report` | capability | - |
| `synthesis topic get-review-input` | `topics.get_review_input` | capability | - |
| `synthesis topic list` | `topics.list` | capability | - |
| `synthesis topic search` | `topics.search` | capability | - |
| `workflow agent-abandon` | `POST /bridge/v2/workflows/agent-runs/{agentRunId}/abandon` | endpoint | - |
| `workflow agent-apply` | `POST /bridge/v2/workflows/agent-runs/{agentRunId}/apply` | endpoint | - |
| `workflow agent-apply-status` | `GET /bridge/v2/workflows/agent-runs/{agentRunId}/apply` | endpoint | - |
| `workflow agent-renew` | `POST /bridge/v2/workflows/agent-runs/{agentRunId}/renew` | endpoint | - |
| `workflow agent-run` | `POST /bridge/v2/workflows/agent-run` | endpoint | - |
| `workflow agent-run` | `GET /bridge/v2/files/{fileId}` | endpoint | - |
| `workflow defaults` | `POST /bridge/v2/workflows/defaults` | endpoint | - |
| `workflow describe` | `POST /bridge/v2/workflows/describe` | endpoint | - |
| `workflow execution acquire` | `POST /bridge/v2/workflow-executions/acquire` | endpoint | - |
| `workflow execution get-submission` | `POST /bridge/v2/workflow-executions/get_submission` | endpoint | - |
| `workflow execution report-failure` | `POST /bridge/v2/workflow-executions/report_failure` | endpoint | - |
| `workflow execution submit-result` | `POST /bridge/v2/workflow-executions/submit_result` | endpoint | - |
| `workflow list` | `GET /bridge/v2/workflows` | endpoint | - |
| `workflow profile describe` | `POST /bridge/v2/workflows/provider-profiles/describe` | endpoint | - |
| `workflow profile list` | `GET /bridge/v2/workflows/provider-profiles` | endpoint | - |
| `workflow profile refresh` | `POST /bridge/v2/workflows/provider-profiles/refresh` | endpoint | - |
| `workflow profile validate` | `POST /bridge/v2/workflows/provider-profiles/validate` | endpoint | - |
| `workflow queue cancel` | `POST /bridge/v2/workflows/queue/{queueId}/cancel` | endpoint | - |
| `workflow queue list` | `GET /bridge/v2/workflows/queue` | endpoint | - |
| `workflow requirements` | `POST /bridge/v2/workflows/requirements` | endpoint | - |
| `workflow submission get` | `GET /bridge/v2/workflows/submissions/{submissionId}` | endpoint | - |
| `workflow submit` | `POST /bridge/v2/workflows/submit` | endpoint | - |
| `workflow validate` | `POST /bridge/v2/workflows/validate` | endpoint | - |
| `run active` | `GET /bridge/v2/tasks/active` | endpoint | - |
| `run cancel` | `POST /bridge/v2/workflows/runs/{workflowRunId}/cancel` | endpoint | - |
| `run get` | `GET /bridge/v2/workflows/runs/{workflowRunId}` | endpoint | - |
| `run list` | `GET /bridge/v2/tasks` | endpoint | - |
| `run notification ack` | `POST /bridge/v2/notifications/ack` | endpoint | - |
| `run notification list` | `GET /bridge/v2/notifications` | endpoint | - |
| `run notification wait` | `GET /bridge/v2/notifications` | endpoint | - |
| `run permission get` | `GET /bridge/v2/permissions/{permissionRequestId}` | endpoint | - |
| `run permission pending` | `GET /bridge/v2/permissions/pending` | endpoint | - |
| `run recent` | `GET /bridge/v2/tasks/recent` | endpoint | - |
| `run skill connect` | `POST /bridge/v2/skill-runs/{skillRunId}/connect` | endpoint | - |
| `run skill events` | `GET /bridge/v2/skill-runs/{skillRunId}/events` | endpoint | - |
| `run skill get` | `GET /bridge/v2/skill-runs/{skillRunId}` | endpoint | - |
| `run skill recent` | `GET /bridge/v2/skill-runs/recent` | endpoint | - |
| `run skill reply` | `POST /bridge/v2/skill-runs/{skillRunId}/reply` | endpoint | - |
| `run workflow recent` | `GET /bridge/v2/workflows/runs` | endpoint | - |
| `mutation collection add-items` | `collection.updateMembership` | capability | - |
| `mutation collection create` | `collection.create` | capability | - |
| `mutation collection remove-items` | `collection.updateMembership` | capability | - |
| `mutation get-operation` | `mutation.get_operation` | capability | - |
| `mutation item attach-file` | `attachments.create` | capability | - |
| `mutation item update` | `item.updateMetadata` | capability | - |
| `mutation literature-ingest` | `literature.ingest` | capability | - |
| `mutation note create` | `notes.create` | capability | - |
| `mutation note update` | `notes.updateContent` | capability | - |
| `mutation note upsert-payload` | `notes.upsertPayload` | capability | - |
| `mutation tag add` | `item.updateTags` | capability | - |
| `mutation tag remove` | `item.updateTags` | capability | - |
| `file download` | `GET /bridge/v2/files/{fileId}` | endpoint | - |
| `file upload` | `POST /bridge/v2/files/upload` | endpoint | - |
| `product download` | `workflow_products.export` | capability | - |
| `product get` | `workflow_products.get` | capability | - |
| `product list` | `workflow_products.list` | capability | - |
| `product remove` | `workflow_products.remove` | capability | - |
| `operation get` | `GET /bridge/v2/operations/{operationId}` | endpoint | - |
| `debug acp-skill-run reapply-result` | `debug.acpSkillRun.reapplyResult` | capability | - |
| `debug persistence` | `debug.persistence.snapshot` | capability | - |
| `debug status` | `debug.status` | capability | - |
| `debug synthesis cache` | `debug.synthesis.cache.list` | capability | - |
| `debug synthesis clean-install-reset` | `debug.synthesis.cleanInstallReset` | capability | dangerous |
| `debug synthesis diff` | `debug.synthesis.diff` | capability | - |
| `debug synthesis inspect-paper` | `debug.synthesis.paper.inspect` | capability | - |
| `debug synthesis inspect-topic` | `debug.synthesis.topic.inspect` | capability | - |
| `debug synthesis operations` | `debug.synthesis.operations.list` | capability | - |
| `debug synthesis profiler` | `debug.synthesis.profiler.list` | capability | - |
| `debug synthesis snapshot` | `debug.synthesis.snapshot` | capability | - |
| `debug tasks` | `debug.tasks.snapshot` | capability | - |
| `call` | `POST /bridge/v2/call` | service | - |
| `context current` | `GET /bridge/v2/context/current` | endpoint | - |
| `context selection get` | `GET /bridge/v2/context/selection` | endpoint | - |
| `acquisition activate` | `acquisition.activate` | capability | - |
| `acquisition cancel-download` | `acquisition.cancel_download` | capability | - |
| `acquisition download` | `acquisition.download` | capability | - |
| `acquisition get-download` | `acquisition.get_download` | capability | - |
| `acquisition navigate` | `acquisition.navigate` | capability | - |
| `acquisition observe` | `acquisition.observe` | capability | - |
| `acquisition open` | `acquisition.open` | capability | - |
| `acquisition profiles` | `acquisition.profiles` | capability | - |
| `acquisition release` | `acquisition.release` | capability | - |
| `navigation focus-zotero` | `navigation.focus_zotero` | capability | - |
| `navigation open-item` | `navigation.open_item` | capability | - |
| `navigation open-reader-location` | `navigation.open_reader_location` | capability | - |
| `navigation reveal-items` | `navigation.reveal_items` | capability | - |
| `navigation select-collection` | `navigation.select_collection` | capability | - |
| `navigation select-library-view` | `navigation.select_library_view` | capability | - |
| `navigation select-saved-search` | `navigation.select_saved_search` | capability | - |

#### Library guidance

- Use inline JSON with `--query` by default. Use stdin, `@file`, or a bare JSON file path only when that source is intentional.
- Use `zotero-bridge library item search --query '{"query":"graph","limit":10}'` for finite candidate discovery.
- Use `zotero-bridge library items list --query '{"limit":50,"collectionKey":"COLL"}'` for bounded library inventory pages.
- Use `zotero-bridge library snapshot --query '{"limit":200}'` for the first local metadata index page.
- Use `zotero-bridge library readiness missing-pdf|missing-markdown|missing-analysis --query '{"limit":100}'` before scheduling PDF retrieval, Markdown conversion, or literature-analysis work.
- `library item search` accepts `query`, `limit`, `maxResults`, `cursor`, `libraryIds`, `itemRefs`, `collectionRef`, `tag`, `itemType`, `sourceKinds` in `--query`.
- `library items list` accepts `libraryId`, `collection`, `collectionId`, `collectionKey`, `collectionLibraryId`, `tag`, `itemType`, `filter`, `limit`, `cursor` in `--query`.
- `library snapshot` accepts `libraryId`, `batchSize`, `snapshotId`, `cursor` in `--query`.
- `library readiness audit` accepts `libraryId`, `collection`, `collectionId`, `collectionKey`, `collectionLibraryId`, `tag`, `itemType`, `filter`, `limit`, `cursor`, `checks`, `missingOnly`, `missing_only` in `--query`; Markdown and analysis readiness reuse the Zotero Artifacts column rules.
- Omit `cursor` on the first library, snapshot, or readiness page. When `hasMore` is true, pass the exact returned opaque `nextCursor`; never construct or increment a cursor.

#### Large response pagination

- Treat `response:paged` capabilities as one-page reads. Iterate the returned cursor metadata instead of assuming one call returns the whole collection.
- `synthesis graph overview` returns summary plus paged `nodes`, `edges`, `hover_only_nodes`, and `hover_only_edges`. Use `cursor`/`limit` for all sections together or section cursors such as `nodeCursor`, `edgeCursor`, `hoverNodeCursor`, and `hoverEdgeCursor`.
- Use `synthesis graph get-slice`, `synthesis graph get-layout`, or `synthesis graph get-metrics` when the task needs a coherent bounded subgraph, layout, or ranked metric page instead of the entire citation graph.
- `synthesis topic list`, `synthesis index library get`, graph metrics, and graph rankings are paged reads. Do not build workflows that rely on stdout containing every topic, index row, graph node, edge, or rank item in one response.

#### Resolver payloads

- `synthesis resolver resolve` accepts direct resolver fields in `--query`; do not wrap them in a top-level `resolver` object.
- Allowed selector fields are `tag`, `collection_key`, and `paper_refs`; at least one selector is required.
- `combine` is optional and defaults to `union`; use `intersection` when every provided selector type must match.
- `tag` accepts a tag string, a tag array, or an `{ and, or, not }` object. `collection_key` accepts a string or string array. `paper_refs` accepts canonical `libraryId:itemKey` refs.
- Examples: `zotero-bridge synthesis resolver resolve --query '{"tag":{"and":["object-detection"],"not":["nlp-transformer"]}}'`; `zotero-bridge synthesis resolver resolve --query '{"tag":"topic:vision","collection_key":["COLL_A"],"combine":"intersection"}'`.
- Unsupported fields are rejected: `resolver`, `topic_resolver`, `mode`, `query`, `include`, and `exclude`.

#### Workflow payloads

- Use `workflow describe --workflow <id>` or `workflow requirements --workflow <id>` before submit when selection, workflow options, or provider profile requirements are unclear.
- `workflow submit` and `workflow validate` use `--selection <JSON_OR_FILE>` for an item ref array or `--none` for no-selection workflows.
- Put manifest parameter values in `--workflow-options`; put only `schema`, `backendId`, and `providerOptions` in `--provider-profile`.
- Never put bearer tokens, backend auth, base URLs, or local paths in provider profile files.
- Use `workflow agent-run --workflow <id> (--selection <JSON_OR_FILE> | --none) --output-dir <DIR>` when the calling agent should execute the workflow itself from a downloaded handoff bundle.
- `workflow agent-run` does not accept workflow options, provider profiles, or agent-engine flags, and it does not start a Host backend task; the host only prepares request context for the handoff.
- `workflow agent-run` gates bundle creation only on `inputs`; `validateSelection` is returned as `applyStatus` advisory and is recalculated when apply-back is submitted.
- Use `workflow agent-apply <agentRunId> --result <agentRequestId>=<bundlePath>` after finalizing a SkillRunner-compatible output bundle from the handoff output contract.
- Agent-run apply-back is one-shot. Approval denial does not consume the agentRunId, but once applyResult starts the agentRunId cannot be reused.

#### Runtime control payloads

- Use `run get <workflowRunId>` for workflow-level runtime status and known skill run projections.
- Use `run active` for the lightweight global active-task list; it excludes transcripts, local paths, and provider-private payloads.
- Use `run cancel <workflowRunId>` for workflow-level cancellation intent; cancellation does not imply immediate terminal state.
- Use `run skill get|reply|connect <skillRunId>` for explicit skill run interactions. Do not infer a skill run target from a workflow run id.

#### Debug capabilities

| Capability | Category | Approval | Input | CLI exposure | Flags |
| --- | --- | --- | --- | --- | --- |
| `debug.acpSkillRun.reapplyResult` | debug | `none` | `object` | `debug acp-skill-run reapply-result` | debug-only, mcp-mirror |
| `debug.persistence.snapshot` | debug | `none` | `object` | `debug persistence` | debug-only, mcp-mirror |
| `debug.skillrunner.connections.snapshot` | debug | `none` | `object` |  | debug-only, mcp-mirror |
| `debug.status` | debug | `none` | `object` | `debug status` | debug-only, mcp-mirror |
| `debug.synthesis.cache.list` | debug | `none` | `object` | `debug synthesis cache` | debug-only, mcp-mirror |
| `debug.synthesis.cleanInstallReset` | debug | `zotero-ui-required` | `object` | `debug synthesis clean-install-reset` | debug-only, dangerous, mcp-mirror |
| `debug.synthesis.diff` | debug | `none` | `object` | `debug synthesis diff` | debug-only, mcp-mirror |
| `debug.synthesis.operations.list` | debug | `none` | `object` | `debug synthesis operations` | debug-only, mcp-mirror |
| `debug.synthesis.paper.inspect` | debug | `none` | `object` | `debug synthesis inspect-paper` | debug-only, mcp-mirror |
| `debug.synthesis.profiler.list` | debug | `none` | `object` | `debug synthesis profiler` | debug-only, mcp-mirror |
| `debug.synthesis.snapshot` | debug | `none` | `object` | `debug synthesis snapshot` | debug-only, mcp-mirror |
| `debug.synthesis.topic.inspect` | debug | `none` | `object` | `debug synthesis inspect-topic` | debug-only, mcp-mirror |
| `debug.tasks.snapshot` | debug | `none` | `object` | `debug tasks` | debug-only, mcp-mirror |
| `debug.zotero.eval` | debug | `zotero-ui-required` | `object` | `raw call only` | debug-only, dangerous, raw-only, mcp-mirror |

MCP tools mirror Host Bridge capability names from the executable contract and return structured content containing `{ capability, approval, data }`.
<!-- host-bridge-surface:doc-surface:end -->

## 2. 通信模型

CLI 通过本机 HTTP JSON 调用 Host Bridge：

```text
zotero-bridge
  -> HTTP JSON + Bearer token
  -> Host Bridge /bridge/v2
  -> Host capability broker / workflow control / file registry
```

Host Bridge 协议版本为：

```text
host-bridge.v2
```

CLI 输出 schema 为：

```text
zotero-bridge.cli.v5
```

除 `GET /bridge/v2/health` 以外，Host Bridge endpoint 都要求 bearer
token。token 由插件生成，不应写入 prompt、普通日志或 agent 可提交的
产物。

## 3. 连接配置

`zotero-bridge` 读取 endpoint、profile 和 token 的优先级如下。

Endpoint：

- 命令行参数：`--endpoint`
- 环境变量：`ZOTERO_BRIDGE_ENDPOINT`
- profile 字段：`endpoint`

Profile：

- 命令行参数：`--profile`
- 环境变量：`ZOTERO_BRIDGE_PROFILE`
- Zotero Agents well-known profile

Token：

- 环境变量：`ZOTERO_BRIDGE_TOKEN`
- profile 顶层字段：`tokenEnv`
- profile 字段：`auth.tokenEnv`
- profile 顶层字段：`token`
- profile 字段：`auth.token`

Endpoint 必须是 `http://`，并且路径必须包含 `/bridge/v2`。当前 CLI 不会
猜测随机端口；缺少 endpoint 时返回 `config_missing_endpoint`。

Scope：

- 环境变量：`ZOTERO_BRIDGE_SCOPE`
- profile 字段：`scope`

`ZOTERO_BRIDGE_SCOPE` 必须是 JSON 对象字符串，优先级高于 profile
`scope`。插件为 SkillRunner backend job 注入 `ZOTERO_BRIDGE_SCOPE`，用于把
该 task 发起的 Host Bridge 写库审批路由回 SkillRunner panel。

### 3.1 ACP run profile

ACP run workspace 中的 profile 由插件生成，路径通常由
`ZOTERO_BRIDGE_PROFILE` 指向 `.zotero-bridge/profile.json`。该文件不保存
token 明文，而是通过 `auth.tokenEnv` 引用 `ZOTERO_BRIDGE_TOKEN`：

```json
{
  "schema": "zotero-bridge.profile.v1",
  "protocol": "host-bridge.v2",
  "endpoint": "http://127.0.0.1:26570/bridge/v2",
  "connectionMode": "local",
  "auth": {
    "type": "bearer",
    "tokenEnv": "ZOTERO_BRIDGE_TOKEN"
  },
  "scope": {
    "kind": "acp-skill-run",
    "requestId": "acp-run-request-id",
    "runId": "acp-run-request-id"
  }
}
```

`scope` 用于把需要审批的 Host Bridge CLI 请求关联回当前 ACP 上下文。
当 `scope.kind` 是 `acp-skill-run` 或 `acp-run`，且包含 `requestId` 或
`runId` 时，审批请求会进入 ACP Skills UI。当 `scope.kind` 是 `acp-chat`，
且包含当前 conversation id 时，审批请求会进入 ACP Chat panel。
当 `scope.kind` 是 `skillrunner-run`，且包含 `requestId` 或 `runId` 时，
审批请求会进入 SkillRunner panel 当前 task 的提示区。

部分 workflow 可以声明允许跳过写库审批。只有在 workflow 声明该能力、用户
在提交任务时勾选“自动批准写库”、且 ACP run profile 由插件注册后，scope
才会额外包含 `autoApproveWrites: true`。该标记只影响当前 run 内的 Host
Bridge 写库 mutation；该 per-run 标记不影响 workflow submit。workflow submit
只有在 Zotero 端全局开启 `hostBridgeDisableWriteApproval` 时才会一起跳过审批；
手工伪造 scope 不会绕过审批。

### 3.2 Well-known profile

普通终端中的 `zotero-bridge` 可以读取用户级 well-known profile。当前实现
会按平台写入 `bridge-profile.json`：

- Windows：`%LOCALAPPDATA%\zotero-agents\bridge-profile.json`
- macOS：`~/Library/Application Support/zotero-agents/bridge-profile.json`
- Linux：`${XDG_DATA_HOME:-~/.local/share}/zotero-agents/bridge-profile.json`

Zotero 在监听成功后发布 profile。更新以完整文件原子替换，避免 CLI 在恢复或轮换令牌时读到半份 JSON。

well-known profile 可直接保存 `auth.token`：

```json
{
  "schema": "zotero-bridge.profile.v1",
  "protocol": "host-bridge.v2",
  "endpoint": "http://127.0.0.1:26570/bridge/v2",
  "connectionMode": "local",
  "auth": {
    "type": "bearer",
    "token": "<redacted>"
  },
  "source": "well-known",
  "updatedAt": "2026-05-21T00:00:00.000Z"
}
```

文档和日志中只能使用占位符或 masked token，不应记录真实 token。

### 3.3 Remote LAN profile

远程主机调用 Host Bridge 时，必须在 Zotero 偏好页启用 LAN 访问。LAN
访问会强制使用固定端口；如果固定端口不可用，Host Bridge 会报错而不是
切到随机端口。远程配置应使用手动复制的 master token，而不是自动轮换的
本机 token：

```json
{
  "schema": "zotero-bridge.profile.v1",
  "protocol": "host-bridge.v2",
  "endpoint": "http://<zotero-host-ip>:26570/bridge/v2",
  "connectionMode": "remote",
  "auth": {
    "type": "bearer",
    "token": "<master-token>"
  },
  "source": "manual-remote"
}
```

master token 只通过偏好页手动创建/轮换，并以加密 envelope 存入 prefs。
该加密用于避免 prefs 明文暴露，不等同于 OS keychain。Host Bridge 同时
接受当前自动 token 和 master token；manifest/status 只显示 masked token。

文件下载同样支持远程 profile：`zotero-bridge file download <fileId>
--output <path>` 会调用远程 endpoint 的 `/files/{fileId}`，仍然只接受
broker-issued opaque file id，不接受本地路径。

当 profile 声明 `connectionMode: "remote"` 时，CLI 会在已认证请求中发送
`X-Zotero-Bridge-Connection-Mode: remote`。Host Bridge 会据此避免把导出
结果直接写到调用方文件系统。当前 remote 模式下，`topics.get_context`
带 `outputPath/output_path` 和 `paper_artifacts.export_filtered` 会返回
`delivery.mode: "bridge-download"`，调用方必须先执行响应里的
`delivery.downloadCommand` 下载 zip bundle，再按 `delivery.unpackHint` 解压。

### 3.4 SkillRunner 托管环境 template profile

SkillRunner 托管环境可以预置一个 well-known template profile，只保存稳定
结构，不保存每次运行的 endpoint 或 token。每次提交任务时，插件会把当前
Host Bridge 远程 LAN endpoint 和 token 翻译成通用环境变量注入到
`runtime_options.env`。如果偏好页没有填写“发送给远程主机的本机 IP”，插件会调用
SkillRunner backend 的 `GET /v1/runtime/network/client-address`，使用 backend 从当前 HTTP
请求看到的 `client_ip` 作为本机 LAN IP；偏好页中的
`hostBridgeAdvertisedHost` 仅作为手动 override，并优先于后端反射结果：

```json
{
  "ZOTERO_BRIDGE_ENDPOINT": "http://<advertisedHost>:<pinnedPort>/bridge/v2",
  "ZOTERO_BRIDGE_TOKEN": "<current-host-bridge-token>",
  "ZOTERO_BRIDGE_SCOPE": "{\"kind\":\"skillrunner-run\",\"requestId\":\"<request-id>\",\"runId\":\"<request-id>\"}"
}
```

CLI endpoint 解析顺序保持为 `--endpoint` > `ZOTERO_BRIDGE_ENDPOINT` >
`profile.endpoint`，token 解析优先使用 `ZOTERO_BRIDGE_TOKEN`。CLI 也支持
`ZOTERO_BRIDGE_CONNECTION_MODE=local|remote` 覆盖 `profile.connectionMode`，
并使用 `ZOTERO_BRIDGE_SCOPE` 覆盖 template profile 中的 `scope`。
因此发布包中的通用 template profile 可以默认声明 `connectionMode: "local"`，
再由远程 SkillRunner job 注入 `ZOTERO_BRIDGE_CONNECTION_MODE=remote`；也可以
直接保存 remote template profile，并通过 `auth.tokenEnv:
"ZOTERO_BRIDGE_TOKEN"` 读取每次运行注入的 token：

```json
{
  "schema": "zotero-bridge.profile.v1",
  "protocol": "host-bridge.v2",
  "endpoint": "http://127.0.0.1:0/bridge/v2",
  "connectionMode": "local",
  "auth": {
    "type": "bearer",
    "tokenEnv": "ZOTERO_BRIDGE_TOKEN"
  },
  "source": "skillrunner-template"
}
```

v1 仅支持 LAN 远程调用。插件只会使用 Host Bridge status 中的
手动 advertised host，或 SkillRunner 后端反射得到的 client IP 与 pinned port
组成 remote endpoint；
若 LAN 未启用、固定端口不可用、手动 host 或反射 `client_ip` 不可用、loopback
或 `0.0.0.0`，任务会在准备阶段失败，不会提交带错误 endpoint 的 SkillRunner
job。

远程 SkillRunner 环境中的 agent 如果看到如下交付字段，应照命令下载并解压：

```json
{
  "delivery": {
    "mode": "bridge-download",
    "bundle": {
      "fileId": "file-...",
      "displayName": "topic-context-object-detection-semantic.zip",
      "contentType": "application/zip",
      "size": 1234,
      "expiresAt": "2026-06-16T00:30:00.000Z"
    },
    "downloadCommand": "zotero-bridge file download file-... --output topic-context-object-detection-semantic.zip",
    "unpackHint": "unzip topic-context-object-detection-semantic.zip -d ."
  }
}
```

## 4. ACP run workspace 注入

ACP skill run 准备阶段会生成 `.zotero-bridge` 目录：

- `.zotero-bridge/profile.json`：当前 run 的 Host Bridge profile。
- `.zotero-bridge/README.md`：写给 agent 的运行时使用提示。

该目录属于共享 run workspace 的 Host Bridge 注入面。ACP runner-owned
result/input manifest 文件由 provider 另行放在 `result/<skillId>.n/` 与
`.acp/<skillId>.n/` 子空间；这不改变 Host Bridge CLI 的 profile、token
或命令解析行为。

同时，插件会向 backend runtime 注入环境变量：

- `ZOTERO_BRIDGE_PROFILE`
- `ZOTERO_BRIDGE_TOKEN`
- `PATH`，当 CLI 可用时临时加入 bundled CLI 所在目录。

Agent 应直接调用裸命令 `zotero-bridge`，不要把插件内部 binary 路径写入
prompt、产物或脚本。run workspace profile 不保存 token 明文；token 只通过
环境变量传给 CLI。

如果 CLI binary、Host Bridge endpoint 或 token 不可用，本次 run 的诊断
会记录不可用原因。默认不会启用显式 MCP 兼容路径。

## 5. CLI 命令树

所有命令都支持顶层 `--endpoint` 和 `--profile`。

```text
zotero-bridge bridge status
zotero-bridge bridge manifest
zotero-bridge call <capability> [--input <JSON_OR_FILE>]
zotero-bridge library items list --query '{"limit":50,"collectionKey":"COLL"}'
zotero-bridge library snapshot --query '{"libraryId":1,"batchSize":200}'
zotero-bridge library item search --query '{"query":"...","limit":10,"libraryIds":[1]}'
zotero-bridge library item get (--key <key> | --id <id>) [--library-id <id>]
zotero-bridge library item notes (--key <key> | --id <id>) [--limit <n>] [--cursor <opaque>]
zotero-bridge library item attachments (--key <key> | --id <id>) [--library-id <id>] [--limit <n>] [--cursor <opaque>]
zotero-bridge library note get (--key <key> | --id <id>) [--format text|html] [--offset <n>] [--max-chars <n>]
zotero-bridge library note payloads (--key <key> | --id <id>) [--limit <n>] [--cursor <opaque>]
zotero-bridge library note payload (--key <key> | --id <id>) --payload-type <type>
zotero-bridge library saved-searches list [--library-id <id>] [--limit <n>] [--cursor <opaque>]
zotero-bridge synthesis topic <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis graph <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis artifact <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis insight <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge mutation literature-ingest --input <JSON_OR_FILE>
zotero-bridge workflow list
zotero-bridge workflow describe --workflow <id> [--workflow-options <JSON_OR_FILE>]
zotero-bridge workflow defaults --workflow <id>
zotero-bridge workflow profile refresh --backend <id>
zotero-bridge workflow submit --workflow <id> (--selection <JSON_OR_FILE> | --none) [--workflow-options <JSON_OR_FILE>] [--provider-profile <JSON_OR_FILE>]
zotero-bridge workflow agent-run --workflow <id> (--selection <JSON_OR_FILE> | --none) [--output-dir <DIR>]
zotero-bridge run get <workflowRunId>
zotero-bridge run cancel <workflowRunId> [--reason <reason>] [--message <message>]
zotero-bridge run list [--workflow <id>] [--backend <id>] [--backend-type <type>] [--request <id>] [--run <runId>] [--state <state>] [--active-only]
zotero-bridge run active
zotero-bridge run skill get <skillRunId>
zotero-bridge run skill reply <skillRunId> --message <message>
zotero-bridge run skill connect <skillRunId>
zotero-bridge file download <fileId> --output <path> [--force]
```

`library snapshot` 返回 `nextCursor`、`hasMore`、`returned` 和 `totalScanned`，
适合本地索引服务分页同步 Zotero 元数据。

`zotero-bridge --help` 和各级 subcommand `--help` 是 CLI 自探索入口。
逐命令的可复现实现规格见本文末尾“命令级实现参考”。

### 5.1 状态与 manifest

`bridge status` 调用 `GET /bridge/v2/health`，不需要 token。它用于确认 bridge 是否
可达，以及协议版本是否兼容。

`bridge manifest` 调用 `GET /bridge/v2/manifest`，需要 token。manifest 包含：

- `protocol`
- endpoint bind metadata
- masked auth metadata
- capabilities
- workflow control 支持状态
- file download 支持状态
- CLI metadata

当前 manifest 中 CLI metadata 固定为：

```json
{
  "supported": true,
  "schema": "zotero-bridge.cli.v5"
}
```

`cli.supported` 表示 Host Bridge 协议支持 `zotero-bridge` CLI 访问，不表示
当前 shell 的 `PATH` 一定已经配置。

### 5.2 语义命令

推荐 agent 优先使用语义命令，而不是 raw capability call：

- `library item search` -> `library.search_items`
- `library item get` -> `library.get_item_detail`
- `library item notes` -> `library.get_item_notes`
- `library item attachments` -> `library.get_item_attachments`
- `library items list` -> `library.list_items`
- `library snapshot` -> `library.sync_snapshot`
- `library note get` -> `library.get_note_detail`
- `library note payloads` -> `library.list_note_payloads`
- `library note payload` -> `library.get_note_payload`
- `synthesis topic list` -> `topics.list`
- `synthesis topic get-context` -> `topics.get_context`
- `synthesis topic get-report` -> `topics.get_report`
- `synthesis topic get-review-input` -> `topics.get_review_input`
- `synthesis schema get` -> `schemas.get`
- `synthesis concept query` -> `concepts.query`
- `synthesis index library get` -> `library_index.get`
  sidecar cache view, not synchronized Zotero Library truth
- `synthesis resolver resolve` -> `resolvers.resolve`
- `synthesis graph get-metrics` -> `citation_graph.get_metrics`
  sidecar cache view, not synchronized Zotero Library truth
- `synthesis graph rank-external-references` ->
  `citation_graph.rank_external_references`
- `synthesis graph rank-library-papers` ->
  `citation_graph.rank_library_papers`
- `synthesis insight attention-queue` -> `insights.get_attention_queue`
- `synthesis artifact export-filtered` -> `paper_artifacts.export_filtered`
- `mutation literature-ingest` -> `literature.ingest`
- raw `call notes.upsertPayload` -> upsert one
  embedded workflow payload attachment on a Zotero note

这些命令不会直接读取 Zotero SQLite、storage 目录或本地文件路径。读命令只通过
Host Bridge capability 返回 JSON-safe DTO；`mutation literature-ingest` 只通过审批后的
Host Bridge mutation 写入 Zotero。完整语义命令映射以 1.1 的 generated
surface 为准。

Synthesis registry、library-index、citation-graph 相关读命令只暴露插件
sidecar cache 视图，可能滞后或为空。需要当前 Zotero 条目、笔记、附件、标签、
集合、related item 等事实时，应使用 `library item` / `library note` 命令直读 Zotero Library；
需要当前 digest/topic 生成物时，应使用 artifact-oriented synthesis 读命令。

### 5.3 Raw capability call

`call <capability>` 是高级诊断接口，用于直接调用 `POST /bridge/v2/call`。
常规读取场景应优先使用 `item`、`note`、`topics`、`citation-graph`、
`library-index`、`reference-index`、`paper-artifacts`、`resolvers`、
`schemas`、`concepts` 和 `insights` 语义命令，而不是手写 raw capability
name。

`--input` 支持：

- inline JSON，例如 `{"key":"ABCD1234","libraryId":1}`
- JSON 文件路径
- `@file` 语法
- `-`，从 stdin 读取 JSON

省略 `--input` 时使用 `{}`。

当前主要 capability 包括：

- `context.get_current_view`
- `context.get_selected_items`
- `library.search_items`
- `library.list_items`
- `library.sync_snapshot`
- `library.get_item_detail`
- `library.get_item_notes`
- `library.get_note_detail`
- `library.list_note_payloads`
- `library.get_note_payload`
- `library.get_item_attachments`
- canonical mutation capabilities (for example `literature.ingest`,
  `notes.upsertPayload`, and `attachments.create`)
- `diagnostic.get_status`

Canonical mutation execution requires Zotero-side approval; pass `dryRun: true` for
an authority-free preview.

### 5.4 Workflow 命令

`workflow list` 返回已加载 workflow 的摘要，包括 id、label、provider、
version、source kind、是否可配置、是否接受 no-selection 输入等。

`workflow describe` 返回指定 workflow 的 selection 要求、workflow option schema、
可用 backend profiles、provider option schema，以及基于本次
`--workflow-options` / `--provider-profile` draft 规范化后的预览。describe 是只读
endpoint，不会提交 workflow。

`workflow submit` 需要显式 selection，不会使用 Zotero 当前 UI selection
作为 fallback。`--items` 接收 Zotero item ref 数组，并映射为
`selection.kind="items"`：

```json
[
  {
    "key": "ABCD1234",
    "libraryId": 1
  }
]
```

或 no-selection workflow 使用 `--none`，映射为：

```json
{
  "kind": "none"
}
```

`--workflow-options` 只传 workflow manifest `parameters` 对应的值。
`--provider-profile` 是本次执行覆盖文件，只允许包含 `schema`、
`backendId` 和 `providerOptions`；不得保存 bearer token、backend auth、
baseUrl 或本地路径。

`workflow submit` 默认会请求 Zotero UI 审批；如果 Zotero 端全局开启
`hostBridgeDisableWriteApproval`，则会跳过该审批。审批通过或被全局跳过后，
Host Bridge 复用现有 workflow preparation、duplicate guard、execution 和 apply
seam。submit 不等待完整 workflow 结束，而是返回 runId、jobIds、初始 task
状态和 permission 结果。

`run get <workflowRunId>` 查询单个 workflow run 的当前/历史状态，并返回其
已知 skill run 轻量视图。

### 5.5 Run 命令

`run list` 查询 active 和 recent task summary。当前过滤项包括：

- `--workflow`
- `--backend`
- `--backend-type`
- `--request`
- `--run`
- `--state`
- `--active-only`

`--active-only` 会让请求带上 `includeHistory=false`，只返回 active runtime
rows。

`run active` 查询轻量 active task 列表，仅返回 running、waiting 与
failed-retriable 任务，不返回 transcript、本地路径或 provider-private payload。

`run skill get|reply|connect <skillRunId>` 只接受显式 skill run 句柄，不从
workflow run id 隐式推断交互目标。

### 5.6 File download

`file download` 只接受 broker 签发的 opaque `fileId`：

```text
zotero-bridge file download file-... --output paper.pdf
```

`fileId` 不能是本地路径，不能包含 `/`、`\`、`..` 或 `:`。未知、过期或不可用
的 file handle 会返回结构化错误。

默认不覆盖已有输出文件；需要覆盖时显式传 `--force`。成功 payload 只返回
`outputName`，不会回显完整本地输出路径：

```json
{
  "command": "file.download",
  "fileId": "file-...",
  "outputName": "paper.pdf",
  "bytesWritten": 12345,
  "contentType": "application/pdf",
  "overwritten": false
}
```

下载不需要审批，但只能下载 Host Bridge file registry 已登记的文件。

## 6. 输出契约

CLI stdout 始终只输出一个最终 JSON 对象。成功格式：

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "cli": "zotero-bridge",
    "schema": "zotero-bridge.cli.v5"
  }
}
```

失败格式：

```json
{
  "ok": false,
  "error": {
    "code": "config_missing_endpoint",
    "category": "config",
    "message": "Bridge endpoint is required via --endpoint, ZOTERO_BRIDGE_ENDPOINT, or profile.endpoint"
  },
  "meta": {
    "cli": "zotero-bridge",
    "schema": "zotero-bridge.cli.v5"
  }
}
```

stderr 预留给非结构化的人类提示，例如等待 Zotero UI 审批时的提示。agent
解析时应只读取 stdout JSON 和进程 exit code。

## 7. 错误分类与 exit code

当前 CLI 按 error category 返回稳定 exit code：

| Category | Exit code | 说明 |
| --- | ---: | --- |
| `usage` | 2 | 命令行用法错误，由 clap 处理 |
| `config` | 3 | endpoint、profile、token 等配置缺失或无效 |
| `connection` | 4 | 无法连接 Host Bridge 或请求/响应失败 |
| `auth` | 5 | Bearer token 被拒绝 |
| `permission` | 6 | Zotero UI 审批被拒绝、超时或不可用 |
| `validation` | 7 | 输入 JSON、item ref、fileId 或 workflow input 无效 |
| `capability` | 8 | capability 不存在或执行失败 |
| `workflow` | 9 | workflow 不存在、run 不存在或提交失败 |
| `download` | 10 | file handle 或下载输出失败 |
| `protocol` | 11 | Host Bridge response envelope、JSON 或协议版本不兼容 |
| `internal` | 70 | CLI 内部错误 |

Host Bridge 返回的错误会被 CLI 映射到上述 category。错误 payload 的
`details` 可能包含 bridge envelope 的诊断信息，但不应包含 token。下载输出
相关错误只返回 `outputName`，不返回完整输出路径。

## 8. 审批行为

Host Bridge 根据 capability 或 operation metadata 决定是否需要审批，CLI
不能自批。

不需要审批：

- `bridge status`
- `bridge manifest`
- context/library 只读 capability
- `diagnostic.get_status`
- `workflow list`
- `workflow agent-run`
- `run get`
- `run list`
- `run active`
- `run skill get`
- `file download`

默认需要 Zotero UI 审批：

- `workflow submit`
- canonical mutation commands (for example `mutation literature-ingest`)

当 Zotero 端全局开启 `hostBridgeDisableWriteApproval` 时，Host Bridge 写入、
workflow submit 和危险能力审批会被跳过。该选项只应在可信、临时调试会话中
开启。

当请求来自 ACP run scope 时，审批进入 ACP Skills UI。当请求来自 ACP Chat
scope 时，审批进入 ACP Chat panel。当请求来自 SkillRunner run scope 时，
审批进入 SkillRunner panel。没有有效 run/chat scope 时，Host Bridge 使用全局
Zotero approval UI。用户拒绝、等待超时或目标 UI 不可用时，CLI 返回
`ok: false`，category 为 `permission`。带有有效 scope 的请求不会 fallback
到全局 Zotero approval UI。

## 9. HTTP API reference

所有 endpoint 都位于 `/bridge/v2` 下。

### `GET /bridge/v2/health`

免鉴权。返回 Host Bridge service status、protocol、bind mode、LAN 状态和
`authRequired`。

### `GET /bridge/v2/manifest`

需要鉴权。返回 bridge protocol、endpoint metadata、masked auth metadata、
capabilities、workflow control、file download 和 CLI metadata。

### `POST /bridge/v2/call`

需要鉴权。请求体：

```json
{
  "capability": "library.get_item_detail",
  "input": {
    "key": "ABCD1234",
    "libraryId": 1
  }
}
```

响应通过 Host Bridge envelope 包装：

```json
{
  "status": "ok",
  "result": {
    "capability": "library.get_item_detail",
    "approval": "none",
    "data": {}
  }
}
```

### `GET /bridge/v2/workflows`

需要鉴权。返回 `{ "workflows": [...] }`。

### `POST /bridge/v2/workflows/submit`

需要鉴权和 Zotero UI 审批。请求体：

```json
{
  "workflowId": "workflow-id",
  "selection": {
    "kind": "items",
    "items": [
      {
        "key": "ABCD1234",
        "libraryId": 1
      }
    ]
  },
  "workflowOptions": {}
}
```

Host Bridge 要求显式 selection。缺少 selection、空 items、无效 item ref 或
不允许 no-selection 的 workflow 使用 `kind=none` 都会失败。

### `POST /bridge/v2/workflows/agent-run`

需要鉴权，不需要 Zotero UI 审批。请求体：

```json
{
  "workflowId": "workflow-id",
  "selection": {
    "kind": "items",
    "items": [
      {
        "id": 123
      }
    ]
  },
  "delivery": {
    "mode": "bundle"
  }
}
```

Host Bridge 只打包 workflow 定义、相关 skill 包、selection context 与文件、
output validator/finalizer 资料和执行说明，并返回可下载的 zip 文件句柄。
该 endpoint 不接受 `workflowOptions`、`providerProfile`、`agentEngine` 或旧
`input` 字段，不启动 backend task，也不写回 Zotero。

发包 gate 只读取 workflow manifest 的 `inputs` 字段。`validateSelection`
不会阻止 self-owned agent 执行；其结果会作为 `applyStatus` 返回，并写入
bundle 的 `selection/context.json`，用于提示未来 host-side apply 是否允许。

响应结果包含：

```json
{
  "workflowId": "workflow-id",
  "applyStatus": {
    "allowed": false,
    "reasonCode": "selection-count-notes",
    "stats": {
      "totalUnits": 1,
      "validUnits": 0,
      "skippedUnits": 1
    },
    "message": "Self-owned execution is allowed, but host-side apply is disabled for this selection."
  },
  "bundle": {
    "mode": "bridge-download",
    "file": {
      "fileId": "file-...",
      "displayName": "workflow-id-agent-run.zip"
    }
  },
  "contents": {
    "workflow": "workflow/workflow.json",
    "workflowResources": "workflow/resources/",
    "selectionContext": "selection/context.json",
    "protocolGuide": "workflow-protocol.md",
    "instructions": "INSTRUCTIONS.md"
  }
}
```

bundle 中 `workflow/workflow.json` 是唯一 canonical workflow manifest。
workflow 包内其它资源复制到 `workflow/resources/`；不会再额外复制
`workflow/package/workflow.json`。

### `GET /bridge/v2/workflows/runs/{workflowRunId}`

需要鉴权。返回 run 是否存在、run summary 和 task state。

### `GET /bridge/v2/tasks`

需要鉴权。返回 active 与 recent task summaries。支持 query filters：

- `workflowId`
- `backendId`
- `backendType`
- `requestId`
- `runId`
- `state`
- `includeHistory=false`

### `GET /bridge/v2/files/{fileId}`

需要鉴权。成功时返回文件 bytes，不使用 JSON envelope。失败时返回结构化
Host Bridge JSON error。当前不支持任意 path 下载，也不支持由 client 注册
本地 path。

## 10. 安全边界

使用 Host Bridge CLI 时必须遵守以下边界：

- 不打印、不持久化、不提交真实 bearer token。
- 不读取 Zotero SQLite、storage 目录、插件内部文件或用户本地路径来绕过
  Host Bridge。
- 不把本地绝对路径作为公共 API 输入或输出。
- 不依赖 MCP 作为默认 fallback。
- MCP 工具名与 Host Bridge capability 名称保持对等，例如
  `library.get_item_detail`、`diagnostic.get_status` 和 `topics.list`。
- `file download` 只能使用 broker-issued `fileId`。
- workflow submit 必须使用显式 selection，不能从当前 Zotero UI selection 推断。
- provider profile 文件只作为本次执行覆盖；不得保存 bearer token、backend auth、
  baseUrl 或本地路径。
- 写操作必须等待 Zotero UI 审批，CLI 不能自动批准自己发起的操作。

## 11. 安装与 PATH

ACP run 使用插件内置 CLI，并通过临时 `PATH` 注入让 agent 可以直接运行
`zotero-bridge`。这不依赖用户把 CLI 安装到普通终端 PATH。

插件设置页的一键安装用于人类终端，并复用发布 bundle 的安装约定：
Windows 默认安装到 `%LOCALAPPDATA%\zotero-agents\bin` 并可写入用户 PATH。
Linux 只会选择 PATH 中的 `~/.local/bin` 或 `~/bin`；macOS 只会选择 PATH 中的
`~/bin` 或 `~/.local/bin`。两个平台都不会自动安装到系统级目录；如果没有用户
目录在 PATH 中，插件会创建并安装到 `~/.local/bin`。设置页会显示把
`$HOME/.local/bin` 加入 shell profile 的 sh/bash/zsh 与 fish 命令，但不会自动
修改用户的 shell 配置。Windows 上如果自动写入用户 PATH 成功，需要重启终端后
裸 `zotero-bridge` 才会生效。安装状态中的 `cli.supported` 不表示当前 shell
PATH 已经可用。

正式插件启动时会检查上述安装目标，不把 PATH 中其它位置的 CLI 当作该目标。
目标缺失时提示安装；二进制 SHA-256 与内置 CLI 相同时不提示。字节不同或目标
字节无法读取时，按以下规则决定提示：

- 同一发布轨道按完整 SemVer 比较：内置版本更高时提示更新，已安装版本更高时
  不提示降级；dev 序号按数值排序，例如 `dev.10` 高于 `dev.2`。
- stable 与 dev 跨轨时提示切换轨道，不宣称内置 CLI 更新或已安装 CLI 过旧。
  即使已安装 `0.5.5`、内置 `0.5.2-dev.1`，也提供明确的切换确认。
- 同版本但二进制不同，或任一版本无法解析时，提示构建不同或无法核验，保留
  安装内置 CLI 的选择，不将其标为旧版本。

确认窗口同时显示已安装版本和内置版本，无法取得的已安装版本显示为 `-`。
只有用户确认后才安装；取消会记住本次内置 CLI 的版本与 SHA-256 身份，同一
身份不重复提示，身份改变后重新判断。开发构建和自动化测试不弹启动安装提示。

发布的 CLI bundle 提供不依赖 Node 的安装入口：

```text
.\install.ps1 --yes --json --write-profile
./install.sh --yes --json --write-profile
```

安装脚本自动解析当前平台，不支持 `--platform` 覆盖。重复运行即升级；只有
当目标 binary 的 SHA-256 与 bundle 不同时才替换。Agent 应优先使用
`--yes --json`，并通过 `--endpoint`、`--profile`、`--token-env` 或
`ZOTERO_BRIDGE_*` 环境变量传入运行配置，不打印真实 token。

开发和诊断场景可用 `ZOTERO_BRIDGE_CLI` 指向外部 CLI binary。生产默认路径
仍应优先使用插件内置 CLI。

## 12. 命令级实现参考

本节按“可以据此复现 CLI”的粒度描述每个命令。除非特别说明，所有命令都
遵守以下通用规则：

- 程序启动后先解析 CLI 参数，再读取配置。
- 所有命令都需要可解析的 endpoint；`status` 不需要 token，但也不会猜测
  endpoint。
- 需要鉴权的命令必须取得 token，否则返回 `config_missing_token`。
- 请求使用 HTTP/1.1，`Accept: application/json`，`Connection: close`。
- 需要鉴权时设置 `Authorization: Bearer <token>`。
- 需要鉴权且 env 或 profile 含 `scope` 时，设置
  `X-Zotero-Bridge-Scope: <scope-json>`。
- JSON endpoint 的 Host Bridge 成功 envelope 必须是
  `{ "status": "ok", "result": ... }`。
- CLI stdout 只打印最终 CLI envelope，不打印原始 HTTP envelope。

### 12.1 CLI envelope

所有成功命令：

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "cli": "zotero-bridge",
    "schema": "zotero-bridge.cli.v5"
  }
}
```

所有失败命令：

```json
{
  "ok": false,
  "error": {
    "code": "error_code",
    "category": "config",
    "message": "Human-readable message",
    "details": {}
  },
  "meta": {
    "cli": "zotero-bridge",
    "schema": "zotero-bridge.cli.v5"
  }
}
```

`details` 可省略。实现时不要依赖字段顺序。

### 12.2 通用 JSON input 解析

以下参数类型使用 `JSON_OR_FILE`：

- domain semantic reads with `--query`, such as `synthesis topic get-context`,
  `synthesis graph get-metrics`, `synthesis artifact read`, `synthesis schema get`,
  `synthesis concept query`, and `synthesis insight attention-queue`
- `mutation literature-ingest --input`
- `call --input`
- `workflow describe --workflow-options`
- `workflow submit --selection`
- `workflow submit --workflow-options`
- `workflow submit --provider-profile`

解析规则：

| 输入 | 行为 |
| --- | --- |
| 参数省略 | semantic read `--query` 与 `call --input` 可省略，解析为 `{}` |
| `-` | 从 stdin 读取完整 JSON 文本 |
| `@file` | 去掉 `@` 后按文件路径读取 |
| 已存在的路径 | 读取该文件 |
| 其他字符串 | 按 inline JSON 解析 |

读取 stdin 失败返回：

```json
{
  "code": "input_stdin_failed",
  "category": "validation"
}
```

读取文件失败返回：

```json
{
  "code": "input_file_unreadable",
  "category": "validation",
  "details": {
    "path": "<input>",
    "message": "<io-error>"
  }
}
```

JSON 解析失败返回：

```json
{
  "code": "input_json_invalid",
  "category": "validation"
}
```

### 12.3 item/note ref 参数

以下命令使用 item/note ref：

- `library item get`
- `library item notes`
- `library item attachments`
- `library note get`
- `library note payloads`
- `library note payload`

必须且只能提供一个：

```text
--key <itemKey>
--id <numericId>
```

可选：

```text
--library-id <libraryId>
```

CLI 映射到 Host Bridge input：

```json
{
  "key": "ABCD1234",
  "libraryId": 1
}
```

或：

```json
{
  "id": 123
}
```

缺少 ref 或同时提供 `--key` / `--id` 时返回：

```json
{
  "code": "missing_item_ref",
  "category": "validation"
}
```

### 12.4 `bridge status`

调用格式：

```text
zotero-bridge bridge status [--endpoint <url>] [--profile <path>]
```

配置要求：

- 需要 endpoint。
- 不需要 token。

HTTP 映射：

```text
GET <endpoint>/health
```

成功 `data`：

```json
{
  "status": "running",
  "protocol": "host-bridge.v2",
  "bindMode": "loopback",
  "lanEnabled": false,
  "authRequired": true
}
```

CLI 会检查 `data.protocol === "host-bridge.v2"`。不匹配时返回：

```json
{
  "code": "incompatible_bridge_protocol",
  "category": "protocol",
  "details": {
    "expected": "host-bridge.v2",
    "actual": "<protocol>"
  }
}
```

典型错误：

| Code | Category | Exit |
| --- | --- | ---: |
| `config_missing_endpoint` | `config` | 3 |
| `config_unsupported_endpoint` | `config` | 3 |
| `config_invalid_endpoint` | `config` | 3 |
| `bridge_unavailable` | `connection` | 4 |
| `invalid_bridge_json` | `protocol` | 11 |
| `invalid_bridge_envelope` | `protocol` | 11 |
| `incompatible_bridge_protocol` | `protocol` | 11 |

### 12.5 `bridge manifest`

调用格式：

```text
zotero-bridge bridge manifest [--endpoint <url>] [--profile <path>]
```

配置要求：

- 需要 endpoint。
- 需要 token。

HTTP 映射：

```text
GET <endpoint>/manifest
Authorization: Bearer <token>
```

成功 `data`：

```json
{
  "protocol": "host-bridge.v2",
  "endpoint": {
    "url": "http://127.0.0.1:<port>/bridge/v2",
    "bindMode": "loopback",
    "lanEnabled": false
  },
  "auth": {
    "type": "bearer",
    "tokenMasked": "tok..."
  },
  "capabilities": [
    {
      "name": "library.get_item_detail",
      "category": "library",
      "summary": "Return detailed JSON-safe metadata for one Zotero item.",
      "approval": "none",
      "input": {
        "type": "item-ref",
        "required": true
      }
    }
  ],
  "workflowControl": {
    "supported": true,
    "endpoints": [
      "GET /bridge/v2/workflows",
      "POST /bridge/v2/workflows/describe",
      "POST /bridge/v2/workflows/submit",
      "POST /bridge/v2/workflows/agent-run",
      "GET /bridge/v2/workflows/runs/{workflowRunId}",
      "POST /bridge/v2/workflows/runs/{workflowRunId}/cancel",
      "GET /bridge/v2/tasks",
      "GET /bridge/v2/tasks/active",
      "GET /bridge/v2/skill-runs/{skillRunId}",
      "POST /bridge/v2/skill-runs/{skillRunId}/reply",
      "POST /bridge/v2/skill-runs/{skillRunId}/connect"
    ],
    "explicitInputRequired": true,
    "submitRequiresApproval": true
  },
  "fileDownloads": {
    "supported": true,
    "endpoint": "GET /bridge/v2/files/{fileId}",
    "arbitraryPathAllowed": false,
    "approvalRequired": false
  },
  "cli": {
    "supported": true,
    "schema": "zotero-bridge.cli.v5"
  }
}
```

`manifest` 同样检查 `protocol`。manifest 不包含 bearer token 明文。

典型错误：

| Code | Category | Exit |
| --- | --- | ---: |
| `config_missing_token` | `config` | 3 |
| `unauthorized` | `auth` | 5 |
| `bridge_unavailable` | `connection` | 4 |
| `incompatible_bridge_protocol` | `protocol` | 11 |

### 12.6 `call <capability>`

调用格式：

```text
zotero-bridge call <capability> [--input <JSON_OR_FILE>]
```

HTTP 映射：

```text
POST <endpoint>/call
Authorization: Bearer <token>
Content-Type: application/json

{
  "capability": "<capability>",
  "input": {}
}
```

成功 `data`：

```json
{
  "capability": "library.get_item_detail",
  "approval": "none",
  "data": {}
}
```

`approval` 为：

- `none`
- `zotero-ui-required`

Host Bridge capability 失败时，CLI 会把 bridge error 放入
`error.details.bridge`：

```json
{
  "ok": false,
  "error": {
    "code": "capability_not_found",
    "category": "capability",
    "message": "Host Bridge returned an error",
    "details": {
      "status": 404,
      "bridge": {
        "status": "error",
        "error": {
          "code": "capability_not_found",
          "message": "Host Bridge capability not found",
          "category": "capability"
        }
      }
    }
  }
}
```

典型错误：

| Code | Category | Exit |
| --- | --- | ---: |
| `capability_not_found` | `capability` | 8 |
| `capability_failed` | `capability` | 8 |
| `invalid_capability_input` | `validation` | 7 |
| `permission_denied` | `permission` | 6 |
| `permission_timeout` | `permission` | 6 |
| `permission_ui_unavailable` | `permission` | 6 |

### 12.7 Domain semantic commands

调用格式：

```text
zotero-bridge synthesis topic <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis schema get [--query <JSON_OR_FILE>]
zotero-bridge synthesis concept query [--query <JSON_OR_FILE>]
zotero-bridge synthesis graph <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis index library get [--query <JSON_OR_FILE>]
zotero-bridge synthesis resolver resolve [--query <JSON_OR_FILE>]
zotero-bridge synthesis index reference get [--query <JSON_OR_FILE>]
zotero-bridge synthesis artifact <subcommand> [--query <JSON_OR_FILE>]
zotero-bridge synthesis insight <subcommand> [--query <JSON_OR_FILE>]
```

这些领域语义命令都通过 `POST <endpoint>/call` 调用对应 Host Bridge
capability，但 agent-facing CLI 不需要写 raw capability name。
`--query` 复用通用 `JSON_OR_FILE` 规则；省略时 query 为 `{}`。

完整子命令映射以 1.1 的 generated surface 为准。该区块由 capability
registry 和 Rust CLI source 渲染，新增、删除或重命名 Host Bridge surface
时应先更新 SSOT，再运行 `npm run render:host-bridge-surface`。

典型调用：

```text
zotero-bridge synthesis topic list --query '{}'
zotero-bridge synthesis topic get-context --query '{"topicId":"topic-id"}'
zotero-bridge synthesis topic get-context --query '{"topicId":"topic-id","view":"digest"}'
zotero-bridge synthesis topic get-context --query '{"topicId":"topic-id","view":"semantic","outputPath":"runtime/topic-context.semantic.json"}'
zotero-bridge synthesis topic get-context --query '{"topicId":"topic-id","view":"audit","outputPath":"runtime/topic-context.audit.json","overwrite":true}'
zotero-bridge synthesis topic get-report --query '{"topicId":"topic-id"}'
zotero-bridge synthesis index library get --query '{"cursor":0,"limit":50}'
zotero-bridge synthesis resolver resolve --query @runtime/payloads/resolver-input.json
zotero-bridge synthesis graph get-metrics --query @runtime/payloads/metrics-input.json
zotero-bridge synthesis graph rank-external-references --query '{"limit":10}'
zotero-bridge synthesis insight attention-queue --query '{}'
zotero-bridge synthesis artifact export-filtered --query @runtime/payloads/export-input.json
```

`synthesis topic get-context` 未传 `view` 时保持 legacy flat 输出，供旧 workflow
继续使用。显式 `view` 使用 v2 topic context envelope：`digest` 返回基础信息
和语义摘要，`semantic` 返回完整语义内容，`audit` 返回 hashes、freshness、
discovery 和 diagnostics，`full` 返回上述三者的嵌套组合。大体量
`semantic` 或 `full` 读取应优先传 `outputPath`，此时 stdout 只返回包含
path、bytes、sha256 和 `omitted_inline_result: true` 的 compact envelope。
local profile 会直接写该文件；remote profile 会把该路径作为 zip entry
返回 `delivery.mode: "bridge-download"`，不会写调用方文件系统。

`synthesis artifact export-filtered` 在 local profile 下会在
`run_root/runtime/payloads/` 下写出 `paper-artifacts-manifest.json` 和
content 文件。remote profile 会在 host 侧临时目录生成相同相对结构并打包为
zip，响应里的 `manifest_file` 仍指向 zip 内的
`runtime/payloads/paper-artifacts-manifest.json`。

`synthesis resolver resolve` 的输入是直接 resolver payload，不要再包一层
`resolver`：

```json
{
  "tag": { "and": ["object-detection"], "not": ["nlp-transformer"] },
  "collection_key": ["COLL_A", "COLL_B"],
  "paper_refs": ["1:DETR2020", "1:DINO2022"],
  "combine": "union"
}
```

至少需要 `tag`、`collection_key`、`paper_refs` 之一。多 selector 默认
`combine:"union"`，任一 selector 类型命中即返回；传
`combine:"intersection"` 时，必须命中所有已提供的 selector 类型才返回。
旧字段 `resolver`、`topic_resolver`、`mode`、`query`、`include` 和
`exclude` 都会被拒绝。

`synthesis index library get`、`synthesis index reference get` 和 synthesis graph cache-view
子命令返回 Synthesis 持久缓存视图。它们不保证已经与 Zotero Library 同步，也
不会为了读取而启动 refresh。Agent 需要当前 Zotero 事实时必须走 `library item` /
`library note` 命令；需要生成物事实时走 topic context、topic report、manifest 或
paper artifact 读命令。

`synthesis index reference get` 默认返回 source paper registry rows。需要读取当前
source paper 的逐条 references 及其库内绑定信息时，传
`includeReferences:true` 和 `referenceSourceRefs:["<paper_ref>"]`；需要按
raw reference 精确过滤时，可同时传 `rawReferenceIds`。

成功 `data` 仍是 Host Bridge capability envelope：

```json
{
  "capability": "topics.list",
  "approval": "none",
  "data": {}
}
```

典型错误与 raw `call` 相同，包括：

| Code | Category | Exit |
| --- | --- | ---: |
| `capability_not_found` | `capability` | 8 |
| `capability_failed` | `capability` | 8 |
| `invalid_capability_input` | `validation` | 7 |
| `input_file_unreadable` | `validation` | 7 |
| `input_json_invalid` | `validation` | 7 |

### 12.7.1 `mutation literature-ingest`

调用格式：

```text
zotero-bridge mutation literature-ingest --input <JSON_OR_FILE>
```

输入必须是 JSON object，包含单个 `paper` 和可选 `collection`。CLI 会将它包装为
canonical mutation operation：

```json
{
  "operation": "literature.ingest",
  "paper": {
    "itemType": "journalArticle",
    "fields": {
      "title": "Paper title",
      "date": "2026",
      "DOI": "10.1000/example",
      "publicationTitle": "Journal",
      "abstractNote": "Optional abstract",
      "url": "https://example.org/paper"
    },
    "creators": [
      {
        "firstName": "Author",
        "lastName": "One",
        "creatorType": "author"
      }
    ],
    "identifiers": {
      "doi": "10.1000/example",
      "arxiv": "2601.00001",
      "pmid": "12345678"
    },
    "landingUrl": "https://example.org/paper",
    "pdfUrl": "https://example.org/paper.pdf",
    "attachLandingUrlOnMissingPdf": true
  },
  "collection": {
    "key": "COLLKEY",
    "libraryId": 1
  }
}
```

HTTP 映射：

```text
POST <endpoint>/call
Authorization: Bearer <token>
Content-Type: application/json

{
  "capability": "literature.ingest",
  "input": {
    "paper": {},
    "collection": {}
  }
}
```

`literature.ingest` 是文献入库的 canonical mutation operation，只接受单篇
`paper`。旧 `paper.ingest` operation 和 `papers` 批量 payload 不再支持；多篇
候选必须由调用方逐篇调用。

`paper.attachLandingUrlOnMissingPdf` 默认为 `false`。设为 `true` 时，如果入库后
条目仍没有 PDF 附件且 `landingUrl` 可用，`literature.ingest` 会 best-effort 创建
一个 linked URL child attachment 指向该网页。该网页链接附件失败不会回滚已创建或
已复用的文献条目。

`note.upsertPayload` 是 Zotero note workflow payload 的正式写入边界。
它通过 v2 embedded image attachment 写入或替换同 note 下同 `payloadType`
的 payload，并同步维护 note HTML 中的
`img[data-attachment-key][data-zs-payload-anchor]` 保活 anchor。它不会写旧式
`data-zs-payload` hidden block。示例：

```json
{
  "note": { "libraryId": 1, "key": "NOTEKEY" },
  "noteKind": "digest",
  "payloadType": "literature-matching-metadata-json",
  "payload": {
    "schema": "literature_matching_metadata.v1",
    "key_terms": [],
    "methods": [],
    "problems": [],
    "datasets": [],
    "exclude_terms": []
  }
}
```

成功 `data` 是 Host Bridge capability envelope，内部包含
`notes.upsertPayload` 结果：

```json
{
  "capability": "notes.upsertPayload",
  "approval": "zotero-ui-required",
  "data": {
    "ok": true,
    "operation": "notes.upsertPayload",
    "summary": "Upsert one workflow payload attachment on a Zotero note.",
    "warnings": [],
    "requiresConfirmation": true,
    "result": {
      "items": [],
      "ingest": {
        "index": 1,
        "status": "created",
        "title": "Paper title",
        "identifiers": { "doi": "10.1000/example" },
        "attachmentStatus": "attached",
        "hasPdfAttachment": true,
        "landingAttachmentStatus": "skipped"
      }
    }
  }
}
```

入库会触发 Zotero UI approval。用户拒绝、超时或 UI 不可用时返回
`permission` category。PDF 附件和 missing-PDF landing URL 附件都是
best-effort：附件失败不会自动把已创建或已复用的 bibliographic item 变成失败。

典型错误：

| Code | Category | Exit |
| --- | --- | ---: |
| `input_file_unreadable` | `validation` | 7 |
| `input_json_invalid` | `validation` | 7 |
| `invalid_literature_ingest_input` | `validation` | 7 |
| `capability_failed` | `capability` | 8 |
| `permission_denied` | `permission` | 6 |
| `permission_timeout` | `permission` | 6 |
| `permission_ui_unavailable` | `permission` | 6 |

### 12.8 `library item search`

调用格式：

```text
zotero-bridge library item search --query <JSON_OR_FILE>
```

Capability 映射：

```text
library.search_items
```

Capability input：

```json
{
  "query": "graph neural network",
  "limit": 10,
  "maxResults": 100,
  "libraryIds": [1],
  "sourceKinds": ["metadata"]
}
```

成功 `data`：

```json
{
  "capability": "library.search_items",
  "approval": "none",
  "data": {
    "results": [
      {
        "item": {
          "ref": { "libraryId": 1, "key": "ABCD1234" },
          "kind": "regular",
          "itemType": "journalArticle",
          "title": "Graph neural network survey",
          "parentRef": null,
          "state": "active",
          "revision": "12",
          "tags": ["tag"],
          "collectionRefs": [{ "libraryId": 1, "key": "COLL" }],
          "creators": [{ "representation": "two_field", "creatorType": "author", "firstName": "Author", "lastName": "One" }],
          "year": "2026",
          "date": "2026-05-21",
          "publicationTitle": "Journal"
        },
        "matches": [
          {
            "source": { "kind": "metadata", "field": "title" },
            "sourceVersion": "v1",
            "location": { "unit": "field", "field": "title", "range": { "start": 0, "end": 20 } },
            "matchedTerms": ["graph", "neural", "network"],
            "phraseMatch": true
          }
        ]
      }
    ],
    "status": "completed",
    "method": "lexical",
    "coverage": {
      "kind": "library",
      "sources": {
        "metadata": { "status": "complete", "sourcesScanned": 12 },
        "fulltext": { "status": "not_requested", "sourcesScanned": 0 },
        "analysis": { "status": "not_requested", "sourcesScanned": 0 }
      }
    },
    "issues": [],
    "nextCursor": null,
    "hasMore": false,
    "total": 1
  }
}
```

`data.results` 的每个元素是一个 `{ item, matches }` 对：`item` 是 regular item
摘要，`matches` 是该条目的命中来源证据，每条带 `source`、`sourceVersion`、
`location`、`matchedTerms` 和 `phraseMatch`。`method` 报告实际执行的方法
（`lexical`、`vector` 或 `hybrid`），`coverage` 是
`{ kind: "library", sources: { metadata, fulltext, analysis } }`，每个来源带
`status` 和 `sourcesScanned`，并可带一个可选 `vector` 对象说明语义检索这一轮
进行到什么程度。`status`、`issues` 和 `total` 一起界定这一页是否已经覆盖完整
范围：`limited`、来源覆盖不可用或 `total` 为 `null` 时，响应不能证明完整命中
清单。

`--query` 必须解码为共享搜索请求契约的 JSON object：必填非空字符串 `query`，
可选 `limit`（默认 25，最大 100）、`maxResults`（默认 100，最大 500）、
`cursor`，以及可选 `libraryIds`、`itemRefs`、`collectionRef`、`tag`、
`itemType`、`sourceKinds` 范围过滤。省略 `sourceKinds` 时 `metadata`、
`fulltext` 和 `analysis` 三者都参与；上例显式只请求 `metadata`，因此另外两类的
`coverage` 状态是 `not_requested`。`text`、裸文本和契约外字段会在连接
Host Bridge 之前返回 `command_input_invalid`；错误详情中的 `phase` 为
`command_input`，并包含命令名、参数 ID 和具体 schema violations。

### 12.9 `library item get`

调用格式：

```text
zotero-bridge library item get (--key <key> | --id <id>) [--library-id <id>]
```

Capability 映射：

```text
library.get_item_detail
```

Capability input 见“item/note ref 参数”。

成功 `data.data` 为 item detail，字段形状：

```json
{
  "id": 123,
  "key": "ABCD1234",
  "libraryId": 1,
  "itemType": "journalArticle",
  "title": "Paper title",
  "creators": ["Author One"],
  "year": "2026",
  "date": "2026-05-21",
  "publicationTitle": "Journal",
  "tags": ["tag"],
  "collections": [1],
  "fields": {
    "title": "Paper title"
  },
  "noteCount": 1,
  "attachmentCount": 1,
  "relatedItemKeys": []
}
```

未找到 item 时，Broker 返回结构化 `not_found` 失败。

### 12.10 `library item notes`

调用格式：

```text
zotero-bridge library item notes (--key <key> | --id <id>) [--library-id <id>] [--limit <n>] [--cursor <opaque>]
```

Capability 映射：

```text
library.get_item_notes
```

Capability input：

```json
{
  "key": "ABCD1234",
  "libraryId": 1,
  "limit": 25
}
```

成功 `data.data`：

```json
{
  "notes": [{
    "ref": { "libraryId": 1, "key": "NOTE1234" },
    "parentRef": { "libraryId": 1, "key": "ABCD1234" },
    "title": "Note title",
    "textExcerpt": "Excerpt",
    "textLength": 1200,
    "htmlLength": 1800,
    "revision": "1"
  }],
  "returned": 1,
  "total": 1,
  "limit": 25,
  "hasMore": false,
  "nextCursor": null
}
```

结果为 `notes` 源头分页对象，含 `returned / total / limit / hasMore / nextCursor`；
每条笔记使用 portable `ref / parentRef` 和 revision。任一 child note 读取失败会使
整页失败，不能将部分笔记作为完整成功结果。

### 12.11 `library item attachments`

调用格式：

```text
zotero-bridge library item attachments (--key <key> | --id <id>) [--library-id <id>] [--limit <n>] [--cursor <opaque>]
```

Capability 映射：

```text
library.get_item_attachments
```

成功 `data.data`：

```json
{
  "attachments": [{
    "ref": { "libraryId": 1, "key": "ATTACH12" },
    "parentRef": { "libraryId": 1, "key": "ABCD1234" },
    "revision": "1",
    "title": "paper.pdf",
    "contentType": "application/pdf",
    "filename": "paper.pdf",
    "charset": null,
    "url": null,
    "linkMode": "stored_file",
    "role": "ordinary",
    "file": { "state": "available", "sizeBytes": 12345, "modifiedAt": null },
    "access": {
      "mode": "bridge-download",
      "file": {
        "fileId": "file-...",
        "sourceKind": "zotero-attachment",
        "displayName": "paper.pdf",
        "contentType": "application/pdf",
        "size": 12345,
        "createdAt": "2026-05-21T00:00:00.000Z",
        "expiresAt": "2026-05-21T00:30:00.000Z",
        "owner": {
          "capability": "library.get_item_attachments",
          "itemKey": "ABCD1234",
          "libraryId": 1
        }
      }
    }
  }],
  "returned": 1,
  "total": 1,
  "limit": 25,
  "hasMore": false,
  "nextCursor": null
}
```

若附件无可用本地文件或存在附件错误：

```json
{
  "access": {
    "mode": "unavailable",
    "file": null
  }
}
```

返回中不得包含 `path` 或本地绝对路径。下载只能使用 `file.fileId`。

### 12.12 `library note get`

调用格式：

```text
zotero-bridge library note get (--key <key> | --id <id>) [--library-id <id>] [--format text|html] [--offset <n>] [--max-chars <n>]
```

Capability 映射：

```text
library.get_note_detail
```

Capability input：

```json
{
  "key": "NOTE1234",
  "libraryId": 1,
  "format": "text",
  "offset": 0,
  "maxChars": 4000
}
```

成功 `data.data`：

```json
{
  "id": 456,
  "key": "NOTE1234",
  "libraryId": 1,
  "title": "Note title",
  "format": "text",
  "content": "Note content chunk",
  "offset": 0,
  "nextOffset": 4000,
  "hasMore": true,
  "totalChars": 9000,
  "truncated": true,
  "parent": {
    "id": 123,
    "key": "ABCD1234",
    "title": "Paper title"
  }
}
```

分页读取时使用下一次请求的 `--offset <nextOffset>`。

### 12.13 `library note payloads`

调用格式：

```text
zotero-bridge library note payloads (--key <key> | --id <id>) [--library-id <id>] [--limit <n>] [--cursor <opaque>]
```

Capability 映射：

```text
library.list_note_payloads
```

成功 `data.data` 是含 `payloads / returned / scanned / total / limit / hasMore / nextCursor`
的候选扫描页。`total` 为 `null`；空页仍可能有后续页。候选保留源顺序及重复类型，
不含完整 payload 值。继续扫描后，通过明确 payload 类型的 `note payload` 读取完整值。

### 12.14 `library note payload`

调用格式：

```text
zotero-bridge library note payload (--key <key> | --id <id>) [--library-id <id>] --payload-type <type>
```

Capability 映射：

```text
library.get_note_payload
```

Capability input：

```json
{
  "key": "NOTE1234",
  "libraryId": 1,
  "payloadType": "references-json"
}
```

成功 `data.data` 为 `{ summary, value }`，返回完整 strict-JSON 值。
Broker 扫描全部候选以排除同类型歧义；源 HTML、encoded input 和 decoded value
各受 1 MiB 上限约束。超过上限或存在歧义时返回结构化失败。

### 12.15 `workflow list`

调用格式：

```text
zotero-bridge workflow list
```

HTTP 映射：

```text
GET <endpoint>/workflows
```

成功 `data`：

```json
{
  "workflows": [
    {
      "id": "workflow-id",
      "label": "Workflow Label",
      "provider": "skillrunner",
      "version": "1.0.0",
      "sourceKind": "builtin",
      "packageId": "package-id",
      "configurable": true,
      "acceptsNoSelection": false,
      "inputs": {
        "member": { "kind": "parent" },
        "grouping": { "mode": "each" }
      },
      "validateSelection": {
        "select": { "policy": "input-member", "source": "selected" },
        "filters": []
      },
      "parameters": ["language"]
    }
  ]
}
```

实现必须避免返回 workflow hook 路径、插件内部路径或源码路径。

### 12.16 `workflow describe`, `workflow submit`, and `workflow agent-run`

调用格式：

```text
zotero-bridge workflow describe --workflow <id> [--workflow-options <JSON_OR_FILE>]
zotero-bridge workflow submit --workflow <id> (--selection <JSON_OR_FILE> | --none) [--workflow-options <JSON_OR_FILE>] [--provider-profile <JSON_OR_FILE>]
zotero-bridge workflow agent-run --workflow <id> (--selection <JSON_OR_FILE> | --none) [--output-dir <DIR>]
```

HTTP 映射：

```text
POST <endpoint>/workflows/describe
Authorization: Bearer <token>
Content-Type: application/json

{
  "workflowId": "<id>",
  "workflowOptions": {}
}

POST <endpoint>/workflows/submit
Authorization: Bearer <token>
Content-Type: application/json

{
  "workflowId": "<id>",
  "selection": {
    "kind": "items",
    "items": []
  },
  "workflowOptions": {},
  "providerProfile": {}
}

POST <endpoint>/workflows/agent-run
Authorization: Bearer <token>
Content-Type: application/json

{
  "workflowId": "<id>",
  "selection": {
    "kind": "items",
    "items": []
  },
  "delivery": {
    "mode": "bundle"
  }
}
```

`workflow describe` 是只读预览接口，返回 selection 要求、workflow option
schema、可用 backend profiles、provider option schema 和规范化 draft。

CLI submit 只发送 `workflowId`、`selection`、`workflowOptions` 和
`providerProfile`。当前 CLI 没有暴露 `runOptions` 或 `presentation` 参数，也
不会读取 Zotero UI 中保存的 workflow settings。

CLI agent-run 只发送 `workflowId`、`selection` 和 `delivery`。它返回 handoff
bundle 的下载句柄；传入 `--output-dir` 时，CLI 会把 zip 下载到该目录并在
stdout JSON 中加入 `download.outputPath`。

agent-run 发包根据 manifest `validateSelection` 生成候选，并按 `inputs`
描述的成员类型与 grouping 规划输入。`applyStatus` 仍是写回边界；当
`applyStatus.allowed=false` 时，agent 可以继续 self-owned 执行，但不得假定
可以写回 Zotero。

`--items` 必须是 item ref 数组，每个 ref 必须且只能包含 `id` 或 `key`；
`libraryId` 只用于 `key` 查找：

```json
[
  {
    "key": "ABCD1234",
    "libraryId": 1
  }
]
```

`workflow submit --none` 只允许 `trigger.requiresSelection=false` 且其 selection
requirements 允许空选择的 workflow。`workflow agent-run --none` 使用同一空选择
门禁；典型契约为 `member.kind=selection`、`grouping.mode=all` 与
`select.policy=selection`：

```json
{
  "kind": "none"
}
```

`--workflow-options` 只表示 workflow manifest `parameters` 的值：

```json
{
  "language": "zh-CN",
  "mode": "high_quality"
}
```

`--provider-profile` 只允许本次执行覆盖字段：

```json
{
  "schema": "zotero-bridge.provider-profile.v1",
  "backendId": "acp-opencode",
  "providerOptions": {
    "acpModelId": "gpt-5.2",
    "acpReasoningEffort": "high"
  }
}
```

profile 文件不得保存 bearer token、backend auth、baseUrl 或本地路径。

提交时 profile 优先级为显式 `--provider-profile`、环境变量
`ZOTERO_BRIDGE_DEFAULT_PROVIDER_PROFILE`、Host 保存的 workflow 默认候选，
最后才是无 profile。环境变量 profile 已代表用户配置的默认授权路径，CLI
会直接验证并使用；没有环境变量时，先运行 `workflow defaults --workflow`
披露候选并取得用户确认，再独立运行 profile validate 和 workflow submit。
Host 默认候选不会自动注入 submit，显式 `{}` 会覆盖环境默认。ACP catalog
缺失、过期或关系不一致时，先运行 `workflow profile refresh --backend`。

成功 `data`：

```json
{
  "workflowId": "workflow-id",
  "workflowLabel": "Workflow Label",
  "runId": "run-...",
  "jobIds": ["job-1"],
  "totalJobs": 1,
  "tasks": [
    {
      "id": "task-id",
      "runId": "run-...",
      "jobId": "job-1",
      "workflowId": "workflow-id",
      "workflowLabel": "Workflow Label",
      "taskName": "Task",
      "state": "queued",
      "createdAt": "2026-05-21T00:00:00.000Z",
      "updatedAt": "2026-05-21T00:00:00.000Z",
      "source": "active"
    }
  ],
  "permission": {
    "outcome": "approved",
    "requestId": "host-bridge-permission-...",
    "channel": "acp-skill-run"
  }
}
```

`permission.channel` 可能是：

- `acp-chat`
- `acp-skill-run`
- `global`

拒绝、超时或 UI 不可用时：

```json
{
  "code": "permission_denied",
  "category": "permission"
}
```

或：

```json
{
  "code": "permission_ui_unavailable",
  "category": "permission"
}
```

典型错误：

| Code | Category | Exit |
| --- | --- | ---: |
| `missing_workflow_id` | `validation` | 7 |
| `input_json_invalid` | `validation` | 7 |
| `invalid_workflow_describe_request` | `validation` | 7 |
| `invalid_workflow_submit_request` | `validation` | 7 |
| `workflow_not_found` | `workflow` | 9 |
| `workflow_submit_failed` | `workflow` | 9 |
| `permission_denied` | `permission` | 6 |
| `permission_timeout` | `permission` | 6 |
| `permission_ui_unavailable` | `permission` | 6 |

### 12.17 `run get`

调用格式：

```text
zotero-bridge run get <workflowRunId>
```

HTTP 映射：

```text
GET <endpoint>/workflows/runs/<percent-encoded-workflowRunId>
```

空 run id 返回：

```json
{
  "code": "missing_run_id",
  "category": "validation"
}
```

成功 `data`：

```json
{
  "runId": "run-...",
  "found": true,
  "state": "running",
  "workflowId": "workflow-id",
  "workflowLabel": "Workflow Label",
  "tasks": [],
  "summary": {
    "total": 1,
    "queued": 0,
    "running": 1,
    "waiting_user": 0,
    "waiting_auth": 0,
    "succeeded": 0,
    "failed": 0,
    "canceled": 0
  },
  "updatedAt": "2026-05-21T00:00:00.000Z"
}
```

`state` 取值：

```text
queued | running | waiting | succeeded | failed | canceled | unknown
```

未找到 run：

```json
{
  "code": "workflow_run_not_found",
  "category": "workflow"
}
```

### 12.18 `run list`

调用格式：

```text
zotero-bridge run list [--workflow <id>] [--backend <id>] [--backend-type <type>] [--request <id>] [--run <runId>] [--state <state>] [--active-only]
```

Query 映射：

| CLI 参数 | Query key |
| --- | --- |
| `--workflow` | `workflowId` |
| `--backend` | `backendId` |
| `--backend-type` | `backendType` |
| `--request` | `requestId` |
| `--run` | `runId` |
| `--state` | `state` |
| `--active-only` | `includeHistory=false` |

HTTP 映射示例：

```text
GET <endpoint>/tasks?workflowId=workflow-id&runId=run-1&includeHistory=false
```

成功 `data`：

```json
{
  "tasks": [
    {
      "id": "task-id",
      "runId": "run-...",
      "jobId": "job-1",
      "requestId": "request-1",
      "engine": "engine",
      "targetParentID": 123,
      "workflowId": "workflow-id",
      "workflowLabel": "Workflow Label",
      "taskName": "Task",
      "inputUnitIdentity": "safe-id",
      "inputUnitLabel": "paper.md",
      "providerId": "acp",
      "requestKind": "acp",
      "backendId": "backend-1",
      "backendType": "acp",
      "backendBaseUrl": "http://127.0.0.1:<port>",
      "state": "running",
      "error": "[redacted-path]",
      "createdAt": "2026-05-21T00:00:00.000Z",
      "updatedAt": "2026-05-21T00:00:00.000Z",
      "source": "active",
      "archivedAt": "2026-05-21T00:00:00.000Z"
    }
  ]
}
```

可选字段不存在时省略。Host Bridge 会省略 path-like
`inputUnitIdentity`，并把 task `error` 中的本地绝对路径替换为
`[redacted-path]`。

### 12.19 `run active` and `run skill`

调用格式：

```text
zotero-bridge run active
zotero-bridge run skill get <skillRunId>
zotero-bridge run skill reply <skillRunId> --message <message>
zotero-bridge run skill connect <skillRunId>
```

HTTP 映射：

```text
GET <endpoint>/tasks/active
GET <endpoint>/skill-runs/<percent-encoded-skillRunId>
POST <endpoint>/skill-runs/<percent-encoded-skillRunId>/reply
POST <endpoint>/skill-runs/<percent-encoded-skillRunId>/connect
```

`run active` 返回轻量任务句柄，不返回 transcript、本地路径、完整错误文本或
provider private payload。`run skill reply` 和 `run skill connect` 必须显式
使用 `skillRunId`，不得用 workflow run id 隐式路由。

### 12.20 `file download`

调用格式：

```text
zotero-bridge file download <fileId> --output <path> [--force]
```

参数规则：

- `fileId` 必须是 opaque file handle。
- `fileId` 不能为空。
- `fileId` 不能包含 `/`、`\`、`..` 或 `:`。
- `--output` 是本地写入目标，只用于本机文件写入，不会回显完整路径。
- 默认不覆盖已存在文件。

HTTP 映射：

```text
GET <endpoint>/files/<fileId>
Authorization: Bearer <token>
```

成功时 Host Bridge 返回 bytes，CLI 写入 `--output`。CLI 成功 `data`：

```json
{
  "command": "file.download",
  "fileId": "file-...",
  "outputName": "paper.pdf",
  "bytesWritten": 12345,
  "contentType": "application/pdf",
  "overwritten": false
}
```

本地输出已存在且未传 `--force`：

```json
{
  "code": "output_exists",
  "category": "download",
  "details": {
    "outputName": "paper.pdf"
  }
}
```

fileId 像路径：

```json
{
  "code": "invalid_file_id",
  "category": "validation",
  "message": "file download requires an opaque fileId, not a path"
}
```

创建目录、写临时文件、替换文件或 rename 失败：

```json
{
  "code": "download_output_unwritable",
  "category": "download",
  "details": {
    "outputName": "paper.pdf",
    "message": "<io-error>"
  }
}
```

Host Bridge download 错误映射：

| Bridge code | CLI category | Exit |
| --- | --- | ---: |
| `invalid_file_id` | `validation` | 7 |
| `file_not_found` | `download` | 10 |
| `file_handle_expired` | `download` | 10 |
| `file_unavailable` | `download` | 10 |
| `download_failed` | `download` | 10 |

### 12.21 HTTP bridge envelope 与 CLI error 映射

Host Bridge JSON endpoint 错误 envelope：

```json
{
  "status": "error",
  "error": {
    "code": "workflow_not_found",
    "message": "Workflow not found",
    "category": "workflow",
    "details": {}
  }
}
```

CLI 映射规则：

| Bridge code | CLI category |
| --- | --- |
| `capability_not_found`, `capability_failed` | `capability` |
| `workflow_not_found`, `workflow_run_not_found`, `workflow_submit_failed` | `workflow` |
| `workflow_submit_requires_approval`, `approval_required`, `permission_denied`, `permission_timeout`, `permission_ui_unavailable` | `permission` |
| `file_not_found`, `file_handle_expired`, `file_unavailable`, `download_failed` | `download` |
| `invalid_capability_input`, `invalid_workflow_input`, `invalid_workflow_describe_request`, `invalid_workflow_submit_request`, `invalid_file_id`, `bad_request` | `validation` |
| 其他 bridge code | `protocol` |

HTTP 401 特例固定映射为：

```json
{
  "code": "unauthorized",
  "category": "auth",
  "message": "Host Bridge rejected the bearer token"
}
```

### 12.21 复现 CLI 的最小模块划分

一个兼容实现至少需要以下模块：

- args parser：实现本文档中的命令树和全局 `--endpoint` / `--profile`。
- config loader：实现 endpoint/profile/token/scope 优先级。
- JSON input reader：实现 inline/file/@file/stdin 解析。
- HTTP client：实现 endpoint 解析、bearer auth、scope header、JSON envelope
  校验和 file bytes 下载。
- command mapper：把语义命令映射为 capability 或 endpoint。
- output printer：stdout 只输出 CLI envelope，失败时按 category 设置 exit
  code。
- download writer：拒绝 path-like fileId，默认不覆盖，成功/失败只回显
  `outputName`。

兼容实现不得增加以下行为作为默认路径：

- 自动扫描 Zotero profile 或 SQLite。
- 读取 Zotero storage 路径。
- 打印 bearer token。
- 在 Host Bridge CLI 不可用时自动启用 MCP。
- 让 CLI 自己批准写操作或 workflow submit。
