import { lstat, open, opendir, realpath } from "node:fs/promises";
import path from "node:path";
import {
  canonicalSynthesisTopicPathId,
  canonicalSynthesisTopicSectionFileName,
  rebuildSynthesisTopicCanonicalSnapshot,
  type SynthesisTopicCanonicalSnapshot,
} from "../../../packages/synthesis-application/src/topicCanonical";
import { hashSynthesisEngineCanonicalJson } from "../../../packages/synthesis-engine/src/canonicalJson";
import {
  rebuildSynthesisArtifactCapabilityResult,
  rebuildSynthesisWorkbenchTopicDetailResult,
  type SynthesisHostReadPort,
} from "../../../packages/synthesis-contracts/src";
import { buildSynthesisStoragePaths } from "../synthesis/foundation";

export type TopicFiles = {
  list(directory: string): Promise<string[]>;
  read(path: string): Promise<string | null>;
};

const MAX_CURRENT_ENTRIES = 1024;
const MAX_CURRENT_FILE_BYTES = 8 * 1024 * 1024;
const MAX_CURRENT_BYTES = 32 * 1024 * 1024;

async function rejectSymlinkComponents(value: string) {
  const absolute = path.resolve(value);
  const { root } = path.parse(absolute);
  let current = root;
  for (const segment of absolute
    .slice(root.length)
    .split(path.sep)
    .filter(Boolean)) {
    current = path.join(current, segment);
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) throw new Error("canonical_symlink_rejected");
  }
  return absolute;
}

function contained(root: string, target: string) {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) &&
      !relative.startsWith(`..${path.sep}`) &&
      relative !== "..")
  );
}

function createNodeReadonlyTopicFiles(
  root: string,
  currentRoot: string,
): TopicFiles {
  const rootPath = path.resolve(root);
  const currentPath = path.resolve(currentRoot);
  const files = new Map<string, number>();
  let totalBytes = 0;
  let entries = 0;

  async function validateDirectory(directory: string) {
    const [safeRoot, safeDirectory] = await Promise.all([
      rejectSymlinkComponents(rootPath),
      rejectSymlinkComponents(directory),
    ]);
    const [rootReal, directoryReal] = await Promise.all([
      realpath(safeRoot),
      realpath(safeDirectory),
    ]);
    if (!contained(rootReal, directoryReal)) {
      throw new Error("canonical_path_invalid");
    }
    return directoryReal;
  }

  return {
    async list(directory) {
      files.clear();
      totalBytes = 0;
      entries = 0;
      if (path.resolve(directory) !== currentPath)
        throw new Error("canonical_path_invalid");
      let directoryReal: string;
      try {
        directoryReal = await validateDirectory(directory);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw error;
      }
      const output: string[] = [];
      const visit = async (
        absoluteDirectory: string,
        prefix: string,
      ): Promise<void> => {
        const directoryHandle = await opendir(absoluteDirectory);
        for await (const entry of directoryHandle) {
          entries += 1;
          if (entries > MAX_CURRENT_ENTRIES)
            throw new Error("canonical_snapshot_too_large");
          const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
          const absolute = path.join(absoluteDirectory, entry.name);
          const stat = await lstat(absolute);
          if (stat.isSymbolicLink())
            throw new Error("canonical_symlink_rejected");
          if (stat.isDirectory()) {
            await visit(absolute, relative);
          } else if (stat.isFile()) {
            if (stat.size > MAX_CURRENT_FILE_BYTES)
              throw new Error("canonical_snapshot_too_large");
            totalBytes += stat.size;
            if (totalBytes > MAX_CURRENT_BYTES)
              throw new Error("canonical_snapshot_too_large");
            files.set(relative, stat.size);
            output.push(relative);
          } else {
            throw new Error("canonical_unknown_file");
          }
        }
      };
      await visit(directoryReal, "");
      return output;
    },
    async read(filePath) {
      const relative = filePath
        .slice(currentPath.length + 1)
        .replace(/\\/g, "/");
      const expectedSize = files.get(relative);
      if (
        expectedSize === undefined ||
        relative.startsWith("/") ||
        relative
          .split("/")
          .some((part) => !part || part === "." || part === "..")
      ) {
        throw new Error("canonical_path_invalid");
      }
      const absolute = path.resolve(currentPath, ...relative.split("/"));
      if (!contained(currentPath, absolute))
        throw new Error("canonical_path_invalid");
      await rejectSymlinkComponents(absolute);
      const [currentReal, fileReal] = await Promise.all([
        realpath(currentPath),
        realpath(absolute),
      ]);
      if (!contained(currentReal, fileReal))
        throw new Error("canonical_path_invalid");
      const stat = await lstat(absolute);
      if (
        stat.isSymbolicLink() ||
        !stat.isFile() ||
        stat.size !== expectedSize
      ) {
        throw new Error("canonical_snapshot_invalid");
      }
      const handle = await open(absolute, "r");
      try {
        const opened = await handle.stat();
        if (!opened.isFile() || opened.size !== expectedSize) {
          throw new Error("canonical_snapshot_invalid");
        }
        const bytes = Buffer.alloc(expectedSize + 1);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        if (bytesRead !== expectedSize)
          throw new Error("canonical_snapshot_invalid");
        const content = bytes.subarray(0, bytesRead).toString("utf8");
        if (
          !Buffer.from(content, "utf8").equals(bytes.subarray(0, bytesRead))
        ) {
          throw new Error("canonical_snapshot_invalid");
        }
        return content;
      } finally {
        await handle.close();
      }
    },
  };
}

