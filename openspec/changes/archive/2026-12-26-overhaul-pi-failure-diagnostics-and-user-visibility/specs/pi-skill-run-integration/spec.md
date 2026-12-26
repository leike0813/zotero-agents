## ADDED Requirements

### Requirement: Independent failure and writeback axes

Provider failures, tool failures and Workflow writeback receipts SHALL remain separate facts and presentation axes. Provider and tool failures SHALL use the shared localized explanation and canonical `failureId`. Writeback failure SHALL remain a Workflow apply receipt outcome with its own localized explanation and receipt evidence. No layer SHALL overwrite another layer's status or failure identity.

#### Scenario: Writeback fails after provider success

- **WHEN** a Skill Run seals a valid provider result and the Workflow writeback receipt later fails
- **THEN** the provider outcome remains successful while writeback is shown as failed with its localized explanation
- **AND** no provider failure or replacement `failureId` is invented

#### Scenario: Provider fails before writeback

- **WHEN** a Skill Run fails during model or tool execution and no writeback is attempted
- **THEN** the failure explains the provider or tool cause and suggestion
- **AND** the run is not presented as a failed writeback

### Requirement: Recovered tool failures and legacy Skill Runs

A recovered tool error SHALL remain visible in history without failing a later valid provider result. Skill Run failure updates SHALL preserve unrelated Workspace region DOM identity. Historical runs without structured evidence SHALL use compatibility presentation without migration or invented evidence.

#### Scenario: Tool error is recovered

- **WHEN** a tool call fails but a later valid result is sealed and accepted
- **THEN** the earlier tool observation remains inspectable
- **AND** it does not replace the successful provider outcome with a terminal failure

#### Scenario: Legacy Skill Run failure

- **WHEN** a historical Skill Run has a legacy failure code without structured evidence
- **THEN** it renders the shared compatibility explanation without migration or invented evidence
