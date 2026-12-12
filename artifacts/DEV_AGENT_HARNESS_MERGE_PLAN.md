# Merge `dev` into `dev-agent-harness` with Assistant Workspace UI fusion

## Context

Merge branch `dev` (`d537aa43c`) into the current branch `dev-agent-harness` (`45f6d287d`) in `/home/joshua/Workspace/Code/JavaScript/.orca/worktrees/zotero-agents/dev-agent-harness`. Merge base is `99fd02e31e2bc234c40be7f7ca74b156fb945f1c`; HEAD has 54 commits (built-in Pi agent), `dev` has 86 (release/CI work plus a child-panel chrome redesign of the Assistant Workspace). End state: `dev`'s visual style (header card, dual-state banner, toolbar display popover, unified composer box, portal popovers, per-message copy, scroll-to-bottom, collapsible plan dock) applied to **all five** child pages, on top of HEAD's two-row lane/source tab layout and the complete built-in Pi agent. Pi code is 100% HEAD-only and `dev` never touched the shell, wire contract or publication plane, so the fusion surface is the child chrome plus 48 textual conflicts.

Verified by `git merge-file` per path: 94 files changed on both sides → **48 conflict, 46 auto-merge**. No add/add path collisions, no delete/modify or rename/delete conflicts. Working tree is clean.

## Approach

### Step 0 — Start the merge, do not commit

```
git merge --no-commit --no-ff dev
```

Leave the merge uncommitted: repo rules forbid committing without an explicit request. Complete every resolution and all verification with `MERGE_HEAD` present.

### Step 1 — Resolve the 21 Synthesis sidecar bundle files (take `dev` whole)

For each of `darwin-arm64, darwin-x64, linux-arm, linux-arm64, linux-x64, linux-x86, win32-x64` resolve all three of `addon/bin/<platform>/synthesis-sidecar/{manifest.json,provenance.json,synthesis-sidecar[.exe]}` with `git checkout --theirs -- <path>`. Take the three files per platform **atomically** — `manifest.json` hashes `provenance.json` and the binary; never mix sides.

Reason: `dev`'s set is the newer build (`createdAt` 2026-12-09 vs HEAD 2026-12-02) and its `sourceFingerprint` matches the merged `rust/synthesis-sidecar` + `contract-set` inputs (HEAD touched neither). `packages/synthesis-contracts/src/protocolSchema.ts` is outside the fingerprint regex, so HEAD's change there does not affect it.

Consequence, accepted: `package.json` and `package-lock.json` **are** `BUILD_STATIC_INPUTS`, and the merged tree has HEAD's lockfile plus both script sets → `buildFingerprint` matches neither side. `npx tsx scripts/synthesis/check-synthesis-sidecar-runtime-freshness.ts` will fail with `build_fingerprint_mismatch`, and `npm run build` stops at its first step. Do **not** dispatch a prebuild and do **not** push. Report the remediation instead: `npm run prebuild:synthesis-sidecar:dispatch` → `npm run sync:synthesis-sidecar-runtime-prebuilds` (needs explicit release authorization).

### Step 2 — Resolve the 9 conflicting locale files (take `dev` for every hunk)

Files: `addon/locale/{de,es-ES,fr-FR,it-IT,ja-JP,ko-KR,pt-BR,ru-RU,zh-TW}/addon.ftl` (fr-FR, it-IT, ko-KR have 2 hunks each). Resolve every hunk with `git checkout --theirs -- <path>`, then re-apply nothing.

Reason: every hunk is inside the `assistant-panel-elicitation-*` block; the **key sets are identical on both sides** (14 keys each) and only the translated text differs. HEAD's wording came from a HEAD-only merge resolution (`faa609c4e`); `dev`'s wording comes from `df34ae531`, which is in `dev` **and** is what `main` ships. `en-US` and `zh-CN` auto-merge and already contain both sides' keys.

Do not touch the rest of these files — the auto-merged regions already carry HEAD's ~432 `zotero-agent-settings-*` keys and `dev`'s `synthesis-slides-*` / `release-announcement-*` keys.

### Step 3 — Resolve generated manifests

