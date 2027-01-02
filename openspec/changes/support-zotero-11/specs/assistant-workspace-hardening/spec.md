## ADDED Requirements

### Requirement: Assistant docks follow library views

Each window SHALL retain a single Assistant shell across library tab switches. View setup and teardown SHALL affect only that view’s toolbar, dock and listeners. A failed view SHALL leave other views usable and record its tab identity, error code and recovery state.

#### Scenario: Independent view failure

- **WHEN** the middle of three views fails to mount
- **THEN** the first and third views SHALL remain usable without duplicate controls

#### Scenario: Workspace opened from another window

- **WHEN** a Workspace or Synthesis tab already exists
- **THEN** the command SHALL focus its owner window and select the existing tab
- **AND** a late close callback from a former owner SHALL leave the new instance usable

#### Scenario: Assistant docks follow library views

- **WHEN** a library tab is opened, reordered or unloaded
- **THEN** each loaded view SHALL own its dock and a window SHALL reuse its shell without resetting unrelated transcript or draft state.
