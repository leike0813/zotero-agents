## ADDED Requirements

### Requirement: Literature analysis can repair a blocked reference stage

The public `persist_references` command SHALL disclose the applicable repair submission through `quality_directives.repair_kind` when the reference stage has active hard blockers.

#### Scenario: A proposed split would isolate a continuation

- **WHEN** a split isolates a URL continuation or an unfinished author list from its source entry
- **THEN** the runtime SHALL identify the affected block and fragment before publishing the replacement reference workset.

#### Scenario: Original evidence supports a short or shared title

- **WHEN** a software title or an organization-authored work's title is supported by the source
- **THEN** title validation SHALL accept it unless independent evidence establishes a hard blocker.

#### Scenario: A persisted hard blocker requires new boundaries

- **WHEN** a persisted reference hard blocker is attributable to an earlier split
- **THEN** the runtime SHALL offer split repair packages based on the persisted source and reference scope
- **AND** it SHALL validate the repair generation and payload before replacing the derived workset
- **AND** it SHALL expose the regenerated core batches while preserving the persisted classification, digest, and score.

### Requirement: Literature analysis preserves explicit Skill failures

The literature-analysis apply hook SHALL fail with the supplied Skill error code and message when both fields are nonempty. It SHALL resolve this outcome before reading artifacts or making Zotero changes.

#### Scenario: The Skill fails during reference review

- **WHEN** the Skill returns a reference-review business error and empty artifact paths
- **THEN** the failed apply result SHALL identify the supplied business error.

#### Scenario: A complete legacy result contains an advisory diagnostic

- **WHEN** a result supplies its required artifacts and carries a legacy advisory diagnostic
- **THEN** the workflow SHALL apply the artifacts and retain the diagnostic.
