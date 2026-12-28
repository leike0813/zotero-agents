## ADDED Requirements
### Requirement: Safe failure evidence
Failure observations SHALL retain allowlisted stage and cause evidence at first capture, reuse failure identity and exclude raw exceptions, payloads, headers, paths and secrets.

#### Scenario: Safe failure evidence
- **WHEN** an old failure lacks evidence
- **THEN** the UI marks missing evidence and does not infer a private cause
