# managed-literature-artifacts Specification

## Purpose

Define one Broker-owned semantic contract for managed notes, Source Reference artifacts, and Citation evidence so every writer, importer, exporter, and Synthesis consumer observes the same identity, basis, and failure rules.

## Requirements

### Requirement: Managed Note operations SHALL have one canonical semantic owner

The system SHALL expose exactly six semantic operations for managed note content: `managed_note.write_custom`, `managed_note.write_conversation`, `literature_artifact.upsert_digest`, `literature_artifact.upsert_references`, `literature_artifact.upsert_citation_analysis`, and `literature_artifact.upsert_score`. Each operation SHALL validate its declared managed type, return one confirmed operation result, and SHALL NOT expose a sequence of list/create/upsert/cleanup effects as the public result.

#### Scenario: A custom or conversation note is written
- **WHEN** a caller submits a portable parent reference, a title, and markdown to the matching managed-note operation
- **THEN** the system SHALL create or update exactly that managed type
- **AND** the result SHALL identify the normalized semantic note state and one operation outcome
- **AND** the caller SHALL not need to know the storage wrapper, HTML anchor, payload attachment, or derived image layout.

#### Scenario: A singleton literature artifact is upserted
- **WHEN** a caller upserts a digest, references, citation-analysis, or score artifact for a parent
- **THEN** zero matching managed notes SHALL create one note and one matching note SHALL update it
- **AND** more than one matching note SHALL return `ambiguous_state` with bounded candidate references
- **AND** the operation SHALL perform no write or duplicate cleanup for the ambiguous case.

#### Scenario: A managed note is addressed with the wrong type
- **WHEN** an update or upsert reference resolves to a note whose managed type differs from the operation
- **THEN** the operation SHALL fail with a stable type-conflict error
- **AND** it SHALL not change the note, move it, or silently convert it.

#### Scenario: An illustrated managed write exceeds the ordinary-note input limit
- **WHEN** a trusted parent-set write supplies managed content above 50,000 characters with matched image slots and bindings
- **THEN** validation SHALL use the managed content, payload, and envelope byte budget instead of the ordinary-note character limit
- **AND** the write SHALL commit when the final planned content stays within that budget.

#### Scenario: An illustrated managed write exceeds the managed budget
- **WHEN** the final planned content, payload, or envelope exceeds the managed-note budget
- **THEN** the write SHALL fail with `resource_limited` before native mutation
- **AND** the existing managed note SHALL remain unchanged.

### Requirement: Ordinary notes SHALL be protected from managed semantic writes

Managed operations SHALL reject ordinary notes, and ordinary `notes.updateContent` SHALL reject managed notes. Ordinary note creation SHALL reject reserved managed markers or anchors. Corrupt or ambiguous managed content SHALL fail closed instead of being treated as an ordinary note.

#### Scenario: An ordinary note is supplied to a managed operation
- **WHEN** a managed operation receives a reference to an ordinary note
- **THEN** it SHALL return a stable managed-type error
- **AND** it SHALL leave the ordinary note and its attachments unchanged.

#### Scenario: Ordinary content update targets a managed note
- **WHEN** ordinary `notes.updateContent` receives a managed-note reference
- **THEN** it SHALL return a stable managed-type error before changing content or attachments
- **AND** the caller SHALL use the matching managed semantic operation instead.

#### Scenario: An ordinary note attempts to use a reserved marker
- **WHEN** an ordinary note create request contains a reserved managed marker or anchor
- **THEN** validation SHALL fail before any note or attachment is created
- **AND** the error SHALL identify the required capability category without exposing native objects.

#### Scenario: Managed content is damaged or ambiguous
- **WHEN** the system finds conflicting markers, an unreadable required payload, or multiple singleton candidates
- **THEN** the result SHALL be a closed diagnostic such as `invalid_artifact` or `ambiguous_state`
- **AND** the content SHALL not be downgraded to ordinary-note behavior.

### Requirement: Managed detail SHALL return a bounded discriminated semantic result

Managed note detail reads SHALL return an ordinary/managed discriminated result. The managed branch SHALL include the complete normalized semantic payload, stable provenance and health facts, and serialized byte facts. The Broker domain result SHALL remain bounded by the existing 1 MiB response budget; a downstream ToolResult adapter MAY apply its separate 50 KiB gate. A result exceeding the applicable domain budget SHALL return typed `resource_limited` without truncation, pagination of the payload, implicit file creation, or raw ordinary HTML fallback.

