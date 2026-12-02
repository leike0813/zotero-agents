# Workflow Input Planning Protocol Delta

## MODIFIED Requirements

### Requirement: Named source policies SHALL preserve task semantics

Literature selection SHALL emit at most one available source per paper with parent-over-direct precedence, Markdown preference, earliest-PDF basename match and earliest Markdown/PDF fallback. MinerU SHALL process only directly selected PDFs or all eligible PDFs of a selected parent. Metadata selection SHALL resolve regular parents and deduplicate parent refs. Note export SHALL expand generated notes of parents while retaining directly selected notes. Digest-image selection SHALL resolve one unique digest note. Bundle selection SHALL accept only ordered top-level regular refs. These transformations SHALL occur in input planning.

#### Scenario: A direct PDF has sibling PDFs

- **WHEN** MinerU receives only that direct PDF
- **THEN** it SHALL emit only that PDF as an input unit.

#### Scenario: Same paper has multiple Markdown sources

- **WHEN** the literature selector chooses among available attachments
- **THEN** creation time, PDF stem matching, filename and stable input ordering SHALL preserve the declared source preference.

#### Scenario: The preferred source file is missing

- **WHEN** a paper has a missing Markdown file and an available PDF
- **THEN** the selector SHALL choose the available PDF
- **AND** a paper without an available source SHALL emit no candidate.

## ADDED Requirements

### Requirement: Typed artifact rejections SHALL be isolated to the affected workflow input

Availability and confirmed planning SHALL exclude managed notes with typed artifact rejections from eligible note inputs and existing-artifact readiness. Planning SHALL continue evaluating the remaining candidates in order. Literature Analysis request preparation SHALL use canonical note detail as the evidence for an existing managed artifact.

#### Scenario: A failed migration leaves an invalid artifact among valid siblings

- **WHEN** a parent or direct note selection includes a legacy or damaged artifact whose canonical read is rejected
- **THEN** the rejected artifact SHALL be excluded from note export, digest-image targeting, and available-artifact readiness
- **AND** sibling candidates with eligible inputs SHALL remain available.

#### Scenario: An alternate payload read can decode a rejected artifact

- **WHEN** canonical detail rejects an artifact and an isolated payload read could still decode a value
- **THEN** Literature Analysis preparation SHALL exclude that artifact from its existing-artifact readiness decision.
