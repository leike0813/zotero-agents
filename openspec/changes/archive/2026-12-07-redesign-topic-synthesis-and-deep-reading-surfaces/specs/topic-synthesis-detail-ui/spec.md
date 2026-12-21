# Spec Delta: topic-synthesis-detail-ui

## MODIFIED Requirements

### Requirement: Topic Detail Exposes Review-Oriented Sections

Topic Detail SHALL expose its structured review-oriented sections inside an Agentic desktop workbench blended with editorial print spacing and typography, placing `.zs-back-link` first in the fixed panel header (when hosted), a horizontal underline section tab bar directly below the toolbar, a de-carded readable Markdown/KaTeX and structured-section paper surface, an on-demand horizontally resizable Evidence Explorer, and the shared high-contrast bottom horizontal timeline.

#### Scenario: Structured artifact contains review-oriented sections

- **GIVEN** a topic artifact has positioning, taxonomy, comparison matrix or improvement dimensions, debates, review outline, evidence map, claims, external literature analysis, coverage, gaps, discovery candidates, and report content
- **WHEN** Topic Detail renders in hosted Workbench or standalone HTML export
- **THEN** the user SHALL be able to inspect every available structure (Overview, Taxonomy, Claims, Compare / Improvement Dimensions, Future Directions, Coverage, References, Discovery, Report, and standalone Citation Graph when present) through the horizontal `.topic-detail-tabs` bar directly beneath `.topic-detail-toolbar` without introducing a second nested left sidebar
- **AND** hosted mode SHALL keep `.zs-back-link` first in `.topic-detail-toolbar`, while standalone HTML export SHALL hide `.zs-back-link`, keep host-only actions disabled, and expose the embedded `citation_graph` tab
- **AND** the first rendered Topic Report body, outline slot, and scroll-container DOM identity SHALL remain preserved across unrelated Reader updates.

#### Scenario: Embedded timeline and standalone citation graph remain intact

- **WHEN** the user interacts with the bottom `TopicTimelineIsland`, resizes the Evidence Explorer, opens a paper Digest Modal, or opens the embedded Citation Graph tab in a standalone Topic HTML export
- **THEN** bottom timeline pins SHALL retain high-contrast fills, baseline tip alignment, hover popovers, click-to-evidence behavior, and time coordinates below the baseline across light and dark modes
- **AND** standalone `citation_graph` rendering via `renderGraphIsland` SHALL mount and preserve its full-height graph container without clipping or lifecycle regressions
- **AND** Evidence Explorer resizing and Digest Modal representative-image / Markdown rendering SHALL remain intact in both light and dark modes.
