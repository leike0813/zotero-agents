# Built-in Pi Runtime Spine

## Purpose

Provides a transient, browser-compatible Agent execution interface shared by future Pi Conversation and Pi Skill Run owners without making native SDK state or ephemeral sessions durable facts.

## Requirements

### Requirement: Transient session executes one turn at a time

The runtime SHALL accept an already-prepared turn, SHALL allow at most one active turn per session, and SHALL expose live session and turn handles without persisting them.

#### Scenario: A prepared turn completes
- **WHEN** a session receives a prepared turn and its model stream completes
- **THEN** the caller receives ordered project-owned events and a completed turn result

#### Scenario: A second turn overlaps an active turn
- **WHEN** a session receives another turn while its current turn is active
- **THEN** the second turn is rejected without changing the active turn

### Requirement: Turn terminal is authoritative and unique

Each admitted turn SHALL settle exactly once with a project-owned `completed`, `failed`, `canceled`, `state_unknown`, `waiting_permission`, `waiting_user`, or `suspended` result. Its result SHALL be authoritative; event-stream silence SHALL NOT imply completion. A waiting or suspended turn SHALL NOT imply terminal Skill Run success.

#### Scenario: Model stream has no incremental events
- **WHEN** the model stream completes without publishing an incremental event
- **THEN** the turn still publishes one completed terminal and resolves its result

#### Scenario: Model stream fails
- **WHEN** native model execution fails
- **THEN** the turn publishes one failed terminal and resolves a structured project-owned failure without exposing a native SDK object

### Requirement: Abort and disposal do not revive turns

Aborting an active turn SHALL request cancellation, suppress ordinary late model events, and settle with one canceled terminal. Repeated abort and disposal SHALL be idempotent.

#### Scenario: Late model event follows abort
- **WHEN** the model stream publishes an event after the turn was canceled
- **THEN** that event is absent from the caller's stream and no second terminal is published

#### Scenario: Session is disposed repeatedly
- **WHEN** a caller disposes a session more than once, including during an active turn
- **THEN** the active turn is canceled at most once and subsequent turns are rejected

### Requirement: Native runtime details stay inside the module

The runtime SHALL publish only project-owned event, result, and failure data; native Agent, Provider, model-stream event, and state objects SHALL NOT cross its interface. The browser bundle SHALL NOT require a Node.js runtime. The supported Pi core and AI SDK version SHALL be exactly 1.11.0, and this version SHALL not change the project-owned runtime contract.

#### Scenario: Faux turn runs in Zotero

- **WHEN** a deterministic faux turn runs inside the supported Zotero browser host with Pi core/ai 1.11.0
- **THEN** its normalized result matches the Node behavior without loading a Node builtin or exposing native SDK objects

### Requirement: Trusted model failure codes survive the turn boundary

The runtime SHALL preserve a known project-owned model failure code in its single failed terminal while normalizing all untrusted exceptions to a generic failure.

#### Scenario: Provider reports a classified failure
- **WHEN** the model source fails with a classified, redacted Provider failure
- **THEN** the turn publishes one failed terminal containing that project code and no native detail

#### Scenario: Unknown model exception
- **WHEN** the model source throws an unclassified exception
- **THEN** the turn publishes one generic failed terminal without the exception message

### Requirement: Whole-run LoopGuard prevents bounded repeated dispatch

Runtime execution SHALL stop with `agent_loop_limit_exceeded` only when a deterministic tool cycle of length one through five repeats five consecutive times. The Runtime SHALL preserve cycle history across Skill Run waits, interruptions and continuation. Model invocations and tool attempts SHALL have no count limit.

#### Scenario: Resume reaches a previous run limit

- **WHEN** a recovered run has legacy counters at the former limits and no repeated cycle
- **THEN** the counters do not prevent further model or tool dispatch

#### Scenario: Repeated cycle survives a wait

