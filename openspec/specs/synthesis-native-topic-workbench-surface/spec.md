# synthesis-native-topic-workbench-surface Specification

## Purpose
Defines the native compatibility boundary for Topic and Workbench operations, including public projection, pagination, optional-field, and stable error behavior across the Rust sidecar route.
## Requirements
### Requirement: Topic and Workbench operations SHALL preserve the public contract

The native compatibility boundary SHALL implement exactly the operations assigned by the R9a operation-ownership matrix. Requests, results, pagination, optional-field behavior, and stable error categories MUST remain compatible with the public `SynthesisClient` contract. Internal operational and persistence DTOs MUST be adapted to the public UI projection and MUST NOT be returned as a surface result. Every Workbench surface result MUST satisfy the recursively concrete capability result definition selected by the original surface and Review-tab request. Home and Topics MUST remain readable without decoding complete historical Topic bundles, and Review projections MUST expose closed decision DTOs rather than stored proposal payloads.

#### Scenario: Workbench chrome is read
- **WHEN** a caller invokes `client.getSynthesisWorkbenchChromeInput`
- **THEN** Rust returns `maintenance.summary` and `maintenance.backgroundJobs`
- **AND** it does not require the UI to interpret the internal `cacheReadiness` list

#### Scenario: Workbench Index is read after refresh
- **WHEN** Reference Refresh has committed a ready cache basis and the caller invokes the Index surface
- **THEN** Rust returns `registry.cacheStatus` and current-library-backed `registry.rows`
- **AND** a repeated surface read returns the same ready projection without another refresh

#### Scenario: Every Workbench surface is read through native composition

- **WHEN** a caller reads Home, Topics, Index, Graph, Tags, Concepts, Reader, or any Review tab through the native client
- **THEN** the Rust result passes the request-selected public capability result definition
- **AND** the result remains consumable by the shared Workbench UI snapshot adapter

#### Scenario: A non-empty Citation Graph is read

- **WHEN** Reference Refresh and Citation Graph rebuild have committed a graph containing nodes and edges
- **THEN** the Graph result passes native capability validation without dropping its mixed-case public fields
- **AND** UI projection retains visible nodes and edges

#### Scenario: Historical Topics are listed in Workbench

- **WHEN** stable Topic application state points to a historical bundle that cannot decode as the current full Topic record
- **THEN** Home and Topics return the lightweight Topic identity, readiness, counts, and status required by the UI
- **AND** the read does not migrate or deserialize the complete historical definition, resolver, or projection payload

#### Scenario: Persisted Review rows are read

- **WHEN** Reference, Concept, or Topic Graph Review contains non-empty persisted rows
- **THEN** the native projection returns the closed DTO selected for that Review tab
- **AND** storage-only proposal, candidate, representative, raw sample, and source-record fields do not cross the boundary
- **AND** an absent manifest identity is returned as `null` rather than an empty hash

#### Scenario: Internal and public request shapes differ
- **WHEN** the public method omits basis hashes or worker payload details owned by the runtime
- **THEN** the compatibility boundary derives them from a coherent native snapshot
- **AND** it does not require the caller to supply internal application fields

### Requirement: Native Topics SHALL support independent continuations

The Topics surface SHALL return artifact and graph page metadata separately. The initial request SHALL read both streams. A continuation SHALL read only the streams whose cursors are supplied and reject a changed expected graph revision.

#### Scenario: A batch contains no readable artifacts

- **WHEN** a batch contains only unavailable artifacts and more records remain
- **THEN** the returned cursor advances past those records so later readable artifacts remain reachable.

#### Scenario: Graph records span batches

- **WHEN** nodes, edges or review records exceed their respective batch sizes
- **THEN** the graph cursor advances until all three sets have been read in stable ID order
- **AND** an edge is returned even if its endpoints occur in different batches.

### Requirement: Native Topics SHALL preserve planned topic lifecycle
The native Topics surface SHALL expose planned, stale, and materialized lifecycle states with definition, scope, resolver identity, revision, basis, provenance, and planning payload. Plan application SHALL use compare-and-set revision semantics and SHALL not create provisional topic memberships.

#### Scenario: Workflow applies a current topic plan
- **WHEN** a workflow reads planning context and applies a plan against the same revision
- **THEN** the native surface persists the planned topic metadata and returns the new revision
- **AND** no topic membership is materialized until the authoritative materialization operation succeeds

#### Scenario: Workflow applies a stale topic plan
- **WHEN** the expected planning revision no longer matches
- **THEN** plan application fails with a stable conflict result without changing the current plan

#### Scenario: Caller filters planned topics
- **WHEN** the caller lists workflow topic options with the `planned` filter
- **THEN** only planned lifecycle options are returned through the cross-language client contract

### Requirement: Native discovery SHALL preserve screening outcomes
Discovery application SHALL ingest candidate source-membership facts and persist accepted, screened-out, and superseded outcomes with their basis. A changed basis SHALL reopen a previously screened-out candidate for evaluation.

#### Scenario: Candidate remains on the same basis
- **WHEN** a screened-out candidate is rediscovered with the same basis
- **THEN** the native surface preserves its screening outcome

#### Scenario: Candidate basis changes
- **WHEN** a screened-out candidate is rediscovered with a different basis
- **THEN** its lifecycle returns to open while preserving the new basis

### Requirement: Native Topic Detail SHALL adapt discovery storage to the public candidate contract

The native Topic Workbench surface SHALL map internal discovery records to the strict public candidate DTO before returning Topic Detail or discovery-command results. It MUST NOT expose internal lifecycle states, raw matching fields, outcome payloads, or arbitrary stored properties.

#### Scenario: Ready Topic Detail crosses the native surface
- **WHEN** the Topic application returns actionable discovery candidates
- **THEN** native Topic Detail returns bounded open and rejected candidate arrays that satisfy the public capability result definition

#### Scenario: Stored record contains private fields
- **WHEN** a discovery record contains matching details, outcome data, or unknown storage extensions
- **THEN** the public candidate contains only the allowlisted candidate fields
- **AND** the complete Topic Detail still passes recursive capability validation

#### Scenario: Discovery status changes
- **WHEN** the native surface commits reject or restore for a valid hint
- **THEN** its result returns the updated strict public candidate rather than the stored payload

### Requirement: Materialized Topic reads SHALL accept production metadata forms

Topic writes and reads SHALL share resolver normalization and preserve Concept evidence and relations supplied as text or structured objects. Missing resolver selector arrays SHALL represent empty selections. Invalid explicit values SHALL remain errors. Existing materialized Topics SHALL be readable without a database rewrite or content loss.

#### Scenario: Sparse resolver survives materialization and reopen
- **WHEN** a Topic is materialized with paper references and an omitted collection selector
- **THEN** detail, list and context reads return its content with a complete normalized resolver
- **AND** reads still succeed after the service reopens the repository

#### Scenario: Concept metadata keeps text and structured entries
- **WHEN** a materialized Topic contains text and structured Concept evidence or relations
- **THEN** native and TypeScript public reads retain those entries unchanged
- **AND** no conceptual identity is inferred from relation prose

#### Scenario: Invalid resolver input is refused
- **WHEN** an explicit resolver selector or combine value is invalid
- **THEN** the write fails before canonical promotion
- **AND** patch updates without a resolver retain the previous resolver
