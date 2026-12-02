## MODIFIED Requirements

### Requirement: ACP SkillRunner prompt failures SHALL bypass output repair

ACP SkillRunner-compatible runs SHALL classify ACP protocol-visible prompt
failures before output validation. These failures SHALL NOT be treated as
SkillRunner output contract failures and SHALL NOT trigger output repair.

#### Scenario: Empty inactive successful turn produces no repair

- **GIVEN** an ACP SkillRunner-compatible run needs structured assistant output
- **WHEN** `session/prompt` returns `end_turn`
- **AND** the prompt turn produced no non-empty assistant message text
- **AND** the plugin observed no ACP `session/update` activity during that
  prompt turn
- **AND** result-file fallback does not recover a valid result
- **THEN** the run SHALL fail with an ACP prompt failure diagnostic
- **AND** it SHALL NOT record output validation failure
- **AND** it SHALL NOT start output repair.

#### Scenario: Empty active successful turn remains output-governed

- **GIVEN** an ACP SkillRunner-compatible run needs structured assistant output
- **WHEN** `session/prompt` returns `end_turn`
- **AND** the prompt turn produced no non-empty assistant message text
- **AND** the plugin observed ACP `session/update` activity during that prompt
  turn
- **AND** the backend is outside the Pi ACP empty-turn compatibility case
- **THEN** the run SHALL continue through normal result-file fallback and output
  validation
- **AND** invalid or missing structured output SHALL remain eligible for bounded
  output repair.

#### Scenario: Pi transport retry notices do not supply workflow output

- **GIVEN** the ACP handshake or current session update identifies Pi ACP
- **WHEN** the adapter emits standalone retry notices as assistant chunks
- **THEN** the notices SHALL remain observable and SHALL be excluded from the workflow output candidate
- **AND** `end_turn` with no remaining assistant text SHALL attempt eligible result-file recovery before reporting a recoverable prompt failure
- **AND** progress-only turns and structured backend errors SHALL consume no output repair round.

#### Scenario: Protocol stop reason produces no repair

- **WHEN** `session/prompt` returns `refusal`, `max_tokens`, `max_turn_requests`,
  or a non-user-requested `cancelled`
- **THEN** the run SHALL fail with an ACP prompt stopped diagnostic
- **AND** it SHALL NOT start output repair.

#### Scenario: Protocol request error produces no repair

- **WHEN** the ACP adapter exposes a `session/prompt` request error to the plugin
- **THEN** the run SHALL fail with that plugin-visible prompt error diagnostic
- **AND** it SHALL NOT start output repair.

#### Scenario: Prompt failure remains recoverable when the session is recoverable

- **GIVEN** the ACP run has an established session that can be reattached
- **WHEN** prompt failure governance fails the current prompt chain
- **THEN** the run SHALL become non-terminal `failed_retriable`
- **AND** the conversation SHALL retain recovery information needed to reconnect
- **AND** active ACP summaries SHALL continue to expose the run as recoverable.

#### Scenario: ACP-visible backend prompt error produces no repair

- **WHEN** the ACP adapter exposes a backend prompt error from a JSON-RPC response
  or an explicit prompt-level provider `session/update` extension such as
  `backend_error` or `prompt_error`
- **THEN** the run SHALL fail with that plugin-visible prompt error diagnostic
- **AND** it SHALL NOT start output repair
- **AND** the transcript SHALL include a high-signal ACP prompt failure item.

#### Scenario: Tool failure updates remain output governed

- **WHEN** the ACP backend emits `tool_call` or `tool_call_update` with a failed
  or error status
- **AND** the prompt later returns assistant output
- **THEN** the runner SHALL NOT classify that tool update as an ACP prompt
  lifecycle failure
- **AND** the assistant output SHALL continue through normal output validation,
  apply, or bounded repair.

#### Scenario: Prompt-level provider diagnostic does not override assistant output

- **WHEN** an explicit prompt-level provider diagnostic is observed through
  `session/update`
- **AND** the same prompt turn has produced non-empty assistant text
- **THEN** the runner SHALL continue through normal output validation, apply, or
  bounded repair instead of failing solely on that diagnostic.

#### Scenario: User-interrupted turn does not become output governed

- **GIVEN** the user cancels the current ACP Skills prompt turn
- **WHEN** the backend later completes `session/prompt` with `end_turn`
- **THEN** the runner SHALL record the turn as interrupted
- **AND** it SHALL set the ACP skill run to `status = "waiting_user"`
- **AND** it SHALL clear `activePrompt` and `replyState`
- **AND** it SHALL NOT enter result-file fallback, output validation, or output
  repair
- **AND** the run SHALL remain non-terminal unless the user separately cancels
  the task.

