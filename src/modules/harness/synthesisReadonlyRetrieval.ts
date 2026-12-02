import { createHash } from "node:crypto";
import {
  rebuildSynthesisRetrievalExplorerRequest,
  rebuildSynthesisRetrievalExplorerResult,
  rebuildSynthesisRetrievalState,
  SynthesisClientError,
  type SynthesisRetrievalExplorerRequest,
} from "../../../packages/synthesis-contracts/src/index";
import type { SynthesisWorkbenchRetrievalSnapshot } from "../../shared/synthesisWorkbenchWireContract";
import type { ReadonlySqliteDatabase } from "./sqliteReadonly";

function unavailable(reason: string) {
  return new SynthesisClientError("unavailable", reason, { reason });
}

export function createHarnessRetrieval(db: ReadonlySqliteDatabase) {
  let cached: SynthesisWorkbenchRetrievalSnapshot | undefined;

  function readState(): SynthesisWorkbenchRetrievalSnapshot {
    if (cached) return cached;
    const base: SynthesisWorkbenchRetrievalSnapshot = {
      enabled: false,
      status: "missing",
      activeIdentity: null,
      pendingIdentity: null,
      activeScope: null,
      pendingScope: null,
      updatedAt: null,
      publication: null,
      issues: [],
      progress: {
        totalGroups: 0,
        completedGroups: 0,
        completedFragments: 0,
        failedGroups: 0,
        missingGroups: 0,
      },
      connections: [],
      primaryConnectionId: null,
      fallbackConnectionIds: [],
      maintenance: null,
      queryServiceStatus: "unavailable",
    };
    try {
      const exists = db.get(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='synt_retrieval_state'",
      );
      const state =
        exists &&
        db.get("SELECT * FROM synt_retrieval_state WHERE singleton_id=1");
      if (!state) return (cached = base);
      const pub = String(
        state.pending_publication_id || state.active_publication_id || "",
      );
      const counts = db.get(
        `SELECT count(*) totalGroups, count(*) FILTER (WHERE status='ready') completedGroups,
        count(*) FILTER (WHERE status='failed') failedGroups, count(*) FILTER (WHERE status='missing') missingGroups,
        (SELECT count(*) FROM synt_retrieval_fragment WHERE publication_id=@pub) completedFragments
        FROM synt_retrieval_group WHERE publication_id=@pub`,
        { pub },
      );
      const decode = (value: unknown) =>
        value ? JSON.parse(String(value)) : null;
      const durable = rebuildSynthesisRetrievalState({
        enabled: Boolean(state.enabled),
        status: state.status,
        activeIdentity: decode(state.active_identity_json),
        pendingIdentity: decode(state.pending_identity_json),
        activeScope: decode(state.active_scope_json),
        pendingScope: decode(state.pending_scope_json),
        publication: state.active_publication_id || null,
        updatedAt: state.updated_at || null,
        progress: counts,
        issues: [],
      });
      return (cached = { ...base, ...durable });
    } catch {
      return (cached = {
        ...base,
        stateReadFailed: true,
        issues: [
          { code: "vector_unavailable", sourceKind: null, affectedCount: 0 },
        ],
      });
    }
  }

  function explore(input: SynthesisRetrievalExplorerRequest) {
    const request = rebuildSynthesisRetrievalExplorerRequest(input);
    const publication = readState().publication;
    if (!publication) throw unavailable("retrieval_index_missing");
    if (request.operation === "search") throw unavailable("vector_unavailable");
    if (request.publication && request.publication !== publication)
      throw unavailable("basis_mismatch");
    if (request.operation === "fragments") {
      // The database stores ranges and vectors. Rendering text requires a verified current source.
      return rebuildSynthesisRetrievalExplorerResult({
        operation: "fragments",
        publication,
        rows: [],
        nextCursor: null,
        limited: true,
        issues: ["source_unavailable"],
      });
    }
    const {
      libraryId = null,
      sourceKind = null,
      status = null,
      limit = 25,
    } = request;
    const prefix =
      createHash("sha256")
        .update(
          JSON.stringify([publication, libraryId, sourceKind, status, limit]),
        )
        .digest("hex") + "/";
    if (request.cursor && !request.cursor.startsWith(prefix))
      throw unavailable("basis_mismatch");
    const raw = db.all(
      `
      WITH matched AS (
        SELECT g.item_identity, min(json_extract(g.source_json,'$.topicId')) topic,
          count(*) sourceCount,
          sum((SELECT count(*) FROM synt_retrieval_fragment f WHERE f.publication_id=g.publication_id AND f.item_identity=g.item_identity AND f.group_id=g.group_id)) fragmentCount,
          CASE WHEN max(status='failed') THEN 'failed' WHEN max(status='missing') THEN 'missing'
               WHEN max(status='suspended') THEN 'suspended' ELSE 'ready' END groupStatus
        FROM synt_retrieval_group g WHERE g.publication_id=@publication AND g.item_identity>@afterKey
          AND (@libraryId IS NULL OR g.library_id=@libraryId)
          AND (@sourceKind IS NULL OR json_extract(g.source_json,'$.kind')=@sourceKind)
          AND (@status IS NULL OR g.status=@status)
        GROUP BY g.item_identity ORDER BY g.item_identity LIMIT @fetchLimit
      )
      SELECT m.*, coalesce(nullif(substr(t.title,1,1024),''),nullif(substr(s.title,1,1024),''),m.topic,m.item_identity) title
      FROM matched m LEFT JOIN synt_reference_source s ON s.paper_ref=m.item_identity
      LEFT JOIN synt_topic_application_state t ON t.topic_id=m.topic ORDER BY m.item_identity
    `,
      {
        publication,
        libraryId,
        sourceKind,
        status,
        afterKey: request.cursor?.slice(prefix.length) || "",
        fetchLimit: limit + 1,
      },
    );
    const rows = raw.slice(0, limit).map((row) => {
      const identity = String(row.item_identity);
      const paper = /^(\d+):([A-Z0-9]{8})$/.exec(identity);
      return {
        identity,
        title: row.title,
        status: row.groupStatus,
        sourceCount: row.sourceCount,
        fragmentCount: row.fragmentCount,
        ...(row.topic
          ? { topicId: row.topic }
          : paper
            ? { itemRef: { libraryId: Number(paper[1]), key: paper[2] } }
            : {}),
      };
    });
    return rebuildSynthesisRetrievalExplorerResult({
      operation: "browse",
      publication,
      rows,
      limited: false,
      issues: [],
      nextCursor: raw.length > limit ? prefix + rows[limit - 1].identity : null,
    });
  }
  return { readState, explore };
}
