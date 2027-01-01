from __future__ import annotations

import json
import math
import re
import sqlite3
import unicodedata
import hashlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from host_rest import call_host, host_health, materialize_export


SKILL_ID = "export-research-bundle"
DB_RELATIVE_PATH = Path("runtime/export-research-bundle.sqlite")
STAGES = [
    "stage_00_runtime_setup",
    "stage_10_intent_query_plan",
    "stage_20_discovery_collect",
    "stage_30_topic_assessment",
    "stage_40_evidence_prepare",
    "stage_50_paper_assessment",
    "stage_60_enrich_and_select",
    "stage_70_render_result",
]
RELATED_THRESHOLD = 0.45
ASSESSMENT_BATCH_SIZE = 20
LIBRARY_LIST_PAGE_SIZE = 50
LIBRARY_LIST_MAX_PAGES = 2
LIBRARY_ANCHOR_BUDGET = 24
PARAMETER_SCHEMA_PATH = Path(__file__).resolve().parents[1] / "assets/parameter.schema.json"
PAPER_REF_PATTERN = re.compile(r"^[1-9][0-9]*:[A-Za-z0-9]+$")


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def clean(value: Any) -> str:
    return str(value or "").strip()


def posix(path: Path) -> str:
    return path.resolve().as_posix()


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def read_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def run_root_from_db(db_path: str | Path) -> Path:
    resolved = Path(db_path).resolve()
    if resolved.parent.name != "runtime":
        raise ValueError("database must be located directly under the run runtime directory")
    return resolved.parent.parent


