# Design

## Context

All three Assistant sidebar panels (`acp-chat.html`, `acp-skill-run.html`, `skillrunner.html`) are hosted as child `<iframe>` documents inside the single live `assistant-workspace.html` shell (`32px` top tab bar + close button) and share one Preact chrome runtime (`src/sidebar/components/chromeRenderer.ts`, `src/sidebar/components/regionEquality.ts`), one imperative virtualized transcript renderer (`src/sidebar/assistantTranscriptRenderer.js`), one container-class collapse controller (`src/sidebar/assistantRegionCollapse.ts`), and shared stylesheets (`addon/content/shared/theme.css`, `addon/content/shared/assistant/assistant-panel-shared.css`, `addon/content/shared/assistant/assistant-workspace-acp-child.css`).

See `proposal.md` for user motivation and the delta specs (`specs/assistant-sidebar-ui/spec.md`, `specs/assistant-workspace-chrome-components/spec.md`, `specs/acp-chat-layout-tool-rendering/spec.md`) for observable behavioral contracts.

Hard technical constraints that govern every decision below:
1. **Firefox / Gecko Compatibility Baseline**: Zotero 7 (`7.0.32`) runs on **Firefox 115 ESR (Gecko 115)**; Zotero 9 (`9.0.6`) and Zotero 10 (`10.0.1`) run on **Firefox 140 ESR (Gecko 140)**. Any web-platform feature introduced after Gecko 115 breaks Zotero 7.
2. **Zotero Single-Threaded Host Event Loop**: Sidebar child documents share the host browser UI thread with Zotero's library/reader UI and plugin runtime. High-frequency transcript streaming must never trigger chrome re-renders, layout thrashing, global listener leaks, or heavy compositor layers.
3. **Strict Region Isolation (`AGENTS.md` / `assistant-workspace-ui-refresh-governance`)**: Every non-transcript managed region (`toolbar`, `banner`, `message-counts`, `plan`, `hint`, `reply`, `context-drawer`, `details-drawer`, `permission-drawer`) is independently memoized via `regionEquality.ts`. Transcript revisions, streaming chunks, message counts, and local UI state must never enter unrelated region signatures.
4. **Native Zotero Theme Parity**: Production panels must adapt seamlessly to Zotero's light and dark themes via `--zs-*` / `--asst-*` tokens in `addon/content/shared/theme.css`, never hardcoding a single dark palette.

## Goals / Non-Goals

**Goals:**
- Reclaim vertical space in short Zotero sidebars so the transcript gets the clear majority of viewport height without dropping any control, status indicator, or empty-state invariant.
- Establish a clean, modern agent-panel layout across `acp-chat`, `acp-skills`, and `skillrunner`: streamlined top chrome with on-demand pure-DOM popovers, flat uncluttered transcript (strictly preserving `plain` vs `bubble` functional divergence), collapsible single-row Plan dock, and a unified Composer with icon+popover runtime selectors.
- Guarantee 100% Gecko 115/140 compatibility, native light/dark theme integration, full keyboard accessibility, and zero single-threaded event-loop performance regressions—prioritizing functionality over decoration.
- Keep `src/shared/assistantWireContract.ts`, Host publication coordinators, and backend protocols completely untouched.

**Non-Goals:**
- Changing ACP transport, ACP runtime-option raw-ID semantics, SkillRunner backend protocols, or Host publication wire envelopes.
- Merging the three child `<iframe>` pages into one document or altering `assistant-workspace.html`'s single-shell pane-docking model.
- Replacing the imperative virtualized transcript renderer (`assistantTranscriptRenderer.js`) with a Preact-rendered list.
- Introducing external UI component libraries, CSS preprocessors, or font downloads.

## Decisions

### 1. Keep All 9 Managed-Region Mounts Separate While Compressing Top Chrome Visually

