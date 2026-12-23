# provider-adapter Specification

## Purpose
TBD - created by archiving change m2-baseline. Update Purpose after archive.
## Requirements
### Requirement: 系统必须按 requestKind 与 backend.type 解析 Provider

系统 MUST 基于 `requestKind + backend.type` 选择可执行 Provider，避免
workflow 与后端协议强耦合。

#### Scenario: SkillRunner job admits remote SkillRunner and Built-in Pi

- **WHEN** request kind is `skillrunner.job.v1`
- **THEN** the provider and backend SHALL both be `skillrunner` or both be `builtin-pi`.
- **AND** ACP backends SHALL NOT accept this request kind directly.

#### Scenario: ACP skill run is ACP only

- **WHEN** request kind is `acp.skill.run.v1`
- **THEN** the compatible provider/backend pair SHALL be `acp`.
- **AND** the payload SHALL use local filesystem input paths rather than
  SkillRunner upload-relative paths.

#### Scenario: ACP workflow execution adapts SkillRunner-style requests

- **WHEN** a workflow declared as `skillrunner.job.v1` is executed on an ACP
  backend
- **THEN** workflow preparation SHALL convert each built request to
  `acp.skill.run.v1`
- **AND** upload-derived `input` fields SHALL contain the corresponding local
  absolute file path.

### Requirement: 系统必须对 Provider Request Contract 做统一校验
系统 MUST 在 runtime/provider dispatch 过程中复用同一套 Provider Request Contract 校验规则，保证请求类型、后端类型和请求负载约束一致。

#### Scenario: skillrunner local-package payload remains valid provider input
- **WHEN** `skillrunner.job.v1` payload carries `skill_source="local-package"` and a non-empty `skill_id`
- **THEN** provider contract validation SHALL accept the payload
- **AND** `skill_id` SHALL be treated as the plugin-side skill lookup key before backend dispatch

#### Scenario: skillrunner installed payload remains valid provider input
- **WHEN** `skillrunner.job.v1` payload carries `skill_source="installed"` and a non-empty `skill_id`
- **THEN** provider contract validation SHALL accept the payload
- **AND** provider execution SHALL preserve the installed-skill backend route

### Requirement: Provider 执行结果必须统一为标准模型

系统 MUST 将不同 Provider 的执行输出归一为统一结果结构，供 runtime 与
`applyResult` 消费。

#### Scenario: SkillRunner result terminal result exposes business output

- **WHEN** a SkillRunner `/result` terminal success response is wrapped as
  `{ request_id, result: { data } }`
- **THEN** provider execution SHALL expose `result.data` as
  `ProviderExecutionResult.resultJson`
- **AND** the raw `/result` response SHALL remain available only as provider
  diagnostic metadata.

#### Scenario: SkillRunner direct result payload remains direct

- **WHEN** a SkillRunner `/result` terminal success response is already a direct
  business JSON payload
- **THEN** provider execution SHALL expose that payload unchanged as
  `ProviderExecutionResult.resultJson`
- **AND** provider execution SHALL NOT unwrap a business field named `result`
  unless the response has a SkillRunner result-envelope shape.

#### Scenario: ACP terminal result remains canonical

- **WHEN** an ACP skill run reaches terminal success
- **THEN** provider execution SHALL expose the business output as
  `ProviderExecutionResult.resultJson`
- **AND** ACP output SHALL NOT be wrapped in a SkillRunner-style envelope.

#### Scenario: SkillRunner bundle terminal result resolves namespaced result JSON

- **WHEN** a SkillRunner bundle request succeeds for skill `<skillId>`
- **THEN** provider execution SHALL resolve `result/<skillId>.<n>/result.json`
  from the bundle before the legacy `result/result.json` fallback
- **AND** the succeeded provider result SHALL expose the parsed `resultJson`
- **AND** sequence handoff SHALL consume that parsed result rather than the
  polling snapshot.

### Requirement: SkillRunner interactive execution SHALL defer terminal ownership to backend state machine
SkillRunner interactive 执行 SHALL 将终态裁决权交给后端状态机，插件侧仅负责同步与收敛。

#### Scenario: managed local backend ensures runtime before dispatch
- **WHEN** provider dispatch targets managed local backend `local-skillrunner-backend`
- **THEN** provider chain SHALL ensure local runtime is running before sending job create request
- **AND** ensure failure SHALL surface as provider error without mutating unrelated backend profiles

