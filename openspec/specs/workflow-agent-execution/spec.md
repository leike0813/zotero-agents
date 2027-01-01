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

### Requirement: Authenticated execution across transports
The Host SHALL expose acquire, submit_result, get_submission and report_failure through MCP and its optional CLI against the same attempt and receipt. It SHALL check current assignment and authenticated identity on every call.

#### Scenario: Cross-transport recovery
- **WHEN** an authorized agent submits over MCP and looks up the attempt over HTTP through the CLI
- **THEN** both operations refer to the same submission and no effect repeats

#### Scenario: Independent connections
- **WHEN** a connection is revoked or an unrelated connection supplies the same execution reference
- **THEN** the Host rejects the request and preserves the original receipt

### Requirement: Managed ACP execution delivery
Managed ACP workflows SHALL receive a bound execution reference and authenticated MCP connection before prompting and SHALL consume the Host receipt on initial execution and recovery.

#### Scenario: Run ends without delivery
- **WHEN** the backend exits with only final assistant text and no accepted workflow result
- **THEN** the execution reports missing delivery

#### Scenario: Reconnect after delivery
- **WHEN** the client reconnects after a successful submission
- **THEN** the original receipt is used without repeating the workflow effect

### Requirement: Coordinate SkillRunner run and Host submission independently
The plugin SHALL scope a workflow assignment to one SkillRunner run, consume its Host receipt through normal and recovered execution paths, and keep the actual backend terminal state.

#### Scenario: Backend terminates after Host apply
- **WHEN** the Host has applied the result and the backend later fails
- **THEN** the business receipt remains successful and a dependent workspace reuse waits for explicit recovery

#### Scenario: Missing required delivery
- **WHEN** the backend terminates and the Host confirms that no delivery was accepted or is in progress
- **THEN** the adapter reports missing delivery without fetching a REST result or bundle

#### Scenario: New job on an original backend
- **WHEN** a backend supports SkillRunner jobs and does not explicitly advertise workflow delivery
- **THEN** a new workflow uses the existing SkillRunner job and REST output protocol

#### Scenario: Backend opts into workflow delivery
- **WHEN** the backend explicitly supports workflow delivery for a new managed job
- **THEN** the provider sends a run-specific execution reference and scoped connection credentials, and an auto job disables cache reuse
- **AND** installed and uploaded Skills deliver the business output to the Host and use a separate backend completion marker

#### Scenario: Backend loses the capability during a managed sequence
- **WHEN** a successor to a managed step would run on a backend that no longer advertises workflow delivery
- **THEN** the provider reports the missing capability before creating the successor job
