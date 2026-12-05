# Tasks: Redesign Synthesis Heavy Surfaces and Offline Exports

## 1. Topic Detail Reader & Artifact Reader (`reader/*`)

- [ ] 1.1 Refactor `src/synthesis/components/reader/{ReaderRegion,sections,ArtifactReader,EvidenceDrawer,DigestModal,TimelineIsland}.tsx`, Reader CSS in `addon/content/synthesis/styles.css`, and shared token polish in `addon/content/shared/topicTimeline.css` (only if needed) to unify the low-noise research workbench hierarchy while strictly preserving `.zs-back-link` first in the fixed panel header, originating-tab sidebar highlight, all structured review sections (`overview` through `report` + standalone `citation_graph`), stable first-open Topic Report frame/outline/scroll-body DOM identity, `markdown-it` + `KaTeX` readability, full-height horizontally resizable `EvidenceDrawer`, high-contrast baseline-aligned bottom timeline pins with time coordinates below baseline, concept overlays, and `DigestModal` representative image + stale/unavailable states; verify `tests/synthesis/260-synthesis-reader-region.test.ts`, `tests/synthesis/286-synthesis-reader-similarity.test.ts`, and `tests/synthesis/287-synthesis-readonly-topic.test.ts` pass.

## 2. Citation Graph (`graph/*`)

- [ ] 2.1 Refactor `src/synthesis/components/graph/GraphRegion.tsx` and Graph CSS in `addon/content/synthesis/styles.css` (leaving `[data-role="synthesis-main"]` persistent WebGL mount and `sigmaIsland.ts` lifecycle/disposal untouched) to modernize the search/filter bar (explicit `Search` / `Clear`), clear separation of cache rebuild / incremental refresh vs layout rebuild actions, non-blocking continuation-page indicator, Gecko-safe floating zoom/layout controls, combined size/halo/direction legend, and right node/edge inspector drawer (preserving hidden-target citation evidence and Open Zotero Item); verify `tests/synthesis/256-synthesis-graph-region.test.ts` and `tests/synthesis/275-synthesis-citation-graph-crash-journal.test.ts` pass.

## 3. Index / Registry, Canonical Revision Workbench & Index Review Drawer (`registry/*`)

- [ ] 3.1 Refactor `src/synthesis/components/registry/{RegistryRegion,RegistryTables,controls}.tsx` and Index CSS in `addon/content/synthesis/styles.css` to apply unified fixed `.zs-panel-header`, segmented `all` / `library` / `referenced` scope tabs, coverage and 6-state binding filter bar, sidecar cache status pill + explicit Refresh / Advanced Matching controls, anti-squeeze measured virtualized parent + expanded-reference rows (preserving 4-artifact icons, shared 5-star rating alignment, and visible-row anchor stability), and fixed bottom icon pagination bar; verify `tests/synthesis/153-synthesis-index-harness.test.ts`, `tests/synthesis/257-synthesis-windowed-rows.test.ts`, and `tests/synthesis/125-synthesis-tab-ui.test.ts` pass.
- [ ] 3.2 Refactor `src/synthesis/components/registry/{CanonicalRevisionWorkbench,IndexReviewDrawer}.tsx` and their styles in `addon/content/synthesis/styles.css` to apply unified flat toolbar, alphabetical jump bar, multi-select merge picker, pending-queue banner, anti-squeeze windowed table, edit/compare drawer, and review drawer styling without modifying pending-queue mutation semantics or row-measurement hooks; verify `tests/synthesis/153-synthesis-index-harness.test.ts` and `tests/synthesis/259-synthesis-review-center-region.test.ts` pass.

## 4. Tags & Review Center (`TagsRegion`, `reviewCenter/*`)

- [ ] 4.1 Refactor `src/synthesis/components/TagsRegion.tsx` and Tags CSS in `addon/content/synthesis/styles.css` to unify the fixed `.zs-panel-header` (`Controlled Vocabulary` / `Staged Inbox` segmented switch, compact/comfortable density toggle, vocabulary validate/export/bootstrapper actions), anti-squeeze measured windowed `.tags-table-wrap` (single L3 primary scroller), inline edit & validation warning states, expandable metadata rows, staged bulk promote/discard/clear toolbar, and bounded (`max-height: 45%`) conflict-preview import panel; verify `tests/synthesis/258-synthesis-tags-region.test.ts` and `tests/synthesis/257-synthesis-windowed-rows.test.ts` pass.
- [ ] 4.2 Refactor `src/synthesis/components/reviewCenter/{ReviewCenterRegion,ReviewTargetPicker}.tsx` and Review Center CSS in `addon/content/synthesis/styles.css` to unify the 3-domain segmented tabs (`Reference Match` / `Concepts` / `Topic Graph`), `open` / `accepted` / `all` terminal filter pills, sticky queued-batch bar (`Apply Pending` / `Clear Pending`), anti-squeeze rows preserving all 6 reference decision actions (`reverse_accept`, `manual_target`, etc.) and cluster merge evidence cards, and Gecko 115-safe anchored `ReviewTargetPicker` overlay styling; verify `tests/synthesis/259-synthesis-review-center-region.test.ts` passes.

## 5. Offline Standalone Exports Parity & Documentation

- [ ] 5.1 Audit and align `src/synthesis/standaloneTopicApp.ts`, `src/synthesis/standaloneGraphApp.ts`, and shared Reader/Graph/Standalone rules in `addon/content/synthesis/styles.css` so both `standaloneTopicExport` and `standaloneGraphOnly` render cleanly in light and dark modes without hosted shell/chrome dependencies or broken tokens, keep source and built-in graph templates synchronized, advance the coordinated hosted UI revision in `addon/content/synthesis/index.html`, and update `docs/synthesis-layer/workbench-ui.md` (and any additive 11-locale i18n keys if introduced); verify `tests/synthesis/287-synthesis-readonly-topic.test.ts`, `tests/synthesis/256-synthesis-graph-region.test.ts`, and `npm run check:localization-governance` pass.

## 6. Cross-Cutting Integration Verification

- [ ] 6.1 Run type, format, lint, localization, and Gecko 115 static CSS checks (`npx tsc --noEmit -p tsconfig.synthesis.json`, `npx tsc --noEmit`, `npm run check:localization-governance`, ESLint/Prettier on modified files, and Gecko 115 forbidden-CSS audit) and verify zero errors.
- [ ] 6.2 Run full affected Node test domains (`npm run test:node:synthesis`, `npm run test:node:ui`, `npm run test:node:ui:harness`) and verify full pass.
- [ ] 6.3 After build preflight and plugin build, run Zotero UI regression (`npm run test:zotero:ui`) and verify Reader, Citation Graph (including tab-switch WebGL persistence), Index + Canonical Revision Workbench, Tags, Review Center, and exported standalone Topic/Graph HTML in light and dark modes on Zotero 7/9/10 hosts.

## Workflow follow-up

- Archive `redesign-synthesis-heavy-surfaces-and-exports` after implementation and review requirements are satisfied.
- Verify all archived specs and final commit state.
