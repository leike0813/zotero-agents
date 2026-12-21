## Purpose

Defines the one-time, fail-closed adoption of the exact legacy TypeScript Synthesis production stores by the current Rust sidecar without losing durable user facts or treating old cache state as current.

## Requirements

### Requirement: Legacy detection SHALL be exact
The runtime SHALL recognize a legacy source only when its sole legacy schema marker and required table signatures match the supported TypeScript schema. Missing, mixed, unknown, or structurally divergent sources SHALL fail without migration writes.

#### Scenario: Exact supported source
- **WHEN** the production database carries only `schema_version=2026-06-01.sidecar-cache-hard-cut` and the supported table signatures
- **THEN** the runtime accepts it as a registered legacy migration source

#### Scenario: Ambiguous source
- **WHEN** the marker or required schema differs, or a Rust foundation marker is mixed with the legacy marker
- **THEN** startup fails closed and leaves the source database unchanged

### Requirement: Migration SHALL preserve durable facts and invalidate freshness
The migration SHALL preserve user-approved facts, review state, vocabulary and staged data, Topic and Concept facts, terminal operations, external-effect receipts, and last-good projections. Rebuildable cache, index, layout, metrics, and readiness state SHALL be absent or explicitly stale after migration.

#### Scenario: Durable facts migrate
- **WHEN** a supported legacy database is migrated
- **THEN** the migrated database contains the same durable primary-keyed facts under the current schema and does not replay already-applied external effects

#### Scenario: Old cache is present
- **WHEN** legacy cache or readiness rows claim to be ready
- **THEN** the current runtime does not treat those rows as current readiness evidence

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

### Requirement: Existing canonical Topics SHALL be adopted without rewriting content
The runtime SHALL classify every recognized legacy Topic Graph row before canonical preflight. Only `materialized` rows with `has_synthesis` definition status SHALL require definitions, resolvers, paper sets, and a valid canonical current snapshot. Known placeholder, stale, and deleted graph-only rows SHALL remain durable migration input without requiring canonical current content. Adoption SHALL preserve pre-existing canonical bytes. It SHALL publish valid Topics and durable graph facts with a persistent record of Topics pending repair. Unknown graph state or an ambiguous shared source inventory SHALL fail before migration writes.

#### Scenario: Canonical sources agree
- **WHEN** every canonical-bearing legacy Topic has matching definitions, resolvers, paper sets, database state, and a valid canonical snapshot
- **THEN** current Topic state and projection are derived and the existing Topic content remains byte-identical

#### Scenario: Known graph-only Topics are present
- **WHEN** the legacy Topic Graph contains planned, stale, or deleted Topic rows and the canonical source omits them or retains metadata for them without a current snapshot
- **THEN** migration preserves those graph rows and canonical bytes
- **AND** only canonical-bearing Topics participate in canonical application projection

#### Scenario: Legacy graph state is unknown
- **WHEN** a legacy Topic Graph row has an unknown or unsupported node-type and definition-status combination
- **THEN** startup fails with `repository_legacy_topic_graph_state_invalid` before backup or migration publication
- **AND** the source database and canonical tree remain unchanged

#### Scenario: One canonical Topic source is invalid
- **WHEN** a classified canonical-bearing Topic is missing, invalid, or inconsistent across required legacy sources
- **THEN** migration SHALL record that Topic as pending repair and continue with independent Topics
- **AND** it SHALL retain the graph facts, original files, and verified legacy database backup.

#### Scenario: A pending Topic is repaired

- **WHEN** a later startup validates the retained source and verifies a valid current snapshot for a pending Topic
- **THEN** the repository SHALL publish its application state and projection and clear the pending record in one transaction.

#### Scenario: Shared source inventory conflicts

- **WHEN** a legacy source Topic identity is unexplained by the classified graph inventory
- **THEN** migration SHALL leave the source database and existing canonical files in place.

### Requirement: Real-profile acceptance SHALL protect the source sample
The acceptance harness SHALL run against an isolated minimal copy, read the matching Zotero database through a read-only snapshot, and report only schema, counts, statuses, and hashes.

#### Scenario: Acceptance completes
- **WHEN** the representative sample migrates, restarts, and passes ownership and Tag-binding checks
- **THEN** the original database and canonical-tree hashes remain identical to their pre-test values

### Requirement: Known legacy variants SHALL migrate through one validated publication
The production owner SHALL recognize the documented release-family and development-family repository variants by a read-only structural profile, normalize their durable facts into the current repository shape, validate the complete candidate, and publish the candidate as one atomic replacement. It SHALL reject unknown Synthesis tables or columns with `legacy_schema_variant_unsupported` before creating a backup or modifying production storage.

#### Scenario: Older release upgrades directly
- **WHEN** a production repository matches a supported v0.5-v0.6 or v0.7-v0.8.3 structural profile
- **THEN** the owner migrates it directly to the current Rust repository without requiring an intermediate plugin launch
- **AND** absent fields receive documented empty defaults

#### Scenario: Development facts are present
- **WHEN** a production repository contains the known planning-only or planning-plus-screening development columns
- **THEN** planning, discovery basis, and discovery outcome values are preserved in the published repository

#### Scenario: Unknown shape is present
- **WHEN** a repository contains an unrecognized Synthesis table or column
- **THEN** startup fails with `legacy_schema_variant_unsupported`
- **AND** the source database and canonical store remain byte-for-byte untouched

### Requirement: Migration retry SHALL be idempotent and data-safe
The owner SHALL create at most one source backup for a migration identity, SHALL never expose an intermediate schema as production storage, and SHALL allow an interrupted pre-publication migration to be retried from the same source facts.

#### Scenario: Validation fails before publication
- **WHEN** the shared candidate repository fails integrity, count, key, field, or hash validation
- **THEN** production continues to contain the original source repository
- **AND** a subsequent explicit recovery may safely repeat candidate construction
