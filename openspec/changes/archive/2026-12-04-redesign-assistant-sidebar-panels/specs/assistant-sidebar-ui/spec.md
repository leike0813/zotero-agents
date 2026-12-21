# Spec Delta

## MODIFIED Requirements

### Requirement: ACP Chat context controls

ACP Chat SHALL separate shell toolbar controls from current backend/session context controls.

The Sessions control SHALL open an all-backend/all-conversation drawer. The conversation selector SHALL only show conversations for the currently selected backend. If the current backend has too many conversations, the selector SHALL show a bounded recent subset plus `Show more...`.

ACP Chat mode, model, reasoning effort, usage, prompt, and send/cancel controls
SHALL be rendered by the managed reply zone, not by visible legacy picker or
composer DOM. Runtime option selectors SHALL remain populated from backend
runtime option cache when ACP attach/connect responses omit options or return
empty option arrays.

Managed selector actions SHALL include typed payload keys (`modeId`, `modelId`,
`effortId`, `backendId`, or `conversationId`) when applicable.

The New conversation action SHALL create a conversation under the currently selected backend and SHALL carry the selected `backendId` through the host bridge.

Plain/Bubble rendering preference SHALL be exposed in compact panel chrome (such as a compact header toggle or display popover) so it does not cover transcript content, and SHALL NOT require a dedicated full-width top control row.

The managed reply zone SHALL render as one unified composer container holding an auto-sizing textarea (bounded in height and preserving the same textarea node across live updates) followed by one compact footer row.
The footer SHALL contain `controls`, `secondary`, and `primary` groups arranged so compact icon-and-popover runtime selectors (mode, model, reasoning effort) sit on the left (`controls`, showing current-value labels when width allows and collapsing cleanly to compact icon triggers when narrow) while the compact usage gauge (`secondary`) and primary Send/Cancel action button (`primary`) sit on the right.

ACP Chat usage gauge SHALL remain visible even when no usage data is available.
When no usage data is available, the label SHALL be `N/A`. When usage and limit
are available, the label SHALL use compact `k` units such as `16k/256k`. The
gauge SHALL NOT render the literal label `Usage`.

#### Scenario: Show more opens the all-session drawer

- **Given** the selected backend has more conversations than the dropdown limit
- **When** the user selects `Show more...`
- **Then** ACP Chat opens the all-session drawer
- **And** does not send a conversation-switch action.

#### Scenario: New conversation targets current backend

- **Given** ACP Chat has a selected backend
- **When** the user activates New
- **Then** the action payload includes that backend id
- **And** the host starts a new ACP conversation under that backend.

#### Scenario: ACP Chat runtime selectors survive empty attach results

- **Given** the selected ACP backend has cached runtime modes and models
- **When** connect or session attach returns empty available mode/model arrays
- **Then** ACP Chat still renders managed mode/model/reasoning controls from the cache
- **And** the empty attach result does not clear the cached selector options.

#### Scenario: Unified composer adapts to narrow and wide widths

- **WHEN** the ACP Chat panel renders at wide width
- **THEN** the composer footer displays icon-and-label triggers for mode, model, and reasoning on the left and the usage gauge plus Send/Cancel button on the right
- **AND** when the panel narrows, the runtime option triggers collapse cleanly to compact icon triggers without wrapping the footer into extra rows or obscuring Send/Cancel.

### Requirement: ACP Skills panel governance

ACP Skills SHALL use the shared managed region model with the selected run as current context.

Runs and Details SHALL be toolbar actions. Connect, Disconnect, End Session, and Cancel SHALL be current run context actions accessible from the compact context/status chrome without losing disabled capability states.

The ACP Skills reply zone SHALL preserve the existing plain-text reply action envelope and SHALL NOT change workflow apply or recovery contracts.

ACP Skills reply zone SHALL use the same unified composer textarea-plus-footer structure
as ACP Chat. Its footer SHALL render any active reply-adjacent controls on the left (`controls`), and shortcut/status text, a managed usage gauge (`secondary`), and Send/Interrupt (`primary`) on the right. ACP Skills usage gauge SHALL remain visible as `N/A` when the selected run has no usage data.

During an active ACP Skills prompt, the runtime MAY emit best-effort workspace
activity as shared `status` transcript rows when the agent workspace changes
without new ACP transcript chunks. These rows SHALL be diagnostic feedback only
and SHALL NOT be used as agent messages, output validation candidates, or
workflow result content.

#### Scenario: ACP Skills action scope is visible