const SAFE_DIAGNOSTICS = new Set([
  "canonical_asset_path_invalid",
  "canonical_hash_mismatch",
  "canonical_path_identity_mismatch",
  "canonical_path_invalid",
  "canonical_snapshot_incomplete",
  "canonical_snapshot_invalid",
  "canonical_snapshot_too_large",
  "canonical_detail_dto_invalid",
  "canonical_snapshot_read_failed",
  "canonical_snapshot_missing",
  "canonical_snapshot_contract_invalid",
  "canonical_topic_identity_invalid",
  "canonical_symlink_rejected",
  "canonical_unknown_file",
]);

function unavailable(topicId: string, diagnostic: string) {
  return rebuildSynthesisWorkbenchTopicDetailResult({
    ok: false,
    status: "unavailable",
    topicId,
    title: "",
    source_papers: [],
    diagnostics: [
      SAFE_DIAGNOSTICS.has(diagnostic)
        ? diagnostic
        : "canonical_snapshot_unavailable",
    ],
  });
}

function snapshotDiagnostic(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (SAFE_DIAGNOSTICS.has(message)) return message;
  if (error instanceof SyntaxError) return "canonical_snapshot_invalid";
  if (
    error instanceof Error &&
    error.name === "SynthesisTopicCanonicalContractError"
  )
    return "canonical_snapshot_contract_invalid";
  const candidate = error as {
    code?: unknown;
    details?: { location?: unknown };
  };
  if (candidate?.code === "ENOENT") return "canonical_snapshot_missing";
  if (candidate?.code === "EACCES" || candidate?.code === "EPERM")
    return "canonical_snapshot_read_failed";
  if (
    typeof candidate?.details?.location === "string" &&
    candidate.details.location.includes("client-topic-workbench.schema.json")
  ) {
    return "canonical_detail_dto_invalid";
  }
  if (typeof candidate?.details?.location === "string")
    return "canonical_snapshot_invalid";
  return "canonical_snapshot_unavailable";
}

function pickFields(value: unknown, fields: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    fields
      .filter((field) => field in value)
      .map((field) => [field, (value as Record<string, unknown>)[field]]),
  );
}

function stringList(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is string =>
          typeof entry === "string" && Boolean(entry.trim()),
      )
    : [];
}

