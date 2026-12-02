# acp-skills-session-recovery Specification

## Purpose
TBD - created by archiving change recover-acp-skills-sessions-and-replies. Update Purpose after archive.
## Requirements
### Requirement: ACP Skills SHALL preserve recoverable remote sessions
ACP Skills SHALL detach local controllers on plugin shutdown without ending remote ACP sessions when a run has a session id and was not explicitly ended or canceled.

#### Scenario: Shutdown preserves session
- **GIVEN** an ACP Skill run has `sessionId`
- **WHEN** Zotero shuts down
- **THEN** the local controller is detached
- **AND** the run is marked recoverable
- **AND** the remote session is not canceled or ended.

#### Scenario: Shutdown while waiting for user reply preserves pending input
- **GIVEN** an ACP Skill workflow run is waiting for user input
- **AND** the run has a recoverable session and pending interaction
- **WHEN** Zotero shuts down
- **THEN** the local controller is detached
- **AND** the pending interaction remains available after restart
- **AND** the run is not completed as workflow apply success
- **AND** reconnect or reply can continue the same session.

#### Scenario: Recoverable failure is represented by failed retriable
- **GIVEN** an ACP Skill run has a recoverable remote session
- **WHEN** the active prompt chain fails without terminal cancellation or
  unrecoverable session loss
- **THEN** the run status SHALL be `failed_retriable`
- **AND** terminal `failed` SHALL NOT be used to represent that recoverable
  state.

### Requirement: ACP Skills SHALL recover before replying
ACP Skills SHALL attempt to restore a missing live controller before sending a reply only for statuses that are allowed by the ACP Skills run status state machine.

#### Scenario: Reply recovers controller from waiting run
- **GIVEN** a run is `waiting_user`
- **AND** it is recoverable but has no live local controller
- **WHEN** the user sends a reply
- **THEN** the runner attempts `resumeSession`
- **AND** falls back to `loadSession`
- **AND** sends the reply to the recovered session if attach succeeds.

#### Scenario: Reply recovers controller from failed retriable run
- **GIVEN** a run is `failed_retriable`
- **AND** it is recoverable but has no live local controller
- **WHEN** the user sends a reply or explicit reconnect starts continuation
- **THEN** the runner attempts to recover the original session
- **AND** successful recovery SHALL move the run to the next non-terminal state
  required by the resumed workflow.

#### Scenario: Reply does not revive terminal failed
- **GIVEN** a run has terminal status `failed`
- **WHEN** the user or Host Bridge attempts to reply or reconnect
- **THEN** ACP Skills SHALL reject the action or report it unsupported
- **AND** the terminal run status SHALL remain `failed`.

### Requirement: ACP Skills Preserve Continuation Context On Recovered Workflow Replies

ACP Skills SHALL wrap replies sent after recovery with a continuation guard
built from persisted runtime files rather than from long-lived controller
closure state when a recoverable workflow has not completed apply.

#### Scenario: Recovered workflow reply uses file-backed continuation guard

- **GIVEN** an ACP Skill run has status `waiting_user` or `failed_retriable`
- **AND** it has a recoverable remote session and a non-terminal workflow task
- **AND** the live controller has been lost, detached, or reduced to a thin live
  session handle
- **WHEN** the user sends a reply and recovery succeeds
- **THEN** the runner sends the reply to the original `sessionId`
- **AND** the backend prompt includes a continuation guard identifying the same
  ACP Skills run and same remote ACP session
- **AND** the guard is built from persisted runtime files such as
  `run-context.json`, the input manifest, and result path metadata
- **AND** recovery SHALL NOT require request, runner, materialization, or prompt
  builder objects to be retained in the controller closure.

#### Scenario: Recovered succeeded conversation does not use workflow guard
- **GIVEN** workflow apply already succeeded for an ACP Skill run
- **WHEN** the user sends a follow-up reply after recovery
- **THEN** the runner sends the user text to the recovered session without the workflow continuation guard
- **AND** workflow apply is not triggered again.

