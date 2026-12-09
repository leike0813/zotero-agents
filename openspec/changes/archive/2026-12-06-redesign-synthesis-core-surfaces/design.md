# Design: Redesign Synthesis Core Surfaces

## Context

See `proposal.md` for motivation and scope. This Phase 2 design builds directly on the Phase 1 visual foundation (`redesign-workspace-shell-and-synthesis-chrome`, which introduces `--syn-*` Gecko 115 `color-mix()` surface tokens, flat atomic controls, and grouped `ShellRegion` chrome) and refactors the four daily high-frequency business surfaces:

1. **Home (`HomeRegion.tsx`, `RetrievalPanel.tsx`)** — 1,054 lines + retrieval service panel.
2. **Topics & Topic Graph (`TopicsRegion.tsx`, `topicsControls.tsx`, `TopicGraphPanel.tsx`)** — 584 + 544 lines, using `useWindowedRows` / `useWindowedGridRows` (`windowedRows.tsx`).
3. **Vector Search / Retrieval Explorer (`RetrievalExplorer.tsx`, `RetrievalMaintenance.tsx`)** — 643 lines + collapsible maintenance panel.
4. **Concepts (`ConceptsRegion.tsx`)** — 994 lines, with bounded alias chips, batch selection/deletion, and a bounded (`max-height: 42%`) inline concept review panel.

All four surfaces are mounted inside `[data-role="synthesis-main"]` via `synthesisWorkbenchChromeRenderer.ts`, consume frozen portable DTOs from `src/shared/synthesisWorkbenchWireContract.ts`, and must strictly preserve L0–L4 scroll ownership, Preact region memoization (`equalBySignature`), active input/scroll preservation across snapshot refreshes, and Gecko 115/140 ESR compatibility.

## Goals / Non-Goals

**Goals:**
- Bring Home, Topics (+ Topic Graph), Retrieval Explorer, and Concepts to full visual and ergonomic parity with the redesigned Dashboard (`redesign-dashboard-ui`) and approved prototype.
- Enforce a uniform fixed `.zs-panel-header` + compact filter/control toolbar + single L3 scroll region anatomy across all four surfaces without hoisting view actions into `TopbarRegion`.
- Preserve 100% of real production business functionality—including WebDAV 5-strategy conflict resolution, retrieval maintenance commands and error diagnostics, planned-topic lifecycle actions, Topic Graph 3 modes + open-only relation review, windowed virtualization, and Concepts batch delete + inline review—while eliminating nested card boxes and column squeeze.

**Non-Goals:**
- Altering `src/shared/synthesisWorkbenchWireContract.ts`, host action payloads, snapshot polling, or sidecar read semantics.
- Redesigning Phase 3 surfaces (`ReaderRegion`, `GraphRegion`, `RegistryRegion`, `TagsRegion`, `ReviewCenterRegion`) or standalone offline export entrypoints.
- Exposing hidden runtime diagnostics, service URLs, model IDs, dimensions, or expandable debug panels on Home.

## Decisions

### 1. Home: Semantic 4-Cell KPI Strip, Strict Runtime-Privacy Service Cards & Focused Topics

