## ADDED Requirements

### Requirement: Pi failure visibility accepts Zotero 7, 9 and 10 in normal mode

Localized Pi failure explanation, sanitization, physical-retry identity isolation, historical fallback and independent writeback presentation SHALL work on Zotero 7, Zotero 9 and Zotero 10 without Diagnostic Mode and without Node-only APIs. Acceptance SHALL cover Conversation, Skill Run, transcript and Dashboard with the same safe evidence and DOM-isolation behavior on each supported host major.

#### Scenario: Zotero 7 normal-mode failure

- **WHEN** a supported Zotero 7 host presents a classified provider failure in normal mode
- **THEN** the localized explanation, suggestion and separate technical details render without a Node runtime or Diagnostic Mode

#### Scenario: Zotero 9 and 10 normal-mode failure

- **WHEN** supported Zotero 9 or 10 hosts present that failure and related legacy and writeback cases
- **THEN** the visible explanation and isolation behavior match Zotero 7 without recreating unrelated regions

#### Scenario: Host check is unavailable

- **WHEN** a required Zotero host is unavailable for verification
- **THEN** the host item remains incomplete or blocked in the acceptance record
- **AND** Node-only or single-host evidence does not certify it