**Decision**: Retain every existing `[data-role]` mount (`toolbar`, `banner`, `message-counts`, `conversation`, `plan`, `hint`, `composer`, `context-drawer`, `details-drawer`, `permission-drawer`) and its exact `regionEquality.ts` isolation boundary. Re-architect the top area of `.asst-panel-shell` via CSS Grid and slimmer component markup:
- **Compact Chrome Header (Toolbar + Banner)**:
  - Remove outer card borders/shadows and stacked multi-row padding from `.asst-shell-toolbar` and `.asst-banner`.
  - Use a clean two-zone top layout (total height ~42–56px when expanded, down from ~145–175px):
    - **Primary context & navigation strip**: Left side holds the compact `Sessions` / `Runs` drawer button (`ToolbarRegion`) and the active context summary/selector pill (`BannerRegion` — clicking opens a pure-DOM context popover containing the backend selector, bounded recent conversation selector + `Show more...`, and `+` New conversation on ACP Chat, or active run title + backend/workspace summary on ACP Skills / SkillRunner). Right side holds compact icon-with-optional-label triggers for:
      1. **Status & Lifecycle popover** (inside `BannerRegion`): shows a compact status dot/badge (plus warning/error indicator when disconnected/auth-required/failed) and opens a popover containing the resident Connection & Host Bridge LEDs and capability-gated Connect / Disconnect / Authenticate / Auto-approve / Cancel Task actions (preserving all disabled states).
      2. **View & Display popover** (inside `ToolbarRegion` + `ViewModeToggle` slot): exposes the `Live` / `By message` / `Silent` radiogroup (preserving Arrow/Home/End keyboard navigation), the `Plain` / `Bubble` transcript mode toggle (moved out of the transcript-covering top-right floating overlay), and `Manage Backends`. On wide viewports (`@container (min-width: 460px)`), the `Plain`/`Bubble` quick switch can surface inline as a single compact icon button while staying synchronized with the menu.
      3. **Details drawer trigger** (`ToolbarRegion`).
  - **Conditional Notice Line**: Rendered inside `BannerRegion` only when `context.notice.text` is present (warnings/errors), never reserving height when absent.
  - **Compact Isolated `MessageCountsRegion`**: Remains mounted at `[data-role="message-counts"]` with its own `messageCountsEqualityInput`, styled as an ultra-compact muted hairline metadata strip (`height: ~20px`, borderless, single row) directly above the transcript—never merged into `BannerRegion` or `ToolbarRegion` props.

**Rationale**: Visually delivers the sleek modern header validated in the prototype while maintaining 100% compliance with `AGENTS.md` and `tests/assistant/192-assistant-workspace-chrome-components.test.ts` subtree-identity invariants (count-only updates never touch banner/toolbar; banner status updates never touch toolbar/composer).

**Alternatives Considered**:
- *Merging `ToolbarRegion`, `BannerRegion`, and `MessageCountsRegion` into one unified `HeaderRegion` component*: Rejected because it breaks region-level memoization isolation, forces banner/toolbar re-renders on every semantic message-count tick during streaming, and violates `assistant-workspace-ui-refresh-governance`.
- *Hiding `MessageCountsRegion` inside a Banner popover*: Rejected because opening/updating the counter inside `BannerRegion` would either leak count data into `BannerRegion` props (forbidden) or require cross-region portal coupling.

---

### 2. Shared Pure-DOM `PopoverMenu` Primitive (Gecko 115 Baseline & Single-Thread Safe)

**Decision**: Build a small, zero-dependency `src/sidebar/components/PopoverMenu.tsx` generalizing the battle-tested `createPortal(..., document.body)` + viewport-clamped placement architecture already used by `AcpModelPicker.tsx`:
- **Gecko 115–Safe APIs Only**:
  - Use `position: fixed` + `getBoundingClientRect()` calculated once on open, choosing `opensAbove` vs `opensBelow` based on greater available viewport space and clamping `left`, `top`, and `maxHeight` within `window.innerWidth` / `window.innerHeight`.
  - Explicitly avoid HTML `popover` attribute (Gecko 125+), CSS Anchor Positioning, CSS `:has()` (Gecko 121+), `@starting-style` (Gecko 129+), `light-dark()` (Gecko 120+), and `backdrop-filter`.
- **Single-Threaded Host Event-Loop Discipline**:
  - **Lazy mounting**: When `open === false`, render `null` into the portal (zero hidden DOM nodes, zero active global listeners).
  - **Coalesced repositioning**: While open, coalesce `window.resize` / `window.scroll` recalculations into at most one `requestAnimationFrame` (canceled on close/unmount).
  - **Immediate listener cleanup**: Detach capture-phase `pointerdown`, `keydown` (`Escape` closes and restores focus to trigger), `focusin`, `resize`, and `scroll` immediately on close, `disabled` transition, `ownerKey` change, or unmount.
  - **Exclusive open coordination**: Keep a tiny module-scoped `closeActivePopover` callback so opening a second popover closes the previous one without any parent state or sibling region re-render.
  - **Never cross region boundaries**: Open state stays inside the component that owns the trigger; never persisted to panel DTOs or region signatures.

