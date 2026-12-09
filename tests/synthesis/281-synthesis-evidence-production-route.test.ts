import { SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION } from "../helpers/synthesisProductionRouteHarness";
import { assert } from "chai";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { rebuildSynthesisHostArtifactReadRequest } from "../../packages/synthesis-contracts/src/index";
import { nativeFixtureMutations } from "../helpers/nativeFixtureMutations";
import {
  setZoteroLibraryPageQueryAdapterForTests,
  resetZoteroLibraryPageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
  resetZoteroLibrarySourcePageQueryAdapterForTests,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import {
  createMockZoteroLibraryPageQueryAdapter,
  createMockZoteroLibrarySourcePageQueryAdapter,
} from "../helpers/zoteroLibraryPageQueryAdapter";
import {
  createZoteroSynthesisHostReadPort,
  resolveZoteroSynthesisTopicDigestRef,
} from "../../src/modules/synthesis/libraryAdapter";
import { toSynthesisWorkbenchPaperDigestReadRequest } from "../../src/modules/synthesisClient/workbenchUiAdapter";
import { managedArtifactContent } from "../../src/modules/zoteroHost/zoteroManagedNotes";
import { mkTempDir, writeUtf8 } from "../zotero/workflow-test-utils";
import { joinPath } from "../../src/utils/path";
import {
  startSynthesisProductionRouteHarness,
  waitForSynthesisProductionRouteReceipt,
  SYNTHESIS_PRODUCTION_ROUTE_CLIENT_TOKEN,
} from "../helpers/synthesisProductionRouteHarness";
import { executeHostBridgeCapability } from "../../src/modules/hostBridgeCapabilityRegistry";
import { handleZoteroMcpJsonRpc } from "../../src/modules/hostBridge/mcp/zoteroMcpProtocol";
import { withHostBridgeCliHarness } from "../helpers/hostBridgeCliHarness";
import {
  createZoteroHostCapabilityBroker,
  getZoteroHostEvidenceSourceControl,
  resolveZoteroHostCapabilityBroker,
} from "../../src/modules/zoteroHostCapabilityBroker";
import {
  createNativeSynthesisLibraryLexicalPort,
  createNativeSynthesisLibraryRetrievalPort,
} from "../../src/modules/synthesisClient/nativeComposition";
import {
  recordSynthesisReverseHostErrorEvidence,
  recordSynthesisReverseHostRequestEvidence,
  recordSynthesisReverseHostResultAcceptance,
  recordSynthesisReverseHostResultRejection,
} from "../helpers/synthesisReverseHostProtocolEvidence";
import type { LibraryItemSearchResultDto } from "../../src/workflows/types";

const LIBRARY_SEARCH_ENVELOPE_FIELDS = [
  "coverage",
  "hasMore",
  "issues",
  "method",
  "nextCursor",
  "results",
  "status",
  "total",
];

function assertLibrarySearchEnvelope(result: LibraryItemSearchResultDto) {
  assert.deepEqual(Object.keys(result).sort(), LIBRARY_SEARCH_ENVELOPE_FIELDS);
  assert.equal(result.method, "lexical");
  assert.include(["completed", "limited", "unavailable"], result.status);
  assert.equal(result.coverage.kind, "library");
  assert.isArray(result.issues);
  for (const issue of result.issues) {
    assert.isString(issue.code);
    assert.isAtLeast(issue.affectedCount, 1);
  }
  const serialized = JSON.stringify(result);
  assert.notMatch(serialized, /"(score|path|content)":/);
  assert.notInclude(serialized, "/home/");
}

async function captureLibrarySearchFailure(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    return error as { code?: string; name?: string };
  }
  assert.fail("expected the Library item search request to fail");
}

