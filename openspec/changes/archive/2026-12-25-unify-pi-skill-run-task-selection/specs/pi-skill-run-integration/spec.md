## MODIFIED Requirements
### Requirement: Workspace uses bounded shared source controls
Pi Skill Runs SHALL share the lane and source shell, canonical actions, Reply region, permission drawer, notifications and bounded transcript pagination. Each admission SHALL select its owner. Interactive launches SHALL focus the exact run once. Auto runs and later updates SHALL preserve foreground focus. Attention SHALL include waiting_user, waiting_permission and actionable recovery_required. Only terminal owners SHALL archive, without Restore.

#### Scenario: Auto admission selects without foregrounding
- **WHEN** an Auto Pi Skill Run owner is admitted
- **THEN** it becomes the selected Pi Skill Runs owner
- **AND** the sidebar is not opened, switched or focused

#### Scenario: Interactive admission foregrounds the exact owner
- **WHEN** an interactive Pi Skill Run owner is admitted
- **THEN** the originating or fallback window focuses Assistant Workspace on the Pi Skill Runs source with that owner selected

#### Scenario: Selection falls back after the selected owner disappears
- **WHEN** the selected owner is archived or deleted, or a process starts without a selection
- **THEN** the panel selects the most recently updated remaining owner
- **AND** an empty owner list leaves no owner selected

#### Scenario: A model streams while the Reply draft is unchanged

- **WHEN** transcript chunks arrive for the selected owner
- **THEN** Reply and all other unchanged chrome subtrees preserve their DOM identities

#### Scenario: Transcript refresh and owner switch

- **WHEN** the workspace updates a transcript or changes owner
- **THEN** Transcript-only updates SHALL preserve every non-transcript managed region DOM identity; owner switches SHALL first publish loading before page reads.
