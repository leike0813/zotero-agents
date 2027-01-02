## ADDED Requirements

### Requirement: Library navigation respects window and tab ownership

Navigation SHALL select the active library view by its actual tab ID in the captured window and preserve existing cancellation and permission checks across asynchronous operations. A reader-only window SHALL report library navigation as unavailable.

#### Scenario: Library navigation respects window and tab ownership

- **WHEN** a navigation target closes or becomes unavailable
- **THEN** navigation SHALL stop without affecting another view or opening a new tab.
