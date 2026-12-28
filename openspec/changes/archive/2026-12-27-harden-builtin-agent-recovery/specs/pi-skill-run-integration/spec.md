## ADDED Requirements

### Requirement: Interrupted Skill Runs expose actionable recovery state

Startup SHALL isolate each interrupted run, retain its identity, budget and results and expose a stable reason when continuation is blocked. Workspace SHALL offer only actions supported by the current execution and writeback evidence.

#### Scenario: Missing preparation or unavailable model

- **WHEN** a previously running task cannot restore its preparation or resolve the selected model
- **THEN** it leaves running state with a specific reason, makes no model request and does not block independent owners

#### Scenario: Writeback lacks inputs or confirmation

- **WHEN** a finalized outcome lacks writeback inputs or has an unconfirmed claim
- **THEN** the user can inspect the reason without an ineffective execution recovery action, repeated inference or repeated writeback

#### Scenario: Cancellation during delegation

- **WHEN** concurrent children are canceled
- **THEN** physical work remains accounted for through settlement and owned temporary resources are released after cleanup
