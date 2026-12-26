# Design

## Context

`src/modules/piSubagent.ts` defines the shared subagent gateway path used by the Pi owners. The tool is a parent capability: children receive their own task prompt and scoped tools, not parent conversation history. The change records the approved contract and acceptance work; current uncommitted implementation is not evidence that the contract has passed.

## Decisions

- **Owner exposure**: Conversation and Skill Run each expose the native `subagent` tool only to the parent owner. It accepts 1–16 tasks with unique IDs and complete prompts; no child inherits parent history. At most four child tasks run concurrently. Results preserve input order, and one failed task does not stop independent tasks.
- **Lease and cancellation**: The parent lease owns the batch. Workers share that lease and may acquire up to three immediately available background slots through the existing parent lease API. Cancellation stops undispatched work and requests child cancellation. Physical work remains accounted until settlement evidence confirms release; uncertain settlement remains held/unknown.
- **Read and write authority**: Reads are limited to available file, library, search and already-authorized web capabilities. A write task must declare the paths, exclusive temporary directory and/or library IDs it may mutate. The complete batch receives one approval decision. Automatic mode without approval denies writes while still allowing independent read-only tasks to proceed.
- **No authority expansion**: Child tool selection is limited to parent-available delegated capabilities and declared scope. Children cannot invoke recursive shell/MCP control, further subagents, commit actions or capabilities outside the active Skill. Skill-specific write restrictions remain in force.
- **Model selection**: A child may use an explicitly configured model and reasoning selection. Without a child selection, it inherits the parent's model selection for the current turn.
- **Records and usage**: Progress and final ordered results update the same parent tool-call record. Child usage rolls into the parent turn's usage accounting. Per-task status distinguishes queued, running, completed, failed, canceled and state-unknown outcomes.

## Validation

The parent calls `subagent` alone. A batch can mix read-only and scoped write tasks.

```json
{
  "tasks": [
    { "id": "read", "prompt": "Summarize sources/a.md", "tools": ["read"] },
    {
      "id": "draft",
      "prompt": "Draft a review of sources/b.md in drafts/b.md",
      "mode": "write",
      "scope": { "paths": ["drafts/b.md"], "temporary": true },
      "tools": ["read", "write"]
    }
  ]
}
```

An omitted tool list offers all eligible tools. An empty list disables tools. Paths are workspace-relative. Each temporary grant creates a private `tmp:/` namespace for that task and expires after physical settlement. `scope.libraryIds` lists positive Zotero library IDs. A library grant does not supply enhanced mutation authorization. The parent checks each returned status before using a draft.

Use targeted tests to cover batch limits/order/failure isolation, maximum concurrency, independent prompts, lease reuse, background capacity contention, write approval and automatic denial behavior, Skill restrictions, scope boundaries, cancellation and late physical settlement, same-record progress/final state, and parent usage aggregation. Verify both owner catalogs and ensure owner-level results are redacted and stable. Do not mark acceptance tasks complete without observed results.
