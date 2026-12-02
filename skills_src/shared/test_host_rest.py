import hashlib
import http.server
import io
import json
import os
import tempfile
import threading
import unittest
import urllib.parse
import zipfile
from pathlib import Path
from unittest.mock import patch

import host_rest


PAPER = "1:FIXTURE"
ARTIFACT_PATH = "runtime/payloads/artifacts/FIXTURE/digest.md"
CONTENT = b"filtered artifact body\n"


def manifest():
    return {
        "schema_id": host_rest.MANIFEST_SCHEMA,
        "schema_version": "1.1.0",
        "exported_by": "paper_artifacts.export_filtered",
        "exported_at": "2026-12-02T00:00:00Z",
        "paper_refs": [PAPER],
        "papers": [{"paper_ref": PAPER, "artifacts": [{
            "artifact_type": "digest", "payload_type": "digest-markdown", "status": "available",
            "note_key": "FIXTURE", "note_title": "Digest", "payload_types_seen": ["digest-markdown"],
            "payload_hash": "sha256:opaque-payload-identity", "missing_reason": "", "diagnostics": [],
            "content_file": ARTIFACT_PATH, "content_hash": "sha256:" + hashlib.sha256(CONTENT).hexdigest(),
        }], "literature_quality": None, "diagnostics": []}],
        "diagnostics": [],
    }


def zip_bytes(members):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in members.items():
            archive.writestr(name, content)
    return stream.getvalue()


class PeerState:
    def __init__(self):
        self.bundle = zip_bytes({host_rest.MANIFEST_NAME: json.dumps(manifest()).encode(), ARTIFACT_PATH: CONTENT})
        self.file_gets = 0
        self.operation_gets = 0
        self.call_headers = {}
        self.get_headers = []
        self.calls = 0
        self.reject_call = False


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        state = self.server.state
        state.calls += 1
        state.call_headers = dict(self.headers)
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if state.reject_call:
            return self.reply(403, {"status": "error", "error": {"code": "permission_denied", "message": "denied"}})
        data = {
            "paper_refs": [PAPER], "manifest_file": host_rest.MANIFEST_NAME,
            "artifact_statuses": [{"paper_ref": PAPER, "artifact_type": "digest", "payload_type": "digest-markdown", "status": "available", "missing_reason": ""}],
            "delivery": {"mode": "bridge-download", "bundle": {
                "fileId": "file1", "size": len(state.bundle),
                "sourceKind": "bridge-export", "contentType": "application/zip", "displayName": "export.zip",
                "sha256": "sha256:" + hashlib.sha256(state.bundle).hexdigest(),
                "owner": {"capability": "paper_artifacts.export_filtered"},
            }},
        }
        operation_id = self.headers["X-Zotero-Bridge-Operation-Id"]
        self.server.receipts[operation_id] = {"schema": "host-bridge.operation-receipt.v1", "operationId": operation_id, "requestDigest": "sha256:request", "attemptId": "attempt-1", "method": "POST", "path": "/bridge/v2/call", "state": "completed", "createdAt": "now", "updatedAt": "now", "retentionExpiresAt": "later", "stateChange": "unchanged", "handleConsumption": "unconsumed", "response": {"status": 200, "reason": "OK", "body": {"status": "ok", "result": {"capability": request["capability"], "data": data}}}}
        self.close_connection = True

    def do_GET(self):
        self.server.state.get_headers.append(dict(self.headers))
        if "/operations/" in self.path:
            self.server.state.operation_gets += 1
            operation_id = urllib.parse.unquote(self.path.rsplit("/", 1)[-1])
            receipt = self.server.receipts.get(operation_id)
            if receipt is None:
                return self.reply(404, {"status": "error", "error": {"code": "operation_not_found"}})
            return self.reply(200, {"status": "ok", "result": receipt})
        if self.path.endswith("/files/file1"):
            self.server.state.file_gets += 1
            self.send_response(200); self.end_headers(); self.wfile.write(self.server.state.bundle)
            return
        self.reply(404, {"status": "error", "error": {"code": "not_found"}})

    def reply(self, status, value):
        raw = json.dumps(value).encode()
        self.send_response(status); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def log_message(self, *_args):
        pass