#### Scenario: Terminal failed conversation does not use workflow guard
- **GIVEN** an ACP Skill run has terminal status `failed`
- **WHEN** reconnect or reply is attempted
- **THEN** ACP Skills SHALL NOT send a recovered workflow continuation guard
- **AND** workflow apply or sequence continuation SHALL NOT restart.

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

### Requirement: ACP Skills replies SHALL be observable
ACP Skills SHALL record reply receipt, acceptance, and rejection events.

#### Scenario: Reply action is visible
- **WHEN** the user submits a reply
- **THEN** the run records `reply-submitted`
- **AND** records either `reply-accepted` or a visible failure event.

### Requirement: ACP Skills recovery SHALL keep forensic evidence out of the UI transcript
ACP Skills SHALL keep user-facing transcript text separate from backend prompt wrappers.

#### Scenario: Backend prompt wrapper is not displayed as user text
- **GIVEN** a recovered workflow reply is wrapped with a continuation guard
- **WHEN** the ACP Skills transcript is rendered
- **THEN** the user message shows the original user reply
- **AND** the continuation guard is not rendered as the user-facing message body
- **AND** backend transcripts or diagnostics MAY retain the full wrapped prompt for investigation.

### Requirement: ACP Skills recovery SHALL restore run-scoped Host Bridge CLI access

ACP Skills SHALL reconstruct the run's Zotero host-access policy and prepare the run-scoped Host Bridge CLI environment before dependency probing or adapter creation for a recovered conversation. Recovery SHALL obtain current transient credentials instead of restoring a plaintext token from persisted run state.

#### Scenario: Required host access is reapplied before adapter creation

- **GIVEN** an ACP Skill run has a recoverable remote session
- **AND** its effective request requires Zotero host access
- **WHEN** ACP Skills restores the missing local controller
- **THEN** it SHALL rematerialize the Host Bridge profile and CLI shims in the run workspace
- **AND** it SHALL inject `ZOTERO_BRIDGE_PROFILE`, `ZOTERO_BRIDGE_TOKEN`, `PATH`, and `Path` into the backend before runtime dependency probing
- **AND** the recovered adapter SHALL receive the backend produced by that dependency path.

#### Scenario: Recovery preserves write auto-approval policy

- **GIVEN** the recovered run's effective request enables `zotero_host_access.auto_approve_writes`
- **WHEN** ACP Skills prepares Host Bridge CLI access for recovery
- **THEN** it SHALL request a replacement run-scoped write auto-approval grant
- **AND** the recovered profile SHALL identify that policy for the same request ID.

#### Scenario: Explicitly disabled host access remains disabled

- **GIVEN** the recovered run's effective request declares `zotero_host_access.required: false`
- **WHEN** ACP Skills restores the local controller
- **THEN** it SHALL NOT materialize Host Bridge CLI access
- **AND** it SHALL NOT inject a Host Bridge profile or token into the recovered backend.

#### Scenario: Missing request uses the safe recovery default

- **GIVEN** neither the run record nor file-backed context contains the original ACP Skill request
- **WHEN** ACP Skills restores the local controller
- **THEN** it SHALL default Zotero host access to required
- **AND** it SHALL default write auto-approval to disabled.

#### Scenario: Recovered token remains transient

- **WHEN** recovery obtains and injects the current Host Bridge token
- **THEN** canonical run state and events SHALL contain only the masked Host Bridge summary
- **AND** they SHALL NOT contain the plaintext token.

#### Scenario: Host Bridge preparation failure settles recovery state

- **WHEN** recovery-time Host Bridge preparation throws an error
- **THEN** ACP Skills SHALL mark conversation recovery as failed
- **AND** it SHALL clear the connecting action state
- **AND** it SHALL NOT create the recovered adapter.

### Requirement: ACP recovery SHALL participate in Host priority resumption

Recoverable ACP replies, reconnect-driven continuation, and recovered result apply associated with a live Host submission SHALL use that submission unit's priority slot coordinator. Remote autonomous progress MAY begin before local observation, but local continuation and Host apply MUST await admission.

#### Scenario: Recovered run reaches apply while yielded

