# Workflow Menu Delta

## MODIFIED Requirements

### Requirement: Workflow menu multi-select availability MUST use lazy validation

The workflow action menu SHALL use structured availability state and reason codes. With zero or one selected item, it SHALL check availability without building requests. With multiple selected items it SHALL defer workflow-specific input filtering until invocation. Unexpected availability and preparation failures SHALL use localized generic feedback, with exception details recorded in runtime diagnostics.

#### Scenario: Single selection keeps precise menu validation

- **WHEN** a single selected item has no eligible input for a workflow, including a file-analysis item with no available source attachment
- **THEN** the workflow entry SHALL be disabled with the localized no-valid-input reason
- **AND** the availability check SHALL run without invoking request-building hooks.

#### Scenario: Availability evaluation throws

- **WHEN** workflow input availability evaluation throws an unexpected error
- **THEN** the workflow entry SHALL be disabled with the localized input-check failure reason
- **AND** the exception details SHALL be recorded in the runtime log.

#### Scenario: Multiple selection skips request preflight

- **WHEN** the workflow menu is opened with more than one selected item
- **THEN** visible workflows SHALL be available for invocation with input filtering deferred until preparation.

#### Scenario: Submit-time filtering still applies

- **WHEN** a workflow is triggered from the menu
- **THEN** preparation SHALL build requests for eligible input units and report skips or no-valid-input outcomes
- **AND** unexpected preparation failures SHALL show localized generic feedback with exception details in the runtime log
- **AND** failures during business execution SHALL follow execution failure reporting.
