# Design: Topic Synthesis Slides Mode and Isolated Slides Export

## Context

See [proposal.md](./proposal.md) for motivation and capability scope.

In `zotero-agents`, structured Topic Synthesis artifacts are normalized on the frontend into `TopicDetailProjection` (`src/synthesis/components/reader/narrowing.ts`) and rendered inside `ReaderRegion.tsx`. Standard offline Topic HTML exports are built from a dedicated entry (`src/synthesis/standaloneTopicApp.ts` -> `topic-export.bundle.js`) that directly mounts `ReaderRegion` and `GraphRegion` from an embedded JSON envelope produced by `src/modules/synthesis/workbench/synthesisWorkbenchTab.ts`.

Three constraints govern this design:
1. **Zero Topic protocol changes**: `TopicArtifact` schemas and sidecar DTOs must remain untouched.
2. **Bidirectional export isolation**: Exporting standard Topic HTML must not include slides UI, code, or CSS; exporting Topic Slides must not include tabbed reader UI, timeline island, evidence sidebar, or citation graph code/CSS.
3. **Gecko 115 ESR & offline parity**: All styles must avoid forbidden CSS features (`:has()`, `backdrop-filter`, HTML Popover API, CSS Anchor Positioning, `@starting-style`, `light-dark()`, `transition: all`) and work identically offline without external network assets.

## Goals / Non-Goals

**Goals:**
- Provide a hosted dual-mode Topic Detail toolbar (`Reading` default / `Slides` presentation mode) that preserves existing reading behavior and regressions.
- Compile arbitrary structured topics (any paper count, language, or subset of optional sections) into a deterministic, fixed-frame `1920x1080` conclusion-driven slide deck without vertical scrolling inside slides.
- Deliver an independent offline slides export pipeline (`exportTopicSlidesHtml` + `standaloneTopicSlidesApp.ts` + `topic-slides-export.bundle.js` + `slides.css`) that embeds full digests, concepts, and localized messages while staying completely decoupled from standard Topic HTML export.

**Non-Goals:**
- Changing sidecar contracts, `topic-domain.schema.json`, or adding slide-specific metadata to Topic artifacts.
- Embedding interactive Citation Graph WebGL canvases inside Slides mode or Slides exports.
- Altering existing standard Topic HTML export (`exportTopicDetailHtml`) or Citation Graph export layouts.

## Decisions

### 1. Host-injected `renderSlidesView` seam in `ReaderRegion`
- **Decision**: Rather than importing `TopicSlidesView` directly inside `ReaderRegion.tsx`, `ReaderRegionProps` accepts an optional `renderSlidesView?: (props: ReaderSlidesHostProps) => ComponentChildren` callback. Only `synthesisWorkbenchChromeRenderer.ts` (hosted Workbench) passes this prop; `standaloneTopicApp.ts` omits it.
- **Rationale**: Static import trees guarantee that esbuild tree-shakes/excludes all `src/synthesis/components/reader/slides/*` modules from `topic-export.bundle.js` by construction, and `slidesAvailable = !selection.standalone && Boolean(renderSlidesView)` cleanly gates both the Reading/Slides toggle and the `Export Slides` toolbar button.
- **Alternative considered**: Conditional dynamic import or runtime flag inside `ReaderRegion.tsx`. Rejected because esbuild single-file IIFE bundles for standalone export would still retain or complicate dead-code elimination and risk leaking slide code into standard Topic HTML exports.

### 2. Zero-protocol-change projection enrichment & pure dynamic slide compiler
- **Decision**: Enrich `narrowing.ts` to read optional fields that already exist in `topic-domain.schema.json` (`claim.scope`, `claim.applicability`, `claim.limitations`, `claim.confidence` fallback; `timeline_events.events[].phase`, `historical_role`). Build `topicSlidesCompiler.ts` as a pure function `compileTopicSlides(detail)` producing discriminated `CompiledTopicSlide` items (`cover`, `metrics`, `divider`, `taxonomy`, `timeline`, `claim`, `improvements`, `matrix`, `debates`, `future`, `outline`, `coverage`).
- **Rationale**: Keeps the compiler deterministic, easily unit-testable, language-agnostic (supporting CJK and Latin typography rules), and resilient to incomplete artifacts: empty sections are omitted, large arrays (takeaways, taxonomy nodes, improvements, matrix rows, debates, future directions) paginate cleanly across bounded cards, and each slide aggregates its `sourceRefs` for slide-scoped evidence filtering.
- **Alternative considered**: Hardcoding fixed section-to-slide templates or requiring LLM-generated slide scripts in the Topic protocol. Rejected because the user explicitly forbade Topic protocol changes and arbitrary topics vary widely in section coverage and claim count.

