# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
