# Spec Delta

## ADDED Requirements

### Requirement: Skill commands use scoped approvals and declared runtimes

Only native PowerShell and Bash MAY use the Skill Run permission flow for ordinary host commands. Auto-approval SHALL NOT expand MCP or foreground control access. A shell call SHALL occupy its own batch. Five batches of the same non-retryable policy denial or invalid request for one tool without progress SHALL stop dispatch with that failure code, even across a restart.

#### Scenario: An ordinary native command needs approval

- **WHEN** a Skill requests an ordinary native command in its own batch
- **THEN** the Host SHALL apply the existing permission policy and honor enabled auto-approval for eligible commands

#### Scenario: An exclusive shell call is mixed with another call

- **WHEN** a batch contains a shell call and another call
- **THEN** the Host SHALL reject the batch before execution and identify the exclusive-call requirement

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
