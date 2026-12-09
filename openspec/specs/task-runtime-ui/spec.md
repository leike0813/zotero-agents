# task-runtime-ui Specification

## Purpose
Task runtime UI presents workflow execution state, history, logs and diagnostics through Dashboard and related management windows. It preserves provider-owned task semantics, stable interaction state and bounded, region-scoped rendering while routing user actions through the host contracts.
## Requirements
### Requirement: 系统必须维护任务运行态模型
系统 MUST 维护任务在运行期的状态（排队、执行、完成、失败），并提供稳定标识用于查询与展示。

#### Scenario: SkillRunner sequence step projection remains step-scoped

- **WHEN** a SkillRunner sequence workflow launches multiple steps
- **THEN** each step SHALL keep its independent task projection
- **AND** reconciler-owned apply settlement SHALL update that step projection
  rather than an outer sequence task row

#### Scenario: ACP run-store rows are not created for SkillRunner sequence requests

- **WHEN** a SkillRunner sequence step request id is settled by runtime or
  reconciler code
- **THEN** task runtime SHALL NOT create an ACP `skill-runs` record for that
  request id
- **AND** SkillRunner dashboard/history SHALL remain the visible task record

### Requirement: 系统必须提供任务 UI 的最小可观测能力
系统 MUST 以 Dashboard 形态提供任务可观测能力，而非仅单表视图。

#### Scenario: SkillRunner backend run table includes local engine column
- **WHEN** 用户进入 SkillRunner backend 的 run 列表页
- **THEN** 系统 MUST 在表格中展示本地任务记录的 `engine` 列
- **AND** `engine` 值 MUST 来自本地 runtime/history 任务模型
- **AND** 系统 MUST NOT 因该列改造引入后端 runs 列表作为主数据源

### Requirement: Dashboard MUST provide main-window toolbar shortcut with project logo
系统 MUST 在 Zotero 主窗口顶部工具栏提供 Dashboard 快捷入口，并使用项目图标。

#### Scenario: open dashboard from toolbar button
- **WHEN** 用户点击工具栏中的 Dashboard 图标按钮
- **THEN** 系统 MUST 打开 Dashboard 窗口
- **AND** 按钮卸载时 MUST 被清理，避免重复挂载

### Requirement: Dashboard sidebar MUST separate Home and Backend groups
系统 MUST 在 Dashboard 侧栏中将系统核心视图与后端分组以视觉分隔线区分，采用轻量扁平列表行替代厚重按钮墙，并在保留核心系统与后端导航的同时支持侧栏折叠、按类型分组的后端检索，以及在调试模式下独立折叠收纳的调试诊断分组。

#### Scenario: render sidebar tabs
- **WHEN** Dashboard 渲染侧栏导航
- **THEN** 系统核心视图（含 Home、Workflow 选项、产物、运行日志、迁移）MUST 显示在独立的系统分组中
- **AND** Backend tabs MUST 显示在后端分组中，且按后端类型（如 ACP、SkillRunner、Generic HTTP）归组并支持页内即时检索过滤
- **AND** 系统分组与后端分组之间 MUST 可见分隔符
- **AND** 不可用后端 MUST 保留禁用态、禁用原因提示及不可用标记，不得触发切换动作

#### Scenario: collapse and expand sidebar navigation
- **WHEN** 用户点击侧栏折叠或展开控件
- **THEN** 侧栏 MUST 在紧凑图标模式与完整标签模式间切换，且仅改变本地展示态而不向宿主发送切换或刷新动作
- **AND** 折叠态下悬停或聚焦任意导航项 MUST 仍提供可读标题提示

#### Scenario: render debug diagnostics tabs in debug mode
- **WHEN** 宿主快照包含调试模式诊断页签（如 Synthesis Sidecar、SkillRunner 连接审计、ACP Trace & Replay）
- **THEN** 这些诊断页签 MUST 收纳在独立的可折叠调试诊断分组中，而不是混杂于日常系统导航或生产构建中
- **AND** 当快照不含调试诊断页签时，侧栏 MUST NOT 渲染空的调试诊断分组

### Requirement: Backend tab with no tasks MUST render backend-empty table state
系统 MUST 在"已选 backend 且无任务"时渲染该 backend 的空表态，而不是"请选择 backend"提示。

#### Scenario: selected backend has no rows
- **WHEN** 用户已进入某 backend tab 且该 backend 无历史/运行任务
- **THEN** 页面 MUST 显示空表格
- **AND** 文案 MUST 指示"当前 backend 无任务"

### Requirement: Run Dialog chat viewport MUST preserve manual scroll position
系统 MUST 在 Run Dialog 聊天区中仅在用户位于底部附近时自动跟随新消息，避免阅读旧消息时被强制跳转。

#### Scenario: auto-follow only near bottom
- **WHEN** 新 snapshot 到达且聊天区已有滚动位置
- **THEN** 若用户位于底部附近，系统 MUST 自动滚动到底部
- **AND** 若用户不在底部附近，系统 MUST 保持当前滚动位置不变

### Requirement: Dashboard backend log panel MUST provide navigation to diagnostic export
系统 MUST 在 Dashboard backend 日志区域提供跳转到诊断导出的入口，避免在 Dashboard 内重复实现独立导出面板。

#### Scenario: open diagnostic export from backend log section
- **WHEN** 用户在 backend 日志区域点击"诊断导出"入口
- **THEN** 系统 MUST 打开日志窗口并聚焦诊断导出操作
- **AND** 保留当前 backend/任务过滤上下文用于导出构建

### Requirement: Main-window toolbar MUST provide execute-workflow menu shortcut
系统 MUST 在 Zotero 主窗口工具栏提供 `Execute Workflow` 图标菜单按钮。

#### Scenario: inject toolbar execute-workflow button with anchored placement
- **WHEN** 主窗口加载并注入插件工具栏按钮
- **THEN** 系统 MUST 注入 `Execute Workflow` 图标菜单按钮
- **AND** 若存在 `zotero-tb-note-add`，该按钮 MUST 插入在其右侧
- **AND** Dashboard 图标按钮 MUST 继续位于搜索锚点前
- **AND** 卸载/窗口关闭时 MUST 清理两个按钮

### Requirement: Execute-workflow toolbar menu MUST reuse workflow trigger semantics
系统 MUST 复用右键 workflow 触发区的 workflow 可执行判定、禁用原因文案和执行命令行为。

#### Scenario: build toolbar execute-workflow popup
- **WHEN** 用户展开工具栏 `Execute Workflow` 菜单
- **THEN** 菜单项 MUST 与右键 workflow 触发区使用同源 workflow 判定逻辑
- **AND** 菜单 MUST NOT 包含 `Open Dashboard...` 等非 workflow 入口
- **AND** 无 workflow 时 MUST 显示禁用空态项

