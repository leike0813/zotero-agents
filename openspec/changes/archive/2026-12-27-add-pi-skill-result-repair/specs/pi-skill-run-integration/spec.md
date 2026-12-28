# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit result submission seals one provider outcome

Skill success SHALL require exactly one schema-valid `submit_skill_result` call in a batch containing no other tool. Invalid submissions SHALL return safe validation feedback and eligible failures SHALL enter bounded repair. End-of-text without submission SHALL not imply success. Durable provider outcome SHALL be single-assignment. Sealed success SHALL not be overwritten by cancellation. Workflow ApplyReceipt and terminal acknowledgement SHALL remain distinct idempotent durable facts.

#### Scenario: Cancellation races a sealed result

- **WHEN** cancellation arrives after result seal but before Workflow apply
- **THEN** the sealed successful provider outcome remains available for apply and acknowledgement

#### Scenario: Valid declared failure

- **WHEN** a valid submission carries a declared Skill error
- **THEN** the run retains the result and fails without repair or writeback

### Requirement: Explain missing submission

A completed turn without a sealed submission after repair is exhausted or unavailable SHALL report the known contract failure and distinguish related tool evidence from the agent's explanation. Terminal runs SHALL hide unattended restart controls.

#### Scenario: Delegation fails before the agent stops

- **WHEN** the agent ends without submitting after a failed batch and exhausts repair
- **THEN** the run fails without writeback and the owner can inspect the related failure evidence

#### Scenario: The agent recovers

- **WHEN** a valid output is sealed after a failed call
- **THEN** the earlier failure does not override successful settlement

## ADDED Requirements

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
