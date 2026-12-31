## ADDED Requirements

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
