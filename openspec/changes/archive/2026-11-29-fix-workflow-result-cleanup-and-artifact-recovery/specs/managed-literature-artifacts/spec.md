# Managed Literature Artifacts Delta

## MODIFIED Requirements

### Requirement: Managed singleton discovery SHALL be kind-scoped

Managed singleton discovery SHALL be scoped to the requested managed kind. Ordinary singleton writes SHALL fail closed on unknown, conflicting, or invalid same-kind content. Canonical dependency and evidence lookups SHALL consider only successfully validated artifacts and SHALL report a conflict when multiple valid singleton matches remain.

#### Scenario: An unrelated managed sibling is damaged

- **WHEN** a caller discovers References or Citation and another child note is explicitly marked as a different managed kind but has an invalid or unreadable payload
- **THEN** discovery SHALL ignore that sibling for the requested kind
- **AND** directly reading the damaged sibling SHALL still return its typed diagnostic.

#### Scenario: A verified replacement and an invalid predecessor remain visible

- **WHEN** lookup finds a verified canonical artifact alongside a same-kind predecessor with a typed artifact rejection
- **THEN** canonical dependency and evidence lookups SHALL return the valid artifact.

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

## ADDED Requirements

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
