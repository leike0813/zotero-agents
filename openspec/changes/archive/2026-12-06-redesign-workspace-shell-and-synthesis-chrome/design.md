# Design: Redesign Workspace Shell and Synthesis Chrome

## Context

See `proposal.md` for motivation and scope. This Phase 1 design bridges the newly redesigned Task Dashboard (`redesign-dashboard-ui`) and the upcoming Synthesis Workbench surface redesigns (Phases 2 and 3) under five hard platform constraints:

1. **Host-Managed Workspace Framing (`src/modules/workspaceTab.ts`, `src/workspaceApp.ts`, `addon/content/workspace/styles.css`)**: The unified Workspace tab hosts two sibling mount containers (`.dashboard-mount` and `.synthesis-mount`, toggled via `.is-active` visibility) while the Assistant sidebar itself is owned by the Zotero main window host (`assistantWorkspaceSidebar.ts`). All shell controls communicate via the existing `workspace:action` bridge (`select-view`, `open-help`, `open-online-docs`, `refresh`, `toggle-sidebar`).
2. **Independent Preact Multi-Root Architecture (`src/synthesis/synthesisWorkbenchChromeRenderer.ts`)**: Synthesis mounts `ShellRegion` (`[data-role="synthesis-shell"]`), `TopbarRegion` (`[data-role="synthesis-topbar"]`), `SidecarIndicatorRegion` (`.topbar-controls`), active business surfaces + persistent Graph mount (`[data-role="synthesis-main"]`), and `ChromeRegion` (`[data-role="synthesis-chrome"]`) as separate Preact roots guarded by `equalBySignature`.
3. **Three Host Shapes Sharing `addon/content/synthesis/styles.css`**: `hosted`, `standaloneTopicExport` (`src/synthesis/standaloneTopicApp.ts`), and `standaloneGraphOnly` (`src/synthesis/standaloneGraphApp.ts`) all consume `synthesis/styles.css`. Any base token or reset change must preserve both offline HTML exports cleanly.
4. **Shared Theme & L0–L4 Scroll Ownership (`addon/content/shared/theme.css`, `page-chrome.css`)**: Both Dashboard and Synthesis inherit `--zs-*` tokens and must never introduce a private theme toggle or violate L0–L4 scroll ownership (`html`/`body`/`.main` never scroll).
5. **Firefox / Gecko 115 ESR (Zotero 7) & 140 ESR (Zotero 9/10) + Atomic Hosted Revision**: Only Gecko 115-safe CSS is allowed, and `addon/content/synthesis/index.html` must advance `styles.css?ui=...` and `app.bundle.js?ui=...` together as one revision.

## Goals / Non-Goals

**Goals:**
- Make the unified Workspace shell feel like one cohesive, edge-to-edge desktop application frame around both Dashboard and Synthesis with a crisp `44px` top bar and zero legacy blue button walls or `16px` nested card framing.
- Align `addon/content/synthesis/styles.css` to the exact same 5-tier `color-mix(in srgb, ...)` surface hierarchy and atomic control language established in `addon/content/dashboard/styles.css`, so Phase 2 and Phase 3 surfaces inherit coherent defaults immediately.
- Modernize Synthesis `ShellRegion`, `TopbarRegion`, `SidecarIndicatorRegion`, and `ChromeRegion` without changing wire contracts, multi-root mount roles, or `equalBySignature` isolation.

**Non-Goals:**
- Changing `workspace:action` or `synthesisWorkbenchWireContract.ts` host protocols or adding new host polling/fetching.
- Moving business-surface buttons or `.zs-back-link` into `TopbarRegion`.
- Redesigning individual Synthesis business surface TSX files (deferred to Phase 2 and Phase 3).
- Adding an in-page Assistant drawer inside `workspaceApp.ts` (the Zotero host sidebar remains SSOT).

## Decisions

### 1. Edge-to-Edge Workspace Shell with Flat Toolbar Hierarchy

**Decision**:
- In `addon/content/workspace/styles.css`, derive `--ws-header-bg`, `--ws-surface`, `--ws-surface-hover`, `--ws-surface-active`, `--ws-border`, and `--ws-border-soft` from shared `--zs-*` tokens via `color-mix(in srgb, ...)` in both light and dark modes, eliminating legacy `--workspace-control-bg` blue defaults.
- Condense `.workspace-header` to `min-height: 44px; padding: 0 12px; gap: 10px;` with hairline bottom border (`1px solid var(--ws-border-soft)`). Keep `.brand` compact on a single line (hiding or tightening the verbose subtitle on desktop/narrow widths while preserving accessibility attributes and `data-workspace-label` hooks expected by `src/workspaceApp.ts`).
- Style `.workspace-view-switch` as a compact sliding segmented pill track (`height: 30px`) with crisp active thumb elevation (`--ws-surface-elev` + subtle hairline border) and preserve `.is-synthesis .segmented-thumb` `translateX(100%)` animation (disabled under `prefers-reduced-motion`).
- Style `.docs-link-button`, `.theme-switch`, and `.toolbar .icon-button` as flat ghost/subtle controls (`background: transparent`, neutral hover fill, crisp focus-visible ring, high-contrast `--zs-danger` attention badge on `.sidebar-toggle[data-attention="true"]::after`).
- Set `.workspace-main` to `padding: 0;` and remove border/radius/shadow from `.dashboard-mount` and `.synthesis-mount` so embedded pages span 100% edge-to-edge while preserving `visibility: hidden; pointer-events: none;` / `.is-active` mount switching (crucial for persistent Sigma/WebGL and Dashboard scroll state).
- Advance `addon/content/workspace/index.html` stylesheet query string (`styles.css?ui=...`) cleanly.

