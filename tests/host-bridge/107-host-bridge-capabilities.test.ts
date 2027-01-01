import { assert } from "chai";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import capabilityContract from "../../contracts/host-bridge/capabilities.v2.json";
import {
  configureHostBridgeServerForTests,
  handleHostBridgeHttpRequestForTests,
  resetHostBridgeServerForTests,
} from "../../src/modules/hostBridge/server/hostBridgeServer";
import {
  configureHostBridgeGlobalApprovalHandlerForTests,
  getHostBridgeApprovalRequirement,
  getHostBridgePermissionProjection,
  resetHostBridgePermissionManagerForTests,
} from "../../src/modules/hostBridge/permissions/hostBridgePermissionManager";
import {
  issueHostBridgeWriteAutoApprovalGrant,
  isHostBridgeWriteAutoApprovalScope,
  revokeHostBridgeWriteAutoApprovalGrant,
  resetHostBridgeWriteAutoApprovalScopesForTests,
} from "../../src/modules/hostBridge/permissions/hostBridgeWriteAutoApprovalRegistry";
import {
  setDebugModeOverrideForTests,
  setSkillRunnerConnectionAuditSourceOverrideForTests,
} from "../../src/modules/debugMode";
import {
  executeHostBridgeCapability,
  listHostBridgeCapabilities,
} from "../../src/modules/hostBridgeCapabilityRegistry";
import { createFailClosedZoteroHostCapabilityBroker } from "../helpers/zoteroHostCapabilityBrokerHarness";
import { ZoteroHostCapabilityError } from "../../src/modules/zoteroHostCapabilityBroker";
import { withMockCanonicalIngestIdentityDatabase } from "../helpers/canonicalIngestIdentityDatabase";
import {
  validateHostBridgeCapabilityInput,
  validateHostBridgeCapabilityOutput,
} from "../../src/modules/hostBridge/server/hostBridgeCapabilityContract";
import type { HostBridgeStatusSnapshot } from "../../src/modules/hostBridge/server/hostBridgeProtocol";
import {
  resetAcpSkillRunsForTests,
  upsertAcpSkillRun,
} from "../../src/modules/acp/skillRun/acpSkillRunStore";
import {
  configureZoteroMcpServerForTests,
  handleZoteroMcpHttpRequestForTests,
  handleZoteroMcpRequestForTests,
  resetZoteroMcpServerForTests,
} from "../../src/modules/hostBridge/mcp/zoteroMcpServer";
import { setPref } from "../../src/utils/prefs";
import { createSynthesisClientFromPort } from "../../src/modules/synthesisClient/clientPortAdapter";
import {
  resetZoteroLibrarySourcePageQueryAdapterForTests,
  resetZoteroLibraryPageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
  setZoteroLibraryPageQueryAdapterForTests,
  type ZoteroLibrarySourcePageQueryAdapter,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import { createMockZoteroLibraryPageQueryAdapter } from "../helpers/zoteroLibraryPageQueryAdapter";
import { runtimeHttpResponseInternalsForTests } from "../../src/modules/hostBridge/server/runtimeHttpResponse";
import { createProductStorageApi } from "../../src/modules/workflow/catalog/workflowProductStore";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import { resolveHostBridgeUploadedFile } from "../../src/modules/runtimeFileRegistry";
import { renderPayloadBlock } from "../../src/modules/zoteroHost/notePayloadCodec";
import { hashSynthesisContractCanonicalJson } from "../../packages/synthesis-contracts/src/index";

const CONTRACT_HASH = `sha256:${"a".repeat(64)}`;

describe("Host Bridge acquisition contract", function () {
  it("accepts task page and download observations without exporting secrets", function () {
    const cases = [
      ["acquisition.profiles", {}, { profiles: [] }],
      [
        "acquisition.open",
        { parentRef: { libraryId: 1, key: "ITEM0001" } },
        { sessionRef: "session-1", pageRef: "page-1", state: "loading" },
      ],
      [
        "acquisition.observe",
        { pageRef: "page-1" },
        {
          sessionRef: "session-1",
          pageRef: "page-1",
          revision: "revision-1",
          state: "ready",
          origin: "https://example.org",
          title: "Sample paper",
          text: "Article facts",
          targets: [{ targetRef: "target-1", label: "PDF", kind: "link" }],
          nextCursor: null,
          pollAfterMs: 1000,
          authDeadline: null,
          reason: null,
        },
      ],
      [
        "acquisition.download",
        {
          pageRef: "page-1",
          revision: "revision-1",
          targetRef: "target-1",
          idempotencyKey: "paper-1",
        },
        {
          downloadRef: "download-1",
          state: "pending",
          reason: null,
          file: null,
          pollAfterMs: 1000,
        },
      ],
      [
        "acquisition.get_download",
        { downloadRef: "download-1" },
        {
          downloadRef: "download-1",
          state: "ready",
          reason: null,
          pollAfterMs: 0,
          file: {
            fileId: "file-1",
            contentType: "application/pdf",
            size: 1234,
            pages: 2,
            readable: true,
            title: "Sample paper",
            identityMatched: true,
          },
        },
      ],
    ] as const;
    for (const [name, input, output] of cases) {
      assert.deepEqual(
        validateHostBridgeCapabilityInput(name, input),
        [],
        name,
      );
      assert.deepEqual(
        validateHostBridgeCapabilityOutput(name, output),
        [],
        name,
      );
      for (const secret of [
        "cookie",
        "userContextId",
        "localPath",
        "signedUrl",
      ]) {
        assert.isNotEmpty(
          validateHostBridgeCapabilityOutput(name, {
            ...output,
            [secret]: "private",
          }),
        );
      }
    }
  });

  it("rejects client authorization and direct download URLs", function () {
    for (const input of [
      { parentRef: { libraryId: 1, key: "ITEM0001" }, approved: true },
      { parentRef: { libraryId: 1, key: "ITEM0001" }, userContextId: 1 },
    ])
      assert.isNotEmpty(
        validateHostBridgeCapabilityInput("acquisition.open", input),
      );
    assert.isNotEmpty(
      validateHostBridgeCapabilityInput("acquisition.download", {
        pageRef: "page-1",
        url: "https://example.org/private.pdf",
        idempotencyKey: "paper-1",
      }),
    );
    assert.isNotEmpty(
      validateHostBridgeCapabilityOutput("acquisition.get_download", {
        downloadRef: "download-1",
        state: "ready",
        reason: null,
        file: null,
        pollAfterMs: 0,
      }),
    );
  });
});

describe("Host Bridge navigation contract", function () {
  const item = { libraryId: 1, key: "ITEM0001" };
  const collection = { libraryId: 1, key: "COLL0001" };
  const savedSearch = { libraryId: 1, key: "SEARCH01" };
  const libraryView = { libraryId: 1, view: "library" };

  it("accepts the canonical direct inputs and success receipts", function () {
    const cases = [
      ["navigation.focus_zotero", {}, { outcome: "focus_dispatched" }],
      [
        "navigation.select_library_view",
        libraryView,
        { outcome: "selected", target: libraryView },
      ],
      [
        "navigation.select_collection",
        collection,
        { outcome: "selected", target: collection },
      ],
      [
        "navigation.select_saved_search",
        savedSearch,
        { outcome: "selected", target: savedSearch },
      ],
      [
        "navigation.reveal_items",
        { items: [item] },
        { outcome: "revealed", targets: [item] },
      ],
      ["navigation.open_item", item, { outcome: "dispatched", target: item }],
      [
        "navigation.open_reader_location",
        { kind: "page", attachment: item, pageIndex: 0 },
        {
          outcome: "reader_location_dispatched",
          target: item,
          location: { kind: "page", attachment: item, pageIndex: 0 },
        },
      ],
    ] as const;

    for (const [capability, input, output] of cases) {
      assert.deepEqual(
        validateHostBridgeCapabilityInput(capability, input),
        [],
        `${capability} input`,
      );
      assert.deepEqual(
        validateHostBridgeCapabilityOutput(capability, output),
        [],
        `${capability} output`,
      );
    }
  });

  it("rejects legacy wrappers, field names, and outcomes", function () {
    const invalidCases = [
      ["navigation.focus_zotero", "output", { outcome: "focused" }],
      [
        "navigation.select_library_view",
        "output",
        { outcome: "library_view_selected", view: libraryView },
      ],
      [
        "navigation.select_collection",
        "output",
        { outcome: "collection_selected", ref: collection },
      ],
      [
        "navigation.select_saved_search",
        "output",
        { outcome: "saved_search_selected", ref: savedSearch },
      ],
      ["navigation.reveal_items", "input", { itemRefs: [item] }],
      [
        "navigation.reveal_items",
        "output",
        { outcome: "items_revealed", items: [item] },
      ],
      ["navigation.open_item", "output", { outcome: "item_opened", ref: item }],
      [
        "navigation.open_reader_location",
        "input",
        {
          target: item,
          location: { kind: "page", pageIndex: 0 },
        },
      ],
      ["library.search_items", "input", { query: "   " }],
      ["library.search_items", "input", { query: "needle", score: 1 }],
      ["library.search_items", "output", { items: [], truncated: false }],
    ] as const;

    for (const [capability, direction, value] of invalidCases) {
      const violations =
        direction === "input"
          ? validateHostBridgeCapabilityInput(capability, value)
          : validateHostBridgeCapabilityOutput(capability, value);
      assert.isNotEmpty(violations, `${capability} ${direction}`);
    }
  });

  it("accepts and routes the shared lexical search request and exact result envelope", async function () {
    const result = {
      results: [
        {
          item: {
            ref: { libraryId: 1, key: "ITEM0001" },
            kind: "regular",
            itemType: "journalArticle",
            title: "Lexical search result",
            parentRef: null,
            state: "active",
            revision: "revision-1",
            tags: [],
            collectionRefs: [],
            creators: [],
            date: "2026",
            year: "2026",
            publicationTitle: "Journal",
          },
          matches: [
            {
              source: { kind: "metadata", field: "title" },
              sourceVersion: "version-1",
              location: {
                unit: "field",
                field: "title",
                range: { start: 0, end: 7 },
              },
              matchedTerms: ["lexical"],
              phraseMatch: true,
            },
          ],
        },
      ],
      status: "completed",
      method: "lexical",
      coverage: {
        kind: "library",
        sources: {
          metadata: { status: "complete", sourcesScanned: 1 },
          fulltext: { status: "not_requested", sourcesScanned: 0 },
          analysis: { status: "not_requested", sourcesScanned: 0 },
        },
      },
      issues: [],
      nextCursor: null,
      hasMore: false,
      total: 1,
    };
    const request = {
      query: "lexical search",
      limit: 25,
      maxResults: 100,
      libraryIds: [1],
      itemRefs: [{ libraryId: 1, key: "ITEM0001" }],
      sourceKinds: ["metadata"],
    };

    assert.deepEqual(
      validateHostBridgeCapabilityInput("library.search_items", request),
      [],
    );
    assert.deepEqual(
      validateHostBridgeCapabilityOutput("library.search_items", result),
      [],
    );
    for (const method of ["hybrid", "vector"]) {
      assert.deepEqual(
        validateHostBridgeCapabilityOutput("library.search_items", {
          ...result,
          method,
        }),
        [],
      );
    }
    assert.isNotEmpty(
      validateHostBridgeCapabilityOutput("library.search_items", {
        ...result,
        results: [
          {
            ...result.results[0],
            score: 0.9,
          },
        ],
      }),
    );
    const searchCapability = listHostBridgeCapabilities().find(
      (entry) => entry.name === "library.search_items",
    );
    assert.strictEqual(searchCapability?.category, "library");
    assert.strictEqual(searchCapability?.approval, "none");

    let receivedRequest: unknown;
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async searchItems(request) {
          receivedRequest = request;
          return result;
        },
      },
    });
    const routed = await executeHostBridgeCapability(
      "library.search_items",
      request,
      {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a search read");
        },
        connectionMode: "remote",
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    assert.deepEqual(receivedRequest, request);
    assert.deepEqual(routed, result);

    const brokerFailure = new ZoteroHostCapabilityError(
      "conflict",
      "Search cursor basis is stale",
      { reason: "basis_mismatch" },
    );
    const failingBroker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async searchItems() {
          throw brokerFailure;
        },
      },
    });
    let observedError: unknown;
    try {
      await executeHostBridgeCapability("library.search_items", request, {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a search read");
        },
        connectionMode: "remote",
        resolveZoteroHostCapabilityBroker: () => failingBroker,
      });
    } catch (error) {
      observedError = error;
    }
    assert.strictEqual(observedError, brokerFailure);
  });

  it("accepts and routes the canonical topic search request and exact result envelope", async function () {
    const result = {
      results: [
        {
          topicId: "topic-1",
          matchedSections: ["summary"],
          matchReasons: ["exact_phrase"],
        },
      ],
      status: "completed",
      method: "lexical",
      coverage: {
        kind: "topic",
        sections: [{ section: "summary", status: "complete" }],
      },
      issues: [],
      nextCursor: null,
      hasMore: false,
      total: 1,
    };
    const request = {
      query: "lexical topic search",
      sections: ["summary"],
      limit: 25,
      maxResults: 100,
    };

    assert.deepEqual(
      validateHostBridgeCapabilityInput("topics.search", request),
      [],
    );
    assert.deepEqual(
      validateHostBridgeCapabilityOutput("topics.search", result),
      [],
    );
    for (const invalid of [
      { query: "   " },
      { query: "needle", sections: ["not_a_topic_section"] },
      { query: "needle", text: "legacy-field" },
    ]) {
      assert.isNotEmpty(
        validateHostBridgeCapabilityInput("topics.search", invalid),
        JSON.stringify(invalid),
      );
    }
    assert.isNotEmpty(
      validateHostBridgeCapabilityOutput("topics.search", {
        ...result,
        results: [{ ...result.results[0], score: 0.9 }],
      }),
    );

    const searchCapability = listHostBridgeCapabilities().find(
      (entry) => entry.name === "topics.search",
    );
    assert.strictEqual(searchCapability?.category, "topics");
    assert.strictEqual(searchCapability?.requestEffect, "read");
    assert.strictEqual(searchCapability?.approval, "none");
    assert.strictEqual(searchCapability?.exposure.mcpMirror, true);

    let receivedRequest: unknown;
    const routed = await executeHostBridgeCapability("topics.search", request, {
      getStatus: (): HostBridgeStatusSnapshot => {
        throw new Error("status is not part of a search read");
      },
      connectionMode: "remote",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async searchTopics(portRequest) {
            receivedRequest = portRequest;
            return result;
          },
        }),
    });
    assert.deepEqual(receivedRequest, request);
    assert.deepEqual(routed, result);
  });
});