**Decision**:
- **Library Overview**: Style the 4 overview metrics (`Registered Papers`, `Synthesis Topics`, `Citation Graph` nodes/edges, `Open Reviews`) as a zero-gap 4-column `.syn-kpi-strip` (collapsing to 2×2 below `@container` narrow breakpoint), with tabular monospace figures, subtle top accent hover affordance, and preserved click-to-tab navigation.
- **Sync & Semantic Retrieval Service Cards**:
  - Keep the shared section header holding the single always-visible `Preferences` button (`.btn` ghost/secondary) aligned right above the 2-column `.home-services-grid` (stacking vertically on narrow widths).
  - Replace heavy bordered nested boxes with clean `--syn-surface` cards, hairline borders, compact status badges (`--zs-badge-*`), determinate/indeterminate progress bars, missing/failed counts, and clear primary/secondary action button hierarchy (`Sync Now`, `Review Conflicts`, `Build` / `Update` / `Retry` / `Continue` / `Cancel`).
  - Preserve the native `<dialog>` for WebDAV conflict resolution in `HomeRegion.tsx` and polish its header, file-row metadata grid (remote path + truncated monospace `base`/`local`/`remote` hashes with title tooltips), and responsive non-wrapping action rows covering all 5 resolution strategies (`keep_local`, `save_remote_copy`, `clear_after_manual_edit`, `use_remote`, `mark_needs_attention`).
  - Strictly audit `HomeRegion` selection props so zero hidden diagnostics, endpoints, model IDs, dimensions, publication IDs, timestamps, or logs ever enter the DOM or equality signature.
- **Focused Topics**: Render up to 8 topics in their preserved sort order inside an auto-fit low-noise card grid with 2-line clamped summary, freshness semantic badge, source-materials progress bar (preserving source-material wording — never `coverage` or `completion`), discovery candidate badge, and stable `Update` button.

**Rationale**: Delivers the clean scannability of the prototype while keeping 100% of `HomeRegion`'s host-backed operational states and privacy invariants intact.

### 2. Topics & Topic Graph: Unified Header, Preserved Windowed Virtualization & Open-Only Relation Queue

**Decision**:
- **Fixed Header & Toolbar**: Place title/count, segmented `Grid` / `List` / `Graph` switcher, secondary deleted-topic cleanup button, and primary `Create Topic` button inside `.zs-panel-header`, followed by a compact single-row filter/sort bar (search input, sort `<select>`, lifecycle/freshness filter pills) fixed above the single L3 scroll region.
- **Windowed Grid & List Safety**:
  - Do NOT alter the measurement wrapper contract expected by `useWindowedRows` / `useWindowedGridRows` (`src/synthesis/components/windowedRows.tsx`). Keep consistent card/row vertical geometry and box-sizing so row height estimation and scroll anchoring stay accurate on large libraries.
  - Apply anti-squeeze tracks to List rows (`minmax(0, 1fr)` for title/summary, `flex: none; white-space: nowrap;` for freshness badge, planned/stale pill, paper count, source-material progress, candidate chip, and lifecycle actions including stable `Update`).
- **Topic Graph Panel (`TopicGraphPanel.tsx`)**:
  - Upgrade toolbar chrome for the 3 existing modes (`hierarchy` / `neighborhood` / `unplaced`), compact 4-type relation legend chips, clean hairline-separated canvas + right inspector pane, and bounded open-only relation review list (retaining strict exclusion of `confirmed`/`rejected`/`approved` terminal items).

**Rationale**: Preserves virtualized scroll stability (`254-synthesis-topics-region.test.ts` and `257-synthesis-windowed-rows.test.ts`) and all planned-topic/graph workflows while unifying visual language.

### 3. Retrieval Explorer: Dual-Mode Low-Noise Search & Browse Workbench

**Decision**:
- Structure `RetrievalExplorer.tsx` with a fixed `.zs-panel-header` containing the surface title, segmented `Semantic Search` / `Indexed Content` switcher, and independent `Preferences` action button.
- **Semantic Search mode**: Compact query row with `Papers` / `Topics` target toggle, search input, explicit submit/clear controls, and similarity/scope controls; clean result cards showing relevance score badge (tabular mono), snippet highlights, metadata tags, and open/navigate actions, plus fixed cursor pagination footer when needed.
- **Indexed Content mode**: Compact filter row (library / source / status), anti-squeeze indexed-items table with expandable fragment-slice child rows rendered inline without introducing nested vertical scrollbars, and clear semantic status banners across all existing error codes.
- **Retrieval Maintenance (`RetrievalMaintenance.tsx`)**: Style as a collapsible low-noise disclosure panel anchored cleanly below or above the browse controls without stealing primary scroll height when collapsed.

