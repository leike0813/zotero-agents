# Pi Skill Run Integration

## Purpose

Run workflow-owned Skills through the built-in Pi Agent with durable results, controlled user interaction, bounded recovery and the existing Assistant Workspace.

## Requirements

### Requirement: Workflow admission creates an immutable durable owner

Only validated `skillrunner.job.v1` Workflow requests SHALL create Pi Skill Runs. Canonical builtin-pi selection SHALL create one request owner before asynchronous setup, retain source Workflow identity, and record pipeline v1 and immutable mode. Missing mode SHALL default to Auto; malformed explicit mode SHALL fail structurally. Setup failures SHALL persist a redacted terminal. Workspace SHALL expose no New action.

#### Scenario: Setup fails after provider selection

- **WHEN** model configuration is unavailable after builtin-pi admission
- **THEN** the same request owner contains a structured failure and no model/tool dispatch

### Requirement: Workflow submission can override the Pi model

The submission dialog SHALL list the eligible built-in Agent first under its localized name, separated from remaining backends. Display order SHALL preserve backend selection and fallback policy. The dialog SHALL offer enabled model configurations and only the selected model's supported reasoning levels. A model change clears the previous reasoning override. Following defaults SHALL use the Skill Run default then the global default. Saving workflow settings SHALL exclude both overrides.

#### Scenario: An explicit selection applies to one submission

- **WHEN** a user submits a single Skill Run or a sequence with a model and reasoning override
- **THEN** each new Pi owner uses that selection on its first turn and retains the actual selection for continuation
- **AND** an unavailable explicit choice fails without dispatch to another model

### Requirement: Pi sequence steps retain Workflow ownership

Each Pi sequence step SHALL have an independent request owner under the same Workflow reservation. Reusing the workspace SHALL retain separate result namespaces. The Host SHALL verify file handoffs against the producing workspace and claim each declared apply effect before writing.

#### Scenario: A step waits for user input across restart

- **WHEN** a waiting step resumes and seals its outcome
- **THEN** the Host SHALL verify its sequence and step identity and resume under the restored submission slot
- **AND** it SHALL preserve acknowledged results and hold unconfirmed apply effects without replay

### Requirement: New ACP and Pi runs share frozen preparation and finalization

New ACP and Pi requests SHALL use v1 preparation/finalization, with immutable Prepared Skill provenance, inputs/resources and output schema reused throughout continuation. Existing ACP records without a version SHALL remain legacy for their entire lifetime. External SkillRunner persistence and behavior SHALL remain unchanged. Result finalization SHALL validate owner-bound artifacts and expose sanitized `zotero-agents.skill-run-response.v1` responseJson and the actual Skill output as resultJson.

#### Scenario: Skill configuration changes during a wait

- **WHEN** an admitted v1 run continues after installed Skill content changes
- **THEN** it retains its prepared provenance and schema instead of reselecting the Skill

### Requirement: Explicit result submission seals one provider outcome

Skill success SHALL require exactly one schema-valid `submit_skill_result` call in a batch containing no other tool. Invalid submissions SHALL return safe validation feedback and eligible failures SHALL enter bounded repair. End-of-text without submission SHALL not imply success. Durable provider outcome SHALL be single-assignment. Sealed success SHALL not be overwritten by cancellation. Workflow ApplyReceipt and terminal acknowledgement SHALL remain distinct idempotent durable facts.

#### Scenario: Cancellation races a sealed result

- **WHEN** cancellation arrives after result seal but before Workflow apply
- **THEN** the sealed successful provider outcome remains available for apply and acknowledgement

#### Scenario: Valid declared failure

- **WHEN** a valid submission carries a declared Skill error
- **THEN** the run retains the result and fails without repair or writeback

### Requirement: Interactive questions use one durable revisioned batch

Interactive runs SHALL expose versioned `ask_user` with text, single_select, multi_select, confirm and files questions. Each call SHALL contain one to four questions and each batch at most sixteen. Selects SHALL contain two to eight distinct bounded JSON values; required SHALL default to true. A mixed batch SHALL prevalidate the question subset, settle ordinary tools, then persist the interaction wait. Auto SHALL not expose ask_user.

#### Scenario: Two windows submit different draft revisions

- **WHEN** one window commits a draft and another submits an older revision
- **THEN** stale submission is rejected without dispatch and the current draft remains intact

#### Scenario: A question batch includes a filesystem write

- **WHEN** the model emits ask_user and write tools together
- **THEN** questions are prevalidated, the write settles through policy admission, and only then does the owner publish the durable question wait

