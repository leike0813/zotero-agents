# Tasks

## 1. Pi Transcript Visibility, Ordering, and Streaming Thought

- [x] 1.1 Filter empty non-streaming `message` (preserving user messages with resources) and empty `thought` entries out of `piTranscriptEntryVisible()` / `piSilentTranscriptEntryVisible()` in `src/modules/piTranscriptStore.ts`, version `IndexRow` (`v: 2`) for automatic legacy index rebuild, and verify with `tests/assistant/258-pi-workspace-publication.test.ts` and `tests/runtime/241-pi-owner-persistence.test.ts`.
- [x] 1.2 Record `thought` before `message` in `src/modules/piOwnerTurnRecorder.ts`, ignore leading whitespace-only deltas in `appendPiWorkspaceText()`, add `appendPiWorkspaceThought()` with live/reconciled `thought -> message` ordering in `src/modules/piWorkspaceTranscript.ts`, wire `thinking_delta` in `src/modules/piConversation.ts` and `src/modules/piSkillRun.ts`, and verify with `tests/assistant/258-pi-workspace-publication.test.ts` and `tests/runtime/256-pi-conversation-integration.test.ts`.

## 2. ACP Streaming Leading-Whitespace Guard

- [x] 2.1 Ignore leading whitespace-only text chunks when no active `continuationId` exists in `appendStreamingTranscriptMirrorText()` (`src/modules/assistant/publication/assistantTranscriptMirrorStore.ts`) while keeping interior whitespace intact, and verify with `tests/acp/96-acp-session-manager-transcript.test.ts`.

## 3. Shared Transcript Renderer, CSS, and UI SSOT Documentation

- [x] 3.1 Filter empty non-streaming assistant messages and empty thoughts with zero virtual-scroll height, suppress repeated `Assistant` role/time headers on continuation assistant messages within the same turn while preserving copy handles and SkillRunner revision badges in `src/sidebar/assistantTranscriptRenderer.js` and `addon/content/shared/assistant/assistant-panel-shared.css`, update `docs/components/assistant-sidebar-panel-ui-ssot.md`, and verify with `tests/assistant/192-assistant-workspace-chrome-components.test.ts`.

## 4. Cross-Cutting Verification

- [x] 4.1 Verify TypeScript (`tsc --noEmit` and `tsc -p tsconfig.sidebar.json --noEmit`), ESLint, Prettier, and all affected Mocha suites (`192`, `258`, `262`, `96`, `241`, `256`) pass without regression.