def connect(db_path: str | Path) -> sqlite3.Connection:
    path = Path(db_path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def initialize_db(db_path: str | Path) -> sqlite3.Connection:
    conn = connect(db_path)
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stage_state (
          stage_id TEXT PRIMARY KEY,
          status TEXT NOT NULL,
          result_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS queries (
          query_text TEXT PRIMARY KEY,
          focus TEXT NOT NULL,
          ordinal INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS topic_candidates (
          topic_id TEXT PRIMARY KEY,
          row_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS selected_topics (
          topic_id TEXT PRIMARY KEY,
          relevance REAL NOT NULL,
          reason TEXT NOT NULL,
          source_paper_refs_json TEXT NOT NULL DEFAULT '[]'
        );
        CREATE TABLE IF NOT EXISTS paper_candidates (
          paper_ref TEXT PRIMARY KEY,
          metadata_json TEXT NOT NULL,
          sources_json TEXT NOT NULL,
          topic_ids_json TEXT NOT NULL,
          digest_path TEXT NOT NULL DEFAULT '',
          abstract_text TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS paper_assessments (
          paper_ref TEXT PRIMARY KEY,
          batch_id TEXT NOT NULL,
          semantic_relevance REAL NOT NULL,
          matched_topic_ids_json TEXT NOT NULL,
          reason TEXT NOT NULL,
          evidence_basis_json TEXT NOT NULL,
          caveats_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS graph_metrics (
          paper_ref TEXT PRIMARY KEY,
          graph_available INTEGER NOT NULL,
          graph_status TEXT NOT NULL,
          graph_hash TEXT NOT NULL,
          metric_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS material_readiness (
          paper_ref TEXT PRIMARY KEY,
          readiness REAL NOT NULL,
          evidence_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS diagnostics (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          severity TEXT NOT NULL,
          code TEXT NOT NULL,
          message TEXT NOT NULL,
          details_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS action_receipts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          stage_id TEXT NOT NULL,
          action TEXT NOT NULL,
          status TEXT NOT NULL,
          details_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    return conn


def set_meta(conn: sqlite3.Connection, key: str, value: Any) -> None:
    conn.execute(
        "INSERT INTO meta(key, value_json) VALUES(?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json",
        (key, json.dumps(value, ensure_ascii=False, sort_keys=True)),
    )
    conn.commit()


def get_meta(conn: sqlite3.Connection, key: str, default: Any = None) -> Any:
    row = conn.execute("SELECT value_json FROM meta WHERE key=?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def record_stage(
    conn: sqlite3.Connection,
    stage_id: str,
    result: dict[str, Any],
    *,
    status: str = "completed",
) -> None:
    if status not in {"completed", "skipped"}:
        raise ValueError("stage status must be completed or skipped")
    conn.execute(
        "INSERT INTO stage_state(stage_id,status,result_json,updated_at) VALUES(?,?,?,?) "
        "ON CONFLICT(stage_id) DO UPDATE SET status=excluded.status,result_json=excluded.result_json,updated_at=excluded.updated_at",
        (
            stage_id,
            status,
            json.dumps(result, ensure_ascii=False, sort_keys=True),
            utc_now(),
        ),
    )
    conn.commit()


def record_receipt(
    conn: sqlite3.Connection,
    stage_id: str,
    action: str,
    status: str,
    details: Any,
) -> None:
    conn.execute(
        "INSERT INTO action_receipts(stage_id,action,status,details_json,created_at) VALUES(?,?,?,?,?)",
        (
            stage_id,
            action,
            status,
            json.dumps(details, ensure_ascii=False, sort_keys=True),
            utc_now(),
        ),
    )
    conn.commit()


def add_diagnostic(
    conn: sqlite3.Connection,
    code: str,
    message: str,
    *,
    severity: str = "warning",
    details: Any = None,
) -> None:
    conn.execute(
        "INSERT INTO diagnostics(severity,code,message,details_json,created_at) VALUES(?,?,?,?,?)",
        (
            severity,
            code,
            message,
            json.dumps(details or {}, ensure_ascii=False, sort_keys=True),
            utc_now(),
        ),
    )
    conn.commit()


def diagnostics(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    return [
        {
            "severity": row["severity"],
            "code": row["code"],
            "message": row["message"],
            "details": json.loads(row["details_json"]),
        }
        for row in conn.execute(
            "SELECT severity,code,message,details_json FROM diagnostics ORDER BY id"
        )
    ]


def completed_stages(conn: sqlite3.Connection) -> set[str]:
    return {
        str(row[0])
        for row in conn.execute(
            "SELECT stage_id FROM stage_state WHERE status IN ('completed','skipped')"
        )
    }


def load_input(run_root: Path, input_path: str | None) -> dict[str, Any]:
    candidates: list[Path] = []
    if input_path:
        candidates.append(Path(input_path) if Path(input_path).is_absolute() else run_root / input_path)
    candidates.append(run_root / "runtime/input.json")
    roots = [run_root / ".audit", run_root / ".acp"]
    for root in roots:
        attempts = {}
        for path in root.glob("*/input_manifest.json"):
            name, _, index = path.parent.name.rpartition(".")
            if name == SKILL_ID and index.isdecimal():
                attempts[int(index)] = path
        if attempts:
            candidates.append(attempts[max(attempts)])
            break
    else:
        for root in roots:
            candidates.extend(sorted(root.glob("*/input_manifest.json")))
    seen: set[Path] = set()
    for candidate in candidates:
        resolved = candidate.resolve()
        if resolved in seen:
            continue
        seen.add(resolved)
        value = read_json(resolved, None)
        if isinstance(value, dict):
            return value
    return {}


def input_parameters(value: dict[str, Any]) -> dict[str, Any]:
    for source in [
        value.get("parameter"),
        value.get("parameters"),
        (value.get("request") or {}).get("parameter") if isinstance(value.get("request"), dict) else None,
        value,
    ]:
        if isinstance(source, dict) and (source.get("paperTitle") or source.get("researchContent")):
            return source
    return {}


def normalize_intent_and_limits(
    parameters: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, int]]:
    title = clean(parameters.get("paperTitle"))
    content = clean(parameters.get("researchContent"))
    if not title or not content:
        raise ValueError("paperTitle and researchContent are required")

    properties = read_json(PARAMETER_SCHEMA_PATH, {}).get("properties", {})

    def bounded(name: str) -> int:
        contract = properties.get(name)
        if not isinstance(contract, dict):
            raise ValueError(f"parameter schema is missing {name}")
        fallback = contract.get("default")
        minimum = contract.get("minimum")
        maximum = contract.get("maximum")
        if not all(
            isinstance(value, int) and not isinstance(value, bool)
            for value in (fallback, minimum, maximum)
        ) or not minimum <= fallback <= maximum:
            raise ValueError(f"parameter schema has an invalid integer contract for {name}")
        raw = parameters.get(name, fallback)
        if isinstance(raw, bool):
            raise ValueError(f"{name} must be an integer")
        try:
            parsed = int(raw)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"{name} must be an integer") from exc
        return min(maximum, max(minimum, parsed))

    intent = {
        "paper_title": title,
        "article_type": clean(parameters.get("articleType")) or "original research",
        "research_content": content,
    }
    limits = {
        "max_topics": bounded("maxTopics"),
        "max_core_papers": bounded("maxCorePapers"),
        "max_related_papers": bounded("maxRelatedPapers"),
    }
    return intent, limits


def run_bridge_args(
    run_root: Path,
    command: list[str],
    call_name: str,
) -> Any:
    if command == ["bridge", "status"]:
        return host_health()
    payload: dict[str, Any] = {}
    if command[:3] == ["library", "item", "get"]:
        payload = {"key": command[command.index("--key") + 1], "libraryId": int(command[command.index("--library-id") + 1])}
    return call_host(_capability(command), payload, run_root=run_root)


def run_bridge_query(
    run_root: Path,
    command: list[str],
    query: dict[str, Any],
    call_name: str,
) -> Any:
    return call_host(_capability(command), query, run_root=run_root)


def _capability(command: list[str]) -> str:
    return {
        "synthesis topic list": "topics.list",
        "synthesis topic get-context": "topics.get_context",
        "library items list": "library.list_items",
        "synthesis index reference get": "reference_index.get",
        "synthesis artifact manifest": "paper_artifacts.get_manifest",
        "synthesis graph metrics": "citation_graph.get_metrics",
        "synthesis artifact export-filtered": "paper_artifacts.export_filtered",
        "library readiness audit": "library.readiness_audit",
        "library item get": "library.get_item_detail",
    }[" ".join(command)]


def next_page_cursor(data: Any, current_cursor: str | None) -> str | None:
    if not isinstance(data, dict) or not isinstance(data.get("hasMore"), bool):
        raise RuntimeError("Host Bridge returned a malformed page")
    if data["hasMore"] is False:
        return None
    next_cursor = data.get("nextCursor")
    if not next_cursor or next_cursor == current_cursor:
        raise RuntimeError("Host Bridge paged response declared hasMore without a new nextCursor")
    if not isinstance(next_cursor, str):
        raise RuntimeError("Host Bridge paged response returned a non-string cursor")
    return next_cursor


def page_topic_inventory(run_root: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    cursor: str | None = None
    seen_cursors: set[str] = set()
    seen_topics: set[str] = set()
    page = 0
    while True:
        query: dict[str, Any] = {"limit": 100}
        if cursor is not None:
            query["cursor"] = cursor
        data = run_bridge_query(
            run_root,
            ["synthesis", "topic", "list"],
            query,
            f"stage20-topic-list-{page + 1}",
        )
        if not isinstance(data, dict) or not isinstance(data.get("topics"), list):
            raise RuntimeError("Topic listing returned a malformed page")
        if data.get("returned", len(data["topics"])) != len(data["topics"]):
            raise RuntimeError("Topic listing returned an inconsistent row count")
        page_rows = [entry for entry in data["topics"] if isinstance(entry, dict)]
        if len(page_rows) != len(data["topics"]):
            raise RuntimeError("Topic listing returned a malformed Topic row")
        page_ids = [clean(entry.get("topic_id", entry.get("topicId", entry.get("id")))) for entry in page_rows]
        if any(not topic_id for topic_id in page_ids) or seen_topics.intersection(page_ids) or len(set(page_ids)) != len(page_ids):
            raise RuntimeError("Topic listing repeated or omitted Topic identity")
        seen_topics.update(page_ids)
        rows.extend(page_rows)
        next_cursor = next_page_cursor(data, cursor)
        if next_cursor is None:
            break
        if next_cursor in seen_cursors:
            raise RuntimeError("Topic listing cursor cycle detected")
        seen_cursors.add(next_cursor)
        cursor = next_cursor
        page += 1
    return rows


def canonical_paper_ref(value: Any) -> str:
    ref = clean(value)
    return ref if PAPER_REF_PATTERN.fullmatch(ref) else ""


def paper_ref_from_row(row: dict[str, Any]) -> str:
    ref = row.get("ref")
    if not isinstance(ref, dict):
        return ""
    key = clean(ref.get("key"))
    library = ref.get("libraryId")
    try:
        library_id = int(library)
    except (TypeError, ValueError):
        return ""
    return canonical_paper_ref(f"{library_id}:{key}") if library_id > 0 and key else ""


def collect_topic_source_paper_refs(value: list[Any]) -> tuple[set[str], int]:
    refs: set[str] = set()
    invalid_count = 0
    for entry in value:
        ref = (
            canonical_paper_ref(entry.get("paper_ref"))
            if isinstance(entry, dict)
            else ""
        )
        if ref:
            refs.add(ref)
        else:
            invalid_count += 1
    return refs, invalid_count


def normalize_anchor(value: Any) -> str:
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).split())


def upsert_candidate(
    candidates: dict[str, dict[str, Any]],
    paper_ref: str,
    *,
    metadata: dict[str, Any] | None = None,
    source: str,
    topic_id: str = "",
) -> None:
    if not paper_ref:
        return
    entry = candidates.setdefault(
        paper_ref,
        {"paper_ref": paper_ref, "metadata": {}, "sources": [], "topic_ids": []},
    )
    if metadata:
        entry["metadata"] = {**entry["metadata"], **metadata}
    if source not in entry["sources"]:
        entry["sources"].append(source)
    if topic_id and topic_id not in entry["topic_ids"]:
        entry["topic_ids"].append(topic_id)


def save_candidates(conn: sqlite3.Connection, candidates: Iterable[dict[str, Any]]) -> None:
    conn.execute("DELETE FROM paper_candidates")
    for row in candidates:
        conn.execute(
            "INSERT INTO paper_candidates(paper_ref,metadata_json,sources_json,topic_ids_json,digest_path,abstract_text) VALUES(?,?,?,?,?,?)",
            (
                row["paper_ref"],
                json.dumps(row.get("metadata") or {}, ensure_ascii=False, sort_keys=True),
                json.dumps(sorted(set(row.get("sources") or [])), ensure_ascii=False),
                json.dumps(sorted(set(row.get("topic_ids") or [])), ensure_ascii=False),
                clean(row.get("digest_path")),
                clean(row.get("abstract_text")),
            ),
        )
    conn.commit()


def load_candidates(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    return [
        {
            "paper_ref": row["paper_ref"],
            "metadata": json.loads(row["metadata_json"]),
            "sources": json.loads(row["sources_json"]),
            "topic_ids": json.loads(row["topic_ids_json"]),
            "digest_path": row["digest_path"],
            "abstract_text": row["abstract_text"],
        }
        for row in conn.execute("SELECT * FROM paper_candidates ORDER BY paper_ref")
    ]


def render_resume_view(conn: sqlite3.Connection, run_root: Path) -> None:
    completed = completed_stages(conn)
    intent = get_meta(conn, "intent", {})
    selected = [dict(row) for row in conn.execute("SELECT topic_id,relevance,reason FROM selected_topics ORDER BY relevance DESC, topic_id")]
    candidate_count = conn.execute("SELECT COUNT(*) FROM paper_candidates").fetchone()[0]
    assessed_count = conn.execute("SELECT COUNT(*) FROM paper_assessments").fetchone()[0]
    body = [
        "# Export Research Bundle Resume",
        "",
        f"- Title: {intent.get('paper_title', '')}",
        f"- Completed stages: {', '.join(stage for stage in STAGES if stage in completed) or 'none'}",
        f"- Selected topics: {len(selected)}",
        f"- Paper candidates: {candidate_count}",
        f"- Assessed papers: {assessed_count}",
        "",
        "SQLite is the runtime source of truth. Do not edit this view.",
    ]
    path = run_root / "runtime/views/01-resume.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(body) + "\n", encoding="utf-8")


def write_canceled(run_root: Path, reason: str, message: str) -> dict[str, Any]:
    result = {
        "kind": "research_bundle_canceled",
        "status": "canceled",
        "reason": reason,
        "message": message,
    }
    write_json(run_root / "result/export-research-bundle-artifacts.json", {})
    write_json(run_root / "export-research-bundle.result.json", result)
    return result


def run_stage_00(conn: sqlite3.Connection, run_root: Path, input_path: str | None) -> dict[str, Any]:
    try:
        intent, limits = normalize_intent_and_limits(input_parameters(load_input(run_root, input_path)))
    except ValueError as exc:
        result = write_canceled(run_root, "invalid_input", str(exc))
        set_meta(conn, "final_output", result)
        record_stage(conn, "stage_00_runtime_setup", {"status": "canceled"})
        return result
    set_meta(conn, "intent", intent)
    set_meta(conn, "limits", limits)
    set_meta(
        conn,
        "runtime_policy",
        {
            "related_threshold": RELATED_THRESHOLD,
            "assessment_batch_size": ASSESSMENT_BATCH_SIZE,
            "candidate_budget": min(250, max(50, 2 * limits["max_related_papers"])),
        },
    )
    try:
        status = run_bridge_args(run_root, ["bridge", "status"], "stage00-bridge-status")
    except Exception as exc:  # noqa: BLE001
        add_diagnostic(conn, "host_bridge_unavailable", str(exc), severity="error")
        result = write_canceled(
            run_root,
            "host_unavailable",
            "Required Zotero Host Bridge access is unavailable.",
        )
        set_meta(conn, "final_output", result)
        record_stage(conn, "stage_00_runtime_setup", {"status": "canceled"})
        return result
    result = {"status": "ready", "intent": intent, "limits": limits, "bridge": status}
    record_stage(conn, "stage_00_runtime_setup", result)
    render_resume_view(conn, run_root)
    return result


def require_finite(value: Any, label: str) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a number") from exc
    if not math.isfinite(parsed) or parsed < 0 or parsed > 1:
        raise ValueError(f"{label} must be finite and between 0 and 1")
    return parsed


def submit_stage_10(conn: sqlite3.Connection, run_root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    dimensions = payload.get("research_dimensions")
    queries = payload.get("queries")
    if not isinstance(dimensions, list) or not 1 <= len(dimensions) <= 12:
        raise ValueError("research_dimensions must contain 1-12 entries")
    normalized_dimensions = [clean(value) for value in dimensions]
    if any(not value for value in normalized_dimensions) or len(set(normalized_dimensions)) != len(normalized_dimensions):
        raise ValueError("research_dimensions must be unique non-empty strings")
    if not isinstance(queries, list) or not 2 <= len(queries) <= 8:
        raise ValueError("queries must contain 2-8 entries")
    normalized_queries: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in queries:
        if not isinstance(entry, dict):
            raise ValueError("each query must be an object")
        query = normalize_anchor(entry.get("query"))
        focus = clean(entry.get("focus"))
        if not query or not focus or len(query) > 500:
            raise ValueError("each query requires query and focus")
        key = query.casefold()
        if key in seen:
            raise ValueError("queries must be unique")
        seen.add(key)
        fallback_queries = entry.get("fallback_queries")
        if not isinstance(fallback_queries, list) or not 1 <= len(fallback_queries) <= 3:
            raise ValueError("each query requires 1-3 fallback_queries")
        normalized_fallbacks: list[str] = []
        local_seen = {key}
        for fallback in fallback_queries:
            anchor = normalize_anchor(fallback)
            anchor_key = anchor.casefold()
            if not anchor or len(anchor) > 500 or anchor_key in local_seen:
                raise ValueError("fallback_queries must be unique non-empty anchors")
            local_seen.add(anchor_key)
            normalized_fallbacks.append(anchor)
        normalized_queries.append(
            {
                "query": query,
                "focus": focus,
                "fallback_queries": normalized_fallbacks,
            }
        )
    conn.execute("DELETE FROM queries")
    for index, row in enumerate(normalized_queries):
        conn.execute("INSERT INTO queries VALUES(?,?,?)", (row["query"], row["focus"], index))
    conn.commit()
    plan = {"research_dimensions": normalized_dimensions, "queries": normalized_queries}
    set_meta(conn, "query_plan", plan)
    record_stage(conn, "stage_10_intent_query_plan", plan)
    write_json(run_root / "runtime/views/02-query-plan.json", plan)
    render_resume_view(conn, run_root)
    return plan


def run_stage_20(conn: sqlite3.Connection, run_root: Path) -> dict[str, Any]:
    inventory_status = "ready"
    try:
        topics = page_topic_inventory(run_root)
    except Exception as exc:  # noqa: BLE001
        topics = []
        inventory_status = "unavailable"
        add_diagnostic(conn, "topic_inventory_unavailable", str(exc))
    conn.execute("DELETE FROM topic_candidates")
    for topic in topics:
        topic_id = clean(topic.get("topic_id") or topic.get("topicId") or topic.get("id"))
        if topic_id:
            conn.execute(
                "INSERT OR REPLACE INTO topic_candidates VALUES(?,?)",
                (topic_id, json.dumps(topic, ensure_ascii=False, sort_keys=True)),
            )
    set_meta(conn, "search_candidates", [])
    topic_rows = [
        json.loads(row[0])
        for row in conn.execute(
            "SELECT row_json FROM topic_candidates ORDER BY topic_id"
        )
    ]
    write_json(
        run_root / "runtime/views/03-topic-candidates.json", {"topics": topic_rows}
    )
    set_meta(conn, "topic_inventory_status", inventory_status)
    result = {
        "topic_count": len(topic_rows),
        "topic_inventory_status": inventory_status,
    }
    record_stage(conn, "stage_20_discovery_collect", result)
    limits = get_meta(conn, "limits", {})
    if int(limits.get("max_topics", 5)) == 0 or not topic_rows:
        conn.execute("DELETE FROM selected_topics")
        conn.commit()
        record_stage(
            conn,
            "stage_30_topic_assessment",
            {"topics": [], "automatic_library_only": True},
        )
    render_resume_view(conn, run_root)
    return result


def submit_stage_30(conn: sqlite3.Connection, run_root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    topics = payload.get("topics")
    if not isinstance(topics, list):
        raise ValueError("topics must be an array")
    limits = get_meta(conn, "limits", {})
    if len(topics) > int(limits.get("max_topics", 5)):
        raise ValueError("topics exceeds maxTopics")
    available = {row[0] for row in conn.execute("SELECT topic_id FROM topic_candidates")}
    normalized: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in topics:
        if not isinstance(entry, dict):
            raise ValueError("topic assessment rows must be objects")
        topic_id = clean(entry.get("topic_id"))
        reason = clean(entry.get("reason"))
        relevance = require_finite(entry.get("relevance"), "topic relevance")
        if not topic_id or topic_id not in available or topic_id in seen or not reason:
            raise ValueError("topic assessments must use unique inventory topic ids and non-empty reasons")
        seen.add(topic_id)
        normalized.append({"topic_id": topic_id, "relevance": relevance, "reason": reason})
    normalized.sort(key=lambda row: (-row["relevance"], row["topic_id"]))
    conn.execute("DELETE FROM selected_topics")
    for row in normalized:
        conn.execute(
            "INSERT INTO selected_topics(topic_id,relevance,reason,source_paper_refs_json) VALUES(?,?,?,?)",
            (row["topic_id"], row["relevance"], row["reason"], "[]"),
        )
    conn.commit()
    record_stage(conn, "stage_30_topic_assessment", {"topics": normalized})
    write_json(run_root / "runtime/views/05-selected-topics.json", {"topics": normalized})
    render_resume_view(conn, run_root)
    return {"topics": normalized}


def manifest_digest_paths(run_root: Path, manifest_path: Path) -> dict[str, str]:
    manifest = read_json(manifest_path, {})
    result: dict[str, str] = {}
    for paper in manifest.get("papers", []) if isinstance(manifest, dict) else []:
        if not isinstance(paper, dict):
            continue
        ref = clean(paper.get("paper_ref"))
        for artifact in paper.get("artifacts", []):
            if (
                not isinstance(artifact, dict)
                or clean(artifact.get("artifact_type")) != "digest"
            ):
                continue
            content_file = clean(artifact.get("content_file"))
            target = run_root / content_file
            if ref and content_file and target.is_file():
                result[ref] = posix(target)
                break
    return result


def prepare_assessment_packets(conn: sqlite3.Connection, run_root: Path) -> list[str]:
    packet_dir = run_root / "runtime/views/stage-50-batches"
    packet_dir.mkdir(parents=True, exist_ok=True)
    candidates = load_candidates(conn)
    packet_paths: list[str] = []
    intent = get_meta(conn, "intent", {})
    topics = [dict(row) for row in conn.execute("SELECT topic_id,relevance,reason FROM selected_topics ORDER BY relevance DESC, topic_id")]
    for offset in range(0, len(candidates), ASSESSMENT_BATCH_SIZE):
        batch = candidates[offset : offset + ASSESSMENT_BATCH_SIZE]
        batch_id = f"batch-{offset // ASSESSMENT_BATCH_SIZE + 1:03d}"
        rows = []
        for candidate in batch:
            digest_excerpt = ""
            digest_path = clean(candidate.get("digest_path"))
            if digest_path and Path(digest_path).is_file():
                digest_excerpt = Path(digest_path).read_text(encoding="utf-8", errors="replace")[:12000]
            rows.append({**candidate, "digest_excerpt": digest_excerpt})
        packet = {
            "schema_id": "research_bundle.paper_assessment_packet",
            "batch_id": batch_id,
            "intent": intent,
            "selected_topics": topics,
            "candidates": rows,
        }
        path = packet_dir / f"{batch_id}.json"
        write_json(path, packet)
        packet_paths.append(posix(path))
    set_meta(conn, "assessment_packets", packet_paths)
    return packet_paths


def list_library_anchor(
    run_root: Path,
    anchor: str,
    call_prefix: str,
) -> tuple[list[dict[str, Any]], bool, dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    cursor: str | None = None
    seen_cursors: set[str] = set()
    malformed_rows = 0
    complete = True
    pages = 0
    failure_code = ""
    for page in range(LIBRARY_LIST_MAX_PAGES):
        query: dict[str, Any] = {"filter": anchor, "limit": LIBRARY_LIST_PAGE_SIZE}
        if cursor is not None:
            query["cursor"] = cursor
        data = run_bridge_query(
            run_root,
            ["library", "items", "list"],
            query,
            f"{call_prefix}-page-{page + 1}",
        )
        pages += 1
        if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not isinstance(data.get("hasMore"), bool):
            complete = False
            failure_code = "malformed_page"
            break
        if data.get("returned", len(data["items"])) != len(data["items"]):
            complete = False
            failure_code = "returned_count_mismatch"
            break
        for item in data["items"]:
            if not isinstance(item, dict) or not paper_ref_from_row(item):
                malformed_rows += 1
                continue
            rows.append(item)
        if data.get("hasMore") is not True:
            break
        next_cursor = data.get("nextCursor")
        if not isinstance(next_cursor, str) or not next_cursor:
            complete = False
            failure_code = "missing_cursor"
            break
        if next_cursor in seen_cursors:
            complete = False
            failure_code = "cursor_cycle"
            break
        seen_cursors.add(next_cursor)
        cursor = next_cursor
    else:
        complete = data.get("hasMore") is not True
        failure_code = "page_limit"
    if malformed_rows:
        complete = False
        failure_code = "malformed_rows"
    return rows if complete else [], complete, {
        "anchor": anchor,
        "pages": pages,
        "canonical_rows": len(rows) if complete else 0,
        "received_rows": len(rows),
        "malformed_rows": malformed_rows,
        "failure_code": failure_code,
        "complete": complete,
    }


def run_stage_40(conn: sqlite3.Connection, run_root: Path) -> dict[str, Any]:
    candidates: dict[str, dict[str, Any]] = {}

    limits = get_meta(conn, "limits", {})
    topics_enabled = int(limits.get("max_topics", 5)) > 0
    source_complete = (
        not topics_enabled or get_meta(conn, "topic_inventory_status", "") == "ready"
    )
    topic_source_count = 0
    topic_sources_complete = 0
    topic_sources_incomplete = 0
    topic_source_papers_accepted = 0
    topic_source_papers_dropped = 0
    topic_diagnostics: list[dict[str, Any]] = []

    def record_topic_diagnostic(
        code: str,
        message: str,
        topic_id: str,
        **details: Any,
    ) -> None:
        topic_diagnostics.append(
            {
                "severity": "warning",
                "code": code,
                "message": message,
                "topic_id": topic_id,
                **details,
            }
        )

    selected_rows = list(conn.execute("SELECT topic_id FROM selected_topics ORDER BY relevance DESC, topic_id"))
    for index, topic_row in enumerate(selected_rows):
        topic_source_count += 1
        topic_id = topic_row[0]
        refs: list[str] = []
        try:
            context = run_bridge_query(
                run_root,
                ["synthesis", "topic", "get-context"],
                {"topicId": topic_id, "view": "semantic"},
                f"stage40-topic-context-{index + 1}",
            )
            semantic = context.get("semantic") if isinstance(context, dict) else None
            if semantic is None:
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_papers_missing",
                    "Topic semantic context did not expose source_papers.",
                    topic_id,
                )
                continue
            if not isinstance(semantic, dict):
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_papers_malformed",
                    "Topic semantic context was not an object.",
                    topic_id,
                )
                continue
            if "source_papers" not in semantic:
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_papers_missing",
                    "Topic semantic context did not expose source_papers.",
                    topic_id,
                )
                continue
            source_papers = semantic.get("source_papers")
            if not isinstance(source_papers, list):
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_papers_malformed",
                    "Topic source_papers was not an array.",
                    topic_id,
                )
                continue
            if not source_papers:
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_papers_empty",
                    "Topic source_papers was empty.",
                    topic_id,
                )
                continue
            topic_refs, invalid_count = collect_topic_source_paper_refs(source_papers)
            refs = sorted(topic_refs)
            topic_source_papers_accepted += len(refs)
            topic_source_papers_dropped += invalid_count
            if invalid_count:
                source_complete = False
                topic_sources_incomplete += 1
                record_topic_diagnostic(
                    "topic_source_paper_ref_invalid",
                    "Topic source_papers contained invalid paper_ref entries.",
                    topic_id,
                    dropped_count=invalid_count,
                )
            else:
                topic_sources_complete += 1
            for ref in refs:
                upsert_candidate(candidates, ref, source=f"topic:{topic_id}", topic_id=topic_id)
        except Exception as exc:  # noqa: BLE001
            source_complete = False
            topic_sources_incomplete += 1
            record_topic_diagnostic(
                "topic_context_unavailable",
                str(exc),
                topic_id,
            )
        finally:
            conn.execute(
                "UPDATE selected_topics SET source_paper_refs_json=? WHERE topic_id=?",
                (json.dumps(refs, ensure_ascii=False), topic_id),
            )
    conn.commit()

    selected_view = []
    for row in conn.execute(
        "SELECT topic_id,relevance,reason,source_paper_refs_json FROM selected_topics ORDER BY relevance DESC, topic_id"
    ):
        selected_view.append(
            {
                "topic_id": row[0],
                "relevance": row[1],
                "reason": row[2],
                "source_paper_refs": json.loads(row[3] or "[]"),
            }
        )
    write_json(
        run_root / "runtime/views/05-selected-topics.json",
        {"topics": selected_view},
    )

    search_candidates: dict[str, dict[str, Any]] = {}
    successful_searches = 0
    anchor_receipts: list[dict[str, Any]] = []
    distinct_anchors: set[str] = set()
    query_plan = get_meta(conn, "query_plan", {})
    plan_queries = query_plan.get("queries", []) if isinstance(query_plan, dict) else []
    if not isinstance(plan_queries, list):
        plan_queries = []

    def execute_anchor(anchor: str, ordinal: int) -> int:
        nonlocal source_complete, successful_searches
        key = anchor.casefold()
        if key in distinct_anchors or len(distinct_anchors) >= LIBRARY_ANCHOR_BUDGET:
            return 0
        distinct_anchors.add(key)
        try:
            items, complete, receipt = list_library_anchor(
                run_root,
                anchor,
                f"stage40-library-list-{ordinal}",
            )
            source_complete = source_complete and complete
            anchor_receipts.append(receipt)
            if complete:
                successful_searches += 1
            for item in items:
                ref = paper_ref_from_row(item)
                upsert_candidate(
                    search_candidates,
                    ref,
                    metadata=item,
                    source=f"query:{anchor}",
                )
                upsert_candidate(
                    candidates,
                    ref,
                    metadata=item,
                    source=f"query:{anchor}",
                )
            if not complete:
                add_diagnostic(
                    conn,
                    "library_discovery_incomplete",
                    "Library item listing returned malformed or unpageable candidate data.",
                    details=receipt,
                )
            return len(items) if complete else 0
        except Exception as exc:  # noqa: BLE001
            source_complete = False
            anchor_receipts.append(
                {"anchor": anchor, "complete": False, "error": str(exc)}
            )
            add_diagnostic(
                conn,
                "library_search_failed",
                str(exc),
                details={"query": anchor},
            )
            return 0

    anchor_ordinal = 0
    for entry in plan_queries:
        if not isinstance(entry, dict):
            source_complete = False
            continue
        primary = normalize_anchor(entry.get("query"))
        if not primary:
            source_complete = False
            continue
        anchor_ordinal += 1
        found = execute_anchor(primary, anchor_ordinal)
        if found:
            continue
        fallbacks = entry.get("fallback_queries", [])
        if not isinstance(fallbacks, list):
            source_complete = False
            fallbacks = []
        for fallback in fallbacks:
            anchor = normalize_anchor(fallback)
            if not anchor:
                source_complete = False
                continue
            anchor_ordinal += 1
            if execute_anchor(anchor, anchor_ordinal):
                break
    set_meta(conn, "search_candidates", list(search_candidates.values()))
    write_json(
        run_root / "runtime/views/04-library-search-candidates.json",
        {"papers": list(search_candidates.values())},
    )

    discovery_status = (
        "ready"
        if candidates
        else "empty_confirmed"
        if source_complete and successful_searches > 0
        else "incomplete"
    )
    discovery_summary = {
        "status": discovery_status,
        "candidate_count": len(candidates),
        "topic_inventory_status": get_meta(
            conn, "topic_inventory_status", "unavailable"
        ),
        "topic_sources": topic_source_count,
        "topic_sources_complete": topic_sources_complete,
        "topic_sources_incomplete": topic_sources_incomplete,
        "topic_source_papers_accepted": topic_source_papers_accepted,
        "topic_source_papers_dropped": topic_source_papers_dropped,
        "topic_diagnostics": topic_diagnostics,
        "successful_searches": successful_searches,
        "anchors_attempted": len(distinct_anchors),
        "anchor_receipts": anchor_receipts,
    }
    set_meta(conn, "discovery_summary", discovery_summary)
    if discovery_status == "incomplete":
        add_diagnostic(
            conn,
            "discovery_incomplete",
            "Candidate discovery could not establish a complete empty result.",
            severity="error",
            details=discovery_summary,
        )
        render_resume_view(conn, run_root)
        raise RuntimeError(
            "Candidate discovery is incomplete; retry Stage 40 after resolving Host data errors."
        )

    policy = get_meta(conn, "runtime_policy", {})
    budget = int(policy.get("candidate_budget", 160))
    ranked = sorted(
        candidates.values(),
        key=lambda row: (
            -int(any(clean(source).startswith("topic:") for source in row.get("sources", []))),
            -len(row.get("sources", [])),
            row["paper_ref"],
        ),
    )
    mandatory = [
        row
        for row in ranked
        if any(clean(source).startswith("topic:") for source in row.get("sources", []))
    ]
    optional = [row for row in ranked if row not in mandatory]
    if len(optional) > budget:
        add_diagnostic(
            conn,
            "candidate_pool_truncated",
            "Non-Topic candidates exceeded the deterministic assessment budget.",
            details={
                "mandatory": len(mandatory),
                "optional": len(optional),
                "budget": budget,
            },
        )
    ranked = mandatory + optional[:budget]
    save_candidates(conn, ranked)
    refs = [row["paper_ref"] for row in ranked]

    if refs:
        try:
            cursor: str | None = None
            seen_cursors: set[str] = set()
            page = 0
            while True:
                query: dict[str, Any] = {"sourceRefs": refs, "limit": 100}
                if cursor is not None:
                    query["cursor"] = cursor
                index_data = run_bridge_query(
                    run_root,
                    ["synthesis", "index", "reference", "get"],
                    query,
                    f"stage40-reference-index-{page + 1}",
                )
                next_cursor = next_page_cursor(index_data, cursor)
                if next_cursor is None:
                    break
                if next_cursor in seen_cursors:
                    raise RuntimeError("Reference index cursor cycle detected")
                seen_cursors.add(next_cursor)
                cursor = next_cursor
                page += 1
        except Exception as exc:  # noqa: BLE001
            add_diagnostic(conn, "reference_index_unavailable", str(exc))

        try:
            operation_key = "export-research-bundle:stage40:" + hashlib.sha256(
                json.dumps({"paper_refs": sorted(refs), "artifact_types": ["digest"]}, sort_keys=True).encode()
            ).hexdigest()
            export = call_host(
                "paper_artifacts.export_filtered",
                {"run_root": str(run_root), "paper_refs": refs, "artifact_types": ["digest"]},
                run_root=run_root,
                operation_key=operation_key,
            )
            materialized = materialize_export(run_root, export)
            manifest_file = clean(materialized.get("manifest_file"))
            manifest_path = (run_root / manifest_file).resolve()
            if not manifest_file or Path(manifest_file).is_absolute() or ".." in Path(manifest_file).parts or not manifest_path.is_relative_to(run_root.resolve()):
                raise RuntimeError("Host export returned an invalid local manifest_file")
            digest_paths = manifest_digest_paths(run_root, manifest_path)
            for ref, digest_path in digest_paths.items():
                conn.execute(
                    "UPDATE paper_candidates SET digest_path=? WHERE paper_ref=?",
                    (digest_path, ref),
                )
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            add_diagnostic(conn, "digest_export_unavailable", str(exc))

    for index, candidate in enumerate(load_candidates(conn)):
        if clean(candidate.get("digest_path")):
            continue
        ref = candidate["paper_ref"]
        library_id, key = ref.split(":", 1)
        try:
            detail = run_bridge_args(
                run_root,
                ["library", "item", "get", "--key", key, "--library-id", library_id],
                f"stage40-item-detail-{index + 1}",
            )
            if isinstance(detail, dict):
                abstract_text = clean((detail.get("fields") or {}).get("abstractNote") if isinstance(detail.get("fields"), dict) else "")
                metadata = {**candidate.get("metadata", {}), **detail}
                conn.execute(
                    "UPDATE paper_candidates SET metadata_json=?,abstract_text=? WHERE paper_ref=?",
                    (
                        json.dumps(metadata, ensure_ascii=False, sort_keys=True),
                        abstract_text,
                        ref,
                    ),
                )
        except Exception as exc:  # noqa: BLE001
            add_diagnostic(conn, "item_detail_unavailable", str(exc), details={"paper_ref": ref})
    conn.commit()
    packets = prepare_assessment_packets(conn, run_root)
    result = {
        "candidate_count": len(load_candidates(conn)),
        "assessment_batches": len(packets),
        "successful_searches": successful_searches,
        "discovery_summary": discovery_summary,
    }
    record_stage(conn, "stage_40_evidence_prepare", result)
    render_resume_view(conn, run_root)
    return result


def next_assessment_packet(conn: sqlite3.Connection) -> str:
    assessed = {row[0] for row in conn.execute("SELECT paper_ref FROM paper_assessments")}
    for packet_path in get_meta(conn, "assessment_packets", []):
        packet = read_json(Path(packet_path), {})
        refs = {clean(row.get("paper_ref")) for row in packet.get("candidates", []) if isinstance(row, dict)}
        if refs - assessed:
            return packet_path
    return ""


def submit_stage_50(conn: sqlite3.Connection, run_root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    packet_path = next_assessment_packet(conn)
    if not packet_path:
        raise ValueError("no paper assessment batch is pending")
    packet = read_json(Path(packet_path), {})
    batch_id = clean(payload.get("batch_id"))
    if batch_id != clean(packet.get("batch_id")):
        raise ValueError("batch_id does not match the pending packet")
    expected = [clean(row.get("paper_ref")) for row in packet.get("candidates", [])]
    assessments = payload.get("assessments")
    if not isinstance(assessments, list) or len(assessments) != len(expected):
        raise ValueError("assessments must cover every candidate in the pending batch exactly once")
    selected_topics = {row[0] for row in conn.execute("SELECT topic_id FROM selected_topics")}
    allowed_evidence = {"metadata", "abstract", "digest", "topic_context"}
    normalized: list[dict[str, Any]] = []
    seen: set[str] = set()
    for row in assessments:
        if not isinstance(row, dict):
            raise ValueError("assessment rows must be objects")
        ref = clean(row.get("paper_ref"))
        relevance = require_finite(row.get("semantic_relevance"), "semantic_relevance")
        matched = row.get("matched_topic_ids")
        evidence = row.get("evidence_basis")
        caveats = row.get("caveats")
        reason = clean(row.get("reason"))
        if ref not in expected or ref in seen or not reason:
            raise ValueError("assessment paper refs must uniquely match the pending packet")
        if not isinstance(matched, list) or any(clean(topic) not in selected_topics for topic in matched):
            raise ValueError("matched_topic_ids must contain only selected topic ids")
        matched_ids = sorted({clean(topic) for topic in matched if clean(topic)})
        if (
            not isinstance(evidence, list)
            or not evidence
            or any(clean(value) not in allowed_evidence for value in evidence)
        ):
            raise ValueError("evidence_basis contains an unsupported value")
        if not isinstance(caveats, list) or any(not clean(value) for value in caveats):
            raise ValueError("caveats must be an array of non-empty strings")
        seen.add(ref)
        normalized.append(
            {
                "paper_ref": ref,
                "semantic_relevance": relevance,
                "matched_topic_ids": matched_ids,
                "reason": reason,
                "evidence_basis": sorted({clean(value) for value in evidence}),
                "caveats": [clean(value) for value in caveats],
            }
        )
    if seen != set(expected):
        raise ValueError("assessment batch coverage is incomplete")
    for row in normalized:
        conn.execute(
            "INSERT OR REPLACE INTO paper_assessments VALUES(?,?,?,?,?,?,?)",
            (
                row["paper_ref"],
                batch_id,
                row["semantic_relevance"],
                json.dumps(row["matched_topic_ids"], ensure_ascii=False),
                row["reason"],
                json.dumps(row["evidence_basis"], ensure_ascii=False),
                json.dumps(row["caveats"], ensure_ascii=False),
            ),
        )
    conn.commit()
    remaining = next_assessment_packet(conn)
    if not remaining:
        record_stage(
            conn,
            "stage_50_paper_assessment",
            {
                "assessment_count": conn.execute(
                    "SELECT COUNT(*) FROM paper_assessments"
                ).fetchone()[0]
            },
        )
    render_resume_view(conn, run_root)
    return {
        "batch_id": batch_id,
        "accepted": len(normalized),
        "remaining_packet": remaining,
    }


def clamp01(value: Any) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return 0.0
    return min(1.0, max(0.0, parsed)) if math.isfinite(parsed) else 0.0


def graph_importance(metric: dict[str, Any]) -> float:
    return max(
        clamp01(metric.get("foundation_score")),
        clamp01(metric.get("frontier_score")),
        clamp01(metric.get("pagerank_norm")),
        clamp01(metric.get("in_degree_norm")),
    )


def paper_score(semantic: float, quality: float, graph: float, topic: float, readiness: float, graph_available: bool) -> float:
    if not graph_available:
        return semantic * 0.65 + quality * 0.15 + topic * 0.15 + readiness * 0.05
    return semantic * 0.50 + quality * 0.15 + graph * 0.15 + topic * 0.15 + readiness * 0.05


def normalize_literature_quality(value: Any) -> dict[str, Any]:
    quality = value if isinstance(value, dict) else {}
    status = clean(quality.get("status")) or "missing"
    if status not in {"available", "missing", "invalid"}:
        status = "invalid"
    prior = clamp01(quality.get("quality_prior", 0.5))
    diagnostics = [clean(value) for value in quality.get("diagnostics", []) if clean(value)]
    if status != "available":
        prior = 0.5
        code = "literature_score_missing" if status == "missing" else "literature_score_invalid"
        if code not in diagnostics:
            diagnostics.append(code)
    return {**quality, "status": status, "quality_prior": prior, "diagnostics": diagnostics}


def paper_artifact_manifests(run_root: Path, refs: list[str]) -> dict[str, dict[str, Any]]:
    by_ref: dict[str, list[dict[str, Any]]] = {ref: [] for ref in refs}
    cursor: str | None = None
    seen_cursors: set[str] = set()
    seen_refs: set[str] = set()
    expected_total: int | None = None
    page = 0
    while True:
        query: dict[str, Any] = {"paper_refs": refs, "limit": 100}
        if cursor is not None:
            query["cursor"] = cursor
        result = run_bridge_query(
            run_root,
            ["synthesis", "artifact", "manifest"],
            query,
            f"stage60-paper-artifact-manifest-{page + 1}",
        )
        if not isinstance(result, dict) or not isinstance(result.get("papers"), list):
            raise RuntimeError("Paper artifact manifest returned a malformed page")
        papers = result["papers"]
        if result.get("returned", len(papers)) != len(papers):
            raise RuntimeError("Paper artifact manifest returned an inconsistent row count")
        total = result.get("total")
        if total is not None and expected_total is not None and total != expected_total:
            raise RuntimeError("Paper artifact manifest basis changed during pagination")
        if total is not None:
            expected_total = total
        for paper in papers:
            if not isinstance(paper, dict):
                raise RuntimeError("Paper artifact manifest contains a malformed paper row")
            paper_ref = clean(paper.get("paper_ref"))
            if paper_ref not in by_ref or paper_ref in seen_refs:
                raise RuntimeError("Paper artifact manifest repeated or returned an unrequested paper")
            seen_refs.add(paper_ref)
            artifacts = paper.get("artifacts", [])
            if not isinstance(artifacts, list) or any(not isinstance(row, dict) for row in artifacts):
                raise RuntimeError("Paper artifact manifest contains malformed artifact rows")
            by_ref[paper_ref].extend(artifacts)
        next_cursor = next_page_cursor(result, cursor)
        if next_cursor is None:
            break
        if next_cursor in seen_cursors:
            raise RuntimeError("Paper artifact manifest cursor cycle detected")
        seen_cursors.add(next_cursor)
        cursor = next_cursor
        page += 1
    manifests: dict[str, dict[str, Any]] = {}
    for ref in refs:
        artifacts = sorted(
            by_ref.get(ref, []),
            key=lambda row: clean(row.get("artifact_type")),
        )
        score = next(
            (row for row in artifacts if clean(row.get("artifact_type")) == "literature_score"),
            {},
        )
        manifests[ref] = {
            "artifacts": [
                {
                    "artifact_type": clean(row.get("artifact_type")),
                    "payload_type": clean(row.get("payload_type")),
                    "status": clean(row.get("status")) or "missing",
                    "payload_hash": clean(row.get("payload_hash") or row.get("hash")),
                }
                for row in artifacts
            ],
            "literature_quality": normalize_literature_quality(score.get("literature_quality")),
        }
    return manifests


def topic_mandatory_paper(paper: dict[str, Any]) -> bool:
    matched_topics = paper.get("matched_topic_ids")
    sources = paper.get("candidate_sources")
    return bool(matched_topics if isinstance(matched_topics, list) else []) or any(
        clean(source).startswith("topic:")
        for source in (sources if isinstance(sources, list) else [])
    )


def page_graph_metrics(
    run_root: Path, refs: list[str]
) -> tuple[dict[str, dict[str, Any]], str, str, bool]:
    items: dict[str, dict[str, Any]] = {}
    cursor: str | None = None
    seen_cursors: set[str] = set()
    seen_refs: set[str] = set()
    basis: tuple[Any, ...] | None = None
    graph_hash = ""
    status = "missing"
    available = False
    page = 0
    while True:
        query: dict[str, Any] = {"paperRefs": refs, "limit": 100}
        if cursor is not None:
            query["cursor"] = cursor
        data = run_bridge_query(
            run_root,
            ["synthesis", "graph", "get-metrics"],
            query,
            f"stage60-graph-metrics-{page + 1}",
        )
        if not isinstance(data, dict) or not isinstance(data.get("metrics"), list):
            raise RuntimeError("Citation graph metrics returned a malformed page")
        status = clean(data.get("status")) or "missing"
        graph_hash = clean(data.get("graph_hash"))
        page_basis = (
            bool(data.get("ok")),
            status,
            graph_hash,
            clean(data.get("metrics_hash")),
            bool((data.get("diagnostics") or {}).get("stale")),
        )
        if basis is not None and page_basis != basis:
            raise RuntimeError("Citation graph metrics basis changed during pagination")
        basis = page_basis
        available = (
            bool(data.get("ok"))
            and status == "ready"
            and not bool((data.get("diagnostics") or {}).get("stale"))
        )
        if data.get("returned", len(data["metrics"])) != len(data["metrics"]):
            raise RuntimeError("Citation graph metrics returned an inconsistent row count")
        for row in data["metrics"]:
            if not isinstance(row, dict) or not clean(row.get("paper_ref")):
                raise RuntimeError("Citation graph metrics contains an invalid paper row")
            ref = clean(row["paper_ref"])
            if ref in seen_refs:
                raise RuntimeError("Citation graph metrics repeated a paper across pages")
            seen_refs.add(ref)
            items[ref] = row
        next_cursor = next_page_cursor(data, cursor)
        if next_cursor is None:
            break
        if next_cursor in seen_cursors:
            raise RuntimeError("Citation graph metrics cursor cycle detected")
        seen_cursors.add(next_cursor)
        cursor = next_cursor
        page += 1
    return items, status, graph_hash, available


def readiness_for_paper(run_root: Path, paper_ref: str, ordinal: int) -> tuple[float, dict[str, Any]]:
    library_id, key = paper_ref.split(":", 1)
    result = run_bridge_query(
        run_root,
        ["library", "readiness", "audit"],
        {
            "libraryId": int(library_id),
            "filter": key,
            "checks": ["pdf", "markdown"],
            "limit": 10,
        },
        f"stage60-readiness-{ordinal}",
    )
    items = result.get("items", []) if isinstance(result, dict) else []
    exact = next(
        (
            row
            for row in items
            if isinstance(row, dict)
            and clean(row.get("key")) == key
            and int(row.get("libraryId", row.get("library_id", 0)) or 0) == int(library_id)
        ),
        None,
    )
    if not exact:
        return 0.0, {"status": "missing", "paper_ref": paper_ref}
    readiness = (
        exact.get("readiness") if isinstance(exact.get("readiness"), dict) else {}
    )
    markdown = clean(readiness.get("markdown")) == "present"
    pdf = clean(readiness.get("pdf")) == "present"
    return (1.0 if markdown else 0.8 if pdf else 0.0), {
        "status": "available",
        "readiness": readiness,
        "evidence": exact.get("evidence") or {},
    }


def run_stage_60(conn: sqlite3.Connection, run_root: Path) -> dict[str, Any]:
    rows = list(
        conn.execute(
            "SELECT a.*,c.sources_json,c.topic_ids_json FROM paper_assessments a "
            "JOIN paper_candidates c USING(paper_ref) "
            "WHERE a.semantic_relevance>=? OR json_array_length(c.topic_ids_json)>0",
            (RELATED_THRESHOLD,),
        )
    )
    refs = sorted(row["paper_ref"] for row in rows)
    metrics: dict[str, dict[str, Any]] = {}
    graph_status = "missing"
    graph_hash = ""
    graph_ready = False
    if refs:
        try:
            metrics, graph_status, graph_hash, graph_ready = page_graph_metrics(run_root, refs)
        except Exception as exc:  # noqa: BLE001
            add_diagnostic(conn, "graph_metrics_unavailable", str(exc))
    if refs and not graph_ready:
        add_diagnostic(
            conn,
            "graph_metrics_fallback",
            "Citation graph metrics are missing or stale; fallback score weights were used.",
            details={"status": graph_status},
        )

    try:
        artifact_manifests = paper_artifact_manifests(run_root, refs) if refs else {}
    except Exception as exc:  # noqa: BLE001
        artifact_manifests = {
            ref: {"artifacts": [], "literature_quality": normalize_literature_quality({})}
            for ref in refs
        }
        add_diagnostic(conn, "paper_artifact_manifest_unavailable", str(exc))

    topic_ids = {row[0] for row in conn.execute("SELECT topic_id FROM selected_topics")}
    papers: list[dict[str, Any]] = []
    for ordinal, row in enumerate(rows, start=1):
        ref = row["paper_ref"]
        metric = metrics.get(ref, {})
        per_paper_graph = graph_ready and bool(metric)
        importance = graph_importance(metric) if per_paper_graph else 0.0
        try:
            material, readiness_evidence = readiness_for_paper(run_root, ref, ordinal)
        except Exception as exc:  # noqa: BLE001
            material, readiness_evidence = (
                0.0,
                {"status": "unavailable", "message": str(exc)},
            )
            add_diagnostic(
                conn,
                "material_readiness_unavailable",
                str(exc),
                details={"paper_ref": ref},
            )
        source_topics = set(json.loads(row["topic_ids_json"]))
        semantic_topics = set(json.loads(row["matched_topic_ids_json"]))
        matched_topics = sorted((source_topics | semantic_topics) & topic_ids)
        topic_coverage = len(matched_topics) / len(topic_ids) if topic_ids else 0.0
        semantic = float(row["semantic_relevance"])
        paper_artifacts = artifact_manifests.get(
            ref,
            {"artifacts": [], "literature_quality": normalize_literature_quality({})},
        )
        literature_quality = normalize_literature_quality(paper_artifacts.get("literature_quality"))
        quality_prior = float(literature_quality["quality_prior"])
        score = paper_score(
            semantic,
            quality_prior,
            importance,
            topic_coverage,
            material,
            per_paper_graph,
        )
        papers.append(
            {
                "paper_ref": ref,
                "semantic_relevance": semantic,
                "matched_topic_ids": matched_topics,
                "topic_coverage": topic_coverage,
                "candidate_sources": json.loads(row["sources_json"]),
                "graph_available": per_paper_graph,
                "graph_status": graph_status if per_paper_graph else "unavailable",
                "graph_hash": graph_hash if per_paper_graph else "",
                "graph_importance": importance,
                "graph_metrics": metric if per_paper_graph else {},
                "material_readiness": material,
                "readiness_evidence": readiness_evidence,
                "artifact_manifest": paper_artifacts.get("artifacts", []),
                "literature_quality": literature_quality,
                "selection_components": {
                    "semantic_relevance": semantic,
                    "quality_prior": quality_prior,
                    "graph": importance,
                    "topic_coverage": topic_coverage,
                    "material_readiness": material,
                },
                "selection_score": score,
                "reason": row["reason"],
                "evidence_basis": json.loads(row["evidence_basis_json"]),
                "caveats": json.loads(row["caveats_json"]),
            }
        )
        conn.execute(
            "INSERT OR REPLACE INTO graph_metrics VALUES(?,?,?,?,?)",
            (
                ref,
                1 if per_paper_graph else 0,
                graph_status if per_paper_graph else "unavailable",
                graph_hash if per_paper_graph else "",
                json.dumps(
                    metric if per_paper_graph else {},
                    ensure_ascii=False,
                    sort_keys=True,
                ),
            ),
        )
        conn.execute(
            "INSERT OR REPLACE INTO material_readiness VALUES(?,?,?)",
            (
                ref,
                material,
                json.dumps(readiness_evidence, ensure_ascii=False, sort_keys=True),
            ),
        )
    conn.commit()
    papers.sort(key=lambda row: (-row["selection_score"], row["paper_ref"]))
    limits = get_meta(conn, "limits", {})
    related_limit = int(limits.get("max_related_papers", 80))
    selected_topic_ids = {
        clean(row[0]) for row in conn.execute("SELECT topic_id FROM selected_topics")
    }
    mandatory = [
        paper
        for paper in papers
        if selected_topic_ids.intersection(paper.get("matched_topic_ids") or [])
        or topic_mandatory_paper(paper)
    ]
    optional = [paper for paper in papers if paper not in mandatory]
    papers = sorted(
        mandatory + optional[:related_limit],
        key=lambda row: (-row["selection_score"], row["paper_ref"]),
    )
    max_core = int(limits.get("max_core_papers", 20))
    for index, paper in enumerate(papers):
        paper["role"] = "core" if index < max_core else "related"
    topics = [
        {"topic_id": row[0], "relevance": row[1], "reason": row[2]}
        for row in conn.execute("SELECT topic_id,relevance,reason FROM selected_topics ORDER BY relevance DESC, topic_id")
    ]
    selection = {
        "schema_id": "research_bundle.selection",
        "schema_version": "2.0.0",
        "intent": get_meta(conn, "intent", {}),
        "limits": limits,
        "query_plan": get_meta(conn, "query_plan", {}),
        "topics": topics,
        "papers": papers,
        "diagnostics": diagnostics(conn),
    }
    set_meta(conn, "selection", selection)
    record_stage(
        conn,
        "stage_60_enrich_and_select",
        {
            "related_count": len(papers),
            "core_count": sum(1 for paper in papers if paper["role"] == "core"),
        },
    )
    write_json(run_root / "runtime/views/06-selection-preview.json", selection)
    render_resume_view(conn, run_root)
    return {
        "related_count": len(papers),
        "core_count": sum(1 for paper in papers if paper["role"] == "core"),
    }


def validate_selection(selection: Any) -> None:
    if (
        not isinstance(selection, dict)
        or selection.get("schema_id") != "research_bundle.selection"
    ):
        raise ValueError("selection schema_id is invalid")
    intent = selection.get("intent")
    limits = selection.get("limits")
    papers = selection.get("papers")
    topics = selection.get("topics")
    if (
        not isinstance(intent, dict)
        or not clean(intent.get("paper_title"))
        or not clean(intent.get("research_content"))
    ):
        raise ValueError("selection intent is incomplete")
    if (
        not isinstance(limits, dict)
        or not isinstance(papers, list)
        or not isinstance(topics, list)
    ):
        raise ValueError("selection limits, topics, and papers are required")
    if len(topics) > int(limits.get("max_topics", 5)):
        raise ValueError("selection exceeds configured limits")
    refs: set[str] = set()
    core_count = 0
    prior_key: tuple[float, str] | None = None
    for index, paper in enumerate(papers):
        if not isinstance(paper, dict):
            raise ValueError("selection papers must be objects")
        ref = clean(paper.get("paper_ref"))
        semantic = require_finite(paper.get("semantic_relevance"), "semantic_relevance")
        score = float(paper.get("selection_score"))
        mandatory = topic_mandatory_paper(paper)
        if (
            not ref
            or ref in refs
            or (semantic < RELATED_THRESHOLD and not mandatory)
            or not math.isfinite(score)
        ):
            raise ValueError("selection paper identity, threshold, or selection_score is invalid")
        refs.add(ref)
        key = (-score, ref)
        if prior_key is not None and key < prior_key:
            raise ValueError("selection papers are not stably score-sorted")
        prior_key = key
        if paper.get("role") == "core":
            if index != core_count:
                raise ValueError("core papers must be the highest-scoring prefix")
            core_count += 1
        elif paper.get("role") != "related":
            raise ValueError("selection paper role is invalid")
    if core_count > int(limits.get("max_core_papers", 20)):
        raise ValueError("selection exceeds maxCorePapers")
    optional_count = sum(1 for paper in papers if not topic_mandatory_paper(paper))
    if optional_count > int(limits.get("max_related_papers", 80)):
        raise ValueError("selection exceeds maxRelatedPapers for non-Topic papers")


def run_stage_70(conn: sqlite3.Connection, run_root: Path) -> dict[str, Any]:
    selection = get_meta(conn, "selection", {})
    validate_selection(selection)
    papers = selection.get("papers", []) if isinstance(selection, dict) else []
    if not papers:
        discovery = get_meta(conn, "discovery_summary", {})
        discovery_status = (
            clean(discovery.get("status")) if isinstance(discovery, dict) else ""
        )
        assessment_count = conn.execute(
            "SELECT COUNT(*) FROM paper_assessments"
        ).fetchone()[0]
        evidence_backed_empty = discovery_status == "empty_confirmed" or (
            discovery_status == "ready" and assessment_count > 0
        )
        if not evidence_backed_empty:
            raise RuntimeError(
                "Research bundle cannot be canceled without confirmed empty discovery or completed assessments."
            )
        result = write_canceled(
            run_root,
            "no_related_literature",
            "No related Zotero literature met the relevance threshold.",
        )
        set_meta(conn, "final_output", result)
        record_stage(conn, "stage_70_render_result", {"status": "canceled"})
        render_resume_view(conn, run_root)
        return result
    result_dir = run_root / "result"
    selection_path = result_dir / "research-selection.json"
    audit_path = result_dir / "research-selection-audit.json"
    artifact_path = result_dir / "export-research-bundle-artifacts.json"
    write_json(selection_path, selection)
    write_json(
        audit_path,
        {
            "schema_id": "research_bundle.selection_audit",
            "schema_version": "1.0.0",
            "runtime_policy": get_meta(conn, "runtime_policy", {}),
            "completed_stages": sorted(completed_stages(conn) | {"stage_70_render_result"}),
            "diagnostics": selection.get("diagnostics", []),
        },
    )
    write_json(
        artifact_path,
        {
            "selection_manifest": posix(selection_path),
            "selection_audit": posix(audit_path),
        },
    )
    intent = selection["intent"]
    result = {
        "kind": "research_bundle_selection",
        "title": intent["paper_title"],
        "article_type": intent["article_type"],
        "topic_count": len(selection.get("topics", [])),
        "core_paper_count": sum(1 for paper in papers if paper.get("role") == "core"),
        "related_paper_count": len(papers),
        "selection_manifest_path": posix(selection_path),
        "artifact_manifest_path": posix(artifact_path),
    }
    write_json(run_root / "export-research-bundle.result.json", result)
    set_meta(conn, "final_output", result)
    record_stage(conn, "stage_70_render_result", {"status": "completed", "result": result})
    render_resume_view(conn, run_root)
    return result


def current_stage(conn: sqlite3.Connection) -> str:
    if get_meta(conn, "final_output", None) is not None:
        return "completed"
    completed = completed_stages(conn)
    if (
        "stage_40_evidence_prepare" in completed
        and "stage_50_paper_assessment" not in completed
    ):
        if not next_assessment_packet(conn):
            discovery = get_meta(conn, "discovery_summary", {})
            if not isinstance(discovery, dict) or discovery.get("status") != "empty_confirmed":
                raise RuntimeError(
                    "Stage 50 has no assessment packets without a confirmed empty discovery result."
                )
            record_stage(
                conn,
                "stage_50_paper_assessment",
                {
                    "assessment_count": 0,
                    "reason": "empty_confirmed",
                    "discovery_summary": discovery,
                },
                status="skipped",
            )
            completed.add("stage_50_paper_assessment")
    for stage in STAGES:
        if stage not in completed:
            return stage
    return "completed"


def run_current_command_stage(db_path: str, input_path: str | None) -> dict[str, Any]:
    run_root = run_root_from_db(db_path)
    conn = initialize_db(db_path)
    try:
        stage = current_stage(conn)
        handlers = {
            "stage_00_runtime_setup": lambda: run_stage_00(conn, run_root, input_path),
            "stage_20_discovery_collect": lambda: run_stage_20(conn, run_root),
            "stage_40_evidence_prepare": lambda: run_stage_40(conn, run_root),
            "stage_60_enrich_and_select": lambda: run_stage_60(conn, run_root),
            "stage_70_render_result": lambda: run_stage_70(conn, run_root),
        }
        if stage not in handlers:
            raise ValueError(f"current stage {stage} requires a payload or is already completed")
        try:
            result = handlers[stage]()
            record_receipt(conn, stage, "run", "completed", result)
            return {"stage": stage, "result": result}
        except Exception as exc:  # noqa: BLE001
            record_receipt(
                conn,
                stage,
                "run",
                "failed",
                {
                    "message": str(exc),
                    "discovery_summary": get_meta(conn, "discovery_summary", {}),
                },
            )
            raise
    finally:
        conn.close()


def submit_current_payload_stage(
    db_path: str,
    payload_path: str,
    input_path: str | None,
) -> dict[str, Any]:
    del input_path
    run_root = run_root_from_db(db_path)
    conn = initialize_db(db_path)
    try:
        stage = current_stage(conn)
        payload = read_json(Path(payload_path).resolve(), None)
        if not isinstance(payload, dict):
            raise ValueError("payload must be a JSON object")
        handlers = {
            "stage_10_intent_query_plan": lambda: submit_stage_10(conn, run_root, payload),
            "stage_30_topic_assessment": lambda: submit_stage_30(conn, run_root, payload),
            "stage_50_paper_assessment": lambda: submit_stage_50(conn, run_root, payload),
        }
        if stage not in handlers:
            raise ValueError(f"current stage {stage} does not accept a payload")
        result = handlers[stage]()
        record_receipt(
            conn,
            stage,
            "submit",
            "completed",
            {"payload_path": posix(Path(payload_path)), "result": result},
        )
        return {"stage": stage, "result": result}
    finally:
        conn.close()