#### Scenario: A managed note detail fits the response bound
- **WHEN** a caller requests a valid managed note detail and its normalized semantic payload is within the bound
- **THEN** the result SHALL identify its managed type and include the complete payload and declared byte facts
- **AND** no storage wrapper or native host object SHALL cross the boundary.

#### Scenario: A managed note detail fits the Broker budget but not a downstream ToolResult
- **WHEN** the complete normalized payload is greater than 50 KiB but does not exceed the 1 MiB Broker domain budget
- **THEN** the Broker read SHALL succeed with exact serialized byte facts
- **AND** the downstream ToolResult adapter SHALL return its typed resource-limited result without changing the Broker semantic result.

#### Scenario: A managed note detail exceeds the Broker budget
- **WHEN** the complete normalized payload exceeds the 1 MiB Broker domain budget
- **THEN** the read SHALL return `resource_limited`
- **AND** it SHALL not truncate, page, silently omit fields, or return the note as ordinary HTML.

### Requirement: Source Reference artifacts SHALL use one closed strict-JSON contract

Every Source Reference artifact SHALL be a versioned strict-JSON object with no aliases or unknown fields. Its closed semantic groups SHALL keep extraction `{ raw, confidence } | null` together; bibliographic `title`, `authors`, and integer-or-null `year` together; renderer metadata together; and matching DOI, URL, ISBN, ISSN, and citekey facts together. Citation mention evidence SHALL be preserved separately from the Source Reference facts, while display labels, `report_md`, and reference snapshots SHALL be derived projections rather than alternate source shapes.

#### Scenario: A complete Source Reference artifact is accepted
- **WHEN** a producer submits a versioned artifact containing the declared closed groups and required minimum facts
- **THEN** validation SHALL accept the artifact as strict JSON
- **AND** all citation mention evidence SHALL remain available to downstream projections.

#### Scenario: An alias or unknown field is submitted
- **WHEN** a payload uses a legacy alias, an open-ended extra field, a positional reference number, or a second spelling for an existing concept
- **THEN** validation SHALL reject it with a stable schema error
- **AND** the system SHALL not silently normalize it into the canonical contract.

#### Scenario: Extraction confidence is absent or forged
- **WHEN** a producer attempts to represent manual input as extraction confidence or supplies an invalid extraction group
- **THEN** validation SHALL reject the payload or represent the extraction group as null
- **AND** manual input SHALL not be promoted to extracted evidence.

### Requirement: Citation evidence SHALL preserve function category and contextual role separately

Citation evidence SHALL preserve citation mentions and their evidence. Its function value SHALL use the closed function classification category, while `role_in_context` SHALL remain a separate text value. Neither value SHALL be merged into Source Reference bibliographic facts or replaced by a display label.

#### Scenario: Citation evidence contains function and context
- **WHEN** a Citation artifact records a mention with a function category and contextual role
- **THEN** the function category SHALL remain machine-readable as its declared category
- **AND** `role_in_context` SHALL remain separate text
- **AND** both values SHALL survive canonical round-trip.

#### Scenario: Citation evidence has an unknown function category
- **WHEN** a Citation artifact supplies a function value outside the closed classification
- **THEN** validation SHALL reject that value
- **AND** it SHALL not coerce it into `role_in_context` or a display label.

### Requirement: Source Reference and Citation identity SHALL be opaque and basis-bound

Each Source Reference SHALL carry an opaque runtime or producer-issued `sourceReferenceId`. Citation records SHALL reference that ID only. Existing IDs SHALL be preserved by editing and canonical import when the same source row is intentionally retained; new extraction SHALL receive a new ID. IDs SHALL NOT be derived from position, `ref-N`, title, DOI, content hashes, or Synthesis IDs. Runtime SHALL compute `referencesBasis` from the complete canonical Source Reference artifact set, derive Citation staleness by comparing bases, and SHALL NOT accept caller-supplied basis or persist a stale flag as authority.

#### Scenario: A canonical reference is edited in place
- **WHEN** an authorized rewrite retains an existing source row
- **THEN** its opaque `sourceReferenceId` SHALL be preserved
- **AND** the runtime SHALL recompute the basis from the resulting complete set.

#### Scenario: A new reference is extracted
- **WHEN** an extraction introduces a source row with no existing identity
- **THEN** the runtime or trusted producer SHALL allocate a fresh opaque ID
- **AND** no content or location-derived ID SHALL be accepted.