#### Scenario: An interactive batch receives answers or files

- **WHEN** an interactive batch receives a draft, submission or attachment
- **THEN** Host-assigned batch/question/option/slot identities SHALL bind answers and original calls.
- **AND** Drafts and submission SHALL use revision CAS, required validation, Review/Submit/Decline and owner-bound opaque file references without paths or bytes.
- **AND** File admission SHALL be all-or-nothing with twenty files per batch, twenty MiB per file and fifty MiB total, within the existing two GiB owner quota.

### Requirement: Interrupt and cancellation retain request identity

Auto and Interactive runs SHALL support user Interrupt into suspended followed by text-only continuation on the same request. Suspension SHALL preserve prepared facts and whole-run LoopGuard state without settling Workflow ownership. Cancel SHALL settle an unsealed run exactly once. Permission continuation SHALL revalidate original tool identity and current facts through the existing Gateway; unknown effects SHALL not be replayed.

#### Scenario: An interrupted Auto run continues

- **WHEN** the user supplies continuation text to a suspended Auto run
- **THEN** a new turn on the same owner uses the same prepared Skill and cumulative limits

### Requirement: Known-owner recovery reconstructs safe checkpoints without replay

Recovery SHALL reconstruct one explicitly named owner from durable preparation, suspended/user/permission waits, sealed outcome and independent ApplyReceipt/ack checkpoints. Unfinished dispatched model/tool work SHALL require actionable recovery rather than repeated dispatch. Process startup discovery and scheduling SHALL remain outside this capability.

#### Scenario: Restart follows a tool start without a receipt

- **WHEN** recovery reads the known owner with unconfirmed tool effects
- **THEN** it presents recovery_required and dispatches neither tool nor model automatically

### Requirement: Workspace uses bounded shared source controls
Pi Skill Runs SHALL share the lane and source shell, canonical actions, Reply region, permission drawer, notifications and bounded transcript pagination. Each admission SHALL select its owner. Interactive launches SHALL focus the exact run once. Auto runs and later updates SHALL preserve foreground focus. Attention SHALL include waiting_user, waiting_permission and actionable recovery_required. Only terminal owners SHALL archive, without Restore.

#### Scenario: Auto admission selects without foregrounding
- **WHEN** an Auto Pi Skill Run owner is admitted
- **THEN** it becomes the selected Pi Skill Runs owner
- **AND** the sidebar is not opened, switched or focused

#### Scenario: Interactive admission foregrounds the exact owner
- **WHEN** an interactive Pi Skill Run owner is admitted
- **THEN** the originating or fallback window focuses Assistant Workspace on the Pi Skill Runs source with that owner selected

#### Scenario: Selection falls back after the selected owner disappears
- **WHEN** the selected owner is archived or deleted, or a process starts without a selection
- **THEN** the panel selects the most recently updated remaining owner
- **AND** an empty owner list leaves no owner selected

#### Scenario: A model streams while the Reply draft is unchanged

- **WHEN** transcript chunks arrive for the selected owner
- **THEN** Reply and all other unchanged chrome subtrees preserve their DOM identities

#### Scenario: Transcript refresh and owner switch

- **WHEN** the workspace updates a transcript or changes owner
- **THEN** Transcript-only updates SHALL preserve every non-transcript managed region DOM identity; owner switches SHALL first publish loading before page reads.

### Requirement: Skill Run restoration retains request reservation and budget

Admission SHALL record Workflow reservation identity/policy and durable active-budget facts before execution. Recovery SHALL retain original request and prepared resources, restore waiting/suspended states and use process admission for safe continuation. Existing sealed-result Finalizer/apply/ack operations SHALL remain idempotent; unconfirmed claimed apply SHALL remain a hold. Resolved unknown outcomes SHALL offer explicit continue only.

#### Scenario: Safe continuation follows reconciliation

- **WHEN** all authoritative effects are reconciled and a valid checkpoint exists
- **THEN** the same request exposes explicit continuation with its remaining budget and no automatic model dispatch

### Requirement: Skill continuation anchors selection without resetting execution
A new Skill Run turn SHALL revalidate the last actual configuration/model/reasoning against current applicable metadata unless the user explicitly changes it. It SHALL retain mode, lane, prepared skill, elapsed execution time, LoopGuard cycle history and pending/unknown-effect gates. Automatic compaction within a turn SHALL share its frozen selection and canonical invocation accounting.

