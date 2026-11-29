# literature-workbench-workflows Specification

## Purpose

Specification for literature workbench workflow sequences, including digest analysis, tag regulation, and deep reading with per-step apply capabilities.
## Requirements
### Requirement: Literature digest automatic tag branch

`literature-analysis` SHALL support an optional ACP-only automatic tag-regulator branch.

#### Scenario: Automatic tag disabled

- **GIVEN** `auto_tag_regulator` is false
- **WHEN** literature-analysis builds its request
- **THEN** it emits a one-step `skillrunner.sequence.v1` request that runs the literature-analysis skill
- **AND** the digest step declares `apply_result` for `literature-analysis`.

#### Scenario: Automatic tag enabled

- **GIVEN** `auto_tag_regulator` is true
- **WHEN** literature-analysis builds its request
- **THEN** it emits a two-step sequence that runs literature-analysis and then tag-regulator in a reused workflow workspace
- **AND** both steps declare their own `apply_result` workflow.

#### Scenario: Tag branch failure does not prevent digest apply

- **GIVEN** the digest step succeeds and its step apply succeeds
- **WHEN** the tag-regulator step later fails
- **THEN** the digest notes and sidecar remain applied.

### Requirement: Literature deep reading cascaded apply

`literature-deep-reading` SHALL apply translator and deep-reading outputs at their owning sequence steps.

#### Scenario: Normal cascade applies translator before deep reading

- **GIVEN** no reusable translator alignment exists
- **WHEN** literature-deep-reading builds its sequence request
- **THEN** the translate step SHALL declare `apply_result` for literature-translator
- **AND** the deep_reading step SHALL declare `apply_result` for literature-deep-reading.

#### Scenario: Shortcut applies only deep reading

- **GIVEN** a reusable translator alignment exists
- **WHEN** literature-deep-reading builds its sequence request
- **THEN** the request SHALL contain only the deep_reading step
- **AND** that step SHALL declare `apply_result` for literature-deep-reading.

#### Scenario: Deep reading failure does not prevent translator apply

- **GIVEN** the translate step succeeds and its step apply succeeds
- **WHEN** the deep_reading step later fails
- **THEN** the translator Markdown and alignment JSON remain materialized.

#### Scenario: Cancelled translation skips artifact application

- **GIVEN** the translator result declares `status: "cancelled"`, including when source and target languages match
- **WHEN** the translator apply hook processes the result
- **THEN** it SHALL return `ok: true`, `applied: false`, and `skipped: true`
- **AND** it SHALL preserve the cancellation reason and skill diagnostics
- **AND** it SHALL perform no translation artifact reads or writes
- **AND** the cancellation SHALL produce no hook error log or error toast
- **AND** the downstream deep-reading step SHALL continue using the source content.

### Requirement: Literature search ingest returns structured user-facing outcomes

`literature-search-ingest` SHALL return one final JSON object after ingest
completion or cancellation, after any native authorized acquisition and attachment handling. The completed branch SHALL summarize the executed
search and retain one structured outcome for every important displayed
candidate.

#### Scenario: Completed ingest output is auditable

- **WHEN** `literature-search-ingest` finishes processing the user's candidate decisions
- **THEN** the final JSON SHALL include `kind: "literature_search_ingest"` and `status: "completed"`
- **AND** it SHALL include `summary`, `outcomes`, and `searchLedgerPath`
- **AND** every approved candidate SHALL record `created`, `existing`, `failed`, or `not_attempted` as its ingest status
- **AND** PDF and metadata-curation status SHALL remain associated with the same candidate outcome.

#### Scenario: Search or ingest cannot continue

- **WHEN** the user cancels or rejects ingest, a required tool is unavailable, or execution cannot continue
- **THEN** the final JSON SHALL include `kind: "literature_search_ingest_canceled"` and `status: "canceled"`
- **AND** it SHALL include a structured reason and message instead of remaining pending
- **AND** when candidate processing has begun it SHALL retain summary, outcomes, and searchLedgerPath with confirmed partial results.