### 3. Fixed 16:9 scaled stage with decoupled workbench overlays
- **Decision**: `TopicSlidesView.tsx` renders slides inside a `1920x1080` stage dynamically scaled via `ResizeObserver` to fit the container, keeping slide frames scroll-free. Long-form and reference tasks—slide-scoped Evidence Drawer (`E`), full Report Markdown + Concept Overlay (`M`), Discovery Candidates (`D`), and Slide Overview Grid (`G`)—open as on-demand overlays outside the slide canvas. Clicking any paper pill opens the shared `DigestModal`.
- **Rationale**: Preserves true slide pacing and visual hierarchy while keeping full Zotero research traceability one click away. Print styling (`@media print`) unscales and stacks every compiled slide onto `1920px x 1080px` landscape pages for clean PDF export.
- **Alternative considered**: Putting scrollable cards or full Markdown reports directly inside slide bodies. Rejected because internal scrollbars break slide ergonomics and recreate the flat webpage layout.

### 4. Dedicated standalone slides entry, envelope, and asset manifest
- **Decision**:
  - Add `exportTopicSlidesHtml` to `SynthesisWorkbenchHostCommandName` and `SynthesisWorkbenchTopicSlidesExportEnvelope` (`version`, `generatedAt`, `i18n`, `libraryId`, `topicDetail`, `concepts`, `digestsByKey`) to `src/shared/synthesisWorkbenchWireContract.ts`.
  - Add `src/synthesis/standaloneTopicSlidesApp.ts` as a separate esbuild entry (`target: "firefox115"`, `outfile: ".scaffold/build/addon/content/synthesis/topic-slides-export.bundle.js"`) mounting only `TopicSlidesView` and `DigestModal`.
  - Add `readSynthesisSlidesExportAssets()`, `buildTopicSlidesHtmlExport()`, and `exportTopicSlidesHtml()` in `synthesisWorkbenchTab.ts`, packaging only `theme.js`, `theme.css`, `icons.css`, `katex.min.css`, `slides.css`, Markdown/KaTeX vendor scripts, and `topic-slides-export.bundle.js`.
  - Include self-contained `DigestModal` and concept-bubble rules inside `addon/content/synthesis/slides.css` so standalone slides exports do not need `styles.css`.
- **Rationale**: Enforces strict bidirectional isolation: neither HTML export loads the other's JS bundle or CSS stylesheet, keeping each single-file HTML export minimal and immune to cross-mode regressions.
- **Alternative considered**: Sharing `styles.css` or `topic-export.bundle.js` with a boot-mode flag. Rejected because it violates the user's strict isolation requirement ("导出 HTML 不包含幻灯片，反之亦然").

### 5. Stable slide index across async host updates
- **Decision**: Reset slide index and overlay state in `TopicSlidesView` only when `detail.topicId` changes, rather than when parent callbacks or unrelated snapshot fields refresh.
- **Rationale**: Prevents hosted Workbench async snapshot refreshes from unexpectedly snapping the user back to slide 1 during presentation navigation.

## Risks / Trade-offs

- **Style maintenance across `styles.css` and `slides.css`** -> `slides.css` carries focused modal/concept-bubble rules needed for offline standalone slides exports without pulling in `styles.css`. Mitigation: both files derive all surface/text/border colors from shared `--zs-*` / `color-mix(in srgb, ...)` tokens so light/dark theme updates stay aligned.
- **Very long generated text in a single claim or takeaway** -> Bounded pagination and CSS line-clamping keep 16:9 frames overflow-free, while the slide-scoped Evidence Drawer (`E`) and full Report overlay (`M`) preserve access to complete untruncated prose and paper digests.
- **Host vs. offline action parity** -> Host-only mutations (Reject/Restore discovery candidates, Open Zotero Item, Update Topic) require Zotero bridge access. Mitigation: standalone slides exports explicitly disable/omit host-mutating controls while keeping local navigation, digest inspection, concept overlays, and print/PDF export fully functional.