### Requirement: SkillRunner provider chain SHALL consume a single plugin-side state machine SSOT
SkillRunner provider/client/reconciler 全链路 SHALL 复用同一个插件侧状态机语义，避免分散判定导致漂移。

#### Scenario: non-managed skillrunner backend skips local runtime management
- **WHEN** provider dispatch targets a non-managed SkillRunner backend profile
- **THEN** provider chain SHALL NOT invoke local ctl/lease management
- **AND** request dispatch semantics SHALL remain unchanged from existing behavior

### Requirement: SkillRunner task ledger reconciliation SHALL run at startup and managed-local up boundaries
插件 MUST 在关键生命周期边界执行 SkillRunner 任务账本对账，避免展示后端已不存在的任务。

#### Scenario: startup reconcile covers all non-managed SkillRunner backends
- **WHEN** 插件启动完成并加载 backend registry
- **THEN** 插件 SHALL 对所有 `type=skillrunner` 且 `id != local-skillrunner-backend` 的 backend 执行一次后台对账
- **AND** 对账失败 SHALL 写入 error 级运行日志并弹出"与后端 <displayName> 通信失败"提示

#### Scenario: managed local backend reconciles only after each successful up
- **WHEN** 托管本地后端完成一次成功 `up` 链路（手动或自动）
- **THEN** 插件 SHALL 立即对该托管后端执行一次后台对账
- **AND** 插件启动阶段 SHALL NOT 对托管本地后端执行该一次性启动对账

### Requirement: SkillRunner post-create local failures MUST remain recoverable

SkillRunner provider/queue integration MUST treat post-create local failure as a
recoverable plugin-side diagnostic instead of terminal backend failure.

#### Scenario: request-created local dispatch failure stays pending for reconciler

- **WHEN** provider dispatch has already created backend `requestId`
- **AND** a later local dispatch step fails before foreground apply completes
- **THEN** foreground execution MUST keep that request pending for reconciler
- **AND** plugin MUST preserve `requestId` and diagnostic error text
- **AND** foreground workflow summary MUST NOT count that request as terminal
  failed

### Requirement: ACP executes sequence steps with workflow workspace intent

The ACP execution path SHALL support workflow workspace intent for skill runs
launched by `skillrunner.sequence.v1`.

#### Scenario: Built-in Pi sequence remains Host-orchestrated

- **WHEN** an ACP or SkillRunner manifest declares `skillrunner.sequence.v1`
- **THEN** the settings form and runtime SHALL accept the canonical `builtin-pi` backend
- **AND** the Host SHALL dispatch only validated `skillrunner.job.v1` steps to Pi

#### Scenario: SkillRunner sequence remains frontend-orchestrated

- **WHEN** a `skillrunner.sequence.v1` workflow targets a SkillRunner backend
- **THEN** plugin SHALL launch one ordinary SkillRunner job request per step
- **AND** the SkillRunner backend SHALL NOT be treated as owning a native
  multi-step sequence run

#### Scenario: SkillRunner sequence step apply is not foreground-owned

- **WHEN** a SkillRunner sequence step reaches backend terminal success
- **THEN** foreground sequence runtime SHALL NOT execute that step's
  `apply_result`
- **AND** foreground sequence runtime SHALL preserve the step request context so
  the SkillRunner reconciler can own terminal apply

#### Scenario: ACP sequence step apply remains foreground-owned

- **WHEN** a `skillrunner.sequence.v1` workflow targets an ACP backend
- **THEN** sequence runtime MAY execute declared step `apply_result` in the
  foreground ACP path
- **AND** ACP apply state SHALL be written only for ACP skill-run request ids

### Requirement: SkillRunner dispatch failures MUST respect readiness and run scope

SkillRunner execution MUST classify failures using request readiness and run scope. Pre-ready failures SHALL terminate submission; post-ready transport or availability failures SHALL preserve recovery ownership, while terminal run-level client errors SHALL remain terminal.

#### Scenario: request-ready transport failure stays pending for recovery

