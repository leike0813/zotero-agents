# Design: Redesign Synthesis Heavy Surfaces and Offline Exports

## Context

See `proposal.md` for motivation and scope. This Phase 3 design completes the Synthesis Workbench visual modernization on top of Phase 1 (`redesign-workspace-shell-and-synthesis-chrome`) and Phase 2 (`redesign-synthesis-core-surfaces`) by addressing the five highest-complexity surfaces and both standalone offline HTML exports:

1. **Reader (`src/synthesis/components/reader/*`, `addon/content/shared/topicTimeline.css`)**: `ReaderRegion` (378 lines), `sections.tsx` (1,584 lines), `ArtifactReader`, `EvidenceDrawer`, `DigestModal`, `TimelineIsland`, `markdownIsland.ts`, `conceptOverlay.ts`.
2. **Citation Graph (`src/synthesis/components/graph/*`)**: `GraphRegion` (1,328 lines), `sigmaIsland.ts`, `graphModel.ts` — persistent Sigma.js + Graphology WebGL container kept alive across tab switches via `inert` + `visibility: hidden` (`setPersistentSurfaceActive`), with Windows D3D11 lifetime protection on the host.
3. **Index / Registry (`src/synthesis/components/registry/*`)**: `RegistryRegion` (617 lines), `RegistryTables`, `controls`, `CanonicalRevisionWorkbench` (1,701 lines), `IndexReviewDrawer` (658 lines) — cold-open 25-source scanning, 100-row paging, 4-query / 8 MiB session LRU, and measured virtualized parent + expanded-reference rows (`windowedRows.tsx`).
4. **Tags (`src/synthesis/components/TagsRegion.tsx`, 2,264 lines)**: Dual-subview (`Controlled Vocabulary` / `Staged Inbox`), compact/comfortable density toggle, measured windowed rows, inline editing + validation warnings, bulk staging commands, vocabulary maintenance, and bounded (`max-height: 45%`) conflict-preview import panel.
5. **Review Center (`src/synthesis/components/reviewCenter/*`)**: `ReviewCenterRegion` (1,880 lines) + `ReviewTargetPicker` — 3 review domains, queued batch decision state machine (`Queue -> Apply Pending / Clear Pending`), 6 reference decision actions, anchored manual target picker overlay, cluster merge evidence cards, and open-only / accepted / all terminal filters.
6. **Offline Standalone Exports (`src/synthesis/standaloneTopicApp.ts`, `src/synthesis/standaloneGraphApp.ts`)**: Separate entry bundles that must never import the hosted renderer or depend on hosted shell/chrome mounts.

Because these surfaces carry deep state machines, imperative islands, and strict performance/lifecycle contracts, Phase 3 follows a **strict preserve-behavior / restyle-and-de-clutter architecture**: zero state-machine rewrites, zero wire-contract changes, and targeted structural markup refinement only where needed for fixed headers, anti-squeeze columns, or hairline layout separation.

## Goals / Non-Goals

**Goals:**
- Unify Reader, Citation Graph, Index/Registry (including `CanonicalRevisionWorkbench` and `IndexReviewDrawer`), Tags, Review Center, and both standalone offline exports with the Phase 1/2 low-noise desktop console visual system (`--syn-*` / `--zs-*`).
- Eliminate visual noise, column squeeze, and cramped controls across dense governance tables, drawers, dialogs, and overlays while keeping 100% of existing workflows, imperative islands, virtualized scroll measurement, and offline export independence intact.

**Non-Goals:**
- Rewriting state machines in `CanonicalRevisionWorkbench`, `TagsRegion`, `ReviewCenterRegion`, `GraphRegion`, or `ReaderRegion`.
- Replacing Review Center's queued batch decision workflow with immediate single-click apply.
- Modifying Index LRU/scanning/pagination host semantics, Sigma projection topology rules, or Windows D3D11 host protection.
- Changing `src/shared/synthesisWorkbenchWireContract.ts` or merging hosted and standalone export bundles.

## Decisions

### 1. Topic Detail & Artifact Reader: Research Workbench Hierarchy & Imperative Island Safety

