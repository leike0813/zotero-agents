import type { SqlAdapter, SqlParams, SqlRow } from "./core";
import type { PiOwnerRef, PiTranscriptEntry } from "../piTranscriptStore";
import type {
  PiOperationsQuery,
  PiOperationsRow,
} from "../../shared/dashboardWireContract";
import {
  isPiFailureCode,
  isPiOperationFailureCode,
  legacyPiHttpStatus,
  safePiFailureEvidence,
} from "../../shared/piFailureContract";

export function ensurePiOperationsSchema(db: SqlAdapter) {
  db.run(`CREATE TABLE IF NOT EXISTS pi_operations (
 kind TEXT NOT NULL, owner TEXT NOT NULL, seq INTEGER NOT NULL,
 stamp TEXT NOT NULL, event TEXT NOT NULL, failure TEXT, code TEXT,
 stage TEXT, model TEXT, provider TEXT, turn TEXT, invocation TEXT,
 exception TEXT, http INTEGER, tokens INTEGER, elapsed INTEGER,
 evidence TEXT,
 PRIMARY KEY(kind,owner,seq))`);
  const columns = new Set(
    db.all("PRAGMA table_info(pi_operations)").map((row) => String(row.name)),
  );
  if (!columns.has("evidence"))
    db.run("ALTER TABLE pi_operations ADD COLUMN evidence TEXT");
  db.run(
    "CREATE INDEX IF NOT EXISTS pi_operations_time ON pi_operations(stamp DESC)",
  );
  db.run(
    "CREATE INDEX IF NOT EXISTS pi_operations_failure ON pi_operations(failure) WHERE failure IS NOT NULL",
  );
  db.run(
    "CREATE INDEX IF NOT EXISTS pi_operations_owner_event ON pi_operations(kind,owner,event,seq)",
  );
  db.run(
    "CREATE INDEX IF NOT EXISTS pi_operations_owner_turn ON pi_operations(kind,owner,turn,seq)",
  );
  db.run(`CREATE TRIGGER IF NOT EXISTS pi_operations_cleanup AFTER DELETE ON pi_owner_registry
 BEGIN DELETE FROM pi_operations WHERE kind=OLD.owner_kind AND owner=OLD.owner_id; END`);
}

const scalar = (v: unknown) =>
  typeof v === "string" && /^[\w][\w.:@+~-]{0,179}$/.test(v) ? v : null;
const count = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const legacyModelFailure = (code: string | null) =>
  !!code && (code === "model_failed" || code.startsWith("provider_"));
const fields = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};
const events = new Set([
  "turn_started",
  "turn_terminal",
  "turn_preparation",
  "model_selection",
  "model_invocation_started",
  "model_invocation_terminal",
  "model_invocation_settled",
  "title_usage",
  "tool_call_started",
  "tool_call_physical_evidence",
  "tool_call_receipt",
  "tool_result",
  "failure_observed",
  "skill_run_admitted",
  "skill_run_status",
  "skill_run_outcome",
  "skill_run_apply_receipt",
  "permission_pending",
  "permission_resolved",
  "subagent_preparation",
  "compaction",
  "compaction_usage",
]);

