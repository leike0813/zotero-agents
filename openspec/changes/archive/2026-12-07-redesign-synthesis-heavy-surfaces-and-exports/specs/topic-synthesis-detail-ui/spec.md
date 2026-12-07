# Spec Delta: topic-synthesis-detail-ui

## MODIFIED Requirements

### Requirement: Topic Detail Exposes Review-Oriented Sections

Topic Detail SHALL expose its structured review-oriented sections inside a low-noise research workbench with `.zs-back-link` placed first in the fixed panel header, vertical section navigation, readable Markdown/KaTeX prose and outline rail, a full-height horizontally resizable Evidence Explorer, and a high-contrast bottom horizontal timeline.

#### Scenario: Structured artifact contains review-oriented sections

- **GIVEN** a topic artifact has positioning, taxonomy, comparison matrix or improvement dimensions, debates, review outline, evidence map, claims, external literature analysis, coverage, gaps, discovery candidates, and report content
- **WHEN** Topic Detail renders
- **THEN** the user SHALL be able to inspect every available structure (Overview, Taxonomy, Claims, Compare / Improvement Dimensions, Future Directions, Coverage, References, Discovery, Report, and standalone Citation Graph when present) through the vertical section tabs while keeping the fixed panel header (`.zs-back-link` first, title, stable `Update`, and export actions) pinned above the reading surface
- **AND** the first rendered Topic Report body, outline, and scroll-container DOM identity SHALL remain preserved across unrelated Reader updates.

#### Scenario: Research workbench preserves resizable Evidence Explorer, timeline, and Digest Modal ergonomics

- **WHEN** the user resizes the Evidence Explorer, hovers or activates timeline pins, hovers concept overlays, or opens a paper Digest Modal
- **THEN** the Evidence Explorer SHALL remain resizable within its bounded width range without breaking reading-surface scroll ownership
- **AND** bottom timeline pins SHALL retain high-contrast fills, baseline tip alignment, and time coordinates below the baseline
- **AND** the Digest Modal SHALL render representative images, Markdown prose, provenance metadata, and stale/unavailable states cleanly in both light and dark modes.