- **GIVEN** provider dispatch targets a SkillRunner backend
- **WHEN** the request has reached `request-ready`
- **AND** a later polling or result request fails due to network error, timeout, `429`, or `5xx`
- **THEN** foreground execution MUST preserve the request for recovery-owned settlement
- **AND** plugin MUST preserve request context and request ledger ownership

#### Scenario: upload-backed request-created does not start recovery

- **GIVEN** provider dispatch targets a SkillRunner backend and the request requires upload
- **WHEN** provider dispatch emits `request-created`
- **THEN** plugin MUST record the `requestId` for dispatch ownership
- **AND** plugin MUST NOT treat that identity alone as evidence of request readiness or start recoverable polling
- **WHEN** upload succeeds and provider emits `request-ready`
- **THEN** the request SHALL be eligible for recoverable observation
- **AND** local submission progress SHALL remain visible through its existing run identity throughout submission

#### Scenario: request-created run-level client failure settles failed

- **GIVEN** provider dispatch has already created SkillRunner `requestId`
- **WHEN** upload, initial state fetch, polling, or result fetch returns `400`, `404`, `410`, or `422` for that request
- **THEN** provider execution MUST mark the local job/request as failed
- **AND** settlement MUST NOT coerce it back to `running`
- **AND** plugin MUST NOT preserve or create recoverable context for that failed request
- **AND** plugin MUST NOT mark the backend unreachable solely because of that run-level client error

#### Scenario: backend terminal state remains terminal

- **GIVEN** provider dispatch has already created SkillRunner `requestId`
- **WHEN** backend state for that request is terminal `failed` or `canceled`
- **THEN** foreground execution MUST preserve the terminal job result
- **AND** settlement MUST NOT convert it into recoverable pending state

### Requirement: SkillRunner sequence terminal apply MUST follow execution ownership

SkillRunner sequence steps MUST use the same foreground-versus-recovery ownership model as ordinary SkillRunner jobs. Each step's declared apply SHALL finish before continuation to the next step.

#### Scenario: Foreground applies terminal SkillRunner sequence step

- **GIVEN** a SkillRunner sequence step remains foreground-owned
- **WHEN** its provider returns terminal success
- **THEN** foreground orchestration SHALL resolve the step result from the SkillRunner result namespace
- **AND** SHALL execute its declared `apply_result` before continuing to the next step

#### Scenario: Reconciler applies recovery-owned SkillRunner sequence step

- **GIVEN** a SkillRunner sequence step is tracked by recovery-owned context
- **WHEN** the backend reports terminal success for that request
- **THEN** the reconciler SHALL fetch terminal result material and resolve the step result JSON from the SkillRunner result namespace
- **AND** SHALL execute the declared `apply_result` before continuing to the next step
- **AND** settlement SHALL NOT duplicate foreground apply

### Requirement: ACP and SkillRunner run state MUST use separated persistent stores

ACP Skills and SkillRunner MUST NOT share a persistent run-state SSOT.

#### Scenario: ACP skill run writes ACP-only store

- **WHEN** an ACP skill run is created or updated
- **THEN** plugin SHALL persist it in the ACP run store
- **AND** plugin SHALL NOT persist it as a generic task-row SSOT
- **AND** ACP run APIs SHALL reject non-ACP backend types.

#### Scenario: SkillRunner run writes SkillRunner-only store

- **WHEN** a SkillRunner request reaches request-ready or later lifecycle states
- **THEN** plugin SHALL persist it in the SkillRunner run store
- **AND** plugin SHALL NOT write `plugin_task_requests(domain=skillrunner)`
- **AND** plugin SHALL NOT write `plugin_task_contexts(domain=skillrunner)`
- **AND** task rows and dashboard history SHALL be derived from the SkillRunner run store rather than treated as state owners.

#### Scenario: legacy SkillRunner stores are cleanup-only

- **WHEN** plugin initializes runtime state after this change
- **THEN** legacy SkillRunner request/context rows SHALL only be deleted by upgrade cleanup
- **AND** runtime restore, reconcile, session sync, and settlement SHALL NOT read them.

### Requirement: SkillRunner sequence remains frontend-orchestrated

SkillRunner sequence execution MUST remain a frontend orchestration of multiple
ordinary backend requests.

#### Scenario: SkillRunner sequence step identity is independent