function projectResolvedPaper(value: unknown) {
  const paper = pickFields(value, [
    "paper_ref",
    "item_key",
    "title",
    "year",
    "summary",
    "synthesis_role",
    "match_reasons",
    "authors",
    "role",
    "context_selection_score",
    "caveats",
  ]);
  if (typeof paper.paper_ref !== "string" || !paper.paper_ref.trim())
    throw new Error("canonical_topic_identity_invalid");
  for (const field of ["match_reasons", "authors", "caveats"])
    if (field in paper) paper[field] = stringList(paper[field]);
  const digest = pickFields((value as Record<string, unknown>).digest_ref, [
    "paper_ref",
    "payload_type",
    "note_key",
    "path",
    "locator",
    "payload_hash",
    "library_id",
  ]);
  if (
    typeof digest.paper_ref === "string" &&
    typeof digest.payload_type === "string"
  )
    paper.digest_ref = digest;
  const quality = pickFields(
    (value as Record<string, unknown>).literature_quality,
    [
      "status",
      "schema",
      "rubric_id",
      "paper_type",
      "overall_score",
      "confidence",
      "confidence_adjusted_score",
      "quality_prior",
      "payload_hash",
      "diagnostics",
    ],
  );
  if (quality.status !== undefined) paper.literature_quality = quality;
  return paper;
}

function projectManifest(value: unknown) {
  const manifest = pickFields(value, [
    "schema_id",
    "schema_version",
    "topic_id",
    "operation",
    "language",
    "artifact_hash",
    "metadata_hash",
    "section_hashes",
  ]);
  for (const key of ["sections", "sidecars"]) {
    const entries = (value as Record<string, unknown>)[key];
    if (entries && typeof entries === "object" && !Array.isArray(entries)) {
      manifest[key] = Object.fromEntries(
        Object.entries(entries).map(([name, entry]) => [
          name,
          pickFields(entry, [
            "key",
            "path",
            "hash",
            "skill_id",
            "stage_id",
            "content_type",
            "schema_id",
          ]),
        ]),
      );
    }
  }
  return manifest;
}

function projectTopicArtifact(
  value: unknown,
  topicId: string,
  metadataData: Record<string, unknown>,
): Record<string, unknown> & {
  topic: Record<string, unknown>;
  source_papers: Record<string, unknown>[];
} {
  const source = value as Record<string, unknown>;
  const fallback = {
    id: topicId,
    title: metadataData.title || topicId,
    definition: metadataData.definition || "",
  };
  const sourceTopic =
    source.topic &&
    typeof source.topic === "object" &&
    !Array.isArray(source.topic)
      ? (source.topic as Record<string, unknown>)
      : {};
  const topic = pickFields(sourceTopic, [
    "id",
    "title",
    "name",
    "definition",
    "scope",
    "discipline",
    "aliases",
    "scope_include",
    "scope_exclude",
  ]);
  for (const [key, fallbackValue] of Object.entries(fallback))
    if (topic[key] === undefined) topic[key] = fallbackValue;
  const researchField =
    sourceTopic.research_field ||
    sourceTopic.research_area ||
    sourceTopic.field ||
    metadataData.research_field;
  if (researchField !== undefined) topic.research_field = researchField;
  if (
    sourceTopic.scope_boundary &&
    typeof sourceTopic.scope_boundary === "object"
  ) {
    const boundary = sourceTopic.scope_boundary as Record<string, unknown>;
    topic.scope_boundary = {
      include: Array.isArray(boundary.include) ? boundary.include : [],
      exclude: Array.isArray(boundary.exclude) ? boundary.exclude : [],
    };
  }
  const summary = pickFields(source.summary, [
    "text",
    "analysis",
    "overview",
    "brief",
    "summary",
    "report_excerpt",
    "key_takeaways",
  ]);
  if ("key_takeaways" in summary)
    summary.key_takeaways = stringList(summary.key_takeaways);
  const coverage = pickFields(source.coverage, [
    "verdict",
    "reason",
    "paper_count",
    "external_literature_count",
    "coverage_verdict",
    "coverage_reason",
    "external_context_summary",
    "caveats",
    "coverage_caveats",
    "suggested_collection_directions",
  ]);
  return {
    ...pickFields(value, [
      "schema_id",
      "schema_version",
      "language",
      "taxonomy",
      "improvement_dimensions",
      "claims",
      "timeline_events",
      "debates",
      "statistics",
      "synthesis_report",
      "future_directions",
      "review_outline",
      "source_artifacts",
      "diagnostics",
    ]),
    topic,
    summary,
    coverage,
    source_papers: Array.isArray(source.source_papers)
      ? source.source_papers.map(projectResolvedPaper)
      : [],
  };
}