function project(entry: PiTranscriptEntry) {
  const p = fields(entry.payload);
  const evidence = safePiFailureEvidence(p.evidence);
  const model = fields(p.model);
  const usage = fields(p.usage);
  const writeFailed =
    entry.kind === "skill_run_apply_receipt" && p.status === "failed";
  const terminal = entry.kind === "turn_terminal";
  const auxiliary =
    entry.kind === "title_usage" || entry.kind === "compaction_usage";
  const reason = auxiliary ? p.failure : p.code;
  const code = writeFailed
    ? "writeback_failed"
    : terminal
      ? isPiFailureCode(p.failure) || isPiOperationFailureCode(p.failure)
        ? p.failure
        : null
      : entry.kind === "failure_observed" || (auxiliary && reason)
        ? isPiFailureCode(reason) || isPiOperationFailureCode(reason)
          ? reason
          : "unknown"
        : null;
  return {
    seq: entry.seq,
    stamp: entry.createdAt,
    event: entry.kind,
    failure:
      entry.kind === "failure_observed" ||
      terminal ||
      entry.kind === "skill_run_outcome"
        ? scalar(p.failureId)
        : null,
    code,
    stage: writeFailed ? "writeback" : (evidence?.stage ?? null),
    model: scalar(model.modelId ?? p.modelId),
    provider: scalar(model.provider ?? p.provider),
    turn: scalar(entry.turnId ?? p.turnId),
    invocation: scalar(p.invocationId ?? evidence?.invocationId),
    exception: evidence?.exceptionType ?? null,
    http:
      evidence?.httpStatus ??
      (terminal && legacyModelFailure(code)
        ? (legacyPiHttpStatus(p.httpFailure) ?? null)
        : null),
    evidence: evidence ? JSON.stringify(evidence) : null,
    tokens:
      entry.kind === "model_invocation_terminal" && usage.usageKnown !== false
        ? count(usage.totalTokens)
        : entry.kind === "title_usage" && p.usageKnown === true
          ? count(p.totalTokens)
          : null,
    elapsed: count(p.durationMs),
  };
}

const base = ` FROM pi_owner_registry r LEFT JOIN pi_conversation_metadata c
 ON r.owner_kind='conversation' AND c.conversation_id=r.owner_id`;
const visible =
  "COALESCE(c.lifecycle,'active') NOT IN ('deleting','cleanup_pending')";
const currentStatus = `CASE COALESCE(c.latest_turn_status,r.status)
 WHEN 'active' THEN 'running' WHEN 'running' THEN 'running'
 WHEN 'waiting_user' THEN 'waiting' WHEN 'waiting_permission' THEN 'waiting'
 WHEN 'suspended' THEN 'paused' WHEN 'cancelling' THEN 'cancelling'
 WHEN 'completed' THEN 'completed' WHEN 'succeeded' THEN 'completed'
 WHEN 'failed' THEN 'failed' WHEN 'canceled' THEN 'cancelled' WHEN 'cancelled' THEN 'cancelled'
 ELSE 'unknown' END`;
const match = "o.kind=r.owner_kind AND o.owner=r.owner_id";
const title = "COALESCE(NULLIF(c.title,''),NULLIF(r.task_name,''),r.owner_id)";
function parseEvidence(value: unknown) {
  if (typeof value !== "string" || !value) return;
  try {
    return safePiFailureEvidence(JSON.parse(value));
  } catch {
    return;
  }
}
function row(value: SqlRow): PiOperationsRow {
  const text = (key: string) =>
    typeof value[key] === "string" ? String(value[key]) : undefined;
  return {
    id: String(value.key_id),
    ownerKind:
      value.owner_kind === "conversation" ? "conversation" : "skill_run",
    ownerId: String(value.owner_id),
    title: String(value.name).slice(0, 256),
    updatedAt: String(value.at_time),
    status: String(value.state),
    applyState: text("apply_state"),
    failureId: text("failure"),
    code: text("code"),
    stage: text("stage"),
    operation: text("event"),
    exceptionType: text("exception"),
    httpStatus: count(value.http) ?? undefined,
    evidence: parseEvidence(value.evidence),
    turnId: text("turn"),
    invocationId: text("invocation"),
    model: text("model"),
    provider: text("provider"),
    usage: count(value.tokens) ?? undefined,
    durationMs: count(value.elapsed) ?? undefined,
  };
}

const observers = new Set<() => void>();
export function subscribePiOperations(notify: () => void) {
  observers.add(notify);
  return () => observers.delete(notify);
}