#### Scenario: References change while Citation remains unchanged
- **WHEN** the current References basis differs from the basis recorded by a Citation artifact
- **THEN** the Citation SHALL be projected as stale for current Synthesis evidence
- **AND** the system SHALL not mutate the Citation merely because it is stale.

### Requirement: References and Citation writes SHALL preserve paired semantic behavior

References-only writes SHALL retain an existing Citation note while making it stale when the basis changes. Citation-only writes SHALL validate every referenced source ID against the current References set and compute the current basis in a private preflight. Trusted workflow, migration, and paired import paths MAY commit References and Citation together through one parent-set semantic operation; public callers SHALL not be required to compose two partial public tools.

#### Scenario: References-only write changes the basis
- **WHEN** a References artifact is successfully rewritten and an existing Citation artifact remains
- **THEN** the Citation note SHALL remain stored
- **AND** its current-evidence projection SHALL be marked stale until an exact matching rewrite or explicit deletion occurs.

#### Scenario: Citation references an unknown ID
- **WHEN** a Citation-only write names a sourceReferenceId absent from current References
- **THEN** preflight SHALL fail before mutation
- **AND** no Citation content or basis record SHALL be committed.

#### Scenario: Paired import writes both artifacts
- **WHEN** a trusted import or migration has validated a References/Citation pair
- **THEN** it SHALL verify IDs and basis and commit the pair in the same Zotero transaction with one operation identity and one durable receipt
- **AND** it SHALL not expose an intermediate partial success as the public result.

### Requirement: Synthesis SHALL consume the complete artifact and derive projections

The Synthesis Application SHALL receive complete canonical Source Reference artifacts and Citation evidence. It SHALL derive labels, report markdown, snapshots, matching views, and readiness projections from that input; runtime adapters SHALL not recreate aliases or apply a second semantic filter.

#### Scenario: Live and cold Synthesis reads consume an artifact
- **WHEN** a live workflow apply or a cold Host scan submits a Source Reference artifact
- **THEN** both paths SHALL use the same closed artifact shape and opaque identity
- **AND** the Synthesis Application SHALL be the sole semantic projection owner.

#### Scenario: A derived display field changes
- **WHEN** a label or report projection is recomputed from a valid artifact
- **THEN** the source artifact and its evidence SHALL remain unchanged
- **AND** no alternate persisted DTO SHALL become a second source of truth.

#### Scenario: Bundle transfer reads notes with complete canonical facts
- **WHEN** a research bundle materializes a paper with multiple notes and images
- **THEN** it SHALL stage notes and their images in note order
- **AND** the transfer SHALL preserve canonical payload, provenance, visible HTML, image data, and tags without requiring derived public detail Markdown.

#### Scenario: Public detail remains bounded during bundle transfer
- **WHEN** a managed note is transferred successfully but its enriched public detail would exceed 1 MiB
- **THEN** the private transfer SHALL still return its canonical facts
- **AND** public `getNoteDetail` SHALL retain its existing 1 MiB bound.

#### Scenario: Research bundle staging fails
- **WHEN** a note or image stage fails during strict research bundle materialization
- **THEN** no later sibling stage SHALL start
- **AND** cleanup SHALL run before the original error is returned
- **AND** a cleanup failure SHALL be recorded as a separate diagnostic without replacing that error.

#### Scenario: Partial research bundle staging fails locally
- **WHEN** record_partial materialization encounters an unreadable note or image
- **THEN** later siblings SHALL continue and successful resources SHALL remain available
- **AND** the failed unit SHALL be diagnosed with its source identity.

### Requirement: Stored Literature Score compatibility SHALL remain internal

Stored Literature Score reads SHALL accept the bare canonical artifact and the exact historical four-field storage envelope emitted by the former workflow, normalize both to the same canonical payload, and SHALL NOT widen the external producer or import contract.

#### Scenario: A historical Literature Score is read
- **WHEN** a managed Score note contains `{ version: 1, entry: <non-empty>, format: "json", literature_score: <valid literature_score.v1> }`
- **THEN** managed detail and derived readiness SHALL return the canonical inner Score artifact
- **AND** the read SHALL NOT rewrite the note or its attachment.

#### Scenario: A generic Score wrapper is submitted
- **WHEN** an external producer or importer submits `{ literature_score: <artifact> }` without the exact historical storage metadata
- **THEN** strict canonical validation SHALL reject it
- **AND** stored-read compatibility SHALL NOT become an alternate public score schema.