#### Scenario: Skill requests ingest-time landing URL attachment

- **WHEN** the skill writes a per-paper `literature.ingest` payload
- **THEN** each payload SHALL set `paper.attachLandingUrlOnMissingPdf: true`.

#### Scenario: Download completed but attachment did not
- **WHEN** the local PDF is ready but canonical attachment creation has not succeeded
- **THEN** the final outcome SHALL NOT report attached
- **AND** its ledger SHALL distinguish acquisition readiness from attachment failure or uncertainty.

### Requirement: Literature metadata curator SHALL update one parent item through preflight-aware metadata lookup

`literature-metadata-curator` SHALL run on exactly one selected parent item and SHALL update metadata through standard workflow `applyResult`.

#### Scenario: Local identifier lookup short-circuits provider dispatch

- **GIVEN** the selected parent item has a DOI, ISBN, or supported URL-derived identifier
- **AND** `skip_identifier_fast_path` is absent or `false`
- **AND** Zotero Translate Search returns a trustworthy metadata item for that identifier through the Host API metadata facade
- **WHEN** the workflow preflight runs under the precompiled package hook contract
- **THEN** preflight SHALL return `kind: "short-circuit-apply"`
- **AND** the short-circuit result JSON SHALL use `kind: "literature_metadata_curation"`
- **AND** provider dispatch SHALL NOT be required for that input unit.

#### Scenario: Explicit skip dispatches the metadata search skill

- **GIVEN** the selected parent item has a supported identifier
- **AND** `skip_identifier_fast_path` is `true`
- **WHEN** the workflow preflight runs
- **THEN** preflight SHALL NOT call the Host API or direct-runtime Zotero Translate Search
- **AND** `buildRequest` SHALL create one automatic `skillrunner.job.v1` request for `literature-metadata-search`
- **AND** the selected identifier SHALL remain in the request input as search context.

#### Scenario: Inconclusive local lookup falls back to SkillRunner

- **GIVEN** the selected parent item has no supported identifier, no translator, no returned item, or a mismatched candidate
- **WHEN** the workflow preflight runs
- **THEN** preflight SHALL return `kind: "continue"`
- **AND** `buildRequest` SHALL create one automatic `skillrunner.job.v1` request for `literature-metadata-search`
- **AND** the request input SHALL include the parent metadata snapshot, selected identifier when present, and preflight diagnostics.

#### Scenario: Apply uses the same result shape for local and fallback results

- **WHEN** `literature-metadata-curator` applies either a preflight result or a SkillRunner result
- **THEN** the apply hook SHALL consume canonical metadata from `metadata.itemType`, `metadata.fields`, and `metadata.creators`
- **AND** it SHALL only change between regular bibliographic item types
- **AND** it SHALL NOT mutate attachments, notes, annotations, tags, collections, or related items.

### Requirement: Literature metadata search skill SHALL reject container-title substitution

`literature-metadata-search` SHALL preserve the selected record's direct-work title unless evidence proves that a different title describes the same direct bibliographic work.

#### Scenario: Identifier-free chapter lookup finds a containing publication

- **GIVEN** the source record has no stable identifier and describes a chapter or contribution
- **WHEN** search finds only the containing book, proceedings volume, journal issue, or other container
- **THEN** the skill SHALL NOT emit that container title as `metadata.fields.title`
- **AND** it SHALL use the applicable container field only when supported by evidence.

#### Scenario: Identifier-free title or type correction has strong same-work evidence

- **GIVEN** the source record has no stable identifier
- **WHEN** the skill emits a changed title or `metadata.itemType`
- **THEN** the candidate SHALL be the same direct bibliographic work
- **AND** normalized title agreement, at least two independent corroborating signals, and authoritative landing-page evidence SHALL support the decision.

### Requirement: Literature metadata search skill SHALL be host-readonly

