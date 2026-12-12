# Design: Redesign Dashboard UI

## Context

See `proposal.md` for motivation and scope. This design translates the approved Dashboard prototype (`dashboard-redesign.html`) into the production Zotero Agents Dashboard (`src/dashboard/`, `addon/content/dashboard/styles.css`) under four hard platform constraints:

1. **Independent Preact Region Architecture (`src/dashboard/dashboardChromeRenderer.ts`)**: `TabBarRegion` and nine mutually exclusive main regions mount into dedicated `[data-region-mount]` roots under `#app` (`aside.sidebar` and `main.main`). Each region uses `memo` + `equalBySignature` (`src/shared/regionEquality.ts`) so snapshots that update one surface never rebuild sibling chrome.
2. **Frozen Cross-Boundary Wire Contract (`src/shared/dashboardWireContract.ts`)**: Host actions, snapshot schemas, and host-side refresh governance (`src/modules/dashboard/dashboardSnapshot.ts`, `dashboardActions.ts`) are authoritative and must not break.
3. **Shared Theme & Scroll Ownership (`addon/content/shared/theme.css`, `page-chrome.css`)**: Dashboard and Synthesis share `--zs-*` design tokens and the L0–L4 scroll ownership model (`html`/`body`/`.main` never scroll; every panel owns one primary `.zs-scroll-region` or dedicated table scroller; secondary views put `.zs-back-link` first in the fixed header).
4. **Firefox / Gecko 115 ESR (Zotero 7) & 140 ESR (Zotero 9/10) Single-Threaded Host + Release Elision**: Dashboard runs inside Zotero's single-threaded Gecko event loop and ships three debug-only surfaces governed by `scripts/runtime-diagnostics-production-manifest.ts` and `scripts/check-runtime-diagnostics-release-elision.ts`.

## Goals / Non-Goals

**Goals:**
- Deliver a cohesive, low-noise desktop console visual language across all 10 Dashboard surfaces (TabBar, Home, Workflow Options, Products, Runtime Logs, Migrations, Backend Runs, Synthesis Sidecar, SkillRunner Audit, ACP Trace & Replay) grounded strictly in `--zs-*` light/dark tokens.
- Eliminate column squeeze, vertical text stacking, and button wrapping across all data tables and Migrations rows on narrow viewports without violating the single-scrollbar ownership model.
- Keep all new UI interactions (sidebar collapse, backend search/group collapse, Home task filters, Workflow search, Runtime Logs/Audit on-demand detail panes, Sidecar span facts toggles) strictly local, zero-wire, and invisible to unrelated region equality signatures.
- Preserve every existing test-locked behavior: DOM row identity in imperative islands, `WorkflowFieldRow` / `WorkflowSettingsSection` compatibility with `WorkflowSettingsDialogRegion`, localization governance across 11 locales, and zero-byte release elision for debug-exclusive modules.

**Non-Goals:**
- Changing `src/shared/dashboardWireContract.ts` action names, snapshot payloads, or host polling/refresh governance.
- Adding a Dashboard-private color palette or manual light/dark toggle button (Zotero host theme via `theme.js` / `theme.css` remains SSOT).
- Redesigning `BackendManagerRegion`, `WorkflowSettingsDialogRegion`, or `src/synthesis/` Workbench surfaces.
- Replacing native `<select>` with `CustomSelect` where `docs/components/ui-render-caveats.md` explicitly designates main-window tabs to use native controls (keep `CustomSelect` / `CustomMultiSelect` only where already required by workflow form parity or multi-select filtering).

## Decisions

### 1. Zero-Wire-Break & Region-Local UI State Isolation

**Decision**: All newly introduced presentation states live strictly inside their owning region component (`useState` / `useRef`) or as a root CSS class on `.dashboard-root` (`.is-sidebar-collapsed`). None of them enter `DashboardSnapshot`, `DashboardUiState` cross-region signatures, or host actions.

