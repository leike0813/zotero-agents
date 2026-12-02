"""Task-scoped, standard-library Zotero Host Bridge client and export materializer."""
from __future__ import annotations

import hashlib
import http.client
import json
import os
import shutil
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
import unicodedata
from pathlib import Path, PurePosixPath, PureWindowsPath

MAX_FILE, MAX_TOTAL = 5 * 1024 * 1024, 50 * 1024 * 1024
MAX_FILES = 100 * 4 + 1
MAX_CONTAINER = MAX_TOTAL + 256 * 1024 * 1024
MIN_FREE, PEAK_HEADROOM = 1024**3, 256 * 1024 * 1024
CONNECT_IDLE_TIMEOUT, FILE_IDLE_TIMEOUT, CALL_TIMEOUT, ARTIFACT_CALL_TIMEOUT, EXPORT_TIMEOUT = 10, 30, 45, 124, 1800
MANIFEST_SCHEMA, MANIFEST_VERSION = "synthesis.filtered_paper_artifacts_manifest", "1.1.0"
MANIFEST_NAME = "runtime/payloads/paper-artifacts-manifest.json"


class HostBridgeError(RuntimeError):
    def __init__(self, message, status=None, code=None):
        super().__init__(message)
        self.status, self.code = status, code


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, new_url):
        return None


def _connection():
    endpoint = os.environ.get("ZOTERO_BRIDGE_ENDPOINT", "").rstrip("/")
    token = os.environ.get("ZOTERO_BRIDGE_TOKEN", "")
    raw_scope = os.environ.get("ZOTERO_BRIDGE_SCOPE", "")
    parsed = urllib.parse.urlsplit(endpoint)
    if not endpoint or parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.path.rstrip("/").endswith("/bridge/v2"):
        raise ValueError("ZOTERO_BRIDGE_ENDPOINT must be an HTTP(S) /bridge/v2 URL")
    if not token or not raw_scope:
        raise RuntimeError("Host Bridge task token and scope are required")
    try:
        scope = json.loads(raw_scope)
    except ValueError as exc:
        raise ValueError("ZOTERO_BRIDGE_SCOPE must be valid JSON") from exc
    if not isinstance(scope, dict):
        raise ValueError("ZOTERO_BRIDGE_SCOPE must be a JSON object")
    return endpoint, token, raw_scope


def _headers(token, scope, extra=None):
    result = {"Authorization": "Bearer " + token, "Accept": "application/json", "X-Zotero-Bridge-Scope": scope}
    result.update(extra or {})
    return result


def _url(endpoint, suffix):
    if urllib.parse.urlsplit(suffix).scheme or suffix.startswith("//"):
        raise ValueError("Host Bridge request cannot specify another origin")
    base = urllib.parse.urlsplit(endpoint)
    candidate = urllib.parse.urlsplit(endpoint.rstrip("/") + "/" + suffix.lstrip("/"))
    if (candidate.scheme, candidate.netloc) != (base.scheme, base.netloc):
        raise ValueError("Host Bridge request escaped its configured origin")
    return urllib.parse.urlunsplit(candidate)


def _open(url, headers, *, method="GET", body=None, timeout=CONNECT_IDLE_TIMEOUT):
    data = json.dumps(body, separators=(",", ":")).encode("utf-8") if body is not None else None
    request_headers = dict(headers)
    if data is not None:
        request_headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=request_headers, method=method)
    try:
        return urllib.request.build_opener(_NoRedirect).open(request, timeout=timeout)
    except urllib.error.HTTPError as exc:
        return exc


def _read_response(response, deadline=None):
    chunks = []
    while True:
        if deadline is not None and time.monotonic() >= deadline:
            raise TimeoutError("Host Bridge total request deadline exceeded")
        chunk = response.read(64 * 1024)
        if not chunk:
            return b"".join(chunks)
        chunks.append(chunk)


def _json_result(response, deadline=None):
    status = response.status
    try:
        raw = _read_response(response, deadline)
    finally:
        response.close()
    try:
        value = json.loads(raw)
    except (ValueError, TypeError) as exc:
        raise HostBridgeError("Host Bridge returned invalid JSON", status) from exc
    if not isinstance(value, dict) or value.get("status") != "ok" or not isinstance(value.get("result"), dict):
        error = value.get("error", {}) if isinstance(value, dict) else {}
        raise HostBridgeError(str(error.get("message", "Host Bridge request failed")), status, error.get("code"))
    if status < 200 or status >= 300:
        raise HostBridgeError("Host Bridge request failed", status)
    return value["result"]