- **WHEN** a SkillRunner sequence step is started
- **THEN** the step SHALL have its own SkillRunner run record and backend request id
- **AND** the sequence root SHALL be stored as a non-projectable SkillRunner run
- **AND** the sequence root SHALL NOT swallow the step projection.

### Requirement: SkillRunner HTTP requests MUST use governed connection lanes

SkillRunner provider and management HTTP calls SHALL use application-level
connection governance instead of relying on implicit browser connection pools.

#### Scenario: submit requests keep priority

- **WHEN** SkillRunner creates or uploads a backend job
- **THEN** those requests SHALL run in the `submit` lane
- **AND** background, maintenance, and stream work SHALL NOT consume the final
  submit-reserved backend slot

#### Scenario: pre-ready dispatch failure is not recoverable

- **WHEN** `/v1/jobs` has returned a request id but upload or request
  initialization fails before `request-ready`
- **THEN** the provider dispatch SHALL fail the workflow job
- **AND** the job SHALL NOT be reported as a recoverable backend-owned pending
  run
- **AND** runtime logs SHALL include the request id and a pre-ready failure
  stage for audit

#### Scenario: submit requests are bounded by timeout

- **WHEN** SkillRunner create or upload does not complete
- **THEN** the submit request SHALL be aborted by a bounded request timeout
- **AND** the workflow job SHALL settle failed rather than remaining silently
  in-flight

#### Scenario: terminal settlement uses settlement lane

- **WHEN** SkillRunner terminal success requires `/result` or `/bundle`
- **THEN** result and bundle requests SHALL run in the `settlement` lane
- **AND** settlement failure SHALL NOT block later submit requests

#### Scenario: UI chat streams use a bounded stream pool

- **WHEN** RunDialog opens `/chat` SSE for SkillRunner runs on one backend
- **THEN** those streams SHALL run in the `foreground-stream` lane
- **AND** no more than two distinct request ids SHALL hold active foreground
  streams for that backend

### Requirement: SkillRunner SSE parsing MUST support standard frame endings

SkillRunner management SSE parsing SHALL handle both LF and CRLF empty-line
frame boundaries.

#### Scenario: CRLF-delimited frames are emitted

- **WHEN** a SkillRunner SSE response uses `\r\n\r\n` between frames
- **THEN** the management client SHALL emit each frame without waiting for the
  stream to close
- **AND** aborting the stream SHALL release the governed connection slot

### Requirement: SkillRunner provider dispatch MUST preserve foreground execution after request-ready

SkillRunner provider execution SHALL create and initialize its request, then continue foreground observation and result retrieval. Waiting SHALL retain the existing continuation owner; recovery-owned settlement SHALL handle detached foreground observation.

#### Scenario: upload success continues foreground polling

- **WHEN** `/v1/jobs` returns a request id and upload or initialization succeeds
- **THEN** the provider SHALL record `request-ready` and continue polling
- **AND** terminal success SHALL fetch the requested result or bundle
- **AND** waiting for user input or authentication SHALL return a deferred result with foreground continuation

#### Scenario: pre-ready failure remains foreground terminal

- **WHEN** create, upload, or initialization fails before `request-ready`
- **THEN** the provider SHALL fail workflow dispatch and retain local submission failure visibility
- **AND** no recoverable observation SHALL be created merely because a request id exists
- **AND** runtime diagnostics SHALL include the stage and request id when one exists

#### Scenario: request-ready run retains execution ownership

- **WHEN** a SkillRunner request reaches `request-ready`
- **THEN** its run identity SHALL be registered for observation
- **AND** normal foreground result retrieval, apply and sequence continuation SHALL retain their existing owners
- **AND** detached recoverable observation SHALL transfer to recovery-owned settlement

### Requirement: SkillRunner post-ready errors MUST be classified by run scope

SkillRunner HTTP failures after `request-ready` SHALL distinguish terminal
run-level client errors from backend-level recoverable failures.

#### Scenario: run-level client error fails only current run

- **WHEN** post-ready state, result, bundle, or interaction requests return
  `400`, `404`, `410`, or `422`
- **THEN** plugin SHALL settle the affected SkillRunner run as failed
- **AND** it SHALL NOT mark the whole backend unreachable

#### Scenario: recoverable backend failure preserves submit availability