### Requirement: Dashboard home MUST provide workflow bubbles above task summary
系统 MUST 在 Dashboard 首页提供紧凑高密度的 Workflow 快捷启动区、单行语义化任务统计带以及支持页内快速筛选的进行中任务表，并为每个已注册 workflow 保留运行、说明与设置入口。

#### Scenario: render compact workflow bubbles on home page
- **WHEN** 用户打开 Dashboard 首页
- **THEN** 系统 MUST 在任务统计与运行任务区上方显示紧凑的 workflow 快捷卡片网格
- **AND** 每个卡片 MUST 显示 workflow label 及适用的官方/核心徽标
- **AND** 每个卡片 MUST 提供"运行""说明"和"设置"入口
- **AND** 卡片网格 MUST 随容器宽度自适应换列，标题与按钮区在窄宽下保持清晰不重叠

#### Scenario: disable settings button for non-configurable workflow
- **WHEN** 某 workflow 无可配置项
- **THEN** 该 workflow 卡片中的"设置"按钮 MUST 为禁用状态

#### Scenario: filter running tasks locally from Home summary or search
- **WHEN** 用户在 Dashboard 首页点击运行任务区的筛选条件或输入关键词（按任务名、Workflow 或后端）
- **THEN** 进行中任务表 MUST 仅在本地过滤可见行而不改动宿主汇总统计数字或发起宿主请求
- **AND** 清空筛选条件后 MUST 恢复展示当前快照的全部运行任务行

### Requirement: Dashboard home MUST support embedded workflow README doc subview
系统 MUST 支持从首页 workflow 气泡进入 README 说明子页，并保持左侧 tab 结构不变。

#### Scenario: open workflow doc subview in home main area
- **WHEN** 用户点击 workflow 气泡中的"说明"按钮
- **THEN** 系统 MUST 在右侧主区显示该 workflow 的 README 渲染内容
- **AND** `selectedTabKey` MUST 保持为 `home`
- **AND** 页面 MUST 提供"回到 Dashboard"按钮返回首页主视图

#### Scenario: fallback when README is missing
- **WHEN** 目标 workflow 根目录不存在 `README.md`
- **THEN** 系统 MUST 显示本地化的"README 缺失"提示文本

### Requirement: Dashboard home MUST route workflow settings from bubbles
系统 MUST 支持从首页 workflow 气泡直接跳转到 workflow 设置页并定位目标 workflow。

#### Scenario: open workflow options from home bubble
- **WHEN** 用户点击 workflow 气泡中的"设置"按钮
- **THEN** 系统 MUST 切换到 `workflow-options` tab
- **AND** 系统 MUST 选中对应 workflow 的设置子页

### Requirement: Dashboard SHALL use the shared visual theme

The Task Dashboard SHALL use the shared Zotero Skills visual theme foundation
for shell, sidebar, cards, tables, forms, workflow settings, and custom select
controls. Control, text-scale, spacing and status-badge tokens SHALL come from
the shared page-chrome layer loaded by both page documents, and the Dashboard
SHALL NOT keep a page-private duplicate of those tokens.

#### Scenario: Dashboard renders in dark mode

- **WHEN** the selected visual theme is dark
- **THEN** Dashboard shell, sidebar, cards, tables, controls, status chips, and
  settings dialogs SHALL remain readable
- **AND** Dashboard CSS SHALL NOT depend on a separate independent palette for
  core surfaces.

#### Scenario: A shared token changes

- **WHEN** a control, text-scale, spacing or badge token changes in the shared
  page-chrome layer
- **THEN** Dashboard controls and status chips SHALL pick up the change without
  editing a Dashboard-private palette
- **AND** status chips SHALL keep their semantic variant colors in both light
  and dark themes.

### Requirement: Startup SHALL reconcile provider task UI projections

Provider workflow task projections restored from plugin state SHALL be reconciled on startup before active task UI surfaces render. SkillRunner projections for known requests SHALL remain user-visible when backend reconciliation proves the request is missing or rejected.

#### Scenario: ACP projection follows ACP run SSOT

- **GIVEN** an ACP workflow task projection exists for an ACP skill run
- **WHEN** startup reconciliation runs
- **THEN** the projection SHALL be updated or removed according to the ACP skill run record
- **AND** recoverable non-terminal ACP runs SHALL NOT be failed solely because their local controller was lost.

#### Scenario: SkillRunner request remains backend-owned

- **GIVEN** a SkillRunner workflow task projection has both `backendId` and `requestId`
- **WHEN** plugin startup restores task projections
- **THEN** the projection SHALL remain available for backend ledger reconciliation

#### Scenario: Orphan projection is not active forever

- **GIVEN** a workflow task projection cannot be associated with an ACP run or SkillRunner backend request
- **WHEN** startup reconciliation runs
- **THEN** the projection SHALL be marked `failed`
- **AND** it SHALL no longer appear in active task lists.

#### Scenario: SkillRunner missing request becomes failed history

- **GIVEN** a SkillRunner workflow task projection has both `backendId` and `requestId`
- **WHEN** startup or managed-local-up ledger reconciliation receives `404` for that request
- **THEN** the projection SHALL be marked `failed`
- **AND** dashboard history SHALL retain a failed row for that request
- **AND** the task SHALL NOT disappear because active/history rows were deleted
- **AND** plugin SHALL NOT mark the backend unreachable solely because of that request-level 404

### Requirement: Dashboard home SHALL identify core workflows

Dashboard home workflow bubbles SHALL expose whether a workflow is core and SHALL render a localized Core badge for core workflows. Builtin workflow badges SHALL continue to render independently.

#### Scenario: Core workflow appears on Dashboard home

- **GIVEN** a visible workflow declares `display.core` as true
- **WHEN** Dashboard home workflow bubbles are rendered
- **THEN** the workflow bubble snapshot includes `core: true`
- **AND** the UI renders a localized Core badge for that bubble

#### Scenario: Non-core workflow appears on Dashboard home

- **GIVEN** a visible workflow does not declare `display.core` as true
- **WHEN** Dashboard home workflow bubbles are rendered
- **THEN** no Core badge is rendered for that workflow

### Requirement: Dashboard snapshot labels SHALL cover fixed Dashboard UI

Dashboard snapshots SHALL provide labels for fixed Dashboard UI chrome, table headers, toolbar buttons, products, runtime logs, management UI controls, empty states, and validation prompts.

#### Scenario: Dashboard static UI renders

- **GIVEN** a Dashboard snapshot with localized labels
- **WHEN** the main Dashboard page renders home, workflow options, products, runtime logs, or backend views
- **THEN** fixed UI text MUST come from the snapshot labels
- **AND** action keys and business DTO fields MUST remain unchanged

### Requirement: Dashboard workflow display SHALL use localized workflow labels

Dashboard workflow cards and newly-created user-visible run labels SHALL use localized workflow labels when available.

