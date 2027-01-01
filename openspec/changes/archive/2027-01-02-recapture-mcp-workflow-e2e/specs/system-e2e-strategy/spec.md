# Spec Delta

## MODIFIED Requirements

### Requirement: Workflow source preparation SHALL preserve the original library

Both routes SHALL use fresh runner profiles and the same read-only snapshot of the closed dev library. Import metadata and available PDFs, including independent copies of linked files. Inventory and exclude missing PDFs. Existing derived notes and plugin state SHALL NOT initialize capture. Synthetic inputs MAY support offline regression and diagnostics.

#### Scenario: Live library is initialized
- **WHEN** capture prepares its profile
- **THEN** all undeleted source literature metadata and available child PDFs are imported without modifying the original library or linked files
- **AND** old analysis notes and backend state are absent
- **AND** only real dev library samples qualify for golden evidence
- **AND** live foundation setup skips the synthetic seed and the initial regular parent set equals the imported set

#### Scenario: Live capture resumes
- **WHEN** an operator continues from a stopped library
- **THEN** the regular parent keys SHALL match the last private checkpoint before dispatch
- **AND** a missing inventory or a changed parent set prevents continuation

#### Scenario: Live backend identity is selected
- **WHEN** ACP workflows are prepared
- **THEN** OpenCode v2 confirms the exact raw model minimax-cn-coding-plan/DeepSeek-Flash before a prompt
- **AND** MinerU authentication is read from MINERU_TOKEN without publishing it

#### Scenario: Regression evidence is collected
- **WHEN** WF-01 is accepted
- **THEN** Linux Zotero 10 has separate OpenCode and built-in Pi live evidence and Linux Zotero 7, 9, and 10 each have offline evidence from fresh profiles
- **AND** independently authorized WF CI gates follow test-suite-gating-strategy without authorizing publication

#### Scenario: Built-in Pi executes a managed workflow
- **WHEN** the isolated Pi route selects minimax-cn and DeepSeek-Flash
- **THEN** the Skill Run uses the test credential and the in-process workflow tools and restores the prior configuration on exit

## ADDED Requirements

### Requirement: Managed workflow delivery evidence
WF-01 SHALL exercise actual Host delivery on each agent route. Only complete reviewed live coverage on both routes may replace the structural golden contract.

#### Scenario: Live evidence spans multiple checkpoints
- **WHEN** reviewing a workflow from a stopped or branched capture
- **THEN** verify the same dev source snapshot, route, actual model for agent runs, isolated parent set, workflow prerequisites and checkpointed business outcome
- **AND** verify every managed submission against its execution reference, intermediate handoffs and final apply
- **AND** count each workflow once per route and require every non-debug workflow on each route before promotion
- **AND** preserve the original invocation verdict, exclude uncheckpointed attempts and retain the single-chain coverage check for finish

#### Scenario: Managed delivery is accepted
- **WHEN** an assigned step acquires input and submits business data and files
- **THEN** the Host accepts the assigned result and the workflow applies it once
- **AND** offline ACP replay uses the bound MCP connection

#### Scenario: Delivery is missing
- **WHEN** final text exists without an accepted submission
- **THEN** the step fails without golden admission or writeback
