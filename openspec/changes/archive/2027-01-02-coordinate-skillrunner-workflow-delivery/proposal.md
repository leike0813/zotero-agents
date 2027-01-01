## Why

SkillRunner workflows currently fetch business outputs after the backend exits. A live agent waiting for Host apply needs a durable receipt before it can end its run.

## What Changes

Coordinate SkillRunner's run and the existing Host workflow assignment through the plugin provider. Check the pinned backend's supported materialization and authentication paths before dispatch.

## Capabilities

### Modified Capabilities

- `workflow-agent-execution` gains SkillRunner-owned run coordination.

## Impact

SkillRunner provider, workflow dispatch, recovery, sequence workspace reuse and Host execution custody. Wayfinder decisions 105 and 109 govern this change.
