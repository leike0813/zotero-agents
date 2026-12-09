# Design

## Context

The ACP adapter forwards every `session/update` to transcript listeners and separately accumulates assistant text for workflow output capture. Prompt classification runs after result-file fallback and decides whether a run enters output repair. Recovery owns the ACP session, the hard timeout monitor, and the serialized reply chain. Connect is an action on the run controller, while the workspace surface decides whether the composer may send a prompt.

The Host tag authority previously reserved every tag beginning with `status:`.

## Goals / Non-Goals

**Goals:**

- Keep Pi progress visible while separating it from the workflow output candidate.
- Preserve a recovered Pi connection long enough for Connect to adopt a late result.
- Reuse the existing guarded apply and sequence continuation for adopted results.

**Non-Goals:**

- Change result file naming, workspace layout, or output schemas.
- Introduce polling, timers, or background result watchers.
- Change Pi provider configuration, quotas, or model selection.

## Decisions

- Detect Pi from `agentInfo.name === "pi-acp"` during the handshake and from `session_info_update._meta.piAcp` for sessions initialized before the handshake, then mark only the literal retry notices emitted by pi-acp 0.0.35 as `piRetryProgress`. The adapter still forwards those updates to transcript listeners and skips only output-candidate capture. Alternative: filter any assistant chunk that looks like progress, which risks dropping real model text from other backends.
- Classify an empty Pi `end_turn` as `acp-prompt-no-output` even when session activity was observed, because the observed activity may be only retry notices. Eligible result-file recovery runs first, and an automatic workflow that owns its workspace root keeps the connection inside the existing hard timeout.
- Expose a `checkWorkspaceResult` handler on the run controller. Connect on a `failed_retriable` run with that handler runs the same serialized prompt chain with an empty message and result-check-only mode. Alternative: start a new continuation prompt, which would duplicate work the backend is still finishing.
- Accept only the expected result filename at the workspace root with an mtime at or after run creation. Nested packages and older files stay ineligible for result adoption. A valid result settles through the same envelope write, transcript projection, apply, and sequence continuation used by prompt results, guarded by cleanup, cancellation, and terminal checks.
- Withhold composer prompt submission while the retained connection is awaiting result adoption, and keep Connect available.
- Replace the `status:` prefix check in `item.updateTags` with the builtin policy predicate, which matches the five exact builtin tags.

## Risks / Trade-offs

- Pi sessions without adapter metadata fall back to the existing strict empty-turn behavior. Mitigation: the session metadata check covers sessions created before the handshake.
- The root-only rule rejects nested result files for late adoption. Mitigation: the normal prompt and fallback paths still accept package results.
- A retained connection lives until the existing hard timeout. Mitigation: cancellation, detach, and terminal settlement clear the check handler.
- Custom status tags now reach Zotero through `item.updateTags`. Mitigation: the five builtin tags remain rejected with `invalid_request`.
