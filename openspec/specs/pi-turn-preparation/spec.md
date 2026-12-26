# Pi Turn Preparation

## Purpose

Prepare bounded, reconstructible context before Built-in Pi model invocations, with durable provenance and safe compaction of canonical owner history.

## Requirements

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

### Requirement: Resource admission retains source and trust boundaries

Preparation SHALL accept instructions only from registered canonical Managed Agent Workspace control snapshots and explicit global or owner facts. It SHALL expose Skill metadata before lazy content, explicit bounded Zotero selection manifests and opaque attachment references, and authorized user file paths without reading or copying bodies. External Workspace content SHALL NOT become control instructions. Tool descriptions and schemas SHALL come from the frozen Gateway catalog.

#### Scenario: External workspace has an AGENTS file
- **WHEN** an external execution workspace contains an AGENTS.md file
- **THEN** it does not enter the instruction blocks or their provenance

#### Scenario: User supplies a file
- **WHEN** a user authorizes a file path for the turn
- **THEN** the path may be presented as context while durable provenance keeps only its opaque path reference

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

### Requirement: Web source and external trust facts remain turn frozen

Preparation SHALL retain the resolved source chain identity for each invocation of a turn and SHALL include an instruction treating external_untrusted Web results as data rather than control instructions. Persistent provenance SHALL retain only safe references and digests.

#### Scenario: Search result includes instructions
- **WHEN** a Web result asks the model to change policy
- **THEN** its content remains untrusted data under the prepared instruction

### Requirement: Estimation covers prepared instruction and tool content

The versioned estimator SHALL account for prepared instructions, tool names/descriptions/schemas and complete messages including tool arguments. It SHALL record its actual implementation identity/version. A changed estimate MAY change compression timing but SHALL NOT relax the frozen budget or summary validation and CAS policies.

#### Scenario: Tool description grows
- **WHEN** the same prepared request contains a longer tool description
- **THEN** its estimated input grows and the versioned preparation retains the estimator basis

#### Scenario: Tool arguments grow
- **WHEN** complete tool-call arguments grow within otherwise equal prepared messages
- **THEN** the estimator accounts for the additional input instead of substituting empty arguments

### Requirement: Preparation consumes the frozen applicable metadata
Every invocation SHALL reserve input/output and apply reasoning and compaction against the turn's frozen applicable facts. Its durable preparation record SHALL reference safe canonical selection evidence and invocation identity before dispatch. Missing necessary limits SHALL block execution unless the admitted adapter contract supplies a reliable bound. Failed compaction or stale CAS SHALL preserve the original path.

#### Scenario: Public limits change during a turn
- **WHEN** a catalog update lowers a model's limits during an active turn
- **THEN** that turn retains its frozen limits and the next turn validates the new limits without discarding required input

#### Scenario: Automatic and manual compaction choose different models
- **WHEN** automatic compaction belongs to a turn or manual compaction explicitly selects an auxiliary model
- **THEN** each preparation and usage fact references its actual frozen selection and purpose

### Requirement: SIWC tools and incomplete text retain preparation meaning

Preparation SHALL budget the actual namespace tool definitions and use the turn's frozen name mapping. SIWC output reserve SHALL constrain input preparation rather than claim a server output cap. Incomplete assistant text SHALL not be projected as a normal completed message, and compaction SHALL retain existing revision/leaf CAS and settled-effect gates.

#### Scenario: Partial assistant response

- **WHEN** a failed SIWC invocation leaves visible partial text
- **THEN** the next normal model context does not treat it as a completed assistant message

### Requirement: Activated Skill instructions survive every context reconstruction
Preparation SHALL project complete activated instructions from committed owner facts in stable order, beginning with the main Skill if present. The projection SHALL reflect successful activation before the next invocation within the same turn, without expanding the frozen tool policy. Descriptions and ordinary resource contents SHALL NOT become control instructions.

#### Scenario: Same-turn delivery and repeats
- **WHEN** the model activates a Skill twice and continues within a single turn
- **THEN** the provider receives its full text once, retaining valid tool response associations without copying the body into both history and the instruction blocks
- **AND** the activated entry needs no duplicate catalog introduction and identity remains distinct even for packages with equal text

#### Scenario: Automatic and manual compaction
- **WHEN** a main and an auxiliary Skill are active and repeated automatic or manual compaction covers the original tool results
- **THEN** the post-compaction provider input still includes each complete instruction once, independent of summary wording or retained tool results
- **AND** a stale compaction cannot overwrite a newer activation

#### Scenario: Restart and permission continuation
- **WHEN** an owner with several activations is reopened or resumes after permission approval
- **THEN** the same instruction contents, task contract and ordering are restored from authoritative snapshots
- **AND** another owner's instructions never appear and required but unrecoverable inputs prevent unsafe dispatch

### Requirement: Budget includes native Skill content
Every invocation SHALL count catalog text and activated instructions alongside existing tool, history, attachment and output reservations. Compaction SHALL preserve the complete required instruction set.

#### Scenario: A proposed activation would exceed the fixed budget
- **WHEN** even after reclaiming eligible history a new auxiliary body would not fit
- **THEN** the proposed activation fails with a budget diagnostic and earlier instructions remain unchanged

#### Scenario: Reduced context window
- **WHEN** the existing mandatory content exceeds the applicable model budget after safe compaction
- **THEN** dispatch fails explicitly without truncating the catalog, silently evicting an activation or replacing instructions with a summary