- `typings/i10n.d.ts` — single conflict between `| 'assistant-panel-action-continue-recovery'` (HEAD) and `| 'assistant-panel-action-context-menu'` (`dev`). **Keep both lines**, in alphabetical position. The file is scaffold-generated during `zotero-plugin build`; the manual union is the correct merge and `tsc --noEmit` validates it.
- `addon/content/help-docs/manifest.json` — conflict is the `generated_at` timestamp only. Resolve with `git checkout --theirs`, then regenerate in Step 8.
- `addon/content/host-bridge-skills/manifest.json` — conflict is `aggregateSha256`. Resolve with `git checkout --theirs`, then regenerate in Step 8. The merged Host Bridge identity is `dev`'s stable `0.5.2`: `addon/bin/zotero-bridge-release.json` and all `addon/bin/*/zotero-bridge*` auto-merge to `dev`'s blobs (HEAD never touched them), and `contracts/host-bridge/surfaces.json` is `dev`'s (patch 3, HEAD untouched). HEAD's `src/workflows/manifestContract.ts` change (`builtin-pi` in `acceptedProviderTypes`) is a source change and is re-rendered into `workflow-catalog.md` by the regeneration.

### Step 4 — Fuse the Assistant Workspace child chrome

`dev` rewrote the child chrome; HEAD added Pi branches inside it. Apply `dev`'s shape and re-seat HEAD's Pi behavior inside it.

**4a. `src/sidebar/assistantPanelModel.js` (3 conflicts).** Resolve so that the toolbar is `dev`'s and the details drawer is HEAD's superset:

- Toolbar: keep `open-context-drawer`, `open-details-drawer` (`enabled: true` — the auto-merged `dev` value), then `dev`'s `kind: "view-mode"` / `action: "set-chat-display-mode"` entry, then `kind: "display-mode"`. **Drop HEAD's `...(pi ? [] : [open-backend-manager])` toolbar entry entirely** — `dev` deliberately moved Manage Backends out of the toolbar, and HEAD's Pi suite only requires that it be *absent from the toolbar* and *present in details*.
- Details map: take **HEAD's** `DETAILS_DRAWER_ACTIONS[actionId] || DETAILS_DRAWER_ACTIONS["copy-diagnostics"]` lookup. It is a superset of `dev`'s three-id ternary (adds `export-diagnostics`, `check-owner-recovery`, `continue-owner-recovery`, `enable-pi-skill-run-restart`, `disable-pi-skill-run-restart`, `compact-conversation`). Keep the `const DETAILS_DRAWER_ACTIONS` table that the auto-merge already preserved.
- Details concat: one `open-backend-manager` entry for **every** source — label `labelFrom(labelSource, "actions.agentSettings", "Agent Settings")` when `pi`, otherwise `labelFrom(labelSource, "actions.manageBackends", "Manage Backends")`; `enabled: true`, `payload: {}`. This satisfies `dev`'s assertion ("Manage Backends lives in details drawer actions and stays enabled") and HEAD's Pi assertion (toolbar has none, details has one).

Leave every auto-merged hunk alone: `exactWorkspaceDetails` `id`/`kind`/`collapsible`/`defaultCollapsed`, `detailsSubtitle`, `detailsLoading: … && Boolean(owner) && …`.

**4b. `src/sidebar/components/BannerRegion.tsx` (2 conflicts).** Take `dev`'s component body, then re-seat HEAD's creation-menu remap:

- Import conflict: keep **both** — `import { ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS } from "../../shared/assistantWireContract";` and `import { useLayoutEffect, useRef } from "preact/hooks";`.
- `onAction` conflict: HEAD wrapped `props.onAction` at the `otherActions` `PanelAction` site, but in `dev`'s banner `new-conversation` is extracted as `newConversationAction` and rendered by `BannerActionButton`, so that site is dead for it. Instead, inside `BannerRegion` (after `const actions = …`), define once:

  ```ts
  const onAction: PanelActionHandler = (name, payload) =>
    props.onAction(
      name === "new-conversation"
        ? ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.OPEN_CONVERSATION_MENU
        : name,
      name === "new-conversation" ? {} : payload,
    );
  ```

  and replace **all 17** `onAction={props.onAction}` occurrences inside the component with `onAction={onAction}`. The wrapper reaches `BannerActionButton`, `BannerAutoApproveSwitch`, `BannerBackendPicker`, `BannerSessionPicker` and the `PanelAction` fallbacks through their existing props. The `{}` payload is required: `assistantWorkspaceShell.js` opens the menu only when `envelope.owner === null && Object.keys(payload).length === 0`.

