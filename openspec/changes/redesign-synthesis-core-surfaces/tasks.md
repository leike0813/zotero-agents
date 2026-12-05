# Tasks: Redesign Synthesis Core Surfaces

## 1. Synthesis Home (`HomeRegion` & `RetrievalPanel`)

- [ ] 1.1 Refactor `src/synthesis/components/HomeRegion.tsx`, `src/synthesis/components/RetrievalPanel.tsx`, and the Home CSS block in `addon/content/synthesis/styles.css` to render the 4-cell semantic Library Overview KPI strip (responsive 4-col / 2×2 with tab navigation), side-by-side low-noise Sync & Semantic Retrieval service cards sharing the single always-visible `Preferences` entry, full 5-strategy WebDAV conflict resolution `<dialog>` (`keep_local`, `save_remote_copy`, `clear_after_manual_edit`, `use_remote`, `mark_needs_attention`), all retrieval maintenance commands (`build`, `retry`, `continue`, `cancel`), and the bounded (≤ 8) Focused Topics grid (preserving source-material wording and stable `Update` button label while enforcing zero hidden runtime details); update/verify `tests/synthesis/253-synthesis-home-region.test.ts` and `tests/synthesis/285-synthesis-retrieval-home-region.test.ts` pass.

## 2. Topics & Topic Graph (`TopicsRegion`, `topicsControls`, `TopicGraphPanel`)

- [ ] 2.1 Refactor `src/synthesis/components/TopicsRegion.tsx`, `src/synthesis/components/topicsControls.tsx`, and the Topics CSS block in `addon/content/synthesis/styles.css` to standardize the fixed `.zs-panel-header` (segmented `Grid` / `List` / `Graph` switcher, `Create Topic`, deleted-topic cleanup), compact filter/sort toolbar, and low-noise anti-squeeze Grid & List cards/rows while strictly preserving `useWindowedRows` / `useWindowedGridRows` virtualization, `planned` / `stale` lifecycle workflow actions, and stable `Update` labels; update/verify `tests/synthesis/254-synthesis-topics-region.test.ts` and `tests/synthesis/257-synthesis-windowed-rows.test.ts` pass.
- [ ] 2.2 Refactor `src/synthesis/components/TopicGraphPanel.tsx` and its styles in `addon/content/synthesis/styles.css` to align its 3-mode bar (`hierarchy` / `neighborhood` / `unplaced`), 4 relation-type legend badges, right inspector pane, and bounded open-only inline relation review queue to the low-noise desktop console system while preserving terminal-entry exclusion; verify `tests/synthesis/254-synthesis-topics-region.test.ts` passes.

## 3. Vector Search (`RetrievalExplorer` & `RetrievalMaintenance`)

- [ ] 3.1 Refactor `src/synthesis/components/RetrievalExplorer.tsx`, `src/synthesis/components/RetrievalMaintenance.tsx`, and their styles in `addon/content/synthesis/styles.css` to standardize the fixed `.zs-panel-header` (segmented `Semantic Search` / `Indexed Content` switcher + independent `Preferences` entry), clean query bar (`Papers` / `Topics` toggle + cursor pagination), anti-squeeze indexed-content browse table with inline expandable fragment slices, localized error-code status banners, and collapsible maintenance panel under L0–L4 single-scroll ownership; verify `tests/synthesis/287-synthesis-retrieval-explorer.test.ts` and `tests/synthesis/288-synthesis-retrieval-maintenance.test.ts` pass.

## 4. Concepts (`ConceptsRegion`)

- [ ] 4.1 Refactor `src/synthesis/components/ConceptsRegion.tsx` and its styles in `addon/content/synthesis/styles.css` to standardize the fixed `.zs-panel-header` and toolbar (search, status filter, concept-overlay toggle, stale-cache notice, batch selection/delete bar), apply anti-squeeze columns to `.concept-table-wrap` as the single primary scroll region while keeping bounded alias chips (≤ 3 + `+N` overflow disclosure) and snapshot-refresh focus/scroll preservation, and refine the bounded (`max-height: 42%`) collapsible inline concept review panel with merge-target selector and queue pagination; update/verify `tests/synthesis/255-synthesis-concepts-region.test.ts` and `tests/synthesis/125-synthesis-tab-ui.test.ts` pass.
- [ ] 4.2 Add any newly needed localized labels (if introduced by clarified controls) atomically to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files, advance the coordinated hosted UI revision in `addon/content/synthesis/index.html`, and update `docs/synthesis-layer/workbench-ui.md` for Home, Topics/TopicGraph, Retrieval Explorer, and Concepts; verify `npm run check:localization-governance` passes.

## 5. Cross-Cutting Integration Verification

- [ ] 5.1 Run type, format, lint, localization, and Gecko 115 static CSS checks (`npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, `npm run check:localization-governance`, ESLint/Prettier on modified files, and Gecko 115 forbidden-CSS audit) and verify zero errors.
- [ ] 5.2 Run affected Node test domains (`npm run test:node:synthesis`, `npm run test:node:ui`, `npm run test:node:ui:harness`) and verify full pass.
- [ ] 5.3 After build preflight and plugin build, run Zotero UI regression (`npm run test:zotero:ui`) and verify Home, Topics/TopicGraph, Vector Search, and Concepts light/dark rendering and narrow-viewport anti-squeeze behavior on Zotero 7/9/10 hosts.

## Workflow follow-up

- Archive `redesign-synthesis-core-surfaces` after implementation and review requirements are satisfied.
- Proceed to `redesign-synthesis-heavy-surfaces-and-exports` once Phase 2 is merged.