**Rationale**: Reuses the exact mechanism already proven inside Zotero's sidebar `browser type="content"` frames (`AcpModelPicker.tsx`) and eliminates native `<select>` visual bulk and clipping while avoiding every Gecko 115 incompatibility and main-thread overhead trap.

**Alternatives Considered**:
- *Native HTML `popover` + CSS Anchor Positioning*: Unavailable on Zotero 7 (Firefox 115 ESR).
- *Keeping native `<select>` everywhere*: Preserves raw compatibility but causes multi-line label wrapping, OS-inconsistent sizing in narrow sidebars, and cannot host rich grouped/searchable/status controls. (Note: `ElicitationForm.tsx` continues using standard form inputs/selects as appropriate.)

---

### 3. Unified Composer (`ReplyRegion.tsx`) with Width-Responsive Controls & IME Safety

**Decision**: Consolidate `[data-role="composer"]` into a single bordered `.assistant-panel-composer-box` container using `:focus-within` (Firefox 52+) for active focus styling:
- **Top**: Auto-sizing `<textarea class="assistant-panel-reply-input">` (same DOM node preserved across live updates via the existing two-tier `replyStructuralSignature` / `replyRegionEqualityInput` split).
  - Auto-grow runs only in `onInput` and programmatic value sync (`input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, maxPx) + "px"` capped at `136px` / `28vh`), never during unrelated snapshot renders or transcript streaming.
  - Preserve `Ctrl/Cmd+Enter` submit and 50-entry `ArrowUp`/`ArrowDown` history navigation so multi-line editing and CJK IME composition on `Enter` in Firefox/Gecko never misfire.
- **Bottom Footer Row (Single Flex Row)**:
  - Left (`controls` group): Compact icon+label triggers using CSS `@container (max-width: 340px)` (container queries supported in Firefox 110+) to hide text labels and keep compact icons with `title` + `aria-label` when narrow:
    - **Model**: Existing `AcpModelPicker` restyled as a compact icon+label pill trigger (preserving searchable grouped providers, collapsed ordinary groups, expanded Favorites, star toggles without closing, raw model IDs without suffix folding, and `ownerKey`-scoped reset).
    - **Mode** & **Reasoning Effort**: Compact `PopoverMenu` triggers emitting the exact same `select-context` / typed `modeId` / `effortId` payloads as `SelectControl`, preserving `data-assistant-selector-id`, disabled states during prompting/disconnection, and localized `Default` disabled placeholder when reasoning metadata is absent.
  - Right (`secondary` + `primary` groups): Subtle shortcut hint (hidden on narrow width), compact circular `UsageGauge` (`N/A` / `16k/256k` / `%`, visible on ACP Chat and ACP Skills, omitted on SkillRunner unless enabled), and primary icon+text `Send` / danger `Stop` (`Cancel` / `Interrupt`) button.

**Rationale**: Matches modern agent panels while guaranteeing zero disruption to focus, caret, draft, IME composition, reply history, or `acp-model-effort-selector` raw-ID contracts.

**Alternatives Considered**:
- *Switching send shortcut to bare `Enter`*: Rejected for this redesign because Zotero's existing specs/tests and CJK IME users rely on `Ctrl/Cmd+Enter` and bare `Enter` for newlines; changing send keybindings risks accidental premature submissions during IME composition in Gecko.
- *Using CSS `field-sizing: content` for textarea auto-grow*: Unavailable in Gecko 115/140.

---

### 4. Flat, Uncluttered Transcript (`assistantTranscriptRenderer.js` + CSS) Preserving `plain` vs `bubble` Semantics

