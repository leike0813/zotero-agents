# pi-release-evidence Specification

## Purpose

Define which Pi checks require fresh evidence and how the release gate verifies prior results against the changes in the candidate.

## Requirements

### Requirement: Determine scope before running capacity probes
The coordinator and acceptance collector SHALL derive the same per-item plan from the complete Git diff against a verified full release baseline. Both SHALL retain current-candidate local checks, bundle verification, full host compatibility and fresh installation and upgrade checks.

#### Scenario: Ordinary change
- **WHEN** all changes are demonstrably independent of Pi behavior, providers and capacity
- **THEN** the plan permits reuse of Pi-specific behavior, manual and capacity evidence with reasons for each item

#### Scenario: Pi behavior changes
- **WHEN** Pi behavior changes with unchanged scheduling, runtime, capacity inputs and probe definitions
- **THEN** the plan requires current Pi behavior, affected manual checks and both final platform measurements and permits reuse of exploration

#### Scenario: Capacity risk or uncertainty
- **WHEN** runtime, scheduling, capacity, shared dependencies or probe definitions change, or scope cannot be established
- **THEN** full acceptance including eight explorations and both final measurements is required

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
