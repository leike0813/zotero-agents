## MODIFIED Requirements
### Requirement: Workspace uses bounded shared source controls
Pi Skill Runs SHALL use the existing lane/source shell, canonical actions, Reply region, permission drawer, notifications and bounded transcript pagination. Every admitted owner SHALL become the selected panel owner, and a selection that no longer resolves SHALL fall back to the most recently updated remaining owner. An interactive launch SHALL focus the originating or fallback window and select the exact owner; Auto and later updates SHALL select without opening, switching or focusing the sidebar. Attention SHALL include waiting_user, waiting_permission and actionable recovery_required. Only terminal owners SHALL archive, without Restore.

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
