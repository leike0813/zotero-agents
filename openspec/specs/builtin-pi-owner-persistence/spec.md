# Built-in Pi Owner Persistence

## Purpose

Persist Pi Conversation and Pi Skill Run histories in project-owned canonical transcripts and rebuildable projections.

## Requirements

### Requirement: A Pi owner has one canonical transcript

The store SHALL create distinct Pi Conversation and Pi Skill Run owners with opaque IDs and a versioned per-owner JSONL header. It SHALL persist committed entries with monotonic owner-local sequence, stable identity, turn and parent linkage, timestamp, kind, and strict-JSON payload. No native SDK state or credentials SHALL be stored.

#### Scenario: Owners write independent histories

- **WHEN** Conversation and Skill Run owners append entries
- **THEN** each history keeps its own identity and sequence without duplicating payload in SQLite

### Requirement: Canonical append precedes projections

The store SHALL append JSONL before updating a rebuildable index and the single `pi_owner_registry` SQLite table. Projection failure SHALL preserve and report the committed log, and a retry of the same entry SHALL not duplicate it.

#### Scenario: Projection update fails

- **WHEN** index or SQLite update fails after a committed append
- **THEN** the caller learns that the canonical entry committed and explicit rebuild restores projections

### Requirement: Transcript inspection protects committed facts

The store SHALL distinguish a final uncommitted torn line from corruption in committed history. It SHALL refuse writes to corrupt history. A torn tail SHALL be repaired only after rechecking the source, either on explicit request or during lifecycle recovery; committed entries SHALL remain intact.

#### Scenario: Tail is incomplete

- **WHEN** a log ends in a partial JSONL line after valid committed entries
- **THEN** inspection reports the last valid byte offset and explicit or lifecycle repair preserves valid entries with a repair fact

#### Scenario: Committed history is corrupt

- **WHEN** a middle line is invalid or a parent entry is missing
- **THEN** inspection reports recovery required without truncating the log

### Requirement: Indexed pages and registry are rebuildable

The store SHALL read bounded pages by byte offset and SHALL rebuild its index and owner registry from canonical logs. Runtime memory, full mirrors, and SQLite SHALL NOT become transcript authority.

#### Scenario: Derived files are missing

- **WHEN** the index or registry is lost while the JSONL remains valid
- **THEN** rebuilt projections return the same owner identity and ordered entries

#### Scenario: Zotero host reads a page

- **WHEN** a supported Zotero host reads a Pi transcript page
- **THEN** the page matches Node behavior using the runtime filesystem adapter without a Node runtime

### Requirement: Recovery inventory and checkpoints preserve canonical authority

Owner inventory SHALL include canonical directories and registry identities, expose reliable accounting failure and support bounded serial inspection. Lifecycle SHALL automatically invoke safe torn-tail repair and rebuild lagging projections while preserving committed corruption. Versioned budget/checkpoint, invocation binding and deletion facts SHALL remain canonical; SQLite SHALL contain only rebuildable scalars or minimal deletion receipts.

#### Scenario: Registry misses a committed owner

- **WHEN** a valid owner directory exists without its registry projection
- **THEN** startup discovers and reconstructs it without losing admitted execution facts

#### Scenario: Budget evidence is missing

- **WHEN** an already-dispatched owner has no trustworthy active-budget checkpoint
- **THEN** automatic continuation is refused and its canonical history is preserved

### Requirement: Canonical invocation evidence is independent of current directory data
The canonical owner SHALL persist safe frozen selection evidence and invocation-purpose usage/estimate facts without a second history store. Projections SHALL deduplicate invocation identity and preserve aggregate incompleteness. Removing cache or changing prices SHALL NOT alter historical meaning. Legacy absent facts SHALL remain unknown without current-data backfill.

#### Scenario: Rebuild follows cache deletion
- **WHEN** owner projections are rebuilt after the directory cache is removed
- **THEN** the historical model facts and recorded estimates remain interpretable and unchanged

#### Scenario: An invocation has unknown pricing
- **WHEN** one contribution lacks applicable rates or complete usage
- **THEN** its estimate and the aggregate completeness remain unknown rather than displaying a complete free total

### Requirement: Task consent and incomplete usage remain canonical

Task-scoped ChatGPT automation consent SHALL be an owner fact bound to task scope and registration identity, default absent. It SHALL not be inferred from running status. Actual terminal, measured usage completeness and retry invocation identity SHALL remain canonical and deduplicated; legacy absent facts SHALL remain unknown without rewriting history.

#### Scenario: Task account changes

- **WHEN** a task consent names a different registration identity from continuation
- **THEN** unattended continuation is refused

#### Scenario: Failed invocation has partial usage

- **WHEN** the service supplies only part of its usage
- **THEN** the owner retains those measurements and marks its aggregate incomplete

### Requirement: Late physical evidence failures retain owner holds

Owner callbacks SHALL propagate failures to persist required late tool settlement evidence. The Gateway SHALL retain an unknown physical hold when canonical evidence cannot be committed.

#### Scenario: Tool settles after cancellation while history is unwritable
- **WHEN** the executor settles after logical cancellation and its canonical evidence write fails
- **THEN** physical capacity remains occupied with unknown settlement until recovery establishes durable evidence

### Requirement: Default transcript pages retain the newest visible suffix

An omitted page cursor SHALL select the newest visible records that fit both count and byte bounds, returned in chronological order. Explicit cursors SHALL retain forward paging semantics and expose continuation without gaps.

#### Scenario: Byte bound is reached before count bound
- **WHEN** the requested tail includes more bytes than a page permits
- **THEN** the page includes the newest visible entry and its cursor identifies the returned suffix

### Requirement: Unsuccessful partial assistant output survives reload

Visible assistant output from an unsuccessful invocation SHALL persist as incomplete-visible history with stable identity when canonical storage is writable. It SHALL remain excluded from normal model context and SHALL NOT authorize an incomplete tool batch.

#### Scenario: Stream fails after text arrives
- **WHEN** an invocation fails, times out or is canceled after visible text
- **THEN** reloading the owner retains the partial text as incomplete-visible and no uncompleted tool batch executes

### Requirement: Visible Pi transcript index excludes empty-body messages and versions visibility

Visible Pi transcript indexing SHALL exclude empty-body `message` entries (except user messages carrying attached resources) and empty-body `thought` entries while retaining them in canonical JSONL for model context replay and usage accounting. Index rows SHALL carry a visibility schema version so pre-upgrade indexes with outdated visibility flags rebuild atomically on read.

#### Scenario: Legacy index predates empty-message visibility filtering

- **GIVEN** an existing Pi owner has a valid canonical JSONL containing a tool-call-only assistant message with empty text and an older unversioned index marking that entry visible
- **WHEN** a visible transcript page is read
- **THEN** the store detects the stale index version, atomically rebuilds the index from canonical JSONL, and omits the empty assistant message from the returned visible page without modifying the canonical log.