#### Scenario: Default changes before interactive continuation
- **WHEN** an interactive run admitted through a default pauses and that default changes
- **THEN** continuation validates the original choice without resetting budgets or replaying tools

#### Scenario: Recovery reads an older guard record

- **WHEN** a Skill Run resumes from a record containing cycles and exhausted invocation and tool counters
- **THEN** continuation restores the cycles and ignores both counters
- **AND** pending approvals still require revalidation and unknown effects are not replayed

### Requirement: ChatGPT task authorization separates execution from automation

A user-started Workflow SHALL authorize its ordinary continuous model calls in either lane. Unattended or startup continuation SHALL additionally require explicit task-scoped consent bound to the active registration. Missing consent or quota pause SHALL leave the original owner manually continuable after all recovery checks; sealed results and unknown-effect holds SHALL remain unchanged.

#### Scenario: Safe checkpoint lacks consent

- **WHEN** a previously running ChatGPT task has a safe checkpoint but no task automation consent
- **THEN** startup does not dispatch and existing explicit continuation controls remain available

### Requirement: Skill commands use scoped approvals and declared runtimes

Only native PowerShell and Bash MAY use the Skill Run permission flow for ordinary host commands. Auto-approval SHALL NOT expand MCP or foreground control access. Each ready shell call SHALL execute alone within its batch. Policy denials SHALL report a bounded reason and identify the public workspace scope for path restrictions without disclosing local paths. Five batches of the same non-retryable policy denial or invalid request for one tool without progress SHALL stop dispatch with that failure code, even across a restart.

#### Scenario: An ordinary native command needs approval

- **WHEN** a Skill requests an ordinary native command in its own batch
- **THEN** the Host SHALL apply the existing permission policy and honor enabled auto-approval for eligible commands

#### Scenario: An exclusive shell call is mixed with another call

- **WHEN** a batch contains a shell call and another call
- **THEN** the Host SHALL run each authorized shell command alone in request order between parallel groups of ready ordinary calls, preserving approvals, deferred actions and result order
- **AND** tools requiring a separate response SHALL still reject mixed batches before execution
- **AND** a command whose process may still be running SHALL block subsequent dispatch in that batch

#### Scenario: Rejected commands vary without progress

- **WHEN** five batches for one tool receive the same non-retryable `policy_denied` or `invalid_request` without progress or a permission change
- **THEN** dispatch SHALL stop before the next model call and retain the rejection code
- **AND** changing command arguments or querying the working directory SHALL NOT reset the count

#### Scenario: A Python Skill initializes from a different directory

- **WHEN** the runner declares Python
- **THEN** the Host SHALL prepare the declared version and dependencies with uv or verify the detected system Python before model dispatch
- **AND** the shell SHALL expose a usable interpreter and installed Skill root through `ZOTERO_SKILL_PYTHON` and `ZOTERO_SKILL_ROOT` while keeping the workspace as its working directory

### Requirement: Skill failure and Workflow writeback remain distinguishable

The workspace SHALL display the effective task outcome while preserving the independent provider outcome and Workflow receipt.

#### Scenario: A valid result reports an error

- **WHEN** the output schema declares an error object and the finalized result supplies a nonempty error code and message
- **THEN** the Host SHALL retain the result file, fail the provider outcome and skip writeback

#### Scenario: A successful provider has a writeback receipt

- **WHEN** navigation or the selected panel reads a live or restored run
- **THEN** pending and claimed writeback SHALL display as applying, failed writeback SHALL display its failure, and only successful or skipped writeback MAY display completion
- **AND** presentation SHALL NOT change the provider outcome or replay writeback

### Requirement: Workflow activates the prepared main Skill before dispatch
A Pi Skill Run SHALL activate the Workflow-selected `skill_id` through the same owner activation contract before its first model request. Auxiliary activations SHALL remain subordinate to the prepared main contract and the original capability envelope.

#### Scenario: Workflow starts a tag-regulator step
- **WHEN** literature-analysis schedules tag-regulator with workspace reuse
- **THEN** the first model request includes the prepared tag-regulator instructions, inputs, parameters, file bindings and output contract without a preliminary model selection or fabricated tool call
- **AND** any declared Python environment is prepared before dispatch and no previous step's activation transfers

#### Scenario: Auxiliary instructions conflict
- **WHEN** an auxiliary Skill requests another output schema, result owner, tool grant or writeback target
- **THEN** the main run retains its frozen instructions and run directives, submission validation, single sealed outcome, policy and Workflow writeback ownership
- **AND** the auxiliary activation does not spawn an independent Workflow

