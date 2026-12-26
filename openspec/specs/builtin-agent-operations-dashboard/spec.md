# builtin-agent-operations-dashboard Specification

## Purpose

Give users a bounded view of built-in Agent runs, failures and audit evidence, with controls tied to the current owner.

## Requirements

### Requirement: Built-in Agent operations
Dashboard SHALL place a regular Built-in Agent tab immediately after Runtime Logs. Runs, failures and audit views SHALL offer bounded search, filtering, pagination, detail and scoped actions. The host SHALL validate owner identity and current execution before stopping work.

#### Scenario: Built-in Agent operations
- **WHEN** a user opens a failed Skill Run
- **THEN** the detail separates model execution from writeback, identifies the observed stage, and offers a scoped diagnostic export

### Requirement: Operations rows use shared failure presentation

Built-in Agent operations rows, detail, timeline and diagnostic copy SHALL use the shared localized failure presentation. Primary reason and suggestion SHALL be readable without technical codes. Technical details SHALL be shown separately and contain only sanitized values. Failure rows SHALL reference the final committed `failureId` and final observed failure rather than an earlier retried attempt.

#### Scenario: Open a failed Skill Run in normal mode

- **WHEN** a user opens a failed Skill Run from Built-in Agent operations
- **THEN** the detail shows the localized user reason and suggestion, the final `failureId`, and separately available technical details
- **AND** provider status and writeback status are shown independently

#### Scenario: Earlier retry failure is not the final row cause

- **WHEN** a run had an earlier failed physical attempt and failed again on its final attempt
- **THEN** the failure row and detail describe the final attempt's committed failure
- **AND** earlier invocation evidence remains traceable without being merged into the final summary

### Requirement: Operations history and update isolation

Tool failures and Workflow writeback failures SHALL remain distinguishable from provider failures. Historical rows without evidence or identity SHALL use compatibility presentation without migration. Bounded queries and existing detail, stop and export actions SHALL remain unchanged. Failure updates SHALL preserve unrelated Dashboard surfaces, filters, pagination and scroll state.

#### Scenario: Historical operations row

- **WHEN** an indexed historical row has only a legacy code and HTTP status
- **THEN** it shows the compatibility explanation and marks unavailable evidence rather than inventing detail

#### Scenario: Failure update does not rebuild Dashboard chrome

- **WHEN** operations failure data or the selected timeline updates
- **THEN** unrelated Dashboard regions, active filters, page selection and scroll state retain their DOM identity