- **Given** an ACP Skill run is selected
- **When** the panel renders context and status actions
- **Then** connect/disconnect/end/cancel remain accessible for the selected run context with capability-derived disabled states
- **AND** shell close remains separate from run disconnect/end/cancel.

#### Scenario: ACP Skills reply footer shows shortcut and usage

- **Given** an ACP Skill run is selected
- **When** the reply zone renders
- **Then** the footer shows the keyboard shortcut or status hint, the usage gauge (with `N/A` when usage data is missing), and Send/Interrupt aligned on the right side of the unified composer.

#### Scenario: ACP Skills long tool execution remains visibly active

- **Given** an ACP Skills prompt is active
- **And** the agent workspace changes while no new transcript chunks arrive
- **When** the runtime detects workspace activity
- **Then** the panel may show a shared status transcript row describing the updated workspace file
- **And** output validation does not consume that status row as agent output.

### Requirement: SkillRunner managed runtime

SkillRunner SHALL load the shared assistant child page (`skillrunner.html`
with `data-source="skillrunner"`) and SHALL be refreshed only through the v1
publication plane; the visible layout and controls SHALL be rendered through
the managed Assistant runtime.

SkillRunner SHALL preserve backend protocol, output convergence, run history, waiting_user/auth/cancel semantics, and assistant revision/replacement audit semantics.

SkillRunner reply zone SHALL use the same unified composer textarea-plus-footer
structure. Its footer SHALL render compact shortcut/status text (`secondary`) and
the right-aligned Send/Interrupt action (`primary`). SkillRunner SHALL NOT be required
to render a usage gauge unless a future compatible snapshot explicitly enables
one.

SkillRunner Sessions drawer SHALL preserve the pre-migration workspace/task
organization inside the managed drawer shell. It SHALL render Running, Queued, and
Completed sections, backend groups, active/finished task cards, selected and
related task states, disabled task states, and independent section collapse
actions. It SHALL NOT flatten SkillRunner tasks into a generic context-entry
list.

SkillRunner `assistant_process` entries with `processType` or
`correlation.process_type` equal to `tool_call` or `command_execution` SHALL be
projected as canonical `tool-call` transcript items. Reasoning-like or unknown
`assistant_process` entries SHALL be projected as canonical `thought`
transcript items.

#### Scenario: SkillRunner native semantics remain intact

- **Given** SkillRunner emits assistant revision or replacement data
- **When** the SkillRunner tab renders inside the Assistant shell
- **Then** the SkillRunner adapter preserves it as SkillRunner-owned revision metadata and details diagnostics
- **And** ACP Chat does not inherit SkillRunner-specific revision semantics.

### Requirement: Assistant panels show a shared semantic message counter

ACP Chat, ACP Skills, and SkillRunner SHALL render one localized message-counter managed region in `live`, `boundary`, and `silent` display modes. The region SHALL show separate Assistant, Thought, and Tool values for the current user execution and selected-owner cumulative totals.

The counter SHALL remain after terminal state and SHALL NOT be represented as a transcript item, pagination item, or transcript loading node. When a legacy owner has no complete cumulative metadata, the region SHALL show current values without a cumulative denominator. ACP Chat SHALL render an `x/y` denominator for empty conversations and from the first user prompt that establishes a persisted observed cumulative epoch.

The message-counter region SHALL remain independently mounted and memoized so count-only updates never rebuild sibling chrome or transcript regions, and SHALL present in a compact single-line density so it does not consume a full standalone card row above the transcript.

#### Scenario: complete owner shows three current and cumulative values

- **WHEN** a selected owner has complete message-count metadata
- **THEN** the counter shows localized Assistant, Thought, and Tool categories
- **AND** each category is displayed as current execution / owner cumulative.

#### Scenario: ACP Chat starts with x/y values

- **WHEN** an empty ACP Chat conversation is selected
- **THEN** all three counter categories render as `0/0`
- **AND** the next user prompt advances the same `x/y` presentation.

#### Scenario: terminal count remains visible

- **WHEN** the selected execution becomes terminal
- **THEN** its final current and cumulative values remain visible
- **AND** a later user-originated execution resets only the current values.

#### Scenario: legacy owner avoids false totals

- **WHEN** the selected owner lacks complete cumulative metadata
- **THEN** the counter shows current values only
- **AND** it does not display zero or a reconstructed page total as the owner cumulative value.

#### Scenario: counter keeps one natural-height shell row

