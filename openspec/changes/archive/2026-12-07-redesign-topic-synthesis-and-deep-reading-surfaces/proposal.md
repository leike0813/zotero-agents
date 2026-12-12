# Proposal: Redesign Topic Synthesis and Literature Deep Reading Surfaces

## Why

The Topic Synthesis detail view (hosted inside Synthesis Workbench and exported as a standalone self-contained HTML artifact) and the Literature Deep Reading self-contained HTML artifact are the two primary long-form academic reading outputs of `zotero-agents`. Both currently suffer from visual and ergonomic friction:

1. **Topic Synthesis Detail (`topic-synthesis-detail-ui`)**:
   - Inside Synthesis Workbench, `.topic-detail-tabs` renders as a second vertical left rail next to the Workbench primary sidebar, creating double-nested left navigation and squeezing the reading measure.
   - Structured sections (Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References, Discovery) rely on heavy bordered card stacking, multi-color gradient washes, and inconsistent spacing rather than calm editorial reading hierarchy.
   - Standalone offline HTML exports share the same CSS without loading `page-chrome.css`, so editorial hierarchy, surface contrast, and light/dark tokens must remain completely self-contained.

2. **Literature Deep Reading (`literature-deep-reading-skill`)**:
   - Its legacy warm-cream/terracotta/green-rail color palette conflicts with the project's unified Agentic desktop design language (`--zs-*` 5-tier light/dark neutral surfaces and restrained system blue accent).
   - The right-side reading-aid companion rail (`.side.reading-aid`) uses heavy borders, loud terracotta uppercase headers (`14px`, weight `800`), oversized headings (`16px`), and high-contrast pill chips that compete with the paper body for visual attention.
   - Users lack light/warm-paper/dark reading theme controls and a direct companion-rail collapse toggle outside Focus mode.

At the same time, both artifacts carry strict shared rendering contracts — especially the shared horizontal **Topic Timeline** (`topicTimelineRenderer.ts` / `topicTimeline.css` / `topic-timeline-shared.*`) and embedded **Citation Graph** (`GraphRegion` / `sigmaIsland.ts` in standalone topic export; `citation-graph-synthesis-*` iframe + `citation-graph-standalone.*` fallback + static SVG in deep reading) — that must remain completely unbroken.

## What Changes

- **Topic Synthesis Detail & Standalone Export (`topic-synthesis-detail-ui`)**:
  - Convert `.topic-detail-layout` / `.topic-detail-tabs` from a nested left vertical rail to a clean horizontal underline section tab bar directly below `.topic-detail-toolbar`, preserving all 9 hosted tabs and the 10th standalone `citation_graph` tab and their exact order and DOM hooks.
  - Apply an **Agentic desktop chassis + editorial print spacing/hierarchy** visual system across all structured sections, Report workspace/outline/concept nav, Evidence Explorer drawer, Concept Overlay bubble, and Paper Digest Modal in `addon/content/synthesis/styles.css`, with full light/dark and standalone-export token parity.
  - Keep `TopicTimelineIsland`, shared `topicTimeline.css` geometry/high-contrast pins/coordinates, `ReportMarkdownIsland` first-render DOM identity, and standalone `citation_graph` WebGL island mounting (`renderGraphIsland`) intact.

- **Literature Deep Reading Self-Contained HTML (`literature-deep-reading-skill`)**:
  - Redesign `skills_src/literature-deep-reading/renderer/templates/{deep-reading.html.tpl,deep-reading.css,deep-reading.js}` and localized UI labels in `skills_src/literature-deep-reading/runtime/deep_reading_runtime.py` on the unified Agentic desktop chassis + editorial print typography system.
  - Add three reading themes (**Neutral Light / Gentle Warm Paper / Dark**) via `data-zs-theme` and a non-intrusive topbar companion collapse toggle (`data-companion-toggle`), syncing light/dark theme attribute to the embedded citation-graph iframe without rebuilding or remounting it.
  - Re-style `.side.reading-aid` into a deliberately low-contrast, quiet margin-note layer so main reading prose always holds primary visual focus.
  - Preserve the narrow expandable `.concept-rail` + independent hierarchical `.toc` dual-rail layout, responsive collapse thresholds, Focus mode semantics (hides companion rail while keeping navigation), continuous dual-page Compare spread (`.reading-flow`), constrained/Zotero viewer warnings, embedded shared Topic Timeline (`[data-preface] .topic-timeline`, `.timeline-current-paper`, digest modal), and embedded Synthesis Citation Graph iframe + standalone SVG + static SVG fallback.
  - Regenerate synchronized templates and `skills_builtin/literature-deep-reading/` artifacts so `check:builtin-skill-contracts` passes byte-for-byte.

## Non-Goals

- Modifying `openspec/changes/redesign-synthesis-heavy-surfaces-and-exports/` or archiving/committing changes.
- Changing wire contracts (`src/shared/synthesisWorkbenchWireContract.ts`), Host Bridge schemas, citation graph layout/topology algorithms, Sigma WebGL lifecycle (`sigmaIsland.ts`), or Topic Timeline coordinate/pin layout algorithms (`topicTimelineRenderer.ts`).
- Introducing Gecko 115 ESR forbidden CSS (`:has()`, `backdrop-filter`, `[popover]`, CSS Anchor Positioning) or external network resources in self-contained HTML artifacts.
