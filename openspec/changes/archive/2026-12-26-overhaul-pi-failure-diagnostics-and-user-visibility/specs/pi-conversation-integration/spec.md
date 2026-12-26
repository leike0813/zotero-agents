## ADDED Requirements

### Requirement: Conversation failure explanation

Conversation status, owner control, transcript terminal status and details SHALL use the shared failure presentation for the final observed failure. Normal mode SHALL show the localized title, reason and suggestion without a raw failure code. Technical identifiers SHALL appear only in details, copied diagnostics or Dashboard detail.

#### Scenario: Provider failure in normal mode

- **WHEN** a Conversation turn fails with a classified provider cause
- **THEN** the visible failure explanation states the localized reason and next step
- **AND** the failure code, request identifier and invocation identifier appear only in technical details

### Requirement: Conversation failure compatibility and isolation

Conversation SHALL retain the committed final `failureId` and safe evidence across updates and reloads. Historical records without evidence or identity SHALL use compatibility presentation without migration or invented facts. Failure-only updates SHALL preserve unrelated Workspace region DOM identity and transcript pagination.

#### Scenario: Historical Conversation failure

- **WHEN** a stored Conversation terminal has only a legacy failure code and optional HTTP text
- **THEN** it renders the compatible localized explanation without inventing evidence or a missing `failureId`

#### Scenario: Failure update preserves Workspace regions

- **WHEN** a turn publishes a failure or updates its failure details
- **THEN** only the owning status, transcript or details content updates
- **AND** unrelated toolbar, banner, plan, hint, reply, drawer and transcript virtual-list nodes retain their identity
