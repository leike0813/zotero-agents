# Proposal: Redesign Dashboard UI

## Why

The Task Dashboard (`src/dashboard/`, `addon/content/dashboard/styles.css`) currently suffers from high visual noise and crowded layouts across its navigation, business surfaces, and debug diagnostics views:

1. **Sidebar "button wall" & poor scalability**: Every system and backend tab is styled as a bordered, tinted, shadowed button card, and 15+ backends are listed flat without type grouping, search, or rail collapsing.
2. **Nested boxes & flat hierarchy**: Main surfaces stack multiple bordered containers and uniform-weight blue buttons; Workflow Options uses wrapping horizontal pills; Runtime Logs spreads filters across multi-row toolbars and reserves detail space even when idle; Migrations rows and wide diagnostic tables squeeze columns and wrap badges/counts on narrower viewports.
3. **Under-polished debug surfaces**: The three debug-only views (`Synthesis Sidecar`, `SkillRunner Connection Audit`, `ACP Trace & Replay`) lack compact status/KPI hierarchy, event filtering/inspection, and anti-squeeze table ergonomics compared to the redesigned assistant workspace.

Now that the assistant sidebar panels have been modernized (`redesign-assistant-sidebar-panels`) and the Dashboard design prototype (`dashboard-redesign.html`) has been reviewed and approved—including the migration anti-squeeze improvements and all three debug mode views—it is time to apply this unified low-noise desktop console design to the real Dashboard without breaking Zotero host contracts or Firefox/Gecko single-threaded runtime constraints.

## What Changes

- **Lightweight collapsible sidebar navigation (`TabBarRegion`)**: Replace heavy button-wall cards with flat, borderless list items featuring subtle hover fills and a crisp active accent indicator; add page-local sidebar collapse toggle, backend search input, collapsible backend groups by `backendType` (`ACP` / `SkillRunner` / `Generic HTTP`), and a collapsible Debug Diagnostics section when debug tabs are present (with debug tab classification kept in `dashboardPanelModel.ts` to preserve release-elision boundaries).
- **Dashboard Home (`HomeRegion`)**: Upgrade the 5 summary cards to a compact, semantic single-row KPI strip; tighten the workflow quick-launch cards into a high-density grid preserving Run / Docs (README) / Settings actions; add page-local quick search and status filtering over `runningRows` with an anti-squeeze sticky-header table while keeping the README subview and `.zs-back-link` header intact.
- **Split searchable Workflow Options (`WorkflowOptionsRegion`)**: Replace wrapping horizontal workflow pill tabs with a two-column configuration workbench (searchable left workflow list + sticky right header for Provider, Backend Profile, ACP cache status notice, and manual Refresh + cleanly grouped Workflow Parameters and Provider Options cards) that gracefully stacks on narrow containers, while preserving 100% compatibility for `WorkflowSettingsDialogRegion`'s shared `WorkflowFieldRow` / `WorkflowSettingsSection` exports.
- **Hairline-separated Products & Skill Feedback (`ProductsRegion`)**: Apply flat low-noise styling and segmented `Products` / `Skill Feedback` switching without nested heavy borders, while strictly preserving per-product tree collapse/expansion, scroll owner restoration, and single-flight export busy state.
- **Compact Runtime Logs (`RuntimeLogsRegion`)**: Condense time range, level toggles, Backend/Workflow `CustomMultiSelect`, diagnostic mode toggle, context chips, retention budget meter, and copy/clear actions into a tight toolbar; make the detail pane expand on demand so idle states grant full width to the imperative `RuntimeLogsTableIsland` (preserving 300-row cap, DOM row identity, and scroll stability).
- **Unified Backend Runs & Generic Logs (`BackendRegion`)**: Align ACP, SkillRunner, and Generic HTTP headers with clear primary/secondary action hierarchy, flat surfaces, and anti-squeeze task table columns (`white-space: nowrap` on badges, timestamps, and actions with horizontal scroll fallback), preserving `scrollKey` scroll restoration, SkillRunner management host mounting, and Generic HTTP bound logs.
- **Anti-squeeze Migrations (`MigrationsRegion`)**: Preserve the full 4-step guided wizard (`overview`, `problems`, `finalreview`, `results`), collapsible history sidebar, primary diagnostic block, candidate pagination, and affected-references drawer, while applying unified flat chrome, responsive 4-column/2×2 summary strip, and strict anti-squeeze column/row layout (ellipsis truncation for titles/reasons, non-wrapping semantic badges, compact non-wrapping citation verification counts, and aligned action controls with horizontal scroll fallback).
- **Refined Debug Mode surfaces (preserving compile-time release elision)**:
  - **Synthesis Sidecar (`SynthesisSidecarRegion`)**: Compact lifecycle status header, 4-item KPI strip, single-row filter bar, anti-squeeze trace table (preserving `data-trace-id` / `data-trace-signature` DOM identity), and tree-indented Causal Trace panel with expandable per-span `facts` JSON inspection and copy feedback.
  - **SkillRunner Connection Audit (`SkillrunnerAuditRegion`)**: Responsive 2×4 Governor KPI strip, 3-group horizontal distribution bars, local-only event filters (backend / event type / keyword), anti-squeeze 8-column events table, and an on-demand metadata-only JSON event detail drawer.
  - **ACP Trace & Replay (`AcpTraceReplayRegion`)**: Clear two-step visual hierarchy with warning banner, structured telemetry strip, mono binding/path bars with quick copy, collapsible capture limits, accessible 3×3 matrix grid with non-color-only state badges and live elapsed timer, formal summary cards, and collapsible evidence details.