**4c. `src/sidebar/components/ReplyRegion.tsx` (2 conflicts).** Keep HEAD's interaction early-returns and `dev`'s composer shell in one component:

- First conflict: keep HEAD's `if (interactionBatchInvalid) { return … }` and `if (interactionBatch) { … return … }` blocks verbatim (they already end with their own `);` and the trailing `}`), and **discard** `dev`'s `const submitLabel = …` plus `return (` / opening `<div class="assistant-panel-composer-box" …>` from this hunk — those belong after HEAD's early returns, not inside them.
- Second conflict: replace HEAD's `return (\n      <>` with `dev`'s `return (\n      <div class="assistant-panel-composer-box" data-assistant-composer-disabled={inputDisabled ? "true" : null}>`, and replace HEAD's closing `</>` with `</div>`. Between them keep, in order: HEAD's `assistant-panel-reply-resources` block (resource list + resource menu), `dev`'s `const submitLabel` + textarea (`rows={1}`, auto-growing), `dev`'s footer order (`assistant-panel-reply-controls` with `SelectControl variant="composer" ownerKey={ownerKey}` → `assistant-panel-reply-secondary` → `assistant-panel-reply-primary` with `aria-label`/`title` = `submitLabel`), then HEAD's `assistant-panel-reply-errors` list.

  Result: one root element in the normal-composer branch; the two interaction branches still replace the composer entirely and never render `assistant-panel-composer-box`. The auto-merged `syncComposerTextareaHeight` calls and `regionEquality`'s `interactionFlow` / `resources` / `resourceMenu` / `errors` / `sendAdmissionRevision` / `interactionBatch` fields all stay.

**4d. `addon/content/shared/assistant/assistant-panel-shared.css` (1 conflict).** In `.assistant-panel-reply-footer .assistant-panel-reply-controls`, delete HEAD's block (`grid-column`, `grid-row`, the comment, `display: flex`, `flex-wrap: nowrap`, `gap: 4px`, `width: 100%`) and keep `dev`'s `display: flex; flex-wrap: nowrap;`. The lines after the marker (`align-items: center; gap: 4px; flex: 1 1 auto; min-width: 0; overflow: hidden;`) are already `dev`'s and auto-merge. HEAD's `grid-column` / `grid-row` / `width: 100%` are meaningless in `dev`'s flex footer.

**4e. Rewrite the two Pi child pages to `dev`'s child-page shape.** `dev` never created Pi pages, so they still carry HEAD's pre-redesign markup (static `.asst-conversation-overlay-menu`, no header card, no scroll-to-bottom).

- `addon/content/sidebar/pi-conversations.html` := `git show dev:addon/content/sidebar/acp-chat.html` with `data-source="acp-chat"` → `data-source="pi-conversations"`.
- `addon/content/sidebar/pi-skill-runs.html` := `git show dev:addon/content/sidebar/acp-skill-run.html` with `data-source="acp-skills"` → `data-source="pi-skill-runs"`.

  This yields the `asst-header-card` wrapper, the removal of the static view-mode overlay, and the `[data-role="scroll-to-bottom"]` button, while keeping each page's `katex` link position and `asst-empty-state` hidden class exactly as `dev` has it for the corresponding ACP page. `assistantWorkspaceAcpChild.js` then resolves `elements.viewMode` to `null` (no `[data-role="view-mode"]`, no overlay menu) so `renderStaticChrome` skips `ViewModeToggle`, and `elements.scrollToBottom` resolves so the transcript renderer's `syncScrollToBottomButton` works. Conversation view mode is reached through the toolbar display popover instead.

**4f. `src/hooks.ts` (1 conflict).** Both blocks are needed at the top of `onShutdown`. Keep `dev`'s announcement block first, then HEAD's Pi block:

```ts
const announcement = releaseAnnouncement;
releaseAnnouncement = undefined;
literatureMigrationOnboarding?.shutdown();
announcement?.close();

const piLifecycle = …   // HEAD's block, unchanged
```

