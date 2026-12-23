# Spec Delta

## MODIFIED Requirements

### Requirement: Selected tail page remains bounded during delta application

The shared coordinator and receiver SHALL keep a stable tail page bounded by its declared limit. Appending visible items SHALL NOT move startCursor backward. Only items exceeding the declared limit SHALL be evicted from the head, advancing startCursor by the number evicted. A historical page SHALL receive only metadata for off-page tail changes.

#### Scenario: Full tail page receives a new item

- **GIVEN** a selected tail page contains its limit of 80 items
- **WHEN** one new item is appended and totalItemCount advances by one
- **THEN** the selected page contains exactly 80 items
- **AND** startCursor advances by one without changing pageKey.

#### Scenario: Delete requires an unloaded replacement

- **WHEN** a deletion would require an item outside the loaded page to preserve a complete selected window
- **THEN** the receiver requests rebase
- **AND** it does not commit a guessed or incomplete page.

#### Scenario: The byte budget shortens the tail

- **GIVEN** a tail with limit 80 contains items 70 through 99 out of 100 because of the read byte budget
- **WHEN** one item is appended
- **THEN** the tail SHALL start at 70 with 31 items and a total of 101
- **AND** successive history requests SHALL reach all preceding items without skipping a range, including after the tail fills and advances.

### Requirement: Pi uses the shared Workspace publication plane

Pi Conversations and Pi Skill Runs SHALL project source-neutral owner navigation, transcript pages/mutations, controls, composer/resources, permission, details, count and usage through the same publication and region components. Selected owner transitions SHALL publish empty/loading before indexed reads. Transcript-only updates SHALL preserve all non-transcript managed region DOM identities. UI DTOs SHALL contain no Pi SDK or ACP transport types.

#### Scenario: Pi text streams while Details is open

- **WHEN** text grows on the selected Pi owner
- **THEN** only transcript content changes and toolbar, banner, plan, hint, reply and all drawers retain DOM identity.

#### Scenario: Streaming and committed messages share an identity

- **GIVEN** a Pi message is visible during live streaming
- **WHEN** the tail is read again before the message finishes
- **THEN** the snapshot SHALL contain the partial message exactly once and subsequent text SHALL append to that same item
- **AND** completion or visible interruption SHALL update its status without inserting a second message.

#### Scenario: Changing display mode preserves consistent counts

- **WHEN** the user selects a Pi execution display mode
- **THEN** pages, counts of visible transcript items and incremental updates SHALL agree for that mode
- **AND** live SHALL show partial text, boundary SHALL wait for committed items, and silent SHALL show user messages, assistant replies without tool calls and failure states while hiding process details.

#### Scenario: Visible facts survive a new page read

- **WHEN** a thought, tool result, interaction answer, compaction or failed turn becomes visible
- **THEN** the selected transcript SHALL reflect it without a tab switch
- **AND** reading the page again SHALL preserve its identity and order.

#### Scenario: An event overtakes a Pi rebase

- **WHEN** a newer Pi event arrives during a rebase read
- **THEN** an older snapshot SHALL NOT supersede that event
- **AND** the host SHALL retry a pending rebase if needed, ignore stale responses after success and accept subsequent mutations.

### Requirement: Source navigation remains current independently of active content

A visible Workspace SHALL initialize and update lightweight navigation for every source. Inactive source navigation SHALL update counts, attention and creation choices without reading transcript or owner regions. Closing the Workspace SHALL stop that work. Late deliveries from replaced documents SHALL not replace current navigation.

#### Scenario: A background source needs approval

- **WHEN** an inactive source publishes a navigation change with an actionable owner
- **THEN** its attention updates without selecting that owner or materializing its transcript

#### Scenario: Returning to the same owner after background activity

- **GIVEN** the active tab changed while a transcript read was outstanding
- **WHEN** the user returns to the same document and owner
- **THEN** the Workspace SHALL refresh the transcript and owner regions without clearing the reading position for a loading state
- **AND** a read from before departure SHALL NOT replace the refreshed page
- **AND** a different owner or new document SHALL still receive its own initial loading or empty state before the page read.