**Rationale**: Immediately removes the visual seam between Workspace and the newly redesigned Dashboard, recovers 32px of both horizontal and vertical viewport space, and requires zero changes to `src/modules/workspaceTab.ts`.

**Alternatives considered**: Rebuilding Workspace in Preact → rejected as unnecessary churn because `src/workspaceApp.ts` is only 537 lines of stable imperative DOM with working handshake and attention badge logic.

### 2. Synthesis 5-Tier `color-mix()` Visual Base & Shared Atom Primitives

**Decision**:
- Mirror the exact light/dark surface derivation strategy from `addon/content/dashboard/styles.css` at the top of `addon/content/synthesis/styles.css`:
  - `--syn-canvas`, `--syn-sidebar`, `--syn-surface`, `--syn-surface-elev`, `--syn-surface-warm`, `--syn-surface-hover`, `--syn-surface-active`, `--syn-surface-code`, `--syn-input-bg`, `--syn-border`, `--syn-border-soft`, plus semantic soft/border/text mixes derived from `--zs-accent`, `--zs-success`, `--zs-warning`, `--zs-danger`, `--zs-muted`.
  - Keep existing Synthesis CSS variable aliases pointing to `--syn-*` / `--zs-*` so untouched Phase 2/3 surfaces automatically inherit cleaner contrast and surface separation without breaking between phases.
- Normalize shared atomic control primitives in `addon/content/synthesis/styles.css`:
  - Button hierarchy: neutral subtle secondary default (replacing legacy heavy blue fill), solid `--zs-accent` primary (`.btn-primary` / `.primary`), outline/soft danger, and borderless ghost icon buttons.
  - Compact form inputs/selects (`min-height: 30px`, crisp focus ring), segmented controls, filter pills, semantic badges (bound strictly to `--zs-badge-*` tokens from `page-chrome.css`), neutral hairline cards, and reusable anti-squeeze table primitives (`white-space: nowrap` metadata/action cells, `font-variant-numeric: tabular-nums`).
- Keep `addon/content/synthesis/styles.css` 100% safe for `standaloneTopicExport` and `standaloneGraphOnly` (no rules assuming `[data-role="synthesis-shell"]` is always present; scoped hosted layout rules remain under `.synthesis-root` / hosted host-shape guards).
- Advance `addon/content/synthesis/index.html` `styles.css?ui=...` and `app.bundle.js?ui=...` together as one matching revision string.

**Rationale**: Lets Phase 1 visually lift the entire Synthesis Workbench immediately while preventing any intermediate styling breakage for Phase 2/3 surfaces and offline HTML exports.

### 3. Grouped Flat `ShellRegion` & Zero-Extra-Read Cached Review Badge

