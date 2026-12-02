import { assert } from "chai";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  canonicalSynthesisTopicPathId,
  computeSynthesisTopicCurrentHashes,
} from "../../packages/synthesis-application/src/topicCanonical";
import type { SynthesisHostReadPort } from "../../packages/synthesis-contracts/src";
import { hashSynthesisEngineCanonicalJson } from "../../packages/synthesis-engine/src/canonicalJson";
import { buildSynthesisStoragePaths } from "../../src/modules/synthesis/foundation";
import {
  readReadonlyTopicDetail,
  resolveReadonlyTopicDigest,
} from "../../src/modules/harness/synthesisReadonlyTopic";

const root = "C:/readonly";
const topicId = "topic:readonly";
const paperRef = "1:ABCD1234";

function fixture() {
  const sections = { topic: { id: topicId, title: "Readonly Topic" } };
  const artifact = {
    topic: sections.topic,
    source_papers: [
      {
        paper_ref: paperRef,
        triage: { core_digest: "internal projection field" },
        digest_ref: {
          paper_ref: paperRef,
          payload_type: "digest-markdown",
          payload_hash: "sha256:recorded",
        },
      },
    ],
  };
  const metadata = {
    schema_id: "synthesis.topic_artifact_metadata",
    schema_version: "1.0.0",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    data: { topic_id: topicId },
  };
  const manifest = {
    topic_id: topicId,
    sections: { topic: { path: "topic.json", content_type: "json" } },
    section_hashes: {},
    artifact_hash: "",
    metadata_hash: "",
  };
  const hashes = computeSynthesisTopicCurrentHashes({
    manifest,
    artifact,
    metadata,
    sections,
  });
  manifest.artifact_hash = hashes.artifactHash;
  manifest.metadata_hash = hashes.metadataHash;
  manifest.section_hashes = hashes.sectionHashes;
  const pathId = canonicalSynthesisTopicPathId(topicId);
  const files = new Map<string, string>([
    ["manifest.json", JSON.stringify(manifest)],
    ["artifact.json", JSON.stringify(artifact)],
    ["metadata.json", JSON.stringify(metadata)],
    ["sections/topic.json", JSON.stringify(sections.topic)],
  ]);
  const paths = buildSynthesisStoragePaths(root, pathId);
  return {
    manifest,
    pathId,
    files,
    paths,
    io: {
      async list(directory: string) {
        assert.equal(directory, paths.currentRoot);
        return [...files.keys()];
      },
      async read(path: string) {
        return files.get(path.slice(paths.currentRoot.length + 1)) ?? null;
      },
    },
  };
}

function hostPort(args: {
  readiness?: Record<string, unknown>;
  read?: Record<string, unknown>;
}) {
  let receivedRef = "";
  let readCount = 0;
  const host = {
    artifacts: {
      async readiness(request: { paperRefs: string[] }) {
        receivedRef = request.paperRefs[0] || "";
        return (
          args.readiness || {
            artifacts: [
              {
                paperRef,
                artifactType: "digest",
                status: "available",
                locator: "readonly:locator",
                payloadHash: "sha256:recorded",
                payloadType: "digest-markdown",
                diagnostics: [],
              },
            ],
          }
        );
      },
      async read() {
        readCount += 1;
        return (
          args.read || {
            status: "available",
            payloadHash: "sha256:recorded",
            content: {
              kind: "text",
              text: "# Digest",
              mediaType: "text/markdown",
            },
            diagnostics: [],
          }
        );
      },
    },
  } as unknown as SynthesisHostReadPort;
  return { host, receivedRef: () => receivedRef, readCount: () => readCount };
}