### Requirement: Literature Score versions SHALL retain their producer semantics

Score writes and reads SHALL accept strict native v1 and v2 artifacts. Version v1 SHALL retain its paper type; version v2 SHALL retain its literature classification. Unknown versions, cross-version fields, and invalid classifications SHALL fail canonical validation.

#### Scenario: A classified score is stored
- **WHEN** a valid v2 score is applied
- **THEN** its managed logical schema SHALL be `literature_score.v2`
- **AND** the readable body SHALL display the producer classification and the artifact's six dimensions
- **AND** existing v1 scores SHALL remain readable and importable without being rewritten or assigned a profile.

### Requirement: Managed singleton discovery SHALL be kind-scoped

Managed singleton discovery SHALL be scoped to the requested managed kind. Ordinary singleton writes SHALL fail closed on unknown, conflicting, or invalid same-kind content. Canonical dependency and evidence lookups SHALL consider only successfully validated artifacts and SHALL report a conflict when multiple valid singleton matches remain.

#### Scenario: An unrelated managed sibling is damaged
- **WHEN** a caller discovers References or Citation and another child note is explicitly marked as a different managed kind but has an invalid or unreadable payload
- **THEN** discovery SHALL ignore that sibling for the requested kind
- **AND** directly reading the damaged sibling SHALL still return its typed diagnostic.

#### Scenario: A verified replacement and an invalid predecessor remain visible
- **WHEN** lookup finds a verified canonical artifact alongside a same-kind predecessor with a typed artifact rejection
- **THEN** canonical dependency and evidence lookups SHALL return the valid artifact.

### Requirement: References and Citation writes SHALL preserve paired semantic behavior within managed-note limits

References-only writes SHALL retain an existing Citation note while making it stale when the basis changes. Citation-only writes SHALL validate every referenced source ID against the current References set and compute the current basis in a private preflight. Trusted workflow, migration, and paired import paths MAY commit References and Citation together through one parent-set semantic operation. Parent-set postcommit verification SHALL return canonical managed-note detail without optional public enrichment, so derived projections cannot turn a successful commit into a resource-limit failure.

An opted-in trusted Citation write MAY compact snippet text to fit the existing content, payload, and envelope limits. Compaction SHALL preserve every non-snippet value, array order, item count, and mention count, and SHALL fail before native mutation if the artifact cannot fit with empty snippets. Direct public Citation upsert SHALL remain strict and non-compacting.

#### Scenario: Commit fits but enriched response would not
- **WHEN** a parent-set Citation commit and canonical detail fit the managed-note limit but optional derived Markdown would exceed it
- **THEN** postcommit verification SHALL succeed with canonical detail
- **AND** public detail reads MAY still provide enrichment subject to their normal resource limit.

#### Scenario: Opted-in Citation requires tighter snippets
- **WHEN** a trusted Citation write opts into compaction and its managed-note envelope exceeds the limit
- **THEN** the owner SHALL reduce one uniform Unicode code-point snippet cap until the exact stored content fits
- **AND** it SHALL report truncated snippet count, final maximum characters, and original and final payload bytes.

#### Scenario: Citation cannot fit with empty snippets
- **WHEN** an opted-in Citation still exceeds a managed-note limit after every snippet is empty
- **THEN** preflight SHALL fail with typed `resource_limited`
- **AND** no native mutation SHALL occur.

#### Scenario: Direct Citation upsert is oversized
- **WHEN** a direct strict Citation upsert exceeds a managed-note limit
- **THEN** it SHALL fail without automatic compaction.

### Requirement: Managed replacement SHALL retain omitted auxiliary payloads

Trusted in-place managed parent-set updates SHALL retain valid auxiliary payloads that the request does not explicitly replace, including their readable anchors. Explicit replacement of an auxiliary type SHALL take precedence. Migration SHALL follow its declared conversion plan. Regeneration that creates a new note SHALL preserve the predecessor's attachments and auxiliary data with the predecessor.

#### Scenario: Digest update omits matching metadata
- **WHEN** a digest with matching metadata is updated without new matching metadata
- **THEN** the updated note SHALL retain the existing metadata value and a valid anchor
- **AND** subsequent bundle export SHALL include that metadata.

