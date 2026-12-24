## ADDED Requirements
### Requirement: Host clock for Pi streams
The production plugin scope SHALL provide a window-independent monotonic clock for Pi response streams and tool timing.

#### Scenario: Host clock for Pi streams
- **WHEN** a stream is created before any UI window is available
- **THEN** stream creation and terminal timing succeed on supported Zotero hosts