- **WHEN** an Assistant panel renders top chrome, counter, and content
- **THEN** the counter occupies one compact, natural-height single-line strip without standalone card padding
- **AND** the main transcript region retains the remaining flexible height
- **AND** count-only updates preserve sibling toolbar, banner, reply, and transcript DOM identity.

### Requirement: ACP Chat and ACP Skills expose the complete shared toolbar contract

Both ACP panels SHALL expose context navigation, Details, Manage Backends, the Live/By message/Silent execution display radiogroup, and the Plain/Bubble transcript switch through compact top chrome controls and on-demand popovers without covering transcript content. Display-mode keyboard navigation SHALL support arrow keys, Home, and End. View changes SHALL preserve the selected owner's scroll, expansion, reply draft, and unrelated managed-region identity.

#### Scenario: Display mode changes from the toolbar

- **WHEN** the user selects a different execution display mode from the compact toolbar or its display popover
- **THEN** the selected transcript is rebased under that canonical mode
- **AND** unrelated toolbar, banner, plan, hint, composer, and drawer nodes are not rebuilt.

#### Scenario: Plain and Bubble switch does not obscure transcript text

- **WHEN** the user views a transcript with long header lines or code blocks at the top right
- **THEN** the Plain/Bubble control resides in compact panel chrome rather than floating over transcript text
- **AND** toggling between Plain and Bubble preserves the selected owner and reply draft.

### Requirement: Chrome regions collapse under limited viewport height

The shell toolbar, banner, and reply zone of every Assistant Workspace child
panel (ACP Chat, ACP Skills, SkillRunner) SHALL be collapsible so the
conversation window keeps vertical space when the panel viewport height is
small.

Region collapse SHALL be a pure chrome presentation state: it is expressed by
an `is-region-collapsed` class on the region container and a
`data-collapse-stage` attribute on the panel root, applied by the child panel
runtime outside the region render pipeline. Collapse state SHALL NOT enter any
region signature selection, any region render key, or the panel DTO, and a
collapse toggle SHALL NOT re-render the transcript or any managed region.
Collapse toggle buttons SHALL be appended to the region containers outside
the Preact managed mounts and SHALL use shared localized labels.

The trigger model SHALL be manual-first with an automatic fallback: an auto
stage derived from the panel viewport height with hysteresis compacts the
banner at stage 1, additionally compacts the reply zone at stage 2, and
additionally compacts the shell toolbar at stage 3, calibrated to the slimmer
default chrome height so normal-height sidebars remain comfortable while short
viewports preserve usable transcript height. A manual toggle SHALL
pin a per-region override that wins over the auto stage, and toggling back to
the auto-suggested value SHALL clear the override. Collapse state SHALL be
session-scoped and SHALL NOT persist.

The collapsed forms SHALL be:

- `shell toolbar`: secondary action groups hidden; only a slim strip with the expand toggle remains.
- `banner`: only the primary context summary/title line remains; secondary status/metadata strips are hidden, except that warning/danger notices and the new-conversation `+` action stay visible.
- `reply zone`: the textarea compacts to a single line and the footer remains a single compact row holding the icon runtime selectors and the Send/Stop button; secondary hint text is hidden while preserving keyboard usability. The textarea element SHALL be restyled, never replaced, so draft, focus, and caret survive collapse transitions.

#### Scenario: Banner auto-collapses first and recovers with hysteresis

- **WHEN** the panel viewport height drops to or below the banner enter threshold
- **THEN** the banner collapses to its compact primary line while the reply zone and shell toolbar stay expanded
- **AND** the banner remains collapsed until the height climbs past the exit threshold above the enter threshold.

#### Scenario: Deeper stages compact reply zone then toolbar

- **WHEN** the panel viewport height drops to or below the reply zone enter threshold
- **THEN** the reply zone renders its compact single-line form in addition to the collapsed banner
- **AND** when the height drops to or below the toolbar enter threshold the shell toolbar collapses to its slim strip as well.

#### Scenario: Manual override wins over the auto stage

- **GIVEN** the banner is collapsed by the auto stage
- **WHEN** the user clicks the banner toggle
- **THEN** the banner expands and stays expanded across further auto stage changes
- **AND** clicking the toggle again returns the banner to the auto stage because the toggled value matches the auto suggestion.

#### Scenario: Collapse toggles preserve region DOM identity

- **WHEN** any region is collapsed or expanded by manual toggle or auto stage
- **THEN** the managed mounts and subtree nodes of every region, including the transcript, remain the same DOM nodes
- **AND** no region re-render is triggered.