async function loadTopicSnapshot(
  root: string,
  topicId: string,
  files: TopicFiles,
): Promise<{
  snapshot: SynthesisTopicCanonicalSnapshot;
  verifiedManifest: Record<string, unknown>;
}> {
  const pathId = canonicalSynthesisTopicPathId(topicId);
  const paths = buildSynthesisStoragePaths(root, pathId);
  if (
    paths.currentRoot.replace(/\\/g, "/").replace(/\/+$/, "") !==
    `${paths.topicsRoot.replace(/\\/g, "/").replace(/\/+$/, "")}/${pathId}/current`
  ) {
    throw new Error("canonical_path_identity_mismatch");
  }
  const listed = await files.list(paths.currentRoot);
  if (!listed.length) throw new Error("canonical_snapshot_missing");
  if (listed.length > MAX_CURRENT_ENTRIES)
    throw new Error("canonical_snapshot_too_large");
  const readJson = async (relativePath: string) => {
    if (
      relativePath.startsWith("/") ||
      relativePath.includes("\\") ||
      relativePath
        .split("/")
        .some((part) => !part || part === "." || part === "..")
    ) {
      throw new Error("canonical_asset_path_invalid");
    }
    if (!listed.includes(relativePath))
      throw new Error("canonical_snapshot_incomplete");
    const text = await files.read(`${paths.currentRoot}/${relativePath}`);
    if (text === null) throw new Error("canonical_snapshot_incomplete");
    return JSON.parse(text) as unknown;
  };
  const manifest = await readJson("manifest.json");
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("canonical_snapshot_invalid");
  }
  if ((manifest as { topic_id?: unknown }).topic_id !== topicId) {
    throw new Error("canonical_topic_identity_invalid");
  }
  const sectionNames = Object.keys(
    (manifest as { sections?: Record<string, unknown> }).sections || {},
  ).sort();
  const sections: Record<string, unknown> = {};
  const canonicalFiles = new Set([
    "manifest.json",
    "artifact.json",
    "metadata.json",
    ...sectionNames.map(
      (name) => `sections/${canonicalSynthesisTopicSectionFileName(name)}`,
    ),
  ]);
  for (const name of sectionNames) {
    sections[name] = await readJson(
      `sections/${canonicalSynthesisTopicSectionFileName(name)}`,
    );
  }
  const markdown: Record<string, string> = {};
  for (const path of listed) {
    const relative = path.replace(/\\/g, "/");
    if (canonicalFiles.has(relative)) continue;
    if (
      relative.startsWith("/") ||
      relative
        .split("/")
        .some((part) => !part || part === "." || part === "..") ||
      !relative.endsWith(".md")
    ) {
      throw new Error("canonical_path_invalid");
    }
    const content = await files.read(`${paths.currentRoot}/${relative}`);
    if (content === null) throw new Error("canonical_snapshot_incomplete");
    markdown[relative] = content;
  }
  let normalizedManifest = manifest as Record<string, unknown>;
  const normalizedMetadata = await readJson("metadata.json");
  if (
    normalizedMetadata &&
    typeof normalizedMetadata === "object" &&
    !Array.isArray(normalizedMetadata)
  ) {
    const metadataEnvelope = normalizedMetadata as Record<string, unknown>;
    const metadataData = metadataEnvelope.data;
    const legacyHash =
      metadataData &&
      typeof metadataData === "object" &&
      !Array.isArray(metadataData)
        ? (metadataData as Record<string, unknown>).metadata_hash
        : undefined;
    const envelopeHash = hashSynthesisEngineCanonicalJson(metadataEnvelope);
    if (
      envelopeHash !== normalizedManifest.metadata_hash &&
      typeof legacyHash === "string"
    ) {
      const legacyBasis = { ...(metadataData as Record<string, unknown>) };
      delete legacyBasis.metadata_hash;
      if (
        legacyHash !== normalizedManifest.metadata_hash ||
        hashSynthesisEngineCanonicalJson(legacyBasis) !== legacyHash
      ) {
        throw new Error("canonical_hash_mismatch");
      }
      // The Rust store also accepts the original data-only hash. The TS validator checks the envelope.
      normalizedManifest = {
        ...normalizedManifest,
        metadata_hash: envelopeHash,
      };
    }
  }
  const snapshot = rebuildSynthesisTopicCanonicalSnapshot({
    topicId,
    pathId,
    manifest: normalizedManifest,
    artifact: await readJson("artifact.json"),
    metadata: normalizedMetadata,
    sections,
    markdown,
  });
  return {
    snapshot,
    verifiedManifest: manifest as Record<string, unknown>,
  };
}