#### Scenario: Dashboard workflow card is localized

- **WHEN** dashboard workflow summaries are built for a locale with workflow package messages
- **THEN** each workflow card label SHALL use the localized workflow label
- **AND** workflow ids and settings routing SHALL remain unchanged.

#### Scenario: Existing history is not migrated

- **WHEN** historical task rows already contain workflow labels
- **THEN** the system SHALL NOT rewrite those rows during workflow locale changes
- **AND** only newly-created labels use the current locale projection.

### Requirement: Dashboard SHALL govern refreshes by selected surface

Dashboard snapshots SHALL expose stable chrome and selected-surface signatures so background refreshes can be ignored when they do not change the active view.

#### Scenario: Background task update does not change active Products surface

- **GIVEN** Dashboard is showing the Products tab
- **AND** the registered products, skill feedback records, selected product, selected feedback record, filters, and Dashboard chrome are unchanged
- **WHEN** a task update, ACP skill run snapshot update, backend-health update, or periodic refresh occurs
- **THEN** Dashboard SHALL NOT post a replacement snapshot that forces the Products surface to re-render.

#### Scenario: Product storage changes while Products is active

- **GIVEN** Dashboard is showing the Products tab
- **WHEN** normal workflow products or `skill_run_feedback` products change
- **THEN** Dashboard SHALL post a snapshot whose selected-surface signature changes
- **AND** the Products or Skill Feedback surface SHALL update.

### Requirement: Dashboard SHALL keep a stable browser shell

Dashboard browser rendering SHALL keep the top-level app shell stable and update selected view surfaces without rebuilding unrelated shell nodes.

#### Scenario: Sidebar Dashboard receives noisy snapshots

- **GIVEN** Dashboard is embedded in the assistant/sidebar workspace
- **AND** a task is running in another Dashboard surface
- **WHEN** the active view receives duplicate unchanged Dashboard snapshots
- **THEN** the browser renderer SHALL skip the duplicate render
- **AND** local UI state such as scroll position, product preview, product tree expansion, and feedback checkbox selection SHALL remain stable.

### Requirement: Dashboard Products and Skill Feedback SHALL share stable product browsing behavior

Dashboard Products and Skill Feedback SHALL use the same stable product browsing model for filtering, selection, preview, and export controls.

#### Scenario: Product selection preserves list position

- **GIVEN** the user has scrolled the Products list or a skill-filtered Skill Feedback list
- **WHEN** selecting a product, product file, or feedback record refreshes the Products surface
- **THEN** Dashboard SHALL restore the matching list by a stable scroll owner key
- **AND** SHALL NOT reset that list to the first row.

#### Scenario: Product tree starts collapsed and restores owner state

- **GIVEN** a product file tree is shown for the first time in the current Dashboard page lifecycle
- **THEN** every folder SHALL start collapsed
- **WHEN** the user expands folders, scrolls the tree, switches products, and returns
- **THEN** Dashboard SHALL restore the expansion and scroll state owned by that product
- **AND** a different product SHALL NOT inherit that state.

#### Scenario: Skill Feedback remains selected during background activity

- **GIVEN** the user selected one or more Skill Feedback records
- **AND** another task emits progress updates
- **WHEN** the feedback product set and active skill filter are unchanged
- **THEN** Dashboard SHALL keep the selected feedback records and current Markdown preview visible.

#### Scenario: Skill Feedback select-all respects the active skill filter

- **GIVEN** the Skill Feedback product list is filtered by skill
- **WHEN** the user toggles the select-all checkbox
- **THEN** Dashboard SHALL select or clear only feedback records visible under the active filter
- **AND** feedback records outside the active filter SHALL NOT be selected merely because select-all was toggled.

### Requirement: SkillRunner pre-ready requests MUST not become invisible observer tasks

Task runtime bookkeeping MUST distinguish dispatch-owned pre-ready SkillRunner request ids from user-visible task projections. Pre-ready requests MAY remain in dispatch or ledger state, but they MUST NOT start observation loops as invisible tasks.

#### Scenario: upload-stalled request remains non-observing until ready

- **GIVEN** SkillRunner `/v1/jobs` has returned a `requestId`
- **AND** the upload step has not emitted `request-ready`
- **WHEN** task runtime or startup reconciliation restores local bookkeeping for that request
- **THEN** it MUST NOT create a hidden active task that is absent from the task list but still drives session sync
- **AND** it MUST NOT start event-session sync for that request before the ready boundary

#### Scenario: request-ready creates normal visible ownership

- **GIVEN** a SkillRunner request has emitted `request-ready`
- **WHEN** task runtime creates or restores the associated task projection
- **THEN** the projection MUST contain `backendId` and `requestId`
- **AND** subsequent observation and reconcile behavior MAY proceed through the bounded non-terminal cadence rules

### Requirement: SkillRunner non-terminal reconcile MUST back off when unchanged

Task runtime reconciliation MUST preserve visible SkillRunner non-terminal task rows while reducing request frequency for runs whose backend state remains unchanged.

#### Scenario: unchanged queued request uses bounded reconcile cadence

- **GIVEN** a SkillRunner task projection has `backendId` and `requestId`
- **AND** backend reconciliation repeatedly observes the same non-terminal `queued` state
- **WHEN** the reconciler schedules subsequent checks
- **THEN** it MUST increase or maintain a bounded per-request reconcile interval instead of polling on every global tick
- **AND** it MUST keep the task visible as non-terminal
- **AND** it MUST NOT delete active/history rows solely because the request is stuck queued

#### Scenario: state change resets reconcile cadence

- **GIVEN** a SkillRunner request is under a throttled non-terminal reconcile cadence
- **WHEN** reconciliation observes a changed state such as `running`, `waiting_user`, `waiting_auth`, `succeeded`, `failed`, or `canceled`
- **THEN** plugin MUST reset request-local cadence for the changed state
- **AND** terminal and waiting-state handling MUST proceed without waiting for the old queued backoff window

#### Scenario: backend-level failures keep existing health semantics

- **WHEN** reconciliation fails due to network error, timeout, `429`, or `5xx`
- **THEN** plugin MUST continue to use existing recoverable/backend health gating semantics
- **AND** unchanged-state backoff MUST NOT suppress backend health failure accounting

#### Scenario: throttled task remains cancelable when cancellation is available

- **WHEN** a SkillRunner task is throttled because it remains unchanged non-terminal
- **THEN** dashboard/workspace projections MUST retain enough `backendId` and `requestId` context for user actions such as opening the run or canceling it when those actions are otherwise available

### Requirement: Legacy ACP/SR task state MUST be cleared on separated-store hard cut

Plugin MUST clear legacy ACP Skills and SkillRunner local task state exactly
once when the separated run-store hard-cut schema is first initialized.

The separated run-store schema intentionally starts fresh for ACP Skills and
SkillRunner local run state.