### Requirement: Native preparation is independent of ACP materialization
New Pi runs SHALL consume the selected registry package and its managed inventory directly while preserving shared v1 preparation and finalization. They SHALL NOT require ACP shared catalog generation, workspace wrappers, proxies or per-task copies of the package tree.

#### Scenario: ACP catalog cannot be built
- **WHEN** the registered package and normal Pi prerequisites are available but the ACP shared catalog is unavailable
- **THEN** Pi can prepare and execute with the original package layout and no ACP materialization
- **AND** ACP keeps its own materialization and legacy behavior, and external SkillRunner remains unchanged

#### Scenario: Legacy owner recovery
- **WHEN** a pre-change Pi run has prepared main inputs but no activation event
- **THEN** recovery uses its original prepared facts without silently rebinding the installed package or replaying execution
- **AND** failure to restore mandatory authoritative state triggers safe recovery rather than substituting another package

### Requirement: Explain missing submission
A completed turn without a sealed submission after repair is exhausted or unavailable SHALL report the known contract failure and distinguish related tool evidence from the agent's explanation. Terminal runs SHALL hide unattended restart controls.

#### Scenario: Delegation fails before the agent stops
- **WHEN** the agent ends without submitting after a failed batch and exhausts repair
- **THEN** the run fails without writeback and the owner can inspect the related failure evidence

#### Scenario: The agent recovers
- **WHEN** a valid output is sealed after a failed call
- **THEN** the earlier failure does not override successful settlement

### Requirement: Bounded submission repair

Auto and Interactive SHALL share a limit of three repair rounds per request after the initial attempt. A normal stop without a submission or a correctable submission rejection SHALL start one repair round per response while allowance remains. The same owner SHALL retain frozen preparation, execution budget, loop protection and repair progress across suspension, restoration and compaction. Receipts SHALL report actual repair rounds.

#### Scenario: Missing or rejected submission

- **WHEN** the model ends with text, submits invalid arguments, mixes submission with another tool or references an invalid artifact
- **THEN** the next request includes bounded safe correction guidance and remaining allowance
- **AND** mixed submission batches execute no calls and a valid resubmission seals exactly once

#### Scenario: Alternating failures

- **WHEN** the third repair ends with another omission or invalid submission
- **THEN** the run ends with `skill_result_not_submitted` and preserves available rejection evidence without writeback

#### Scenario: Higher priority stop

- **WHEN** schema is absent, the run is canceled, waiting or suspended, or a provider, persistence or unknown-effect failure occurs
- **THEN** no repair request overrides the existing stop or recovery policy

### Requirement: Workspace-only repair tools

Repair SHALL expose and execute only explicit submission and the existing read, list, search, write and edit tools restricted to public files in the current workspace. File operations SHALL NOT consume repair rounds.

#### Scenario: Artifact correction

- **WHEN** the agent fixes an invalid manifest in the workspace and submits it alone
- **THEN** normal validation and finalization apply to the corrected result

#### Scenario: Missing or external artifact

- **WHEN** a submitted artifact, manifest or manifest entry does not identify a regular public file within the task workspace
- **THEN** the candidate is rejected before sealing with safe feedback and external manifest content is never read

#### Scenario: Out-of-scope calls

- **WHEN** a repair requests Shell, delegation, package access, managed snapshots, other external files, host actions or library mutation
- **THEN** those operations cannot execute even through a direct call

### Requirement: Independent failure and writeback axes

Provider failures, tool failures and Workflow writeback receipts SHALL remain separate facts and presentation axes. Provider and tool failures SHALL use the shared localized explanation and canonical `failureId`. Writeback failure SHALL remain a Workflow apply receipt outcome with its own localized explanation and receipt evidence. No layer SHALL overwrite another layer's status or failure identity.

#### Scenario: Writeback fails after provider success

- **WHEN** a Skill Run seals a valid provider result and the Workflow writeback receipt later fails
- **THEN** the provider outcome remains successful while writeback is shown as failed with its localized explanation
- **AND** no provider failure or replacement `failureId` is invented

#### Scenario: Provider fails before writeback

- **WHEN** a Skill Run fails during model or tool execution and no writeback is attempted
- **THEN** the failure explains the provider or tool cause and suggestion
- **AND** the run is not presented as a failed writeback

### Requirement: Recovered tool failures and legacy Skill Runs

A recovered tool error SHALL remain visible in history without failing a later valid provider result. Skill Run failure updates SHALL preserve unrelated Workspace region DOM identity. Historical runs without structured evidence SHALL use compatibility presentation without migration or invented evidence.

