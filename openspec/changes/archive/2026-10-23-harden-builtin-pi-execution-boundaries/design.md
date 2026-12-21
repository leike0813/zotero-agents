# Design

## Context

Audit baseline: `4617a1d90...b76171955`. See proposal.md for reproduced failures. Canonical JSONL, lifecycle leases and frozen Gateway definitions already provide the necessary ownership boundaries. The implementation must work in Zotero without Node imports.

## Goals / Non-Goals

Preserve owner/workflow identity, receipts, budgets and unknown effects while closing bypasses. Keep public wire and persistent formats compatible. Formal C20 release acceptance, dependency upgrades and cross-transaction history caches are excluded.

## Decisions

- Runtime canonical event delivery is awaited and fail-closed, with a separately guaranteed terminal result. Normal and retry invocation admission share limit checks and durable counting; safe failure classification has one source.
- Late tool settlement evidence uses the same canonical barrier: failed writes propagate to the Gateway and preserve unknown physical holds.
- Permission continuation reserves owner state in a short serialized command, then runs effects outside the command queue under an admitted cancellable lease. Denial has no effect and needs no lease; subsequent inference rebuilds its Gateway under the acquired lease. Cleanup covers admission failure and physical unknown holds.
- An internal `piOwnerTurnRecorder.ts` owns common event-to-fact conversion and partial output recording. Coordinators retain lifecycle, workflow and UI decisions. A universal owner superclass would obscure these boundaries.
- MCP proxy definitions carry their hidden catalog digest through existing generic identity. Effective deadline constraints also enter identity. Web local-network authorization comes from the current call's trusted execution context, replacing URL-keyed mutable approval storage.
- Owner writes reuse a validated inspection only while holding their write transaction. Related event facts can batch; normal index updates append and stale/corrupt indexes rebuild. No across-call cache becomes a correctness dependency.
- Default page reads select the newest suffix within count and byte bounds; explicit cursor reads remain forward. Incomplete-visible output is persisted with stable identity and excluded from model context.
- Reasoning choices derive from selected model capabilities and provider mappings. Skill Run selections validate before committing. Existing managed-region identity constraints remain unchanged.

## Files and verification

Runtime/failure: `piRuntime.ts`, `piFailureContract.ts`, runtime 240/246 tests. Lifecycle/recording: `piConversation.ts`, `piSkillRun.ts`, new recorder, 256/270/278 tests. Gateway: `piToolGateway.ts`, `piMcpToolSources.ts`, `piBrokeredWebTools.ts` and their existing tests. Persistence: `piTranscriptStore.ts`, `piOwnerPersistence.ts`, existing persistence tests. Configuration: provider capability helper and existing Workspace projections/tests. Update ADRs, audit evidence and concise AGENTS constraints after implementation.

Run focused regressions per slice, Pi/assistant/workflow suites, TypeScript, lint/format/build browser checks, synthetic 1k/10k history comparisons and available existing Linux Zotero targeted checks. Record host prerequisites or failures without claiming release acceptance.

## Risks / Trade-offs

- Callback failure during terminal publication can otherwise strand completion → separate safe logical settlement from best-effort final delivery.
- Logical cancellation may precede physical completion → retain existing lease/resource holds and unknown effect semantics.
- Incremental index drift → canonical log remains authoritative and invalid projections rebuild.
- Shared event recording can change history shape → preserve existing fact shapes and verify both owner seams.

## Migration Plan

No data migration. Existing JSONL and credentials remain readable; derived indexes remain rebuildable. Changes stay uncommitted for review.
