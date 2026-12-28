## MODIFIED Requirements

### Requirement: Skill continuation anchors selection without resetting execution
A new Skill Run turn SHALL revalidate the last actual configuration/model/reasoning against current applicable metadata unless the user explicitly changes it. It SHALL retain mode, lane, prepared skill, elapsed execution time, LoopGuard cycle history and pending/unknown-effect gates. Automatic compaction within a turn SHALL share its frozen selection and canonical invocation accounting.

#### Scenario: Default changes before interactive continuation
- **WHEN** an interactive run admitted through a default pauses and that default changes
- **THEN** continuation validates the original choice without resetting budgets or replaying tools

#### Scenario: Recovery reads an older guard record

- **WHEN** a Skill Run resumes from a record containing cycles and exhausted invocation and tool counters
- **THEN** continuation restores the cycles and ignores both counters
- **AND** pending approvals still require revalidation and unknown effects are not replayed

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

### Requirement: Workspace uses bounded shared source controls

Pi Skill Runs SHALL use the existing lane/source shell, canonical actions, Reply region, permission drawer, notifications and bounded transcript pagination. Interactive launch SHALL focus the originating or fallback window once and select the exact owner; Auto and later updates SHALL not steal focus. Attention SHALL include waiting_user, waiting_permission and actionable recovery_required. Only terminal owners SHALL archive, without Restore.

#### Scenario: A model streams while the Reply draft is unchanged

- **WHEN** transcript chunks arrive for the selected owner
- **THEN** Reply and all other unchanged chrome subtrees preserve their DOM identities

#### Scenario: Transcript refresh and owner switch

- **WHEN** the workspace updates a transcript or changes owner
- **THEN** Transcript-only updates SHALL preserve every non-transcript managed region DOM identity; owner switches SHALL first publish loading before page reads.
