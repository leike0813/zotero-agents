## MODIFIED Requirements

### Requirement: Candidates SHALL produce an actionable reminder

After finding migration candidates, startup SHALL offer Open migration and Later in a dialog that names the permanent Dashboard migration entry. Open SHALL navigate to the issued scan result and reuse an existing page. Later SHALL suppress repeated reminders for that checked version; a subsequent upgrade SHALL check again. An empty scan SHALL not show a migration dialog.

#### Scenario: The user opens the wizard
- **WHEN** Open migration is chosen
- **THEN** the Dashboard SHALL select Migrations and the issued preview without scanning again.

#### Scenario: A release announcement is displaying migration guidance
- **WHEN** the startup scan finds candidates while the announcement is opening or visible
- **THEN** the announcement SHALL offer the issued preview once its guidance is visible
- **AND** closing it after the candidate reminder appears SHALL postpone review.

#### Scenario: An announcement has already closed
- **WHEN** the startup scan subsequently finds candidates
- **THEN** the existing migration reminder SHALL offer Open migration and Later.

#### Scenario: The user postpones
- **WHEN** Later is chosen
- **THEN** the reminder SHALL identify Dashboard → Migrations as the manual entry
- **AND** the same version SHALL not remind again after restart.
