## ADDED Requirements

### Requirement: Item tag updates SHALL reserve only the builtin status tags

`item.updateTags` SHALL reject add or remove requests that name one of the five builtin status tags. Any other tag, including one that starts with `status:`, SHALL remain a valid add or remove target.

#### Scenario: Custom status tag is added and removed

- **GIVEN** a literature item has no custom status tag
- **WHEN** `item.updateTags` adds `status:0-inbox` and later removes it
- **THEN** both mutations SHALL commit
- **AND** the item SHALL reflect the requested tag state.

#### Scenario: Builtin status tag is rejected

- **WHEN** `item.updateTags` adds or removes `status:need-fulltext`
- **THEN** the mutation SHALL fail with `invalid_request`
- **AND** the item SHALL keep its existing tags.
