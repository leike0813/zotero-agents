import { assert } from "chai";
import { installNodeZoteroTransactionStub } from "../helpers/nodeZoteroTransactionStub";
import { runInNewContext } from "node:vm";
import { withMockCanonicalIngestIdentityDatabase } from "../helpers/canonicalIngestIdentityDatabase";
import { brokerMutationPrimitives } from "../../src/modules/zoteroHost/zoteroHostBrokerPrimitives";
import { nativeFixtureMutations } from "../helpers/nativeFixtureMutations";
import { installNodeNoteImageWorkerStub } from "../helpers/nodeNoteImageWorkerStub";
import {
  createWorkflowHostLiveReadAdapters,
  createWorkflowHostApi,
  resetWorkflowHostApiForTests,
} from "../../src/workflows/hostApi";
import {
  createWorkflowHostCapabilityBroker,
  createWorkflowPreparedStoredFiles,
  createCanonicalStoredAttachmentSource,
  lookupWorkflowStoredAttachmentMutation,
  type WorkflowStoredAttachmentPreparationRequest,
} from "../../src/workflows/workflowHostOwners";
import type {
  MutationRequestByOperation,
  ZoteroHostMutationCallerScope,
} from "../../src/workflows/types";
import {
  readRuntimeBytes,
  removeRuntimePath,
  runtimePathExists,
} from "../../src/modules/runtimePersistence";
import { joinPath } from "../../src/utils/path";
import { mkTempDir, writeUtf8 } from "../zotero/workflow-test-utils";
import {
  resolveWorkflowHostContractVersion,
  WORKFLOW_HOST_API_VERSION,
} from "../../src/workflows/workflowHostContract";
import {
  handleZoteroMcpRequestForTests,
  resetZoteroMcpServerForTests,
} from "../../src/modules/hostBridge/mcp/zoteroMcpServer";
import {
  resetZoteroLibraryPageQueryAdapterForTests,
  resetZoteroLibrarySourcePageQueryAdapterForTests,
  setZoteroLibraryPageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
  type ZoteroLibraryPageQueryAdapter,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import {
  createMockZoteroLibraryPageQueryAdapter,
  createMockZoteroLibrarySourcePageQueryAdapter,
} from "../helpers/zoteroLibraryPageQueryAdapter";
import {
  resetDefaultSynthesisClientForTests,
  setDefaultSynthesisClientCompositionFactoryForTests,
} from "../../src/modules/synthesisClient/defaultClient";
import {
  createNativeSynthesisClientComposition,
  type NativeSynthesisLibraryLexicalPort,
} from "../../src/modules/synthesisClient/nativeComposition";
import { createSynthesisClientFromPort } from "../../src/modules/synthesisClient/clientPortAdapter";
import { SynthesisClientError } from "../../packages/synthesis-contracts/src";
import {
  configureZoteroHostMutationRuntimeForTests,
  configureZoteroHostSnapshotRuntimeForTests,
  consumeTagAuditTraversalCompletionEvidence,
  createZoteroHostCapabilityBroker,
  getZoteroHostEvidenceSourceControl,
  getZoteroHostCanonicalMutationControl,
  verifyLibraryTraversalCompletionEvidence,
  resetZoteroHostSliceGateForTests,
  resetZoteroHostMutationRuntimeForTests,
  resetZoteroHostSnapshotRuntimeForTests,
  ZoteroHostCapabilityError,
} from "../../src/modules/zoteroHostCapabilityBroker";
import { executeHostBridgeCanonicalMutation } from "../../src/modules/hostBridge/server/hostBridgeMutationAdapter";
import { pinVerifiedMutationReceipt } from "../../src/modules/zoteroHostMutationAuthority";
import { MutationAuthorityExecutionError } from "../../src/modules/zoteroHostMutationAuthority";
import {
  createWorkflowLibraryItemSnapshotApi,
  withWorkflowLibraryItemSnapshot,
} from "../../src/workflows/hostApi";
import {
  assertStrictJsonValue,
  createFailClosedZoteroHostCapabilityBroker,
} from "../helpers/zoteroHostCapabilityBrokerHarness";
import {
  assertWorkflowHostStrictJsonValue,
  createWorkflowHostErrorData,
  type WorkflowHostErrorCode,
  type WorkflowHostErrorDetailsByCode,
} from "../../src/workflows/workflowHostErrorContract";
import { createSha256Accumulator, sha256Hex } from "../../src/utils/sha256";
import { renderPayloadBlock } from "../../src/modules/zoteroHost/notePayloadCodec";
import { createWorkflowPreparedImageScope } from "../../src/workflows/workflowNoteImagePreparation";
import { createWorkflowBibliographyOwner } from "../../src/workflows/bibliography";
import {
  createMemoryWorkflowClipboardAdapter,
  createWorkflowClipboardOwner,
} from "../../src/workflows/clipboard";
import type {
  CitationAnalysisArtifact,
  SourceReferenceArtifact,
} from "../../packages/synthesis-contracts/src/sourceReferenceArtifact";
import type { LiteratureScoreArtifact } from "../../packages/synthesis-contracts/src/literatureArtifacts";
import { hashSynthesisContractCanonicalJson } from "../../packages/synthesis-contracts/src/index";
import { lockSelection } from "../../src/modules/selectionContext";
import { loadWorkflowManifests } from "../../src/workflows/loader";
import { planWorkflowExecutionUnits } from "../../src/workflows/runtime";

const HOST_BRIDGE_CONTEXT_GET_CURRENT_VIEW = "context.get_current_view";

async function createParentItem(title: string) {
  const item = new Zotero.Item("journalArticle");
  (item as any).version = 1;
  (item as any).dateAdded = "2026-04-27T00:00:00.000Z";
  (item as any).dateModified = "2026-04-27T00:00:00.000Z";
  item.setField("title", title);
  item.setField("abstractNote", `${title} abstract`);
  item.setField("date", "2026-04-27");
  item.setField("publicationTitle", "Broker Journal");
  if (typeof (item as any).setCreators === "function") {
    (item as any).setCreators([
      {
        firstName: "Ada",
        lastName: "Lovelace",
        creatorType: "author",
      },
    ]);
  }
  await item.saveTx();
  return item;
}

function sourceReferences(title = "Canonical source"): SourceReferenceArtifact {
  return {
    schema: "source_reference_artifact.v1",
    references: [
      {
        sourceReferenceId: "ref-1",
        extraction: null,
        bibliography: { title, authors: [], year: null },
        matching: {},
      },
    ],
  };
}

function citationAnalysis(
  sourceReferenceId = "ref-1",
): CitationAnalysisArtifact {
  const emptyScope = {
    section_title: null,
    line_start: null,
    line_end: null,
  };
  const mention = {
    mention_id: "mention-1",
    marker: null,
    style: null,
    line_start: null,
    line_end: null,
    snippet: null,
    ref_number_hint: null,
    year_hint: null,
    surname_hint: null,
    citation_label_hint: null,
    citekey_hint: null,
  };
  return {
    schema: "citation_analysis_artifact.v1",
    meta: {
      language: "en",
      scope: emptyScope,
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
    items: [
      {
        sourceReferenceId,
        function: null,
        role_in_context: null,
        topic: null,
        usage: null,
        keywords: [],
        summary: null,
        key_reference_reason: null,
        confidence: null,
        mentions: [mention],
      },
    ],
    unresolved: [],
  };
}

function literatureScore(): Extract<
  LiteratureScoreArtifact,
  { schema: "literature_score.v1" }
> {
  return {
    schema: "literature_score.v1",
    rubric_id: "default-v1",
    paper_type: "empirical",
    paper_type_reason: "Measured evidence",
    overall_score: 80,
    confidence: 1,
    confidence_adjusted_score: 80,
    dimensions: [
      "methodological_rigor",
      "evidence_completeness",
      "reproducibility",
      "innovation_signals",
      "research_impact_potential",
      "writing_quality",
    ].map((dimension_key) => ({
      dimension_key,
      name: dimension_key,
      configured_weight: 1 / 6,
      effective_weight: 1 / 6,
      raw_score: 8,
      applicable_max_score: 10,
      score: 80,
      confidence: 1,
      summary: "Supported",
      criteria: [
        {
          criterion_key: dimension_key,
          name: "Evidence",
          status: "scored",
          score: 8,
          max_score: 10,
          reason: "Supported",
          evidence: [],
        },
      ],
    })),
  };
}

function literatureScoreV2(): Extract<
  LiteratureScoreArtifact,
  { schema: "literature_score.v2" }
> {
  const {
    schema: _schema,
    paper_type: _paperType,
    paper_type_reason: _reason,
    ...score
  } = literatureScore();
  return {
    ...score,
    schema: "literature_score.v2",
    literature_classification: {
      disciplines: ["information science", "engineering"],
      profile_id: "mixed_methods",
      confidence: "medium",
      reason:
        'Interprets <script>alert("x")</script> and <img src=x onerror="alert(1)"> sources.',
    },
  };
}

async function createCollection(name: string) {
  const collection = new Zotero.Collection();
  (collection as any).version = 1;
  collection.name = name;
  (collection as any).libraryID = Zotero.Libraries.userLibraryID;
  await collection.saveTx();
  return collection;
}

async function expectedCoverageDigestHex(
  tuples: Array<{
    ref: { libraryId: number; key: string };
    revision: string;
    tagDigest: string;
  }>,
) {
  const coverage = await createSha256Accumulator();
  assert.isOk(coverage);
  const sorted = [...tuples].sort(
    (left, right) =>
      left.ref.libraryId - right.ref.libraryId ||
      (left.ref.key < right.ref.key
        ? -1
        : left.ref.key > right.ref.key
          ? 1
          : 0),
  );
  for (const tuple of sorted) {
    coverage!.update(
      new TextEncoder().encode(
        `${JSON.stringify([tuple.ref, tuple.revision, tuple.tagDigest])}\n`,
      ),
    );
  }
  return coverage!.digestHex();
}

async function expectBrokerError(
  operation: Promise<unknown>,
  code?: ZoteroHostCapabilityError["code"],
) {
  try {
    await operation;
    assert.fail("expected Broker operation to fail");
  } catch (error) {
    assert.instanceOf(error, ZoteroHostCapabilityError);
    if (code)
      assert.strictEqual((error as ZoteroHostCapabilityError).code, code);
    return error as ZoteroHostCapabilityError;
  }
}

async function expectWorkflowHostError(
  operation: Promise<unknown>,
  code: string,
) {
  let captured: unknown;
  try {
    await operation;
  } catch (error) {
    captured = error;
  }
  assert.instanceOf(captured, Error);
  assert.strictEqual((captured as { code?: string }).code, code);
  return captured as Error & { code: string };
}

async function executePreparedStoredAttachment(
  broker: ReturnType<typeof createZoteroHostCapabilityBroker>,
  input:
    | Omit<MutationRequestByOperation["attachments.create"], "source">
    | Omit<MutationRequestByOperation["attachments.replaceFile"], "source">,
  source: WorkflowStoredAttachmentPreparationRequest,
  scope: ZoteroHostMutationCallerScope,
) {
  const existing = await lookupWorkflowStoredAttachmentMutation({
    input,
    source,
    scope,
  });
  if (existing.state !== "missing") return existing.result;
  const files = createWorkflowPreparedStoredFiles();
  const trusted = getZoteroHostCanonicalMutationControl(broker);
  try {
    const preparedFile = await files.prepareStoredAttachment(source);
    const canonicalSource = createCanonicalStoredAttachmentSource(
      source,
      preparedFile.snapshot,
    );
    const canonicalInput = { ...input, source: canonicalSource };
    const prepared = await trusted.prepare({
      input: canonicalInput,
      scope,
      resources: {
        deferredStoredAttachment: { prepare: async () => preparedFile },
        preparedFiles: files.preparedFiles,
      },
    });
    if (prepared.state === "settled") return prepared.result;
    return await trusted.execute({
      input: canonicalInput,
      scope,
      prepared: prepared.prepared,
    });
  } finally {
    await files.preparedFiles.dispose();
  }
}

async function withMockTranslate<T>(
  args: {
    items?: Array<Record<string, unknown>>;
    translators?: unknown[];
    onGetTranslators?: () => void;
    onTranslate?: () => void;
    translateError?: Error;
  },
  callback: () => Promise<T>,
): Promise<T> {
  class Search {
    setIdentifierInput: unknown;
    setSearchInput: unknown;

    setIdentifier(input: unknown) {
      this.setIdentifierInput = input;
    }

    setSearch(input: unknown) {
      this.setSearchInput = input;
    }

    async getTranslators() {
      args.onGetTranslators?.();
      return (
        args.translators ?? [
          {
            translatorID: "metadata-translator",
            label: "Metadata Translator",
          },
        ]
      );
    }

    setTranslator() {
      // no-op
    }

    async translate(options: unknown) {
      args.onTranslate?.();
      assert.deepEqual(options, {
        libraryID: false,
        saveAttachments: false,
      });
      if (args.translateError) throw args.translateError;
      return args.items || [];
    }
  }

  const previousTranslate = (Zotero as any).Translate;
  (Zotero as any).Translate = { Search };
  resetWorkflowHostApiForTests();
  try {
    return await callback();
  } finally {
    if (previousTranslate === undefined) {
      delete (Zotero as any).Translate;
    } else {
      (Zotero as any).Translate = previousTranslate;
    }
    resetWorkflowHostApiForTests();
  }
}

async function withMockExportTranslators<T>(
  args: {
    translators: Record<string, Record<string, unknown> | null>;
    outputs: Record<string, string | Error>;
  },
  callback: (calls: Array<Record<string, unknown>>) => Promise<T>,
): Promise<T> {
  const calls: Array<Record<string, unknown>> = [];
  class Export {
    items: unknown[] = [];
    translatorID = "";
    displayOptions: Record<string, unknown> = {};
    string = "";

    setItems(items: unknown[]) {
      this.items = items;
    }

    setTranslator(translatorID: string) {
      this.translatorID = translatorID;
    }

    setDisplayOptions(displayOptions: Record<string, unknown>) {
      this.displayOptions = displayOptions;
    }

    async translate() {
      calls.push({
        translatorID: this.translatorID,
        items: this.items,
        displayOptions: this.displayOptions,
      });
      const output = args.outputs[this.translatorID];
      if (output instanceof Error) throw output;
      this.string = output;
      return [];
    }
  }

  const previousTranslate = (Zotero as any).Translate;
  const previousTranslators = (Zotero as any).Translators;
  (Zotero as any).Translate = { ...(previousTranslate || {}), Export };
  (Zotero as any).Translators = {
    ...(previousTranslators || {}),
    async get(translatorID: string) {
      return args.translators[translatorID] || null;
    },
  };
  resetWorkflowHostApiForTests();
  try {
    return await callback(calls);
  } finally {
    (Zotero as any).Translate = previousTranslate;
    (Zotero as any).Translators = previousTranslators;
    resetWorkflowHostApiForTests();
  }
}

describe("zotero host broker capability api", function () {
  beforeEach(function () {
    setZoteroLibraryPageQueryAdapterForTests(
      createMockZoteroLibraryPageQueryAdapter(),
    );
    setZoteroLibrarySourcePageQueryAdapterForTests(
      createMockZoteroLibrarySourcePageQueryAdapter(),
    );
  });

  afterEach(async function () {
    resetZoteroHostSliceGateForTests();
    resetZoteroHostMutationRuntimeForTests();
    resetZoteroHostSnapshotRuntimeForTests();
    resetZoteroLibraryPageQueryAdapterForTests();
    resetZoteroLibrarySourcePageQueryAdapterForTests();
    resetWorkflowHostApiForTests();
    resetZoteroMcpServerForTests();
    setDefaultSynthesisClientCompositionFactoryForTests(null);
    await resetDefaultSynthesisClientForTests();
  });

  it("validates lexical item search and completes explicitly empty scopes", async function () {
    const broker = createZoteroHostCapabilityBroker();
    for (const request of [
      {},
      { query: "   " },
      { query: "evidence", limit: 101 },
      { query: "evidence", maxResults: 501 },
      { query: "evidence", limit: 26, maxResults: 25 },
      { query: "evidence", libraryIds: [] },
      { query: "evidence", itemRefs: [{ key: "INCOMPLETE" }] },
    ]) {
      await expectBrokerError(
        broker.library.searchItems(request as never),
        "invalid_request",
      );
    }
    for (const scope of [{ itemRefs: [] }, { sourceKinds: [] }]) {
      const result = await broker.library.searchItems({
        query: "evidence",
        libraryIds: [Zotero.Libraries.userLibraryID],
        ...scope,
      });
      assert.deepInclude(result, {
        results: [],
        status: "completed",
        method: "lexical",
        issues: [],
        total: 0,
        nextCursor: null,
        hasMore: false,
      });
      assert.strictEqual(result.coverage.kind, "library");
    }
  });

  for (const mode of ["lexical", "hybrid", "fallback"] as const) {
    it(`keeps ${mode} Library search ordering and captured scope across pages, rejecting stale and expired bases`, async function () {
      const method = mode === "hybrid" ? "hybrid" : "lexical";
      const first = await createParentItem("Lexical first");
      const second = await createParentItem("Lexical second");
      const refs = [first, second].map((item) => ({
        libraryId: item.libraryID,
        key: item.key,
      }));
      let now = 1000;
      let executionCount = 0;
      let publication = "retrieval:published:1";
      let afterExecution: (() => void) | undefined;
      let selectedLibraries = [first.libraryID];
      const view = {
        ZoteroPane: {
          getSelectedLibraryIDs: () => selectedLibraries,
          getSelectedItems: () => [],
        },
      } as unknown as _ZoteroTypes.MainWindow;
      const lexicalPort: NativeSynthesisLibraryLexicalPort = {
        async execute(request) {
          executionCount++;
          const catalog = await getZoteroHostEvidenceSourceControl(
            broker,
          ).listSources({
            scope: {
              libraryIds: request.libraryIds!,
              itemRefs: request.itemRefs,
            },
            sourceKinds: ["metadata"],
          });
          afterExecution?.();
          return {
            scope: catalog.scope,
            descriptors: catalog.descriptors,
            catalogIssues: catalog.issues,
            catalogLimited: false,
            result: {
              results: [...refs].reverse().map((itemRef) => {
                const descriptor = catalog.descriptors.find(
                  (source) =>
                    source.itemRef.key === itemRef.key &&
                    source.source.kind === "metadata" &&
                    source.source.field === "title",
                )!;
                return {
                  itemRef,
                  matches: [
                    {
                      source: descriptor.source,
                      sourceVersion: descriptor.sourceVersion,
                      location: {
                        unit: "field" as const,
                        field: "title",
                        range: { start: 0, end: 7 },
                      },
                      matchedTerms: ["lexical"],
                      phraseMatch: true,
                    },
                  ],
                };
              }),
              status: "completed",
              method,
              coverage: {
                kind: "library",
                sources: {
                  metadata: {
                    status: "complete",
                    sourcesScanned: catalog.descriptors.length,
                  },
                  fulltext: { status: "not_requested", sourcesScanned: 0 },
                  analysis: { status: "not_requested", sourcesScanned: 0 },
                },
              },
              issues: [],
              nextCursor: null,
              hasMore: false,
              total: 2,
            },
          };
        },
      };
      const broker = createZoteroHostCapabilityBroker(() => view, {
        now: () => now,
        lexicalPort,
        ...(mode !== "lexical"
          ? {
              retrievalPort: {
                async execute(
                  request: Parameters<
                    NativeSynthesisLibraryLexicalPort["execute"]
                  >[0],
                ) {
                  if (mode === "fallback")
                    throw new SynthesisClientError(
                      "unavailable",
                      "Embedding is unavailable",
                      { sidecarReason: "transport_unavailable" },
                    );
                  return {
                    ...(await lexicalPort.execute(request)),
                    publication,
                  };
                },
                async getPublication() {
                  return publication;
                },
              },
            }
          : {}),
      });
      const request = {
        query: "lexical",
        sourceKinds: ["metadata" as const],
        limit: 1,
      };
      const page = await broker.library.searchItems(request);
      assert.strictEqual(page.results[0].item.ref.key, second.key);
      assert.strictEqual(page.total, 2);
      assert.strictEqual(page.method, method);
      if (mode === "fallback") {
        assert.deepEqual(page.coverage.vector, {
          status: "unavailable",
          reason: "transport_unavailable",
        });
        assert.isTrue(
          page.issues.some((issue) => issue.code === "vector_unavailable"),
        );
      }
      assert.isTrue(page.hasMore);
      assert.notProperty(page.results[0], "score");
      assert.deepEqual(page.results[0].matches[0].matchedTerms, ["lexical"]);
      page.results[0].item.title = "Caller modified returned DTO";
      page.results[0].matches[0].matchedTerms.push("caller mutation");
      selectedLibraries = [first.libraryID, first.libraryID + 1];
      const rest = await broker.library.searchItems({
        ...request,
        cursor: page.nextCursor!,
      });
      assert.strictEqual(rest.results[0].item.ref.key, first.key);
      assert.isFalse(rest.hasMore);
      assert.strictEqual(executionCount, 1);
      assert.strictEqual(rest.method, method);
      const replay = await broker.library.searchItems({
        ...request,
        cursor: page.nextCursor!,
      });
      assert.strictEqual(replay.results[0].item.title, "Lexical first");
      const largerPage = await broker.library.searchItems({
        ...request,
        limit: 5,
        cursor: page.nextCursor!,
      });
      assert.strictEqual(largerPage.results[0].item.ref.key, first.key);
      assert.isFalse(largerPage.hasMore);
      if (method === "hybrid") {
        publication = "retrieval:published:2";
        await expectBrokerError(
          broker.library.searchItems({ ...request, cursor: page.nextCursor! }),
          "conflict",
        );
        assert.strictEqual(executionCount, 1);
        publication = "retrieval:published:1";
      }
      selectedLibraries = [first.libraryID];
      await expectBrokerError(
        broker.library.searchItems({
          ...request,
          query: "changed",
          cursor: page.nextCursor!,
        }),
        "conflict",
      );
      const created = await createParentItem(
        "New source after captured search",
      );
      await expectBrokerError(
        broker.library.searchItems({ ...request, cursor: page.nextCursor! }),
        "conflict",
      );
      await created.eraseTx();
      first.setField(
        "abstractNote",
        "Changed source that is absent from matches",
      );
      await first.saveTx();
      await expectBrokerError(
        broker.library.searchItems({ ...request, cursor: page.nextCursor! }),
        "conflict",
      );
      const fresh = await broker.library.searchItems(request);
      now += 60_001;
      await expectBrokerError(
        broker.library.searchItems({ ...request, cursor: fresh.nextCursor! }),
        "conflict",
      );
      assert.strictEqual(executionCount, 2);
      if (method === "hybrid") {
        let projecting = false;
        let expired = false;
        const getField = first.getField;
        const readClock = Date.now;
        afterExecution = () => {
          projecting = true;
        };
        first.getField = function (...args) {
          if (projecting) expired = true;
          return getField.apply(this, args);
        };
        Date.now = () => readClock() + (expired ? 301_000 : 0);
        try {
          const limited = await broker.library.searchItems({
            ...request,
            limit: 2,
          });
          assert.deepEqual(
            limited.results.map((hit) => hit.item.ref.key),
            [second.key],
          );
          assert.equal(limited.status, "limited");
          assert.isNull(limited.total);
          assert.equal(
            limited.coverage.vector?.reason,
            "source_verification_timeout",
          );
        } finally {
          Date.now = readClock;
          first.getField = getField;
        }
      }
    });
  }

  it("captures one current Library and intersects refs, collection, tag and type without widening", async function () {
    const selected = await createParentItem("Scoped evidence");
    const excluded = await createParentItem("Excluded evidence");
    const collection = await createCollection("Lexical scope");
    selected.addToCollection(collection.id);
    selected.addTag("selected");
    await selected.saveTx();
    let currentIds = [selected.libraryID];
    const capturedWindow = {
      ZoteroPane: {
        getSelectedLibraryIDs: () => currentIds,
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;
    let executions = 0;
    const broker = createZoteroHostCapabilityBroker(() => capturedWindow, {
      lexicalPort: {
        async execute(request) {
          executions++;
          assert.deepEqual(request.libraryIds, [selected.libraryID]);
          assert.lengthOf(request.itemRefs!, 2);
          const catalog = await getZoteroHostEvidenceSourceControl(
            broker,
          ).listSources({
            scope: {
              libraryIds: request.libraryIds!,
              itemRefs: request.itemRefs,
              collectionRef: request.collectionRef,
              tag: request.tag,
              itemType: request.itemType,
            },
            sourceKinds: request.sourceKinds,
          });
          assert.isNotEmpty(catalog.descriptors);
          assert.isTrue(
            catalog.descriptors.every(
              (descriptor) => descriptor.itemRef.key === selected.key,
            ),
          );
          return {
            scope: catalog.scope,
            descriptors: catalog.descriptors,
            catalogIssues: catalog.issues,
            catalogLimited: false,
            result: {
              results: [],
              status: "limited",
              method: "lexical",
              coverage: {
                kind: "library",
                sources: {
                  metadata: {
                    status: "complete",
                    sourcesScanned: catalog.descriptors.length,
                  },
                  fulltext: { status: "limited", sourcesScanned: 0 },
                  analysis: { status: "not_requested", sourcesScanned: 0 },
                },
              },
              issues: [
                {
                  code: "source_read_failed",
                  sourceKind: "fulltext",
                  affectedCount: 1,
                },
              ],
              nextCursor: null,
              hasMore: false,
              total: null,
            },
          };
        },
      },
    });
    const ref = { libraryId: selected.libraryID, key: selected.key };
    const request = {
      query: "evidence",
      itemRefs: [
        ref,
        ref,
        { libraryId: excluded.libraryID, key: excluded.key },
      ],
      collectionRef: { libraryId: collection.libraryID, key: collection.key },
      tag: "selected",
      itemType: "journalArticle",
      sourceKinds: ["metadata" as const, "fulltext" as const],
    };
    const result = await broker.library.searchItems(request);
    assert.strictEqual(result.status, "limited");
    assert.strictEqual(result.total, null);
    assert.deepEqual(result.issues, [
      { code: "source_read_failed", sourceKind: "fulltext", affectedCount: 1 },
    ]);
    currentIds = [selected.libraryID + 1];
    assert.strictEqual(
      (await broker.library.searchItems(request)).status,
      "limited",
    );
    currentIds = [selected.libraryID, selected.libraryID + 1];
    assert.strictEqual(
      (await broker.library.searchItems(request)).status,
      "limited",
    );
    const { collectionRef: _collectionRef, ...withoutCollection } = request;
    await expectBrokerError(
      broker.library.searchItems(withoutCollection),
      "invalid_request",
    );
    await expectBrokerError(
      getZoteroHostEvidenceSourceControl(broker).listSources({ scope: {} }),
      "invalid_request",
    );
    currentIds = [selected.libraryID];
    const empty = await broker.library.searchItems({
      ...request,
      tag: "no-intersection",
    });
    assert.deepInclude(empty, { results: [], total: 0, status: "completed" });
    assert.strictEqual(executions, 3);
    const unavailable =
      await createZoteroHostCapabilityBroker().library.searchItems({
        query: "evidence",
        libraryIds: [selected.libraryID],
      });
    assert.strictEqual(unavailable.status, "unavailable");
    assert.strictEqual(unavailable.total, null);
    const foreign = await broker.library.searchItems({
      ...request,
      libraryIds: [selected.libraryID],
      itemRefs: [{ libraryId: selected.libraryID + 1, key: selected.key }],
    });
    assert.deepInclude(foreign, { results: [], total: 0, status: "completed" });
    const foreignCollection = await expectBrokerError(
      broker.library.searchItems({
        ...request,
        libraryIds: [selected.libraryID],
        collectionRef: {
          libraryId: selected.libraryID + 1,
          key: collection.key,
        },
      }),
      "invalid_request",
    );
    assert.equal(foreignCollection.details?.field, "scope.collectionRef");
    const sources = getZoteroHostEvidenceSourceControl(broker);
    const explicitScope = {
      libraryIds: [selected.libraryID],
      collectionRef: request.collectionRef,
    };
    const evidenceMismatch = await expectBrokerError(
      sources.listSources({
        scope: {
          ...explicitScope,
          collectionRef: {
            libraryId: selected.libraryID + 1,
            key: collection.key,
          },
        },
      }),
      "invalid_request",
    );
    assert.equal(evidenceMismatch.details?.field, "scope.collectionRef");
    for (const action of [
      () => broker.library.searchItems({ ...request, libraryIds: [] }),
      () =>
        sources.listSources({ scope: { ...explicitScope, libraryIds: [] } }),
    ]) {
      await expectBrokerError(action(), "invalid_request");
    }
    const missingCollection = {
      libraryId: selected.libraryID,
      key: "ZZZZ9999",
    };
    for (const action of [
      () =>
        broker.library.searchItems({
          ...request,
          collectionRef: missingCollection,
        }),
      () =>
        sources.listSources({ scope: { collectionRef: missingCollection } }),
    ]) {
      await expectBrokerError(action(), "not_found");
    }
  });

  it("keeps unchanged metadata content reusable after unrelated item edits", async function () {
    const item = await createParentItem("Stable retrieval title");
    const broker = createZoteroHostCapabilityBroker();
    const sources = getZoteroHostEvidenceSourceControl(broker);
    const scope = {
      libraryIds: [item.libraryID],
      itemRefs: [{ libraryId: item.libraryID, key: item.key }],
    };
    const before = await sources.listSources({
      scope,
      sourceKinds: ["metadata"],
    });
    const title = before.descriptors.find(
      (descriptor) =>
        descriptor.source.kind === "metadata" &&
        descriptor.source.field === "title",
    )!;
    assert.exists(title);
    item.addTag("unrelated-filter");
    item.setField("abstractNote", "Changed abstract only");
    await item.saveTx();
    const after = await sources.listSources({
      scope,
      sourceKinds: ["metadata"],
    });
    const current = after.descriptors.find(
      (descriptor) =>
        descriptor.source.kind === "metadata" &&
        descriptor.source.field === "title",
    )!;
    assert.equal(current.sourceVersion, title.sourceVersion);
    assert.equal(
      (await sources.readSource({ scope, descriptor: title })).outcome,
      "available",
    );
  });

  it("keys cursor revalidation off the original limited basis and never reads past the frozen prefix", async function () {
    const makeTitledItem = async (title: string) => {
      const item = new Zotero.Item("journalArticle");
      (item as any).version = 1;
      (item as any).dateAdded = "2026-04-27T00:00:00.000Z";
      (item as any).dateModified = "2026-04-27T00:00:00.000Z";
      item.setField("title", title);
      await item.saveTx();
      return item;
    };
    const items = [
      await makeTitledItem("prefix alpha"),
      await makeTitledItem("prefix beta"),
      await makeTitledItem("prefix gamma"),
    ];
    const byKey = new Map(items.map((item) => [item.key, item]));
    const itemRefs = items.map((item) => ({
      libraryId: item.libraryID,
      key: item.key,
    }));
    const view = {
      ZoteroPane: {
        getSelectedLibraryIDs: () => [items[0].libraryID],
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;
    const broker = createZoteroHostCapabilityBroker(() => view, {
      lexicalPort: {
        async execute(request) {
          const catalog = await getZoteroHostEvidenceSourceControl(
            broker,
          ).listSources({
            scope: {
              libraryIds: request.libraryIds!,
              itemRefs: request.itemRefs,
            },
            sourceKinds: ["metadata"],
          });
          // Truncated native basis: only the first two sources were captured.
          const frozen = catalog.descriptors.slice(0, 2);
          const hit = (descriptor: (typeof frozen)[number]) => ({
            itemRef: descriptor.itemRef,
            matches: [
              {
                source: descriptor.source,
                sourceVersion: descriptor.sourceVersion,
                location: {
                  unit: "field" as const,
                  field: "title",
                  range: { start: 0, end: 6 },
                },
                matchedTerms: ["prefix"],
                phraseMatch: true,
              },
            ],
          });
          return {
            scope: catalog.scope,
            descriptors: frozen,
            catalogIssues: [
              {
                code: "scan_budget_exhausted",
                sourceKind: null,
                affectedCount: 1,
              },
            ],
            catalogLimited: true,
            result: {
              results: frozen.map(hit),
              status: "limited",
              method: "lexical",
              coverage: {
                kind: "library",
                sources: {
                  metadata: {
                    status: "limited",
                    sourcesScanned: frozen.length,
                  },
                  fulltext: { status: "not_requested", sourcesScanned: 0 },
                  analysis: { status: "not_requested", sourcesScanned: 0 },
                },
              },
              issues: [
                {
                  code: "scan_budget_exhausted",
                  sourceKind: null,
                  affectedCount: 1,
                },
              ],
              nextCursor: null,
              hasMore: false,
              total: null,
            },
          };
        },
      },
    });
    const request = {
      query: "prefix",
      libraryIds: [items[0].libraryID],
      itemRefs,
      sourceKinds: ["metadata" as const],
      limit: 1,
    };
    const page = await broker.library.searchItems(request);
    assert.strictEqual(page.status, "limited");
    assert.isNull(page.total);
    assert.isTrue(page.hasMore);
    // listEvidenceSources orders itemRefs by key, so the two-descriptor prefix covers
    // the two lowest keys; the highest-key item is the untouched tail.
    const sortedRefs = [...itemRefs].sort((a, b) => a.key.localeCompare(b.key));
    const untouchedRef = sortedRefs[2]!;
    const tailItem = byKey.get(untouchedRef.key)!;
    let tailReads = 0;
    const originalGetField = tailItem.getField.bind(tailItem);
    tailItem.getField = ((field: string, ...rest: unknown[]) => {
      tailReads += 1;
      return (originalGetField as (...args: unknown[]) => unknown)(
        field,
        ...rest,
      );
    }) as typeof tailItem.getField;
    const rest = await broker.library.searchItems({
      ...request,
      cursor: page.nextCursor!,
    });
    assert.strictEqual(rest.results.length, 1);
    assert.isFalse(rest.hasMore);
    assert.strictEqual(
      tailReads,
      0,
      "continuation must not read sources past the frozen prefix",
    );
  });

  it("rejects a stale second match range against the cached fulltext source without re-reading it", async function () {
    const parent = await createParentItem("Cached fulltext single read");
    const dir = await mkTempDir("zotero-search-fulltext");
    const mdPath = joinPath(dir, "evidence.md");
    await writeUtf8(mdPath, "alpha bravo charlie delta");
    const attachment = new Zotero.Item("attachment");
    (attachment as any).parentItemID = parent.id;
    attachment.setField("title", "evidence.md");
    attachment.setField("contentType", "text/markdown");
    attachment.setFilePath(mdPath);
    (attachment as any).attachmentLinkMode = 0;
    (attachment as any).getAttachmentLinkMode = () => 0;
    await attachment.saveTx();
    const view = {
      ZoteroPane: {
        getSelectedLibraryIDs: () => [parent.libraryID],
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;
    let includeStaleMatch = false;
    const broker = createZoteroHostCapabilityBroker(() => view, {
      lexicalPort: {
        async execute(request) {
          const catalog = await getZoteroHostEvidenceSourceControl(
            broker,
          ).listSources({
            scope: {
              libraryIds: request.libraryIds!,
              itemRefs: request.itemRefs,
            },
            sourceKinds: ["fulltext"],
          });
          const descriptor = catalog.descriptors.find(
            (source) => source.source.kind === "fulltext",
          )!;
          const match = (range: { start: number; end: number }) => ({
            source: descriptor.source,
            sourceVersion: descriptor.sourceVersion,
            location: {
              unit: "paragraph" as const,
              field: null,
              range,
            },
            matchedTerms: ["alpha"],
            phraseMatch: true,
          });
          return {
            scope: catalog.scope,
            descriptors: [descriptor],
            catalogIssues: catalog.issues,
            catalogLimited: false,
            result: {
              results: [
                {
                  itemRef: {
                    libraryId: parent.libraryID,
                    key: parent.key,
                  },
                  matches: [
                    match({ start: 0, end: 5 }),
                    ...(includeStaleMatch
                      ? [match({ start: 0, end: 100000 })]
                      : []),
                  ],
                },
              ],
              status: "completed",
              method: "lexical",
              coverage: {
                kind: "library",
                sources: {
                  metadata: { status: "not_requested", sourcesScanned: 0 },
                  fulltext: {
                    status: "complete",
                    sourcesScanned: catalog.descriptors.length,
                  },
                  analysis: { status: "not_requested", sourcesScanned: 0 },
                },
              },
              issues: [],
              nextCursor: null,
              hasMore: false,
              total: 1,
            },
          };
        },
      },
    });
    let reads = 0;
    const runtime = globalThis as {
      IOUtils?: { read?: (path: string) => Promise<Uint8Array> };
    };
    const previousIOUtils = runtime.IOUtils;
    const nodeFs = await import("fs/promises");
    runtime.IOUtils = {
      read: async (path: string) => {
        reads += 1;
        return new Uint8Array(await nodeFs.readFile(path));
      },
    };
    try {
      const request = {
        query: "alpha",
        libraryIds: [parent.libraryID],
        itemRefs: [{ libraryId: parent.libraryID, key: parent.key }],
        sourceKinds: ["fulltext" as const],
      };
      const single = await broker.library.searchItems(request);
      assert.strictEqual(single.results[0].matches.length, 1);
      const singleCallReads = reads;
      assert.isAbove(singleCallReads, 0);
      reads = 0;
      includeStaleMatch = true;
      await expectBrokerError(broker.library.searchItems(request), "conflict");
      assert.strictEqual(
        reads,
        singleCallReads,
        "stale second match must not trigger a fresh source read",
      );
    } finally {
      if (previousIOUtils === undefined) delete runtime.IOUtils;
      else runtime.IOUtils = previousIOUtils;
    }
  });

  it("verifies large semantic fulltext hits by indexed range across continuation", async function () {
    const parents = [
      await createParentItem("Large semantic first"),
      await createParentItem("Large semantic second"),
    ];
    const ranges: Array<{ start: number; end: number }> = [];
    for (const [index, parent] of parents.entries()) {
      const dir = await mkTempDir(`zotero-search-large-semantic-${index}`);
      const mdPath = joinPath(dir, "evidence.md");
      const content = `${"x".repeat(40_000)} indexed hit ${index}`;
      await writeUtf8(mdPath, content);
      const attachment = new Zotero.Item("attachment");
      (attachment as any).parentItemID = parent.id;
      attachment.setField("title", "evidence.md");
      attachment.setField("contentType", "text/markdown");
      attachment.setFilePath(mdPath);
      (attachment as any).attachmentLinkMode = 0;
      (attachment as any).getAttachmentLinkMode = () => 0;
      await attachment.saveTx();
      const start = content.indexOf("indexed hit");
      ranges.push({ start, end: start + "indexed hit".length });
    }
    const view = {
      ZoteroPane: {
        getSelectedLibraryIDs: () => [parents[0]!.libraryID],
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;
    const scanModes: unknown[] = [];
    const broker = createZoteroHostCapabilityBroker(() => view, {
      lexicalPort: {
        async execute() {
          throw new Error("unused");
        },
      },
      retrievalPort: {
        async getPublication() {
          return "large-fulltext-publication";
        },
        async execute(request) {
          const sources = getZoteroHostEvidenceSourceControl(broker);
          const catalog = await sources.listSources({
            scope: {
              libraryIds: request.libraryIds!,
              itemRefs: request.itemRefs,
            },
            sourceKinds: ["fulltext"],
          });
          const frozenPrefix = catalog.descriptors.filter(
            (descriptor) => descriptor.itemRef.key === parents[0]!.key,
          );
          const matches = await Promise.all(
            parents.map(async (parent, index) => {
              const descriptorPage = await sources.listSources({
                scope: {
                  libraryIds: request.libraryIds!,
                  itemRefs: [{ libraryId: parent.libraryID, key: parent.key }],
                },
                sourceKinds: ["fulltext"],
                scanMode: "retrieval",
              });
              scanModes.push("retrieval");
              const descriptor = descriptorPage.descriptors[0]!;
              return {
                itemRef: { libraryId: parent.libraryID, key: parent.key },
                matches: [
                  {
                    source: descriptor.source,
                    sourceVersion: descriptor.sourceVersion,
                    location: {
                      unit: "paragraph" as const,
                      field: null,
                      range: ranges[index]!,
                    },
                    matchedTerms: ["indexed", "hit"],
                    phraseMatch: true,
                  },
                ],
              };
            }),
          );
          return {
            scope: catalog.scope,
            descriptors: frozenPrefix,
            catalogIssues: catalog.issues,
            catalogLimited: true,
            publication: "large-fulltext-publication",
            result: {
              results: matches,
              status: "completed",
              method: "hybrid",
              coverage: {
                kind: "library",
                sources: {
                  metadata: { status: "not_requested", sourcesScanned: 0 },
                  fulltext: { status: "complete", sourcesScanned: 2 },
                  analysis: { status: "not_requested", sourcesScanned: 0 },
                },
              },
              issues: [],
              nextCursor: null,
              hasMore: false,
              total: 2,
            },
          };
        },
      },
    });
    const request = {
      query: "indexed hit",
      libraryIds: [parents[0]!.libraryID],
      itemRefs: parents.map((parent) => ({
        libraryId: parent.libraryID,
        key: parent.key,
      })),
      sourceKinds: ["fulltext" as const],
      limit: 1,
    };
    const first = await broker.library.searchItems(request);
    assert.strictEqual(first.results[0]!.item.ref.key, parents[0]!.key);
    assert.isTrue(first.hasMore);
    const next = await broker.library.searchItems({
      ...request,
      cursor: first.nextCursor!,
    });
    assert.strictEqual(next.results[0]!.item.ref.key, parents[1]!.key);
    assert.isFalse(next.hasMore);
    assert.isAtLeast(scanModes.length, 2);
  });

  it("keeps translator network waits outside Host admission and suppresses canceled results", async function () {
    await createParentItem("Concurrent translation read");
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const network = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previousTranslate = (Zotero as any).Translate;
    (Zotero as any).Translate = {
      Search: class {
        setIdentifier() {}
        async getTranslators() {
          return [{ translatorID: "pending", label: "Pending" }];
        }
        setTranslator() {}
        async translate() {
          entered();
          await network;
          return [];
        }
      },
    };
    const controller = new AbortController();
    const lookup =
      createZoteroHostCapabilityBroker().metadata.translateIdentifier(
        { type: "DOI", value: "10.1000/pending" },
        { signal: controller.signal },
      );
    try {
      await waiting;
      const page = await createZoteroHostCapabilityBroker().library.listItems({
        limit: 1,
      });
      assert.strictEqual(page.returned, 1);
      controller.abort();
      release();
      await expectBrokerError(lookup, "canceled");
    } finally {
      release();
      (Zotero as any).Translate = previousTranslate;
    }
  });

  it("closes metadata identifier input before invoking a translator", async function () {
    let calls = 0;
    await withMockTranslate({ onGetTranslators: () => calls++ }, async () => {
      const translate =
        createZoteroHostCapabilityBroker().metadata.translateIdentifier;
      const invalidInputs = [
        { type: "DOI", normalized: "10.1000/legacy" },
        { type: "HANDLE", value: "10.1000/open-type" },
        { type: "DOI", value: "10.1000/knob", limit: 1 },
        { type: "DOI", value: `10.1000/${"x".repeat(2_049)}` },
        { type: "ISBN", value: "978-0-306-40615-8" },
      ];
      for (const input of invalidInputs) {
        await expectBrokerError(translate(input as never), "invalid_request");
      }
    });
    assert.strictEqual(calls, 0);
  });

  it("returns the closed metadata outcomes from exact matches with uniform evidence", async function () {
    const translate =
      createZoteroHostCapabilityBroker().metadata.translateIdentifier;
    const run = (items: Array<Record<string, unknown>>) =>
      withMockTranslate({ items }, () =>
        translate({ type: "DOI", value: "https://doi.org/10.1000/target" }),
      );

    const matched = await run([
      { itemType: "journalArticle", DOI: "10.1000/other", title: "Other" },
      { itemType: "journalArticle", DOI: "10.1000/TARGET", title: "Match" },
    ]);
    assert.strictEqual(matched.outcome, "matched");
    if (matched.outcome !== "matched") assert.fail("expected matched outcome");
    assert.strictEqual(matched.item.fields.title, "Match");
    assert.deepEqual(matched.evidence, {
      normalizedIdentifier: "10.1000/target",
      candidateCount: 2,
      matchingCandidateCount: 1,
      translators: [
        { id: "metadata-translator", label: "Metadata Translator" },
      ],
    });

    const ambiguous = await run([
      { itemType: "journalArticle", DOI: "10.1000/target", title: "First" },
      { itemType: "book", DOI: "10.1000/target", title: "Second" },
    ]);
    assert.strictEqual(ambiguous.outcome, "ambiguous");
    if (ambiguous.outcome !== "ambiguous")
      assert.fail("expected ambiguous outcome");
    assert.deepEqual(
      ambiguous.candidates.map((candidate) => candidate.fields.title),
      ["First", "Second"],
    );
    assert.strictEqual(ambiguous.evidence.matchingCandidateCount, 2);

    const mismatch = await run([
      { itemType: "journalArticle", DOI: "10.1000/other" },
    ]);
    assert.deepInclude(mismatch, {
      outcome: "not_found",
      reason: "identifier_mismatch",
    });
    const noCandidate = await run([]);
    assert.deepInclude(noCandidate, {
      outcome: "not_found",
      reason: "no_candidate",
    });
    const noTranslator = await withMockTranslate({ translators: [] }, () =>
      translate({ type: "DOI", value: "10.1000/target" }),
    );
    assert.deepInclude(noTranslator, {
      outcome: "not_found",
      reason: "no_translator",
    });
    for (const result of [
      matched,
      ambiguous,
      mismatch,
      noCandidate,
      noTranslator,
    ]) {
      assert.hasAllKeys(result.evidence, [
        "normalizedIdentifier",
        "candidateCount",
        "matchingCandidateCount",
        "translators",
      ]);
    }
  });

  it("fails metadata lookup instead of truncating hard-budget overflow", async function () {
    const translate =
      createZoteroHostCapabilityBroker().metadata.translateIdentifier;
    const translatorOverflow = await withMockTranslate(
      {
        translators: Array.from({ length: 33 }, (_, index) => ({
          translatorID: `translator-${index}`,
          label: `Translator ${index}`,
        })),
      },
      () =>
        expectBrokerError(
          translate({ type: "DOI", value: "10.1000/target" }),
          "resource_limited",
        ),
    );
    assert.deepEqual(translatorOverflow.details, {
      resource: "translators",
      limit: 32,
      observed: 33,
    });

    const candidateOverflow = await withMockTranslate(
      {
        items: Array.from({ length: 65 }, (_, index) => ({
          itemType: "journalArticle",
          DOI: `10.1000/${index}`,
        })),
      },
      () =>
        expectBrokerError(
          translate({ type: "DOI", value: "10.1000/target" }),
          "resource_limited",
        ),
    );
    assert.deepEqual(candidateOverflow.details, {
      resource: "candidates",
      limit: 64,
      observed: 65,
    });

    const creatorOverflow = await withMockTranslate(
      {
        items: [
          {
            itemType: "journalArticle",
            DOI: "10.1000/target",
            creators: Array.from({ length: 101 }, (_, index) => ({
              creatorType: "author",
              name: `Creator ${index}`,
            })),
          },
        ],
      },
      () =>
        expectBrokerError(
          translate({ type: "DOI", value: "10.1000/target" }),
          "resource_limited",
        ),
    );
    assert.deepEqual(creatorOverflow.details, {
      resource: "entries",
      limit: 100,
      observed: 101,
    });

    for (const translator of [
      { translatorID: "x".repeat(129), label: "Translator" },
      { translatorID: "translator", label: "x".repeat(257) },
    ]) {
      const error = await withMockTranslate({ translators: [translator] }, () =>
        expectBrokerError(
          translate({ type: "DOI", value: "10.1000/target" }),
          "resource_limited",
        ),
      );
      assert.hasAllKeys(error.details, ["resource", "limit", "observed"]);
    }

    const largeFields = Object.fromEntries(
      [
        "title",
        "abstractNote",
        "date",
        "publicationTitle",
        "journalAbbreviation",
        "url",
        "pages",
        "volume",
        "issue",
        "publisher",
        "place",
        "ISBN",
        "ISSN",
        "language",
        "shortTitle",
        "archiveID",
        "PMID",
        "extra",
      ].map((field) => [field, "x".repeat(4_000)]),
    );
    const responseOverflow = await withMockTranslate(
      {
        items: Array.from({ length: 64 }, () => ({
          itemType: "journalArticle",
          ...largeFields,
          DOI: "10.1000/target",
        })),
      },
      () =>
        expectBrokerError(
          translate({ type: "DOI", value: "10.1000/target" }),
          "resource_limited",
        ),
    );
    assert.strictEqual(responseOverflow.details.resource, "response_bytes");
    assert.strictEqual(responseOverflow.details.limit, 4 * 1024 * 1024);
    assert.isAbove(Number(responseOverflow.details.observed), 4 * 1024 * 1024);
  });

  it("keeps translator absence as a normal result and failures in stable taxonomy", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const previousTranslate = (Zotero as any).Translate;
    delete (Zotero as any).Translate;
    try {
      await expectBrokerError(
        broker.metadata.translateIdentifier({
          type: "DOI",
          value: "10.1000/target",
        }),
        "unavailable",
      );
    } finally {
      (Zotero as any).Translate = previousTranslate;
    }

    await withMockTranslate(
      { translateError: new Error("translator exploded") },
      async () => {
        const error = await expectBrokerError(
          broker.metadata.translateIdentifier({
            type: "DOI",
            value: "10.1000/target",
          }),
          "execution_failed",
        );
        assert.deepEqual(error.details, {
          phase: "adapter",
          recovery: "retry_same_operation",
        });
      },
    );
  });

  it("reserves canonical mutations once and replays the original confirmed result", async function () {
    let sequence = 0;
    configureZoteroHostMutationRuntimeForTests({
      randomId: () => `mutation-lifecycle-${++sequence}`,
    });
    const item = await createParentItem("Mutation Lifecycle Before");
    const broker = createZoteroHostCapabilityBroker();
    const request = {
      operation: "item.updateMetadata",
      operationId: "lifecycle-replay",
      itemRef: { libraryId: item.libraryID, key: item.key },
      patch: { fields: { title: "Mutation Lifecycle After" } },
    };

    const first = await (broker.mutations.execute as any)(request, {
      ownerId: "workflow-a",
    });
    const replay = await (broker.mutations.execute as any)(
      {
        ...request,
        patch: { fields: { title: "Mutation Lifecycle After" } },
      },
      { ownerId: "workflow-a" },
    );

    assert.strictEqual(first.outcome, "committed");
    assert.deepEqual(replay, first);
    assert.strictEqual(first.receipt.operationId, "lifecycle-replay");
    assert.strictEqual(first.receipt.operation, "item.updateMetadata");
    assert.match(first.receipt.effectDigest, /^sha256:/);
    assert.strictEqual(first.result.item.title, "Mutation Lifecycle After");
    assertStrictJsonValue(first);
  });

  for (const { name, creator, expected } of [
    {
      name: "empty surname",
      creator: { firstName: " Alice ", lastName: " ", creatorType: "author" },
      expected: { firstName: "Alice", lastName: "", creatorType: "author" },
    },
    {
      name: "empty given name",
      creator: { firstName: "", lastName: "Example", creatorType: "author" },
      expected: { firstName: "", lastName: "Example", creatorType: "author" },
    },
    {
      name: "complete two-field name",
      creator: {
        firstName: " Ada ",
        lastName: " Lovelace ",
        creatorType: "author",
      },
      expected: {
        firstName: "Ada",
        lastName: "Lovelace",
        creatorType: "author",
      },
    },
    {
      name: "single-field name",
      creator: { name: " Example Institute ", creatorType: "author" },
      expected: { name: "Example Institute", creatorType: "author" },
    },
  ]) {
    it(`commits metadata with ${name} through the Zotero creator boundary`, async function () {
      const item = await createParentItem("Creator metadata before");
      const setCreators = (item as any).setCreators;
      (item as any).setCreators = (
        creators: Array<{
          name?: string;
          firstName?: string;
          lastName?: string;
        }>,
      ) => {
        for (const creator of creators) {
          if (creator.name === undefined && creator.lastName === undefined) {
            throw new Error("Creator representation requires name or lastName");
          }
          if (
            creator.name !== undefined &&
            (creator.firstName !== undefined || creator.lastName !== undefined)
          ) {
            throw new Error("Creator representations cannot be mixed");
          }
        }
        setCreators.call(item, creators);
      };
      try {
        const result =
          await createZoteroHostCapabilityBroker().mutations.execute(
            {
              operation: "item.updateMetadata",
              operationId: `creator-metadata-${name}`,
              itemRef: { libraryId: item.libraryID, key: item.key },
              patch: {
                fields: { title: "Creator metadata after" },
                creators: [creator],
              },
            },
            { ownerId: "creator-metadata-test" },
          );

        assert.strictEqual(result.outcome, "committed");
        assert.equal(item.getField("title"), "Creator metadata after");
        assert.deepEqual(item.getCreatorsJSON(), [expected]);
        assertStrictJsonValue(result);
      } finally {
        (item as any).setCreators = setCreators;
      }
    });
  }

  for (const { name, error, expectedFragment, redactedFragment } of [
    {
      name: "safe diagnostic",
      error: runInNewContext("new Error(message)", {
        message: "Creator representation is missing lastName",
      }),
      expectedFragment: "Creator representation",
      redactedFragment: undefined,
    },
    {
      name: "private path",
      error: runInNewContext("new Error(message)", {
        message: "Cannot save /private/zotero/profile.sqlite",
      }),
      expectedFragment: "Mutation execution failed",
      redactedFragment: "profile.sqlite",
    },
    {
      name: "non-string message",
      error: { message: { path: "/private/zotero/profile.sqlite" } },
      expectedFragment: "metadata update failed",
      redactedFragment: "profile.sqlite",
    },
  ]) {
    it(`reports metadata commit errors from another realm with ${name}`, async function () {
      assert.isFalse(error instanceof Error);
      const item = await createParentItem("Metadata error before");
      const saveTx = item.saveTx;
      item.saveTx = async () => {
        throw error;
      };
      try {
        const result =
          await createZoteroHostCapabilityBroker().mutations.execute(
            {
              operation: "item.updateMetadata",
              operationId: `metadata-error-${name}`,
              itemRef: { libraryId: item.libraryID, key: item.key },
              patch: { fields: { title: "Metadata error after" } },
            },
            { ownerId: "metadata-error-test" },
          );

        assert.strictEqual(result.outcome, "failed");
        if (result.outcome !== "failed") assert.fail("expected failed commit");
        assert.deepInclude(result.attempt.error, {
          code: "execution_failed",
          phase: "commit",
          recovery: "retry_same_operation",
        });
        assert.include(result.attempt.error.message, expectedFragment);
        if (redactedFragment) {
          assert.notInclude(JSON.stringify(result), redactedFragment);
        }
        assertStrictJsonValue(result);
      } finally {
        item.saveTx = saveTx;
      }
    });
  }

  it("previews every canonical write without exposing revision or prepared authority", async function () {
    const item = await createParentItem("Prepared Mutation Preview");
    const broker = createZoteroHostCapabilityBroker();
    const preview = await (broker.mutations.preview as any)(
      {
        operation: "item.updateMetadata",
        itemRef: { libraryId: item.libraryID, key: item.key },
        patch: { fields: { title: "Prepared Mutation After" } },
      },
      { ownerId: "prepared-preview-test" },
    );

    assert.strictEqual(preview.operation, "item.updateMetadata");
    assert.strictEqual(preview.outcome, "would_change");
    assert.match(preview.domainPlanDigest, /^sha256:/);
    assert.notProperty(preview, "token");
    assert.notProperty(preview.plan, "revision");
    assertStrictJsonValue(preview);
    const unchanged = await broker.mutations.preview(
      {
        operation: "item.updateMetadata",
        itemRef: { libraryId: item.libraryID, key: item.key },
        patch: { fields: { title: "Prepared Mutation Preview" } },
      },
      { ownerId: "prepared-preview-test" },
    );
    assert.strictEqual(unchanged.outcome, "unchanged");
    assert.strictEqual(item.getField("title"), "Prepared Mutation Preview");
    assert.deepEqual(preview.plan.fields, { title: "Prepared Mutation After" });
  });

  it("previews canonical literature ingest with bounded identity facts and required collection intent", async function () {
    const collection = await createCollection("Canonical Ingest Preview");
    const broker = createZoteroHostCapabilityBroker();
    const preview = await withMockCanonicalIngestIdentityDatabase(() =>
      (broker.mutations.preview as any)(
        {
          operation: "literature.ingest",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "journalArticle",
            fields: {
              title: "Bounded Ingest Preview",
              publicationTitle: "Broker Journal",
            },
            creators: [
              { firstName: "Ada", lastName: "Lovelace", creatorType: "author" },
            ],
            identifiers: { doi: "10.1000/bounded-preview" },
            pdfUrl: "https://example.test/bounded-preview.pdf",
          },
        },
        { ownerId: "canonical-ingest-preview" },
      ),
    );

    assert.strictEqual(preview.operation, "literature.ingest");
    assert.strictEqual(preview.outcome, "would_change");
    assert.strictEqual(preview.plan.collectionRef.key, collection.key);
    assert.strictEqual(preview.plan.target.outcome, "created");
    assert.strictEqual(preview.plan.required.itemType, "journalArticle");
    assert.deepEqual(preview.plan.required.identifiers, {
      doi: "10.1000/bounded-preview",
    });
    assert.strictEqual(preview.plan.enrichment.pdf, "requested");
    assert.notProperty(preview.plan, "collectionVersion");
    assert.notProperty(preview.plan, "existingVersion");
    assertStrictJsonValue(preview);
  });

  for (const explicitLibrary of [false, true]) {
    it(`ingests at the ${explicitLibrary ? "explicit" : "personal"} library root and preserves reused membership`, async function () {
      const broker = createZoteroHostCapabilityBroker();
      const scope = { ownerId: `root-ingest-${explicitLibrary}` };
      const libraryId = explicitLibrary ? 2 : Zotero.Libraries.userLibraryID;
      const input = {
        operation: "literature.ingest" as const,
        ...(explicitLibrary ? { libraryId } : {}),
        paper: {
          itemType: "journalArticle",
          fields: { title: `Root ingest ${explicitLibrary}` },
          creators: [],
          identifiers: { doi: `10.1000/root-${explicitLibrary}` },
        },
      };
      await withMockCanonicalIngestIdentityDatabase(async () => {
        const preview = await broker.mutations.preview(input, scope);
        assert.strictEqual(preview.plan.libraryId, libraryId);
        assert.isNull(preview.plan.collectionRef);
        assert.strictEqual(preview.plan.collectionOutcome, "not_requested");
        const created = await broker.mutations.execute(
          { ...input, operationId: "root-create" },
          scope,
        );
        assert.strictEqual(created.outcome, "committed");
        assert.isNull(created.result.collectionRef);
        assert.strictEqual(created.result.collectionOutcome, "not_requested");
        const item = Zotero.Items.getByLibraryAndKey(
          libraryId,
          created.result.item.ref.key,
        );
        assert.deepEqual(item.getCollections(), []);
        const collection = await createCollection("Curated root membership");
        collection.libraryID = libraryId;
        await collection.saveTx();
        item.addToCollection(collection.id);
        item.setField("title", "Curated title");
        await item.saveTx();
        const reused = await broker.mutations.execute(
          { ...input, operationId: "root-reuse" },
          scope,
        );
        assert.strictEqual(reused.result.itemOutcome, "existing");
        assert.strictEqual(reused.result.item.ref.key, item.key);
        assert.strictEqual(item.getField("title"), "Curated title");
        assert.deepEqual(item.getCollections(), [collection.id]);
      });
    });
  }

  it("rejects root destination drift after preparation even without item observations", async function () {
    const trusted = getZoteroHostCanonicalMutationControl(
      createZoteroHostCapabilityBroker(),
    );
    const scope = { ownerId: "root-destination-drift" };
    const input = {
      operation: "literature.ingest" as const,
      operationId: "root-drift",
      paper: {
        itemType: "journalArticle",
        fields: { title: "Root drift" },
        creators: [],
        identifiers: {},
      },
    };
    await withMockCanonicalIngestIdentityDatabase(async () => {
      const prepared = await trusted.prepare({ input, scope });
      if (prepared.state !== "prepared") assert.fail("expected preparation");
      const userLibraryId = Zotero.Libraries.userLibraryID;
      try {
        (Zotero.Libraries as any).userLibraryID = userLibraryId + 1;
        const execution = await trusted.execute({
          input,
          scope,
          prepared: prepared.prepared,
        });
        assert.strictEqual(execution.outcome, "failed");
        if (execution.outcome !== "failed") assert.fail("expected conflict");
        assert.strictEqual(execution.attempt.error.code, "conflict");
      } finally {
        (Zotero.Libraries as any).userLibraryID = userLibraryId;
      }
    });
  });

  it("rejects an ingest library conflicting with its collection before effects", async function () {
    const collection = await createCollection("Conflicting destination");
    await expectBrokerError(
      createZoteroHostCapabilityBroker().mutations.preview(
        {
          operation: "literature.ingest",
          libraryId: collection.libraryID + 1,
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "journalArticle",
            fields: { title: "Conflict" },
            creators: [],
            identifiers: {},
          },
        },
        { ownerId: "conflicting-ingest" },
      ),
      "invalid_request",
    );
  });

  it("rejects more than 25 unique literature identity candidates from one bounded query", async function () {
    const collection = await createCollection("Bounded canonical ingest");
    const previousSearch = (Zotero as any).Search;
    const previousDb = Object.getOwnPropertyDescriptor(Zotero, "DB");
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    let conditionIndex = 0;
    (Zotero as any).Search = class {
      libraryID?: number;
      private index = conditionIndex++;

      addCondition() {}

      async getSQL() {
        return `SELECT itemID FROM identity_candidates_${this.index} WHERE value=?`;
      }

      async getSQLParams() {
        return [`candidate-${this.index}`];
      }
    };
    Object.defineProperty(Zotero, "DB", {
      configurable: true,
      value: {
        async columnQueryAsync(sql: string, params: unknown[]) {
          queries.push({ sql, params });
          return Array.from({ length: 26 }, (_, index) => index + 1);
        },
      },
    });
    try {
      let error: unknown;
      try {
        await createZoteroHostCapabilityBroker().mutations.preview(
          {
            operation: "literature.ingest",
            collectionRef: {
              libraryId: collection.libraryID,
              key: collection.key,
            },
            paper: {
              itemType: "journalArticle",
              fields: { title: "Bounded canonical ingest" },
              creators: [],
              identifiers: { doi: "10.1000/bounded-canonical-ingest" },
            },
          },
          { ownerId: "bounded-canonical-ingest" },
        );
        assert.fail("expected bounded identity lookup to fail");
      } catch (caught) {
        error = caught;
      }

      assert.strictEqual((error as { code?: string }).code, "resource_limited");
      assert.deepEqual((error as { details?: unknown }).details, {
        resource: "items",
        limit: 25,
        observed: 26,
      });
      assert.lengthOf(queries, 1);
      assert.include(queries[0].sql, " UNION ");
      assert.match(queries[0].sql, /LIMIT \?$/);
      assert.deepEqual(queries[0].params, ["candidate-0", "candidate-1", 26]);
    } finally {
      (Zotero as any).Search = previousSearch;
      if (previousDb) Object.defineProperty(Zotero, "DB", previousDb);
      else Reflect.deleteProperty(Zotero, "DB");
    }
  });

  it("releases Host admission before executing the combined ingest identity query", async function () {
    await createParentItem("Concurrent ingest identity read");
    const collection = await createCollection("Concurrent ingest preview");
    const base = createMockZoteroLibraryPageQueryAdapter();
    let libraryNativeEntries = 0;
    setZoteroLibraryPageQueryAdapterForTests({
      async queryAsync(sql, params, context) {
        libraryNativeEntries += 1;
        return base.queryAsync(sql, params, context);
      },
      hydrateItems: base.hydrateItems,
    });
    const previousSearch = (Zotero as any).Search;
    const previousDb = Object.getOwnPropertyDescriptor(Zotero, "DB");
    let releaseFirst!: () => void;
    let firstEntered!: () => void;
    const firstEntry = new Promise<void>((resolve) => {
      firstEntered = resolve;
    });
    const firstWait = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let queryCount = 0;
    let libraryEntriesBeforeCombined = 0;
    class IdentitySearch {
      libraryID?: number;
      addCondition() {}

      async getSQL() {
        queryCount += 1;
        if (queryCount === 1) {
          firstEntered();
          await firstWait;
        }
        return `SELECT itemID FROM concurrent_identity_${queryCount}`;
      }

      async getSQLParams() {
        return false;
      }
    }
    (Zotero as any).Search = IdentitySearch;
    Object.defineProperty(Zotero, "DB", {
      configurable: true,
      value: {
        async columnQueryAsync() {
          libraryEntriesBeforeCombined = libraryNativeEntries;
          return [];
        },
      },
    });
    try {
      const preview = createZoteroHostCapabilityBroker().mutations.preview(
        {
          operation: "literature.ingest",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "journalArticle",
            fields: { title: "Concurrent ingest identity" },
            creators: [],
            identifiers: { doi: "10.1000/concurrent-ingest" },
          },
        },
        { ownerId: "concurrent-ingest-preview" },
      );
      await firstEntry;
      const page = createZoteroHostCapabilityBroker().library.listItems({
        limit: 1,
      });
      await Zotero.Promise.delay(0);
      releaseFirst();
      await Promise.all([preview, page]);

      assert.isAbove(libraryEntriesBeforeCombined, 0);
      assert.strictEqual(queryCount, 2);
    } finally {
      releaseFirst();
      (Zotero as any).Search = previousSearch;
      if (previousDb) Object.defineProperty(Zotero, "DB", previousDb);
      else Reflect.deleteProperty(Zotero, "DB");
    }
  });

  it("stops canonical ingest identity queries after active cancellation settles", async function () {
    const collection = await createCollection("Canceled ingest preparation");
    const previousSearch = (Zotero as any).Search;
    const previousDb = Object.getOwnPropertyDescriptor(Zotero, "DB");
    let releaseFirst!: () => void;
    let firstEntered!: () => void;
    const firstEntry = new Promise<void>((resolve) => {
      firstEntered = resolve;
    });
    const firstWait = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let queryCount = 0;
    class IdentitySearch {
      libraryID?: number;
      addCondition() {}

      async getSQL() {
        queryCount += 1;
        if (queryCount === 1) {
          firstEntered();
          await firstWait;
        }
        return `SELECT itemID FROM canceled_identity_${queryCount}`;
      }

      async getSQLParams() {
        return false;
      }
    }
    (Zotero as any).Search = IdentitySearch;
    Object.defineProperty(Zotero, "DB", {
      configurable: true,
      value: {
        async columnQueryAsync() {
          return [];
        },
      },
    });
    const controller = new AbortController();
    try {
      const trusted = getZoteroHostCanonicalMutationControl(
        createZoteroHostCapabilityBroker(),
      );
      const preparation = trusted.prepare({
        input: {
          operation: "literature.ingest",
          operationId: "canceled-ingest-identity-preparation",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "journalArticle",
            fields: { title: "Canceled ingest identity" },
            creators: [],
            identifiers: { doi: "10.1000/canceled-ingest" },
          },
        },
        scope: { ownerId: "canceled-ingest-preparation" },
        control: { signal: controller.signal },
      });
      await firstEntry;
      controller.abort();
      releaseFirst();

      await expectBrokerError(preparation, "canceled");
      assert.strictEqual(queryCount, 1);
    } finally {
      releaseFirst();
      (Zotero as any).Search = previousSearch;
      if (previousDb) Object.defineProperty(Zotero, "DB", previousDb);
      else Reflect.deleteProperty(Zotero, "DB");
    }
  });

  it("executes canonical ingest after sliced identity revalidation", async function () {
    const collection = await createCollection("Sliced ingest execution");
    const execution = await withMockCanonicalIngestIdentityDatabase(() =>
      createZoteroHostCapabilityBroker().mutations.execute(
        {
          operation: "literature.ingest",
          operationId: "sliced-ingest-revalidation",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "journalArticle",
            fields: { title: "Sliced ingest revalidation" },
            creators: [],
            identifiers: { doi: "10.1000/sliced-revalidation" },
          },
        },
        { ownerId: "sliced-ingest-revalidation" },
      ),
    );

    assert.strictEqual(execution.outcome, "committed");
    assert.strictEqual(
      execution.result.item.title,
      "Sliced ingest revalidation",
    );
  });

  it("rejects a newly appeared ingest identity from the final create transaction", async function () {
    const collection = await createCollection("Final identity transaction");
    const previousSearch = (Zotero as any).Search;
    const previousDb = Object.getOwnPropertyDescriptor(Zotero, "DB");
    let currentIds: number[] = [];
    let transactionCount = 0;
    (Zotero as any).Search = class {
      libraryID?: number;
      addCondition() {}
      async getSQL() {
        return "SELECT itemID FROM identity_candidates";
      }
      async getSQLParams() {
        return false;
      }
    };
    Object.defineProperty(Zotero, "DB", {
      configurable: true,
      value: {
        async columnQueryAsync() {
          return currentIds;
        },
        async executeTransaction(run: () => Promise<unknown>) {
          transactionCount += 1;
          currentIds = [concurrent!.id];
          return run();
        },
      },
    });
    let concurrent: Zotero.Item | undefined;
    try {
      const broker = createZoteroHostCapabilityBroker();
      const trusted = getZoteroHostCanonicalMutationControl(broker);
      const scope = { ownerId: "final-identity-transaction" };
      const input = {
        operation: "literature.ingest" as const,
        operationId: "final-identity-transaction",
        collectionRef: {
          libraryId: collection.libraryID,
          key: collection.key,
        },
        paper: {
          itemType: "journalArticle",
          fields: { title: "Final identity transaction" },
          creators: [],
          identifiers: { doi: "10.1000/final-identity-transaction" },
        },
      };
      const preparation = await trusted.prepare({ input, scope });
      assert.strictEqual(preparation.state, "prepared");
      if (preparation.state !== "prepared") assert.fail("expected preparation");

      concurrent = await createParentItem("Final identity transaction");
      concurrent.setField("DOI", "10.1000/final-identity-transaction");
      await concurrent.saveTx();
      const itemCount = (
        await (Zotero.Items as any).getAll(collection.libraryID)
      ).length;

      const execution = await trusted.execute({
        input,
        scope,
        prepared: preparation.prepared,
      });

      assert.strictEqual(execution.outcome, "failed");
      if (execution.outcome !== "failed") assert.fail("expected conflict");
      assert.strictEqual(execution.attempt.error.code, "conflict");
      assert.lengthOf(
        await (Zotero.Items as any).getAll(collection.libraryID),
        itemCount,
      );
    } finally {
      (Zotero as any).Search = previousSearch;
      if (previousDb) Object.defineProperty(Zotero, "DB", previousDb);
      else Reflect.deleteProperty(Zotero, "DB");
    }
  });

  it("reports a committed ingest item when cancellation wins after the create transaction", async function () {
    const collection = await createCollection(
      "Post-commit ingest cancellation",
    );
    const controller = new AbortController();
    const before = (await (Zotero.Items as any).getAll(collection.libraryID))
      .length;

    const execution = await withMockCanonicalIngestIdentityDatabase(
      () =>
        createZoteroHostCapabilityBroker().mutations.execute(
          {
            operation: "literature.ingest",
            operationId: "post-commit-ingest-cancellation",
            collectionRef: {
              libraryId: collection.libraryID,
              key: collection.key,
            },
            paper: {
              itemType: "journalArticle",
              fields: { title: "Post-commit ingest cancellation" },
              creators: [],
              identifiers: { doi: "10.1000/post-commit-ingest-cancellation" },
            },
          },
          { ownerId: "post-commit-ingest-cancellation" },
          { signal: controller.signal },
        ),
      { afterTransactionWork: () => controller.abort() },
    );

    assert.strictEqual(execution.outcome, "repair_required");
    if (execution.outcome !== "repair_required") {
      assert.fail("expected a repair-required outcome");
    }
    assert.lengthOf(execution.attempt.residualRefs, 1);
    assert.lengthOf(
      await (Zotero.Items as any).getAll(collection.libraryID),
      before + 1,
    );
  });

  it("reports an unknown ingest result when cancellation interrupts post-create verification", async function () {
    const collection = await createCollection(
      "Post-create ingest verification",
    );
    const controller = new AbortController();
    const before = (await (Zotero.Items as any).getAll(collection.libraryID))
      .length;

    const originalDownload = Zotero.HTTP.download;
    Zotero.HTTP.download = async function (this: typeof Zotero.HTTP) {
      // Zotero 10 checks this.browserIsOffline() before starting the transfer.
      assert.strictEqual(this, Zotero.HTTP);
      controller.abort();
      throw new Error("download interrupted");
    };
    try {
      const execution = await withMockCanonicalIngestIdentityDatabase(() =>
        createZoteroHostCapabilityBroker().mutations.execute(
          {
            operation: "literature.ingest",
            operationId: "post-create-ingest-verification",
            collectionRef: {
              libraryId: collection.libraryID,
              key: collection.key,
            },
            paper: {
              itemType: "journalArticle",
              fields: { title: "Post-create ingest verification" },
              creators: [],
              identifiers: { doi: "10.1000/post-create-ingest-verification" },
              pdfUrl: "https://example.test/cancel-enrichment.pdf",
            },
          },
          { ownerId: "post-create-ingest-verification" },
          { signal: controller.signal },
        ),
      );

      assert.strictEqual(execution.outcome, "unknown");
      if (execution.outcome !== "unknown") {
        assert.fail("expected an unknown outcome");
      }
      assert.strictEqual(execution.attempt.error.code, "execution_failed");
      assert.lengthOf(execution.attempt.affectedRefs, 1);
      assert.lengthOf(
        await (Zotero.Items as any).getAll(collection.libraryID),
        before + 1,
      );
    } finally {
      Zotero.HTTP.download = originalDownload;
    }
  });

  it("rejects a prepared mutation when its observed target changes before execution", async function () {
    const item = await createParentItem("Prepared Observation Before");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const scope = { ownerId: "prepared-observation-test" };
    const input = {
      operation: "item.updateMetadata" as const,
      operationId: "prepared-observation-change",
      itemRef: { libraryId: item.libraryID, key: item.key },
      patch: { fields: { title: "Prepared Observation Intended" } },
    };

    const preparation = await trusted.prepare({ input, scope });
    assert.strictEqual(preparation.state, "prepared");
    if (preparation.state !== "prepared") assert.fail("expected preparation");

    item.setField("title", "Prepared Observation Concurrent Change");
    await item.saveTx();

    const execution = await trusted.execute({
      input,
      scope,
      prepared: preparation.prepared,
    });
    assert.strictEqual(execution.outcome, "failed");
    if (execution.outcome !== "failed") assert.fail("expected conflict");
    assert.strictEqual(execution.attempt.error.code, "conflict");
    assert.strictEqual(
      item.getField("title"),
      "Prepared Observation Concurrent Change",
    );
  });

  it("routes note writes through the shared reservation, revision, and receipt authority", async function () {
    const parent = await createParentItem("Canonical Note Parent");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "note-authority-test" };
    const createRequest = {
      operationId: "note-create-once",
      placement: {
        kind: "child" as const,
        parentRef: { libraryId: parent.libraryID, key: parent.key },
      },
      content: {
        format: "html" as const,
        value: "<div><p>canonical note</p></div>",
      },
    };

    const created = await broker.notes.create(createRequest, scope);
    const replay = await broker.notes.create(createRequest, scope);
    assert.strictEqual(created.outcome, "committed");
    assert.deepEqual(replay, created);
    if (created.outcome !== "committed") assert.fail("expected note creation");
    assert.strictEqual(created.receipt.operation, "notes.create");
    assert.lengthOf(created.receipt.changes, 1);

    const note = created.result.note as {
      ref: { libraryId: number; key: string };
      revision: string;
    };
    const updated = await broker.notes.updateContent(
      {
        operationId: "note-update-content",
        noteRef: note.ref,
        content: {
          format: "html",
          value: "<div><p>canonical note updated</p></div>",
        },
      },
      scope,
    );
    assert.strictEqual(updated.outcome, "committed");

    assert.notProperty(updated.receipt, "expectedRevision");
  });

  it("creates top-level and child notes from the closed placement union", async function () {
    const collection = await createCollection("Canonical Note Placement");
    const parent = await createParentItem("Canonical Note Placement Parent");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "note-placement-test" };
    const originalSave = Zotero.Item.prototype.saveTx;
    const firstSaveState: Array<{ tags: string[]; collections: unknown[] }> =
      [];
    Zotero.Item.prototype.saveTx = async function (...args: unknown[]) {
      if (this.isNote?.() && !this.id) {
        firstSaveState.push({
          tags: this.getTags().map((entry: { tag: string }) => entry.tag),
          collections: this.getCollections(),
        });
      }
      return originalSave.apply(this, args as never);
    };
    try {
      const topLevelRequest = {
        operationId: "note-create-top-level-placement",
        placement: {
          kind: "top_level" as const,
          collectionRefs: [
            { libraryId: collection.libraryID, key: collection.key },
          ],
        },
        content: { format: "text" as const, value: "top-level note" },
        initialTags: ["placed", "placed"],
      };
      const created = await broker.notes.create(topLevelRequest, scope);
      const replayed = await broker.notes.create(topLevelRequest, scope);
      assert.strictEqual(created.outcome, "committed");
      assert.deepEqual(replayed, created);
      assert.lengthOf(firstSaveState, 1);
      assert.deepEqual(firstSaveState[0], {
        tags: ["placed"],
        collections: [collection.id],
      });
      const topLevelNote = Zotero.Items.getByLibraryAndKey(
        (created.result.note as any).ref.libraryId,
        (created.result.note as any).ref.key,
      );
      assert.strictEqual(
        topLevelNote.libraryID,
        Zotero.Libraries.userLibraryID,
      );

      const child = await broker.notes.create(
        {
          operationId: "note-create-child-placement",
          placement: {
            kind: "child",
            parentRef: { libraryId: parent.libraryID, key: parent.key },
          },
          content: { format: "html", value: "<div>child note</div>" },
        },
        scope,
      );
      assert.strictEqual(child.outcome, "committed");
      const childNote = Zotero.Items.getByLibraryAndKey(
        (child.result.note as any).ref.libraryId,
        (child.result.note as any).ref.key,
      );
      assert.strictEqual(childNote.parentItemID, parent.id);
      assert.strictEqual(childNote.libraryID, parent.libraryID);
    } finally {
      Zotero.Item.prototype.saveTx = originalSave;
    }
  });

  it("rejects invalid note placement, tags, and content before commit", async function () {
    const parent = await createParentItem("Invalid Note Placement Parent");
    const foreign = await createCollection("Foreign Note Placement");
    foreign.libraryID = parent.libraryID + 1;
    const deleted = await createCollection("Deleted Note Placement");
    (deleted as any).deleted = true;
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "invalid-note-placement-test" };
    const originalSave = Zotero.Item.prototype.saveTx;
    let noteWrites = 0;
    Zotero.Item.prototype.saveTx = async function (...args: unknown[]) {
      if (this.isNote?.()) noteWrites += 1;
      return originalSave.apply(this, args as never);
    };
    const childPlacement = {
      kind: "child" as const,
      parentRef: { libraryId: parent.libraryID, key: parent.key },
    };
    try {
      const requests = [
        {
          operationId: "note-invalid-flat-parent",
          parentRef: childPlacement.parentRef,
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-title",
          placement: childPlacement,
          title: "standalone title",
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-child-library",
          placement: { ...childPlacement, libraryId: parent.libraryID },
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-child-collections",
          placement: { ...childPlacement, collectionRefs: [] },
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-missing-collection",
          placement: {
            kind: "top_level",
            collectionRefs: [{ libraryId: 1, key: "MISSING1" }],
          },
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-foreign-collection",
          placement: {
            kind: "top_level",
            libraryId: parent.libraryID,
            collectionRefs: [
              { libraryId: foreign.libraryID, key: foreign.key },
            ],
          },
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-deleted-collection",
          placement: {
            kind: "top_level",
            collectionRefs: [
              { libraryId: deleted.libraryID, key: deleted.key },
            ],
          },
          content: { format: "text", value: "invalid" },
        },
        {
          operationId: "note-invalid-empty-content",
          placement: childPlacement,
          content: { format: "text", value: "" },
        },
        {
          operationId: "note-invalid-large-content",
          placement: childPlacement,
          content: { format: "text", value: "x".repeat(50_001) },
        },
        {
          operationId: "note-invalid-empty-tag",
          placement: childPlacement,
          content: { format: "text", value: "invalid" },
          initialTags: [""],
        },
      ];
      for (const request of requests) {
        await expectBrokerError(
          broker.notes.create(request as never, scope),
          request.operationId.includes("missing-collection")
            ? "not_found"
            : request.operationId.includes("deleted-collection")
              ? "invalid_ref"
              : "invalid_request",
        );
      }
      assert.strictEqual(noteWrites, 0);
    } finally {
      Zotero.Item.prototype.saveTx = originalSave;
    }
  });

  it("keeps ordinary note writes away from reserved managed markers", async function () {
    const parent = await createParentItem("Ordinary Managed Marker Guard");
    const broker = createZoteroHostCapabilityBroker();
    const error = await expectBrokerError(
      broker.notes.create(
        {
          operationId: "ordinary-managed-marker-guard",
          placement: {
            kind: "child",
            parentRef: { libraryId: parent.libraryID, key: parent.key },
          },
          content: {
            format: "html",
            value: '<div data-zs-note-kind="digest"><p>reserved</p></div>',
          },
        },
        { ownerId: "ordinary-managed-marker-guard" },
      ),
      "invalid_request",
    );
    assert.strictEqual(error.details.reason, "unsupported_value");
    assert.lengthOf(parent.getNotes(), 0);
    const ordinary = new Zotero.Item("note");
    ordinary.parentID = parent.id;
    ordinary.setNote("<p>User content</p>");
    await ordinary.saveTx();
    for (const [noteKind, payloadType] of Object.entries({
      custom: "custom-markdown",
      "conversation-note": "conversation-note-markdown",
      digest: "digest-markdown",
      references: "references-json",
      "citation-analysis": "citation-analysis-json",
      "literature-score": "literature-score-json",
    })) {
      await expectBrokerError(
        broker.notes.upsertPayload(
          {
            operationId: `ordinary-primary-${noteKind}`,
            noteRef: { libraryId: ordinary.libraryID, key: ordinary.key },
            payload: {
              payloadType,
              noteKind,
              schemaVersion: "test.v1",
              format: "json",
              value: {},
            },
          },
          { ownerId: "ordinary-managed-marker-guard" },
        ),
        "conflict",
      );
    }
    assert.equal(ordinary.getNote(), "<p>User content</p>");
    assert.lengthOf(ordinary.getAttachments(), 0);
  });

  it("rejects an unrelated child note added during a managed write", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const baselineParent = await createParentItem("Managed Writer Own Child");
    const baseline = await broker.literatureArtifacts.upsertDigest(
      {
        operationId: "managed-write-own-child",
        parentRef: {
          libraryId: baselineParent.libraryID,
          key: baselineParent.key,
        },
        markdown: "Managed body",
      },
      { ownerId: "managed-write-concurrent-child-test" },
    );
    assert.strictEqual(baseline.outcome, "committed");

    const parent = await createParentItem("Managed Writer Concurrent Child");
    const originalCreate = brokerMutationPrimitives.note.create;
    let unrelated: Zotero.Item | undefined;
    brokerMutationPrimitives.note.create = (async (...args) => {
      const created = await originalCreate(...args);
      unrelated = new Zotero.Item("note");
      unrelated.parentID = parent.id;
      unrelated.setNote("<p>Unrelated note</p>");
      await unrelated.saveTx();
      return created;
    }) as typeof originalCreate;
    try {
      const result = await broker.literatureArtifacts.upsertDigest(
        {
          operationId: "managed-write-concurrent-child",
          parentRef: { libraryId: parent.libraryID, key: parent.key },
          markdown: "Managed body",
        },
        { ownerId: "managed-write-concurrent-child-test" },
      );
      assert.strictEqual(result.outcome, "failed");
      if (result.outcome === "failed") {
        assert.strictEqual(result.attempt.error.phase, "staging");
      }
      assert.isOk(unrelated && Zotero.Items.get(unrelated.id));
    } finally {
      brokerMutationPrimitives.note.create = originalCreate;
    }
  });

  it("uses semantic artifact writers and reports stale citation basis", async function () {
    const parent = await createParentItem("Semantic Artifact Writer Parent");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "semantic-artifact-writer-test" };
    const parentRef = { libraryId: parent.libraryID, key: parent.key };

    const custom = await broker.managedNotes.writeCustom(
      {
        operationId: "semantic-custom-note",
        target: { kind: "create", parentRef },
        content: { title: "Custom", markdown: "Custom markdown" },
      },
      scope,
    );
    assert.strictEqual(custom.outcome, "committed");

    const conversation = await broker.managedNotes.writeConversation(
      {
        operationId: "semantic-conversation-note",
        target: { kind: "create", parentRef },
        content: { title: "Conversation", markdown: "Conversation markdown" },
      },
      scope,
    );
    assert.strictEqual(conversation.outcome, "committed");
    const conversationPayload = await broker.library.getNotePayload(
      conversation.result.note.ref,
      { payloadType: "conversation-note-markdown" },
    );
    assert.deepEqual(conversationPayload.value, {
      version: 1,
      path: "mcp/conversation-note.md",
      format: "markdown",
      content: "Conversation markdown",
    });

    const references = await broker.literatureArtifacts.upsertReferences(
      {
        operationId: "semantic-references-one",
        parentRef,
        references: sourceReferences(),
      },
      scope,
    );
    assert.strictEqual(references.outcome, "committed");

    const invalidCitation = await expectBrokerError(
      broker.literatureArtifacts.upsertCitationAnalysis(
        {
          operationId: "semantic-citation-invalid",
          parentRef,
          citationAnalysis: citationAnalysis("unknown-reference"),
        },
        scope,
      ),
      "conflict",
    );
    assert.strictEqual(invalidCitation.details.reason, "basis_mismatch");
    const validCitation =
      await broker.literatureArtifacts.upsertCitationAnalysis(
        {
          operationId: "semantic-citation-one",
          parentRef,
          citationAnalysis: citationAnalysis(),
        },
        scope,
      );
    assert.strictEqual(validCitation.outcome, "committed");
    const digest = await broker.literatureArtifacts.upsertDigest(
      {
        operationId: "semantic-digest-one",
        parentRef,
        markdown: "# Digest\r\n\r\nBody",
      },
      scope,
    );
    const score = await broker.literatureArtifacts.upsertScore(
      {
        operationId: "semantic-score-one",
        parentRef,
        score: literatureScore(),
      },
      scope,
    );
    for (const execution of [
      custom,
      conversation,
      references,
      validCitation,
      digest,
      score,
    ]) {
      assert.strictEqual(execution.outcome, "committed");
      if (execution.outcome !== "committed")
        throw new Error("Expected committed note");
      const detail = await broker.library.getNoteDetail(
        execution.result.note.ref,
        { format: "html" },
      );
      assert.strictEqual(detail.kind, "managed");
      if (detail.kind !== "managed") throw new Error("Expected managed detail");
      assert.strictEqual(
        detail.payloadBytes,
        new TextEncoder().encode(JSON.stringify(detail.payload)).byteLength,
      );
      assert.strictEqual(
        detail.detailBytes,
        new TextEncoder().encode(JSON.stringify(detail)).byteLength,
      );
      assert.notProperty(detail, "content");
    }
    const noteCountBeforeRefresh = parent.getNotes().length;

    const refreshed = await broker.literatureArtifacts.upsertReferences(
      {
        operationId: "semantic-references-two",
        parentRef,
        references: sourceReferences("Changed source"),
      },
      scope,
    );
    assert.strictEqual(refreshed.outcome, "committed");
    assert.isTrue(Boolean(refreshed.result.dependentStale));
    assert.strictEqual(parent.getNotes().length, noteCountBeforeRefresh);
    if (validCitation.outcome !== "committed")
      throw new Error("Expected Citation commit");
    const stale = await broker.library.getNoteDetail(
      validCitation.result.note.ref,
      { format: "html" },
    );
    assert.strictEqual(stale.kind, "managed");
    if (stale.kind !== "managed") throw new Error("Expected managed Citation");
    assert.strictEqual(stale.health?.state, "stale");
    assert.deepEqual(stale.payload, citationAnalysis());
    await expectBrokerError(
      broker.notes.updateContent(
        {
          operationId: "ordinary-update-managed-denied",
          noteRef: stale.ref,
          content: { format: "text", value: "replace" },
        },
        scope,
      ),
      "conflict",
    );
    assert.strictEqual(parent.getNotes().length, noteCountBeforeRefresh);
  });

  it("keeps valid Citation payload readable when its References dependency is ambiguous or damaged", async function () {
    const parent = await createParentItem("Citation dependency diagnostics");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "citation-dependency" };
    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    await broker.literatureArtifacts.upsertReferences(
      {
        operationId: "citation-dependency-references",
        parentRef,
        references: sourceReferences(),
      },
      scope,
    );
    const result = await broker.literatureArtifacts.upsertCitationAnalysis(
      {
        operationId: "citation-dependency-citation",
        parentRef,
        citationAnalysis: citationAnalysis(),
      },
      scope,
    );
    if (result.outcome !== "committed") assert.fail("Expected canonical pair");
    const citation = result.result.note;
    const duplicate = new Zotero.Item("note");
    duplicate.parentID = parent.id;
    for (const payload of [sourceReferences(), { damaged: true }]) {
      duplicate.setNote(
        `<div data-zs-note-kind="references">${renderPayloadBlock({ payloadType: "references-json", payload })}</div>`,
      );
      await duplicate.saveTx();
      const detail = await broker.library.getNoteDetail(citation.ref, {
        format: "html",
      });
      if (detail.kind !== "managed") assert.fail("Expected managed Citation");
      assert.deepEqual(detail.payload, citationAnalysis());
      assert.equal(detail.health?.state, "stale");
      assert.equal(
        detail.detailBytes,
        new TextEncoder().encode(JSON.stringify(detail)).byteLength,
      );
    }
  });

  it("binds prepared domain plan digests to scope, operation identity and staged file facts", async function () {
    const parent = await createParentItem("Prepared File Digest Parent");
    const root = await mkTempDir("prepared-file-digest");
    const sourcePath = joinPath(root, "paper.pdf");
    await writeUtf8(sourcePath, "first revision");
    const files = createWorkflowPreparedStoredFiles();
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const scope = { ownerId: "prepared-file-digest" };
    const source = {
      main: {
        source: { kind: "local_path" as const, path: sourcePath },
        targetFilename: "paper.pdf",
      },
    };
    const prepareOnce = async () => {
      const file = await files.prepareStoredAttachment(source);
      const input = {
        operation: "attachments.create" as const,
        operationId: "prepared-file-digest",
        placement: {
          kind: "child" as const,
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
        source: createCanonicalStoredAttachmentSource(source, file.snapshot),
      };
      const prepared = await trusted.prepare({
        input,
        scope,
        resources: {
          deferredStoredAttachment: { prepare: async () => file },
          preparedFiles: files.preparedFiles,
        },
      });
      if (prepared.state !== "prepared") assert.fail("expected preparation");
      return prepared.preview.domainPlanDigest;
    };
    try {
      const first = await prepareOnce();
      assert.match(first, /^sha256:/);
      assert.strictEqual(await prepareOnce(), first);
      await writeUtf8(sourcePath, "other revision");
      assert.notStrictEqual(await prepareOnce(), first);
    } finally {
      await files.preparedFiles.dispose();
      await removeRuntimePath(root);
    }
  });

  it("changes the prepared domain plan digest when observed revisions move", async function () {
    const item = await createParentItem("Prepared Digest Observation");
    const trusted = getZoteroHostCanonicalMutationControl(
      createZoteroHostCapabilityBroker(),
    );
    const scope = { ownerId: "prepared-digest-observation" };
    const input = {
      operation: "item.updateMetadata" as const,
      operationId: "prepared-digest-observation",
      itemRef: { libraryId: item.libraryID, key: item.key },
      patch: { fields: { title: "Prepared Digest Intended" } },
    };
    const first = await trusted.prepare({ input, scope });
    if (first.state !== "prepared") assert.fail("expected preparation");
    item.setField("title", "Prepared Digest Moved");
    await item.saveTx();
    const second = await trusted.prepare({ input, scope });
    if (second.state !== "prepared") assert.fail("expected preparation");
    assert.notStrictEqual(
      second.preview.domainPlanDigest,
      first.preview.domainPlanDigest,
    );
  });

  it("rejects a declared import manifest that does not match the staged snapshot", async function () {
    const parent = await createParentItem("Declared Manifest Parent");
    const root = await mkTempDir("declared-manifest");
    const declaredPath = joinPath(root, "declared.pdf");
    const stagedPath = joinPath(root, "staged.pdf");
    await writeUtf8(declaredPath, "declared bytes");
    await writeUtf8(stagedPath, "staged bytes");
    const files = createWorkflowPreparedStoredFiles();
    const trusted = getZoteroHostCanonicalMutationControl(
      createZoteroHostCapabilityBroker(),
    );
    const scope = { ownerId: "declared-manifest" };
    const declaredSource = {
      main: {
        source: { kind: "local_path" as const, path: declaredPath },
        targetFilename: "declared.pdf",
      },
    };
    const stagedSource = {
      main: {
        source: { kind: "local_path" as const, path: stagedPath },
        targetFilename: "staged.pdf",
      },
    };
    try {
      const declaredFile = await files.prepareStoredAttachment(declaredSource);
      const stagedFile = await files.prepareStoredAttachment(stagedSource);
      const input = {
        operation: "attachments.create" as const,
        operationId: "declared-manifest-mismatch",
        placement: {
          kind: "child" as const,
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
        source: createCanonicalStoredAttachmentSource(
          declaredSource,
          declaredFile.snapshot,
        ),
      };
      const error = await expectBrokerError(
        trusted.prepare({
          input,
          scope,
          resources: {
            deferredStoredAttachment: { prepare: async () => stagedFile },
            preparedFiles: files.preparedFiles,
          },
        }),
        "invalid_request",
      );
      assert.strictEqual(error.details.reason, "invalid_value");
      assert.strictEqual(error.details.field, "source.content");
    } finally {
      await files.preparedFiles.dispose();
      await removeRuntimePath(root);
    }
  });

  it("normalizes semantic references authoring with generated and retained source identity", async function () {
    const parent = await createParentItem("Semantic Authoring Parent");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const scope = { ownerId: "semantic-authoring" };
    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    const semanticReferences = {
      references: [
        {
          extraction: null,
          bibliography: { title: "Generated", authors: [], year: null },
          matching: {},
        },
        {
          extraction: null,
          bibliography: { title: "Also generated", authors: [], year: null },
          matching: {},
        },
      ],
    };
    const first = await trusted.normalizeManagedAuthoring({
      operation: "literature_artifact.upsert_references",
      parentRef,
      value: semanticReferences,
    });
    const firstValue = first.value as SourceReferenceArtifact;
    assert.strictEqual(firstValue.schema, "source_reference_artifact.v1");
    assert.lengthOf(first.generatedSourceReferenceIds, 2);
    assert.deepEqual(
      firstValue.references.map((reference) => reference.sourceReferenceId),
      first.generatedSourceReferenceIds,
    );
    const continuation = await trusted.normalizeManagedAuthoring({
      operation: "literature_artifact.upsert_references",
      parentRef,
      value: semanticReferences,
      generatedSourceReferenceIds: first.generatedSourceReferenceIds,
    });
    assert.deepEqual(
      continuation.generatedSourceReferenceIds,
      first.generatedSourceReferenceIds,
    );
    assert.deepEqual(continuation.value, first.value);
    await expectBrokerError(
      trusted.normalizeManagedAuthoring({
        operation: "literature_artifact.upsert_references",
        parentRef,
        value: {
          references: [
            {
              sourceReferenceId: "not-in-parent",
              extraction: null,
              bibliography: { title: "Unknown", authors: [], year: null },
              matching: {},
            },
          ],
        },
      }),
      "invalid_request",
    );
    const committed = await broker.literatureArtifacts.upsertReferences(
      {
        operationId: "semantic-authoring-references",
        parentRef,
        references: firstValue,
      },
      scope,
    );
    assert.strictEqual(committed.outcome, "committed");
    const retained = await trusted.normalizeManagedAuthoring({
      operation: "literature_artifact.upsert_references",
      parentRef,
      value: {
        references: [
          { ...firstValue.references[0] },
          {
            extraction: null,
            bibliography: { title: "Fresh", authors: [], year: null },
            matching: {},
          },
        ],
      },
    });
    const retainedValue = retained.value as SourceReferenceArtifact;
    assert.strictEqual(
      retainedValue.references[0].sourceReferenceId,
      firstValue.references[0].sourceReferenceId,
    );
    assert.lengthOf(retained.generatedSourceReferenceIds, 1);
  });

  it("validates semantic citation authoring against the current references basis", async function () {
    const parent = await createParentItem("Citation Authoring Parent");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const scope = { ownerId: "citation-authoring" };
    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    await broker.literatureArtifacts.upsertReferences(
      {
        operationId: "citation-authoring-references",
        parentRef,
        references: sourceReferences(),
      },
      scope,
    );
    const { schema: _schema, ...semanticCitation } = citationAnalysis();
    const unknown = await expectBrokerError(
      trusted.normalizeManagedAuthoring({
        operation: "literature_artifact.upsert_citation_analysis",
        parentRef,
        value: {
          ...semanticCitation,
          items: citationAnalysis("unknown-reference").items,
        },
      }),
      "conflict",
    );
    assert.strictEqual(unknown.details.reason, "basis_mismatch");
    const normalized = await trusted.normalizeManagedAuthoring({
      operation: "literature_artifact.upsert_citation_analysis",
      parentRef,
      value: semanticCitation,
    });
    const value = normalized.value as CitationAnalysisArtifact;
    assert.strictEqual(value.schema, "citation_analysis_artifact.v1");
    assert.notProperty(value, "referencesBasis");
    assert.deepEqual(normalized.generatedSourceReferenceIds, []);
  });

  it("normalizes semantic score authoring to the canonical versioned artifact", async function () {
    const parent = await createParentItem("Score Authoring Parent");
    const trusted = getZoteroHostCanonicalMutationControl(
      createZoteroHostCapabilityBroker(),
    );
    const { schema: _schema, ...semanticScore } = literatureScore();
    const normalized = await trusted.normalizeManagedAuthoring({
      operation: "literature_artifact.upsert_score",
      parentRef: { libraryId: parent.libraryID, key: parent.key },
      value: semanticScore,
    });
    assert.strictEqual(
      (normalized.value as LiteratureScoreArtifact).schema,
      "literature_score.v1",
    );
    assert.deepEqual(normalized.generatedSourceReferenceIds, []);
  });

  it("keeps managed details above the downstream budget complete and enforces the UTF-8 Broker limit", async function () {
    const parent = await createParentItem("Managed UTF-8 budget");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "managed-byte-budget" };
    const target = {
      kind: "create" as const,
      parentRef: { libraryId: parent.libraryID, key: parent.key },
    };
    const markdown = "文".repeat(18000);
    const result = await broker.managedNotes.writeCustom(
      {
        operationId: "managed-byte-complete",
        target,
        content: { title: "Large", markdown },
      },
      scope,
    );
    assert.strictEqual(result.outcome, "committed");
    if (result.outcome !== "committed")
      throw new Error("Expected managed commit");
    const detail = await broker.library.getNoteDetail(result.result.note.ref, {
      format: "text",
    });
    assert.strictEqual(detail.kind, "managed");
    if (detail.kind !== "managed") throw new Error("Expected managed detail");
    assert.deepEqual(detail.payload, { title: "Large", markdown });
    assert.isAbove(detail.payloadBytes, 50 * 1024);
    assert.strictEqual(
      detail.detailBytes,
      new TextEncoder().encode(JSON.stringify(detail)).byteLength,
    );
    let rejected: unknown;
    let oversized;
    try {
      oversized = await broker.managedNotes.writeCustom(
        {
          operationId: "managed-byte-over-limit",
          target,
          content: { title: "Too large", markdown: "文".repeat(350000) },
        },
        scope,
      );
    } catch (error) {
      rejected = error;
    }
    assert.lengthOf(parent.getNotes(), 1);
    assert.instanceOf(
      rejected,
      ZoteroHostCapabilityError,
      JSON.stringify(
        oversized && {
          outcome: oversized.outcome,
          ...(oversized.outcome === "failed"
            ? { attempt: oversized.attempt }
            : {}),
        },
      ),
    );
    assert.strictEqual(
      (rejected as ZoteroHostCapabilityError).code,
      "resource_limited",
    );
  });

  it("normalizes an oversized stored note at the public detail boundary", async function () {
    const parent = await createParentItem("Oversized stored note");
    const note = new Zotero.Item("note");
    note.parentID = parent.id;
    note.setNote(`<p>${"文".repeat(360000)}</p>`);
    await note.saveTx();
    const broker = createZoteroHostCapabilityBroker();

    let rejected: unknown;
    try {
      await broker.library.getNoteDetail(
        { libraryId: note.libraryID, key: note.key },
        { format: "text" },
      );
    } catch (error) {
      rejected = error;
    }

    assert.instanceOf(rejected, ZoteroHostCapabilityError);
    const brokerError = rejected as ZoteroHostCapabilityError;
    assert.equal(brokerError.code, "resource_limited");
    assert.equal(brokerError.details.resource, "bytes");
    assert.equal(brokerError.details.limit, 1024 * 1024);
    assert.isAtLeast(Number(brokerError.details.observed), 1024 * 1024 + 1);
  });

  it("normalizes an oversized payload attachment at the public detail boundary", async function () {
    const parent = await createParentItem("Oversized payload attachment");
    const note = new Zotero.Item("note");
    note.parentID = parent.id;
    note.setNote("<div><p>Note with an oversized payload attachment</p></div>");
    await note.saveTx();
    const tempDir = await mkTempDir("broker-oversized-payload");
    const payloadPath = joinPath(tempDir, "payload.bin");
    await writeUtf8(payloadPath, "x".repeat(1_100_000));
    const attachment = new Zotero.Item("attachment");
    (attachment as any).parentItemID = note.id;
    (attachment as any).attachmentContentType = "application/octet-stream";
    (attachment as any).setFilePath(payloadPath);
    await attachment.saveTx();
    const broker = createZoteroHostCapabilityBroker();

    let rejected: unknown;
    try {
      await broker.library.getNoteDetail(
        { libraryId: note.libraryID, key: note.key },
        { format: "text" },
      );
    } catch (error) {
      rejected = error;
    }

    assert.instanceOf(rejected, ZoteroHostCapabilityError);
    const brokerError = rejected as ZoteroHostCapabilityError;
    assert.equal(brokerError.code, "resource_limited");
    assert.deepEqual(brokerError.details, {
      resource: "bytes",
      limit: 1024 * 1024,
    });
  });

  it("updates each literature singleton and rejects duplicates without removing either candidate", async function () {
    for (const kind of [
      "digest",
      "references",
      "citation-analysis",
      "literature-score",
    ] as const) {
      const parent = await createParentItem(`Singleton ${kind}`);
      const parentRef = { libraryId: parent.libraryID, key: parent.key };
      const broker = createZoteroHostCapabilityBroker();
      const scope = { ownerId: `singleton-${kind}` };
      if (kind === "citation-analysis") {
        await broker.literatureArtifacts.upsertReferences(
          {
            operationId: "references",
            parentRef,
            references: sourceReferences(),
          },
          scope,
        );
      }
      const write = (operationId: string) => {
        switch (kind) {
          case "digest":
            return broker.literatureArtifacts.upsertDigest(
              { operationId, parentRef, markdown: "Body" },
              scope,
            );
          case "references":
            return broker.literatureArtifacts.upsertReferences(
              { operationId, parentRef, references: sourceReferences() },
              scope,
            );
          case "citation-analysis":
            return broker.literatureArtifacts.upsertCitationAnalysis(
              { operationId, parentRef, citationAnalysis: citationAnalysis() },
              scope,
            );
          case "literature-score":
            return broker.literatureArtifacts.upsertScore(
              { operationId, parentRef, score: literatureScore() },
              scope,
            );
        }
      };
      const first = await write("create");
      const second = await write("update");
      if (
        first.outcome !== "committed" ||
        (second.outcome !== "committed" && second.outcome !== "unchanged")
      ) {
        throw new Error(
          `Singleton ${kind}: ${JSON.stringify([first, second].map((result) => ({ outcome: result.outcome, ...(result.outcome === "failed" ? { attempt: result.attempt } : {}) })))}`,
        );
      }
      assert.deepEqual(second.result.note.ref, first.result.note.ref);
      const payloadType = {
        digest: "digest-markdown",
        references: "references-json",
        "citation-analysis": "citation-analysis-json",
        "literature-score": "literature-score-json",
      }[kind];
      const value =
        kind === "digest" ? { content: "Body" } : first.result.note.payload;
      const duplicate = new Zotero.Item("note");
      duplicate.parentID = parent.id;
      duplicate.setNote(
        `<div data-zs-note-kind="${kind}">${renderPayloadBlock({ payloadType, payload: value })}</div>`,
      );
      await duplicate.saveTx();
      const before = parent.getNotes();
      const error = await expectBrokerError(
        write("duplicate-conflict"),
        "conflict",
      );
      assert.strictEqual(error.details.reason, "ambiguous_state");
      assert.deepEqual(parent.getNotes(), before);
      assert.isFalse(Boolean(duplicate.deleted));
    }
  });

  it("writes v2 scores with classification and rejects mixed or unknown versions without touching notes", async function () {
    const parent = await createParentItem("Versioned Score Parent");
    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "versioned-score" };
    const v2 = literatureScoreV2();
    const written = await broker.literatureArtifacts.upsertScore(
      { operationId: "v2-score", parentRef, score: v2 },
      scope,
    );
    assert.equal(written.outcome, "committed");
    if (written.outcome !== "committed") {
      throw new Error("expected a committed v2 score write");
    }
    const note = Zotero.Items.getByLibraryAndKey(
      written.result.note.ref.libraryId,
      written.result.note.ref.key,
    );
    if (!note) throw new Error("expected the written score note");
    const html = note.getNote();
    assert.include(html, "mixed_methods");
    assert.include(html, "information science");
    assert.include(html, "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    assert.include(html, "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    assert.notMatch(html, /<script\b/i);
    assert.notMatch(html, /<img\b[^>]*\bonerror\s*=/i);

    const storedPayload = await broker.library.getNotePayload(
      written.result.note.ref,
      { payloadType: "literature-score-json" },
    );
    assert.equal(storedPayload.summary.version, "literature_score.v2");
    assert.deepEqual(storedPayload.value, v2);
    const detail = await broker.library.getNoteDetail(written.result.note.ref, {
      format: "html",
    });
    assert.equal(detail.kind, "managed");
    if (detail.kind === "managed") {
      assert.deepEqual(detail.payload, v2);
    }

    const notesBefore = parent.getNotes();
    const htmlBefore = note.getNote();
    for (const [operationId, invalid] of [
      [
        "mixed-score",
        {
          ...v2,
          paper_type: "empirical",
          paper_type_reason: "Contradicts the v2 classification.",
        },
      ],
      ["unknown-score", { ...v2, schema: "literature_score.v9" }],
    ] as const) {
      const error = await expectBrokerError(
        broker.literatureArtifacts.upsertScore(
          {
            operationId,
            parentRef,
            score: invalid as unknown as LiteratureScoreArtifact,
          },
          scope,
        ),
        "invalid_request",
      );
      assert.equal(error.details.reason, "invalid_schema");
    }
    assert.deepEqual(parent.getNotes(), notesBefore);
    assert.equal(note.getNote(), htmlBefore);
  });

  it("embeds score radars as PNG attachments and replaces only the note's old radar", async function () {
    const runtime = globalThis as any;
    const restore = installNodeNoteImageWorkerStub();
    try {
      const parent = await createParentItem("Score radar parent");
      const parentRef = { libraryId: parent.libraryID, key: parent.key };
      const broker = createZoteroHostCapabilityBroker();
      const scope = { ownerId: "score-radar-test" };
      const write = async (
        operationId: string,
        score: LiteratureScoreArtifact = literatureScore(),
      ) => {
        const result = await broker.literatureArtifacts.upsertScore(
          { operationId, parentRef, score },
          scope,
        );
        assert.equal(result.outcome, "committed", JSON.stringify(result));
        if (result.outcome !== "committed")
          throw new Error("expected committed score");
        const note = Zotero.Items.getByLibraryAndKey(
          result.result.note.ref.libraryId,
          result.result.note.ref.key,
        )!;
        const image = note
          .getNote()
          .match(/<img\b[^>]*data-zs-score-radar="v1"[^>]*>/)?.[0];
        assert.isString(image, "score radar is a note image");
        const key = image!.match(/data-attachment-key="([^"]+)"/)?.[1];
        assert.isString(key);
        const attachment = Zotero.Items.getByLibraryAndKey(
          parent.libraryID,
          key!,
        )!;
        assert.equal(attachment.attachmentContentType, "image/png");
        assert.equal(attachment.parentID, note.id);
        assert.notInclude(note.getNote(), "<svg");
        const payload = await broker.library.getNotePayload(
          result.result.note.ref,
          { payloadType: "literature-score-json" },
        );
        assert.deepEqual(payload.value, score);
        return { result, note, attachment };
      };
      const first = await write("score-radar-first");
      const unrelated = await Zotero.Attachments.importEmbeddedImage({
        blob: new Blob([new Uint8Array([1])], { type: "image/png" }),
        parentItemID: first.note.id,
      });
      const sibling = new Zotero.Item("note");
      sibling.parentID = parent.id;
      sibling.setNote("Unrelated note");
      await sibling.saveTx();
      const foreign = await Zotero.Attachments.importEmbeddedImage({
        blob: new Blob([new Uint8Array([1])], { type: "image/png" }),
        parentItemID: sibling.id,
      });
      first.note.setNote(
        `${first.note.getNote()}<img data-zs-score-radar="v1" data-attachment-key="${foreign.key}">`,
      );
      await first.note.saveTx();
      const second = await write("score-radar-second", literatureScoreV2());
      assert.equal(first.note.id, second.note.id);
      assert.notEqual(first.attachment.key, second.attachment.key);
      const old = Zotero.Items.getByLibraryAndKey(
        parent.libraryID,
        first.attachment.key,
      );
      assert.isTrue(!old || !!old.deleted);
      assert.isOk(
        Zotero.Items.getByLibraryAndKey(parent.libraryID, unrelated.key),
      );
      assert.isOk(
        Zotero.Items.getByLibraryAndKey(parent.libraryID, foreign.key),
      );
      assert.deepEqual(
        await broker.literatureArtifacts.upsertScore(
          {
            operationId: "score-radar-second",
            parentRef,
            score: literatureScoreV2(),
          },
          scope,
        ),
        second.result,
      );
      runtime.ChromeWorker = undefined;
      const degraded = await broker.literatureArtifacts.upsertScore(
        {
          operationId: "score-radar-unavailable",
          parentRef,
          score: literatureScore(),
        },
        scope,
      );
      assert.equal(degraded.outcome, "committed");
      assert.notInclude(second.note.getNote(), "data-zs-score-radar");
      assert.include(second.note.getNote(), "80/100");
      const payload = await broker.library.getNotePayload(
        second.result.result.note.ref,
        { payloadType: "literature-score-json" },
      );
      assert.deepEqual(payload.value, literatureScore());
    } finally {
      restore();
    }
  });

  it("preserves existing scores and cleans new notes when radar import fails", async function () {
    const restoreWorker = installNodeNoteImageWorkerStub();
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "score-radar-import-failure" };
    try {
      for (const existing of [false, true]) {
        Zotero.Attachments.importEmbeddedImage = originalImport;
        const parent = await createParentItem(
          `Score import failure ${existing}`,
        );
        const parentRef = { libraryId: parent.libraryID, key: parent.key };
        if (existing)
          await broker.literatureArtifacts.upsertScore(
            {
              operationId: "score-before-import-failure",
              parentRef,
              score: literatureScore(),
            },
            scope,
          );
        const notes = parent.getNotes();
        const before = notes.map((id) => Zotero.Items.get(id)!.getNote());
        Zotero.Attachments.importEmbeddedImage = async () => {
          throw new Error("image import unavailable");
        };
        const failed = await broker.literatureArtifacts.upsertScore(
          {
            operationId: `score-import-failed-${existing}`,
            parentRef,
            score: literatureScoreV2(),
          },
          scope,
        );
        assert.equal(failed.outcome, "failed");
        assert.deepEqual(parent.getNotes(), notes);
        assert.deepEqual(
          notes.map((id) => Zotero.Items.get(id)!.getNote()),
          before,
        );
      }
    } finally {
      Zotero.Attachments.importEmbeddedImage = originalImport;
      restoreWorker();
    }
  });

  it("keeps an unrelated damaged Score out of Citation dependency discovery", async function () {
    const parent = await createParentItem(
      "Citation with damaged Score sibling",
    );
    const broker = createZoteroHostCapabilityBroker();
    const referencesPayload = sourceReferences();
    const references = new Zotero.Item("note");
    references.parentID = parent.id;
    references.setNote(
      `<div data-zs-note-kind="references">${renderPayloadBlock({
        payloadType: "references-json",
        payload: referencesPayload,
      })}</div>`,
    );
    await references.saveTx();
    const citation = new Zotero.Item("note");
    citation.parentID = parent.id;
    citation.setNote(
      `<div data-zs-note-kind="citation-analysis">${renderPayloadBlock({
        payloadType: "citation-analysis-json",
        payload: {
          ...citationAnalysis(),
          referencesBasis:
            hashSynthesisContractCanonicalJson(referencesPayload),
        },
      })}</div>`,
    );
    await citation.saveTx();
    const damagedScore = new Zotero.Item("note");
    damagedScore.parentID = parent.id;
    damagedScore.setNote(
      `<div data-zs-note-kind="literature-score">${renderPayloadBlock({
        payloadType: "literature-score-json",
        payload: { invalid: true },
      })}</div>`,
    );
    await damagedScore.saveTx();

    const detail = await broker.library.getNoteDetail(
      { libraryId: citation.libraryID, key: citation.key },
      { format: "html" },
    );

    assert.equal(detail.kind, "managed");
    if (detail.kind === "managed") {
      assert.equal(detail.noteKind, "citation-analysis");
      assert.equal(detail.health?.state, "current");
    }
    let scoreError: unknown;
    try {
      await broker.library.getNoteDetail(
        { libraryId: damagedScore.libraryID, key: damagedScore.key },
        { format: "html" },
      );
    } catch (error) {
      scoreError = error;
    }
    assert.equal(
      (scoreError as { code?: string } | undefined)?.code,
      "invalid_artifact",
    );
  });

  it("replays a managed receipt before preparing a now-damaged target", async function () {
    const parent = await createParentItem("Managed replay");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "managed-replay" };
    const request = {
      operationId: "managed-replay",
      target: {
        kind: "create" as const,
        parentRef: { libraryId: parent.libraryID, key: parent.key },
      },
      content: { title: "Original", markdown: "Original content" },
    };
    const committed = await broker.managedNotes.writeCustom(request, scope);
    if (committed.outcome !== "committed")
      throw new Error("Expected managed commit");
    const native = Zotero.Items.getByLibraryAndKey(
      parent.libraryID,
      committed.result.note.ref.key,
    )!;
    native.setNote('<div data-zs-note-kind="custom">damaged payload</div>');
    await native.saveTx();
    const replay = await broker.managedNotes.writeCustom(request, scope);
    assert.deepEqual(replay, committed);
    assert.lengthOf(parent.getNotes(), 1);
    await expectBrokerError(
      broker.managedNotes.writeCustom(
        {
          ...request,
          content: { title: "Changed", markdown: "Different intent" },
        },
        scope,
      ),
      "conflict",
    );
  });

  it("rejects unknown analysis fields before the Workflow projection can discard them", async function () {
    const parent = await createParentItem("Closed analysis input");
    const host = createWorkflowHostApi();
    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    for (const [index, extra] of [
      { references: sourceReferences(), referencesBasis: "caller-authority" },
      { digest: { markdown: "Body", path: "/caller/path" } },
      { digest: { markdown: "Body", expectedRevision: "caller-revision" } },
    ].entries()) {
      let rejected: unknown;
      try {
        await host.literatureArtifacts.applyAnalysis({
          operationId: `closed-analysis-${index}`,
          parentRef,
          ...extra,
        } as never);
      } catch (error) {
        rejected = error;
      }
      assert.propertyVal(rejected, "code", "invalid_request");
    }
    assert.lengthOf(parent.getNotes(), 0);
  });

  async function addInvalidReferences(parent: Zotero.Item) {
    const note = new Zotero.Item("note");
    note.parentID = parent.id;
    note.setNote(
      `<div data-zs-note-kind="references">${renderPayloadBlock({
        payloadType: "references-json",
        payload: { invalid: true },
      })}</div>`,
    );
    await note.saveTx();
    return note;
  }

  for (const retirementFails of [false, true]) {
    it(`regenerates invalid References when retirement ${retirementFails ? "fails" : "succeeds"}`, async function () {
      const parent = await createParentItem("Analysis with invalid References");
      const parentRef = { libraryId: parent.libraryID, key: parent.key };
      const oldNote = await addInvalidReferences(parent);
      const missingPayload = retirementFails
        ? null
        : await Zotero.Attachments.importEmbeddedImage({
            blob: new Blob([new Uint8Array([1])], { type: "image/png" }),
            parentItemID: oldNote.id,
          });
      if (missingPayload) {
        oldNote.setNote(
          `<div data-zs-note-kind="references"><img data-attachment-key="${missingPayload.key}" data-zs-payload-anchor="references-json"></div>`,
        );
        await oldNote.saveTx();
        assert.isTrue(
          await removeRuntimePath(
            String(await missingPayload.getFilePathAsync()),
          ),
        );
      }
      const oldHtml = oldNote.getNote();
      const restoreTransaction = installNodeZoteroTransactionStub();
      if ((Zotero as any).__parity?.runtime === "node-mock") {
        Object.defineProperty(oldNote, "deleted", {
          configurable: true,
          writable: true,
          value: false,
        });
      }
      const originalSave = Zotero.Item.prototype.save;
      if (retirementFails) {
        Zotero.Item.prototype.save = async function (...args) {
          if (this.id === oldNote.id && this.deleted) {
            this.deleted = false;
            throw new Error("Injected old-artifact retirement failure");
          }
          return originalSave.apply(this, args);
        };
      }
      try {
        const host = createWorkflowHostApi();
        const references = sourceReferences();
        const result = await host.literatureArtifacts.applyAnalysis({
          operationId: `regenerate-invalid-references-${retirementFails}`,
          parentRef,
          references,
          citationAnalysis: citationAnalysis(),
        });
        assert.equal(
          result.outcome,
          retirementFails ? "repair_required" : "committed",
          result.attempt && "error" in result.attempt
            ? JSON.stringify(result.attempt.error)
            : undefined,
        );
        assert.equal(oldNote.deleted === true, !retirementFails);
        assert.equal(oldNote.getNote(), oldHtml);
        if (missingPayload) {
          assert.equal(
            Zotero.Items.get(missingPayload.id)?.parentID,
            oldNote.id,
          );
        }
        const { notes } = await host.library.getItemNotes(parentRef, {
          limit: 10,
        });
        const details = await Promise.all(
          notes
            .filter(({ ref }) => ref.key !== oldNote.key)
            .map(({ ref }) =>
              host.library.getNoteDetail(ref, { format: "html" }),
            ),
        );
        const newReferences = details.find(
          (detail) =>
            detail.kind === "managed" && detail.noteKind === "references",
        );
        const newCitation = details.find(
          (detail) =>
            detail.kind === "managed" &&
            detail.noteKind === "citation-analysis",
        );
        assert.deepInclude(newReferences, {
          kind: "managed",
          noteKind: "references",
          payload: references,
        });
        assert.deepInclude(newCitation, {
          kind: "managed",
          noteKind: "citation-analysis",
        });
        assert.equal(
          newCitation?.kind === "managed" && newCitation.health?.state,
          "current",
        );
      } finally {
        Zotero.Item.prototype.save = originalSave;
        if ((Zotero as any).__parity?.runtime === "node-mock") {
          Reflect.deleteProperty(oldNote, "deleted");
        }
        restoreTransaction();
      }
    });
  }

  it("preserves both old notes when an analysis replacement is ambiguous", async function () {
    const parent = await createParentItem("Ambiguous analysis replacement");
    const first = await addInvalidReferences(parent);
    const second = await addInvalidReferences(parent);
    const restoreTransaction = installNodeZoteroTransactionStub();
    try {
      const result =
        await createWorkflowHostApi().literatureArtifacts.applyAnalysis({
          operationId: "ambiguous-analysis-replacement",
          parentRef: { libraryId: parent.libraryID, key: parent.key },
          references: sourceReferences(),
        });
      assert.equal(result.outcome, "failed");
      const error =
        result.attempt && "error" in result.attempt
          ? result.attempt.error
          : null;
      assert.propertyVal(error, "code", "conflict");
      assert.sameMembers(parent.getNotes(), [first.id, second.id]);
    } finally {
      restoreTransaction();
    }
  });

  it("keeps an old note changed between analysis staging and commit", async function () {
    const parent = await createParentItem("Changed analysis replacement");
    const oldNote = await addInvalidReferences(parent);
    const restoreTransaction = installNodeZoteroTransactionStub();
    const executeTransaction = Zotero.DB.executeTransaction;
    Zotero.DB.executeTransaction = async function (run, options) {
      Zotero.DB.executeTransaction = executeTransaction;
      oldNote.setNote("<p>Edited after staging</p>");
      await oldNote.saveTx();
      return executeTransaction.call(this, run, options);
    };
    try {
      const result =
        await createWorkflowHostApi().literatureArtifacts.applyAnalysis({
          operationId: "changed-analysis-replacement",
          parentRef: { libraryId: parent.libraryID, key: parent.key },
          references: sourceReferences(),
        });
      assert.equal(result.outcome, "failed");
      const error =
        result.attempt && "error" in result.attempt
          ? result.attempt.error
          : null;
      assert.propertyVal(error, "code", "conflict");
      assert.deepEqual(parent.getNotes(), [oldNote.id]);
      assert.include(oldNote.getNote(), "Edited after staging");
    } finally {
      Zotero.DB.executeTransaction = executeTransaction;
      restoreTransaction();
    }
  });

  it("consumes prepared-image slots inside one replay-safe note mutation", async function () {
    const preparedScope = createWorkflowPreparedImageScope({
      runScopeId: "note-image-run",
      createScopeToken: () => "note-image-scope",
      createRefId: () => "hero",
      adapter: {
        async readPathBlob() {
          throw new Error("path reads are not expected");
        },
        async process(
          request: import("../../src/platform/noteImageProcessingContract").NoteImageProcessingRequest,
        ) {
          return {
            bytes: request.options.preserveSourceBytes
              ? request.bytes
              : new Uint8Array(32),
            mimeType: request.options.preserveSourceBytes
              ? (request.mimeType as "image/png" | "image/jpeg")
              : request.options.outputMimeType,
            width: 20,
            height: 10,
          };
        },
      },
    });
    const prepared = await preparedScope.owner.prepareForNoteEmbedding({
      source: { kind: "base64", data: "/9j/4A==", mimeType: "image/jpeg" },
    });
    const parent = await createParentItem("Prepared Image Note Parent");
    const broker = createZoteroHostCapabilityBroker();
    const callerScope = {
      ownerId: "prepared-image-note-test",
      preparedImages: { resolve: preparedScope.resolve },
    } as any;
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    let imports = 0;
    Zotero.Attachments.importEmbeddedImage = async (args) => {
      imports += 1;
      return originalImport(args);
    };
    try {
      const request = {
        operationId: "note-create-with-prepared-image",
        placement: {
          kind: "child" as const,
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
        content: {
          format: "html" as const,
          value:
            '<div><img data-zotero-agents-image-slot="hero" alt="Hero"></div>',
          embeddedImages: [
            {
              slot: "hero",
              preparedImage: prepared.ref,
              altText: "Hero",
            },
          ],
        },
      };
      const first = await broker.notes.create(request as any, callerScope);
      const replay = await broker.notes.create(request as any, callerScope);

      assert.strictEqual(first.outcome, "committed");
      assert.deepEqual(replay, first);
      assert.strictEqual(imports, 1);
      if (first.outcome !== "committed") assert.fail("expected committed note");
      assert.lengthOf(first.receipt.changes, 2);
      const noteResult = first.result.note as {
        ref: { libraryId: number; key: string };
      };
      const note = Zotero.Items.getByLibraryAndKey(
        noteResult.ref.libraryId,
        noteResult.ref.key,
      );
      assert.notInclude(note.getNote(), "data-zotero-agents-image-slot");
      assert.match(note.getNote(), /data-attachment-key="[A-Z0-9]+"/);
      const attachmentKey = note
        .getNote()
        .match(/data-attachment-key="([A-Z0-9]+)"/)?.[1];
      assert.isString(attachmentKey);

      const updated = await broker.notes.updateContent(
        {
          operationId: "note-update-removes-managed-image",
          noteRef: noteResult.ref,
          content: { format: "html", value: "<div>image removed</div>" },
        },
        callerScope,
      );
      assert.strictEqual(updated.outcome, "committed");
      if (updated.outcome !== "committed") assert.fail("expected update");
      assert.isTrue(
        updated.receipt.changes.some(
          (change) =>
            change.effect === "deleted" &&
            change.entity.ref.key === attachmentKey,
        ),
      );
      assert.notInclude(note.getNote(), "data-zotero-agents-managed-image");
    } finally {
      Zotero.Attachments.importEmbeddedImage = originalImport;
      preparedScope.dispose();
    }
  });

  it("compensates prepared-image staging and preserves the primary note failure", async function () {
    let imageSequence = 0;
    const preparedScope = createWorkflowPreparedImageScope({
      runScopeId: "note-image-compensation-run",
      createScopeToken: () => "note-image-compensation",
      createRefId: () => `image-${++imageSequence}`,
      adapter: {
        async readPathBlob() {
          throw new Error("path reads are not expected");
        },
        async process(
          request: import("../../src/platform/noteImageProcessingContract").NoteImageProcessingRequest,
        ) {
          return {
            bytes: request.options.preserveSourceBytes
              ? request.bytes
              : new Uint8Array(32),
            mimeType: request.options.preserveSourceBytes
              ? (request.mimeType as "image/png" | "image/jpeg")
              : request.options.outputMimeType,
            width: 20,
            height: 10,
          };
        },
      },
    });
    const [firstImage, secondImage] = await Promise.all([
      preparedScope.owner.prepareForNoteEmbedding({
        source: { kind: "base64", data: "/9j/4A==" },
      }),
      preparedScope.owner.prepareForNoteEmbedding({
        source: { kind: "base64", data: "/9j/4A==" },
      }),
    ]);
    const parent = await createParentItem("Prepared Image Compensation Parent");
    const broker = createZoteroHostCapabilityBroker();
    const callerScope = {
      ownerId: "prepared-image-compensation-test",
      preparedImages: { resolve: preparedScope.resolve },
    } as any;
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    let imports = 0;
    Zotero.Attachments.importEmbeddedImage = async (args) => {
      imports += 1;
      if (imports === 2) throw new Error("second image staging failed");
      return originalImport(args);
    };
    try {
      const result = await broker.notes.create(
        {
          operationId: "note-image-staging-failure",
          placement: {
            kind: "child",
            parentRef: { libraryId: parent.libraryID, key: parent.key },
          },
          content: {
            format: "html",
            value:
              '<div><img data-zotero-agents-image-slot="one"><img data-zotero-agents-image-slot="two"></div>',
            embeddedImages: [
              { slot: "one", preparedImage: firstImage.ref },
              { slot: "two", preparedImage: secondImage.ref },
            ],
          },
        },
        callerScope,
      );
      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected failed attempt");
      assert.include(
        result.attempt.error.message,
        "second image staging failed",
      );
      assert.lengthOf(parent.getNotes(), 0);
    } finally {
      Zotero.Attachments.importEmbeddedImage = originalImport;
      preparedScope.dispose();
    }
  });

  it("removes staged images when a note update cannot commit", async function () {
    const preparedScope = createWorkflowPreparedImageScope({
      runScopeId: "note-update-compensation-run",
      adapter: {
        async readPathBlob() {
          throw new Error("path reads are not expected");
        },
        async process(
          request: import("../../src/platform/noteImageProcessingContract").NoteImageProcessingRequest,
        ) {
          return {
            bytes: request.options.preserveSourceBytes
              ? request.bytes
              : new Uint8Array(32),
            mimeType: request.options.preserveSourceBytes
              ? (request.mimeType as "image/png" | "image/jpeg")
              : request.options.outputMimeType,
            width: 20,
            height: 10,
          };
        },
      },
    });
    const prepared = await preparedScope.owner.prepareForNoteEmbedding({
      source: { kind: "base64", data: "/9j/4A==" },
    });
    const parent = await createParentItem("Prepared Image Update Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div>before</div>",
    });
    const originalUpdate = brokerMutationPrimitives.note.update;
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    let stagedKey = "";
    Zotero.Attachments.importEmbeddedImage = async (args) => {
      const attachment = await originalImport(args);
      stagedKey = attachment.key;
      return attachment;
    };
    brokerMutationPrimitives.note.update = async () => {
      throw new Error("note commit failed");
    };
    try {
      const result =
        await createZoteroHostCapabilityBroker().notes.updateContent(
          {
            operationId: "note-update-image-commit-failure",
            noteRef: { libraryId: note.libraryID, key: note.key },
            content: {
              format: "html",
              value: '<div><img data-zotero-agents-image-slot="hero"></div>',
              embeddedImages: [{ slot: "hero", preparedImage: prepared.ref }],
            },
          },
          {
            ownerId: "prepared-image-update-compensation-test",
            preparedImages: { resolve: preparedScope.resolve },
          } as any,
        );
      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected failed update");
      assert.strictEqual(result.attempt.error.code, "execution_failed");
      assert.isNotEmpty(stagedKey);
      assert.isUndefined(
        Zotero.Items.getByLibraryAndKey(note.libraryID, stagedKey),
      );
      assert.strictEqual(note.getNote(), "<div>before</div>");
    } finally {
      brokerMutationPrimitives.note.update = originalUpdate;
      Zotero.Attachments.importEmbeddedImage = originalImport;
      preparedScope.dispose();
    }
  });

  it("returns structured attempt evidence when an accepted note payload write cannot commit", async function () {
    const parent = await createParentItem("Canonical Payload Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div><p>payload basis</p></div>",
    });
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    Zotero.Attachments.importEmbeddedImage = async () => {
      throw new Error("payload attachment write failed");
    };
    try {
      const result =
        await createZoteroHostCapabilityBroker().notes.upsertPayload(
          {
            operationId: "payload-write-unknown",
            noteRef: { libraryId: note.libraryID, key: note.key },
            payload: {
              payloadType: "literature-matching-metadata-json",
              noteKind: "digest",
              schemaVersion: "literature_matching_metadata.v1",
              format: "json",
              value: { schema: "literature_matching_metadata.v1" },
            },
          },
          { ownerId: "note-payload-authority-test" },
        );

      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected failed attempt");
      assert.strictEqual(result.attempt.error.code, "execution_failed");
      assert.strictEqual(result.attempt.error.recovery, "retry_same_operation");
      assert.deepInclude(result.attempt.affectedRefs, {
        kind: "item",
        ref: { libraryId: note.libraryID, key: note.key },
      });
      assertStrictJsonValue(result);
    } finally {
      Zotero.Attachments.importEmbeddedImage = originalImport;
    }
  });

  it("creates, replaces, and short-circuits canonical logical note payloads", async function () {
    const parent = await createParentItem("Logical Payload Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div><p>payload basis</p></div>",
    });
    const noteRef = { libraryId: note.libraryID, key: note.key };
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "logical-payload-test" };
    const originalImport = Zotero.Attachments.importEmbeddedImage;
    const originalRemove = brokerMutationPrimitives.attachment.remove;
    let imports = 0;
    Zotero.Attachments.importEmbeddedImage = async (args) => {
      imports += 1;
      return originalImport(args);
    };
    try {
      const payload = {
        payloadType: "logical-json",
        noteKind: "digest",
        schemaVersion: "logical.v1",
        format: "json" as const,
        value: { value: 1 },
      };
      const created = await broker.notes.upsertPayload(
        { operationId: "logical-payload-create", noteRef, payload },
        scope,
      );
      assert.strictEqual(created.outcome, "committed");
      if (created.outcome !== "committed") assert.fail("expected create");
      assert.hasAllKeys(created.result, ["note", "payload", "outcome"]);
      assert.strictEqual((created.result as any).outcome, "created");
      assert.strictEqual(
        (created.result as any).payload.payloadType,
        "logical-json",
      );

      const replayed = await broker.notes.upsertPayload(
        { operationId: "logical-payload-create", noteRef, payload },
        scope,
      );
      assert.deepEqual(replayed, created);
      assert.strictEqual(imports, 1);

      const unchanged = await broker.notes.upsertPayload(
        { operationId: "logical-payload-unchanged", noteRef, payload },
        scope,
      );
      assert.strictEqual(unchanged.outcome, "unchanged");
      assert.strictEqual((unchanged.result as any).outcome, "unchanged");
      assert.strictEqual(imports, 1);

      brokerMutationPrimitives.attachment.remove = async (item, options) => {
        await originalRemove(item, options);
        item.getField = () => {
          throw new Error("erased attachment is unloaded");
        };
      };
      const replaced = await broker.notes.upsertPayload(
        {
          operationId: "logical-payload-replace",
          noteRef,
          payload: { ...payload, schemaVersion: "logical.v2" },
        },
        scope,
      );
      assert.strictEqual(replaced.outcome, "committed");
      if (replaced.outcome !== "committed") assert.fail("expected replace");
      assert.strictEqual((replaced.result as any).outcome, "replaced");
      const deleted = replaced.receipt.changes.find(
        (change) => change.effect === "deleted",
      );
      assert.isOk(deleted);
      assert.strictEqual(deleted?.before?.state, "active");
      assert.strictEqual(deleted?.after?.state, "deleted");
      assertStrictJsonValue(replaced);
      assert.strictEqual(imports, 2);
    } finally {
      Zotero.Attachments.importEmbeddedImage = originalImport;
      brokerMutationPrimitives.attachment.remove = originalRemove;
    }
  });

  it("rejects unsafe logical payload input and duplicate payload identity before write", async function () {
    const parent = await createParentItem("Payload Validation Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div><p>payload basis</p></div>",
    });
    const noteRef = { libraryId: note.libraryID, key: note.key };
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "payload-validation-test" };
    const base = {
      payloadType: "validation-json",
      noteKind: "digest",
      schemaVersion: "validation.v1",
      format: "json" as const,
      value: { value: 1 },
    };
    for (const request of [
      {
        operationId: "payload-invalid-encoding",
        noteRef,
        payload: base,
        encoding: "base64",
      },
      {
        operationId: "payload-invalid-markdown",
        noteRef,
        payload: { ...base, format: "markdown", value: { value: 1 } },
      },
      {
        operationId: "payload-too-large",
        noteRef,
        payload: {
          ...base,
          format: "text",
          value: "x".repeat(1024 * 1024 + 1),
        },
      },
    ]) {
      await expectBrokerError(
        broker.notes.upsertPayload(request as never, scope),
        request.operationId === "payload-too-large"
          ? "resource_limited"
          : "invalid_request",
      );
    }

    await broker.notes.upsertPayload(
      { operationId: "payload-duplicate-seed", noteRef, payload: base },
      scope,
    );
    const attachmentId = note.getAttachments()[0];
    const attachment = Zotero.Items.get(attachmentId);
    const bytes = await readRuntimeBytes(await attachment.getFilePathAsync());
    await Zotero.Attachments.importEmbeddedImage({
      blob: new Blob([bytes], { type: "image/png" }),
      parentItemID: note.id,
    });
    const beforeAttachments = note.getAttachments().length;
    await expectBrokerError(
      broker.notes.upsertPayload(
        { operationId: "payload-duplicate-conflict", noteRef, payload: base },
        scope,
      ),
      "conflict",
    );
    assert.strictEqual(note.getAttachments().length, beforeAttachments);
  });

  it("compensates a staged payload attachment and exposes cleanup residuals", async function () {
    for (const cleanupFails of [false, true]) {
      const parent = await createParentItem(
        `Payload Compensation ${cleanupFails}`,
      );
      const note = await nativeFixtureMutations.parent.addNote(parent, {
        content: "<div><p>payload basis</p></div>",
      });
      const originalSave = note.saveTx.bind(note);
      const originalImport = Zotero.Attachments.importEmbeddedImage;
      const originalRemove = brokerMutationPrimitives.attachment.remove;
      let stagedKey = "";
      Zotero.Attachments.importEmbeddedImage = async (args) => {
        const attachment = await originalImport(args);
        stagedKey = attachment.key;
        return attachment;
      };
      note.saveTx = async () => {
        throw new Error("note payload commit failed");
      };
      if (cleanupFails) {
        brokerMutationPrimitives.attachment.remove = async () => {
          throw new Error("payload cleanup failed");
        };
      }
      try {
        const result =
          await createZoteroHostCapabilityBroker().notes.upsertPayload(
            {
              operationId: `payload-compensation-${cleanupFails}`,
              noteRef: { libraryId: note.libraryID, key: note.key },
              payload: {
                payloadType: "compensation-json",
                noteKind: "digest",
                schemaVersion: "compensation.v1",
                format: "json",
                value: { value: 1 },
              },
            },
            { ownerId: `payload-compensation-${cleanupFails}` },
          );
        assert.strictEqual(
          result.outcome,
          cleanupFails ? "repair_required" : "failed",
        );
        assert.include(
          result.attempt.error.message,
          "note payload commit failed",
        );
        assert.lengthOf(result.attempt.residualRefs, cleanupFails ? 1 : 0);
        assert.isNotEmpty(stagedKey);
        assert.strictEqual(
          Boolean(Zotero.Items.getByLibraryAndKey(note.libraryID, stagedKey)),
          cleanupFails,
        );
      } finally {
        note.saveTx = originalSave;
        Zotero.Attachments.importEmbeddedImage = originalImport;
        brokerMutationPrimitives.attachment.remove = originalRemove;
      }
    }
  });

  it("reports repair-required when replaced payload cleanup is unconfirmed", async function () {
    const parent = await createParentItem("Payload Cleanup Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div><p>payload basis</p></div>",
    });
    const noteRef = { libraryId: note.libraryID, key: note.key };
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "payload-cleanup-test" };
    const payload = {
      payloadType: "cleanup-json",
      noteKind: "digest",
      schemaVersion: "cleanup.v1",
      format: "json" as const,
      value: { value: 1 },
    };
    await broker.notes.upsertPayload(
      { operationId: "payload-cleanup-seed", noteRef, payload },
      scope,
    );
    const oldAttachment = Zotero.Items.get(note.getAttachments()[0]);
    const originalRemove = brokerMutationPrimitives.attachment.remove;
    brokerMutationPrimitives.attachment.remove = async () => {
      throw new Error("old payload cleanup failed");
    };
    try {
      const result = await broker.notes.upsertPayload(
        {
          operationId: "payload-cleanup-replace",
          noteRef,
          payload: { ...payload, schemaVersion: "cleanup.v2" },
        },
        scope,
      );
      assert.strictEqual(result.outcome, "repair_required");
      assert.deepInclude(result.attempt.residualRefs, {
        kind: "item",
        ref: { libraryId: oldAttachment.libraryID, key: oldAttachment.key },
      });
    } finally {
      brokerMutationPrimitives.attachment.remove = originalRemove;
    }
  });

  it("records only verified collection membership deltas and compensates partial writes", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "membership-authority-test" };
    const collection = await createCollection("Canonical Membership");
    const first = await createParentItem("Membership First");
    const second = await createParentItem("Membership Second");
    const collectionRef = {
      libraryId: collection.libraryID,
      key: collection.key,
    };
    const refs = [first, second].map((item) => ({
      libraryId: item.libraryID,
      key: item.key,
    }));

    const committed = await (broker.mutations.execute as any)(
      {
        operation: "collection.updateMembership",
        operationId: "membership-add",
        collectionRef,
        add: refs,
        remove: [],
      },
      scope,
    );
    assert.strictEqual(committed.outcome, "committed");
    assert.lengthOf(committed.receipt.changes, 3);
    assert.include(first.getCollections(), collection.id);
    assert.include(second.getCollections(), collection.id);

    const unchanged = await (broker.mutations.execute as any)(
      {
        operation: "collection.updateMembership",
        operationId: "membership-unchanged",
        collectionRef,
        add: refs,
        remove: [],
      },
      scope,
    );
    assert.strictEqual(unchanged.outcome, "unchanged");
    assert.lengthOf(unchanged.receipt.changes, 1);

    const compensationCollection = await createCollection(
      "Canonical Membership Compensation",
    );
    const compensationCollectionRef = {
      libraryId: compensationCollection.libraryID,
      key: compensationCollection.key,
    };
    const originalAdd = brokerMutationPrimitives.collection.add;
    let writes = 0;
    brokerMutationPrimitives.collection.add = (async (...args: any[]) => {
      writes += 1;
      if (writes === 2) throw new Error("second membership write failed");
      return (originalAdd as any)(...args);
    }) as typeof brokerMutationPrimitives.collection.add;
    try {
      const failed = await (broker.mutations.execute as any)(
        {
          operation: "collection.updateMembership",
          operationId: "membership-compensate",
          collectionRef: compensationCollectionRef,
          add: refs,
          remove: [],
        },
        scope,
      );
      assert.strictEqual(failed.outcome, "failed");
      assert.strictEqual(failed.attempt.error.phase, "compensation");
      assert.notInclude(first.getCollections(), compensationCollection.id);
      assert.notInclude(second.getCollections(), compensationCollection.id);
    } finally {
      brokerMutationPrimitives.collection.add = originalAdd;
    }

    const staleCollection = await createCollection(
      "Canonical Membership Stale Target",
    );
    let staleWrites = 0;
    brokerMutationPrimitives.collection.add = (async (...args: any[]) => {
      staleWrites += 1;
      const result = await (originalAdd as any)(...args);
      if (staleWrites === 1) {
        second.setField("title", "Membership Second Changed Concurrently");
      }
      return result;
    }) as typeof brokerMutationPrimitives.collection.add;
    try {
      const stale = await (broker.mutations.execute as any)(
        {
          operation: "collection.updateMembership",
          operationId: "membership-stale-future-target",
          collectionRef: {
            libraryId: staleCollection.libraryID,
            key: staleCollection.key,
          },
          add: refs,
          remove: [],
        },
        scope,
      );
      assert.strictEqual(stale.outcome, "failed");
      assert.strictEqual(staleWrites, 1);
      assert.notInclude(first.getCollections(), staleCollection.id);
      assert.notInclude(second.getCollections(), staleCollection.id);
    } finally {
      brokerMutationPrimitives.collection.add = originalAdd;
    }
  });

  it("rejects collection placement cycles, cross-library parents, and invalid initial members", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "collection-placement-test" };
    const execute = (request: Record<string, unknown>) =>
      (broker.mutations.execute as any)(request, scope);
    const root = await createCollection("Placement Root");
    const child = await createCollection("Placement Child");
    (child as any).parentID = root.id;
    await child.saveTx();
    const rootRef = { libraryId: root.libraryID, key: root.key };
    const childRef = { libraryId: child.libraryID, key: child.key };

    const cycle = await expectBrokerError(
      execute({
        operation: "collection.update",
        operationId: "placement-cycle",
        collectionRef: rootRef,
        patch: { parentRef: childRef },
      }),
      "invalid_request",
    );
    assert.strictEqual(cycle.details.reason, "invalid_combination");
    assert.isOk(Zotero.Collections.get(root.id));
    assert.strictEqual(Number((root as any).parentID || 0), 0);

    const selfParent = await expectBrokerError(
      execute({
        operation: "collection.update",
        operationId: "placement-self",
        collectionRef: rootRef,
        patch: { parentRef: rootRef },
      }),
      "invalid_request",
    );
    assert.strictEqual(selfParent.details.reason, "invalid_combination");

    const foreignParent = await expectBrokerError(
      execute({
        operation: "collection.update",
        operationId: "placement-foreign-library",
        collectionRef: rootRef,
        patch: {
          parentRef: { libraryId: root.libraryID + 1, key: child.key },
        },
      }),
      "invalid_request",
    );
    assert.strictEqual(foreignParent.details.reason, "invalid_combination");

    const reparented = await execute({
      operation: "collection.update",
      operationId: "placement-valid",
      collectionRef: childRef,
      patch: { parentRef: null },
    });
    assert.strictEqual(reparented.outcome, "committed");

    const member = await createParentItem("Initial Member Valid");
    const attachment = new Zotero.Item("attachment");
    (attachment as any).version = 1;
    await attachment.saveTx();
    const trashed = await createParentItem("Initial Member Trashed");
    (trashed as any).markDeleted(true);
    const memberRef = { libraryId: member.libraryID, key: member.key };
    const attachmentRef = {
      libraryId: attachment.libraryID,
      key: attachment.key,
    };
    const trashedRef = { libraryId: trashed.libraryID, key: trashed.key };

    await expectBrokerError(
      execute({
        operation: "collection.create",
        operationId: "create-member-wrong-kind",
        name: "Create Wrong Kind Member",
        placement: { kind: "root", libraryId: member.libraryID },
        initialMemberRefs: [attachmentRef],
      }),
      "invalid_ref",
    );

    await expectBrokerError(
      execute({
        operation: "collection.create",
        operationId: "create-member-trashed",
        name: "Create Trashed Member",
        placement: { kind: "root", libraryId: member.libraryID },
        initialMemberRefs: [trashedRef],
      }),
      "invalid_request",
    );

    const crossLibrary = await expectBrokerError(
      execute({
        operation: "collection.create",
        operationId: "create-member-cross-library",
        name: "Create Cross Library Member",
        placement: { kind: "root", libraryId: member.libraryID },
        initialMemberRefs: [
          { libraryId: member.libraryID + 1, key: member.key },
        ],
      }),
      "invalid_request",
    );
    assert.strictEqual(crossLibrary.details.reason, "invalid_combination");

    const created = await execute({
      operation: "collection.create",
      operationId: "create-member-valid",
      name: "Create Valid Members",
      placement: { kind: "root", libraryId: member.libraryID },
      initialMemberRefs: [memberRef, memberRef],
    });
    assert.strictEqual(created.outcome, "committed");
    assert.strictEqual(created.receipt.changes.length, 2);
    assert.include(
      member.getCollections(),
      Number(
        Zotero.Collections.getByLibraryAndKey(
          member.libraryID,
          created.result.collection.ref.key,
        )!.id,
      ),
    );
  });

  it("bounds collection removal preview membership scans and fails closed on unreadable members", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "collection-remove-bounds" };
    const preview = (request: Record<string, unknown>) =>
      (broker.mutations.preview as any)(request, scope);
    const collection = await createCollection("Bounded Removal");
    const collectionRef = {
      libraryId: collection.libraryID,
      key: collection.key,
    };
    const first = await createParentItem("Bounded Member A");
    const second = await createParentItem("Bounded Member B");
    first.addToCollection(collection.id);
    await first.saveTx();
    second.addToCollection(collection.id);
    await second.saveTx();

    const plan = await preview({
      operation: "collection.remove",
      collectionRef,
      childPolicy: "cascade",
    });
    assert.lengthOf(plan.plan.detachedMemberships, 2);

    configureZoteroHostMutationRuntimeForTests({
      maxPreviewTargets: 1,
    } as any);
    try {
      await preview({
        operation: "collection.remove",
        collectionRef,
        childPolicy: "cascade",
      });
      assert.fail("expected the detach plan hard limit to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "resource_limited",
      );
    } finally {
      resetZoteroHostMutationRuntimeForTests();
    }
    assert.isOk(Zotero.Collections.get(collection.id));
    assert.include(first.getCollections(), collection.id);

    const unreadable = await createCollection("Unreadable Members");
    (unreadable as any).getChildItems = () => {
      throw new Error("member read failed");
    };
    try {
      await preview({
        operation: "collection.remove",
        collectionRef: {
          libraryId: unreadable.libraryID,
          key: unreadable.key,
        },
        childPolicy: "cascade",
      });
      assert.fail("expected an unreadable member list to fail closed");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "execution_failed",
      );
    }
  });

  it("fails closed on item.updateTags when the current tag read is incomplete", async function () {
    const item = await createParentItem("Tag Overflow Item");
    for (let index = 0; index < 101; index += 1) {
      item.addTag(`overflow-${index}`);
    }
    await item.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "tag-overflow-test" };

    await expectBrokerError(
      broker.mutations.execute(
        {
          operation: "item.updateTags",
          operationId: "tag-overflow-update",
          itemRef: { libraryId: item.libraryID, key: item.key },
          add: ["overflow-new"],
          remove: [],
        },
        scope,
      ),
      "resource_limited",
    );
    assert.deepEqual(
      await broker.mutations.getOperation(
        { operationId: "tag-overflow-update" },
        scope,
      ),
      { state: "unavailable" },
    );
    assert.strictEqual(item.getTags().length, 101);
    assert.notInclude(
      item.getTags().map((entry: { tag: string }) => entry.tag),
      "overflow-new",
    );

    const readable = await createParentItem("Tag Read Failure Item");
    readable.addTag("kept-tag");
    await readable.saveTx();
    const originalGetTags = readable.getTags;
    (readable as any).getTags = () => {
      throw new Error("tag read failed");
    };
    try {
      const unreadable = await expectBrokerError(
        broker.mutations.execute(
          {
            operation: "item.updateTags",
            operationId: "tag-read-failure-update",
            itemRef: { libraryId: readable.libraryID, key: readable.key },
            add: [],
            remove: ["kept-tag"],
          },
          scope,
        ),
        "execution_failed",
      );
      assert.strictEqual(unreadable.details.phase, "read");
    } finally {
      (readable as any).getTags = originalGetTags;
    }
    assert.include(
      readable.getTags().map((entry: { tag: string }) => entry.tag),
      "kept-tag",
    );
  });

  it("allows custom status tags while protecting builtin status tags", async function () {
    const item = await createParentItem("Custom Status Tag Item");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "custom-status-tag-test" };
    const itemRef = { libraryId: item.libraryID, key: item.key };

    const added = await broker.mutations.execute(
      {
        operation: "item.updateTags",
        operationId: "custom-status-tag-add",
        itemRef,
        add: ["status:0-inbox"],
        remove: [],
      },
      scope,
    );
    assert.strictEqual(added.outcome, "committed");
    assert.include(
      item.getTags().map((entry: { tag: string }) => entry.tag),
      "status:0-inbox",
    );

    const removed = await broker.mutations.execute(
      {
        operation: "item.updateTags",
        operationId: "custom-status-tag-remove",
        itemRef,
        add: [],
        remove: ["status:0-inbox"],
      },
      scope,
    );
    assert.strictEqual(removed.outcome, "committed");
    assert.notInclude(
      item.getTags().map((entry: { tag: string }) => entry.tag),
      "status:0-inbox",
    );

    const rejected = await broker.mutations.execute(
      {
        operation: "item.updateTags",
        operationId: "builtin-status-tag-rejected",
        itemRef,
        add: ["status:need-fulltext"],
        remove: [],
      },
      scope,
    );
    assert.strictEqual(rejected.outcome, "failed");
    assert.strictEqual(rejected.attempt.error.code, "invalid_request");
    assert.notInclude(
      item.getTags().map((entry: { tag: string }) => entry.tag),
      "status:need-fulltext",
    );
  });

  it("routes stored attachment creation through canonical replay and preserves cleanup evidence", async function () {
    const parent = await createParentItem("Attachment Authority Parent");
    const root = await mkTempDir("attachment-create-canonical");
    const sourcePath = joinPath(root, "paper.pdf");
    await writeUtf8(sourcePath, "canonical attachment content");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "attachment-authority-test" };
    const input = {
      operation: "attachments.create" as const,
      operationId: "attachment-create-once",
      placement: {
        kind: "child" as const,
        parentRef: { libraryId: parent.libraryID, key: parent.key },
      },
    };
    const source = {
      main: {
        source: { kind: "local_path" as const, path: sourcePath },
        targetFilename: "paper.pdf",
      },
    };
    try {
      const created = await executePreparedStoredAttachment(
        broker,
        input,
        source,
        scope,
      );
      const replay = await executePreparedStoredAttachment(
        broker,
        input,
        source,
        scope,
      );
      assert.strictEqual(created.outcome, "committed");
      assert.deepEqual(replay, created);
      assert.notInclude(JSON.stringify(created.receipt), sourcePath);

      const collection = await createCollection("Attachment Rollback Target");
      const originalAdd = brokerMutationPrimitives.collection.add;
      const originalRemove = brokerMutationPrimitives.attachment.remove;
      brokerMutationPrimitives.collection.add = (async () => {
        throw new Error("attachment placement failed");
      }) as typeof brokerMutationPrimitives.collection.add;
      brokerMutationPrimitives.attachment.remove = (async () => {
        throw new Error("attachment rollback failed");
      }) as typeof brokerMutationPrimitives.attachment.remove;
      try {
        const repair = await executePreparedStoredAttachment(
          broker,
          {
            operation: "attachments.create",
            operationId: "attachment-create-repair",
            placement: {
              kind: "top_level",
              libraryId: collection.libraryID,
              collectionRefs: [
                { libraryId: collection.libraryID, key: collection.key },
              ],
            },
          },
          source,
          scope,
        );
        assert.strictEqual(repair.outcome, "repair_required");
        if (repair.outcome !== "repair_required") {
          assert.fail("expected attachment repair evidence");
        }
        assert.include(
          repair.attempt.error.message,
          "attachment placement failed",
        );
        assert.lengthOf(repair.attempt.residualRefs, 1);
      } finally {
        brokerMutationPrimitives.collection.add = originalAdd;
        brokerMutationPrimitives.attachment.remove = originalRemove;
      }
    } finally {
      await removeRuntimePath(root);
    }
  });

  it("persists cleanup failure before returning or replaying an attachment outcome", async function () {
    const parent = await createParentItem("Cleanup Failure Parent");
    const root = await mkTempDir("attachment-cleanup-evidence");
    const sourcePath = joinPath(root, "paper.pdf");
    await writeUtf8(sourcePath, "cleanup failure source");
    const files = createWorkflowPreparedStoredFiles();
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "attachment-cleanup-evidence" };
    const control = getZoteroHostCanonicalMutationControl(broker);
    let cleanups = 0;
    try {
      const source = {
        main: {
          source: { kind: "local_path" as const, path: sourcePath },
          targetFilename: "paper.pdf",
        },
      };
      const file = await files.prepareStoredAttachment(source);
      const input = {
        operation: "attachments.create" as const,
        operationId: "cleanup-terminal",
        placement: {
          kind: "child" as const,
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
        source: createCanonicalStoredAttachmentSource(source, file.snapshot),
      };
      const prepared = await control.prepare({
        input,
        scope,
        resources: {
          deferredStoredAttachment: { prepare: async () => file },
          preparedFiles: {
            prepareStoredAttachment:
              files.preparedFiles.prepareStoredAttachment,
            dispose: files.preparedFiles.dispose,
            async resolveStoredAttachment(value) {
              const resolved =
                await files.preparedFiles.resolveStoredAttachment(value);
              return {
                ...resolved,
                async cleanup() {
                  cleanups += 1;
                  throw new Error("staging cleanup failed");
                },
              };
            },
          },
        },
      });
      if (prepared.state !== "prepared")
        assert.fail("expected fresh prepared input");
      const result = await control.execute({
        input,
        scope,
        prepared: prepared.prepared,
      });
      assert.strictEqual(result.outcome, "repair_required");
      assert.isAbove(cleanups, 0);
      const count = cleanups;
      await removeRuntimePath(sourcePath);
      assert.deepEqual(await broker.mutations.execute(input, scope), result);
      assert.strictEqual(cleanups, count);
      assert.deepEqual(
        await broker.mutations.getOperation(
          { operationId: input.operationId },
          scope,
        ),
        { state: "settled", result },
      );
    } finally {
      await files.preparedFiles.dispose();
      await removeRuntimePath(root);
    }
  });

  it("routes attachment update, replacement, move, and removal through confirmed authority results", async function () {
    const parent = await createParentItem("Attachment Operation Parent");
    const root = await mkTempDir("attachment-operation-canonical");
    const oldPath = joinPath(root, "before.pdf");
    const replacementPath = joinPath(root, "after.pdf");
    await writeUtf8(oldPath, "before");
    await writeUtf8(replacementPath, "after");
    const attachment = new Zotero.Item("attachment") as Zotero.Item & {
      attachmentLinkMode: number;
      getAttachmentLinkMode: () => number;
    };
    attachment.attachmentLinkMode = 0;
    attachment.getAttachmentLinkMode = () => 0;
    attachment.setField("title", "Attachment Before");
    attachment.setFilePath(oldPath);
    await attachment.saveTx();
    const ref = { libraryId: attachment.libraryID, key: attachment.key };
    const scope = { ownerId: "attachment-operation-test" };
    const broker = createZoteroHostCapabilityBroker();

    const updated = await broker.attachments.updateMetadata(
      {
        operationId: "attachment-update",
        attachmentRef: ref,
        patch: { title: "Attachment After" },
      },
      scope,
    );
    assert.strictEqual(updated.outcome, "committed");
    if (updated.outcome !== "committed") assert.fail("expected update");

    const replaced = await executePreparedStoredAttachment(
      broker,
      {
        operation: "attachments.replaceFile",
        operationId: "attachment-replace",
        attachmentRef: ref,
      },
      {
        main: {
          source: { kind: "local_path", path: replacementPath },
          targetFilename: "after.pdf",
        },
      },
      scope,
    );
    assert.strictEqual(replaced.outcome, "committed");
    if (replaced.outcome !== "committed") assert.fail("expected replacement");
    assert.strictEqual((replaced.result as any).outcome, "replaced");

    const moved = await broker.attachments.move(
      {
        operationId: "attachment-move",
        attachmentRef: ref,
        placement: {
          kind: "child",
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
      },
      scope,
    );
    assert.strictEqual(moved.outcome, "committed");
    if (moved.outcome !== "committed") assert.fail("expected move");
    assert.strictEqual((moved.result as any).outcome, "moved");

    const removed = await broker.attachments.remove(
      {
        operationId: "attachment-remove",
        attachmentRef: ref,
        disposition: "permanent",
      },
      scope,
    );
    assert.strictEqual(removed.outcome, "committed");
    if (removed.outcome !== "committed") assert.fail("expected removal");
    assert.strictEqual((removed.result as any).outcome, "permanently_deleted");
    assert.strictEqual(removed.receipt.operation, "attachments.remove");
    assertStrictJsonValue(removed);
    await removeRuntimePath(root);
  });

  it("replaces stored managed content once and replays its confirmed receipt", async function () {
    const root = await mkTempDir("attachment-replace-stored");
    try {
      const storageRoot = joinPath(root, "storage", "ATTACHMENT");
      const oldMain = joinPath(storageRoot, "before.pdf");
      const sourceMain = joinPath(root, "source", "after.pdf");
      const sourceCompanion = joinPath(root, "source", "assets", "data.bin");
      await writeUtf8(oldMain, "old managed content");
      await writeUtf8(sourceMain, "new managed content");
      await writeUtf8(sourceCompanion, "companion content");

      const attachment = new Zotero.Item("attachment") as Zotero.Item & {
        attachmentLinkMode: number;
        getAttachmentLinkMode: () => number;
      };
      attachment.attachmentLinkMode = 0;
      attachment.getAttachmentLinkMode = () => 0;
      attachment.setFilePath(oldMain);
      await attachment.saveTx();
      const input = {
        operation: "attachments.replaceFile" as const,
        operationId: "stored-replace-once",
        attachmentRef: {
          libraryId: attachment.libraryID,
          key: attachment.key,
        },
      };
      const source = {
        main: {
          source: { kind: "local_path" as const, path: sourceMain },
          targetFilename: "after.pdf",
        },
        companions: [
          {
            source: { kind: "local_path" as const, path: sourceCompanion },
            targetRelativePath: "assets/data.bin",
          },
        ],
      };
      const broker = createWorkflowHostCapabilityBroker();
      const scope = { ownerId: "stored-replace-owner" };
      const save = attachment.saveTx.bind(attachment);
      attachment.saveTx = async () => {
        attachment.saveTx = save;
        throw new Error("replacement metadata save failed");
      };
      const rolledBack = await executePreparedStoredAttachment(
        broker,
        { ...input, operationId: "stored-replace-rollback" },
        source,
        scope,
      );
      assert.equal(rolledBack.outcome, "failed");
      assert.equal(
        new TextDecoder().decode(await readRuntimeBytes(oldMain)),
        "old managed content",
      );
      const first = await executePreparedStoredAttachment(
        broker,
        input,
        source,
        scope,
      );
      assert.strictEqual(first.outcome, "committed");
      if (first.outcome !== "committed") assert.fail("expected replacement");
      assert.strictEqual((first.result as any).outcome, "replaced");
      assert.strictEqual(
        new TextDecoder().decode(
          await readRuntimeBytes(joinPath(storageRoot, "after.pdf")),
        ),
        "new managed content",
      );
      assert.strictEqual(
        new TextDecoder().decode(
          await readRuntimeBytes(joinPath(storageRoot, "assets", "data.bin")),
        ),
        "companion content",
      );
      assert.isFalse(await runtimePathExists(oldMain));

      await removeRuntimePath(sourceMain);
      await removeRuntimePath(sourceCompanion);
      const replay = await executePreparedStoredAttachment(
        broker,
        input,
        source,
        scope,
      );
      assert.deepEqual(replay, first);
    } finally {
      await removeRuntimePath(root);
    }
  });

  it("rejects linked attachment replacement before filesystem or Zotero mutation", async function () {
    const root = await mkTempDir("attachment-replace-linked");
    try {
      const oldPath = joinPath(root, "old.pdf");
      await writeUtf8(oldPath, "old external content");
      const attachment = new Zotero.Item("attachment") as Zotero.Item & {
        attachmentLinkMode: number;
        getAttachmentLinkMode: () => number;
      };
      attachment.attachmentLinkMode = 2;
      attachment.getAttachmentLinkMode = () => 2;
      attachment.setFilePath(oldPath);
      await attachment.saveTx();
      const broker = createWorkflowHostCapabilityBroker();
      const scope = { ownerId: "linked-replace-owner" };
      await expectBrokerError(
        (broker.mutations.execute as any)(
          {
            operation: "attachments.replaceFile",
            operationId: "linked-replace-rejected",
            attachmentRef: {
              libraryId: attachment.libraryID,
              key: attachment.key,
            },
            source: { kind: "linked_file", path: oldPath },
          },
          scope,
        ),
        "unsupported_operation",
      );
      assert.strictEqual(await attachment.getFilePathAsync?.(), oldPath);
      assert.strictEqual(
        new TextDecoder().decode(await readRuntimeBytes(oldPath)),
        "old external content",
      );
    } finally {
      await removeRuntimePath(root);
    }
  });

  it("returns durable stale evidence when prepared stored attachment facts change", async function () {
    const root = await mkTempDir("attachment-prepared-stale");
    const sourcePath = joinPath(root, "source.pdf");
    await writeUtf8(sourcePath, "before");
    const parent = await createParentItem("Prepared Attachment Parent");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const scope = { ownerId: "attachment-prepared-stale" };
    const files = createWorkflowPreparedStoredFiles();
    try {
      const source = {
        main: { source: { kind: "local_path" as const, path: sourcePath } },
      };
      const preparedFile = await files.prepareStoredAttachment(source);
      const input: MutationRequestByOperation["attachments.create"] = {
        operation: "attachments.create",
        operationId: "attachment-prepared-stale",
        placement: {
          kind: "child",
          parentRef: { libraryId: parent.libraryID, key: parent.key },
        },
        source: createCanonicalStoredAttachmentSource(
          source,
          preparedFile.snapshot,
        ),
      };
      const preparation = await trusted.prepare({
        input,
        scope,
        resources: {
          deferredStoredAttachment: { prepare: async () => preparedFile },
          preparedFiles: files.preparedFiles,
        },
      });
      assert.strictEqual(preparation.state, "prepared");
      if (preparation.state !== "prepared") assert.fail("expected preparation");
      parent.setField("title", "Prepared Attachment Parent Changed");
      await parent.saveTx();
      const result = await trusted.execute({
        input,
        scope,
        prepared: preparation.prepared,
      });
      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected stale attempt");
      assert.strictEqual(result.attempt.error.code, "conflict");
    } finally {
      await files.preparedFiles.dispose();
      await removeRuntimePath(root);
    }
  });

  it("releases transferred prepared files when execution becomes stale before the effect callback", async function () {
    const root = await mkTempDir("attachment-prepared-ownership");
    const sourcePath = joinPath(root, "source.pdf");
    await writeUtf8(sourcePath, "ownership source");
    const parent = await createParentItem("Prepared Ownership Parent");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const files = createWorkflowPreparedStoredFiles();
    let disposeCount = 0;
    const scope = { ownerId: "attachment-prepared-ownership" };
    const source = {
      main: {
        source: { kind: "local_path" as const, path: sourcePath },
        targetFilename: "source.pdf",
      },
    };
    const requestBase = {
      operation: "attachments.create" as const,
      operationId: "attachment-prepared-ownership",
      placement: {
        kind: "child" as const,
        parentRef: { libraryId: parent.libraryID, key: parent.key },
      },
    };
    const mutationControl = {
      async prepare(args: Parameters<typeof trusted.prepare>[0]) {
        return trusted.prepare(args);
      },
      async execute(args: Parameters<typeof trusted.execute>[0]) {
        parent.setField("title", "Prepared Ownership Parent Changed");
        await parent.saveTx();
        return trusted.execute(args);
      },
    };
    const resources = {
      deferredStoredAttachment: {
        prepare: async () => preparedFile,
      },
      preparedFiles: {
        ...files.preparedFiles,
        async dispose() {
          disposeCount += 1;
          await files.preparedFiles.dispose();
        },
      },
    };
    try {
      const preparedFile = await files.preparedFiles.prepareStoredAttachment({
        path: sourcePath,
        targetFilename: "source.pdf",
      });
      let actual: unknown;
      try {
        await executeHostBridgeCanonicalMutation({
          broker,
          request: {
            ...requestBase,
            source: createCanonicalStoredAttachmentSource(
              source,
              preparedFile.snapshot,
            ),
          },
          scope,
          resources,
          mutationControl,
        });
      } catch (error) {
        actual = error;
      }
      assert.instanceOf(actual, Error);
      assert.strictEqual(disposeCount, 1);
    } finally {
      await files.preparedFiles.dispose();
      await removeRuntimePath(root);
    }
  });

  it("rejects attachment metadata, move, and removal writes for note-owned roles", async function () {
    const note = new Zotero.Item("note");
    note.setNote("<p>note body</p>");
    await note.saveTx();
    const attachment = new Zotero.Item("attachment") as Zotero.Item & {
      attachmentLinkMode: number;
    };
    attachment.attachmentLinkMode = 4;
    (attachment as any).parentItemID = note.id;
    attachment.setField("title", "Note Image");
    await attachment.saveTx();
    const ref = { libraryId: attachment.libraryID, key: attachment.key };
    const scope = { ownerId: "attachment-role-gate-test" };
    const broker = createZoteroHostCapabilityBroker();

    const attempts: Array<{
      operationId: string;
      run: () => Promise<any>;
    }> = [
      {
        operationId: "role-gate-update",
        run: () =>
          broker.attachments.updateMetadata(
            {
              operationId: "role-gate-update",
              attachmentRef: ref,
              patch: { title: "Hijacked Title" },
            },
            scope,
          ),
      },
      {
        operationId: "role-gate-move",
        run: () =>
          broker.attachments.move(
            {
              operationId: "role-gate-move",
              attachmentRef: ref,
              placement: { kind: "top_level" },
            },
            scope,
          ),
      },
      {
        operationId: "role-gate-remove",
        run: () =>
          broker.attachments.remove(
            {
              operationId: "role-gate-remove",
              attachmentRef: ref,
              disposition: "permanent",
            },
            scope,
          ),
      },
    ];
    for (const { run } of attempts) {
      const result = await run();
      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected role rejection");
      assert.strictEqual(result.attempt.error.code, "invalid_ref");
      assert.deepInclude(result.attempt.error.details, {
        kind: "attachment",
        reason: "wrong_kind",
      });
    }
    assert.strictEqual(attachment.getField("title"), "Note Image");
    assert.isTrue(Boolean(attachment.parentItemID));
    assert.isFalse((attachment as any).deleted === true);
  });

  it("serializes identical in-progress submissions and rejects conflicting digests before another write", async function () {
    const item = await createParentItem("Mutation Reservation Before");
    const original = brokerMutationPrimitives.parent.updateMetadata;
    let writes = 0;
    let releaseWrite: (() => void) | null = null;
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    brokerMutationPrimitives.parent.updateMetadata = (async (
      ...args: any[]
    ) => {
      writes += 1;
      await writeGate;
      return (original as any)(...args);
    }) as typeof brokerMutationPrimitives.parent.updateMetadata;
    const broker = createZoteroHostCapabilityBroker();
    const request = {
      operation: "item.updateMetadata",
      operationId: "concurrent-replay",
      itemRef: { libraryId: item.libraryID, key: item.key },
      patch: { fields: { title: "Mutation Reservation After" } },
    };

    try {
      const first = (broker.mutations.execute as any)(request, {
        ownerId: "workflow-a",
      });
      const replay = (broker.mutations.execute as any)(request, {
        ownerId: "workflow-a",
      });
      releaseWrite?.();
      const [firstResult, replayResult] = await Promise.all([first, replay]);
      assert.strictEqual(writes, 1);
      assert.deepEqual(replayResult, firstResult);

      try {
        await (broker.mutations.execute as any)(
          {
            ...request,
            patch: { fields: { title: "Conflicting Title" } },
          },
          { ownerId: "workflow-a" },
        );
        assert.fail("expected an idempotency conflict");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        assert.strictEqual(
          (error as ZoteroHostCapabilityError).code,
          "conflict",
        );
        assert.strictEqual(
          (error as ZoteroHostCapabilityError).details.reason,
          "idempotency_conflict",
        );
      }
      assert.strictEqual(item.getField("title"), "Mutation Reservation After");
    } finally {
      brokerMutationPrimitives.parent.updateMetadata = original;
      releaseWrite?.();
    }
  });

  it("returns confirmed unchanged evidence without public revision authority", async function () {
    const item = await createParentItem("Mutation CAS");
    const broker = createZoteroHostCapabilityBroker();
    const ref = { libraryId: item.libraryID, key: item.key };
    const unchanged = await (broker.mutations.execute as any)(
      {
        operation: "item.updateMetadata",
        operationId: "unchanged-metadata",
        itemRef: ref,
        patch: { fields: { title: "Mutation CAS" } },
      },
      { ownerId: "workflow-a" },
    );
    assert.strictEqual(unchanged.outcome, "unchanged");
    assert.strictEqual(unchanged.receipt.changes[0].effect, "unchanged");

    assert.notProperty(unchanged.receipt, "expectedRevision");
    assert.strictEqual(item.getField("title"), "Mutation CAS");
    assertStrictJsonValue(unchanged);
  });

  it("invalidates mutation reservations and receipts when the process runtime resets", async function () {
    const item = await createParentItem("Mutation Restart Before");
    const request = {
      operation: "item.updateMetadata",
      operationId: "restart-operation",
      itemRef: { libraryId: item.libraryID, key: item.key },
      patch: { fields: { title: "Mutation Restart First" } },
    };
    const first = await (
      createZoteroHostCapabilityBroker().mutations.execute as any
    )(request, { ownerId: "workflow-a" });
    resetZoteroHostMutationRuntimeForTests();
    const second = await (
      createZoteroHostCapabilityBroker().mutations.execute as any
    )(
      {
        ...request,
        patch: { fields: { title: "Mutation Restart Second" } },
      },
      { ownerId: "workflow-a" },
    );

    assert.strictEqual(first.outcome, "committed");
    assert.strictEqual(second.outcome, "committed");
    assert.notStrictEqual(second.receipt.receiptId, first.receipt.receiptId);
    assert.strictEqual(item.getField("title"), "Mutation Restart Second");
  });

  it("rejects pre-admission cancellation and returns post-admission attempt evidence", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const item = await createParentItem("Mutation Attempt Basis");
    const ref = { libraryId: item.libraryID, key: item.key };
    const base = {
      operation: "item.updateMetadata",
      itemRef: ref,
      patch: { fields: { title: "Mutation Attempt Target" } },
    };
    const controller = new AbortController();
    controller.abort();
    await expectBrokerError(
      (broker.mutations.execute as any)(
        { ...base, operationId: "attempt-canceled" },
        { ownerId: "attempt-owner" },
        { signal: controller.signal },
      ),
      "canceled",
    );

    const originalUpdate = brokerMutationPrimitives.parent.updateMetadata;
    try {
      brokerMutationPrimitives.parent.updateMetadata = (async () => {
        throw new Error("confirmed write failure");
      }) as typeof brokerMutationPrimitives.parent.updateMetadata;
      const failed = await (broker.mutations.execute as any)(
        { ...base, operationId: "attempt-failed" },
        { ownerId: "attempt-owner" },
      );
      assert.strictEqual(failed.outcome, "failed");
      assert.strictEqual(failed.attempt.error.phase, "commit");

      brokerMutationPrimitives.parent.updateMetadata = (async (target) =>
        target) as typeof brokerMutationPrimitives.parent.updateMetadata;
      const unknown = await (broker.mutations.execute as any)(
        { ...base, operationId: "attempt-unknown" },
        { ownerId: "attempt-owner" },
      );
      assert.strictEqual(unknown.outcome, "unknown");
      assert.strictEqual(unknown.attempt.error.recovery, "reconcile");
    } finally {
      brokerMutationPrimitives.parent.updateMetadata = originalUpdate;
    }

    const originalTagAdd = brokerMutationPrimitives.tag.add;
    const originalRemove = brokerMutationPrimitives.item.remove;
    try {
      brokerMutationPrimitives.tag.add = (async () => {
        throw new Error("initial tag write failed");
      }) as typeof brokerMutationPrimitives.tag.add;
      brokerMutationPrimitives.item.remove = (async () => {
        throw new Error("created item rollback failed");
      }) as typeof brokerMutationPrimitives.item.remove;
      const repair = await (broker.mutations.execute as any)(
        {
          operation: "item.create",
          operationId: "attempt-repair",
          itemType: "journalArticle",
          fields: { title: "Residual Created Item" },
          initialTags: ["attempt:repair"],
        },
        { ownerId: "attempt-owner" },
      );
      assert.strictEqual(repair.outcome, "repair_required");
      assert.strictEqual(repair.attempt.error.recovery, "manual_repair");
      assert.lengthOf(repair.attempt.residualRefs, 1);
      assert.include(repair.attempt.error.message, "initial tag write failed");
    } finally {
      brokerMutationPrimitives.tag.add = originalTagAdd;
      brokerMutationPrimitives.item.remove = originalRemove;
    }
  });

  it("executes the closed canonical item, relation, and collection operation map", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "canonical-operation-map" };
    const execute = (request: Record<string, unknown>) =>
      (broker.mutations.execute as any)(request, scope);
    const created = await execute({
      operation: "item.create",
      operationId: "map-item-create",
      itemType: "journalArticle",
      fields: { title: "Canonical Map Item" },
    });
    const itemRef = created.result.item.ref;
    const related = await createParentItem("Canonical Map Related");
    const relatedRef = { libraryId: related.libraryID, key: related.key };
    const collectionCreated = await execute({
      operation: "collection.create",
      operationId: "map-collection-create",
      name: "Canonical Map Collection",
      placement: { kind: "root", libraryId: itemRef.libraryId },
    });
    const collectionRef = collectionCreated.result.collection.ref;
    const operations = [
      {
        operation: "item.updateTags",
        operationId: "map-tags",
        itemRef,
        add: ["canonical:map"],
        remove: [],
      },
      {
        operation: "item.addRelated",
        operationId: "map-related-add",
        sourceRef: itemRef,
        relatedRefs: [relatedRef],
      },
      {
        operation: "item.removeRelated",
        operationId: "map-related-remove",
        sourceRef: itemRef,
        relatedRefs: [relatedRef],
      },
      {
        operation: "collection.update",
        operationId: "map-collection-update",
        collectionRef,
        patch: { name: "Canonical Map Collection Updated" },
      },
      {
        operation: "collection.updateMembership",
        operationId: "map-membership",
        collectionRef,
        add: [itemRef],
        remove: [],
      },
      {
        operation: "trash.setItemsState",
        operationId: "map-item-trash",
        itemRefs: [itemRef],
        state: "trashed",
      },
    ];
    for (const request of operations) {
      const result = await (async () => {
        if (request.operation !== "trash.setItemsState")
          return execute(request);
        const item = Zotero.Items.getByLibraryAndKey(
          itemRef.libraryId,
          itemRef.key,
        )!;
        const db = Object.getOwnPropertyDescriptor(Zotero, "DB");
        const deleted = Object.getOwnPropertyDescriptor(item, "deleted");
        const save = Object.getOwnPropertyDescriptor(item, "save");
        let trashed = item.deleted;
        Object.defineProperty(item, "deleted", {
          configurable: true,
          get: () => trashed,
          set: (value: boolean) => {
            trashed = value;
          },
        });
        Object.defineProperty(item, "save", {
          configurable: true,
          value: () => item.saveTx(),
        });
        Object.defineProperty(Zotero, "DB", {
          configurable: true,
          value: { executeTransaction: (work: () => Promise<void>) => work() },
        });
        try {
          return await execute(request);
        } finally {
          if (db) Object.defineProperty(Zotero, "DB", db);
          else Reflect.deleteProperty(Zotero, "DB");
          if (deleted) Object.defineProperty(item, "deleted", deleted);
          else Reflect.deleteProperty(item, "deleted");
          if (save) Object.defineProperty(item, "save", save);
          else Reflect.deleteProperty(item, "save");
        }
      })();
      assert.include(
        ["committed", "unchanged"],
        result.outcome,
        JSON.stringify({ operation: request.operation, result }),
      );
      assert.strictEqual(result.receipt.operation, request.operation);
      assertStrictJsonValue(result);
      if (request.operation === "item.updateTags") {
        const pinned = pinVerifiedMutationReceipt(result.receipt);
        assert.isOk(pinned);
        assert.deepInclude(pinned?.semanticInput as Record<string, unknown>, {
          operation: "item.updateTags",
          operationId: "map-tags",
        });
        assert.isNull(
          pinVerifiedMutationReceipt({
            ...result.receipt,
            operation: "item.remove",
          }),
        );
        pinned?.release();
      }
    }
  });

  it("reports related-item mutation outcomes and rejects invalid endpoints", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "related-mutation-outcomes" };
    const execute = (request: Record<string, unknown>) =>
      (broker.mutations.execute as any)(request, scope);
    const source = await createParentItem("Related Outcome Source");
    const related = await createParentItem("Related Outcome Target");
    const sourceRef = { libraryId: source.libraryID, key: source.key };
    const relatedRef = { libraryId: related.libraryID, key: related.key };

    const added = await execute({
      operation: "item.addRelated",
      operationId: "related-add-1",
      sourceRef,
      relatedRefs: [relatedRef],
    });
    assert.strictEqual(added.outcome, "committed");
    assert.deepEqual(
      added.result.relations.map((entry) => entry.outcome),
      ["added"],
    );
    assert.strictEqual(added.result.sourceRevision.length > 0, true);
    assertStrictJsonValue(added);

    const present = await execute({
      operation: "item.addRelated",
      operationId: "related-add-2",
      sourceRef,
      relatedRefs: [relatedRef],
    });
    assert.strictEqual(present.outcome, "unchanged");
    assert.deepEqual(
      present.result.relations.map((entry) => entry.outcome),
      ["already_present"],
    );

    const removed = await execute({
      operation: "item.removeRelated",
      operationId: "related-remove-1",
      sourceRef,
      relatedRefs: [relatedRef],
    });
    assert.strictEqual(removed.outcome, "committed");
    assert.deepEqual(
      removed.result.relations.map((entry) => entry.outcome),
      ["removed"],
    );

    const absent = await execute({
      operation: "item.removeRelated",
      operationId: "related-remove-2",
      sourceRef,
      relatedRefs: [relatedRef],
    });
    assert.strictEqual(absent.outcome, "unchanged");
    assert.deepEqual(
      absent.result.relations.map((entry) => entry.outcome),
      ["already_absent"],
    );

    for (const invalid of [
      {
        operationId: "related-same",
        sourceRef,
        relatedRef: sourceRef,
        reason: "invalid_combination",
      },
      {
        operationId: "related-cross-library",
        sourceRef,
        relatedRef: { libraryId: source.libraryID + 1, key: related.key },
        reason: "invalid_combination",
      },
    ]) {
      const error = await expectBrokerError(
        execute({
          operation: "item.addRelated",
          operationId: invalid.operationId,
          sourceRef: invalid.sourceRef,
          relatedRefs: [invalid.relatedRef],
        }),
        "invalid_request",
      );
      assert.strictEqual(error.details.reason, invalid.reason);
    }

    const trashed = await createParentItem("Related Outcome Trashed");
    (trashed as any).markDeleted(true);
    const trashedError = await expectBrokerError(
      execute({
        operation: "item.addRelated",
        operationId: "related-trashed",
        sourceRef,
        relatedRefs: [{ libraryId: trashed.libraryID, key: trashed.key }],
      }),
      "invalid_request",
    );
    assert.strictEqual(trashedError.details.field, "relatedRefs");
  });

  for (const targetType of [
    "journalArticle",
    "note",
    "attachment",
    "annotation",
  ]) {
    it(`removes ${targetType} with complete native descendant evidence`, async function () {
      const broker = createZoteroHostCapabilityBroker();
      const scope = { ownerId: `native-removal-${targetType}` };
      const target = new Zotero.Item(targetType as any);
      await target.saveTx();
      const descendants: Zotero.Item[] = [];
      if (targetType !== "annotation") {
        const child = new Zotero.Item(
          targetType === "attachment" ? "annotation" : "attachment",
        );
        if (targetType === "note") (child as any).attachmentLinkMode = 4;
        child.parentID = target.id;
        (child as any).deletedFlag = true;
        await child.saveTx();
        descendants.push(child);
        if (targetType === "journalArticle") {
          const annotation = new Zotero.Item("annotation" as any);
          annotation.parentID = child.id;
          (annotation as any).deletedFlag = true;
          await annotation.saveTx();
          descendants.push(annotation);
        }
      }
      // Native readers reject unsupported target types.
      if (targetType !== "journalArticle")
        (target as any).getNotes = () => {
          throw new Error("unsupported notes reader");
        };
      if (targetType === "attachment" || targetType === "annotation")
        (target as any).getAttachments = () => {
          throw new Error("unsupported attachment reader");
        };
      const input = {
        operation: "item.remove" as const,
        itemRef: { libraryId: target.libraryID, key: target.key },
        disposition: "permanent" as const,
        childPolicy: "cascade" as const,
      };
      const preview = await broker.mutations.preview(input, scope);
      assert.sameMembers(
        (preview.plan.children as any[]).map((child) => child.ref.key),
        descendants.map((child) => child.key),
      );
      if (descendants.length) {
        const rejected = await broker.mutations.execute(
          {
            ...input,
            operationId: "reject-children",
            childPolicy: "reject_if_present",
          },
          scope,
        );
        assert.strictEqual(rejected.outcome, "failed");
        assert.isOk(Zotero.Items.get(target.id));
      }
      const removed = await broker.mutations.execute(
        { ...input, operationId: "cascade" },
        scope,
      );
      assert.strictEqual(removed.outcome, "committed");
      assert.lengthOf(removed.receipt!.changes, descendants.length + 1);
      for (const item of [target, ...descendants])
        assert.isUndefined(Zotero.Items.get(item.id));
    });
  }

  it("keeps URL attachments as leaves and propagates supported child-reader failures", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const attachment = new Zotero.Item("attachment");
    (attachment as any).attachmentLinkMode = 3;
    await attachment.saveTx();
    (attachment as any).getAnnotations = () => {
      throw new Error("unsupported annotation reader");
    };
    const preview = await broker.mutations.preview(
      {
        operation: "item.remove",
        itemRef: { libraryId: attachment.libraryID, key: attachment.key },
        disposition: "permanent",
        childPolicy: "cascade",
      },
      { ownerId: "url-leaf" },
    );
    assert.deepEqual(preview.plan.children, []);
    const parent = await createParentItem("Reader failure");
    const failure = new Error("native child read failed");
    (parent as any).getNotes = () => {
      throw failure;
    };
    try {
      await broker.mutations.preview(
        {
          operation: "item.remove",
          itemRef: { libraryId: parent.libraryID, key: parent.key },
          disposition: "permanent",
          childPolicy: "cascade",
        },
        { ownerId: "reader-failure" },
      );
      assert.fail("expected child read failure");
    } catch (error) {
      assert.strictEqual(error, failure);
    }
    assert.isOk(Zotero.Items.get(parent.id));
  });

  it("executes permanent item and collection removals only against complete preview evidence", async function () {
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "destructive-execute" };
    const parent = await createParentItem("Permanent Removal Parent");
    const note = new Zotero.Item("note");
    note.parentID = parent.id;
    note.setNote("<p>remove me</p>");
    await note.saveTx();
    const itemPreview = await (broker.mutations.preview as any)(
      {
        operation: "item.remove",
        itemRef: { libraryId: parent.libraryID, key: parent.key },
        disposition: "permanent",
        childPolicy: "cascade",
      },
      scope,
    );
    const removedItem = await (broker.mutations.execute as any)(
      {
        operation: "item.remove",
        operationId: "permanent-item-remove",
        itemRef: { libraryId: parent.libraryID, key: parent.key },
        disposition: "permanent",
        childPolicy: "cascade",
      },
      scope,
    );
    assert.strictEqual(removedItem.outcome, "committed");
    assert.lengthOf(removedItem.receipt.changes, 2);
    assert.isUndefined(Zotero.Items.get(parent.id));
    assert.isUndefined(Zotero.Items.get(note.id));

    const member = await createParentItem("Collection Removal Member");
    const collection = await createCollection("Collection Removal Root");
    const child = await createCollection("Collection Removal Child");
    (child as any).parentID = collection.id;
    await child.saveTx();
    member.addToCollection(collection.id);
    await member.saveTx();
    const collectionPreview = await (broker.mutations.preview as any)(
      {
        operation: "collection.remove",
        collectionRef: {
          libraryId: collection.libraryID,
          key: collection.key,
        },
        childPolicy: "cascade",
      },
      scope,
    );
    const removedCollection = await (broker.mutations.execute as any)(
      {
        operation: "collection.remove",
        operationId: "permanent-collection-remove",
        collectionRef: {
          libraryId: collection.libraryID,
          key: collection.key,
        },
        childPolicy: "cascade",
      },
      scope,
    );
    assert.strictEqual(removedCollection.outcome, "committed");
    assert.isUndefined(Zotero.Collections.get(collection.id));
    assert.isUndefined(Zotero.Collections.get(child.id));
    assert.isOk(Zotero.Items.get(member.id));
    assert.notInclude(member.getCollections(), collection.id);
  });

  it("builds complete read-only plans for the three destructive preview operations", async function () {
    const item = await createParentItem("Preview Type Change");
    const removable = await createParentItem("Preview Item Removal");
    const note = new Zotero.Item("note");
    note.parentID = removable.id;
    note.setNote("<p>child</p>");
    await note.saveTx();
    const collection = await createCollection("Preview Collection Removal");
    const childCollection = await createCollection("Preview Child Collection");
    (childCollection as any).parentID = collection.id;
    await childCollection.saveTx();
    removable.addToCollection(collection.id);
    await removable.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "preview-owner" };
    const cases = [
      {
        operation: "item.changeType",
        request: {
          operation: "item.changeType",
          itemRef: { libraryId: item.libraryID, key: item.key },
          targetItemType: "book",
          incompatibleData: "move_to_extra",
        },
        assertPlan(plan: any) {
          assert.strictEqual(plan.itemRef.key, item.key);
          assert.strictEqual(plan.sourceItemType, "journalArticle");
          assert.strictEqual(plan.targetItemType, "book");
          assert.isObject(plan);
        },
      },
      {
        operation: "item.remove",
        request: {
          operation: "item.remove",
          itemRef: { libraryId: removable.libraryID, key: removable.key },
          disposition: "permanent",
          childPolicy: "cascade",
        },
        assertPlan(plan: any) {
          assert.isObject(plan);
        },
      },
      {
        operation: "collection.remove",
        request: {
          operation: "collection.remove",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          childPolicy: "cascade",
        },
        assertPlan(plan: any) {
          assert.isObject(plan);
        },
      },
    ] as const;

    for (const testCase of cases) {
      const preview = await (broker.mutations.preview as any)(
        testCase.request,
        scope,
      );
      assert.strictEqual(preview.schema, "zotero-agents.mutation-preview.v1");
      assert.strictEqual(preview.operation, testCase.operation);
      assert.match(preview.domainPlanDigest, /^sha256:/);
      assert.notProperty(preview, "token");
      testCase.assertPlan(preview.plan);
      assertStrictJsonValue(preview);
    }

    assert.strictEqual(item.itemType, "journalArticle");
    assert.isOk(Zotero.Items.get(removable.id));
    assert.isOk(Zotero.Collections.get(collection.id));
  });

  it("keeps public preview authority-free and binds private preparation to caller scope", async function () {
    const item = await createParentItem("Preview Token Basis");
    const broker = createZoteroHostCapabilityBroker();
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const ref = { libraryId: item.libraryID, key: item.key };
    const previewRequest = {
      operation: "item.changeType",
      itemRef: ref,
      targetItemType: "book",
      incompatibleData: "move_to_extra",
    };
    const preview = await (broker.mutations.preview as any)(previewRequest, {
      ownerId: "preview-owner-a",
    });
    assert.notProperty(preview, "token");
    assert.notProperty(preview, "expectedRevision");

    const input: MutationRequestByOperation["item.changeType"] = {
      ...previewRequest,
      operationId: "private-preparation-scope",
    };
    const preparation = await trusted.prepare({
      input,
      scope: { ownerId: "preview-owner-a" },
    });
    assert.strictEqual(preparation.state, "prepared");
    if (preparation.state !== "prepared") assert.fail("expected preparation");
    try {
      await trusted.execute({
        input,
        scope: { ownerId: "preview-owner-b" },
        prepared: preparation.prepared,
      });
      assert.fail("expected private preparation scope rejection");
    } catch (error) {
      assert.instanceOf(error, MutationAuthorityExecutionError);
      assert.strictEqual(
        (error as MutationAuthorityExecutionError).code,
        "conflict",
      );
    }
  });

  it("rejects a destructive preview instead of returning a truncated plan", async function () {
    configureZoteroHostMutationRuntimeForTests({ maxPreviewTargets: 2 } as any);
    const parent = await createParentItem("Preview Hard Limit");
    for (let index = 0; index < 3; index += 1) {
      const note = new Zotero.Item("note");
      note.parentID = parent.id;
      note.setNote(`<p>child ${index}</p>`);
      await note.saveTx();
    }
    try {
      await (createZoteroHostCapabilityBroker().mutations.preview as any)(
        {
          operation: "item.remove",
          itemRef: { libraryId: parent.libraryID, key: parent.key },
          disposition: "permanent",
          childPolicy: "cascade",
        },
        { ownerId: "preview-limit" },
      );
      assert.fail("expected the complete-plan hard limit to reject preview");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "resource_limited",
      );
    }
    assert.isOk(Zotero.Items.get(parent.id));
  });

  it("completes snapshots with linked URLs and counts annotations on every file attachment kind", async function () {
    const parent = await createParentItem("Snapshot Mixed Attachments");
    for (const [linkMode, contentType] of [
      [0, "application/pdf"],
      [1, "text/html"],
      [2, "image/png"],
      [3, "text/html"],
    ] as const) {
      const attachment = new Zotero.Item("attachment");
      attachment.parentID = parent.id;
      (attachment as any).attachmentLinkMode = linkMode;
      attachment.attachmentContentType = contentType;
      await attachment.saveTx();
      if (linkMode !== 3) {
        const annotation = new Zotero.Item("annotation");
        annotation.parentID = attachment.id;
        (annotation as any).annotationType = "highlight";
        await annotation.saveTx();
      }
    }

    const result =
      await createZoteroHostCapabilityBroker().library.syncSnapshot({
        libraryId: parent.libraryID,
        batchSize: 1,
      });
    assert.strictEqual(result.outcome, "completed");
    assert.lengthOf(result.items, 1);
    assert.deepInclude(result.items[0], {
      attachmentCount: 4,
      annotationCount: 3,
    });
    assert.strictEqual(result.completionEvidence?.totalItems, 1);
    assertStrictJsonValue(result);
  });

  it("fails snapshots without completion evidence when a file attachment annotation read fails", async function () {
    const parent = await createParentItem("Snapshot Annotation Read Failure");
    const attachment = new Zotero.Item("attachment");
    attachment.parentID = parent.id;
    (attachment as any).attachmentLinkMode = 0;
    attachment.attachmentContentType = "application/pdf";
    await attachment.saveTx();
    (attachment as any).getAnnotations = () => {
      throw new Error("synthetic annotation read failure");
    };
    try {
      await createZoteroHostCapabilityBroker().library.syncSnapshot({
        libraryId: parent.libraryID,
      });
      assert.fail("expected the file attachment read to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "execution_failed",
      );
      assert.notProperty(error as object, "completionEvidence");
    }
  });

  it("binds full-snapshot pages to one process, owner, basis, and cursor", async function () {
    let now = Date.parse("2026-08-30T00:00:00.000Z");
    let sequence = 0;
    configureZoteroHostSnapshotRuntimeForTests({
      now: () => now,
      randomId: () => `snapshot-test-${++sequence}`,
    });
    const firstItem = await createParentItem("Snapshot Basis A");
    const secondItem = await createParentItem("Snapshot Basis B");
    const libraryId = firstItem.libraryID;
    const broker = createZoteroHostCapabilityBroker();

    const first = await broker.library.syncSnapshot(
      { libraryId, batchSize: 1 },
      { ownerId: "owner-a" },
    );
    assert.strictEqual(first.schema, "zotero-agents.library-full-index.v1");
    assert.strictEqual(first.outcome, "active");
    assert.strictEqual(first.returned, 1);
    assert.isString(first.snapshotId);
    assert.isString(first.nextCursor);
    assert.notProperty(first, "completionEvidence");
    assertStrictJsonValue(first);

    for (const attempt of [
      {
        ownerId: "owner-b",
        snapshotId: first.snapshotId,
        cursor: first.nextCursor,
      },
      {
        ownerId: "owner-a",
        snapshotId: first.snapshotId,
        cursor: "foreign-cursor",
      },
    ]) {
      try {
        await broker.library.syncSnapshot(
          {
            libraryId,
            batchSize: 1,
            snapshotId: attempt.snapshotId,
            cursor: attempt.cursor,
          },
          { ownerId: attempt.ownerId },
        );
        assert.fail("expected the foreign snapshot continuation to fail");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        assert.include(
          ["invalid_ref", "conflict"],
          (error as ZoteroHostCapabilityError).code,
        );
      }
    }

    now += 30 * 60 * 1000 + 1;
    try {
      await broker.library.syncSnapshot(
        {
          libraryId,
          batchSize: 1,
          snapshotId: first.snapshotId,
          cursor: first.nextCursor,
        },
        { ownerId: "owner-a" },
      );
      assert.fail("expected an expired snapshot to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "invalid_ref",
      );
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).details.reason,
        "expired",
      );
    }

    resetZoteroHostSnapshotRuntimeForTests();
    try {
      await createZoteroHostCapabilityBroker().library.syncSnapshot(
        {
          libraryId,
          batchSize: 1,
          snapshotId: first.snapshotId,
          cursor: first.nextCursor,
        },
        { ownerId: "owner-a" },
      );
      assert.fail("expected a prior-process snapshot to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "invalid_ref",
      );
    }

    assert.notStrictEqual(firstItem.key, secondItem.key);
  });

  it("issues completion evidence only after the fixed snapshot basis is fully delivered", async function () {
    configureZoteroHostSnapshotRuntimeForTests({
      randomId: (() => {
        let sequence = 0;
        return () => `snapshot-complete-${++sequence}`;
      })(),
    });
    const firstItem = await createParentItem("Snapshot Complete A");
    const secondItem = await createParentItem("Snapshot Complete B");
    const broker = createZoteroHostCapabilityBroker();
    const first = await broker.library.syncSnapshot(
      { libraryId: firstItem.libraryID, batchSize: 1 },
      { ownerId: "completion-owner" },
    );
    assert.strictEqual(first.outcome, "active");

    const completed = await broker.library.syncSnapshot(
      {
        libraryId: firstItem.libraryID,
        batchSize: 1,
        snapshotId: first.snapshotId,
        cursor: first.nextCursor,
      },
      { ownerId: "completion-owner" },
    );
    assert.strictEqual(completed.outcome, "completed");
    assert.isFalse(completed.hasMore);
    assert.isNull(completed.nextCursor);
    assert.deepInclude(completed.completionEvidence, {
      snapshotId: first.snapshotId,
      libraryId: firstItem.libraryID,
      scope: "top-level-regular",
      totalItems: 2,
      totalBatches: 2,
      order: "stable_identity",
    });
    assert.match(completed.completionEvidence?.contentDigest || "", /^sha256:/);
    assertStrictJsonValue(completed);

    await brokerMutationPrimitives.parent.updateFields(secondItem, {
      title: "Snapshot Complete B changed after capture",
    });
    try {
      await broker.library.syncSnapshot(
        {
          libraryId: firstItem.libraryID,
          batchSize: 1,
          snapshotId: first.snapshotId,
          cursor: first.nextCursor,
        },
        { ownerId: "completion-owner" },
      );
      assert.fail("expected a consumed terminal snapshot to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.notProperty(error as object, "completionEvidence");
    }
  });

  it("fails a changed basis and the one-million-item hard cap without completion evidence", async function () {
    configureZoteroHostSnapshotRuntimeForTests({ maxItems: 2 });
    const firstItem = await createParentItem("Snapshot Bound A");
    await createParentItem("Snapshot Bound B");
    await createParentItem("Snapshot Bound C");
    const broker = createZoteroHostCapabilityBroker();
    try {
      await broker.library.syncSnapshot(
        { libraryId: firstItem.libraryID },
        { ownerId: "bounded-owner" },
      );
      assert.fail("expected the snapshot item cap to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      const brokerError = error as ZoteroHostCapabilityError;
      assert.strictEqual(brokerError.code, "resource_limited");
      assert.deepInclude(brokerError.details, {
        resource: "items",
        limit: 2,
      });
      assert.notProperty(brokerError as object, "completionEvidence");
    }

    resetZoteroHostSnapshotRuntimeForTests();
    const stableFirst =
      await createZoteroHostCapabilityBroker().library.syncSnapshot(
        { libraryId: firstItem.libraryID, batchSize: 1 },
        { ownerId: "basis-owner" },
      );
    const remainingKey =
      stableFirst.items[0]?.ref.key === firstItem.key
        ? (
            await createZoteroHostCapabilityBroker().library.listItems({
              libraryId: firstItem.libraryID,
              limit: 10,
            })
          ).items.find((item) => item.ref.key !== firstItem.key)?.ref.key
        : firstItem.key;
    const remaining = remainingKey
      ? Zotero.Items.getByLibraryAndKey(firstItem.libraryID, remainingKey)
      : null;
    assert.isOk(remaining);
    await brokerMutationPrimitives.parent.updateFields(remaining!, {
      title: "Changed basis",
    });
    try {
      await createZoteroHostCapabilityBroker().library.syncSnapshot(
        {
          libraryId: firstItem.libraryID,
          batchSize: 1,
          snapshotId: stableFirst.snapshotId,
          cursor: stableFirst.nextCursor,
        },
        { ownerId: "basis-owner" },
      );
      assert.fail("expected a changed captured revision to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual((error as ZoteroHostCapabilityError).code, "conflict");
      assert.notProperty(error as object, "completionEvidence");
    }
  });

  it("yields the event loop during snapshot capture without publishing canceled completion", async function () {
    for (let index = 0; index < 101; index += 1) {
      await createParentItem(`Snapshot yield ${index}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 0);
    try {
      await expectBrokerError(
        createZoteroHostCapabilityBroker().library.syncSnapshot(
          { libraryId: Zotero.Libraries.userLibraryID },
          { ownerId: "snapshot-yield-test" },
          { signal: controller.signal },
        ),
        "canceled",
      );
    } finally {
      clearTimeout(timer);
    }
  });

  it("rejects same-count content changes during snapshot capture", async function () {
    const items = [];
    for (let index = 0; index < 101; index++)
      items.push(await createParentItem(`Capture ${index}`));
    const base = createMockZoteroLibraryPageQueryAdapter();
    let changed = false;
    setZoteroLibraryPageQueryAdapterForTests({
      async queryAsync(sql, params, context) {
        if (!changed && context.kind === "page" && context.afterItemId > 0) {
          changed = true;
          await brokerMutationPrimitives.parent.updateFields(items[50], {
            title: "Changed after capture started",
          });
        }
        return base.queryAsync(sql, params, context);
      },
      hydrateItems: base.hydrateItems,
    });
    try {
      await createZoteroHostCapabilityBroker().library.syncSnapshot({
        libraryId: items[0].libraryID,
        batchSize: 1,
      });
      assert.fail("expected capture basis failure");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual((error as ZoteroHostCapabilityError).code, "conflict");
      assert.notProperty(error as object, "completionEvidence");
    }
  });

  it("fails snapshot delivery without completion evidence when a tag read fails", async function () {
    const item = await createParentItem("Snapshot Tag Failure");
    const originalGetTags = item.getTags;
    (item as any).getTags = () => {
      throw new Error("tag read failed");
    };
    try {
      await withWorkflowLibraryItemSnapshot(
        { libraryId: item.libraryID, batchSize: 1 },
        {},
        () => undefined,
      );
      assert.fail("expected snapshot delivery to fail closed");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.include(
        ["execution_failed", "resource_limited"],
        (error as ZoteroHostCapabilityError).code,
      );
      assert.notProperty(error as object, "completionEvidence");
    } finally {
      (item as any).getTags = originalGetTags;
    }

    const recovered = await withWorkflowLibraryItemSnapshot(
      { libraryId: item.libraryID, batchSize: 1 },
      {},
      () => undefined,
    );
    assert.strictEqual(recovered.outcome, "completed");
    assert.isOk(recovered.completionEvidence);
  });

  it("drives withItemSnapshot through the broker injected into the workflow host", async function () {
    const syncCalls: Array<Record<string, unknown>> = [];
    const controls: unknown[] = [];
    const control = { signal: new AbortController().signal };
    const cancelCalls: string[] = [];
    const activePage = {
      schema: "zotero-agents.library-snapshot.v1",
      snapshotId: "snapshot-stub",
      libraryId: 1,
      batchSize: 1,
      batchIndex: 0,
      items: [],
      outcome: "active",
      nextCursor: "cursor-stub",
      deliveredItems: 0,
      deliveredBatches: 1,
    };
    const completedPage = {
      ...activePage,
      batchIndex: 1,
      outcome: "completed",
      nextCursor: null,
      deliveredBatches: 2,
      completionEvidence: { snapshotId: "snapshot-stub" },
    };
    const stubBroker = {
      library: {
        syncSnapshot: async (
          request: Record<string, unknown>,
          _scope: unknown,
          receivedControl: unknown,
        ) => {
          syncCalls.push(request);
          controls.push(receivedControl);
          return request.cursor ? completedPage : activePage;
        },
        cancelSnapshot: (snapshotId: string) => {
          cancelCalls.push(snapshotId);
          return { outcome: "canceled" };
        },
      },
    };
    const withItemSnapshot = createWorkflowLibraryItemSnapshotApi(
      stubBroker as any,
    );
    const batchIndexes: number[] = [];
    const completed = await withItemSnapshot(
      { libraryId: 1, batchSize: 1 },
      control,
      async (batch) => {
        batchIndexes.push(batch.batchIndex);
      },
    );
    assert.strictEqual(completed.outcome, "completed");
    assert.lengthOf(syncCalls, 2);
    assert.isTrue(controls.every((received) => received === control));
    assert.deepEqual(batchIndexes, [0, 1]);
    assert.isEmpty(cancelCalls);

    const failing = createWorkflowLibraryItemSnapshotApi(stubBroker as any);
    try {
      await failing({ libraryId: 1, batchSize: 1 }, {}, async () => {
        throw new Error("callback failed");
      });
      assert.fail("expected callback failure to propagate");
    } catch (error) {
      assert.strictEqual((error as Error).message, "callback failed");
    }
    assert.deepEqual(cancelCalls, ["snapshot-stub"]);

    const item = await createParentItem("Host Api Snapshot Item");
    const hostApi = createWorkflowHostApi();
    const viaHost = await hostApi.library.withItemSnapshot(
      { libraryId: item.libraryID, batchSize: 1 },
      {},
      () => undefined,
    );
    assert.strictEqual(viaHost.outcome, "completed");
    assert.isOk(viaHost.completionEvidence);
  });

  it("keeps Workflow snapshot callbacks serial and returns no evidence after cancellation", async function () {
    const firstItem = await createParentItem("Workflow Snapshot A");
    await createParentItem("Workflow Snapshot B");
    let activeCallbacks = 0;
    let maximumCallbacks = 0;
    const completed = await withWorkflowLibraryItemSnapshot(
      { libraryId: firstItem.libraryID, batchSize: 1 },
      {},
      async () => {
        activeCallbacks += 1;
        maximumCallbacks = Math.max(maximumCallbacks, activeCallbacks);
        await Promise.resolve();
        activeCallbacks -= 1;
      },
    );
    assert.strictEqual(maximumCallbacks, 1);
    assert.strictEqual(completed.outcome, "completed");
    assert.isOk(completed.completionEvidence);

    const controller = new AbortController();
    let callbacks = 0;
    const canceled = await withWorkflowLibraryItemSnapshot(
      { libraryId: firstItem.libraryID, batchSize: 1 },
      { signal: controller.signal },
      async () => {
        callbacks += 1;
        controller.abort();
      },
    );
    assert.strictEqual(callbacks, 1);
    assert.strictEqual(canceled.outcome, "canceled");
    assert.notProperty(canceled, "completionEvidence");
    assertStrictJsonValue(canceled);
  });

  it("uses snapshot batch defaults and rejects batches above the fixed maximum", async function () {
    const item = await createParentItem("Snapshot Batch Bounds");
    const broker = createZoteroHostCapabilityBroker();
    const defaultPage = await broker.library.syncSnapshot(
      { libraryId: item.libraryID },
      { ownerId: "default-batch" },
    );
    assert.strictEqual(defaultPage.batchSize, 500);

    try {
      await broker.library.syncSnapshot(
        { libraryId: item.libraryID, batchSize: 1001 },
        { ownerId: "oversized-batch" },
      );
      assert.fail("expected an oversized snapshot batch to fail");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      assert.strictEqual(
        (error as ZoteroHostCapabilityError).code,
        "resource_limited",
      );
      assert.deepInclude((error as ZoteroHostCapabilityError).details, {
        resource: "items",
        limit: 1000,
        observed: 1001,
      });
    }
  });

  it("returns all local creators up to the per-item limit and rejects overflow", async function () {
    const item = await createParentItem("Large collaboration");
    const ref = { libraryId: item.libraryID, key: item.key };
    const creators = Array.from({ length: 1001 }, (_, index) => ({
      creatorType: "author",
      name: `Creator ${index}`,
    }));
    const broker = createZoteroHostCapabilityBroker();
    item.setCreators(creators.slice(0, 1000));
    await item.saveTx();
    const detail = await broker.library.getItemDetail(ref);
    if (detail.kind !== "regular") assert.fail("expected regular detail");
    assert.equal(detail.item.creators.length, 1000);
    assert.include(detail.item.creators[999], { name: "Creator 999" });
    item.setCreators(creators);
    await item.saveTx();
    const error = await expectBrokerError(
      broker.library.getItemDetail(ref),
      "resource_limited",
    );
    assert.deepEqual(error.details, {
      resource: "entries",
      limit: 1000,
      observed: 1001,
    });
  });

  it("keeps the canonical broker portable and strict JSON-safe", async function () {
    const item = await createParentItem("Strict Broker DTO");
    item.setCreators([
      {
        firstName: "Ada",
        lastName: "Lovelace",
        creatorType: "author",
      },
      { name: "Analytical Engine Society", creatorType: "contributor" },
    ]);
    await item.saveTx();
    const collection = await createCollection("Strict Broker Collection");
    await nativeFixtureMutations.collection.add(item, collection);
    const broker = createZoteroHostCapabilityBroker();
    const itemRef = { libraryId: item.libraryID, key: item.key };

    assert.deepEqual(Object.keys(broker.context).sort(), [
      "getCurrentView",
      "getSelectedItems",
    ]);
    assert.deepEqual(Object.keys(broker.navigation).sort(), [
      "focusZotero",
      "openItem",
      "openReaderLocation",
      "revealItems",
      "selectCollection",
      "selectLibraryView",
      "selectSavedSearch",
    ]);

    const detail = await broker.library.getItemDetail(itemRef);
    assert.strictEqual(detail.kind, "regular");
    if (detail.kind !== "regular") assert.fail("expected regular detail");
    assert.deepEqual(detail.item.collectionRefs, [
      { libraryId: collection.libraryID, key: collection.key },
    ]);
    assert.deepEqual(detail.item.creators, [
      {
        representation: "two_field",
        creatorType: "author",
        firstName: "Ada",
        lastName: "Lovelace",
      },
      {
        representation: "single_field",
        creatorType: "contributor",
        name: "Analytical Engine Society",
      },
    ]);
    assertStrictJsonValue(detail);

    try {
      await broker.library.getNoteDetail(item as never, { format: "text" });
      assert.fail("expected a portable-ref error");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      const brokerError = error as ZoteroHostCapabilityError;
      assert.strictEqual(brokerError.code, "invalid_ref");
      assert.deepEqual(brokerError.details, {
        kind: "note",
        reason: "invalid_shape",
      });
      assertStrictJsonValue(brokerError.details);
    }
  });

  it("accepts only canonical portable refs at the Broker seam", async function () {
    const item = await createParentItem("Portable Broker Ref");
    const broker = createZoteroHostCapabilityBroker();

    assert.strictEqual(
      (
        await broker.library.getItemDetail({
          libraryId: item.libraryID,
          key: item.key,
        })
      ).item.ref.key,
      item.key,
    );

    const invalidRefs: Array<{ label: string; value: unknown }> = [
      { label: "numeric item id", value: item.id },
      { label: "bare key", value: item.key },
      {
        label: "legacy libraryID spelling",
        value: { libraryID: item.libraryID, key: item.key },
      },
      { label: "missing library", value: { key: item.key } },
      {
        label: "non-finite library",
        value: { libraryId: Number.NaN, key: item.key },
      },
      {
        label: "non-canonical key",
        value: { libraryId: item.libraryID, key: "bad:key" },
      },
      { label: "raw Zotero item", value: item },
    ];

    for (const testCase of invalidRefs) {
      try {
        await broker.library.getItemDetail(testCase.value as never);
        assert.fail(`expected ${testCase.label} to be rejected`);
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError, testCase.label);
        const brokerError = error as ZoteroHostCapabilityError;
        assert.strictEqual(brokerError.code, "invalid_ref", testCase.label);
        assert.deepEqual(
          Object.keys(brokerError.details).sort(),
          ["kind", "reason"],
          testCase.label,
        );
        assertWorkflowHostStrictJsonValue(brokerError.details);
      }
    }
  });

  it("returns complete canonical category reads and portable exports", async function () {
    const parent = await createParentItem("Canonical Read Parent");
    await brokerMutationPrimitives.tag.add(parent, ["canonical:read"]);
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<div><p>Canonical note body</p></div>",
    });
    (note as any).version = 2;

    const attachment = new Zotero.Item("attachment");
    (attachment as any).parentItemID = parent.id;
    (attachment as any).version = 3;
    (attachment as any).attachmentLinkMode = 0;
    (attachment as any).fileSize = 1234;
    attachment.setField("title", "Canonical PDF");
    attachment.setField("contentType", "application/pdf");
    (attachment as any).setFilePath("/tmp/canonical-read.pdf");
    await attachment.saveTx();

    const annotation = new Zotero.Item("annotation");
    (annotation as any).parentItemID = attachment.id;
    (annotation as any).version = 4;
    (annotation as any).dateAdded = "2026-04-27T01:00:00.000Z";
    (annotation as any).dateModified = "2026-04-27T02:00:00.000Z";
    (annotation as any).annotationType = "highlight";
    (annotation as any).annotationText = "Canonical annotation";
    (annotation as any).annotationComment = "A comment";
    (annotation as any).annotationSortIndex = "00001";
    (annotation as any).annotationPosition = JSON.stringify({ pageIndex: 0 });
    await annotation.saveTx();
    (attachment as any).getAnnotations = () => [annotation.id];

    const broker = createZoteroHostCapabilityBroker();
    const payloadWrite = await broker.notes.upsertPayload(
      {
        operationId: "canonical-read-payload",
        noteRef: { libraryId: note.libraryID, key: note.key },
        payload: {
          payloadType: "canonical-json",
          noteKind: "test",
          schemaVersion: "canonical.v1",
          format: "json",
          value: { schema: "canonical.v1", value: 7 },
        },
      },
      { ownerId: "canonical-read-test" },
    );
    assert.strictEqual(payloadWrite.outcome, "committed");

    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    const noteRef = { libraryId: note.libraryID, key: note.key };
    const attachmentRef = {
      libraryId: attachment.libraryID,
      key: attachment.key,
    };
    const annotationRef = {
      libraryId: annotation.libraryID,
      key: annotation.key,
    };

    const regularDetail = await broker.library.getItemDetail(parentRef);
    const noteDetail = await broker.library.getItemDetail(noteRef);
    const attachmentDetail = await broker.library.getItemDetail(attachmentRef);
    const annotationDetail = await broker.library.getItemDetail(annotationRef);
    assert.strictEqual(regularDetail.kind, "regular");
    if (regularDetail.kind === "regular") {
      assert.deepEqual(regularDetail.item.childCounts, {
        notes: 1,
        attachments: 1,
        annotations: 1,
      });
    }
    assert.strictEqual(noteDetail.kind, "note");
    assert.strictEqual(attachmentDetail.kind, "attachment");
    assert.strictEqual(annotationDetail.kind, "annotation");

    const notes = await broker.library.getItemNotes(parentRef);
    assert.deepEqual(
      notes.notes.map((entry) => entry.ref),
      [noteRef],
    );
    assert.include(
      (await broker.library.getNoteDetail(noteRef, { format: "text" })).content,
      "Canonical note body",
    );
    const payloads = await broker.library.listNotePayloads(noteRef);
    assert.include(
      payloads.payloads.map((entry) => entry.payloadType),
      "canonical-json",
    );
    assert.strictEqual(payloads.total, null);
    assert.strictEqual(payloads.returned, payloads.payloads.length);
    await expectBrokerError(
      broker.library.listNotePayloads(noteRef, { cursor: "damaged!" }),
      "invalid_request",
    );
    const payload = await broker.library.getNotePayload(noteRef, {
      payloadType: "canonical-json",
    });
    assert.deepEqual(payload.value, { schema: "canonical.v1", value: 7 });

    const attachments = await broker.library.getItemAttachments(parentRef);
    assert.deepEqual(
      attachments.attachments.map((entry) => entry.ref),
      [attachmentRef],
    );
    assert.strictEqual(attachments.attachments[0].file.state, "available");
    const noteAttachments = await broker.library.getItemAttachments(noteRef);
    assert.lengthOf(noteAttachments.attachments, 1);
    assert.strictEqual(noteAttachments.attachments[0].role, "note_payload");
    const annotations = await broker.library.listAnnotations(parentRef);
    assert.deepEqual(
      annotations.annotations.map((entry) => entry.ref),
      [annotationRef],
    );
    assert.deepEqual(annotations.annotations[0].attachmentRef, attachmentRef);
    assert.deepEqual(annotations.annotations[0].itemRef, parentRef);

    const portable = await broker.library.exportPortableItems([parentRef]);
    assert.strictEqual(
      portable[0].schema,
      "zotero-agents.portable-regular-item.v1",
    );
    assert.deepEqual(portable[0].tags, ["canonical:read"]);
    assertStrictJsonValue({
      regularDetail,
      noteDetail,
      attachmentDetail,
      annotationDetail,
      notes,
      payloads,
      payload,
      attachments,
      annotations,
      portable,
    });
  });

  it("treats downloaded web attachments as readable literature sources", async function () {
    const parent = await createParentItem("Downloaded Web Source Parent");
    const root = await mkTempDir("stored-url-literature-source");
    const storedPath = joinPath(root, "nested", "downloaded.pdf");
    await writeUtf8(storedPath, "%PDF downloaded web source");
    const stored = new Zotero.Item("attachment") as Zotero.Item & {
      attachmentLinkMode: number;
    };
    stored.parentItemID = parent.id;
    stored.attachmentLinkMode = 1;
    stored.setField("title", "Downloaded web PDF");
    stored.setField("contentType", "application/pdf");
    stored.setFilePath(storedPath);
    await stored.saveTx();

    const unavailable = new Zotero.Item("attachment") as Zotero.Item & {
      attachmentLinkMode: number;
    };
    unavailable.parentItemID = parent.id;
    unavailable.attachmentLinkMode = 1;
    unavailable.setField("title", "Undownloaded web PDF");
    unavailable.setField("contentType", "application/pdf");
    await unavailable.saveTx();

    const linked = new Zotero.Item("attachment") as Zotero.Item & {
      attachmentLinkMode: number;
    };
    linked.parentItemID = parent.id;
    linked.attachmentLinkMode = 3;
    linked.setField("title", "Linked web page");
    linked.setField("url", "https://example.test/paper");
    linked.setFilePath(storedPath);
    await linked.saveTx();

    const parentRef = { libraryId: parent.libraryID, key: parent.key };
    const storedRef = { libraryId: stored.libraryID, key: stored.key };
    const unavailableRef = {
      libraryId: unavailable.libraryID,
      key: unavailable.key,
    };
    const linkedRef = { libraryId: linked.libraryID, key: linked.key };
    const broker = createZoteroHostCapabilityBroker();
    try {
      const storedDetail = await broker.library.getItemDetail(storedRef);
      const unavailableDetail =
        await broker.library.getItemDetail(unavailableRef);
      const linkedDetail = await broker.library.getItemDetail(linkedRef);
      assert.strictEqual(storedDetail.kind, "attachment");
      assert.strictEqual(unavailableDetail.kind, "attachment");
      assert.strictEqual(linkedDetail.kind, "attachment");
      if (storedDetail.kind !== "attachment") assert.fail("expected stored");
      if (unavailableDetail.kind !== "attachment")
        assert.fail("expected unavailable");
      if (linkedDetail.kind !== "attachment") assert.fail("expected linked");
      assert.deepEqual(storedDetail.item.file, {
        state: "available",
        path: storedPath,
        sizeBytes: 0,
        modifiedAt: null,
      });
      assert.deepEqual(unavailableDetail.item.file, { state: "missing" });
      assert.deepEqual(linkedDetail.item.file, { state: "not_applicable" });

      const fileStates: Record<string, typeof storedDetail.item.file> = {};
      let cursor: string | undefined;
      let returned = 0;
      do {
        const page = await broker.library.getItemAttachments(parentRef, {
          limit: 1,
          ...(cursor ? { cursor } : {}),
        });
        assert.strictEqual(page.returned, page.attachments.length);
        assert.strictEqual(page.total, 3);
        returned += page.returned;
        for (const attachment of page.attachments) {
          fileStates[attachment.ref.key] = attachment.file;
        }
        cursor = page.nextCursor || undefined;
        if (!page.hasMore) break;
      } while (cursor);
      assert.strictEqual(returned, 3);
      assert.deepEqual(fileStates[storedRef.key], storedDetail.item.file);
      assert.deepEqual(
        fileStates[unavailableRef.key],
        unavailableDetail.item.file,
      );
      assert.deepEqual(fileStates[linkedRef.key], linkedDetail.item.file);

      const mutation = await broker.attachments.updateMetadata(
        {
          operationId: "stored-url-receipt-file-state",
          attachmentRef: storedRef,
          patch: { title: "Downloaded web PDF receipt" },
        },
        { ownerId: "stored-url-receipt-test" },
      );
      assert.strictEqual(mutation.outcome, "committed");
      if (mutation.outcome !== "committed")
        assert.fail("expected attachment update");
      assert.strictEqual(mutation.result.attachment.file.state, "available");

      const loaded = await loadWorkflowManifests("workflows_builtin", {
        workflowSourceKind: "builtin",
      });
      assert.isEmpty(loaded.errors);
      const workflow = loaded.workflows.find(
        (candidate) => candidate.manifest.id === "literature-analysis",
      );
      if (!workflow) assert.fail("literature-analysis workflow not loaded");
      const fromParent = await planWorkflowExecutionUnits({
        workflow,
        selectionContext: lockSelection([
          { kind: "parent", itemType: parent.itemType, ref: parentRef },
        ]),
      });
      const fromAttachment = await planWorkflowExecutionUnits({
        workflow,
        selectionContext: lockSelection([
          {
            kind: "attachment",
            itemType: "attachment",
            ref: storedRef,
            filename: "downloaded.pdf",
            contentType: "application/pdf",
          },
        ]),
      });
      for (const planned of [fromParent, fromAttachment]) {
        assert.lengthOf(planned.units, 1);
        assert.deepEqual(planned.units[0].targetParentRef, parentRef);
        assert.deepEqual(
          planned.units[0].selectionContext.items.map((item) => ({
            ref: item.ref,
            fileState: item.fileState,
          })),
          [{ ref: storedRef, fileState: "available" }],
        );
      }
    } finally {
      await removeRuntimePath(root);
    }
  });

  it("keeps payload continuation through empty candidates and rejects stale content", async function () {
    const parent = await createParentItem("Payload scan parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<p>Payload</p>",
    });
    const noteRef = { libraryId: note.libraryID, key: note.key };
    const temp = await mkTempDir("payload-page");
    const ordinaryPath = joinPath(temp, "ordinary.txt");
    await writeUtf8(ordinaryPath, "ordinary non-payload bytes");
    const ordinary = new Zotero.Item("attachment");
    (ordinary as any).parentItemID = note.id;
    (ordinary as any).setFilePath(ordinaryPath);
    await ordinary.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    try {
      const write = await broker.notes.upsertPayload(
        {
          operationId: "payload-page-write",
          noteRef,
          payload: {
            payloadType: "page-json",
            noteKind: "test",
            schemaVersion: "page.v1",
            format: "json",
            value: { answer: 42 },
          },
        },
        { ownerId: "payload-page-test" },
      );
      assert.strictEqual(write.outcome, "committed");
      const first = await broker.library.listNotePayloads(noteRef, {
        limit: 1,
      });
      assert.isEmpty(first.payloads);
      assert.isTrue(first.hasMore);
      assert.strictEqual(first.total, null);
      assert.strictEqual(first.scanned, 1);
      const second = await broker.library.listNotePayloads(noteRef, {
        limit: 1,
        cursor: first.nextCursor!,
      });
      assert.deepEqual(
        second.payloads.map((entry) => entry.payloadType),
        ["page-json"],
      );
      await writeUtf8(ordinaryPath, "changed candidate bytes");
      await expectBrokerError(
        broker.library.listNotePayloads(noteRef, {
          limit: 1,
          cursor: first.nextCursor!,
        }),
        "invalid_request",
      );
      await writeUtf8(ordinaryPath, "x".repeat(1024 * 1024 + 1));
      await expectBrokerError(
        broker.library.listNotePayloads(noteRef, { limit: 1 }),
        "resource_limited",
      );
      await removeRuntimePath(ordinaryPath);
      await expectBrokerError(
        broker.library.listNotePayloads(noteRef, { limit: 1 }),
        "execution_failed",
      );
    } finally {
      await removeRuntimePath(temp, { recursive: true });
    }
  });

  it("discovers identically named Saved Searches with portable refs and fixed page bounds", async function () {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      savedSearchID: index + 1,
      key: `S${String(index + 1).padStart(7, "0")}`,
      libraryID: Zotero.Libraries.userLibraryID,
      savedSearchName: "Same name",
    }));
    setZoteroLibrarySourcePageQueryAdapterForTests({
      async queryAsync(_sql, _params, context) {
        if (context.domain !== "saved-searches")
          throw new Error("unexpected domain");
        return context.kind === "count"
          ? [{ total: rows.length }]
          : rows
              .filter(
                (row) => row.savedSearchID > Number(context.position?.id || 0),
              )
              .slice(0, context.limitPlusOne);
      },
      async hydrateItems() {
        throw new Error("Saved Search discovery must not hydrate items");
      },
    });
    const broker = createZoteroHostCapabilityBroker();
    const first = await broker.library.listSavedSearches({});
    assert.strictEqual(first.returned, 25);
    assert.strictEqual(first.limit, 25);
    assert.strictEqual(first.libraryId, Zotero.Libraries.userLibraryID);
    assert.strictEqual(
      new Set(first.savedSearches.map((row) => row.ref.key)).size,
      25,
    );
    const tail = await broker.library.listSavedSearches({
      limit: 100,
      cursor: first.nextCursor!,
    });
    assert.strictEqual(tail.returned, 76);
    assert.isFalse(tail.hasMore);
    await expectBrokerError(
      broker.library.listSavedSearches({ limit: 101 }),
      "resource_limited",
    );
    await expectBrokerError(
      broker.library.listSavedSearches({ cursor: "1" }),
      "invalid_request",
    );
    await expectBrokerError(
      broker.library.listSavedSearches({
        libraryId: 99,
        cursor: first.nextCursor!,
      }),
      "invalid_request",
    );
  });

  it("checks payload ambiguity beyond the first scan page", async function () {
    const parent = await createParentItem("Ambiguous payload parent");
    const html = Array.from({ length: 101 }, (_, index) =>
      renderPayloadBlock({
        payloadType: index === 100 ? "candidate-0" : `candidate-${index}`,
        payload: { value: index },
      }),
    ).join("\n");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: html,
    });
    const broker = createZoteroHostCapabilityBroker();
    await expectBrokerError(
      broker.library.getNotePayload(
        { libraryId: note.libraryID, key: note.key },
        { payloadType: "candidate-0" },
      ),
      "conflict",
    );
  });

  it("serializes native read slices across Broker instances and drops canceled waiters", async function () {
    await createParentItem("Host slice gate item");
    const base = createMockZoteroLibraryPageQueryAdapter();
    let active = 0;
    let maximumActive = 0;
    let queryCount = 0;
    const admittedQueries: string[] = [];
    let releaseFirst: (() => void) | undefined;
    let firstEntered: (() => void) | undefined;
    const entered = new Promise<void>((resolve) => {
      firstEntered = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const adapter: ZoteroLibraryPageQueryAdapter = {
      async queryAsync(sql, params, context) {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        queryCount += 1;
        if (context.kind === "count")
          admittedQueries.push(context.criteria.filter);
        if (queryCount === 1) firstEntered?.();
        await release;
        try {
          return await base.queryAsync(sql, params, context);
        } finally {
          active -= 1;
        }
      },
      hydrateItems: base.hydrateItems,
    };
    setZoteroLibraryPageQueryAdapterForTests(adapter);
    const first = createZoteroHostCapabilityBroker().library.listItems({
      limit: 1,
      filter: "first",
    });
    await entered;
    const controller = new AbortController();
    const second = createZoteroHostCapabilityBroker().library.listItems(
      { limit: 1 },
      { signal: controller.signal },
    );
    controller.abort();
    await expectBrokerError(second, "canceled");
    const third = createZoteroHostCapabilityBroker().library.listItems({
      limit: 1,
      filter: "third",
    });
    const fourth = createZoteroHostCapabilityBroker().library.listItems({
      limit: 1,
      filter: "fourth",
    });
    releaseFirst?.();
    await Promise.all([first, third, fourth]);
    assert.strictEqual(maximumActive, 1);
    assert.strictEqual(queryCount, 6);
    assert.deepEqual(admittedQueries, ["first", "third", "fourth"]);
  });

  it("holds the native slice until an active canceled read settles", async function () {
    await createParentItem("Host slice active cancellation item");
    const base = createMockZoteroLibraryPageQueryAdapter();
    let active = 0;
    let maximumActive = 0;
    let queryCount = 0;
    let releaseFirst: (() => void) | undefined;
    let firstEntered: (() => void) | undefined;
    const entered = new Promise<void>((resolve) => {
      firstEntered = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const adapter: ZoteroLibraryPageQueryAdapter = {
      async queryAsync(sql, params, context) {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        queryCount += 1;
        if (queryCount === 1) firstEntered?.();
        if (queryCount === 1) await release;
        try {
          return await base.queryAsync(sql, params, context);
        } finally {
          active -= 1;
        }
      },
      hydrateItems: base.hydrateItems,
    };
    setZoteroLibraryPageQueryAdapterForTests(adapter);
    const controller = new AbortController();
    let firstSettled = false;
    const first = createZoteroHostCapabilityBroker()
      .library.listItems({ limit: 1 }, { signal: controller.signal })
      .then(
        () => {
          firstSettled = true;
        },
        (error) => {
          firstSettled = true;
          throw error;
        },
      );
    await entered;
    controller.abort();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.isFalse(firstSettled);

    const second = createZoteroHostCapabilityBroker().library.listItems({
      limit: 1,
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.strictEqual(queryCount, 1);

    releaseFirst?.();
    await expectBrokerError(first, "canceled");
    await second;
    assert.strictEqual(maximumActive, 1);
    assert.isAtLeast(queryCount, 3);
  });

  it("lists summaries for notes within the broker 1 MiB budget", async function () {
    const parent = await createParentItem("Long Note Summary Parent");
    const body = "x".repeat(50_001);
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: `<p>${body}</p>`,
    });
    const broker = createZoteroHostCapabilityBroker();

    const result = await broker.library.getItemNotes({
      libraryId: parent.libraryID,
      key: parent.key,
    });

    assert.strictEqual(result.returned, 1);
    assert.strictEqual(result.notes[0]?.ref.key, note.key);
    assert.strictEqual(result.notes[0]?.textLength, body.length);
  });

  it("preserves cancellation when child source queries settle after abort", async function () {
    const parent = await createParentItem("Canceled child page");
    const ref = { libraryId: parent.libraryID, key: parent.key };
    const broker = createZoteroHostCapabilityBroker();
    for (const read of [
      broker.library.getItemNotes,
      broker.library.getItemAttachments,
      broker.library.listAnnotations,
    ]) {
      const controller = new AbortController();
      setZoteroLibrarySourcePageQueryAdapterForTests({
        async queryAsync(_sql, _params, context) {
          controller.abort();
          return context.kind === "count" ? [{ total: 0 }] : [];
        },
        async hydrateItems() {
          assert.fail("an empty canceled source must not hydrate targets");
        },
      });
      await expectBrokerError(
        read(ref, {}, { signal: controller.signal }),
        "canceled",
      );
    }
  });

  it("binds canonical item and collection cursors to normalized criteria", async function () {
    await createParentItem("Canonical Cursor One");
    await createParentItem("Canonical Cursor Two");
    const firstCollection = await createCollection("Canonical Collection One");
    const secondCollection = await createCollection("Canonical Collection Two");
    const broker = createZoteroHostCapabilityBroker();

    const itemPage = await broker.library.listItems({
      filter: "canonical cursor",
      limit: 1,
    });
    assert.isTrue(itemPage.hasMore);
    assert.isString(itemPage.nextCursor);
    assert.deepInclude(itemPage.criteria, {
      libraryId: Zotero.Libraries.userLibraryID,
      filter: "canonical cursor",
      order: "stable_identity",
    });
    await expectBrokerError(
      broker.library.listItems({
        filter: "changed criteria",
        limit: 1,
        cursor: itemPage.nextCursor || undefined,
      }),
      "invalid_request",
    );

    const collectionPage = await broker.library.listCollections({ limit: 1 });
    assert.isTrue(collectionPage.hasMore);
    assert.deepEqual(
      collectionPage.collections.map((entry) => entry.ref.key),
      [firstCollection.key, secondCollection.key].sort().slice(0, 1),
    );
    const collectionRest = await broker.library.listCollections({
      limit: 1,
      cursor: collectionPage.nextCursor || undefined,
    });
    assert.lengthOf(collectionRest.collections, 1);
    await expectBrokerError(
      broker.library.listCollections({
        libraryId: Zotero.Libraries.userLibraryID + 1,
        cursor: collectionPage.nextCursor || undefined,
      }),
      "invalid_request",
    );

    for (const startOperation of [
      () => broker.library.listItems({ limit: 101 }),
      () => broker.library.listCollections({ limit: 501 }),
    ]) {
      try {
        await startOperation();
        assert.fail("expected a hard-limit failure");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        assert.strictEqual(
          (error as ZoteroHostCapabilityError).code,
          "resource_limited",
        );
      }
    }
  });

  it("preserves filtered readiness pages and diagnoses invalid enumeration filters", async function () {
    const first = await createParentItem("Filtered Readiness One");
    const second = await createParentItem("Filtered Readiness Two");
    await createParentItem("Unrelated inventory");
    const broker = createZoteroHostCapabilityBroker();
    const request = { filter: " Filtered Readiness ", limit: 1 };
    const page = await broker.library.readinessAudit({
      ...request,
      checks: ["pdf"],
    });
    const rest = await broker.library.readinessAudit({
      ...request,
      checks: ["pdf"],
      cursor: page.nextCursor,
    });
    assert.deepEqual(
      [...page.items, ...rest.items].map((item) => item.key),
      [first.key, second.key],
    );
    assert.strictEqual(page.totalScanned, 2);
    assert.isTrue(page.hasMore);
    assert.isFalse(rest.hasMore);
    assert.strictEqual(page.filters.filter, "filtered readiness");
    assert.notProperty(page.filters, "query");

    for (const read of [
      () => broker.library.listItems({ filter: 12 as unknown as string }),
      () =>
        broker.library.traverseItems(
          { scope: "top-level-regular", filter: 12 as unknown as string },
          {},
          () => undefined,
        ),
    ]) {
      const error = await expectBrokerError(read(), "invalid_request");
      assert.strictEqual(error.details.field, "filter");
      assert.strictEqual(error.details.reason, "invalid_type");
    }
  });

  it("fails closed when canonical tags cannot be proved complete", async function () {
    const item = await createParentItem("Canonical Tag Failure");
    const broker = createZoteroHostCapabilityBroker();
    const ref = { libraryId: item.libraryID, key: item.key };
    const originalGetTags = item.getTags;

    for (const replacement of [
      () => {
        throw new Error("tag read failed");
      },
      () =>
        Array.from({ length: 101 }, (_, index) => ({ tag: `tag-${index}` })),
    ]) {
      (item as any).getTags = replacement;
      try {
        await broker.library.getItemDetail(ref);
        assert.fail("expected canonical tag serialization to fail closed");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        assert.include(
          ["execution_failed", "resource_limited"],
          (error as ZoteroHostCapabilityError).code,
        );
      }
    }
    (item as any).getTags = originalGetTags;
  });

  it("traverses serial batches and issues evidence only after exhaustion", async function () {
    await createParentItem("Traversal Canonical One");
    await createParentItem("Traversal Canonical Two");
    const broker = createZoteroHostCapabilityBroker();
    const batches: string[][] = [];
    const delivered: Array<{
      ref: { libraryId: number; key: string };
      revision: string;
      tagDigest: string;
    }> = [];
    const expectedTagDigest = await sha256Hex(
      new TextEncoder().encode(JSON.stringify([])),
    );
    assert.isString(expectedTagDigest);
    let callbackActive = false;

    const completed = await broker.library.traverseItems(
      {
        scope: "top-level-regular",
        filter: "Traversal Canonical",
        pageSize: 1,
      },
      {},
      async (batch) => {
        assert.isFalse(callbackActive);
        callbackActive = true;
        await Promise.resolve();
        for (const item of batch.items) {
          const traversalItem = item as typeof item & { tagDigest?: string };
          assert.strictEqual(traversalItem.tagDigest, expectedTagDigest);
          delivered.push({
            ref: item.ref,
            revision: item.revision,
            tagDigest: traversalItem.tagDigest!,
          });
        }
        batches.push(batch.items.map((item) => item.ref.key));
        callbackActive = false;
      },
    );
    assert.strictEqual(completed.outcome, "completed");
    assert.deepEqual(
      batches.map((batch) => batch.length),
      [1, 1],
    );
    if (completed.outcome !== "completed") assert.fail("expected completion");
    assert.strictEqual(
      completed.completionEvidence.coverageDigest,
      await expectedCoverageDigestHex(delivered),
    );
    assert.isTrue(
      verifyLibraryTraversalCompletionEvidence(completed.completionEvidence),
    );

    const auditTraversal = await broker.library.traverseItems(
      { scope: "top-level-regular", filter: " \t ", pageSize: 10 },
      {},
      () => undefined,
    );
    assert.equal(auditTraversal.outcome, "completed");
    if (auditTraversal.outcome !== "completed") {
      assert.fail("expected complete audit traversal");
    }
    const auditEvidence = {
      evidence: auditTraversal.completionEvidence,
      libraryId: auditTraversal.libraryId,
      visitedItems: auditTraversal.visitedItems,
      visitedBatches: auditTraversal.visitedBatches,
    };
    assert.isTrue(consumeTagAuditTraversalCompletionEvidence(auditEvidence));
    assert.isFalse(consumeTagAuditTraversalCompletionEvidence(auditEvidence));

    const listed = await broker.library.listItems({
      filter: "Traversal Canonical",
      limit: 1,
    });
    assert.notProperty(listed.items[0], "tagDigest");

    const limited = await broker.library.traverseItems(
      {
        scope: "top-level-regular",
        filter: "Traversal Canonical",
        pageSize: 1,
        maxItems: 1,
      },
      {},
      () => undefined,
    );
    assert.strictEqual(limited.outcome, "resource_limited");
    assert.notProperty(limited, "completionEvidence");

    const controller = new AbortController();
    const canceled = await broker.library.traverseItems(
      {
        scope: "top-level-regular",
        filter: "Traversal Canonical",
        pageSize: 1,
      },
      { signal: controller.signal },
      () => controller.abort(),
    );
    assert.strictEqual(canceled.outcome, "canceled");
    assert.notProperty(canceled, "completionEvidence");
  });

  it("digests traversal tags in code-unit order for non-ASCII tags", async function () {
    const item = await createParentItem("Traversal Non Ascii Tags");
    for (const tag of ["中", "ä", "z"]) {
      item.addTag(tag);
    }
    await item.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    const codeUnitOrdered = ["z", "ä", "中"];
    const expectedTagDigest = await sha256Hex(
      new TextEncoder().encode(JSON.stringify(codeUnitOrdered)),
    );
    assert.isString(expectedTagDigest);

    const seen: string[][] = [];
    let traversalRevision: string | undefined;
    const completed = await broker.library.traverseItems(
      {
        scope: "top-level-regular",
        filter: "Traversal Non Ascii Tags",
        pageSize: 10,
      },
      {},
      async (batch) => {
        for (const entry of batch.items) {
          const traversalItem = entry as typeof entry & {
            tagDigest?: string;
          };
          seen.push(traversalItem.tags);
          traversalRevision = traversalItem.revision;
          assert.strictEqual(traversalItem.tagDigest, expectedTagDigest);
        }
      },
    );
    assert.strictEqual(completed.outcome, "completed");
    assert.deepEqual(seen, [codeUnitOrdered]);

    const auditState = await broker.library.getItemAuditState({
      libraryId: item.libraryID,
      key: item.key,
    });
    assert.strictEqual(auditState.tagDigest, expectedTagDigest);
    assert.strictEqual(traversalRevision, auditState.revision);
  });

  it("orders the traversal coverage digest by item identity rather than page order", async function () {
    const first = await createParentItem("Traversal Ordering First");
    const second = await createParentItem("Traversal Ordering Second");
    // Pagination follows itemID order; force the key lexicographic order to be
    // the exact opposite so the coverage digest must reorder before hashing.
    (first as any).key = "ZZZZZZZZ";
    await first.saveTx();
    (second as any).key = "AAAAAAAA";
    await second.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    const delivered: Array<{
      ref: { libraryId: number; key: string };
      revision: string;
      tagDigest: string;
    }> = [];

    const completed = await broker.library.traverseItems(
      {
        scope: "top-level-regular",
        filter: "Traversal Ordering",
        pageSize: 1,
      },
      {},
      async (batch) => {
        for (const item of batch.items) {
          const traversalItem = item as typeof item & { tagDigest?: string };
          delivered.push({
            ref: item.ref,
            revision: item.revision,
            tagDigest: traversalItem.tagDigest!,
          });
        }
      },
    );
    if (completed.outcome !== "completed") assert.fail("expected completion");
    assert.deepEqual(
      delivered.map((item) => item.ref.key),
      ["ZZZZZZZZ", "AAAAAAAA"],
    );
    assert.strictEqual(
      completed.completionEvidence.coverageDigest,
      await expectedCoverageDigestHex(delivered),
    );

    const unsorted = await createSha256Accumulator();
    assert.isOk(unsorted);
    for (const item of delivered) {
      unsorted!.update(
        new TextEncoder().encode(
          `${JSON.stringify([item.ref, item.revision, item.tagDigest])}\n`,
        ),
      );
    }
    assert.notStrictEqual(
      completed.completionEvidence.coverageDigest,
      unsorted!.digestHex(),
    );
  });

  it("fails navigation closed when the captured window is missing or invalid", async function () {
    let effects = 0;
    const previous = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      focus() {
        effects++;
      },
      ZoteroPane: {},
    });
    try {
      const broker = createZoteroHostCapabilityBroker();
      await expectBrokerError(broker.navigation.focusZotero(), "unavailable");
      await expectBrokerError(
        broker.navigation.focusZotero({
          target: { resolveAndValidate: () => null },
        }),
        "unavailable",
      );
      assert.equal(effects, 0);
    } finally {
      (Zotero as any).getMainWindow = previous;
    }
  });

  it("rejects cancellation during target resolution before any navigation effect", async function () {
    const controller = new AbortController();
    let effects = 0;
    const win = {
      ZoteroPane: {},
      restore() {
        effects++;
      },
      focus() {
        effects++;
      },
    };
    await expectBrokerError(
      createZoteroHostCapabilityBroker().navigation.focusZotero({
        signal: controller.signal,
        target: {
          resolveAndValidate() {
            controller.abort();
            return win as any;
          },
        },
      }),
      "canceled",
    );
    assert.equal(effects, 0);
  });

  it("rejects non-JSON navigation objects before resolving a window", async function () {
    let resolutions = 0;
    class LibraryView {
      view = "library" as const;
      libraryId = Zotero.Libraries.userLibraryID;
    }
    await expectBrokerError(
      createZoteroHostCapabilityBroker().navigation.selectLibraryView(
        new LibraryView(),
        {
          target: {
            resolveAndValidate() {
              resolutions++;
              return null;
            },
          },
        },
      ),
      "invalid_request",
    );
    assert.equal(resolutions, 0);
  });

  it("keeps the focus dispatch result when cancellation follows the effect", async function () {
    const controller = new AbortController();
    const win = {
      ZoteroPane: {},
      crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000001" },
      restore() {},
      focus() {
        controller.abort();
      },
    };
    const result =
      await createZoteroHostCapabilityBroker().navigation.focusZotero({
        signal: controller.signal,
        target: { resolveAndValidate: () => win as any },
      });
    assert.deepEqual(result, { outcome: "focus_dispatched" });
  });

  it("binds loaded and concurrent cold Reader locations to the captured window", async function () {
    const attachment = new Zotero.Item("attachment");
    attachment.attachmentContentType = "application/pdf";
    await attachment.saveTx();
    const previous = (Zotero as any).Reader;
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    const previousGetMainWindows = (Zotero as any).getMainWindows;
    const commands: unknown[] = [];
    let selected = 0;
    let opened = 0;
    let marked = 0;
    let added = 0;
    let tab: string | undefined = "reader-tab";
    const controller = new AbortController();
    let abortOnOpen: AbortController | undefined;
    let enteredOpen: (() => void) | undefined;
    let openGate: Promise<void> | undefined;
    let releaseOpen: (() => void) | undefined;
    let abortOnUuid: AbortController | undefined;
    let focusEffects = 0;
    const readers = new Map<string, any>();
    const tabs = new Map<string, { id: string; type: string }>();
    const document = {
      getElementById: (id: string) => (tabs.has(id) ? { id } : null),
    };
    const win = {
      ZoteroPane: {},
      crypto: {
        randomUUID: () => {
          abortOnUuid?.abort();
          return "00000000-0000-4000-8000-000000000001";
        },
      },
      restore() {
        focusEffects++;
      },
      focus() {
        focusEffects++;
      },
      document,
      Zotero_Tabs: {
        getTabIDByItemID: () => tab,
        _getTab: (id: string) => ({ tab: tabs.get(id) }),
        add(options: { id: string; type: string }) {
          added++;
          tab = options.id;
          tabs.set(options.id, { id: options.id, type: options.type });
          return {
            id: options.id,
            container: {
              id: options.id,
              ownerDocument: document,
              isConnected: true,
            },
          };
        },
        markAsLoaded(id: string) {
          marked++;
          tabs.get(id)!.type = "reader";
        },
        select() {
          selected++;
        },
      },
    };
    (Zotero as any).Reader = {
      open: async (_itemId: number, _location: unknown, options: any) => {
        opened++;
        assert.strictEqual(tabs.get(options.tabID)?.type, "reader-loading");
        abortOnOpen?.abort();
        enteredOpen?.();
        await openGate;
        const reader = {
          _window: win,
          tabID: options.tabID,
          _initPromise: Promise.resolve(),
          navigate: async (location: unknown) => commands.push(location),
        };
        readers.set(options.tabID, reader);
        return reader;
      },
      getByTabID: (id: string) =>
        readers.get(id) ||
        (id === "reader-tab"
          ? {
              _window: win,
              tabID: id,
              _initPromise: Promise.resolve(),
              navigate: async (location: unknown) => commands.push(location),
            }
          : undefined),
    };
    (Zotero as any).getMainWindow = () => win;
    (Zotero as any).getMainWindows = () => [win];
    const target = { resolveAndValidate: () => win as any };
    const location = {
      kind: "page" as const,
      attachment: { libraryId: attachment.libraryID, key: attachment.key },
      pageIndex: 0,
    };
    try {
      const broker = createZoteroHostCapabilityBroker();
      assert.deepEqual(
        await broker.navigation.openReaderLocation(location, {
          target,
          signal: controller.signal,
        }),
        {
          outcome: "reader_location_dispatched",
          target: location.attachment,
          location,
        },
      );
      assert.deepEqual(commands, [{ pageIndex: 0 }]);
      tab = undefined;
      const coldControl = new AbortController();
      abortOnOpen = coldControl;
      assert.deepEqual(
        await broker.navigation.openReaderLocation(location, {
          target,
          signal: coldControl.signal,
        }),
        {
          outcome: "reader_location_dispatched",
          target: location.attachment,
          location,
        },
      );
      assert.equal(added, 1);
      assert.equal(opened, 1);
      assert.equal(marked, 1);
      assert.equal(selected, 2);
      assert.lengthOf(commands, 2);

      tab = undefined;
      tabs.clear();
      readers.clear();
      abortOnOpen = undefined;
      const entered = new Promise<void>((resolve) => {
        enteredOpen = resolve;
      });
      openGate = new Promise<void>((resolve) => {
        releaseOpen = resolve;
      });
      const first = broker.navigation.openReaderLocation(location, { target });
      await entered;
      await expectBrokerError(
        broker.navigation.openReaderLocation(location, { target }),
        "unsupported_operation",
      );
      assert.equal(added, 2);
      assert.equal(opened, 2);
      releaseOpen();
      assert.strictEqual((await first).outcome, "reader_location_dispatched");

      tab = undefined;
      tabs.clear();
      readers.clear();
      openGate = undefined;
      const canceledBeforeEffect = new AbortController();
      abortOnUuid = canceledBeforeEffect;
      const effectsBeforeCanceledCall = focusEffects + added;
      await expectBrokerError(
        broker.navigation.openReaderLocation(location, {
          target,
          signal: canceledBeforeEffect.signal,
        }),
        "canceled",
      );
      assert.equal(focusEffects + added, effectsBeforeCanceledCall);
    } finally {
      releaseOpen?.();
      (Zotero as any).Reader = previous;
      (Zotero as any).getMainWindow = previousGetMainWindow;
      (Zotero as any).getMainWindows = previousGetMainWindows;
    }
  });

  it("normalizes selection and navigation while rejecting unsafe interaction", async function () {
    const parent = await createParentItem("Navigation Parent");
    const note = await nativeFixtureMutations.parent.addNote(parent, {
      content: "<p>Navigation note</p>",
    });
    const attachment = new Zotero.Item("attachment");
    (attachment as any).parentItemID = parent.id;
    await attachment.saveTx();
    const collection = await createCollection("Navigation Collection");
    const selectedIds: number[][] = [];
    let selectedItems = [note, attachment];
    let row: any = {
      id: `L${parent.libraryID}`,
      isLibrary: () => true,
      ref: { libraryID: parent.libraryID },
    };
    let libraryTab = false;
    let openedItems = 0;
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    const navigationWin = {
      restore() {},
      focus() {},
      Zotero_Tabs: {
        select(id: string) {
          libraryTab = id === "zotero-pane";
        },
      },
      ZoteroPane: {
        getSelectedItems: (idsOnly = false) =>
          idsOnly ? selectedItems.map((item) => item.id) : selectedItems,
        getCollectionTreeRow: () => row,
        collectionsView: {
          get selectedTreeRow() {
            return row;
          },
          async selectByID(id: string) {
            row = {
              id,
              ref: collection,
              isCollection: () => id.startsWith("C"),
              isLibrary: () => id.startsWith("L"),
            };
            return true;
          },
        },
        itemsView: {
          async selectItems(ids: number[]) {
            assert.isTrue(libraryTab);
            selectedIds.push([...ids]);
            selectedItems = ids.map((id) => Zotero.Items.get(id));
            return ids.length;
          },
        },
        async viewItems() {
          openedItems++;
        },
      },
    };
    (Zotero as any).getMainWindow = () => navigationWin;
    const control = {
      target: { resolveAndValidate: () => navigationWin as any },
    };

    try {
      const broker = createZoteroHostCapabilityBroker();
      const parentRef = { libraryId: parent.libraryID, key: parent.key };
      const noteRef = { libraryId: note.libraryID, key: note.key };
      const attachmentRef = {
        libraryId: attachment.libraryID,
        key: attachment.key,
      };
      const snapshot = await broker.context.getSelectedItems({ limit: 25 });
      assert.deepEqual(
        snapshot.items.map((item) => item.ref),
        [noteRef, attachmentRef],
      );
      assert.deepEqual(snapshot.items[1].parentRef, parentRef);
      assert.strictEqual(snapshot.returned, 2);
      assert.strictEqual(snapshot.total, 2);
      assert.isFalse(snapshot.hasMore);
      assert.isNull(snapshot.nextCursor);

      const opened = await broker.navigation.revealItems(
        {
          items: [parentRef, noteRef],
        },
        control,
      );
      assert.deepEqual(opened, {
        outcome: "revealed",
        targets: [parentRef, noteRef],
      });
      assert.deepEqual(selectedIds.at(-1), [parent.id, note.id]);
      assert.equal(openedItems, 0);

      const readSelection = navigationWin.ZoteroPane.getSelectedItems;
      navigationWin.ZoteroPane.getSelectedItems = (idsOnly = false) =>
        idsOnly ? [attachment.id] : [attachment];
      await expectBrokerError(
        broker.navigation.revealItems({ items: [parentRef, noteRef] }, control),
        "unavailable",
      );
      navigationWin.ZoteroPane.getSelectedItems = readSelection;

      const collectionResult = await broker.navigation.selectCollection(
        {
          libraryId: collection.libraryID,
          key: collection.key,
        },
        control,
      );
      assert.strictEqual(collectionResult.outcome, "selected");

      const pane = navigationWin.ZoteroPane;
      const view = {
        tabID: "library-B",
        loaded: true,
        collectionsView: pane.collectionsView,
      };
      const target = { libraryId: collection.libraryID, key: collection.key };
      const modernPane = Object.assign(pane, {
        libraryView: view as typeof view | null,
      });
      const legacySelect = navigationWin.Zotero_Tabs.select;
      let selectedTab = "";
      navigationWin.Zotero_Tabs.select = (id) => {
        selectedTab = id;
      };
      await broker.navigation.selectCollection(target, control);
      assert.equal(selectedTab, view.tabID);
      Object.assign(navigationWin.Zotero_Tabs, { selectedIsLibrary: true });
      Object.assign(view, { itemsView: { getSelectedItems: () => [note] } });
      const selection = broker.context.getSelectedItems();
      modernPane.libraryView = null;
      const captured = await selection;
      assert.deepEqual(
        captured.items.map((item) => item.ref),
        [noteRef],
      );
      selectedTab = "";
      await expectBrokerError(
        broker.navigation.selectCollection(target, control),
        "unavailable",
      );
      assert.equal(selectedTab, "");
      modernPane.libraryView = view;
      const previousRow = row;
      navigationWin.Zotero_Tabs.select = () => {
        modernPane.libraryView = { ...view, tabID: "other" };
      };
      await expectBrokerError(
        broker.navigation.selectCollection(target, control),
        "unavailable",
      );
      assert.strictEqual(row, previousRow);
      Reflect.deleteProperty(pane, "libraryView");
      navigationWin.Zotero_Tabs.select = legacySelect;

      for (const startOperation of [
        () =>
          broker.navigation.revealItems(
            { items: [parentRef, parentRef] },
            control,
          ),
        () =>
          broker.navigation.selectCollection({
            libraryId: parent.libraryID,
            key: "BAD",
          } as any),
        () =>
          broker.navigation.selectLibraryView({
            view: "bad" as any,
            libraryId: parent.libraryID,
          }),
      ]) {
        try {
          await startOperation();
          assert.fail("expected navigation validation failure");
        } catch (error) {
          assert.instanceOf(error, ZoteroHostCapabilityError);
          assert.include(
            ["invalid_request", "invalid_ref"],
            (error as ZoteroHostCapabilityError).code,
          );
        }
      }

      const controller = new AbortController();
      controller.abort();
      await expectBrokerError(
        broker.navigation.openItem(parentRef, { signal: controller.signal }),
        "canceled",
      );

      const nonInteractive = createWorkflowHostLiveReadAdapters({
        interactionMode: "non_interactive",
        broker,
      });
      assert.isUndefined((nonInteractive as any).navigation);
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });

  it("does not infer a collection from a library row id collision", async function () {
    const collection = await createCollection("Current View Collision");
    const libraryId = Zotero.Libraries.userLibraryID;
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      ZoteroPane: {
        getSelectedItems: () => [],
        getCollectionTreeRows: () => [
          {
            type: "library",
            ref: {
              id: collection.id,
              libraryID: libraryId,
              name: "My Library",
            },
            isLibrary: () => true,
            isCollection: () => false,
            isSearch: () => false,
          },
        ],
      },
    });

    try {
      const broker = createZoteroHostCapabilityBroker();
      assert.deepEqual(broker.context.getCurrentView().selectedSources, [
        { kind: "library", libraryId, name: "My Library" },
      ]);
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });

  it("pages the exact ordered selection with the bounded defaults and no snapshot cap", async function () {
    this.timeout(10_000);
    const selectedItems = Array.from({ length: 10_001 }, (_, index) => ({
      id: index + 1,
      key: `SEL${String(index).padStart(5, "0")}`,
      libraryID: 1,
      itemType: "journalArticle",
      getField(field: string) {
        return field === "title" ? `Selected ${index}` : "";
      },
    }));
    const broker = createZoteroHostCapabilityBroker(
      () =>
        ({
          ZoteroPane: { getSelectedItems: () => selectedItems },
        }) as unknown as _ZoteroTypes.MainWindow,
    );

    const defaultPage = await broker.context.getSelectedItems();
    assert.strictEqual(defaultPage.returned, 25);
    assert.strictEqual(defaultPage.total, 10_001);
    assert.isTrue(defaultPage.hasMore);
    assert.isString(defaultPage.nextCursor);
    assert.deepEqual(
      defaultPage.items.map((item) => item.ref.key),
      Array.from(
        { length: 25 },
        (_, index) => `SEL${String(index).padStart(5, "0")}`,
      ),
    );

    const maximumPage = await broker.context.getSelectedItems({ limit: 100 });
    assert.strictEqual(maximumPage.returned, 100);
    assert.strictEqual(maximumPage.total, 10_001);
    assert.isTrue(maximumPage.hasMore);
    assert.strictEqual(maximumPage.items[99]?.ref.key, "SEL00099");
  });

  it("rejects selection continuation after order or content changes and honors cancellation", async function () {
    const makeItem = (
      index: number,
      key = `SEL${String(index).padStart(5, "0")}`,
    ) => ({
      id: index + 1,
      key,
      libraryID: 1,
      itemType: "journalArticle",
    });
    const first = [makeItem(0), makeItem(1), makeItem(2)];
    let selectedItems = first;
    const broker = createZoteroHostCapabilityBroker(
      () =>
        ({
          ZoteroPane: { getSelectedItems: () => selectedItems },
        }) as unknown as _ZoteroTypes.MainWindow,
    );

    const firstPage = await broker.context.getSelectedItems({ limit: 1 });
    assert.isString(firstPage.nextCursor);
    selectedItems = [first[1], first[0], first[2]];
    const orderError = await expectBrokerError(
      broker.context.getSelectedItems({
        limit: 1,
        cursor: firstPage.nextCursor!,
      }),
      "conflict",
    );
    assert.deepInclude(orderError.details, { reason: "basis_mismatch" });

    const secondPage = await broker.context.getSelectedItems({ limit: 1 });
    selectedItems = [first[0], makeItem(1, "CHANGED1"), first[2]];
    const contentError = await expectBrokerError(
      broker.context.getSelectedItems({
        limit: 1,
        cursor: secondPage.nextCursor!,
      }),
      "conflict",
    );
    assert.deepInclude(contentError.details, { reason: "basis_mismatch" });

    const controller = new AbortController();
    const canceled = broker.context.getSelectedItems(
      { limit: 1 },
      { signal: controller.signal },
    );
    controller.abort();
    await expectBrokerError(canceled, "canceled");
  });

  it("builds bounded strict-JSON errors from the closed public taxonomy", function () {
    const detailsByCode: {
      [Code in WorkflowHostErrorCode]: WorkflowHostErrorDetailsByCode[Code];
    } = {
      invalid_request: { reason: "invalid_value", field: "f".repeat(300) },
      invalid_ref: { kind: "item", reason: "invalid_shape" },
      not_found: { kind: "note", opaqueKey: "k".repeat(300) },
      unsupported_operation: { memberOrOperation: "future.call".repeat(30) },
      interaction_required: { member: "file.pickFile" },
      permission_denied: { reason: "host_permission", kind: "attachment" },
      resource_limited: { resource: "depth", limit: 32, observed: 33 },
      conflict: { reason: "revision_mismatch", kind: "item" },
      unavailable: { reason: "runtime", kind: "library" },
      canceled: { reason: "caller_signal" },
      execution_failed: {
        phase: "read",
        recovery: "retry_same_operation",
        affectedCount: 1,
        residualCount: 0,
      },
    };

    for (const code of Object.keys(detailsByCode) as WorkflowHostErrorCode[]) {
      const data = createWorkflowHostErrorData(code, detailsByCode[code], {
        retryable: true,
      });
      assert.strictEqual(data.schema, "zotero-agents.workflow-host-error.v1");
      assert.strictEqual(data.code, code);
      assert.strictEqual(
        data.retryable,
        code === "unavailable" || code === "execution_failed",
        code,
      );
      assertWorkflowHostStrictJsonValue(data);
    }

    const invalidRequest = createWorkflowHostErrorData(
      "invalid_request",
      detailsByCode.invalid_request,
    );
    assert.strictEqual(invalidRequest.details.field?.length, 128);
    const missing = createWorkflowHostErrorData(
      "not_found",
      detailsByCode.not_found,
    );
    assert.strictEqual(missing.details.opaqueKey?.length, 128);

    for (const unsafeDetails of [
      {
        phase: "read",
        recovery: "none",
        cause: new Error("native failure"),
      },
      {
        kind: "item",
        reason: "invalid_shape",
        rawRef: { libraryID: 1, key: "ABC12345" },
      },
    ]) {
      assert.throws(
        () =>
          new ZoteroHostCapabilityError(
            unsafeDetails.phase ? "execution_failed" : "invalid_ref",
            "safe message",
            unsafeDetails as never,
          ),
        TypeError,
      );
    }
  });

  it("rejects lossy or unbounded JSON before it reaches an owner", function () {
    const tooDeep: Record<string, unknown> = {};
    let cursor = tooDeep;
    for (let index = 0; index < 34; index += 1) {
      cursor.next = {};
      cursor = cursor.next as Record<string, unknown>;
    }
    const cases: Array<{ label: string; value: unknown }> = [
      { label: "undefined", value: { value: undefined } },
      { label: "function", value: { value() {} } },
      { label: "non-finite number", value: Number.POSITIVE_INFINITY },
      { label: "native object", value: new Date() },
      { label: "excessive depth", value: tooDeep },
      {
        label: "excessive collection",
        value: Array.from({ length: 10_001 }, () => null),
      },
    ];

    for (const testCase of cases) {
      assert.throws(
        () => assertWorkflowHostStrictJsonValue(testCase.value),
        Error,
        undefined,
        testCase.label,
      );
    }
  });

  it("keeps Broker test adapters complete and fail closed", async function () {
    const broker = createFailClosedZoteroHostCapabilityBroker({
      context: {
        getCurrentView: () => ({
          target: "library",
          libraryId: 1,
          libraryIds: [1],
          selectedSources: [{ kind: "library", libraryId: 1, name: "Test" }],
          selectionEmpty: true,
        }),
      },
    });

    assert.deepEqual(broker.context.getCurrentView().selectedSources, [
      { kind: "library", libraryId: 1, name: "Test" },
    ]);
    try {
      await broker.library.getItemDetail({ libraryId: 1, key: "ABC12345" });
      assert.fail("expected unconfigured capability to fail closed");
    } catch (error) {
      assert.instanceOf(error, ZoteroHostCapabilityError);
      const brokerError = error as ZoteroHostCapabilityError;
      assert.strictEqual(brokerError.code, "unavailable");
      assert.deepEqual(brokerError.details, {
        reason: "capability",
      });
    }
  });

  it("resolves Workflow Host versions without labeling unknown adapters as current", function () {
    const cases = [
      {
        label: "explicit compatibility override",
        input: {
          explicitVersion: 6,
          hostApi: { version: 11 },
          currentProjection: true,
        },
        expected: 6,
      },
      {
        label: "selected projection identity",
        input: { hostApi: { version: 9 }, currentProjection: false },
        expected: 9,
      },
      {
        label: "internally-created current projection",
        input: { currentProjection: true },
        expected: 12,
      },
      {
        label: "unknown external adapter",
        input: { hostApi: {}, currentProjection: false },
        expected: 0,
      },
      {
        label: "non-finite explicit override",
        input: {
          explicitVersion: Number.NaN,
          hostApi: { version: 8 },
          currentProjection: false,
        },
        expected: 8,
      },
    ];

    for (const testCase of cases) {
      assert.strictEqual(
        resolveWorkflowHostContractVersion(testCase.input),
        testCase.expected,
        testCase.label,
      );
    }
  });

  it("lists stable bibliography formats and renders portable refs with declared fallback", async function () {
    const betterBibtexID = "ca65189f-8815-4afe-8c8b-8c7c15f0edca";
    const nativeBibtexID = "9cb70025-a888-4a29-a210-93ec52da40d4";
    const item = await createParentItem("Bibliography Portable Item");

    await withMockExportTranslators(
      {
        translators: {
          [betterBibtexID]: null,
          [nativeBibtexID]: {
            translatorID: nativeBibtexID,
            label: "BibTeX",
            target: "bib",
            translatorType: 3,
          },
        },
        outputs: {
          [nativeBibtexID]: "@article{portable, title={Portable}}\n",
        },
      },
      async (calls) => {
        const bibliography = createWorkflowBibliographyOwner({
          resolveRuntime: () => Zotero,
          resolveItem(ref) {
            return Zotero.Items.getByLibraryAndKey(ref.libraryId, ref.key);
          },
        });
        const formats = await bibliography.listFormats();
        assert.deepEqual(
          formats.map((format) => [format.ref.id, format.availability]),
          [
            ["better-bibtex", "unavailable"],
            ["bibtex", "available"],
          ],
        );

        const result = await bibliography.render({
          itemRefs: [{ libraryId: item.libraryID, key: item.key }],
          formatPreference: [{ id: "better-bibtex" }, { id: "bibtex" }],
          formatOptions: {
            exportNotes: false,
            exportFileData: false,
            keepUpdated: false,
          },
        });

        assert.strictEqual(result.usedFormat.ref.id, "bibtex");
        assert.isTrue(result.fallbackUsed);
        assert.strictEqual(
          result.content,
          "@article{portable, title={Portable}}\n",
        );
        assert.deepEqual(result.issues, [
          {
            code: "bibliography_format_fallback",
            requested: [{ id: "better-bibtex" }, { id: "bibtex" }],
            used: { id: "bibtex" },
          },
        ]);
        assert.deepEqual(
          calls.map((call) => call.translatorID),
          [nativeBibtexID],
        );
        assert.deepEqual(calls[0].items, [item]);
      },
    );
  });

  it("fails bibliography rendering closed for unsafe refs, options, bounds, and cancellation", async function () {
    const nativeBibtexID = "9cb70025-a888-4a29-a210-93ec52da40d4";
    const item = await createParentItem("Bounded Bibliography Item");
    await withMockExportTranslators(
      {
        translators: {
          [nativeBibtexID]: {
            translatorID: nativeBibtexID,
            label: "BibTeX",
            translatorType: 3,
          },
        },
        outputs: { [nativeBibtexID]: "@article{bounded}\n" },
      },
      async () => {
        const bibliography = createWorkflowBibliographyOwner({
          resolveRuntime: () => Zotero,
          resolveItem(ref) {
            return Zotero.Items.getByLibraryAndKey(ref.libraryId, ref.key);
          },
        });
        const itemRef = { libraryId: item.libraryID, key: item.key };
        const formatPreference = [{ id: "bibtex" }];

        await expectWorkflowHostError(
          bibliography.render({
            itemRefs: [itemRef, itemRef],
            formatPreference,
          }),
          "invalid_request",
        );
        await expectWorkflowHostError(
          bibliography.render({
            itemRefs: [{ libraryId: item.libraryID, key: "ZZZZ9999" }],
            formatPreference,
          }),
          "not_found",
        );
        await expectWorkflowHostError(
          bibliography.render({
            itemRefs: [itemRef],
            formatPreference,
            formatOptions: { unknownOption: true },
          }),
          "invalid_request",
        );
        await expectWorkflowHostError(
          bibliography.render(
            { itemRefs: [itemRef], formatPreference },
            { signal: AbortSignal.abort() },
          ),
          "canceled",
        );
        await expectWorkflowHostError(
          bibliography.render({
            itemRefs: Array.from({ length: 10_001 }, () => itemRef),
            formatPreference,
          }),
          "resource_limited",
        );
        const tinyOutputOwner = createWorkflowBibliographyOwner({
          resolveRuntime: () => Zotero,
          resolveItem(ref) {
            return Zotero.Items.getByLibraryAndKey(ref.libraryId, ref.key);
          },
          maxOutputBytes: 8,
        });
        await expectWorkflowHostError(
          tinyOutputOwner.render({ itemRefs: [itemRef], formatPreference }),
          "resource_limited",
        );
      },
    );
  });

  it("preserves empty clipboard flavors with per-call adapters and closed variants", async function () {
    let activeAdapter = createMemoryWorkflowClipboardAdapter();
    const interactive = createWorkflowClipboardOwner({
      interactionMode: "interactive",
      resolveAdapter: () => activeAdapter,
      maxTextBytes: 8,
    });

    assert.isNull(await interactive.readText());
    assert.isFalse(await interactive.hasText());
    await interactive.writeText("");
    assert.strictEqual(await interactive.readText(), "");
    assert.isTrue(await interactive.hasText());
    await interactive.clear();
    assert.isNull(await interactive.readText());

    const replacement = createMemoryWorkflowClipboardAdapter("next");
    activeAdapter = replacement;
    assert.strictEqual(await interactive.readText(), "next");
    await expectWorkflowHostError(
      interactive.writeText("123456789"),
      "resource_limited",
    );
    await expectWorkflowHostError(
      interactive.writeText("ééééé"),
      "resource_limited",
    );
    await expectWorkflowHostError(
      interactive.writeText("ignored", { signal: AbortSignal.abort() }),
      "canceled",
    );
    assert.strictEqual(await replacement.readText(), "next");

    const failing = createWorkflowClipboardOwner({
      interactionMode: "interactive",
      resolveAdapter: () => ({
        readText: async () => {
          throw new Error("secret clipboard payload");
        },
        writeText: async () => {},
        hasText: async () => false,
        clear: async () => {},
      }),
    });
    const failure = await expectWorkflowHostError(
      failing.readText(),
      "unavailable",
    );
    assert.notInclude(failure.message, "secret");

    const nonInteractive = createWorkflowClipboardOwner({
      interactionMode: "non_interactive",
      resolveAdapter: () => replacement,
    });
    assert.deepEqual(
      Object.keys(nonInteractive).sort(),
      Object.keys(interactive).sort(),
    );
    for (const operation of [
      nonInteractive.readText(),
      nonInteractive.hasText(),
      nonInteractive.writeText("text"),
      nonInteractive.clear(),
    ]) {
      await expectWorkflowHostError(operation, "interaction_required");
    }
    assert.strictEqual(await replacement.readText(), "next");
  });

  it("normalizes Host file paths and keeps exists a total boolean probe", async function () {
    Object.assign(Zotero, { isWin: true });
    const runtime = globalThis as {
      Zotero: { isWin?: boolean; isMac?: boolean; isLinux?: boolean };
      IOUtils?: {
        exists?: (path: string) => Promise<boolean>;
        stat?: (path: string) => Promise<{
          type?: string;
          size?: number;
          lastModified?: number;
        }>;
        readUTF8?: (path: string) => Promise<string>;
      };
    };
    const previousZoteroPlatformFlags = {
      isWin: runtime.Zotero.isWin,
      isMac: runtime.Zotero.isMac,
      isLinux: runtime.Zotero.isLinux,
    };
    const previousIOUtils = runtime.IOUtils;
    const probed: string[] = [];
    const stated: string[] = [];
    const read: string[] = [];
    runtime.IOUtils = {
      async exists(target) {
        probed.push(target);
        if (target.includes("broken")) {
          throw new Error("NS_ERROR_FILE_UNRECOGNIZED_PATH");
        }
        return true;
      },
      async stat(target) {
        stated.push(target);
        return { type: "regular", size: 7 };
      },
      async readUTF8(target) {
        read.push(target);
        return "content";
      },
    };
    try {
      runtime.Zotero.isWin = true;
      runtime.Zotero.isMac = false;
      runtime.Zotero.isLinux = false;
      resetWorkflowHostApiForTests();

      const hostApi = createWorkflowHostApi();
      assert.isTrue(await hostApi.file.exists("E:/research/a b.md"));
      assert.isFalse(await hostApi.file.exists("E:/research/broken.md"));
      assert.isFalse(await hostApi.file.exists("file:///%"));
      try {
        await hostApi.file.readText("file:///%");
        assert.fail("expected malformed strict file read to fail");
      } catch (error) {
        assert.equal((error as { name?: string }).name, "WorkflowHostError");
        assert.equal((error as { code?: string }).code, "invalid_request");
      }
      assert.equal(
        await hostApi.file.readText("file:///E:/research/a%20b.md"),
        "content",
      );
      assert.deepEqual(probed, [
        "E:\\research\\a b.md",
        "E:\\research\\broken.md",
      ]);
      assert.deepEqual(stated, ["E:\\research\\a b.md"]);
      assert.deepEqual(read, ["E:\\research\\a b.md"]);
    } finally {
      runtime.Zotero.isWin = previousZoteroPlatformFlags.isWin;
      runtime.Zotero.isMac = previousZoteroPlatformFlags.isMac;
      runtime.Zotero.isLinux = previousZoteroPlatformFlags.isLinux;
      if (previousIOUtils === undefined) {
        delete runtime.IOUtils;
      } else {
        runtime.IOUtils = previousIOUtils;
      }
      resetWorkflowHostApiForTests();
    }
  });

  it("transitions builtin workflow status instances idempotently by stable key", async function () {
    setDefaultSynthesisClientCompositionFactoryForTests(() =>
      createNativeSynthesisClientComposition({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 9134,
            profileId: "1".repeat(64),
            serviceInstanceId: "status-policy-test",
          },
          clientToken: "client-token",
        }),
        rpcClient: {
          async call(args) {
            assert.equal(
              args.capability,
              "client.isBuiltinTagPolicyInitialized",
            );
            return args.rebuildResult(true);
          },
        },
      }),
    );
    const hostApi = createWorkflowHostApi();
    const item = await createParentItem("Broker Status Transition");
    const itemRef = { libraryId: item.libraryID, key: item.key };

    const added = await hostApi.statusTags.transition({
      operationId: "status-transition-add",
      itemRef,
      add: ["need-analysis", "need-fulltext"],
    });
    assert.strictEqual(added.outcome, "committed");
    assert.sameMembers(
      added.outcome === "committed" ? added.result.added : [],
      ["status:need-analysis", "status:need-fulltext"],
    );

    const idempotent = await hostApi.statusTags.transition({
      operationId: "status-transition-idempotent",
      itemRef,
      add: ["need-analysis"],
      remove: ["need-fulltext"],
    });
    assert.strictEqual(idempotent.outcome, "committed");
    assert.deepEqual(
      idempotent.outcome === "committed" ? idempotent.result.added : [],
      [],
    );
    assert.deepEqual(
      idempotent.outcome === "committed" ? idempotent.result.removed : [],
      ["status:need-fulltext"],
    );
    assert.deepEqual(
      idempotent.outcome === "committed" ? idempotent.result.unchanged : [],
      ["status:need-analysis"],
    );
    assert.deepEqual(
      item.getTags().map((tag) => tag.tag),
      ["status:need-analysis"],
    );

    for (const request of [
      { operationId: "status-invalid-key", itemRef, add: ["unknown"] },
      {
        operationId: "status-overlap",
        itemRef,
        add: ["need-analysis"],
        remove: ["need-analysis"],
      },
    ]) {
      try {
        await hostApi.statusTags.transition(request as any);
        assert.fail("expected invalid status transition to fail");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        assert.strictEqual(
          (error as ZoteroHostCapabilityError).code,
          "invalid_request",
        );
      }
    }
  });

  it("returns a structured attempt when an accepted status transition fails", async function () {
    const item = await createParentItem("Broker Status Failure");
    const originalUpdate = brokerMutationPrimitives.tag.update;
    brokerMutationPrimitives.tag.update = async () => {
      throw new Error("status write failed");
    };
    try {
      const result =
        await createZoteroHostCapabilityBroker().statusTags.transition(
          {
            operationId: "status-transition-failed",
            itemRef: { libraryId: item.libraryID, key: item.key },
            add: ["need-analysis"],
          },
          { ownerId: "status-authority-test" },
        );

      assert.strictEqual(result.outcome, "failed");
      if (result.outcome !== "failed") assert.fail("expected failed attempt");
      assert.strictEqual(result.attempt.error.phase, "commit");
      assert.strictEqual(result.attempt.error.recovery, "retry_same_operation");
      assert.deepEqual(
        item.getTags().map((tag) => tag.tag),
        [],
      );
      assertStrictJsonValue(result);
    } finally {
      brokerMutationPrimitives.tag.update = originalUpdate;
    }
  });

  it("rejects unknown mutation operations at admission with unsupported_operation", async function () {
    const item = await createParentItem("Unsupported Operation Item");
    const broker = createZoteroHostCapabilityBroker();
    for (const operation of [
      "item.updateFields",
      "item.addTags",
      "item.future",
    ]) {
      try {
        await (broker.mutations.execute as any)(
          {
            operation,
            operationId: `unsupported-${operation}`,
            itemRef: { libraryId: item.libraryID, key: item.key },
          },
          { ownerId: "unsupported-operation-test" },
        );
        assert.fail("expected unsupported_operation rejection");
      } catch (error) {
        assert.instanceOf(error, ZoteroHostCapabilityError);
        const brokerError = error as ZoteroHostCapabilityError;
        assert.strictEqual(brokerError.code, "unsupported_operation");
        assert.strictEqual(brokerError.details.memberOrOperation, operation);
      }
    }
  });

  it("replays terminal failed evidence without redispatching the same identity", async function () {
    const item = await createParentItem("Retry After Failure Item");
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "retry-authority-test" };
    const request = {
      operationId: "status-transition-retry",
      itemRef: { libraryId: item.libraryID, key: item.key },
      add: ["need-analysis"],
    };
    const originalUpdate = brokerMutationPrimitives.tag.update;
    let failed: Awaited<ReturnType<typeof broker.statusTags.transition>>;
    brokerMutationPrimitives.tag.update = async () => {
      throw new Error("transient status write failure");
    };
    try {
      failed = await broker.statusTags.transition(request, scope);
      assert.strictEqual(failed.outcome, "failed");
      if (failed.outcome !== "failed") assert.fail("expected failed attempt");
      assert.strictEqual(failed.attempt.error.recovery, "retry_same_operation");
    } finally {
      brokerMutationPrimitives.tag.update = originalUpdate;
    }

    const replayed = await broker.statusTags.transition(request, scope);
    assert.deepEqual(replayed, failed!);
    assert.deepEqual(
      item.getTags().map((tag) => tag.tag),
      [],
    );
  });

  it("replays non-retriable failed attempts without re-executing them", async function () {
    const item = await createParentItem("Non Retriable Failure Item");
    item.addTag("overlap-tag");
    await item.saveTx();
    const broker = createZoteroHostCapabilityBroker();
    const scope = { ownerId: "non-retriable-test" };
    const request = {
      operation: "item.updateTags" as const,
      operationId: "tag-overlap-failure",
      itemRef: { libraryId: item.libraryID, key: item.key },
      add: ["overlap-tag"],
      remove: ["overlap-tag"],
    };
    const failed = await (broker.mutations.execute as any)(request, scope);
    assert.strictEqual(failed.outcome, "failed");
    if (failed.outcome !== "failed") assert.fail("expected failed attempt");
    assert.strictEqual(failed.attempt.error.code, "invalid_request");

    const replayed = await (broker.mutations.execute as any)(request, scope);
    assert.deepEqual(replayed, failed);
  });

  it("routes get_current_view through hostApi context by default", async function () {
    const item = await createParentItem("Broker MCP Current View");
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      ZoteroPane: {
        getSelectedItems: () => [item],
        getSelectedLibraryID: () => Zotero.Libraries.userLibraryID,
      },
      Zotero_Tabs: {
        selectedID: "",
      },
    });

    try {
      const response = await handleZoteroMcpRequestForTests({
        jsonrpc: "2.0",
        id: "current-view",
        method: "tools/call",
        params: {
          name: HOST_BRIDGE_CONTEXT_GET_CURRENT_VIEW,
          arguments: {},
        },
      });

      const structured = (response as any).result.structuredContent;
      assert.strictEqual(
        structured.data.currentItem.title,
        "Broker MCP Current View",
      );
      assert.strictEqual(
        structured.capability,
        HOST_BRIDGE_CONTEXT_GET_CURRENT_VIEW,
      );
      assert.deepEqual(structured.data.libraryIds, [1]);
      assert.isFalse(structured.data.selectionEmpty);
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });
});