**Decision**:
- In `src/synthesis/synthesisWorkbenchPanelModel.ts`:
  - Annotate each entry in `NAV_TABS` with a pure presentation group key (`group: "knowledge" | "governance"`), strictly preserving the exact 8-tab order (`overview`, `artifacts`, `concepts`, `graph` under `knowledge`; `registry`, `retrieval`, `tags`, `reviews` under `governance`).
  - Add two localized section-header keys (`synthesis-nav-group-knowledge`, `synthesis-nav-group-governance`) to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files.
  - Extend `SynthesisWorkbenchNavTabView` with optional `badgeCount?: number` and `group: "knowledge" | "governance"`, and `SynthesisWorkbenchShellSelection` with localized `groups: { knowledge: string; governance: string }`.
  - Compute `badgeCount` for `tab === "reviews"` strictly from already-loaded cached snapshot data available to `projectShell` (e.g., `snapshot.home?.counts?.openReviews` or already-loaded cached `home`/`review` surface summary passed as a read-only integer into `projectShell`), omitting the badge (`undefined`) when `0` or not yet loaded. Never issue a host read or widen `synthesisWorkbenchShellEqualityInput` with raw surface payloads (only the scalar `badgeCount` enters `ShellRegion`'s selection).
- In `src/synthesis/components/ShellRegion.tsx`:
  - Preserve `[data-region-content="synthesis-shell"]`, `.brand`, `.sidebar-collapse-toggle`, `.sidebar-library`, `.nav`, and every `button[data-synthesis-tab="<tab>"]` attribute so existing tests and selectors remain intact.
  - Render lightweight `.nav-group-label` dividers between the two groups (hidden via CSS when sidebar is collapsed to `56px` icon-rail mode) and flat borderless `.nav button` rows with left accent indicator (`::before`) on `.active` and optional `.nav-badge` pill on the right.

**Rationale**: Achieves the exact grouped sidebar hierarchy and review attention cue from the approved prototype while preserving zero-extra-IPC reads, `equalBySignature` memoization, and existing test anchors.

**Alternatives considered**: Fetching review counts eagerly on Workbench open → rejected because `synthesis-workbench-ui` forbids extra host reads and surface snapshots stay lazy per tab.

### 4. Preserved Multi-Root `TopbarRegion`, Native `<details>` Sidecar Popover & `ChromeRegion`

**Decision**:
- Keep `TopbarRegion` (`[data-role="synthesis-topbar"]`) rendering only the active view title (`<h1>`) alongside `.topbar-controls` (`SidecarIndicatorRegion`), matching the architectural boundary of the Dashboard and preserving standalone export compatibility. Do NOT move view-level buttons or Reader `.zs-back-link` out of `[data-role="synthesis-main"]`.
- Retain native `<details class="sidecar-indicator">` in `SidecarIndicatorRegion` (zero new JS popover state or Gecko-unsafe `[popover]` API) and restyle its summary pill and dropdown surface with `--syn-surface-elev`, hairline borders, semantic status dots, and clean key-value metrics.
- Restyle `ChromeRegion` (`footer.action-statusbar`) as a crisp fixed `32px` bottom bar with subtle top hairline border, tabular monospace counts, smooth determinate/indeterminate progress bar, and an elevated low-noise `.action-statusbar-job-popover`.

**Rationale**: Avoids cross-root coupling, respects Gecko 115 constraints, and preserves all `252-synthesis-workbench-scaffold.test.ts` chrome isolation guarantees.

### 5. Gecko 115/140 ESR CSS Compatibility Guardrail

**Decision**:
- Enforce the exact same forbidden CSS feature list established in `redesign-dashboard-ui` across both `addon/content/workspace/styles.css` and `addon/content/synthesis/styles.css`: zero `:has()`, `backdrop-filter`, `-webkit-backdrop-filter`, `[popover]`, `:popover-open`, `anchor-name`, `position-anchor`, `anchor()`, `@starting-style`, `light-dark()`, `transition: all`, or layout-property animations (`width`, `height`, `top`, `left`, `margin`, `padding`).
- Verify via automated static CSS audit before completion.

## Risks / Trade-offs

- **[Workspace shell CSS change breaking narrow-width layout or Assistant attention badge tests]** → Preserve `.workspace-root`, `.workspace-header`, `.workspace-view-switch`, `.segmented-thumb`, `.theme-switch`, `.sidebar-toggle[data-attention="true"]`, `.dashboard-mount`, `.synthesis-mount`, and `.workspace-view-mount.is-active` selectors; verify `tests/assistant/138-workspace-toolbar-running-popover.test.ts` and `tests/tooling/ui-render-stability-contract.test.ts`.
- **[Synthesis base CSS token updates inadvertently lowering contrast or breaking untouched Phase 2/3 surfaces or offline exports]** → Map legacy CSS variables cleanly to `--syn-*` / `--zs-*`, test both light and dark modes, and run existing `tests/synthesis/252`–`260`, `285`–`288`, and `287-synthesis-readonly-topic.test.ts` before merging Phase 1.
- **[Adding sidebar group labels missing one of the 11 locales]** → Add `synthesis-nav-group-knowledge` and `synthesis-nav-group-governance` atomically to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files, verified by `npm run check:localization-governance`.
- **[Passing cached review count into `projectShell` accidentally leaking surface payloads into shell equality signature]** → Pass only a normalized `number | undefined` (`openReviewCount`) so `ShellRegion` re-renders exclusively when the scalar badge number changes.

## Migration Plan

1. Implement in TDD slices: Localization keys (11 locales) → Workspace shell CSS/HTML → Synthesis `color-mix()` foundation & atomic CSS → `ShellRegion` grouping + cached badge + `TopbarRegion` / `SidecarIndicatorRegion` / `ChromeRegion` polish → Coordinated UI revision bump → Docs & full verification.
2. Zero data, preference, or wire-protocol migration is required; rollback is a clean revert of shell/chrome frontend files and the two added i18n keys.
3. Verify with `npm run check:localization-governance`, `npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, Gecko 115 static CSS audit, `npm run test:node:synthesis`, `npm run test:node:ui`, `npm run test:node:ui:harness`, and Zotero 7/9/10 host UI checks.
