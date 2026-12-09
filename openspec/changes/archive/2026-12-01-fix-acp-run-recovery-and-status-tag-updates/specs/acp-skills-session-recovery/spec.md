## MODIFIED Requirements

### Requirement: ACP Skills SHALL expose connection controls
The ACP Skills panel SHALL show current connection/recovery state and provide Connect and Disconnect controls.

#### Scenario: Explicit connect while waiting for user input
- **GIVEN** a selected run is recoverable
- **AND** the run is waiting for user input
- **WHEN** the user clicks Connect
- **THEN** ACP Skills restores the session without sending a reply.

#### Scenario: Explicit connect checks the result of an incomplete automatic turn

- **GIVEN** an automatic ACP workflow run is recoverable and its workspace root is owned by the current request
- **AND** the workflow has no pending user interaction or permission request
- **WHEN** the user connects the run
- **THEN** the runner SHALL check the expected result filename at the workspace root before prompting
- **AND** it SHALL accept only a result written at or after run creation that passes the current output schema
- **AND** it SHALL use the same guarded apply and sequence continuation as a final prompt result
- **AND** concurrent Connect requests SHALL apply the result at most once.

#### Scenario: Pi recovery returns an incomplete round on a live connection

- **GIVEN** an automatic ACP workflow run owns its workspace root
- **WHEN** a recovered Pi prompt returns `end_turn` without assistant output, a structured error, or an eligible result file
- **THEN** the task SHALL remain `failed_retriable` and keep the connection within the current hard timeout
- **AND** a Connect action SHALL check for the result without starting a new prompt on that retained connection
- **AND** the runner SHALL wait for explicit Connect before applying a later result
- **AND** cancellation, detach, and terminal settlement SHALL stop result adoption.