**Decision**:
- Keep the exact Reader research workbench geometry governed by `synthesis-tab-ui` and `topic-synthesis-detail-ui`: fixed `.zs-panel-header` with `.zs-back-link` strictly first (retaining originating-tab sidebar highlight), left vertical section navigation rail (`overview`, `taxonomy`, `claims`, `compare` / improvement dimensions, `future_directions`, `coverage`, `references`, `discovery`, `report`, and `citation_graph` in standalone topic export), primary reading surface, full-height horizontally resizable `EvidenceDrawer`, and bottom horizontal `TimelineIsland`.
- **Imperative Markdown/KaTeX & Report Ownership**: Do NOT alter the stable frame / outline slot / scroll-body slot ownership verified by `Topic Report SHALL preserve its first rendered content` and `260-synthesis-reader-region.test.ts`. Apply clean typographic rhythm (line-height `1.65`, comfortable measure, hairline section dividers, crisp `KaTeX` math and table borders, low-noise outline rail active indicator) strictly through CSS and stable slot styling.
- **Timeline, Concept Overlay & Digest Modal**:
  - Keep `TimelineIsland` high-contrast pin fills, darker selected pin + outer ring, baseline tip alignment, and time coordinates below the baseline (updating `addon/content/shared/topicTimeline.css` only with shared token polish).
  - Refine `conceptOverlay.ts` hover cards and `DigestModal.tsx` (preserving representative image rendering above Markdown body, provenance metadata, stale-source banner, unavailable state, and Open Zotero Item action).

**Rationale**: Elevates long-form academic reading ergonomics without risking regressions in first-open report identity, timeline geometry, or representative image rendering.

### 2. Citation Graph: Persistent WebGL Surface Safety & Low-Noise Explorer Chrome

**Decision**:
- Never change `[data-role="synthesis-main"]`'s persistent Graph mount structure or `setPersistentSurfaceActive` (`inert` + `visibility: hidden`) behavior in `synthesisWorkbenchChromeRenderer.ts` or `sigmaIsland.ts`.
- Refine `GraphRegion.tsx` surrounding chrome only:
  - Compact top control bar: explicit search input + `Search` submit + `Clear` reset, clean filter pills, and unambiguous separation between data cache actions (`Rebuild Cache` / `Incremental Refresh`) and layout controls (layout preset `<select>` + `Recompute Layout`), plus non-blocking continuation-page loading indicator.
  - Floating canvas overlay controls (zoom in/out/fit + compact combined size/halo/direction legend) rendered in `--syn-surface-elev` with hairline borders and zero `backdrop-filter` (Gecko 115 safe).
  - Right inspector drawer with hairline left divider, clean node/edge metadata grid, hidden-target citation evidence lists, neighborhood expansion trigger, and Open Zotero Item action.
- Preserve Sigma renderer disposal on document close (`256-synthesis-graph-region.test.ts` and Windows D3D11 host invariants).

**Rationale**: Achieves clean, uncluttered graph exploration while guaranteeing zero WebGL context resets or camera jumps.

### 3. Index / Registry, Canonical Revision Workbench & Index Review Drawer: Preserved Virtualization & Anti-Squeeze Tables

**Decision**:
- **`RegistryRegion` & `RegistryTables`**:
  - Keep the fixed `.zs-panel-header`, segmented `all` / `library` / `referenced` scope tabs, coverage and 6-state binding filter bar, sidecar cache status pill + explicit Refresh / Advanced Matching controls, and the fixed bottom icon pagination bar (first/prev/next/last + numeric page jump, disabled appropriately when total count is unknown).
  - Style the virtualized parent + expanded-reference rows (`windowedRows.tsx`) with crisp hairline separators, subtle expanded-child indentation stripe, non-wrapping 4-artifact availability icons, shared 5-star rating cells (preserving outline geometry and empty cell alignment on expanded reference child rows), and horizontal scroll fallback so visible-row anchor stability is never disturbed during paging, lazy detail loads, or collapse.
- **`CanonicalRevisionWorkbench` & `IndexReviewDrawer`**:
  - Apply unified flat toolbar styling to the alphabetical jump bar, search/filter controls, multi-select merge picker bar, and pending mutation queue banner without modifying row measurement hooks or pending-queue mutation logic.
  - Restyle the side-by-side edit/compare drawer and `IndexReviewDrawer` with clean hairline borders, readable field diff rows, and clear primary/secondary/danger button hierarchy.

**Rationale**: Keeps Index's complex 25-source scanning, 8 MiB session LRU, measured virtual rows, and 1,701-line canonical workbench rock-solid while resolving visual clutter and narrow-width squeeze.

### 4. Tags & Review Center: Governance Ergonomics Without Weakening Batch Workflows

**Decision**:
- **`TagsRegion`**:
  - Unify `.zs-panel-header` with segmented `Controlled Vocabulary` / `Staged Inbox` switcher, compact/comfortable density toggle, and vocabulary validate/export/bootstrapper actions.
  - Style `.tags-table-wrap` (single L3 primary scroll region with measured windowed rows) with sticky `<thead>`, clean inline-edit inputs and semantic validation-warning chips, expandable metadata rows, and a crisp contextual toolbar for Staged Inbox bulk promote/discard/clear actions.
  - Keep the conflict-preview import panel as a bounded L4 secondary area (`max-height: 45%`) with readable conflict tables and merge-strategy selectors.