#### Scenario: Composer compaction preserves the reply draft

- **GIVEN** the user has typed a draft into the reply textarea
- **WHEN** the reply zone switches between expanded and compact forms
- **THEN** the same textarea element keeps its value, and focus and caret are not reset by the transition.

## ADDED Requirements

### Requirement: Plan widget compacts to a collapsible summary bar

When an active plan has non-terminal entries, the Plan region SHALL default to a single-row progress bar directly above the composer showing title, `completed/total` count, active step summary (with spinner when running), and an expand/collapse toggle. Activating the toggle SHALL reveal the scrollable step list within `min(22vh, 180px)` using region-local state excluded from panel DTOs and sibling signatures.

#### Scenario: Active plan starts compact and expands on demand

- **GIVEN** an ACP Chat or ACP Skills owner has an active plan with multiple entries
- **WHEN** the plan region renders initially
- **THEN** it shows one compact progress row without consuming a tall block above the composer
- **AND** activating its toggle reveals the scrollable step list within `min(22vh, 180px)`
- **AND** toggling the plan does not rebuild transcript, banner, toolbar, or composer DOM.

### Requirement: Transcript rows provide uncluttered hierarchy, message copy, and scroll-to-bottom navigation

The shared transcript renderer SHALL omit redundant nested rounded-card chrome around rows while preserving `plain` mode (ungrouped single-line tool rows, hidden tool/workspace role headers, expanded thoughts) versus `bubble` mode (folding consecutive 2+ `tool-call` items into collapsible `tool-activity-group`, visible role headers, collapsed thoughts, directional bubbles). User and assistant messages SHALL expose a keyboard-focusable copy button, and scrolling away from the tail SHALL show a scroll-to-bottom control driven by existing stickiness state.

#### Scenario: Plain and Bubble modes preserve functional display differences

- **GIVEN** a transcript contains consecutive tool calls, a workspace activity row, a thought row, and assistant/user messages
- **WHEN** rendered in `plain` mode
- **THEN** each tool call renders as an individual flat one-line row without role-meta headers and thoughts default to expanded
- **AND** when switched to `bubble` mode, consecutive 2+ tool calls fold into one collapsible `tool-activity-group`, role metadata labels appear, and thoughts default to collapsed.

#### Scenario: User copies a transcript message

- **WHEN** the user activates the copy button on a user or assistant transcript message
- **THEN** the message's text content is copied to the clipboard without button or badge labels
- **AND** the button shows localized copied feedback briefly without rebuilding unrelated rows or regions.

#### Scenario: Scroll-to-bottom appears only when scrolled away from tail

- **GIVEN** a transcript with scrollable overflow is following the tail
- **WHEN** the user scrolls upward away from the bottom
- **THEN** the scroll-to-bottom control becomes visible
- **AND** clicking it returns the viewport to the tail and hides the control.

### Requirement: Assistant sidebar UI respects Gecko 115/140 compatibility and Zotero single-threaded performance

All Assistant sidebar pages, chrome components, popovers, transcript enhancements, and styles SHALL work on Zotero 7 (Gecko 115 ESR) and Zotero 9/10 (Gecko 140 ESR), prioritizing functionality and single-threaded responsiveness over decoration. Styles SHALL use `--zs-*` light/dark tokens and SHALL NOT depend on post-Gecko-115 features (`:has()`, Popover API, Anchor Positioning, `@starting-style`, `light-dark()`) or expensive effects (`backdrop-filter`, `transition: all`, layout animations).

#### Scenario: Popovers and controls work on Gecko 115 baseline

- **WHEN** the redesigned Assistant sidebar loads on Zotero 7 (Gecko 115) or Zotero 9/10 (Gecko 140) in either light or dark Zotero theme
- **THEN** all top-chrome popovers, composer pickers, drawers, transcript controls, and keyboard navigation work without missing CSS/DOM APIs
- **AND** colors resolve cleanly through `--zs-*` theme tokens in both light and dark modes.

#### Scenario: Streaming does not stall single-threaded host event loop

- **GIVEN** an active streaming transcript with message copy and scroll-to-bottom support enabled
- **WHEN** rapid streaming deltas arrive
- **THEN** transcript action handling uses container-level delegation without allocating per-chunk listeners
- **AND** non-transcript chrome regions, open/closed popovers, and focused composer textareas remain undisturbed with zero full-panel layout thrash.