- **WHEN** post-ready state, result, bundle, or interaction requests fail with a
  network error, timeout, `429`, or `5xx`
- **THEN** plugin MAY use retry, backoff, or backend-health handling
- **AND** later submit/create/upload requests SHALL remain able to run

### Requirement: SkillRunner connection governance MUST separate reconcile and health lanes

SkillRunner HTTP work SHALL route terminal state polling and backend health
probing through separate governed lanes.

#### Scenario: terminal polling uses reconcile lane

- **WHEN** the frontend checks `/v1/jobs/{request_id}` for an already registered
  SkillRunner run
- **THEN** the request SHALL run in the `reconcile` lane
- **AND** the request SHALL use a bounded timeout
- **AND** it SHALL NOT share the `background` lane used by non-critical history
  or gap sync

#### Scenario: health probe uses health lane

- **WHEN** the frontend probes backend reachability with `/v1/system/ping`
- **THEN** the request SHALL run in the `health` lane
- **AND** health lane queueing or skipping SHALL NOT by itself mark an active
  run failed
- **AND** health lane failure SHALL NOT consume critical submit, settlement, or
  reconcile capacity

### Requirement: SkillRunner backend connection budget MUST protect critical lanes

The SkillRunner connection governor SHALL keep submit, settlement, and reconcile
work able to start under normal UI stream load.

#### Scenario: backend active cap is six

- **WHEN** SkillRunner work is scheduled for one backend
- **THEN** the default plugin-side active connection cap SHALL be six

#### Scenario: critical lane may evict warm stream

- **WHEN** a backend is at its active connection cap
- **AND** a `submit`, `settlement`, or `reconcile` task is queued
- **AND** an evictable warm foreground stream exists
- **THEN** the governor SHALL abort the least-recently focused evictable stream
- **AND** it SHALL start the critical task instead of waiting for background or
  stream work to finish

#### Scenario: low-priority lanes reserve budget

- **WHEN** `background`, `maintenance`, or `health` work is queued
- **THEN** that work SHALL leave at least two backend slots available for
  critical lanes

### Requirement: SkillRunner provider dispatch MUST preserve critical request paths under local transport pressure

SkillRunner submit, settlement, and request-level reconcile MUST NOT be blocked by idle reachability probing.

#### Scenario: prompt reconcile does not wait for reachability probe

- **WHEN** a SkillRunner request is registered for post-dispatch settlement
- **AND** the backend is due for reachability recovery probing
- **THEN** plugin SHALL reconcile the request directly without first awaiting the reachability probe
- **AND** a successful reconcile response SHALL mark the backend reachable.

#### Scenario: non-reachability timeout is inconclusive

- **WHEN** a `reconcile`, `background`, or `foreground-query` request times out
- **THEN** plugin SHALL record local transport pressure or request backoff
- **AND** plugin SHALL NOT mark the backend unreachable from that timeout alone.

#### Scenario: run-level terminal client error remains run-scoped

- **WHEN** a known SkillRunner request returns `400`, `404`, `410`, or `422`
- **THEN** plugin SHALL settle only that run as failed
- **AND** plugin SHALL NOT mark backend reachability failed.

### Requirement: SkillRunner Pre-Request Run Projection

SkillRunner provider dispatch MUST create or update a local projectable run
record before the backend `request_id` is available.

#### Scenario: local dispatch starts before request id exists
- **WHEN** a SkillRunner job starts provider dispatch
- **THEN** a local run record exists with no backend `request_id`
- **AND** it is projected as a visible active task
- **AND** it is not registered for backend settlement.

#### Scenario: request id is assigned
- **WHEN** `POST /v1/jobs` returns `request_id`
- **THEN** the existing local run record is updated with that `request_id`
- **AND** a second run record is not created.

#### Scenario: upload succeeds
- **WHEN** upload succeeds after create
- **THEN** the run reaches `request_ready`
- **AND** settlement/reconcile registration follows the existing post-ready path.

#### Scenario: pre-ready failure
- **WHEN** create or upload fails before request-ready
- **THEN** the local run record is failed with structured error/audit metadata
- **AND** no backend stream, history sync, pending poll, or settlement context is registered.

### Requirement: SkillRunner provider terminal and waiting ownership

The SkillRunner provider SHALL own normal `skillrunner.job.v1` foreground
settlement after `request-ready`.

