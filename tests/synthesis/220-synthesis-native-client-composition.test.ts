import { assert } from "chai";
import { getPref, setPref } from "../../src/utils/prefs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { mock } from "node:test";
import { runInNewContext } from "node:vm";
import {
  clearRuntimeLogs,
  listRuntimeLogs,
} from "../../src/modules/runtimeLogManager";
import { beginSynthesisSidecarBusinessAudit } from "../../src/modules/synthesis/sidecar/synthesisSidecarBusinessAudit";
import {
  SynthesisClientError,
  SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_ENCODING,
  SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_VERSION,
  SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITIES,
  SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITY_FINGERPRINT,
  SYNTHESIS_TOPIC_WORKBENCH_SCHEMA_ID,
  canonicalizeSynthesisContractJsonArtifact,
  hashSynthesisContractCanonicalJson,
  type SynthesisSidecarProductionClientCapability,
  type SynthesisClient,
  type SynthesisWorkbenchReadState,
  type SynthesisWorkbenchSurfaceName,
} from "../../packages/synthesis-contracts/src";
import { inspectSynthesisProductionCapabilities } from "../../scripts/synthesis/check-synthesis-production-capabilities";
import {
  SYNTHESIS_PRODUCTION_BASELINE_FIXTURE,
  inspectSynthesisProductionBaselineEvidence,
  readSynthesisProductionSurfaceCorpora,
  type SynthesisProductionBaselineFixture,
} from "../../scripts/synthesis/synthesisProductionSurfaceCorpora";
import {
  createNativeSynthesisClientComposition,
  createNativeSynthesisLibraryLexicalPort,
  createNativeSynthesisLibraryRetrievalPort,
  createNativeSynthesisRetrievalPort,
} from "../../src/modules/synthesisClient/nativeComposition";
import { toSynthesisWorkbenchReadState } from "../../src/modules/synthesisClient/workbenchUiAdapter";
import { createDefaultSynthesisUiState } from "../../src/modules/synthesis/uiModel";
import {
  setDebugModeOverrideForTests,
  setSynthesisSidecarDiagnosticsSourceOverrideForTests,
} from "../../src/modules/debugMode";
import {
  createSynthesisSidecarRpcClient,
  SynthesisSidecarRpcError,
} from "../../src/modules/synthesis/sidecar/synthesisSidecarRpcClient";
import {
  readSynthesisSidecarTraceSnapshot,
  resetSynthesisSidecarTraceForTests,
} from "../../src/modules/synthesis/sidecar/synthesisSidecarTrace";
import {
  SYNTHESIS_PRODUCTION_RPC_TRANSPORT_GRACE_MS,
  SYNTHESIS_PRODUCTION_RPC_TRANSPORT_ERRORS,
  synthesisProductionOperationPolicy,
  synthesisProductionOperationDeadlineMs,
  synthesisProductionOperationWorkDeadlineMs,
  synthesisProductionTransportDeadlineMs,
} from "../../src/modules/synthesis/production/synthesisProductionRpcPolicy";

const ROOT = path.resolve(import.meta.dirname, "../..");

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const lifecycleConnection = {
  discovery: {
    host: "127.0.0.1" as const,
    port: 1234,
    profileId: "1".repeat(64),
    serviceInstanceId: "lifecycle-test",
  },
  clientToken: "token",
};

function submitLifecycleInput(
  client: SynthesisClient,
  kind: "plan" | "assets",
) {
  return kind === "plan"
    ? client.workflowApply.applyTopicPlan({
        kind: "topic_plan",
        operation: "reconcile",
        base_graph_hash: `sha256:${"1".repeat(64)}`,
        library_index_hash: `sha256:${"2".repeat(64)}`,
        topic_actions: [],
        relation_proposals: [],
        coverage_manifest_path: "coverage/topic-plan.json",
        recommended_updates: Array.from(
          { length: 250 },
          (_, index) => `${index}:${"x".repeat(3990)}`,
        ),
      })
    : client.workflowApply.applyTopicSynthesisResult({
        bundle: {
          kind: "topic_synthesis",
          operation: "create",
          language: "en",
          topic_id: "topic:large",
          topic_definition: { id: "topic:large", title: "Large Topic" },
        },
        assets: [
          {
            id: "asset/0001",
            mediaType: "text/markdown",
            text: "x".repeat(900_000),
          },
        ],
      });
}

const lifecycleTransferStatus = {
  sessionId: "native-transfer:lifecycle",
  state: "receiving_input",
  input: { receivedPages: 0, totalPages: 1, stagedBytes: 900_000 },
  execution: { attempts: 0 },
  stagedBytes: 900_000,
  createdAtMs: 1,
  lastActivityAtMs: 2,
};

describe("Synthesis foreground sidecar admission", function () {
  it("serializes one search per service instance, lets control RPC pass, and cancels queued work", async function () {
    const firstFetch = deferred<Response>();
    const calls: string[] = [];
    const requestIds: string[] = [];
    const rpc = createSynthesisSidecarRpcClient({
      fetch: (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as {
          requestId: string;
          capability: string;
        };
        calls.push(body.capability);
        requestIds.push(body.requestId);
        if (body.capability === "library.retrieval.execute") {
          return firstFetch.promise;
        }
        return new Response(
          JSON.stringify({
            ok: true,
            requestId: body.requestId,
            serviceInstanceId: "service",
            data: {},
          }),
        );
      }) as typeof fetch,
    });
    const connection = {
      baseUrl: "http://127.0.0.1:32001",
      profileId: "profile",
      clientToken: "token",
      serviceInstanceId: "service",
    };
    const execute = (
      capability: "library.retrieval.execute" | "client.getRetrievalState",
      signal?: AbortSignal,
    ) =>
      rpc.call({
        connection,
        capability,
        payload: {},
        signal,
        rebuildResult: (value) => value,
      });
    const first = execute("library.retrieval.execute");
    await Promise.resolve();
    const canceled = new AbortController();
    const queued = execute("library.retrieval.execute", canceled.signal);
    const control = execute("client.getRetrievalState");
    await control;
    canceled.abort();
    const queuedFailure = await queued.then(
      () => assert.fail("A canceled queued search must be rejected"),
      (error: unknown) => error,
    );
    assert.instanceOf(queuedFailure, SynthesisSidecarRpcError);
    assert.equal(
      (queuedFailure as SynthesisSidecarRpcError).code,
      "worker_canceled",
    );
    assert.deepEqual(calls, [
      "client.getRetrievalState",
      "library.retrieval.execute",
    ]);
    firstFetch.resolve(
      new Response(
        JSON.stringify({
          ok: true,
          requestId: requestIds[1],
          serviceInstanceId: "service",
          data: {},
        }),
      ),
    );
    await first;
  });

  it("bounds the pending search queue per service instance", async function () {
    const firstFetch = deferred<Response>();
    const requestIds: string[] = [];
    let fetchCount = 0;
    const rpc = createSynthesisSidecarRpcClient({
      fetch: (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { requestId: string };
        requestIds.push(body.requestId);
        fetchCount += 1;
        if (fetchCount === 1) return firstFetch.promise;
        return new Response(
          JSON.stringify({
            ok: true,
            requestId: body.requestId,
            serviceInstanceId: "service",
            data: {},
          }),
        );
      }) as typeof fetch,
    });
    const args = {
      connection: {
        baseUrl: "http://127.0.0.1:32001",
        profileId: "profile",
        clientToken: "token",
        serviceInstanceId: "service",
      },
      capability: "library.retrieval.execute" as const,
      payload: {},
      rebuildResult: (value: unknown) => value,
    };
    const first = rpc.call(args);
    const waiting = Array.from({ length: 8 }, () => rpc.call(args));
    const overflow = await rpc.call(args).then(
      () => assert.fail("The ninth pending search must be rejected"),
      (error: unknown) => error,
    );
    assert.instanceOf(overflow, SynthesisSidecarRpcError);
    assert.equal(
      (overflow as SynthesisSidecarRpcError).details.reason,
      "foreground_search_queue_full",
    );
    assert.equal(
      (overflow as SynthesisSidecarRpcError).details.retryable,
      true,
    );
    firstFetch.resolve(
      new Response(
        JSON.stringify({
          ok: true,
          requestId: requestIds[0],
          serviceInstanceId: "service",
          data: {},
        }),
      ),
    );
    await Promise.all([first, ...waiting]);
    assert.equal(fetchCount, 9);
  });

  it("admits all six search routes through one instance queue and traces queue wait", async function () {
    setDebugModeOverrideForTests(true);
    setSynthesisSidecarDiagnosticsSourceOverrideForTests(true);
    resetSynthesisSidecarTraceForTests();
    const firstFetch = deferred<Response>();
    const calls: string[] = [];
    const requestIds: string[] = [];
    const rpc = createSynthesisSidecarRpcClient({
      fetch: (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as {
          requestId: string;
          capability: string;
        };
        calls.push(body.capability);
        requestIds.push(body.requestId);
        if (calls.length === 1) return firstFetch.promise;
        return new Response(
          JSON.stringify({
            ok: true,
            requestId: body.requestId,
            serviceInstanceId: "service",
            data: {},
          }),
        );
      }) as typeof fetch,
    });
    const connection = {
      baseUrl: "http://127.0.0.1:32001",
      profileId: "profile",
      clientToken: "token",
      serviceInstanceId: "service",
    };
    const searches = [
      ["library.retrieval.execute", {}],
      ["client.searchEvidence", { args: [{}] }],
      ["client.searchTopics", { args: [{}] }],
      ["client.searchSemanticEvidence", { args: [{}] }],
      ["client.recommendSimilarPapers", { args: [{}] }],
      ["client.exploreRetrievalIndex", { args: [{ operation: "search" }] }],
    ] as const;
    const pending = searches.map(([capability, payload]) =>
      rpc.call({
        connection,
        capability,
        payload,
        rebuildResult: (value) => value,
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    assert.lengthOf(calls, 1);
    firstFetch.resolve(
      new Response(
        JSON.stringify({
          ok: true,
          requestId: requestIds[0],
          serviceInstanceId: "service",
          data: {},
        }),
      ),
    );
    await Promise.all(pending);
    assert.lengthOf(calls, searches.length);
    const events = readSynthesisSidecarTraceSnapshot().traces.flatMap(
      (trace) => trace.events,
    );
    assert.equal(
      events.filter((event) => typeof event.metrics?.queueWaitMs === "number")
        .length,
      searches.length,
    );
    resetSynthesisSidecarTraceForTests();
    setDebugModeOverrideForTests(undefined);
    setSynthesisSidecarDiagnosticsSourceOverrideForTests(undefined);
  });
});

describe("private Library lexical composition", function () {
  it("invalidates an enhanced continuation when Host embedding is disabled", async function () {
    const previous = getPref("synthesisEmbeddingEnabled");
    const library = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 32001,
          profileId: "profile",
          serviceInstanceId: "service",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          return args.rebuildResult({
            enabled: true,
            status: "ready",
            activeIdentity: {
              modelId: "fixture",
              dimensions: 2,
              queryPrefix: "",
              documentPrefix: "",
            },
            pendingIdentity: null,
            activeScope: {
              libraryIds: [1],
              sourceKinds: ["metadata"],
              includeTopics: false,
            },
            pendingScope: null,
            publication: "publication:1",
            progress: {
              completedGroups: 1,
              totalGroups: 1,
              completedFragments: 1,
              failedGroups: 0,
              missingGroups: 0,
            },
            updatedAt: null,
            issues: [],
          });
        },
      },
    });
    try {
      setPref("synthesisEmbeddingEnabled", true);
      assert.equal(await library.getPublication(), "publication:1");
      setPref("synthesisEmbeddingEnabled", false);
      assert.isNull(await library.getPublication());
    } finally {
      setPref("synthesisEmbeddingEnabled", previous);
    }
  });
  it("validates retrieval configuration before transport and observes publication without encoding", async function () {
    const calls: string[] = [];
    const port = createNativeSynthesisRetrievalPort({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 32001,
          profileId: "profile",
          serviceInstanceId: "service",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push(args.capability);
          return args.rebuildResult({
            enabled: true,
            status: "ready",
            activeIdentity: {
              modelId: "fixture",
              dimensions: 2,
              queryPrefix: "",
              documentPrefix: "",
            },
            pendingIdentity: null,
            activeScope: {
              libraryIds: [1],
              sourceKinds: ["metadata"],
              includeTopics: false,
            },
            pendingScope: null,
            publication: "publication:1",
            progress: {
              completedGroups: 1,
              totalGroups: 1,
              completedFragments: 1,
              failedGroups: 0,
              missingGroups: 0,
            },
            updatedAt: null,
            issues: [],
          });
        },
      },
    });
    try {
      await port.build({
        identity: {
          modelId: "fixture",
          dimensions: 0,
          queryPrefix: "",
          documentPrefix: "",
        },
        scope: {
          libraryIds: [1],
          sourceKinds: ["metadata"],
          includeTopics: false,
        },
      });
      assert.fail("Invalid dimension was accepted");
    } catch (error) {
      assert.instanceOf(error, SynthesisClientError);
    }
    assert.isEmpty(calls);
    assert.equal((await port.getState()).publication, "publication:1");
    assert.deepEqual(calls, ["client.getRetrievalState"]);
    const library = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => null,
    });
    try {
      await library.getPublication();
      assert.fail("Missing owner was accepted");
    } catch (error) {
      assert.instanceOf(error, SynthesisClientError);
    }
  });
  for (const request of [
    { query: "evidence" },
    { query: "evidence", libraryIds: [1], cursor: "foreign-cursor" },
  ]) {
    it("rejects an unresolved or paged private request before owner lookup", async function () {
      let ownerLookups = 0;
      const port = createNativeSynthesisLibraryLexicalPort({
        getReadyConnection: () => {
          ownerLookups += 1;
          return null;
        },
      });
      let failure: unknown;
      try {
        await port.execute(request as never);
      } catch (error) {
        failure = error;
      }
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal((failure as SynthesisClientError).code, "invalid_request");
      assert.equal(ownerLookups, 0);
    });
  }

  for (const [sidecarCode, expectedCode] of [
    ["worker_result_invalid", "internal"],
    ["internal_error", "internal"],
    ["response_body_too_large", "internal"],
    ["worker_timeout", "timeout"],
    ["request_timeout", "timeout"],
    ["operation_timeout", "timeout"],
    ["service_unavailable", "unavailable"],
    ["basis_mismatch", "conflict"],
  ] as const) {
    it(`preserves ${sidecarCode} as ${expectedCode}`, async function () {
      const port = createNativeSynthesisLibraryLexicalPort({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 32001,
            profileId: "profile",
            serviceInstanceId: "service",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call() {
            throw new SynthesisSidecarRpcError(sidecarCode);
          },
        },
      });
      let failure: unknown;
      try {
        await port.execute({ query: "evidence", libraryIds: [1] });
      } catch (error) {
        failure = error;
      }
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal((failure as SynthesisClientError).code, expectedCode);
    });
  }

  it("injects native lexical execution without expanding the public client", async function () {
    const connection = {
      discovery: {
        host: "127.0.0.1" as const,
        port: 32001,
        profileId: "profile",
        serviceInstanceId: "service",
      },
      clientToken: "token",
    };
    const result = {
      result: {
        results: [],
        status: "completed",
        method: "lexical",
        coverage: {
          kind: "library",
          sources: {
            metadata: { status: "complete", sourcesScanned: 0 },
            fulltext: { status: "not_requested", sourcesScanned: 0 },
            analysis: { status: "not_requested", sourcesScanned: 0 },
          },
        },
        issues: [],
        nextCursor: null,
        hasMore: false,
        total: 0,
      },
      scope: { libraryIds: [1] },
      descriptors: [],
      catalogIssues: [],
      catalogLimited: false,
    };
    const port = createNativeSynthesisLibraryLexicalPort({
      getReadyConnection: () => connection,
      rpcClient: {
        async call(args) {
          assert.strictEqual(args.capability, "library.lexical.execute");
          assert.deepEqual(args.payload, {
            query: "evidence",
            libraryIds: [1],
            sourceKinds: ["metadata"],
          });
          return args.rebuildResult(result);
        },
      },
    });
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => connection,
    });
    assert.notProperty(composition.client, "searchItems");
    assert.deepEqual(
      await port.execute({
        query: "evidence",
        libraryIds: [1],
        sourceKinds: ["metadata"],
      }),
      result,
    );
    await composition.dispose();
  });
});

