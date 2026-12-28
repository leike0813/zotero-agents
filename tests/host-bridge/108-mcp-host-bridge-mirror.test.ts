import { assert } from "chai";
import { handleZoteroMcpJsonRpc } from "../../src/modules/hostBridge/mcp/zoteroMcpProtocol";
import {
  issueAcquisitionGrant,
  revokeAcquisitionGrant,
} from "../../src/modules/zoteroHost/zoteroHostAcquisitionAuthority";
import Ajv2020 from "ajv/dist/2020";
import {
  configureZoteroMcpServerForTests,
  ensureZoteroMcpServer,
  handleZoteroMcpHttpRequestForTests,
  handleZoteroMcpRequestForTests,
  resetZoteroMcpServerForTests,
} from "../../src/modules/hostBridge/mcp/zoteroMcpServer";
import { setPref } from "../../src/utils/prefs";
import { createFailClosedZoteroHostCapabilityBroker } from "../helpers/zoteroHostCapabilityBrokerHarness";
import { createSynthesisClientFromPort } from "../../src/modules/synthesisClient/clientPortAdapter";
import { SynthesisClientError } from "../../packages/synthesis-contracts/src/index";
import { executeHostBridgeCanonicalMutation } from "../../src/modules/hostBridge/server/hostBridgeMutationAdapter";
import type {
  BrokerTrustedMutationResources,
  ZoteroHostCanonicalMutationControl,
} from "../../src/modules/zoteroHostCapabilityBroker";

function parseRawHttpResponse(raw: string) {
  const splitIndex = raw.indexOf("\r\n\r\n");
  const head = splitIndex >= 0 ? raw.slice(0, splitIndex) : raw;
  const body = splitIndex >= 0 ? raw.slice(splitIndex + 4) : "";
  const status = Number(head.match(/^HTTP\/1\.1\s+(\d+)/)?.[1] || 0);
  return {
    status,
    body,
    json: body ? JSON.parse(body) : null,
  };
}