function createMockZoteroSourcePageQueryAdapter(): ZoteroLibrarySourcePageQueryAdapter {
  return {
    async queryAsync(_sql, _params, context) {
      const items = (await (Zotero.Items as any).getAll(
        context.criteria.libraryId,
      )) as Zotero.Item[];
      const parentItemId = Number(context.criteria.parentItemId);
      const matching = items
        .filter((item) => {
          const itemParentId = Number(
            (item as any).parentItemID || (item as any).parentID || 0,
          );
          const matchesDomain =
            context.domain === "notes"
              ? item.isNote?.()
              : context.domain === "attachments"
                ? item.isAttachment?.()
                : false;
          return (
            Number((item as any).libraryID) === context.criteria.libraryId &&
            itemParentId === parentItemId &&
            Boolean(matchesDomain)
          );
        })
        .sort(
          (left, right) => Number((left as any).id) - Number((right as any).id),
        );
      if (context.kind === "count") {
        return [{ total: matching.length }];
      }
      const afterId = Number((context.position as any).id || 0);
      return matching
        .filter((item) => Number((item as any).id) > afterId)
        .slice(0, context.limitPlusOne)
        .map((item) => ({ itemID: (item as any).id }));
    },
    async hydrateItems(ids) {
      return (await (Zotero.Items as any).getAsync(ids)) as Zotero.Item[];
    },
  };
}

describe("canonical Host read projection", function () {
  it("preserves complete managed detail above the downstream ToolResult budget", async function () {
    const markdown = "文献内容".repeat(5000);
    const detail = {
      kind: "managed" as const,
      noteKind: "custom" as const,
      ref: { libraryId: 1, key: "NOTE0001" },
      parentRef: { libraryId: 1, key: "PARENT01" },
      title: "Reading notes",
      revision: "note-revision",
      payload: { title: "Reading notes", markdown },
      payloadBytes: new TextEncoder().encode(
        JSON.stringify({ title: "Reading notes", markdown }),
      ).byteLength,
      detailBytes: 61000,
    };
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async getNoteDetail() {
          return detail;
        },
      },
    });
    const result = await executeHostBridgeCapability(
      "library.get_note_detail",
      { libraryId: 1, key: "NOTE0001", maxChars: 1 },
      {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a note read");
        },
        connectionMode: "remote",
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    assert.isAbove(detail.payloadBytes, 50 * 1024);
    assert.deepEqual(result, detail);
    assert.deepEqual(
      validateHostBridgeCapabilityOutput("library.get_note_detail", result),
      [],
    );
    assert.isNotEmpty(
      validateHostBridgeCapabilityOutput("library.get_note_detail", {
        ...detail,
        content: "raw HTML",
      }),
    );
  });

  it("keeps ordinary note continuation independent of managed payload reads", async function () {
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async getNoteDetail() {
          return {
            kind: "ordinary" as const,
            ref: { libraryId: 1, key: "NOTE0001" },
            parentRef: null,
            title: "Ordinary note",
            format: "text" as const,
            content: "abcdef",
            revision: "note-revision",
          };
        },
      },
    });
    const result = await executeHostBridgeCapability(
      "library.get_note_detail",
      { libraryId: 1, key: "NOTE0001", offset: 2, maxChars: 2 },
      {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a note read");
        },
        connectionMode: "remote",
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    assert.include(result, {
      kind: "ordinary",
      content: "cd",
      nextOffset: 4,
      hasMore: true,
      totalChars: 6,
    });
    assert.notProperty(result, "payload");
    assert.deepEqual(
      validateHostBridgeCapabilityOutput("library.get_note_detail", result),
      [],
    );
  });

  it("passes the request control into library snapshot reads", async function () {
    const control = {};
    const snapshot = {
      schema: "zotero-agents.library-full-index.v1",
      snapshotId: "snapshot-test",
      libraryId: 1,
      scope: "top-level-regular",
      order: "stable_identity",
      batchSize: 1,
      batchIndex: 0,
      items: [],
      nextCursor: "cursor-test",
      hasMore: true,
      returned: 0,
      deliveredItems: 0,
      deliveredBatches: 0,
      outcome: "active",
    };
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async syncSnapshot(args, scope, receivedControl) {
          assert.deepEqual(args, { libraryId: 1, batchSize: 1 });
          assert.deepEqual(scope, { ownerId: "host-bridge:remote" });
          assert.strictEqual(receivedControl, control);
          return snapshot;
        },
      },
    });
    const result = await executeHostBridgeCapability(
      "library.sync_snapshot",
      { libraryId: 1, batchSize: 1 },
      {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a snapshot read");
        },
        connectionMode: "remote",
        control,
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    assert.deepEqual(result, snapshot);
  });

  it("preserves an empty payload scan continuation and trusted control", async function () {
    const control = {};
    const page = {
      payloads: [],
      returned: 0,
      scanned: 2,
      total: null,
      limit: 2,
      hasMore: true,
      nextCursor: "opaque-payload-continuation",
    };
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        async listNotePayloads(ref, request, receivedControl) {
          assert.deepEqual(ref, { libraryId: 1, key: "NOTE0001" });
          assert.deepEqual(request, { limit: 2 });
          assert.strictEqual(receivedControl, control);
          return page;
        },
      },
    });
    const result = await executeHostBridgeCapability(
      "library.list_note_payloads",
      { libraryId: 1, key: "NOTE0001", limit: 2 },
      {
        getStatus: (): HostBridgeStatusSnapshot => {
          throw new Error("status is not part of a payload read");
        },
        connectionMode: "remote",
        control,
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    assert.deepEqual(result, page);
  });

  it("advertises Saved Search discovery with a closed bounded request", function () {
    const capability = listHostBridgeCapabilities().find(
      (entry) => entry.name === "library.list_saved_searches",
    );
    assert.isDefined(capability);
    assert.strictEqual(capability?.inputSchema.additionalProperties, false);
    assert.deepInclude(capability?.inputSchema.properties?.limit, {
      maximum: 100,
    });
  });
});

function maintenanceOperation(operationId: string, status = "pending") {
  return {
    schema: "synthesis.maintenance_operation.v1",
    operation_id: operationId,
    status,
  };
}

function emptyReferenceIndex(limit = 1) {
  return {
    rows: [],
    cursor: "",
    next_cursor: "",
    has_more: false,
    returned: 0,
    total: 0,
    limit,
    diagnostics: {
      cache_found: false,
      storage: "sqlite",
      stale: false,
      warnings: [],
      recommended_commands: [],
      repository_basis_hash: CONTRACT_HASH,
      canonical_basis_hash: CONTRACT_HASH,
    },
  };
}

function emptyCitationOverview() {
  return {
    schema_id: "synthesis.unified_citation_graph",
    schema_version: "1.0.0",
    graph_hash: CONTRACT_HASH,
    nodes: [],
    edges: [],
    hover_only_nodes: [],
    hover_only_edges: [],
    summary: {
      semantic_slice: "library_and_shared_external",
      displayed_node_count: 0,
      displayed_edge_count: 0,
      hover_only_node_count: 0,
      hover_only_edge_count: 0,
    },
    pagination: { cursor: "", nextCursor: "", hasMore: false },
    diagnostics: { storage: "sqlite", bounded: true, truncated: false },
    page: {
      hasMore: false,
      totalNodes: 0,
      totalEdges: 0,
      totalHoverNodes: 0,
      totalHoverEdges: 0,
      returnedNodes: 0,
      returnedEdges: 0,
      returnedHoverNodes: 0,
      returnedHoverEdges: 0,
      querySignature: CONTRACT_HASH,
      layoutStatus: "missing",
      windowStatus: "complete",
      roleOptions: [],
      responseBudgetBytes: 0,
    },
  };
}

function parseRawHttpResponse(raw: string) {
  const splitIndex = raw.indexOf("\r\n\r\n");
  const head = splitIndex >= 0 ? raw.slice(0, splitIndex) : raw;
  const body = splitIndex >= 0 ? raw.slice(splitIndex + 4) : "";
  const status = Number(head.match(/^HTTP\/1\.1\s+(\d+)/)?.[1] || 0);
  return {
    status,
    body,
    json: JSON.parse(body),
  };
}

function rawHttpRequestBytes(args: {
  method: string;
  path: string;
  headers?: Record<string, string>;
  bodyBytes?: Uint8Array;
}) {
  const bodyBytes = args.bodyBytes || new Uint8Array();
  const headers = {
    "Content-Length": String(bodyBytes.byteLength),
    ...(args.headers || {}),
  };
  const head = [
    `${args.method} ${args.path} HTTP/1.1`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "",
    "",
  ].join("\r\n");
  return new Uint8Array(
    Buffer.concat([Buffer.from(head, "latin1"), Buffer.from(bodyBytes)]),
  );
}

async function callBridgeCapability(args: {
  token?: string;
  capability: string;
  input?: unknown;
  scope?: unknown;
  connectionMode?: "local" | "remote";
  peerHost?: string;
}) {
  const inputObject =
    args.input && typeof args.input === "object" && !Array.isArray(args.input)
      ? (args.input as Record<string, unknown>)
      : undefined;
  const capability =
    (args.capability === "mutation.execute" ||
      args.capability === "mutation.preview") &&
    typeof inputObject?.operation === "string"
      ? inputObject.operation
      : args.capability;
  const input =
    capability !== args.capability && inputObject
      ? {
          ...Object.fromEntries(
            Object.entries(inputObject).filter(([key]) => key !== "operation"),
          ),
          ...(args.capability === "mutation.preview" ? { dryRun: true } : {}),
        }
      : args.input;
  const headers: Record<string, string> = {};
  if (args.token) {
    headers.authorization = `Bearer ${args.token}`;
  }
  if (args.scope) {
    headers["x-zotero-bridge-scope"] = JSON.stringify(args.scope);
  }
  if (args.connectionMode) {
    headers["x-zotero-bridge-connection-mode"] = args.connectionMode;
  }
  if (
    capability !== "mutation.preview" &&
    capability !== "mutation.execute" &&
    input &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    typeof (input as Record<string, unknown>).operationId === "string"
  ) {
    headers["x-zotero-bridge-operation-id"] = (
      input as Record<string, string>
    ).operationId;
  }
  const result = parseRawHttpResponse(
    await handleHostBridgeHttpRequestForTests({
      method: "POST",
      path: "/bridge/v2/call",
      headers,
      body: JSON.stringify({
        capability,
        input,
      }),
      peerHost: args.peerHost,
    }),
  );
  return result;
}

