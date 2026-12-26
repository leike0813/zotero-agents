# Design

## Context

See `proposal.md` for motivation and scope. Across Assistant Workspace surfaces, the `Assistant` header row is only emitted for `itemKind === "message"` with `role === "assistant"`, while `thought` rows render a compact single-line toggle. Redundant `Assistant` headers appeared from three distinct layers:

1. **Pi persistence & projection**: `piOwnerTurnRecorder.ts` persists a canonical `message` fact (carrying `toolCalls` and `usage`) for every model invocation even when `event.text === ""`, followed by a `thought` fact. `piTranscriptEntryVisible()` marked all `role: "assistant"` messages visible, so every `thought -> tool` iteration emitted a blank `Assistant` row directly above `thought`, and final turns rendered `message` before `thought`.
2. **ACP / Pi streaming ingress**: Leading whitespace-only chunks (`"\n"`, `"  "`) before any active streaming segment could open a blank assistant `message`.
3. **Shared transcript renderer**: Multi-step agent turns with non-empty intermediate assistant messages (`assistant -> tool -> assistant -> tool -> answer`) repeated the `Assistant` role/time header on every segment, and persisted legacy blank rows were rendered verbatim.

## Goals / Non-Goals

**Goals:**
- Eliminate blank `Assistant` rows at their source (Pi visibility index, Pi/ACP streaming ingress) and defensively in the shared renderer with zero virtual-scroll spacer drift.
- Keep `thought` strictly ordered before `tool_result` and final `message` in both live streaming and reloaded pages.
- Suppress repeated `Assistant` role/time headers on continuation assistant messages within the same turn while keeping copy buttons and SkillRunner revision badges functional and preserving row DOM identity and non-transcript chrome isolation.

**Non-Goals:**
- Changing canonical `transcript.jsonl` fact storage or `counts.assistant` persistence accounting.
- Changing how `thought` collapse/expand or `bubble`-mode `tool-activity-group` folding behaves.

## Decisions

1. **Filter empty assistant messages in `piTranscriptEntryVisible()` + version `IndexRow` (`v: 2`)**:
   - *Rationale*: Keeps canonical `transcript.jsonl` untouched for `piTurnPreparation.ts` context replay (`toolCalls`) and usage accounting, while ensuring both `readPiVisibleTranscriptPage()` and `commitPiWorkspaceItems()` agree on visibility. Versioning `IndexRow` reuses the existing `pi_index_stale` → atomic `rebuildPiIndex()` recovery path so historical Pi conversations self-heal on first read.
   - *Alternative considered*: Filtering only in the UI renderer would still pollute page counts, pagination cursors, and incremental mutation streams.

2. **Record `thought` before `message` in `piOwnerTurnRecorder.ts` and stream `thinking_delta` via `appendPiWorkspaceThought()`**:
   - *Rationale*: Matches chronological execution (`thinking` precedes tool calls and final text). Streaming `thinking_delta` gives real-time progress using the renderer's existing collapsed streaming thought preview and keeps live item order identical to reloaded pages. When a provider does not emit `thinking_delta` before `text_delta` and only reports `thinking` at settlement, `commitPiWorkspaceItems()` deletes and re-upserts the streamed message after the newly committed `thought` so live and reloaded orders stay identical.
   - *Alternative considered*: Leaving `message` before `thought` would continue displaying final-turn thoughts beneath the final answer.

3. **Ignore leading whitespace-only chunks only when no streaming segment is active (`!continuationId` / `!previous`)**:
   - *Rationale*: Prevents phantom blank assistant rows in both ACP Chat and ACP Skill Runs (via one shared guard in `assistantTranscriptMirrorStore.ts`) and in Pi (`piWorkspaceTranscript.ts`), while preserving meaningful interior spaces and newlines once text has started.

4. **Turn-continuation header suppression in `assistantTranscriptRenderer.js` + CSS**:
   - *Rationale*: Determining `assistantContinuation` purely by looking backward within the current turn (across `virtual.positions` when virtualized, stopping at the previous visible `user`/`system` message) never mutates earlier rows retroactively when a later tool call arrives, avoiding streaming flicker and layout shifts. Continuation rows without a revision badge float `.assistant-transcript-meta` at top-right (`position: absolute; pointer-events: none;` with interactive copy button), costing 0px of vertical height while keeping keyboard-focusable message copying intact.
   - *Alternative considered*: Hiding headers on assistant messages *followed by* a tool call would retroactively shift earlier rows once a tool call arrives during live streaming.

## Risks / Trade-offs

- **Legacy `index.jsonl` first-read rebuild cost** → Triggered at most once per existing Pi owner on first read, using the existing atomic `rebuildPiIndex()` path; new owners write `v: 2` from creation.
- **Virtual scroll window starting mid-turn** → `hasPriorAssistantMessageInTurn(virtual)` walks backward through cached `virtual.positions` before `virtual.startIndex`, keeping continuation headers consistent across window boundaries; if an earlier page is not cached, the window gracefully defaults to showing the role header rather than hiding context.
- **Non-streaming provider reporting thinking only on completion** → Handled explicitly in `commitPiWorkspaceItems()` via `delete_item` + ordered `upsert_item` so live DOM order matches canonical reload order.
