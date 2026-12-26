# Spec Delta

## ADDED Requirements

### Requirement: Workflow activates the prepared main Skill before dispatch
A Pi Skill Run SHALL activate the Workflow-selected `skill_id` through the same owner activation contract before its first model request. Auxiliary activations SHALL remain subordinate to the prepared main contract and the original capability envelope.

#### Scenario: Workflow starts a tag-regulator step
- **WHEN** literature-analysis schedules tag-regulator with workspace reuse
- **THEN** the first model request includes the prepared tag-regulator instructions, inputs, parameters, file bindings and output contract without a preliminary model selection or fabricated tool call
- **AND** any declared Python environment is prepared before dispatch and no previous step's activation transfers

#### Scenario: Auxiliary instructions conflict
- **WHEN** an auxiliary Skill requests another output schema, result owner, tool grant or writeback target
- **THEN** the main run retains its frozen instructions and run directives, submission validation, single sealed outcome, policy and Workflow writeback ownership
- **AND** the auxiliary activation does not spawn an independent Workflow

### Requirement: Native preparation is independent of ACP materialization
New Pi runs SHALL consume the selected registry package and its managed inventory directly while preserving shared v1 preparation and finalization. They SHALL NOT require ACP shared catalog generation, workspace wrappers, proxies or per-task copies of the package tree.

#### Scenario: ACP catalog cannot be built
- **WHEN** the registered package and normal Pi prerequisites are available but the ACP shared catalog is unavailable
- **THEN** Pi can prepare and execute with the original package layout and no ACP materialization
- **AND** ACP keeps its own materialization and legacy behavior, and external SkillRunner remains unchanged

#### Scenario: Legacy owner recovery
- **WHEN** a pre-change Pi run has prepared main inputs but no activation event
- **THEN** recovery uses its original prepared facts without silently rebinding the installed package or replaying execution
- **AND** failure to restore mandatory authoritative state triggers safe recovery rather than substituting another package