- **Shared theme & Gecko 115/140 single-thread baseline**: Ground all styling in existing `--zs-*` tokens from `addon/content/shared/theme.css` and `addon/content/shared/page-chrome.css` (automatic light/dark Zotero theme sync, no private theme toggle or duplicate palette), enforce Firefox/Gecko 115 ESR (Zotero 7) and 140 ESR (Zotero 9/10) CSS compatibility, and keep all new UI interactions in component/page-local state outside cross-region equality signatures.

### Non-goals

- No breaking changes to `src/shared/dashboardWireContract.ts`, host action names, snapshot schemas, or host-side refresh governance (`src/modules/dashboard/dashboardActions.ts`, `dashboardRuntime.ts`).
- No redesign of separate dialog windows (`BackendManagerRegion`, `WorkflowSettingsDialogRegion`) or Synthesis Workbench (`src/synthesis/`), which will be addressed in a separate change.
- No standalone Dashboard theme toggle button (Zotero host theme via `theme.js` / `theme.css` remains the single source of truth).
- No changes to release-elision semantics or production diagnostic isolation boundaries.

## Capabilities

### New Capabilities

_(None — all requirements belong to existing Dashboard and debug-observability capabilities.)_

### Modified Capabilities

- `task-runtime-ui`: Refine Dashboard sidebar navigation (grouped backends, local search, collapsible rail, collapsible debug group), Dashboard Home compact KPI/quick-launch/filterable running table, split searchable Workflow Options workbench, anti-squeeze Migrations chrome, SkillRunner Connection Audit local filtering/inspection, and cross-surface anti-squeeze + Gecko 115/140 single-thread UI constraints.
- `synthesis-sidecar-debug-observability`: Refine the debug-only Synthesis Sidecar Dashboard layout to present a compact lifecycle header, 4-item KPI strip, single-row filter bar, anti-squeeze trace table, and tree-structured Causal Trace panel with per-span expandable `facts` JSON inspection while preserving compile-time release elision.
- `acp-runtime-replay-profiler`: Refine the two-step `ACP Trace & Replay` Dashboard presentation with structured telemetry, quick-copy path/binding bars, clear action hierarchy, accessible 3×3 matrix slots, formal summary cards, and collapsible limits/evidence while preserving all capture/replay semantics and release elision.

## Impact

- **Frontend components & projection**: `src/dashboard/dashboardPanelModel.ts`, `src/dashboard/dashboardTypes.ts`, `src/dashboard/dashboardApp.ts`, `src/dashboard/dashboardChromeRenderer.ts`, `src/dashboard/dashboardDomUtils.ts`, and `src/dashboard/components/{TabBarRegion,HomeRegion,WorkflowOptionsRegion,ProductsRegion,RuntimeLogsRegion,MigrationsRegion,BackendRegion,SynthesisSidecarRegion,SkillrunnerAuditRegion,AcpTraceReplayRegion}.tsx`.
- **Styles & shared chrome**: `addon/content/dashboard/styles.css` and additive shared tokens/utilities (only if needed) in `addon/content/shared/page-chrome.css` / `addon/content/shared/icons.css`.
- **Localization**: `src/modules/dashboard/dashboardSnapshotLabels.ts` and all 11 locale files under `addon/locale/*/addon.ftl` for new UI labels (sidebar collapse/search/debug header, Home task filter, Workflow search, Audit event filter/detail, quick copy labels).
- **Tests & verification**: Existing Dashboard/UI/Synthesis/SkillRunner/ACP tests under `tests/dashboard/`, `tests/ui/`, `tests/synthesis/`, `tests/skillrunner/`, `tests/acp/`, plus `npm run check:localization-governance`, `tsc --noEmit -p tsconfig.dashboard.json`, `scripts/check-runtime-diagnostics-release-elision.ts`, Gecko 115 static CSS audit, and `docs/components/ui-shell.md` synchronization.
