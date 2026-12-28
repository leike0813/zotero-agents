# pi-native-skill-activation Specification

## Purpose

Give built-in Pi owners a stable catalog of project-managed Skills and durable access to explicitly activated packages without general filesystem discovery.

## Requirements

### Requirement: Minimal catalog with original descriptions
The catalog SHALL use the effective plugin registry and present only each candidate's callable ID and the complete top-level `SKILL.md` YAML `description` string in stable order. It SHALL NOT paraphrase, translate, truncate, derive or substitute text from runner metadata or a second description table.

#### Scenario: Competing sources and unrelated directories
- **WHEN** official and user entries share an ID and unrelated workspace, system and ACP proxy Skills exist
- **THEN** the user entry wins once, with its own description
- **AND** existing dev-local, debug visibility and reserved ID protections apply without adding a discovery root or importing wrappers

#### Scenario: Original long or multiline text
- **WHEN** a Skill has a long multilingual description with punctuation, quoted escapes or a folded or literal YAML scalar and a different runner description
- **THEN** reversible presentation escaping preserves the entire decoded scalar with YAML line break semantics
- **AND** no physical location, version, origin, digest, dependency list, schema, body or duplicate enum of names is included in the initial catalog

#### Scenario: Missing description and isolated failure
- **WHEN** valid entries include one without a description and an unrelated candidate fails validation between two valid candidates
- **THEN** the undescribed entry remains callable by ID alone, both valid neighbors survive and the invalid entry is diagnosed separately

### Requirement: Activation by exact owner and Skill ID
Both Pi entry points SHALL expose `skill` accepting a registered ID as `name`. Activation SHALL bind the exact owner, effective package identity, instruction snapshot, resource inventory and any required runtime preparation before granting access. A catalog entry alone SHALL confer no package access.

#### Scenario: Conversation requests a Skill
- **WHEN** a Conversation calls `skill` for an available ID
- **THEN** the next model invocation receives its full instructions and the activation receipt identifies the virtual root
- **AND** no second read, Workflow job, result submission capability or additional host authority is needed or created

#### Scenario: Concurrent duplicate and dependent calls
- **WHEN** repeated or concurrent requests target the same package and a read depends on an activation still pending at batch admission
- **THEN** one activation is committed and the premature read fails with actionable guidance to await activation
- **AND** independent eligible calls proceed and a later authorized read succeeds

#### Scenario: Invalid or interrupted activation
- **WHEN** an unknown name, substituted package, untrusted path, budget rejection, failed prerequisite or cancellation prevents commit
- **THEN** no partial grant is published and the response identifies the failure without exposing local paths
- **AND** existing activations remain intact and another independent package can activate if shared prerequisites are available

#### Scenario: Durable storage fails
- **WHEN** the shared owner store cannot commit a new activation
- **THEN** the host stops dependent dispatch and preserves prior durable facts without reporting activation success

### Requirement: Activation survives recovery without transferable authority
The owner SHALL retain activation order, identity and restorable instruction content across turns and restart. Resource use SHALL require the same verified identity. Grants SHALL NOT transfer via shared workspaces, backend, window, matching IDs in another owner or delegation.

#### Scenario: Upgrade or removal
- **WHEN** a same-ID replacement, override or removal occurs after activation
- **THEN** the frozen instruction stays intact and affected resource access and execution fail until the bound identity is verifiable again
- **AND** other packages remain available and a fresh owner may choose the new effective version

#### Scenario: Crash after commit
- **WHEN** recovery encounters an activation committed before its reply was delivered
- **THEN** the owner reconstructs one activation without replaying scripts or duplicating effects

#### Scenario: Shared directory or child agent
- **WHEN** a different owner reuses the workspace or a child is delegated a task
- **THEN** it receives no implicit package grant or extra tool from the original owner
