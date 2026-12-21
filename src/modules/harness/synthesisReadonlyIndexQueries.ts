import {
  hashSynthesisContractCanonicalJson,
  SynthesisClientError,
  type SynthesisReferenceIndexRow,
  type SynthesisReferenceInstanceRow,
  type SynthesisWorkbenchIndexRegistry,
  type SynthesisWorkbenchReadState,
} from "../../../packages/synthesis-contracts/src";
import type { ReadonlySqliteDatabase } from "./sqliteReadonly";
import type { createZoteroReadonlyHostReadPort } from "./zoteroReadonlyLibraryAdapter";

type IndexSources = Awaited<
  ReturnType<typeof createZoteroReadonlyHostReadPort>
>["indexSources"];
type Source = ReturnType<IndexSources["page"]>[number] & {
  metadata_hash?: string;
  updated_at?: string;
};
const artifactTypes = [
  "digest",
  "references",
  "citation_analysis",
  "literature_score",
];

// All queries run against the same immutable pair of SQLite snapshots.
export function createReadonlyIndexQueries(
  db: ReadonlySqliteDatabase,
  libraryId: number,
  host?: IndexSources,
) {
  const tables = new Set(
    db
      .all("SELECT name FROM sqlite_master WHERE type='table'")
      .map((row) => row.name),
  );
  const revision =
    tables.has("synt_schema_meta") &&
    db.get(
      "SELECT value FROM synt_schema_meta WHERE key='workbench_index_revision'",
    )?.value;
  const sourceSql =
    "SELECT paper_ref, library_id, item_key, title, year, metadata_hash, updated_at FROM synt_reference_source WHERE library_id=@libraryId";
  const keyList = (refs: string[]) =>
    Object.fromEntries(refs.map((ref, i) => ["ref" + i, ref]));
  const placeholders = (refs: string[]) =>
    refs.map((_, i) => "@ref" + i).join(",");
  function sources(
    refs: string[] | undefined,
    cursor: string,
    limit: number,
  ): Source[] {
    if (refs && !refs.length) return [];
    if (host) return refs ? host.byRefs(refs) : host.page(cursor, limit);
    if (!tables.has("synt_reference_source")) return [];
    const rows = refs
      ? db.all(sourceSql + " AND paper_ref IN (" + placeholders(refs) + ")", {
          libraryId,
          ...keyList(refs),
        })
      : db.all(
          sourceSql + " AND paper_ref>@cursor ORDER BY paper_ref LIMIT @limit",
          { libraryId, cursor, limit },
        );
    return rows.map((row) => ({
      paper_ref: String(row.paper_ref),
      library_id: Number(row.library_id),
      item_key: String(row.item_key),
      title: String(row.title),
      year: String(row.year),
      metadata_hash: String(row.metadata_hash),
      updated_at: String(row.updated_at),
    }));
  }

  function referenceFacts(
    parents: Source[],
    state: SynthesisWorkbenchReadState["registry"],
    details: boolean,
  ) {
    const counts = new Map<
      string,
      { count: number; unbound: number; matches: number }
    >();
    const references = new Map<string, SynthesisReferenceInstanceRow[]>();
    if (!parents.length || !tables.has("synt_reference_raw"))
      return { counts, references };
    const parentRefs = parents.map((row) => row.paper_ref);
    const search = state.search || "";
    const parentMatches = parents
      .filter((row) =>
        [row.title, row.paper_ref].join(" ").toLowerCase().includes(search),
      )
      .map((row) => row.paper_ref);
    // Follow the canonical redirect chain before assigning the current binding.
    const hasRedirect = tables.has("synt_reference_redirect");
    const hasBinding = tables.has("synt_reference_binding");
    const keys = placeholders(parentRefs);
    const parentParams = Object.fromEntries(
      parentMatches.map((ref, i) => ["matched" + i, ref]),
    );
    const query = `WITH RECURSIVE raw AS MATERIALIZED (
        SELECT * FROM synt_reference_raw WHERE source_ref IN (${keys})),
      chain(original,id) AS (
        SELECT DISTINCT canonical_reference_id,canonical_reference_id FROM raw
        ${hasRedirect ? "UNION SELECT c.original,r.to_canonical_reference_id FROM chain c JOIN synt_reference_redirect r ON r.from_canonical_reference_id=c.id" : ""}),
      effective AS (
        SELECT original,id FROM chain c ${hasRedirect ? "WHERE NOT EXISTS (SELECT 1 FROM synt_reference_redirect r WHERE r.from_canonical_reference_id=c.id)" : ""}),
      facts AS (
        SELECT r.*, e.id effective_id, ${hasBinding ? "b.status binding_status,b.confidence,CAST(b.library_id AS TEXT)||':'||b.item_key target" : "NULL binding_status,NULL confidence,NULL target"}
        FROM raw r LEFT JOIN effective e ON e.original=r.canonical_reference_id
        ${hasBinding ? "LEFT JOIN synt_reference_binding b ON b.binding_id=(SELECT binding_id FROM synt_reference_binding WHERE canonical_reference_id=e.id AND status!='revoked' ORDER BY binding_id DESC LIMIT 1)" : ""}),
      matched AS (
        SELECT f.*, ${tables.has("synt_reference_source") ? "s.title" : "NULL"} target_title,
          ((@binding='all' OR coalesce(binding_status,'unbound')=@binding) AND
           (@search='' OR ${
             parentMatches.length
               ? "source_ref IN (" +
                 Object.keys(parentParams)
                   .map((k) => "@" + k)
                   .join(",") +
                 ") OR "
               : ""
           }
            instr(lower(parsed_title||' '||raw_reference||' '||coalesce(target,'')||' '||raw_reference_id
              ${tables.has("synt_reference_source") ? "||' '||coalesce(s.title,'')" : ""}),@search)>0)) hit
        FROM facts f ${tables.has("synt_reference_source") ? "LEFT JOIN synt_reference_source s ON s.paper_ref=f.target" : ""}) `;
    const params = {
      ...keyList(parentRefs),
      ...parentParams,
      binding:
        state.scope === "referenced" ? state.bindingStatus || "all" : "all",
      search,
    };
    for (const row of db.all(
      query +
        "SELECT source_ref,count(*) n,sum(binding_status IS NULL) unbound,sum(hit) hits,min(effective_id IS NOT NULL) resolved FROM matched GROUP BY source_ref",
      params,
    )) {
      if (!row.resolved) throw new Error("Invalid reference redirect chain");
      counts.set(String(row.source_ref), {
        count: Number(row.n),
        unbound: Number(row.unbound),
        matches: Number(row.hits),
      });
    }
    if (details) {
      for (const row of db.all(
        query +
          "SELECT * FROM matched " +
          (state.scope === "referenced" ? "WHERE hit " : "") +
          "ORDER BY source_ref,reference_index,raw_reference_id",
        params,
      )) {
        const ref = String(row.source_ref);
        const entries = references.get(ref) || [];
        entries.push({
          reference_instance_id: String(row.raw_reference_id),
          reference_index: Number(row.reference_index),
          title: String(row.parsed_title || row.raw_reference || ""),
          year: String(row.year || ""),
          raw_reference: String(row.raw_reference || ""),
          binding_status: String(
            row.binding_status || "unbound",
          ) as SynthesisReferenceInstanceRow["binding_status"],
          target_binding: row.target ? "library" : "none",
          target_paper_ref: String(row.target || ""),
          target_literature_item_id: String(row.target || ""),
          target_title: String(row.target_title || ""),
          confidence: String(row.confidence || ""),
        });
        references.set(ref, entries);
      }
    }
    return { counts, references };
  }

  return (
    state: SynthesisWorkbenchReadState,
  ): Omit<SynthesisWorkbenchIndexRegistry, "cacheStatus"> => {
    const query = state.registry;
    const projection = query.projection || "summary";
    const basis = JSON.stringify([
      libraryId,
      revision || "0",
      query.scope,
      query.search || "",
      query.bindingStatus || "all",
      query.artifactCoverage || "all",
    ]);
    if (query.expectedBasis && query.expectedBasis !== basis)
      throw new SynthesisClientError("conflict", "Index basis changed", {
        reason: "basis_mismatch",
      });
    const cursor = query.cursor || "";
    const limit = Math.min(25, query.limit || 25);
    const fetched = sources(query.sourceRefs, cursor, limit + 1);
    const hasMore = !query.sourceRefs && fetched.length > limit;
    const parents = query.sourceRefs ? fetched : fetched.slice(0, limit);
    const search = query.search || "";
    const needRefs =
      projection !== "matches" ||
      query.scope === "referenced" ||
      Boolean(search);
    const facts = needRefs
      ? referenceFacts(parents, query, projection === "references")
      : undefined;
    const needCoverage =
      projection !== "matches" ||
      (query.artifactCoverage && query.artifactCoverage !== "all");
    const refs = parents.map((p) => p.paper_ref);
    const available = new Map<string, Set<string>>();
    if (needCoverage && refs.length && tables.has("synt_reference_artifact")) {
      for (const row of db.all(
        "SELECT paper_ref,artifact_type FROM synt_reference_artifact WHERE status='available' AND paper_ref IN (" +
          placeholders(refs) +
          ")",
        keyList(refs),
      )) {
        const key = String(row.paper_ref);
        const set = available.get(key) || new Set<string>();
        set.add(String(row.artifact_type));
        available.set(key, set);
      }
    }
    const matchedSourceRefs: string[] = [];
    const rows: SynthesisReferenceIndexRow[] = [];
    for (const p of parents) {
      const counts = facts?.counts.get(p.paper_ref);
      const missing = artifactTypes.filter(
        (t) => !available.get(p.paper_ref)?.has(t),
      );
      const coverage = !missing.length
        ? "complete"
        : missing.length === artifactTypes.length
          ? "missing"
          : "partial";
      if (query.scope === "referenced" && !counts?.matches) continue;
      if (
        query.scope === "library" &&
        search &&
        ![p.title, p.paper_ref, p.year]
          .join(" ")
          .toLowerCase()
          .includes(search) &&
        !counts?.matches
      )
        continue;
      if (
        query.artifactCoverage &&
        query.artifactCoverage !== "all" &&
        coverage !== query.artifactCoverage
      )
        continue;
      matchedSourceRefs.push(p.paper_ref);
      if (projection === "matches") continue;
      rows.push({
        ...p,
        metadata_hash:
          p.metadata_hash ||
          hashSynthesisContractCanonicalJson({
            libraryId: p.library_id,
            key: p.item_key,
            title: p.title,
            year: p.year,
          }),
        updated_at: p.updated_at || "",
        artifactCoverage: coverage,
        missing_artifacts: missing,
        reference_count: counts?.count || 0,
        unbound_reference_count: counts?.unbound || 0,
        ...(projection === "references"
          ? { references: facts?.references.get(p.paper_ref) || [] }
          : {}),
      });
    }
    return {
      rows,
      ...(projection === "matches" ? { matchedSourceRefs } : {}),
      page: {
        cursor,
        nextCursor: hasMore ? parents[parents.length - 1].paper_ref : "",
        hasMore,
        returned: matchedSourceRefs.length,
        limit,
        total: null,
        basis,
      },
    };
  };
}