def host_health():
    endpoint, token, scope = _connection()
    deadline = time.monotonic() + CALL_TIMEOUT
    return _json_result(_open(_url(endpoint, "health"), _headers(token, scope)), deadline)


def _cache_paths(run_root, operation_key):
    key = hashlib.sha256(operation_key.encode("utf-8")).hexdigest()
    return run_root / ".host_bridge_operations" / (key + ".json")


def _atomic_json(path, value, *, create=False):
    temp = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        with temp.open("x", encoding="utf-8") as stream:
            json.dump(value, stream, separators=(",", ":"))
            stream.flush()
            os.fsync(stream.fileno())
        if create:
            os.link(temp, path)
        else:
            os.replace(temp, path)
        try:
            directory_fd = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
        except OSError:
            pass
        return True
    except FileExistsError:
        if create:
            return False
        raise
    finally:
        temp.unlink(missing_ok=True)


def _operation(endpoint, identity_headers, operation_id):
    response = _open(_url(endpoint, "operations/" + urllib.parse.quote(operation_id, safe="")), identity_headers)
    if response.status in (400, 403):
        response.close()
        raise HostBridgeError("Host Bridge rejected operation receipt access", response.status)
    if response.status == 404:
        response.close()
        return "missing", None
    receipt = _json_result(response)
    required = ("requestDigest", "attemptId", "method", "path", "state", "createdAt", "updatedAt", "retentionExpiresAt", "stateChange", "handleConsumption")
    if receipt.get("schema") != "host-bridge.operation-receipt.v1" or receipt.get("operationId") != operation_id or any(not receipt.get(key) for key in required) or receipt.get("method") != "POST" or not str(receipt.get("path", "")).endswith("/call"):
        raise HostBridgeError("Host Bridge operation receipt identity is invalid")
    state = receipt.get("state")
    if state == "outcome_unknown":
        raise HostBridgeError("Host Bridge operation outcome is unknown")
    if state == "in_progress":
        return state, None
    if state != "completed":
        raise HostBridgeError("Host Bridge operation receipt state is invalid")
    response_record = receipt.get("response")
    body = response_record.get("body") if isinstance(response_record, dict) else None
    if not isinstance(body, dict):
        raise HostBridgeError("Host Bridge completed operation has no response body")
    code = int(response_record.get("status", 500))
    if not 200 <= code < 300 or not isinstance(response_record.get("reason"), str) or body.get("status") != "ok":
        raise HostBridgeError("Host Bridge completed operation failed", code)
    result = body.get("result")
    if not isinstance(result, dict) or result.get("capability") != "paper_artifacts.export_filtered" or not isinstance(result.get("data"), dict):
        raise HostBridgeError("Host Bridge operation response capability is invalid", code)
    return "completed", result["data"]


def _operation_data(data, capability):
    if data.get("capability") != capability or not isinstance(data.get("data"), dict):
        raise HostBridgeError("Host Bridge capability response does not match request")
    return data["data"]


def _query_existing(endpoint, identity_headers, operation_id, deadline):
    while True:
        try:
            state, data = _operation(endpoint, identity_headers, operation_id)
        except (OSError, TimeoutError, urllib.error.URLError, http.client.HTTPException):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Host Bridge operation receipt could not be reached")
            time.sleep(min(2, remaining))
            continue
        if state == "completed":
            return data
        if state == "missing":
            return None
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Host Bridge operation is still running")
        time.sleep(min(2, remaining))