- **WHEN** a run repeats a tool sequence four times and repeats it again after continuation
- **THEN** the Runtime stops before dispatching another model request

#### Scenario: A batch exceeds the remaining tool budget

- **WHEN** a valid batch exceeds a legacy tool allowance
- **THEN** the Runtime submits the batch for normal Gateway admission without reserving attempts

#### Scenario: Cycle history cannot be saved

- **WHEN** the owner fails to persist the executed batch fingerprint
- **THEN** the turn fails with `persistence_failed` before another model request

### Requirement: Structured waits have distinct turn results

Runtime SHALL distinguish waiting_permission, waiting_user and suspended from completed, failed and canceled. Owner-directed waits SHALL stop further model invocation without fabricating tool answers or terminal Skill success.

#### Scenario: Interactive batch awaits an answer
- **WHEN** owner batch execution returns waiting_user
- **THEN** the turn settles waiting_user and makes no further model request

### Requirement: Prepared request controls instructions and executable tools

Every model request SHALL use the committed project preparation for instructions, messages and tool declarations. The executable tool set SHALL match those declarations. Preparing another invocation SHALL replace request facts without accumulating stale instructions or tools. Preparation failure SHALL prevent Provider dispatch.

#### Scenario: Preparation replaces tools before the first request
- **WHEN** committed preparation replaces the initial instructions and tools
- **THEN** the model sees the replacement facts and calls execute only the replacement tools

#### Scenario: Preparation fails after a tool result
- **WHEN** the next invocation cannot commit preparation
- **THEN** no next Provider request occurs and one structured failed project terminal is published

### Requirement: Project waits stop model continuation

A completed assistant/tool cycle SHALL NOT schedule another model request while the project is waiting for permission or user input, suspended, canceled, effect-unknown or blocked by LoopGuard. Normal tool continuation SHALL make only the naturally required next request. SDK cycle completion SHALL NOT independently finalize the durable owner.

#### Scenario: Tool batch waits for a user
- **WHEN** the project batch returns waiting_user
- **THEN** the turn reports waiting_user without another model request or fabricated tool reply

#### Scenario: Normal tool batch continues
- **WHEN** all admitted tool calls settle normally
- **THEN** their results enter one subsequent prepared request without an additional forced request

### Requirement: Host clock for Pi streams
The production plugin scope SHALL provide a window-independent monotonic clock for Pi response streams and tool timing.

#### Scenario: Host clock for Pi streams
- **WHEN** a stream is created before any UI window is available
- **THEN** stream creation and terminal timing succeed on supported Zotero hosts

### Requirement: Physical retry evidence isolation

Each physical model attempt SHALL own its invocation identity and sanitized evidence. Starting a retry SHALL clear the previous attempt's evidence before the next request, while the preceding invocation settles with its own evidence. A failed attempt followed by a successful retry SHALL NOT produce a turn failure or canonical `failureId`.

#### Scenario: Retry succeeds after an earlier failure

- **WHEN** the first physical attempt fails with provider evidence and the next attempt completes successfully
- **THEN** the failed attempt retains its own invocation record
- **AND** the turn completes without a final failure, user-visible failure summary or new `failureId`

#### Scenario: Retries exhaust with distinct request evidence

- **WHEN** each physical attempt fails with different request identifiers or causes and the final attempt determines terminal failure
- **THEN** the final failure evidence describes only the final attempt
- **AND** one committed canonical failure identity is referenced by the terminal and owner projections

### Requirement: Final failure identity

When execution ends in failure, the owner SHALL commit one `failure_observed` core for the final observed failure before the terminal fact and project that `failureId`. Repeated settlement SHALL reuse the identity. A later genuinely distinct failure SHALL receive a new identity.

#### Scenario: A later distinct failure gets a new identity

- **WHEN** an owner later fails for a cause distinct from an earlier committed failure
- **THEN** the new observation receives a separate `failureId`
- **AND** the earlier failure identity remains unchanged