const EMPTY_REVIEW_SUMMARY = {
  openCount: 0,
  indexCount: 0,
  referenceMatchingCount: 0,
  conceptCount: 0,
  topicGraphCount: 0,
};

const EMPTY_REFERENCE_CACHE_STATUS = {
  cache_key: "reference-sidecar:library",
  status: "missing",
  source_hash: "",
  basis_hash: "",
  refreshed_at: "",
  updated_at: "",
  diagnostics: [],
  allowed_actions: [],
};

const EMPTY_TOPIC_PROJECTION = {
  libraryId: 1,
  artifacts: [],
  deletedArtifacts: { rows: [], total: 0 },
  topicPage: {
    cursor: "",
    next_cursor: "",
    has_more: false,
    returned: 0,
    total: 0,
    limit: 50,
  },
};

const EMPTY_TOPIC_GRAPH = {
  nodes: [],
  edges: [],
  reviewItems: [],
  manifest: {
    manifest_hash: null,
    node_count: 0,
    edge_count: 0,
    review_count: 0,
    updated_at: "",
  },
  projection: {
    target: "topic-graph-index",
    stale: false,
    last_rebuild_at: "",
    diagnostics: [],
  },
  diagnostics: [],
};

const EMPTY_CONCEPTS = {
  concepts: [],
  senses: [],
  aliases: [],
  relations: [],
  manifest: {
    manifest_hash: null,
    concept_count: 0,
    sense_count: 0,
    alias_count: 0,
    relation_count: 0,
    updated_at: "",
    projection_target: "concept-kb-index",
  },
  projection: {
    target: "concept-kb-index",
    stale: false,
    last_rebuild_at: "",
    diagnostics: [],
  },
  diagnostics: [],
  overlayEntries: [],
  reviewItems: [],
  topicLinks: [],
};

function workbenchSurfaceResult(
  surface: SynthesisWorkbenchSurfaceName,
  state: SynthesisWorkbenchReadState,
) {
  if (surface === "home") return EMPTY_TOPIC_PROJECTION;
  if (surface === "topics") {
    return { ...EMPTY_TOPIC_PROJECTION, topicGraph: EMPTY_TOPIC_GRAPH };
  }
  if (surface === "index") {
    return {
      libraryId: 1,
      registry: { rows: [], cacheStatus: EMPTY_REFERENCE_CACHE_STATUS },
      reviews: { summary: EMPTY_REVIEW_SUMMARY },
    };
  }
  if (surface === "review") {
    if (state.reviews.activeTab === "concepts") {
      return {
        libraryId: 1,
        concepts: {
          ...EMPTY_CONCEPTS,
          reviewPage: { cursor: "0", limit: 25, total: 0 },
        },
        reviews: { summary: EMPTY_REVIEW_SUMMARY },
      };
    }
    if (state.reviews.activeTab === "topic_graph") {
      return {
        libraryId: 1,
        topicGraph: {
          ...EMPTY_TOPIC_GRAPH,
          reviewPage: {
            cursor: "0",
            limit: 25,
            edge_total: 0,
            review_total: 0,
          },
        },
        reviews: { summary: EMPTY_REVIEW_SUMMARY },
      };
    }
    return {
      libraryId: 1,
      registry: {
        rows: [],
        cleanupProposals: [],
        matchProposals: [],
        matchTargetCandidates: [],
        canonicalRows: [],
        cacheStatus: EMPTY_REFERENCE_CACHE_STATUS,
        reviewPage: {
          cursor: "0",
          next_cursor: "",
          has_more: false,
          limit: 25,
          match_total: 0,
          cleanup_total: 0,
        },
      },
      reviews: { summary: EMPTY_REVIEW_SUMMARY },
    };
  }
  if (surface === "graph") {
    return {
      libraryId: 1,
      graph: {
        graph_hash: "",
        layoutStatus: "missing",
        page: {
          nextCursor: "",
          hasMore: false,
          totalNodes: 0,
          totalEdges: 0,
          totalHoverNodes: 0,
          totalHoverEdges: 0,
          returnedNodes: 0,
          returnedEdges: 0,
          returnedHoverNodes: 0,
          returnedHoverEdges: 0,
          querySignature: "",
          layoutStatus: "missing",
          windowStatus: "complete",
          roleOptions: [],
          responseBudgetBytes: 1,
        },
        diagnostics: {
          storage: "sqlite",
          bounded: true,
          semantic_slice: "library_and_shared_external",
          displayed_node_count: 0,
          hover_only_external_count: 0,
          displayed_edge_count: 0,
          hover_only_edge_count: 0,
          cache_status: "missing",
          cache_key: "citation-graph:library",
          layout_status: "missing",
          layout_source: "sqlite",
        },
        topicScopes: [],
        topicScopePage: {
          cursor: "0",
          nextCursor: "",
          returned: 0,
          total: 0,
          limit: 100,
          hasMore: false,
        },
        hoverOnlyNodes: [],
        hoverOnlyEdges: [],
        nodes: [],
        edges: [],
      },
    };
  }
  if (surface === "tags") {
    return {
      libraryId: 1,
      tags: {
        entries: [],
        aliases: {},
        abbrev: {},
        protocol: {
          version: "1.0.0",
          tag_pattern: "^[a-z]+:[a-z]+$",
          max_tag_length: 128,
          facets: ["method"],
        },
        manifest: {
          manifest_hash: `sha256:${"0".repeat(64)}`,
          entry_count: 0,
          tag_count: 0,
          active_count: 0,
          updated_at: "",
          source_protocol_version: "1.0.0",
          projection_target: "tag-vocabulary-index",
        },
        validation_warnings: [],
        staged: [],
      },
    };
  }
  if (surface === "concepts") {
    return { libraryId: 1, concepts: EMPTY_CONCEPTS };
  }
  return {
    libraryId: 1,
    reader: {
      ok: false,
      status: "unavailable",
      topicId: "",
      title: "",
      source_papers: [],
      diagnostics: ["reader_topic_unselected"],
    },
  };
}