#### Scenario: Terminal success is fetched before provider completion

- **WHEN** a SkillRunner job reaches `succeeded`
- **THEN** provider execution SHALL fetch `/result` or `/bundle`
- **AND** return a terminal success result that is ready for foreground
  `applyResult`.

#### Scenario: Backend terminal failure remains local terminal failure

- **WHEN** a SkillRunner job reaches `failed` or `canceled`
- **THEN** provider execution SHALL return the matching local terminal outcome
- **AND** foreground apply SHALL NOT run.

#### Scenario: Waiting detaches without terminal failure

- **WHEN** polling observes `waiting_user` or `waiting_auth`
- **THEN** provider execution SHALL return a foreground-owned deferred result
  with waiting metadata
- **AND** the deferred result SHALL NOT include a separate `frontendStatus`
  request-ready marker.

### Requirement: Pre-ready create and upload failures are terminal local failures

Failures before `request-ready` SHALL fail the local workflow job instead of
creating background reconciler ownership.

#### Scenario: Submit or upload timeout happens before request-ready

- **WHEN** create or upload fails before the projectable run is ready
- **THEN** the job SHALL be marked failed locally
- **AND** no missing-context reconciler scan SHALL be required to settle it.

### Requirement: Provider adapter receives backend execution mode unchanged

Provider adapters SHALL continue using backend `runtime_options.execution_mode`
after workflow runtime normalization.

#### Scenario: Skill-level mode reaches SkillRunner backend wire shape

- **GIVEN** a workflow declares skill-level `mode`
- **WHEN** the provider adapter dispatches the request
- **THEN** the backend payload SHALL carry the same value in
  `runtime_options.execution_mode`
- **AND** no workflow-level mode field SHALL be required by the adapter.

### Requirement: Backend type values MUST be governed before provider resolution

The system MUST treat backend type as a closed runtime contract whose valid values are `skillrunner`, `acp`, `generic-http`, and `pass-through`.

#### Scenario: Valid backend type is loaded

- **WHEN** backend registry normalization reads a backend entry whose `type` is one of the governed backend type values
- **THEN** the normalized backend SHALL preserve that type as the provider dispatch backend type
- **AND** provider resolution SHALL continue to use `requestKind + backend.type`.

#### Scenario: Unknown backend type is rejected

- **WHEN** backend registry normalization reads a backend entry whose `type` is not one of the governed backend type values
- **THEN** the entry SHALL be reported as an invalid backend
- **AND** the entry SHALL NOT be returned by backend listing or provider resolution APIs.

#### Scenario: Invalid backend type does not make registry fatal

- **WHEN** at least one backend entry has an unknown type and at least one other backend entry is valid
- **THEN** backend registry loading SHALL return the valid backend entries
- **AND** the unknown-type backend SHALL be available through invalid-backend diagnostics.

### Requirement: SkillRunner interactive auto reply option SHALL be feature-gated

SkillRunner provider dispatch SHALL include `runtime_options.interactive_auto_reply`
only when the plugin feature switch is enabled, the workflow is interactive,
and provider options explicitly enable it.

#### Scenario: Feature disabled strips auto reply

- **WHEN** provider options contain `interactive_auto_reply: true`
- **AND** the feature switch is disabled
- **THEN** SkillRunner job creation SHALL NOT include
  `runtime_options.interactive_auto_reply`.

#### Scenario: Feature enabled preserves interactive auto reply

- **WHEN** provider options contain `interactive_auto_reply: true`
- **AND** the feature switch is enabled
- **AND** the request execution mode is `interactive`
- **THEN** SkillRunner job creation SHALL include
  `runtime_options.interactive_auto_reply: true`.

### Requirement: SkillRunner interactive auto reply timeout SHALL follow auto reply visibility

SkillRunner provider dispatch SHALL include
`runtime_options.interactive_reply_timeout_sec` only when interactive auto reply
is enabled for the run.

#### Scenario: Timeout is hidden and stripped unless auto reply is enabled

- **WHEN** provider options contain `interactive_reply_timeout_sec`
- **AND** the feature switch is disabled, execution mode is not `interactive`, or
  `interactive_auto_reply` is not true
- **THEN** SkillRunner job creation SHALL NOT include
  `runtime_options.interactive_reply_timeout_sec`.

