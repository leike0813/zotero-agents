# Tasks: Redesign Topic Synthesis and Literature Deep Reading Surfaces

## 1. OpenSpec Change Setup
- [x] 1.1 Create OpenSpec change `redesign-topic-synthesis-and-deep-reading-surfaces` with `proposal.md`, `design.md`, delta specs (`topic-synthesis-detail-ui`, `literature-deep-reading-skill`), and `tasks.md` while keeping existing active changes untouched.

## 2. Topic Synthesis Detail & Standalone Export Redesign
- [x] 2.1 Update `src/synthesis/components/reader/ReaderRegion.tsx` with clean horizontal tablist accessibility attributes (`role="tablist"`, `aria-selected`) while keeping exact tab count/order, `.zs-back-link` placement, `TopicTimelineIsland`, `EvidenceDrawer`, `DigestModal`, and standalone `renderGraphIsland` contracts untouched.
- [x] 2.2 Redesign Topic Detail & Standalone Export styles in `addon/content/synthesis/styles.css` (and subtle token harmony in `addon/content/shared/topicTimeline.css` without altering timeline geometry/pins): horizontal underline `.topic-detail-tabs`, editorial paper reading measure, de-carded structured sections (Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References, Discovery), tabular numerals, refined Report workspace/outline/concept-nav, refined EvidenceDrawer/DigestModal/concept-bubble, and full standalone light/dark parity.
- [x] 2.3 Advance `addon/content/synthesis/index.html` and `src/modules/synthesis/workbench/synthesisWorkbenchTab.ts` asset UI revision token (`20261207-reader-redesign-v1`) so Zotero caches load the updated stylesheet cleanly.

## 3. Literature Deep Reading Self-Contained HTML Redesign
- [x] 3.1 Add localized labels for reading themes (`light` / `warm` / `dark`) and companion rail toggle (`hide` / `show`) in `skills_src/literature-deep-reading/runtime/deep_reading_runtime.py` across `en`, `zh`, `ja`, and `fr`.
- [x] 3.2 Update `skills_src/literature-deep-reading/renderer/templates/deep-reading.html.tpl` to add topbar theme segmented control (`[data-theme-switch]`) and companion collapse button (`[data-companion-toggle]`) while keeping all existing `data-*` hooks, viewer warnings, `<noscript>`, dual-rail, reading regions, timeline, and citation graph containers intact.
- [x] 3.3 Redesign `skills_src/literature-deep-reading/renderer/templates/deep-reading.css` on the Agentic chassis + editorial print order system with 3 reading themes (`light`, `warm`, `dark`), quiet low-contrast background-layer `.side.reading-aid`, preserved dual-rail `.concept-rail` + `.toc`, continuous dual-page `.reading-flow` compare spread, and cohesive theme tokens for embedded Topic Timeline and Citation Graph.
- [x] 3.4 Update `skills_src/literature-deep-reading/renderer/templates/deep-reading.js` to wire theme switching (`data-zs-theme`, safe `localStorage`, non-destructive iframe theme sync) and companion rail toggling (`body.companion-collapsed`) without altering reading modes, responsive thresholds, timeline rendering, or citation graph iframe/fallback lifecycle.
- [x] 3.5 Rebuild synchronized graph/timeline templates (`build-literature-deep-reading-graph-renderer.ts`) and regenerate `skills_builtin/literature-deep-reading/` via `render_literature_deep_reading_skill.ts`.

## 4. Verification & Regression Checks
- [x] 4.1 Run TypeScript checks (`tsc --noEmit`, `tsc --noEmit -p tsconfig.synthesis.json`) and Gecko 115 forbidden CSS static audit (`:has(`, `backdrop-filter`, `[popover]`).
- [x] 4.2 Run contract & governance checks (`npm run check:builtin-skill-contracts`, `npm run check:localization-governance`).
- [x] 4.3 Run targeted Node test suites covering Topic Synthesis Reader, Timeline, Standalone Export, and Literature Deep Reading (`260-synthesis-reader-region`, `286-synthesis-reader-similarity`, `287-synthesis-readonly-topic`, `125-synthesis-tab-ui`, `256-synthesis-graph-region`, `157-literature-deep-reading-bootstrap`, `158-workflow-literature-deep-reading`, and `test:node:ui:harness`).
- [x] 4.4 Update `tasks.md` checkboxes and summarize modified files, verification commands/results, and any remaining notes.