export async function readReadonlyTopicDetail(args: {
  root: string;
  topicId: string;
  files?: TopicFiles;
}) {
  try {
    const pathId = canonicalSynthesisTopicPathId(args.topicId);
    const paths = buildSynthesisStoragePaths(args.root, pathId);
    const files =
      args.files || createNodeReadonlyTopicFiles(args.root, paths.currentRoot);
    const { snapshot, verifiedManifest } = await loadTopicSnapshot(
      args.root,
      args.topicId,
      files,
    );
    const artifact = snapshot.artifact as unknown as Record<string, unknown>;
    const metadataData = snapshot.metadata.data as Record<string, unknown>;
    const projectedArtifact = projectTopicArtifact(
      artifact,
      args.topicId,
      metadataData,
    );
    const sourcePapers = projectedArtifact.source_papers;
    const projectedTopic = projectedArtifact.topic as Record<string, unknown>;
    const metadataArtifact = pickFields(metadataData.artifact_metadata, [
      "topic_id",
      "runtime",
      "markdown_path",
      "analysis_source_path",
      "update_reason",
    ]);
    const dependsOn = pickFields(
      (metadataData.artifact_metadata as Record<string, unknown> | undefined)
        ?.depends_on,
      ["papers", "artifacts"],
    );
    if (Object.keys(dependsOn).length) metadataArtifact.depends_on = dependsOn;
    const metadata = {
      schema_id: "synthesis.topic_artifact_metadata" as const,
      schema_version: "1.0.0" as const,
      created_at: snapshot.metadata.created_at,
      updated_at: snapshot.metadata.updated_at,
      data: {
        topic_id: args.topicId,
        title: String(metadataData.title || projectedTopic.title || ""),
        definition: String(
          metadataData.definition || projectedTopic.definition || "",
        ),
        language: String(metadataData.language || "auto"),
        operation: ["create", "update_full", "update_patch"].includes(
          String(metadataData.operation),
        )
          ? metadataData.operation
          : "create",
        artifact_metadata: metadataArtifact,
      },
    };
    return rebuildSynthesisWorkbenchTopicDetailResult({
      ok: true as const,
      status: "ready" as const,
      topicId: args.topicId,
      pathId: snapshot.pathId,
      language: String(metadataData.language || "auto"),
      updated_at: snapshot.metadata.updated_at,
      title: String(projectedTopic.title || ""),
      artifact_hash: snapshot.manifest.artifact_hash,
      paper_count: sourcePapers.length,
      source_papers: sourcePapers,
      topic: projectedArtifact.topic,
      summary: projectedArtifact.summary,
      taxonomy: projectedArtifact.taxonomy || {},
      improvement_dimensions: projectedArtifact.improvement_dimensions || {
        summary: {},
        dimensions: [],
      },
      claims: projectedArtifact.claims || [],
      timeline_events: projectedArtifact.timeline_events || {
        summary: {},
        events: [],
      },
      debates: projectedArtifact.debates || [],
      coverage: projectedArtifact.coverage,
      statistics: projectedArtifact.statistics || {},
      synthesis_report: projectedArtifact.synthesis_report || {},
      future_directions: projectedArtifact.future_directions || [],
      review_outline: projectedArtifact.review_outline || {},
      source_artifacts: projectedArtifact.source_artifacts || {},
      diagnostics: projectedArtifact.diagnostics || [],
      artifact: projectedArtifact,
      manifest: projectManifest(verifiedManifest),
      metadata,
    });
  } catch (error) {
    return unavailable(args.topicId, snapshotDiagnostic(error));
  }
}