The `literature-metadata-search` skill SHALL search for bibliographic metadata without using Zotero Host Bridge write capabilities.

#### Scenario: Skill receives parent metadata only

- **WHEN** the fallback request is built
- **THEN** the skill input SHALL contain the selected parent metadata snapshot
- **AND** it SHALL NOT require source attachments.

#### Scenario: Skill output is canonical metadata JSON

- **WHEN** the fallback skill completes successfully
- **THEN** it SHALL output a JSON object with `kind: "literature_metadata_curation"`
- **AND** it SHALL include normalized metadata under `metadata.fields` and optionally `metadata.creators`.

### Requirement: Literature metadata search skill SHALL preserve authoritative Chinese creator names

For a direct bibliographic work originally published in Chinese, the skill SHALL
prefer the complete Chinese-character author list from an authoritative original
source over romanized or translated author names. This applies to articles,
conference contributions, books, theses, reports, preprints, and other supported
work types.

#### Scenario: Complete Chinese creator list is verified

- **GIVEN** the direct work's original publication language is Chinese
- **AND** an authoritative original source verifies the complete author list and order
- **WHEN** the skill emits `metadata.creators`
- **THEN** each personal author SHALL use the verified complete Chinese-character name in the single Zotero `name` field and preserve source order
- **AND** it SHALL NOT split a Chinese personal name into `firstName` and `lastName`
- **AND** it SHALL NOT substitute pinyin or translated names.

#### Scenario: Complete Chinese creator list cannot be verified

- **GIVEN** the direct work's original publication language is Chinese
- **AND** only romanized names or an incomplete Chinese author list can be verified
- **WHEN** the skill emits otherwise applicable metadata
- **THEN** it SHALL NOT infer or back-transliterate Chinese characters
- **AND** it SHALL emit an empty `metadata.creators` array so existing creators are preserved
- **AND** it SHALL include a warning with code `native_creator_names_unverified`.

#### Scenario: Chinese authors publish a non-Chinese-language work

- **GIVEN** the direct work's original publication language is not Chinese
- **WHEN** the skill evaluates creator names
- **THEN** author nationality, name, affiliation, or publication country alone SHALL NOT trigger Chinese-character replacement
- **AND** the skill SHALL preserve the officially published creator form.

### Requirement: Literature metadata search skill SHALL expose an automation-facing contract

The `literature-metadata-search` skill SHALL provide runner-readable schemas and instructions so it can be executed by workflows or injected agents without plugin-specific assumptions.

#### Scenario: Skill package declares runner and schema assets

- **WHEN** the skill package is inspected
- **THEN** it SHALL include `assets/input.schema.json`
- **AND** it SHALL include `assets/output.schema.json`
- **AND** it SHALL include `assets/runner.json`
- **AND** the runner metadata SHALL reference the input and output schema paths.

#### Scenario: Skill can run from generic source-record input

- **WHEN** an agent receives input matching `assets/input.schema.json`
- **THEN** it SHALL treat `input.parent` as the source bibliographic record
- **AND** it SHALL use optional `identifier` and `diagnostics` only as context
- **AND** it SHALL not require Zotero Host Bridge or workflow-local state.

#### Scenario: Low-confidence metadata is skipped

- **GIVEN** search returns no trustworthy candidate, multiple conflicting candidates, or only weak secondary evidence
- **WHEN** the skill completes
- **THEN** it SHALL output canonical JSON with `status: "skipped"`
- **AND** it SHALL leave `metadata.fields` empty
- **AND** it SHALL explain the reason through structured warnings.

### Requirement: Literature metadata search skill SHALL be injectable into ACP Chat

ACP Chat SHALL materialize the `literature-metadata-search` skill alongside the existing injected built-in skills.

#### Scenario: ACP Chat materializes metadata search skill

- **WHEN** an ACP Chat session prepares injected skills
- **THEN** the injected skill id list SHALL include `literature-metadata-search`
- **AND** the skill SHALL be copied into each resolved ACP Chat skill root when present in the plugin skill registry.

