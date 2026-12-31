## MODIFIED Requirements

### Requirement: Each invocation reconstructs a deterministic context

Preparation SHALL consume a frozen Pi turn selection, Gateway catalog, trusted resource snapshots, and one canonical transcript revision and active leaf. It SHALL select only committed active-path history, preserve roles and complete tool pairs, and assemble instructions in stable order with exact-text deduplication. It SHALL reject structurally incomplete history without replaying execution.

#### Scenario: Continuation after a committed tool result
- **WHEN** a turn continues after a complete tool call and durable result on its active path
- **THEN** the next invocation contains that pair once, using the same frozen turn facts

#### Scenario: Incomplete work is encountered
- **WHEN** the selected path has partial assistant content, unresolved permission or interaction, or an uncertain tool effect
- **THEN** preparation fails with a structured state/recovery code before Provider invocation

#### Scenario: Group independent reads

- **WHEN** the frozen catalog exposes tools
- **THEN** preparation SHALL guide the model to request independent reads and searches together and wait for prerequisite results before dependent calls
- **AND** the guidance SHALL keep conflicting writes and exclusive actions separate

### Requirement: Context budget admission is authentication applicable

Preparation SHALL calculate the effective context window from the smallest declared model, provider and resource limits, then subtract the frozen output reserve and adapter safety margin. It SHALL use a named versioned provider-aligned estimator, reject unknown or nonpositive context limits, and reject unsupported tool or modality requirements. It SHALL never silently truncate mandatory context or historical units.

#### Scenario: Mandatory input exceeds the budget
- **WHEN** mandatory instructions, current input, or tool schema cannot fit even without compactable history
- **THEN** preparation fails with `context_budget_exceeded`

#### Scenario: History makes the request too large
- **WHEN** projected input exceeds the budget and the selected path has a safe compaction boundary
- **THEN** automatic compaction is planned before a normal Provider invocation

#### Scenario: ChatGPT discovery omits a separate output ceiling
- **WHEN** the frozen SIWC ChatGPT selection has known context and an unknown output ceiling
- **THEN** preparation admits only an output reserve and safety margin that leave positive input budget within that context

#### Scenario: Output reserve policy by provider

- **WHEN** preparation determines the output reserve
- **THEN** A SIWC ChatGPT selection whose official discovery omits an output ceiling MAY reserve output within the known context without inferring a separate ceiling; other provider selections SHALL require a known positive output ceiling.

### Requirement: Automatic and manual compaction use one safe plan

Compaction SHALL run only at a durable revision and active leaf with no unsettled tool, permission, interaction or unknown effect. Automatic compaction SHALL trigger on an over-budget full projection; manual compaction SHALL use the same planner and validator. Retained history SHALL consist of complete semantic units, with a versioned 20k-token target and no fixed message-count cut.

#### Scenario: Summary commit loses the race
- **WHEN** transcript revision or active leaf changes before compaction commit
- **THEN** preparation reports stale input and the previous selected path remains active

#### Scenario: Manual compaction is requested
- **WHEN** the owner is idle at a safe boundary
- **THEN** the same summary schema and CAS validation apply as for automatic compaction

#### Scenario: Summary content and validation

- **WHEN** the planner produces a summary
- **THEN** A summary SHALL cover required goals, decisions, work, refs, effects and unresolved state; its range, digest and retained refs SHALL be validated before a compare-and-swap commit.
- **AND** Failure or stale CAS SHALL preserve the old selection.

### Requirement: Every Provider invocation has bounded durable preparation evidence

Preparation SHALL append a versioned record before either an ordinary model request or a compaction summary request. The record SHALL identify owner, turn and invocation, transcript revision and leaf, ordered source refs and digests, tool and capability identity, nonsecret model identity, estimator and budget versions/statistics, schema versions and prepared-context digest.

#### Scenario: Preparation record append fails
- **WHEN** the durable record callback rejects
- **THEN** neither normal model invocation nor compaction summarization starts

#### Scenario: Identical reconstruction
- **WHEN** the same immutable facts and canonical revision are prepared again with compatible versions
- **THEN** block order, stable-prefix identity and context digest remain identical

#### Scenario: Preparation evidence and revision safety

- **WHEN** preparation records invocation evidence
- **THEN** It SHALL omit credentials, headers, body copies, executable objects and absolute user paths.
- **AND** If evidence cannot commit, the Provider request SHALL NOT start.
- **AND** If the canonical append advances transcript revision or leaf, later records and compaction CAS SHALL use the resulting durable basis.
