import { presentPiFailure } from "../piFailurePresentation";
import type { PiFailureEvidence } from "../../shared/piFailureContract";
import type {
  DashboardPiOperationsView,
  PiOperationsQuery,
  PiOperationsRow,
} from "../../shared/dashboardWireContract";
import type { DashboardState } from "./dashboardSnapshot";
import {
  getPiOwnerRegistry,
  indexPiOperations,
  initializePiStateTables,
  pendingPiOperations,
  piOperationTimeline,
  queryPiOperations,
} from "../pluginStateStore";
import {
  getRuntimeLogDiagnosticMode,
  setRuntimeLogDiagnosticMode,
} from "../runtimeLogManager";
import { readPiTranscriptPage } from "../piTranscriptStore";

type State = Pick<
  DashboardState,
  "piQuery" | "piView" | "piNotice" | "selectedTabKey"
>;
const initial: PiOperationsQuery = { section: "runs", page: 1 };

function structuralEvidence(
  row: PiOperationsRow,
): PiFailureEvidence | undefined {
  if (!row.stage && row.httpStatus == null && !row.exceptionType) return;
  return {
    stage: row.stage || (row.httpStatus != null ? "http" : "runtime"),
    ...(row.exceptionType ? { exceptionType: row.exceptionType } : {}),
    ...(row.httpStatus != null ? { httpStatus: row.httpStatus } : {}),
    ...(row.invocationId ? { invocationId: row.invocationId } : {}),
  };
}

function presentationEvidence(row: PiOperationsRow) {
  const evidence = row.evidence ?? structuralEvidence(row);
  if (!evidence) return;
  return {
    ...evidence,
    ...(evidence.httpStatus == null && row.httpStatus != null
      ? { httpStatus: row.httpStatus }
      : {}),
    ...(evidence.exceptionType == null && row.exceptionType
      ? { exceptionType: row.exceptionType }
      : {}),
    ...(evidence.invocationId == null && row.invocationId
      ? { invocationId: row.invocationId }
      : {}),
  };
}

export async function openPiDiagnostics(
  ref: { ownerKind: "conversation" | "skill_run"; ownerId: string },
  target?: unknown,
) {
  const failureId =
    typeof target === "string" && /^[\w][\w.:@+~-]{0,179}$/.test(target)
      ? target
      : undefined;
  const { openTaskDashboard } = await import("../dashboardHost");
  await openTaskDashboard({
    initialTabKey: "pi-operations",
    initialPiQuery: {
      section: failureId ? "failures" : "runs",
      page: 1,
      kind: ref.ownerKind,
      ownerId: ref.ownerId,
      detail: failureId || ref.ownerKind + ":" + ref.ownerId,
    },
  });
}

function parseQuery(value: unknown): PiOperationsQuery {
  if (!value || typeof value !== "object") return initial;
  const q = value as PiOperationsQuery;
  const text = (s: unknown) =>
    typeof s === "string" && s.trim() ? s.trim().slice(0, 256) : undefined;
  return {
    section:
      q.section === "failures" || q.section === "audit" ? q.section : "runs",
    page: Number.isSafeInteger(q.page) && q.page > 0 ? q.page : 1,
    kind:
      q.kind === "skill_run" || q.kind === "conversation" ? q.kind : undefined,
    since: q.since === "today" || q.since === "week" ? q.since : undefined,
    ownerId: text(q.ownerId),
    detail: text(q.detail),
    status: text(q.status),
    search: text(q.search),
  };
}

function describe(row: PiOperationsRow, labels: Record<string, string>) {
  const label = (id: string) => labels["piOps" + id];
  if (row.status === "running") {
    row.canStop = row.id === row.ownerKind + ":" + row.ownerId && !!row.turnId;
    row.activity = label(
      row.operation === "tool_call_started"
        ? "Tool"
        : row.operation === "model_invocation_started"
          ? "Calling"
          : "Preparing",
    );
  }
  if (!row.code) return;
  const presented = presentPiFailure(row.code, presentationEvidence(row));
  row.reason = presented.reason;
  row.suggestion = presented.suggestion;
  row.technicalDetails = presented.technicalDetails;
  row.activity = presented.reason;
}