### Requirement: Literature search ingest SHALL expose search breadth and candidate outcomes
The final result SHALL expose a structured search summary, one outcome ledger, and a run-scoped search-ledger artifact rather than parallel success, missing-PDF, and failure arrays.

#### Scenario: Search result exposes candidate tier and curation need
- **WHEN** the interactive workflow completes
- **THEN** each admitted candidate outcome exposes its discovery tier, source trace, decision, ingest status, item reference when available, and `needsCuration`

#### Scenario: Authorized acquisition contributes final evidence
- **WHEN** a candidate undergoes authorized acquisition
- **THEN** the outcome's PDF status SHALL reflect the final attachment evidence and the ledger SHALL preserve acquisition reasons and separate core and attachment receipts
- **AND** the compact output SHALL reference the ledger rather than duplicating detailed evidence.

### Requirement: Literature metadata curator SHALL protect authoritative original-script metadata
The curator SHALL treat translated and romanized titles and creators as matching evidence and SHALL NOT replace an existing authoritative original-script primary field unless a complete authoritative source in the same script supports the replacement.

#### Scenario: English translation does not replace Chinese title
- **WHEN** an exact identifier lookup returns only an English translated title for an item with an authoritative Chinese title
- **THEN** the curator preserves the Chinese title while allowing supported language-neutral fields to be filled

#### Scenario: Romanized creators do not replace native creators
- **WHEN** an identifier lookup returns an incomplete or romanized creator list for an item with authoritative native-script creators
- **THEN** the curator preserves the existing creators and emits a structured warning

### Requirement: Literature metadata curator SHALL preserve semantic field roles
The curator SHALL distinguish direct-work title, alternate title, journal title, book title, proceedings title, conference name, university, and institution before applying Zotero fields for the resolved item type.

#### Scenario: Container title cannot become work title
- **WHEN** a metadata source exposes only a journal, proceedings, or book container title
- **THEN** the curator does not write that value into the direct-work `title` field

### Requirement: Literature metadata curator SHALL close the curation-tag lifecycle
The curator SHALL remove `status:need-metadata-curation` after metadata is successfully applied or authoritatively verified as requiring no changes, and SHALL retain it for unresolved, conflicted, skipped, or failed results.

#### Scenario: Successful curation removes tag
- **WHEN** curation finishes as `applied` or `verified_no_change`
- **THEN** the workflow removes the status tag from the parent item

#### Scenario: Cleanup failure is partial
- **WHEN** metadata succeeds but tag removal fails
- **THEN** the workflow reports a cleanup warning without rolling back metadata and the tag remains available for retry

### Requirement: Workflow status transitions SHALL follow artifact ownership
Each participating builtin workflow MUST only remove the status that represents its own completed artifact, except MinerU which also establishes that PDF/fulltext input was available. Literature search ingest SHALL remove need-fulltext only when its result is corroborated by current usable PDF attachment facts.

#### Scenario: Curator completes without a metadata change
- **WHEN** Curator verifies the existing metadata and performs no field mutation
- **THEN** it SHALL remove `need-metadata-curation`

#### Scenario: Manual PDF attachment occurs outside MinerU
- **WHEN** a user manually attaches a PDF
- **THEN** the plugin SHALL NOT automatically remove `need-fulltext`

#### Scenario: Translation or Explainer completes
- **WHEN** Translation or Literature Explainer applies a result
- **THEN** no builtin workflow status transition SHALL occur

#### Scenario: Search ingest establishes usable full text
- **WHEN** search ingest confirms an existing usable PDF or a successful canonical PDF attachment and current Host facts corroborate availability
- **THEN** apply SHALL remove need-fulltext for that parent without altering unrelated statuses
- **AND** download-only, unknown, failed, or canceled acquisition without usable PDF evidence SHALL retain missing-fulltext status.

#### Scenario: Status projection fails after attachment success
- **WHEN** tag projection fails after a PDF was committed
- **THEN** apply SHALL report the projection failure while retaining the attachment and its receipt.


