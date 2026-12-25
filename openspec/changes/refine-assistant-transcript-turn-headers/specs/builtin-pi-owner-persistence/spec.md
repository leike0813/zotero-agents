## ADDED Requirements

### Requirement: Visible Pi transcript index excludes empty-body messages and versions visibility

Visible Pi transcript indexing SHALL exclude empty-body `message` entries (except user messages carrying attached resources) and empty-body `thought` entries while retaining them in canonical JSONL for model context replay and usage accounting. Index rows SHALL carry a visibility schema version so pre-upgrade indexes with outdated visibility flags rebuild atomically on read.

#### Scenario: Legacy index predates empty-message visibility filtering

- **GIVEN** an existing Pi owner has a valid canonical JSONL containing a tool-call-only assistant message with empty text and an older unversioned index marking that entry visible
- **WHEN** a visible transcript page is read
- **THEN** the store detects the stale index version, atomically rebuilds the index from canonical JSONL, and omits the empty assistant message from the returned visible page without modifying the canonical log.
