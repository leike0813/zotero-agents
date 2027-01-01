## ADDED Requirements

### Requirement: Bind successful mutations to frozen candidate inputs
The gate SHALL retain candidate, payload path and canonical digest before mutation. A client-preallocated mutation SHALL require the recorded ID. Pi SHALL freeze the full native arguments with identitySource pi and record the Host ID only on the confirmed action after matching its argument digest. Attachments SHALL require the confirmed parent, acquired file and a separate operation ID.

#### Scenario: Host assigns the identity
- **WHEN** an unchanged Pi payload matches the successful native receipt
- **THEN** the recorded action uses the Host ID and preparation remains unchanged
- **AND** replaying the same receipt is idempotent

#### Scenario: Evidence conflicts
- **WHEN** a payload changes, an argument digest differs, an operation is reused, or a client-preallocated ID differs
- **THEN** recording fails without rewriting preparation or committing conflicting evidence