export function createPiOperationsTable(getAdapter: () => SqlAdapter) {
  return {
    indexPiOperations(
      ref: PiOwnerRef,
      entries: PiTranscriptEntry[],
      rebuild = false,
      writeOwner?: () => void,
    ) {
      const db = getAdapter();
      const key = { kind: ref.kind, owner: ref.ownerId };
      const writeIndex = () => {
        if (rebuild)
          db.run(
            "DELETE FROM pi_operations WHERE kind=@kind AND owner=@owner",
            key,
          );
        const last = Number(
          db.get(
            "SELECT MAX(seq) AS n FROM pi_operations WHERE kind=@kind AND owner=@owner",
            key,
          )?.n || 0,
        );
        const start = entries[0]?.seq ?? 1;
        if (start > last + 1) throw new Error("pi_operations_gap");
        if (last && entries.length && entries[entries.length - 1].seq > last)
          db.run(
            "DELETE FROM pi_operations WHERE kind=@kind AND owner=@owner AND seq=@last AND event='checkpoint'",
            { ...key, last },
          );
        for (let i = Math.max(0, last - start + 1); i < entries.length; i++) {
          const entry = entries[i];
          if (!events.has(entry.kind) && i !== entries.length - 1) continue;
          const record = project(entry);
          if (!events.has(entry.kind)) record.event = "checkpoint";
          db.run(
            `INSERT OR REPLACE INTO pi_operations
 (kind,owner,seq,stamp,event,failure,code,stage,model,provider,turn,invocation,exception,http,tokens,elapsed,evidence) VALUES
 (@kind,@owner,@seq,@stamp,@event,NULLIF(@failure,''),NULLIF(@code,''),NULLIF(@stage,''),NULLIF(@model,''),NULLIF(@provider,''),NULLIF(@turn,''),NULLIF(@invocation,''),NULLIF(@exception,''),NULLIF(@http,''),NULLIF(@tokens,''),NULLIF(@elapsed,''),NULLIF(@evidence,''))`,
            { ...key, ...record },
          );
        }
      };
      const indexed = db.transaction(() => {
        if (!writeOwner) {
          writeIndex();
          return true;
        }
        writeOwner();
        // Dashboard indexing can be retried independently of the owner projection.
        db.run("SAVEPOINT pi_operations_projection");
        try {
          writeIndex();
          return true;
        } catch {
          db.run("ROLLBACK TO pi_operations_projection");
          return false;
        } finally {
          db.run("RELEASE pi_operations_projection");
        }
      });
      if (!indexed) return;
      for (const notify of observers) {
        try {
          notify();
        } catch {
          // A failed refresh cannot invalidate a committed projection.
        }
      }
    },
    pendingPiOperations(after: string) {
      return getAdapter().get(
        `SELECT r.owner_kind,r.owner_id,r.owner_kind||':'||r.owner_id AS key_id,
 COALESCE((SELECT MAX(seq) FROM pi_operations o WHERE ${match}),0) AS progress
 ${base} WHERE ${visible} AND r.owner_kind||':'||r.owner_id>@after AND r.last_sequence>COALESCE((SELECT MAX(seq) FROM pi_operations o WHERE ${match}),0)
 ORDER BY r.owner_kind,r.owner_id LIMIT 1`,
        { after },
      );
    },
    piOperationTimeline(item: PiOperationsRow) {
      const params: SqlParams = { kind: item.ownerKind, owner: item.ownerId };
      if (item.turnId) params.turn = item.turnId;
      return getAdapter()
        .all(
          `SELECT *, kind AS owner_kind,owner AS owner_id, stamp AS at_time,
 kind||':'||owner||':'||seq AS key_id, CASE WHEN code IS NOT NULL THEN 'failed' ELSE 'unknown' END AS state
 FROM pi_operations WHERE kind=@kind AND owner=@owner AND event!='checkpoint'
 ${item.turnId ? "AND turn=@turn" : ""} ORDER BY seq DESC LIMIT 50`,
          params,
        )
        .map((e) => row({ ...e, name: item.title }));
    },
    queryPiOperations(query: PiOperationsQuery) {
      const db = getAdapter();
      const now = new Date();
      const today = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      ).toISOString();
      const runs = query.section === "runs";
      const timestamp = runs ? "r.updated_at" : "o.stamp";
      const identifier =
        "r.owner_kind||':'||r.owner_id" + (runs ? "" : "||':'||o.seq");
      const status = runs
        ? currentStatus
        : "CASE WHEN o.code IS NOT NULL THEN 'failed' ELSE 'unknown' END";
      const rawStatus = "COALESCE(c.latest_turn_status,r.status)";
      const failedState = `(${rawStatus} IN ('failed','recovery_required','state_unknown'))`;
      const failure = runs
        ? `CASE WHEN r.apply_state='failed' THEN NULL WHEN ${failedState} THEN COALESCE(t.failure,h.failure) ELSE NULL END`
        : "o.failure";
      const code = runs
        ? `CASE WHEN r.apply_state='failed' THEN 'writeback_failed' WHEN ${failedState} THEN COALESCE(t.code,f.code,h.code) ELSE NULL END`
        : "o.code";
      const stage = runs
        ? `CASE WHEN r.apply_state='failed' THEN 'writeback' ELSE COALESCE(f.stage,h.stage) END`
        : "o.stage";
      const operation = runs
        ? `CASE WHEN r.apply_state='failed' THEN o.event WHEN ${code} IS NOT NULL THEN COALESCE(f.event,h.event,t.event,o.event) ELSE o.event END`
        : "o.event";
      const params: SqlParams = {};
      const where = [visible];
      if (query.kind) {
        where.push("r.owner_kind=@kind");
        params.kind = query.kind;
      }
      if (query.ownerId) {
        where.push("r.owner_id=@owner");
        params.owner = query.ownerId;
      }
      if (query.status) {
        where.push(status + "=@status");
        params.status = query.status;
      }
      if (query.since) {
        where.push(timestamp + ">=@since");
        params.since =
          query.since === "today"
            ? today
            : new Date(now.getTime() - 7 * 86400000).toISOString();
      }
      if (query.search) {
        params.search = query.search.toLowerCase();
        where.push(
          "instr(lower(" +
            [
              title,
              "r.owner_id",
              failure,
              "o.model",
              "o.provider",
              stage,
              "o.event",
              code,
              "o.turn",
              "o.invocation",
            ]
              .map((k) => "COALESCE(" + k + ",'')")
              .join("||' '||") +
            "),@search)>0",
        );
      }
      if (!runs)
        where.push(
          query.section === "failures"
            ? "o.code IS NOT NULL AND o.event!='turn_terminal'"
            : "o.event!='checkpoint'",
        );
      const join = runs
        ? ` LEFT JOIN pi_operations o ON ${match} AND o.seq=(SELECT MAX(x.seq) FROM pi_operations x WHERE x.kind=r.owner_kind AND x.owner=r.owner_id AND x.event!='checkpoint')
 LEFT JOIN pi_operations t ON t.kind=r.owner_kind AND t.owner=r.owner_id
 AND t.seq=(SELECT MAX(x.seq) FROM pi_operations x WHERE x.kind=r.owner_kind AND x.owner=r.owner_id
   AND (x.event='turn_terminal' OR (x.event='skill_run_outcome' AND x.failure IS NOT NULL)))
 LEFT JOIN pi_operations f ON f.kind=t.kind AND f.owner=t.owner AND f.event='failure_observed'
 AND t.failure IS NOT NULL AND f.failure=t.failure
 AND f.seq=(SELECT MAX(x.seq) FROM pi_operations x WHERE x.kind=t.kind AND x.owner=t.owner AND x.event='failure_observed' AND x.failure=t.failure)
 LEFT JOIN pi_operations h ON h.kind=t.kind AND h.owner=t.owner AND h.event='failure_observed'
 AND t.failure IS NULL AND t.code IS NULL AND t.turn IS NOT NULL AND h.turn=t.turn
 AND ${failedState} AND COALESCE(r.apply_state,'')!='failed'
 AND h.seq=(
   SELECT MAX(x.seq) FROM pi_operations x WHERE x.kind=t.kind AND x.owner=t.owner AND x.turn=t.turn
   AND x.seq<t.seq AND x.event IN ('failure_observed','tool_call_started','model_invocation_started','turn_started'))`
        : ` JOIN pi_operations o ON ${match}`;
      const from = base + join + " WHERE " + where.join(" AND ");
      const total = Number(db.get("SELECT COUNT(*) AS n" + from, params)?.n);
      const page = Math.max(1, Math.min(query.page, Math.ceil(total / 50)));
      const selection = `SELECT r.owner_kind,r.owner_id,r.apply_state,${identifier} AS key_id,${title} AS name,
 ${timestamp} AS at_time,${status} AS state,${operation} AS event,${failure} AS failure,${code} AS code,${stage} AS stage,
 ${runs ? "COALESCE(c.latest_turn_id,o.turn,t.turn,(SELECT x.turn FROM pi_operations x WHERE x.owner=r.owner_id AND x.kind=r.owner_kind AND x.turn IS NOT NULL ORDER BY x.seq DESC LIMIT 1))" : "o.turn"} AS turn,
 ${runs ? "CASE WHEN r.apply_state='failed' THEN o.invocation ELSE COALESCE(f.invocation,h.invocation,o.invocation) END" : "o.invocation"} AS invocation,
 ${runs ? "CASE WHEN r.apply_state='failed' THEN o.exception ELSE COALESCE(f.exception,h.exception) END" : "o.exception"} AS exception,
 ${runs ? "CASE WHEN r.apply_state='failed' THEN NULL ELSE COALESCE(f.http,h.http,t.http) END" : "o.http"} AS http,
 ${runs ? "CASE WHEN r.apply_state='failed' THEN NULL ELSE COALESCE(f.evidence,h.evidence,t.evidence) END" : "o.evidence"} AS evidence,
 COALESCE(o.elapsed,CAST(ROUND((julianday(o.stamp)-julianday((SELECT x.stamp FROM pi_operations x WHERE x.owner=r.owner_id AND x.kind=r.owner_kind AND x.event='turn_started' AND x.seq<=o.seq ORDER BY x.seq DESC LIMIT 1)))*86400000) AS INTEGER)) AS elapsed,
 (SELECT x.model FROM pi_operations x WHERE x.owner=r.owner_id AND x.kind=r.owner_kind AND x.model IS NOT NULL AND x.seq<=o.seq ORDER BY x.seq DESC LIMIT 1) AS model,
 (SELECT x.provider FROM pi_operations x WHERE x.owner=r.owner_id AND x.kind=r.owner_kind AND x.provider IS NOT NULL AND x.seq<=o.seq ORDER BY x.seq DESC LIMIT 1) AS provider,
 ${runs ? "(SELECT SUM(x.tokens) FROM pi_operations x WHERE x.owner=r.owner_id AND x.kind=r.owner_kind)" : "o.tokens"} AS tokens`;
      const rows = db
        .all(
          selection +
            from +
            ` ORDER BY ${timestamp} DESC,r.owner_kind,r.owner_id,o.seq DESC LIMIT 50 OFFSET @offset`,
          { ...params, offset: (page - 1) * 50 },
        )
        .map(row);
      const detail = query.detail
        ? db.get(
            selection +
              from +
              " AND (" +
              identifier +
              "=@detail OR " +
              failure +
              "=@failure) LIMIT 1",
            { ...params, detail: query.detail, failure: query.detail },
          )
        : null;
      const counts = db.get(
        `SELECT SUM(${currentStatus}='running') AS running,SUM(${currentStatus}='waiting') AS waiting ${base} WHERE ${visible}`,
      );
      const stats = db.get(
        `SELECT COUNT(CASE WHEN o.event!='turn_terminal' THEN o.code END) AS failures,SUM(o.tokens) AS tokens ${base} JOIN pi_operations o ON ${match} WHERE ${visible} AND o.stamp>=@today`,
        { today },
      );
      return {
        rows,
        detail: detail ? row(detail) : undefined,
        total,
        query: { ...query, page },
        running: Number(counts?.running || 0),
        waiting: Number(counts?.waiting || 0),
        failedToday: Number(stats?.failures || 0),
        tokensToday: count(stats?.tokens) ?? undefined,
      };
    },
  };
}