#### Scenario: first startup after separated-store hard cut clears legacy rows

- **WHEN** plugin initializes the separated run-store hard-cut schema for the first time
- **THEN** plugin SHALL clear legacy ACP skill-run rows and SkillRunner request/context/task rows
- **AND** plugin SHALL record a reset marker in `plugin_meta`
- **AND** subsequent startups SHALL NOT clear new run-store data again.

#### Scenario: SkillRunner UI projection ignores legacy rows

- **WHEN** legacy SkillRunner task/request/context rows remain in local state
- **THEN** Dashboard, Task Dashboard, and assistant workspace SHALL list SkillRunner tasks from the SkillRunner run store
- **AND** they SHALL NOT restore or display tasks from legacy SkillRunner rows.

### Requirement: SkillRunner run workspace MUST preserve warm stream session state

The SkillRunner run workspace SHALL separate selected-task projection from
per-run chat stream session state.

#### Scenario: warm run state remains available after selection changes

- **WHEN** a selected running run is switched to the warm stream pool
- **THEN** its messages and cursor SHALL remain associated with that request id
- **AND** returning to that run SHALL render the preserved session without
  forcing a reconnect

#### Scenario: warm stream does not drive unrelated selected UI

- **WHEN** a warm non-selected run receives chat stream frames
- **THEN** those frames SHALL update that run's session state
- **AND** the currently selected run's transcript SHALL NOT be replaced by the
  warm run's transcript

#### Scenario: backend-gated workspace releases streams

- **WHEN** a backend becomes reconcile-gated or the run workspace closes
- **THEN** all UI stream sessions owned by that backend/workspace SHALL be
  aborted
- **AND** task history/projection rows SHALL remain preserved

### Requirement: SkillRunner workspace selection MUST be user-driven

SkillRunner run workspace selection SHALL change only from explicit user UI
actions and SHALL NOT be driven by provider progress or temporary request
placeholders.

#### Scenario: newly submitted SkillRunner run does not steal focus

- **WHEN** a SkillRunner job emits `request-created` or `request-ready`
- **THEN** plugin SHALL register the run for projection and settlement
- **AND** plugin SHALL NOT change the currently selected SkillRunner run

#### Scenario: request-created job is not user-visible before request-ready

- **WHEN** a SkillRunner job is queued, running, or has emitted
  `request-created` but has not emitted `request-ready`
- **THEN** task runtime and dashboard history SHALL NOT expose that job as a
  SkillRunner run row
- **AND** the SkillRunner run store SHALL NOT create a projectable run record
  for that job

#### Scenario: missing projection is not represented as a temporary task

- **WHEN** a request id is known from provider progress but the SkillRunner run
  store has not exposed a projection for it
- **THEN** the workspace SHALL NOT synthesize a selectable temporary task row
- **AND** the task SHALL appear only after the run store projection exists

#### Scenario: refresh does not auto-pick fallback run

- **WHEN** workspace data refreshes without a user-selected task key
- **THEN** the currently selected visible run SHALL remain selected
- **AND** if the current run is unavailable, the workspace SHALL show no
  selected run instead of selecting the newest or first visible task

### Requirement: SkillRunner UI MUST separate run state from apply state

Task runtime UI SHALL render SkillRunner backend execution state and deferred
apply state as separate lifecycle fields.

#### Scenario: terminal run with pending apply stays projectable

- **WHEN** a SkillRunner run state is `succeeded`
- **AND** apply state is `pending` or `running`
- **THEN** task runtime UI SHALL keep the run in projections with a deferred
  apply indicator
- **AND** it SHALL NOT archive the run solely because backend execution is
  terminal

#### Scenario: failed apply is visible and cancellable only where meaningful

- **WHEN** a SkillRunner run state is terminal
- **AND** apply state is `failed`
- **THEN** task runtime UI SHALL show the apply error summary
- **AND** it SHALL NOT continue chat stream, pending, reply, or cancel loops for
  that terminal backend run

#### Scenario: SkillRunner request ids do not pollute ACP UI state

- **WHEN** a SkillRunner request reaches terminal or apply settlement
- **THEN** task runtime UI SHALL derive its row from SkillRunner projections
- **AND** it SHALL NOT require or create ACP `skill-runs` state for that request

### Requirement: SkillRunner sequence step task identity MUST remain stable

Task runtime and UI projections SHALL preserve sequence step identity across
submission, settlement, persistence, and restore.

#### Scenario: sequence step run record keeps full identity

- **WHEN** a SkillRunner sequence step reaches request-ready
- **THEN** its projectable run record SHALL include `workflowRunId`,
  `sequenceStepId`, `sequenceStepIndex`, `sequenceJobId`, and
  `sequenceStepSkillId`
- **AND** restoring that record into the reconciler SHALL preserve those fields

#### Scenario: sequence root is not a task row

- **WHEN** a SkillRunner sequence root exists only as orchestration state
- **THEN** it SHALL be stored with `projectable=false`
- **AND** it SHALL NOT appear as a separate Dashboard, popover, or RunDialog
  task row

### Requirement: Sequence apply state MUST remain visible independently of run state

UI projections SHALL keep terminal run state and deferred apply state separate.

#### Scenario: terminal step with pending apply remains visible

- **WHEN** a SkillRunner sequence step run is terminal succeeded
- **AND** side-effect apply is still pending, running, retrying, or failed
- **THEN** the step SHALL remain visible in task projections
- **AND** the projection SHALL expose apply state, error, and next retry time
  when available

### Requirement: SkillRunner connection audit snapshots SHALL be metadata-only

Runtime UI and debug capability snapshots for SkillRunner connection audit SHALL
contain only redacted connection metadata.

#### Scenario: governor audit event is redacted

- **WHEN** a SkillRunner connection lifecycle event is captured
- **THEN** the event SHALL include backend id, lane, request id when present,
  operation label, timestamps, duration, timeout, reason, and error name when
  available
- **AND** the event SHALL NOT include request payloads, response bodies,
  parameters, tokens, local paths, or result contents

#### Scenario: late settlement is visible

- **WHEN** a governed task settles after the governor already timed out or
  aborted it
- **THEN** the governor audit event buffer SHALL record a
  `late_resolve_after_timeout`, `late_reject_after_timeout`, or corresponding
  late-abort settlement event
- **AND** that event SHALL be visible in the debug audit snapshot

### Requirement: SkillRunner run projection MUST remain visible while observation is degraded

Observation downgrade MUST NOT remove or hide deferred apply/run state.

#### Scenario: deferred apply remains visible during connection pressure

- **WHEN** a SkillRunner run is terminal but deferred apply is pending, retrying, or failed
- **AND** the backend is under connection pressure or degraded observation
- **THEN** dashboard, popover, and run workspace SHALL keep the run projection visible
- **AND** the apply state SHALL remain readable from the SkillRunner run store projection.

