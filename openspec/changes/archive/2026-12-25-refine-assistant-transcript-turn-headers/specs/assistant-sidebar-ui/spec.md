## ADDED Requirements

### Requirement: Transcript hides empty assistant/thought rows and deduplicates turn headers

The shared transcript renderer SHALL omit empty non-streaming assistant messages (without revision metadata) and empty non-streaming thoughts with zero virtual-scroll height. Within one assistant turn (since the last user or system message), continuation assistant messages after an earlier visible assistant message SHALL omit repeated `Assistant` role and timestamp headers while keeping revision badges and per-message copy buttons accessible.

#### Scenario: Hidden empty assistant and thought rows contribute zero virtual height

- **GIVEN** a virtualized transcript page includes an empty or whitespace-only non-streaming assistant message or thought row between visible items
- **WHEN** the transcript renders
- **THEN** those empty rows are omitted from the DOM
- **AND** they contribute zero virtual height without inserting inter-page spacers.

#### Scenario: Continuation assistant messages omit repeated role headers within one turn

- **GIVEN** a turn contains a user message followed by an assistant message, intervening thought or tool rows, and one or more subsequent assistant messages
- **WHEN** rendered in `plain` or `bubble` mode
- **THEN** the first visible assistant message displays its role and timestamp header
- **AND** subsequent assistant messages in the same turn omit the repeated role and timestamp header while keeping their copy button (and revision badge when present) accessible
- **AND** the first assistant message after a new user message displays its role header again.
