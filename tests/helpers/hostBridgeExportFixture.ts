import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  createStoreZipBytes,
  type StoreZipEntry,
} from "../../src/modules/zipStore";

export function packageFixtureExport(
  root: string,
  refs: string[],
  types: string[],
) {
  const manifestFile = "runtime/payloads/paper-artifacts-manifest.json";
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, manifestFile), "utf8"),
  );
  Object.assign(manifest, {
    schema_id: "synthesis.filtered_paper_artifacts_manifest",
    schema_version: "1.1.0",
    exported_by: "paper_artifacts.export_filtered",
    paper_refs: refs,
  });
  const sha256 = (value: Uint8Array) =>
    "sha256:" + createHash("sha256").update(value).digest("hex");
  const entries: StoreZipEntry[] = [];
  const statuses = [];
  for (const paper of manifest.papers) {
    for (const type of types) {
      if (
        !paper.artifacts.some(
          (entry: { artifact_type: string }) => entry.artifact_type === type,
        )
      )
        paper.artifacts.push({
          artifact_type: type,
          payload_type: "",
          status: "missing",
          missing_reason: "absent",
        });
    }
    for (const artifact of paper.artifacts) {
      Object.assign(artifact, {
        note_key: "",
        note_title: "",
        payload_types_seen: [],
        payload_hash: "",
        diagnostics: [],
        missing_reason: artifact.missing_reason ?? "",
      });
      const { artifact_type, status, payload_type } = artifact;
      statuses.push({
        paper_ref: paper.paper_ref,
        artifact_type,
        status,
        payload_type,
        missing_reason: artifact.missing_reason ?? "",
      });
      if (status !== "available") continue;
      const bytes = fs.readFileSync(path.join(root, artifact.content_file));
      artifact.content_hash = sha256(bytes);
      entries.push({ name: artifact.content_file, bytes });
    }
  }
  entries.push({ name: manifestFile, text: JSON.stringify(manifest) });
  const bytes = Buffer.from(createStoreZipBytes(entries));
  const digest = sha256(bytes);
  const file = {
    fileId: "file-" + digest.slice(7),
    sourceKind: "bridge-export",
    contentType: "application/zip",
    displayName: "paper-artifacts.zip",
    sha256: digest,
    size: bytes.length,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 1800_000).toISOString(),
    owner: { capability: manifest.exported_by },
  };
  return {
    file,
    bytes,
    data: {
      paper_refs: refs,
      manifest_file: manifestFile,
      artifact_statuses: statuses,
      diagnostics: [],
      delivery: { mode: "bridge-download", bundle: file },
    },
  };
}