#### Scenario: observation skip is not task deletion

- **WHEN** plugin skips background history or reachability requests due to physical debt
- **THEN** plugin SHALL NOT delete task projections or dashboard history
- **AND** UI SHALL keep the last-known state until a critical path updates it.

### Requirement: SkillRunner Local Run Identity

Task runtime projections MUST preserve a SkillRunner local run identity across
pre-request and post-request phases.

#### Scenario: pre-ready projection has no request id
- **WHEN** a SkillRunner run has local identity but no backend request id
- **THEN** task runtime lists it as a visible SkillRunner task
- **AND** the task includes capability flags showing backend interaction is unavailable.

#### Scenario: request id binding does not duplicate task
- **WHEN** the backend request id is later assigned
- **THEN** task runtime updates the same task identity
- **AND** Dashboard, popover, and SkillRunner panel do not show a stale unassigned row.

#### Scenario: local failure can be archived
- **WHEN** pre-ready create or upload fails
- **THEN** the failed local record remains visible until archived
- **AND** archiving it does not call backend cancel or purge APIs.

### Requirement: Dashboard background refreshes use scoped read models

Dashboard periodic refreshes SHALL preserve the scheduler tick but SHALL NOT
perform unscoped full task, run, log, product, or history reads from the tick.

#### Scenario: Dashboard home periodic refresh
- **WHEN** the dashboard home surface receives a periodic refresh tick
- **THEN** it SHALL refresh using active lightweight task summaries and current
  visible workflow metadata only
- **AND** it SHALL NOT read full SkillRunner run payloads.

#### Scenario: Dashboard backend tab periodic refresh
- **WHEN** a backend tab is active and visible
- **THEN** periodic refresh MAY read rows scoped to that backend
- **AND** it SHALL NOT read unrelated backend runs or full unscoped history.

### Requirement: Task popover reads only visible active rows

The active task popover SHALL read task data only while open and SHALL request no
more than the visible active row limit.

#### Scenario: Popover opens
- **WHEN** the user opens the active task popover
- **THEN** it SHALL read active lightweight task rows up to the visible row limit
- **AND** it SHALL stop refreshing when the popover closes.

### Requirement: Workspace shell counts use active summaries

Workspace shell waiting counts SHALL be computed from active lightweight
summaries and permission summaries.

#### Scenario: Workspace snapshot posts waiting count
- **WHEN** the workspace shell posts a snapshot for its header badge
- **THEN** it SHALL compute the waiting count without reading full SkillRunner
  run payloads or ACP transcripts.

### Requirement: SkillRunner task rows MUST be keyed by runKey

Task runtime UI MUST use `runKey` as the stable key for SkillRunner rows across submit, observation, waiting, terminal, and apply states.

#### Scenario: Request-created updates the same row

- **GIVEN** a SkillRunner task row is visible with `runKey` and no `requestId`
- **WHEN** request creation returns a `requestId`
- **THEN** the task runtime UI MUST update the same row
- **AND** it MUST NOT replace it with a row keyed by `requestId`.

#### Scenario: Request-ready remains the same row

- **GIVEN** a SkillRunner task row has `runKey` and `requestId`
- **WHEN** the submit phase becomes `request_ready`
- **THEN** the task runtime UI MUST keep the same row visible and recoverable.

### Requirement: SkillRunner UI projection MUST derive display facts dynamically

SkillRunner task UI MUST derive display facts from the current SkillRunner run projection. Generic task storage and active indexes MUST NOT hydrate, copy, persist, or own SkillRunner lifecycle projections.

#### Scenario: Backend connection data comes from backend registry

- **GIVEN** a SkillRunner run has `backendId`
- **WHEN** the task runtime projects the run for UI
- **THEN** it MUST resolve backend connection data from the backend registry at
  use time
- **AND** it MUST NOT treat a persisted `backendBaseUrl` snapshot as lifecycle
  truth.

#### Scenario: Skill name comes from skill registry

- **GIVEN** a SkillRunner run has optional `skillId`
- **WHEN** the task runtime projects the run for UI
- **THEN** it MUST resolve `skillName` from the skill registry or prepared
  `skillDisplayById`
- **AND** it MAY fall back to `skillId` and then `taskName`
- **AND** it MUST NOT require `skillLabel`.

#### Scenario: Workflow and sequence labels are projected

- **GIVEN** a SkillRunner run has `workflowId` and optional sequence association
  ids
- **WHEN** the task runtime projects the run for UI
- **THEN** it MUST resolve `workflowLabel` from the workflow registry with
  fallback to `workflowId`
- **AND** it MUST resolve `sequenceStepIndex` and `sequenceFinalStepId` from
  `SequenceRunState` when sequence state is available.

#### Scenario: Run Store terminal state is visible without explicit synchronization

- **GIVEN** a SkillRunner run is visible in an active task summary
- **WHEN** its Run Store projection becomes terminal
- **THEN** the next task summary read MUST use that terminal projection
- **AND** the run MUST disappear from active summaries without an explicit copy or synchronization step.

#### Scenario: Dashboard refresh cache does not own lifecycle truth

- **WHEN** Dashboard reuses a revision-scoped or dirty-gated task-row projection
- **THEN** that cache MAY avoid redundant UI projection work
- **AND** a cache miss MUST still derive SkillRunner rows from the Run Store
- **AND** the cache MUST NOT become the correctness source for lifecycle state.

### Requirement: Observer detached state MUST preserve visible SkillRunner rows

The task runtime UI MUST keep active SkillRunner rows visible when observation is detached after backend request creation.

#### Scenario: Detached observer keeps row visible

- **GIVEN** a SkillRunner run has `requestId`
- **WHEN** projection reports `observerState = "detached"`
- **THEN** the task runtime UI MUST keep the row visible
- **AND** it MUST NOT mark the row terminal solely because observation detached.

#### Scenario: Missing backend config disables actions without rewriting truth

- **GIVEN** a SkillRunner run has `backendId`
- **WHEN** projection cannot resolve backend config
- **THEN** the task runtime UI MUST show the row as not actionable or needing
  configuration repair
- **AND** it MUST NOT recover actions from stale persisted backend connection
  fields.

### Requirement: Task runtime UI projections exclude sequence roots

Task runtime UI projections SHALL consume only projectable task rows and
concrete provider run projections. Dashboard active task, toolbar popover,
workspace attention, and Dashboard history projections SHALL NOT treat
`skillrunner.sequence.v1` root workflow jobs as projectable task rows.

#### Scenario: Dashboard active rows show ACP sequence steps only

- **GIVEN** an ACP sequence workflow has a root workflow id and one active ACP
  step run
- **WHEN** Dashboard active task rows are computed
- **THEN** the result SHALL include the concrete ACP step row
- **AND** it SHALL NOT include a row for the root workflow id.