export function unavailableReadonlyDigest(
  paperRef: string,
  reason: string,
  recordedHash = "",
  currentHash = "",
  sourceChanged = false,
) {
  return rebuildSynthesisArtifactCapabilityResult(
    "client.resolveTopicPaperDigest",
    {
      ok: false,
      status: "unavailable",
      paper_ref: paperRef,
      digest_markdown: "",
      recorded_hash: recordedHash,
      current_hash: currentHash,
      source_changed: sourceChanged,
      diagnostics: [reason],
    },
  );
}

export async function resolveReadonlyTopicDigest(args: {
  detail: Awaited<ReturnType<typeof readReadonlyTopicDetail>>;
  paperRef: string;
  expectedHash?: string;
  libraryId: number;
  host: SynthesisHostReadPort;
}) {
  const source =
    args.detail.ok &&
    args.detail.source_papers.find(
      (paper) => paper.paper_ref === args.paperRef,
    );
  const ref = source && source.digest_ref;
  if (
    !ref ||
    ref.paper_ref !== args.paperRef ||
    !ref.payload_hash ||
    (args.expectedHash && ref.payload_hash !== args.expectedHash)
  )
    return unavailableReadonlyDigest(
      args.paperRef,
      "readonly_topic_digest_ref_unavailable",
    );
  const recordedHash = ref.payload_hash;
  try {
    const { artifacts } = await args.host.artifacts.readiness({
      libraryId: args.libraryId,
      paperRefs: [args.paperRef],
      artifactTypes: ["digest"],
    });
    const descriptor = artifacts.find(
      (item) =>
        item.paperRef === args.paperRef && item.artifactType === "digest",
    );
    if (
      descriptor?.status === "available" &&
      descriptor.locator &&
      descriptor.payloadHash
    ) {
      if (descriptor.payloadHash !== recordedHash)
        return unavailableReadonlyDigest(
          args.paperRef,
          "artifact_hash_changed",
          recordedHash,
          descriptor.payloadHash,
          true,
        );
      const result = await args.host.artifacts.read({
        locator: descriptor.locator,
        expectedHash: recordedHash,
      });
      if (result.status === "stale")
        return unavailableReadonlyDigest(
          args.paperRef,
          "artifact_hash_changed",
          recordedHash,
          result.currentHash,
          true,
        );
      if (result.status === "available" && result.content?.kind === "text")
        return rebuildSynthesisArtifactCapabilityResult(
          "client.resolveTopicPaperDigest",
          {
            ok: true,
            status: "available",
            paper_ref: args.paperRef,
            digest_markdown: result.content.text,
            recorded_hash: recordedHash,
            current_hash: result.payloadHash,
            source_changed: false,
            diagnostics: result.diagnostics,
          },
        );
    }
  } catch {
    // A failed host read leaves the verified Topic detail available.
  }
  return unavailableReadonlyDigest(
    args.paperRef,
    "readonly_snapshot_digest_unavailable",
    recordedHash,
  );
}
