## ADDED Requirements

### Requirement: Backend Manager aligns with shared design tokens and viewport-safe selects

Backend Manager surfaces, provider tabs, buttons, status chips, warning notices, and preset modals SHALL use the shared `page-chrome.css` 5-tier design tokens in light and dark themes without hardcoded light-mode colors. Shared `CustomSelect` and `CustomMultiSelect` menus SHALL use viewport-clamped `position: fixed` positioning when layout geometry is present so dropdowns escape scrollable containers without overflowing the window.

#### Scenario: Backend Manager renders in dark theme
- **WHEN** Backend Manager is viewed in dark theme with ACP status chips and preset isolation warnings
- **THEN** chips and warnings render with theme-aware semantic tokens rather than hardcoded light colors

#### Scenario: CustomSelect opens near the edge of a scrollable profile list
- **WHEN** a user opens a `CustomSelect` menu near the bottom or edge of the Backend Manager body
- **THEN** the menu flips upward or clamps within viewport bounds while remaining inside its `.custom-select` container

## MODIFIED Requirements

### Requirement: Backend Manager SHALL expose independent Built-in Agent configuration

Backend Manager SHALL retain a read-only fixed-backend Zotero Agent status and an action opening or focusing its independent settings window, keeping the Built-in Agent tab limited to the single launcher button without extra controls or text. All detailed model, authentication, MCP, search and maintenance editing SHALL belong to that window. Settings actions SHALL persist independently of Backend Profile rows and SHALL leave ACP, SkillRunner and Generic HTTP actions unchanged.

#### Scenario: Save a Pi configuration
- **WHEN** the user saves or disables a Pi configuration in the independent settings window
- **THEN** Pi state is updated while existing Backend Profile configuration and drafts remain unchanged

#### Scenario: Open settings while Backend Profiles are unsaved
- **WHEN** the user opens Zotero Agent settings from Backend Manager
- **THEN** its independent window opens without saving or discarding Backend Profile drafts

#### Scenario: No usable configuration exists
- **WHEN** the catalog or saved selection is incomplete or unavailable
- **THEN** the summary displays its basic state and offers configuration rather than an execution action
