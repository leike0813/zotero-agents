## MODIFIED Requirements

### Requirement: ACP runner-owned files are namespaced per skill run

ACP SkillRunner-compatible runs SHALL allocate provider-internal runner-owned
file namespaces inside the run workspace.

#### Scenario: First skill run in a workspace

- **WHEN** an ACP skill run is prepared for skill `prepare-skill`
- **THEN** the runner result path SHALL end with
  `result/prepare-skill.1/result.json`
- **AND** the input manifest path SHALL end with
  `.audit/prepare-skill.1/input_manifest.json`
- **AND** the run-specific runtime audit directory SHALL end with
  `.acp/prepare-skill.1`
- **AND** the run audit metadata path SHALL end with
  `.acp/prepare-skill.1/run.json`.

#### Scenario: Reused workflow workspace isolates runner files

- **GIVEN** a workflow sequence reuses one ACP workspace
- **WHEN** downstream steps are prepared in that workspace
- **THEN** each step SHALL receive its own `resultJsonPath` and
  `inputManifestPath`
- **AND** each step SHALL receive its own `.acp/<skillId>.<n>` runtime audit
  directory
- **AND** the namespace allocation SHALL NOT require additional host/workflow
  request fields.

#### Scenario: Repeated skill id increments namespace index

- **GIVEN** one workspace has already allocated `core-skill.1`
- **WHEN** another run for `core-skill` is prepared in the same workspace
- **THEN** the second run SHALL allocate `core-skill.2`
- **AND** the second run SHALL write audit files under `.acp/core-skill.2`
  without overwriting `.acp/core-skill.1`.

#### Scenario: Shared preparation across providers

- **WHEN** Pi or ACP allocates a new step
- **THEN** the prepared snapshot and any input manifest SHALL use `.audit/<skillId>.<n>/` and only ACP SHALL create `.acp/`
- **AND** reuse SHALL respect namespaces in result and both audit roots, and preserve recorded historical paths
- **AND** workspace artifact discovery SHALL exclude both audit roots and legacy Pi logs.

### Requirement: ACP runner SHALL recover valid package result files

The ACP runner SHALL attempt package result-file fallback when assistant output is invalid before exhausting repair/failure handling.

#### Scenario: Default result file recovers output

- **WHEN** assistant output is invalid
- **AND** the run workspace contains a valid `${skill_id}.result.json` outside `result/`, `.audit/`, `.acp/` and `runtime-audit/`
- **THEN** ACP SHALL validate that file against the output schema and use it as the final result.

#### Scenario: Declared result file name is used

- **WHEN** `runner.entrypoint.result_json_filename` is declared
- **THEN** ACP SHALL use that filename instead of `${skill_id}.result.json` for fallback discovery.

#### Scenario: Invalid result file does not bypass repair

- **WHEN** a fallback result file is missing, invalid JSON, non-object, or schema invalid
- **THEN** ACP SHALL continue normal invalid-output repair or failure handling.