**Decision**: Refine transcript visual presentation and ergonomics strictly inside `assistantTranscriptRenderer.js` and `assistant-panel-shared.css` without changing virtual scrolling, page cache, spacer math, or incremental delta architecture:
- **Remove Redundant Rounded-Card Chrome**:
  - In `plain-mode`: full-width flat rows separated by subtle spacing/dividers; user turns distinguished by a clean `2px` left accent border rather than a filled rounded box; single-line flat borderless tool rows and workspace-activity rows; expanded thought/process items styled with a muted `1.5px` left guide line and compact toggle header.
  - In `bubble-mode`: preserve directional user (right-aligned soft tinted bubble) and assistant (left-aligned clean light surface) distinction, while flattening tool-activity groups (`tool-activity-group`), single tool rows, and collapsed-by-default thought items into lightweight borderless/left-guided rows instead of nested rounded cards.
- **Strictly Preserve `plain` vs `bubble` Functional Divergence**:
  - `plain-mode`: consecutive `tool-call` items remain ungrouped chronological rows; redundant role meta headers stay hidden on `tool-call` and `workspace-activity` rows; thoughts default to expanded.
  - `bubble-mode`: consecutive 2+ `tool-call` items automatically fold into one collapsible `tool-activity-group` (broken by workspace-activity or message rows); lightweight role meta headers remain visible; thoughts default to collapsed.
  - All existing DOM vocabulary (`assistant-transcript-row`, `assistant-transcript-meta`, `assistant-transcript-body`, `assistant-transcript-tool-*`, `assistant-transcript-revision-badge`, `data-assistant-panel-kind`, `data-assistant-item-kind`, `data-assistant-role`) remains intact.
- **Per-Message Copy Handle via Event Delegation**:
  - Render a lightweight `<button type="button" class="assistant-message-copy-button" data-assistant-copy-message="true">` on user and assistant message rows (opacity `0` until row `:hover` or `:focus-within`, keeping visual surface clean).
  - Attach **one delegated `click` listener** on the transcript container (installed once alongside the scroll listener) that reads the row's clean message text (excluding UI controls/badges) and calls the existing `copyTextToClipboard()`, updating `data-assistant-copy-state` (`copied` / `copyFailed` / `idle`) with a bounded 1500ms reset timer. Zero per-row closure allocation during streaming!
- **Scroll-to-Bottom Pill Driven by Existing Stickiness State**:
  - Place one static button `<button type="button" class="asst-scroll-to-bottom hidden" data-role="scroll-to-bottom">` inside `[data-role="conversation"]` as a sibling of `[data-role="transcript"]` (never inside the virtualized transcript container!).
  - Toggle its `hidden` class directly from the existing scroll/stickiness bookkeeping inside `assistantTranscriptRenderer.js` whenever `data-assistant-transcript-stick !== "true"` and the container has scrollable overflow (`scrollHeight - clientHeight - scrollTop > 48`). Clicking sets stickiness back to `"true"`, scrolls to bottom, and hides the button. Zero additional scroll listeners or polling!

**Rationale**: Achieves the crisp, uncluttered transcript and convenient copy/jump ergonomics with O(1) listener overhead and zero interference with virtual scroll anchors or mutation-proportional streaming budgets.

---

### 5. Collapsible Single-Row Plan Dock (`PlanRegion.tsx`)

**Decision**: Update `PlanRegion.tsx` to render a single compact header bar (`Plan` title + `completed/total` badge + current active step text with spinner when working + chevron toggle) directly above `[data-role="interaction"]` / `[data-role="composer"]`:
- Default collapsed (`expanded = false` in component-local `useState`), showing only the ~28px summary row so active plans never eat 180px by default.
- Clicking the bar toggles `expanded`, revealing `.assistant-panel-plan-list` bounded by `max-height: min(22vh, 180px)` with internal vertical scroll.
- Keep `PlanRegion`'s existing props equality boundary (`{ plan, interactionKind }`) unchanged so local expand/collapse never affects sibling regions or panel DTOs.

---

### 6. Gecko 115/140 CSS Performance & `assistantRegionCollapse.ts` Calibration

**Decision**:
- **Strict CSS Hygiene**:
  - Use `--zs-*` / `--asst-*` tokens from `addon/content/shared/theme.css` for all light/dark colors; use `--zs-*-soft` or `color-mix(in srgb, ...)` instead of `oklab` or hardcoded hex colors.
  - Zero `backdrop-filter`, zero `filter: blur`, zero `transition: all`, zero animations on layout properties (`height`, `max-height`, `width`, `top`, `left`), zero `will-change` sprawl, and full `@media (prefers-reduced-motion: reduce)` respect.
  - Reuse Material Symbols SVG mask icons from `addon/content/shared/icons.css`; add only minimal Apache-2.0 SVG glyphs if strictly needed (e.g. copy, send, stop, tune/sparkles) rather than inline SVG bloat per row.