describe("Synthesis native client composition", function () {
  it("cleans a known begin session even when begin consumes the remaining budget", async function () {
    const originalNow = Date.now;
    let now = originalNow();
    Date.now = () => now;
    const actions: string[] = [];
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => lifecycleConnection,
      rpcClient: {
        async call(args) {
          const action = String(args.payload.action);
          actions.push(action);
          if (action === "begin") {
            now += 12_100;
            return args.rebuildResult(lifecycleTransferStatus);
          }
          assert.equal(action, "cancel");
          return args.rebuildResult({ canceled: true });
        },
      },
    });
    try {
      const failure = await submitLifecycleInput(
        composition.client,
        "plan",
      ).then(
        () => null,
        (error: unknown) => error,
      );
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal(
        (failure as SynthesisClientError).details?.sidecarCode,
        "request_timeout",
      );
      assert.deepEqual(actions, ["begin", "cancel"]);
    } finally {
      Date.now = originalNow;
      await composition.dispose();
    }
  });

  for (const kind of ["plan", "assets"] as const) {
    for (const consumedMs of [4000, 12_100]) {
      it(`shares the total budget through ${kind} staging (${consumedMs} ms consumed)`, async function () {
        const originalNow = Date.now;
        let now = originalNow();
        Date.now = () => now;
        const actions: string[] = [];
        let businessDeadline = 0;
        const composition = createNativeSynthesisClientComposition({
          getReadyConnection: () => lifecycleConnection,
          rpcClient: {
            async call(args) {
              const action = String(args.payload.action ?? args.capability);
              actions.push(action);
              if (
                action === "put_input_page" &&
                !actions.slice(0, -1).includes(action)
              ) {
                now += consumedMs;
              }
              if (action === "cancel") {
                assert.equal(args.deadlineMs, 1000);
                assert.isUndefined(args.signal);
                return args.rebuildResult({ canceled: true });
              }
              if (args.capability.startsWith("client.")) {
                businessDeadline = args.deadlineMs!;
                return args.rebuildResult(
                  kind === "plan"
                    ? {
                        status: "conflict",
                        graph_hash: `sha256:${"0".repeat(64)}`,
                        coverage_stale: false,
                        recommended_updates: [],
                        diagnostics: [],
                        receipt: null,
                      }
                    : {
                        ok: true,
                        status: "persisted",
                        topicId: "topic:large",
                        operationId: "topic-apply:large",
                        hashes: {},
                        mismatches: [],
                        warnings: [],
                      },
                );
              }
              return args.rebuildResult({
                ...lifecycleTransferStatus,
                state:
                  action === "seal_input" ? "input_sealed" : "receiving_input",
              });
            },
          },
        });
        try {
          const outcome = await submitLifecycleInput(
            composition.client,
            kind,
          ).then(
            () => null,
            (error: unknown) => error,
          );
          if (consumedMs > 12_000) {
            assert.instanceOf(outcome, SynthesisClientError);
            assert.equal((outcome as SynthesisClientError).code, "timeout");
            assert.equal(
              (outcome as SynthesisClientError).details?.sidecarCode,
              "request_timeout",
            );
            assert.deepEqual(actions, ["begin", "put_input_page", "cancel"]);
          } else {
            assert.isNull(outcome);
            assert.isAbove(businessDeadline, 0);
            assert.isAtMost(businessDeadline, 8000);
          }
        } finally {
          Date.now = originalNow;
          await composition.dispose();
        }
      });
    }
    for (const cleanupFinishes of [true, false]) {
      it(`cancels ${kind} staging without later effects and drains known-session cleanup (settles: ${cleanupFinishes})`, async function () {
        if (!cleanupFinishes) mock.timers.enable({ apis: ["setTimeout"] });
        const pageEntered = deferred<void>();
        const page = deferred<void>();
        const cleanupEntered = deferred<void>();
        const cleanup = deferred<void>();
        const actions: string[] = [];
        const composition = createNativeSynthesisClientComposition({
          getReadyConnection: () => lifecycleConnection,
          rpcClient: {
            async call(args) {
              const action = String(args.payload.action ?? args.capability);
              actions.push(action);
              if (action === "put_input_page") {
                pageEntered.resolve();
                await page.promise;
              }
              if (action === "cancel") {
                assert.equal(args.deadlineMs, 1000);
                assert.isUndefined(args.signal);
                cleanupEntered.resolve();
                await cleanup.promise;
                return args.rebuildResult({ canceled: true });
              }
              return args.rebuildResult(lifecycleTransferStatus);
            },
          },
        });
        const pending = submitLifecycleInput(composition.client, kind).then(
          () => null,
          (error: unknown) => error,
        );
        try {
          await pageEntered.promise;
          composition.invalidate();
          let disposed = false;
          const disposal = composition.dispose().then(() => {
            disposed = true;
          });
          await cleanupEntered.promise;
          assert.isFalse(disposed);
          assert.deepEqual(actions, ["begin", "put_input_page", "cancel"]);
          if (cleanupFinishes) {
            cleanup.resolve();
          } else {
            mock.timers.tick(999);
            await Promise.resolve();
            assert.isFalse(disposed);
            mock.timers.tick(1);
          }
          await disposal;
          const failure = await pending;
          assert.instanceOf(failure, SynthesisClientError);
          assert.equal((failure as SynthesisClientError).code, "unavailable");
          assert.equal(
            (failure as SynthesisClientError).details?.sidecarCode,
            "request_canceled",
          );
          page.resolve();
          await page.promise;
          assert.deepEqual(actions, ["begin", "put_input_page", "cancel"]);
        } finally {
          page.resolve();
          cleanup.resolve();
          await composition.dispose();
          if (!cleanupFinishes) mock.timers.reset();
        }
      });
    }
  }

  it("ends recovery locally and suppresses its late connection lookup", async function () {
    const entered = deferred<void>();
    const recovery = deferred<void>();
    let reads = 0;
    let dispatches = 0;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => {
        reads += 1;
        return null;
      },
      recoverReadyConnection: () => {
        entered.resolve();
        return recovery.promise;
      },
      rpcClient: {
        async call() {
          dispatches += 1;
          throw new Error("unexpected_rpc");
        },
      },
    });
    const pending = composition.client.topics
      .list({ cursor: "", limit: 25 })
      .then(
        () => null,
        (error: unknown) => error,
      );
    try {
      await entered.promise;
      composition.invalidate();
      await composition.dispose();
      const failure = await pending;
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal(
        (failure as SynthesisClientError).details?.sidecarCode,
        "request_canceled",
      );
      recovery.resolve();
      await recovery.promise;
      assert.equal(reads, 1);
      assert.equal(dispatches, 0);
    } finally {
      recovery.resolve();
      await composition.dispose();
    }
  });

  for (const withoutAbortController of [false, true]) {
    it(`cancels a non-cooperative production fetch and drains the native owner (native controller absent: ${withoutAbortController})`, async function () {
      const descriptor = Object.getOwnPropertyDescriptor(
        globalThis,
        "AbortController",
      );
      if (withoutAbortController) {
        Object.defineProperty(globalThis, "AbortController", {
          configurable: true,
          value: undefined,
        });
      }
      const entered = deferred<void>();
      const response = deferred<Response>();
      let request: { requestId: string } | undefined;
      let connectionReads = 0;
      let recoveries = 0;
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => {
          connectionReads += 1;
          return lifecycleConnection;
        },
        recoverReadyConnection: async () => {
          recoveries += 1;
        },
        rpcClient: createSynthesisSidecarRpcClient({
          transportErrors: SYNTHESIS_PRODUCTION_RPC_TRANSPORT_ERRORS,
          fetch: async (_url, init) => {
            request = JSON.parse(String(init?.body));
            entered.resolve();
            return response.promise;
          },
        }),
      });
      const pending = composition.client.topics
        .list({ cursor: "", limit: 25 })
        .then(
          () => "late-success",
          (error: unknown) => error,
        );
      try {
        await entered.promise;
        composition.invalidate();
        const disposal = composition.dispose();
        assert.strictEqual(composition.dispose(), disposal);
        const failure = await pending;
        assert.instanceOf(failure, SynthesisClientError);
        assert.equal((failure as SynthesisClientError).code, "unavailable");
        assert.equal(
          (failure as SynthesisClientError).details?.sidecarCode,
          "request_canceled",
        );
        await disposal;
        const stale = await composition.client.topics
          .list({ cursor: "", limit: 25 })
          .then(
            () => null,
            (error: unknown) => error,
          );
        assert.instanceOf(stale, SynthesisClientError);
        assert.equal(connectionReads, 1);
        assert.equal(recoveries, 0);
      } finally {
        response.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              requestId: request?.requestId,
              serviceInstanceId:
                lifecycleConnection.discovery.serviceInstanceId,
              data: { items: [], total: 0, nextCursor: null, hasMore: false },
            }),
          ),
        );
        await composition.dispose();
        if (descriptor)
          Object.defineProperty(globalThis, "AbortController", descriptor);
      }
      assert.instanceOf(await pending, SynthesisClientError);
    });
  }

  for (const [sidecarCode, expectedCode] of [
    ["request_timeout", "timeout"],
    ["operation_timeout", "timeout"],
    ["worker_timeout", "timeout"],
    ["service_unavailable", "unavailable"],
    ["invalid_request", "invalid_request"],
    ["basis_mismatch", "conflict"],
    ["internal_error", "internal"],
    ["response_invalid", "internal"],
  ] as const) {
    it(`preserves artifact ${sidecarCode} as ${expectedCode}`, async function () {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 1234,
            profileId: "1".repeat(64),
            serviceInstanceId: "service-1",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call() {
            throw new SynthesisSidecarRpcError(sidecarCode, {
              reason: sidecarCode,
            });
          },
        },
      });
      try {
        let failure: unknown;
        try {
          await composition.client.artifacts.getManifest({
            paper_refs: ["1:TEST0001"],
          });
        } catch (error) {
          failure = error;
        }
        assert.instanceOf(failure, SynthesisClientError);
        assert.equal((failure as SynthesisClientError).code, expectedCode);
        assert.equal(
          (failure as SynthesisClientError).details?.sidecarCode,
          sidecarCode,
        );
      } finally {
        await composition.dispose();
      }
    });
  }

  beforeEach(function () {
    void clearRuntimeLogs();
  });

  it("audits mutation terminals, read failures, and semantic non-success once", function () {
    let clock = 10;
    const mutation = beginSynthesisSidecarBusinessAudit({
      operation: "client.runAdvancedReferenceMatchingNow",
      now: () => clock++,
    });
    mutation.succeeded({ status: "worker_failed" });
    mutation.failed({ code: "service_unavailable" });

    const read = beginSynthesisSidecarBusinessAudit({
      operation: "client.listTopics",
      now: () => clock++,
    });
    read.failed({ code: "request_timeout" });

    const entries = listRuntimeLogs({
      component: "synthesis-sidecar-business",
      order: "asc",
    });
    assert.deepEqual(
      entries.map((entry) => [entry.operation, entry.stage]),
      [
        ["client.runAdvancedReferenceMatchingNow", "started"],
        ["client.runAdvancedReferenceMatchingNow", "failed"],
        ["client.listTopics", "failed"],
      ],
    );
    assert.deepInclude(entries[1]?.details as Record<string, unknown>, {
      semanticStatus: "worker_failed",
      classification: "conflict",
    });
    assert.deepInclude(entries[2]?.details as Record<string, unknown>, {
      classification: "timeout",
    });
    const serialized = JSON.stringify(entries);
    for (const forbidden of [
      "httpStatus",
      "requestBytes",
      "workerCode",
      "traceId",
    ]) {
      assert.notInclude(serialized, forbidden);
    }
  });

  it("preserves safe failure reasons and sidecar codes from client error details", function () {
    beginSynthesisSidecarBusinessAudit({
      operation: "client.listTopics",
    }).failed(
      new SynthesisClientError(
        "unavailable",
        "The native Synthesis owner is unavailable",
        { reason: "service_not_ready" },
      ),
    );
    beginSynthesisSidecarBusinessAudit({
      operation: "client.listTopics",
    }).failed(
      new SynthesisClientError(
        "unavailable",
        "The native Synthesis request failed",
        {
          sidecarCode: "worker_unavailable",
          sidecarReason: "repository_unavailable",
        },
      ),
    );
    beginSynthesisSidecarBusinessAudit({
      operation: "client.listTopics",
    }).failed(
      new SynthesisClientError(
        "unavailable",
        "The native Synthesis request failed",
        {
          reason: "C:/private/library/token",
          sidecarCode: "private credential",
        },
      ),
    );

    const entries = listRuntimeLogs({
      component: "synthesis-sidecar-business",
      order: "asc",
    });
    assert.lengthOf(entries, 3);
    assert.deepInclude(entries[0]?.details as Record<string, unknown>, {
      classification: "unavailable",
      reason: "service_not_ready",
    });
    assert.notProperty(
      entries[0]?.details as Record<string, unknown>,
      "sidecarCode",
    );
    assert.deepInclude(entries[1]?.details as Record<string, unknown>, {
      classification: "unavailable",
      sidecarCode: "worker_unavailable",
      reason: "repository_unavailable",
    });
    assert.notProperty(
      entries[2]?.details as Record<string, unknown>,
      "reason",
    );
    assert.notProperty(
      entries[2]?.details as Record<string, unknown>,
      "sidecarCode",
    );
    assert.notInclude(JSON.stringify(entries[2]), "C:/private/library/token");
  });

  it("classifies public maintenance receipts by lifecycle state for every receipt operation", function () {
    const receiptCapabilities =
      SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITIES.filter(
        (capability) =>
          synthesisProductionOperationPolicy(capability).receipt ===
          "public-maintenance-operation",
      );
    assert.lengthOf(receiptCapabilities, 20);

    for (const operation of receiptCapabilities) {
      for (const status of ["pending", "running", "completed"] as const) {
        const result = beginSynthesisSidecarBusinessAudit({
          operation,
        }).succeeded({
          schema: "synthesis.maintenance_operation.v1",
          operation_id: `maintenance:${operation}:${status}`,
          status,
        });
        assert.deepEqual(
          result,
          { succeeded: true, semanticStatus: status },
          `${operation}:${status}`,
        );
      }
      for (const status of [
        "failed",
        "canceled",
        "timed_out",
        "not_found",
        "unexpected",
      ] as const) {
        const result = beginSynthesisSidecarBusinessAudit({
          operation,
        }).succeeded({
          schema: "synthesis.maintenance_operation.v1",
          operation_id: `maintenance:${operation}:${status}`,
          status,
        });
        assert.deepEqual(
          result,
          { succeeded: false, semanticStatus: status },
          `${operation}:${status}`,
        );
      }
      assert.deepEqual(
        beginSynthesisSidecarBusinessAudit({ operation }).succeeded({
          schema: "synthesis.maintenance_operation.v1",
          operation_id: `maintenance:${operation}:missing-status`,
        }),
        { succeeded: false },
        `${operation}:missing-status`,
      );
    }
  });

  it("does not infer maintenance lifecycle events from accepted receipts", async function () {
    setDebugModeOverrideForTests(true);
    setSynthesisSidecarDiagnosticsSourceOverrideForTests(true);
    try {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 1234,
            profileId: "1".repeat(64),
            serviceInstanceId: "service-1",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call(args) {
            return args.rebuildResult({
              schema: "synthesis.maintenance_operation.v1",
              operation_id: `maintenance:${args.capability}`,
              operation_type: args.capability,
              status: "pending",
            });
          },
        },
      });
      const invocations: Partial<
        Record<
          SynthesisSidecarProductionClientCapability,
          () => Promise<unknown>
        >
      > = {
        "client.startReferenceSidecarRefresh": () =>
          composition.client.references.startRefresh(),
        "client.refreshReferenceSidecarNow": () =>
          composition.client.references.refreshReferenceSidecarNow(),
        "client.retryReferenceSidecarRefresh": () =>
          composition.client.references.retryReferenceSidecarRefresh(),
        "client.runAdvancedReferenceMatchingNow": () =>
          composition.client.references.runAdvancedReferenceMatchingNow(),
        "client.retryAdvancedReferenceMatching": () =>
          composition.client.references.retryAdvancedReferenceMatching(),
        "client.startCitationGraphUpdate": () =>
          composition.client.graph.startUpdate(),
        "client.rebuildCitationGraphCacheNow": () =>
          composition.client.graph.rebuildCitationGraphCacheNow(),
        "client.refreshCitationGraphCacheIncrementalNow": () =>
          composition.client.graph.refreshCitationGraphCacheIncrementalNow(),
        "client.retryCitationGraphCacheRebuild": () =>
          composition.client.graph.retryCitationGraphCacheRebuild(),
        "client.refreshCitationGraphMetricsNow": () =>
          composition.client.graph.refreshMetricsNow(),
        "client.recomputeCitationGraphLayout": () =>
          composition.client.graph.recomputeCitationGraphLayout({
            algorithm: "radial",
          }),
        "client.rebuildTagVocabularyIndex": () =>
          composition.client.tags.rebuildTagVocabularyIndex(),
        "client.rebuildConceptKbIndex": () =>
          composition.client.concepts.rebuildConceptKbIndex(),
        "client.rebuildTopicGraphIndex": () =>
          composition.client.topicGraph.rebuildTopicGraphIndex(),
        "client.syncWebDavNow": () => composition.client.sync.webDav.runNow(),
        "client.retryWebDavSync": () => composition.client.sync.webDav.retry(),
      };
      const retrieval = createNativeSynthesisRetrievalPort({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 1234,
            profileId: "1".repeat(64),
            serviceInstanceId: "service-1",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call(args) {
            return args.rebuildResult({
              schema: "synthesis.maintenance_operation.v1",
              operation_id: `maintenance:${args.capability}`,
              operation_type: args.capability,
              status: "pending",
            });
          },
        },
      });
      const retrievalRequest = {
        identity: {
          modelId: "fixture",
          dimensions: 2,
          queryPrefix: "",
          documentPrefix: "",
        },
        scope: {
          libraryIds: [1],
          sourceKinds: ["metadata" as const],
          includeTopics: false,
        },
      };
      invocations["client.buildRetrievalIndex"] = () =>
        retrieval.build(retrievalRequest);
      invocations["client.rebuildRetrievalIndex"] = () =>
        retrieval.rebuild(retrievalRequest);
      invocations["client.updateRetrievalIndex"] = () =>
        retrieval.update(retrievalRequest);
      invocations["client.cleanupRetrievalIndex"] = () => retrieval.cleanup();
      const receiptCapabilities =
        SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITIES.filter(
          (capability) =>
            synthesisProductionOperationPolicy(capability).receipt ===
            "public-maintenance-operation",
        );
      assert.sameMembers(Object.keys(invocations), receiptCapabilities);

      for (const operation of receiptCapabilities) {
        resetSynthesisSidecarTraceForTests();
        await invocations[operation]!();
        const trace = readSynthesisSidecarTraceSnapshot().traces[0]!;
        const terminal = trace.events.find(
          (event) =>
            event.boundary === "operation" && event.phase === "terminal",
        )!;
        assert.deepEqual(terminal.identities, { operation });
        assert.equal(terminal.outcome, "succeeded", operation);
        assert.isUndefined(terminal.code, operation);
        assert.deepEqual(
          terminal.facts,
          { semanticStatus: "pending" },
          operation,
        );
        assert.isFalse(trace.active, operation);
        assert.isFalse(
          trace.events.some((event) => event.phase === "maintenance-started"),
          operation,
        );
      }
    } finally {
      resetSynthesisSidecarTraceForTests();
      setSynthesisSidecarDiagnosticsSourceOverrideForTests(undefined);
      setDebugModeOverrideForTests(undefined);
    }
  });

  it("records a rejected Topic apply as a failed semantic trace", async function () {
    setDebugModeOverrideForTests(true);
    setSynthesisSidecarDiagnosticsSourceOverrideForTests(true);
    try {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 1234,
            profileId: "1".repeat(64),
            serviceInstanceId: "service-1",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call(args) {
            return args.rebuildResult({
              ok: false,
              status: "invalid_request",
              topicId: "large-language-models",
              operationId: "",
              hashes: {},
              mismatches: [],
              warnings: [],
            });
          },
        },
      });

      const result =
        await composition.client.workflowApply.applyTopicSynthesisResult({
          bundle: {
            kind: "topic_synthesis",
            operation: "create",
            language: "en",
            topic_id: "large-language-models",
            topic_definition: {
              id: "large-language-models",
              title: "Large Language Models",
            },
          },
          assets: [],
        });

      assert.equal(result.status, "invalid_request");
      const trace = readSynthesisSidecarTraceSnapshot().traces[0]!;
      const terminal = trace.events.find(
        (event) => event.boundary === "operation" && event.phase === "terminal",
      )!;
      assert.equal(terminal.outcome, "failed");
      assert.equal(terminal.code, "semantic_non_success");
      assert.deepEqual(terminal.facts, {
        semanticStatus: "invalid_request",
      });

      const audit = listRuntimeLogs({
        component: "synthesis-sidecar-business",
        order: "asc",
      }).find(
        (entry) =>
          entry.operation === "client.applyTopicSynthesisResult" &&
          entry.stage === "failed",
      );
      assert.deepInclude(audit?.details as Record<string, unknown>, {
        semanticStatus: "invalid_request",
        classification: "invalid",
      });
    } finally {
      resetSynthesisSidecarTraceForTests();
      setSynthesisSidecarDiagnosticsSourceOverrideForTests(undefined);
      setDebugModeOverrideForTests(undefined);
    }
  });

  it("keeps the TypeScript port and manifests on one closed fingerprint", function () {
    const report = inspectSynthesisProductionCapabilities();
    assert.equal(report.capabilityCount, report.operationCount);
    assert.equal(
      report.fingerprint,
      SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITY_FINGERPRINT,
    );
    assert.isTrue(
      Object.values(report.errors).every((values) => values.length === 0),
      JSON.stringify(report.errors),
    );
    assert.deepEqual(report.errors.surfaceCorpusIdentity, []);
    assert.deepEqual(report.errors.surfaceCorpusSet, []);
    assert.deepEqual(report.errors.surfaceCorpusDuplicates, []);
    assert.deepEqual(report.errors.surfaceBaselineEvidence, []);
    assert.deepEqual(report.errors.missingFromSurfaceCorpora, []);
    assert.deepEqual(report.errors.unknownInSurfaceCorpora, []);
    assert.deepEqual(report.errors.missingSurfaceEvidence, []);
    assert.deepEqual(report.errors.legacyCompatModule, []);
  });

  it("fails closed for corrupted durable corpus and observable route evidence", function () {
    const corpora = readSynthesisProductionSurfaceCorpora().map((surface) => ({
      ...surface,
      corpus: {
        ...surface.corpus,
        operations: surface.corpus.operations.map((operation) => ({
          ...operation,
          cases: [...operation.cases],
        })),
      },
    }));
    const topic = corpora.find((surface) => surface.id === "topic-workbench")!;
    const citation = corpora.find(
      (surface) => surface.id === "citation-graph",
    )!;
    const moved = topic.corpus.operations[0]!;
    const citationOperation = citation.corpus.operations[0]!;
    topic.corpus.operations[0] = {
      ...citationOperation,
      cases: citationOperation.cases.filter(
        (value) => value !== "invalid_args",
      ),
    };
    citation.corpus.operations[0] = {
      ...moved,
      access: "mutation",
      cases: moved.cases.filter((value) => value !== "reopen"),
    };
    citation.corpus.operations[1] = {
      ...citation.corpus.operations[1]!,
      id: "client.unknown",
    };
    topic.corpus.operations[2] = {
      ...topic.corpus.operations[2]!,
      id: topic.corpus.operations[1]!.id,
    };
    const report = inspectSynthesisProductionCapabilities({
      surfaceCorpora: corpora as never,
    });

    assert.isNotEmpty(report.errors.surfaceCorpusIdentity);
    assert.isNotEmpty(report.errors.surfaceCorpusDuplicates);
    assert.isNotEmpty(report.errors.surfaceBaselineEvidence);
    assert.isNotEmpty(report.errors.missingFromSurfaceCorpora);
    assert.deepEqual(report.errors.unknownInSurfaceCorpora, ["client.unknown"]);
    assert.isNotEmpty(report.errors.missingBoundaryCases);
    assert.isNotEmpty(report.errors.missingMutationReopen);
  });

  it("rejects unstable values in fixed-baseline observable fixtures", function () {
    const corpora = readSynthesisProductionSurfaceCorpora();
    const fixture = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, SYNTHESIS_PRODUCTION_BASELINE_FIXTURE),
        "utf8",
      ),
    ) as SynthesisProductionBaselineFixture;
    fixture.surfaces[0]!.cases[0]!.expected.dtoSemantics.push(
      "/tmp/runtime-dependent-result",
      "2026-08-02T12:34:56.789Z",
    );

    const errors = inspectSynthesisProductionBaselineEvidence(
      corpora,
      ROOT,
      fixture,
    );
    for (const kind of ["unstable absolute path", "unstable timestamp"]) {
      assert.isTrue(
        errors.some(
          (error) =>
            error.startsWith(`${kind}:`) && error.includes("dtoSemantics"),
        ),
        kind,
      );
    }
    assert.isTrue(
      errors.some((error) =>
        error.startsWith(
          "unstable absolute path: .surfaces[0].cases[0].expected.dtoSemantics[",
        ),
      ),
    );
    assert.isTrue(
      errors.some((error) =>
        error.startsWith(
          "unstable timestamp: .surfaces[0].cases[0].expected.dtoSemantics[",
        ),
      ),
    );
  });

  it("reproduces every inventory gate without an active OpenSpec change directory", function () {
    this.timeout(30_000);
    const fixture = fs.mkdtempSync(
      path.join(os.tmpdir(), "synthesis-r9a-no-change-"),
    );
    try {
      for (const name of [
        "node_modules",
        "docs",
        "packages",
        "src",
        "rust",
        "scripts",
        "tests",
        "contracts",
        "workflows_builtin",
        "skills_builtin",
      ]) {
        fs.symlinkSync(
          path.join(ROOT, name),
          path.join(fixture, name),
          process.platform === "win32" ? "junction" : "dir",
        );
      }
      fs.copyFileSync(
        path.join(ROOT, "package.json"),
        path.join(fixture, "package.json"),
      );
      for (const script of [
        "check:synthesis-production-capabilities",
        "check:synthesis-topic-workbench-surface-parity",
        "check:synthesis-citation-graph-surface-parity",
        "check:synthesis-reference-canonical-surface-parity",
        "check:synthesis-tag-surface-parity",
        "check:synthesis-concept-topic-graph-surface-parity",
        "check:synthesis-artifact-library-debug-surface-parity",
        "check:synthesis-webdav-maintenance-surface-parity",
      ]) {
        const result = spawnSync(
          process.execPath,
          [
            "--import",
            "tsx",
            `scripts/synthesis/${script.replace(":", "-")}.ts`,
          ],
          {
            cwd: fixture,
            encoding: "utf8",
          },
        );
        assert.equal(result.status, 0, result.stderr || result.stdout);
      }
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("reuses the grouped client facade over closed native capabilities", async function () {
    const calls: Array<{
      capability: SynthesisSidecarProductionClientCapability;
      payload: unknown;
      deadlineMs?: number;
    }> = [];
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({
            capability:
              args.capability as SynthesisSidecarProductionClientCapability,
            payload: args.payload,
            deadlineMs: args.deadlineMs,
          });
          return args.rebuildResult(
            args.capability === "client.listTopics"
              ? {
                  topics: [],
                  cursor: "",
                  next_cursor: "",
                  has_more: false,
                  returned: 0,
                  total: 0,
                  limit: 50,
                  diagnostics: {
                    count: 0,
                    total_count: 0,
                    source: "rust-topic-application",
                  },
                }
              : {
                  schema: "synthesis.maintenance_operation.v1",
                  operation_id: "maintenance:scenario",
                  status: "canceled",
                },
          );
        },
      },
    });

    assert.deepEqual(
      await composition.client.topics.list({ cursor: "", limit: 50 }),
      {
        topics: [],
        cursor: "",
        next_cursor: "",
        has_more: false,
        returned: 0,
        total: 0,
        limit: 50,
        diagnostics: {
          count: 0,
          total_count: 0,
          source: "rust-topic-application",
        },
      },
    );
    assert.deepEqual(
      await composition.client.maintenance.controlOperation({
        action: "cancel",
        operation_id: "maintenance:scenario",
      }),
      {
        schema: "synthesis.maintenance_operation.v1",
        operation_id: "maintenance:scenario",
        status: "canceled",
      },
    );
    assert.deepEqual(
      calls.map(({ capability, payload }) => ({ capability, payload })),
      [
        {
          capability: "client.listTopics",
          payload: { args: [{ cursor: "", limit: 50 }] },
        },
        {
          capability: "client.controlPublicMaintenanceOperation",
          payload: {
            args: [{ action: "cancel", operation_id: "maintenance:scenario" }],
          },
        },
      ],
    );
  });

  it("accepts every Workbench surface result at the native boundary", async function () {
    const calls: Array<{ capability: string; payload: unknown }> = [];
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({ capability: args.capability, payload: args.payload });
          const wireArgs = (args.payload as { args: unknown[] }).args;
          return args.rebuildResult(
            args.capability === "client.getSynthesisWorkbenchChromeInput"
              ? {
                  maintenance: {
                    summary: {
                      status: "missing",
                      latestUsable: {
                        referenceSidecar: null,
                        citationGraph: null,
                      },
                      pendingDirtyCount: 0,
                      activeWorkerCount: 0,
                      activeWorkerKind: null,
                      canonicalSyncPending: false,
                      canonicalEpoch: 0,
                      stale: [],
                      partial: [],
                      missing: [
                        "reference-sidecar:library",
                        "citation-graph:library",
                      ],
                      recommendedCommands: [],
                      diagnostics: [],
                    },
                    backgroundJobs: [],
                  },
                }
              : workbenchSurfaceResult(
                  wireArgs[0] as SynthesisWorkbenchSurfaceName,
                  wireArgs[1] as SynthesisWorkbenchReadState,
                ),
          );
        },
      },
    });
    const state = toSynthesisWorkbenchReadState(
      createDefaultSynthesisUiState(),
    );

    await composition.client.workbench.readChrome({ state });
    for (const surface of [
      "home",
      "topics",
      "index",
      "graph",
      "tags",
      "concepts",
      "reader",
    ] as const) {
      await composition.client.workbench.readSurface({ surface, state });
    }
    for (const activeTab of [
      "reference_matching",
      "concepts",
      "topic_graph",
    ] as const) {
      await composition.client.workbench.readSurface({
        surface: "review",
        state: { ...state, reviews: { ...state.reviews, activeTab } },
      });
    }

    assert.deepEqual(
      calls.map((call) => call.capability),
      [
        "client.getSynthesisWorkbenchChromeInput",
        ...Array.from(
          { length: 10 },
          () => "client.getSynthesisWorkbenchSurfaceInput",
        ),
      ],
    );
  });

  it("keeps Host delivery context out of the Topic context wire arguments", async function () {
    const calls: Array<{ capability: string; payload: unknown }> = [];
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({ capability: args.capability, payload: args.payload });
          return args.rebuildResult({
            schema_id: "synthesis.topic_context",
            schema_version: "2.0.0",
            topic_id: "topic:delivery",
            status: "not_found",
            diagnostics: [],
          });
        },
      },
    });

    await composition.client.topics.getContext(
      { topicId: "topic:delivery", view: "full" },
      { mode: "remote" },
    );

    assert.deepEqual(calls, [
      {
        capability: "client.getTopicContext",
        payload: {
          args: [{ topicId: "topic:delivery", view: "full" }],
        },
      },
    ]);
  });

  it("reads generated Topic definitions and summaries through the native client", async function () {
    const topic = {
      id: "topic:generated",
      title: "Generated Topic",
      research_area: "Tunnel construction",
      scope_boundary: {
        include: ["lining"],
        exclude: [],
        notes: "Generated scope",
      },
    };
    const summary = {
      brief: "Brief",
      summary: "Full overview",
      key_takeaways: ["One"],
    };
    let response: unknown;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "generated",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          return args.rebuildResult(response);
        },
      },
    });
    try {
      for (const view of ["semantic", "digest"] as const) {
        const content =
          view === "semantic"
            ? {
                topic_id: topic.id,
                language: "en",
                topic_definition: topic,
                topic,
                summary,
                topic_resolver: {
                  paper_refs: [],
                  collection_key: [],
                  combine: "union",
                },
                resolved_paper_set: { papers: [] },
              }
            : {
                topic_id: topic.id,
                title: topic.title,
                definition: "Definition",
                language: "en",
                updated_at: "2026-10-16",
                summary,
                paper_count: 1,
                external_literature_count: 0,
              };
        const valid = {
          schema_id: "synthesis.topic_context",
          schema_version: "2.0.0",
          topic_id: topic.id,
          view,
          [view]: content,
        };
        response = valid;
        const result = await composition.client.topics.getContext({
          topicId: topic.id,
          view,
        });
        assert.deepEqual(result[view]?.summary, summary);
        if (view === "semantic")
          assert.deepEqual(result.semantic?.topic, topic);
        for (const patch of [
          { summary: { ...summary, summary: 7 } },
          { summary: { ...summary, unknown: "rejected" } },
          ...(view === "semantic"
            ? [
                { topic: { ...topic, research_area: 7 } },
                {
                  topic: {
                    ...topic,
                    scope_boundary: { ...topic.scope_boundary, notes: [] },
                  },
                },
                { topic: { ...topic, unknown: "rejected" } },
              ]
            : []),
        ]) {
          response = { ...valid, [view]: { ...content, ...patch } };
          let failure: unknown;
          try {
            await composition.client.topics.getContext({
              topicId: topic.id,
              view,
            });
          } catch (error) {
            failure = error;
          }
          assert.instanceOf(failure, SynthesisClientError);
          assert.equal((failure as SynthesisClientError).code, "internal");
        }
      }
    } finally {
      await composition.dispose();
    }
  });

  it("sends only the six public Citation Graph command DTOs", async function () {
    const calls: Array<{
      capability: SynthesisSidecarProductionClientCapability;
      payload: unknown;
    }> = [];
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({
            capability:
              args.capability as SynthesisSidecarProductionClientCapability,
            payload: args.payload,
          });
          return args.rebuildResult({
            schema: "synthesis.maintenance_operation.v1",
            operation_id: `maintenance:${args.capability}`,
            status: "pending",
          });
        },
      },
    });

    await composition.client.graph.startUpdate({
      scope: "papers",
      paperRefs: ["7:AAAA1111"],
      expectedReferenceBasisHash: "sha256:reference",
      idempotencyKey: "graph-update-a",
    });
    await composition.client.graph.refreshMetricsNow({
      graphHash: "sha256:graph",
    });
    await composition.client.graph.recomputeCitationGraphLayout({
      algorithm: "radial",
      force: true,
    });
    await composition.client.graph.rebuildCitationGraphCacheNow();
    await composition.client.graph.refreshCitationGraphCacheIncrementalNow();
    await composition.client.graph.retryCitationGraphCacheRebuild();
    await composition.client.graph.startUpdate();
    await composition.client.graph.refreshMetricsNow();

    assert.deepEqual(calls, [
      {
        capability: "client.startCitationGraphUpdate",
        payload: {
          args: [
            {
              scope: "papers",
              paperRefs: ["7:AAAA1111"],
              expectedReferenceBasisHash: "sha256:reference",
              idempotencyKey: "graph-update-a",
            },
          ],
        },
      },
      {
        capability: "client.refreshCitationGraphMetricsNow",
        payload: { args: [{ graphHash: "sha256:graph" }] },
      },
      {
        capability: "client.recomputeCitationGraphLayout",
        payload: { args: [{ algorithm: "radial", force: true }] },
      },
      {
        capability: "client.rebuildCitationGraphCacheNow",
        payload: { args: [] },
      },
      {
        capability: "client.refreshCitationGraphCacheIncrementalNow",
        payload: { args: [] },
      },
      {
        capability: "client.retryCitationGraphCacheRebuild",
        payload: { args: [] },
      },
      {
        capability: "client.startCitationGraphUpdate",
        payload: { args: [{}] },
      },
      {
        capability: "client.refreshCitationGraphMetricsNow",
        payload: { args: [{}] },
      },
    ]);
  });

  it("derives production transport deadlines from the shared operation manifest", function () {
    for (const capability of [
      "library.retrieval.execute",
      "client.searchEvidence",
      "client.searchTopics",
      "client.exploreRetrievalIndex",
      "client.searchSemanticEvidence",
      "client.recommendSimilarPapers",
    ] as const) {
      assert.equal(synthesisProductionOperationDeadlineMs(capability), 300_000);
    }
    assert.equal(
      synthesisProductionOperationDeadlineMs("client.listTopics"),
      10_000,
    );
    for (const capability of [
      "client.startReferenceSidecarRefresh",
      "client.refreshReferenceSidecarNow",
      "client.retryReferenceSidecarRefresh",
    ] as const) {
      assert.equal(synthesisProductionOperationDeadlineMs(capability), 10_000);
      assert.equal(
        synthesisProductionTransportDeadlineMs(capability),
        10_000 + SYNTHESIS_PRODUCTION_RPC_TRANSPORT_GRACE_MS,
      );
    }
  });

  it("resolves control, content, and receipt policy from the shared operation manifest", function () {
    assert.deepEqual(synthesisProductionOperationPolicy("client.listTopics"), {
      requestPlane: "control",
      resultPlane: "control",
      workModel: "bounded",
      receipt: "inline",
      controlTargetBytes: 768 * 1024,
      requestBytes: 1024 * 1024,
      responseBytes: 1024 * 1024,
    });
    assert.deepEqual(
      synthesisProductionOperationPolicy(
        "client.controlPublicMaintenanceOperation",
      ),
      {
        requestPlane: "control",
        resultPlane: "control",
        workModel: "bounded",
        receipt: "inline",
        controlTargetBytes: 768 * 1024,
        requestBytes: 1024 * 1024,
        responseBytes: 1024 * 1024,
      },
    );
    assert.include(
      synthesisProductionOperationPolicy("client.applyTopicSynthesisResult"),
      { requestPlane: "transfer" },
    );
    for (const capability of [
      "client.applyTopicPlan",
      "client.appendTagAuditRun",
    ] as const) {
      assert.include(synthesisProductionOperationPolicy(capability), {
        requestPlane: "transfer",
      });
    }
    assert.include(
      synthesisProductionOperationPolicy("client.applyTopicPlan"),
      { resultPlane: "locator" },
    );
    for (const capability of [
      "client.readPaperArtifacts",
      "client.getReviewInput",
    ] as const) {
      assert.include(synthesisProductionOperationPolicy(capability), {
        resultPlane: "locator",
      });
    }
    assert.include(
      synthesisProductionOperationPolicy("client.exportFilteredPaperArtifacts"),
      { resultPlane: "delivery" },
    );
    assert.include(
      synthesisProductionOperationPolicy(
        "client.exportTagVocabularyForRegulator",
      ),
      { resultPlane: "locator" },
    );
    const receiptCapabilities = [
      "client.buildRetrievalIndex",
      "client.rebuildRetrievalIndex",
      "client.updateRetrievalIndex",
      "client.cleanupRetrievalIndex",
      "client.startReferenceSidecarRefresh",
      "client.refreshReferenceSidecarNow",
      "client.retryReferenceSidecarRefresh",
      "client.runAdvancedReferenceMatchingNow",
      "client.retryAdvancedReferenceMatching",
      "client.startCitationGraphUpdate",
      "client.rebuildCitationGraphCacheNow",
      "client.refreshCitationGraphCacheIncrementalNow",
      "client.retryCitationGraphCacheRebuild",
      "client.refreshCitationGraphMetricsNow",
      "client.recomputeCitationGraphLayout",
      "client.rebuildTagVocabularyIndex",
      "client.rebuildConceptKbIndex",
      "client.rebuildTopicGraphIndex",
      "client.syncWebDavNow",
      "client.retryWebDavSync",
    ] as const;
    for (const capability of receiptCapabilities) {
      assert.include(synthesisProductionOperationPolicy(capability), {
        workModel: "receipt",
        receipt: "public-maintenance-operation",
      });
      const deadline = synthesisProductionOperationWorkDeadlineMs(capability);
      if (
        [
          "client.buildRetrievalIndex",
          "client.rebuildRetrievalIndex",
          "client.updateRetrievalIndex",
        ].includes(capability)
      ) {
        assert.isNull(deadline, capability);
      } else {
        assert.isAbove(
          deadline!,
          synthesisProductionOperationDeadlineMs(capability),
          capability,
        );
      }
    }
    assert.equal(
      synthesisProductionOperationDeadlineMs(
        "client.runAdvancedReferenceMatchingNow",
      ),
      10_000,
    );
    assert.equal(
      synthesisProductionOperationWorkDeadlineMs(
        "client.runAdvancedReferenceMatchingNow",
      ),
      30 * 60_000,
    );
    assert.equal(
      synthesisProductionOperationWorkDeadlineMs(
        "client.recomputeCitationGraphLayout",
      ),
      120_000,
    );
    assert.deepEqual(
      SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITIES.filter(
        (capability) =>
          synthesisProductionOperationPolicy(capability).workModel ===
          "receipt",
      ).sort(),
      [...receiptCapabilities].sort(),
    );
    assert.deepEqual(
      SYNTHESIS_SIDECAR_PRODUCTION_CLIENT_CAPABILITIES.filter((capability) => {
        const policy = synthesisProductionOperationPolicy(capability);
        return (
          policy.requestPlane !== "control" || policy.resultPlane !== "control"
        );
      }).sort(),
      [
        "client.appendTagAuditRun",
        "client.applyTopicPlan",
        "client.applyTopicSynthesisResult",
        "client.auditConceptAliases",
        "client.exportFilteredPaperArtifacts",
        "client.exportTagVocabularyForRegulator",
        "client.getPaperArtifactManifest",
        "client.getReviewInput",
        "client.readPaperArtifacts",
      ],
    );
  });

  it("stages an oversized canonical Topic plan as one production-client request", async function () {
    const calls: Array<{ capability: string; payload: any }> = [];
    const transferStatus = (state: "receiving_input" | "input_sealed") => ({
      sessionId: "native-transfer:request",
      state,
      input: {
        receivedPages: state === "receiving_input" ? 0 : 1,
        totalPages: 1,
        stagedBytes: 900_000,
      },
      execution: { attempts: 0 },
      stagedBytes: 900_000,
      createdAtMs: 1,
      lastActivityAtMs: 2,
    });
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({ capability: args.capability, payload: args.payload });
          const action = (args.payload as { action?: string }).action;
          if (action === "begin") {
            return args.rebuildResult(transferStatus("receiving_input"));
          }
          if (action === "put_input_page") {
            return args.rebuildResult(transferStatus("receiving_input"));
          }
          if (action === "seal_input") {
            return args.rebuildResult(transferStatus("input_sealed"));
          }
          if (action === "cancel") {
            return args.rebuildResult({ canceled: true });
          }
          return args.rebuildResult({
            status: "conflict",
            graph_hash: `sha256:${"0".repeat(64)}`,
            coverage_stale: false,
            recommended_updates: [],
            diagnostics: [],
            receipt: null,
          });
        },
      },
    });

    const largePlan = {
      kind: "topic_plan" as const,
      operation: "reconcile" as const,
      base_graph_hash: `sha256:${"1".repeat(64)}`,
      library_index_hash: `sha256:${"2".repeat(64)}`,
      topic_actions: [],
      relation_proposals: [],
      coverage_manifest_path: "coverage/topic-plan.json",
      recommended_updates: Array.from(
        { length: 250 },
        (_, index) => `${index}:${"x".repeat(3990)}`,
      ),
    };
    await composition.client.workflowApply.applyTopicPlan(largePlan);

    const transferCalls = calls.filter(
      (call) => call.capability === "transfer.content",
    );
    assert.equal(transferCalls[0]?.payload.action, "begin");
    assert.equal(
      transferCalls[0]?.payload.manifest.header.target,
      "production_client_request",
    );
    assert.equal(
      transferCalls[0]?.payload.manifest.header.capability,
      "client.applyTopicPlan",
    );
    assert.isAbove(
      transferCalls.filter((call) => call.payload.action === "put_input_page")
        .length,
      1,
    );
    assert.deepEqual(
      transferCalls.slice(-2).map((call) => call.payload.action),
      ["seal_input", "cancel"],
    );
    assert.deepEqual(
      calls.find((call) => call.capability === "client.applyTopicPlan")
        ?.payload,
      {
        args: [
          {
            requestTransfer: { sessionId: "native-transfer:request" },
          },
        ],
      },
    );
  });

  it("stages large Topic assets before sending the bounded apply control request", async function () {
    const calls: Array<{ capability: string; payload: any }> = [];
    const transferStatus = (state: "receiving_input" | "input_sealed") => ({
      sessionId: "native-transfer:1",
      state,
      input: {
        receivedPages: state === "receiving_input" ? 0 : 1,
        totalPages: 1,
        stagedBytes: 900_000,
      },
      execution: { attempts: 0 },
      stagedBytes: 900_000,
      createdAtMs: 1,
      lastActivityAtMs: 2,
    });
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          calls.push({ capability: args.capability, payload: args.payload });
          const action = (args.payload as { action?: string }).action;
          if (action === "begin") {
            return args.rebuildResult(transferStatus("receiving_input"));
          }
          if (action === "put_input_page") {
            return args.rebuildResult(transferStatus("receiving_input"));
          }
          if (action === "seal_input") {
            return args.rebuildResult(transferStatus("input_sealed"));
          }
          if (action === "cancel") {
            return args.rebuildResult({ canceled: true });
          }
          return args.rebuildResult({
            ok: true,
            status: "persisted",
            topicId: "topic:large",
            operationId: "topic-apply:large",
            hashes: {},
            mismatches: [],
            warnings: [],
          });
        },
      },
    });

    const largeText = "x".repeat(900_000);
    await composition.client.workflowApply.applyTopicSynthesisResult({
      bundle: {
        kind: "topic_synthesis",
        operation: "create",
        language: "en",
        topic_id: "topic:large",
        topic_definition: { id: "topic:large", title: "Large Topic" },
      },
      assets: [
        { id: "asset/0001", mediaType: "text/markdown", text: largeText },
      ],
    });

    const transferActions = calls
      .filter((call) => call.capability === "transfer.content")
      .map((call) => call.payload.action);
    assert.equal(transferActions[0], "begin");
    assert.isAbove(
      transferActions.filter((action) => action === "put_input_page").length,
      1,
    );
    assert.deepEqual(transferActions.slice(-2), ["seal_input", "cancel"]);
    const control = calls.find(
      (call) => call.capability === "client.applyTopicSynthesisResult",
    )!;
    assert.equal(control.capability, "client.applyTopicSynthesisResult");
    assert.notInclude(JSON.stringify(control.payload), largeText.slice(0, 100));
    assert.deepEqual(control.payload, {
      args: [
        {
          bundle: {
            kind: "topic_synthesis",
            operation: "create",
            language: "en",
            topic_id: "topic:large",
            topic_definition: { id: "topic:large", title: "Large Topic" },
          },
          assetTransfer: { sessionId: "native-transfer:1" },
        },
      ],
    });
  });

  for (const mode of [
    "canceled",
    "expired",
    "manifest",
    "hash",
    "json",
  ] as const) {
    it(`keeps output ${mode} primary and drains independent cleanup`, async function () {
      const pageEntered = deferred<void>();
      const pageGate = deferred<void>();
      const cleanupEntered = deferred<void>();
      const originalNow = Date.now;
      let now = originalNow();
      Date.now = () => now;
      if (mode === "canceled") mock.timers.enable({ apis: ["setTimeout"] });
      const content =
        mode === "json"
          ? "{invalid"
          : JSON.stringify({
              artifacts: [],
              diagnostics: [],
              total: 0,
            });
      const middle = Math.floor(content.length / 2);
      const pages = [content.slice(0, middle), content.slice(middle)].map(
        (chunk, pageIndex) => {
          const artifact = canonicalizeSynthesisContractJsonArtifact([chunk]);
          return {
            descriptor: {
              kind: "content" as const,
              pageIndex,
              rowCount: 1,
              byteLength: artifact.byteLength,
              sha256: artifact.sha256,
            },
            rows: [chunk],
          };
        },
      );
      const body = {
        transferVersion: SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_VERSION,
        encoding: SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_ENCODING,
        direction: "output",
        header: {
          target: "production_client_result",
          capability: "client.readPaperArtifacts",
          byteLength: new TextEncoder().encode(content).byteLength,
          sha256:
            mode === "hash"
              ? `sha256:${"0".repeat(64)}`
              : hashSynthesisContractCanonicalJson(content),
        },
        pages: pages.map((page) => page.descriptor),
      };
      const manifest = {
        ...body,
        rootSha256: hashSynthesisContractCanonicalJson(body),
      };
      const actions: string[] = [];
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => lifecycleConnection,
        rpcClient: {
          async call(args) {
            const action = String(args.payload.action ?? args.capability);
            actions.push(action);
            if (action === "client.readPaperArtifacts") {
              return args.rebuildResult({
                contentTransfer: {
                  sessionId: "native-transfer:output",
                  rootSha256: manifest.rootSha256,
                },
              });
            }
            if (action === "get_output_manifest") {
              return args.rebuildResult(
                mode === "manifest"
                  ? { ...manifest, rootSha256: `sha256:${"1".repeat(64)}` }
                  : manifest,
              );
            }
            if (action === "get_output_page") {
              if (args.payload.pageIndex === 0) {
                pageEntered.resolve();
                if (mode === "canceled") await pageGate.promise;
                if (mode === "expired") {
                  now +=
                    synthesisProductionTransportDeadlineMs(
                      "client.readPaperArtifacts",
                    ) + 1;
                }
              }
              return args.rebuildResult(pages[Number(args.payload.pageIndex)]);
            }
            assert.equal(action, "cancel");
            assert.isUndefined(args.signal);
            assert.equal(args.deadlineMs, 1000);
            cleanupEntered.resolve();
            if (mode === "canceled") return new Promise<never>(() => {});
            throw new Error("cleanup_failed");
          },
        },
      });
      const pending = composition.client.artifacts
        .readPaperArtifacts({ paper_refs: ["1:AAAA1111"] })
        .then(
          () => null,
          (error: unknown) => error,
        );
      try {
        if (mode === "canceled") {
          await pageEntered.promise;
          composition.invalidate();
          let disposed = false;
          const disposal = composition.dispose().then(() => {
            disposed = true;
          });
          await cleanupEntered.promise;
          assert.isFalse(disposed);
          mock.timers.tick(1000);
          await disposal;
        }
        const failure = await pending;
        assert.instanceOf(failure, SynthesisClientError);
        const clientError = failure as SynthesisClientError;
        if (mode === "canceled" || mode === "expired") {
          assert.equal(
            clientError.code,
            mode === "canceled" ? "unavailable" : "timeout",
          );
          assert.equal(
            clientError.details?.sidecarCode,
            mode === "canceled" ? "request_canceled" : "request_timeout",
          );
          assert.equal(
            actions.filter((action) => action === "get_output_page").length,
            1,
          );
        } else {
          assert.equal(clientError.code, "unavailable");
          assert.include(
            clientError.message,
            mode === "json" ? "result" : mode,
          );
        }
        assert.equal(actions.filter((action) => action === "cancel").length, 1);
      } finally {
        Date.now = originalNow;
        pageGate.resolve();
        if (mode === "canceled") mock.timers.tick(1000);
        await composition.dispose();
        if (mode === "canceled") mock.timers.reset();
      }
    });
  }

  it("resolves a content-transfer locator without exposing transport authority", async function () {
    const publicResult = {
      artifacts: [
        {
          paper_ref: "1:AAAA1111",
          artifact_type: "references",
          payload_type: "references-json",
          status: "available",
          payload: { references: [{ title: "Large reference" }] },
          payload_types_seen: ["references-json"],
          diagnostics: [],
        },
      ],
      diagnostics: [],
      total: 1,
    };
    const reviewCorpus = JSON.parse(
      fs.readFileSync(
        path.join(
          ROOT,
          "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/corpus/client-workflow-review.json",
        ),
        "utf8",
      ),
    ) as { cases: Array<{ id: string; value: unknown }> };
    const reviewResult = reviewCorpus.cases.find(
      (entry) => entry.id === "workflow-review-recursive-positive",
    )!.value;
    const transferredResult = (capability: string) =>
      capability === "client.getReviewInput" ? reviewResult : publicResult;
    const transferPage = (content: string) => {
      const artifact = canonicalizeSynthesisContractJsonArtifact([content]);
      return {
        descriptor: {
          kind: "content" as const,
          pageIndex: 0,
          rowCount: 1,
          byteLength: artifact.byteLength,
          sha256: artifact.sha256,
        },
        rows: [content] as [string],
      };
    };
    const manifest = (capability: string, content: string) => {
      const page = transferPage(content);
      const body = {
        transferVersion: SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_VERSION,
        encoding: SYNTHESIS_PRODUCTION_CONTENT_TRANSFER_ENCODING,
        direction: "output",
        header: {
          target: "production_client_result",
          capability,
          byteLength: new TextEncoder().encode(content).byteLength,
          sha256: hashSynthesisContractCanonicalJson(content),
        },
        pages: [page.descriptor],
      };
      return {
        ...body,
        rootSha256: hashSynthesisContractCanonicalJson(body),
      };
    };
    const actions: string[] = [];
    let activeCapability = "";
    let activeContent = "";
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call(args) {
          const action = (args.payload as { action?: string }).action;
          if (!action) {
            activeCapability = args.capability;
            activeContent = JSON.stringify(transferredResult(activeCapability));
            return args.rebuildResult({
              contentTransfer: {
                sessionId: "native-transfer:result",
                rootSha256: manifest(activeCapability, activeContent)
                  .rootSha256,
              },
            });
          }
          actions.push(action);
          if (action === "get_output_manifest") {
            return args.rebuildResult(
              manifest(activeCapability, activeContent),
            );
          }
          if (action === "get_output_page") {
            return args.rebuildResult(transferPage(activeContent));
          }
          return args.rebuildResult({ canceled: true });
        },
      },
    });

    const result = await composition.client.artifacts.readPaperArtifacts({
      paper_refs: ["1:AAAA1111"],
    });
    assert.deepEqual(result, publicResult);
    assert.deepEqual(
      await composition.client.workflowReview.getInput({ topicId: "topic:1" }),
      reviewResult,
    );
    assert.deepEqual(actions, [
      "get_output_manifest",
      "get_output_page",
      "cancel",
      "get_output_manifest",
      "get_output_page",
      "cancel",
    ]);
    assert.notInclude(JSON.stringify(result), "native-transfer:");
  });

  it("fails closed after invalidation without resolving another owner", async function () {
    let connectionReads = 0;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => {
        connectionReads += 1;
        return null;
      },
      rpcClient: {
        async call() {
          throw new Error("unexpected");
        },
      },
    });
    composition.invalidate();
    let failure: unknown;
    try {
      await composition.client.topics.list({ cursor: "", limit: 50 });
    } catch (error) {
      failure = error;
    }
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "unavailable");
    assert.equal(connectionReads, 0);
    await composition.dispose();
  });

  it("recovers a missing connection only before the first RPC dispatch", async function () {
    const connection = {
      discovery: {
        host: "127.0.0.1" as const,
        port: 1234,
        profileId: "1".repeat(64),
        serviceInstanceId: "service-recovered",
      },
      clientToken: "token",
    };
    let readyConnection: typeof connection | null = null;
    let recoveries = 0;
    let calls = 0;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => readyConnection,
      recoverReadyConnection: async () => {
        recoveries += 1;
        readyConnection = connection;
      },
      rpcClient: {
        async call(args) {
          calls += 1;
          return args.rebuildResult({
            topics: [],
            cursor: "",
            next_cursor: "",
            has_more: false,
            returned: 0,
            total: 0,
            limit: 50,
            diagnostics: {
              count: 0,
              total_count: 0,
              source: "rust-topic-application",
            },
          });
        },
      },
    });

    await composition.client.topics.list({ cursor: "", limit: 50 });
    assert.equal(recoveries, 1);
    assert.equal(calls, 1);

    readyConnection = connection;
    const failingComposition = createNativeSynthesisClientComposition({
      getReadyConnection: () => readyConnection,
      recoverReadyConnection: async () => {
        recoveries += 1;
      },
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("service_unavailable", {});
        },
      },
    });
    const failure = await Promise.allSettled([
      failingComposition.client.topics.list({ cursor: "", limit: 50 }),
    ]);
    assert.equal(failure[0]?.status, "rejected");
    assert.equal(recoveries, 1);
  });

  it("preserves stable sidecar Graph codes and bounded safe reasons", async function () {
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("basis_mismatch", {
            reason: "citation_graph_basis_changed",
          });
        },
      },
    });
    let failure: unknown;
    try {
      await composition.client.graph.getOverview({});
    } catch (error) {
      failure = error;
    }
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "conflict");
    assert.deepEqual((failure as SynthesisClientError).details, {
      sidecarCode: "basis_mismatch",
      sidecarReason: "citation_graph_basis_changed",
    });
  });

  for (const operation of [
    "client.getPaperArtifactManifest",
    "client.exportFilteredPaperArtifacts",
  ] as const) {
    it(`audits Host request validation diagnostics for ${operation}`, async function () {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => lifecycleConnection,
        rpcClient: {
          async call() {
            assert.fail("an invalid Host request must not reach the sidecar");
          },
        },
      });
      try {
        const request = {
          paper_refs: ["1:TEST0001"],
          private_field: "private-value",
        };
        let failure: unknown;
        try {
          if (operation === "client.getPaperArtifactManifest") {
            await composition.client.artifacts.getManifest(request);
          } else {
            await composition.client.artifacts.exportFiltered(request);
          }
        } catch (error) {
          failure = error;
        }
        assert.instanceOf(failure, SynthesisClientError);
        assert.strictEqual(
          (failure as SynthesisClientError).code,
          "invalid_request",
        );
        const failures = listRuntimeLogs({
          component: "synthesis-sidecar-business",
          order: "asc",
        }).filter(
          (entry) => entry.operation === operation && entry.stage === "failed",
        );
        assert.lengthOf(failures, 1);
        assert.deepInclude(failures[0].details, {
          errorCode: "invalid_request",
          classification: "invalid",
          schemaRef: (failure as SynthesisClientError).details?.location,
        });
        assert.deepInclude((failures[0].details as any).violations[0], {
          keyword: "additionalProperties",
          pointer: "/args/0",
        });
        const serialized = JSON.stringify(failures);
        assert.notInclude(serialized, "private_field");
        assert.notInclude(serialized, "private-value");
      } finally {
        await composition.dispose();
      }
    });
  }

  it("preserves native request validation evidence", async function () {
    const schemaRef =
      "https://zotero-agents.local/synthesis/sidecar-protocol/v1/client-artifact-library-debug.schema.json#/$defs/GetPaperArtifactManifestRequest";
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("invalid_request", {
            reason: "protocol_request_invalid",
            location: schemaRef,
            capability: "client.getPaperArtifactManifest",
            violations: [
              {
                keyword: "maxItems",
                instancePath: "/args/0/paper_refs",
              },
            ],
          });
        },
      },
    });
    let failure: unknown;
    try {
      await composition.client.artifacts.getManifest({
        paper_refs: ["1:TEST0001"],
      });
    } catch (error) {
      failure = error;
    }
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "invalid_request");
    assert.deepInclude((failure as SynthesisClientError).details!, {
      capability: "client.getPaperArtifactManifest",
      location: schemaRef,
    });
    assert.deepEqual((failure as SynthesisClientError).details?.violations, [
      {
        keyword: "maxItems",
        instancePath: "/args/0/paper_refs",
      },
    ]);
    const failures = listRuntimeLogs({
      component: "synthesis-sidecar-business",
    }).filter((entry) => entry.stage === "failed");
    assert.lengthOf(failures, 1);
    assert.deepInclude(failures[0].details, {
      errorCode: "invalid_request",
      sidecarCode: "invalid_request",
      classification: "invalid",
      schemaRef,
    });
    assert.deepEqual((failures[0].details as any).violations, [
      { keyword: "maxItems", pointer: "/args/0/paper_refs" },
    ]);
  });

  it("preserves a native missing resource as not_found", async function () {
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("not_found", {
            reason: "paper_artifacts_not_found",
          });
        },
      },
    });
    let failure: unknown;
    try {
      await composition.client.artifacts.readPaperArtifacts({
        paper_refs: ["1:MISSING1"],
      });
    } catch (error) {
      failure = error;
    }
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "not_found");
    assert.equal(
      (failure as SynthesisClientError).details?.sidecarReason,
      "paper_artifacts_not_found",
    );
  });

  it("carries protocol validation paths into the failed Review surface audit", async function () {
    const schemaRef = `${SYNTHESIS_TOPIC_WORKBENCH_SCHEMA_ID}#/$defs/ReferenceReviewSurfaceProjection`;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => ({
        discovery: {
          host: "127.0.0.1",
          port: 1234,
          profileId: "1".repeat(64),
          serviceInstanceId: "service-1",
        },
        clientToken: "token",
      }),
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("response_invalid", {
            reason: "protocol_result_invalid",
            location: schemaRef,
            violations: [
              {
                keyword: "type",
                instancePath: "/registry/canonicalRows/0/authors",
              },
            ],
          });
        },
      },
    });
    let failure: unknown;
    try {
      await composition.client.workbench.readSurface({
        surface: "review",
        state: toSynthesisWorkbenchReadState(createDefaultSynthesisUiState()),
      });
    } catch (error) {
      failure = error;
    }

    assert.instanceOf(failure, SynthesisClientError);
    assert.deepInclude((failure as SynthesisClientError).details!, {
      sidecarCode: "response_invalid",
      sidecarReason: "protocol_result_invalid",
      location: schemaRef,
    });
    assert.deepEqual((failure as SynthesisClientError).details?.violations, [
      {
        keyword: "type",
        instancePath: "/registry/canonicalRows/0/authors",
      },
    ]);
    const audit = listRuntimeLogs({
      component: "synthesis-sidecar-business",
      order: "desc",
    })[0];
    assert.deepInclude(audit?.details as Record<string, unknown>, {
      surface: "review",
      errorCode: "internal",
      sidecarCode: "response_invalid",
      classification: "internal",
      schemaRef,
    });
    assert.deepEqual((audit?.details as Record<string, unknown>).violations, [
      {
        keyword: "type",
        pointer: "/registry/canonicalRows/0/authors",
      },
    ]);
  });

  it("identifies the failed Index read phase without retaining the query", async function () {
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => null,
    });
    for (const indexProjection of [
      "matches",
      "summary",
      "references",
    ] as const) {
      try {
        const state = createDefaultSynthesisUiState();
        state.registry.search = "private-index-query";
        await composition.client.workbench.readSurface({
          surface: "index",
          state: toSynthesisWorkbenchReadState(state, { indexProjection }),
        });
        assert.fail("Expected the Index read to fail");
      } catch (error) {
        assert.instanceOf(error, SynthesisClientError);
      }
    }
    const entries = listRuntimeLogs({
      component: "synthesis-sidecar-business",
    });
    assert.sameMembers(
      entries.map((entry) => (entry.details as any).indexProjection),
      ["matches", "summary", "references"],
    );
    assert.notInclude(JSON.stringify(entries), "private-index-query");
  });

  it("bounds validation audit diagnostics and hides private values and map keys", function () {
    const schemaRef = `${SYNTHESIS_TOPIC_WORKBENCH_SCHEMA_ID}#/$defs/ReferenceReviewSurfaceProjection`;
    const audit = beginSynthesisSidecarBusinessAudit({
      operation: "client.getSynthesisWorkbenchSurfaceInput",
    });
    audit.failed(
      new SynthesisClientError("invalid_request", "private-error-message", {
        location: schemaRef,
        token: "private-token",
        payload: "private-payload",
        violations: [
          {
            keyword: "type",
            instancePath:
              "/registry/canonicalRows/0/identifiers/private-map-key",
            value: "private-value",
          },
          {
            keyword: "type",
            instancePath: "/registry/canonicalRows/0/private-field",
          },
          { keyword: "private keyword", instancePath: "/registry" },
          ...Array.from({ length: 20 }, () => ({
            keyword: "type",
            instancePath: "/registry/canonicalRows/0/authors",
          })),
        ],
      }),
    );
    audit.failed(new SynthesisClientError("internal", "late failure"));
    const entries = listRuntimeLogs({
      component: "synthesis-sidecar-business",
    });
    assert.lengthOf(entries, 1);
    const details = entries[0].details as any;
    assert.strictEqual(details.schemaRef, schemaRef);
    assert.isAtMost(details.violations.length, 16);
    assert.deepInclude(details.violations, {
      keyword: "type",
      pointer: "/registry/canonicalRows/0/identifiers/*",
    });
    assert.deepInclude(details.violations, {
      keyword: "type",
      pointer: "/registry/canonicalRows/0",
    });
    assert.notInclude(JSON.stringify(entries), "private-");

    for (const location of [
      "C:/private-schema",
      `${SYNTHESIS_TOPIC_WORKBENCH_SCHEMA_ID}#private-fragment`,
      `${SYNTHESIS_TOPIC_WORKBENCH_SCHEMA_ID}#/$defs/private-definition`,
    ]) {
      clearRuntimeLogs();
      beginSynthesisSidecarBusinessAudit({
        operation: "client.getPaperArtifactManifest",
      }).failed({
        code: "private code",
        details: {
          location,
          violations: [{ keyword: "type", instancePath: "/private-key" }],
        },
      });
      const filtered = listRuntimeLogs({
        component: "synthesis-sidecar-business",
      })[0].details as any;
      assert.notProperty(filtered, "errorCode");
      assert.notProperty(filtered, "schemaRef");
      assert.notProperty(filtered, "violations");
    }
  });

  it("reduces the related-item echo receipt to a consumed boolean at the native boundary", async function () {
    for (const consumed of [true, false]) {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => ({
          discovery: {
            host: "127.0.0.1",
            port: 1234,
            profileId: "1".repeat(64),
            serviceInstanceId: "service-1",
          },
          clientToken: "token",
        }),
        rpcClient: {
          async call(args) {
            return args.rebuildResult({ consumed });
          },
        },
      });

      assert.deepEqual(
        await composition.client.notifications.consumeRelatedItemsSyncEcho({
          libraryId: 1,
          itemKey: "AAAA1111",
        }),
        { consumed },
      );
    }
  });
});

