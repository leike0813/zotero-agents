## MODIFIED Requirements

### Requirement: Display the current announcement once per profile
The plugin SHALL open one non-modal window after startup and main-window readiness. It SHALL order eligible pages by semantic version and persist only displayed IDs or explicitly dismissed pages per profile.

#### Scenario: First install
- **WHEN** a new profile starts
- **THEN** show the guide and latest eligible announcement only, excluding older pages on later starts.

#### Scenario: First install or upgrade
- **WHEN** a user upgrades across several announcements
- **THEN** show unseen applicable versions oldest first, preserve legacy IDs, and retry pages closed before display on the next start.

#### Scenario: Releases share an announcement
- **WHEN** no applicable page remains
- **THEN** do not open a window.

#### Scenario: Window fails to display
- **WHEN** the window fails before showing any body
- **THEN** the same pending pages remain eligible on restart.

#### Scenario: Debug startup
- **WHEN** debug is enabled
- **THEN** show the guide and every bundled page at startup and on demand without consuming normal read history.

### Requirement: Release content is localized and replaceable
The plugin SHALL discover versioned offline assets at build time, validate all UI languages and expose only supported actions.

#### Scenario: A release has migration guidance
- **WHEN** the user reads 0.9.0
- **THEN** preserve the Synthesis, frontend, semantic search, literature scoring and legacy References and Citation Analysis guidance and localized Dashboard migration action.

#### Scenario: First steps
- **WHEN** opening the guide or 0.10.0
- **THEN** offer built-in Agent settings, with content installation, workspace and help available from the guide.
