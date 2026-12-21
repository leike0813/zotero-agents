# Spec Delta: task-runtime-ui

## MODIFIED Requirements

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

### Requirement: Dashboard home MUST provide workflow bubbles above task summary
系统 MUST 在 Dashboard 首页提供紧凑高密度的 Workflow 快捷启动区、单行语义化任务统计带以及支持页内快速筛选的进行中任务表，并为每个已注册 workflow 保留运行、说明与设置入口。

#### Scenario: render compact workflow bubbles on home page
- **WHEN** 用户打开 Dashboard 首页
- **THEN** 系统 MUST 在任务统计与运行任务区上方显示紧凑的 workflow 快捷卡片网格
- **AND** 每个卡片 MUST 显示 workflow label 及适用的官方/核心徽标
- **AND** 每个卡片 MUST 提供“运行”“说明”和“设置”入口
- **AND** 卡片网格 MUST 随容器宽度自适应换列，标题与按钮区在窄宽下保持清晰不重叠

#### Scenario: disable settings button for non-configurable workflow
- **WHEN** 某 workflow 无可配置项
- **THEN** 该 workflow 卡片中的“设置”按钮 MUST 为禁用状态

#### Scenario: filter running tasks locally from Home summary or search
- **WHEN** 用户在 Dashboard 首页点击运行任务区的筛选条件或输入关键词（按任务名、Workflow 或后端）
- **THEN** 进行中任务表 MUST 仅在本地过滤可见行而不改动宿主汇总统计数字或发起宿主请求
- **AND** 清空筛选条件后 MUST 恢复展示当前快照的全部运行任务行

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

## ADDED Requirements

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