async function callBridgeCapabilityRaw(args: {
  token: string;
  capability: string;
  input?: unknown;
}) {
  const body = JSON.stringify({
    capability: args.capability,
    input: args.input,
  });
  return parseRawHttpResponse(
    await handleHostBridgeHttpRequestForTests({
      method: "POST",
      path: "/bridge/v2/call",
      rawRequestBytes: rawHttpRequestBytes({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          Authorization: `Bearer ${args.token}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        bodyBytes: Buffer.from(body, "utf8"),
      }),
    }),
  );
}

async function createParentItem(title: string) {
  const item = new Zotero.Item("journalArticle");
  item.setField("title", title);
  item.setField("abstractNote", `${title} abstract`);
  item.setField("date", "2026-05-20");
  if (typeof (item as any).setCreators === "function") {
    (item as any).setCreators([
      {
        firstName: "Grace",
        lastName: "Hopper",
        creatorType: "author",
      },
    ]);
  }
  await item.saveTx();
  return item;
}

function portableItemRef(item: Zotero.Item) {
  return { libraryId: item.libraryID, key: item.key };
}

async function createCollection(name: string) {
  const collection = new Zotero.Collection();
  (collection as any).version = 1;
  collection.name = name;
  (collection as any).libraryID = Zotero.Libraries.userLibraryID;
  await collection.saveTx();
  return collection;
}

async function createAttachment(
  parent: Zotero.Item,
  filePath: string,
  options: { contentType?: string } = {},
) {
  const item = new Zotero.Item("attachment") as Zotero.Item & {
    attachmentContentType?: string;
    attachmentFilename?: string;
    setFilePath?: (path: string) => void;
  };
  item.parentID = parent.id;
  item.attachmentContentType = options.contentType || "";
  item.setFilePath?.(filePath);
  item.attachmentFilename = filePath.split(/[\\/]+/).pop() || "";
  await item.saveTx();
  return item;
}

async function createNote(parent: Zotero.Item, title: string, html: string) {
  const item = new Zotero.Item("note");
  item.parentID = parent.id;
  item.setField("title", title);
  item.setNote(html);
  await item.saveTx();
  return item;
}

describe("host bridge capability calls", function () {
  it("imports the capability registry with production diagnostic defines", async function () {
    this.timeout(30_000);
    const bundleRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "host-bridge-registry-production-"),
    );
    const bundlePath = path.join(bundleRoot, "registry.mjs");

    try {
      await build({
        entryPoints: ["src/modules/hostBridgeCapabilityRegistry.ts"],
        bundle: true,
        minifySyntax: true,
        treeShaking: true,
        write: true,
        outfile: bundlePath,
        target: "node18",
        platform: "node",
        format: "esm",
        define: {
          __debug_mode__: "false",
          __acp_runtime_performance_profiler_enabled__: "false",
          __acp_runtime_semantic_trace_recorder_enabled__: "false",
          __acp_runtime_replay_profiler_enabled__: "false",
          __skillrunner_connection_audit_enabled__: "false",
          __env__: '"test"',
        },
        logLevel: "silent",
      });

      const registry = await import(
        `${pathToFileURL(bundlePath).href}?test=${Date.now()}`
      );
      assert.isFunction(registry.listHostBridgeCapabilities);
      assert.isArray(registry.listHostBridgeCapabilities());
    } finally {
      await fs.rm(bundleRoot, { recursive: true, force: true });
    }
  });

  beforeEach(function () {
    setZoteroLibraryPageQueryAdapterForTests(
      createMockZoteroLibraryPageQueryAdapter(),
    );
    setZoteroLibrarySourcePageQueryAdapterForTests(
      createMockZoteroSourcePageQueryAdapter(),
    );
  });

  afterEach(function () {
    resetZoteroLibraryPageQueryAdapterForTests();
    resetZoteroLibrarySourcePageQueryAdapterForTests();
    resetHostBridgeServerForTests();
    resetHostBridgePermissionManagerForTests();
    resetZoteroMcpServerForTests();
    resetHostBridgeWriteAutoApprovalScopesForTests();
    resetAcpSkillRunsForTests();
    setDebugModeOverrideForTests();
    setSkillRunnerConnectionAuditSourceOverrideForTests();
    setPref("hostBridgeDisableWriteApproval", false);
  });

  it("derives capability approvals from the contract and current preference", function () {
    for (const disabled of [false, true, false]) {
      setPref("hostBridgeDisableWriteApproval", disabled);
      const expectedByRequirement = {
        none: "none",
        "zotero-ui-required": disabled ? "auto-approved" : "zotero-ui-required",
      };
      for (const [name, entry] of Object.entries(
        capabilityContract.capabilities,
      )) {
        assert.strictEqual(
          getHostBridgeApprovalRequirement(name),
          expectedByRequirement[
            entry.approval as keyof typeof expectedByRequirement
          ],
          name,
        );
      }
      for (const entry of listHostBridgeCapabilities()) {
        const declared =
          capabilityContract.capabilities[
            entry.name as keyof typeof capabilityContract.capabilities
          ];
        assert.strictEqual(
          entry.approval,
          expectedByRequirement[
            declared.approval as keyof typeof expectedByRequirement
          ],
          entry.name,
        );
      }
    }
  });

  it("requires approval for unregistered actions regardless of their prefix", function () {
    const actions = [
      "debug.unregistered",
      "topics.unregistered",
      "workflow.submit",
      "workflow.cancel",
      "synthesis.cache.invalidate",
    ];
    for (const [disabled, expected] of [
      [false, "zotero-ui-required"],
      [true, "auto-approved"],
      [false, "zotero-ui-required"],
    ] as const) {
      setPref("hostBridgeDisableWriteApproval", disabled);
      for (const action of actions) {
        assert.strictEqual(
          getHostBridgeApprovalRequirement(action),
          expected,
          action,
        );
      }
    }
  });

  it("requires bearer auth for capability calls", async function () {
    configureHostBridgeServerForTests({ token: "call-token" });

    const parsed = await callBridgeCapability({
      capability: "context.get_selected_items",
    });

    assert.strictEqual(parsed.status, 401);
    assert.strictEqual(parsed.json.status, "error");
    assert.strictEqual(parsed.json.error.code, "unauthorized");
  });

  it("returns structured errors for unknown capabilities and invalid JSON", async function () {
    const token = configureHostBridgeServerForTests({ token: "call-token" });

    const unknown = await callBridgeCapability({
      token,
      capability: "mutation.unknown",
      input: {},
    });
    assert.strictEqual(unknown.status, 404);
    assert.strictEqual(unknown.json.status, "error");
    assert.strictEqual(unknown.json.error.code, "capability_not_found");

    const invalidJson = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: "{",
      }),
    );
    assert.strictEqual(invalidJson.status, 400);
    assert.strictEqual(invalidJson.json.error.code, "invalid_capability_input");
  });

  it("publishes string library cursors and maps invalid cursors as validation errors", async function () {
    for (const name of [
      "library.list_items",
      "library.sync_snapshot",
      "library.readiness_audit",
    ]) {
      const capability = listHostBridgeCapabilities().find(
        (entry) => entry.name === name,
      );
      assert.deepInclude(capability?.inputSchema.properties?.cursor, {
        type: "string",
      });
    }

    const token = configureHostBridgeServerForTests({ token: "cursor-token" });
    const parsed = await callBridgeCapability({
      token,
      capability: "library.list_items",
      input: { cursor: "damaged!", limit: 1 },
    });
    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error.code, "invalid_library_cursor");
    assert.strictEqual(parsed.json.error.category, "validation");
    assert.strictEqual(parsed.json.error.details.retryable, false);
  });

  it("keeps literal list filtering separate from lexical item search", async function () {
    const token = configureHostBridgeServerForTests({
      token: "library-filter-token",
    });
    const included = await createParentItem("Bridge Filter Included");
    await createParentItem("Bridge Filter Excluded");

    const listed = await callBridgeCapability({
      token,
      capability: "library.list_items",
      input: { filter: "Bridge Filter Included", limit: 10 },
    });
    assert.strictEqual(listed.status, 200);
    assert.deepEqual(
      listed.json.result.data.items.map(
        (item: { ref: { key: string } }) => item.ref.key,
      ),
      [included.key],
    );
    assert.strictEqual(
      listed.json.result.data.criteria.filter,
      "bridge filter included",
    );
    assert.notProperty(listed.json.result.data.criteria, "query");

    const legacy = await callBridgeCapability({
      token,
      capability: "library.list_items",
      input: { query: "Bridge Filter Included" },
    });
    assert.strictEqual(legacy.status, 400);
    assert.strictEqual(legacy.json.error.code, "invalid_capability_input");

    const searched = await callBridgeCapability({
      token,
      capability: "library.search_items",
      input: {
        query: "Bridge Filter Included",
        limit: 10,
        maxResults: 10,
        libraryIds: [Zotero.Libraries.userLibraryID],
        sourceKinds: [],
      },
    });
    assert.strictEqual(searched.status, 200, JSON.stringify(searched.json));
    assert.deepEqual(searched.json.result.data.results, []);
    assert.strictEqual(searched.json.result.data.method, "lexical");
    assert.property(searched.json.result.data, "coverage");
    assert.property(searched.json.result.data, "issues");
    assert.notProperty(searched.json.result.data, "items");
    assert.notProperty(searched.json.result.data, "truncated");
  });

  it("routes read-only library capabilities through JSON-safe broker DTOs", async function () {
    const token = configureHostBridgeServerForTests({ token: "read-token" });
    const item = await createParentItem("Bridge Broker DTO Paper");

    const parsed = await callBridgeCapability({
      token,
      capability: "library.get_item_detail",
      input: {
        key: item.key,
        libraryId: Zotero.Libraries.userLibraryID,
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.status, "ok");
    assert.strictEqual(
      parsed.json.result.capability,
      "library.get_item_detail",
    );
    assert.strictEqual(parsed.json.result.approval, "none");
    assert.strictEqual(parsed.json.result.data.kind, "regular");
    assert.strictEqual(
      parsed.json.result.data.item.fields.title,
      "Bridge Broker DTO Paper",
    );
    assert.notProperty(parsed.json.result.data.item, "saveTx");
    assert.notProperty(parsed.json.result.data.item, "getField");
    assert.doesNotThrow(() => JSON.stringify(parsed.json.result.data));
  });

  it("prepares one capability response without a normalization serialization", async function () {
    const token = configureHostBridgeServerForTests({ token: "once-token" });
    runtimeHttpResponseInternalsForTests.resetMetrics();
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      ZoteroPane: {
        getSelectedItems: () => [],
        getSelectedLibraryIDs: () => [],
      },
      Zotero_Tabs: { selectedID: "" },
    });

    try {
      const parsed = await callBridgeCapability({
        token,
        capability: "context.get_current_view",
      });

      assert.strictEqual(parsed.status, 200);
      assert.deepEqual(runtimeHttpResponseInternalsForTests.getMetrics(), {
        jsonSerializations: 1,
        bodyEncodes: 1,
        maxWriteChunkBytes: 0,
      });
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });

  it("routes library sync snapshots without write approval", async function () {
    const token = configureHostBridgeServerForTests({
      token: "snapshot-token",
    });
    const item = await createParentItem("Bridge Snapshot DTO Paper");
    item.setField("DOI", "10.5555/bridge-snapshot");
    await item.saveTx();

    const first = await callBridgeCapability({
      token,
      capability: "library.sync_snapshot",
      input: {
        libraryId: Zotero.Libraries.userLibraryID,
        batchSize: 1,
      },
    });

    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.json.status, "ok");
    assert.strictEqual(first.json.result.capability, "library.sync_snapshot");
    assert.strictEqual(first.json.result.approval, "none");
    assert.strictEqual(
      first.json.result.data.schema,
      "zotero-agents.library-full-index.v1",
    );
    assert.lengthOf(first.json.result.data.items, 1);
    assert.strictEqual(first.json.result.data.items[0].ref.key, item.key);
    assert.strictEqual(
      first.json.result.data.items[0].identifiers.doi,
      "10.5555/bridge-snapshot",
    );
    assert.isString(first.json.result.data.snapshotId);
    if (first.json.result.data.outcome === "active") {
      assert.isString(first.json.result.data.nextCursor);
      assert.notProperty(first.json.result.data, "completionEvidence");
      const terminal = await callBridgeCapability({
        token,
        capability: "library.sync_snapshot",
        input: {
          libraryId: Zotero.Libraries.userLibraryID,
          batchSize: 1,
          snapshotId: first.json.result.data.snapshotId,
          cursor: first.json.result.data.nextCursor,
        },
      });
      assert.strictEqual(terminal.status, 200);
      assert.strictEqual(terminal.json.result.data.outcome, "completed");
      assert.isObject(terminal.json.result.data.completionEvidence);
    } else {
      assert.strictEqual(first.json.result.data.outcome, "completed");
      assert.isObject(first.json.result.data.completionEvidence);
    }

    const encoded = JSON.stringify(first.json.result.data);
    for (const forbidden of [
      "localPath",
      "nativeHandle",
      "registry",
      "sessionRecord",
    ]) {
      assert.notInclude(encoded, forbidden);
    }

    const filtered = await callBridgeCapability({
      token,
      capability: "library.sync_snapshot",
      input: { libraryId: Zotero.Libraries.userLibraryID, tag: "forbidden" },
    });
    assert.strictEqual(filtered.status, 400);
    assert.strictEqual(filtered.json.error.code, "invalid_capability_input");
  });

  it("routes library readiness audits with shared artifact evidence", async function () {
    const references = {
      schema: "source_reference_artifact.v1",
      references: [],
    };
    const digestHtml = `<div data-zs-note-kind="digest">${renderPayloadBlock({
      payloadType: "digest-markdown",
      payload: "Digest",
      payloadFormat: "text",
    })}</div>`;
    const token = configureHostBridgeServerForTests({
      token: "readiness-token",
    });
    const complete = await createParentItem("Bridge Readiness Complete");
    const completePdf = await createAttachment(
      complete,
      "D:\\Private\\complete.pdf",
      { contentType: "application/pdf" },
    );
    await createAttachment(complete, "D:\\Private\\complete.md", {
      contentType: "text/markdown",
    });
    await createNote(complete, "Digest", digestHtml);
    await createNote(
      complete,
      "References",
      `<div data-zs-note-kind="references">${renderPayloadBlock({ payloadType: "references-json", payload: references })}</div>`,
    );
    await createNote(
      complete,
      "Citation",
      `<div data-zs-note-kind="citation-analysis">${renderPayloadBlock({
        payloadType: "citation-analysis-json",
        payload: {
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
          summary: "",
          timeline: {
            early: { summary: "", sourceReferenceIds: [] },
            mid: { summary: "", sourceReferenceIds: [] },
            recent: { summary: "", sourceReferenceIds: [] },
          },
          items: [],
          unresolved: [],
          referencesBasis: hashSynthesisContractCanonicalJson(references),
        },
      })}</div>`,
    );
    complete.getBestAttachment = async () => completePdf;

    const missing = await createParentItem("Bridge Readiness Missing");
    const missingPdf = await createAttachment(
      missing,
      "D:\\Private\\missing.pdf",
      { contentType: "application/pdf" },
    );
    await createAttachment(missing, "D:\\Private\\other.md", {
      contentType: "text/markdown",
    });
    await createNote(missing, "Digest", digestHtml);
    missing.getBestAttachment = async () => missingPdf;

    const parsed = await callBridgeCapability({
      token,
      capability: "library.readiness_audit",
      input: {
        filter: "Bridge Readiness",
        checks: ["markdown", "analysis"],
        missingOnly: true,
        limit: 10,
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(
      parsed.json.result.capability,
      "library.readiness_audit",
    );
    assert.strictEqual(parsed.json.result.approval, "none");
    assert.strictEqual(
      parsed.json.result.data.schema,
      "zotero.library.readiness_audit.v1",
    );
    assert.strictEqual(
      parsed.json.result.data.filters.filter,
      "bridge readiness",
    );
    assert.notProperty(parsed.json.result.data.filters, "query");
    assert.lengthOf(parsed.json.result.data.items, 1);
    const item = parsed.json.result.data.items[0];
    assert.strictEqual(item.key, missing.key);
    assert.deepEqual(item.missing, ["markdown", "analysis"]);
    assert.deepEqual(item.evidence.analysis.missingParts, [
      "references",
      "citation-analysis",
    ]);
    assert.strictEqual(item.evidence.pdf.filename, "missing.pdf");
    assert.notInclude(JSON.stringify(item), "D:\\Private");

    const legacy = await callBridgeCapability({
      token,
      capability: "library.readiness_audit",
      input: {
        query: "Bridge Readiness",
        checks: ["markdown", "analysis"],
        limit: 10,
      },
    });
    assert.strictEqual(legacy.status, 400);
    assert.strictEqual(legacy.json.error.code, "invalid_capability_input");
  });

  it("derives connection mode from the socket peer and only permits conservative header downgrade", async function () {
    const connectionModes: unknown[] = [];
    const token = configureHostBridgeServerForTests({
      token: "mode-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          getTopicContext(args, context) {
            connectionModes.push(context?.mode);
            return {
              schema_id: "synthesis.topic_context",
              schema_version: "2.0.0",
              topic_id: args.topicId,
            };
          },
        }),
    });

    const remote = await callBridgeCapability({
      token,
      capability: "topics.get_context",
      input: { topicId: "object-detection", view: "digest" },
      connectionMode: "local",
      peerHost: "192.0.2.10",
    });
    const downgraded = await callBridgeCapability({
      token,
      capability: "topics.get_context",
      input: { topicId: "object-detection", view: "digest" },
      connectionMode: "remote",
      peerHost: "127.0.0.1",
    });
    const local = await callBridgeCapability({
      token,
      capability: "topics.get_context",
      input: { topicId: "object-detection", view: "digest" },
      connectionMode: "local",
      peerHost: "::1",
    });
    const unknown = await callBridgeCapability({
      token,
      capability: "topics.get_context",
      input: { topicId: "object-detection", view: "digest" },
      connectionMode: "local",
      peerHost: "",
    });

    assert.strictEqual(remote.status, 200);
    assert.strictEqual(downgraded.status, 200);
    assert.strictEqual(local.status, 200);
    assert.strictEqual(unknown.status, 200);
    assert.deepEqual(connectionModes, ["remote", "remote", "local", "remote"]);
  });

  it("routes direct paper and Topic research bundles through their Synthesis capabilities", async function () {
    const calls: Array<{ kind: string; input: any; mode?: string }> = [];
    const result = (kind: "papers" | "topics") => ({
      manifest_file: "manifest.json",
      summary: {
        kind,
        paper_count: 1,
        topic_count: kind === "topics" ? 1 : 0,
        warning_count: 0,
      },
      delivery: {
        mode: "local",
        outputName: `${kind}-bundle`,
        manifestFile: "manifest.json",
        fileCount: 3,
        bytesWritten: 128,
      },
    });
    const token = configureHostBridgeServerForTests({
      token: "direct-bundle-token",
      resolveDirectResearchBundleApplication: () => ({
        exportPapers(input, context) {
          calls.push({
            kind: "papers",
            input,
            mode: context?.mode,
          });
          return Promise.resolve(result("papers") as any);
        },
        exportTopics(input, context) {
          calls.push({
            kind: "topics",
            input,
            mode: context?.mode,
          });
          return Promise.resolve(result("topics") as any);
        },
      }),
    });

    const paper = await callBridgeCapability({
      token,
      capability: "items.export_research_bundle",
      input: {
        items: [{ key: "ABCD1234", libraryId: 1 }],
        output_dir: "paper-bundle",
      },
    });
    const topic = await callBridgeCapability({
      token,
      capability: "topics.export_research_bundle",
      input: {
        topic_ids: ["topic-one"],
        output_dir: "topic-bundle",
      },
    });

    assert.strictEqual(paper.status, 200, JSON.stringify(paper.json));
    assert.strictEqual(topic.status, 200, JSON.stringify(topic.json));
    assert.deepEqual(
      calls.map((entry) => [entry.kind, entry.mode]),
      [
        ["papers", "local"],
        ["topics", "local"],
      ],
    );
    assert.deepEqual(calls[0].input.items, [{ key: "ABCD1234", libraryId: 1 }]);
    assert.deepEqual(calls[1].input.topic_ids, ["topic-one"]);
  });

  it("rotates, binds, revokes, and redacts auto-approval grants", function () {
    upsertAcpSkillRun({
      requestId: "grant-run",
      runId: "grant-run",
      hostBridgeCli: {
        available: true,
        pathInjected: true,
        autoApproveWrites: true,
      },
    });
    const first = issueHostBridgeWriteAutoApprovalGrant({
      requestId: "grant-run",
      runId: "grant-run",
    });
    const second = issueHostBridgeWriteAutoApprovalGrant({
      requestId: "grant-run",
      runId: "grant-run",
    });
    const scope = {
      kind: "acp-skill-run",
      requestId: "grant-run",
      runId: "grant-run",
      autoApproveWrites: true,
      connectionMode: "local" as const,
    };
    assert.isFalse(
      isHostBridgeWriteAutoApprovalScope({ ...scope, grantId: first }),
    );
    assert.isTrue(
      isHostBridgeWriteAutoApprovalScope({ ...scope, grantId: second }),
    );
    assert.isFalse(
      isHostBridgeWriteAutoApprovalScope({
        ...scope,
        grantId: second,
        connectionMode: "remote",
      }),
    );
    revokeHostBridgeWriteAutoApprovalGrant(second);
    assert.isFalse(
      isHostBridgeWriteAutoApprovalScope({ ...scope, grantId: second }),
    );
  });

  it("keeps sidecar refresh and graph update as separate approved operations", async function () {
    const calls: string[] = [];
    const token = configureHostBridgeServerForTests({
      token: "maintenance-operation-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async startReferenceSidecarRefresh(input) {
            calls.push("sidecar");
            assert.deepEqual(input, {});
            return maintenanceOperation("sidecar-op");
          },
          async startCitationGraphUpdate(input) {
            calls.push("graph");
            assert.deepEqual(input, {
              scope: "papers",
              paperRefs: ["1:ABCD1234"],
              expectedReferenceBasisHash: "sha256:basis",
            });
            return maintenanceOperation("graph-op");
          },
          async getPublicMaintenanceOperation(input) {
            calls.push("status");
            return maintenanceOperation(input.operation_id, "completed");
          },
        }),
    });
    let approvalCount = 0;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalCount += 1;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const sidecar = await callBridgeCapability({
      token,
      capability: "reference_sidecar.refresh",
      input: {},
    });
    const graph = await callBridgeCapability({
      token,
      capability: "citation_graph.update",
      input: {
        scope: "papers",
        paperRefs: ["1:ABCD1234"],
        expectedReferenceBasisHash: "sha256:basis",
      },
    });
    const status = await callBridgeCapability({
      token,
      capability: "synthesis.operation.get",
      input: { operation_id: "sidecar-op" },
    });

    assert.strictEqual(sidecar.json.result.data.operation_id, "sidecar-op");
    assert.strictEqual(graph.json.result.data.operation_id, "graph-op");
    assert.strictEqual(status.json.result.data.status, "completed");
    assert.strictEqual(approvalCount, 2);
    assert.deepEqual(calls, ["sidecar", "graph", "status"]);
  });

  it("decodes UTF-8 byte-counted capability bodies without mojibake", async function () {
    const token = configureHostBridgeServerForTests({
      token: "utf8-call-token",
    });
    await createParentItem("桥接中文🚀 Paper");

    const parsed = await callBridgeCapabilityRaw({
      token,
      capability: "library.search_items",
      input: {
        libraryIds: [Zotero.Libraries.userLibraryID],
        query: "桥接中文🚀",
        limit: 3,
        maxResults: 3,
        sourceKinds: [],
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.status, "ok");
    assert.deepEqual(parsed.json.result.data.results, []);
    assert.isBoolean(parsed.json.result.data.hasMore);
  });

  it("uses query as the shared Host and CLI search field", async function () {
    const token = configureHostBridgeServerForTests({
      token: "search-contract-token",
    });
    const parsed = await callBridgeCapability({
      token,
      capability: "library.search_items",
      input: { text: "legacy-field" },
    });

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error.code, "invalid_capability_input");
    assert.strictEqual(
      parsed.json.error.details.capability,
      "library.search_items",
    );
    assert.isNotEmpty(parsed.json.error.details.violations);
  });

  it("exposes Synthesis host capabilities through Host Bridge CLI-compatible calls", async function () {
    const token = configureHostBridgeServerForTests({
      token: "synthesis-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          getReferenceSidecarIndex() {
            return emptyReferenceIndex();
          },
          queryCitationGraph() {
            return emptyCitationOverview();
          },
        }),
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "reference_index.get",
      input: { limit: 1 },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.status, "ok");
    assert.strictEqual(parsed.json.result.capability, "reference_index.get");
    assert.strictEqual(parsed.json.result.approval, "none");
    assert.doesNotThrow(() => JSON.stringify(parsed.json.result.data));
    assert.isArray(parsed.json.result.data.diagnostics?.recommended_commands);
    assert.strictEqual(parsed.json.result.data.diagnostics.storage, "sqlite");

    const graphOverview = await callBridgeCapability({
      token,
      capability: "citation_graph.get_overview",
      input: { limit: 1 },
    });
    assert.strictEqual(graphOverview.status, 200);
    assert.strictEqual(
      graphOverview.json.result.capability,
      "citation_graph.get_overview",
    );
    assert.isArray(graphOverview.json.result.data.nodes);
    assert.isObject(graphOverview.json.result.data.pagination);
    assert.isFalse(graphOverview.json.result.data.pagination.hasMore);
    assert.isTrue(graphOverview.json.result.data.diagnostics.bounded);

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest?limit=100",
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    const metricsRefresh = manifest.json.result.capabilities.find(
      (entry: { name?: string }) =>
        entry.name === "citation_graph.refresh_metrics",
    );
    const topicReport = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "topics.get_report",
    );
    const topicsByPaperRef = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "topics.find_by_paper_ref",
    );
    const graphLayout = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "citation_graph.get_layout",
    );
    const sidecarRefresh = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "reference_sidecar.refresh",
    );
    const graphUpdate = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "citation_graph.update",
    );
    const maintenanceStatus = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "synthesis.operation.get",
    );
    assert.isOk(metricsRefresh);
    assert.isOk(topicReport);
    assert.isOk(topicsByPaperRef);
    assert.isOk(graphLayout);
    assert.isOk(sidecarRefresh);
    assert.isOk(graphUpdate);
    assert.isOk(maintenanceStatus);
    assert.strictEqual(metricsRefresh.approval, "zotero-ui-required");
    assert.strictEqual(topicReport.approval, "none");
    assert.strictEqual(topicsByPaperRef.approval, "none");
    assert.strictEqual(graphLayout.approval, "none");
    assert.strictEqual(sidecarRefresh.approval, "zotero-ui-required");
    assert.strictEqual(graphUpdate.approval, "zotero-ui-required");
    assert.strictEqual(maintenanceStatus.approval, "none");
  });

  it("uses the same paged and file-delivery DTOs for Synthesis capability calls", async function () {
    let artifactDiagnostics: string[] = [];
    const reviewCorpus = JSON.parse(
      await fs.readFile(
        path.join(
          process.cwd(),
          "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/corpus/client-workflow-review.json",
        ),
        "utf8",
      ),
    ) as { cases: Array<{ id: string; value: unknown }> };
    const workflowReviewResult = reviewCorpus.cases.find(
      (entry) => entry.id === "workflow-review-recursive-positive",
    )!.value;
    const token = configureHostBridgeServerForTests({
      token: "synthesis-boundary-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async getPaperArtifactManifest() {
            const paperRefs = ["1:A", "1:B", "1:C"];
            const artifacts = paperRefs.map((paper_ref) => ({
              paper_ref,
              artifact_type: "digest",
              payload_type: "digest-markdown",
              status: "missing",
              payload_types_seen: [],
              diagnostics: artifactDiagnostics,
            }));
            return {
              papers: paperRefs.map((paper_ref) => ({
                paper_ref,
                artifacts: artifacts.filter(
                  (artifact) => artifact.paper_ref === paper_ref,
                ),
              })),
              artifacts,
              diagnostics: [],
              total: artifacts.length,
            };
          },
          async getReviewInput() {
            return workflowReviewResult;
          },
        }),
    });

    const first = await callBridgeCapability({
      token,
      capability: "paper_artifacts.get_manifest",
      input: { limit: 2 },
    });
    assert.lengthOf(first.json.result.data.papers, 2);
    assert.isTrue(first.json.result.data.hasMore);
    assert.isString(first.json.result.data.nextCursor);
    const second = await callBridgeCapability({
      token,
      capability: "paper_artifacts.get_manifest",
      input: { limit: 2, cursor: first.json.result.data.nextCursor },
    });
    assert.deepEqual(
      [...first.json.result.data.papers, ...second.json.result.data.papers].map(
        (paper: { paper_ref: string }) => paper.paper_ref,
      ),
      ["1:A", "1:B", "1:C"],
    );
    artifactDiagnostics = ["updated"];
    const changed = await callBridgeCapability({
      token,
      capability: "paper_artifacts.get_manifest",
      input: { limit: 2, cursor: first.json.result.data.nextCursor },
    });
    assert.equal(changed.json.error.code, "invalid_host_bridge_cursor");

    const { issueHostBridgeTaskCredential, revokeHostBridgeTaskCredential } =
      await import("../../src/modules/hostBridge/server/hostBridgeAuth");
    const scope = {
      kind: "acp-skill-run",
      requestId: "read-review",
      runId: "read-review",
    };
    const task = await issueHostBridgeTaskCredential(scope, "", token);
    try {
      const review = await callBridgeCapability({
        token: task,
        scope,
        capability: "topics.get_review_input",
        input: { topicId: "topic:1" },
      });
      assert.equal(review.status, 200, review.body);
      const file = review.json.result.data.delivery.file;
      assert.match(file.fileId, /^file-/);
      assert.notProperty(file, "localPath");
      const download = (headers: Record<string, string>) =>
        handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: `/bridge/v2/files/${file.fileId}`,
          headers,
        });
      const downloaded = await download({
        authorization: `Bearer ${task}`,
        "x-zotero-bridge-scope": JSON.stringify(scope),
      });
      assert.match(downloaded, /^HTTP\/1\.1 200/);
      assert.match(
        await download({ authorization: `Bearer ${token}` }),
        /^HTTP\/1\.1 403/,
      );
      const body = downloaded.slice(downloaded.indexOf("\r\n\r\n") + 4);
      const bytes = Buffer.from(body, "utf8");
      assert.include(body, '"topic_id": "topic:1"');
      assert.strictEqual(bytes.byteLength, file.size);
      assert.strictEqual(
        `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
        file.sha256,
      );
    } finally {
      await revokeHostBridgeTaskCredential(task);
    }
  });

  it("reports canonical resolve-resolver input contract errors", async function () {
    const token = configureHostBridgeServerForTests({
      token: "resolver-contract-token",
    });

    const missing = await callBridgeCapability({
      token,
      capability: "resolvers.resolve",
      input: {},
    });
    assert.strictEqual(missing.status, 400);
    assert.strictEqual(missing.json.error.code, "invalid_capability_input");

    const legacy = await callBridgeCapability({
      token,
      capability: "resolvers.resolve",
      input: {
        resolver: {
          mode: "tag_query",
          query: "vision",
        },
        mode: "tag_query",
        query: "vision",
      },
    });
    assert.strictEqual(legacy.status, 400);
    assert.strictEqual(legacy.json.error.code, "invalid_capability_input");
    assert.strictEqual(
      legacy.json.error.details.capability,
      "resolvers.resolve",
    );
  });

  it("hides debug capabilities when debug mode is disabled", async function () {
    setDebugModeOverrideForTests(false);
    setSkillRunnerConnectionAuditSourceOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-off-token",
    });

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest?limit=100",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }),
    );
    const names = manifest.json.result.capabilities.map(
      (capability: { name: string }) => capability.name,
    );
    assert.notInclude(names, "debug.status");
    assert.notInclude(names, "debug.skillrunner.connections.snapshot");
    assert.notInclude(names, "debug.zotero.eval");

    const call = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {},
    });
    assert.strictEqual(call.status, 404);
    assert.strictEqual(call.json.error.code, "capability_not_found");
  });

  it("hides SkillRunner connection audit when its source switch is disabled", async function () {
    setDebugModeOverrideForTests(true);
    setSkillRunnerConnectionAuditSourceOverrideForTests(false);
    const token = configureHostBridgeServerForTests({
      token: "connection-audit-off-token",
    });

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest?limit=100",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }),
    );
    const names = manifest.json.result.capabilities.map(
      (capability: { name: string }) => capability.name,
    );
    assert.include(names, "debug.status");
    assert.notInclude(names, "debug.skillrunner.connections.snapshot");

    const call = await callBridgeCapability({
      token,
      capability: "debug.skillrunner.connections.snapshot",
      input: {},
    });
    assert.strictEqual(call.status, 404);
    assert.strictEqual(call.json.error.code, "capability_not_found");
  });

  it("exposes debug capabilities and Synthesis diagnostics when debug mode is enabled", async function () {
    setDebugModeOverrideForTests(true);
    setSkillRunnerConnectionAuditSourceOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-on-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          debugSynthesisSnapshot() {
            return {
              schemaId: "synthesis.debug-maintenance.v1",
              status: "ready",
              diagnostics: [],
            };
          },
          debugSynthesisProfilerList() {
            return { status: "unavailable", diagnostics: [] };
          },
        }),
    });

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest?limit=100",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }),
    );
    const reapplyCapability = manifest.json.result.capabilities.find(
      (capability: { name: string }) =>
        capability.name === "debug.acpSkillRun.reapplyResult",
    );
    assert.isObject(reapplyCapability);
    assert.strictEqual(reapplyCapability.approval, "none");
    const evalCapability = manifest.json.result.capabilities.find(
      (capability: { name: string }) => capability.name === "debug.zotero.eval",
    );
    assert.isObject(evalCapability);
    assert.strictEqual(evalCapability.approval, "zotero-ui-required");
    const connectionAuditCapability = manifest.json.result.capabilities.find(
      (capability: { name: string }) =>
        capability.name === "debug.skillrunner.connections.snapshot",
    );
    assert.isObject(connectionAuditCapability);
    assert.strictEqual(connectionAuditCapability.approval, "none");

    const status = await callBridgeCapability({
      token,
      capability: "debug.status",
      input: { limit: 5 },
    });
    assert.strictEqual(status.status, 200);
    assert.strictEqual(status.json.result.approval, "none");
    assert.strictEqual(
      status.json.result.data.schema,
      "host_bridge.debug.status.v1",
    );
    assert.isTrue(status.json.result.data.debugMode);

    const connections = await callBridgeCapability({
      token,
      capability: "debug.skillrunner.connections.snapshot",
      input: {},
    });
    assert.strictEqual(connections.status, 200);
    assert.strictEqual(
      connections.json.result.data.schema,
      "host_bridge.debug.skillrunner.connections.snapshot.v1",
    );
    assert.isObject(connections.json.result.data.skillRunnerConnections);
    assert.isArray(connections.json.result.data.skillRunnerConnections.events);

    const snapshot = await callBridgeCapability({
      token,
      capability: "debug.synthesis.snapshot",
      input: {},
    });
    assert.strictEqual(snapshot.status, 200);
    assert.strictEqual(
      snapshot.json.result.data.schemaId,
      "synthesis.debug-maintenance.v1",
    );
    assert.strictEqual(snapshot.json.result.data.status, "ready");
    assert.deepEqual(snapshot.json.result.data.diagnostics, []);

    const fullSnapshot = await callBridgeCapability({
      token,
      capability: "debug.synthesis.snapshot",
      input: { limit: 5, includeUiSnapshot: true },
    });
    assert.strictEqual(fullSnapshot.status, 200);
    assert.isObject(fullSnapshot.json.result.data.delivery.bundle);
    assert.isString(fullSnapshot.json.result.data.delivery.bundle.fileId);

    const profiler = await callBridgeCapability({
      token,
      capability: "debug.synthesis.profiler.list",
      input: {},
    });
    assert.strictEqual(profiler.status, 200);
    assert.strictEqual(profiler.json.result.data.status, "unavailable");
    assert.deepEqual(profiler.json.result.data.diagnostics, []);
  });

  it("executes Zotero debug eval only after approval", async function () {
    setDebugModeOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-zotero-eval-token",
    });
    const runtime = globalThis as { Zotero: Record<string, unknown> };
    const zotero = runtime.Zotero;
    zotero.__debugEvalProbe = 0;
    configureHostBridgeGlobalApprovalHandlerForTests(async () => ({
      outcome: "denied",
      requestId: "debug-zotero-eval-denied",
      channel: "global",
      reason: "Denied for test.",
    }));

    const denied = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {
        code: "Zotero.__debugEvalProbe = 1; return Zotero.__debugEvalProbe;",
      },
    });

    assert.strictEqual(denied.status, 403);
    assert.strictEqual(denied.json.error.code, "permission_denied");
    assert.strictEqual(zotero.__debugEvalProbe, 0);

    configureHostBridgeGlobalApprovalHandlerForTests(async () => ({
      outcome: "approved",
      requestId: "debug-zotero-eval-approved",
      channel: "global",
    }));
    const approved = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {
        input: { increment: 2 },
        code: [
          "Zotero.__debugEvalProbe += input.increment;",
          "return { value: Zotero.__debugEvalProbe, api: !!Zotero.Items };",
        ].join("\n"),
      },
    });

    assert.strictEqual(approved.status, 200);
    assert.strictEqual(approved.json.result.approval, "zotero-ui-required");
    assert.strictEqual(
      approved.json.result.data.schema,
      "host_bridge.debug.zotero.eval.v1",
    );
    assert.strictEqual(approved.json.result.data.result.value, 2);
    assert.strictEqual(approved.json.result.data.result.api, true);
    assert.strictEqual(approved.json.result.data.resultType, "object");
  });

  it("returns JSON-safe truncated Zotero debug eval values", async function () {
    setDebugModeOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-zotero-eval-safe-token",
    });
    configureHostBridgeGlobalApprovalHandlerForTests(async () => ({
      outcome: "approved",
      requestId: "debug-zotero-eval-safe",
      channel: "global",
    }));

    const parsed = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {
        maxDepth: 3,
        maxItems: 4,
        maxChars: 10000,
        code: [
          "const target = { long: 'x'.repeat(5000), fn() {}, nested: { value: 1 } };",
          "target.self = target;",
          "return { target, list: [1, 2, 3, 4, 5], missing: undefined, sym: Symbol('s') };",
        ].join("\n"),
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.isTrue(parsed.json.result.data.truncated);
    assert.strictEqual(
      parsed.json.result.data.result.target.self,
      "[Circular]",
    );
    assert.include(parsed.json.result.data.result.target.long, "[truncated]");
    assert.include(parsed.json.result.data.result.target.fn, "[Function");
    assert.strictEqual(
      parsed.json.result.data.result.list[4],
      "[1 more item(s)]",
    );
    assert.strictEqual(parsed.json.result.data.result.missing, "[Undefined]");
    assert.strictEqual(parsed.json.result.data.result.sym, "Symbol(s)");
  });

  it("reports Zotero debug eval failures as capability failures", async function () {
    setDebugModeOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-zotero-eval-error-token",
    });
    configureHostBridgeGlobalApprovalHandlerForTests(async () => ({
      outcome: "approved",
      requestId: "debug-zotero-eval-error",
      channel: "global",
    }));

    const parsed = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {
        code: "throw new Error('eval exploded for test');",
      },
    });

    assert.strictEqual(parsed.status, 500);
    assert.strictEqual(parsed.json.error.code, "capability_failed");
    assert.include(parsed.json.error.details.message, "eval exploded for test");
  });

  it("uses a bounded approval prompt for Zotero debug eval", async function () {
    setDebugModeOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-zotero-eval-prompt-token",
    });
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests(async (request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: "debug-zotero-eval-prompt",
        channel: "global",
      };
    });
    const longCode = `return "${"x".repeat(2000)}";`;

    const parsed = await callBridgeCapability({
      token,
      capability: "debug.zotero.eval",
      input: {
        code: longCode,
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.include(approvalRequest.title, "Zotero debug eval");
    assert.include(approvalRequest.detail, "Capability: debug.zotero.eval");
    assert.include(approvalRequest.detail, "Code preview:");
    assert.include(approvalRequest.detail, "[truncated]");
    assert.isBelow(approvalRequest.detail.length, 800);
  });

  it("keeps dangerous debug operations behind Host Bridge approval", async function () {
    setDebugModeOverrideForTests(true);
    const token = configureHostBridgeServerForTests({
      token: "debug-danger-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          debugSynthesisCleanInstallReset() {
            return { ok: true, status: "preview", diagnostics: [] };
          },
        }),
    });
    let approvalCount = 0;
    configureHostBridgeGlobalApprovalHandlerForTests(async () => {
      approvalCount += 1;
      return {
        outcome: "approved",
        requestId: "debug-approval",
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "debug.synthesis.cleanInstallReset",
      input: { dryRun: true },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "zotero-ui-required");
    assert.strictEqual(parsed.json.result.data.status, "preview");
    assert.strictEqual(approvalCount, 1);
  });

  it("allows mutation preview without executing a write", async function () {
    const token = configureHostBridgeServerForTests({ token: "preview-token" });
    const item = await createParentItem("Bridge Preview Before");

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.preview",
      input: {
        operation: "item.updateMetadata",
        itemRef: portableItemRef(item),
        patch: { fields: { title: "Bridge Preview After" } },
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "none");
    assert.deepInclude(parsed.json.result.data, {
      operation: "item.updateMetadata",
      outcome: "would_change",
    });
    assert.strictEqual(item.getField("title"), "Bridge Preview Before");
  });

  it("previews collection-targeted and executes root literature ingest through HTTP", async function () {
    const token = configureHostBridgeServerForTests({ token: "ingest-token" });
    const collection = await createCollection("Bridge Literature Ingest");

    const canonical = await withMockCanonicalIngestIdentityDatabase(() =>
      callBridgeCapability({
        token,
        capability: "mutation.preview",
        input: {
          operation: "literature.ingest",
          collectionRef: {
            libraryId: collection.libraryID,
            key: collection.key,
          },
          paper: {
            itemType: "document",
            fields: { title: "Bridge Literature Ingest" },
            creators: [],
            identifiers: {},
            landingUrl: "https://example.test/bridge-literature-ingest",
            attachLandingUrlOnMissingPdf: true,
          },
        },
      }),
    );
    assert.strictEqual(canonical.status, 200);
    assert.deepInclude(canonical.json.result.data, {
      operation: "literature.ingest",
      outcome: "would_change",
    });

    const libraryId = Zotero.Libraries.userLibraryID;
    const rootInput = {
      libraryId,
      paper: {
        itemType: "document",
        fields: { title: "Bridge Root Literature Ingest" },
        creators: [],
        identifiers: {},
      },
    };
    let approvalCount = 0;
    configureHostBridgeGlobalApprovalHandlerForTests(() => {
      approvalCount += 1;
      return { outcome: "approved" };
    });

    await withMockCanonicalIngestIdentityDatabase(async () => {
      const preview = await callBridgeCapability({
        token,
        capability: "literature.ingest",
        input: { ...rootInput, dryRun: true },
      });
      assert.strictEqual(preview.status, 200);
      assert.strictEqual(preview.json.result.approval, "none");
      assert.strictEqual(preview.json.result.data.plan.libraryId, libraryId);
      assert.strictEqual(approvalCount, 0);

      const executed = await callBridgeCapability({
        token,
        capability: "literature.ingest",
        input: {
          ...rootInput,
          operationId: `bridge-root-ingest-${Date.now()}`,
        },
      });
      assert.strictEqual(executed.status, 200);
      assert.strictEqual(executed.json.result.approval, "zotero-ui-required");
      assert.strictEqual(executed.json.result.data.outcome, "committed");
      const result = executed.json.result.data.result;
      assert.strictEqual(result.item.ref.libraryId, libraryId);
      assert.isNull(result.collectionRef);
      assert.strictEqual(result.collectionOutcome, "not_requested");
      assert.strictEqual(approvalCount, 1);
    });
  });

  it("rejects malformed canonical literature ingest inputs", async function () {
    const token = configureHostBridgeServerForTests({ token: "ingest-token" });

    const malformed = await callBridgeCapability({
      token,
      capability: "mutation.preview",
      input: {
        operation: "literature.ingest",
        collectionRef: { libraryId: 1, key: "COLLECT1" },
        paper: {
          title: "Bridge Legacy Paper Ingest",
        },
      },
    });
    assert.strictEqual(malformed.status, 400);
    assert.strictEqual(malformed.json.error.code, "invalid_capability_input");

    const batch = await callBridgeCapability({
      token,
      capability: "mutation.preview",
      input: {
        operation: "literature.ingest",
        papers: [
          {
            title: "Bridge Batch Paper One",
          },
          {
            title: "Bridge Batch Paper Two",
          },
        ],
      },
    });
    assert.strictEqual(batch.status, 400);
    assert.strictEqual(batch.json.error.code, "invalid_capability_input");
  });

  it("requires approval before executing mutation capabilities", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    const item = await createParentItem("Bridge Execute Before");

    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "item.updateMetadata",
        operationId: "bridge-execute-update",
        itemRef: portableItemRef(item),
        patch: { fields: { title: "Bridge Execute After" } },
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "zotero-ui-required");
    assert.strictEqual(parsed.json.result.data.outcome, "committed");
    assert.strictEqual(item.getField("title"), "Bridge Execute After");
    assert.strictEqual(approvalRequest.title, "Approve Zotero mutation?");
    assert.include(approvalRequest.summary, "item.updateMetadata");
    assert.include(approvalRequest.detail, "Planned outcome: would_change");
    assert.notInclude(approvalRequest.detail, item.key);
  });

  it("rejects invalid approved-capability input before requesting approval", async function () {
    const token = configureHostBridgeServerForTests({
      token: "invalid-approved-input-token",
    });
    let approvalCount = 0;
    configureHostBridgeGlobalApprovalHandlerForTests(() => {
      approvalCount += 1;
      return { outcome: "approved" };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "workflow_products.remove",
      input: { product: "missing-product-id" },
    });

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error.code, "invalid_capability_input");
    assert.strictEqual(parsed.json.error.details.phase, "capability_input");
    assert.strictEqual(
      parsed.json.error.details.capability,
      "workflow_products.remove",
    );
    assert.isNotEmpty(parsed.json.error.details.violations);
    assert.strictEqual(approvalCount, 0);
  });

  it("can disable Host Bridge write approvals from the preference switch", async function () {
    setPref("hostBridgeDisableWriteApproval", true);
    const token = configureHostBridgeServerForTests({
      token: "execute-no-approval-token",
    });
    const item = await createParentItem("Bridge No Approval Before");
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "denied",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    const mutationExecute = manifest.json.result.capabilities.find(
      (entry: { name?: string }) => entry.name === "item.updateMetadata",
    );
    assert.strictEqual(mutationExecute.approval, "auto-approved");
    assert.isFalse(manifest.json.result.workflowControl.submitRequiresApproval);

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "item.updateMetadata",
        operationId: `bridge-no-approval-update-${Date.now()}`,
        itemRef: portableItemRef(item),
        patch: { fields: { title: "Bridge No Approval After" } },
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "auto-approved");
    assert.strictEqual(parsed.json.result.data.outcome, "committed");
    assert.isNull(approvalRequest);
    assert.strictEqual(item.getField("title"), "Bridge No Approval After");
  });

  it("auto-approves mutation execute only for registered ACP run write scopes", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    const item = await createParentItem("Bridge Auto Approve Before");
    upsertAcpSkillRun({
      requestId: "auto-approve-run",
      runId: "auto-approve-run",
      hostBridgeCli: {
        available: true,
        pathInjected: true,
        autoApproveWrites: true,
      },
    });
    const scope = {
      kind: "acp-skill-run",
      requestId: "auto-approve-run",
      runId: "auto-approve-run",
      autoApproveWrites: true,
      grantId: issueHostBridgeWriteAutoApprovalGrant({
        requestId: "auto-approve-run",
        runId: "auto-approve-run",
      }),
    };
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      scope,
      capability: "mutation.execute",
      input: {
        operation: "item.updateMetadata",
        operationId: "bridge-auto-approve-update",
        itemRef: portableItemRef(item),
        patch: { fields: { title: "Bridge Auto Approve After" } },
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "auto-approved");
    assert.isNull(approvalRequest);
    assert.strictEqual(item.getField("title"), "Bridge Auto Approve After");
  });

  it("does not trust unregistered auto-approve scope headers", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    const item = await createParentItem("Bridge Forged Scope Before");
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      scope: {
        kind: "global",
        requestId: "forged-run",
        runId: "forged-run",
        autoApproveWrites: true,
        grantId: "forged-secret-grant",
      },
      capability: "mutation.execute",
      input: {
        operation: "item.updateMetadata",
        operationId: "bridge-forged-scope-update",
        itemRef: portableItemRef(item),
        patch: { fields: { title: "Bridge Forged Scope After" } },
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "zotero-ui-required");
    assert.isOk(approvalRequest);
    assert.notInclude(
      JSON.stringify(
        getHostBridgePermissionProjection(approvalRequest.requestId),
      ),
      "forged-secret-grant",
    );
    assert.strictEqual(item.getField("title"), "Bridge Forged Scope After");
  });

  it("uses canonical mutation approval text without exposing request details", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    const item = await createParentItem("Bridge Canonical Approval");
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "item.updateTags",
        operationId: "bridge-canonical-approval",
        itemRef: portableItemRef(item),
        add: ["approval-readable"],
        remove: [],
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.approval, "zotero-ui-required");
    assert.strictEqual(parsed.json.result.data.outcome, "committed");
    assert.strictEqual(approvalRequest.title, "Approve Zotero mutation?");
    assert.include(approvalRequest.summary, "item.updateTags");
    assert.include(approvalRequest.detail, "revalidate this plan");
    assert.notInclude(approvalRequest.detail, "approval-readable");
    assert.notInclude(approvalRequest.detail, item.key);
  });

  it("does not request approval for batch literature ingest execute input", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "literature.ingest",
        papers: [
          {
            title: "Bridge Batch Execute",
          },
        ],
      },
    });

    assert.strictEqual(parsed.status, 400);
    assert.isNull(approvalRequest);
    assert.strictEqual(parsed.json.error.code, "invalid_capability_input");
    assert.strictEqual(parsed.json.error.details.phase, "capability_input");
  });

  it("keeps canonical tag mutation approval free of item and tag details", async function () {
    const token = configureHostBridgeServerForTests({ token: "execute-token" });
    const item = await createParentItem("Bridge Tag Approval");
    let approvalRequest: any = null;
    configureHostBridgeGlobalApprovalHandlerForTests((request) => {
      approvalRequest = request;
      return {
        outcome: "approved",
        requestId: request.requestId,
        channel: "global",
      };
    });

    const parsed = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "item.updateTags",
        operationId: "bridge-tag-approval",
        itemRef: portableItemRef(item),
        add: ["approval-readable"],
        remove: [],
      },
    });

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.result.data.outcome, "committed");
    assert.include(approvalRequest.summary, "item.updateTags");
    assert.notInclude(approvalRequest.detail, "approval-readable");
    assert.notInclude(approvalRequest.detail, item.key);
  });

  it("executes collection create, membership, note, and annotation writeback operations", async function () {
    const token = configureHostBridgeServerForTests({
      token: "writeback-token",
    });
    const item = await createParentItem("Bridge Writeback Parent");
    configureHostBridgeGlobalApprovalHandlerForTests((request) => ({
      outcome: "approved",
      requestId: request.requestId,
      channel: "global",
    }));
    const operationId = `bridge-writeback-${Date.now()}`;

    const createdCollection = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "collection.create",
        operationId: `${operationId}-collection`,
        name: "Bridge Writeback Collection",
        placement: { kind: "root", libraryId: item.libraryID },
      },
    });
    assert.strictEqual(createdCollection.status, 200);
    const collection = createdCollection.json.result.data.result.collection;
    assert.strictEqual(collection.name, "Bridge Writeback Collection");

    const added = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "collection.updateMembership",
        operationId: `${operationId}-membership`,
        collectionRef: collection.ref,
        add: [portableItemRef(item)],
        remove: [],
      },
    });
    assert.strictEqual(added.status, 200);
    const nativeCollection = Zotero.Collections.getByLibraryAndKey(
      collection.ref.libraryId,
      collection.ref.key,
    )!;
    assert.include(item.getCollections(), nativeCollection.id);

    const noteCreated = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "notes.create",
        operationId: `${operationId}-note-create`,
        placement: { kind: "child", parentRef: portableItemRef(item) },
        content: { format: "html", value: "<p>Bridge writeback note</p>" },
      },
    });
    assert.strictEqual(noteCreated.status, 200);
    const note = noteCreated.json.result.data.result.note;
    const nativeNote = Zotero.Items.getByLibraryAndKey(
      note.ref.libraryId,
      note.ref.key,
    )!;
    assert.strictEqual(nativeNote.parentItemID, item.id);

    const noteUpdated = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "notes.updateContent",
        operationId: `${operationId}-note-update`,
        noteRef: note.ref,
        content: {
          format: "html",
          value: "<p>Bridge writeback note updated</p>",
        },
      },
    });
    assert.strictEqual(noteUpdated.status, 200);
    assert.include(nativeNote.getNote(), "updated");

    const attachment = new Zotero.Item("attachment");
    (attachment as any).parentItemID = item.id;
    (attachment as any).version = 3;
    (attachment as any).attachmentLinkMode = 0;
    attachment.setField("title", "Bridge Annotation Attachment");
    attachment.setField("contentType", "application/pdf");
    await attachment.saveTx();

    const annotation = new Zotero.Item("annotation");
    (annotation as any).parentItemID = attachment.id;
    (annotation as any).version = 4;
    (annotation as any).dateAdded = "2026-05-20T01:00:00.000Z";
    (annotation as any).dateModified = "2026-05-20T02:00:00.000Z";
    (annotation as any).annotationType = "highlight";
    (annotation as any).annotationText = "quoted text";
    (annotation as any).annotationComment = "agent note";
    (annotation as any).annotationColor = "#ffd400";
    (annotation as any).annotationPageLabel = "3";
    (annotation as any).annotationSortIndex = "00001";
    (annotation as any).annotationPosition = JSON.stringify({ pageIndex: 0 });
    await annotation.saveTx();
    (attachment as any).getAnnotations = () => [annotation.id];
    (item as any).getAttachments = () => [attachment.id];

    setZoteroLibrarySourcePageQueryAdapterForTests({
      async queryAsync(_sql, _params, context) {
        if (context.domain !== "annotations") {
          return context.kind === "count" ? [{ total: 0 }] : [];
        }
        if (context.kind === "count") return [{ total: 1 }];
        return [{ itemID: annotation.id, sortIndex: "00001" }];
      },
      async hydrateItems(ids) {
        return (await (Zotero.Items as any).getAsync(ids)) as Zotero.Item[];
      },
    });

    try {
      const annotations = await callBridgeCapability({
        token,
        capability: "library.export_annotations",
        input: { ref: item.id, format: "markdown" },
      });
      assert.strictEqual(annotations.status, 200);
      assert.strictEqual(
        annotations.json.result.data.delivery.mode,
        "bridge-download",
      );
      assert.match(annotations.json.result.data.delivery.file.fileId, /^file-/);
      assert.strictEqual(annotations.json.result.data.count, 1);
      assert.notProperty(annotations.json.result.data, "markdown");
      assert.notProperty(annotations.json.result.data, "annotations");
      assert.notProperty(
        annotations.json.result.data.delivery.file,
        "localPath",
      );
      const file = annotations.json.result.data.delivery.file;
      const downloaded = await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: `/bridge/v2/files/${file.fileId}`,
        headers: { authorization: `Bearer ${token}` },
      });
      const separator = downloaded.indexOf("\r\n\r\n");
      const body = downloaded.slice(separator + 4);
      const bytes = Buffer.from(body, "utf8");
      assert.include(body, "quoted text");
      assert.strictEqual(bytes.byteLength, file.size);
      assert.strictEqual(
        `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
        file.sha256,
      );
    } finally {
      resetZoteroLibrarySourcePageQueryAdapterForTests();
      await annotation.eraseTx();
      await attachment.eraseTx();
    }
  });

  it("observes a newly committed mutation after an unavailable read with the same operation header", async function () {
    const token = configureHostBridgeServerForTests({
      token: "canonical-observation-token",
    });
    const parent = await createParentItem("Canonical Observation Parent");
    setPref("hostBridgeDisableWriteApproval", true);
    const operationId = `canonical-observation-${Date.now()}`;
    const observe = () =>
      callBridgeCapability({
        token,
        capability: "mutation.get_operation",
        input: { operationId },
      });

    const before = await observe();
    assert.strictEqual(before.status, 200);
    assert.strictEqual(before.json.result.data.state, "unavailable");
    const created = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        operation: "notes.create",
        operationId,
        placement: { kind: "child", parentRef: portableItemRef(parent) },
        content: { format: "html", value: "<p>observation</p>" },
      },
    });
    assert.strictEqual(created.status, 200);
    assert.strictEqual(created.json.result.data.outcome, "committed");

    const after = await observe();
    assert.strictEqual(after.status, 200);
    assert.strictEqual(after.json.result.data.state, "settled");
    assert.strictEqual(
      after.json.result.data.result.receipt.receiptId,
      created.json.result.data.receipt.receiptId,
    );
  });

  it("preserves canonical mutation idempotency conflicts at the public boundary", async function () {
    const token = configureHostBridgeServerForTests({
      token: "canonical-idempotency-conflict-token",
    });
    const parent = await createParentItem("Canonical Conflict Parent");
    setPref("hostBridgeDisableWriteApproval", true);
    const operationId = `canonical-conflict-${Date.now()}`;
    const input = {
      operation: "notes.create",
      operationId,
      placement: { kind: "child", parentRef: portableItemRef(parent) },
      content: { format: "html", value: "<p>original</p>" },
    };

    const created = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input,
    });
    const conflict = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input: {
        ...input,
        content: { format: "html", value: "<p>changed</p>" },
      },
    });

    assert.strictEqual(created.status, 200);
    assert.strictEqual(conflict.status, 409);
    assert.strictEqual(conflict.json.error.code, "idempotency_conflict");
    assert.strictEqual(conflict.json.error.details.operationId, operationId);
  });

  it("previews canonical uploaded attachments without consuming their handles", async function () {
    const token = configureHostBridgeServerForTests({
      token: "upload-preview-token",
    });
    const item = await createParentItem("Bridge Upload Preview Parent");
    const uploaded = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/files/upload",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/bridge/v2/files/upload",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "text/plain",
            "X-Zotero-Bridge-Display-Name": "preview.txt",
          },
          bodyBytes: Buffer.from("preview artifact", "utf8"),
        }),
      }),
    );
    const fileId = uploaded.json.result.file.fileId;

    const preview = await callBridgeCapability({
      token,
      capability: "mutation.preview",
      input: {
        operation: "attachments.create",
        placement: { kind: "child", parentRef: portableItemRef(item) },
        source: {
          kind: "stored_file",
          fileId,
          targetFilename: "preview.txt",
        },
        metadata: { title: "Bridge upload preview", contentType: "text/plain" },
      },
    });

    assert.strictEqual(preview.status, 200);
    assert.deepInclude(preview.json.result.data, {
      operation: "attachments.create",
      outcome: "would_change",
    });
    assert.strictEqual(
      (await resolveHostBridgeUploadedFile(fileId)).descriptor.fileId,
      fileId,
    );
    assert.lengthOf(item.getAttachments(), 0);
  });

  it("imports upload names and bytes independently of consumed temporary sources", async function () {
    const token = configureHostBridgeServerForTests({
      token: "upload-name-token",
    });
    const item = await createParentItem("Bridge Upload Name Parent");
    configureHostBridgeGlobalApprovalHandlerForTests((request) => ({
      outcome: "approved",
      requestId: request.requestId,
      channel: "global",
    }));
    const uploaded = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/files/upload",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/bridge/v2/files/upload",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "text/plain",
            "X-Zotero-Bridge-Display-Name": "AiFed: adaptive.txt",
          },
          bodyBytes: Buffer.from("independent attachment", "utf8"),
        }),
      }),
    );
    const fileId = uploaded.json.result.file.fileId;
    const original = await resolveHostBridgeUploadedFile(fileId);
    const input = {
      operation: "attachments.create",
      operationId: `bridge-upload-default-${Date.now()}`,
      placement: { kind: "child", parentRef: portableItemRef(item) },
      source: { kind: "stored_file", fileId },
    };
    const response = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input,
    });
    assert.equal(response.status, 200);
    const attachment = response.json.result.data.result.attachment;
    assert.equal(attachment.title, "AiFed: adaptive.txt");
    assert.equal(attachment.filename, "AiFed_ adaptive.txt");
    assert.equal(attachment.linkMode, "stored_file");
    assert.equal(attachment.contentType, "text/plain");
    assert.isFalse(
      await fs.access(original.source.path).then(
        () => true,
        () => false,
      ),
    );
    const native = Zotero.Items.getByLibraryAndKey(
      attachment.ref.libraryId,
      attachment.ref.key,
    );
    assert.equal(
      await fs.readFile(await native.getFilePathAsync(), "utf8"),
      "independent attachment",
    );
    const replay = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input,
    });
    assert.equal(replay.json.result.data.outcome, "committed");
    assert.lengthOf(item.getAttachments(), 1);
  });

  it("executes canonical uploaded attachment mutations once and replays without reading the upload", async function () {
    const token = configureHostBridgeServerForTests({ token: "upload-token" });
    const item = await createParentItem("Bridge Upload Attach Parent");
    configureHostBridgeGlobalApprovalHandlerForTests((request) => ({
      outcome: "approved",
      requestId: request.requestId,
      channel: "global",
    }));

    const uploaded = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/files/upload",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/bridge/v2/files/upload",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "text/plain",
            "X-Zotero-Bridge-Display-Name": "writeback.txt",
          },
          bodyBytes: Buffer.from("writeback artifact", "utf8"),
        }),
      }),
    );
    const fileId = uploaded.json.result.file.fileId;

    const input = {
      operation: "attachments.create",
      operationId: `bridge-upload-attachment-replay-${Date.now()}`,
      placement: {
        kind: "child",
        parentRef: portableItemRef(item),
      },
      source: {
        kind: "stored_file",
        fileId,
        targetFilename: "writeback.txt",
      },
      metadata: {
        title: "Bridge upload",
        contentType: "text/plain",
      },
    };
    const attached = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input,
    });
    assert.strictEqual(attached.status, 200);
    assert.strictEqual(attached.json.result.data.outcome, "committed");
    assert.strictEqual(
      attached.json.result.data.result.attachment.title,
      "Bridge upload",
    );
    assert.notProperty(
      attached.json.result.data.result.attachment.file,
      "path",
    );
    assert.lengthOf(item.getAttachments(), 1);
    try {
      await resolveHostBridgeUploadedFile(fileId);
      assert.fail("expected the consumed upload handle to be unavailable");
    } catch (error) {
      assert.strictEqual((error as { code?: string }).code, "file_not_found");
    }

    const replay = await callBridgeCapability({
      token,
      capability: "mutation.execute",
      input,
    });
    assert.strictEqual(replay.status, 200);
    assert.strictEqual(replay.json.result.data.outcome, "committed");
    assert.deepEqual(
      replay.json.result.data.result.attachment.ref,
      attached.json.result.data.result.attachment.ref,
    );
    assert.notProperty(replay.json.result.data.result.attachment.file, "path");
    assert.lengthOf(item.getAttachments(), 1);
  });

  it("mirrors Host Bridge capability names through MCP tools", async function () {
    const item = await createParentItem("Bridge MCP Compatibility");
    const previousGetMainWindow = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      ZoteroPane: {
        getSelectedItems: () => [item],
        getSelectedLibraryIDs: () => [Zotero.Libraries.userLibraryID, 2],
        getCollectionTreeRows: () => [
          {
            type: "library",
            isLibrary: () => true,
            ref: {
              libraryID: Zotero.Libraries.userLibraryID,
              name: "My Library",
            },
          },
          {
            type: "group",
            isLibrary: () => true,
            ref: { libraryID: 2, name: "Team Library" },
          },
        ],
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
          name: "context.get_current_view",
          arguments: {},
        },
      });

      const structured = (response as any).result.structuredContent;
      assert.strictEqual(structured.capability, "context.get_current_view");
      assert.strictEqual(structured.approval, "none");
      assert.strictEqual(
        structured.data.currentItem.title,
        "Bridge MCP Compatibility",
      );
      assert.strictEqual(structured.data.currentItem.ref.key, item.key);
      assert.notProperty(structured.data, "selectedItems");
      assert.deepEqual(structured.data.libraryIds, [1, 2]);
      assert.notProperty(structured.data, "libraryId");
      assert.deepEqual(
        structured.data.selectedSources.map(
          (source: { libraryId: number }) => source.libraryId,
        ),
        [1, 2],
      );
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });

  it("exposes read-only workflow-product capabilities without MCP export or removal", async function () {
    const capabilities = listHostBridgeCapabilities();
    const capabilityNames = capabilities.map((entry) => entry.name);
    assert.includeMembers(capabilityNames, [
      "workflow_products.list",
      "workflow_products.get",
      "workflow_products.read_asset",
      "workflow_products.export",
      "workflow_products.remove",
    ]);
    const response: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "workflow-products",
      method: "tools/list",
    });
    const toolNames = response.result.tools.map(
      (tool: { name: string }) => tool.name,
    );
    assert.includeMembers(toolNames, [
      "workflow_products.list",
      "workflow_products.get",
      "workflow_products.read_asset",
    ]);
    assert.notInclude(toolNames, "workflow_products.export");
    assert.notInclude(toolNames, "workflow_products.remove");
    const readAsset = capabilities.find(
      (entry) => entry.name === "workflow_products.read_asset",
    ) as any;
    assert.containsAllKeys(readAsset.inputSchema.properties, [
      "productId",
      "assetId",
      "relativePath",
    ]);
    assert.deepEqual(readAsset.inputSchema.required, ["productId"]);
  });

  it("exposes each public mutation as an independent capability", function () {
    const names = listHostBridgeCapabilities().map((entry) => entry.name);
    const operations = [
      "item.create",
      "item.updateMetadata",
      "item.changeType",
      "item.remove",
      "item.updateTags",
      "item.addRelated",
      "item.removeRelated",
      "collection.create",
      "collection.update",
      "collection.updateMembership",
      "collection.remove",
      "notes.create",
      "notes.updateContent",
      "notes.remove",
      "notes.upsertPayload",
      "attachments.create",
      "attachments.updateMetadata",
      "attachments.replaceFile",
      "attachments.move",
      "attachments.remove",
      "statusTags.transition",
      "trash.setItemsState",
      "literature.ingest",
      "managed_note.write_custom",
      "managed_note.write_conversation",
      "literature_artifact.upsert_digest",
      "literature_artifact.upsert_references",
      "literature_artifact.upsert_citation_analysis",
      "literature_artifact.upsert_score",
    ];
    assert.includeMembers(names, operations);
    assert.notInclude(names, "mutation.preview");
    assert.notInclude(names, "mutation.execute");
  });

  it("reads and exports Product assets through logical relative paths", async function () {
    const previousRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    const runtimeRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-bridge-product-"),
    );
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = runtimeRoot;
    resetPluginStateStoreForTests();
    try {
      const api = createProductStorageApi({
        manifest: { id: "bridge-product", label: "Bridge Product" },
        resultContext: {
          async resolveArtifactBytes() {
            throw new Error("not used");
          },
        } as any,
        runResult: { requestId: "bridge-product-request" },
      });
      const receipt = await api.registerProduct({
        productKey: "portable",
        kind: "research_bundle",
        title: "Portable Product",
        failurePolicy: "atomic",
        assets: [
          {
            assetId: "manifest",
            productAssetPath: "nested/manifest.json",
            contentType: "application/json",
            source: { kind: "inline-text", text: '{"ok":true}' },
          },
        ],
      });
      const token = configureHostBridgeServerForTests({
        token: "workflow-product-token",
      });
      const metadata = await callBridgeCapability({
        token,
        capability: "workflow_products.get",
        input: { productId: receipt.productId },
      });
      assert.strictEqual(metadata.status, 200);
      assert.equal(
        metadata.json.result.data.product.assets[0].relativePath,
        "nested/manifest.json",
      );
      assert.notProperty(metadata.json.result.data.product, "storageRevision");
      assert.notProperty(
        metadata.json.result.data.product.assets[0],
        "localPath",
      );

      const read = await callBridgeCapability({
        token,
        capability: "workflow_products.read_asset",
        input: {
          productId: receipt.productId,
          relativePath: "nested/manifest.json",
        },
      });
      assert.strictEqual(read.status, 200);
      assert.equal(read.json.result.data.asset.assetId, "manifest");
      assert.isString(read.json.result.data.file.fileId);

      const outputDir = path.join(runtimeRoot, "export");
      const exported = await callBridgeCapability({
        token,
        capability: "workflow_products.export",
        input: { productId: receipt.productId, outputDir },
        connectionMode: "local",
      });
      assert.strictEqual(exported.status, 200);
      assert.equal(
        await fs.readFile(
          path.join(outputDir, "nested", "manifest.json"),
          "utf8",
        ),
        '{"ok":true}',
      );
    } finally {
      resetPluginStateStoreForTests();
      if (typeof previousRoot === "undefined") {
        delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      } else {
        process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRoot;
      }
      await fs.rm(runtimeRoot, { recursive: true, force: true });
    }
  });

  it("decodes Zotero MCP JSON-RPC bodies as UTF-8 bytes", async function () {
    const token = configureZoteroMcpServerForTests({
      token: "mcp-utf8-token",
    });
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: "请求🚀",
      method: "tools/list",
      params: {},
    });

    const parsed = parseRawHttpResponse(
      await handleZoteroMcpHttpRequestForTests({
        method: "POST",
        path: "/mcp",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/mcp",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          bodyBytes: Buffer.from(body, "utf8"),
        }),
      }),
    );

    assert.strictEqual(parsed.status, 200);
    assert.strictEqual(parsed.json.id, "请求🚀");
    assert.isArray(parsed.json.result.tools);
  });

  it("rejects malformed UTF-8 Zotero MCP JSON-RPC bodies", async function () {
    const token = configureZoteroMcpServerForTests({
      token: "mcp-invalid-utf8-token",
    });

    const parsed = parseRawHttpResponse(
      await handleZoteroMcpHttpRequestForTests({
        method: "POST",
        path: "/mcp",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/mcp",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          bodyBytes: new Uint8Array([0x7b, 0xff, 0x7d]),
        }),
      }),
    );

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error, "bad_request");
    assert.strictEqual(parsed.json.reason, "invalid_utf8_body");
  });
});