describe("Synthesis readonly Topic detail", function () {
  it("publishes a canonical current snapshot after identity and hash validation", async function () {
    const current = fixture();
    const detail = await readReadonlyTopicDetail({
      root,
      topicId,
      files: current.io,
    });
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok) return;
    assert.equal(detail.pathId, current.pathId);
    assert.equal(detail.title, "Readonly Topic");
    assert.equal(detail.source_papers[0].paper_ref, paperRef);
    assert.notProperty(detail.source_papers[0], "triage");
    assert.notProperty(detail.artifact!.source_papers![0], "triage");
  });

  it("reads production files through the bounded readonly filesystem adapter", async function () {
    const runtimeRoot = await mkdtemp(
      path.join(tmpdir(), "synthesis-topic-readonly-"),
    );
    try {
      const current = fixture();
      const currentRoot = buildSynthesisStoragePaths(
        runtimeRoot,
        current.pathId,
      ).currentRoot;
      for (const [relative, content] of current.files) {
        const target = path.join(currentRoot, ...relative.split("/"));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, content, "utf8");
      }
      const detail = await readReadonlyTopicDetail({
        root: runtimeRoot,
        topicId,
      });
      assert.equal(detail.ok, true, JSON.stringify(detail));
    } finally {
      await rm(runtimeRoot, { recursive: true, force: true });
    }
  });

  it("rejects mismatched canonical content and identity", async function () {
    const badHash = fixture();
    badHash.files.set(
      "sections/topic.json",
      JSON.stringify({ id: topicId, title: "tampered" }),
    );
    assert.equal(
      (await readReadonlyTopicDetail({ root, topicId, files: badHash.io })).ok,
      false,
    );

    const badIdentity = fixture();
    badIdentity.manifest.topic_id = "topic:other";
    badIdentity.files.set(
      "manifest.json",
      JSON.stringify(badIdentity.manifest),
    );
    assert.equal(
      (await readReadonlyTopicDetail({ root, topicId, files: badIdentity.io }))
        .ok,
      false,
    );
  });

  it("accepts Rust-verified legacy metadata hashes without skipping validation", async function () {
    const current = fixture();
    const metadata = JSON.parse(current.files.get("metadata.json")!);
    const legacyHash = hashSynthesisEngineCanonicalJson(metadata.data);
    metadata.data.metadata_hash = legacyHash;
    current.manifest.metadata_hash = legacyHash;
    current.files.set("metadata.json", JSON.stringify(metadata));
    current.files.set("manifest.json", JSON.stringify(current.manifest));
    const detail = await readReadonlyTopicDetail({
      root,
      topicId,
      files: current.io,
    });
    assert.equal(detail.ok, true);
    assert.equal(detail.manifest?.metadata_hash, legacyHash);

    metadata.data.title = "tampered";
    current.files.set("metadata.json", JSON.stringify(metadata));
    const invalid = await readReadonlyTopicDetail({
      root,
      topicId,
      files: current.io,
    });
    assert.equal(invalid.ok, false);
    assert.include(invalid.diagnostics, "canonical_hash_mismatch");
  });

  it("reports a missing current snapshot as unavailable", async function () {
    const current = fixture();
    current.files.clear();
    const detail = await readReadonlyTopicDetail({
      root,
      topicId,
      files: current.io,
    });
    assert.equal(detail.ok, false);
    assert.equal(detail.status, "unavailable");
    assert.include(detail.diagnostics, "canonical_snapshot_missing");
  });

  it("reads digest only for a verified Topic ref and rejects stale or unavailable data", async function () {
    const current = fixture();
    const detail = await readReadonlyTopicDetail({
      root,
      topicId,
      files: current.io,
    });
    const readyPort = hostPort({});
    const digest = await resolveReadonlyTopicDigest({
      detail,
      paperRef,
      libraryId: 1,
      host: readyPort.host,
    });
    assert.equal(digest.ok, true);
    assert.equal(digest.digest_markdown, "# Digest");
    assert.equal(readyPort.receivedRef(), paperRef);

    const stalePort = hostPort({
      readiness: {
        artifacts: [
          {
            paperRef,
            artifactType: "digest",
            status: "available",
            locator: "readonly:locator",
            payloadHash: "sha256:new",
            diagnostics: [],
          },
        ],
      },
    });
    const stale = await resolveReadonlyTopicDigest({
      detail,
      paperRef,
      libraryId: 1,
      host: stalePort.host,
    });
    assert.equal(stale.status, "unavailable");
    assert.equal(stale.source_changed, true);
    assert.equal(stalePort.readCount(), 0);

    const missingPort = hostPort({ readiness: { artifacts: [] } });
    const missing = await resolveReadonlyTopicDigest({
      detail,
      paperRef: "1:NOTINREFS",
      libraryId: 1,
      host: missingPort.host,
    });
    assert.equal(missing.status, "unavailable");
    assert.equal(missingPort.readCount(), 0);
  });
});
