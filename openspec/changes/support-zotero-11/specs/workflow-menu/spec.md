## ADDED Requirements

### Requirement: Workflow selection remains scoped to the invoking view

Menu commands SHALL capture the source window and selected library view before queuing selection reads. Later pages SHALL retain the selection basis.

#### Scenario: Workflow selection remains scoped to the invoking view

- **WHEN** a user changes tabs during workflow preparation
- **THEN** the workflow SHALL use the initial selection or stop safely if it cannot be resolved.
