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
import { presentPiFailure } from "./piFailurePresentation";
import { safePiFailureEvidence } from "../shared/piFailureContract";
import { getStringOrFallback } from "../utils/locale";

type Message = Extract<
  AssistantWorkspaceTranscriptItem,
  { itemKind: "message" }
>;
type Thought = Extract<
  AssistantWorkspaceTranscriptItem,
  { itemKind: "thought" }
>;
type PiSubagentTask = NonNullable<
  Extract<
    AssistantWorkspaceTranscriptItem,
    { itemKind: "tool-call" }
  >["progressTasks"]
>[number];
const PI_SUBAGENT_TERMINAL = new Set([
  "completed",
  "failed",
  "canceled",
  "state_unknown",
]);
const subagentItemId = (turnId: string, callId: string) =>
  "pi-subagent:" + turnId + "\n" + callId;

export type PiTranscriptState = {
  revision: number;
  streamingItem?: Message;
  streamingThought?: Thought;
  subagentProgress?: Map<
    string,
    Extract<AssistantWorkspaceTranscriptItem, { itemKind: "tool-call" }>
  >;
};

export function updatePiSubagentProgress(
  state: PiTranscriptState,
  callId: string,
  update: unknown,
  turnId: string,
) {
  if (!callId || !turnId || !update || typeof update !== "object") return;
  if (getAssistantExecutionDisplayMode() !== "live") return;
  const tasks = (update as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks) || !tasks.length) return;
  const validTasks = tasks.filter((task): task is PiSubagentTask => {
    if (!task || typeof task !== "object") return false;
    const value = task as Partial<PiSubagentTask>;
    return (
      typeof value.id === "string" &&
      value.id.length > 0 &&
      [
        "queued",
        "running",
        "completed",
        "failed",
        "canceled",
        "state_unknown",
      ].includes(value.status || "") &&
      ["readonly", "write"].includes(value.mode || "") &&
      typeof value.model === "string" &&
      Number.isFinite(value.elapsedMs) &&
      (value.text === undefined || typeof value.text === "string") &&
      (value.code === undefined || typeof value.code === "string")
    );
  });
  if (!validTasks.length) return;
  const key = turnId + "\n" + callId;
  state.subagentProgress ||= new Map();
  const previous = state.subagentProgress.get(key);
  const merged = new Map<string, PiSubagentTask>();
  for (const task of previous?.progressTasks || []) merged.set(task.id, task);
  let changed = false;
  for (const next of validTasks) {
    const prior = merged.get(next.id);
    if (prior && PI_SUBAGENT_TERMINAL.has(prior.status)) continue;
    if (prior && JSON.stringify(prior) === JSON.stringify(next)) continue;
    merged.set(next.id, next);
    changed = true;
  }
  if (!changed) return;
  const normalized = [...merged.values()];
  const item: AssistantWorkspaceTranscriptItem = {
    itemId: subagentItemId(turnId, callId),
    itemKind: "tool-call",
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: null,
    toolCallId: callId,
    title: "Subagent",
    toolKind: "subagent",
    toolName: "subagent",
    inputSummary: null,
    resultSummary: null,
    summary: null,
    status: normalized.some((task) => task.status === "running")
      ? "in-progress"
      : normalized.some((task) => task.status === "queued")
        ? "pending"
        : normalized.every((task) => task.status === "completed")
          ? "completed"
          : "failed",
    progressTasks: normalized,
  };
  state.subagentProgress.set(key, item);
  return {
    sourceEventSeq: ++state.revision,
    transcriptEvents: [upsert(item, !!previous)],
  };
}