#### Scenario: Multiple sequence steps are not deduped by workflow run id

- **GIVEN** multiple concrete ACP or SkillRunner step runs share one workflow
  run id
- **WHEN** active or history projections are built
- **THEN** each concrete step run SHALL remain independently visible according
  to its own request/run identity.

#### Scenario: Legacy sequence root rows are cleanup-only

- **GIVEN** an old taskRuntime or Dashboard history row represents a
  `skillrunner.sequence.v1` root workflow
- **WHEN** startup cleanup runs
- **THEN** the old row MAY be deleted
- **AND** it SHALL NOT be used as fallback metadata for active or history
  projection.

### Requirement: Disabled connection audit MUST add no governor runtime work

SkillRunner task runtime MUST preserve connection scheduling behavior without connection-audit state or work whenever debug mode or the connection-audit source switch is disabled.

#### Scenario: Audit collection is compiled out

- **WHEN** a non-debug or source-disabled runtime bundle is built
- **THEN** the audit Store and snapshot facade MUST contribute zero bytes to the main runtime output
- **AND** governor hot paths MUST contain no audit event construction, record calls, bounded-ledger maintenance, or audit-summary work

#### Scenario: Scheduling runs without audit collection

- **WHEN** SkillRunner connections are queued, started, aborted, timed out, settled, or evicted while audit collection is disabled
- **THEN** connection admission, lane ordering, timeout, abort, physical-debt, and settlement results MUST match enabled behavior
- **AND** no audit state MUST be allocated on governor instances

#### Scenario: Audit snapshot is observational

- **WHEN** an enabled diagnostic caller reads the connection-audit snapshot
- **THEN** snapshot construction MUST NOT mutate governor scheduling or physical-debt state

### Requirement: Dashboard Products export logical Product trees

Dashboard SHALL preview Product assets through the Product resolver, SHALL export a Product before opening it in the system file manager, and SHALL allow at most one normal Product export operation at a time within one Dashboard session.

#### Scenario: User exports a Product

- **WHEN** the user chooses Export Product and selects a destination directory
- **THEN** Dashboard SHALL reconstruct the Product beneath that directory using logical relative paths
- **AND** open the destination only after export succeeds
- **AND** SHALL never open the managed object directory as a Product tree.

#### Scenario: Product export enters a busy state

- **WHEN** the user starts a normal Product export from the Dashboard Products section
- **THEN** the Dashboard host SHALL reserve the single Product export slot before awaiting the destination picker
- **AND** the Products snapshot SHALL expose that a Product export is in progress
- **AND** the Export Product button SHALL be disabled and expose a busy state while the destination picker or export operation is active.

#### Scenario: Product export remains single-flight across selection changes

- **GIVEN** a normal Product export is in progress
- **WHEN** the user changes the selected Product or sends another normal Product export action
- **THEN** Dashboard SHALL NOT start a second Product export
- **AND** the existing busy state SHALL remain independent of the selected Product identifier.

#### Scenario: Product export restores its idle state

- **WHEN** the destination picker is canceled, the Product export succeeds, or the Product export fails
- **THEN** Dashboard SHALL release the single Product export slot
- **AND** the Products snapshot SHALL expose an idle export state
- **AND** the Export Product button SHALL become enabled again when a Product is selected.

### Requirement: Dashboard queued entries SHALL be backend-tab-only

Host-queued units MUST be visible only in the matching ACP Skills or SkillRunner
backend tab. They MUST NOT appear on Dashboard Home, in Home task counts or
summary cards, in active-task popovers, or in completed/history projections.

#### Scenario: Dashboard Home is rendered with pending units

- **WHEN** one or more Host-queued units exist
- **THEN** Dashboard Home task lists, counts, and summary cards SHALL ignore them
- **AND** Home SHALL continue to reflect only its existing provider-task sources

#### Scenario: Active-task popover is opened

- **WHEN** Host-queued units exist and the user opens the Dashboard active-task popover
- **THEN** the popover SHALL not list or count those units

#### Scenario: Matching backend tab is opened

- **WHEN** the user opens the ACP Skills or SkillRunner backend tab that owns queued units
- **THEN** the tab SHALL display those units alongside its provider-task projection with an explicit queued presentation
- **AND** queued rows SHALL remain distinguishable from backend `queued` or `running` states

### Requirement: Dashboard queued actions SHALL remain Host-local

A Dashboard queued row MUST provide a Material icon-only pending-cancel action
and MUST NOT provide open-details, archive, provider retry, or provider cancel
actions. Successful cancellation MUST remove the row and contribute a skipped
outcome to its originating workflow submission.

#### Scenario: User clicks a queued row body

- **WHEN** the user clicks a Host-queued Dashboard row outside its cancel action
- **THEN** no task details, transcript, or foreground workspace SHALL open

#### Scenario: User cancels a queued row

- **WHEN** the Host confirms that the row is still pending
- **THEN** the unit SHALL be removed from the backend-tab projection
- **AND** no backend API SHALL be called
- **AND** no completed or archived Dashboard row SHALL be created

### Requirement: Dashboard queue refresh SHALL be subscription-driven and scoped

Dashboard backend-tab queue projections MUST refresh from Host queue change
subscriptions. A queue-only event MUST NOT force Dashboard Home or an unrelated
backend tab to rebuild.

#### Scenario: Visible backend queue changes

- **WHEN** a queued unit changes for the currently visible backend tab
- **THEN** that backend's queue projection SHALL refresh without polling

#### Scenario: Hidden backend queue changes

- **WHEN** a queued unit changes for a backend other than the currently visible tab
- **THEN** Dashboard SHALL update the stored backend snapshot or dirty marker
- **AND** it SHALL NOT rebuild the visible unrelated tab

### Requirement: Dashboard refresh preserves region interaction state
Dashboard SHALL preserve unchanged log/trace row identity, input focus, product expansion and applicable scroll positions across snapshot refreshes. Closing a page SHALL stop its timers, observers and event listeners.

#### Scenario: Snapshot repeats during user interaction
- **WHEN** Dashboard receives an equivalent snapshot while the user inspects logs or a product tree
- **THEN** unchanged rows and controls retain identity and the current scroll/expansion state remains intact.

#### Scenario: Dashboard window closes
- **WHEN** Dashboard or a management child window closes
- **THEN** no page-owned delayed callback mutates its disposed DOM.

### Requirement: Dashboard and management windows use typed Preact page entries

Dashboard, Backend Manager and Workflow Settings SHALL build from TypeScript/TSX page sources under `src/dashboard` using Preact. Their packaged script names and host loading behavior SHALL remain stable. The handwritten addon scripts SHALL be retired when the replacement entries are enabled.

#### Scenario: Plugin build packages the migrated pages

