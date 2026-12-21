# Design: Redesign Topic Synthesis and Literature Deep Reading Surfaces

## Context

This change applies the approved **Agentic desktop chassis + kami-inspired editorial print order** visual direction across both self-contained academic reading products:

1. **Topic Synthesis Detail** (`src/synthesis/components/reader/*`, `addon/content/synthesis/styles.css`, `addon/content/shared/topicTimeline.css`, `addon/content/synthesis/index.html`) — shared between hosted Synthesis Workbench and `standaloneTopicExport`.
2. **Literature Deep Reading** (`skills_src/literature-deep-reading/renderer/templates/{deep-reading.html.tpl,deep-reading.css,deep-reading.js}`, `skills_src/literature-deep-reading/runtime/deep_reading_runtime.py`, and generated templates/builtin mirror under `skills_builtin/literature-deep-reading/`).

## Design Decisions

### 1. Unified Visual System: Agentic Chassis + Editorial Print Order

- **Surface & Chromatic Foundation**: Built directly on the existing 5-tier neutral desktop surface hierarchy (`--zs-canvas`, `--zs-sidebar`, `--zs-surface`, `--zs-surface-elev`, `--zs-surface-warm`, `--zs-surface-code`) and restrained system blue accent (`--zs-accent`, `--zs-accent-strong`, `--zs-accent-soft`) across light and dark modes, with Gecko 115 ESR safe CSS (`color-mix()`, hairline borders, ring/whisper elevation, zero `backdrop-filter`, zero `:has()`, zero `[popover]`).
- **Editorial Reading Rhythm**: Comfortable line measure (`max-width: 940px` for structured reading, `72ch` for long prose), generous section spacing, tabular numerals (`font-variant-numeric: tabular-nums`) for counts/years/metrics/indices, hairline section dividers replacing redundant nested card chrome, and restrained typographic hierarchy.
- **Deep Reading 3-Theme Support**: `light` (neutral Agentic desktop paper, default), `warm` (gentle parchment-tinted eye-comfort paper preserving the exact Agentic layout/controls), and `dark` (aligned with `theme.css` dark tokens), switched via `html[data-zs-theme]` and persisted opportunistically in `localStorage` inside `try/catch` for constrained viewers.

### 2. Topic Synthesis Detail: Horizontal Section Bar & Imperative Island Safety

- **Single-Layer Navigation**: Change `.topic-detail-layout` from `grid-template-columns: 156px minmax(0, 1fr)` to `grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr)` so `.topic-detail-tabs` renders as a compact, horizontally scrollable underline tab bar directly below `.topic-detail-toolbar`. This removes double-nested left sidebars inside Synthesis Workbench and keeps the exact same DOM node, button order, count (9 hosted / 10 standalone), and `.active` class contract.
- **De-Carded Editorial Sections**:
  - `.topic-reading-surface` provides a centered paper sheet with generous vertical rhythm and clean hairline separations.
  - Overview hero, Takeaways, Scope Boundary, Review Blueprint strategies, Taxonomy axes/nodes (replacing loud gradient washes with clean left accent rules and subtle headers), Claim two-column split rows, Improvement Dimensions / Comparison Matrix / Debates, Future Directions, Coverage tabular metric strip + verdict/caveats, References grid, and Discovery candidates all adopt restrained borders, uniform surface layering, and tabular numbers.
  - Report workspace preserves `.topic-report-reader-frame`, `.topic-report-outline-slot`, `.topic-report-scroll-body`, and `.topic-report-concept-nav` ownership verbatim so first-open DOM identity tests remain untouched.
  - `EvidenceDrawer` remains closed by default and opens on demand with horizontal drag/keyboard resizing intact.