The auto-merged deletion of the later duplicate `literatureMigrationOnboarding?.shutdown();` (before `literatureMigrationOnboarding = null;`) is correct — leave it.

**4g. `src/hooks.ts` and `zotero-plugin.config.ts` sanity.** No further edits. `dev`'s new esbuild entry for `src/synthesis/standaloneTopicSlidesApp.ts` needs no `define`: its import graph (`synthesisWorkbenchI18nContract`, `synthesisWorkbenchWireContract`, `regionEquality`, `topicTimelineRenderer`, `citationGraphVisualRules`, `synthesisCitationGraphWindow`, `DigestModal`, `narrowing`, `values`, `TopicSlidesView`, `slideLayoutEngine`, `topicSlidesCompiler`) contains zero `__debug_mode__` / `__PI_RUNTIME_ENABLED__` / `__PI_RUNTIME_CAPACITY__` references. Change only its `outfile` from the hardcoded `".scaffold/build/addon/content/synthesis/topic-slides-export.bundle.js"` to `distFile("addon/content/synthesis/topic-slides-export.bundle.js")` so it relocates with every other entry under `ZOTERO_PLUGIN_DIST`.

### Step 5 — Resolve the remaining non-UI source conflicts

- `scripts/run-zotero-compatibility-worker.ts` — union: keep **both** `"tests/mock-skillrunner"` and `"tests/runtime"` in the `createDirectoryLink` list (base has neither; HEAD adds both, `dev` adds `mock-skillrunner`). HEAD's E2E tests import `tests/runtime` helpers; `dev`'s fixture needs `mock-skillrunner`.
- `tests/zotero-host/131-zotero-compatibility-fixture.test.ts` — same union in its `fs.mkdir` list. `dev`'s `fulltextFixture` block auto-merges.

### Step 6 — Resolve `tests/assistant/192-assistant-workspace-chrome-components.test.ts`

`dev` rewrote the chrome suites against the new DOM; HEAD added Pi suites plus a few tests against the old DOM. Resolve as: **take `dev`'s file**, then re-apply HEAD's Pi-bearing tests and drop HEAD's tests that pin the replaced chrome.

Conflict hunks:
- Banner hunk: keep `dev`'s `it("renders dual-state collapsed and expanded banner views with metadata, indicators, and notice")`. **Add** HEAD's `it("opens the source picker from the banner without changing other actions")` into `dev`'s `describe("BannerRegion")` (it clicks `.assistant-panel-action-new-conversation` and `.assistant-panel-action-connect`, both still emitted by `BannerActionButton` as `assistant-panel-action assistant-panel-action-<name>`, and expects `[["open-conversation-menu", {}], ["connect", { groupId: "old" }]]`). **Drop** HEAD's `it("renders title, subtitle, meta pills, notice, badge, and indicators")` — superseded.
- Details hunk: keep `dev`'s `it("honors collapsed: true sections and copies path/json fields via delegated handler")` **and** add HEAD's `it("keeps the export action inside the preserved drawer subtree")` and `it("emits the task restart consent action without replacing the drawer")`.