- **WHEN** the plugin builds Dashboard and its management windows
- **THEN** each page SHALL load its generated bundle through the existing HTML/script resource path
- **AND** no second handwritten production renderer SHALL be required.

### Requirement: Dashboard renders independently memoized regions

Dashboard SHALL use stable region containers, page projection and independent Preact roots for its tab bar and active business surfaces. Region equality SHALL use shared signature primitives and only the region's visible content and relevant interaction state.

#### Scenario: Runtime logs change while chrome is unchanged

- **WHEN** a snapshot changes only the visible runtime-log data
- **THEN** the log region SHALL update while unchanged navigation and controls retain their DOM identity.

#### Scenario: User navigates between Dashboard surfaces

- **WHEN** the user opens Home, workflow options, Products, a backend, logs, Sidecar traces, audit or replay
- **THEN** the corresponding region SHALL preserve its existing available actions and loading/empty/error behavior.

### Requirement: Dashboard wire contracts preserve host semantics

Dashboard snapshots, action payload maps and message envelopes SHALL be defined by portable shared contracts consumed by page and host. Extraction SHALL preserve existing action names, payload meaning and host refresh governance. Privileged host implementation SHALL NOT enter page runtime imports.

#### Scenario: A page sends a workflow or backend action

- **WHEN** a Dashboard control or child window dispatches an existing action
- **THEN** its payload SHALL follow the shared contract and existing host route
- **AND** host-side validation and action behavior SHALL remain authoritative.

### Requirement: Dashboard forms and backend presentation reuse shared components

Dashboard and Workflow Settings SHALL share field rendering, conditional visibility, numeric validation and draft behavior. Backend task presentation SHALL reuse common rendering across supported backend kinds while preserving their available actions.

#### Scenario: A workflow field appears in either settings surface

- **WHEN** the same descriptor is edited in Dashboard or the settings window
- **THEN** visibility, valid values and emitted workflow/provider/run/host options SHALL follow the same form rules.

### Requirement: Dashboard high-frequency rows have bounded owned rendering

Runtime logs SHALL render a bounded row window and preserve unchanged row/control identity. Sidecar traces SHALL reconcile by trace identity and preserve the current selection and detail. Page/component owners SHALL clean up replay, draft and feedback timers and listeners.

#### Scenario: Logs or traces append while being inspected

- **WHEN** new rows arrive during selection or scrolling
- **THEN** unchanged visible rows and controls SHALL retain identity
- **AND** the renderer SHALL respect its row bound and preserve applicable user scroll/selection state.

### Requirement: Dashboard resolves visible labels during rendering

Dashboard and child-window components SHALL consume injected labels through props/projection and retain the existing shared theme/assets. Localization governance SHALL inspect their TypeScript/TSX source directories.

#### Scenario: Host supplies translated labels

- **WHEN** a page renders a snapshot with host labels
- **THEN** controls and headings SHALL consume those labels without a whole-page reverse-text translation pass.

### Requirement: Dashboard SHALL provide a permanent bounded Migrations region

The Dashboard system navigation SHALL include a permanent Migrations tab after Runtime Logs. Its first entry SHALL be a statically registered Literature Artifact library migration. The region SHALL render only typed metadata, library scope, availability, bounded preview/progress/attention/history, and command state; it SHALL not interpret or edit artifact payloads.

#### Scenario: Migrations is rendered after PR40 page migration
- **WHEN** the Dashboard renders its system navigation
- **THEN** Migrations SHALL appear after Runtime Logs
- **AND** the entry SHALL render through the page-region architecture without replacing or rebuilding unrelated Dashboard regions.

#### Scenario: A migration has no candidates
- **WHEN** the registered migration reports an empty scan
- **THEN** the Migrations tab and entry SHALL remain visible
- **AND** the UI SHALL show an empty typed state for that entry.

#### Scenario: A migration is unavailable
- **WHEN** a read-only library, stale definition, missing permission, or runtime capability makes apply unavailable
- **THEN** the entry SHALL show its availability and bounded reason
- **AND** the region SHALL not hide the migration surface or offer an unsafe apply control.

### Requirement: Migration UI commands SHALL be local, typed, and effect-separated

The Migrations region SHALL route scan, apply, stop, continue, preview, receipt, and history commands through the Dashboard-local typed projection. Opening or observing the region, selecting a library, deep-linking, and receiving notifications SHALL not scan or write. Apply SHALL submit only runtime-issued scan and candidate references; it SHALL not submit converted artifacts, mappings, plans, or basis authority.

#### Scenario: User opens a migration entry
- **WHEN** the user navigates to, selects, or deep-links the migration entry
- **THEN** the UI SHALL request or display an observation snapshot only
- **AND** no scan or write command SHALL be issued.

#### Scenario: User confirms selected candidate sets
- **WHEN** the user confirms ready or review-required sets
- **THEN** the UI SHALL send the scan operation identity and selected runtime candidate IDs
- **AND** it SHALL not construct a Source Reference, Citation, mapping, or conversion plan in the browser.

#### Scenario: A migration operation is active in another Dashboard window
- **WHEN** a second window opens or starts the same library migration
- **THEN** both windows SHALL observe one shared active snapshot
- **AND** a second start SHALL show typed `busy` rather than queueing work.

### Requirement: Migration history and progress SHALL remain bounded and auditable

The region SHALL render per-run and per-set state from durable typed receipts, including classification, verified/unresolved/recovered counts, reason codes, processed and remaining counts, bounded diagnostics, and terminal outcome. It SHALL not expose raw note HTML, storage paths, native IDs, full payload copies, or a second long-term backup representation.

#### Scenario: A set requires review or attention
- **WHEN** a scan or apply produces unresolved linkage, snapshot recovery, skipped review sets, or cleanup repair
- **THEN** the region SHALL show the typed classification and bounded reason/count
- **AND** it SHALL require explicit set-level review or continue action where the contract requires it.

#### Scenario: A run finishes with cleanup attention
- **WHEN** canonical data is committed but old payload cleanup fails
- **THEN** the region SHALL show `completed_with_attention` and the affected set's `repair_required` result
- **AND** it SHALL retain the canonical result while exposing the available repair action.

#### Scenario: The process restarts with an incomplete run
- **WHEN** history contains a nonterminal run after restart
- **THEN** the region SHALL display it as interrupted/failed according to the durable receipt
- **AND** it SHALL not present the old preview as directly actionable without a fresh scan.

### Requirement: Dashboard panels SHALL own one primary content scroll region

The Dashboard page root and its main container SHALL NOT scroll. Every panel
SHALL fix its header, toolbars, filter rows, summary blocks and pagination
zones outside scrolling and SHALL expose one primary content scroll region for
its primary content, named with the shared `.zs-scroll-region` utility. A
table that is itself a panel's content scroll container MAY keep its own
bounded height (the shared `.table-wrap` 320 px cap applies only to those
wrappers); a table inside a panel content scroll region SHALL be flattened
(`max-height: none`) so its sticky header sticks to that region instead of
creating a second scroll container.

