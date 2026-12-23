# Proposal

## Why

Progressing research runs can stop before producing an answer. Independent reads should share the available concurrency without weakening permission or resource checks.

## What Changes

- Limit LoopGuard to repeated cycles and ignore legacy dispatch counters.
- Remove batch call and aggregate cost cutoffs. Bound classification, preflight and execution concurrency.
- Guide models to group independent reads and keep conflicting actions separate.
- Allow same-source Web searches and same-origin Web fetches to overlap. Keep the source lock for generic MCP calls because their local classification includes external mutation or host control.
- Move existing details of five long Skill Run and preparation requirements into scenarios to satisfy strict main-spec validation. Their behavior is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `builtin-pi-runtime-spine` — reserve the loop error for repeated tool cycles.
- `pi-skill-run-integration` — recover cycle history without enforcing legacy counters.
- `pi-tool-gateway-policy` — bound concurrent work while admitting large batches and independent Web reads.
- `pi-turn-preparation` — guide models to group independent requests.

## Impact

Pi Runtime, Conversation, Skill Run, Tool Gateway and tool adapters. Long tasks may spend more provider credits. Existing cancellation, deadlines, resource claims and usage accounting remain in force.