Re-apply verbatim from HEAD (append at end of file, after `dev`'s last `describe`):
- `describe("Pi Conversation managed chrome identity")` (3 `it`s)
- `describe("Reply region multi-question interaction flow")` (10 `it`s)
- inside `describe("ContextDrawerRegion")`: `it("fails closed when a destructive action has no confirmation channel")` — `dev`'s `renderContextDrawer(mount, selection, onAction)` has the same 3-arg signature.

Drop these HEAD-only tests (each pins DOM that `dev` replaced):
- `ToolbarRegion > renders start and end groups with action buttons` (asserts 3/1 children; `dev`'s lazy display popover gives 2/2)
- `ToolbarRegion > renders display mode as a radiogroup with roving tabindex` (now inside the popover)
- `BannerRegion > emits context actions on click` (`.assistant-panel-context-actions` no longer exists)
- `PlanRegion > renders the header summary and plan entries` (plan is now a collapsible dock)
- `ReplyRegion > renders controls and the usage gauge` (`.assistant-panel-reply-controls select` replaced by composer popovers)

Add these imports to `dev`'s import block (none are currently imported there):
```ts
import {
  assertRegionSubtreesPreserved,
  captureRegionSubtrees,
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
  subtreeNodes,
} from "../helpers/sidebarDomEnv";           // extend the existing import
import {
  createAssistantWorkspaceUnownedScope,
  createLoadingTranscriptRegion,
  createReadyTranscriptRegion,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import {
  createAssistantWorkspaceTranscriptPage,
  transcriptPageMetadata,
} from "../../src/modules/assistant/publication/assistantWorkspaceTranscriptPublication";
```
Everything else the two appended suites need (`createAssistantWorkspaceAcpChildHarness`, `assistantWorkspaceTestPage`, `assistantWorkspaceTestPublication`, `projectAssistantWorkspacePanel`, `h`, `render`, `ReplyRegion`) is already imported by `dev`'s block. Keep HEAD's `piOwner.source as unknown as "acp-chat"` cast in `createPiChildHarness` — `tests/helpers/assistantWorkspaceAcpChildHarness.ts` is unchanged on both sides and its source union still excludes Pi.

### Step 7 — Resolve the remaining test conflicts

- `tests/runtime/164-runtime-platform-services.test.ts` — union both import statements: HEAD's `startLongLivedProcess` + `windowsStdioBridgeService` test seeds, and `dev`'s `RELEASE_REPOSITORY_URL` / `resolveAnnouncementStar`. `dev`'s `import { repository } from "../../package.json"` auto-merges.
- `tests/runtime/57-backend-manager-risk-regression.test.ts` — take **HEAD's** `assert.sameMembers(presets.map(p => p.id), [ …38 ids… ])`. `src/modules/acp/chat/acpBackendPresets.ts` is unchanged by both sides and exports exactly those 38 ids; HEAD's exact-set assertion is strictly stronger than `dev`'s uniqueness + 29-id `includeMembers`.
- `tests/synthesis/125-synthesis-tab-ui.test.ts` (3 conflicts) — take **`dev`'s** side for all three: `expectedRows = own[scenario.key][scenario.list].length`, `const initialRows = visibleRows(); assert.isAbove(initialRows.length, 0);`, and `assert.deepEqual(visibleRows(), initialRows)` in the loop and after invalidation. Then delete the three now-unused `expectedVisibleCount:` lines from the scenario table (they auto-merged from HEAD and nothing reads them). `dev`'s identity assertions are stronger than HEAD's length assertions, and the merged corpus equals `dev`'s, so `expectedRows` is 1 / 1 / 2 — the same values HEAD hardcoded.
- `tests/tooling/194-research-bundle-service.test.ts` — take **`dev`'s** side (save/restore `isWin`/`isMac`/`isLinux`, set inside `try`). HEAD's one-line `Object.assign(Zotero, { isWin: true })` leaks platform flags into later tests and is subsumed.
- `tests/workflows/109-workflow-result-context.test.ts` (2 conflicts) — take **`dev`'s** side for both; `dev` converts both Windows tests to the save/restore form.
- `tests/zotero/compatibility/xpi/suite.test.ts` (7 conflicts) — take **HEAD's** side for all seven. HEAD's file is a superset (`lifecycleStep`, `emitXpiPhase`, content-channel install, PI-06 chains, legacy seed, Pi upgrade verification) and `dev`'s diff is prettier reformatting plus `assert.notEqual(previousVersion, candidateVersion)`, which HEAD deliberately replaced with `previousVersion` / `candidateVersion` reporting and `assert.equal(installedAddon.version, candidateVersion)`. Do **not** re-add `notEqual`.
- `tests/zotero/e2e/full/300-lisongtao-gold.zotero.test.ts` — take **`dev`'s** side (`.retrieval-source-badge` + `expectedSources`). `src/synthesis/components/RetrievalExplorer.tsx` is `dev`-only changed and now renders `<span class="badge blue retrieval-source-badge">` instead of `<div class="retrieval-source">`.

### Step 8 — Post-resolution regeneration and the two deliberate test removals

1. `npm run build:help-docs` then `npm run check:help-docs`.
2. `npm run render:host-bridge-content` then `npm run check:host-bridge-content`. Expected `git status` delta: `addon/content/host-bridge-skills/manifest.json`, `.../zotero-library-agent/references/workflow-catalog.md`, and the seven `.../assets/runner.json` files. If anything else changes, stop and report — that indicates surface drift.
3. In `tests/ui/309-assistant-workspace-layout.test.ts`, delete the `for (const controlCount of [2, 3]) { it(\`fills the reply control row with ${controlCount} equal columns\`, …) }` block. It pins HEAD's equal-column grid composer, which Step 4d replaced with `dev`'s content-sized flex footer; `dev`'s composer is covered by `tests/assistant/192`'s `renders unified composer popover controls and the usage gauge`. Keep the frame-count, lane/source geometry, overflow and focus-visible tests — those pin HEAD's tab layout, which survives.
4. In `docs/components/assistant-sidebar-panel-ui-ssot.md` (auto-merged), correct the one sentence that places conversation view mode at `[data-role="view-mode"]` in the slim top toolbar: no such element exists. Name the toolbar display popover (`[data-assistant-toolbar-popover="display"]`) instead. This is the only doc edit.

## Critical files & anchors

- `src/sidebar/assistantWorkspaceAcpChild.js` — shared child runtime for all five pages; auto-merges cleanly with both HEAD's Pi owner/approval branches (7 `pi-conversations` hits) and `dev`'s `elements.viewMode` / `elements.scrollToBottom` lookups. Read before rewriting the Pi HTML in 4e.
- `src/shared/assistantWorkspaceSourceRegistry.ts` — HEAD-only SSOT for the two lanes / five sources; `assistant-workspace.html`, `assistant-workspace.css` and `assistantWorkspaceShell.js` are HEAD-only and must not be touched. `set-chat-display-mode` is declared only for `acp-chat` and `skillrunner`, but no code path validates a panel action against `descriptor.actions`, so emitting the view-mode action for all sources is safe.
- `src/sidebar/components/BannerRegion.tsx` — `dev` 1005 lines vs HEAD 227; `props.onAction` appears 17 times and must all become the wrapped `onAction`.
- `src/sidebar/components/ReplyRegion.tsx` — HEAD 968 lines vs `dev` 339; the interaction early-returns and the composer-box wrapper must coexist in one component.
- `src/modules/assistant/publication/assistantWorkspacePublicationCoordinator.ts` — `dev`-only change (`PreparedPublication`, `publish()` returns the posted publication). Auto-merges; `tests/acp/184` still reads `regionRevision` off `publishRegion`'s result and `assistantWorkspacePublicationHost.ts` still reads `deliverySequence` off `waitForPostedPublication`'s result, both of which `dev`'s version returns.

## Verification

Run from the worktree root. **`npm run build` is unavailable** — its first step is the sidecar freshness gate that Step 1 leaves red by design. Use the type checks directly.

Type / ownership / full Node suite:
```
npx tsc --noEmit
npx tsc --noEmit -p tsconfig.sidebar.json
npx tsc --noEmit -p tsconfig.dashboard.json
npx tsc --noEmit -p tsconfig.synthesis.json
npx tsx scripts/run-node-test-shards.ts --list          # must exit 0
npm run test:node
```

Targeted, one mocha invocation per file (this is the correct form — `npm run test:node -- <file>` appends to the whole shard instead of filtering):
```
npx tsx node_modules/mocha/bin/mocha "tests/assistant/192-assistant-workspace-chrome-components.test.ts" --require tests/setup/zotero-mock.ts --timeout 10000 --exit
npx tsx node_modules/mocha/bin/mocha "tests/assistant/200-assistant-region-collapse.test.ts" "tests/assistant/260-assistant-workspace-source-registry.test.ts" "tests/assistant/258-pi-workspace-publication.test.ts" "tests/assistant/261-user-interaction-contract.test.ts" --require tests/setup/zotero-mock.ts --timeout 10000 --exit
npx tsx node_modules/mocha/bin/mocha "tests/acp/97-acp-ui-smoke.test.ts" "tests/acp/184-assistant-workspace-publication-data-plane.test.ts" --require tests/setup/zotero-mock.ts --timeout 10000 --exit
npx tsx node_modules/mocha/bin/mocha "tests/synthesis/125-synthesis-tab-ui.test.ts" --require tests/setup/zotero-mock.ts --timeout 10000 --exit
npx tsx node_modules/mocha/bin/mocha "tests/runtime/57-backend-manager-risk-regression.test.ts" "tests/runtime/164-runtime-platform-services.test.ts" "tests/tooling/194-research-bundle-service.test.ts" "tests/workflows/109-workflow-result-context.test.ts" "tests/zotero-host/131-zotero-compatibility-fixture.test.ts" "tests/tooling/ci-gate.test.ts" "tests/tooling/test-rust-profile.test.ts" --require tests/setup/zotero-mock.ts --timeout 10000 --exit
npx tsx scripts/run-node-test-shards.ts --shard ui    # needs Playwright Chromium; runs tests/ui/309
```

Governance:
```
npm run check:localization-governance
npm run check:help-docs
npm run check:host-bridge-content
npm run check:host-bridge-doc-sync
```

New-behavior proof (concrete input → observable output), beyond build and existing suites:
1. **Fusion proof** — the single `tests/assistant/192` run must show, in one process: `dev`'s `renders dual-state collapsed and expanded banner views…` (collapsed + expanded `[data-banner-view]` nodes present), `dev`'s `renders unified composer popover controls and the usage gauge` (`.assistant-panel-composer-box` + `[data-assistant-composer-selector="mode"]` present), HEAD's `opens the source picker from the banner…` (clicking `.assistant-panel-action-new-conversation` emits `open-conversation-menu` with `{}` while `connect` keeps `{ groupId: "old" }`), HEAD's `Pi Conversation managed chrome identity` (Pi owner projection + region subtrees preserved across a transcript stream), and HEAD's `Reply region multi-question interaction flow` (a `collecting` batch replaces `.assistant-panel-reply-input` with `.assistant-panel-reply-interaction`). All five passing together is the observable statement that `dev`'s style and HEAD's Pi behavior coexist.
2. **Tab-layout proof** — `tests/ui/309` must still report exactly five `iframe.assistant-frame` ids including `assistant-frame-pi-conversations` / `assistant-frame-pi-skill-runs`, two equal-width lane buttons, the source row below the lane row, no vertical overflow at 460 px and 360 px in light and dark, and a `:focus-visible` outline on the first Tab stop; and `addon/content/sidebar/pi-skill-runs.html` must report `data-source === "pi-skill-runs"` with `> 0` `main [data-role]` elements — now from the rewritten `dev`-shaped page.
3. **Sidecar gate, expected red** — `npx tsx scripts/synthesis/check-synthesis-sidecar-runtime-freshness.ts` must fail with `build_fingerprint_mismatch` on all seven targets. Report the JSON and the remediation command; do not dispatch, do not push.

Visual limit to report: no Playwright render of a child panel exists (`tests/ui/309` mounts the shell page only; child regions are covered by jsdom). Pixel-level review of the fused child chrome is not automated — say so rather than claiming it.

## Assumptions & contingencies

- **Sidecar policy (user-selected):** stop at the failing freshness check and report. No push, no `prebuild:synthesis-sidecar:dispatch`, no `sync`. The merge itself is complete and verifiable with typecheck plus Node suites.
- **Verification depth (user-selected):** typecheck + `--list` + full `npm run test:node` + the touched files. No Zotero runtime, no `npm test`, no Rust.
- **Merge commit:** left uncommitted (`--no-commit`) per the repo rule against committing without an explicit request.
- If a re-applied HEAD test in `tests/assistant/192` fails because a selector is genuinely absent from `dev`'s component, do not weaken the assertion — confirm absence with `grep` in `dev`'s component file, delete that single test, and record it in the report. The five tests listed for dropping in Step 6 are already decided; anything beyond that list is new information and must be reported.
- If `npm run render:host-bridge-content` changes files outside the three groups listed in Step 8.2, stop and report instead of committing the delta.
- If `--list` reports duplicate or unassigned test files after the merge, stop and report — shard assignment is directory-based and both colliding pairs (`tests/ui/309-*`, `tests/dashboard/254-*`) are distinct paths, so this should not occur.
- `tmp/schema-dump.mjs` is tracked and auto-merges; leave it as merged.
