# Spec Delta

## ADDED Requirements

### Requirement: Scoped file delegation reuses existing Skill Run authority

Pi Skill Run SHALL allow literature analysis and deep reading to delegate declared workspace outputs and isolated temporary files within effective parent authority. It SHALL require no redundant approval for covered file writes and SHALL retain the existing approval policy for missing grants. A file grant SHALL NOT confer library mutation, host control or final submission authority.

#### Scenario: Ten independent review drafts

- **WHEN** an authorized literature analysis parent delegates ten reference batches with distinct workspace draft paths
- **THEN** all ten tasks can start under the existing concurrency limit, write their assigned drafts and return the paths without further approval
- **AND** the parent can read those drafts and remains responsible for validation and submission

#### Scenario: Deep reading uses either delivery method

- **WHEN** the parent assigns a translation batch with an authorized output file or requests a read-only JSON response
- **THEN** the child can use the selected delivery method and the read-only task receives no write tools

#### Scenario: Missing permission follows the current mode

- **WHEN** otherwise eligible tasks require a new write grant
- **THEN** interactive approval covers the batch once, enabled automatic approval follows the existing policy, and automatic execution without approval denies only uncovered writes

#### Scenario: A forbidden mutation does not block adjacent drafts

- **WHEN** a literature analysis batch contains an authorized draft, a task requesting a draft plus library mutation, and another authorized draft
- **THEN** both independent drafts can complete and only the mixed task fails with policy_denied before it starts
- **AND** the forbidden request causes no approval prompt or partial write

#### Scenario: Existing restrictions remain effective

- **WHEN** a Topic preparation or research bundle worker requests file writes, or a search ingest worker requests Zotero mutation
- **THEN** Pi denies that task even with automatic approval enabled
- **AND** an authorized search ingest worker can still deliver its assigned paper payload

#### Scenario: A file grant stays local

- **WHEN** a worker attempts to write outside its assigned scope, follow a link outside the workspace, or use another task's private temporary directory
- **THEN** the operation fails without modifying the target and the original grant stays limited to the approved task