describe("MCP Host Bridge capability mirror", function () {
  it("discovers acquisition only for its live grant without enabling navigation", async function () {
    const grantId = issueAcquisitionGrant({
      kind: "acp-skill-run",
      ownerId: "mcp-acquire",
      isLive: () => true,
    });
    const acquisitionScope = {
      grantId,
      kind: "acp-skill-run",
      ownerId: "mcp-acquire",
    };
    const request = {
      jsonrpc: "2.0",
      id: "acquisition-tools",
      method: "tools/list",
      params: {},
    };
    try {
      const ordinary: any = await handleZoteroMcpJsonRpc(request, {
        mcpScope: "automated",
      });
      assert.notInclude(
        ordinary.result.tools.map((tool: any) => tool.name),
        "acquisition.open",
      );
      const authorized: any = await handleZoteroMcpJsonRpc(request, {
        mcpScope: "automated",
        acquisitionScope,
      });
      const names = authorized.result.tools.map((tool: any) => tool.name);
      assert.include(names, "acquisition.open");
      assert.notInclude(names, "navigation.open_item");
      const token = configureZoteroMcpServerForTests({
        token: "acquisition-http-test",
      });
      const throughHttp = parseRawHttpResponse(
        await handleZoteroMcpHttpRequestForTests({
          method: "POST",
          path: "/mcp",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "X-Zotero-Bridge-Scope": JSON.stringify({
              kind: "acp-skill-run",
              requestId: "mcp-acquire",
              acquisitionGrantId: grantId,
            }),
          },
          body: JSON.stringify(request),
        }),
      );
      assert.equal(throughHttp.status, 200);
      assert.include(
        throughHttp.json.result.tools.map((tool: any) => tool.name),
        "acquisition.open",
      );
      revokeAcquisitionGrant(grantId);
      const ended: any = await handleZoteroMcpJsonRpc(request, {
        mcpScope: "automated",
        acquisitionScope,
      });
      assert.notInclude(
        ended.result.tools.map((tool: any) => tool.name),
        "acquisition.open",
      );
    } finally {
      revokeAcquisitionGrant(grantId);
    }
  });

  beforeEach(function () {
    resetZoteroMcpServerForTests();
    setPref("mcpServer.enabled", true);
  });

  afterEach(function () {
    resetZoteroMcpServerForTests();
    setPref("mcpServer.enabled", true);
    setPref("hostBridgeDisableWriteApproval", false);
  });

  it("lists Host Bridge capability names instead of legacy MCP aliases", async function () {
    const response: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "tools",
      method: "tools/list",
      params: {},
    });

    const names = response.result.tools.map(
      (tool: { name: string }) => tool.name,
    );
    assert.include(names, "context.get_current_view");
    assert.include(names, "library.get_item_detail");
    assert.include(names, "diagnostic.get_status");
    assert.include(names, "topics.list");
    assert.include(names, "topics.search");
    assert.include(names, "topics.find_by_paper_ref");
    assert.include(names, "topics.get_planning_context");
    assert.include(names, "topics.get_report");
    assert.include(names, "library.search_items");
    assert.include(names, "library.list_items");
    assert.include(names, "citation_graph.get_layout");
    assert.include(names, "citation_graph.rank_external_references");
    assert.include(names, "mutation.get_operation");
    assert.notInclude(names, "synthesis.list_topics");
    assert.notInclude(names, "get_current_view");
    assert.notInclude(names, "get_item_detail");
  });

  it("mirrors the C2 lexical search schema while keeping list filters separate", async function () {
    const response: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "library-filter-tools",
      method: "tools/list",
      params: {},
    });
    const tools = response.result.tools;
    const list = tools.find((tool: any) => tool.name === "library.list_items");
    const readiness = tools.find(
      (tool: any) => tool.name === "library.readiness_audit",
    );
    const search = tools.find(
      (tool: any) => tool.name === "library.search_items",
    );

    assert.property(list.inputSchema.properties, "filter");
    const validate = new Ajv2020({ strict: false }).compile(
      tools.find((tool: any) => tool.name === "paper_artifacts.read")
        .inputSchema,
    );
    assert.isFalse(validate({}));
    assert.isTrue(validate({ paperRef: "P1" }));
    assert.isTrue(validate({ paper_refs: ["P1"] }));
    const rejected: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "missing-reference",
      method: "tools/call",
      params: { name: "paper_artifacts.read", arguments: {} },
    });
    assert.equal(rejected.error.code, -32602);
    assert.property(rejected.error.data, "suggestion");
    assert.notProperty(list.inputSchema.properties, "query");
    assert.property(readiness.inputSchema.properties, "filter");
    assert.notProperty(readiness.inputSchema.properties, "query");
    assert.strictEqual(search.inputSchema.unevaluatedProperties, false);
    assert.strictEqual(
      search.inputSchema.$defs.SearchRequestCore.properties.limit.maximum,
      100,
    );
    assert.strictEqual(
      search.inputSchema.$defs.SearchRequestCore.properties.maxResults.maximum,
      500,
    );
    assert.property(search.inputSchema.allOf[1].properties, "libraryIds");
    assert.property(search.inputSchema.allOf[1].properties, "itemRefs");
    assert.property(search.inputSchema.allOf[1].properties, "sourceKinds");
  });

  it("mirrors the topic search request schema and dispatches through the Bridge capability", async function () {
    const listed: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "topic-search-tool",
      method: "tools/list",
      params: {},
    });
    const tool = listed.result.tools.find(
      (entry: any) => entry.name === "topics.search",
    );
    assert.strictEqual(tool.inputSchema.unevaluatedProperties, false);
    assert.strictEqual(
      tool.inputSchema.$defs.SearchRequestCore.properties.limit.maximum,
      100,
    );
    assert.property(tool.inputSchema.allOf[1].properties, "sections");

    let receivedRequest: unknown;
    const client = createSynthesisClientFromPort({
      async searchTopics(request) {
        receivedRequest = request;
        return {
          results: [
            {
              topicId: "topic-1",
              matchedSections: ["summary"],
              matchReasons: ["query_terms"],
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
      },
    });

    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "topic-search",
        method: "tools/call",
        params: {
          name: "topics.search",
          arguments: { query: "graph", sections: ["summary"], limit: 5 },
        },
      },
      { resolveSynthesisClient: () => client },
    );

    assert.deepEqual(receivedRequest, {
      query: "graph",
      sections: ["summary"],
      limit: 5,
    });
    assert.strictEqual(
      response.result.structuredContent.capability,
      "topics.search",
    );
    assert.deepEqual(response.result.structuredContent.data.results, [
      {
        topicId: "topic-1",
        matchedSections: ["summary"],
        matchReasons: ["query_terms"],
      },
    ]);
    assert.include(response.result.content[0].text, "topic-1");
  });

  it("publishes independently executable search tool schemas", async function () {
    const listed: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "search-schemas",
      method: "tools/list",
      params: {},
    });
    for (const name of [
      "topics.search",
      "synthesis.search_evidence",
      "library.search_items",
    ]) {
      const tool = listed.result.tools.find(
        (entry: any) => entry.name === name,
      );
      const validate = new Ajv2020({ strict: false }).compile(tool.inputSchema);
      assert.isTrue(
        validate(
          name === "topics.search"
            ? { query: "graph", sections: ["comparison_matrix"] }
            : { query: "graph", sourceKinds: ["metadata"] },
        ),
        name,
      );
      assert.isFalse(
        validate(
          name === "topics.search"
            ? { query: "graph", sections: ["private_notes"] }
            : { query: "graph", sourceKinds: ["private"] },
        ),
        name,
      );
      assert.isFalse(validate({ query: "graph", arbitrary: true }), name);
    }
  });

  it("rejects a topic search request that violates the shared request contract", async function () {
    const response: any = await handleZoteroMcpRequestForTests({
      jsonrpc: "2.0",
      id: "topic-search-invalid",
      method: "tools/call",
      params: {
        name: "topics.search",
        arguments: { query: "graph", sections: ["not_a_topic_section"] },
      },
    });

    assert.strictEqual(response.error.code, -32602);
    assert.strictEqual(response.error.data.toolName, "topics.search");
    assert.strictEqual(response.error.data.details.phase, "capability_input");
    assert.isNotEmpty(response.error.data.details.violations);
  });

  it("reports a topic search cursor failure once without retrying the search", async function () {
    let calls = 0;
    const client = createSynthesisClientFromPort({
      async searchTopics() {
        calls += 1;
        throw new SynthesisClientError(
          "conflict",
          "Topic search cursor basis changed",
          { sidecarReason: "search_cursor_stale" },
        );
      },
    });

    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "topic-search-cursor",
        method: "tools/call",
        params: {
          name: "topics.search",
          arguments: { query: "graph", cursor: "opaque:cursor" },
        },
      },
      { resolveSynthesisClient: () => client },
    );

    assert.strictEqual(calls, 1);
    assert.isTrue(response.result.isError);
    assert.strictEqual(
      response.result.structuredContent.error_code,
      "conflict",
    );
    assert.strictEqual(
      response.result.structuredContent.details.sidecarReason,
      "search_cursor_stale",
    );
    assert.strictEqual(response.result.structuredContent.retryable, false);
  });

  it("passes only HTTP-classified transient search failures through MCP", async function () {
    const cases = [
      {
        tool: "topics.search",
        reason: "foreground_search_queue_full",
        retryable: true,
      },
      {
        tool: "synthesis.search_evidence",
        reason: "service_not_ready",
        retryable: true,
      },
      {
        tool: "topics.search",
        reason: "transport_unavailable",
        retryable: true,
      },
      {
        tool: "synthesis.search_evidence",
        reason: "sidecar_health_identity_mismatch",
        retryable: false,
      },
    ];
    let calls = 0;
    const client = createSynthesisClientFromPort({
      async searchTopics() {
        const failure = cases[calls++]!;
        throw new SynthesisClientError(
          "unavailable",
          "Synthesis search temporarily unavailable",
          { sidecarReason: failure.reason, retryable: true },
        );
      },
      async searchEvidence() {
        const failure = cases[calls++]!;
        throw new SynthesisClientError(
          "unavailable",
          "Synthesis search temporarily unavailable",
          { sidecarReason: failure.reason, retryable: true },
        );
      },
    });

    for (const [index, failure] of cases.entries()) {
      const response: any = await handleZoteroMcpRequestForTests(
        {
          jsonrpc: "2.0",
          id: `search-retryability-${index}`,
          method: "tools/call",
          params: {
            name: failure.tool,
            arguments: { query: "graph" },
          },
        },
        { resolveSynthesisClient: () => client },
      );

      assert.isTrue(response.result.isError);
      assert.strictEqual(
        response.result.structuredContent.reasonCode,
        failure.reason,
      );
      assert.strictEqual(
        response.result.structuredContent.retryable,
        failure.retryable,
      );
    }
    assert.strictEqual(calls, cases.length);
  });

  it("delivers the complete topic planning context through a registered file", async function () {
    const client = createSynthesisClientFromPort({
      async listWorkflowTopicOptions() {
        return { options: [], diagnostics: [] };
      },
      async getTopicPlanningContext() {
        return {
          schema_id: "synthesis.topic_planning_context",
          schema_version: "1.0.0",
          library: {
            total_papers: 2,
            papers: [{ paper_ref: "1:AAAA1111" }, { paper_ref: "1:BBBB2222" }],
          },
          topics: [{ topic_id: "topic-a" }],
          topic_graph: { nodes: [{ topic_id: "topic-a" }], edges: [] },
          diagnostics: { bounded_inline: true, truncated: false },
        };
      },
    });
    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "planning-context",
        method: "tools/call",
        params: {
          name: "topics.get_planning_context",
          arguments: { limit: 1 },
        },
      },
      { resolveSynthesisClient: () => client },
    );

    const data = response.result.structuredContent.data;
    assert.deepEqual(data.summary.paperRefs, ["1:AAAA1111"]);
    assert.isTrue(data.summary.previewTruncated);
    assert.strictEqual(data.delivery.mode, "bridge-download");
    assert.isString(data.delivery.bundle.fileId);
    assert.notProperty(data, "library");
  });

  it("dispatches MCP calls through Host Bridge capability handlers", async function () {
    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "status",
        method: "tools/call",
        params: {
          name: "diagnostic.get_status",
          arguments: {},
        },
      },
      {
        resolveHostBridgeStatus: () =>
          ({
            status: "running",
            protocol: "host-bridge.v2",
            endpoint: "http://127.0.0.1:26570/bridge/v2",
          }) as any,
      },
    );

    assert.strictEqual(
      response.result.structuredContent.capability,
      "diagnostic.get_status",
    );
    assert.strictEqual(response.result.structuredContent.approval, "none");
    assert.strictEqual(
      response.result.structuredContent.data.status,
      "running",
    );
  });

  it("executes globally auto-approved canonical writes without prompting while reads and previews stay prompt-free", async function () {
    setPref("hostBridgeDisableWriteApproval", true);
    let permissionCount = 0;
    let executeCount = 0;
    const canonicalMutationControl = {
      async prepare(args: { input: { operation: string } }) {
        return {
          state: "prepared",
          preview: {
            schema: "zotero-agents.mutation-preview.v1",
            operation: args.input.operation,
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest: "auto-approved-mcp-plan",
            plan: { effect: args.input.operation },
          },
          prepared: {},
        };
      },
      async execute() {
        executeCount += 1;
        return {
          outcome: "committed",
          receipt: {
            schema: "zotero-agents.mutation-receipt.v1",
            receiptId: "auto-approved-mcp-receipt",
            operationId: "auto-approved-mcp-operation",
            operation: "item.updateMetadata",
            outcome: "committed",
            committedAt: "2026-09-06T00:00:00.000Z",
            effectDigest: "auto-approved-mcp-digest",
            changes: [],
          },
          result: { item: {} },
        };
      },
    } as unknown as ZoteroHostCanonicalMutationControl;
    const requestToolPermission = () => {
      permissionCount += 1;
      return { outcome: "approved" as const };
    };
    const broker = createFailClosedZoteroHostCapabilityBroker({
      mutations: {
        async preview() {
          return {
            schema: "zotero-agents.mutation-preview.v1",
            operation: "item.updateMetadata",
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest: "auto-approved-mcp-preview",
            plan: { effect: "item.updateMetadata" },
          };
        },
      },
    });

    const read: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "auto-approved-read",
        method: "tools/call",
        params: { name: "diagnostic.get_status", arguments: {} },
      },
      {
        resolveHostBridgeStatus: () => ({ status: "running" }) as any,
        requestToolPermission,
      },
    );
    const preview: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "auto-approved-preview",
        method: "tools/call",
        params: {
          name: "item.updateMetadata",
          arguments: {
            operationId: "auto-approved-mcp-operation",
            itemRef: { libraryId: 1, key: "ITEM0001" },
            patch: { fields: { title: "Preview" } },
            dryRun: true,
          },
        },
      },
      {
        canonicalMutationControl,
        requestToolPermission,
        resolveZoteroHostCapabilityBroker: () => broker,
      },
    );
    const write: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "auto-approved-write",
        method: "tools/call",
        params: {
          name: "item.updateMetadata",
          arguments: {
            operationId: "auto-approved-mcp-operation",
            itemRef: { libraryId: 1, key: "ITEM0001" },
            patch: { fields: { title: "Automatic" } },
          },
        },
      },
      { canonicalMutationControl, requestToolPermission },
    );

    assert.isDefined(preview.result, JSON.stringify(preview));
    assert.isDefined(write.result, JSON.stringify(write));
    assert.strictEqual(read.result.structuredContent.approval, "none");
    assert.strictEqual(preview.result.structuredContent.approval, "none");
    assert.strictEqual(
      write.result.structuredContent.approval,
      "auto-approved",
    );
    assert.strictEqual(
      write.result.structuredContent.data.outcome,
      "committed",
    );
    assert.strictEqual(permissionCount, 0);
    assert.strictEqual(executeCount, 1);
  });

  it("observes canonical mutation evidence through the stable Bridge scope", async function () {
    const calls: Array<{
      request: { operationId: string };
      scope: { ownerId: string };
    }> = [];
    const broker = createFailClosedZoteroHostCapabilityBroker({
      mutations: {
        async getOperation(request, scope) {
          calls.push({ request, scope });
          return { state: "unavailable" };
        },
      },
    });

    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "mutation-observation",
        method: "tools/call",
        params: {
          name: "mutation.get_operation",
          arguments: { operationId: "canonical-mutation-operation" },
        },
      },
      { resolveZoteroHostCapabilityBroker: () => broker },
    );

    assert.deepEqual(calls, [
      {
        request: { operationId: "canonical-mutation-operation" },
        scope: { ownerId: "host-bridge" },
      },
    ]);
    assert.deepEqual(response.result.structuredContent.data, {
      state: "unavailable",
    });
  });

  it("projects observed canonical attachments through Bridge locality", async function () {
    const broker = createFailClosedZoteroHostCapabilityBroker({
      mutations: {
        async getOperation() {
          return {
            state: "settled",
            result: {
              outcome: "committed",
              receipt: {
                schema: "zotero-agents.mutation-receipt.v1",
                receiptId: "receipt-attachment-observation",
                operationId: "attachment-observation",
                operation: "attachments.create",
                outcome: "committed",
                committedAt: "2026-09-06T00:00:00.000Z",
                effectDigest: "digest",
                changes: [],
              },
              result: {
                attachment: {
                  ref: { libraryId: 1, key: "ATTACHMENT" },
                  parentRef: null,
                  revision: "1",
                  title: "Attachment",
                  filename: "paper.pdf",
                  contentType: "application/pdf",
                  charset: null,
                  url: null,
                  linkMode: "stored_file",
                  role: "ordinary",
                  createdAt: "2026-09-06T00:00:00.000Z",
                  file: {
                    state: "available",
                    path: `${process.cwd()}/package.json`,
                    sizeBytes: 1,
                    modifiedAt: null,
                  },
                },
              },
            },
          };
        },
      },
    });

    const response: any = await handleZoteroMcpRequestForTests(
      {
        jsonrpc: "2.0",
        id: "observed-attachment",
        method: "tools/call",
        params: {
          name: "mutation.get_operation",
          arguments: { operationId: "attachment-observation" },
        },
      },
      { resolveZoteroHostCapabilityBroker: () => broker },
    );

    const attachment =
      response.result.structuredContent.data.result.result.attachment;
    assert.notProperty(attachment.file, "path");
    assert.oneOf(attachment.access.mode, ["bridge-download", "unavailable"]);
  });

  it("reapproves a changed canonical mutation plan before execution", async function () {
    const executions: Array<Record<string, unknown>> = [];
    let approvalCount = 0;
    let prepareCount = 0;
    const request = {
      operation: "item.updateMetadata",
      operationId: "changed-plan-operation",
      itemRef: { libraryId: 1, key: "ITEM0001" },
      patch: { title: "Changed" },
    } as const;
    const mutationControl = {
      async prepare(args: {
        input: typeof request;
        scope: { ownerId: string };
      }) {
        assert.deepEqual(args.scope, { ownerId: "host-bridge" });
        prepareCount += 1;
        return {
          state: "prepared",
          preview: {
            schema: "zotero-agents.mutation-preview.v1",
            operation: "item.updateMetadata",
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest:
              prepareCount === 1 ? "first-plan" : "changed-plan",
            plan: { effect: "item.updateMetadata" },
          },
          prepared: {},
        };
      },
      async execute(args: {
        input: typeof request;
        scope: { ownerId: string };
      }) {
        assert.deepEqual(args.scope, { ownerId: "host-bridge" });
        executions.push(args.input);
        return {
          outcome: "committed",
          receipt: {
            schema: "zotero-agents.mutation-receipt.v1",
            receiptId: "changed-plan-receipt",
            operationId: "changed-plan-operation",
            operation: "item.updateMetadata",
            outcome: "committed",
            committedAt: "2026-09-06T00:00:00.000Z",
            effectDigest: "changed-plan-digest",
            changes: [],
          },
          result: {},
        };
      },
    } as unknown as ZoteroHostCanonicalMutationControl;

    const result = await executeHostBridgeCanonicalMutation({
      broker: createFailClosedZoteroHostCapabilityBroker(),
      request,
      mutationControl,
      approve: () => {
        approvalCount += 1;
      },
    });

    assert.strictEqual(approvalCount, 2);
    assert.strictEqual(prepareCount, 3);
    assert.deepEqual(executions, [
      {
        operation: "item.updateMetadata",
        operationId: "changed-plan-operation",
        itemRef: { libraryId: 1, key: "ITEM0001" },
        patch: { title: "Changed" },
      },
    ]);
    assert.strictEqual(result.outcome, "committed");
  });

  it("reuses and verifies staged files across approval revalidation", async function () {
    let deferredPrepareCount = 0;
    let verifyCount = 0;
    let disposeCount = 0;
    let prepareCount = 0;
    const request = {
      operation: "attachments.create",
      operationId: "prepared-file-operation",
      placement: { kind: "top_level", libraryId: 1 },
      source: { kind: "stored_file" },
    } as const;
    const mutationControl = {
      async prepare(args: { resources?: BrokerTrustedMutationResources }) {
        prepareCount += 1;
        await args.resources?.deferredStoredAttachment?.prepare();
        return {
          state: "prepared",
          preview: {
            schema: "zotero-agents.mutation-preview.v1",
            operation: "attachments.create",
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest: "prepared-file-plan",
            plan: { effect: "attachments.create" },
          },
          prepared: {},
        };
      },
      async execute() {
        return {
          outcome: "unchanged",
          receipt: {
            schema: "zotero-agents.mutation-receipt.v1",
            receiptId: "prepared-file-receipt",
            operationId: "prepared-file-operation",
            operation: "attachments.create",
            outcome: "unchanged",
            committedAt: "2026-09-06T00:00:00.000Z",
            effectDigest: "prepared-file-digest",
            changes: [],
          },
          result: {},
        };
      },
    } as unknown as ZoteroHostCanonicalMutationControl;
    const prepared = { snapshot: {} } as unknown as never;
    const resources = {
      deferredStoredAttachment: {
        async prepare() {
          deferredPrepareCount += 1;
          return prepared;
        },
      },
      preparedFiles: {
        async prepareStoredAttachment() {
          throw new Error("unexpected independent staging");
        },
        async resolveStoredAttachment(candidate: unknown) {
          assert.strictEqual(candidate, prepared);
          verifyCount += 1;
          return {} as never;
        },
        async dispose() {
          disposeCount += 1;
        },
      },
    } as unknown as BrokerTrustedMutationResources;

    await executeHostBridgeCanonicalMutation({
      broker: createFailClosedZoteroHostCapabilityBroker(),
      request,
      resources,
      mutationControl,
      approve: () => undefined,
    });

    assert.strictEqual(prepareCount, 2);
    assert.strictEqual(deferredPrepareCount, 1);
    assert.strictEqual(verifyCount, 1);
    assert.strictEqual(disposeCount, 0);
  });

  it("executes a canonical mutation once when no approval continuation is needed", async function () {
    let prepareCount = 0;
    let executeCount = 0;
    const request = {
      operation: "item.updateMetadata",
      operationId: "automatic-mutation-operation",
      itemRef: { libraryId: 1, key: "ITEM0001" },
      patch: { title: "Automatic" },
    } as const;
    const mutationControl = {
      async prepare() {
        prepareCount += 1;
        return {
          state: "prepared",
          preview: {
            schema: "zotero-agents.mutation-preview.v1",
            operation: "item.updateMetadata",
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest: "automatic-plan",
            plan: { effect: "item.updateMetadata" },
          },
          prepared: {},
        };
      },
      async execute() {
        executeCount += 1;
        return {
          outcome: "unchanged",
          receipt: {
            schema: "zotero-agents.mutation-receipt.v1",
            receiptId: "automatic-mutation-receipt",
            operationId: "automatic-mutation-operation",
            operation: "item.updateMetadata",
            outcome: "unchanged",
            committedAt: "2026-09-06T00:00:00.000Z",
            effectDigest: "automatic-mutation-digest",
            changes: [],
          },
          result: {},
        };
      },
    } as unknown as ZoteroHostCanonicalMutationControl;

    await executeHostBridgeCanonicalMutation({
      broker: createFailClosedZoteroHostCapabilityBroker(),
      request,
      mutationControl,
    });

    assert.strictEqual(prepareCount, 1);
    assert.strictEqual(executeCount, 1);
  });

  it("transfers prepared-file cleanup to canonical execution", async function () {
    let disposeCount = 0;
    let releaseExecution!: () => void;
    let executionStarted!: () => void;
    const execution = new Promise<void>((resolve) => {
      releaseExecution = resolve;
    });
    const started = new Promise<void>((resolve) => {
      executionStarted = resolve;
    });
    const request = {
      operation: "item.updateMetadata",
      operationId: "deferred-cleanup-operation",
      itemRef: { libraryId: 1, key: "ITEM0001" },
      patch: { title: "Deferred cleanup" },
    } as const;
    const mutationControl = {
      async prepare() {
        return {
          state: "prepared",
          preview: {
            schema: "zotero-agents.mutation-preview.v1",
            operation: "item.updateMetadata",
            outcome: "would_change",
            observedAt: "2026-09-06T00:00:00.000Z",
            domainPlanDigest: "deferred-cleanup-plan",
            plan: { effect: "item.updateMetadata" },
          },
          prepared: {},
        };
      },
      async execute() {
        executionStarted();
        await execution;
        return {
          outcome: "unchanged",
          receipt: {
            schema: "zotero-agents.mutation-receipt.v1",
            receiptId: "deferred-cleanup-receipt",
            operationId: "deferred-cleanup-operation",
            operation: "item.updateMetadata",
            outcome: "unchanged",
            committedAt: "2026-09-06T00:00:00.000Z",
            effectDigest: "deferred-cleanup-digest",
            changes: [],
          },
          result: {},
        };
      },
    } as unknown as ZoteroHostCanonicalMutationControl;
    const resources = {
      preparedFiles: {
        async prepareStoredAttachment() {
          throw new Error("unexpected staging");
        },
        async resolveStoredAttachment() {
          throw new Error("unexpected verification");
        },
        async dispose() {
          disposeCount += 1;
        },
      },
    } as unknown as BrokerTrustedMutationResources;

    const running = executeHostBridgeCanonicalMutation({
      broker: createFailClosedZoteroHostCapabilityBroker(),
      request,
      resources,
      mutationControl,
    });
    await started;
    assert.strictEqual(disposeCount, 0);

    releaseExecution();
    await running;
    assert.strictEqual(disposeCount, 0);
  });

  it("surfaces a typed cleanup error before canonical execution begins", async function () {
    const request = {
      operation: "item.updateMetadata",
      operationId: "cleanup-failure-operation",
      itemRef: { libraryId: 1, key: "ITEM0001" },
      patch: { title: "Cleanup failure" },
    } as const;
    const mutationControl = {
      async prepare() {
        return {
          state: "settled",
          result: {
            outcome: "unchanged",
            receipt: {
              schema: "zotero-agents.mutation-receipt.v1",
              receiptId: "cleanup-failure-receipt",
              operationId: "cleanup-failure-operation",
              operation: "item.updateMetadata",
              outcome: "unchanged",
              committedAt: "2026-09-06T00:00:00.000Z",
              effectDigest: "cleanup-failure-digest",
              changes: [],
            },
            result: {},
          },
        };
      },
      async execute() {
        throw new Error("unexpected execute");
      },
    } as unknown as ZoteroHostCanonicalMutationControl;
    const resources = {
      preparedFiles: {
        async prepareStoredAttachment() {
          throw new Error("unexpected staging");
        },
        async resolveStoredAttachment() {
          throw new Error("unexpected verification");
        },
        async dispose() {
          throw new Error("cleanup failed");
        },
      },
    } as unknown as BrokerTrustedMutationResources;

    let actual: unknown;
    try {
      await executeHostBridgeCanonicalMutation({
        broker: createFailClosedZoteroHostCapabilityBroker(),
        request,
        resources,
        mutationControl,
      });
    } catch (error) {
      actual = error;
    }
    assert.deepInclude(actual, {
      code: "execution_failed",
      details: { phase: "cleanup", recovery: "retry_same_operation" },
    });
  });

  it("preserves the primary error when prepared-file cleanup also fails", async function () {
    const primary = new Error("primary failure");
    const mutationControl = {
      async prepare() {
        throw primary;
      },
      async execute() {
        throw new Error("unexpected execute");
      },
    } as unknown as ZoteroHostCanonicalMutationControl;
    const resources = {
      preparedFiles: {
        async prepareStoredAttachment() {
          throw new Error("unexpected staging");
        },
        async resolveStoredAttachment() {
          throw new Error("unexpected verification");
        },
        async dispose() {
          throw new Error("cleanup failed");
        },
      },
    } as unknown as BrokerTrustedMutationResources;

    let actual: unknown;
    try {
      await executeHostBridgeCanonicalMutation({
        broker: createFailClosedZoteroHostCapabilityBroker(),
        request: {
          operation: "item.updateMetadata",
          operationId: "primary-error-operation",
          itemRef: { libraryId: 1, key: "ITEM0001" },
          patch: { title: "Primary error" },
        },
        resources,
        mutationControl,
      });
    } catch (error) {
      actual = error;
    }
    assert.strictEqual(actual, primary);
  });

  it("uses the Host Bridge bearer token for MCP HTTP requests", async function () {
    const token = configureZoteroMcpServerForTests({
      token: "shared-host-bridge-token",
    });
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: "tools",
      method: "tools/list",
      params: {},
    });

    const accepted = parseRawHttpResponse(
      await handleZoteroMcpHttpRequestForTests({
        method: "POST",
        path: "/mcp",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body,
      }),
    );
    const rejected = parseRawHttpResponse(
      await handleZoteroMcpHttpRequestForTests({
        method: "POST",
        path: "/mcp",
        headers: {
          Authorization: "Bearer wrong-token",
          "Content-Type": "application/json",
        },
        body,
      }),
    );

    assert.strictEqual(accepted.status, 200);
    assert.isArray(accepted.json.result.tools);
    assert.strictEqual(rejected.status, 401);
  });

  it("does not start MCP when the preference is disabled", async function () {
    setPref("mcpServer.enabled", false);

    let error: Error | null = null;
    try {
      await ensureZoteroMcpServer();
    } catch (caught) {
      error = caught as Error;
    }

    assert.match(error?.message || "", /disabled by preference/);
  });
});