#### Scenario: Timeout accepts zero and positive seconds

- **WHEN** provider options contain `interactive_auto_reply: true`
- **AND** the feature switch is enabled
- **AND** the request execution mode is `interactive`
- **AND** `interactive_reply_timeout_sec` is a non-negative integer
- **THEN** SkillRunner job creation SHALL include
  `runtime_options.interactive_reply_timeout_sec` with that integer value.

### Requirement: SkillRunner provider lifecycle MUST be runKey-first

SkillRunner provider execution MUST create or receive a stable local `runKey` before backend request creation; backend `requestId` is correlation attached to that run.

#### Scenario: Request id attaches without re-key

- **GIVEN** a SkillRunner run has local `runKey` and no `requestId`
- **WHEN** the backend returns `request-created`
- **THEN** the provider adapter MUST attach the returned `requestId` to that
  same `runKey`
- **AND** it MUST NOT create a replacement task row keyed by `requestId`.

#### Scenario: Pre-request run stays visible

- **GIVEN** a SkillRunner backend request has not yet been created
- **WHEN** provider execution enters the submit path
- **THEN** the adapter MUST preserve a projectable `queued/pre_request` run
  record keyed by `runKey`.

### Requirement: SkillRunner provider terminal ownership MUST exclude observer failures

SkillRunner provider terminal ownership MUST record local observer failures as detached observation, not terminal provider failure, after a run has a backend `requestId`.

#### Scenario: Post-request observer failure detaches observation

- **GIVEN** a SkillRunner run has `runKey` and `requestId`
- **WHEN** frontend observation fails with a local network, abort, shutdown, or
  polling timeout error
- **THEN** the provider adapter MUST record `observerState = "detached"`
- **AND** the run MUST remain active and recoverable.

#### Scenario: Backend terminal state remains authoritative

- **GIVEN** a SkillRunner run has `runKey` and `requestId`
- **WHEN** the backend reports terminal `failed` or `canceled`
- **THEN** the provider adapter MAY settle the run with that terminal state.

#### Scenario: Terminal client errors are bounded

- **GIVEN** a SkillRunner run has not yet received `requestId`
- **WHEN** request creation fails with a nonrecoverable client contract error
- **THEN** the provider adapter MAY settle the run as terminal local failure.

### Requirement: SkillRunner sequence steps MUST enter provider execution as first-class runs

A SkillRunner step inside a sequence workflow MUST use the same provider execution lifecycle as a single SkillRunner job; sequence ids annotate the run only.

#### Scenario: Sequence step uses the same provider run path

- **GIVEN** a sequence workflow starts a SkillRunner step
- **WHEN** the step is submitted to the provider adapter
- **THEN** the adapter MUST operate on a `SkillRunnerRunRecord` keyed by
  `runKey`
- **AND** the run MAY include `sequenceRunId`, `sequenceJobId`, and
  `sequenceStepId`.

#### Scenario: Synthetic step projection cannot delete provider truth

- **GIVEN** a sequence SkillRunner step has a projectable run record
- **WHEN** sequence orchestration observes step failure or detachment
- **THEN** the provider adapter MUST NOT delete or replace the SkillRunner run
  projection through a synthetic step job.

### Requirement: Pre-ready failure settlement MUST close run-store and observation ownership

Failures before `request-ready` SHALL fail the local workflow job instead of creating background reconciler ownership.

#### Scenario: Submit or upload timeout happens before request-ready

- **WHEN** create or upload fails before the projectable run is ready
- **THEN** the job SHALL be marked failed locally
- **AND** no missing-context reconciler scan SHALL be required to settle it.

#### Scenario: Upload fails after request-created but before request-ready

- **WHEN** a SkillRunner backend returns a request id
- **AND** upload or initialization fails before `request-ready`
- **THEN** the local workflow job and SkillRunner run store SHALL be marked failed
- **AND** the request SHALL NOT be kept as a recoverable running or uploading task
- **AND** plugin SHALL NOT start event history, chat stream, session sync, or apply for that pre-ready request

### Requirement: ACP adapter initialization SHALL own npx recovery attempts

The shared ACP adapter-to-transport boundary SHALL apply npx cache policy for ACP Chat, ACP Skills, and backend probes. Each physical launch SHALL be an independently cleanable initialize attempt within one logical initialization operation.

