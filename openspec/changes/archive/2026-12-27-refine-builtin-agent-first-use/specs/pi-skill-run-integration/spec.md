## ADDED Requirements

### Requirement: Resolve usable workflow defaults before submission

A Pi-compatible workflow SHALL preserve explicit backend choices and resolve effective local model availability before execution. It SHALL allow configuration without abandoning the draft.

#### Scenario: Default backend choice

- **WHEN** no explicit selection exists
- **THEN** prefer configured Pi, otherwise an available compatible backend, otherwise the Pi configuration entry

#### Scenario: No effective model

- **WHEN** neither an explicit nor an inherited selection resolves for Pi
- **THEN** block execution and offer settings, preserve parameters on return and refresh available choices

#### Scenario: Existing settings

- **WHEN** an existing user opens a saved workflow or cancels configuration
- **THEN** preserve saved choices and do not persist inherited settings or drafts without explicit consent
