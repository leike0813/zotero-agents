# python-host-materialization Specification

## Purpose

Define how installed Python stages retrieve authorized Host data and verify exported files in the assigned workspace.

## Requirements

### Requirement: Direct authorized stage reads
Official collection, research bundle, deep reading and topic synthesis Python stages SHALL read Host capabilities and materialize required files using the task connection without a CLI or manual handoff.

#### Scenario: Export response lost
- **WHEN** a stage has sent an export and cannot confirm its outcome
- **THEN** it queries the original operation before downloading or deciding whether a new export is safe

#### Scenario: Inconsistent or incomplete material
- **WHEN** a page basis changes or a download fails integrity or budget checks
- **THEN** the stage cannot promote mixed or incomplete data and preserves successful unaffected stages
