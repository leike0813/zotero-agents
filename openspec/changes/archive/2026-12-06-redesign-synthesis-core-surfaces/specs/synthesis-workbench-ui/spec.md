# Spec Delta: synthesis-workbench-ui

## ADDED Requirements

### Requirement: Synthesis Home SHALL present a semantic KPI strip and low-noise service cards

Synthesis Home SHALL render its four Library Overview metrics as a responsive semantic KPI strip with direct tab navigation, style the Sync and Semantic Retrieval service cards and Focused Topics grid with low-noise neutral surfaces while preserving the existing runtime-privacy boundary and single shared Preferences entry, and present all five WebDAV conflict-resolution strategies cleanly in the conflict dialog.

#### Scenario: Home sections render with semantic KPI strip

- **WHEN** Synthesis Home renders
- **THEN** Library Overview, the Sync and Semantic Retrieval panels, and Focused Topics SHALL appear in their preserved order
- **AND** the four Library Overview metrics SHALL render as a compact semantic KPI strip with tabular figures and direct navigation to their owning tabs
- **AND** the service panels SHALL sit side by side on wide viewports and stack cleanly on narrow widths without exposing addresses, paths, model identifiers, dimensions, timestamps, raw diagnostics, or logs.

#### Scenario: WebDAV conflict resolution preserves all strategies

- **WHEN** WebDAV Sync reports unresolved file conflicts and the user opens the conflict resolution dialog from Home
- **THEN** the dialog SHALL present localized conflict metadata (remote path and base/local/remote hashes when supplied) and all five host-supported resolution strategies (`keep_local`, `save_remote_copy`, `clear_after_manual_edit`, `use_remote`, `mark_needs_attention`) without clipping or wrapping action controls.

### Requirement: Synthesis core discovery surfaces SHALL use unified panel headers and anti-squeeze layouts

Topics (including Topic Graph), Vector Search (Retrieval Explorer), and Concepts surfaces SHALL render their titles, mode switchers, and primary view actions inside each surface's fixed `.zs-panel-header` under L0–L4 single-scroll ownership. Filter toolbars, virtualized grids/lists, and data tables SHALL prevent column squeeze and preserve bounded virtualization, bounded alias chips, and open-only review filtering.

#### Scenario: Topics and Topic Graph switch modes cleanly

- **WHEN** the user switches Topics between Grid, List, and Graph modes or switches Topic Graph between `hierarchy`, `neighborhood`, and `unplaced`
- **THEN** the fixed panel header SHALL retain the segmented mode switcher, `Create Topic`, sort/filter controls, and deleted-topic cleanup action without moving actions into the Workbench topbar
- **AND** Grid and List modes SHALL preserve bounded windowed rendering, planned/stale lifecycle actions, and anti-squeeze metadata/action alignment
- **AND** Topic Graph SHALL preserve its four relation-type legend items, right inspector panel, and open-only inline relation review queue.

#### Scenario: Retrieval Explorer renders semantic search and indexed browse modes

- **WHEN** the user uses Vector Search in Semantic Search or Indexed Content mode
- **THEN** the fixed panel header SHALL keep the independent Preferences entry and segmented mode switcher outside the scrollable results region
- **AND** Semantic Search SHALL preserve Papers/Topics target switching, cursor pagination, and localized error-code banners
- **AND** Indexed Content SHALL preserve library/source/status filters, expandable fragment slices, and the collapsible Retrieval Maintenance sub-panel without nested primary scrollbars.

#### Scenario: Concepts table and inline review panel prevent squeeze

- **WHEN** Concepts renders in a narrow or standard Workbench pane
- **THEN** the fixed header and toolbar SHALL keep search, status filter, concept-overlay toggle, stale-cache notice, and batch-delete bar aligned without overlap
- **AND** `.concept-table-wrap` SHALL serve as the single primary scroll region with horizontal scroll fallback and non-wrapping status/count/action cells while keeping at most three visible alias chips plus one `+N` overflow chip per row
- **AND** the collapsible inline concept review panel SHALL remain a bounded secondary area preserving merge-target selection and queue pagination.