def call_host(capability: str, payload: dict, *, run_root: Path, operation_key: str | None = None):
    if not isinstance(capability, str) or not capability or not isinstance(payload, dict):
        raise ValueError("capability and object payload are required")
    endpoint, token, scope = _connection()
    export = capability == "paper_artifacts.export_filtered"
    request_digest = hashlib.sha256(json.dumps({"capability": capability, "input": payload}, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    operation_key = (operation_key or "request-" + request_digest) if export else operation_key
    cache = _cache_paths(Path(run_root).resolve(), operation_key) if export else None
    operation_id = str(uuid.uuid4())
    if cache:
        if cache.parent.is_symlink():
            raise ValueError("operation cache directory cannot be a symlink")
        cache.parent.mkdir(parents=True, exist_ok=True)
        if cache.exists():
            saved = json.loads(cache.read_text(encoding="utf-8"))
            if saved.get("capability") != capability or saved.get("requestDigest") != request_digest or not isinstance(saved.get("operationId"), str):
                raise HostBridgeError("Cached Host Bridge operation does not match request")
            try:
                if str(uuid.UUID(saved["operationId"])) != saved["operationId"]:
                    raise ValueError
            except ValueError as exc:
                raise HostBridgeError("Cached Host Bridge operation ID is invalid") from exc
            operation_id = saved["operationId"]
        else:
            record = {"operationId": operation_id, "capability": capability, "requestDigest": request_digest, "state": "prepared"}
            if not _atomic_json(cache, record, create=True):
                saved = json.loads(cache.read_text(encoding="utf-8"))
                if saved.get("capability") != capability or saved.get("requestDigest") != request_digest:
                    raise HostBridgeError("Concurrent Host Bridge operation key has different input")
                operation_id = saved["operationId"]
    extra = {"X-Zotero-Bridge-Operation-Id": operation_id}
    if export:
        extra["X-Zotero-Bridge-Connection-Mode"] = "remote"
    identity_headers = _headers(token, scope, extra)
    timeout = ARTIFACT_CALL_TIMEOUT if capability.startswith("paper_artifacts.") else CALL_TIMEOUT
    deadline = time.monotonic() + timeout
    existed = bool(cache and cache.exists() and json.loads(cache.read_text(encoding="utf-8")).get("state") in ("prepared", "sent", "completed"))
    try:
        if existed:
            previous = _query_existing(endpoint, identity_headers, operation_id, deadline)
            if previous is not None:
                data = previous
                if data.get("capability") == capability:
                    data = data.get("data", data)
                if not isinstance(data, dict):
                    raise HostBridgeError("Recovered Host Bridge operation payload is malformed")
                data["_host_rest_request"] = {"paper_refs": payload.get("paper_refs", []), "artifact_types": payload.get("artifact_types", []), "operation_id": operation_id}
                return data
        if cache:
            record = {"operationId": operation_id, "capability": capability, "requestDigest": request_digest, "state": "sent"}
            _atomic_json(cache, record)
        response = _open(_url(endpoint, "call"), identity_headers, method="POST", body={"capability": capability, "input": payload}, timeout=CONNECT_IDLE_TIMEOUT)
        result = _json_result(response, deadline)
        data = _operation_data(result, capability)
    except HostBridgeError:
        raise
    except (OSError, TimeoutError, urllib.error.URLError, http.client.HTTPException):
        if not export or not operation_key:
            raise
        recovered = _query_existing(endpoint, identity_headers, operation_id, deadline)
        if recovered is None:
            # The receipt can be absent if the connection failed before Host admission.
            if cache:
                record = {"operationId": operation_id, "capability": capability, "requestDigest": request_digest, "state": "sent"}
                _atomic_json(cache, record)
            response = _open(_url(endpoint, "call"), identity_headers, method="POST", body={"capability": capability, "input": payload}, timeout=CONNECT_IDLE_TIMEOUT)
            data = _operation_data(_json_result(response, deadline), capability)
        else:
            data = recovered
    if export:
        data["_host_rest_request"] = {"paper_refs": payload.get("paper_refs", []), "artifact_types": payload.get("artifact_types", []), "operation_id": operation_id}
    if cache:
        record = {"operationId": operation_id, "capability": capability, "requestDigest": request_digest, "state": "completed"}
        _atomic_json(cache, record)
    return data


def _safe_relative(value):
    if not isinstance(value, str) or not value or "\\" in value or "\x00" in value:
        raise ValueError("invalid export path")
    parts = value.split("/")
    path = PurePosixPath(value)
    if len(parts) > 64 or len(value.encode("utf-16-le")) > 2 * 1024:
        raise ValueError("export path exceeds the archive path budget")
    if path.is_absolute() or any(
        part in ("", ".", "..") or part.endswith((".", " ")) or
        PureWindowsPath(part).is_reserved() or
        any(ord(char) < 32 or char in '<>:"|?*' for char in part)
        for part in parts
    ):
        raise ValueError("export path must be relative and contained")
    return path


def _digest_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(64 * 1024):
            digest.update(chunk)
    return "sha256:" + digest.hexdigest()


def _check_space(path, required):
    if shutil.disk_usage(path).free < required + MIN_FREE:
        raise OSError("insufficient disk space for safe export materialization")


def _manifest_files(manifest, requested_refs, requested_types):
    if not isinstance(manifest, dict) or manifest.get("schema_id") != MANIFEST_SCHEMA or manifest.get("schema_version") != MANIFEST_VERSION or manifest.get("exported_by") != "paper_artifacts.export_filtered" or not isinstance(manifest.get("exported_at"), str) or not isinstance(manifest.get("diagnostics"), list):
        raise ValueError("filtered artifact manifest schema is invalid")
    papers, refs = manifest.get("papers"), manifest.get("paper_refs")
    normalized_refs = list(dict.fromkeys(requested_refs))
    if not isinstance(papers, list) or not isinstance(refs, list) or refs != normalized_refs or [p.get("paper_ref") for p in papers if isinstance(p, dict)] != normalized_refs:
        raise ValueError("filtered artifact manifest paper refs differ from request")
    expected = {}
    for paper in papers:
        if not isinstance(paper, dict) or not isinstance(paper.get("artifacts"), list) or not isinstance(paper.get("diagnostics"), list) or "literature_quality" not in paper:
            raise ValueError("filtered artifact manifest paper row is invalid")
        seen_types = set()
        for artifact in paper["artifacts"]:
            if not isinstance(artifact, dict) or not isinstance(artifact.get("artifact_type"), str) or artifact.get("status") not in ("available", "missing", "invalid", "unavailable"):
                raise ValueError("filtered artifact manifest artifact row is invalid")
            kind = artifact["artifact_type"]
            if kind in seen_types or (requested_types and kind not in requested_types):
                raise ValueError("filtered artifact manifest artifact types differ from request")
            seen_types.add(kind)
            required = ("payload_type", "note_key", "note_title", "payload_types_seen", "payload_hash", "missing_reason", "diagnostics")
            if any(key not in artifact for key in required) or not isinstance(artifact["payload_types_seen"], list) or not isinstance(artifact["diagnostics"], list):
                raise ValueError("filtered artifact manifest row fields are incomplete")
            if artifact["status"] == "available":
                path = str(_safe_relative(artifact.get("content_file")))
                if path in expected:
                    raise ValueError("duplicate manifest content path")
                if not isinstance(artifact.get("content_hash"), str) or len(artifact["content_hash"]) != 71 or not artifact["content_hash"].startswith("sha256:"):
                    raise ValueError("available artifact content hash is missing")
                expected[path] = artifact["content_hash"]
            elif artifact.get("content_file"):
                raise ValueError("non-available artifact unexpectedly has content")
        if requested_types and seen_types != set(requested_types):
            raise ValueError("manifest artifact type coverage differs from request")
    expected[MANIFEST_NAME] = None
    return expected


def _extract_stream(response, expected_size, expected_sha, stage, deadline):
    archive_path = stage / "bundle.zip"
    digest, received = hashlib.sha256(), 0
    _check_space(stage, expected_size + MAX_TOTAL + PEAK_HEADROOM)
    with archive_path.open("xb") as output:
        while True:
            if time.monotonic() >= deadline:
                raise TimeoutError("export download total deadline exceeded")
            chunk = response.read1(64 * 1024)
            if not chunk:
                break
            received += len(chunk)
            if received > expected_size:
                raise ValueError("export download exceeds pinned size")
            digest.update(chunk)
            output.write(chunk)
            _check_space(stage, expected_size - received + MAX_TOTAL + PEAK_HEADROOM)
    if received != expected_size or "sha256:" + digest.hexdigest() != expected_sha:
        raise ValueError("downloaded export bundle failed pinned size or SHA-256")
    return archive_path


def _extract_zip(archive, destination, requested_refs, requested_types, deadline):
    with zipfile.ZipFile(archive) as zf:
        infos, names, files, total, written = zf.infolist(), {}, set(), 0, 0
        if len(infos) > MAX_FILES:
            raise ValueError("archive exceeds export entry count")
        for info in infos:
            raw = info.filename[:-1] if info.is_dir() and info.filename.endswith("/") else info.filename
            rel = _safe_relative(raw)
            name = str(rel)
            folded = unicodedata.normalize("NFKC", name).casefold()
            if folded in names:
                raise ValueError("archive has path aliases or case collisions")
            names[folded] = (name, info.is_dir())
            mode = info.external_attr >> 16
            file_type = mode & 0o170000
            if file_type not in (0, 0o100000, 0o040000) or (info.is_dir() != (file_type == 0o040000) if file_type else False):
                raise ValueError("archive contains a special entry")
            if info.file_size < 0 or info.file_size > MAX_FILE:
                raise ValueError("archive member exceeds size limit")
            total += info.file_size
            if total > MAX_TOTAL:
                raise ValueError("archive exceeds expanded size limit")
            files.add(name) if not info.is_dir() else None
        for folded, (name, is_dir) in names.items():
            parts = PurePosixPath(name).parts
            for index in range(1, len(parts)):
                parent = unicodedata.normalize("NFKC", "/".join(parts[:index])).casefold()
                if parent in names and not names[parent][1]:
                    raise ValueError("archive has file/directory path conflict")
        if MANIFEST_NAME not in files:
            raise ValueError("archive has no filtered artifact manifest")
        for info in infos:
            if time.monotonic() >= deadline:
                raise TimeoutError("export extraction total deadline exceeded")
            rel = _safe_relative(info.filename[:-1] if info.is_dir() and info.filename.endswith("/") else info.filename)
            target = destination.joinpath(*rel.parts)
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            if any(parent.is_symlink() for parent in [target.parent, *target.parent.parents] if parent != destination.parent and parent != destination):
                raise ValueError("archive extraction parent is a symlink")
            size = 0
            with zf.open(info) as source, target.open("xb") as output:
                while chunk := source.read(64 * 1024):
                    if time.monotonic() >= deadline:
                        raise TimeoutError("export extraction total deadline exceeded")
                    size += len(chunk)
                    written += len(chunk)
                    if size > MAX_FILE:
                        raise ValueError("archive member exceeds size limit")
                    output.write(chunk)
                    _check_space(destination, max(0, total - written) + PEAK_HEADROOM)
            if size != info.file_size:
                raise ValueError("archive member size mismatch")
    manifest_path = destination.joinpath(*PurePosixPath(MANIFEST_NAME).parts)
    original = json.loads(manifest_path.read_text(encoding="utf-8"))
    expected = _manifest_files(original, requested_refs, requested_types)
    expected[MANIFEST_NAME] = _digest_file(manifest_path)
    if files != set(expected):
        raise ValueError("archive entries do not match complete manifest")
    for relative, expected_sha in expected.items():
        if _digest_file(destination.joinpath(*PurePosixPath(relative).parts)) != expected_sha:
            raise ValueError("exported artifact content hash differs from manifest")
    return original


def materialize_export(run_root: Path, export_data: dict) -> dict:
    run_root = Path(run_root).resolve()
    bundle = export_data.get("delivery", {}).get("bundle") if isinstance(export_data, dict) else None
    if not isinstance(bundle, dict):
        raise ValueError("export response has no remote bundle descriptor")
    file_id, size, digest = bundle.get("fileId"), bundle.get("size"), bundle.get("sha256")
    if not isinstance(file_id, str) or not file_id or not isinstance(size, int) or isinstance(size, bool) or not 0 <= size <= MAX_CONTAINER or not isinstance(digest, str) or len(digest) != 71 or not digest.startswith("sha256:"):
        raise ValueError("remote bundle descriptor is invalid")
    if bundle.get("sourceKind") != "bridge-export" or bundle.get("contentType") != "application/zip" or bundle.get("owner", {}).get("capability") != "paper_artifacts.export_filtered":
        raise ValueError("remote bundle owner capability is invalid")
    declared_manifest = export_data.get("manifest_file", MANIFEST_NAME)
    if str(_safe_relative(declared_manifest)) != MANIFEST_NAME:
        raise ValueError("export manifest path is not canonical")
    request_info = export_data.get("_host_rest_request", {})
    if not isinstance(request_info, dict):
        raise ValueError("export request metadata is invalid")
    requested_refs = request_info.get("paper_refs", export_data.get("paper_refs"))
    requested_types = request_info.get("artifact_types", export_data.get("artifact_types", []))
    status_rows = export_data.get("artifact_statuses")
    if not isinstance(status_rows, list):
        raise ValueError("export response is missing artifact statuses")
    if not isinstance(requested_refs, list) or not requested_refs or not all(isinstance(ref, str) for ref in requested_refs) or not isinstance(requested_types, list) or not all(isinstance(kind, str) for kind in requested_types):
        raise ValueError("export response is missing request reconciliation data")
    if export_data.get("paper_refs") != list(dict.fromkeys(requested_refs)):
        raise ValueError("export response paper refs differ from request")
    endpoint, token, scope = _connection()
    headers = _headers(token, scope, {"X-Zotero-Bridge-Connection-Mode": "remote"})
    operation_id = request_info.get("operation_id")
    if operation_id:
        headers["X-Zotero-Bridge-Operation-Id"] = operation_id
    url = _url(endpoint, "files/" + urllib.parse.quote(file_id, safe=""))
    deadline = time.monotonic() + EXPORT_TIMEOUT
    stage_root = run_root / ".host_exports"
    if stage_root.is_symlink():
        raise ValueError("managed export directory cannot be a symlink")
    run_root.mkdir(parents=True, exist_ok=True)
    _check_space(run_root, size + MAX_TOTAL + PEAK_HEADROOM)
    stage_root.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=".stage-", dir=stage_root))
    try:
        response = _open(url, headers, timeout=CONNECT_IDLE_TIMEOUT)
        if response.status != 200:
            status = response.status
            response.close()
            raise HostBridgeError("Host Bridge export download failed", status)
        try:
            response.fp.raw._sock.settimeout(FILE_IDLE_TIMEOUT)
            archive = _extract_stream(response, size, digest, stage, deadline)
        finally:
            response.close()
        content = stage / "content"
        content.mkdir()
        original = _extract_zip(archive, content, requested_refs, requested_types, deadline)
        manifest_statuses = sorted((paper["paper_ref"], row["artifact_type"], row["status"], row["missing_reason"]) for paper in original["papers"] for row in paper["artifacts"])
        response_statuses = sorted((row.get("paper_ref"), row.get("artifact_type"), row.get("status"), row.get("missing_reason")) for row in status_rows if isinstance(row, dict))
        if len(response_statuses) != len(status_rows) or manifest_statuses != response_statuses:
            raise ValueError("manifest artifact statuses differ from export response")
        output_manifest = content / "manifest.json"
        (content / "host-manifest.json").write_bytes((content / MANIFEST_NAME).read_bytes())
        output_name = hashlib.sha256((file_id + digest).encode()).hexdigest()
        base = PurePosixPath(".host_exports") / output_name
        original["manifest_file"] = str(base / "manifest.json")
        original["host_manifest_file"] = str(base / "host-manifest.json")
        for paper in original["papers"]:
            for artifact in paper["artifacts"]:
                if artifact.get("status") == "available":
                    artifact["content_file"] = str(base / PurePosixPath(artifact["content_file"]))
        output_manifest.write_text(json.dumps(original, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (content / MANIFEST_NAME).unlink()
        destination = stage_root / output_name
        if destination.exists():
            if destination.is_symlink():
                raise ValueError("managed export cache cannot be a symlink")
            if any(path.is_symlink() for path in destination.rglob("*")):
                raise ValueError("managed export cache contains a symlink")
            staged = {str(p.relative_to(content)): _digest_file(p) for p in content.rglob("*") if p.is_file()}
            existing = {str(p.relative_to(destination)): _digest_file(p) for p in destination.rglob("*") if p.is_file()}
            if staged != existing:
                raise ValueError("existing managed export cache differs from verified bundle")
            shutil.rmtree(stage)
        else:
            os.replace(content, destination)
            shutil.rmtree(stage)
        manifest_rel = str(PurePosixPath(".host_exports") / output_name / "manifest.json")
        return {"manifest_file": manifest_rel}
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--health", action="store_true")
    parser.add_argument("--materialize-export", type=Path)
    parser.add_argument("--call", metavar="CAPABILITY")
    parser.add_argument("--input", type=Path)
    parser.add_argument("--operation-key")
    parser.add_argument("--run-root", type=Path, default=Path.cwd())
    args = parser.parse_args()
    if args.health:
        result = host_health()
    elif args.materialize_export:
        result = materialize_export(args.run_root, json.loads(args.materialize_export.read_text(encoding="utf-8")))
    elif args.call:
        if not args.input:
            parser.error("--call requires --input JSON file")
        result = call_host(args.call, json.loads(args.input.read_text(encoding="utf-8")), run_root=args.run_root, operation_key=args.operation_key)
        if args.call == "paper_artifacts.export_filtered" and result.get("delivery"):
            result = {**result, **materialize_export(args.run_root, result)}
    else:
        parser.error("specify --health or --materialize-export")
    print(json.dumps(result, ensure_ascii=False, indent=2))
