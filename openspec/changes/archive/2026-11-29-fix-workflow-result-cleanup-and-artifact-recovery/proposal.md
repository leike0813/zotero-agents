# Proposal

## Why

A nonempty result-bundle directory could turn a successful workflow into a failure during cleanup. The workflow menu could also expose internal errors, and a failed artifact migration could block valid sibling inputs or prevent Literature Analysis from regenerating a usable artifact.

## What Changes

- Keep residual files in workflow result staging and preserve the original workflow outcome when cleanup fails.
- Give menu availability checks and trigger preparation localized messages. Keep exception details in runtime diagnostics.
- Select available literature sources and exclude invalid managed notes from workflow candidates and artifact readiness.
- Let Literature Analysis regenerate an identifiable invalid artifact, verify the new canonical note, and retire the superseded note through Zotero Trash.

## Capabilities

### New Capabilities

### Modified Capabilities

- `runtime-persistence-governance` governs result-bundle staging cleanup and temporary ownership release.
- `workflow-menu` defines localized availability and preparation feedback.
- `workflow-input-planning-protocol` limits source and note candidates to usable inputs.
- `managed-literature-artifacts` defines how canonical reads and analysis regeneration handle invalid notes.

## Impact

The change affects the shared workflow result reader, the right-click and toolbar workflow menus, input planning, and the Broker's Literature Analysis parent-set operation. Replacement creates a new note key and retains the old note and its attachments in Zotero Trash for recovery.
