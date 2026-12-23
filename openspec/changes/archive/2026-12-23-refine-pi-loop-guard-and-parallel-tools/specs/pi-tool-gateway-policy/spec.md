## MODIFIED Requirements

### Requirement: Batch admission precedes effects and preserves result order

The Gateway SHALL inspect a complete assistant tool-call batch before starting any executor. Trusted classification MAY complete asynchronously and SHALL settle before policy, permission, resource scheduling, or executor start. Structural failures SHALL prevent the whole batch from starting. Independent per-call rejections SHALL NOT suppress eligible calls. Results SHALL return in original call order despite completion order.

#### Scenario: Schedule an admitted batch

- **WHEN** a batch passes structural checks and preflight
- **THEN** conflicting canonical resource claims SHALL be serialized, while independent eligible calls SHALL be scheduled concurrently within the configured concurrency limit
- **AND** classification and preflight SHALL also respect that concurrency limit without rejecting a batch for its call count or aggregate claim cost
- **AND** deferred interaction tools SHALL follow ordinary eligible tools
- **AND** an exclusive tool SHALL NOT share a batch

#### Scenario: Duplicate identity appears in a batch

- **WHEN** two calls share a tool-call identity
- **THEN** no executor in that batch starts

#### Scenario: Two calls target one resource

- **WHEN** two eligible calls claim the same canonical write resource
- **THEN** their executions do not overlap and their results retain assistant order

#### Scenario: Permission wait and eligible work coexist

- **WHEN** a batch contains eligible and permission-required calls
- **THEN** eligible work settles before the owner receives durable pending-permission handoff

#### Scenario: Asynchronous classification rejects a path

- **WHEN** a tool classifier asynchronously finds that a path has no safe canonical identity
- **THEN** no policy grant or executor starts for that call

#### Scenario: Web calls share a source or origin

- **WHEN** independent searches use one source or independent fetches use one origin
- **THEN** eligible calls can overlap within the concurrency limit after each call passes its own authorization and network checks

#### Scenario: Generic MCP calls lack trusted read classification

- **WHEN** two calls target the same generic MCP source with possible mutation or host control
- **THEN** the Gateway serializes them even if the server advertises read-only hints
