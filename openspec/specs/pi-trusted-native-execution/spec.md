# pi-trusted-native-execution Specification

## Purpose

Built-in Pi exposes a bounded, policy-mediated set of workspace file and native command tools while preserving workspace identity and durable owner evidence.

## Requirements

### Requirement: Tool catalogs reflect runtime proof

Trusted Native SHALL expose `read`, `bash` or `powershell`, `edit`, and `write` only when their runtime prerequisites are proven. Restricted Broker SHALL expose `read`, `edit`, `write`, `grep`, `find`, and `ls` without subprocess execution. Missing file identity inspection SHALL hide affected file tools; missing process capability SHALL hide Shell. Availability SHALL NOT grant authorization.

#### Scenario: Shell adapter unavailable

- **WHEN** the runtime cannot prove a sealed native Shell adapter
- **THEN** the runtime receipt omits Shell and the restricted file broker remains available where path proof succeeds

### Requirement: File tools bind canonical workspace resources

Before effects, tools SHALL verify lexical and resolved containment (workspace or authorized read-only scope) and reject unverifiable links or reparse points. Classification SHALL claim canonical resources before Gateway policy and scheduling. `read` SHALL honor one-based offset and limit (2000 lines, 50 KiB) and never return binary as base64. `write` SHALL create parent directories and replace full content. `edit` SHALL replace exactly one unique match and fail on ambiguity.

#### Scenario: Path resolves outside workspace

- **WHEN** an admitted file path resolves through a link outside the workspace
- **THEN** the tool fails before reading or writing the target

#### Scenario: Ambiguous edit

- **WHEN** the requested old text occurs more than once
- **THEN** no file content changes

#### Scenario: Workspace behavior survives introducing a separate read scope
- **WHEN** normal workspace reads, writes and edits use the same tools as activated resources
- **THEN** the original one-based paging, visible line and byte limits and binary exclusion still apply
- **AND** only workspace targets permit parent creation, full replacement or single-match editing, after canonical classification and containment checks

#### Scenario: Activated package reference
- **WHEN** `read` addresses `skill://tag-regulator/references/tag_standard.md` or an inventoried script in the same activated package
- **THEN** it returns the bounded content without a separate directory approval or exposing the host path
- **AND** unrelated absolute paths outside the workspace remain denied and exact managed snapshot rules remain intact

#### Scenario: Invalid identity or escape
- **WHEN** a reference names an inactive or different package, an unlisted file, encoded traversal, ambiguous separator, drive path, unsafe link or a file replaced after classification
- **THEN** verification rejects it before content access with a safe reason and no fallback to a local path or external fetch

#### Scenario: Read-only scope
- **WHEN** `write`, `edit`, attachment staging or result publication receives a Skill URI
- **THEN** the operation rejects the URI without creating a workspace alias or modifying the package

### Requirement: Restricted search is bounded and in process

`grep`, `find`, and `ls` SHALL traverse only the verified workspace or an explicitly addressed activated Skill inventory, honor ignore rules, and stop at their respective 100-match, 1000-path, and 500-entry bounds. Visible text SHALL stay within 2000 lines and 50 KiB. Search SHALL NOT start a subprocess.

#### Scenario: Large workspace search

- **WHEN** eligible results exceed a tool bound
- **THEN** the tool returns a bounded result with truncation evidence

#### Scenario: Restricted package search
- **WHEN** the active tool set supports search and the caller addresses a package root or subdirectory by `skill://`
- **THEN** only listed, verified resources under the requested subtree are visible, with virtual paths and the same ignore, cancellation and truncation rules
- **AND** no search or Shell capability is added to an owner that lacks it

### Requirement: Shell runs with a sealed environment and bounded lifecycle

Shell SHALL start only a resolved native shell with a replaced minimal environment and sanitized executable lookup. It SHALL stream full output to managed scratch with a 50 MiB hard bound, expose only a 2000-line and 50 KiB tail, enforce a default 15-minute and maximum 60-minute timeout, and distinguish confirmed exit from uncertain descendant termination. Uncertain command structure SHALL claim opaque execution and conservative effects.

#### Scenario: Dynamic shell syntax

- **WHEN** command text contains a pipe, redirection, substitution, nested interpreter, or another uncertain construct
- **THEN** its policy classification is opaque execution before approval or start

#### Scenario: Process cannot be proved stopped

- **WHEN** timeout or cancellation cannot establish descendant termination
- **THEN** the outcome reports unknown effect certainty and is not automatically replayed

### Requirement: Owner manages materialized files and generated output

