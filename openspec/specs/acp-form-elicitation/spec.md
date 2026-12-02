# acp-form-elicitation Specification

## Purpose

Allow an ACP agent to collect structured user input during an interactive Zotero Agents connection while protecting other sessions and keeping form contents transient.

## Requirements

### Requirement: Interactive connections negotiate ACP v1 forms

The client SHALL send its implementation identity during ACP v1 initialization. It SHALL advertise form elicitation only when Assistant Workspace can collect a response for the connection owner.

#### Scenario: Connection initializes

- **WHEN** ACP Chat or interactive ACP Skills initializes a connection with form handling
- **THEN** `initialize` SHALL send protocol version `1`, the client name and version, and `clientCapabilities.elicitation.form`
- **AND** unattended connections SHALL omit the form capability.

#### Scenario: Agent explicitly reports an unsupported protocol version

- **WHEN** the agent reports a protocol version different from the requested version
- **THEN** the client SHALL reject the handshake before sending session requests.

### Requirement: Forms accept input from the current owner only

Assistant Workspace SHALL expose the oldest pending form for the selected conversation or run. The client SHALL accept forms scoped to a known session on that connection or to a pending client request on that connection.

#### Scenario: Agent requests a form during session setup

- **WHEN** an agent sends a valid `elicitation/create` in form mode tied to a pending client request
- **THEN** the selected owner SHALL receive a structured form that can be answered before the original request completes.

#### Scenario: User submits or dismisses the current form

- **WHEN** the user accepts, declines, or cancels the displayed form
- **THEN** only the matching pending request SHALL receive the corresponding ACP outcome
- **AND** an accepted response SHALL carry typed values validated against the supported required fields, choices, formats and bounds
- **AND** a decline or cancellation SHALL carry only the action.

#### Scenario: Request or submission does not match

- **WHEN** the request uses an unsupported mode, an invalid schema, or a scope outside the connection, or the submission targets an unselected owner or stale form
- **THEN** the client SHALL reject it without settling another pending form.

### Requirement: Forms remain transient through prompt and connection lifecycle changes

The client SHALL settle forms when the agent cancels them, their originating request completes, or their connection closes. Form requests and answers SHALL remain outside persisted transcripts and raw wire diagnostics.

#### Scenario: Agent cancels a form while a permission request is pending

- **WHEN** the agent sends `$/cancel_request` for the form
- **THEN** the client SHALL clear the form and return a canceled outcome while continuing to process other traffic
- **AND** the permission request SHALL remain available for its own resolution.

#### Scenario: Interactive Skills waits for a form response

- **WHEN** a running interactive ACP Skill receives a form while the prompt deadline is active
- **THEN** the prompt deadline SHALL pause while user input is pending
- **AND** it SHALL resume only once all pending form and permission waits have settled.

#### Scenario: Transcript updates while the user fills in a form

- **WHEN** only the transcript changes for the displayed owner
- **THEN** the open form and its draft SHALL remain intact.