- **WHEN** a recoverable ACP run produces a final result while its Host unit has no slot
- **THEN** recovered apply SHALL request priority admission
- **AND** SHALL not mutate Zotero before admission succeeds

#### Scenario: Shutdown aborts queued recovery

- **WHEN** plugin shutdown occurs while recovery input is resumption-pending
- **THEN** the unsent input SHALL be discarded
- **AND** later slot activity SHALL not send it

### Requirement: Terminal recovery resumes only the original session

ACP Skills SHALL require explicit Connect for eligible terminal conversation
recovery. Connect SHALL resume or load the recorded session id, SHALL NOT create
a replacement workflow session, and SHALL NOT send a prompt automatically.

#### Scenario: Reply requires prior terminal Connect

- **GIVEN** an eligible terminal run is detached with recovery available
- **WHEN** the user attempts Reply without Connect
- **THEN** ACP Skills SHALL reject the reply
- **AND** it SHALL leave recovery and task state unchanged.

#### Scenario: Failed recovery remains a candidate

- **GIVEN** an eligible failed run has a session and its conversation is not
  ended or unsupported
- **WHEN** one Connect attempt fails without proving resume unsupported
- **THEN** recovery SHALL remain available for a later explicit Connect
- **AND** the task SHALL remain failed with its original business error.

#### Scenario: Unsupported resume closes terminal recovery

- **GIVEN** an eligible terminal run is detached
- **WHEN** resume/load negotiation proves the session unsupported
- **THEN** ACP Skills SHALL mark conversation recovery unsupported and detach it
- **AND** it SHALL not modify terminal task or apply evidence.

### Requirement: Terminal startup reconciliation clears transient conversation state

On startup, ACP Skills SHALL normalize stale terminal connected, connecting,
prompting, and permission transient state to a closed, available, idle
conversation when the run remains otherwise eligible. It SHALL preserve task,
result, apply, output, sequence, transcript, usage, and business-error evidence.

#### Scenario: Restart cleans stale terminal prompt state

- **GIVEN** a persisted succeeded or failed run contains stale active
  conversation, prompt, or permission fields from process termination
- **WHEN** startup reconciliation loads the run
- **THEN** the conversation SHALL become closed, recoverable, and idle
- **AND** prompt and permission temporaries SHALL be cleared
- **AND** all workflow-owned terminal evidence SHALL remain unchanged.

### Requirement: Legacy failed migration requires workflow-open evidence

ACP Skills SHALL migrate a legacy `failed` record to `failed_retriable` only
when explicit workflow-open evidence exists and no terminal evidence exists.
Possessing a session id alone SHALL NOT make a failed task retriable.

#### Scenario: Terminal legacy failed record remains failed

- **GIVEN** a legacy failed run has a session but terminal apply or workflow
  evidence and no pending workflow interaction
- **WHEN** persistence migration loads the record
- **THEN** its status SHALL remain failed
- **AND** terminal conversation eligibility SHALL be derived independently.

#### Scenario: Workflow-open legacy failed record becomes retriable

- **GIVEN** a legacy failed run contains explicit pending interaction,
  convergence, apply-pending, or equivalent workflow-open evidence and lacks
  terminal evidence
- **WHEN** persistence migration loads the record
- **THEN** it SHALL retain the existing failed-to-failed_retriable migration.

### Requirement: ACP Skills recovery SHALL use the startup readiness gate

Recovery SHALL use the same cancellation signal and phase limits as initial setup while launching transport, initializing ACP, loading or resuming the session, and reapplying persisted runtime selection. Recovery SHALL publish `connected` only after the recovered session is usable.

#### Scenario: Recovery is canceled during session attach

- **WHEN** task cancellation occurs while a recovery session load or resume request is pending
- **THEN** the run SHALL become `canceled`
- **AND** the pending recovery SHALL not publish connected or send the continuation prompt if it later settles.

#### Scenario: Recovered configuration times out

- **WHEN** persisted mode, model, or configuration cannot be applied within its 60-second startup phase
- **THEN** recovery SHALL fail with phase-specific diagnostics
- **AND** no live controller SHALL remain registered from the failed attempt.
