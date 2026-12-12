# release-announcements Specification

## Purpose

Help new and returning Zotero users discover changes in the installed release and reach any follow-up action that applies to their library.

## Requirements

### Requirement: Display the current announcement once per profile

After startup and main-window readiness, the plugin SHALL display the current unseen announcement in a non-modal window. Display history SHALL use the announcement ID and record it only when the body is shown. Multiple main windows SHALL share one announcement per startup.

#### Scenario: First install or upgrade

- **WHEN** the current announcement ID is new to the profile
- **THEN** the plugin shows its bundled announcement, including when earlier IDs have already been seen.

#### Scenario: Releases share an announcement

- **WHEN** a later normal startup uses an ID already shown to the profile
- **THEN** the announcement stays closed, including after an update to another build carrying that ID.

#### Scenario: Window fails to display

- **WHEN** the announcement closes or fails before its body is shown
- **THEN** the next startup can present it again.

#### Scenario: Debug startup

- **WHEN** debug mode is enabled
- **THEN** each startup shows the current announcement once regardless of display history and preserves the normal profile history.

### Requirement: Release content is localized and replaceable

Each release SHALL be able to supply its own announcement ID, introduction, highlights and optional migration guidance. The plugin SHALL render the bundled text offline in all supported UI languages.

#### Scenario: A release has migration guidance

- **WHEN** the user reads the 0.9.0 announcement
- **THEN** it explains independent Synthesis processing, the frontend rewrite, optional semantic search and the new literature scoring with its score-only rerun for migrated papers, identifies legacy References and Citation Analysis data, and offers an action to open Dashboard → Migrations using the localized navigation labels.

### Requirement: Invite voluntary GitHub Stars

The footer SHALL invite the reader to Star the project and link to the repository. When GitHub CLI is available, the plugin SHALL also offer a Star action using the user's existing CLI authentication.

#### Scenario: The reader opens the announcement

- **WHEN** the body appears
- **THEN** the repository link is available regardless of CLI availability, and opening the announcement sends no Star request.

#### Scenario: The reader selects the CLI action

- **WHEN** the user clicks Star
- **THEN** the plugin requests a Star for the linked repository, prevents duplicate submissions while pending and reports the outcome in the UI language.
- **AND** on failure or timeout the repository link remains available.
