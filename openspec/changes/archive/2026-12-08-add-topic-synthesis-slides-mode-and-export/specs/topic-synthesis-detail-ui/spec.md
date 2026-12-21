# Spec Delta: topic-synthesis-detail-ui

## MODIFIED Requirements

### Requirement: Topic Detail Exposes Review-Oriented Sections

Topic Detail SHALL expose its structured review-oriented sections in an Agentic desktop workbench with `.zs-back-link` first in the hosted panel header, a horizontal section tab bar below the toolbar, readable Markdown/KaTeX and structured sections, a resizable Evidence Explorer, and the bottom horizontal timeline. Hosted mode SHALL default to this reading view while offering Slides mode; standard standalone Topic HTML export SHALL remain reading-mode only without slides controls or assets.

#### Scenario: Structured artifact contains review-oriented sections

- **GIVEN** a topic artifact has positioning, taxonomy, comparison matrix or improvement dimensions, debates, review outline, evidence map, claims, external literature analysis, coverage, gaps, discovery candidates, and report content
- **WHEN** Topic Detail renders in hosted Workbench or standalone HTML export
- **THEN** the user SHALL be able to inspect every available structure (Overview, Taxonomy, Claims, Compare / Improvement Dimensions, Future Directions, Coverage, References, Discovery, Report, and standalone Citation Graph when present) through the horizontal `.topic-detail-tabs` bar directly beneath `.topic-detail-toolbar` without introducing a second nested left sidebar
- **AND** hosted mode SHALL default to reading mode, keep `.zs-back-link` first in `.topic-detail-toolbar`, and expose the Reading / Slides mode switch and Export Slides action when hosted slide rendering is wired
- **AND** standalone Topic HTML export SHALL hide `.zs-back-link`, keep host-only actions disabled, expose the embedded `citation_graph` tab, and omit the Reading / Slides mode switch and Export Slides action
- **AND** the first rendered Topic Report body, outline slot, and scroll-container DOM identity SHALL remain preserved across unrelated Reader updates.

#### Scenario: Embedded timeline and standalone citation graph remain intact

- **WHEN** the user interacts with the bottom `TopicTimelineIsland`, resizes the Evidence Explorer, opens a paper Digest Modal, or opens the embedded Citation Graph tab in a standalone Topic HTML export
- **THEN** bottom timeline pins SHALL retain high-contrast fills, baseline tip alignment, hover popovers, click-to-evidence behavior, and time coordinates below the baseline across light and dark modes
- **AND** standalone `citation_graph` rendering via `renderGraphIsland` SHALL mount and preserve its full-height graph container without clipping or lifecycle regressions
- **AND** Evidence Explorer resizing and Digest Modal representative-image / Markdown rendering SHALL remain intact in both light and dark modes.

## ADDED Requirements

### Requirement: Topic Detail Supports Dual-Mode Slides Presentation

Hosted Topic Detail SHALL provide an optional Slides presentation mode compiled dynamically from the existing structured Topic protocol with zero protocol schema changes. Each slide SHALL render inside a fixed 16:9 presentation frame scaled to the available viewport without internal slide scrolling, while secondary workbench tasks (slide-scoped evidence lookup, full report reading with concept definitions, and discovery candidate review) remain accessible via on-demand overlays.

#### Scenario: User switches between Reading mode and Slides mode

- **GIVEN** a structured topic is open in hosted Topic Detail
- **WHEN** the user switches from Reading mode to Slides mode via the toolbar mode toggle
- **THEN** Topic Detail SHALL render the compiled 16:9 slide deck in place of the tabbed reading layout while keeping the hosted panel header and mode toggle accessible
- **AND** switching back to Reading mode SHALL restore the standard tabbed reading surface without losing the selected topic.

#### Scenario: Dynamic slide compilation respects the existing Topic protocol

- **GIVEN** any structured Topic Detail payload with arbitrary claim count, taxonomy axes or flat nodes, timeline events (with optional `phase` and `historical_role`), improvement dimensions or comparison matrix, debates, future directions, review outline, coverage, and discovery candidates
- **WHEN** the slide deck is compiled
- **THEN** the compiler SHALL derive slides strictly from existing Topic protocol fields without requiring new backend schema fields
- **AND** absent optional sections SHALL be skipped without generating blank slides
- **AND** dense collections SHALL be paginated across slides so each 16:9 frame stays readable without vertical scrolling inside the slide canvas
- **AND** each compiled slide SHALL aggregate its referenced `sourceRefs` for evidence drawer scoping.

#### Scenario: Slides presentation navigation and on-demand overlays work interactively

- **GIVEN** Slides mode is active (hosted or in a standalone slides export)
- **WHEN** the user navigates via keyboard (`ArrowLeft`, `ArrowRight`, `Space`, `Home`, `End`), toolbar controls, canvas edge navigation, or the slide overview modal (`G`)
- **THEN** the active slide index and progress indicators SHALL update without resetting unexpectedly on unrelated state refreshes
- **AND** opening the Evidence drawer (`E`) SHALL default to papers referenced by the current slide while allowing toggling to all topic papers, and clicking any paper pill or evidence row SHALL open `DigestModal`
- **AND** opening the Report overlay (`M`) SHALL render the full Markdown report with concept-definition popovers
- **AND** opening the Discovery overlay (`D`) SHALL expose candidate inspection (with Reject / Restore host actions enabled in hosted mode and disabled in standalone slides export)
- **AND** printing or saving to PDF SHALL paginate all slides cleanly in 16:9 landscape orientation.