### Requirement: Literature search ingest SHALL serialize Zotero mutations through the main agent

Core literature-ingest and authorized attachment commands SHALL be executed only by the main agent, one approved metadata-qualified paper at a time. The main agent SHALL wait for the current mutation's terminal Host outcome, preserve its raw receipt, bind the outcome to the same paper payload, and only then start another paper mutation. Serial mutation applies even while subagent research continues.

#### Scenario: Workers cannot mutate Zotero

- **WHEN** a subagent performs metadata or PDF research
- **THEN** it SHALL NOT execute, queue, retry, or monitor a Zotero mutation
- **AND** it SHALL NOT own a Host receipt.

#### Scenario: Main agent executes one Host mutation at a time

- **GIVEN** one or more validated paper payloads are ready
- **WHEN** the main agent starts ingestion
- **THEN** it SHALL invoke at most one core-ingest or attachment mutation
- **AND** it SHALL wait for that mutation's terminal outcome before the next paper mutation.

#### Scenario: Receipt remains associated with the paper

- **WHEN** the main agent records a Host outcome
- **THEN** it SHALL associate the raw receipt and outcome with the same paper payload
- **AND** it SHALL NOT reuse the receipt for another candidate.

#### Scenario: Workers research while main Agent acquires
- **WHEN** subagent research continues during native authorized acquisition
- **THEN** the main Agent SHALL retain ownership of acquisition actions and attachment receipts
- **AND** workers SHALL NOT consume its acquisition grant or task resources.

### Requirement: Literature search ingest SHALL enforce canonical Zotero metadata names before submission and ingestion

Every direct ingest payload SHALL use item-type-compatible canonical Zotero metadata names including `abstractNote`. Titles, creators, identifiers, landing/PDF URLs, and attachment decisions SHALL remain in their designated Host structures. The main agent SHALL repair only unambiguous evidence-backed mapping errors before mutation.

#### Scenario: Canonical abstract field is accepted

- **WHEN** a payload supplies a supported abstract as `abstractNote`
- **THEN** the main agent SHALL preserve it under that canonical field.

#### Scenario: Noncanonical abstract alias is rejected

- **WHEN** a payload contains `abstract`
- **THEN** the main agent SHALL reject or repair the payload before mutation
- **AND** it SHALL NOT defer the invalid field to Host Bridge.

#### Scenario: Dedicated values remain in designated structures

- **WHEN** a payload contains title, identifiers, creators, or PDF information
- **THEN** the main agent SHALL verify that each value is placed in its designated Host structure
- **AND** it SHALL NOT accept a conflicting generic-field placement.

#### Scenario: Canonical names remain item-type appropriate

- **WHEN** the main agent accepts a canonical Zotero metadata field
- **THEN** the field SHALL be semantically compatible with the selected `itemType`.

### Requirement: Literature metadata search SHALL retain the canonical abstract field contract independently

`literature-metadata-search` SHALL validate its own canonical metadata output independently of the `literature-search-ingest` assignment runtime. Its metadata field contract SHALL accept `abstractNote` and reject `abstract`.

#### Scenario: Metadata search emits a canonical abstract

- **WHEN** `literature-metadata-search` returns trustworthy abstract metadata
- **THEN** it SHALL place the value in `metadata.fields.abstractNote`
- **AND** its output validation SHALL accept the canonical field.

#### Scenario: Metadata search rejects the noncanonical alias

- **WHEN** `literature-metadata-search` output contains `metadata.fields.abstract`
- **THEN** its output validation SHALL reject that payload
- **AND** no ingest-assignment runtime dependency SHALL be required to enforce the rejection.

### Requirement: Literature analysis SHALL route by generated-note readiness

The workflow SHALL derive one internal mode from the selected parent's canonical managed artifacts without exposing `score_only` as a workflow parameter. Readiness SHALL use the shared semantic classifier and Broker detail contract; heading text, legacy wrapper aliases, or guessed content SHALL not establish artifact presence.

