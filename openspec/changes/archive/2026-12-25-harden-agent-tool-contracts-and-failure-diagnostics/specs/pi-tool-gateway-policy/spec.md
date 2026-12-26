## ADDED Requirements

### Requirement: Actionable tool contracts
All native, delegated and MCP tools SHALL constrain expressible input combinations, explain applicable preconditions and effects concisely, and identify failures using bounded safe reasons and corrective guidance where available. The adapter SHALL retain effect certainty separately.

#### Scenario: A malformed request never reaches execution
- **WHEN** a required field is absent
- **THEN** the caller receives the constraint and safe field location without argument values or raw exceptions

#### Scenario: A remote tool reports a failed mutation
- **WHEN** the adapter cannot establish whether an effect occurred
- **THEN** safe diagnostics remain available and the mutation is not automatically retried