describe("Synthesis retrieval port readiness", function () {
  const readyConnection = {
    discovery: {
      host: "127.0.0.1" as const,
      port: 32001,
      profileId: "profile",
      serviceInstanceId: "service",
    },
    clientToken: "token",
  };

  const retrievalStateFixture = {
    enabled: true,
    status: "ready",
    activeIdentity: {
      modelId: "fixture",
      dimensions: 2,
      queryPrefix: "",
      documentPrefix: "",
    },
    pendingIdentity: null,
    activeScope: {
      libraryIds: [1],
      sourceKinds: ["metadata"],
      includeTopics: false,
    },
    pendingScope: null,
    publication: "publication:1",
    progress: {
      completedGroups: 1,
      totalGroups: 1,
      completedFragments: 1,
      failedGroups: 0,
      missingGroups: 0,
    },
    updatedAt: null,
    issues: [],
  };

  const maintenanceRequest = {
    identity: {
      modelId: "fixture",
      dimensions: 2,
      queryPrefix: "query: ",
      documentPrefix: "document: ",
      encodingOptionsKey: "fixture-options",
    },
    scope: {
      libraryIds: [1],
      sourceKinds: ["metadata" as const],
      includeTopics: false,
    },
  };

  for (const scenario of [
    {
      name: "read",
      capability: "client.getRetrievalState",
      result: retrievalStateFixture,
      invoke: (port: ReturnType<typeof createNativeSynthesisRetrievalPort>) =>
        port.getState(),
    },
    ...(
      [
        ["build", "client.buildRetrievalIndex"],
        ["rebuild", "client.rebuildRetrievalIndex"],
        ["update", "client.updateRetrievalIndex"],
      ] as const
    ).map(([name, capability]) => ({
      name,
      capability,
      result: {
        schema: "synthesis.maintenance_operation.v1",
        operation_id: `maintenance:${capability}`,
        operation_type: capability,
        status: "pending",
      },
      invoke(port: ReturnType<typeof createNativeSynthesisRetrievalPort>) {
        const { identity, scope } = runInNewContext(
          `(${JSON.stringify(maintenanceRequest)})`,
        ) as typeof maintenanceRequest;
        return port[name]({ identity, scope });
      },
    })),
  ]) {
    it(`waits for the owner before the first ${scenario.name} RPC and dispatches it once`, async function () {
      const ready = deferred<void>();
      let connection: typeof readyConnection | null = null;
      let dispatches = 0;
      const port = createNativeSynthesisRetrievalPort({
        getReadyConnection: () => connection,
        recoverReadyConnection: async () => {
          await ready.promise;
          connection = readyConnection;
        },
        rpcClient: {
          async call(args) {
            dispatches += 1;
            assert.equal(args.capability, scenario.capability);
            assert.deepEqual(JSON.parse(JSON.stringify(args.payload)), {
              args: scenario.name === "read" ? [] : [maintenanceRequest],
            });
            return args.rebuildResult(scenario.result);
          },
        },
      });

      const pending = scenario.invoke(port);
      await Promise.resolve();
      assert.equal(dispatches, 0);
      ready.resolve();
      await pending;
      assert.equal(dispatches, 1);
    });
  }

  it("audits invalid retrieval requests before attempting to recover the connection", async function () {
    await clearRuntimeLogs();
    resetSynthesisSidecarTraceForTests();
    setDebugModeOverrideForTests(true);
    setSynthesisSidecarDiagnosticsSourceOverrideForTests(true);
    const capability = "client.buildRetrievalIndex";
    const privateModel = "private-model-id";
    let recoveries = 0;
    let dispatches = 0;
    const port = createNativeSynthesisRetrievalPort({
      getReadyConnection: () => null,
      recoverReadyConnection: async () => {
        recoveries += 1;
      },
      rpcClient: {
        async call() {
          dispatches += 1;
          throw new Error("unexpected_rpc");
        },
      },
    });
    try {
      let failure: unknown;
      try {
        await port.build({
          ...maintenanceRequest,
          identity: {
            ...maintenanceRequest.identity,
            modelId: privateModel,
            dimensions: 0,
          },
        });
      } catch (error) {
        failure = error;
      }
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal((failure as SynthesisClientError).code, "invalid_request");
      assert.equal(recoveries, 0);
      assert.equal(dispatches, 0);
      const errors = listRuntimeLogs({
        component: "synthesis-sidecar-business",
      }).filter(
        (entry) => entry.operation === capability && entry.level === "error",
      );
      assert.lengthOf(errors, 1);
      assert.deepInclude(errors[0].details, {
        errorCode: "invalid_request",
        classification: "invalid",
      });
      const details = errors[0].details as {
        violations: { keyword: string; pointer: string }[];
      };
      assert.isTrue(
        details.violations.some((violation) => violation.keyword === "minimum"),
      );
      const events = readSynthesisSidecarTraceSnapshot().traces.flatMap(
        (trace) => trace.events,
      );
      const failures = events.filter((event) => event.outcome === "failed");
      assert.lengthOf(failures, 1);
      assert.deepInclude(failures[0], {
        source: "host",
        boundary: "operation",
        phase: "terminal",
        code: "invalid_request",
        identities: { operation: capability },
      });
      assert.notInclude(JSON.stringify({ errors, events }), privateModel);
    } finally {
      setDebugModeOverrideForTests(undefined);
      setSynthesisSidecarDiagnosticsSourceOverrideForTests(undefined);
      resetSynthesisSidecarTraceForTests();
      await clearRuntimeLogs();
    }
  });

  it("does not dispatch an RPC when the readiness wait fails", async function () {
    let dispatches = 0;
    const port = createNativeSynthesisRetrievalPort({
      getReadyConnection: () => null,
      recoverReadyConnection: async () => {
        throw new Error("synthesis_production_owner_stopped");
      },
      rpcClient: {
        async call() {
          dispatches += 1;
          throw new Error("unexpected_rpc");
        },
      },
    });

    const failure = await port.getState().then(
      () => null,
      (error: unknown) => error,
    );
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "unavailable");
    assert.equal(dispatches, 0);
  });

  it("does not dispatch an RPC when the readiness wait exceeds the operation budget", async function () {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const ready = deferred<void>();
      let connection: typeof readyConnection | null = null;
      let dispatches = 0;
      const port = createNativeSynthesisRetrievalPort({
        getReadyConnection: () => connection,
        recoverReadyConnection: async () => {
          await ready.promise;
          connection = readyConnection;
        },
        rpcClient: {
          async call() {
            dispatches += 1;
            throw new Error("unexpected_rpc");
          },
        },
      });

      const pending = port.getState().then(
        () => null,
        (error: unknown) => error,
      );
      await Promise.resolve();
      mock.timers.tick(
        synthesisProductionTransportDeadlineMs("client.getRetrievalState") + 1,
      );
      const failure = await pending;
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal((failure as SynthesisClientError).code, "timeout");
      assert.equal(dispatches, 0);
      ready.resolve();
      await ready.promise;
      await Promise.resolve();
      assert.equal(dispatches, 0);
    } finally {
      mock.timers.reset();
    }
  });

  it("keeps unstructured transport messages out of retrieval diagnostics", async function () {
    const port = createNativeSynthesisRetrievalPort({
      getReadyConnection: () => readyConnection,
      rpcClient: {
        async call() {
          throw new Error("private_query");
        },
      },
    });
    const failure = await port
      .explore({ operation: "search", target: "paper", query: "private_query" })
      .then(
        () => null,
        (error: unknown) => error,
      );
    assert.instanceOf(failure, SynthesisClientError);
    assert.notInclude(
      JSON.stringify((failure as SynthesisClientError).details),
      "private_query",
    );
  });

  it("does not replay a dispatched maintenance request after a transport failure", async function () {
    let recoveries = 0;
    let dispatches = 0;
    const port = createNativeSynthesisRetrievalPort({
      getReadyConnection: () => readyConnection,
      recoverReadyConnection: async () => {
        recoveries += 1;
      },
      rpcClient: {
        async call() {
          dispatches += 1;
          throw new SynthesisSidecarRpcError("service_unavailable", {});
        },
      },
    });

    const failure = await port.build(maintenanceRequest).then(
      () => null,
      (error: unknown) => error,
    );
    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "unavailable");
    assert.equal(dispatches, 1);
    assert.equal(recoveries, 0);
  });
});

