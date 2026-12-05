# Proposal: Redesign Workspace Shell and Synthesis Chrome

## Why

With both the Assistant Sidebar panels (`redesign-assistant-sidebar-panels`) and the Task Dashboard (`redesign-dashboard-ui`) now modernized to a flat, low-noise desktop console visual language grounded in `--zs-*` tokens and Gecko 115 `color-mix()` 5-tier surface layering, two prominent visual seams remain:

1. **Legacy Workspace Shell framing (`src/workspaceApp.ts`, `addon/content/workspace/styles.css`)**: The unified Workspace tab still wraps the embedded Dashboard and Synthesis frames inside a `16px`-padded outer container with heavy borders, rounded card chrome, and legacy blue-tinted default buttons (`--workspace-control-bg`), creating a visible visual clash around the newly redesigned full-bleed Dashboard and wasting vertical/horizontal viewport area.
2. **Legacy Synthesis Workbench visual base and outer chrome (`addon/content/synthesis/styles.css`, `ShellRegion`, `ChromeRegion`)**: Synthesis still uses legacy blue-tinted button walls in the sidebar and controls, lacks Gecko 115 `color-mix()` surface layering (causing Zotero host `--material-background` to flatten canvas, sidebar, card, and elevated surfaces into one color), and needs clean navigation grouping and crisp topbar/statusbar/Sidecar-popover ergonomics before individual business surfaces are redesigned in follow-up changes.

Executing this Phase 1 change first delivers immediate end-to-end visual continuity across the unified Workspace + Dashboard + Synthesis outer shell while establishing the shared visual foundation for Phase 2 (`redesign-synthesis-core-surfaces`) and Phase 3 (`redesign-synthesis-heavy-surfaces-and-exports`) with minimal blast radius.

## What Changes

- **Edge-to-edge Workspace Shell (`addon/content/workspace/styles.css`, `src/workspaceApp.ts`, `addon/content/workspace/index.html`)**:
  - Remove the `16px` `.workspace-main` outer frame padding and `.dashboard-mount`/`.synthesis-mount` outer border and radius so embedded Dashboard and Synthesis surfaces render edge-to-edge inside the unified Workspace tab.
  - Condense `.workspace-header` into a crisp `44px` single-row desktop shell bar with `Zotero Agents` brand identity, centered sliding `Dashboard / Synthesis` segmented switcher, and flat low-noise toolbar actions (Help, Online Docs, System / Light / Dark 3-state theme switcher, Refresh, and Assistant Sidebar toggle with high-contrast red attention badge).
  - Replace legacy `--workspace-control-bg` blue-filled default buttons with flat neutral/ghost controls derived from shared `--zs-*` tokens and Gecko 115 `color-mix(in srgb, ...)` layering in both light and dark modes, preserving the host-managed Assistant sidebar bridge and all existing `workspace:action` wire messages unchanged.
- **Synthesis Workbench CSS visual foundation (`addon/content/synthesis/styles.css`, `addon/content/synthesis/index.html`)**:
  - Establish a 5-tier surface elevation hierarchy (`--syn-canvas`, `--syn-sidebar`, `--syn-surface`, `--syn-surface-elev`, `--syn-surface-warm`, `--syn-surface-code`, `--syn-border`, `--syn-border-soft`) derived from shared `--zs-*` tokens via Gecko 115+ `color-mix(in srgb, ...)`, matching `addon/content/dashboard/styles.css` so Zotero host themes never flatten surface depth in either light or dark mode.
  - Unify shared Synthesis atom primitives (flat button hierarchy: primary / secondary / danger / ghost; inputs & selects; filter pills; segmented controls; semantic status chips; neutral cards; anti-squeeze table primitives; dialogs & drawers) grounded strictly in `addon/content/shared/theme.css` and `addon/content/shared/page-chrome.css` with zero Gecko 115 forbidden CSS features.
  - Advance hosted Workbench asset revision (`addon/content/synthesis/index.html`, stylesheet, and bundle) atomically as one revision while preserving full compatibility with `standaloneTopicExport` and `standaloneGraphOnly` offline HTML builds.
