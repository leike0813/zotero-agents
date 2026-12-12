# Proposal

## Why

The Assistant sidebar panels (`acp-chat`, `acp-skills`, and `skillrunner`) currently stack four separate top chrome rows (outer tab bar, bordered shell toolbar, multi-row banner, and message-counter row) above the transcript and split composer controls across multiple rows below it. In short Zotero sidebars, this leaves too little vertical space for the transcript, causes crowding and obscured controls, visually clutters the transcript with nested rounded boxes, and lags behind modern single-pane agent panel ergonomics—all while needing strict Firefox/Gecko compatibility (Zotero 7 runs on Gecko 115 ESR; Zotero 9/10 run on Gecko 140 ESR) and low main-thread overhead inside Zotero's single-threaded host event loop.

## What Changes

- **Compact top chrome with zero feature loss**: Streamline the child panel's top chrome (toolbar + banner + message counter) into a low-height header layout that gives the transcript the majority of vertical space even in short viewports. Consolidate secondary status, service indicators, lifecycle actions, execution display mode (`live` / `boundary` / `silent`), and `plain` / `bubble` transcript view switching into compact triggers with on-demand pure-DOM popovers while preserving resident empty-state chrome, disabled-state capability feedback, and full keyboard accessibility.
- **Keep `MessageCountsRegion` isolated while reclaiming its row**: Preserve the independent `message-counts` managed region and signature boundary, presenting its counters as a compact inline/popover-accessible slot rather than an always-tall standalone bar, without leaking count fields into any sibling region signature.
- **Uncluttered, flatter transcript while preserving `plain` vs `bubble` behavioral differences**: Remove redundant rounded-card wrappers around messages, thoughts, and tool items in favor of clean flat/left-accented hierarchy. Strictly preserve the functional divergence between `plain` mode (ungrouped single-line tool rows, minimal meta on tool/workspace rows, inline expanded thoughts) and `bubble` mode (automatic folding of consecutive 2+ `tool-call` items into collapsible `tool-activity-group` items, explicit role meta labels, collapsed-by-default thoughts, directional message bubbles). Add lightweight per-message copy handles and a non-intrusive scroll-to-bottom jump control.
- **Unified modern composer (`ReplyRegion`)**: Unify the reply textarea and control bar into one cohesive composer container with auto-sizing input (bounded height, IME-safe), compact bottom controls using icon + upward-opening pure-DOM popovers for Model (existing searchable + favorites `AcpModelPicker`), Mode, and Reasoning Effort (expanding labels when width allows and collapsing cleanly to icons when narrow), plus inline compact usage gauge and right-aligned Send / Stop action.
- **Collapsible Plan dock (`PlanRegion`)**: Compact active plans into a single-row expandable progress bar directly above the composer that expands upward on demand within the existing `min(22vh, 180px)` height cap.
- **Gecko 115/140 compatibility & single-threaded performance guardrails (functionality first)**: Standardize all new popovers, transitions, and responsive layouts on Firefox 115 ESR–safe primitives (no `:has()`, no HTML Popover API, no CSS Anchor Positioning, no `backdrop-filter`, no layout-thrashing animations), keep popovers lazily mounted via `createPortal` with strict listener cleanup, use delegated transcript event handling, preserve all Preact region memoization boundaries and imperative virtual scrolling, and retain container-class-driven progressive compaction (`assistantRegionCollapse.ts`) as a zero-re-render safety net for extreme heights.
- **No backend protocol or wire-contract changes**: Keep `src/shared/assistantWireContract.ts`, Host publication planes, ACP runtime option semantics, and SkillRunner protocols unchanged.

## Capabilities

### New Capabilities

<!-- None: all behavioral updates evolve existing Assistant sidebar UI and component specifications. -->

### Modified Capabilities

- `assistant-sidebar-ui`: Streamline top chrome and banner/toolbar/message-counter presentation; move `plain`/`bubble` switch out of the transcript-covering overlay into compact panel chrome; update the unified composer footer layout (left icon+popover runtime selectors, right usage gauge + Send/Stop) and collapsible Plan dock; add per-message transcript copy handles and scroll-to-bottom navigation; refine low-height region collapse thresholds and add Gecko 115/140 compatibility and single-threaded performance requirements.
- `assistant-workspace-chrome-components`: Add component-level requirements for lazy-mounted, region-local pure-DOM portal popovers (no DTO/signature leakage, Gecko 115–safe positioning, bounded RAF repositioning, and strict listener cleanup) while preserving all existing managed-region isolation and imperative transcript boundaries.
- `acp-chat-layout-tool-rendering`: Align compact header action grouping, flat non-boxed transcript presentation, and preserved `plain` vs `bubble` tool-activity rendering rules with the redesigned panels.

## Impact

- **Affected frontend code**:
  - `src/sidebar/components/`: `ToolbarRegion.tsx`, `BannerRegion.tsx`, `MessageCountsRegion.tsx`, `PlanRegion.tsx`, `HintRegion.tsx`, `ReplyRegion.tsx`, `ActionControls.tsx`, `AcpModelPicker.tsx`, `ViewModeToggle.tsx`, `chromeRenderer.ts`, `regionEquality.ts`, and a shared lightweight pure-DOM portal popover primitive (e.g. `src/sidebar/components/PopoverMenu.tsx`).
  - `src/sidebar/assistantTranscriptRenderer.js` (per-message copy handle, scroll-to-bottom jump button tied to existing stickiness state, flat plain/bubble row markup preserving existing DOM vocabulary and virtual scroll).
  - `src/sidebar/assistantRegionCollapse.ts` (updated height thresholds/rules matching the slimmer default chrome).
  - `addon/content/sidebar/acp-chat.html`, `acp-skill-run.html`, `skillrunner.html`, `assistant-workspace.css` (minor container hook alignment, preserving all `data-role` mounts and Zotero native theme tokens).
  - `addon/content/shared/assistant/assistant-panel-shared.css` & `assistant-workspace-acp-child.css` (streamlined layout, flat transcript, unified composer, Gecko 115–safe CSS).
  - `addon/content/shared/icons.css` & `addon/content/icons/material-symbols/` (reusing existing icons first; any added icons stay within the Apache-2.0 Material Symbols SVG subset).
  - `addon/locale/*/zotero-skills.ftl` & `src/modules/assistant/workspace/assistantPanelLabels.ts` (only for minimal new accessible labels such as copy message / scroll to bottom / status menu, keeping all 11 locales synchronized under `check:localization-governance`).
- **Affected docs & tests**:
  - `docs/components/assistant-sidebar-panel-ui-ssot.md` (updated SSOT for layout, composer, plan, and Gecko performance rules).
  - `tests/assistant/192-assistant-workspace-chrome-components.test.ts`, `tests/assistant/200-assistant-region-collapse.test.ts`, `tests/acp/97-acp-ui-smoke.test.ts`, `tests/skillrunner/`, and Zotero UI suites (`npm run test:zotero:ui` across Zotero 7 Gecko 115 & Zotero 9/10 Gecko 140).
- **Unchanged boundaries**:
  - No changes to `src/shared/assistantWireContract.ts`, Host publication coordinators, ACP transport/session storage, or SkillRunner backend protocol.