#### Scenario: Complete recognized analysis triplet needs only a score
- **GIVEN** digest, References, and Citation artifacts are recognized as valid by the shared classifier
- **AND** no valid literature-score payload is present
- **WHEN** literature-analysis builds its request
- **THEN** it SHALL run the Skill with `score_only: true`
- **AND** it SHALL omit tag-regulator.

#### Scenario: Any analysis artifact is absent
- **GIVEN** at least one of digest, References, or Citation is absent, invalid, or stale for the requested mode
- **WHEN** literature-analysis builds its request
- **THEN** it SHALL run with `score_only: false`
- **AND** it MAY include tag-regulator according to the public option.

#### Scenario: Generated-note headings have no canonical artifact evidence
- **GIVEN** notes contain generated headings but no valid canonical payload or recognized managed detail
- **WHEN** literature-analysis builds its request
- **THEN** those notes SHALL be treated as absent
- **AND** the workflow SHALL not read a legacy wrapper as a fallback.

#### Scenario: Generated-note headings have no artifact evidence
- **GIVEN** notes contain generated-artifact headings but no valid canonical payload or managed detail
- **WHEN** literature-analysis builds its request
- **THEN** those notes SHALL be treated as absent
- **AND** it SHALL run with `score_only: false`.

#### Scenario: All four artifacts are available
- **GIVEN** the recognized analysis triplet and a valid literature-score payload are present
- **WHEN** workflow availability or request construction is evaluated
- **THEN** the parent item SHALL be rejected as an input.

#### Scenario: Marked score note has an invalid payload
- **GIVEN** the recognized analysis triplet is present and the score note is damaged or undecodable
- **WHEN** readiness is evaluated
- **THEN** the score SHALL be treated as unavailable
- **AND** the workflow SHALL remain available in score-only mode.

### Requirement: Literature analysis apply SHALL honor the submitted mode

Literature analysis apply SHALL use the mode captured by the submitted request and SHALL route every artifact write through the canonical managed-note owner. A full result SHALL use one trusted parent-set write for References and Citation, preserving explicit source identities and deriving the resulting basis at commit.

#### Scenario: Score-only result is applied
- **WHEN** a score-only request succeeds
- **THEN** apply SHALL read only the score artifact path
- **AND** it SHALL create or update only the literature-score managed note
- **AND** it SHALL ignore digest, References, and Citation paths.

#### Scenario: Full result is applied
- **WHEN** a full request succeeds
- **THEN** apply SHALL validate and write digest, References, Citation, and score artifacts through their canonical operations
- **AND** References/Citation SHALL be committed in one parent-set Zotero transaction with one identity and one durable receipt.

#### Scenario: Legacy result has no score path
- **WHEN** a new workflow apply receives a result without `literature_score_path`
- **THEN** apply SHALL reject the result and require a new run
- **AND** it SHALL not synthesize a score from headings or legacy aliases.

### Requirement: Literature analysis SHALL project a supported parent identifier

The workflow SHALL derive the optional literature-analysis Skill identifier
from the selected parent item without exposing it as a workflow parameter.

#### Scenario: Parent has a DOI or arXiv identifier

- **GIVEN** the selected parent item has a DOI or an arXiv identifier in a
  supported Zotero metadata location
- **WHEN** literature-analysis builds either a full or score-only request
- **THEN** it SHALL pass the normalized value as `parameter.identifier` to the
  literature-analysis Skill step.

#### Scenario: Parent has no supported identifier

- **GIVEN** the selected parent item has no DOI or arXiv identifier
- **WHEN** literature-analysis builds its request
- **THEN** it SHALL omit `parameter.identifier`
- **AND** it SHALL NOT pass an ISBN or PMID as the Skill identifier.

### Requirement: Literature Workbench workflows SHALL use only v12 owner modules