describe("private Library retrieval failure audit", function () {
  const readyConnection = {
    discovery: {
      host: "127.0.0.1" as const,
      port: 32001,
      profileId: "profile",
      serviceInstanceId: "service",
    },
    clientToken: "token",
  };

  const retrievalExecution = {
    result: {
      results: [],
      status: "completed",
      method: "vector",
      coverage: {
        kind: "library",
        sources: {
          metadata: { status: "complete", sourcesScanned: 0 },
          fulltext: { status: "not_requested", sourcesScanned: 0 },
          analysis: { status: "not_requested", sourcesScanned: 0 },
        },
      },
      issues: [],
      nextCursor: null,
      hasMore: false,
      total: 0,
    },
    scope: { libraryIds: [1] },
    descriptors: [],
    catalogIssues: [],
    catalogLimited: false,
    publication: "publication:1",
  };

  const retrieve = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: unknown) => error,
    );
  const libraryAuditEntries = () =>
    listRuntimeLogs({
      component: "synthesis-sidecar-business",
      order: "asc",
    }).filter((entry) => entry.operation === "library.retrieval.execute");
  const firstViolation = (entry: { details?: unknown }) =>
    ((entry.details as { violations?: Record<string, unknown>[] }).violations ??
      [])[0];

  it("audits a rejected request once before dispatch", async function () {
    await clearRuntimeLogs();
    const port = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => readyConnection,
      rpcClient: {
        async call() {
          assert.fail("a rejected request must not reach the sidecar");
        },
      },
    });

    const failure = await retrieve(
      port.execute({ query: "private-query-marker", libraryIds: [] }),
    );

    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "invalid_request");
    const entries = libraryAuditEntries();
    assert.lengthOf(entries, 1);
    assert.equal(entries[0]?.level, "error");
    assert.equal(entries[0]?.stage, "failed");
    assert.deepInclude(entries[0]?.details as Record<string, unknown>, {
      errorCode: "invalid_request",
      classification: "invalid",
      schemaRef: (failure as SynthesisClientError).details?.location,
    });
    assert.deepInclude(firstViolation(entries[0]), {
      keyword: "minItems",
      pointer: "/libraryIds",
    });
    assert.notInclude(JSON.stringify(entries), "private-query-marker");
  });

  it("audits a missing connection once without dispatching", async function () {
    await clearRuntimeLogs();
    const port = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => null,
      rpcClient: {
        async call() {
          assert.fail("a missing owner must not reach the sidecar");
        },
      },
    });

    const failure = await retrieve(
      port.execute({ query: "evidence", libraryIds: [1] }),
    );

    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "unavailable");
    const entries = libraryAuditEntries();
    assert.lengthOf(entries, 1);
    assert.deepInclude(entries[0]?.details as Record<string, unknown>, {
      errorCode: "unavailable",
      classification: "unavailable",
      reason: "service_not_ready",
    });
  });

  it("audits an RPC failure once with its stable sidecar code", async function () {
    await clearRuntimeLogs();
    const port = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => readyConnection,
      rpcClient: {
        async call() {
          throw new SynthesisSidecarRpcError("worker_timeout");
        },
      },
    });

    const failure = await retrieve(
      port.execute({ query: "evidence", libraryIds: [1] }),
    );

    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "timeout");
    const entries = libraryAuditEntries();
    assert.lengthOf(entries, 1);
    assert.deepInclude(entries[0]?.details as Record<string, unknown>, {
      errorCode: "timeout",
      classification: "timeout",
      sidecarCode: "worker_timeout",
    });
  });

  it("rechecks health and retries one transient read-only transport failure", async function () {
    let connection = readyConnection;
    let healthChecks = 0;
    let recoveries = 0;
    const dispatchedConnections: string[] = [];
    const deadlines: number[] = [];
    const port = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => connection,
      observeHealth: async () => {
        healthChecks += 1;
        return {
          lifecycle: "unavailable",
          serviceInstanceId: "service",
        } as never;
      },
      recoverReadyConnection: async () => {
        recoveries += 1;
        connection = {
          ...readyConnection,
          discovery: {
            ...readyConnection.discovery,
            serviceInstanceId: "replacement",
          },
        };
      },
      rpcClient: {
        async call(args) {
          deadlines.push(args.deadlineMs!);
          dispatchedConnections.push(args.connection.serviceInstanceId);
          if (dispatchedConnections.length === 1) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            throw new SynthesisSidecarRpcError("worker_unavailable", {
              reason: "transport_unavailable",
            });
          }
          return args.rebuildResult(retrievalExecution);
        },
      },
    });

    const result = await port.execute({ query: "evidence", libraryIds: [1] });

    assert.equal(result.publication, "publication:1");
    assert.equal(healthChecks, 1);
    assert.equal(recoveries, 1);
    assert.deepEqual(dispatchedConnections, ["service", "replacement"]);
    assert.isBelow(deadlines[1]!, deadlines[0]!);
  });

  for (const operation of ["searchEvidence", "readSemanticContext"] as const) {
    it(`rechecks and retries ${operation} within its original deadline`, async function () {
      let connection = readyConnection;
      let healthChecks = 0;
      let recoveries = 0;
      const capabilities: string[] = [];
      const deadlines: number[] = [];
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => connection,
        observeHealth: async () => {
          healthChecks += 1;
          return {
            lifecycle: "unavailable",
            serviceInstanceId: "service",
          } as never;
        },
        recoverReadyConnection: async () => {
          recoveries += 1;
          connection = {
            ...readyConnection,
            discovery: {
              ...readyConnection.discovery,
              serviceInstanceId: "replacement",
            },
          };
        },
        rpcClient: {
          async call(args) {
            capabilities.push(args.capability);
            deadlines.push(args.deadlineMs!);
            if (capabilities.length === 1) {
              await new Promise((resolve) => setTimeout(resolve, 20));
              throw new SynthesisSidecarRpcError(
                SYNTHESIS_PRODUCTION_RPC_TRANSPORT_ERRORS.unavailable,
                { reason: "transport_unavailable" },
              );
            }
            if (operation === "readSemanticContext") {
              return args.rebuildResult({
                results: [],
                status: "unavailable",
                method: null,
                coverage: { vector: "limited" },
                issues: ["basis_mismatch"],
              });
            }
            return args.rebuildResult({
              results: [],
              status: "completed",
              method: "lexical",
              coverage: {
                kind: "library",
                sources: {
                  metadata: { status: "complete", sourcesScanned: 0 },
                  fulltext: { status: "complete", sourcesScanned: 0 },
                  analysis: { status: "complete", sourcesScanned: 0 },
                },
              },
              issues: [],
              nextCursor: null,
              hasMore: false,
              total: 0,
            });
          },
        },
      });

      const result =
        operation === "searchEvidence"
          ? await composition.client.searchEvidence({
              query: "search evidence",
              libraryIds: [1],
            })
          : await composition.client.readSemanticContext({
              evidenceRef: {
                publication: "publication:1",
                identity: "1:ABCDEFGH",
                fragmentId: "fragment:1",
                sourceVersion: "source:1",
              },
            });

      assert.equal(
        result.status,
        operation === "searchEvidence" ? "completed" : "unavailable",
      );
      assert.deepEqual(capabilities, [
        `client.${operation}`,
        `client.${operation}`,
      ]);
      assert.equal(healthChecks, 1);
      assert.equal(recoveries, 1);
      assert.isBelow(deadlines[1]!, deadlines[0]!);
      await composition.dispose();
    });
  }

  it("does not immediately retry a full foreground queue", async function () {
    let calls = 0;
    let healthChecks = 0;
    const composition = createNativeSynthesisClientComposition({
      getReadyConnection: () => readyConnection,
      observeHealth: async () => {
        healthChecks += 1;
        return { lifecycle: "ready", serviceInstanceId: "service" } as never;
      },
      rpcClient: {
        async call() {
          calls += 1;
          throw new SynthesisSidecarRpcError("worker_unavailable", {
            reason: "foreground_search_queue_full",
            retryable: true,
          });
        },
      },
    });
    const failure = await composition.client
      .searchEvidence({ query: "queue admission", libraryIds: [1] })
      .then(
        () => assert.fail("A full foreground queue should remain rejected"),
        (error: unknown) => error,
      );

    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).details?.retryable, true);
    assert.equal(
      (failure as SynthesisClientError).details?.sidecarReason,
      "foreground_search_queue_full",
    );
    assert.equal(calls, 1);
    assert.equal(healthChecks, 0);
    await composition.dispose();
  });

  it("classifies service_not_ready after readiness wait by supervisor state", async function () {
    for (const state of [
      {
        lifecycle: "unavailable",
        recoveryState: "scheduled",
        retryable: true,
      },
      {
        lifecycle: "incompatible",
        recoveryState: "manual-recovery-required",
        retryable: false,
      },
    ] as const) {
      const composition = createNativeSynthesisClientComposition({
        getReadyConnection: () => null,
        recoverReadyConnection: async () => undefined,
        observeHealth: async () => state as never,
        rpcClient: {
          async call() {
            assert.fail("A missing ready connection must not dispatch RPC");
          },
        },
      });
      const failure = await composition.client
        .searchEvidence({ query: "not ready", libraryIds: [1] })
        .then(
          () => assert.fail("An unavailable service must be rejected"),
          (error: unknown) => error,
        );
      assert.instanceOf(failure, SynthesisClientError);
      assert.equal(
        (failure as SynthesisClientError).details?.reason,
        "service_not_ready",
      );
      assert.equal(
        (failure as SynthesisClientError).details?.retryable,
        state.retryable,
      );
      await composition.dispose();
    }
  });

  it("audits a rejected result once with its schema diagnostics", async function () {
    await clearRuntimeLogs();
    const port = createNativeSynthesisLibraryRetrievalPort({
      getReadyConnection: () => readyConnection,
      rpcClient: {
        async call(args) {
          return args.rebuildResult({
            ...retrievalExecution,
            result: { ...retrievalExecution.result, method: "semantic" },
          });
        },
      },
    });

    const failure = await retrieve(
      port.execute({ query: "evidence", libraryIds: [1] }),
    );

    assert.instanceOf(failure, SynthesisClientError);
    assert.equal((failure as SynthesisClientError).code, "internal");
    const entries = libraryAuditEntries();
    assert.lengthOf(entries, 1);
    assert.deepInclude(entries[0]?.details as Record<string, unknown>, {
      errorCode: "internal",
      classification: "internal",
      schemaRef: (failure as SynthesisClientError).details?.location,
    });
    assert.deepInclude(firstViolation(entries[0]), {
      keyword: "enum",
      pointer: "/result/method",
    });
  });

  for (const method of ["vector", "lexical"] as const) {
    it(`stays silent for a ${method} execution`, async function () {
      await clearRuntimeLogs();
      const execution =
        method === "lexical"
          ? {
              ...retrievalExecution,
              result: {
                ...retrievalExecution.result,
                status: "limited",
                method,
                issues: [
                  {
                    code: "vector_unavailable",
                    sourceKind: null,
                    affectedCount: 1,
                  },
                ],
              },
            }
          : {
              ...retrievalExecution,
              result: { ...retrievalExecution.result, method },
            };
      const port = createNativeSynthesisLibraryRetrievalPort({
        getReadyConnection: () => readyConnection,
        rpcClient: {
          async call(args) {
            return args.rebuildResult(execution);
          },
        },
      });

      const result = await port.execute({
        query: "evidence",
        libraryIds: [1],
      });

      assert.equal(result.result.method, method);
      assert.equal(result.publication, "publication:1");
      assert.isEmpty(
        listRuntimeLogs({
          component: "synthesis-sidecar-business",
          order: "asc",
        }),
      );
    });
  }
});
