# zotero-skills-visual-theme Specification

## Purpose
TBD - created by archiving change unify-dashboard-sidebar-synthesis-visual-theme. Update Purpose after archive.

## Requirements

### Requirement: Browser UI surfaces SHALL share one visual theme foundation

First-party browser UI surfaces SHALL load a shared browser theme foundation,
including Dashboard, Assistant sidebar panels, Synthesis Workbench, and the
unified Workspace.

#### Scenario: Shared theme assets are loaded

- **WHEN** any first-party browser UI surface is opened
- **THEN** it SHALL load the shared theme stylesheet
- **AND** it SHALL use the shared theme runtime before page-specific rendering.

#### Scenario: Plugin brand icons use the current Zotero Agents assets

- **WHEN** the plugin loads favicon or full-logo assets
- **THEN** the bundled assets SHALL use the current Zotero Agents icon set.

### Requirement: Theme choice MUST support system, light, and dark

The plugin SHALL expose System, Light, and Dark theme choices for browser UI
surfaces.

#### Scenario: User selects a theme

- **WHEN** the user selects System, Light, or Dark in the unified Workspace
- **THEN** the shared runtime SHALL persist that choice
- **AND** all participating browser documents SHALL apply the same choice when
  loaded or notified.

### Requirement: Page-specific tokens SHALL be aliases, not independent palettes

Dashboard, Assistant, Workspace, and Synthesis page-specific tokens SHALL map
to the shared `--zs-*` token family. When host themes collapse background and
panel tokens to one flat surface color, page stylesheets MAY derive multi-tier
surface elevation and hairline border variables from `--zs-bg`, `--zs-text`, and
`--zs-accent` using Firefox/Gecko 115-compatible `color-mix(in srgb, ...)` in
both light and dark modes without introducing an independent hardcoded color
palette.

#### Scenario: Assistant panel renders in dark mode

- **WHEN** the Assistant sidebar is rendered in dark mode
- **THEN** panel background, text, borders, transcript rows, drawers, and reply
  inputs SHALL use dark-compatible shared tokens
- **AND** the page SHALL NOT force `color-scheme: light`.

#### Scenario: Workspace and Synthesis derive surface layers under host dark or light themes

- **WHEN** the unified Workspace or Synthesis Workbench renders under a Zotero
  light or dark theme
- **THEN** canvas, sidebar, card surface, elevated surface, and hairline border
  variables SHALL resolve from shared `--zs-*` tokens via Gecko 115-compatible
  `color-mix(in srgb, ...)` expressions
- **AND** switching the unified Workspace theme between System, Light, and Dark
  SHALL update all participating layers without a page-private palette or
  duplicate theme toggle.

### Requirement: Browser action icons SHALL use the shared Material Symbols subset

First-party browser UI surfaces SHALL use a local vendored Material Symbols SVG subset for in-page action and navigation icons instead of hand-drawn SVG paths or CSS pseudo-element drawings.

#### Scenario: Browser page renders shared action icons

- **WHEN** Dashboard, Workspace, Assistant, or Synthesis browser UI renders action icons
- **THEN** those icons SHALL be represented by shared `zs-icon` classes backed by vendored Material Symbols SVG files
- **AND** the page SHALL load the shared icon stylesheet before rendering page-specific controls.

#### Scenario: Brand and host integration icons are preserved

- **WHEN** Zotero toolbar buttons, Zotero tab icons, favicons, full-logo assets, or toast icons are rendered
- **THEN** they MAY keep the existing bundled PNG brand assets
- **AND** they SHALL NOT be replaced merely because browser action icons use Material Symbols.

### Requirement: Toolbar and workflow entrypoint icons SHALL match their action roles

The plugin SHALL use distinct icons for workflow execution, workspace opening,
and sidebar opening entrypoints.

#### Scenario: Workflow execution entrypoints use the play icon

- **WHEN** a workflow execution toolbar or shortcut menu entrypoint is rendered
- **THEN** it SHALL use the bundled `icon_play.png` asset.

#### Scenario: Workspace and sidebar entrypoints use dedicated icons