Literature Workbench, MinerU, Synthesis-layer, and workflow-debug consumers SHALL use the named v12 library, metadata, mutation, managed-note, image, attachment, bibliography, research-bundle, status-tag, file, archive, resource, UI, logging, and grouped Synthesis members. They MUST NOT access raw items, handlers, globals, filesystem adapters, warning bags, package-local reference aliases, or flat Synthesis shapes.

#### Scenario: Tag auditor scans a library
- **WHEN** tag auditing runs under v12
- **THEN** it combines `library.traverseItems` with `synthesis.tags.withAuditRun`
- **AND** it promotes only completed traversal evidence.

#### Scenario: Tag regulator clears an audit row
- **WHEN** a tag regulation mutation returns a confirmed receipt
- **THEN** the workflow calls `synthesis.tags.acknowledgeRegulation` with that receipt
- **AND** it does not invoke a flat handler-shaped clear method.

#### Scenario: Research bundle imports papers
- **WHEN** a Workbench workflow applies a portable Research Bundle
- **THEN** it delegates the graph to `researchBundles.importPapers`
- **AND** it does not sequence raw parent, attachment, relation, and note handlers.

#### Scenario: Literature analysis writes a managed artifact
- **WHEN** a Workbench step applies digest, References, Citation, score, custom, or conversation content
- **THEN** it calls the corresponding semantic owner operation
- **AND** it does not keep a package-local list/create/update/duplicate-cleanup orchestration or reference alias normalizer.

### Requirement: Workflow partial outcomes SHALL consume structured evidence

Built-in workflows SHALL map committed/unchanged results and
failed/canceled/unknown/repair-required attempts to their own user-facing or
product partial outcomes. They MUST NOT infer success from missing exceptions
or open warning arrays.

#### Scenario: Status transition fails after primary artifact succeeds

- **WHEN** a workflow has a valid primary artifact and status-tag transition
  returns a failed attempt
- **THEN** the workflow preserves the primary result and reports the structured
  partial diagnostic rather than silently succeeding

### Requirement: Managed artifact application SHALL use one trusted parent-set writer

Any trusted workflow result containing a References/Citation pair SHALL be validated, staged, and committed as one parent-set operation. The writer SHALL verify the parent, note revisions, source IDs, and computed References basis before the same Zotero transaction commits both artifacts. Public workflow APIs SHALL not expose a two-call composition that permits an observable half-pair.

#### Scenario: Citation write fails validation
- **WHEN** a full workflow result has an invalid Citation ID or basis
- **THEN** preflight SHALL fail before either References or Citation is written
- **AND** the result SHALL contain one structured failed attempt.

#### Scenario: Paired artifact commit succeeds
- **WHEN** both artifacts pass validation and the parent-set transaction commits
- **THEN** one durable receipt SHALL cover the pair
- **AND** downstream Synthesis SHALL observe the resulting basis as one coherent state.

### Requirement: Derived attachment lookup SHALL be unambiguous

Translation and deep-reading output lookup SHALL enumerate the parent's attachment pages, prefer exact target paths, then accept only one stored-filename match. Windows paths SHALL compare case-insensitively and POSIX paths case-sensitively. Missing-file candidates SHALL not be silently treated as absent. Ambiguous candidates or indistinguishable source names SHALL fail before writes.

#### Scenario: A stored filename match precedes an exact linked path
- **WHEN** enumeration returns a stored filename match before an exact target-path match
- **THEN** the exact path wins regardless of enumeration order

#### Scenario: Multiple stored results match
- **WHEN** no exact path matches and several stored attachments have the target filename
- **THEN** the workflow reports conflict before overwriting any output

### Requirement: Adjacent workbench results SHALL replace complete output sets

Translation and deep-reading SHALL retain adjacent output naming and overwrite on rerun without manual-edit protection. Complete output SHALL be staged before promotion and attachment mutation. Confirmed failure SHALL restore old adjacent files; uncertainty SHALL preserve recovery material. New attachments SHALL be stored and existing linked outputs SHALL retain their links.