function toolOutputSummary(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "object") {
    const output = value as Record<string, unknown>;
    const keys = Object.keys(output);
    if (keys.length === 1 && typeof output.content === "string")
      return output.content;
    if (
      typeof output.text === "string" &&
      !output.truncated &&
      output.nextOffset == null &&
      keys.every((key) => ["text", "truncated", "nextOffset"].includes(key))
    )
      return output.text;
    return JSON.stringify(value, null, 2);
  }
  return String(value);
}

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
  if (entry.kind === "tool_result") {
    const callId = String(payload.callId || entry.entryId);
    let progressTasks: PiSubagentTask[] | undefined;
    let resultSummary = String(payload.text ?? "");
    try {
      const parsed = JSON.parse(resultSummary);
      if (payload.name === "subagent") {
        const tasks = parsed?.value?.tasks ?? parsed?.failure?.details?.tasks;
        if (
          Array.isArray(tasks) &&
          tasks.length <= 16 &&
          tasks.every((task) => typeof task?.id === "string")
        )
          progressTasks = tasks;
      }
      if (
        !progressTasks &&
        parsed?.callId === callId &&
        parsed.name === payload.name &&
        typeof parsed.status === "string"
      ) {
        const failure = parsed.failure;
        resultSummary =
          parsed.status === "completed"
            ? (toolOutputSummary(parsed.value) ?? "")
            : [
                failure?.code || parsed.status,
                toolOutputSummary(failure?.details ?? parsed.value),
              ]
                .filter(Boolean)
                .join("\n");
      }
    } catch {
      /* Keep plain text and unrecognized results readable. */
    }
    return {
      ...base,
      itemKind: "tool-call",
      itemId:
        progressTasks && entry.turnId
          ? subagentItemId(entry.turnId, callId)
          : entry.entryId,
      toolCallId: callId,
      title: String(payload.name ?? ""),
      toolName: String(payload.name ?? "") || null,
      toolKind: payload.name === "subagent" ? "subagent" : null,
      inputSummary: null,
      resultSummary: progressTasks
        ? null
        : resultSummary.slice(0, 12000) || null,
      summary: null,
      status: payload.status === "completed" ? "completed" : "failed",
      ...(progressTasks ? { progressTasks } : {}),
    };
  }
  if (entry.kind === "compaction")
    return {
      ...base,
      itemKind: "status",
      level: "info",
      label: "Compacted",
      text: "",
    };
  if (entry.kind === "turn_terminal" && payload.status === "failed") {
    const failureCode =
      typeof payload.failure === "string" && payload.failure.trim()
        ? payload.failure.trim()
        : "";
    const failure = presentPiFailure(
      failureCode,
      safePiFailureEvidence(payload.failureEvidence),
      typeof payload.httpFailure === "string" ? payload.httpFailure : undefined,
    );
    return {
      ...base,
      itemKind: "status",
      level: "error",
      label: getStringOrFallback(
        "task-dashboard-pi-ops-failed" as never,
        "Failed",
      ),
      text: failure.summary,
    };
  }
  throw new Error("pi_index_corrupt");
}

