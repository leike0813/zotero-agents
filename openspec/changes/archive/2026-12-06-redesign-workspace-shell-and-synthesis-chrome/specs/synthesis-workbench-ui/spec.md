# Spec Delta: synthesis-workbench-ui

## MODIFIED Requirements

### Requirement: Workbench SHALL use the shared page-chrome layer

Synthesis Workbench SHALL source control, text-scale, spacing, status-badge tokens, and panel-header, back-entry, empty-state, and badge patterns from the shared page-chrome layer without private duplicates. Status chips SHALL keep semantic colors across themes, Home cards SHALL use shared neutral styling, and surface tiers SHALL derive from `--zs-*` via Gecko 115-compatible `color-mix(in srgb, ...)` without forbidden CSS features.

#### Scenario: Workbench renders a status chip

- **WHEN** a Workbench surface renders a badge or status chip in light or dark theme
- **THEN** the chip SHALL use a shared semantic variant
- **AND** its colors SHALL NOT be hardcoded outside the shared token definitions.

#### Scenario: A shared token changes

- **WHEN** a control, text-scale, spacing or badge token changes in the shared page-chrome layer
- **THEN** Workbench controls and status chips SHALL pick up the change without editing a Workbench-private palette.

#### Scenario: Workbench renders under Zotero host theme flattening

- **WHEN** Synthesis Workbench loads in Zotero 7 (Gecko 115 ESR) or Zotero 9/10 (Gecko 140 ESR) in light or dark mode
- **THEN** canvas, sidebar, card surfaces, elevated panels, and hairline borders SHALL remain visually distinct through `color-mix(in srgb, ...)` tokens grounded in `--zs-*`
- **AND** stylesheets SHALL NOT rely on unsupported CSS features such as `:has()`, `backdrop-filter`, HTML Popover API, CSS Anchor Positioning, `@starting-style`, `light-dark()`, or `transition: all`.

## ADDED Requirements

### Requirement: Synthesis sidebar SHALL group navigation tabs and surface cached review counts

Synthesis Workbench sidebar navigation SHALL render flat, low-noise list rows with a crisp active accent indicator, organize the eight navigation tabs in their preserved order into two lightweight localized sections (Knowledge Synthesis and Retrieval & Governance), support expanded and collapsed icon-rail states with readable tooltips, and display an optional open-review count badge derived solely from already-loaded cached snapshot data without issuing host reads.

#### Scenario: Sidebar renders grouped navigation in expanded and collapsed states

- **WHEN** the hosted Synthesis Workbench renders its sidebar navigation
- **THEN** the eight tabs SHALL appear in their preserved order under the Knowledge Synthesis group (Home, Topics, Concepts, Citation Graph) and the Retrieval & Governance group (Index, Vector Search, Tags, Review)
- **AND** collapsing the sidebar to icon-rail mode SHALL hide section headings and text labels while preserving each tab's accessible label, tooltip title, and active accent indicator.

#### Scenario: Sidebar surfaces open review count from cached snapshot state

- **WHEN** already-loaded cached Home or Review snapshot data reports a positive open-review count
- **THEN** the Review navigation item SHALL display a compact read-only count badge reflecting that value
- **AND** rendering the sidebar SHALL NOT trigger additional host reads, wire actions, or maintenance work when review counts are not yet loaded.

### Requirement: Synthesis outer chrome SHALL preserve multi-root isolation and flat control hierarchy

Synthesis Workbench topbar, Sidecar runtime indicator, and fixed bottom action statusbar SHALL maintain independent Preact region isolation and flat desktop-console chrome. View-level primary actions and secondary-view back links SHALL remain inside each surface's fixed panel header rather than moving into the topbar region.

#### Scenario: Topbar and Sidecar indicator render independently of business surfaces

- **WHEN** the user switches between Workbench tabs or opens the Sidecar runtime details popover
- **THEN** the topbar SHALL display the active view title alongside the native `<details>` Sidecar runtime indicator without hoisting business-surface primary buttons or Reader back links into the topbar
- **AND** updating chrome statusbar progress or opening the background jobs popover SHALL NOT rebuild unrelated mounted business surfaces or persistent graph containers.
