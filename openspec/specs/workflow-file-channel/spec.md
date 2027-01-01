# workflow-file-channel Specification

## Purpose

Define how the Host authorizes and streams workflow files, verifies complete transfers and preserves accepted results for recovery.

## Requirements

### Requirement: Execution-scoped file transfer
The Host SHALL authorize each transfer against the live caller, execution, resource, direction and fixed content version. It SHALL stream bytes with bounded memory and disk admission, and expose a durable reference only after complete verification.

#### Scenario: Changed input
- **WHEN** a referenced input has changed before delivery
- **THEN** the client cannot promote the new bytes as the assigned input

#### Scenario: Interrupted transfer
- **WHEN** transfer is canceled, over budget or disconnected
- **THEN** partial bytes cannot become a valid resource and existing targets and recovery material remain protected

### Requirement: Managed result custody
The workflow SHALL accept a managed result through its existing submission owner, independently of transfer completion and backend termination.

#### Scenario: Retry after lost response
- **WHEN** a caller retries the same accepted resource after disconnect or restart
- **THEN** the original durable receipt is returned without repeating effects