- **Standalone Export Parity**: All new `.topic-detail-*` rules use `--syn-*` / `--zs-*` tokens with self-contained fallbacks inside `addon/content/synthesis/styles.css` (since `exportTopicDetailHtml` bundles `theme.css`, `icons.css`, `topicTimeline.css`, `katex.min.css`, and `synthesis/styles.css` without `page-chrome.css`).
- **Zero-Regression Timeline & Citation Graph Protection**:
  - `TopicTimelineIsland` and `src/shared/topicTimelineRenderer.ts` remain untouched; `addon/content/shared/topicTimeline.css` preserves exact `.horizontal-timeline`, baseline track, pin `clip-path`, tip alignment, high-contrast fills, selected outer ring, hover popovers, and time-axis geometry.
  - `CitationGraphSection` (`[data-reader-graph-island]`), `standaloneTopicApp.ts` (`renderGraphIsland`), `GraphRegion.tsx`, and `sigmaIsland.ts` remain untouched; `.topic-graph-reading-surface` keeps `padding: 0; overflow: hidden;` and full height (`height: 100%; min-height: 0`).

### 3. Literature Deep Reading: Quiet Companion Rail, Preserved Dual-Rail & Graph/Timeline Safety

- **Quiet Background-Layer Companion Rail (`.side.reading-aid`)**:
  - Moves to a quieter background (`--zs-companion-bg`) with a hairline left divider (`var(--zs-border-soft)`).
  - Replaces loud terracotta `14px/800` headings and boxed `details` cards with muted `11px` uppercase section kickers, `12.5px` muted body copy, subtle hairline separators, low-contrast concept chips, and minimal inline collapsible citation clues so the paper column stays unmistakably primary.
  - Adds a topbar companion toggle (`[data-companion-toggle]`) that toggles `body.companion-collapsed` (independent of Focus mode, while Focus mode still unconditionally hides `.side` and preserves `.concept-rail` and `.toc`).
- **Preserved Native Reading Ergonomics**:
  - Preserves the 4-column desktop grid: slim expandable `.concept-rail` (`44px` -> `252px`), independent hierarchical `.toc` (`236px`), `.paper-scroll` primary scroll container, and quiet `.side.reading-aid` (`300px`).
  - Preserves `RESPONSIVE_THRESHOLDS` (`collapseConceptRail`, `collapseToc`, `disableCompare`), continuous dual-page `.reading-flow::before/::after` compare spread, and exact mode visibility classes (`mode-original`, `mode-translated`, `mode-compare`, `mode-focus`).
  - Preserves `.zotero-viewer-warning` visibility contract in constrained/Zotero viewers and `<noscript>` static fallback readability.
- **Zero-Regression Embedded Timeline & Citation Graph**:
  - Maps all `--topic-*` CSS variables in `deep-reading.css` cleanly across `light`, `warm`, and `dark` themes while preserving `.preface-topic-timeline` sizing and `.timeline-current-paper` red pin emphasis so `topic-timeline-shared.js/.css` renders identically with zero geometry regression.
  - Preserves `renderCitationGraph()`, `synthesisCitationGraphHtml()`, `confirmSynthesisGraphReady()`, `renderCitationGraphFallback()`, `[data-citation-graph-synthesis-frame]`, and `[data-static-citation-graph]` behavior. Theme changes only mirror `data-zs-theme` (`dark` vs `light`) onto an already-loaded same-origin iframe's `documentElement` inside `try/catch` without touching `srcdoc` or WebGL state.
- **Template & Builtin Synchronization**:
  - Because `skills_src/literature-deep-reading/renderer/templates/citation-graph-synthesis.css` bundles `addon/content/synthesis/styles.css`, run `build-literature-deep-reading-graph-renderer.ts` and `render_literature_deep_reading_skill.ts` after all CSS/template edits so both `skills_src` and `skills_builtin` are 100% synchronized.

## Risks & Mitigations

- **Standalone topic export missing `page-chrome.css` rules**: Define `.zs-panel-header` / `.zs-back-link` fallbacks inside `styles.css` or keep toolbar layout self-contained on `.topic-detail-toolbar` so offline exports render cleanly without `page-chrome.css`.
- **Deep-reading Compare layout or Focus mode tests regressing**: Keep `.reading-flow` `grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)` with `.aligned-block-pair { display: contents; }` and exact `body.mode-*` visibility selectors unchanged.
- **Builtin skill contract drift**: Re-run `build-literature-deep-reading-graph-renderer.ts`, `render_literature_deep_reading_skill.ts`, and `npm run check:builtin-skill-contracts` before completion.
