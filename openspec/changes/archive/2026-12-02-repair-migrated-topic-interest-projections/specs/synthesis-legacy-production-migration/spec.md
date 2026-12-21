## MODIFIED Requirements

### Requirement: Migration publication SHALL be recoverable

The runtime SHALL create and verify one content-addressed legacy backup before publishing a migrated database. A failure before successful validation and publication SHALL leave the legacy database usable and the backup independently readable. Initial adoption and publication of a repaired pending Topic SHALL project its retained interest metadata. Current-schema startup SHALL perform no migration write except to recover a proven, unmodified legacy interest omission.

#### Scenario: Migration succeeds

- **WHEN** conversion and all integrity, schema, DTO, and fact-count checks pass
- **THEN** the current database is published atomically and the verified legacy backup remains available

#### Scenario: Migration fails

- **WHEN** conversion or validation fails
- **THEN** startup fails without exposing a partially migrated production database

#### Scenario: An unchanged migrated projection has no interests

- **WHEN** the retained legacy backup identifies the same materialized Topic and interest source, the current canonical snapshot validates, and the current application state and projection still match the original migration result
- **THEN** the runtime SHALL verify the repository evidence in the write transaction and restore only the missing interest metadata
- **AND** subsequent startup SHALL leave the recovered projection unchanged.

#### Scenario: Evidence is absent or the Topic changed

- **WHEN** the backup is unavailable, an interest source or canonical basis differs, or a later operation has updated the projection
- **THEN** the runtime SHALL preserve that Topic and continue processing independent candidates.