- **`ReviewCenterRegion` & `ReviewTargetPicker`**:
  - Unify `.zs-panel-header` with segmented `Reference Match` / `Concepts` / `Topic Graph` domain tabs and `open` / `accepted` / `all` filter pills.
  - Elevate the **pending batch queue bar** (`N pending` + primary `Apply Pending` + ghost `Clear Pending`) into a crisp sticky summary strip so the queued workflow is unmistakably clear and never confused with immediate mutation.
  - Apply anti-squeeze row layout to all three review tables/cards, keeping all 6 reference decision buttons (including `reverse_accept` and `manual_target`) and cluster canonical merge evidence cards readable and non-wrapping.
  - Restyle the anchored `ReviewTargetPicker` overlay using `--syn-surface-elev`, hairline border, crisp search input, and keyboard-accessible focus states without introducing Gecko-forbidden CSS Anchor Positioning (`anchor()`) or `[popover]`.

**Rationale**: Preserves every power-user governance workflow verbatim while dramatically improving clarity and scan speed.

### 5. Standalone Offline Exports Parity (`standaloneTopicApp`, `standaloneGraphApp`)

**Decision**:
- Keep `standaloneTopicApp.ts` and `standaloneGraphApp.ts` strictly separate from hosted shell/chrome bundles.
- Verify that every `--syn-*` and `--zs-*` token used by `ReaderRegion`, `GraphRegion`, `TimelineIsland`, `EvidenceDrawer`, and `DigestModal` resolves cleanly in both standalone HTML templates across light and dark `prefers-color-scheme` / `data-zs-theme` states, with full-viewport layout and zero reliance on `[data-role="synthesis-shell"]` or `[data-role="synthesis-chrome"]`.
- Keep source and built-in graph templates synchronized and advance hosted `addon/content/synthesis/index.html` UI revision (`styles.css?ui=...` + `app.bundle.js?ui=...`) atomically.

## Risks / Trade-offs

- **[CSS tweaks altering measured row heights in `RegistryTables`, `CanonicalRevisionWorkbench`, or `TagsRegion`]** → Preserve `windowedRows.tsx` wrapper structure, avoid variable-height transitions on virtualized rows, and run `257-synthesis-windowed-rows.test.ts`, `258-synthesis-tags-region.test.ts`, and `153-synthesis-index-harness.test.ts` after each surface slice.
- **[Graph styling or container class change triggering unintended Sigma resize/remount]** → Keep `[data-role="synthesis-main"]` persistent mount selectors and `sigmaIsland.ts` lifecycle untouched; verify `256-synthesis-graph-region.test.ts` and `275-synthesis-citation-graph-crash-journal.test.ts`.
- **[Reader markup edit breaking first-open Topic Report DOM identity]** → Keep report frame, outline slot, and scroll-body slot hierarchy identical in `ReaderRegion` / `sections.tsx`; verify `260-synthesis-reader-region.test.ts`, `286-synthesis-reader-similarity.test.ts`, and `287-synthesis-readonly-topic.test.ts`.
- **[Offline standalone exports missing CSS rules scoped too narrowly to hosted classes]** → Audit all new Phase 3 selectors so shared Reader/Graph rules do not require `.synthesis-root` hosted-only ancestors; verify both standalone export harnesses and UI regression suites.
- **[ReviewTargetPicker overlay positioning or z-index regressions]** → Retain existing JS anchor coordinate calculation (never use Gecko-unsupported CSS `anchor()`) and verify `259-synthesis-review-center-region.test.ts`.

## Migration Plan

1. Implement in isolated TDD slices (assuming Phase 1 & Phase 2 are merged): Reader + Timeline + DigestModal → Citation Graph chrome & inspector → Index/Registry + CanonicalRevisionWorkbench + IndexReviewDrawer → Tags workbench → Review Center + ReviewTargetPicker → Standalone Topic & Graph offline export parity → Coordinated UI revision bump, docs sync (`docs/synthesis-layer/workbench-ui.md`), and full verification.
2. Zero data, preference, or wire-protocol migration required; rollback is a clean revert of Phase 3 frontend files and CSS blocks.
3. Verify with `npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, `npm run check:localization-governance`, Gecko 115 static CSS audit, `npm run test:node:synthesis`, `npm run test:node:ui`, `npm run test:node:ui:harness`, build preflight + plugin build, and Zotero 7/9/10 host UI + standalone export verification.
