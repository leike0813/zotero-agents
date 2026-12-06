# Spec Delta: synthesis-tab-ui

## MODIFIED Requirements

### Requirement: Synthesis topic summaries expose card metrics

Topic artifact rows SHALL include metrics required by the Home and Topics card and list views, presented in low-noise cards and anti-squeeze rows that preserve clear hierarchy on narrow viewports without truncating action buttons or wrapping status badges.

#### Scenario: Snapshot normalizes a topic row

- **WHEN** a topic row contains paper count, summary, source-material status, source-material percent, and update time
- **THEN** the normalized snapshot SHALL preserve those fields
- **AND** topic artifact rows SHALL NOT expose `coverage` or `completion` for source readiness
- **AND** filtered topic rows SHALL remain sorted according to the selected topic sort.

#### Scenario: Topic rows expose discovery candidates

- **WHEN** a topic row has discovery candidates
- **THEN** Home and Topics views SHALL expose `discovery_status` and `candidate_count`
- **AND** the topic update action SHALL remain enabled when candidates are present unless the topic update intent is blocked by an active queued or running update.

#### Scenario: Topic update action label is stable

- **WHEN** a topic row or Topic Detail toolbar exposes an update topic action
- **THEN** the user-facing button label SHALL be `Update`
- **AND** the label SHALL NOT vary between `Update`, `Complete`, and `Repair/Rebuild` based on freshness, source materials, or discovery state.

#### Scenario: Narrow viewport renders Topics grid and list rows

- **WHEN** the Workbench viewport narrows while viewing Home Focused Topics or Topics Grid/List views
- **THEN** topic titles and summaries SHALL clamp or truncate cleanly with accessible full text
- **AND** freshness badges, source-material progress indicators, candidate badges, paper counts, and `Update` / lifecycle action buttons SHALL remain aligned and non-wrapping without overlapping adjacent fields.