#### Scenario: Home summary and running tasks are rendered

- **WHEN** the Home panel renders its workflow digest, summary counts and
  running-task table
- **THEN** the page and main container SHALL NOT scroll
- **AND** the running-task table SHALL scroll with the Home content region
  rather than inside a second, fixed-height scroll box
- **AND** only one scrollbar SHALL be present in that panel.

#### Scenario: A panel content is taller than the viewport

- **WHEN** a workflow options form, backend task list, Sidecar trace list, ACP
  trace replay or migrations candidate list has more content than the available
  height
- **THEN** the panel's own content region SHALL scroll
- **AND** the panel header, toolbar, filter and pagination zones SHALL remain
  fixed and visible.

#### Scenario: A table has a sticky header

- **WHEN** the user scrolls a Dashboard table whose header is sticky and that
  table sits inside a panel content region
- **THEN** the sticky header SHALL stay pinned within that region
- **AND** the table SHALL NOT scroll in a nested container.

### Requirement: Dashboard secondary views SHALL expose the back entry first

The Dashboard workflow documentation subview SHALL render its back entry as the
first element of the shared panel header and SHALL NOT duplicate it as a footer
action.

#### Scenario: User opens a workflow document

- **WHEN** the user opens a workflow README from the Home panel
- **THEN** the documentation view SHALL render a back entry as the first
  element of its panel header
- **AND** no separate back or return control SHALL be rendered in the view
  footer.

#### Scenario: User returns from a workflow document

- **WHEN** the user activates the back entry
- **THEN** the Dashboard SHALL return to the originating Home panel state.

### Requirement: Migrations region SHALL present unified panel chrome

The Migrations region SHALL render through unified low-noise panel chrome, semantic badges, responsive summary metrics, and bounded progress bars. Its candidate workspace SHALL keep pagination fixed at the bottom while preventing column squeeze, vertical text stacking, and action-button wrapping across narrow viewports.

#### Scenario: A migration run is active

- **WHEN** a migration scan or apply reports progress and summary counts
- **THEN** the region SHALL show a determinate progress bar, or an indeterminate one when the total is unknown
- **AND** verified, unresolved, skipped, and attention counts SHALL render as semantic badges or non-wrapping metric pairs rather than ad-hoc colored text.

#### Scenario: The migration region has candidates

- **WHEN** the candidate list exceeds the available height
- **THEN** the candidate list SHALL scroll within the region's single primary scroll region
- **AND** the panel header, wizard controls, filter toolbar, and pagination zone SHALL remain fixed
- **AND** the region content SHALL NOT be clipped by the panel root.

#### Scenario: Narrow viewport displays migration candidate rows

- **WHEN** the Dashboard viewport narrows while migration candidates, review rows, or summary strips are visible
- **THEN** document titles and issue reasons SHALL truncate cleanly with single-line ellipsis or expandable disclosure while keeping full text accessible
- **AND** status badges, citation verification counts, disposition labels, and row action buttons SHALL remain non-wrapping (`white-space: nowrap`) with horizontal scrolling enabled before any column squeezes into unreadable vertical text
- **AND** summary KPI strips SHALL reflow cleanly into a responsive grid without overlapping controls.

### Requirement: Dashboard Workflow Options SHALL provide a split searchable configuration workbench
The Workflow Options surface SHALL present configurable workflows in a searchable list beside a sticky configuration header and grouped parameter/provider form sections, collapsing gracefully into a stacked layout on narrow containers while preserving shared form validation and draft semantics.

#### Scenario: Search and select a workflow in Workflow Options
- **WHEN** the user types a filter query in the Workflow Options workflow list
- **THEN** the list SHALL filter visible workflows locally by label or identifier without clearing the active workflow draft
- **AND** selecting a workflow SHALL switch the active configuration panel to that workflow via the existing host action.

#### Scenario: Workflow Options displays backend profile and ACP cache status
- **WHEN** the selected workflow requires a backend profile or targets an ACP backend
- **THEN** the sticky configuration header SHALL display workflow/provider metadata, profile selection, cache status notice, and manual catalog refresh action without crowding the parameter form sections below.

### Requirement: Dashboard tables and chrome SHALL prevent column squeeze and preserve host runtime stability
Dashboard tables and interactive surfaces SHALL protect status badges, timestamps, numeric counts, and row actions from wrapping or clipping on narrow widths, use only Firefox/Gecko 115 ESR and 140 ESR compatible styling grounded in shared theme tokens, and keep page-local view state isolated from cross-region equality signatures.

#### Scenario: Wide Dashboard table is viewed in a narrow pane
- **WHEN** Home running tasks, Backend runs, Runtime Logs, or debug diagnostic tables exceed available horizontal width
- **THEN** key metadata cells (status badges, timestamps, counts, and action controls) SHALL stay on a single line without overlapping or squeezing adjacent columns
- **AND** the table container SHALL scroll horizontally while keeping sticky column headers aligned.

#### Scenario: Runtime Logs detail pane opens on demand
- **WHEN** no runtime log row is actively being inspected
- **THEN** the log table SHALL use the available horizontal width without reserving a permanent empty detail column
- **AND** clicking a log row SHALL open the detail pane with formatted payload, exception stack, copy feedback, and close control while preserving table scroll position and unchanged row identity.

#### Scenario: Local UI interactions occur during background refreshes
- **WHEN** the user toggles sidebar collapse, types in local search inputs, or opens local detail panes while background snapshots arrive
- **THEN** local presentation state SHALL NOT enter unrelated region equality signatures or trigger host round-trips
- **AND** Dashboard styling SHALL inherit light and dark modes automatically from the shared Zotero theme layer without a Dashboard-private color palette.

### Requirement: Dashboard SkillRunner Connection Audit SHALL support local filtering and metadata inspection
The debug-only SkillRunner Connection Audit surface SHALL present Governor metrics in a responsive summary grid, horizontal distribution bars by backend/lane/debt, local filtering over recent connection events, an anti-squeeze 8-column events table, and an on-demand metadata-only JSON inspector for a selected event row.

#### Scenario: User filters SkillRunner connection audit events
- **WHEN** the user filters audit events locally by backend, event type, or keyword
- **THEN** the events table SHALL show only matching redacted events without mutating Governor state or issuing host requests
- **AND** clearing filters SHALL restore all snapshot events.

#### Scenario: User inspects a SkillRunner connection audit event
- **WHEN** the user clicks an event row in the SkillRunner Connection Audit table
- **THEN** the surface SHALL display an on-demand detail pane containing only the redacted metadata JSON for that event with a copy action and close button
- **AND** clicking Copy JSON in the toolbar SHALL continue copying the full redacted audit snapshot with toast feedback.
