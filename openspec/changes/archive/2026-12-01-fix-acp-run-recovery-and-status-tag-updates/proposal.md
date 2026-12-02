# Proposal

## Why

Recent dev-profile literature-analysis runs failed at `end_turn` while the Pi backend was still producing its result. pi-acp 0.0.35 emits retry notices as ordinary assistant chunks and can return `end_turn` before artifacts are written, so the runner treated progress text as workflow output or discarded a delayed valid result. Separately, `item.updateTags` rejected every `status:` tag, which blocks legitimate custom status tags such as `status:0-inbox` in Tag Regulator workflows.

## What Changes

- Identify Pi ACP from handshake or session metadata, keep its retry notices visible in transcripts, and exclude them from the workflow output candidate.
- Treat an empty Pi `end_turn` on an automatic workflow run as an incomplete round. The run stays `failed_retriable`, keeps its connection within the existing hard timeout, and attempts eligible result-file recovery first.
- Make explicit Connect check for a fresh, schema-valid result at the root of the request-owned workspace. A late result is applied through the same serialized recovery path, guarded apply, and sequence continuation as a prompt result.
- Allow custom status tags in `item.updateTags` while continuing to protect the five builtin status tags.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `acp-skillrunner-compatible-runner`: Pi retry notices no longer count as workflow output, and an empty Pi turn follows eligible file recovery before a recoverable prompt failure.
- `acp-skills-session-recovery`: Connect checks an owned workspace result before prompting, and a recovered Pi connection may wait for that result within the existing hard timeout.
- `builtin-workflow-status-policy`: item tag updates reserve only the five builtin status tags and accept custom status tags.

## Impact

Affected code is the ACP connection adapter, ACP skill run orchestration and recovery, the ACP Skills workspace surface, the Host capability broker, and the parity documentation. Tests cover ACP transport, recovery, workspace identity, and the Host tag mutation.