The owner SHALL atomically record a per-owner managed-file manifest. `materializeOrReuse` SHALL reuse a managed copy for the same canonical source revision, size, and copy-time digest even if the agent edits that copy; a changed source SHALL create a new generation and preserve the old one. Missing recorded files SHALL invalidate reuse. A batch of source files SHALL commit all new copies in one manifest update, leave pre-existing copies intact on failure, and remove newly created copies when the batch cannot commit. Generated text SHALL be written to a private bounded staging file and promoted atomically, or discarded without publishing an artifact. Source and staging paths SHALL NOT enter durable manifest records or model-visible output. A managed file SHALL be limited to 256 MiB, newly committed files to 512 MiB per call, and retained files to 2 GiB per owner. Failed cleanup SHALL be reported as pending rather than as a clean rollback.

#### Scenario: Agent edits its managed copy

- **WHEN** the source fingerprint remains unchanged but the managed copy differs
- **THEN** later materialization reuses the recorded managed path

#### Scenario: Source changes

- **WHEN** source revision, size, or digest changes
- **THEN** a new managed path is returned while the previous generation remains

#### Scenario: Attachment page copy fails

- **WHEN** one source in a batch cannot be copied or verified
- **THEN** no new batch entry is published, newly copied files are removed, and previously managed files remain

#### Scenario: Generated text is interrupted

- **WHEN** a staged text output is discarded before commit
- **THEN** it has no managed artifact or manifest entry

#### Scenario: Generated text completes

- **WHEN** a bounded staged text output commits
- **THEN** its path, size, and digest identify one owner-managed file and the stage is removed

### Requirement: Conversation user files are immutable managed snapshots

Explicit Conversation user files SHALL be validated as regular files, copied with bounded reads before durable admission and committed atomically as owner-managed snapshots. Limits SHALL be 20 MiB per file, 50 MiB per send, and the existing 2 GiB owner quota shared with generated and Workspace files. Original paths SHALL remain transient and absent from manifests, canonical transcript, preparation, model and UI. Managed snapshots SHALL expose exact read-only access without granting their parent directory or private owner files.

#### Scenario: Copy crosses a declared limit

- **WHEN** a file grows during copy beyond its admitted boundary
- **THEN** the operation fails without admitting the turn or partially committing the managed manifest.

### Requirement: Stored attachment staging is owner-scoped and immutable

The native owner SHALL provide trusted stored-attachment preparation for regular Workspace paths only, using the existing lexical/resolved containment verifier and private staging owner. It SHALL reject source handles, external paths, managed snapshot aliases, unsafe links, URLs and base64. Copy, quota, size and digest verification SHALL produce an immutable opaque prepared file accepted by the canonical Broker. Import SHALL create managed storage and replacement SHALL require a stored attachment. Every exit path SHALL clean private staging or report cleanup pending; source and stage paths SHALL remain absent from model and durable evidence.

#### Scenario: Source changes after preflight

- **WHEN** the Workspace source changes after a verified snapshot is prepared
- **THEN** the Broker reads the snapshot bound to the approved plan, and renewed preparation changes the plan digest

#### Scenario: Stage cleanup fails

- **WHEN** private cleanup cannot complete
- **THEN** the owner reports cleanup pending rather than claiming rollback complete

### Requirement: Audit shares owner quota with lower priority

Native Workspace admission SHALL include audit in the existing shared 2 GiB owner budget, including Workspace roots nested inside the owner directory and in-flight reservations. Audit SHALL have its own sub-budget and SHALL NOT displace canonical facts, receipts, results or user files. Business allocation SHALL reclaim eligible audit before rejecting solely because audit consumed remaining space; only the audit retention policy SHALL remove diagnostic records. Missing quota evidence SHALL prevent audit allocation without failing business state.

#### Scenario: Nested Workspace contains audit and business files

- **WHEN** a Conversation Workspace lies inside its private owner tree
- **THEN** Workspace and audit bytes are counted exactly once along with managed files and staging reservations

#### Scenario: Audit consumes remaining quota

- **WHEN** a business allocation needs space currently occupied by audit
- **THEN** audit is reclaimed using its policy without deleting business data

### Requirement: Native physical evidence and staging holds survive logical cancellation

Native execution SHALL report physical settlement separately from its logical result, preserve quota/write claims and referenced files while termination is unproved, and expose owner-bound staging residue for safe startup cleanup. Age cleanup SHALL not override unknown/repair holds and failed staging cleanup SHALL remain retryable.

#### Scenario: Native child ignores stop request