function upsert(
  item: AssistantWorkspaceTranscriptItem,
  existing = false,
): AssistantWorkspaceTranscriptMutationEvent {
  return {
    boundary: "hard-boundary",
    cardinality: existing ? "retain" : "insert",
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
  if (!previous && !text.trim()) return;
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
    : upsert(item);
  return { sourceEventSeq: ++state.revision, transcriptEvents: [event] };
}

export function appendPiWorkspaceThought(
  state: PiTranscriptState,
  itemId: string,
  text: string,
) {
  if (!text) return;
  const previous = state.streamingThought;
  if (!previous && !text.trim()) return;
  const item: Thought = previous
    ? { ...previous, text: previous.text + text }
    : {
        itemKind: "thought",
        itemId,
        text,
        status: "streaming",
        createdAt: new Date().toISOString(),
        updatedAt: null,
      };
  state.streamingThought = item;
  if (getAssistantExecutionDisplayMode() !== "live") return;
  const event: AssistantWorkspaceTranscriptMutationEvent = previous
    ? {
        boundary: "text-continuation",
        cardinality: "retain",
        mutation: { op: "append_text", itemId, text },
      }
    : upsert(item);
  return { sourceEventSeq: ++state.revision, transcriptEvents: [event] };
}

export function commitPiWorkspaceItems(
  state: PiTranscriptState,
  entries: readonly PiTranscriptEntry[],
) {
  const transcriptEvents: AssistantWorkspaceTranscriptMutationEvent[] = [];
  const mode = getAssistantExecutionDisplayMode();
  for (const entry of entries) {
    if (
      state.streamingItem &&
      entry.entryId === state.streamingItem.itemId &&
      !piTranscriptEntryVisible(entry)
    ) {
      if (mode === "live") {
        transcriptEvents.push({
          boundary: "hard-boundary",
          cardinality: "delete",
          mutation: { op: "delete_item", itemId: state.streamingItem.itemId },
        });
      }
      state.streamingItem = undefined;
    }
    if (
      state.streamingThought &&
      entry.entryId === state.streamingThought.itemId &&
      !piTranscriptEntryVisible(entry)
    ) {
      if (mode === "live") {
        transcriptEvents.push({
          boundary: "hard-boundary",
          cardinality: "delete",
          mutation: {
            op: "delete_item",
            itemId: state.streamingThought.itemId,
          },
        });
      }
      state.streamingThought = undefined;
    }
  }
  const visible = entries.filter(piTranscriptEntryVisible);
  if (
    mode === "live" &&
    state.streamingItem &&
    !state.streamingThought &&
    visible.some((entry) => entry.kind === "thought") &&
    visible.some(
      (entry) =>
        entry.kind === "message" &&
        entry.entryId === state.streamingItem?.itemId,
    )
  ) {
    transcriptEvents.push({
      boundary: "hard-boundary",
      cardinality: "delete",
      mutation: { op: "delete_item", itemId: state.streamingItem.itemId },
    });
    state.streamingItem = undefined;
  }
  for (const entry of visible) {
    const prior = state.streamingItem;
    const completesStream = prior && prior.itemId === entry.entryId;
    if (completesStream) state.streamingItem = undefined;
    const priorThought = state.streamingThought;
    const completesThoughtStream =
      priorThought && priorThought.itemId === entry.entryId;
    if (completesThoughtStream) state.streamingThought = undefined;
    if (mode === "silent" && !piSilentTranscriptEntryVisible(entry)) {
      if (entry.kind === "tool_result")
        state.subagentProgress?.delete(
          entry.turnId + "\n" + (entry.payload as { callId?: string })?.callId,
        );
      continue;
    }
    let item = projectItem(entry);
    if (
      entry.kind === "tool_result" &&
      item.itemKind === "tool-call" &&
      state.subagentProgress
    ) {
      const toolCallId = item.toolCallId;
      const key = entry.turnId ? entry.turnId + "\n" + toolCallId : "";
      const progress = key ? state.subagentProgress.get(key) : undefined;
      if (progress) {
        item = {
          ...item,
          itemId: progress.itemId,
          progressTasks: item.progressTasks?.length
            ? item.progressTasks
            : progress.progressTasks?.map((task) =>
                PI_SUBAGENT_TERMINAL.has(task.status)
                  ? task
                  : {
                      ...task,
                      status:
                        task.status === "queued" ? "canceled" : "state_unknown",
                    },
              ),
        };
        state.subagentProgress.delete(key);
        transcriptEvents.push(upsert(item, true));
        continue;
      }
    }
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
    } else if (
      mode === "live" &&
      completesThoughtStream &&
      item.itemKind === "thought"
    ) {
      transcriptEvents.push({
        boundary: "hard-boundary",
        cardinality: "retain",
        mutation: {
          op: "patch_item",
          itemId: item.itemId,
          patch: {
            status: item.status,
            ...(item.text !== priorThought.text ? { text: item.text } : {}),
          },
        },
      });
    } else transcriptEvents.push(upsert(item));
  }
  if (transcriptEvents.length)
    return { sourceEventSeq: ++state.revision, transcriptEvents };
}

export function appendPiSubagentProgressToPage<T extends { itemId: string }>(
  page: {
    items: T[];
    cursor: number;
    previousCursor: number | null;
    total: number;
  },
  state: PiTranscriptState | undefined,
  requestCursor: number | null | undefined,
  limit: number,
): Omit<typeof page, "items"> & {
  items: (T | AssistantWorkspaceTranscriptItem)[];
} {
  if (!state || getAssistantExecutionDisplayMode() !== "live") return page;
  const items: (T | AssistantWorkspaceTranscriptItem)[] = page.items.slice();
  let total = page.total;
  if (requestCursor == null) {
    for (const progress of state.subagentProgress?.values() ?? []) {
      if (items.some((item) => item.itemId === progress.itemId)) continue;
      items.push(progress);
      total++;
    }
  }
  if (
    state.streamingThought &&
    !items.some((item) => item.itemId === state.streamingThought?.itemId)
  ) {
    if (requestCursor == null) items.push(state.streamingThought);
    total++;
  }
  if (
    state.streamingItem &&
    !items.some((item) => item.itemId === state.streamingItem?.itemId)
  ) {
    if (requestCursor == null) items.push(state.streamingItem);
    total++;
  }
  if (total === page.total) return page;
  const dropped = Math.max(0, items.length - limit);
  if (dropped) items.splice(0, dropped);
  return {
    items,
    total,
    cursor: page.cursor + dropped,
    previousCursor: dropped ? page.cursor : page.previousCursor,
  };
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
    const snapshot = appendPiSubagentProgressToPage(
      {
        items: page.entries.map(projectItem),
        cursor: page.cursor,
        previousCursor: page.previousCursor,
        total: page.totalVisible,
      },
      state,
      request.cursor,
      limit,
    );
    return {
      items: snapshot.items,
      cursor: snapshot.cursor,
      limit,
      total: snapshot.total,
      previousCursor: snapshot.previousCursor,
      nextCursor: page.nextCursor,
      sourceEventSeq: state?.revision ?? 0,
    };
  });
}