- `TabBarRegion`: owns `sidebarCollapsed`, `backendQuery`, `collapsedBackendGroups`, `debugGroupOpen`. Because `TabBarRegion` memoizes only on `(selection, onSelectTab)`, background task/log updates whose `tabs` signature is unchanged skip re-rendering `TabBarRegion` completely, preserving typed search text and group collapse state.
- `HomeRegion`: owns `taskQuery` and `statusFilter` (`"" | "running" | "succeeded" | "failed" | "canceled"` or active-state filter over `runningRows`). KPI summary values always reflect authoritative host `selection.cards`; clicking a KPI or typing a search query filters only the visible running-task rows locally.
- `WorkflowOptionsRegion`: owns `workflowQuery` to filter the left workflow rail locally without disturbing `draftRef` or emitting host actions.
- `SkillrunnerAuditRegion`: owns `backendFilter`, `typeFilter`, `keyword`, and `selectedEventId` for local filtering and on-demand metadata inspection.
- `SynthesisSidecarRegion`: keeps trace filter/outcome/operation/selection in `DashboardUiState.synthesisSidecar` (existing controller contract), while per-span `facts` expansion state lives locally inside `SynthesisSidecarTraceDetail` (`<details>` or local `Set<string>` keyed by `spanId`).

**Rationale**: Preserves `equalBySignature` reference short-circuiting and prevents background snapshot churn or local clicks from triggering unnecessary full-panel projections or host IPC round-trips.

**Alternatives considered**: Putting sidebar collapse or Home/Audit filters into host `DashboardState` via new wire actions → rejected because it adds cross-boundary IPC latency, breaks wire contract stability, and risks unnecessary snapshot rebroadcasts.

### 2. Shared Theme Token Governance, Gecko 115 `color-mix()` Surface Layering & Minimal Read-Only Snapshot Display Fields

**Decision**:
- All visual styling in `addon/content/dashboard/styles.css` remains grounded in shared `--zs-*` tokens from `theme.css` and `page-chrome.css` (`--zs-bg`, `--zs-text`, `--zs-text-soft`, `--zs-muted`, `--zs-accent`, `--zs-success`, `--zs-warning`, `--zs-danger`) with zero private hardcoded palette or standalone theme toggle.
- Because Zotero host themes define `--material-background` uniformly across `--zs-bg`, `--zs-panel`, `--zs-panel-alt`, and `--zs-panel-raised`, `addon/content/dashboard/styles.css` derives a 5-tier elevation hierarchy (`--dash-canvas`, `--dash-sidebar`, `--dash-surface`, `--dash-surface-elev`, `--dash-surface-code`) and hairline borders (`--dash-border`, `--dash-border-soft`) via Gecko 115+ `color-mix(in srgb, ...)` in both light and dark modes (`@media (prefers-color-scheme: dark)` and `:root[data-zs-theme="dark"]`).
- `.main` uses full-bleed `padding: 0` layout with sticky `.dash-view-header` bars and shared prototype primitives (`.dash-kpi-strip`, `.dash-seg-control`, `.dash-filter-pill`, `.dash-switch`, `.dash-dropdown-menu`, `.mig-table`, `.span-tree-list`, `.debug-step-card`).
- To faithfully populate sidebar health dots, active run badges, workflow descriptions, and backend header endpoints without touching any host write action protocol, read-only optional display fields are added to `DashboardTabDescriptor` (`displayName`, `health`, `activeCount`, `badgeCount`, `badgeTone`), `DashboardHomeWorkflowEntry` (`description`), and `DashboardBackendView` (`backendEndpoint`, `backendHealth`, `activeCount`).

**Rationale**: Fixes Zotero host surface-color flattening while preserving automatic light/dark host sync, strict zero-write-break wire compatibility, and full visual fidelity to `dashboard-redesign.html`.

### 3. Sidebar Navigation Architecture & Release-Elision-Safe Debug Grouping

**Decision**:
- In `src/dashboard/dashboardPanelModel.ts` (already allowlisted under `runtimeDiagnosticsStaticAllowances.dashboardRoutesAndTemplates` in `scripts/runtime-diagnostics-production-manifest.ts`), extend `DashboardTabView` with two pure presentation fields: `section: "system" | "debug" | "backend"` and `backendType: string` (derived from `tab.backendType`, which already exists on `DashboardTabDescriptor`), while preserving `group: "system" | "backend"` unchanged.
- `TabBarRegion.tsx` remains 100% free of debug route string literals: it renders `[data-tab-group="system"]`, `.tab-divider`, `[data-tab-group="backend"]` (grouped by normalized `backendType`: ACP / SkillRunner / Generic HTTP, plus an inline search input when backend count > 0), and conditionally renders a collapsible `[data-tab-group="debug"]` only when `selection.tabs.some(t => t.section === "debug")`.
- Navigation rows drop the heavy blue card background/border/shadow in favor of flat borderless list rows (`.tab-btn`) with subtle `--zs-surface-hover` hover state and a crisp left accent indicator + `--zs-surface-selected` fill on `.active`.
- Sidebar collapse toggles a single CSS class (`is-sidebar-collapsed`) on `#app.dashboard-root` via a lightweight callback from `TabBarRegion` (outside Preact selection signatures), shrinking the sidebar column from `252px` to `56px` with tooltip `title` preserved on every icon button.

