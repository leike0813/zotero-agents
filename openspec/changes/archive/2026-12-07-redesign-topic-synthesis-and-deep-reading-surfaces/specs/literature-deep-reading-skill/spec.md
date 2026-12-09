# Spec Delta: literature-deep-reading-skill

## ADDED Requirements

### Requirement: Deep Reading HTML SHALL provide Agentic reading themes and a quiet background-layer companion rail

The rendered self-contained `deep-reading.html` artifact SHALL use the unified Agentic desktop chassis with editorial print spacing and typography, support neutral light, gentle warm paper, and dark reading themes, and keep the right-side reading-aid companion rail visually subordinate to the primary reading paper.

#### Scenario: Reader switches reading themes without disrupting embedded graph or timeline

- **GIVEN** a rendered `deep-reading.html` artifact containing an embedded shared Topic Timeline and an embedded Citation Graph
- **WHEN** the user switches between light, warm paper, and dark reading themes from the topbar theme switcher
- **THEN** the document SHALL update `data-zs-theme` across navigation rails, paper surfaces, companion rail, concept overlays, digest modal, and shared timeline tokens
- **AND** the embedded Synthesis citation graph iframe SHALL remain mounted without rebuilding `srcdoc` or dropping WebGL state.

#### Scenario: Companion rail remains visually subordinate and collapsible

- **WHEN** a reader reads the paper in default compare, original, or translated modes
- **THEN** `.side.reading-aid` SHALL render on a lower-contrast background with muted section labels and subtle hairline dividers so it does not compete with the primary paper column for visual focus
- **AND** the reader SHALL be able to collapse or expand the companion rail from the topbar without hiding the left `.concept-rail` or `.toc`
- **AND** Focus mode SHALL continue hiding `.side.reading-aid` while retaining left navigation and widening the primary reading flow.

#### Scenario: Existing dual-rail, compare spread, timeline, and citation graph contracts remain intact

- **WHEN** `deep-reading.html` renders in standard browsers, narrow viewports, or constrained/Zotero viewers
- **THEN** the expandable `.concept-rail` + independent `.toc` dual-rail layout, responsive collapse thresholds, continuous dual-page `.reading-flow` compare spread, and `.zotero-viewer-warning` / `<noscript>` fallback behavior SHALL remain preserved
- **AND** the embedded shared Topic Timeline (`[data-preface] .topic-timeline`, `.timeline-current-paper`, digest modal trigger) and embedded Citation Graph (`[data-citation-graph-synthesis-frame]`, standalone SVG fallback, and static SVG fallback) SHALL continue rendering without regression.
