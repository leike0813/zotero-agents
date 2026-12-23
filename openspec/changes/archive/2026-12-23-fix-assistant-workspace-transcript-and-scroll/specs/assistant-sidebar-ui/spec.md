# Spec Delta

## MODIFIED Requirements

### Requirement: Transcript rows provide uncluttered hierarchy, message copy, and scroll-to-bottom navigation

The shared transcript renderer SHALL omit redundant nested rounded-card chrome around rows while preserving `plain` mode (ungrouped single-line tool rows, hidden tool/workspace role headers, collapsed thoughts) versus `bubble` mode (folding consecutive 2+ `tool-call` items into collapsible `tool-activity-group`, visible role headers, collapsed thoughts, directional bubbles). User and assistant messages SHALL expose a keyboard-focusable copy button, and scrolling away from the tail SHALL show a scroll-to-bottom control driven by existing stickiness state.

#### Scenario: Plain and Bubble modes preserve functional display differences

- **GIVEN** a transcript contains consecutive tool calls, a workspace activity row, a thought row, and assistant/user messages
- **WHEN** rendered in `plain` mode
- **THEN** each tool call renders as an individual flat one-line row without role-meta headers and thoughts default to a collapsed preview
- **AND** when switched to `bubble` mode, consecutive 2+ tool calls fold into one collapsible `tool-activity-group`, role metadata labels appear, and thoughts default to collapsed.

#### Scenario: User copies a transcript message

- **WHEN** the user activates the copy button on a user or assistant transcript message
- **THEN** the message's text content is copied to the clipboard without button or badge labels
- **AND** the button shows localized copied feedback briefly without rebuilding unrelated rows or regions.

#### Scenario: Scroll-to-bottom appears only when scrolled away from tail

- **GIVEN** a transcript with scrollable overflow is following the tail
- **WHEN** the user scrolls upward away from the bottom
- **THEN** the scroll-to-bottom control becomes visible
- **AND** clicking it returns the viewport to the tail and hides the control.

#### Scenario: Hidden content does not inflate the scroll range

- **WHEN** the renderer estimates unmeasured tool rows and collapsed thoughts with long bodies
- **THEN** estimates SHALL reflect their compact presentation and exclude hidden content
- **AND** expanding a thought SHALL account for its visible body.

### Requirement: Shared transcript renderer preserves multi-page continuity

The shared virtual transcript renderer SHALL retain non-overlapping cached pages when a tail page, historical page, or terminal mutation arrives. It SHALL reconcile rows and virtual gaps by stable keys, preserve a stable row-or-gap anchor across structural and measurement commits, and apply bottom following only for the current owner generation while the user remains explicitly at the tail.

#### Scenario: Tail update preserves older pages

- **GIVEN** a virtual transcript has a tail page and at least two older cached pages
- **WHEN** a new tail page and a terminal item patch are rendered
- **THEN** all non-overlapping older pages SHALL remain available without duplicate rows
- **AND** the terminal row SHALL remain at its stable logical position.

#### Scenario: Page replacement is range-scoped

- **WHEN** an incoming page has the same page identity or overlaps an existing logical index range
- **THEN** the renderer SHALL replace only the same or overlapping range
- **AND** it SHALL preserve every non-overlapping cached page.

#### Scenario: Spacer DOM matches the virtual layout

- **WHEN** page merges or row measurements change unloaded and offscreen gaps
- **THEN** keyed edge, inter-page, and loading spacers SHALL appear in logical order
- **AND** their DOM heights SHALL match the current virtual layout.

#### Scenario: Terminal update does not pull an anchored user to the bottom

- **GIVEN** the user has scrolled away from the tail
- **WHEN** a terminal patch or row-height remeasurement commits
- **THEN** the renderer SHALL restore the stable visible anchor and offset
- **AND** it SHALL NOT scroll to the bottom.

#### Scenario: Stale bottom-stick callback cannot move the viewport

- **GIVEN** bottom-stick animation work is pending
- **WHEN** the owner or document generation changes, or the user scrolls away
- **THEN** the callback SHALL revalidate those conditions before writing `scrollTop`
- **AND** stale work SHALL leave the viewport unchanged.

#### Scenario: History remains accessible during streaming

- **GIVEN** an incremental update has moved the tail past a cached history page
- **WHEN** the user scrolls into an unloaded range before or between cached pages
- **THEN** the renderer SHALL request the missing history without requiring a fresh tail snapshot
- **AND** newly rendered collapsible rows SHALL remain interactive.

#### Scenario: Delayed scroll events do not resume following

- **GIVEN** a user reading history is near the bottom after the content shrinks
- **WHEN** a delayed scroll event reports the restored position without downward movement
- **THEN** following SHALL remain disabled until the user scrolls down near the tail or explicitly returns to the bottom.

#### Scenario: Upward wheel input precedes the scroll event

- **WHEN** the user wheels upward from the tail while a bottom adjustment is pending
- **THEN** the pending adjustment SHALL NOT override that input.

#### Scenario: A hidden transcript becomes visible

- **WHEN** a hidden transcript is shown and its rows can be measured
- **THEN** hidden measurements SHALL NOT displace the visible reading position
- **AND** the virtual layout SHALL retain fractional row heights when summing spacer distances.