#### Scenario: Task cancel during prompting becomes terminal canceled

- **GIVEN** an ACP Skills run has an active prompt turn
- **WHEN** the user activates task-level `Cancel Task`
- **AND** the adapter later reports `cancelRequested`
- **THEN** the run SHALL settle to terminal `canceled`
- **AND** it SHALL NOT transition to `waiting_user`
- **AND** later user replies SHALL NOT continue that canceled run.

#### Scenario: User-interrupted sequence step does not continue downstream

- **GIVEN** an ACP Skills run is executing as a non-final
  `skillrunner.sequence.v1` step
- **WHEN** the user cancels the current ACP prompt turn
- **THEN** the provider result SHALL be deferred with
  `backendStatus = "waiting_user"`
- **AND** the parent sequence SHALL remain parked on the current step
- **AND** downstream sequence steps SHALL NOT start until the user replies and
  the current step later produces a non-deferred successful result.

#### Scenario: Interrupted connected run becomes user-replyable

- **GIVEN** an ACP Skills run is connected
- **AND** the current prompt turn has been interrupted
- **WHEN** the ACP Skills panel renders the run
- **THEN** the interaction SHALL NOT be shown as agent-working
- **AND** the reply composer SHALL be enabled for normal user reply
- **AND** the current-turn cancel action SHALL NOT be exposed.

### Requirement: ACP Skills detached running runs SHALL be recoverable by explicit connect

ACP Skills SHALL treat non-terminal runs with a recoverable closed conversation
as detached recoverable runs, not as active prompt turns.

#### Scenario: Detached running run needs user reconnect

- **GIVEN** an ACP Skills run is `running`, `repairing`, or `failed_retriable`
- **AND** the run has a remote `sessionId`
- **AND** `conversationState` is `closed`
- **AND** `conversationRecoveryState` is `available`
- **AND** `activePrompt` is false
- **WHEN** the ACP Skills panel renders the run
- **THEN** the run SHALL be shown as needing user reconnect
- **AND** the composer SHALL NOT emit current-turn interrupt for that run
- **AND** the task row SHALL indicate that user action is required.

#### Scenario: Connected idle running run is not interruptable

- **GIVEN** an ACP Skills run is non-terminal
- **AND** `conversationRecoveryState` is `connected`
- **AND** `activePrompt` is false
- **AND** `replyState` is `idle`
- **WHEN** the ACP Skills panel renders the run
- **THEN** the composer SHALL NOT emit current-turn interrupt
- **AND** the current-turn cancel button SHALL NOT appear enabled.

#### Scenario: Explicit connect starts recovered continuation when no owned result is ready

- **GIVEN** a detached recoverable ACP Skills run has workflow output convergence context
- **AND** it has no pending user interaction or pending permission request
- **AND** it has no eligible validated workspace result
- **WHEN** the user connects the run
- **THEN** Host SHALL attach the existing ACP session
- **AND** Host SHALL send the recovered continuation guard prompt
- **AND** output validation, result-file fallback, repair, pending interaction,
  final apply, and sequence continuation SHALL follow the existing recovered
  continuation behavior.

#### Scenario: Explicit connect resumes reusable workflow workspace

- **GIVEN** a detached recoverable ACP Skills run is a non-final sequence step
- **AND** the original workflow workspace still exists
- **WHEN** explicit connect produces final recovered output
- **THEN** downstream ACP sequence steps SHALL reuse the original workflow
  workspace
- **AND** runner-owned result and audit paths SHALL use fresh namespaces.

#### Scenario: Explicit connect foregrounds downstream ACP sequence steps

- **GIVEN** a detached recoverable ACP Skills run is a non-final sequence step
- **AND** explicit connect produces final recovered output
- **WHEN** Host launches downstream ACP sequence steps
- **THEN** each started downstream ACP step SHALL become the selected ACP Skills
  run
- **AND** interactive downstream ACP steps SHALL request the ACP Skills panel as
  the foreground surface.

#### Scenario: Pending interaction waits after connect

- **GIVEN** a detached recoverable ACP Skills run has a pending user interaction
  or pending permission request
- **WHEN** the user connects the run
- **THEN** Host SHALL attach the existing ACP session
- **AND** Host SHALL NOT send an automatic continuation prompt
- **AND** the run SHALL remain user-actionable for the pending reply or
  permission.

#### Scenario: Recovered current-turn cancel does not detach

- **GIVEN** an ACP Skills run has been recovered and has an active prompt turn
- **WHEN** the user cancels the current turn from the composer
- **THEN** Host SHALL stop the active ACP prompt call
- **AND** the ACP session controller SHALL remain attached
- **AND** the run SHALL remain non-terminal and recoverable for later prompts.
