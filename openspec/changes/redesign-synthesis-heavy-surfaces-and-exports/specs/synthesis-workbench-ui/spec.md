# Spec Delta: synthesis-workbench-ui

## MODIFIED Requirements

### Requirement: Offline exports retain independent interaction

Standalone graph and topic exports SHALL render their supplied envelopes without requiring a live host, SHALL preserve local graph, reader, timeline, digest, and navigation interactions, and SHALL render cleanly in both light and dark themes using the shared `--zs-*` / `--syn-*` styling without depending on hosted Workbench shell or chrome containers.

#### Scenario: Export opens without Zotero

- **WHEN** a user opens an exported topic or embedded graph with no host bridge
- **THEN** its local navigation, graph selection, timeline/digest inspection, and report content remain usable
- **AND** local interactions do not attempt host maintenance.

#### Scenario: Export renders under light and dark color schemes

- **WHEN** a standalone topic export or standalone graph export opens in light or dark mode
- **THEN** surfaces, controls, legends, reading prose, and inspector drawers SHALL maintain readable contrast and overflow-free layout without requiring hosted sidebar or statusbar mounts.

## ADDED Requirements

### Requirement: Synthesis heavy workbenches SHALL preserve state machines under anti-squeeze low-noise chrome

Citation Graph, Index (including Canonical Revision Workbench and Index Review Drawer), Tags, and Review Center SHALL adopt unified low-noise desktop console chrome and anti-squeeze layouts while preserving persistent WebGL mounts, measured windowed virtualization, Index session LRU and pagination anchors, Tags density/bulk/import workflows, and Review Center's queued batch decision workflow.

#### Scenario: Citation Graph updates chrome without resetting WebGL state

- **WHEN** Citation Graph renders its refined search/filter bar, separate cache-rebuild and layout-rebuild actions, zoom controls, combined size/halo/direction legend, and inspector drawer
- **THEN** switching tabs or updating chrome state SHALL keep the persistent Sigma WebGL mount and camera intact without recreating the canvas container
- **AND** explicit Search submit, Clear reset, continuation-page merging, and hidden-target citation evidence inspection SHALL remain unchanged.

#### Scenario: Index and Canonical Revision Workbench render large datasets without squeeze

- **WHEN** the user browses Index (`all` / `library` / `referenced` scopes and 6-state binding filters), expands parent references, or opens Canonical Revision Workbench or Index Review Drawer
- **THEN** fixed headers, filter rows, and the bottom icon pagination bar SHALL remain pinned while parent rows and expanded references scroll smoothly inside their measured virtual window preserving visible-row anchor stability, four artifact icons, and shared five-star rating cells
- **AND** Canonical Revision Workbench SHALL preserve its alphabetical jump bar, windowed rows, multi-select merge picker, pending queue, and side-by-side edit/compare drawer without column squeeze.

#### Scenario: Tags workbench keeps windowed density, bulk staging, and bounded import preview

- **WHEN** the user switches Tags between Controlled Vocabulary and Staged Inbox, toggles compact/comfortable density, edits entries inline, or opens the tag import conflict preview
- **THEN** `.tags-table-wrap` SHALL scroll as the single primary scroll region with measured windowed rows, non-wrapping actions/validation badges, and preserved staged bulk promote/discard/clear controls
- **AND** the import conflict preview SHALL remain a bounded secondary panel (`max-height: 45%`) preserving merge strategy selection.

#### Scenario: Review Center preserves queued batch decision workflow and manual target picker

- **WHEN** the user reviews items across Reference Match, Concepts, and Topic Graph in Review Center
- **THEN** queuing decisions (`Queue` -> `Apply Pending` / `Clear Pending`), all six reference decision actions (including `reverse_accept` and `manual_target`), the anchored manual target picker overlay, cluster canonical merge evidence cards, and `open` / `accepted` / `all` terminal filters SHALL remain functionally intact with anti-squeeze row alignment.