#### Scenario: Managed cache conflict is replaced cleanly
- **WHEN** the first initialize attempt qualifies for managed npx cache recovery
- **THEN** the adapter SHALL close and drain the failed connection and transport before starting the replacement
- **AND** it SHALL release the first cache lease in all success and failure paths

#### Scenario: Replaced attempt is not published as session close
- **WHEN** a failed initialize attempt is replaced by the one allowed cache recovery attempt
- **THEN** the failed attempt SHALL NOT publish `acp-connection-closed` to SessionManager
- **AND** the successful replacement SHALL become the sole published connection lifecycle

#### Scenario: Shared entrypoints use one policy
- **WHEN** ACP Chat, ACP Skills, or a backend probe initializes an ACP stdio connection
- **THEN** each path SHALL use the same adapter cache and retry policy
- **AND** callers SHALL NOT implement backend-specific npx retry branches

### Requirement: ACP npx recovery diagnostics SHALL be structured and bounded

The adapter SHALL emit one `npx_cache_retry` diagnostic when it replaces a managed-cache attempt. The diagnostic SHALL expose the retry classification and generation transition without environment values or sensitive path contents.

#### Scenario: Cache retry is observable
- **WHEN** the adapter rotates a managed cache generation and starts its replacement attempt
- **THEN** runtime diagnostics SHALL contain one `npx_cache_retry` event
- **AND** the event SHALL identify the bounded cache key, prior generation, next generation, and conflict code

### Requirement: ACP initialization failures SHALL preserve the most actionable close cause

When initialize cannot complete, the adapter SHALL choose its error cause in this priority order: receive-loop error, finalized drained stderr, nonzero process exit code, then a generic connection-close message.

#### Scenario: Receive loop fails before initialize
- **WHEN** the ACP receive loop rejects with a framing, read, or JSON-RPC error
- **THEN** adapter initialization SHALL reject with that structured receive-loop reason
- **AND** a generic close message SHALL NOT replace it

#### Scenario: Fast process exit writes stderr
- **WHEN** the ACP subprocess exits before initialize and its finalized snapshot contains stderr
- **THEN** adapter initialization SHALL expose the stderr diagnostic
- **AND** the process exit code SHALL remain available as structured metadata

#### Scenario: Process exits without stderr
- **WHEN** initialize closes without a receive-loop error or stderr
- **AND** the process exit code is nonzero
- **THEN** adapter initialization SHALL report the nonzero exit code before falling back to a generic close message

### Requirement: SkillRunner run store SHALL use one event write seam

SkillRunner run state writers SHALL submit `SkillRunnerRunEvent` values to
`applySkillRunnerRunEvent`. The store reducer SHALL atomically update the
materialized run record, append one audit event, and notify subscribers.
Callers SHALL NOT append audit events directly or mutate run records through
per-field write functions.

#### Scenario: One event produces one record transition and one audit event

- **WHEN** a run event is applied
- **THEN** the run record SHALL transition exactly once
- **AND** one audit event SHALL be appended with the same event type and payload
- **AND** subscribers SHALL be notified once

#### Scenario: Missing run events preserve null behavior

- **WHEN** a non-create run event references a missing runKey
- **THEN** `applySkillRunnerRunEvent` SHALL return null
- **AND** SHALL NOT fabricate a run record or audit event

#### Scenario: Terminal guard remains authoritative

- **WHEN** a run reached a terminal status
- **THEN** a later non-terminal event SHALL NOT move the record backwards
- **AND** the audit event SHALL still be appended

### Requirement: SkillRunner run lifecycle events SHALL use the event seam

Archive and delete SHALL be submitted as `run.archived` and `run.deleted`
events. Archive SHALL keep the run record with archival timestamps. Delete
SHALL remove the run record and its event history.

#### Scenario: Archive event preserves runKey and request identity

- **WHEN** a run is archived through the event seam
- **THEN** the run record SHALL remain readable with its original runKey and
  request identity
- **AND** `archivedAt` SHALL be set

#### Scenario: Delete event removes the run and its audit history

- **WHEN** a run is deleted through the event seam
- **THEN** the run record SHALL be removed
- **AND** its event history SHALL be removed with it
