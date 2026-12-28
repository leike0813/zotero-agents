# Proposal

## Why

In modern multi-step agent loops (`thought -> tool -> thought -> tool -> ... -> final answer`), the Assistant Workspace transcript currently displays standalone `Assistant` headers with empty bodies above each Pi thinking step, orders Pi thoughts after assistant messages, can create blank assistant rows from leading whitespace-only streaming chunks, and repeats `Assistant` role/time headers on every intermediate assistant message within the same turn. This clutters the transcript and wastes vertical space across Zotero Agent, External Agent (ACP), and SkillRunner views.

## What Changes

- Filter empty non-streaming assistant messages (such as tool-call-only Pi `message` facts) and empty thoughts out of visible Pi transcript projections while keeping them in canonical `transcript.jsonl` for model context replay and usage accounting, and version Pi `index.jsonl` rows (`v: 2`) so legacy indexes rebuild automatically on read.
- Record Pi `thought` entries before `message` entries on `assistant_message` settlement and stream Pi `thinking_delta` chunks into a live `thought` item so live and reloaded transcripts share the same chronological `thought -> tool/answer` order.
- Ignore leading whitespace-only text chunks in the shared ACP transcript mirror store and Pi workspace transcript stream before an active streaming segment starts, while preserving whitespace inside active streaming text.
- Update the shared Assistant transcript renderer and CSS to hide residual empty non-streaming assistant/thought rows with zero virtual-scroll height, and suppress repeated `Assistant` role/time headers on continuation assistant messages within the same turn (while keeping SkillRunner revision badges and per-message copy buttons accessible).
- Sync the Assistant Sidebar Panel UI SSOT documentation with the updated transcript hierarchy rules.

## Capabilities

### New Capabilities

### Modified Capabilities
- `assistant-sidebar-ui`: Omit empty non-streaming assistant/thought rows with zero virtual height, and suppress repeated `Assistant` role/time headers on continuation assistant messages within the same turn while preserving revision badges and copy handles.
- `assistant-workspace-publication-data-plane`: Ignore leading whitespace-only streaming chunks in the shared ACP mirror store and Pi transcript stream, stream Pi `thinking_delta` as a live `thought` item ordered before the committed assistant answer, and exclude empty tool-call-only Pi assistant messages from visible pages/mutations.
- `builtin-pi-owner-persistence`: Exclude empty-body `message` and `thought` entries from visible Pi transcript indexes while preserving canonical `transcript.jsonl` facts, and version `index.jsonl` rows so stale pre-upgrade indexes rebuild automatically.

## Impact

- `src/modules/piTranscriptStore.ts`, `src/modules/piOwnerTurnRecorder.ts`, `src/modules/piWorkspaceTranscript.ts`, `src/modules/piConversation.ts`, `src/modules/piSkillRun.ts`
- `src/modules/assistant/publication/assistantTranscriptMirrorStore.ts`
- `src/sidebar/assistantTranscriptRenderer.js`, `addon/content/shared/assistant/assistant-panel-shared.css`
- `docs/components/assistant-sidebar-panel-ui-ssot.md`
- Regression tests in `tests/assistant/192-assistant-workspace-chrome-components.test.ts`, `tests/assistant/258-pi-workspace-publication.test.ts`, and `tests/acp/96-acp-session-manager-transcript.test.ts`
