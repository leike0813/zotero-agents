# workflow-agent-execution Specification

## Purpose
Give assigned workflow agents durable result receipts and let the Host apply a validated submission while its backend session is still active.
## Requirements
### Requirement: Bind each execution attempt to its assigned step
The Host SHALL bind a stable execution reference to the assigned actor, step, definition, input versions, Skill, and result contract. Each call SHALL check current authorization. Completion SHALL preserve authorized receipt access.

#### Scenario: Concurrent work
- **WHEN** an actor acquires one step repeatedly while a different actor holds another assignment
- **THEN** each authorized reference resolves its original context and a cross-assignment mutation is rejected

### Requirement: Take custody before acknowledging results
The Host SHALL validate and durably take custody of results before acceptance. Within an attempt equivalent results SHALL return the same submission facts. Only an authorized correction can replace an accepted result through a linked successor.

#### Scenario: Lost reply and retry
- **WHEN** the first response is lost and the agent resubmits equivalent business data through another handle
- **THEN** the Host returns the existing receipt and applies the result at most once

### Requirement: Recover workflow effects independently of backend termination
The Host SHALL allow accepted submissions to apply during an active run, atomically persist receipt transitions, preserve known effects and require reconciliation for interrupted writes. Recovering an accepted result SHALL revalidate authorization and the bound inputs and definition.

#### Scenario: Interrupted write
- **WHEN** the Host restarts after entering apply with no definitive outcome
- **THEN** the outcome is unknown, its materials remain protected and recovery does not replay the write

#### Scenario: Backend fails after apply
- **WHEN** business apply succeeds before a backend fails
- **THEN** its success receipt remains available and terminal processing does not apply it again
