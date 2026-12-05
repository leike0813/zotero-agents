# Tasks: Redesign Workspace Shell and Synthesis Chrome

## 1. Localization & Unified Workspace Shell

- [x] 1.1 Add the two Synthesis sidebar group keys (`synthesis-nav-group-knowledge` and `synthesis-nav-group-governance`) to `src/synthesisWorkbenchI18n.ts` and all 11 locale files under `addon/locale/*/addon.ftl` (updating `typings/i10n.d.ts` if typed there), and verify `npm run check:localization-governance` passes.
- [x] 1.2 Refactor `addon/content/workspace/styles.css`, `addon/content/workspace/index.html`, and minimal presentation hooks in `src/workspaceApp.ts` (preserving `workspace:action` protocol and host-managed Assistant sidebar bridge) to remove `.workspace-main` `16px` framing and mount borders, deliver a compact `44px` flat shell header grounded in `--zs-*` + Gecko 115 `color-mix(in srgb, ...)` layering, and preserve the sliding `Dashboard / Synthesis` switcher, 3-state theme switch, and red attention badge; verify `tests/assistant/138-workspace-toolbar-running-popover.test.ts`, `tests/tooling/ui-render-stability-contract.test.ts`, and static Gecko 115 CSS audit pass.
- [x] 1.3 Update `docs/components/ui-shell.md` to document the edge-to-edge unified Workspace shell layout and verify it matches `addon/content/workspace/styles.css` and `src/workspaceApp.ts`.

## 2. Synthesis Visual Base & Atomic Control Primitives

- [x] 2.1 Refactor the root tokens and base atomic control styles in `addon/content/synthesis/styles.css` (and only minimal additive shared rules in `addon/content/shared/page-chrome.css` if needed without regressing Dashboard) to introduce the 5-tier Gecko 115 `color-mix(in srgb, ...)` surface hierarchy (`--syn-canvas`, `--syn-sidebar`, `--syn-surface`, `--syn-surface-elev`, `--syn-surface-warm`, `--syn-surface-code`, `--syn-border`, `--syn-border-soft`), flat primary/secondary/danger/ghost buttons, compact inputs/selects, segmented controls, filter pills, neutral cards, and anti-squeeze table primitives while keeping standalone offline export styles intact; verify zero Gecko 115 forbidden CSS features (`:has()`, `backdrop-filter`, `[popover]`, `anchor()`, `@starting-style`, `light-dark()`, `transition: all`) via static CSS audit and verify `npm run test:node:ui:harness` passes.

## 3. Synthesis Outer Chrome (`ShellRegion`, `TopbarRegion`, `SidecarIndicatorRegion`, `ChromeRegion`)

- [x] 3.1 Extend `src/synthesis/synthesisWorkbenchPanelModel.ts` and `src/synthesis/components/ShellRegion.tsx` (preserving `[data-region-content="synthesis-shell"]` and every `button[data-synthesis-tab]` hook) to render flat borderless navigation rows with crisp active left accent bars, the two localized navigation groups in preserved 8-tab order (`Knowledge Synthesis` and `Retrieval & Governance`), clean `232px` / `56px` rail collapse with tooltips, and an optional read-only `badgeCount` on Review derived strictly from already-loaded cached snapshot data without extra host reads; add/update region & equality-isolation tests in `tests/synthesis/252-synthesis-workbench-scaffold.test.ts` and verify it passes.
- [x] 3.2 Refine `TopbarRegion`, native `<details>` `SidecarIndicatorRegion`, and fixed `32px` `ChromeRegion` action statusbar + background jobs popover styling in `addon/content/synthesis/styles.css` and `src/synthesis/components/ChromeRegion.tsx` while strictly keeping view-level primary actions and Reader `.zs-back-link` outside `TopbarRegion` and preserving multi-root mount roles in `src/synthesis/synthesisWorkbenchChromeRenderer.ts`; verify `tests/synthesis/252-synthesis-workbench-scaffold.test.ts` and `tests/synthesis/125-synthesis-tab-ui.test.ts` pass.
- [x] 3.3 Advance the coordinated hosted Workbench UI revision (`styles.css?ui=...` and `app.bundle.js?ui=...`) in `addon/content/synthesis/index.html`, update `docs/synthesis-layer/workbench-ui.md` for the grouped sidebar and updated outer chrome, and verify `tests/synthesis/252-synthesis-workbench-scaffold.test.ts` passes.

## 4. Cross-Cutting Integration Verification

- [x] 4.1 Run type, localization, formatting, lint, and static Gecko 115 CSS checks (`npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, `npm run check:localization-governance`, ESLint/Prettier on modified files, and Gecko 115 forbidden-CSS audit) and verify zero errors.
- [x] 4.2 Run affected Node test domains (`npm run test:node:synthesis`, `npm run test:node:ui`, `npm run test:node:assistant`, `npm run test:node:ui:harness`) and verify full pass.
- [ ] 4.3 After build preflight and plugin build, run Zotero UI regression (`npm run test:zotero:ui`) and verify light/dark theme switching, edge-to-edge Workspace framing around Dashboard and Synthesis, collapsed/expanded Synthesis sidebar, and Sidecar/statusbar chrome on Zotero 7/9/10 hosts.

## Workflow follow-up

- Archive `redesign-workspace-shell-and-synthesis-chrome` after implementation and review requirements are satisfied.
- Proceed to `redesign-synthesis-core-surfaces` once Phase 1 is merged.
