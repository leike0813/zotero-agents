import { assert } from "chai";
import Ajv from "ajv";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SynthesisClient } from "../../packages/synthesis-contracts/src/index";
import type { SynthesisLiteratureDigestApplyRequest } from "../../packages/synthesis-contracts/src/workflow";
import {
  captureSynthesisProductionRouteDurableState,
  startSynthesisProductionRouteHarness,
  SYNTHESIS_PRODUCTION_ROUTE_EXECUTABLE,
} from "../helpers/synthesisProductionRouteHarness";
import { createWorkflowSynthesisHostApi } from "../../src/modules/synthesisClient/workflowHostClient";
import { buildAcpSharedSkillCatalog } from "../../src/modules/acp/skillRun/acpSharedSkillCatalog";
import { scanPluginSkillRegistry } from "../../src/modules/workflow/catalog/pluginSkillRegistry";
import { nativeFixtureMutations as handlers } from "../helpers/nativeFixtureMutations";
import { installNodeZoteroTransactionStub } from "../helpers/nodeZoteroTransactionStub";
import { installNodeNoteImageWorkerStub } from "../helpers/nodeNoteImageWorkerStub";
import {
  buildSelectionContext,
  itemRef,
} from "../helpers/workflowSelectionContext";
import {
  resetZoteroLibrarySourcePageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import { createMockZoteroLibrarySourcePageQueryAdapter } from "../helpers/zoteroLibraryPageQueryAdapter";
import { loadWorkflowManifests } from "../../src/workflows/loader";
import {
  executeApplyResult as executeWorkflowApplyResult,
  executeBuildRequests,
} from "../../src/workflows/runtime";
import { executeWorkflowFromCurrentSelection } from "../../src/modules/workflow/ui/workflowExecute";
import { evaluateWorkflowSelection } from "../../src/workflows/workflowInputPlanning";
import { ZipBundleReader } from "../../src/workflows/zipBundleReader";
import { createWorkflowHostApi } from "../../src/workflows/hostApi";
import { createWorkflowHostError } from "../../src/workflows/workflowHostErrorContract";
import { createUnavailableBundleReader } from "../../src/modules/workflowExecution/bundleIO";
import { createWorkflowResultContext } from "../../src/modules/workflowExecution/resultContext";
import {
  decodeBase64Utf8,
  expectWorkflowSummaryCounter,
  fixturePath,
  isZoteroRuntime,
  readBytes,
  workflowsPath,
} from "./workflow-test-utils";
import { isFullTestMode } from "../zotero/testMode";
import {
  encodeBase64Utf8,
  parseEmbeddedNotePayloadBlock,
  renderPayloadBlock,
} from "../../src/modules/zoteroHost/notePayloadCodec";
import {
  classifyReferenceExtractionQuality,
  filterReferencesForDigestApply,
} from "../../workflows_builtin/literature-workbench-package/lib/referenceQualityGate.mjs";
import { compactCitationAnalysisSnippets } from "../../packages/synthesis-contracts/src/sourceReferenceArtifact";

const literatureScoreArtifact = {
  schema: "literature_score.v1",
  rubric_id: "default.v1",
  paper_type: "empirical",
  paper_type_reason: "The paper reports an empirical evaluation.",
  overall_score: 60,
  confidence: 0.8,
  confidence_adjusted_score: 58,
  dimensions: [
    "methodological_rigor",
    "evidence_completeness",
    "reproducibility",
    "innovation_signals",
    "research_impact_potential",
    "writing_quality",
  ].map((dimension_key) => ({
    dimension_key,
    name: dimension_key.replaceAll("_", " "),
    configured_weight: 1 / 6,
    effective_weight: 1 / 6,
    raw_score: 6,
    applicable_max_score: 10,
    score: 60,
    confidence: 0.8,
    summary: `${dimension_key} summary`,
    criteria: [
      {
        criterion_key: `${dimension_key}.criterion`,
        name: "Criterion",
        status: "scored",
        score: 6,
        max_score: 10,
        reason: "Supported by the paper.",
        evidence: [],
      },
    ],
  })),
};

const literatureScoreV2Artifact = (() => {
  const {
    schema: _schema,
    paper_type: _paperType,
    paper_type_reason: _paperTypeReason,
    ...common
  } = literatureScoreArtifact;
  return {
    ...common,
    schema: "literature_score.v2",
    literature_classification: {
      disciplines: ["history"],
      profile_id: "interpretive_historical",
      confidence: "high",
      reason: "The study interprets historical sources.",
    },
  };
})();

type FixtureReference = {
  id?: string;
  sourceReferenceId?: string;
  title?: string;
  year?: string | number | null;
  raw?: string;
  rawText?: string;
  author?: string[] | string;
  authors?: string[] | string;
  publicationTitle?: string;
  conferenceName?: string;
  university?: string;
  archiveID?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  place?: string;
  numPages?: number;
  publisher?: string;
  itemType?: string;
  date?: string;
  DOI?: string;
  url?: string;
  ISBN?: string;
  ISSN?: string;
  citekey?: string;
};

function canonicalReferencesArtifact(entries: FixtureReference[] = []) {
  return {
    schema: "source_reference_artifact.v1",
    references: entries.map((entry, index) => {
      const title = String(entry.title || "");
      const raw = String(entry.raw ?? entry.rawText ?? title);
      const authors = Array.isArray(entry.author || entry.authors)
        ? ((entry.author || entry.authors) as string[])
        : String(entry.author || entry.authors || "")
            .split(/[;\n]/)
            .map((value) => value.trim())
            .filter(Boolean);
      const numericYear =
        typeof entry.year === "number"
          ? Number.isInteger(entry.year)
            ? entry.year
            : null
          : /^-?\d+$/.test(String(entry.year || "").trim())
            ? Number.parseInt(String(entry.year).trim(), 10)
            : null;
      const bibliography: Record<string, unknown> = {
        title,
        authors,
        year: numericYear,
      };
      for (const field of [
        "publicationTitle",
        "conferenceName",
        "university",
        "archiveID",
        "volume",
        "issue",
        "pages",
        "place",
        "publisher",
        "itemType",
        "date",
      ] as const) {
        const value = entry[field];
        if (typeof value === "string" && value.length > 0) {
          bibliography[field] = value;
        }
      }
      if (typeof entry.numPages === "number") {
        bibliography.numPages = entry.numPages;
      }
      const matching: Record<string, string> = {};
      for (const field of ["DOI", "url", "ISBN", "ISSN", "citekey"] as const) {
        const value = entry[field];
        if (typeof value === "string" && value.length > 0) {
          matching[field] = value;
        }
      }
      return {
        sourceReferenceId:
          entry.sourceReferenceId || entry.id || `fixture-source-${index + 1}`,
        extraction: { raw, confidence: null },
        bibliography,
        matching,
      };
    }),
  };
}

function canonicalCitationArtifact(
  entries: Array<{
    sourceReferenceId?: string;
    id?: string;
    function?: string | null;
    role_in_context?: string | null;
    topic?: string | null;
    usage?: string | null;
    keywords?: string[];
    summary?: string | null;
    key_reference_reason?: string | null;
    confidence?: number | null;
  }> = [],
) {
  return {
    schema: "citation_analysis_artifact.v1",
    meta: {
      language: "en-US",
      scope: { section_title: null, line_start: null, line_end: null },
      scope_source: null,
      scope_decision: {
        selection_reason: null,
        covered_sections: [],
        fallback_from: null,
        fallback_reason: null,
      },
      mapping_reliability: "normal",
      reference_extraction: { status: "completed" },
    },
    summary: "",
    timeline: {
      early: { summary: "", sourceReferenceIds: [] },
      mid: { summary: "", sourceReferenceIds: [] },
      recent: { summary: "", sourceReferenceIds: [] },
    },
    items: entries.map((entry, index) => ({
      sourceReferenceId:
        entry.sourceReferenceId || entry.id || `fixture-source-${index + 1}`,
      function: entry.function || null,
      role_in_context: entry.role_in_context || null,
      topic: entry.topic || null,
      usage: entry.usage || null,
      keywords: entry.keywords || [],
      summary: entry.summary || null,
      key_reference_reason: entry.key_reference_reason || null,
      confidence: entry.confidence ?? null,
      mentions: [],
    })),
    unresolved: [],
  };
}

const emptyReferencesJson = () => JSON.stringify(canonicalReferencesArtifact());
const emptyCitationJson = () => JSON.stringify(canonicalCitationArtifact());

function canonicalGeneratedNoteContent(
  noteKind: "digest" | "references" | "citation-analysis",
  payload: unknown,
  body = "",
) {
  const payloadType =
    noteKind === "digest"
      ? "digest-markdown"
      : noteKind === "references"
        ? "references-json"
        : "citation-analysis-json";
  return [
    `<div data-zs-note-kind="${noteKind}"><h1>${
      noteKind === "digest"
        ? "Digest"
        : noteKind === "references"
          ? "References"
          : "Citation Analysis"
    }</h1>`,
    body,
    renderPayloadBlock({
      payloadType,
      payload,
      payloadFormat: noteKind === "digest" ? "text" : "json",
    }),
    "</div>",
  ].join("");
}

function canonicalGeneratedTriplet(
  body: {
    digest?: string;
    references?: string;
    citationAnalysis?: string;
  } = {},
) {
  return {
    digest: canonicalGeneratedNoteContent(
      "digest",
      body.digest || "# Digest\n\nGenerated digest.",
    ),
    references: canonicalGeneratedNoteContent(
      "references",
      JSON.parse(emptyReferencesJson()),
      body.references,
    ),
    citationAnalysis: canonicalGeneratedNoteContent(
      "citation-analysis",
      JSON.parse(emptyCitationJson()),
      body.citationAnalysis,
    ),
  };
}

function withLiteratureScoreBundleReader(bundleReader: {
  readText(entryPath: string): Promise<string>;
}) {
  return {
    ...bundleReader,
    async readText(entryPath: string) {
      if (entryPath === "artifacts/literature_score.json") {
        return JSON.stringify(literatureScoreArtifact);
      }
      return bundleReader.readText(entryPath);
    },
  };
}

function executeApplyResult(
  args: Parameters<typeof executeWorkflowApplyResult>[0],
) {
  return executeWorkflowApplyResult({
    ...args,
    bundleReader: withLiteratureScoreBundleReader(args.bundleReader),
  });
}

type LiteratureAnalysisSequenceRequest = {
  kind: string;
  targetParentRef?: { libraryId: number; key: string };
  sourceAttachmentRefs?: Array<{ libraryId: number; key: string }>;
  steps?: Array<{
    id?: string;
    skill_id?: string;
    mode?: string;
    workspace?: string;
    fetch_type?: string;
    apply_result?: {
      workflow_id?: string;
      on_failure?: string;
    };
    input?: {
      source_path?: string;
      valid_tags?: string;
      digest_markdown?: string;
    };
    parameter?: {
      language?: string;
      score_only?: boolean;
      identifier?: string;
      infer_tag?: boolean;
      valid_tags_format?: string;
      tag_note_language?: string;
    };
    handoff?: {
      bindings?: Array<{
        kind?: string;
        step?: string;
        source?: string;
        target?: string;
        required?: boolean;
      }>;
    };
  }>;
  final_step_id?: string;
  parameter?: {
    language?: string;
    auto_tag_regulator?: boolean;
    auto_tag_infer_tag?: boolean;
  };
  runtime_options?: {
    execution_mode?: string;
  };
};

function assertLiteratureAnalysisDigestStep(
  request: LiteratureAnalysisSequenceRequest,
  expected: {
    sourcePath: string;
    language?: string;
    targetParentRef?: { libraryId: number; key: string };
    sourceAttachmentRef?: { libraryId: number; key: string };
    autoTagRegulator?: boolean;
    identifier?: string;
  },
) {
  assert.equal(request.kind, "skillrunner.sequence.v1");
  if (expected.targetParentRef) {
    assert.deepEqual(request.targetParentRef, expected.targetParentRef);
  }
  assert.deepEqual(
    request.sourceAttachmentRefs,
    expected.sourceAttachmentRef
      ? [expected.sourceAttachmentRef]
      : [request.sourceAttachmentRefs?.[0]],
  );
  assert.isArray(request.steps);
  const digestStep = request.steps?.find((step) => step.id === "digest");
  assert.isOk(digestStep, "digest sequence step should exist");
  assert.equal(digestStep?.skill_id, "literature-analysis");
  assert.equal(digestStep?.mode, "auto");
  assert.equal(digestStep?.workspace, "new");
  assert.equal(digestStep?.fetch_type, "bundle");
  assert.equal(digestStep?.apply_result?.workflow_id, "literature-analysis");
  assert.equal(digestStep?.apply_result?.on_failure, "continue");
  assert.equal(digestStep?.input?.source_path, expected.sourcePath);
  assert.equal(digestStep?.parameter?.language, expected.language || "zh-CN");
  assert.equal(digestStep?.parameter?.identifier, expected.identifier);
  assert.equal(
    request.final_step_id,
    expected.autoTagRegulator === false ? "digest" : "tag-regulator",
  );
}

function parseNoteKind(noteContent: string) {
  const text = String(noteContent || "");
  const match = text.match(/data-zs-note-kind=(["'])([^"']+)\1/i);
  if (match) {
    return match[2];
  }
  if (!/<[^>]+data-schema-version=/i.test(text)) {
    return "";
  }
  if (/<h1[^>]*>\s*Digest\s*<\/h1>/i.test(text)) {
    return "digest";
  }
  if (/<h1[^>]*>\s*References\s*<\/h1>/i.test(text)) {
    return "references";
  }
  if (/<h1[^>]*>\s*Citation Analysis\s*<\/h1>/i.test(text)) {
    return "citation-analysis";
  }
  return "";
}

function resolveAppliedNote(note: unknown): Zotero.Item {
  if (note && typeof (note as Zotero.Item).getNote === "function") {
    return note as Zotero.Item;
  }
  const ref = (note as { ref?: { libraryId?: number; key?: string } } | null)
    ?.ref;
  assert.isNumber(ref?.libraryId);
  assert.isString(ref?.key);
  const item = Zotero.Items.getByLibraryAndKey(ref!.libraryId!, ref!.key!);
  assert.isOk(item, "applied managed note should resolve to a Zotero item");
  return item!;
}

function parseSourceAttachmentItemKey(noteContent: string) {
  const match = String(noteContent || "").match(
    /data-zs-source_attachment_item_key=(["'])([^"']+)\1/i,
  );
  return match ? match[2] : "";
}

function parsePayloadValue(noteContent: string, payloadType: string) {
  const pattern = new RegExp(
    `data-zs-payload=(["'])${payloadType}\\1[^>]*data-zs-value=(["'])([^"']+)\\2`,
    "i",
  );
  const match = String(noteContent || "").match(pattern);
  assert.isOk(match, `${payloadType} payload should exist`);
  return JSON.parse(decodeBase64Utf8(match![3]));
}

async function parseStoredPayload(note: Zotero.Item, payloadType: string) {
  try {
    return parsePayloadValue(note.getNote(), payloadType);
  } catch {
    // New generated workbench notes store machine payloads in note-child
    // embedded-image attachments so Zotero can normalize visible note HTML.
  }
  for (const attachmentId of note.getAttachments()) {
    const attachment = Zotero.Items.get(attachmentId);
    const filePath = String((await attachment?.getFilePathAsync?.()) || "");
    if (!filePath) {
      continue;
    }
    const block = parseEmbeddedNotePayloadBlock(await readBytes(filePath), {
      key: attachment?.key,
      id: attachment?.id,
    });
    if (block?.payloadType === payloadType && !block.errors?.length) {
      return block.payload;
    }
  }
  assert.fail(`payload ${payloadType} should exist`);
}

async function assertStoredPayloadExists(
  note: Zotero.Item,
  payloadType: string,
) {
  assert.isOk(await parseStoredPayload(note, payloadType));
}

function createRepresentativeImageBundleReader(args: {
  representativeImage?: Record<string, unknown>;
}) {
  return {
    async readText(entryPath: string) {
      if (entryPath === "result/result.json") {
        return JSON.stringify({
          status: "success",
          data: {
            digest_path: "artifacts/digest.md",
            references_path: "artifacts/references.json",
            citation_analysis_path: "artifacts/citation_analysis.json",
            ...(args.representativeImage
              ? { representative_image: args.representativeImage }
              : {}),
          },
        });
      }
      if (entryPath === "artifacts/digest.md") {
        return "# Digest\n\nRepresentative content.";
      }
      if (entryPath === "artifacts/references.json") {
        return emptyReferencesJson();
      }
      if (entryPath === "artifacts/citation_analysis.json") {
        return emptyCitationJson();
      }
      throw new Error(`missing bundle entry: ${entryPath}`);
    },
  };
}

let preparedImageTestSequence = 0;

function createPreparedImageTestHost(
  args: {
    bytes?: number;
    width?: number;
    height?: number;
    onPrepare?: (input: any) => void;
  } = {},
) {
  const ref = {
    kind: "prepared_note_image" as const,
    id: `test:${++preparedImageTestSequence}`,
  };
  const bytes = args.bytes || 120 * 1024;
  const dto = {
    ref,
    mimeType: "image/jpeg" as const,
    width: args.width || 720,
    height: args.height || 405,
    bytes,
    sha256: "0".repeat(64),
  };
  return createWorkflowHostApi({
    ownerId: `prepared-image-test-${preparedImageTestSequence}`,
    owners: {
      images: {
        async prepareForNoteEmbedding(input) {
          args.onPrepare?.(input);
          return dto;
        },
      },
    },
    preparedImages: {
      resolve(candidate) {
        assert.deepEqual(candidate, ref);
        return {
          dto,
          blob: new Blob([new Uint8Array(bytes)], { type: dto.mimeType }),
        };
      },
    },
  });
}

function prepareImageFailureHost(error: unknown) {
  return {
    ...createPreparedImageTestHost(),
    images: {
      async prepareForNoteEmbedding() {
        throw error;
      },
    },
  };
}

const representativeImageFailureCases = [
  {
    label: "duration_ms budget timeout",
    error: createWorkflowHostError(
      "resource_limited",
      "Image preparation exceeded its budget",
      { resource: "duration_ms", limit: 30_000 },
    ),
  },
  {
    label: "output byte limit",
    error: createWorkflowHostError(
      "resource_limited",
      "Prepared image exceeds the hard cap",
      { resource: "bytes", limit: 320 * 1024, observed: 420 * 1024 },
    ),
  },
  {
    label: "unavailable",
    error: createWorkflowHostError(
      "unavailable",
      "Image preparation capability is unavailable",
      { reason: "capability", kind: "prepared_image" },
    ),
  },
  {
    label: "execution_failed",
    error: createWorkflowHostError(
      "execution_failed",
      "Image conversion failed",
      { phase: "adapter", recovery: "none" },
    ),
  },
];

async function mkTempRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "zs-literature-analysis-"));
}

const itFullOnly = isFullTestMode() ? it : it.skip;
const itNodeOnly = isZoteroRuntime() ? it.skip : it;

describe("workflow: literature-analysis", function () {
  const bundleReaders: ZipBundleReader[] = [];
  function trackBundleReader(path: string) {
    const reader = new ZipBundleReader(path);
    bundleReaders.push(reader);
    return reader;
  }
  let restoreNodeZoteroTransaction: (() => void) | undefined;
  let restoreNoteImageWorker: (() => void) | undefined;

  beforeEach(function () {
    restoreNodeZoteroTransaction = installNodeZoteroTransactionStub();
    restoreNoteImageWorker = installNodeNoteImageWorkerStub();
    if (!isZoteroRuntime()) {
      setZoteroLibrarySourcePageQueryAdapterForTests(
        createMockZoteroLibrarySourcePageQueryAdapter(),
      );
    }
  });

  afterEach(async function () {
    await Promise.all(
      bundleReaders.splice(0).map((reader) => reader.dispose()),
    );
    restoreNodeZoteroTransaction?.();
    restoreNoteImageWorker?.();
    restoreNodeZoteroTransaction = undefined;
    resetZoteroLibrarySourcePageQueryAdapterForTests();
  });

  async function getLiteratureDigestWorkflow() {
    const loaded = await loadWorkflowManifests(workflowsPath());
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "literature-analysis",
    );
    assert.isOk(workflow, "missing literature-analysis workflow");
    return workflow!;
  }

  async function createDigestAttachmentParent(args: {
    title: string;
    fields?: Record<string, string>;
    attachmentTitle?: string;
    attachmentMimeType?: string;
  }) {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: args.title, ...(args.fields || {}) },
    });
    const mdFile = fixturePath("literature-analysis", "example.md");
    const attachment = await handlers.attachment.createFromPath({
      parent,
      path: mdFile,
      title: args.attachmentTitle || "example.md",
      mimeType: args.attachmentMimeType || "text/markdown",
    });
    return { parent, attachment };
  }

  async function createApplySourceAttachment(
    parent: Zotero.Item,
    sourcePath = fixturePath("literature-analysis", "example.md"),
    mimeType = "text/markdown",
  ) {
    return handlers.attachment.createFromPath({
      parent,
      path: sourcePath,
      title: path.basename(sourcePath),
      mimeType,
    });
  }

  function createNativeSidecarSynthesis(
    client: SynthesisClient,
    capture?: (request: SynthesisLiteratureDigestApplyRequest) => void,
  ) {
    const synthesis = createWorkflowSynthesisHostApi({
      resolveClient: async () => client,
      notifyChanged: () => {},
    });
    const applyLiteratureDigest = synthesis.workflowApply.applyLiteratureDigest;
    return {
      ...synthesis,
      workflowApply: {
        ...synthesis.workflowApply,
        async applyLiteratureDigest(
          request: SynthesisLiteratureDigestApplyRequest,
        ) {
          capture?.(structuredClone(request));
          return applyLiteratureDigest(request);
        },
      },
    };
  }

  async function addGeneratedDigestNotes(
    parent: Zotero.Item,
    noteContents: {
      digest: string;
      references: string;
      citationAnalysis: string;
    },
  ) {
    await handlers.parent.addNote(parent, { content: noteContents.digest });
    await handlers.parent.addNote(parent, { content: noteContents.references });
    await handlers.parent.addNote(parent, {
      content: noteContents.citationAnalysis,
    });
  }

  async function addGeneratedScoreNote(
    parent: Zotero.Item,
    payload: unknown = literatureScoreArtifact,
  ) {
    await handlers.parent.addNote(parent, {
      content: `<div data-zs-note-kind="literature-score"><h1>Literature Score</h1><span data-zs-block="payload" data-zs-payload="literature-score-json" data-zs-version="1" data-zs-encoding="base64" data-zs-value="${encodeBase64Utf8(JSON.stringify(payload))}"></span></div>`,
    });
  }

  async function addCanonicalGeneratedTriplet(
    parent: Zotero.Item,
    references = canonicalReferencesArtifact(),
  ) {
    const host = createWorkflowHostApi();
    const applied = await host.literatureArtifacts.applyAnalysis({
      operationId: `test-analysis:${parent.key}`,
      parentRef: itemRef(parent),
      digest: { markdown: "# Digest\n\nGenerated digest." },
      references,
      citationAnalysis: canonicalCitationArtifact(),
    });
    assert.equal(applied.outcome, "committed", JSON.stringify(applied));
    assert.equal("result" in applied, true, JSON.stringify(applied));
    const citation =
      "result" in applied
        ? applied.result.notes.find(
            (note) => note.noteKind === "citation-analysis",
          )
        : undefined;
    assert.isOk(citation, "applyAnalysis should publish Citation metadata");
    assert.equal(citation!.health?.state, "current");
    return citation!;
  }

  for (const healthState of ["current", "stale"] as const) {
    for (const scoreState of ["missing", "invalid", "valid"] as const) {
      itFullOnly(
        `aligns Citation health ${healthState} with ${scoreState} score in menu and request`,
        async function () {
          const workflow = await getLiteratureDigestWorkflow();
          const { parent, attachment } = await createDigestAttachmentParent({
            title: `Citation ${healthState} with ${scoreState} score`,
          });
          const host = createWorkflowHostApi();
          const citation = await addCanonicalGeneratedTriplet(parent);
          const parentRef = itemRef(parent);
          assert.equal(citation.noteKind, "citation-analysis");
          assert.equal(citation.health?.state, "current");

          if (healthState === "stale") {
            const changed = await host.literatureArtifacts.upsertReferences({
              operationId: `changed-references:${parent.key}`,
              parentRef,
              references: canonicalReferencesArtifact([
                {
                  id: "changed-reference",
                  title: "A newly cited paper",
                  authors: ["Ada Example"],
                  year: 2026,
                },
              ]),
            });
            assert.equal(changed.outcome, "committed");
            const refreshed = await host.library.getNoteDetail(citation.ref, {
              format: "html",
            });
            assert.equal(refreshed.kind, "managed");
            assert.equal(
              refreshed.kind === "managed" && refreshed.health?.state,
              "stale",
            );
          }

          if (scoreState === "invalid") {
            await addGeneratedScoreNote(parent, {
              ...literatureScoreArtifact,
              schema: "literature_score.v9",
            });
          } else if (scoreState === "valid") {
            await addGeneratedScoreNote(parent, literatureScoreArtifact);
          }

          const selectionContext = await buildSelectionContext([attachment]);
          const menu = await evaluateWorkflowSelection({
            workflow,
            selectionContext,
            mode: "menu",
            executionOptions: {
              workflowParams: { auto_tag_regulator: false },
            },
          });
          const hasCompleteArtifacts =
            healthState === "current" && scoreState === "valid";
          assert.equal(
            menu.state,
            hasCompleteArtifacts ? "disabled" : "enabled",
          );

          if (hasCompleteArtifacts) {
            let thrown: unknown = null;
            try {
              await executeBuildRequests({ workflow, selectionContext });
            } catch (error) {
              thrown = error;
            }
            const rejection = thrown as { name?: string; code?: string } | null;
            assert.equal(rejection?.name, "NoValidInputUnitsError");
            assert.equal(rejection?.code, "NO_VALID_INPUT_UNITS");
            return;
          }

          const requests = (await executeBuildRequests({
            workflow,
            selectionContext,
            executionOptions: {
              workflowParams: { auto_tag_regulator: false },
            },
          })) as LiteratureAnalysisSequenceRequest[];
          assert.lengthOf(requests, 1);
          assert.equal(
            requests[0]?.steps?.[0]?.parameter?.score_only,
            healthState === "current",
          );
        },
      );
    }
  }

  itNodeOnly(
    "loads literature-analysis workflow manifest from workflows directory",
    async function () {
      const loaded = await loadWorkflowManifests(workflowsPath());

      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "expected literature-analysis workflow");
      assert.equal(workflow?.manifest.request?.kind, "skillrunner.sequence.v1");
      const sequenceSteps = workflow?.manifest.request?.sequence?.steps || [];
      assert.deepEqual(
        sequenceSteps.map((step) => step.id),
        ["digest", "tag-regulator"],
      );
      assert.equal(sequenceSteps[0]?.skill_id, "literature-analysis");
      assert.equal(sequenceSteps[1]?.skill_id, "tag-regulator");
      assert.equal(workflow?.manifest.parameters?.language?.default, "zh-CN");
      assert.notProperty(
        workflow?.manifest.parameters || {},
        "auto_reference_matching",
      );
    },
  );

  it("classifies deterministic invalid references without rejecting warning-only rows", function () {
    const invalid = classifyReferenceExtractionQuality({
      title: "https://doi.org/10.1007/978-3-319-10602-1_48",
      raw: "https://doi.org/10.1007/978-3-319-10602-1_48",
    });
    assert.equal(invalid.disposition, "reject");
    assert.include(invalid.rejectReasons, "bare_identifier_or_url_title");

    const warning = classifyReferenceExtractionQuality({
      title:
        "Conditional DETR for fast training convergence. In Proceedings of the IEEE/CVF international conference on computer vision, pp",
      raw: "Conditional DETR for fast training convergence. In Proceedings of the IEEE/CVF international conference on computer vision, pp. 2021.",
      year: "2021",
    });
    assert.equal(warning.disposition, "accept");
    assert.include(warning.warningReasons, "bibliographic_suffix_in_title");

    const filtered = filterReferencesForDigestApply([
      { title: "Layer normalization", year: "2016" },
      { title: "Sensors 18(10), 3337" },
    ]);
    assert.equal(filtered.accepted.length, 1);
    assert.equal(filtered.rejected.length, 1);
    assert.include(
      filtered.summary.rejected[0]?.reasons || [],
      "publication_metadata_only_title",
    );
  });

  for (const { title, disposition } of [
    {
      title:
        "Linking the Gap Between Sample-Based and Sample-Free Prediction via Adaptive Feature Selection",
      disposition: "accept",
    },
    { title: "Learning, Reasoning and Planning", disposition: "accept" },
    { title: "Adaptive Training and Sample Selection", disposition: "accept" },
    { title: "A. Smith, B. Jones, and C. Brown", disposition: "reject" },
    { title: "Smith, A.; Jones, B.", disposition: "reject" },
    { title: "John Smith; Jane Doe", disposition: "reject" },
    { title: "John Smith, Jane Doe", disposition: "reject" },
    { title: "A. Smith et al.", disposition: "reject" },
  ]) {
    it(`classifies author-list structure in ${title}`, function () {
      const result = classifyReferenceExtractionQuality({ title });
      assert.equal(result.disposition, disposition);
      if (disposition === "reject")
        assert.include(result.rejectReasons, "author_only_title");
    });
  }

  it("builds request from selected markdown attachment", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: {
        title: "Workflow Parent",
        DOI: "https://doi.org/10.1000/Workflow.Identifier",
      },
    });

    const mdFile = fixturePath("literature-analysis", "example.md");
    const attachment = await handlers.attachment.createFromPath({
      parent,
      path: mdFile,
      title: "example.md",
      mimeType: "text/markdown",
    });

    const context = await buildSelectionContext([attachment]);
    const loaded = await loadWorkflowManifests(workflowsPath());
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "literature-analysis",
    );
    assert.isOk(workflow, "missing literature-analysis workflow");

    const requests = (await executeBuildRequests({
      workflow: workflow!,
      selectionContext: context,
      executionOptions: {
        workflowParams: {
          auto_tag_regulator: false,
        },
      },
    })) as LiteratureAnalysisSequenceRequest[];
    assert.lengthOf(requests, 1);
    const request = requests[0];
    assertLiteratureAnalysisDigestStep(request, {
      sourcePath: mdFile,
      targetParentRef: itemRef(parent),
      sourceAttachmentRef: itemRef(attachment),
      autoTagRegulator: false,
      identifier: "10.1000/workflow.identifier",
    });
  });

  it("passes only supported DOI and arXiv identifiers from the parent item", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const cases = [
      {
        label: "arXiv URL",
        fields: { url: "https://arxiv.org/pdf/2301.12345v2.pdf" },
        expected: "2301.12345v2",
      },
      {
        label: "arXiv after unsupported ISBN in Extra",
        fields: {
          extra: "ISBN: 978-3-16-148410-0\narXiv: 2401.12345v3",
        },
        expected: "2401.12345v3",
      },
      {
        label: "ISBN only",
        fields: { extra: "ISBN: 978-3-16-148410-0" },
        expected: undefined,
      },
      {
        label: "PubMed URL",
        fields: { url: "https://pubmed.ncbi.nlm.nih.gov/12345678/" },
        expected: undefined,
      },
    ];

    for (const entry of cases) {
      const { parent, attachment } = await createDigestAttachmentParent({
        title: `Identifier Parent: ${entry.label}`,
        fields: entry.fields,
      });
      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: await buildSelectionContext([attachment]),
        executionOptions: {
          workflowParams: { auto_tag_regulator: false },
        },
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1, entry.label);
      assertLiteratureAnalysisDigestStep(requests[0], {
        sourcePath: fixturePath("literature-analysis", "example.md"),
        targetParentRef: itemRef(parent),
        sourceAttachmentRef: itemRef(attachment),
        autoTagRegulator: false,
        identifier: entry.expected,
      });
    }
  });

  itNodeOnly(
    "builds request from selected pdf attachment when markdown is unavailable",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Parent PDF Fallback" },
      });

      const pdfFile = fixturePath(
        "selection-context",
        "attachments/EXKUYHMH/Zhang 等 - 2022 - Accelerating DETR Convergence via Semantic-Aligned Matching.pdf",
      );
      const attachment = await handlers.attachment.createFromPath({
        parent,
        path: pdfFile,
        title: "example.pdf",
        mimeType: "application/pdf",
      });

      const context = await buildSelectionContext([attachment]);
      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      const requests = (await executeBuildRequests({
        workflow: workflow!,
        selectionContext: context,
        executionOptions: {
          workflowParams: {
            auto_tag_regulator: false,
          },
        },
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1);
      assertLiteratureAnalysisDigestStep(requests[0], {
        sourcePath: pdfFile,
        sourceAttachmentRef: itemRef(attachment),
        autoTagRegulator: false,
      });
    },
  );

  it("builds score-only request for a complete canonical artifact triplet", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const cases = [
      {
        label: "generated note-kind markers",
        title: "Workflow Skip Parent",
        fields: { DOI: "10.1000/score-only-parent" },
      },
    ];

    for (const entry of cases) {
      const { parent, attachment } = await createDigestAttachmentParent({
        title: entry.title,
        fields: entry.fields,
      });
      await addCanonicalGeneratedTriplet(parent);
      const context = await buildSelectionContext([attachment]);

      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: context,
        executionOptions: {
          workflowParams: { auto_tag_regulator: true },
        },
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1, entry.label);
      assert.deepEqual(
        requests[0].steps?.map((step) => step.id),
        ["digest"],
      );
      assert.equal(requests[0].steps?.[0]?.parameter?.score_only, true);
      assert.equal(
        requests[0].steps?.[0]?.parameter?.identifier,
        "10.1000/score-only-parent",
      );
    }
  });

  it("uses the current Citation when a stale Citation also exists", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const { parent, attachment } = await createDigestAttachmentParent({
      title: "Current Citation with stale duplicate",
    });
    const currentCitation = await addCanonicalGeneratedTriplet(parent);
    const staleNote = await handlers.parent.addNote(parent, {
      content: canonicalGeneratedNoteContent(
        "citation-analysis",
        canonicalCitationArtifact(),
      ),
    });
    const host = createWorkflowHostApi();
    const staleCitation = await host.library.getNoteDetail(itemRef(staleNote), {
      format: "html",
    });
    assert.equal(staleCitation.kind, "managed");
    assert.equal(
      staleCitation.kind === "managed" && staleCitation.health?.state,
      "stale",
    );
    assert.equal(currentCitation.health?.state, "current");

    const selectionContext = await buildSelectionContext([attachment]);
    const menu = await evaluateWorkflowSelection({
      workflow,
      selectionContext,
      mode: "menu",
      executionOptions: {
        workflowParams: { auto_tag_regulator: false },
      },
    });
    assert.equal(menu.state, "enabled");

    const requests = (await executeBuildRequests({
      workflow,
      selectionContext,
      executionOptions: {
        workflowParams: { auto_tag_regulator: false },
      },
    })) as LiteratureAnalysisSequenceRequest[];
    assert.lengthOf(requests, 1);
    assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, true);
  });

  it("rejects parents whose canonical artifact triplet and valid score are complete", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    for (const [label, score] of [
      ["v1", literatureScoreArtifact],
      ["v2", literatureScoreV2Artifact],
    ] as const) {
      const { parent, attachment } = await createDigestAttachmentParent({
        title: `Workflow Fully Scored Parent ${label}`,
      });
      await addCanonicalGeneratedTriplet(parent);
      await addGeneratedScoreNote(parent, score);

      let thrown: unknown = null;
      try {
        await executeBuildRequests({
          workflow,
          selectionContext: await buildSelectionContext([attachment]),
        });
      } catch (error) {
        thrown = error;
      }

      assert.isOk(thrown, label);
      const rejection = thrown as { name?: string; code?: string } | null;
      assert.equal(rejection?.name, "NoValidInputUnitsError", label);
      assert.equal(rejection?.code, "NO_VALID_INPUT_UNITS", label);
    }
  });

  it("does not use payload fallback to count a rejected artifact as existing analysis", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const { parent, attachment } = await createDigestAttachmentParent({
      title: "Analysis with rejected Digest",
    });
    await addGeneratedDigestNotes(parent, canonicalGeneratedTriplet());
    const host = createWorkflowHostApi();
    const requests = (await executeBuildRequests({
      workflow,
      selectionContext: await buildSelectionContext([attachment]),
      executionOptions: { workflowParams: { auto_tag_regulator: false } },
      runtime: {
        hostApi: {
          ...host,
          library: {
            ...host.library,
            async getNoteDetail(...args) {
              const detail = await host.library.getNoteDetail(...args);
              if (detail.kind === "managed" && detail.noteKind === "digest") {
                throw Object.assign(new Error("Legacy Digest"), {
                  code: "legacy_artifact_requires_migration",
                  details: { noteKind: "digest" },
                });
              }
              return detail;
            },
          },
        },
      },
    })) as LiteratureAnalysisSequenceRequest[];
    assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, false);
  });

  it("repairs invalid or unknown-version score payloads through score-only mode", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const invalidScorePayloads = [
      [
        "missing criteria",
        {
          ...literatureScoreArtifact,
          dimensions: literatureScoreArtifact.dimensions.map(
            (dimension, index) =>
              index === 1
                ? {
                    ...dimension,
                    criteria: [],
                  }
                : dimension,
          ),
        },
      ],
      [
        "unknown schema version",
        { ...literatureScoreArtifact, schema: "literature_score.v9" },
      ],
    ] as const;
    for (const [label, payload] of invalidScorePayloads) {
      const { parent, attachment } = await createDigestAttachmentParent({
        title: `Workflow Invalid Score Parent ${label}`,
      });
      await addCanonicalGeneratedTriplet(parent);
      await addGeneratedScoreNote(parent, payload);

      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: await buildSelectionContext([attachment]),
      })) as LiteratureAnalysisSequenceRequest[];

      assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, true, label);
    }
  });

  it("applies score-only output without rewriting the canonical artifact triplet", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const { parent, attachment } = await createDigestAttachmentParent({
      title: "Workflow Score-only Apply Parent",
    });
    await addGeneratedDigestNotes(
      parent,
      canonicalGeneratedTriplet({
        digest: "# Digest\n\nKeep digest",
        references: "<p>Keep references</p>",
        citationAnalysis: "<p>Keep citation analysis</p>",
      }),
    );
    const originalNotes = parent.getNotes();
    const preparedHostApi = createPreparedImageTestHost({
      onPrepare(input) {
        assert.equal(input.source.kind, "base64");
        assert.equal(input.options.outputFormat, "png");
      },
    });

    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                literature_score_path: "artifacts/literature_score.json",
              },
            });
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
        steps: [{ id: "digest", parameter: { score_only: true } }],
      },
      runtime: {
        hostApi: preparedHostApi,
      },
    })) as { notes: Zotero.Item[]; mode?: string };

    assert.equal(applied.mode, "score-only");
    assert.lengthOf(applied.notes, 1);
    assert.deepEqual(parent.getNotes().slice(0, 3), originalNotes);
    const scoreNote = resolveAppliedNote(applied.notes[0]);
    assert.equal(parseNoteKind(scoreNote.getNote()), "literature-score");
    assert.include(scoreNote.getNote(), "60/100");
    assert.include(scoreNote.getNote(), "3/5 stars");
    assert.include(scoreNote.getNote(), 'data-zs-score-radar="v1"');
    const radarTag = scoreNote
      .getNote()
      .match(/<img\b[^>]*data-zs-score-radar="v1"[^>]*>/)?.[0];
    const radarKey = radarTag?.match(/data-attachment-key="([^"]+)"/)?.[1];
    assert.isString(radarKey);
    const radarAttachment = Zotero.Items.getByLibraryAndKey(
      scoreNote.libraryID,
      radarKey!,
    )!;
    assert.equal(radarAttachment.attachmentContentType, "image/png");
    assert.equal(radarAttachment.parentID, scoreNote.id);
    await assertStoredPayloadExists(scoreNote, "literature-score-json");
  });

  it("applies a v2 score-only output with classification and without rewriting the triplet", async function () {
    const workflow = await getLiteratureDigestWorkflow();
    const { parent, attachment } = await createDigestAttachmentParent({
      title: "Workflow V2 Score-only Apply Parent",
    });
    await addGeneratedDigestNotes(
      parent,
      canonicalGeneratedTriplet({
        digest: "# Digest\n\nKeep digest",
        references: "<p>Keep references</p>",
        citationAnalysis: "<p>Keep citation analysis</p>",
      }),
    );
    const originalNotes = parent.getNotes();

    const applied = (await executeWorkflowApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                literature_score_path: "artifacts/literature_score.json",
              },
            });
          }
          if (entryPath === "artifacts/literature_score.json") {
            return JSON.stringify(literatureScoreV2Artifact);
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
        steps: [{ id: "digest", parameter: { score_only: true } }],
      },
      runtime: {
        hostApi: createPreparedImageTestHost(),
      },
    })) as { notes: Zotero.Item[]; mode?: string };

    assert.equal(applied.mode, "score-only");
    assert.lengthOf(applied.notes, 1);
    assert.deepEqual(parent.getNotes().slice(0, 3), originalNotes);
    const scoreNote = resolveAppliedNote(applied.notes[0]);
    const html = scoreNote.getNote();
    assert.include(html, "interpretive_historical");
    assert.include(html, "history");
    assert.match(
      html,
      /<img\b[^>]*data-zs-score-radar="v1"[^>]*data-attachment-key="[^"]+"/,
    );
    assert.deepEqual(
      await parseStoredPayload(scoreNote, "literature-score-json"),
      literatureScoreV2Artifact,
    );
  });

  itFullOnly(
    "builds full analysis when payload markers contain invalid artifacts",
    async function () {
      const workflow = await getLiteratureDigestWorkflow();
      const { parent, attachment } = await createDigestAttachmentParent({
        title: "Workflow Payload Skip Parent",
      });
      await addGeneratedDigestNotes(parent, {
        digest:
          '<div><h1>Literature Digest</h1><span data-zs-block="payload" data-zs-payload="digest-markdown" data-zs-value="e30="></span></div>',
        references:
          '<div><h1>References</h1><span data-zs-block="payload" data-zs-payload="references-json" data-zs-value="e30="></span></div>',
        citationAnalysis:
          '<div><h1>Citation Analysis</h1><span data-zs-block="payload" data-zs-payload="citation-analysis-json" data-zs-value="e30="></span></div>',
      });
      const context = await buildSelectionContext([attachment]);

      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: context,
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1);
      assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, false);
    },
  );

  itFullOnly(
    "builds score-only when schema headings have readable payload evidence",
    async function () {
      const workflow = await getLiteratureDigestWorkflow();
      const { parent, attachment } = await createDigestAttachmentParent({
        title: "Workflow Schema Payload Parent",
      });
      const hostApi = createWorkflowHostApi();
      const result = await hostApi.literatureArtifacts.applyAnalysis({
        operationId: "schema-headings-canonical",
        parentRef: itemRef(parent),
        digest: { markdown: "Readable digest evidence." },
        references: JSON.parse(emptyReferencesJson()),
        citationAnalysis: JSON.parse(emptyCitationJson()),
      });
      assert.equal(result.outcome, "committed");
      for (const id of parent.getNotes()) {
        const note = Zotero.Items.get(id)!;
        note.setNote(note.getNote().replace(/ data-zs-note-kind="[^"]+"/g, ""));
        await note.saveTx();
      }

      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: await buildSelectionContext([attachment]),
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1);
      assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, true);
    },
  );

  const headingOnlyFormats = [
    {
      label: "legacy h1",
      title: "Workflow Legacy Heading Rebuild Parent",
      noteContents: {
        digest: "<div><h1>Literature Digest</h1><p>legacy content</p></div>",
        references: "<div><h1>References JSON</h1><pre>[]</pre></div>",
        citationAnalysis: "<div><h1>Citation Analysis</h1><pre>{}</pre></div>",
      },
    },
    {
      label: "paragraph strong",
      title: "Workflow Legacy Paragraph Rebuild Parent",
      noteContents: {
        digest:
          "<div><p><strong>Literature Digest</strong></p><p>legacy paragraph</p></div>",
        references:
          "<div><p><strong>References JSON</strong></p><pre>[]</pre></div>",
        citationAnalysis:
          "<div><p><strong>Citation Analysis</strong></p><pre>{}</pre></div>",
      },
    },
  ] as const;

  for (const entry of headingOnlyFormats) {
    itFullOnly(
      `builds full analysis when note headings have no artifact evidence (${entry.label})`,
      async function () {
        const workflow = await getLiteratureDigestWorkflow();
        const { parent, attachment } = await createDigestAttachmentParent({
          title: entry.title,
        });
        await addGeneratedDigestNotes(parent, entry.noteContents);
        const context = await buildSelectionContext([attachment]);

        const requests = (await executeBuildRequests({
          workflow,
          selectionContext: context,
          executionOptions: {
            workflowParams: {
              auto_tag_regulator: false,
            },
          },
        })) as LiteratureAnalysisSequenceRequest[];

        assert.lengthOf(requests, 1, entry.label);
        assert.equal(
          requests[0]?.steps?.[0]?.parameter?.score_only,
          false,
          entry.label,
        );
        assertLiteratureAnalysisDigestStep(requests[0], {
          sourcePath: fixturePath("literature-analysis", "example.md"),
          targetParentRef: itemRef(parent),
          sourceAttachmentRef: itemRef(attachment),
          autoTagRegulator: false,
        });
      },
    );
  }

  it("rejects legacy bundles that do not contain a literature score", async function () {
    this.timeout(5000);
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Result Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);

    const currentBundle = trackBundleReader(
      fixturePath("literature-analysis", "run_bundle_canonical.zip"),
    );
    const legacyBundle = {
      async readText(entryPath: string) {
        if (entryPath === "artifacts/literature_score.json") {
          throw new Error(`bundle entry not found: ${entryPath}`);
        }
        return currentBundle.readText(entryPath);
      },
    };

    const loaded = await loadWorkflowManifests(workflowsPath());
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "literature-analysis",
    );
    assert.isOk(workflow, "missing literature-analysis workflow");

    let thrown: unknown = null;
    try {
      await executeWorkflowApplyResult({
        workflow: workflow!,
        parent: itemRef(parent),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
        bundleReader: legacyBundle,
      });
    } catch (error) {
      thrown = error;
    }

    assert.isOk(thrown);
    assert.match(String(thrown), /literature_score_path/);
  });

  it("rejects malformed literature score artifacts before writing notes", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Invalid Score Artifact Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();
    const invalidScore = {
      ...literatureScoreArtifact,
      dimensions: literatureScoreArtifact.dimensions.map((dimension, index) =>
        index === 1 ? { ...dimension, criteria: [] } : dimension,
      ),
    };

    let thrown: unknown = null;
    try {
      await executeWorkflowApplyResult({
        workflow,
        parent: itemRef(parent),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
        bundleReader: {
          async readText(entryPath: string) {
            if (entryPath === "result/result.json") {
              return JSON.stringify({
                status: "success",
                data: {
                  digest_path: "artifacts/digest.md",
                  references_path: "artifacts/references.json",
                  citation_analysis_path: "artifacts/citation_analysis.json",
                  literature_score_path: "artifacts/literature_score.json",
                },
              });
            }
            if (entryPath === "artifacts/literature_score.json") {
              return JSON.stringify(invalidScore);
            }
            if (entryPath === "artifacts/digest.md") {
              return "# Digest\n\nFixture digest.";
            }
            if (entryPath === "artifacts/references.json") {
              return emptyReferencesJson();
            }
            if (entryPath === "artifacts/citation_analysis.json") {
              return emptyCitationJson();
            }
            throw new Error(`unexpected read: ${entryPath}`);
          },
        },
      });
    } catch (error) {
      thrown = error;
    }

    assert.isOk(thrown);
    assert.match(
      String(thrown),
      /criteria.*fewer than 1 items|literature score artifact is invalid/,
    );
    assert.lengthOf(parent.getNotes(), 0);
  });

  it("settles a coded skill error before reading artifacts or changing status", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Coded Skill Error Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();
    const reads: string[] = [];
    let statusTransitions = 0;
    let thrown: unknown = null;

    try {
      await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: {
          async readText(entryPath: string) {
            reads.push(entryPath);
            if (entryPath === "result/result.json") {
              return JSON.stringify({
                status: "failed",
                data: {
                  digest_path: "artifacts/digest.md",
                  references_path: "artifacts/references.json",
                  citation_analysis_path: "artifacts/citation_analysis.json",
                  error: {
                    code: "EXTRACTION_FAILED",
                    message: "agent could not read the paper",
                  },
                },
              });
            }
            throw new Error(`unexpected artifact read: ${entryPath}`);
          },
        },
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
        runtime: {
          hostApi: {
            ...createWorkflowHostApi(),
            statusTags: {
              getPolicy: () => ({}),
              transition: async () => {
                statusTransitions += 1;
                return { changed: true };
              },
            },
          } as any,
        },
      });
    } catch (error) {
      thrown = error;
    }

    assert.equal(
      (thrown as { code?: string } | null)?.code,
      "EXTRACTION_FAILED",
    );
    assert.include(
      String((thrown as { message?: string } | null)?.message),
      "EXTRACTION_FAILED",
    );
    assert.include(
      String((thrown as { message?: string } | null)?.message),
      "agent could not read the paper",
    );
    assert.deepEqual(reads, ["result/result.json"]);
    assert.equal(statusTransitions, 0);
    assert.lengthOf(parent.getNotes(), 0);
  });

  it("applies valid artifacts when skill output includes a non-null error diagnostic", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Diagnostic Error Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();

    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "failed",
              data: {
                digest_path: "artifacts/digest.md",
                references_path: "artifacts/references.json",
                citation_analysis_path: "artifacts/citation_analysis.json",
                warnings: ["partial extraction"],
                error: {
                  type: "agent_warning",
                  message: "agent reported a recoverable issue",
                },
              },
            });
          }
          if (entryPath === "artifacts/digest.md") {
            return "# Digest\n\nDiagnostic apply still works.";
          }
          if (entryPath === "artifacts/references.json") {
            return emptyReferencesJson();
          }
          if (entryPath === "artifacts/citation_analysis.json") {
            return emptyCitationJson();
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
      },
      runtime: {
        hostApi: {
          ...createWorkflowHostApi(),
          statusTags: {
            getPolicy: () => ({}),
            transition: async () => {
              throw new Error("status storage unavailable");
            },
          },
        } as any,
      },
    })) as {
      notes?: Zotero.Item[];
      warnings?: string[];
      partial?: boolean;
      status_warnings?: Array<{ code?: string }>;
      skill_diagnostics?: {
        status?: string;
        error?: { message?: string };
      };
    };

    assert.lengthOf(applied.notes || [], 4);
    const scoreNote = (applied.notes || []).find(
      (note) =>
        parseNoteKind(resolveAppliedNote(note).getNote()) ===
        "literature-score",
    );
    assert.isOk(scoreNote);
    assert.match(
      resolveAppliedNote(scoreNote!).getNote(),
      /<h1>Literature Score<\/h1>/,
    );
    assert.match(
      resolveAppliedNote(scoreNote!).getNote(),
      /<img\b[^>]*data-zs-score-radar="v1"[^>]*data-attachment-key="[^"]+"/,
    );
    await assertStoredPayloadExists(
      resolveAppliedNote(scoreNote!),
      "literature-score-json",
    );
    assert.deepEqual(applied.warnings, ["partial extraction"]);
    assert.equal(applied.skill_diagnostics?.status, "failed");
    assert.equal(
      applied.skill_diagnostics?.error?.message,
      "agent reported a recoverable issue",
    );
    assert.isTrue(applied.partial);
    assert.equal(
      applied.status_warnings?.[0]?.code,
      "literature_analysis_status_transition_failed",
    );
  });

  it("filters deterministic invalid references before writing the references note", async function () {
    this.timeout(5000);
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Reference Quality Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();

    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                digest_path: "artifacts/digest.md",
                references_path: "artifacts/references.json",
                citation_analysis_path: "artifacts/citation_analysis.json",
              },
            });
          }
          if (entryPath === "artifacts/digest.md") {
            return "# Digest\n\nBody";
          }
          if (entryPath === "artifacts/references.json") {
            return JSON.stringify(
              canonicalReferencesArtifact([
                {
                  title: "Attention is all you need",
                  year: "2017",
                  raw: "Ashish Vaswani et al. Attention is all you need. In NeurIPS, 2017.",
                },
                {
                  title: "https://doi.org/10.1007/978-3-319-10602-1_48",
                  raw: "https://doi.org/10.1007/978-3-319-10602-1_48",
                },
                {
                  title: "Sensors 18(10), 3337",
                  raw: "Sensors 18(10), 3337",
                },
                {
                  title: "Ashish Vaswani, Noam Shazeer",
                  raw: "Ashish Vaswani, Noam Shazeer",
                },
                {
                  title:
                    "Conditional DETR for fast training convergence. In Proceedings of the IEEE/CVF international conference on computer vision, pp",
                  year: "2021",
                  raw: "Conditional DETR for fast training convergence. In Proceedings of the IEEE/CVF international conference on computer vision, pp. 2021.",
                },
              ]),
            );
          }
          if (entryPath === "artifacts/citation_analysis.json") {
            return emptyCitationJson();
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
        parameter: {
          auto_reference_matching: false,
        },
      },
    })) as {
      notes: Zotero.Item[];
      reference_quality?: {
        accepted_count?: number;
        rejected_count?: number;
        warning_count?: number;
        rejected?: Array<{ reasons?: string[] }>;
        warnings?: Array<{ reasons?: string[] }>;
      };
    };

    const referencesNote = applied.notes.find(
      (note) =>
        parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
    );
    assert.isOk(referencesNote);
    const payload = (await parseStoredPayload(
      resolveAppliedNote(referencesNote!),
      "references-json",
    )) as {
      references?: Array<{ bibliography?: { title?: string } }>;
      reference_quality?: unknown;
    };
    assert.deepEqual(
      (payload.references || []).map((entry) => entry.bibliography?.title),
      [
        "Attention is all you need",
        "Conditional DETR for fast training convergence. In Proceedings of the IEEE/CVF international conference on computer vision, pp",
      ],
    );
    assert.isUndefined(payload.reference_quality);
    assert.equal(applied.reference_quality?.accepted_count, 2);
    assert.equal(applied.reference_quality?.rejected_count, 3);
    assert.isAtLeast(applied.reference_quality?.warning_count || 0, 1);
    assert.include(
      applied.reference_quality?.rejected?.flatMap(
        (row) => row.reasons || [],
      ) || [],
      "bare_identifier_or_url_title",
    );
    assert.include(
      applied.reference_quality?.warnings?.flatMap(
        (row) => row.reasons || [],
      ) || [],
      "bibliographic_suffix_in_title",
    );
  });

  it("writes an empty references array when all references are deterministic invalid", async function () {
    this.timeout(5000);
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Empty Reference Quality Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();

    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                digest_path: "artifacts/digest.md",
                references_path: "artifacts/references.json",
                citation_analysis_path: "artifacts/citation_analysis.json",
              },
            });
          }
          if (entryPath === "artifacts/digest.md") {
            return "# Digest\n\nBody";
          }
          if (entryPath === "artifacts/references.json") {
            return JSON.stringify(
              canonicalReferencesArtifact([
                { title: "" },
                { title: "//doi.org/10.1007/978-3-319-10602-1_48" },
              ]),
            );
          }
          if (entryPath === "artifacts/citation_analysis.json") {
            return emptyCitationJson();
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
        parameter: {
          auto_reference_matching: false,
        },
      },
    })) as {
      notes: Zotero.Item[];
      reference_quality?: { accepted_count?: number; rejected_count?: number };
    };

    const referencesNote = applied.notes.find(
      (note) =>
        parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
    );
    assert.isOk(referencesNote);
    const payload = (await parseStoredPayload(
      resolveAppliedNote(referencesNote!),
      "references-json",
    )) as { references?: unknown[] };
    assert.deepEqual(payload.references, []);
    assert.equal(applied.reference_quality?.accepted_count, 0);
    assert.equal(applied.reference_quality?.rejected_count, 2);
  });

  it("keeps citekey in references payload while hiding the Citekey table column", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow References Citekey Hidden Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();
    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                digest_path: "artifacts/digest.md",
                references_path: "artifacts/references.json",
                citation_analysis_path: "artifacts/citation_analysis.json",
              },
            });
          }
          if (entryPath === "artifacts/digest.md") {
            return "# Digest\n\nBody";
          }
          if (entryPath === "artifacts/references.json") {
            return JSON.stringify(
              canonicalReferencesArtifact([
                {
                  title: "Reference With Citekey",
                  year: "2026",
                  author: ["Cite Key"],
                  citekey: "citekey_hidden_2026",
                },
              ]),
            );
          }
          if (entryPath === "artifacts/citation_analysis.json") {
            return emptyCitationJson();
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
      },
    })) as { notes: Zotero.Item[] };

    const referencesNote = applied.notes.find(
      (note) =>
        parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
    );
    assert.isOk(referencesNote);
    const noteContent = resolveAppliedNote(referencesNote!).getNote();
    assert.notInclude(noteContent, "<th>Citekey</th>");
    assert.notInclude(noteContent, "citekey_hidden_2026");

    const payload = (await parseStoredPayload(
      resolveAppliedNote(referencesNote!),
      "references-json",
    )) as { references?: Array<{ matching?: { citekey?: string } }> };
    assert.equal(
      payload.references?.[0]?.matching?.citekey,
      "citekey_hidden_2026",
    );
  });

  it("stores literature matching metadata as a hidden digest note payload", async function () {
    this.timeout(5000);
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Matching Metadata Parent" },
    });
    const attachment = await createApplySourceAttachment(parent);
    const workflow = await getLiteratureDigestWorkflow();
    const baseHostApi = createWorkflowHostApi();
    const matchingMetadata = {
      schema: "literature_matching_metadata.v1",
      key_terms: ["set prediction", "object query"],
      methods: ["Hungarian matching"],
      problems: ["object detection"],
      datasets: ["COCO"],
      exclude_terms: ["speech recognition"],
    };

    const applied = (await executeApplyResult({
      workflow,
      parent: itemRef(parent),
      bundleReader: {
        async readText(entryPath: string) {
          if (entryPath === "result/result.json") {
            return JSON.stringify({
              status: "success",
              data: {
                digest_path: "artifacts/digest.md",
                references_path: "artifacts/references.json",
                citation_analysis_path: "artifacts/citation_analysis.json",
                literature_matching_metadata_path:
                  "artifacts/literature_matching_metadata.json",
              },
            });
          }
          if (entryPath === "artifacts/digest.md") {
            return "# Digest\n\nBody";
          }
          if (entryPath === "artifacts/references.json") {
            return emptyReferencesJson();
          }
          if (entryPath === "artifacts/citation_analysis.json") {
            return emptyCitationJson();
          }
          if (entryPath === "artifacts/literature_matching_metadata.json") {
            return JSON.stringify(matchingMetadata);
          }
          throw new Error(`missing bundle entry: ${entryPath}`);
        },
      },
      request: {
        targetParentRef: itemRef(parent),
        sourceAttachmentRefs: [itemRef(attachment)],
        parameter: {
          auto_reference_matching: false,
        },
      },
      runtime: {
        hostApi: {
          ...baseHostApi,
        } as any,
      },
    })) as {
      notes: Zotero.Item[];
      literature_matching_metadata?: { status?: string };
    };

    assert.lengthOf(applied.notes, 4);
    assert.equal(applied.literature_matching_metadata?.status, "attached");
    const digestNote = resolveAppliedNote(applied.notes[0]);
    assert.deepEqual(
      await parseStoredPayload(digestNote, "literature-matching-metadata-json"),
      matchingMetadata,
    );
    assert.equal(String(parent.getField("extra") || ""), "");
  });

  itNodeOnly(
    "automatically runs reference matching after writing references note",
    async function () {
      this.timeout(5000);
      const matched = await handlers.item.create({
        itemType: "journalArticle",
        fields: {
          title: "Character-level language modeling with deeper self-attention",
          date: "2019",
          extra: "Citation Key: AlRfou2019Character",
        },
      });
      if (typeof (matched as any).setCreators === "function") {
        (matched as any).setCreators([
          {
            firstName: "",
            lastName: "Al-Rfou",
            creatorType: "author",
          },
        ]);
        await matched.saveTx();
      }
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Auto Matching Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();

      const applied = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: trackBundleReader(
          fixturePath("literature-analysis", "run_bundle_canonical.zip"),
        ),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
      })) as {
        notes: Zotero.Item[];
        auto_reference_matching?: unknown;
      };

      const referencesNote = applied.notes.find(
        (note) =>
          parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
      );
      assert.isOk(referencesNote);
      const payload = (await parseStoredPayload(
        resolveAppliedNote(referencesNote!),
        "references-json",
      )) as {
        references?: Array<{ matching?: { citekey?: string } }>;
        reference_matching?: unknown;
      };
      assert.isUndefined(payload.references?.[0]?.matching?.citekey);
      assert.isUndefined(payload.reference_matching);
      assert.isUndefined(applied.auto_reference_matching);
    },
  );

  itNodeOnly(
    "ignores removed auto reference matching parameter",
    async function () {
      this.timeout(5000);
      await handlers.item.create({
        itemType: "journalArticle",
        fields: {
          title: "Character-level language modeling with deeper self-attention",
          date: "2019",
          extra: "Citation Key: DisabledAutoMatching2019",
        },
      });
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Auto Matching Disabled Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();

      const applied = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: trackBundleReader(
          fixturePath("literature-analysis", "run_bundle_canonical.zip"),
        ),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
          parameter: {
            auto_reference_matching: false,
          },
        },
      })) as {
        notes: Zotero.Item[];
        auto_reference_matching?: unknown;
      };

      const referencesNote = applied.notes.find(
        (note) =>
          parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
      );
      assert.isOk(referencesNote);
      const payload = (await parseStoredPayload(
        resolveAppliedNote(referencesNote!),
        "references-json",
      )) as {
        references?: Array<{ matching?: { citekey?: string } }>;
        reference_matching?: unknown;
      };
      assert.isUndefined(payload.references?.[0]?.matching?.citekey);
      assert.isUndefined(payload.reference_matching);
      assert.isUndefined(applied.auto_reference_matching);
    },
  );

  itNodeOnly(
    "updates an existing references note without automatic reference matching",
    async function () {
      this.timeout(7000);
      const matched = await handlers.item.create({
        itemType: "journalArticle",
        fields: {
          title: "Character-level language modeling with deeper self-attention",
          date: "2019",
          extra: "Citation Key: ReapplyAutoMatching2019",
        },
      });
      if (typeof (matched as any).setCreators === "function") {
        (matched as any).setCreators([
          {
            firstName: "",
            lastName: "Al-Rfou",
            creatorType: "author",
          },
        ]);
        await matched.saveTx();
      }
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Auto Matching Reapply Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();

      await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: trackBundleReader(
          fixturePath("literature-analysis", "run_bundle_canonical.zip"),
        ),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
      });
      const second = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: trackBundleReader(
          fixturePath("literature-analysis", "run_bundle_canonical.zip"),
        ),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
      })) as {
        notes: Zotero.Item[];
        auto_reference_matching?: unknown;
      };

      const referencesNote = second.notes.find(
        (note) =>
          parseNoteKind(resolveAppliedNote(note).getNote()) === "references",
      );
      assert.isOk(referencesNote);
      const payload = (await parseStoredPayload(
        resolveAppliedNote(referencesNote!),
        "references-json",
      )) as {
        references?: Array<{ matching?: { citekey?: string } }>;
        reference_matching?: unknown;
      };
      assert.isUndefined(payload.references?.[0]?.matching?.citekey);
      assert.isUndefined(payload.reference_matching);
      assert.isUndefined(second.auto_reference_matching);
    },
  );

  itNodeOnly(
    "applies result when artifact paths are uploads-prefixed bundle-relative paths",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Uploads-Prefixed Paths Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const digestPath = "uploads/inputs/source_path/artifacts/digest.md";
      const referencesPath =
        "uploads/inputs/source_path/artifacts/references.json";
      const citationPath =
        "uploads/inputs/source_path/artifacts/citation_analysis.json";

      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      const applied = (await executeApplyResult({
        workflow: workflow!,
        parent: itemRef(parent),
        bundleReader: {
          async readText(entryPath: string) {
            if (entryPath === "result/result.json") {
              return JSON.stringify({
                status: "success",
                data: {
                  digest_path: digestPath,
                  references_path: referencesPath,
                  citation_analysis_path: citationPath,
                },
              });
            }
            if (entryPath === digestPath) {
              return "# Digest\n\nUploads-prefixed artifact content.";
            }
            if (entryPath === referencesPath) {
              return emptyReferencesJson();
            }
            if (entryPath === citationPath) {
              return emptyCitationJson();
            }
            throw new Error(`missing bundle entry: ${entryPath}`);
          },
        },
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
      })) as { notes: Zotero.Item[] };

      assert.lengthOf(applied.notes, 4);
      const digestNote = resolveAppliedNote(applied.notes[0]);
      const referencesNote = applied.notes
        .map(resolveAppliedNote)
        .find((note) => parseNoteKind(note.getNote()) === "references")!;
      const citationAnalysisNote = applied.notes
        .map(resolveAppliedNote)
        .find((note) => parseNoteKind(note.getNote()) === "citation-analysis")!;
      assert.include(
        String(await parseStoredPayload(digestNote, "digest-markdown")),
        "Uploads-prefixed artifact content.",
      );
      assert.equal(
        (await parseStoredPayload(referencesNote, "references-json")).schema,
        "source_reference_artifact.v1",
      );
      assert.equal(
        (
          await parseStoredPayload(
            citationAnalysisNote,
            "citation-analysis-json",
          )
        ).schema,
        "citation_analysis_artifact.v1",
      );
    },
  );

  for (const scenario of [
    { label: "some references rejected", keepValid: true, unknown: false },
    { label: "all references rejected", keepValid: false, unknown: false },
    { label: "unknown citation ID", keepValid: true, unknown: true },
  ]) {
    itNodeOnly(
      `maintains Citation integrity when ${scenario.label}`,
      async function () {
        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Synthetic reference filtering parent" },
        });
        const attachment = await createApplySourceAttachment(parent);
        const references = canonicalReferencesArtifact([
          ...(scenario.keepValid
            ? [{ id: "kept", title: "Synthetic reference", year: 2021 }]
            : []),
          {
            id: "rejected",
            title: "https://example.test/not-a-title",
            year: 2021,
          },
        ]);
        const citation = canonicalCitationArtifact([
          ...(scenario.keepValid
            ? [{ id: "kept", function: "background" }]
            : []),
          { id: "rejected", function: "baseline" },
          ...(scenario.unknown
            ? [{ id: "unknown", function: "background" }]
            : []),
        ]);
        for (const bucket of Object.values(citation.timeline)) {
          bucket.sourceReferenceIds = citation.items.map(
            (entry) => entry.sourceReferenceId,
          );
        }
        const baseHostApi = createWorkflowHostApi();
        let forwarded: any;
        let applied: any;
        let failure: any;
        try {
          applied = await executeApplyResult({
            workflow: await getLiteratureDigestWorkflow(),
            parent: itemRef(parent),
            request: {
              targetParentRef: itemRef(parent),
              sourceAttachmentRefs: [itemRef(attachment)],
            },
            bundleReader: {
              async readText(entryPath: string) {
                const entries: Record<string, string> = {
                  "result/result.json": JSON.stringify({
                    digest_path: "artifacts/digest.md",
                    references_path: "artifacts/references.json",
                    citation_analysis_path: "artifacts/citation_analysis.json",
                  }),
                  "artifacts/digest.md": "# Synthetic digest",
                  "artifacts/references.json": JSON.stringify(references),
                  "artifacts/citation_analysis.json": JSON.stringify(citation),
                };
                if (!(entryPath in entries))
                  throw new Error("fixture entry missing");
                return entries[entryPath];
              },
            },
            runtime: {
              hostApi: {
                ...baseHostApi,
                synthesis: {
                  ...baseHostApi.synthesis,
                  workflowApply: {
                    ...baseHostApi.synthesis.workflowApply,
                    async applyLiteratureDigest(input: any) {
                      forwarded = input;
                      return { status: "sidecar_applied" };
                    },
                  },
                },
              } as any,
            },
          });
        } catch (error) {
          failure = error;
        }
        if (scenario.unknown) {
          assert.equal(failure?.code, "conflict");
          assert.lengthOf(parent.getNotes(), 0);
          assert.isUndefined(forwarded);
          return;
        }
        if (failure) throw failure;
        const expectedIds = scenario.keepValid ? ["kept"] : [];
        const notes = applied.notes.map(resolveAppliedNote);
        const storedReferences = await parseStoredPayload(
          notes.find(
            (note: Zotero.Item) =>
              parseNoteKind(note.getNote()) === "references",
          ),
          "references-json",
        );
        const storedCitation = await parseStoredPayload(
          notes.find(
            (note: Zotero.Item) =>
              parseNoteKind(note.getNote()) === "citation-analysis",
          ),
          "citation-analysis-json",
        );
        assert.deepEqual(
          storedReferences.references.map(
            (entry: any) => entry.sourceReferenceId,
          ),
          expectedIds,
        );
        assert.deepEqual(
          storedCitation.items.map((entry: any) => entry.sourceReferenceId),
          expectedIds,
        );
        for (const bucket of Object.values(storedCitation.timeline) as any[])
          assert.deepEqual(bucket.sourceReferenceIds, expectedIds);
        const { referencesBasis: _basis, ...publicCitation } = storedCitation;
        assert.deepEqual(forwarded.citationAnalysis, publicCitation);
        assert.deepEqual(forwarded.references, storedReferences);
        assert.equal(applied.reference_quality.rejected_count, 1);
      },
    );
  }

  itNodeOnly(
    "stores and forwards the same compacted Citation payload",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Citation Sidecar Payload Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      let capturedSidecarInput: any = null;
      let capturedApplyInput: any = null;
      const baseHostApi = createWorkflowHostApi();
      const applied = (await executeApplyResult({
        workflow: workflow!,
        parent: itemRef(parent),
        bundleReader: {
          async readText(entryPath: string) {
            if (entryPath === "result/result.json") {
              return JSON.stringify({
                status: "success",
                data: {
                  digest_path: "artifacts/digest.md",
                  references_path: "artifacts/references.json",
                  citation_analysis_path: "artifacts/citation_analysis.json",
                },
              });
            }
            if (entryPath === "artifacts/digest.md") {
              return "# Digest\n\nCitation evidence fixture.";
            }
            if (entryPath === "artifacts/references.json") {
              return JSON.stringify(
                canonicalReferencesArtifact([
                  { id: "ref-1", title: "Baseline Paper", year: "2021" },
                ]),
              );
            }
            if (entryPath === "artifacts/citation_analysis.json") {
              const citation = canonicalCitationArtifact([
                { id: "ref-1", function: "baseline" },
              ]);
              citation.items[0].mentions.push({
                mention_id: "mention-long",
                marker: "[1]",
                style: "numeric",
                line_start: 1,
                line_end: 1,
                snippet: `${"a".repeat(300)}[1]${"b".repeat(300)}`,
                ref_number_hint: 1,
                year_hint: null,
                surname_hint: null,
                citation_label_hint: null,
                citekey_hint: null,
              });
              return JSON.stringify(citation);
            }
            throw new Error(`missing bundle entry: ${entryPath}`);
          },
        },
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
        runtime: {
          hostApi: {
            ...baseHostApi,
            literatureArtifacts: {
              ...baseHostApi.literatureArtifacts,
              async applyAnalysis(request: any, control: any) {
                capturedApplyInput = request;
                const compacted = compactCitationAnalysisSnippets(
                  request.citationAnalysis,
                  512,
                );
                return {
                  outcome: "committed",
                  changes: [],
                  result: {
                    notes: [
                      {
                        kind: "managed",
                        noteKind: "citation-analysis",
                        ref: { libraryId: 1, key: "CITATION" },
                        parentRef: request.parentRef,
                        title: "Citation Analysis",
                        payload: compacted.artifact,
                      },
                    ],
                    citationSnippetCompaction: {
                      truncatedSnippetCount: compacted.truncatedSnippetCount,
                      finalMaxCharacters: 512,
                      originalPayloadBytes: new TextEncoder().encode(
                        JSON.stringify(request.citationAnalysis),
                      ).byteLength,
                      finalPayloadBytes: new TextEncoder().encode(
                        JSON.stringify(compacted.artifact),
                      ).byteLength,
                    },
                  },
                };
              },
            },
            synthesis: {
              ...(baseHostApi as any).synthesis,
              workflowApply: {
                ...(baseHostApi as any).synthesis.workflowApply,
                async applyLiteratureDigest(args: any) {
                  capturedSidecarInput = args;
                  return { status: "persisted" };
                },
              },
            },
          } as any,
        },
      })) as any;

      assert.equal(
        capturedSidecarInput?.citationAnalysis?.items?.[0]?.function,
        "baseline",
      );
      assert.isTrue(capturedApplyInput?.compactCitationSnippets);
      const forwardedSnippet =
        capturedSidecarInput?.citationAnalysis?.items?.[0]?.mentions?.[0]
          ?.snippet;
      assert.isAtMost(Array.from(forwardedSnippet).length, 512);
      assert.include(forwardedSnippet, "[1]");
      assert.equal(applied.citationSnippetCompaction?.truncatedSnippetCount, 1);
      assert.deepEqual(
        applied.notes.find((note: any) => note.noteKind === "citation-analysis")
          ?.payload,
        capturedSidecarInput.citationAnalysis,
      );
    },
  );

  itNodeOnly(
    "applies ACP local result paths through shared result context without bundle projection",
    async function () {
      const root = await mkTempRoot();
      try {
        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow ACP Result Context Parent" },
        });
        const attachment = await createApplySourceAttachment(parent);
        const resultDir = path.join(root, "result");
        await fs.mkdir(resultDir, { recursive: true });
        const digestPath = path.join(resultDir, "digest.md");
        const referencesPath = path.join(resultDir, "references.json");
        const citationPath = path.join(resultDir, "citation_analysis.json");
        const literatureScorePath = path.join(
          resultDir,
          "literature_score.json",
        );
        await fs.writeFile(digestPath, "# ACP Digest", "utf8");
        await fs.writeFile(referencesPath, emptyReferencesJson(), "utf8");
        await fs.writeFile(citationPath, emptyCitationJson(), "utf8");
        await fs.writeFile(
          literatureScorePath,
          JSON.stringify(literatureScoreArtifact),
          "utf8",
        );
        const resultJson = {
          digest_path: digestPath,
          references_path: referencesPath,
          citation_analysis_path: citationPath,
          literature_score_path: literatureScorePath,
        };

        const loaded = await loadWorkflowManifests(workflowsPath());
        const workflow = loaded.workflows.find(
          (entry) => entry.manifest.id === "literature-analysis",
        );
        assert.isOk(workflow, "missing literature-analysis workflow");
        const bundleReader = createUnavailableBundleReader("acp-local-result");
        const resultContext = await createWorkflowResultContext({
          runResult: {
            requestId: "acp-local-result",
            resultJson,
            responseJson: {
              workspaceDir: root,
              resultJsonPath: path.join(resultDir, "result.json"),
            },
          },
          bundleReader,
          manifest: workflow!.manifest,
        });

        const applied = (await executeApplyResult({
          workflow: workflow!,
          parent: itemRef(parent),
          bundleReader,
          resultContext,
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
          },
          runResult: {
            requestId: "acp-local-result",
            resultJson,
            responseJson: {
              workspaceDir: root,
            },
          },
        })) as { notes: Zotero.Item[] };

        assert.lengthOf(applied.notes, 4);
        const digestNote = resolveAppliedNote(applied.notes[0]);
        assert.include(
          String(await parseStoredPayload(digestNote, "digest-markdown")),
          "ACP Digest",
        );
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "surfaces missing artifact path details when all entry candidates fail",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Missing Artifact Path Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      let thrown: unknown = null;
      try {
        await executeApplyResult({
          workflow: workflow!,
          parent: itemRef(parent),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
          },
          bundleReader: {
            async readText(entryPath: string) {
              if (entryPath === "result/result.json") {
                return JSON.stringify({
                  status: "success",
                  data: {
                    digest_path:
                      "uploads/inputs/source_path/artifacts/digest.md",
                    references_path:
                      "uploads/inputs/source_path/artifacts/references.json",
                    citation_analysis_path:
                      "uploads/inputs/source_path/artifacts/citation_analysis.json",
                  },
                });
              }
              throw new Error(`missing bundle entry: ${entryPath}`);
            },
          },
        });
      } catch (error) {
        thrown = error;
      }

      assert.isOk(thrown);
      const message = String(thrown instanceof Error ? thrown.message : thrown);
      assert.include(message, "[digest_path] bundle entry not found");
      assert.include(message, "uploads/inputs/source_path/artifacts/digest.md");
      assert.include(message, "artifacts/digest.md");
    },
  );

  itNodeOnly(
    "stores source metadata in digest payload when request is provided",
    async function () {
      this.timeout(30_000);
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Source Metadata Parent" },
      });

      const mdFile = fixturePath("literature-analysis", "example.md");
      const attachment = await handlers.attachment.createFromPath({
        parent,
        path: mdFile,
        title: "example.md",
        mimeType: "text/markdown",
      });
      const context = await buildSelectionContext([attachment]);

      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      const requests = (await executeBuildRequests({
        workflow: workflow!,
        selectionContext: context,
      })) as Array<{
        kind: string;
        targetParentRef: { libraryId: number; key: string };
        sourceAttachmentRefs: Array<{ libraryId: number; key: string }>;
        input?: { source_path?: string };
        upload_files?: Array<{ key: string; path: string }>;
      }>;
      assert.lengthOf(requests, 1);

      const bundle = trackBundleReader(
        fixturePath("literature-analysis", "run_bundle_canonical.zip"),
      );
      const applied = (await executeApplyResult({
        workflow: workflow!,
        parent: itemRef(parent),
        bundleReader: bundle,
        request: requests[0],
      })) as { notes: Zotero.Item[] };

      assert.lengthOf(applied.notes, 4);
      const digestResult = applied.notes.find(
        (note) => (note as any).noteKind === "digest",
      );
      const referencesResult = applied.notes.find(
        (note) => (note as any).noteKind === "references",
      );
      const citationAnalysisResult = applied.notes.find(
        (note) => (note as any).noteKind === "citation-analysis",
      );
      assert.isOk(digestResult);
      assert.isOk(referencesResult);
      assert.isOk(citationAnalysisResult);
      const digestNote = resolveAppliedNote(digestResult);
      const referencesNote = resolveAppliedNote(referencesResult);
      const citationAnalysisNote = resolveAppliedNote(citationAnalysisResult);
      assert.deepEqual((digestResult as any).provenance?.sourceRef, {
        libraryId: parent.libraryID,
        key: attachment.key,
      });
      assert.isString(await parseStoredPayload(digestNote, "digest-markdown"));
      await assertStoredPayloadExists(digestNote, "digest-markdown");
      await assertStoredPayloadExists(referencesNote, "references-json");
      await assertStoredPayloadExists(
        citationAnalysisNote,
        "citation-analysis-json",
      );
    },
  );

  itFullOnly(
    "applies results with a canonical source attachment ref",
    async function () {
      this.timeout(5000);
      const { parent, attachment } = await createDigestAttachmentParent({
        title: "Workflow Source Metadata Parent",
      });

      const bundle = trackBundleReader(
        fixturePath("literature-analysis", "run_bundle_canonical.zip"),
      );
      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      const applied = (await executeApplyResult({
        workflow: workflow!,
        parent: itemRef(parent),
        bundleReader: bundle,
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
      })) as { notes: Zotero.Item[] };

      assert.lengthOf(applied.notes, 4);
      const digestNote = resolveAppliedNote(applied.notes[0]);
      const referencesNote = applied.notes
        .map(resolveAppliedNote)
        .find((note) => parseNoteKind(note.getNote()) === "references")!;
      const citationAnalysisNote = applied.notes
        .map(resolveAppliedNote)
        .find((note) => parseNoteKind(note.getNote()) === "citation-analysis")!;
      const detail = await createWorkflowHostApi().library.getNoteDetail(
        itemRef(digestNote),
        { format: "html" },
      );
      if (detail.kind !== "managed") assert.fail("Expected managed digest");
      assert.deepEqual(detail.provenance?.sourceRef, itemRef(attachment));
      await assertStoredPayloadExists(digestNote, "digest-markdown");
      await assertStoredPayloadExists(referencesNote, "references-json");
      await assertStoredPayloadExists(
        citationAnalysisNote,
        "citation-analysis-json",
      );
    },
  );

  itNodeOnly(
    "embeds representative image from safe markdown locator through host api",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        const imagePath = path.join(figuresDir, "overview.png");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Overview](figures/overview.png)",
            "",
            "Figure 1. Overview architecture.",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(imagePath, "fake image bytes", "utf8");

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Image Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const representativeLogs: any[] = [];
        let preparedPath = "";
        const preparedHostApi = createPreparedImageTestHost({
          onPrepare(input) {
            if (input.source.kind !== "file") return;
            preparedPath = input.source.path;
            assert.equal(input.options.maxLongEdge, 720);
            assert.equal(input.options.hardMaxBytes, 320 * 1024);
          },
        });

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 1",
              caption_quote: "Overview architecture",
              markdown_src_hint: "figures/overview.png",
              selection_reason: "overview figure",
              confidence: "high",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: {
              ...preparedHostApi,
              logging: {
                ...preparedHostApi.logging,
                appendRuntimeLog(entry: any) {
                  representativeLogs.push(entry);
                },
              },
            } as any,
          },
        })) as {
          notes: Zotero.Item[];
          representative_image?: {
            status?: string;
            compressedBytes?: number;
          };
        };

        const digestNote = resolveAppliedNote(applied.notes[0]);
        assert.equal(
          applied.representative_image?.status,
          "embedded",
          JSON.stringify(applied.representative_image),
        );
        assert.equal(
          preparedPath.replace(/\\/g, "/"),
          imagePath.replace(/\\/g, "/"),
        );
        assert.equal(applied.representative_image?.compressedBytes, 120 * 1024);
        const noteHtml = digestNote.getNote();
        assert.include(noteHtml, 'data-zs-block="representative-image"');
        assert.isBelow(
          noteHtml.indexOf('data-zs-block="representative-image"'),
          noteHtml.indexOf('<div data-zs-view="digest-html">'),
          "representative image must precede digest body text",
        );
        assert.notInclude(noteHtml, 'data-zs-payload="digest-markdown"');
        assert.match(digestNote.getNote(), /data-attachment-key="[A-Z0-9]+"/);
        await assertStoredPayloadExists(digestNote, "digest-markdown");
        const logEntry = representativeLogs.find(
          (entry) => entry?.stage === "representative-image-embedded",
        );
        assert.equal(logEntry?.details?.status, "embedded");
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "keeps digest payload when representative image note object reads stale content",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        const imagePath = path.join(figuresDir, "overview.png");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Overview](figures/overview.png)",
            "",
            "Figure 1. Overview architecture.",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(imagePath, "fake image bytes", "utf8");

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Stale Note Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const preparedHostApi = createPreparedImageTestHost();

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 1",
              markdown_src_hint: "figures/overview.png",
              selection_reason: "overview figure",
              confidence: "high",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: preparedHostApi,
          },
        })) as {
          notes: Zotero.Item[];
          representative_image?: { status?: string };
        };

        assert.equal(applied.representative_image?.status, "embedded");
        const digestNote = resolveAppliedNote(applied.notes[0]);
        await assertStoredPayloadExists(digestNote, "digest-markdown");
        assert.include(
          digestNote.getNote(),
          'data-zs-block="representative-image"',
        );
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "skips unsafe markdown representative image paths without blocking apply",
    async function () {
      const root = await mkTempRoot();
      try {
        const mdPath = path.join(root, "paper.md");
        await fs.writeFile(
          mdPath,
          "# Paper\n\n![Remote](https://example.test/figure.png)\n",
          "utf8",
        );

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Unsafe Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const baseHostApi = createWorkflowHostApi();
        const representativeLogs: any[] = [];

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 1",
              markdown_src_hint: "../outside.png",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: {
              ...baseHostApi,
              images: {
                async prepareForNoteEmbedding() {
                  throw new Error(
                    "unsafe path should not reach image preparation",
                  );
                },
              },
              notes: {
                ...baseHostApi.notes,
                async importEmbeddedImage(note: Zotero.Item, image: any) {
                  if (image?.mimeType === "image/png") {
                    return baseHostApi.notes.importEmbeddedImage(note, image);
                  }
                  throw new Error(
                    "unsafe path should not import visible image",
                  );
                },
              },
              logging: {
                ...baseHostApi.logging,
                appendRuntimeLog(entry: any) {
                  representativeLogs.push(entry);
                },
              },
            } as any,
          },
        })) as {
          notes: Zotero.Item[];
          representative_image?: { status?: string; reason?: string };
        };

        assert.lengthOf(applied.notes, 4);
        assert.equal(applied.representative_image?.status, "skipped");
        assert.equal(
          applied.representative_image?.reason,
          "unsafe_markdown_image_path",
        );
        const digestNote = resolveAppliedNote(applied.notes[0]);
        assert.notInclude(
          digestNote.getNote(),
          'data-zs-block="representative-image"',
        );
        assert.notInclude(
          digestNote.getNote(),
          'data-zs-block="representative-image-diagnostic"',
        );
        await assertStoredPayloadExists(digestNote, "digest-markdown");
        const logEntry = representativeLogs.find(
          (entry) => entry?.stage === "representative-image-skipped",
        );
        assert.equal(logEntry?.level, "warn");
        assert.equal(logEntry?.details?.reason, "unsafe_markdown_image_path");
        assert.equal(
          logEntry?.details?.locator?.source_kind,
          "markdown_image_ref",
        );
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "skips unresolved markdown_src_hint without falling back to another image",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        const fallbackImagePath = path.join(figuresDir, "fallback.png");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Fallback](figures/fallback.png)",
            "",
            "Figure 1. Fallback image.",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(fallbackImagePath, "fallback bytes", "utf8");

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Missing Hint Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const baseHostApi = createWorkflowHostApi();

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 1",
              caption_quote: "Fallback image",
              markdown_src_hint: "figures/missing.png",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: {
              ...baseHostApi,
              images: {
                async prepareForNoteEmbedding() {
                  throw new Error(
                    "missing hint should not fall back to another image",
                  );
                },
              },
              notes: {
                ...baseHostApi.notes,
                async importEmbeddedImage(note: Zotero.Item, image: any) {
                  if (image?.mimeType === "image/png") {
                    return baseHostApi.notes.importEmbeddedImage(note, image);
                  }
                  throw new Error(
                    "missing hint should not import visible image",
                  );
                },
              },
            } as any,
          },
        })) as {
          notes: Zotero.Item[];
          representative_image?: { status?: string; reason?: string };
        };

        assert.lengthOf(applied.notes, 4);
        assert.equal(applied.representative_image?.status, "skipped");
        assert.equal(
          applied.representative_image?.reason,
          "markdown_src_hint_not_resolved",
        );
        const digestNote = resolveAppliedNote(applied.notes[0]);
        assert.notInclude(
          digestNote.getNote(),
          "markdown_src_hint_not_resolved",
        );
        await assertStoredPayloadExists(digestNote, "digest-markdown");
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "uses caption quote to select the correct markdown image among multiple refs",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        const earlierImagePath = path.join(figuresDir, "earlier.png");
        const selectedImagePath = path.join(figuresDir, "selected.png");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Earlier](figures/earlier.png)",
            "",
            "Figure 1. Baseline diagram.",
            "",
            "![Selected](figures/selected.png)",
            "",
            "Figure 2. Selected architecture and pipeline overview.",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(earlierImagePath, "earlier bytes", "utf8");
        await fs.writeFile(selectedImagePath, "selected bytes", "utf8");

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Caption Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        let preparedPath = "";
        const preparedHostApi = createPreparedImageTestHost({
          bytes: 100 * 1024,
          width: 640,
          height: 360,
          onPrepare(input) {
            if (input.source.kind === "file") preparedPath = input.source.path;
          },
        });

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 2",
              caption_quote: "Selected architecture and pipeline overview",
              selection_reason: "overview figure",
              confidence: "medium",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: preparedHostApi,
          },
        })) as {
          representative_image?: { status?: string; strategy?: string };
        };

        assert.equal(
          applied.representative_image?.status,
          "embedded",
          JSON.stringify(applied.representative_image),
        );
        assert.equal(
          preparedPath.replace(/\\/g, "/"),
          selectedImagePath.replace(/\\/g, "/"),
        );
        assert.equal(applied.representative_image?.strategy, "near_caption");
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "skips ambiguous label-only markdown locator instead of guessing",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        const beforeImagePath = path.join(figuresDir, "before.png");
        const afterImagePath = path.join(figuresDir, "after.png");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Before](figures/before.png)",
            "",
            "Figure 1",
            "",
            "![After](figures/after.png)",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(beforeImagePath, "before bytes", "utf8");
        await fs.writeFile(afterImagePath, "after bytes", "utf8");

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Ambiguous Label Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const baseHostApi = createWorkflowHostApi();

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: createRepresentativeImageBundleReader({
            representativeImage: {
              status: "selected",
              source_kind: "markdown_image_ref",
              label: "Figure 1",
              selection_reason: "figure label only",
              confidence: "low",
            },
          }),
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
            parameter: {
              auto_reference_matching: false,
            },
          },
          runtime: {
            hostApi: {
              ...baseHostApi,
              images: {
                async prepareForNoteEmbedding() {
                  throw new Error("ambiguous label should not prepare image");
                },
              },
              notes: {
                ...baseHostApi.notes,
                async importEmbeddedImage(note: Zotero.Item, image: any) {
                  if (image?.mimeType === "image/png") {
                    return baseHostApi.notes.importEmbeddedImage(note, image);
                  }
                  throw new Error(
                    "ambiguous label should not import visible image",
                  );
                },
              },
            } as any,
          },
        })) as {
          representative_image?: { status?: string; reason?: string };
        };

        assert.equal(applied.representative_image?.status, "skipped");
        assert.equal(
          applied.representative_image?.reason,
          "ambiguous_markdown_label_locator",
        );
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itNodeOnly(
    "preserves native Windows separators when resolving markdown_src_hint",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Representative Windows Path Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();
      const mdPath = "C:\\papers\\paper.md";
      const expectedImagePath = "C:\\papers\\figures\\overview.png";
      let preparedPath = "";
      const preparedHostApi = createPreparedImageTestHost({
        onPrepare(input) {
          if (input.source.kind === "file") preparedPath = input.source.path;
        },
      });

      const applied = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: createRepresentativeImageBundleReader({
          representativeImage: {
            status: "selected",
            source_kind: "markdown_image_ref",
            label: "Figure 1",
            caption_quote: "Overview architecture",
            markdown_src_hint: "figures/overview.png",
            selection_reason: "overview figure",
            confidence: "high",
          },
        }),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
          parameter: {
            auto_reference_matching: false,
          },
        },
        runtime: {
          hostApi: {
            ...preparedHostApi,
            library: {
              ...preparedHostApi.library,
              async getItemDetail(ref: { libraryId: number; key: string }) {
                if (
                  ref.libraryId === attachment.libraryID &&
                  ref.key === attachment.key
                ) {
                  return {
                    kind: "attachment",
                    item: {
                      ref,
                      itemType: "attachment",
                      file: { state: "available", path: mdPath },
                    },
                  };
                }
                return preparedHostApi.library.getItemDetail(ref);
              },
            },
            file: {
              ...preparedHostApi.file,
              async readText(targetPath: string) {
                assert.equal(targetPath, mdPath);
                return [
                  "# Paper",
                  "",
                  "![Overview](figures/overview.png)",
                  "",
                  "Figure 1. Overview architecture.",
                ].join("\n");
              },
              async exists(targetPath: string) {
                return targetPath === expectedImagePath;
              },
            },
          } as any,
        },
      })) as {
        representative_image?: { status?: string; strategy?: string };
      };

      assert.equal(
        applied.representative_image?.status,
        "embedded",
        JSON.stringify(applied.representative_image),
      );
      assert.equal(preparedPath, expectedImagePath);
      assert.equal(applied.representative_image?.strategy, "markdown_src_hint");
    },
  );

  itNodeOnly(
    "skips pdf representative image resolution as best effort without blocking apply",
    async function () {
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Representative PDF Parent" },
      });
      const attachment = await createApplySourceAttachment(
        parent,
        fixturePath(
          "selection-context",
          "attachments/EXKUYHMH/Zhang 等 - 2022 - Accelerating DETR Convergence via Semantic-Aligned Matching.pdf",
        ),
        "application/pdf",
      );
      const workflow = await getLiteratureDigestWorkflow();
      const baseHostApi = createWorkflowHostApi();
      const representativeLogs: any[] = [];

      const applied = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: createRepresentativeImageBundleReader({
          representativeImage: {
            status: "selected",
            source_kind: "pdf_figure_caption",
            label: "Figure 2",
            caption_quote: "Pipeline overview",
            page_hint: 4,
          },
        }),
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
          parameter: {
            auto_reference_matching: false,
          },
        },
        runtime: {
          hostApi: {
            ...baseHostApi,
            images: {
              async prepareForNoteEmbedding() {
                throw new Error(
                  "pdf best-effort skip should not prepare image",
                );
              },
            },
            logging: {
              ...baseHostApi.logging,
              appendRuntimeLog(entry: any) {
                representativeLogs.push(entry);
              },
            },
          } as any,
        },
      })) as {
        notes: Zotero.Item[];
        representative_image?: { status?: string; reason?: string };
      };

      assert.lengthOf(applied.notes, 4);
      assert.equal(applied.representative_image?.status, "skipped");
      assert.equal(
        applied.representative_image?.reason,
        "pdf_resolution_best_effort_unavailable",
      );
      const digestNote = resolveAppliedNote(applied.notes[0]);
      assert.notInclude(
        digestNote.getNote(),
        'data-zs-block="representative-image-diagnostic"',
      );
      assert.notInclude(
        digestNote.getNote(),
        "pdf_resolution_best_effort_unavailable",
      );
      await assertStoredPayloadExists(digestNote, "digest-markdown");
      const logEntry = representativeLogs.find(
        (entry) => entry?.stage === "representative-image-skipped",
      );
      assert.equal(logEntry?.level, "warn");
      assert.equal(
        logEntry?.details?.reason,
        "pdf_resolution_best_effort_unavailable",
      );
      assert.equal(
        logEntry?.details?.locator?.source_kind,
        "pdf_figure_caption",
      );
    },
  );

  for (const failure of representativeImageFailureCases) {
    itNodeOnly(
      `keeps digest apply when representative image preparation fails (${failure.label})`,
      async function () {
        const root = await mkTempRoot();
        try {
          const figuresDir = path.join(root, "figures");
          await fs.mkdir(figuresDir, { recursive: true });
          const mdPath = path.join(root, "paper.md");
          await fs.writeFile(
            mdPath,
            [
              "# Paper",
              "",
              "![Overview](figures/overview.png)",
              "",
              "Figure 1. Overview architecture.",
            ].join("\n"),
            "utf8",
          );
          await fs.writeFile(
            path.join(figuresDir, "overview.png"),
            "fake image bytes",
            "utf8",
          );

          const parent = await handlers.item.create({
            itemType: "journalArticle",
            fields: {
              title: `Workflow Representative Failure Parent (${failure.label})`,
            },
          });
          const attachment = await createApplySourceAttachment(parent, mdPath);
          const workflow = await getLiteratureDigestWorkflow();
          const representativeLogs: any[] = [];
          const preparedHostApi = prepareImageFailureHost(failure.error);

          const applied = (await executeApplyResult({
            workflow,
            parent: itemRef(parent),
            bundleReader: createRepresentativeImageBundleReader({
              representativeImage: {
                status: "selected",
                source_kind: "markdown_image_ref",
                label: "Figure 1",
                caption_quote: "Overview architecture",
                markdown_src_hint: "figures/overview.png",
                selection_reason: "overview figure",
                confidence: "high",
              },
            }),
            request: {
              targetParentRef: itemRef(parent),
              sourceAttachmentRefs: [itemRef(attachment)],
              parameter: {
                auto_reference_matching: false,
              },
            },
            runtime: {
              hostApi: {
                ...preparedHostApi,
                logging: {
                  ...preparedHostApi.logging,
                  appendRuntimeLog(entry: any) {
                    representativeLogs.push(entry);
                  },
                },
              } as any,
            },
          })) as {
            notes: Zotero.Item[];
            representative_image?: {
              status?: string;
              reason?: string;
              warning?: string;
            };
          };

          assert.lengthOf(applied.notes, 4);
          assert.equal(
            applied.representative_image?.status,
            "skipped",
            JSON.stringify(applied.representative_image),
          );
          assert.equal(
            applied.representative_image?.reason,
            "representative_image_best_effort_failed",
          );
          assert.isString(applied.representative_image?.warning);
          const digestNote = resolveAppliedNote(applied.notes[0]);
          assert.notInclude(
            digestNote.getNote(),
            'data-zs-block="representative-image"',
          );
          await assertStoredPayloadExists(digestNote, "digest-markdown");
          const logEntry = representativeLogs.find(
            (entry) => entry?.stage === "representative-image-skipped",
          );
          assert.equal(logEntry?.level, "warn");
          assert.equal(
            logEntry?.details?.reason,
            "representative_image_best_effort_failed",
          );
        } finally {
          await fs.rm(root, { recursive: true, force: true });
        }
      },
    );
  }

  itNodeOnly(
    "propagates representative image cancellation and writes no notes",
    async function () {
      const root = await mkTempRoot();
      try {
        const figuresDir = path.join(root, "figures");
        await fs.mkdir(figuresDir, { recursive: true });
        const mdPath = path.join(root, "paper.md");
        await fs.writeFile(
          mdPath,
          [
            "# Paper",
            "",
            "![Overview](figures/overview.png)",
            "",
            "Figure 1. Overview architecture.",
          ].join("\n"),
          "utf8",
        );
        await fs.writeFile(
          path.join(figuresDir, "overview.png"),
          "fake image bytes",
          "utf8",
        );

        const parent = await handlers.item.create({
          itemType: "journalArticle",
          fields: { title: "Workflow Representative Canceled Parent" },
        });
        const attachment = await createApplySourceAttachment(parent, mdPath);
        const workflow = await getLiteratureDigestWorkflow();
        const canceledError = createWorkflowHostError(
          "canceled",
          "Image preparation was canceled",
          { reason: "caller_signal" },
        );
        const preparedHostApi = prepareImageFailureHost(canceledError);

        let thrown: unknown = null;
        try {
          await executeApplyResult({
            workflow,
            parent: itemRef(parent),
            bundleReader: createRepresentativeImageBundleReader({
              representativeImage: {
                status: "selected",
                source_kind: "markdown_image_ref",
                label: "Figure 1",
                caption_quote: "Overview architecture",
                markdown_src_hint: "figures/overview.png",
                selection_reason: "overview figure",
                confidence: "high",
              },
            }),
            request: {
              targetParentRef: itemRef(parent),
              sourceAttachmentRefs: [itemRef(attachment)],
              parameter: {
                auto_reference_matching: false,
              },
            },
            runtime: {
              hostApi: preparedHostApi as any,
            },
          });
        } catch (error) {
          thrown = error;
        }

        assert.equal(thrown, canceledError);
        assert.equal((thrown as { code?: string } | null)?.code, "canceled");
        assert.lengthOf(parent.getNotes(), 0);
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    },
  );

  itFullOnly(
    "rejects duplicate singleton notes without modifying the parent set",
    async function () {
      this.timeout(5000);
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Upsert Parent" },
      });
      const attachment = await createApplySourceAttachment(parent);

      for (const body of ["old-a", "old-b"]) {
        await handlers.parent.addNote(parent, {
          content: `<div data-zs-note-kind="digest">${renderPayloadBlock({ payloadType: "digest-markdown", payload: body, payloadFormat: "text" })}</div>`,
        });
      }
      const before = parent
        .getNotes()
        .map((id) => ({ id, html: Zotero.Items.get(id)!.getNote() }));

      const bundle = trackBundleReader(
        fixturePath("literature-analysis", "run_bundle_canonical.zip"),
      );
      const loaded = await loadWorkflowManifests(workflowsPath());
      const workflow = loaded.workflows.find(
        (entry) => entry.manifest.id === "literature-analysis",
      );
      assert.isOk(workflow, "missing literature-analysis workflow");

      let failure: any;
      try {
        await executeApplyResult({
          workflow: workflow!,
          parent: itemRef(parent),
          bundleReader: bundle,
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
          },
        });
      } catch (error) {
        failure = error;
      }
      assert.equal(
        failure?.attempt?.error?.code || failure?.code,
        "conflict",
        JSON.stringify(failure?.attempt),
      );
      assert.deepEqual(
        parent.getNotes(),
        before.map((note) => note.id),
      );
      for (const note of before) {
        const current = Zotero.Items.get(note.id)!;
        assert.equal(current.getNote(), note.html);
        assert.isFalse(Boolean(current.deleted));
      }
    },
  );

  itNodeOnly(
    "reports skipped count for mixed parent selection",
    async function () {
      const parentSkipped = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Mixed Skip Parent A" },
      });
      const parentRun = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Mixed Skip Parent B" },
      });

      const mdFile = fixturePath("literature-analysis", "example.md");
      await handlers.attachment.createFromPath({
        parent: parentSkipped,
        path: mdFile,
        title: "a.md",
        mimeType: "text/markdown",
      });
      await handlers.attachment.createFromPath({
        parent: parentRun,
        path: mdFile,
        title: "b.md",
        mimeType: "text/markdown",
      });

      await addCanonicalGeneratedTriplet(parentSkipped);

      const context = await buildSelectionContext([parentSkipped, parentRun]);
      const workflow = await getLiteratureDigestWorkflow();

      const requests = (await executeBuildRequests({
        workflow: workflow!,
        selectionContext: context,
      })) as unknown as Array<unknown> & {
        __stats?: {
          skippedUnits?: number;
          totalUnits?: number;
          candidateStats?: { total?: number; skipped?: number };
        };
      };

      assert.lengthOf(requests, 2);
      const requestsByParent = new Map(
        requests.map((request) => [
          JSON.stringify(
            (request as LiteratureAnalysisSequenceRequest).targetParentRef,
          ),
          request as LiteratureAnalysisSequenceRequest,
        ]),
      );
      assert.equal(
        requestsByParent.get(JSON.stringify(itemRef(parentSkipped)))?.steps?.[0]
          ?.parameter?.score_only,
        true,
      );
      assert.equal(
        requestsByParent.get(JSON.stringify(itemRef(parentRun)))?.steps?.[0]
          ?.parameter?.score_only,
        false,
      );
      assert.equal(requests.__stats?.totalUnits, 2);
      assert.equal(requests.__stats?.skippedUnits, 0);
      assert.equal(requests.__stats?.candidateStats?.total, 2);
      assert.equal(requests.__stats?.candidateStats?.skipped, 0);
    },
  );

  itNodeOnly(
    "reports skipped counts for core idempotent workflow execution paths",
    async function () {
      const workflow = await getLiteratureDigestWorkflow();
      const cases = [
        {
          label: "single skipped attachment",
          selectedItemsFactory: async () => {
            const { parent, attachment } = await createDigestAttachmentParent({
              title: "Workflow Execute Skip Parent",
            });
            await addCanonicalGeneratedTriplet(parent);
            return [attachment];
          },
          expectedSkipped: 1,
        },
      ];

      for (const entry of cases) {
        const runtime = globalThis as { fetch?: typeof fetch };
        const originalFetch = runtime.fetch;
        let fetchCalls = 0;
        runtime.fetch = (async () => {
          fetchCalls += 1;
          throw new Error("fetch should not be called when skipped");
        }) as typeof fetch;
        const alerts: string[] = [];
        const selectedItems = await entry.selectedItemsFactory();
        const fakeWindow = {
          ZoteroPane: {
            getSelectedItems: () => selectedItems,
          },
          alert: (message: string) => {
            alerts.push(message);
          },
        } as unknown as _ZoteroTypes.MainWindow;

        try {
          await executeWorkflowFromCurrentSelection({
            win: fakeWindow,
            workflow,
          });
        } finally {
          runtime.fetch = originalFetch;
        }

        assert.equal(
          fetchCalls,
          0,
          `${entry.label}: backend fetch should be skipped`,
        );
        assert.lengthOf(alerts, 0, entry.label);
      }
    },
  );

  itFullOnly(
    "reports accurate skipped counts for filtered and parent-selected idempotent inputs (all selected parents are filtered out before backend call)",
    async function () {
      const workflow = await getLiteratureDigestWorkflow();
      const parentA = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Execute Skip Parent A" },
      });
      const parentB = await handlers.item.create({
        itemType: "journalArticle",
        fields: { title: "Workflow Execute Skip Parent B" },
      });
      const mdFile = fixturePath("literature-analysis", "example.md");
      await handlers.attachment.createFromPath({
        parent: parentA,
        path: mdFile,
        title: "a.md",
        mimeType: "text/markdown",
      });
      await handlers.attachment.createFromPath({
        parent: parentB,
        path: mdFile,
        title: "b.md",
        mimeType: "text/markdown",
      });
      for (const parent of [parentA, parentB]) {
        await addGeneratedDigestNotes(parent, {
          digest: '<div data-zs-note-kind="digest"><h1>Digest</h1></div>',
          references:
            '<div data-zs-note-kind="references"><h1>References</h1></div>',
          citationAnalysis:
            '<div data-zs-note-kind="citation-analysis"><h1>Citation Analysis</h1></div>',
        });
      }

      const runtime = globalThis as { fetch?: typeof fetch };
      const originalFetch = runtime.fetch;
      let fetchCalls = 0;
      runtime.fetch = (async () => {
        fetchCalls += 1;
        throw new Error("fetch should not be called when skipped");
      }) as typeof fetch;
      const alerts: string[] = [];
      const fakeWindow = {
        ZoteroPane: { getSelectedItems: () => [parentA, parentB] },
        alert: (message: string) => {
          alerts.push(message);
        },
      } as unknown as _ZoteroTypes.MainWindow;

      try {
        await executeWorkflowFromCurrentSelection({
          win: fakeWindow,
          workflow,
        });
      } finally {
        runtime.fetch = originalFetch;
      }

      assert.equal(fetchCalls, 0, "backend fetch should be skipped");
      assert.lengthOf(alerts, 0);
    },
  );

  itFullOnly(
    "builds score-only for a parent-selected item with the canonical artifact triplet",
    async function () {
      const workflow = await getLiteratureDigestWorkflow();
      const { parent, attachment } = await createDigestAttachmentParent({
        title: "Workflow Parent Selection Skip",
      });
      await addCanonicalGeneratedTriplet(parent);

      const context = await buildSelectionContext([parent]);
      const requests = (await executeBuildRequests({
        workflow,
        selectionContext: context,
      })) as LiteratureAnalysisSequenceRequest[];

      assert.lengthOf(requests, 1);
      assert.deepEqual(requests[0]?.targetParentRef, itemRef(parent));
      assert.deepEqual(requests[0]?.sourceAttachmentRefs, [
        itemRef(attachment),
      ]);
      assert.equal(requests[0]?.steps?.[0]?.parameter?.score_only, true);
    },
  );

  itNodeOnly(
    "submits a flat item snapshot from the literature-analysis caller and keeps generated notes",
    async function () {
      this.timeout(5000);
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: {
          title: "Literature Analysis Flat Snapshot Parent",
          date: "2021",
          DOI: "10.1000/parent-doi",
          ISBN: "978-1-00-000000-1",
          url: "https://example.test/parent",
          extra: "arXiv: 2101.00001\nCitation Key: parentCites2021",
        },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();
      const baseHostApi = createWorkflowHostApi();
      const sidecarCalls: any[] = [];

      const applied = (await executeApplyResult({
        workflow,
        parent: itemRef(parent),
        bundleReader: {
          async readText(entryPath: string) {
            if (entryPath === "result/result.json") {
              return JSON.stringify({
                status: "success",
                data: {
                  digest_path: "artifacts/digest.md",
                  references_path: "artifacts/references.json",
                  citation_analysis_path: "artifacts/citation_analysis.json",
                },
              });
            }
            if (entryPath === "artifacts/digest.md") {
              return "# Digest\n\nBody";
            }
            if (entryPath === "artifacts/references.json") {
              return emptyReferencesJson();
            }
            if (entryPath === "artifacts/citation_analysis.json") {
              return emptyCitationJson();
            }
            throw new Error(`missing bundle entry: ${entryPath}`);
          },
        },
        request: {
          targetParentRef: itemRef(parent),
          sourceAttachmentRefs: [itemRef(attachment)],
        },
        runtime: {
          hostApi: {
            ...baseHostApi,
            synthesis: {
              ...baseHostApi.synthesis,
              workflowApply: {
                ...baseHostApi.synthesis.workflowApply,
                async applyLiteratureDigest(args: any) {
                  sidecarCalls.push(args);
                  return {
                    ok: true,
                    status: "sidecar_applied",
                    source_ref: "1:FLAT",
                  };
                },
              },
            },
          } as any,
        },
      })) as { notes: Zotero.Item[]; sidecar_apply?: { status?: string } };

      assert.lengthOf(applied.notes, 4);
      assert.equal(applied.sidecar_apply?.status, "sidecar_applied");
      assert.lengthOf(sidecarCalls, 1);
      assert.isUndefined(sidecarCalls[0].parentItem);
      assert.equal(sidecarCalls[0].libraryId, parent.libraryID);
      assert.equal(sidecarCalls[0].itemKey, parent.key);
      assert.equal(
        sidecarCalls[0].paperRef,
        `${parent.libraryID}:${parent.key}`,
      );
      assert.equal(sidecarCalls[0].itemType, "journalArticle");
      assert.equal(
        sidecarCalls[0].title,
        "Literature Analysis Flat Snapshot Parent",
      );
      assert.equal(sidecarCalls[0].year, "2021");
      assert.equal(sidecarCalls[0].doi, "10.1000/parent-doi");
      assert.equal(sidecarCalls[0].arxiv, "2101.00001");
      assert.equal(sidecarCalls[0].url, "https://example.test/parent");
      assert.equal(sidecarCalls[0].citekey, "parentCites2021");
      assert.isUndefined(sidecarCalls[0].source.workflow);
      assert.equal(sidecarCalls[0].source.workflowId, "literature-analysis");
    },
  );

  itNodeOnly(
    "persists a literature-analysis digest apply through the real sidecar",
    async function () {
      assert.isTrue(
        existsSync(SYNTHESIS_PRODUCTION_ROUTE_EXECUTABLE),
        "Rust sidecar must be built",
      );
      this.timeout(60000);
      const parent = await handlers.item.create({
        itemType: "journalArticle",
        fields: {
          title: "Literature Analysis Native Sidecar Parent",
          date: "2019",
          DOI: "10.1000/native-doi",
          url: "https://example.test/native",
          extra: "arXiv: 1901.00001\nCitation Key: nativeCites2019",
        },
      });
      const attachment = await createApplySourceAttachment(parent);
      const workflow = await getLiteratureDigestWorkflow();
      const baseHostApi = createWorkflowHostApi();
      const matchingMetadata = {
        schema: "literature_matching_metadata.v1",
        key_terms: ["native sidecar"],
        methods: [],
        problems: [],
        datasets: [],
        exclude_terms: [],
      };
      const harness = await startSynthesisProductionRouteHarness({
        id: "workflow-literature-analysis-native",
      });
      const catalogRoot = await mkTempRoot();
      const requests: SynthesisLiteratureDigestApplyRequest[] = [];
      const references = canonicalReferencesArtifact([
        {
          id: "ref-native-1",
          title: "Native Baseline Paper",
          year: "2021",
          author: ["Casey Author"],
        },
      ]);
      const citation = canonicalCitationArtifact([
        { id: "ref-native-1", function: "baseline" },
      ]);
      try {
        const copiedSkillsRoot = path.join(catalogRoot, "skills_builtin");
        const auxiliarySkillRoot = path.join(copiedSkillsRoot, "tag-regulator");
        await Promise.all([
          fs.cp(
            path.resolve("skills_builtin", "literature-analysis"),
            path.join(copiedSkillsRoot, "literature-analysis"),
            { recursive: true },
          ),
          fs.cp(
            path.resolve("skills_builtin", "tag-regulator"),
            auxiliarySkillRoot,
            { recursive: true },
          ),
        ]);
        const auxiliarySkillMd = path.join(auxiliarySkillRoot, "SKILL.md");
        await fs.appendFile(
          auxiliarySkillMd,
          "\n\nFresh catalog revision.\n",
          "utf8",
        );

        const scanCatalog = async () => {
          const registry = await scanPluginSkillRegistry({
            builtinRoot: copiedSkillsRoot,
            userRoot: path.join(catalogRoot, "skills"),
          });
          const catalog = await buildAcpSharedSkillCatalog({
            registry,
            catalogRootDir: path.join(catalogRoot, "catalog"),
          });
          const literatureEntry = catalog.entriesById["literature-analysis"];
          assert.isOk(
            literatureEntry,
            "shared catalog should contain literature-analysis",
          );
          const schema = JSON.parse(
            await fs.readFile(
              path.join(
                literatureEntry!.catalogSkillRoot,
                "assets/render_schemas/literature_matching_metadata.schema.json",
              ),
              "utf8",
            ),
          );
          return {
            catalog,
            validate: new Ajv({
              allErrors: true,
              strict: false,
              logger: false,
            }).compile(schema),
          };
        };

        const fresh = await scanCatalog();
        assert.isTrue(
          fresh.validate(matchingMetadata),
          JSON.stringify(fresh.validate.errors),
        );

        await fs.appendFile(
          auxiliarySkillMd,
          "Rebuilt catalog revision.\n",
          "utf8",
        );
        const rebuilt = await scanCatalog();
        assert.notEqual(rebuilt.catalog.catalogId, fresh.catalog.catalogId);
        assert.isTrue(
          rebuilt.validate(matchingMetadata),
          JSON.stringify(rebuilt.validate.errors),
        );

        const invalidMatchingMetadataCases = [
          {
            label: "missing required field",
            value: {
              schema: matchingMetadata.schema,
              methods: [],
              problems: [],
              datasets: [],
              exclude_terms: [],
            },
          },
          {
            label: "wrong field type",
            value: { ...matchingMetadata, key_terms: "native sidecar" },
          },
          {
            label: "oversized array",
            value: {
              ...matchingMetadata,
              key_terms: Array.from(
                { length: 13 },
                (_, index) => `term ${index}`,
              ),
            },
          },
          {
            label: "unknown field",
            value: { ...matchingMetadata, unexpected: "value" },
          },
          {
            label: "template context wrapper",
            value: { literature_matching_metadata: matchingMetadata },
          },
        ];
        for (const invalidCase of invalidMatchingMetadataCases) {
          assert.isFalse(
            rebuilt.validate(invalidCase.value),
            invalidCase.label,
          );
        }

        const applied = (await executeApplyResult({
          workflow,
          parent: itemRef(parent),
          bundleReader: {
            async readText(entryPath: string) {
              if (entryPath === "result/result.json") {
                return JSON.stringify({
                  status: "success",
                  data: {
                    digest_path: "artifacts/digest.md",
                    references_path: "artifacts/references.json",
                    citation_analysis_path: "artifacts/citation_analysis.json",
                    literature_matching_metadata_path:
                      "artifacts/literature_matching_metadata.json",
                  },
                });
              }
              if (entryPath === "artifacts/digest.md") {
                return "# Native Digest\n\nBody";
              }
              if (entryPath === "artifacts/references.json") {
                return JSON.stringify(references);
              }
              if (entryPath === "artifacts/citation_analysis.json") {
                return JSON.stringify(citation);
              }
              if (entryPath === "artifacts/literature_matching_metadata.json") {
                return JSON.stringify(matchingMetadata);
              }
              throw new Error(`missing bundle entry: ${entryPath}`);
            },
          },
          request: {
            targetParentRef: itemRef(parent),
            sourceAttachmentRefs: [itemRef(attachment)],
          },
          runtime: {
            hostApi: {
              ...baseHostApi,
              synthesis: createNativeSidecarSynthesis(
                harness.client,
                (request) => requests.push(request),
              ),
            } as any,
          },
        })) as {
          notes: Zotero.Item[];
          sidecar_apply?: {
            status?: string;
            error_code?: string;
            reference_count?: number;
          };
        };

        assert.isUndefined(applied.sidecar_apply?.error_code);
        assert.equal(applied.sidecar_apply?.status, "sidecar_applied");
        assert.equal(applied.sidecar_apply?.reference_count, 1);
        assert.lengthOf(applied.notes, 4);
        assert.lengthOf(requests, 1);
        assert.lengthOf(requests[0].references?.references ?? [], 1);
        assert.lengthOf(requests[0].citationAnalysis?.items ?? [], 1);
        assert.equal(
          requests[0].literatureMatchingMetadata?.schema,
          "synthesis.literature_matching_metadata.v1",
        );
        assert.notProperty(requests[0].citationAnalysis, "referencesBasis");
        assert.deepEqual(requests[0].literatureScore, literatureScoreArtifact);
        assert.include(
          captureSynthesisProductionRouteDurableState(harness.root).files,
          "state/synthesis.db",
        );
        harness.recordWorkflowProducer("literature-analysis");
        await harness.stopProcess();
        const reopened = await startSynthesisProductionRouteHarness({
          id: "workflow-literature-analysis-native-reopen",
          root: harness.root,
        });
        try {
          const receipt =
            await reopened.client.workflowApply.applyLiteratureDigestSidecar(
              requests[0],
            );
          assert.isTrue(receipt.idempotent);
          assert.equal(receipt.reference_count, 1);
        } finally {
          await reopened.stop();
        }
      } finally {
        await harness.stop();
        await fs.rm(catalogRoot, { recursive: true, force: true });
      }
    },
  );
});
