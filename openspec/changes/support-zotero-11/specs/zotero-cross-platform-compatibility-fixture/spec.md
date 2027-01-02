## MODIFIED Requirements

### Requirement: Supported compatibility matrix is explicit

Windows x64 and Linux x64 SHALL retain Zotero 7.0.32, 9.0.6 and 10.0.1 and add 11.0.1 for behavior and formal XPI testing. The macOS Intel and ARM64 formal XPI targets SHALL cover 10.0.1 and 11.0.1 as non-blocking evidence. New Phase 1 E2E cells SHALL remain non-blocking until calibrated and explicitly promoted. The independent WF gate SHALL keep its existing scope.

#### Scenario: Pull request matrix is planned

- **WHEN** CI requests the pull-request compatibility plan
- **THEN** it SHALL contain the existing supported lite behavioral targets
- **AND** it SHALL contain separate Zotero 10 and 11 Linux E2E cells for `SL+PM`
- **AND** each E2E cell SHALL be non-blocking until its exact calibration identity is promoted

#### Scenario: Main matrix is planned

- **WHEN** CI requests the main compatibility plan
- **THEN** it SHALL contain Zotero 7, 9, 10 and 11 Linux E2E cells covering all six Phase 1 families
- **AND** each cell's gate state SHALL follow only its explicit promotion configuration

#### Scenario: Release matrix is planned

- **WHEN** CI requests the release compatibility plan
- **THEN** it SHALL contain Zotero 7, 9, 10 and 11 Linux and Windows E2E cells covering all six Phase 1 families
- **AND** it SHALL retain two non-blocking macOS Zotero 10 formal-XPI targets
- **AND** each E2E cell SHALL verify final tag-bound plugin and sidecar identities before publication

#### Scenario: Main or release matrix is planned

- **WHEN** CI requests the main or release compatibility plan
- **THEN** it SHALL retain the supported full behavioral and formal-XPI targets for that lane
- **AND** it SHALL add only the E2E cells defined for that lane and their explicit promotion state

#### Scenario: Additional Zotero 11 targets

- **WHEN** the matrix is planned
- **THEN** it SHALL also include 11.0.1 Linux and Windows x64 behavior and XPI, non-blocking macOS x64 and arm64 smoke, and initially non-blocking E2E for PR Linux SL/PM, main Linux and release Linux/Windows full families.