**Rationale**: Eliminates the sidebar button wall, scales cleanly to 15+ backends, keeps debug tabs visibly separated without leaking debug markers into `TabBarRegion.tsx`, and stays compatible with release-elision audits.

**Alternatives considered**: Checking `"synthesis-sidecar"` / `"acp-trace-replay"` inside `TabBarRegion.tsx` → rejected because `TabBarRegion.tsx` is not in the static allowlist and should stay domain-agnostic.

### 4. Scroll Ownership & Anti-Squeeze Table Architecture

**Decision**:
- Strictly uphold L0–L4 scroll ownership (`html`/`body`/`.main` have `overflow: hidden`; every panel uses `.zs-fill-col` with fixed headers/toolbars/pagination and exactly one vertical scroll region).
- **Horizontal-only anti-squeeze inside vertical scroll regions**: For tables sitting inside `.zs-scroll-region` (Home running tasks, Generic HTTP bound logs, Migrations candidate/review lists), apply `overflow-x: auto; overflow-y: visible; max-height: none;` on `.table-wrap` instead of `overflow: visible`, paired with table `min-width` (e.g., `680px`–`860px`) and column-level anti-squeeze rules:
  - Title/description/reason cells: `min-width: 0`, single-line ellipsis truncation (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`) with full text via `title` or existing `ExpandableText`.
  - Status badges, citation counts, timestamps, durations, and row actions: `white-space: nowrap; flex: none;` with tabular monospace digits (`font-variant-numeric: tabular-nums`) so numbers never wrap mid-token or jitter.
- **Standalone scrolling tables** (Runtime Logs, SkillRunner/ACP backend runs, Synthesis Sidecar traces, SkillRunner Audit events) keep `flex: 1; min-height: 0; overflow: auto;` with sticky `<thead>` and explicit horizontal `min-width` so both axes scroll cleanly inside the single table viewport.
- **Migrations Region (`MigrationsRegion.tsx`)**: Preserve the complete real 4-step wizard (`overview`, `problems`, `finalreview`, `results`), collapsible history sidebar, primary diagnostic block, candidate pagination, and `#migration-detail-drawer` (including lazy affected-references pagination). Upgrade its CSS & markup structure so:
  - Summary badges/KPI strip uses a responsive grid (`repeat(4, minmax(0, 1fr))`, collapsing to 2×2 on narrow containers via `@container main-view`).
  - Candidate rows (`problems` / `results`) and final-review rows (`finalreview`) enforce explicit anti-squeeze flex/grid tracks (`minmax(0, 1fr)` for titles/reasons, `flex: none; white-space: nowrap;` for checkboxes, status badges, verified/unresolved/recovered/dropped counts, disposition tags, and action controls) with clean horizontal scroll fallback when the container is narrower than minimum readable track width.
  - Primary diagnostic and batch policy bars lock action buttons with `flex: none` and stack gracefully below `720px`.

**Rationale**: Solves the exact migration squeeze defects observed during prototype review while respecting real host-backed Migrations semantics and passing `253-dashboard-panel-scroll-ownership.test.ts` and `264-literature-migration-region.test.ts`.

### 5. Split Searchable Workflow Options Without Breaking Dialog Sharing

**Decision**:
- Keep `WorkflowFieldRow`, `WorkflowSettingsSection`, `CustomSelectIsland`, and all exported pure helpers in `WorkflowOptionsRegion.tsx` backwards-compatible so `WorkflowSettingsDialogRegion.tsx` and its tests (`250-dashboard-workflow-settings-dialog.test.ts`) require zero behavioral changes.
- Upgrade `WorkflowOptionsRegion`'s page layout from wrapping top `.workflow-subtabs` pills to a two-column split workbench (`.workflow-options-split`):
  - Left column (`220px` fixed width on wide viewports, collapsing to a compact top picker/list below `@container main-view (max-width: 780px)`): local search input + scrollable list of `.workflow-subtab-btn` items (retaining the `.workflow-subtab-btn` and `.active` classes so existing tests and selectors remain clean and consistent).
  - Right column (`.zs-fill-col`): fixed sticky configuration banner (Workflow/Provider meta, Backend Profile selector, ACP cache notice, and manual Refresh button with proper `.btn` styling and `aria-busy`) above a single `.zs-scroll-region` containing the two grouped `.workflow-settings-card` sections (Workflow Parameters & Provider Runtime Options).

**Rationale**: Eliminates wrapping pill clutter when many workflows are registered while preserving the shared form engine SSOT.

### 6. On-Demand Detail Panes & Preserved Imperative Islands (`RuntimeLogsRegion`, `SynthesisSidecarRegion`)

**Decision**:
- **`RuntimeLogsRegion`**:
  - Tighten `.logs-toolbar` into a compact structured bar (Row 1: time range, level pill toggles, Backend/Workflow `CustomMultiSelect`, diagnostic mode toggle; Row 2 when active or right-aligned: context scope chips + budget meter + copy/export/clear button group).
  - Keep `RuntimeLogsTableIsland` intact (300-row cap, row-keyed DOM preservation, scrollTop preservation). Style `.logs-detail-pane` so when `.visible` is absent it collapses cleanly (`display: none` instead of occupying an empty right split column), giving 100% width to the log table until a row is clicked.
- **`SynthesisSidecarRegion`**:
  - Preserve the exact inline compile-time elision gate `(typeof __debug_mode__ === "undefined" || __debug_mode__ === true) && (typeof __synthesis_sidecar_diagnostics_enabled__ === "undefined" || __synthesis_sidecar_diagnostics_enabled__ === true)` in both `dashboardChromeRenderer.ts` and `dashboardPanelModel.ts`.
  - Render a compact lifecycle status bar (displaying `lifecycle` badge + `serviceVersion` / `bundleId` / `healthObservedAt` when present, plus alert emphasis when `lifecycle !== "ready"`), 4-item KPI strip, single-row filter bar, and anti-squeeze `SynthesisSidecarTraceTableIsland` (preserving `data-trace-id`, `data-trace-signature`, scroll preservation, and `reconcileSynthesisSidecarTraceRows`).
  - Upgrade `SynthesisSidecarTraceDetail` to present tree-indented spans with a collapsible `<details>` (or compact toggle) for non-empty `factsText` rendered as pretty-printed JSON so long facts never blow out horizontal table width, while retaining the `data-span-id` attribute and copy-with-feedback button.

**Rationale**: Keeps high-frequency DOM mutation paths bounded, avoids layout jumps, and maintains 100% release-elision compliance.

### 7. SkillRunner Audit & ACP Trace & Replay Upgrades

**Decision**:
- **`SkillrunnerAuditRegion`**:
  - Keep `onCopyJson` toolbar button (styled with `.btn`) copying the full redacted audit snapshot.
  - Style `.audit-metrics` as a responsive 4-column / 2×4 KPI grid (collapsing to 2-column on narrow viewports) and `.audit-grid` as a 3-column distribution bar panel.
  - Add component-local filter controls above the events table (backend `<select>`, event type `<select>`, keyword `<input type="search">`, and Reset button when filtered) filtering `selection.eventsRows` in O(n) memory without host round-trips.
  - Make each row in `.audit-events-table` (`min-width: 860px`) clickable to open an on-demand metadata-only JSON inspector pane showing the selected event's redacted fields (`id`, `timestampText`, `typeText`, `backendId`, `lane`, `requestId`, `operation`, `durationText`, `reason`) with a local copy button and close button.
- **`AcpTraceReplayRegion`**:
  - Refine Step 1 (`AcpTraceRecorderSection`) with structured telemetry chips (derived from existing recorder view fields — keeping `lifecycleText` or structured chips in `selection`), monospace binding/saved-path bars with one-click copy buttons (via `copyTextToClipboard` + toast), collapsible `<details>` advanced limits, and crisp `.btn.primary` / `.btn.danger` / `.btn` hierarchy.
  - Refine Step 2 (`AcpReplayProfilerSection`) with aligned input grid, clear inline validation feedback, responsive 3-column `closed / open-inactive / target-active` matrix grid (collapsing to 1-column on narrow widths) with non-color-only status indicators and existing `SlotElapsedTimer`, formal summary cards, and collapsible evidence `<details>`.

### 8. Firefox / Gecko 115 ESR & 140 ESR Compatibility & Zotero Single-Thread Discipline

**Decision**:
- **Forbidden CSS features** (enforced by static CSS audit during verification): `:has()`, `backdrop-filter`, `-webkit-backdrop-filter`, HTML Popover API (`[popover]`, `:popover-open`), CSS Anchor Positioning (`anchor-name`, `position-anchor`, `anchor()`), `@starting-style`, `light-dark()`, `transition: all`, and layout-property animations (`width`, `height`, `top`, `left`, `margin`, `padding`).
- **Allowed modern CSS verified on Gecko 115 ESR**: CSS Grid, Flexbox, CSS Custom Properties (`var(--zs-*)`), `@container` inline-size queries (supported since Firefox 110 and already used in `styles.css` line 204), `color-mix()` (supported since Firefox 113, used sparingly or avoided in favor of `--zs-*` tokens), `font-variant-numeric: tabular-nums`, `prefers-reduced-motion: reduce`.
- **Single-thread performance discipline**:
  - Zero new polling timers or `ResizeObserver` loops.
  - Local search/filter operations run only on bounded datasets (backends, workflows, Home running rows, bounded audit events) with simple substring matching; Sidecar trace search keeps its existing 150 ms debounce.
  - All copy feedback timers clear cleanly on unmount.
  - All new localized strings resolve via `labelText()` from `dashboardSnapshotLabels.ts` + all 11 `addon/locale/*/addon.ftl` files (zero hardcoded copy in TSX).

## Risks / Trade-offs

- **[Existing unit tests asserting specific DOM wrappers or selectors]** → Preserve core structural anchors (`[data-role="dashboard-tabbar"]`, `[data-tab-group="system"]`, `[data-tab-group="backend"]`, `.tab-divider`, `.tab-btn`, `.zs-scroll-region`, `.workflow-bubble`, `.cards .card`, `.workflow-subtab-btn`, `.logs-split-view`, `.audit-metrics .audit-metric`, `tr[data-trace-id]`, `data-span-id`, `data-wizard-step`, `#migration-detail-drawer`). Update only assertions intentionally superseded by the spec deltas (e.g., debug group separation in TabBar, on-demand detail visibility) alongside new regression tests.
- **[Adding a debug tab group could accidentally leak debug markers into production bundle]** → Keep debug tab key classification exclusively inside `src/dashboard/dashboardPanelModel.ts` (already in the static allowance manifest) or derive from existing compile-time guarded projection; verify with `npm run check:runtime-diagnostics-release-elision`.
- **[Horizontal `overflow-x: auto` inside `.zs-scroll-region` could break sticky `<thead>` in Gecko]** → Keep `position: sticky` only on tables that are direct vertical scrollers (`.logs-table-wrap`, `.backend-task-table-wrap`, `.synthesis-sidecar-events`, `.audit-events-table`), or verify in Gecko that when horizontal overflow is needed inside `.zs-scroll-region` (`HomeRegion`, `MigrationsRegion`), sticky headers remain aligned or are placed cleanly above the horizontal scroll container so no nested vertical scrollbar is created.
- **[Shared `WorkflowOptionsRegion` refactor affecting `WorkflowSettingsDialogRegion`]** → Keep `WorkflowFieldRow`, `WorkflowSettingsSection`, and `CustomSelectIsland` DOM contracts untouched and run `tests/dashboard/250-dashboard-workflow-settings-dialog.test.ts` and `tests/ui/50-workflow-settings-dialog-model.test.ts` on every edit.
- **[Localization governance failure if any new label misses a locale]** → Add all new FTL keys atomically to `dashboardSnapshotLabels.ts` and all 11 `addon/locale/*/addon.ftl` files, verified by `npm run check:localization-governance`.

## Migration Plan

1. Implement incrementally in TDD slices: Localization & shared styles → TabBar & Home → Workflow Options & Products → Runtime Logs & Backend → Migrations anti-squeeze → 3 Debug Mode surfaces → Documentation & full verification.
2. No data migration, preference migration, or wire protocol migration is required; rollback is a clean revert of frontend files under `src/dashboard/`, `addon/content/dashboard/styles.css`, `src/modules/dashboard/dashboardSnapshotLabels.ts`, and `addon/locale/*/addon.ftl`.
3. Before merging, validate with `npm run check:localization-governance`, `npx tsc --noEmit -p tsconfig.dashboard.json`, `npx tsc --noEmit`, `npm run check:runtime-diagnostics-release-elision`, Gecko 115 static CSS audit, Node test domains (`dashboard`, `ui`, `synthesis`, `skillrunner`, `acp`, `ui:harness`), and manual/real-host Zotero 7/9/10 verification.
