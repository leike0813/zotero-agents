# Spec Delta

## ADDED Requirements

### Requirement: Activated Skill instructions survive every context reconstruction
Preparation SHALL project complete activated instructions from committed owner facts in stable order, beginning with the main Skill if present. The projection SHALL reflect successful activation before the next invocation within the same turn, without expanding the frozen tool policy. Descriptions and ordinary resource contents SHALL NOT become control instructions.

#### Scenario: Same-turn delivery and repeats
- **WHEN** the model activates a Skill twice and continues within a single turn
- **THEN** the provider receives its full text once, retaining valid tool response associations without copying the body into both history and the instruction blocks
- **AND** the activated entry needs no duplicate catalog introduction and identity remains distinct even for packages with equal text

#### Scenario: Automatic and manual compaction
- **WHEN** a main and an auxiliary Skill are active and repeated automatic or manual compaction covers the original tool results
- **THEN** the post-compaction provider input still includes each complete instruction once, independent of summary wording or retained tool results
- **AND** a stale compaction cannot overwrite a newer activation

#### Scenario: Restart and permission continuation
- **WHEN** an owner with several activations is reopened or resumes after permission approval
- **THEN** the same instruction contents, task contract and ordering are restored from authoritative snapshots
- **AND** another owner's instructions never appear and required but unrecoverable inputs prevent unsafe dispatch

### Requirement: Budget includes native Skill content
Every invocation SHALL count catalog text and activated instructions alongside existing tool, history, attachment and output reservations. Compaction SHALL preserve the complete required instruction set.

#### Scenario: A proposed activation would exceed the fixed budget
- **WHEN** even after reclaiming eligible history a new auxiliary body would not fit
- **THEN** the proposed activation fails with a budget diagnostic and earlier instructions remain unchanged

#### Scenario: Reduced context window
- **WHEN** the existing mandatory content exceeds the applicable model budget after safe compaction
- **THEN** dispatch fails explicitly without truncating the catalog, silently evicting an activation or replacing instructions with a summary
