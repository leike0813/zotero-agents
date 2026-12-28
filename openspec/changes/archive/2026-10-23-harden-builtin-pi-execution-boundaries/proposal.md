# Proposal

## Why

The branch audit reproduced dispatch after canonical event persistence failure, permission continuation outside lifecycle admission, stale MCP approval identity, and byte-bounded pages omitting the latest messages. These weaken recoverability and execution limits despite broad existing coverage.

## What Changes

- Make canonical callbacks fail closed and count every physical model retry against invocation limits; preserve safe provider failure codes.
- Admit permission effects through owner lifecycle leases and cancellation, including cleanup on failed admission.
- Share owner turn recording and retain unsuccessful partial output as incomplete-visible history.
- Bind MCP catalog and effective deadline constraints to generic Gateway identity; carry per-call trusted Web authorization.
- Select bounded transcript tails backwards, reuse one validated inspection per write transaction, batch related facts and update indexes incrementally without a cross-transaction history cache.
- Expose supported reasoning options and validate Skill Run selections before persistence.
- Record development evidence and outstanding host/release limits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `builtin-pi-owner-persistence`: clarify byte-bounded tail pages and durable incomplete-visible output.

Other fixes restore already specified runtime lifecycle, Gateway identity and canonical persistence contracts.

## Impact

Pi runtime, Conversation/Skill Run coordinators, owner persistence/transcript store, Gateway/MCP/Web composition, provider failure contract and Workspace selection projections; existing behavioral tests and developer documentation. No dependencies, durable schema migrations, history rewrites, commits or release acceptance changes.
