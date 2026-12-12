# Spec Delta: acp-runtime-replay-profiler

## MODIFIED Requirements

### Requirement: Dashboard MUST present Replay evidence through progressive disclosure

The unified two-step `ACP Trace & Replay` surface MUST use the unified low-noise Dashboard chrome to prioritize sensitive-data warnings, structured capture telemetry, binding and saved-path quick-copy bars, validation, required inputs, 3×3 matrix progress, errors, and formal surface summaries while keeping advanced capture limits and detailed run evidence collapsible without dominating the default view.

#### Scenario: Recorder displays structured telemetry and quick-copy paths
- **WHEN** the ACP Trace Recorder is armed, recording, stopping, frozen, or saved
- **THEN** Dashboard MUST display structured lifecycle state, event count, byte size, active turns, active requests, and completion state clearly without sprawling prose
- **AND** when a bound target or saved/partial trace path is present, Dashboard MUST render it in a monospace bar with a one-click copy control and clear primary/danger/secondary action hierarchy.

#### Scenario: Replay is running
- **WHEN** a matrix is in progress
- **THEN** Dashboard MUST render nine slots grouped by `closed`, `open-inactive`, and `target-active` in a responsive 3-column grid (collapsing cleanly on narrow viewports)
- **AND** pending, current, complete, incomplete, and warning states MUST be distinguishable without depending on color alone, with live elapsed time shown on the active slot.

#### Scenario: Replay results are available
- **WHEN** one or more formal records exist
- **THEN** Dashboard MUST show per-surface completion, elapsed mean/range, events/s, and MiB/s summaries
- **AND** per-record R1/R2/R3 coverage, drain, warnings, raw metadata, and output paths MUST remain available in expandable details.

#### Scenario: Only one diagnostic source is enabled
- **WHEN** Recorder or Replay is independently source-disabled
- **THEN** the available step MUST remain usable without treating the absent step as an error
- **AND** disabled diagnostic modules MUST retain their existing release-elision behavior.
