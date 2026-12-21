# Spec Delta

## MODIFIED Requirements

### Requirement: Header Actions Are Compact

The ACP chat page SHALL keep low-frequency controls out of the main conversation space and present top chrome in a compact layout that maximizes transcript height.

#### Scenario: sidebar opens

- **WHEN** the ACP sidebar page renders
- **THEN** the top chrome SHALL stay compact with primary context/drawer/details triggers visible and low-frequency status, lifecycle, display-mode, and view controls accessible through compact on-demand popovers
- **AND** no control SHALL be lost across narrow or short viewports.

### Requirement: Tool Calls Are Visually Compact

The ACP chat page SHALL reduce visual space and decorative box chrome used by tool call items while preserving distinct `plain` and `bubble` display semantics.

#### Scenario: plain mode tool call

- **WHEN** a `tool_call` item is rendered in plain mode
- **THEN** it SHALL render as a flat, borderless one-line compact tool row without redundant role-header chrome
- **AND** consecutive tool calls SHALL remain individually visible in chronological document flow.

#### Scenario: bubble mode consecutive tool calls

- **WHEN** adjacent `tool_call` items (two or more consecutive calls) are rendered in bubble mode
- **THEN** they SHALL be grouped into one compact collapsible tool activity group with lightweight role metadata
- **AND** clicking the group SHALL expand or collapse the included tool rows in place without nested card frames
- **AND** the raw ACP snapshot item list SHALL remain unchanged.
