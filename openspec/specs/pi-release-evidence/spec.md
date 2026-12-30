# pi-release-evidence Specification

## Purpose

Define which Pi checks require fresh evidence and how the release gate verifies prior results against the changes in the candidate.

## Requirements

### Requirement: Determine scope before running capacity probes
The coordinator and acceptance collector SHALL derive the same per-item plan from the complete Git diff against a verified full release baseline. Both SHALL retain current-candidate local checks, bundle verification, full host compatibility and fresh installation and upgrade checks.

#### Scenario: Ordinary change
- **WHEN** all changes are demonstrably independent of Pi behavior, providers and capacity
- **THEN** the plan permits reuse of Pi-specific behavior and manual evidence with reasons for each item

#### Scenario: Pi behavior changes
- **WHEN** Pi behavior changes with unchanged scheduling, runtime, capacity inputs and probe definitions
- **THEN** the plan requires current Pi behavior, affected manual checks and all local release checks

#### Scenario: Capacity risk or uncertainty
- **WHEN** runtime, scheduling, capacity, shared dependencies or probe definitions change, or scope cannot be established
- **THEN** all functional checks are required. Capacity exploration, selection and final measurements SHALL be opt-in and non-blocking for publication

### Requirement: Preserve evidence provenance and failures
The gate SHALL independently verify the original fully passing released baseline and current candidate, preserve the source identity of reused evidence and reject unsupported scope reductions.

#### Scenario: Invalid baseline
- **WHEN** the baseline is missing, mismatched, incomplete, itself based on reuse or has failed mandatory items
- **THEN** the gate requires fresh evidence for all mandatory items

#### Scenario: Candidate failure
- **WHEN** a current required observation fails and a previous release passed
- **THEN** the previous result cannot satisfy the failed item

#### Scenario: Modified report
- **WHEN** a report relaxes blocking flags or claims a narrower scope than the repository diff permits
- **THEN** the release gate enforces its independently derived requirements

### Requirement: Bound Pi mixed-load event-loop latency
The capacity probe and its independent evaluator SHALL apply the same inclusive event-loop P95 limit of 200 ms to Pi mixed-load exploration and final measurements on both Linux and Windows. Maximum event-loop stall and foreground admission wait with reserved capacity SHALL each remain at most 1000 ms. Peak and settled RSS increments SHALL remain at most 1 GiB and 256 MiB respectively. Missing observations, event loss, starvation, overcapacity and unexplained failures SHALL fail the measurement.

#### Scenario: Latency at the limit
- **WHEN** a complete measurement reports an event-loop P95 of 200 ms and meets every other requirement
- **THEN** the latency check passes

#### Scenario: Latency exceeds the limit
- **WHEN** a measurement reports an event-loop P95 of 201 ms
- **THEN** the capacity check fails even if every other measurement passes

#### Scenario: Recheck evidence after a threshold change
- **WHEN** the probe definition changes the latency limit
- **THEN** the capacity study requires fresh measurements and preserves prior verdicts

### Requirement: Resume host behavior by domain and case
Release evidence SHALL combine only the same clean candidate, host and version. Full coverage requires core, UI and workflow. A partial rerun SHALL preserve the complete domain inventory, identify individual outcomes and keep earlier attempts. Explicit candidate-bound operator decisions MAY cover missing manual and catalog observations only and SHALL NOT certify a full baseline.

#### Scenario: Interrupted domain
- **WHEN** a case fails and later cases are not executed
- **THEN** the domain remains incomplete until the failed and outstanding cases pass. Passing domains remain valid.

#### Scenario: Narrowed selection
- **WHEN** a retry submits a shorter case inventory or zero results
- **THEN** the retry cannot certify the domain

#### Scenario: New failure
- **WHEN** a later attempt fails for a previously passing case
- **THEN** the case blocks publication until it passes again
