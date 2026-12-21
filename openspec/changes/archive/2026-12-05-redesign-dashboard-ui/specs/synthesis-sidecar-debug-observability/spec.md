# Spec Delta: synthesis-sidecar-debug-observability

## MODIFIED Requirements

### Requirement: Debug Dashboard SHALL present actionable correlated event detail

The debug-only Synthesis Sidecar Dashboard SHALL render a compact lifecycle status header, a 4-item summary metric strip, a single-row filter toolbar, an anti-squeeze trace list preserving trace row identity, and a tree-structured Causal Trace detail panel where lifecycle and operation statuses use the shared semantic badge system. Each span SHALL support expandable structured `facts` inspection without crowding the timeline, and JSON copy SHALL provide visible success or failure feedback.

#### Scenario: Event timeline is displayed
- **WHEN** started, succeeded, and failed events are present
- **THEN** their statuses use accent, success, and error badge tones respectively
- **AND** the trace table keeps outcome badges, short trace identifiers, timestamps, and counts readable without column squeeze
- **AND** the selected causal trace panel renders parent/child spans with clear hierarchy and exposes only available identifiers, metrics, and capacity fields.

#### Scenario: User expands span facts in Causal Trace detail
- **WHEN** a span in the selected Causal Trace carries structured facts or metrics metadata
- **THEN** the detail panel SHALL allow expanding and collapsing that span's formatted JSON facts locally without clearing the selected trace or rebuilding unchanged trace rows
- **AND** spans without facts SHALL remain compact without empty expandable blocks.

#### Scenario: Citation Graph layout failure is selected
- **WHEN** a failed layout worker or mutation-result event is selected
- **THEN** the detail summary exposes mutation status, worker code, algorithm, graph hash, and node/edge count-to-limit pairs when available
- **AND** correlated raw-worker and semantic terminal events remain separately identifiable.

#### Scenario: Workbench retains the latest layout failure
- **WHEN** a Citation Graph layout mutation fails for the selected graph hash and algorithm
- **THEN** the Graph projection retains a bounded sanitized reason for ordinary users independently of the runtime event timeline
- **AND** debug builds may expose the stable code, mutation status, algorithm, and graph hash without titles, node identifiers, or graph payload rows.

#### Scenario: JSON copy succeeds
- **WHEN** the user copies selected and related event JSON
- **THEN** the button temporarily reports success
- **AND** the existing Dashboard toast confirms the copy

#### Scenario: JSON copy fails
- **WHEN** the clipboard operation rejects
- **THEN** the button reports failure
- **AND** the Dashboard presents a failure toast

#### Scenario: Production build is created
- **WHEN** debug diagnostics are compile-time disabled
- **THEN** the Sidecar Dashboard renderer, status projection, detail construction, and copy handler remain absent from the production artifact