**Rationale**: Keeps search, browse, error diagnostics, and maintenance accessible and scannable while preserving every contract in `287-synthesis-retrieval-explorer.test.ts` and `288-synthesis-retrieval-maintenance.test.ts`.

### 4. Concepts: Anti-Squeeze Table, Bounded Alias Chips & L4 Inline Review Panel

**Decision**:
- Structure `ConceptsRegion.tsx` under strict L2/L3/L4 scroll ownership:
  - Fixed L2 header & toolbar: `.zs-panel-header` (title + concept-overlay toggle switch + refresh/review toggle), filter/search bar (search input, status `<select>`, stale-cache banner), and conditional batch-selection bar (selected count + batch delete action).
  - Single L3 primary scroll region: `.concept-table-wrap` (`flex: 1; min-height: 0; overflow: auto;`) with sticky `<thead>`, horizontal `min-width` fallback, non-wrapping status/usage-count/action cells, and strictly preserved bounded alias rendering (at most 3 alias chips + single `+N` overflow chip exposing the complete hidden list).
  - Bounded L4 secondary panel: collapsible inline concept review panel (`max-height: 42%; overflow: auto;`) with clean hairline top border, merge-target `<select>`, approve/reject/merge action buttons, and queue pagination controls.
- Keep search/filter inputs controlled/keyed stably so incoming host snapshots never steal focus or wipe typed text (`Synthesis Workbench refresh preserves active controls`).

**Rationale**: Prevents row clipping and column squeeze while honoring every existing constraint in `255-synthesis-concepts-region.test.ts` and `page-chrome.css`.

### 5. Coordinated Revision & Gecko 115 CSS Discipline

**Decision**:
- Keep all Phase 2 styles grounded in `--syn-*` and `--zs-*` tokens with zero forbidden Gecko 115 CSS features.
- Advance `addon/content/synthesis/index.html` `styles.css?ui=...` and `app.bundle.js?ui=...` atomically when Phase 2 lands.

## Risks / Trade-offs

- **[CSS padding/border changes altering measured row heights in `TopicsRegion`]** → Preserve `windowedRows.tsx` container structure, keep deterministic line clamping (`-webkit-line-clamp`), and run `tests/synthesis/254-synthesis-topics-region.test.ts` and `257-synthesis-windowed-rows.test.ts` on every edit.
- **[Home visual redesign accidentally surfacing a forbidden runtime field or breaking Privacy tests]** → Audit `HomeRegion.tsx` and `RetrievalPanel.tsx` against `253-synthesis-home-region.test.ts` and `285-synthesis-retrieval-home-region.test.ts` to confirm zero raw diagnostics, URLs, model IDs, or expandable details appear.
- **[Concepts inline review panel crowding the primary table on short viewports]** → Keep L4 `max-height: 42%` cap and collapsible toggle so collapsing immediately restores full height to `.concept-table-wrap`.
- **[Snapshot refresh resetting active search/filter focus]** → Never key `<input>` elements on transient snapshot revisions and verify focus/value preservation in `125-synthesis-tab-ui.test.ts` and region tests.

## Migration Plan

1. Implement in TDD slices (assuming Phase 1 foundation is merged): Home + WebDAV dialog + RetrievalPanel → Topics + TopicGraphPanel → RetrievalExplorer + RetrievalMaintenance → Concepts + inline review panel → Coordinated UI revision bump, docs sync (`docs/synthesis-layer/workbench-ui.md`), and verification.
2. Zero data or wire-protocol migration required; rollback is a clean revert of the four surface component groups and their CSS blocks.
3. Verify with `npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, `npm run check:localization-governance`, Gecko 115 static CSS audit, `npm run test:node:synthesis`, `npm run test:node:ui`, and Zotero 7/9/10 UI checks.
