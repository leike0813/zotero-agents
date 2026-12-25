## ADDED Requirements

### Requirement: Streaming transcript channels ignore leading whitespace-only chunks

When no streaming text segment is active on a transcript channel, both the shared ACP transcript mirror store (ACP Chat and ACP Skills) and Pi live transcript projection SHALL ignore leading whitespace-only text chunks instead of opening a blank item. Once non-whitespace text starts a streaming segment, subsequent whitespace chunks SHALL still append to that active segment.

#### Scenario: Leading whitespace-only chunks do not create blank assistant rows

- **WHEN** a whitespace-only assistant text chunk arrives before any active streaming assistant message (such as between a thought and a tool call)
- **THEN** the store ignores the leading whitespace chunk without creating a blank message item
- **AND** interior whitespace chunks arriving after non-whitespace text starts SHALL still append to the active message.

### Requirement: Pi live transcript excludes empty tool-call messages and orders thoughts before answers

Pi live transcript projection SHALL stream thinking deltas as a live `thought` item, exclude empty tool-call-only assistant messages from visible pages and incremental mutations, and order each non-empty `thought` before its corresponding tool results or final assistant answer in both live streaming and reloaded pages.

#### Scenario: Tool-call thinking steps omit empty assistant rows and keep thought-before-answer order

- **GIVEN** a Pi turn performs thinking with tool calls (without assistant body text) followed by thinking and a final assistant answer
- **WHEN** the turn streams live and is read again from canonical pages
- **THEN** no empty assistant message item SHALL appear before the thought or tool rows
- **AND** each non-empty thought item SHALL precede its corresponding tool results or final assistant answer in both live and reloaded views, including when a provider reports thinking only at message settlement.