class HostRestTests(unittest.TestCase):
    def setUp(self):
        self.state = PeerState()
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.state = self.state
        self.server.receipts = {}
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.env = patch.dict(os.environ, {
            "ZOTERO_BRIDGE_ENDPOINT": f"http://127.0.0.1:{self.server.server_port}/bridge/v2",
            "ZOTERO_BRIDGE_TOKEN": "loopback-task-token",
            "ZOTERO_BRIDGE_SCOPE": '{"kind":"acp-skill-run","requestId":"run-1"}',
        })
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.server.shutdown(); self.server.server_close(); self.thread.join(timeout=2)
        self.temp.cleanup()

    def test_scoped_loopback_recovers_lost_export_and_materializes_immutable_owned_tree(self):
        data = host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=self.root, operation_key="op-stable")
        self.assertEqual(data["paper_refs"], [PAPER])
        self.assertEqual(self.state.operation_gets, 2)
        self.assertEqual(self.state.call_headers["Authorization"], "Bearer loopback-task-token")
        self.assertEqual(self.state.call_headers["X-Zotero-Bridge-Scope"], os.environ["ZOTERO_BRIDGE_SCOPE"])
        self.assertEqual(self.state.call_headers["X-Zotero-Bridge-Connection-Mode"], "remote")
        self.assertTrue(all(h["Authorization"] == self.state.call_headers["Authorization"] and h["X-Zotero-Bridge-Scope"] == self.state.call_headers["X-Zotero-Bridge-Scope"] for h in self.state.get_headers))
        self.assertTrue(all(h["X-Zotero-Bridge-Connection-Mode"] == "remote" for h in self.state.get_headers))
        self.assertTrue(all(h["X-Zotero-Bridge-Operation-Id"] == self.state.call_headers["X-Zotero-Bridge-Operation-Id"] for h in self.state.get_headers))
        with patch.object(host_rest, "_check_space"):
            result = host_rest.materialize_export(self.root, data)
        materialized = json.loads((self.root / result["manifest_file"]).read_text())
        artifact = materialized["papers"][0]["artifacts"][0]
        self.assertEqual((self.root / artifact["content_file"]).read_bytes(), CONTENT)
        self.assertEqual(artifact["content_hash"], "sha256:" + hashlib.sha256(CONTENT).hexdigest())
        self.assertEqual(materialized["host_manifest_file"], str(Path(result["manifest_file"]).parent / "host-manifest.json"))
        self.assertTrue((self.root / materialized["host_manifest_file"]).is_file())
        self.assertEqual(self.state.file_gets, 1)
        # The cache can be reused only after validating transferred bytes again.
        cached_file = self.root / artifact["content_file"]
        cached_file.write_bytes(b"corrupt")
        with patch.object(host_rest, "_check_space"), self.assertRaisesRegex(ValueError, "cache differs"):
            host_rest.materialize_export(self.root, data)
        self.assertFalse(any((self.root / ".host_exports").glob(".stage-*")))
        external = self.root / "outside.txt"
        external.write_bytes(CONTENT)
        cached_file.unlink()
        cached_file.symlink_to(external)
        with patch.object(host_rest, "_check_space"), self.assertRaisesRegex(ValueError, "symlink"):
            host_rest.materialize_export(self.root, data)
        self.assertFalse(any((self.root / ".host_exports").glob(".stage-*")))

    def test_export_cache_reuses_completed_operation_without_resending_post(self):
        data = host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=self.root, operation_key="op-stable")
        self.assertEqual(self.state.operation_gets, 2)
        self.assertEqual(data["paper_refs"], [PAPER])
        first_id = json.loads(next((self.root / ".host_bridge_operations").glob("*.json")).read_text())["operationId"]
        again = host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=self.root, operation_key="op-stable")
        self.assertEqual(again["paper_refs"], [PAPER])
        self.assertEqual(self.state.calls, 1)
        self.assertEqual(first_id, self.state.call_headers["X-Zotero-Bridge-Operation-Id"])
        self.assertNotEqual(first_id, "op-stable")
        other_root = self.root / "other-run"
        other_root.mkdir()
        host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=other_root, operation_key="op-stable")
        other_id = json.loads(next((other_root / ".host_bridge_operations").glob("*.json")).read_text())["operationId"]
        self.assertNotEqual(first_id, other_id)
        cached = next((self.root / ".host_bridge_operations").glob("*.json"))
        self.assertEqual(json.loads(cached.read_text())["operationId"], first_id)

    def test_explicit_remote_rejection_does_not_poll_operation_receipt(self):
        self.state.reject_call = True
        with self.assertRaises(host_rest.HostBridgeError) as error:
            host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=self.root, operation_key="denied-stage")
        self.assertEqual(error.exception.status, 403)
        self.assertEqual(self.state.operation_gets, 1)  # One preflight lookup; no post-error polling.

    def test_download_failure_cleans_owned_stage_and_preserves_existing_files(self):
        data = host_rest.call_host("paper_artifacts.export_filtered", {"paper_refs": [PAPER], "artifact_types": ["digest"]}, run_root=self.root, operation_key="failed-download")
        old = self.root / "runtime" / "payloads" / "user.txt"
        old.parent.mkdir(parents=True)
        old.write_text("keep")
        self.state.bundle += b"tamper"
        with patch.object(host_rest, "_check_space"), self.assertRaisesRegex(ValueError, "pinned size"):
            host_rest.materialize_export(self.root, data)
        self.assertEqual(old.read_text(), "keep")
        self.assertEqual(list((self.root / ".host_exports").glob(".stage-*")), [])

    def test_https_endpoint_and_redirects_are_supported_safely(self):
        self.assertEqual((host_rest.CONNECT_IDLE_TIMEOUT, host_rest.FILE_IDLE_TIMEOUT, host_rest.CALL_TIMEOUT, host_rest.ARTIFACT_CALL_TIMEOUT, host_rest.EXPORT_TIMEOUT), (10, 30, 45, 124, 1800))
        self.assertEqual(host_rest.MAX_FILES, 100 * 4 + 1)
        self.assertEqual(host_rest.MAX_CONTAINER, 50 * 1024 * 1024 + 256 * 1024 * 1024)
        with patch.dict(os.environ, {"ZOTERO_BRIDGE_ENDPOINT": "https://localhost:1234/bridge/v2"}):
            endpoint, _, _ = host_rest._connection()
            self.assertTrue(endpoint.startswith("https://"))
        self.assertEqual(host_rest._url("https://bridge.example/bridge/v2", "files/abc"), "https://bridge.example/bridge/v2/files/abc")
        with self.assertRaises(ValueError):
            host_rest._url("https://bridge.example/bridge/v2", "https://attacker.example/file")

    def test_manifest_path_and_archive_alias_rejections(self):
        for path in ("../outside", "a//b", "a/./b", "C:/temp", "a/../b", "x/NUL.txt", "a/" * 64 + "b", "文" * 1025):
            with self.subTest(path=path), self.assertRaises(ValueError):
                host_rest._safe_relative(path)
        raw = zip_bytes({host_rest.MANIFEST_NAME: b"{}", "runtime/payloads/A.txt": b"x", "runtime/payloads/a.txt": b"y"})
        with tempfile.TemporaryDirectory() as root:
            with self.assertRaisesRegex(ValueError, "aliases|case collisions"):
                host_rest._extract_zip(self._zipfile(raw, root), Path(root) / "out", [PAPER], ["digest"], 10**12)

    def test_zip64_archive_is_read_and_scope_and_container_limits_match_contract(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w", allowZip64=True) as archive:
            with archive.open("small.txt", "w", force_zip64=True) as entry:
                entry.write(b"zip64")
        with zipfile.ZipFile(io.BytesIO(stream.getvalue())) as archive:
            self.assertEqual(archive.read("small.txt"), b"zip64")
        self.assertEqual(host_rest.MAX_FILES, 401)
        self.assertEqual(host_rest.MAX_CONTAINER, 306 * 1024 * 1024)

    def test_atomic_operation_cache_creation_has_one_concurrent_winner(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "operation.json"
            barrier = threading.Barrier(2)
            results = []
            def create(value):
                barrier.wait()
                results.append(host_rest._atomic_json(path, {"operationId": value}, create=True))
            threads = [threading.Thread(target=create, args=("a",)), threading.Thread(target=create, args=("b",))]
            for thread in threads: thread.start()
            for thread in threads: thread.join()
            self.assertEqual(sorted(results), [False, True])
            self.assertIn(json.loads(path.read_text())["operationId"], ("a", "b"))
            self.assertEqual(list(Path(root).glob("*.tmp")), [])

    def test_manifest_content_hash_is_verified_against_actual_text(self):
        broken_manifest = manifest()
        broken_manifest["papers"][0]["artifacts"][0]["content_hash"] = "sha256:" + hashlib.sha256(b"different").hexdigest()
        raw = zip_bytes({host_rest.MANIFEST_NAME: json.dumps(broken_manifest).encode(), ARTIFACT_PATH: CONTENT})
        with tempfile.TemporaryDirectory() as root:
            with self.assertRaisesRegex(ValueError, "content hash differs"):
                host_rest._extract_zip(self._zipfile(raw, root), Path(root) / "out", [PAPER], ["digest"], 10**12)
            self.assertEqual(list((Path(root) / "out").parent.glob(".stage-*")), [])

    @staticmethod
    def _zipfile(raw, root):
        path = Path(root) / "bad.zip"
        path.write_bytes(raw)
        return path


if __name__ == "__main__":
    unittest.main()
