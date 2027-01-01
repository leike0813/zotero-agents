## ADDED Requirements

### Requirement: Portable copies of fixed local manifests
Managed research export and manuscript framing SHALL retain the local absolute-path manifest and deliver an independent workspace-relative JSON copy at the same declared archive entry. The Skill output schema SHALL designate the fixed manifest path. The business result SHALL use relative paths.

#### Scenario: Pi copies a manifest
- **WHEN** a managed Pi result references the designated local manifest
- **THEN** validation projects only paths under the assigned workspace and verifies every referenced public file
- **AND** staging writes the validated JSON copy under the declared name within the ordinary bundle limits, leaving the original unchanged

#### Scenario: ACP submits a file-backed result
- **WHEN** the agent constructs the ZIP
- **THEN** it includes the relative manifest under the fixed name and the referenced files at the corresponding relative paths
- **AND** the Host rejects absolute paths in uploaded manifests without attempting local resolution

#### Scenario: Invalid source
- **WHEN** an entry escapes the workspace, is absent or references a private file
- **THEN** the result is rejected before sealing

### Requirement: Managed Pi step parameters
The Host SHALL make prepared business parameters available to Skill scripts in the assigned step's input manifest before execution.

#### Scenario: A managed step starts
- **WHEN** the Host binds the prepared Pi step to a workflow execution
- **THEN** the step's input_manifest.json contains only the prepared business input and parameters, including staged upload paths, translation handoffs and planned topic snapshots when present
- **AND** the step uses its own namespace even in a reused workspace

### Requirement: Scoped Python gate access
Only the managed primary collection, topic preparation, deep reading and research export gates SHALL receive ephemeral local REST access for an approved direct Python invocation. The runtime SHALL verify the package identity and allow only the reads required by that gate and the filtered paper export where required.

#### Scenario: Deep reading loads Host evidence
- **WHEN** the verified primary Skill runs bootstrap or submits a context request
- **THEN** both actions can read the reference index, manifest and filtered exports
- **AND** only bootstrap can find topics by paper and only context submission can resolve digests, read topic context, query concepts and load the citation slice and layout

#### Scenario: A gate accesses the Host
- **WHEN** the approved gate runs with its task credential
- **THEN** the server verifies loopback, task, exact capability and ownership of downloaded files and recovered export operations
- **AND** it rejects writes, MCP, other routes and expired or revoked credentials

#### Scenario: A normal command runs
- **WHEN** an ordinary shell, another Skill or a delegated agent executes
- **THEN** it receives no gate credential or master token