- **Calibrated Progressive Collapse (`assistantRegionCollapse.ts`)**:
  - Keep the exact container-class state machine (`is-region-collapsed`, `data-collapse-stage`, hysteresis, manual-first overrides, toggles mounted outside Preact mounts).
  - Adjust `COLLAPSE_STAGE_RULES` to fit the slimmer default chrome so normal-height sidebars (~500–650px) stay comfortably open while very short sidebars still protect transcript space:
    - Stage 1 (`banner`): enter `480px`, exit `540px`
    - Stage 2 (`composer`): enter `400px`, exit `460px`
    - Stage 3 (`toolbar`): enter `340px`, exit `400px`
  - Debounce/coalesce `ResizeObserver` callback via a single `requestAnimationFrame` if needed while keeping synchronous `setViewportHeight()` API intact for deterministic unit tests.

## Risks / Trade-offs

- **[Risk] Existing unit and Zotero UI tests assert legacy DOM selectors or old collapse thresholds (`620/540/440`), or expect `<select>` elements for mode/reasoning/backend/session** → **Mitigation**: Preserve semantic `data-assistant-*` attributes (`data-assistant-selector-id`, `data-assistant-view-mode`, `data-execution-display-mode`, `data-assistant-action-*`, `data-assistant-indicator-id`, `data-collapse-region`) across redesigned triggers and popovers; update affected assertions in `tests/assistant/192-*`, `tests/assistant/200-*`, `tests/acp/97-*`, and `tests/zotero/ui/` explicitly as part of TDD tasks rather than silently weakening tests.
- **[Risk] Popover positioning or focus trapping edge cases inside Zotero's XUL-hosted `<browser>` iframe on Windows/macOS DPI scaling** → **Mitigation**: Use viewport-relative `position: fixed` portals inside the child document's `document.body` (identical to proven `AcpModelPicker.tsx`), clamp against `window.innerWidth`/`window.innerHeight`, and verify interactively in real Zotero 7 (Gecko 115) and Zotero 9/10 (Gecko 140) UI tests.
- **[Risk] Localization drift across 11 locales when introducing new UI labels** → **Mitigation**: Reuse existing keys in `src/modules/assistant/workspace/assistantPanelLabels.ts` wherever possible (`copy`, `copied`, `copyFailed`, `view`, `plain`, `bubble`, `details`, `sessions`, `runs`, `manageBackends`), add only minimal genuinely new keys across all 11 `addon/locale/*/zotero-skills.ftl` files, and gate with `npm run check:localization-governance`.
- **[Risk] `Plain`/`Bubble` toggle moved out of `.asst-conversation-overlay-menu` could break scripts or tests querying `[data-assistant-view-mode]`** → **Mitigation**: Keep `ViewModeToggle` emitting the exact same `data-assistant-view-mode="plain|bubble"` and `aria-pressed` attributes inside the new compact chrome mount so keyboard, mouse, and test contracts remain clear and consistent.
- **[Risk] Auto-growing textarea shifting scroll position when user is reading history** → **Mitigation**: Cap textarea growth at `136px` (`<= 28vh`) and let `assistantTranscriptRenderer.js` maintain existing non-stick scroll anchor preservation whenever `data-assistant-transcript-stick !== "true"`.

## Migration Plan

1. Implement incrementally in `src/sidebar/` and `addon/content/shared/assistant/` following TDD (update/add Node component & renderer tests first, then implement).
2. Keep `src/shared/assistantWireContract.ts` and Host publication modules untouched; no user data, preference schema, or storage migration is required.
3. Update `docs/components/assistant-sidebar-panel-ui-ssot.md` alongside code changes to prevent documentation drift.
4. Validate with `npm run check:localization-governance`, `npm run lint:check`, `npm run build` (TypeScript check across `tsconfig.sidebar.json`), `npm run test:node:assistant`, `npm run test:node:acp`, `npm run test:node:skillrunner`, `npm run test:node:ui`, and real-host `npm run test:zotero:ui` (covering Gecko 115 & Gecko 140).
5. Rollback: Purely frontend files; reverting the commit restores the previous layout with zero residual state.
