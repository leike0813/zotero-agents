## Purpose

Give users a bounded view of built-in Agent runs, failures and audit evidence, with controls tied to the current owner.

## ADDED Requirements
### Requirement: Built-in Agent operations
Dashboard SHALL place a regular Built-in Agent tab immediately after Runtime Logs. Runs, failures and audit views SHALL offer bounded search, filtering, pagination, detail and scoped actions. The host SHALL validate owner identity and current execution before stopping work.

#### Scenario: Built-in Agent operations
- **WHEN** a user opens a failed Skill Run
- **THEN** the detail separates model execution from writeback, identifies the observed stage, and offers a scoped diagnostic export
