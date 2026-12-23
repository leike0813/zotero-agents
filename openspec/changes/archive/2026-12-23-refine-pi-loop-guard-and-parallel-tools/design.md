# Design

## Context

Conversation and Skill Run share the Pi Runtime and Gateway. A model can return several tool calls in a single response. Previously a progressing run could stop after twenty requests or one hundred tool attempts. The Gateway also rejected entire batches by count or aggregate claim cost and serialized unrelated Web reads by source or origin.

## Goals / Non-Goals

Allow progressing runs to continue and independent reads to overlap. Keep cancellation, execution deadlines, usage accounting, permission checks, unknown-effect holds and per-tool validation intact. This change does not add provider flags, change retry policy or introduce a new MCP trust model.

## Decisions

### Detect cycles at the model boundary

Before the next request, check the last 25 batch fingerprints for a suffix of one to five batches repeated five times. Each fingerprint includes ordered tool names, canonical arguments, result categories and any owner progress digest. Call IDs and response bodies do not participate. Increasing the old limits would still interrupt productive work.

Conversation uses turn-local history. Skill Run persists cycle history after a batch and restores it across waits and restarts. Ignore legacy counters on read and leave existing records intact. Stop on persistence failure before further dispatch. Physical retries still settle prior terminal and usage evidence.

### Use the existing batch scheduler

With tools available, preparation encourages the model to request independent reads together. The model decides whether to do so. Both owners allow four concurrent calls. Classification and preflight each use bounded groups. All preflight settles before execution. Preserve exclusive and deferred modes, conflict serialization through physical settlement, and result order by call identity.

Web search and fetch retain authorization and network checks per call. Sharing a search source or URL origin alone does not require exclusive access. Generic MCP HTTP calls can mutate external state and stdio tools can control the host. Their source lock stays in place because a remote read-only hint cannot establish local trust.

## Risks / Trade-offs

Varying arguments can avoid cycle detection and increase spending until cancellation or a deadline. Changing response bodies alone may still look repetitive. Large batches retain per-call state during preflight. Concurrent Web requests may encounter upstream rate limits. Four-way scheduling bounds simultaneous work, not total traffic.