- **WHEN** the unified workspace toolbar entrypoint is rendered
- **THEN** it SHALL use `icon_workbench.png`.
- **WHEN** the assistant/sidebar toolbar entrypoint is rendered
- **THEN** it SHALL use `icon_sidebar.png`.

### Requirement: Workspace sidebar toggle SHALL expose open and close states

The unified Workspace SHALL render the Assistant sidebar toggle with distinct visual and accessible states for opening and closing the sidebar.

#### Scenario: Sidebar toggle reflects host state

- **WHEN** the Assistant sidebar is closed
- **THEN** the Workspace sidebar toggle SHALL show an open-panel icon and accessible label.
- **WHEN** the Assistant sidebar is open
- **THEN** the Workspace sidebar toggle SHALL show a close-panel icon and accessible label.

### Requirement: Shared visual polish SHALL preserve cross-surface layout alignment

First-party browser UI surfaces SHALL use the shared visual theme foundation
for spacing, selection colors, panel surfaces, and compact control alignment
across Dashboard, Assistant sidebar panels, unified Workspace, Synthesis
Workbench, and Workflow Settings dialog styling. The unified Workspace shell
SHALL present a compact flat top bar and mount embedded Dashboard and Synthesis
surfaces edge-to-edge without outer frame margins, card borders, or heavy
blue-filled default toolbar buttons.

#### Scenario: UI surfaces render compact controls without overlap

- **WHEN** a first-party browser UI surface renders button groups, selector
  rows, workflow cards, or dialog controls
- **THEN** controls SHALL remain visually separated and aligned within their
  row or grid
- **AND** no second-row control SHALL collapse on top of another visible
  control.

#### Scenario: Unified Workspace mounts Dashboard and Synthesis edge-to-edge

- **WHEN** the unified Workspace displays either the Dashboard or Synthesis view
- **THEN** the Workspace header SHALL render a compact single-row shell bar containing brand identity, the sliding view switcher, flat low-noise toolbar controls (Help, Online Docs, System/Light/Dark theme switch, Refresh), and the Assistant sidebar toggle with its attention badge
- **AND** the embedded view mount container SHALL occupy the full remaining viewport edge-to-edge without outer container padding, border, or rounded frame chrome
- **AND** toggling the Assistant sidebar SHALL continue delegating to the host-owned sidebar bridge without rendering a duplicate in-page sidebar drawer.

#### Scenario: Page-specific polish uses shared tokens

- **WHEN** a page-specific stylesheet adds elevated panels, selection colors,
  hover states, active states, or subtle shadows
- **THEN** it SHALL use the shared theme token family or page tokens that alias
  to shared `--zs-*` tokens
- **AND** it SHALL NOT introduce an isolated palette that breaks light/dark
  theme compatibility.

#### Scenario: Runtime visual artifacts are not source artifacts

- **WHEN** UI verification creates screenshots, browser profiles, local mock
  bundles, or temporary diagnostics
- **THEN** those outputs SHALL remain outside tracked plugin source assets and
  SHALL NOT be imported by runtime browser documents.

### Requirement: Artifact status icons SHALL use a reusable bundled SVG set

The plugin SHALL provide a bundled SVG icon set for source Markdown, digest,
references, and citation-analysis artifact status indicators.

#### Scenario: Artifact icons render in Zotero and browser UI

- **WHEN** the Zotero library Artifacts column or Synthesis Index artifact cell
  renders an artifact state
- **THEN** it SHALL use the bundled artifact SVG for that artifact type
- **AND** the icons SHALL remain visually distinct while sharing one file-style
  visual language.

#### Scenario: Missing artifacts are visually distinct

- **WHEN** Synthesis Index renders a missing digest, references, or
  citation-analysis artifact
- **THEN** the same icon shape MAY be shown with a muted or translucent missing
  treatment rather than substituting a text badge.

### Requirement: Rating stars SHALL share one cross-surface visual language

Rating renderers SHALL use one score-to-star model and equivalent accessible
states across Zotero and browser documents.

#### Scenario: Rating is rendered in either supported surface

- **WHEN** the Zotero library or Synthesis Index renders a score
- **THEN** it SHALL use the same full, half, empty, and missing star model
- **AND** colors SHALL remain legible in light, dark, and selected-row states
- **AND** the star group SHALL expose one localized accessible label.
