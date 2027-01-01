## ADDED Requirements

### Requirement: Managed topic delivery uses portable manifests
The shared completed gate SHALL expose a managed business result for ACP and Pi alongside the local output. Local handoff paths, commands and manifests retain their absolute path contract.

#### Scenario: A managed stage completes
- **WHEN** a creation or update stage produces a handoff or final topic
- **THEN** the managed result and its distinct manifest SHALL reference existing files relative to the locked workspace
- **AND** the managed final candidate SHALL reference the managed manifest and preserve topic data and update hashes
- **AND** repeated reads SHALL leave the local result and manifests intact

#### Scenario: Invalid source or conflicting destination
- **WHEN** a source file is missing, outside the workspace or a managed destination contains conflicting data
- **THEN** the gate SHALL reject delivery without overwriting existing data