- **WHEN** a logical cancel returns before observed child exit
- **THEN** its physical claim and output/staging files remain until verified settlement

### Requirement: Atomic bounded generated directories

The trusted workspace SHALL materialize generated archives through private staging into a unique owner workspace directory by atomic publication. It SHALL retain relative paths and manifest, validate paths, entry count and depth, enforce 256 MiB per-file, 512 MiB per-call and 2 GiB owner limits, account committed directories in existing usage scans and clean partial staging on failure or cancellation. Cleanup uncertainty SHALL remain a failure rather than success. It SHALL expose its trusted output resource key for Gateway claims without changing persisted manifest format.

#### Scenario: Unsafe archive

- **WHEN** an archive contains traversal, excessive depth or an over-budget entry
- **THEN** no workspace directory is published

#### Scenario: Successful directory publication

- **WHEN** all validated entries fit the owner budget
- **THEN** a complete unique directory becomes visible and contributes to owner quota accounting

### Requirement: Shell can bind one activated package per invocation
Native Bash and PowerShell SHALL accept an optional `skill` ID. An authorized binding SHALL expose `ZOTERO_SKILL_ROOT` for that package and `ZOTERO_SKILL_PYTHON` only for its prepared Python runtime. The host SHALL retain workspace cwd, sealed environment, execution policy, serial scheduling and process lifecycle. No separate script tool, raw environment overrides or command text rewriting SHALL be required or introduced.

#### Scenario: Bind Python and then a different package
- **WHEN** a command uses the bound Python interpreter and script path, followed by a binding to a package without Python
- **THEN** the first script can resolve sibling assets and workspace outputs and the second receives its own root without the prior interpreter
- **AND** no interpreter is assumed to exist for undeclared languages and no extra directory approval is requested solely for the authorized binding

#### Scenario: Omitted or unavailable binding
- **WHEN** an existing command omits `skill`
- **THEN** a Skill Run retains any pre-existing managed main Python environment and a Conversation receives no implicit binding
- **AND** an explicitly invalid binding fails before launch without selecting a different package

#### Scenario: Command text and platform syntax
- **WHEN** commands include literal Skill URIs, spaces, pipes, here-strings, heredocs or long input transport
- **THEN** Shell receives the intended command unchanged by resource resolution, using the existing opaque classification, bounded output, exit and timeout behavior

#### Scenario: Approval and physical settlement
- **WHEN** a bound command requires approval, its package changes while waiting, or cancellation leaves a process unsettled
- **THEN** execution requires valid authorization for the exact owner, binding and runtime at dispatch and an old approval cannot authorize a replacement
- **AND** uncertain termination prevents overlapping later work in the batch or automatic replay, while a settled failure permits independent calls to continue

#### Scenario: Restricted or unauthorized execution
- **WHEN** a valid Skill is activated where Shell is unavailable or command execution is denied
- **THEN** the activation grants no subprocess, MCP, network, foreground or host-control exception and cannot bypass the missing capability

### Requirement: Read published owner outputs
Pi SHALL permit bounded reads of generated files by canonical identity in the current owner's committed manifest outside workspace-only repair.

#### Scenario: Planning context is delivered as a file
- **WHEN** the planning tool publishes its context for a Skill Run
- **THEN** the returned file is readable through the native read tool
- **AND** the grant excludes writes, unregistered siblings, private metadata and other owners

### Requirement: Approved managed Python gate dispatch
The existing Shell tool SHALL distinguish the reserved gate actions of an eligible primary Skill from ordinary shell commands. The Host SHALL invoke the verified gate directly with its prepared Python runtime, fixed database and validated public payload, retaining Shell authorization, serial scheduling, deadlines, output limits and physical settlement.

#### Scenario: A gate action is approved
- **WHEN** a managed workflow requires Host access and the primary Skill is an approved package with a registered gate
- **THEN** only the fixed gate receives the task credential and only the registered directory is added for sibling imports
- **AND** startup failure, cancellation, timeout or completion revokes access

#### Scenario: An ordinary command uses an activated Skill
- **WHEN** the command is ordinary Shell syntax or the binding selects an auxiliary package
- **THEN** the process receives no REST credential

#### Scenario: The operator approves a deep reading action
- **WHEN** the primary Skill invokes `host-gate bootstrap` or `host-gate submit-context-request`
- **THEN** the runtime dispatches only the corresponding action of deep_reading_runtime.py with the validated workspace file runtime/input.json or runtime/payloads/context-request.json respectively
- **AND** it rejects missing files, path overrides and unrelated gate actions before issuing a credential
