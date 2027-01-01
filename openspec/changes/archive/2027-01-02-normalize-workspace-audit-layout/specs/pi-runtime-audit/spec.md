## MODIFIED Requirements

### Requirement: One fact owner and one ordinary audit sink

Audit SHALL record each fact once at its owning execution seam after any corresponding canonical commit. Owner evidence SHALL use `.audit/pi/audit.ndjson` in its managed workspace; ownerless evidence SHALL use existing Runtime Log retention. Audit SHALL reuse the normalized log structure and SHALL NOT duplicate semantic bodies, failure core fields or business state. Failure evidence SHALL contain only its identity and location/correlation.

#### Scenario: Tool receipt propagation

- **WHEN** a tool receipt commits and propagates through owner and Workspace projections
- **THEN** exactly one corresponding structural audit record is written by its fact owner

#### Scenario: Reopening owner diagnostics

- **WHEN** the owner has only a legacy `runtime-audit/audit.ndjson`
- **THEN** the runtime SHALL continue that log without copying it and SHALL NOT reclaim shared preparation files.