describe("Synthesis evidence production route", function () {
  this.timeout(120_000);

  beforeEach(function () {
    setZoteroLibraryPageQueryAdapterForTests(
      createMockZoteroLibraryPageQueryAdapter(),
    );
    setZoteroLibrarySourcePageQueryAdapterForTests(
      createMockZoteroLibrarySourcePageQueryAdapter(),
    );
  });
  afterEach(function () {
    resetZoteroLibraryPageQueryAdapterForTests();
    resetZoteroLibrarySourcePageQueryAdapterForTests();
  });

  it("reads the Zotero note recorded by a Topic Digest reference through the native Workbench route", async function () {
    const paper = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      libraryID: 1,
      fields: { title: "Synthetic Topic source" },
    });
    const notes = [];
    for (const title of ["First digest", "Second digest"]) {
      const markdown =
        `# ${title}\n\n${"Digest evidence and findings.\n\n".repeat(200)}`.trimEnd();
      const note = await nativeFixtureMutations.note.create({
        parent: paper,
        content: managedArtifactContent("digest", "Digest", { markdown })
          .content,
      });
      notes.push({ noteKey: note.key, markdown });
    }
    // The recorded note is not the first digest in the article's note order.
    const recorded = notes.sort((a, b) =>
      a.noteKey.localeCompare(b.noteKey),
    )[1];
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    const image = readFileSync(
      new URL("../../addon/content/icons/favicon.png", import.meta.url),
    );
    const runtime = await startSynthesisProductionRouteHarness({
      id: "stored-topic-digest",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          if (capability === "library.artifacts.read")
            return host.artifacts.read(
              rebuildSynthesisHostArtifactReadRequest(payload),
            );
          if (capability === "library.representative_image.read")
            return {
              status: "available",
              attachmentKey: "IMAGE001",
              mimeType: "image/png",
              contentBase64: image.toString("base64"),
              alt: "Synthetic representative image",
              caption: "Synthetic caption",
              compressedBytes: image.byteLength,
              diagnostics: [],
            };
          return undefined;
        },
      },
    });
    const paperRef = `1:${paper.key}`;
    const makeArgs = (ref: string) =>
      runInNewContext("JSON.parse(source)", {
        source: JSON.stringify({
          topicId: "topic:stored-digest",
          paper_ref: ref,
          digest_ref: {
            paper_ref: ref,
            payload_type: "digest-markdown",
            note_key: recorded.noteKey,
            path: "expired-run/digest.md",
          },
          include_representative_image: true,
        }),
      });
    try {
      const result = await runtime.client.workbench.readPaperDigest(
        await toSynthesisWorkbenchPaperDigestReadRequest(
          makeArgs(paperRef),
          resolveZoteroSynthesisTopicDigestRef,
        ),
      );
      assert.equal(result.status, "available");
      assert.equal(result.digest_markdown, recorded.markdown);
      assert.equal(result.note_key, recorded.noteKey);
      assert.isFalse(result.source_changed);
      assert.equal(
        result.representative_image?.data_url,
        `data:image/png;base64,${image.toString("base64")}`,
      );
      const other = await nativeFixtureMutations.item.create({
        itemType: "journalArticle",
        libraryID: 1,
        fields: { title: "Different synthetic paper" },
      });
      const wrongParent = await runtime.client.workbench.readPaperDigest(
        await toSynthesisWorkbenchPaperDigestReadRequest(
          makeArgs(`1:${other.key}`),
          resolveZoteroSynthesisTopicDigestRef,
        ),
      );
      assert.equal(wrongParent.status, "unavailable");
      const hostCalls = runtime.recorder.hostCalls.filter(
        (call) =>
          call.capability === "library.artifacts.read" ||
          call.capability === "library.representative_image.read",
      );
      assert.deepEqual(
        hostCalls.map((call) => call.capability),
        ["library.artifacts.read", "library.representative_image.read"],
      );
      assert.notInclude(JSON.stringify(hostCalls), "expired-run/digest.md");
    } finally {
      await runtime.stop();
    }
  });

  it("rebuilds past eight catalog pages and searches the published paper through the native explorer", async function () {
    for (let index = 0; index < 8; index += 1) {
      await nativeFixtureMutations.item.create({
        itemType: "journalArticle",
        libraryID: 1,
        fields: { title: `Other paper ${index + 1}` },
      });
    }
    const title = "隧道衬砌移动装备定位方法";
    const paper = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      libraryID: 1,
      fields: { title },
    });
    const analysisNeedle = "独立分析来源核验";
    await nativeFixtureMutations.note.create({
      parent: paper,
      content: managedArtifactContent("references", "References", {
        schema: "source_reference_artifact.v1",
        references: Array.from({ length: 5 }, (_, index) => ({
          sourceReferenceId: `source-reference-${index}`,
          extraction: {
            raw: "x".repeat(60_000) + (index === 4 ? analysisNeedle : ""),
            confidence: 1,
          },
          bibliography: {
            title: `Reference ${index}`,
            authors: [],
            year: null,
          },
          matching: {},
        })),
      }).content,
    });
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    const catalog = await host.evidence.listSources({
      scope: { libraryIds: [1], itemRefs: [{ libraryId: 1, key: paper.key }] },
      sourceKinds: ["analysis"],
      scanMode: "retrieval",
    });
    assert.isEmpty(catalog.issues, JSON.stringify(catalog.issues));
    assert.isAbove(catalog.descriptors[0]?.contentLength ?? 0, 262_144);
    const identity = {
      modelId: "route-fixture",
      dimensions: 3,
      queryPrefix: "",
      documentPrefix: "",
    };
    let addPaperDuringEncoding = false;
    const runtime = await startSynthesisProductionRouteHarness({
      id: "published-explorer-host",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "retrieval.embedding.describe")
            return { enabled: true, identity };
          if (capability === "retrieval.embedding.encode") {
            if (addPaperDuringEncoding) {
              addPaperDuringEncoding = false;
              await nativeFixtureMutations.item.create({
                itemType: "journalArticle",
                libraryID: 1,
                fields: { title: "Paper added during rebuild" },
              });
            }
            return {
              identity,
              vectors: (payload.inputs as string[]).map((text) =>
                text.includes("台车") || text.includes("移动装备")
                  ? [1, 0, 0]
                  : text.includes(analysisNeedle)
                    ? [0, 1, 0]
                    : [0, 0, 1],
              ),
            };
          }
          if (capability === "library.evidence.sources")
            return host.evidence.listSources({ ...payload, limit: 1 } as never);
          if (capability === "library.evidence.read")
            return host.evidence.readSource(payload as never);
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    try {
      const request = {
        identity,
        scope: {
          libraryIds: [1],
          sourceKinds: ["metadata", "analysis"] as ["metadata", "analysis"],
          includeTopics: false,
        },
      };
      const op = await runtime.retrieval.rebuild(request);
      const done = await waitForSynthesisProductionRouteReceipt({
        operationId: op.operation_id,
        getOperation: (operation_id) =>
          runtime.retrieval.getOperation({ operation_id }),
      });
      assert.equal(done.status, "completed", JSON.stringify(done.receipt));
      const operations = await runtime.client.debug.listOperations({
        limit: 100,
      });
      assert.include(
        operations.rows.map((entry) => entry.operationId),
        op.operation_id,
      );
      const page = await runtime.retrieval.explore({ operation: "browse" });
      const row = page.rows.find((entry) => entry.itemRef?.key === paper.key);
      assert.exists(row);
      let cursor: string | undefined;
      let titlePreview = false;
      let analysisPreview = false;
      do {
        const fragments = await runtime.retrieval.explore({
          operation: "fragments",
          publication: page.publication,
          identity: row!.identity,
          ...(cursor ? { cursor } : {}),
          limit: 100,
        });
        assert.isEmpty(fragments.issues);
        for (const entry of fragments.rows) {
          titlePreview ||= entry.preview === title;
          if (
            entry.sourceKind === "analysis" &&
            entry.preview?.includes(analysisNeedle)
          ) {
            assert.isAbove(entry.start ?? 0, 262_144);
            assert.deepEqual(entry.itemRef, { libraryId: 1, key: paper.key });
            analysisPreview = true;
          }
        }
        cursor = fragments.nextCursor ?? undefined;
      } while (cursor && !(titlePreview && analysisPreview));
      assert.isTrue(titlePreview);
      assert.isTrue(analysisPreview);
      for (const query of [title, "如何为台车定位"]) {
        const found = await runtime.retrieval.explore({
          operation: "search",
          target: "paper",
          query,
        });
        assert.equal(
          found.rows[0]?.identity,
          row!.identity,
          JSON.stringify(found.issues),
        );
        assert.equal(found.rows[0]?.preview, title);
      }
      const analysis = await runtime.retrieval.explore({
        operation: "search",
        target: "paper",
        query: analysisNeedle,
      });
      assert.equal(analysis.rows[0]?.sourceKind, "analysis");
      assert.deepEqual(analysis.rows[0]?.itemRef, {
        libraryId: 1,
        key: paper.key,
      });
      assert.isAbove(analysis.rows[0]?.start ?? 0, 262_144);
      assert.include(analysis.rows[0]?.preview || "", analysisNeedle);

      const health = (await (
        await fetch(`http://127.0.0.1:${runtime.port}/synthesis/v1/health`)
      ).json()) as { serviceInstanceId: string };
      const getReadyConnection = () => ({
        discovery: {
          host: "127.0.0.1" as const,
          port: runtime.port,
          profileId: "1".repeat(64),
          serviceInstanceId: health.serviceInstanceId,
        },
        clientToken: SYNTHESIS_PRODUCTION_ROUTE_CLIENT_TOKEN,
      });
      const broker = createZoteroHostCapabilityBroker(undefined, {
        lexicalPort: createNativeSynthesisLibraryLexicalPort({
          getReadyConnection,
        }),
        retrievalPort: createNativeSynthesisLibraryRetrievalPort({
          getReadyConnection,
        }),
      });
      const mixedRequest = {
        query: "台车",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: paper.key }],
        sourceKinds: ["metadata" as const],
      };
      for (const concurrency of [3, 6]) {
        const libraryResults = await Promise.all(
          Array.from({ length: concurrency }, () =>
            broker.library.searchItems(mixedRequest),
          ),
        );
        for (const result of libraryResults) {
          assert.include(
            ["vector", "hybrid"],
            result.method,
            JSON.stringify({
              coverage: result.coverage,
              issues: result.issues.map((issue) => issue.code),
            }),
          );
          assert.equal(result.status, "completed");
          assert.equal(result.coverage.vector?.status, "complete");
          assert.deepEqual(
            result.results.map((entry) => entry.item.ref.key),
            [paper.key],
          );
          assert.isTrue(
            result.results.some((entry) =>
              entry.matches.some((match) => match.source.kind === "metadata"),
            ),
          );
        }
        const evidenceResults = await Promise.all(
          Array.from({ length: concurrency }, () =>
            runtime.client.searchEvidence(mixedRequest),
          ),
        );
        for (const result of evidenceResults) {
          assert.include(["vector", "hybrid"], result.method);
          assert.equal(result.coverage.vector?.status, "complete");
          assert.equal(result.status, "completed");
          assert.isTrue(
            result.results.some(
              (entry) =>
                entry.itemRef.libraryId === 1 &&
                entry.itemRef.key === paper.key,
            ),
          );
          assert.isTrue(
            result.results.some(
              (entry) =>
                entry.itemRef.key === paper.key &&
                entry.source.kind === "metadata" &&
                entry.content.length > 0,
            ),
          );
        }
      }

      addPaperDuringEncoding = true;
      const changed = await runtime.retrieval.rebuild({
        ...request,
        scope: { ...request.scope, sourceKinds: ["metadata"] },
      });
      const failed = await waitForSynthesisProductionRouteReceipt({
        operationId: changed.operation_id,
        getOperation: (operation_id) =>
          runtime.retrieval.getOperation({ operation_id }),
      });
      assert.isFalse(addPaperDuringEncoding);
      assert.equal(failed.status, "failed");
      const receipt = failed.receipt;
      assert(receipt?.schema === "synthesis.maintenance_receipt.v1");
      assert.deepInclude(receipt.diagnostics, {
        code: "source_changed",
        severity: "error",
      });
      const retained = await runtime.retrieval.getState();
      assert.equal(retained.status, "paused");
      assert.isString(retained.publication);
      assert.deepEqual(retained.activeScope, request.scope);
    } finally {
      await runtime.stop();
    }
  });

  it("reads verified metadata through the typed client, real Rust runtime and Broker owner", async function () {
    const item = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      fields: {
        title: "😀 verified retrieval evidence",
        abstractNote: "A bounded evidence passage.",
      },
    });
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    const runtime = await startSynthesisProductionRouteHarness({
      id: "evidence-source-owner",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "library.evidence.sources")
            return host.evidence.listSources(payload as never);
          if (capability === "library.evidence.read")
            return host.evidence.readSource(payload as never);
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    try {
      const result = await runtime.client.searchEvidence({
        query: "retrieval evidence",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["metadata"],
      });
      assert.equal(result.status, "completed");
      assert.equal(result.method, "lexical");
      assert.equal(result.results[0].content, "😀 verified retrieval evidence");
      assert.deepEqual(result.results[0].itemRef, {
        libraryId: 1,
        key: item.key,
      });
      assert.deepEqual(result.results[0].location.range, { start: 0, end: 30 });
      assert.notProperty(result.results[0], "path");
      assert.equal(result.coverage.kind, "library");
      assert.isNull(result.nextCursor);
      const unicodeQuery = "\u{20000}".repeat(4096);
      const unicodeEvidence = await runtime.client.searchEvidence({
        query: unicodeQuery,
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["metadata"],
      });
      assert.deepEqual(unicodeEvidence.results, []);
      const unicodeTopics = await runtime.client.topics.search({
        query: unicodeQuery,
      });
      assert.deepEqual(unicodeTopics.results, []);
      // The schema bound counts code points, so the real sidecar must accept
      // the 4096-code-point astral query and reject 4097 with the same code.
      const oversizedUnicodeQuery = "\u{20000}".repeat(4097);
      for (const capability of [
        "client.searchEvidence",
        "client.searchTopics",
      ] as const) {
        let oversizedError: unknown;
        try {
          await runtime.call(capability, {
            args: [{ query: oversizedUnicodeQuery }],
          });
        } catch (error) {
          oversizedError = error;
        }
        assert.equal(
          (oversizedError as { code?: string } | undefined)?.code,
          "invalid_request",
        );
      }
      // The sidecar read the search corpus over the real owner, so both
      // reverse Host capabilities are recorded from typed-consumed exchanges.
      for (const capability of [
        "library.evidence.sources",
        "library.evidence.read",
      ] as const) {
        assert.include(
          runtime.recorder.hostCalls.map((call) => call.capability),
          capability,
        );
        recordSynthesisReverseHostRequestEvidence(runtime, capability);
        recordSynthesisReverseHostResultAcceptance(runtime, capability);
      }
      const bridgeContext = {
        connectionMode: "local" as const,
        getStatus: () => ({}) as never,
        resolveSynthesisClient: () => runtime.client,
      };
      const request = {
        query: "retrieval evidence",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["metadata"],
      };
      const bridge = await executeHostBridgeCapability(
        "synthesis.search_evidence",
        request,
        bridgeContext,
      );
      assert.deepEqual(bridge, result);
      const mcp = (await handleZoteroMcpJsonRpc(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "synthesis.search_evidence", arguments: request },
        },
        bridgeContext,
      )) as any;
      assert.notProperty(mcp, "error");
      assert.deepEqual(mcp.result.structuredContent.data, result);

      await withHostBridgeCliHarness(
        {
          "synthesis evidence search": async ({ input }) =>
            (await executeHostBridgeCapability(
              "synthesis.search_evidence",
              input,
              bridgeContext,
            )) as Record<string, unknown>,
        },
        async (cli) => {
          const output = await cli.runCli([
            "--endpoint",
            cli.endpoint,
            "synthesis",
            "evidence",
            "search",
            "--query",
            JSON.stringify(request),
          ]);
          assert.equal(output.exitCode, 0, output.stderr);
          assert.deepInclude(output.output, { ok: true });
          assert.deepEqual(
            (output.output.data as { data: unknown }).data,
            result,
          );
          assert.deepInclude(cli.requests[0], {
            command: "synthesis evidence search",
            capability: "synthesis.search_evidence",
            input: request,
          });
          assert.match(
            String(cli.requests[0].headers.authorization),
            /^Bearer /,
          );
          assert.notInclude(output.stdout, "/home/");
        },
      );
    } finally {
      await runtime.stop();
    }
  });

  it("searches a canonical JSON analysis leaf through its pointer and raw range", async function () {
    const item = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      fields: { title: "JSON analysis source" },
    });
    const summary = 'bounded needle evidence with "quoted" text';
    const analysis = {
      schema: "citation_analysis_artifact.v1",
      meta: {
        language: "en",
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
      summary,
      timeline: {
        early: { summary: "", sourceReferenceIds: [] },
        mid: { summary: "", sourceReferenceIds: [] },
        recent: { summary: "", sourceReferenceIds: [] },
      },
      items: [],
      unresolved: [],
    };
    await nativeFixtureMutations.note.create({
      parent: item,
      content: managedArtifactContent(
        "citation-analysis",
        "Citation analysis",
        analysis,
      ).content,
    });
    const tempDir = await mkTempDir("synthesis-evidence-route");
    const markdownPath = joinPath(tempDir, "evidence.md");
    await writeUtf8(
      markdownPath,
      "# Fulltext\n\nbounded needle evidence in Markdown.",
    );
    await nativeFixtureMutations.attachment.createFromPath({
      parent: item,
      path: markdownPath,
      title: "evidence.md",
      mimeType: "text/markdown",
    });
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    const runtime = await startSynthesisProductionRouteHarness({
      id: "evidence-analysis-owner",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "library.evidence.sources")
            return host.evidence.listSources(payload as never);
          if (capability === "library.evidence.read")
            return host.evidence.readSource(payload as never);
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    try {
      let invalidRequest: unknown;
      try {
        await runtime.call("client.searchEvidence", {
          args: [{ query: "  " }],
        });
      } catch (error) {
        invalidRequest = error;
      }
      assert.equal(
        (invalidRequest as { code?: string } | undefined)?.code,
        "invalid_request",
      );

      const result = await runtime.client.searchEvidence({
        query: "bounded needle evidence",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["analysis"],
      });
      assert.equal(result.status, "completed");
      assert.equal(result.results.length, 1);
      assert.equal(result.results[0].format, "text");
      assert.equal(result.results[0].source.kind, "analysis");
      assert.equal(result.results[0].location.unit, "analysis_field");
      assert.equal(result.results[0].location.field, "/summary");
      assert.equal(result.results[0].content, JSON.stringify(summary));
      assert.equal(
        result.results[0].location.range.end -
          result.results[0].location.range.start,
        JSON.stringify(summary).length,
      );
      assert.notProperty(result.results[0], "path");
      assert.notInclude(JSON.stringify(result), markdownPath);

      const fulltext = await runtime.client.searchEvidence({
        query: "bounded needle evidence",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["fulltext"],
      });
      assert.equal(fulltext.results[0].source.kind, "fulltext");
      assert.equal(fulltext.results[0].format, "markdown");
      assert.include(fulltext.results[0].content, "bounded needle evidence");
      assert.notInclude(JSON.stringify(fulltext), markdownPath);
      assert.notProperty(fulltext.results[0].source, "path");
    } finally {
      await runtime.stop();
    }
  });

  it("reports unavailable and stale Broker reads as bounded issues without local paths", async function () {
    const item = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      fields: { title: "stale evidence source" },
    });
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    let readFault: "unavailable" | "stale" | "none" = "unavailable";
    let locationReadCount = 0;
    const runtime = await startSynthesisProductionRouteHarness({
      id: "evidence-source-failures",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "library.evidence.sources")
            return host.evidence.listSources(payload as never);
          if (capability === "library.evidence.read") {
            const result = await host.evidence.readSource(payload as never);
            if (payload.location) {
              locationReadCount += 1;
              if (readFault === "stale") return { outcome: "source_changed" };
            } else if (
              readFault === "unavailable" &&
              result.outcome === "available"
            ) {
              return { outcome: "source_unavailable" };
            }
            return result;
          }
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    try {
      const request = {
        query: "stale evidence",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["metadata"],
      };
      const unavailable = await runtime.client.searchEvidence(request);
      assert.deepEqual(unavailable.results, []);
      assert.isAtMost(unavailable.issues.length, 8);
      assert.isTrue(
        unavailable.issues.some((issue) => issue.code === "source_unavailable"),
      );
      assert.isTrue(
        unavailable.issues.every(
          (issue) => issue.affectedCount > 0 && issue.affectedCount <= 256,
        ),
      );
      assert.notInclude(JSON.stringify(unavailable), "/home/");

      readFault = "stale";
      const stale = await runtime.client.searchEvidence(request);
      assert.deepEqual(stale.results, []);
      assert.isAbove(locationReadCount, 0);
      assert.isTrue(
        stale.issues.some((issue) => issue.code === "source_changed"),
      );
      assert.isTrue(
        stale.issues.every(
          (issue) => issue.affectedCount > 0 && issue.affectedCount <= 256,
        ),
      );
      assert.notInclude(JSON.stringify(stale), "/home/");

      readFault = "none";
      const noMatch = await runtime.client.searchEvidence({
        ...request,
        query: "query with no matching terms",
      });
      assert.deepEqual(noMatch.results, []);
      assert.deepEqual(noMatch.issues, []);
      assert.equal(noMatch.status, "completed");
      assert.notInclude(JSON.stringify(noMatch), "/home/");
    } finally {
      await runtime.stop();
    }
  });

  it("shares collection-derived and intersected item scopes across both real search operations", async function () {
    const marker = `zzscope${Date.now().toString(36)}`;
    const collection = await nativeFixtureMutations.collection.create({
      name: "Search scope",
      libraryID: 2,
    });
    const items = [];
    for (const suffix of ["alpha", "beta"]) {
      const item = await nativeFixtureMutations.item.create({
        itemType: "journalArticle",
        libraryID: 2,
        fields: { title: `${marker} ${suffix}` },
      });
      item.addToCollection(collection.id);
      await item.saveTx();
      items.push(item);
    }
    const outside = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      libraryID: 1,
      fields: { title: `${marker} outside` },
    });
    let currentIds = [1];
    const window = {
      ZoteroPane: {
        getSelectedLibraryIDs: () => currentIds,
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;
    const sources = getZoteroHostEvidenceSourceControl(
      createZoteroHostCapabilityBroker(() => window),
    );
    const runtime = await startSynthesisProductionRouteHarness({
      id: "search-scope-parity",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "library.evidence.sources")
            return sources.listSources(payload as never);
          if (capability === "library.evidence.read")
            return sources.readSource(payload as never);
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    try {
      const health = (await (
        await fetch(`http://127.0.0.1:${runtime.port}/synthesis/v1/health`)
      ).json()) as { serviceInstanceId: string };
      const broker = createZoteroHostCapabilityBroker(() => window, {
        lexicalPort: createNativeSynthesisLibraryLexicalPort({
          getReadyConnection: () => ({
            discovery: {
              host: "127.0.0.1",
              port: runtime.port,
              profileId: "1".repeat(64),
              serviceInstanceId: health.serviceInstanceId,
            },
            clientToken: SYNTHESIS_PRODUCTION_ROUTE_CLIENT_TOKEN,
          }),
        }),
      });
      const refs = items.map((item) => ({ libraryId: 2, key: item.key }));
      const foreignRef = { libraryId: 1, key: outside.key };
      const request = {
        query: marker,
        libraryIds: [2],
        itemRefs: [
          refs[0],
          refs[0],
          refs[1],
          foreignRef,
          { libraryId: 1, key: refs[0].key },
        ],
        sourceKinds: ["metadata" as const],
      };
      for (const result of [
        await broker.library.searchItems(request),
        await runtime.client.searchEvidence(request),
      ]) {
        assert.equal(result.status, "completed");
        assert.equal(result.total, 2);
        assert.lengthOf(result.results, 2);
      }
      const collectionRequest = {
        query: marker,
        collectionRef: { libraryId: 2, key: collection.key },
        sourceKinds: ["metadata" as const],
      };
      for (const ids of [[1], [1, 2], []]) {
        currentIds = ids;
        const library = await broker.library.searchItems(collectionRequest);
        const evidence = await runtime.client.searchEvidence(collectionRequest);
        assert.sameDeepMembers(
          library.results.map((hit) => hit.item.ref),
          refs,
        );
        assert.sameDeepMembers(
          evidence.results.map((hit) => hit.itemRef),
          refs,
        );
      }
      for (const libraryIds of [[2], [1, 2]]) {
        const scope = { ...collectionRequest, libraryIds };
        const library = await broker.library.searchItems(scope);
        const evidence = await runtime.client.searchEvidence(scope);
        assert.sameDeepMembers(
          library.results.map((hit) => hit.item.ref),
          refs,
        );
        assert.sameDeepMembers(
          evidence.results.map((hit) => hit.itemRef),
          refs,
        );
      }
      for (const itemRefs of [[], [foreignRef]]) {
        for (const result of [
          await broker.library.searchItems({ ...request, itemRefs }),
          await runtime.client.searchEvidence({ ...request, itemRefs }),
        ]) {
          assert.deepInclude(result, {
            results: [],
            status: "completed",
            total: 0,
            nextCursor: null,
            hasMore: false,
          });
        }
      }
      currentIds = [2];
      const {
        libraryIds: _libraryIds,
        itemRefs: _itemRefs,
        ...currentRequest
      } = request;
      const firstLibrary = await broker.library.searchItems({
        ...currentRequest,
        limit: 1,
      });
      const firstEvidence = await runtime.client.searchEvidence({
        ...currentRequest,
        limit: 1,
      });
      assert.isNotNull(firstLibrary.nextCursor);
      assert.isNotNull(firstEvidence.nextCursor);
      currentIds = [1];
      const nextLibrary = await broker.library.searchItems({
        ...currentRequest,
        limit: 1,
        cursor: firstLibrary.nextCursor!,
      });
      const nextEvidence = await runtime.client.searchEvidence({
        ...currentRequest,
        limit: 1,
        cursor: firstEvidence.nextCursor!,
      });
      assert.sameDeepMembers(
        [...firstLibrary.results, ...nextLibrary.results].map(
          (hit) => hit.item.ref,
        ),
        refs,
      );
      assert.sameDeepMembers(
        [...firstEvidence.results, ...nextEvidence.results].map(
          (hit) => hit.itemRef,
        ),
        refs,
      );
      items[0].setField("title", `${marker} changed`);
      await items[0].saveTx();
      for (const action of [
        () =>
          broker.library.searchItems({
            ...currentRequest,
            limit: 1,
            cursor: firstLibrary.nextCursor!,
          }),
        () =>
          runtime.client.searchEvidence({
            ...currentRequest,
            limit: 1,
            cursor: firstEvidence.nextCursor!,
          }),
      ]) {
        assert.equal(
          (await captureLibrarySearchFailure(action)).code,
          "conflict",
        );
      }
    } finally {
      await runtime.stop();
    }
  });

  it("searches Library items through the real Rust lexical capability, the Broker owner and the Host Bridge CLI", async function () {
    const marker = `zzlexicalroute${Date.now().toString(36)}`;
    const items = [];
    for (const suffix of ["alpha", "beta"]) {
      items.push(
        await nativeFixtureMutations.item.create({
          itemType: "journalArticle",
          libraryID: 1,
          fields: {
            title: `Lexical route ${marker} ${suffix}`,
            abstractNote: `Bounded abstract passage carrying ${marker}.`,
          },
        }),
      );
    }
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    let now = 1_000_000;
    let lexicalExecutions = 0;
    const runtime = await startSynthesisProductionRouteHarness({
      id: "library-item-search-route",
      hostFixture: {
        async handle({ capability, payload }) {
          if (capability === "library.evidence.sources")
            return host.evidence.listSources(payload as never);
          if (capability === "library.evidence.read")
            return host.evidence.readSource(payload as never);
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
      },
    });
    // The private lexical port is the only seam between the Broker owner and
    // the real Rust retrieval application running in the sidecar process.
    const health = (await (
      await fetch(`http://127.0.0.1:${runtime.port}/synthesis/v1/health`)
    ).json()) as { serviceInstanceId: string };
    const lexicalPort = createNativeSynthesisLibraryLexicalPort({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: runtime.port,
          profileId: "1".repeat(64),
          serviceInstanceId: health.serviceInstanceId,
        },
        clientToken: SYNTHESIS_PRODUCTION_ROUTE_CLIENT_TOKEN,
      }),
    });
    const broker = createZoteroHostCapabilityBroker(undefined, {
      now: () => now,
      lexicalPort: {
        async execute(request, control) {
          lexicalExecutions += 1;
          return lexicalPort.execute(request, control);
        },
      },
    });
    try {
      const request = {
        query: marker,
        libraryIds: [1],
        itemRefs: items.map((item) => ({ libraryId: 1, key: item.key })),
        sourceKinds: ["metadata" as const],
      };
      const result = await broker.library.searchItems(request);
      assertLibrarySearchEnvelope(result);
      assert.equal(result.status, "completed");
      assert.equal(lexicalExecutions, 1);
      assert.sameMembers(
        result.results.map((entry) => entry.item.ref.key),
        items.map((item) => item.key),
      );
      for (const entry of result.results) {
        assert.equal(entry.item.kind, "regular");
        assert.equal(entry.item.ref.libraryId, 1);
        assert.isNotEmpty(entry.matches);
        assert.isTrue(
          entry.matches.some(
            (match) =>
              match.source.kind === "metadata" &&
              match.matchedTerms.some((term) => term.includes(marker)),
          ),
        );
        for (const match of entry.matches) {
          assert.isNotEmpty(match.sourceVersion);
          assert.isBoolean(match.phraseMatch);
          assert.isAtLeast(
            match.location.range.end,
            match.location.range.start,
          );
        }
      }

      const bridgeContext = {
        connectionMode: "local" as const,
        getStatus: () => ({}) as never,
        resolveZoteroHostCapabilityBroker: () => broker,
      };
      const bridge = await executeHostBridgeCapability(
        "library.search_items",
        request,
        bridgeContext,
      );
      assert.deepEqual(bridge, result);
      const mcp = (await handleZoteroMcpJsonRpc(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "library.search_items", arguments: request },
        },
        bridgeContext,
      )) as any;
      assert.notProperty(mcp, "error");
      assert.deepEqual(mcp.result.structuredContent.data, result);

      // Every capability call must resolve the same Broker owner, otherwise a
      // returned cursor could never continue its bounded round.
      assert.strictEqual(
        resolveZoteroHostCapabilityBroker(),
        resolveZoteroHostCapabilityBroker(),
      );
      const firstPage = (await executeHostBridgeCapability(
        "library.search_items",
        { ...request, limit: 1 },
        bridgeContext,
      )) as LibraryItemSearchResultDto;
      assertLibrarySearchEnvelope(firstPage);
      assert.lengthOf(firstPage.results, 1);
      assert.isTrue(firstPage.hasMore);
      assert.isNotEmpty(firstPage.nextCursor);
      const executionsBeforeContinuation = lexicalExecutions;
      const secondPage = (await executeHostBridgeCapability(
        "library.search_items",
        { ...request, limit: 1, cursor: firstPage.nextCursor as string },
        bridgeContext,
      )) as LibraryItemSearchResultDto;
      assertLibrarySearchEnvelope(secondPage);
      assert.lengthOf(secondPage.results, 1);
      assert.notEqual(
        secondPage.results[0].item.ref.key,
        firstPage.results[0].item.ref.key,
      );
      assert.sameMembers(
        [firstPage, secondPage].flatMap((page) =>
          page.results.map((entry) => entry.item.ref.key),
        ),
        items.map((item) => item.key),
      );
      // One bounded round backs the whole continuation, and an expired basis
      // fails instead of starting a replacement search.
      assert.equal(lexicalExecutions, executionsBeforeContinuation);
      now += 60_001;
      const expired = await captureLibrarySearchFailure(() =>
        executeHostBridgeCapability(
          "library.search_items",
          { ...request, limit: 1, cursor: firstPage.nextCursor as string },
          bridgeContext,
        ),
      );
      assert.equal(expired.name, "ZoteroHostCapabilityError");
      assert.equal(expired.code, "conflict");
      assert.equal(lexicalExecutions, executionsBeforeContinuation);

      const staleCursor = await captureLibrarySearchFailure(() =>
        executeHostBridgeCapability(
          "library.search_items",
          { ...request, cursor: "library-search:not-a-continuation" },
          bridgeContext,
        ),
      );
      assert.equal(staleCursor.code, "conflict");
      assert.equal(lexicalExecutions, executionsBeforeContinuation);

      await withHostBridgeCliHarness(
        {
          "library item search": async ({ input }) =>
            (await executeHostBridgeCapability(
              "library.search_items",
              input,
              bridgeContext,
            )) as Record<string, unknown>,
        },
        async (cli) => {
          const output = await cli.runCli([
            "--endpoint",
            cli.endpoint,
            "library",
            "item",
            "search",
            "--query",
            JSON.stringify(request),
          ]);
          assert.equal(output.exitCode, 0, output.stderr);
          assert.deepInclude(output.output, { ok: true });
          assert.deepEqual(
            (output.output.data as { data: unknown }).data,
            result,
          );
          assert.deepInclude(cli.requests[0], {
            command: "library item search",
            capability: "library.search_items",
            input: request,
          });
          assert.notInclude(output.stdout, "/home/");
        },
      );
    } finally {
      await runtime.stop();
    }
  });

  it("records the typed host error and the malformed host results the sidecar consumed", async function () {
    const item = await nativeFixtureMutations.item.create({
      itemType: "journalArticle",
      fields: { title: "faulted evidence source" },
    });
    const host = createZoteroSynthesisHostReadPort({ libraryId: 1 });
    let fault: "none" | "typed" | "untyped" | "malformed" = "none";
    let faultyCapability = "library.evidence.sources";
    // The mutation that makes a transported reverse Host result malformed.
    let malform: ((value: Record<string, unknown>) => unknown) | undefined;
    const runtime = await startSynthesisProductionRouteHarness({
      id: "evidence-source-fault-transport",
      hostFixture: {
        async handle({ capability, payload }) {
          const malformed =
            fault === "malformed" && faultyCapability === capability;
          if (capability === "library.evidence.sources") {
            const sources = (await host.evidence.listSources(
              payload as never,
            )) as Record<string, unknown>;
            return malformed && malform ? malform(sources) : sources;
          }
          if (capability === "library.evidence.read") {
            const read = (await host.evidence.readSource(
              payload as never,
            )) as Record<string, unknown>;
            return malformed && malform ? malform(read) : read;
          }
          if (capability === "webdav.describe")
            return SYNTHESIS_DISABLED_WEBDAV_DESCRIPTION;
          return { items: [], missingPaperRefs: [] };
        },
        error({ capability }) {
          if (capability !== faultyCapability) return undefined;
          if (fault === "typed")
            return {
              code: "unavailable",
              details: { reason: "reverse_host_fixture_unavailable" },
            };
          if (fault === "untyped") return {};
          return undefined;
        },
      },
    });
    try {
      const request = {
        query: "faulted evidence source",
        libraryIds: [1],
        itemRefs: [{ libraryId: 1, key: item.key }],
        sourceKinds: ["metadata" as const],
      };
      const failedCodes = (capability: string) =>
        runtime
          .observations()
          .filter(
            (event) =>
              event.boundary === "reverse-host" &&
              event.phase === "call-failed" &&
              event.identities?.capability === capability,
          )
          .map((event) => String(event.code || ""));
      // A host fault is bounded per source: the search completes with no
      // result and an allowlisted issue instead of rejecting, so the issue code
      // plus the typed transport code are the observable failure of the read.
      const faultedSearch = async () => {
        const result = await runtime.client.searchEvidence(request);
        assert.deepEqual(result.results, []);
        return result;
      };
      for (const attempt of [
        {
          fault: "typed" as const,
          capability: "library.evidence.sources" as const,
          issue: "source_unavailable",
          transport: "reverse_host_fixture_unavailable",
        },
        {
          fault: "untyped" as const,
          capability: "library.evidence.sources" as const,
          issue: "source_unavailable",
          transport: "reverse_host_response_envelope_invalid",
        },
        {
          fault: "typed" as const,
          capability: "library.evidence.read" as const,
          issue: "source_read_failed",
          transport: "reverse_host_fixture_unavailable",
        },
        {
          fault: "untyped" as const,
          capability: "library.evidence.read" as const,
          issue: "source_read_failed",
          transport: "reverse_host_response_envelope_invalid",
        },
      ]) {
        fault = attempt.fault;
        faultyCapability = attempt.capability;
        const result = await faultedSearch();
        assert.includeMembers(
          result.issues.map((issue) => issue.code),
          [attempt.issue],
        );
        assert.include(
          runtime.recorder.hostCalls.map((call) => call.capability),
          attempt.capability,
        );
        const codes = failedCodes(attempt.capability);
        assert.equal(codes.at(-1), attempt.transport);
        recordSynthesisReverseHostErrorEvidence({
          harness: runtime,
          capability: attempt.capability,
          nativeFailureCode: codes.at(-1) as string,
        });
      }
      for (const attempt of [
        {
          capability: "library.evidence.sources" as const,
          malform: ({ scope: _scope, ...rest }: Record<string, unknown>) =>
            rest,
          rejectedBy: "call" as const,
          assertTransported: (result: Record<string, unknown>) =>
            assert.notProperty(result, "scope"),
        },
        {
          capability: "library.evidence.sources" as const,
          malform: (value: Record<string, unknown>) => ({
            ...value,
            __unexpected: true,
          }),
          rejectedBy: "call" as const,
          assertTransported: (result: Record<string, unknown>) =>
            assert.property(result, "__unexpected"),
        },
        {
          capability: "library.evidence.read" as const,
          // A read result is only usable with its exact seven fields, so an
          // extra field is refused as an unusable source.
          malform: (value: Record<string, unknown>) => ({
            ...value,
            __unexpected: true,
          }),
          rejectedBy: "source" as const,
          assertTransported: (result: Record<string, unknown>) =>
            assert.property(result, "__unexpected"),
        },
      ]) {
        fault = "malformed";
        faultyCapability = attempt.capability;
        malform = attempt.malform;
        let failure: { code?: string } | undefined;
        let result:
          | Awaited<ReturnType<typeof runtime.client.searchEvidence>>
          | undefined;
        try {
          result = await runtime.client.searchEvidence(request);
        } catch (error) {
          failure = error as { code?: string };
        }
        let nativeFailureCode = String(failure?.code || "");
        if (attempt.rejectedBy === "source") {
          assert.isUndefined(failure);
          assert.deepEqual(result?.results, []);
          assert.includeMembers(
            result?.issues.map((issue) => issue.code),
            ["invalid_source"],
          );
          nativeFailureCode = "invalid_source";
        } else {
          assert.isDefined(failure, "expected the malformed result to fail");
          assert.isNotEmpty(nativeFailureCode);
        }
        // The malformed result really reached the sidecar, so the recorded
        // rejection is a transported instance and not a local mutation.
        const transported = runtime.recorder.hostCalls
          .filter((call) => call.capability === attempt.capability)
          .at(-1);
        attempt.assertTransported(
          transported?.result as Record<string, unknown>,
        );
        recordSynthesisReverseHostResultRejection({
          harness: runtime,
          capability: attempt.capability,
          nativeFailureCode,
        });
      }
    } finally {
      await runtime.stop();
    }
  });
});