// One bounded page per yield. Never block an owner or continue after leaving this surface.
const rebuilding = new WeakSet<State>();
async function recover(state: State) {
  if (rebuilding.has(state)) return;
  rebuilding.add(state);
  try {
    let after = "";
    while (state.selectedTabKey === "pi-operations") {
      const pending = pendingPiOperations(after);
      if (!pending) break;
      const ref = {
        kind:
          pending.owner_kind === "conversation"
            ? ("conversation" as const)
            : ("skill_run" as const),
        ownerId: String(pending.owner_id),
      };
      try {
        const page = await readPiTranscriptPage(ref, {
          cursor: Number(pending.progress),
          limit: 80,
        });
        const current = getPiOwnerRegistry(ref.kind, ref.ownerId);
        if (
          current &&
          current.lastSequence === page.total &&
          page.entries.length
        )
          indexPiOperations(ref, page.entries);
        else after = String(pending.key_id);
      } catch {
        after = String(pending.key_id);
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  } finally {
    rebuilding.delete(state);
  }
}

export async function readPiOperations(
  state: State,
  labels: Record<string, string>,
): Promise<DashboardPiOperationsView> {
  const query = parseQuery(state.piQuery);
  const diagnosticMode = getRuntimeLogDiagnosticMode();
  try {
    await initializePiStateTables();
    let incomplete = !!pendingPiOperations("");
    if (incomplete) void recover(state).catch(() => undefined);
    const result = queryPiOperations(query);
    const selected = result.detail;
    const timeline: PiOperationsRow[] = [];
    if (selected) {
      timeline.push(...piOperationTimeline(selected));
      try {
        const { readPiAuditTail } = await import("../piRuntimeAudit");
        const audit = await readPiAuditTail({
          kind: selected.ownerKind,
          ownerId: selected.ownerId,
        });
        incomplete ||= audit.incomplete;
        for (const e of audit.entries) {
          if (selected.turnId && e.turnId && e.turnId !== selected.turnId)
            continue;
          timeline.push({
            id: e.id,
            ownerId: selected.ownerId,
            ownerKind: selected.ownerKind,
            title: selected.title,
            updatedAt: e.ts,
            status: e.level,
            operation: e.operation,
            turnId: e.turnId,
            invocationId: e.invocationId,
            failureId: e.failureId,
          });
        }
        timeline.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      } catch {
        incomplete = true;
      }
    }
    for (const item of [
      ...result.rows,
      ...timeline,
      ...(selected ? [selected] : []),
    ])
      describe(item, labels);
    const error = state.piNotice ? labels[state.piNotice] : undefined;
    return {
      ...result,
      timeline,
      diagnosticMode,
      incomplete: incomplete || !!(query.detail && !selected),
      error,
    };
  } catch {
    return {
      ...(state.piView || {
        query,
        rows: [],
        total: 0,
        waiting: 0,
        running: 0,
        failedToday: 0,
        timeline: [],
      }),
      diagnosticMode,
      incomplete: true,
      error: labels.piOpsError,
    };
  }
}

export async function handlePiOperation(
  state: State,
  payload: Record<string, unknown>,
  window?: _ZoteroTypes.MainWindow,
) {
  state.piNotice = undefined;
  try {
    const op = payload.op;
    if (op === "query") {
      state.piQuery = parseQuery(payload.query);
      return;
    }
    if (op === "refresh") return;
    if (op === "diagnostic") {
      setRuntimeLogDiagnosticMode(!getRuntimeLogDiagnosticMode());
      return;
    }
    if (op === "settings") {
      const { openZoteroAgentSettings } =
        await import("../workflow/settings/zoteroAgentSettings");
      await openZoteroAgentSettings({
        window: window || Zotero.getMainWindow(),
      });
      return;
    }
    const view = state.piView;
    const item =
      view?.detail?.id === payload.id
        ? view?.detail
        : view?.rows.find((r) => r.id === payload.id);
    if (!view || !item || !getPiOwnerRegistry(item.ownerKind, item.ownerId)) {
      state.piNotice = "piOpsStale";
      return;
    }
    const owner = { kind: item.ownerKind, ownerId: item.ownerId };
    if (op === "copy") {
      const { copyText } = await import("../../utils/ztoolkit");
      const { title: _privateTitle, ...safe } = item;
      copyText(JSON.stringify(safe, null, 2));
      state.piNotice = "piOpsCopied";
    } else if (op === "export") {
      const { openRuntimeFilePicker } =
        await import("../../platform/filePicker");
      const target = await openRuntimeFilePicker({
        title: "Export diagnostics",
        mode: "save",
        suggestion: "pi-diagnostics.zip",
      });
      if (typeof target !== "string" || !target) return;
      const { exportDiagnostics } = await import("../piRuntimeAudit");
      const result = await exportDiagnostics({ kind: "owner", owner }, target);
      state.piNotice =
        result.status === "exported" ? "piOpsExported" : "piOpsError";
    } else if (op === "open") {
      const { openAssistantWorkspaceSidebar } =
        await import("../assistant/workspace/assistantWorkspaceSidebar");
      if (owner.kind === "conversation") {
        const { getPiConversationCoordinator } =
          await import("../piConversation");
        await getPiConversationCoordinator().select(owner.ownerId);
      }
      const opened = await openAssistantWorkspaceSidebar({
        window,
        tab:
          owner.kind === "conversation" ? "pi-conversations" : "pi-skill-runs",
        requestId: owner.ownerId,
      });
      if (!opened) state.piNotice = "piOpsError";
    } else if (op === "stop" && item.canStop && item.turnId) {
      const { getPiConversationCoordinator } =
        await import("../piConversation");
      const { getPiSkillRunCoordinator } = await import("../piSkillRun");
      const fresh = queryPiOperations({ ...initial, detail: item.id }).detail;
      if (fresh?.status !== "running" || fresh.turnId !== item.turnId) {
        state.piNotice = "piOpsStale";
        return;
      }
      if (owner.kind === "conversation") {
        const coordinator = getPiConversationCoordinator();
        const active = await coordinator.readModel(item.ownerId);
        if (active.turnId !== item.turnId || active.status !== "busy") {
          state.piNotice = "piOpsStale";
          return;
        }
        coordinator.cancel(item.ownerId);
      } else {
        const coordinator = getPiSkillRunCoordinator();
        const active = await coordinator.readModel(item.ownerId);
        if (active.turnId !== item.turnId || active.status !== "running") {
          state.piNotice = "piOpsStale";
          return;
        }
        await coordinator.interrupt(item.ownerId);
      }
      state.piNotice = "piOpsStopped";
    }
  } catch {
    state.piNotice = "piOpsError";
  }
}
