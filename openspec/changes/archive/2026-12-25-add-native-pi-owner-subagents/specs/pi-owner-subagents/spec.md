## Purpose

Define how Conversation and Skill Run owners delegate independent tasks, restrict child permissions and account for their execution.

## ADDED Requirements

### Requirement: Pi owners expose bounded native subagent batches

Conversation and Skill Run SHALL offer only the parent a native subagent tool for 1–16 independent tasks with unique IDs and complete prompts. Up to four tasks SHALL run concurrently without parent history. Results SHALL preserve input order and isolate failures. One parent tool record SHALL show task progress and results. Parent accounting SHALL include child usage.

#### Scenario: Mixed batch completes with one failed child

- **WHEN** a valid batch includes independent tasks and one child fails
- **THEN** the parent receives ordered per-task results, successful tasks remain available, and later independent tasks continue

#### Scenario: Batch exceeds the supported size

- **WHEN** a batch contains zero or more than sixteen tasks
- **THEN** the batch is rejected before child work starts

### Requirement: Subagent work stays within parent authority

Children SHALL use only parent-authorized reads, retrieval and web tools plus their own approved write scopes. One batch decision SHALL cover each task’s declared workspace paths, private temporary directory and Zotero library IDs. Unapproved Auto writes SHALL fail independently. Skill restrictions SHALL apply. Shell, generic MCP, nested delegation and final submission SHALL remain unavailable.

#### Scenario: Automatic batch has no write approval

- **WHEN** an automatic batch contains a write task and the system does not approve it
- **THEN** the write task is denied and eligible read-only tasks continue

#### Scenario: Child asks for an out-of-scope mutation

- **WHEN** a child attempts a write outside its declared path or library scope
- **THEN** the gateway denies the mutation and preserves the parent authority boundary

### Requirement: Cancellation retains physical lease accounting

Subagent workers SHALL share the parent execution lease and MAY acquire up to three immediately available background slots. Cancellation SHALL prevent undispatched tasks from starting and request cancellation of active children. A lease SHALL remain occupied until physical settlement is confirmed; unresolved settlement SHALL remain represented as unknown and SHALL NOT be treated as released.

#### Scenario: Parent cancels active child work

- **WHEN** the parent cancels while a child operation is physically unsettled
- **THEN** queued tasks do not start, active work receives cancellation, and the occupied lease remains held until settlement evidence arrives

#### Scenario: Additional background allowance is contended

- **WHEN** another background operation contends for the available extra allowance
- **THEN** the batch uses no more than its parent lease and three immediately available background slots, and foreground reserve remains available

### Requirement: Child model selection is explicit or inherited

A child MAY use an explicitly configured model and reasoning selection. An omitted model SHALL inherit the current parent selection. Omitted reasoning SHALL inherit the parent level, including when only the model is overridden. Unsupported overrides SHALL fail explicitly. Child selection SHALL NOT mutate parent defaults or saved provider configuration.

#### Scenario: Child selection is omitted

- **WHEN** a parent invokes a child without a child model override
- **THEN** the child uses the parent's current model and reasoning selection without changing saved defaults
