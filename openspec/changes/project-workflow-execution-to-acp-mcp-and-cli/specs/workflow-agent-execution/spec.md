## ADDED Requirements

### Requirement: Authenticated execution across transports
The Host SHALL expose acquire, submit_result, get_submission and report_failure through MCP and its optional CLI against the same attempt and receipt. It SHALL check current assignment and authenticated identity on every call.

#### Scenario: Cross-transport recovery
- **WHEN** an authorized agent submits over MCP and looks up the attempt over HTTP through the CLI
- **THEN** both operations refer to the same submission and no effect repeats

#### Scenario: Independent connections
- **WHEN** a connection is revoked or an unrelated connection supplies the same execution reference
- **THEN** the Host rejects the request and preserves the original receipt

### Requirement: Managed ACP execution delivery
Managed ACP workflows SHALL receive a bound execution reference and authenticated MCP connection before prompting and SHALL consume the Host receipt on initial execution and recovery.

#### Scenario: Run ends without delivery
- **WHEN** the backend exits with only final assistant text and no accepted workflow result
- **THEN** the execution reports missing delivery

#### Scenario: Reconnect after delivery
- **WHEN** the client reconnects after a successful submission
- **THEN** the original receipt is used without repeating the workflow effect