#### Scenario: Tool error is recovered

- **WHEN** a tool call fails but a later valid result is sealed and accepted
- **THEN** the earlier tool observation remains inspectable
- **AND** it does not replace the successful provider outcome with a terminal failure

#### Scenario: Legacy Skill Run failure

- **WHEN** a historical Skill Run has a legacy failure code without structured evidence
- **THEN** it renders the shared compatibility explanation without migration or invented evidence

### Requirement: Interrupted Skill Runs expose actionable recovery state

Startup SHALL isolate each interrupted run, retain its identity, budget and results and expose a stable reason when continuation is blocked. Workspace SHALL offer only actions supported by the current execution and writeback evidence.

#### Scenario: Missing preparation or unavailable model

- **WHEN** a previously running task cannot restore its preparation or resolve the selected model
- **THEN** it leaves running state with a specific reason, makes no model request and does not block independent owners

#### Scenario: Writeback lacks inputs or confirmation

- **WHEN** a finalized outcome lacks writeback inputs or has an unconfirmed claim
- **THEN** the user can inspect the reason without an ineffective execution recovery action, repeated inference or repeated writeback

#### Scenario: Cancellation during delegation

- **WHEN** concurrent children are canceled
- **THEN** physical work remains accounted for through settlement and owned temporary resources are released after cleanup

### Requirement: Resolve usable workflow defaults before submission

A Pi-compatible workflow SHALL preserve explicit backend choices and resolve effective local model availability before execution. It SHALL allow configuration without abandoning the draft.

#### Scenario: Default backend choice

- **WHEN** no explicit selection exists
- **THEN** prefer configured Pi, otherwise an available compatible backend, otherwise the Pi configuration entry

#### Scenario: No effective model

- **WHEN** neither an explicit nor an inherited selection resolves for Pi
- **THEN** block execution and offer settings, preserve parameters on return and refresh available choices

#### Scenario: Existing settings

- **WHEN** an existing user opens a saved workflow or cancels configuration
- **THEN** preserve saved choices and do not persist inherited settings or drafts without explicit consent

### Requirement: Portable copies of fixed local manifests
Managed research export and manuscript framing SHALL retain the local absolute-path manifest and deliver an independent workspace-relative JSON copy at the same declared archive entry. The Skill output schema SHALL designate the fixed manifest path. The business result SHALL use relative paths.

#### Scenario: Pi copies a manifest
- **WHEN** a managed Pi result references the designated local manifest
- **THEN** validation projects only paths under the assigned workspace and verifies every referenced public file
- **AND** staging writes the validated JSON copy under the declared name within the ordinary bundle limits, leaving the original unchanged

#### Scenario: ACP submits a file-backed result
- **WHEN** the agent constructs the ZIP
- **THEN** it includes the relative manifest under the fixed name and the referenced files at the corresponding relative paths
- **AND** the Host rejects absolute paths in uploaded manifests without attempting local resolution

#### Scenario: Invalid source
- **WHEN** an entry escapes the workspace, is absent or references a private file
- **THEN** the result is rejected before sealing

### Requirement: Managed Pi step parameters
The Host SHALL make prepared business parameters available to Skill scripts in the assigned step's input manifest before execution.

#### Scenario: A managed step starts
- **WHEN** the Host binds the prepared Pi step to a workflow execution
- **THEN** the step's input_manifest.json contains only the prepared business input and parameters, including staged upload paths, translation handoffs and planned topic snapshots when present
- **AND** the step uses its own namespace even in a reused workspace

### Requirement: Scoped Python gate access
Only the managed primary collection, topic preparation, deep reading and research export gates SHALL receive ephemeral local REST access for an approved direct Python invocation. The runtime SHALL verify the package identity and allow only the reads required by that gate and the filtered paper export where required.

#### Scenario: Deep reading loads Host evidence
- **WHEN** the verified primary Skill runs bootstrap or submits a context request
- **THEN** both actions can read the reference index, manifest and filtered exports
- **AND** only bootstrap can find topics by paper and only context submission can resolve digests, read topic context, query concepts and load the citation slice and layout

#### Scenario: A gate accesses the Host
- **WHEN** the approved gate runs with its task credential
- **THEN** the server verifies loopback, task, exact capability and ownership of downloaded files and recovered export operations
- **AND** it rejects writes, MCP, other routes and expired or revoked credentials

#### Scenario: A normal command runs
- **WHEN** an ordinary shell, another Skill or a delegated agent executes
- **THEN** it receives no gate credential or master token
