# Proposal: Add Topic Synthesis Slides Mode and Isolated Slides Export

## Why

The Topic Synthesis detail view presents structured synthesis sections (Overview, Taxonomy, Claims, Compare / Improvement Dimensions, Future Directions, Coverage, Discovery, and Report) as a tabbed workbench optimized for reference lookup rather than guided reading or briefing. When reviewing a topic with dozens of source papers, users lack a narrative, presentation-paced view that introduces one conclusion per frame while keeping paper evidence, full report text, and concept definitions one click away.

At the same time, the existing Topic Artifact data protocol (`TopicArtifact` / `TopicDetailProjection`) already contains all structured information needed to drive a presentation deck without schema changes, and users need an independent offline slides export that stays strictly isolated from the standard Topic HTML export so neither bundle inflates or leaks controls into the other.

## What Changes

- **Zero-protocol-change dynamic slides compiler & projection enrichment (`topic-synthesis-detail-ui`)**:
  - Extend `src/synthesis/components/reader/narrowing.ts` to project already-existing optional Topic protocol fields (`claim.scope`, `claim.applicability`, `claim.limitations`, `claim.confidence` fallback, `timeline_events.events[].phase`, and `historical_role`) without changing any backend schema or storage contract.
  - Add a pure frontend slide compiler (`src/synthesis/components/reader/slides/topicSlidesCompiler.ts`) that compiles any `TopicDetailProjection` into a fixed-frame 16:9 (`1920x1080`) conclusion-driven slide deck, skipping absent sections, bounding card density per slide to prevent internal scrolling, and aggregating per-slide `sourceRefs`.
- **Hosted dual-mode Topic Detail (`topic-synthesis-detail-ui`)**:
  - Preserve the existing tabbed reading mode as the default view in `ReaderRegion.tsx`.
  - Add a hosted-only mode switch (`Reader` / `Slides`) and `Export Slides` action in `TopicDetailToolbar`, injecting `TopicSlidesView` through a host-supplied render callback (`renderSlidesView`) from `synthesisWorkbenchChromeRenderer.ts` so standard standalone Topic HTML exports never import slide code or styles.
  - Deliver `TopicSlidesView.tsx` and dedicated Gecko 115-compatible `addon/content/synthesis/slides.css` (linked from `addon/content/synthesis/index.html`) supporting responsive 16:9 canvas scaling, keyboard and edge-click navigation, slide overview modal (`G`), slide-scoped Evidence drawer (`E`) opening `DigestModal`, full Report + Concept overlay modal (`M`), Discovery candidate drawer (`D`), and 16:9 landscape `@media print` pagination.
- **Strictly isolated standalone Topic Slides export (`synthesis-tab-ui`, `synthesis-workbench-ui`)**:
  - Register and implement the host command `exportTopicSlidesHtml` (`SynthesisWorkbenchHostCommandName`) and export envelope `SynthesisWorkbenchTopicSlidesExportEnvelope` across wire contract, UI model, workbench app, registry action types, and `synthesisWorkbenchTab.ts`.
  - Add an independent esbuild entry `src/synthesis/standaloneTopicSlidesApp.ts` -> `addon/content/synthesis/topic-slides-export.bundle.js` in `zotero-plugin.config.ts` that mounts only `TopicSlidesView` and `DigestModal` with embedded digests, concepts, and localized messages (default filename `*-topic-slides.html`).
  - Enforce bidirectional export isolation: standard Topic HTML export (`exportTopicDetailHtml` / `standaloneTopicApp.ts`) contains zero slide controls, slide runtime modules, or `slides.css`; standalone Topic Slides export (`exportTopicSlidesHtml` / `standaloneTopicSlidesApp.ts`) contains zero tabbed reader modules (`ReaderRegion`, `sections.tsx`, `TimelineIsland`, `EvidenceDrawer`) or `GraphRegion` citation-graph code.
- **Localization & regression verification (`synthesis-tab-ui`, `topic-synthesis-detail-ui`)**:
  - Add 24 localization keys across `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files.
  - Add unit, UI, and export-contract tests in `tests/synthesis/260-synthesis-reader-region.test.ts` and `tests/synthesis/125-synthesis-tab-ui.test.ts`.

## Capabilities

### New Capabilities

<!-- None: this change extends existing Topic Detail, Synthesis Tab export/i18n, and Workbench build-composition capabilities. -->

### Modified Capabilities

- `topic-synthesis-detail-ui`: Add hosted-only dual-mode switching (default Reader mode + 16:9 Slides presentation mode compiled from the unchanged Topic protocol), slide-scoped evidence/report/discovery drawers, and keep standard Topic HTML export free of slides controls and assets.
- `synthesis-tab-ui`: Add the `exportTopicSlidesHtml` host command, `SynthesisWorkbenchTopicSlidesExportEnvelope`, independent offline slides export mode (`*-topic-slides.html`) with strict bidirectional isolation from standard Topic HTML export, and corresponding host/export i18n messages.
- `synthesis-workbench-ui`: Extend offline build composition requirements to include standalone Topic Slides export as an independent entry (`standaloneTopicSlidesApp.ts` -> `topic-slides-export.bundle.js`) isolated from both hosted Workbench chrome and standard Topic HTML export modules.

## Impact

- **Reader & Slides UI**: `src/synthesis/components/reader/narrowing.ts`, `src/synthesis/components/reader/ReaderRegion.tsx`, `src/synthesis/components/reader/slides/topicSlidesCompiler.ts`, `src/synthesis/components/reader/slides/TopicSlidesView.tsx`, `addon/content/synthesis/slides.css`, `addon/content/synthesis/index.html`.
- **Host Bridge, Export Pipeline & Build**: `src/shared/synthesisWorkbenchWireContract.ts`, `src/modules/synthesis/uiModel.ts`, `src/modules/synthesis/workbench/synthesisWorkbenchTab.ts`, `src/synthesis/synthesisWorkbenchApp.ts`, `src/synthesis/synthesisWorkbenchChromeRenderer.ts`, `src/synthesis/components/registry/registryTypes.ts`, `src/synthesis/standaloneTopicSlidesApp.ts`, `zotero-plugin.config.ts`.
- **Localization & Tests**: `src/synthesisWorkbenchI18n.ts`, `addon/locale/*/addon.ftl` (11 locales), `tests/synthesis/260-synthesis-reader-region.test.ts`, `tests/synthesis/125-synthesis-tab-ui.test.ts`.
- **Non-Goals**: No changes to `TopicArtifact` JSON schemas, sidecar storage, citation graph algorithms, or existing standard Topic HTML export / Citation Graph export behaviors.
