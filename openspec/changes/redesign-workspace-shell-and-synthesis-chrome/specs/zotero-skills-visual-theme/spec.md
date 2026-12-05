# Spec Delta: zotero-skills-visual-theme

## MODIFIED Requirements

### Requirement: Page-specific tokens SHALL be aliases, not independent palettes

Dashboard, Assistant, Workspace, and Synthesis page-specific tokens SHALL map to the shared `--zs-*` token family. When host themes collapse background and panel tokens to one flat surface color, page stylesheets MAY derive multi-tier surface elevation and hairline border variables from `--zs-bg`, `--zs-text`, and `--zs-accent` using Firefox/Gecko 115-compatible `color-mix(in srgb, ...)` in both light and dark modes without introducing an independent hardcoded color palette.

#### Scenario: Assistant panel renders in dark mode

- **WHEN** the Assistant sidebar is rendered in dark mode
- **THEN** panel background, text, borders, transcript rows, drawers, and reply inputs SHALL use dark-compatible shared tokens
- **AND** the page SHALL NOT force `color-scheme: light`.

#### Scenario: Workspace and Synthesis derive surface layers under host dark or light themes

- **WHEN** the unified Workspace or Synthesis Workbench renders under a Zotero light or dark theme
- **THEN** canvas, sidebar, card surface, elevated surface, and hairline border variables SHALL resolve from shared `--zs-*` tokens via Gecko 115-compatible `color-mix(in srgb, ...)` expressions
- **AND** switching the unified Workspace theme between System, Light, and Dark SHALL update all participating layers without a page-private palette or duplicate theme toggle.

### Requirement: Shared visual polish SHALL preserve cross-surface layout alignment

First-party browser UI surfaces SHALL use the shared visual theme foundation for spacing, selection colors, panel surfaces, and compact control alignment across Dashboard, Assistant sidebar panels, unified Workspace, Synthesis Workbench, and Workflow Settings dialog styling. The unified Workspace shell SHALL present a compact flat top bar and mount embedded Dashboard and Synthesis surfaces edge-to-edge without outer frame margins, card borders, or heavy blue-filled default toolbar buttons.

#### Scenario: UI surfaces render compact controls without overlap

- **WHEN** a first-party browser UI surface renders button groups, selector rows, workflow cards, or dialog controls
- **THEN** controls SHALL remain visually separated and aligned within their row or grid
- **AND** no second-row control SHALL collapse on top of another visible control.

#### Scenario: Unified Workspace mounts Dashboard and Synthesis edge-to-edge

- **WHEN** the unified Workspace displays either the Dashboard or Synthesis view
- **THEN** the Workspace header SHALL render a compact single-row shell bar containing brand identity, the sliding view switcher, flat low-noise toolbar controls (Help, Online Docs, System/Light/Dark theme switch, Refresh), and the Assistant sidebar toggle with its attention badge
- **AND** the embedded view mount container SHALL occupy the full remaining viewport edge-to-edge without outer container padding, border, or rounded frame chrome
- **AND** toggling the Assistant sidebar SHALL continue delegating to the host-owned sidebar bridge without rendering a duplicate in-page sidebar drawer.

#### Scenario: Page-specific polish uses shared tokens

- **WHEN** a page-specific stylesheet adds elevated panels, selection colors, hover states, active states, or subtle shadows
- **THEN** it SHALL use the shared theme token family or page tokens that alias to shared `--zs-*` tokens
- **AND** it SHALL NOT introduce an isolated palette that breaks light/dark theme compatibility.

#### Scenario: Runtime visual artifacts are not source artifacts

- **WHEN** UI verification creates screenshots, browser profiles, local mock bundles, or temporary diagnostics
- **THEN** those outputs SHALL remain outside tracked plugin source assets and SHALL NOT be imported by runtime browser documents.
