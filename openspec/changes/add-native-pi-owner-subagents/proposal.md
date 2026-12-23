# Proposal

## Why

Conversation and Skill Run owners need native subagent tools for bounded parallel research and delegated work. Delegation must preserve owner authorization, task isolation, parent accounting and reliable settlement.

## What Changes

- Expose one native subagent tool from each Pi owner, available only to the parent turn.
- Accept batches of 1–16 independent tasks and execute at most four concurrently, returning results in input order while isolating task failures.
- Share the parent execution lease and reuse up to three immediately available background slots; cancellation and physical settlement control release.
- Restrict reads to declared file/library/search/authorized-web capabilities. Require explicit write scope and one batch approval, or system auto-approval.
- Keep child tools within the current Skill and deny recursive shell/MCP control, delegation and commit actions.
- Keep progress and terminal results in one parent tool record and include child model usage in parent accounting.

## Capabilities

### New Capabilities

- `pi-owner-subagents`: owner-scoped native delegated task batches, authority and settlement.

## Impact

Pi owner tool catalogs, gateway admission and execution lease accounting; subagent file scope preparation; owner progress/result records; and targeted runtime/assistant tests. No general-purpose child-agent framework or new external dependency.
