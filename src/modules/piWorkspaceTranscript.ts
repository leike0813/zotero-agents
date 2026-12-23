import type {
  AssistantWorkspaceTranscriptItem,
  AssistantWorkspaceTranscriptMutationEvent,
} from "./assistant/publication/assistantWorkspaceTranscriptPublication";
import { getAssistantExecutionDisplayMode } from "./assistant/publication/assistantExecutionDisplayPolicy";
import {
  piTranscriptEntryVisible,
  piSilentTranscriptEntryVisible,
  readPiVisibleTranscriptPage,
  withPiOwnerWrite,
  type PiOwnerRef,
  type PiTranscriptEntry,
} from "./piTranscriptStore";

type Message = Extract<
  AssistantWorkspaceTranscriptItem,
  { itemKind: "message" }
>;

export type PiTranscriptState = {
  revision: number;
  streamingItem?: Message;
};

function projectItem(
  entry: PiTranscriptEntry,
): AssistantWorkspaceTranscriptItem {
  const payload = (entry.payload ?? {}) as Record<string, unknown>;
  const base = {
    itemId: entry.entryId,
    createdAt: entry.createdAt,
    updatedAt: null,
  };
  if (entry.kind === "message" && payload.role !== "thought")
    return {
      ...base,
      itemKind: "message",
      role: payload.role === "user" ? "user" : "assistant",
      text:
        String(payload.text ?? "") ||
        (Array.isArray(payload.resources) ? payload.resources : [])
          .map((resource: { displayName: string }) => resource.displayName)
          .join("\n"),
      status: payload.status === "incomplete-visible" ? "error" : "complete",
      revision: null,
    };
  if (
    entry.kind === "thought" ||
    (entry.kind === "message" && payload.role === "thought")
  )
    return {
      ...base,
      itemKind: "thought",
      text: String(payload.text ?? ""),
      status: "complete",
    };
  if (entry.kind === "tool_result")
    return {
      ...base,
      itemKind: "tool-call",
      toolCallId: String(payload.callId || entry.entryId),
      title: String(payload.name ?? ""),
      toolName: String(payload.name ?? "") || null,
      toolKind: null,
      inputSummary: null,
      resultSummary: String(payload.text ?? "").slice(0, 12000) || null,
      summary: null,
      status: payload.status === "completed" ? "completed" : "failed",
    };
  if (entry.kind === "compaction")
    return {
      ...base,
      itemKind: "status",
      level: "info",
      label: "Compacted",
      text: "",
    };
  if (entry.kind === "turn_terminal" && payload.status === "failed")
    return {
      ...base,
      itemKind: "status",
      level: "error",
      label: "Failed",
      text: [payload.failure, payload.httpFailure].filter(Boolean).join(" · "),
    };
  throw new Error("pi_index_corrupt");
}

function insert(
  item: AssistantWorkspaceTranscriptItem,
): AssistantWorkspaceTranscriptMutationEvent {
  return {
    boundary: "hard-boundary",
    cardinality: "insert",
    mutation: { op: "upsert_item", item },
  };
}

export function mapPiWorkspaceTranscript(change: {
  sourceEventSeq?: number;
  transcriptEvents?: AssistantWorkspaceTranscriptMutationEvent[];
}) {
  if (!change.transcriptEvents?.length) return undefined;
  // Pi has already filtered process content before assigning event identities.
  return {
    events: change.transcriptEvents,
    sourceEventSeq: change.sourceEventSeq ?? 0,
    visibility: "live" as const,
  };
}

export function appendPiWorkspaceText(
  state: PiTranscriptState,
  itemId: string,
  text: string,
) {
  if (!text) return;
  const previous = state.streamingItem;
  const item: Message = previous
    ? { ...previous, text: previous.text + text }
    : {
        itemKind: "message",
        role: "assistant",
        itemId,
        text,
        status: "streaming",
        createdAt: new Date().toISOString(),
        updatedAt: null,
        revision: null,
      };
  state.streamingItem = item;
  if (getAssistantExecutionDisplayMode() !== "live") return;
  const event: AssistantWorkspaceTranscriptMutationEvent = previous
    ? {
        boundary: "text-continuation",
        cardinality: "retain",
        mutation: { op: "append_text", itemId, text },
      }
    : insert(item);
  return { sourceEventSeq: ++state.revision, transcriptEvents: [event] };
}

export function commitPiWorkspaceItems(
  state: PiTranscriptState,
  entries: readonly PiTranscriptEntry[],
) {
  const transcriptEvents: AssistantWorkspaceTranscriptMutationEvent[] = [];
  const visible = entries.filter(piTranscriptEntryVisible);
  if (!visible.length) return;
  const mode = getAssistantExecutionDisplayMode();
  for (const entry of visible) {
    const prior = state.streamingItem;
    const completesStream = prior && prior.itemId === entry.entryId;
    if (completesStream) state.streamingItem = undefined;
    if (mode === "silent" && !piSilentTranscriptEntryVisible(entry)) continue;
    const item = projectItem(entry);
    if (mode === "live" && completesStream && item.itemKind === "message") {
      transcriptEvents.push({
        boundary: "hard-boundary",
        cardinality: "retain",
        mutation: {
          op: "patch_item",
          itemId: item.itemId,
          patch: {
            status: item.status,
            ...(item.text !== prior.text ? { text: item.text } : {}),
          },
        },
      });
    } else transcriptEvents.push(insert(item));
  }
  if (transcriptEvents.length)
    return { sourceEventSeq: ++state.revision, transcriptEvents };
}

export function readPiWorkspacePage(
  ref: PiOwnerRef,
  request: { cursor?: number | null; limit?: number },
  root: string | undefined,
  current: () => PiTranscriptState | undefined,
) {
  const limit = Math.min(80, Math.max(1, request.limit || 80));
  const mode = getAssistantExecutionDisplayMode();
  // Capture the committed index and live suffix on one owner queue turn.
  return withPiOwnerWrite(ref, root, async () => {
    const page = await readPiVisibleTranscriptPage(
      ref,
      {
        cursor: request.cursor ?? undefined,
        limit,
        silent: mode === "silent",
      },
      root,
    );
    const state = current();
    const items = page.entries.map(projectItem);
    let { cursor, previousCursor, totalVisible: total } = page;
    const active = mode === "live" && state?.streamingItem;
    if (active && !items.some((item) => item.itemId === active.itemId)) {
      total++;
      if (request.cursor == null) {
        items.push(active);
        if (items.length > limit) {
          items.shift();
          cursor++;
          previousCursor = page.cursor;
        }
      }
    }
    return {
      items,
      cursor,
      limit,
      total,
      previousCursor,
      nextCursor: page.nextCursor,
      sourceEventSeq: state?.revision ?? 0,
    };
  });
}