#### Scenario: Digest update supplies replacement metadata
- **WHEN** a digest update supplies a new value for an existing auxiliary payload type
- **THEN** exactly the new value SHALL be retained for that type.

#### Scenario: Regeneration replaces an invalid artifact with a new note

- **WHEN** a regenerated canonical note receives a new note key
- **THEN** the predecessor's attachments and auxiliary data SHALL remain associated with the predecessor.

### Requirement: Private transfer SHALL preserve intact auxiliary data with missing anchors

Private bundle transfer SHALL preserve unique, owned, semantically valid main and auxiliary payloads with absent or stale anchors, independently of HTML markers. It SHALL repair only the detached export copy and report recovery. Public semantic reads and writes SHALL retain validation of actual stored data. Invalid or ambiguous payloads SHALL never be selected as valid managed content.

#### Scenario: An intact auxiliary attachment has lost its anchor
- **WHEN** one valid owned main or auxiliary payload has an absent or stale anchor, including a note without a managed marker
- **THEN** export SHALL preserve its complete value and restore its association in the export copy
- **AND** import SHALL restore its readable association without export changing the source note.

#### Scenario: The auxiliary attachment is ambiguous or damaged
- **WHEN** an auxiliary payload has multiple candidates or malformed content during a partial export
- **THEN** transfer SHALL retain valid main data and readable body and images
- **AND** raw problem material SHALL be retained separately with a diagnostic instead of being selected as valid semantics.

### Requirement: Bundle export SHALL isolate local failures and preserve recovery material

Partial export SHALL isolate payload, image, note, attachment and paper failures, preserving healthy later units. Issues SHALL identify stage, source identities, payload type where known, error code and outcome. Recovery material and a report SHALL be covered by the bundle integrity inventory and excluded from normal managed import.

#### Scenario: A middle paper cannot be read
- **WHEN** a good, unreadable, good paper sequence is exported
- **THEN** both good papers SHALL retain their own metadata and content
- **AND** progress SHALL count every processed paper and the report SHALL identify the failed paper.

#### Scenario: A main payload is invalid
- **WHEN** main semantics cannot be validated
- **THEN** readable body and raw attachments SHALL enter recovery while sibling notes, images and paper attachments continue
- **AND** recovery SHALL not masquerade as a valid managed note during import.

#### Scenario: Export outcome reflects delivered material
- **WHEN** export finishes with only complete anchor recoveries
- **THEN** outcome SHALL be completed
- **AND** skipped or recovery-only material SHALL instead produce partial with issue count and report location.

#### Scenario: Every paper lacks basic data
- **WHEN** no requested paper can provide its basic metadata
- **THEN** export SHALL fail with its issue summary without creating an empty package or replacing the old target.

#### Scenario: Task-wide failure occurs
- **WHEN** cancellation, task timeout, host shutdown, destination write failure or global resource exhaustion occurs
- **THEN** export SHALL terminate, release its resources and preserve the old target.

#### Scenario: Strict caller does not opt into continuation
- **WHEN** failurePolicy is omitted or fail_fast
- **THEN** a local read failure SHALL retain the existing fail-fast behavior and cleanup contract.

### Requirement: Literature Analysis SHALL verify regeneration before retiring an invalid artifact

The Workflow-local Literature Analysis parent-set operation SHALL allow regeneration when a requested kind has a uniquely identifiable invalid artifact and lacks a valid singleton. The Broker SHALL revalidate the target and verify the new canonical artifact under the existing parent-set operation before moving the predecessor to Zotero Trash.

#### Scenario: A migration left an invalid References note

- **WHEN** Literature Analysis writes a valid replacement for the uniquely identified invalid note
- **THEN** it SHALL create and verify a new canonical note with a new key before moving the predecessor to Trash
- **AND** the predecessor SHALL remain recoverable with its attachments.

#### Scenario: Replacement admission is ambiguous or the target has changed

- **WHEN** more than one same-kind invalid target can be identified or a prepared target changes before commit
- **THEN** the operation SHALL report a conflict before mutation and preserve the original notes.

#### Scenario: The new artifact cannot be written or verified

- **WHEN** the replacement write or its canonical verification fails
- **THEN** the predecessor SHALL remain in its original state and compensation SHALL follow the parent-set authority.

#### Scenario: Retirement fails after canonical verification

- **WHEN** the replacement has passed verification and retiring the predecessor fails
- **THEN** the verified new artifact SHALL remain readable and the operation SHALL settle as `repair_required`.
