# Unified workflow agent execution

## Why

Agent handoff accepts mutable bundle paths. A transport retry or Host restart must recover a trustworthy receipt without repeating workflow effects. The approved implementation order starts with the shared execution owner. [Implementation route](https://github.com/leike0813/zotero-agents/issues/109#issuecomment-6624014368)

## What Changes

Bind each assigned step attempt to a fixed execution reference and contract. Accept validated, durable results, apply through the workflow package and expose an independently queryable receipt across disconnects and restarts. Integrate the existing batch handoff adapter first.

## Capabilities

### New Capabilities

- `workflow-agent-execution` owns assigned step attempts and durable result submission.

### Modified Capabilities

## Impact

Changes workflow preparation and settlement, Host Bridge agent-run and task-context persistence. Transport rollout and official content migration follow in subsequent changes.