- **Synthesis outer chrome (`ShellRegion`, `TopbarRegion`, `ChromeRegion`, `SidecarIndicatorRegion`)**:
  - Upgrade `ShellRegion` (`src/synthesis/components/ShellRegion.tsx`, `synthesisWorkbenchPanelModel.ts`) from bordered button cards to flat borderless list rows with subtle hover fills and a crisp left accent bar on `.active`, subtle group headers organizing the existing 8 tabs in their preserved order (**Knowledge Synthesis**: Home, Topics, Concepts, Citation Graph; **Retrieval & Governance**: Index, Vector Search, Tags, Review), optional read-only open-review count badge derived strictly from already-loaded cached snapshot data (zero extra host reads or wire changes), and clean `232px` expanded / `56px` collapsed rail states.
  - Preserve strict Preact multi-root isolation across `[data-role="synthesis-shell"]`, `[data-role="synthesis-topbar"]`, `.topbar-controls`, `[data-role="synthesis-main"]`, and `[data-role="synthesis-chrome"]`: keep `TopbarRegion` limited to title + native `<details>` `SidecarIndicatorRegion` (do not hoist view-level actions or Reader `.zs-back-link` into `TopbarRegion`), and refine topbar (`48px`), native `<details>` Sidecar popover, and fixed `32px` `ChromeRegion` action statusbar + background jobs popover styling.
- **Localization**: Add the two sidebar group labels (`Knowledge Synthesis` and `Retrieval & Governance`) to `src/synthesisWorkbenchI18n.ts` and all 11 locale files under `addon/locale/*/addon.ftl`.

### Non-goals

- No changes to Workspace host actions (`src/modules/workspaceTab.ts`), `src/shared/synthesisWorkbenchWireContract.ts`, or host-side Assistant sidebar lifecycle.
- No hoisting of business-surface primary actions or Reader back-navigation into `TopbarRegion` (each business surface retains its own fixed `.zs-panel-header`).
- No layout or interaction redesign of individual Synthesis business surfaces (`HomeRegion`, `TopicsRegion`, `RetrievalExplorer`, `ConceptsRegion`, `ReaderRegion`, `GraphRegion`, `RegistryRegion`, `TagsRegion`, `ReviewCenterRegion`), which are scoped to Phase 2 and Phase 3 changes.
- No standalone private color palette or private theme toggle inside Synthesis Workbench (the unified Workspace theme control + `theme.js` / `theme.css` remain SSOT).

## Capabilities

### New Capabilities

_(None — all requirements refine existing visual theme and Synthesis Workbench UI capabilities.)_

### Modified Capabilities

- `zotero-skills-visual-theme`: Align the unified Workspace shell to edge-to-edge full-bleed framing with a compact 44px flat toolbar grounded in `--zs-*` + Gecko 115 `color-mix()` layering, and establish the matching 5-tier `--zs-*`-derived surface hierarchy for Synthesis Workbench without introducing an independent palette.
- `synthesis-workbench-ui`: Upgrade Synthesis Workbench outer chrome (grouped flat sidebar navigation with optional cached open-review badge, refined topbar/Sidecar `<details>` popover and fixed 32px action statusbar) and base atomic CSS primitives under Gecko 115/140 compatibility while preserving Preact multi-root isolation, L0–L4 scroll ownership, standalone offline export compatibility, and atomic UI revision alignment.

## Impact

- **Workspace Shell**: `addon/content/workspace/styles.css`, `addon/content/workspace/index.html`, `src/workspaceApp.ts` (minimal markup/class refinements only if needed; zero wire break).
- **Synthesis Base Styles & Chrome**: `addon/content/synthesis/styles.css`, `addon/content/synthesis/index.html`, `src/synthesis/synthesisWorkbenchPanelModel.ts`, `src/synthesis/components/ShellRegion.tsx`, `src/synthesis/components/ChromeRegion.tsx`, `src/synthesis/synthesisWorkbenchChromeRenderer.ts`.
- **Shared Chrome (additive only if needed)**: `addon/content/shared/page-chrome.css` (without regressing Dashboard styling).
- **Localization**: `src/synthesisWorkbenchI18n.ts`, `typings/i10n.d.ts` (if keys are typed there), and all 11 `addon/locale/*/addon.ftl` files.
- **Tests & Docs**: `tests/synthesis/252-synthesis-workbench-scaffold.test.ts`, `tests/synthesis/125-synthesis-tab-ui.test.ts`, `tests/assistant/138-workspace-toolbar-running-popover.test.ts`, `tests/tooling/ui-render-stability-contract.test.ts`, `docs/components/ui-shell.md`, `docs/synthesis-layer/workbench-ui.md`.