#### Scenario: Alignment write or attachment update fails
- **WHEN** a translation cannot commit its Markdown and alignment output set
- **THEN** it does not report success with a mixed old/new result

### Requirement: Translation alignment SHALL be readable after file sync

Deep-reading SHALL prefer valid alignment beside the matched translation attachment and fall back to the established source-adjacent alignment location. Resolution SHALL retain the existing language and alignment-format validation.

#### Scenario: Translation was synced to another machine
- **WHEN** the translated attachment and its alignment are available but no source-adjacent alignment exists
- **THEN** deep-reading reads alignment from the translated attachment directory

### Requirement: Literature analysis SHALL render matching metadata from clean Skill content

Full literature analysis SHALL render a bare `literature_matching_metadata.v1` artifact from its persisted metadata using unmodified Skill content, including after a shared catalog rebuild. The artifact SHALL retain the required fields, string-array types, per-field cardinality limits and rejection of unknown fields. Its existing conversion to the closed Synthesis wire contract SHALL remain valid.

#### Scenario: Full output is rendered in a fresh catalog

- **GIVEN** valid persisted full-analysis state and a newly materialized catalog
- **WHEN** final output rendering runs
- **THEN** digest, References, Citation, matching metadata and score SHALL have readable artifact paths
- **AND** matching metadata SHALL be the bare artifact rather than a template-context wrapper.

#### Scenario: Another Skill changes catalog identity

- **GIVEN** valid literature-analysis Skill content
- **WHEN** an unrelated Skill change creates another shared catalog
- **THEN** the copied matching-metadata schema SHALL still accept the emitted bare artifact without a cache edit.

#### Scenario: Invalid metadata is presented for rendering

- **WHEN** matching metadata has a missing required field, a wrong field type, an oversized array, an unknown field or a context wrapper
- **THEN** artifact validation SHALL reject it.

#### Scenario: Rendered metadata reaches the sidecar

- **WHEN** valid full-analysis artifacts are applied through the existing workflow and Host facade
- **THEN** the existing conversion SHALL submit `synthesis.literature_matching_metadata.v1` to the real sidecar
- **AND** canonical References, Citation, score, managed-note writes and reopen idempotency SHALL retain their existing contracts.

### Requirement: Literature analysis can repair a blocked reference stage

The public `persist_references` command SHALL disclose the applicable repair submission through `quality_directives.repair_kind` when the reference stage has active hard blockers.

#### Scenario: A proposed split would isolate a continuation

- **WHEN** a split isolates a URL continuation or an unfinished author list from its source entry
- **THEN** the runtime SHALL identify the affected block and fragment before publishing the replacement reference workset.

#### Scenario: Original evidence supports a short or shared title

- **WHEN** a software title or an organization-authored work's title is supported by the source
- **THEN** title validation SHALL accept it unless independent evidence establishes a hard blocker.

#### Scenario: A persisted hard blocker requires new boundaries

- **WHEN** a persisted reference hard blocker is attributable to an earlier split
- **THEN** the runtime SHALL offer split repair packages based on the persisted source and reference scope
- **AND** it SHALL validate the repair generation and payload before replacing the derived workset
- **AND** it SHALL expose the regenerated core batches while preserving the persisted classification, digest, and score.

### Requirement: Literature analysis preserves explicit Skill failures

The literature-analysis apply hook SHALL fail with the supplied Skill error code and message when both fields are nonempty. It SHALL resolve this outcome before reading artifacts or making Zotero changes.

#### Scenario: The Skill fails during reference review

- **WHEN** the Skill returns a reference-review business error and empty artifact paths
- **THEN** the failed apply result SHALL identify the supplied business error.

#### Scenario: A complete legacy result contains an advisory diagnostic

- **WHEN** a result supplies its required artifacts and carries a legacy advisory diagnostic
- **THEN** the workflow SHALL apply the artifacts and retain the diagnostic.
