# Tasks: Add Topic Synthesis Slides Mode and Isolated Slides Export

## 1. Zero-Protocol-Change Projection & Dynamic Slides Compiler

- [x] 1.1 Extend `src/synthesis/components/reader/narrowing.ts` to project existing optional Topic protocol fields (`claim.scope`, `claim.applicability`, `claim.limitations`, `claim.confidence` fallback; `timeline_events.events[].phase` and `historical_role`) without altering any schema, and verify `tsc --noEmit -p tsconfig.synthesis.json` passes.
- [x] 1.2 Implement the pure dynamic 16:9 slide compiler in `src/synthesis/components/reader/slides/topicSlidesCompiler.ts` (skipping absent optional sections, paginating dense sections, and aggregating per-slide `sourceRefs`) together with compiler unit tests in `tests/synthesis/260-synthesis-reader-region.test.ts`, and verify the test suite passes.

## 2. Hosted Dual-Mode Slides View & Styling

- [x] 2.1 Build `src/synthesis/components/reader/slides/TopicSlidesView.tsx` and Gecko 115-compatible `addon/content/synthesis/slides.css` (linked in `addon/content/synthesis/index.html`) supporting fixed `1920x1080` scaled slides, keyboard/edge navigation, slide overview (`G`), slide-scoped Evidence drawer (`E`) opening `DigestModal`, Report + Concept overlay (`M`), Discovery drawer (`D`), and 16:9 landscape `@media print` pagination, and verify Slides UI tests in `tests/synthesis/260-synthesis-reader-region.test.ts` pass.
- [x] 2.2 Wire hosted-only dual-mode switching (`Reading` default / `Slides`) and the `Export Slides` toolbar action in `src/synthesis/components/reader/ReaderRegion.tsx` via the host-injected `renderSlidesView` callback from `src/synthesis/synthesisWorkbenchChromeRenderer.ts`, and verify hosted mode toggling and standalone HTML omission assertions in `tests/synthesis/260-synthesis-reader-region.test.ts` pass.

## 3. Isolated Standalone Topic Slides Export & Localization

- [x] 3.1 Register `exportTopicSlidesHtml` and `SynthesisWorkbenchTopicSlidesExportEnvelope` across `src/shared/synthesisWorkbenchWireContract.ts`, `src/modules/synthesis/uiModel.ts`, `src/synthesis/synthesisWorkbenchApp.ts`, and `src/synthesis/components/registry/registryTypes.ts`, implement `exportTopicSlidesHtml` (`*-topic-slides.html`) in `src/modules/synthesis/workbench/synthesisWorkbenchTab.ts`, and verify export command contract tests in `tests/synthesis/125-synthesis-tab-ui.test.ts` pass.
- [x] 3.2 Add the standalone slides entry `src/synthesis/standaloneTopicSlidesApp.ts` and esbuild target `topic-slides-export.bundle.js` in `zotero-plugin.config.ts`, and verify standalone mounting and local `DigestModal` tests in `tests/synthesis/260-synthesis-reader-region.test.ts` pass.
- [x] 3.3 Add the 24 slides mode and export localization keys to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files, and verify `npm run check:localization-governance` passes.

## 4. Cross-Module Integration & Isolation Verification

- [x] 4.1 Verify full TypeScript compilation (`tsc --noEmit` and `tsc --noEmit -p tsconfig.synthesis.json`), lint/format checks (`eslint` and `prettier --check`), and esbuild bundle-graph isolation confirming `standaloneTopicApp.ts` excludes all slides modules while `standaloneTopicSlidesApp.ts` excludes `ReaderRegion`, `sections.tsx`, `GraphRegion`, `TimelineIsland`, and `EvidenceDrawer`.

## Workflow follow-up

- Review the generated OpenSpec artifacts (`proposal.md`, `design.md`, `specs/*/spec.md`, `tasks.md`) and archive the change once ready (e.g., via `openspec-finalize` or `openspec-archive-change`).
