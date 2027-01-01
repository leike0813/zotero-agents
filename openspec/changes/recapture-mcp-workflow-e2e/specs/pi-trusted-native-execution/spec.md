## ADDED Requirements

### Requirement: Read published owner outputs
Pi SHALL permit bounded reads of generated files by canonical identity in the current owner's committed manifest outside workspace-only repair.

#### Scenario: Planning context is delivered as a file
- **WHEN** the planning tool publishes its context for a Skill Run
- **THEN** the returned file is readable through the native read tool
- **AND** the grant excludes writes, unregistered siblings, private metadata and other owners

### Requirement: Approved managed Python gate dispatch
The existing Shell tool SHALL distinguish the reserved gate actions of an eligible primary Skill from ordinary shell commands. The Host SHALL invoke the verified gate directly with its prepared Python runtime, fixed database and validated public payload, retaining Shell authorization, serial scheduling, deadlines, output limits and physical settlement.

#### Scenario: A gate action is approved
- **WHEN** a managed workflow requires Host access and the primary Skill is an approved package with a registered gate
- **THEN** only the fixed gate receives the task credential and only the registered directory is added for sibling imports
- **AND** startup failure, cancellation, timeout or completion revokes access

#### Scenario: An ordinary command uses an activated Skill
- **WHEN** the command is ordinary Shell syntax or the binding selects an auxiliary package
- **THEN** the process receives no REST credential

#### Scenario: The operator approves a deep reading action
- **WHEN** the primary Skill invokes `host-gate bootstrap` or `host-gate submit-context-request`
- **THEN** the runtime dispatches only the corresponding action of deep_reading_runtime.py with the validated workspace file runtime/input.json or runtime/payloads/context-request.json respectively
- **AND** it rejects missing files, path overrides and unrelated gate actions before issuing a credential
