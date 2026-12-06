# Proposal: Redesign Synthesis Core Surfaces

## Why

Once Phase 1 (`redesign-workspace-shell-and-synthesis-chrome`) aligns the unified Workspace shell, Synthesis outer chrome, and Gecko 115 `color-mix()` surface foundation, the four highest-frequency daily surfaces in Synthesis Workbench—**Home**, **Topics (including Topic Graph)**, **Vector Search (Retrieval Explorer)**, and **Concepts**—still carry legacy spacing, nested card borders, uneven toolbar hierarchy, and table squeeze risks on narrower panes.

Redesigning these four surfaces together as Phase 2 delivers the bulk of daily user-facing ergonomics improvements while staying decoupled from the four heavier specialized workbenches (`ReaderRegion`, `GraphRegion`, `RegistryRegion` + `CanonicalRevisionWorkbench`, `TagsRegion`, and `ReviewCenterRegion`), keeping scope, risk, and test feedback tightly bounded.

## What Changes

- **Synthesis Home (`src/synthesis/components/HomeRegion.tsx`, `RetrievalPanel.tsx`)**:
  - Upgrade Library Overview to a crisp 4-cell zero-gap semantic KPI strip (`Registered Papers`, `Synthesis Topics`, `Citation Graph` nodes/edges, `Open Reviews`) with subtle top-accent hover affordances that navigate directly to their owning tabs.
  - Refine the side-by-side Sync and Semantic Retrieval service cards sharing the single always-visible `Preferences` entry—strictly preserving the runtime-privacy boundary (no addresses, paths, model IDs, dimensions, publication IDs, timestamps, raw diagnostics, logs, or expandable detail toggles)—while keeping full functional parity for the 5-strategy WebDAV conflict resolution `<dialog>` (`keep_local`, `save_remote_copy`, `clear_after_manual_edit`, `use_remote`, `mark_needs_attention` + base/local/remote hash & remote path metadata) and all semantic retrieval maintenance actions (`build`, `retry`, `continue`, `cancel`).
  - Refine the Focused Topics grid (bounded to at most 8 topics in existing sort order) with clean low-noise cards showing freshness badge, source-materials status/progress bar (preserving the prohibition against labeling readiness as `coverage`/`completion`), discovery candidate badge, and stable `Update` action button.
- **Topics & Topic Graph (`src/synthesis/components/TopicsRegion.tsx`, `topicsControls.tsx`, `TopicGraphPanel.tsx`)**:
  - Standardize the fixed `.zs-panel-header` with segmented view switcher (`Grid` / `List` / `Graph`), primary `Create Topic` action, secondary deleted-topic cleanup action, and compact filter/sort toolbar (search, sort dropdown, lifecycle/freshness filters).
  - Apply low-noise card and anti-squeeze list-row styling across Grid and List views while strictly preserving `useWindowedRows` / `useWindowedGridRows` virtual window measurement, `planned` / `stale` lifecycle indicators, lifecycle-aware workflow actions, and stable `Update` labels.
  - Refine `TopicGraphPanel` chrome (mode switcher for `hierarchy` / `neighborhood` / `unplaced`, 4 relation-type legend badges, clean right inspector panel, and bounded inline open-only relation review queue) without changing graph projection semantics or dropping terminal-entry filtering.
- **Vector Search / Retrieval Explorer (`src/synthesis/components/RetrievalExplorer.tsx`, `RetrievalMaintenance.tsx`)**:
  - Standardize the fixed `.zs-panel-header` with independent `Preferences` entry and segmented `Semantic Search` / `Indexed Content` mode switcher.
  - Refine the query bar (Papers / Topics search target switch, similarity/scope controls, explicit submit/reset, cursor pagination), indexed-content browse filters (library / source / status) and expandable fragment-slice rows, clear semantic status banners across all existing retrieval error codes, and the collapsible `RetrievalMaintenance` sub-panel.
- **Concepts (`src/synthesis/components/ConceptsRegion.tsx`)**:
  - Standardize the fixed `.zs-panel-header` and toolbar (search, status filter, concept-overlay toggle switch, stale-cache diagnostic banner, and batch selection/delete action bar).
  - Apply anti-squeeze column styling to `.concept-table-wrap` (single primary scroll region) while strictly preserving bounded alias chips (at most 3 visible + `+N` overflow disclosure exposing the full list) and active input/scroll preservation on snapshot refresh.
  - Refine the collapsible bounded inline concept review panel (`max-height: 42%` L4 secondary scroller) while preserving merge-target dropdowns, approve/reject/merge actions, and queue pagination.

### Non-goals

- No breaking changes to `src/shared/synthesisWorkbenchWireContract.ts`, host commands, snapshot schemas, or host-side read/refresh governance.
- No hoisting of business-surface primary actions into `TopbarRegion` (all view-level actions stay in each surface's fixed `.zs-panel-header`).
- No redesign of `ReaderRegion`, `GraphRegion`, `RegistryRegion` (`CanonicalRevisionWorkbench` / `IndexReviewDrawer`), `TagsRegion`, `ReviewCenterRegion`, or offline standalone exports (all scoped to Phase 3: `redesign-synthesis-heavy-surfaces-and-exports`).
- No removal or simplification of existing WebDAV 5-strategy conflict resolution, retrieval error diagnostics, planned-topic lifecycle actions, topic graph modes, or concept batch deletion.

## Capabilities

### New Capabilities

_(None — all requirements refine existing Synthesis Workbench and tab UI capabilities.)_

### Modified Capabilities

- `synthesis-workbench-ui`: Refine Home KPI strip, Sync/Retrieval service cards, Focused Topics grid, Topics/TopicGraph chrome, Retrieval Explorer dual-mode layout, and Concepts anti-squeeze table & inline review panel while preserving runtime-privacy boundaries, L0–L4 scroll ownership, bounded virtualization, bounded alias chips, and open-only review semantics.
- `synthesis-tab-ui`: Refine Topics card/list visual hierarchy and active-control preservation while keeping `Create Topic`, stable `Update` button labels, source-material readiness wording, and snapshot-refresh input/scroll stability intact.

## Impact

- **Components**: `src/synthesis/components/{HomeRegion,RetrievalPanel,TopicsRegion,topicsControls,TopicGraphPanel,RetrievalExplorer,RetrievalMaintenance,ConceptsRegion}.tsx` and `src/synthesis/components/topicsRegionData.ts` (presentation-only adjustments if needed).
- **Styles**: `addon/content/synthesis/styles.css` (Home, Topics, TopicGraph, Retrieval Explorer, Concepts sections) + coordinated UI revision bump in `addon/content/synthesis/index.html`.
- **Localization**: Any additive UI labels (only if required by clarified controls) added atomically to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files.
- **Tests & Docs**: `tests/synthesis/253-synthesis-home-region.test.ts`, `254-synthesis-topics-region.test.ts`, `255-synthesis-concepts-region.test.ts`, `257-synthesis-windowed-rows.test.ts`, `285-synthesis-retrieval-home-region.test.ts`, `287-synthesis-retrieval-explorer.test.ts`, `288-synthesis-retrieval-maintenance.test.ts`, `125-synthesis-tab-ui.test.ts`, plus `docs/synthesis-layer/workbench-ui.md`.
