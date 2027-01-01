import { assert } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  configureHostBridgeServerForTests,
  ensureHostBridgeServer,
  getHostBridgeServerStatus,
  handleHostBridgeHttpRequestForTests,
  hostBridgeServerInternalsForTests,
  redactHostBridgeToken,
  resetHostBridgeServerForTests,
  restartHostBridgeServer,
  readHostBridgeMasterTokenForCopy,
  rotateHostBridgeMasterToken,
  rotateHostBridgeToken,
  shutdownHostBridgeServer,
  startHostBridgeSupervisor,
} from "../../src/modules/hostBridge/server/hostBridgeServer";
import {
  buildSkillRunnerHostBridgeScopeEnv,
  buildSkillRunnerHostBridgeRuntimeEnv,
  classifySkillRunnerBackendLocality,
} from "../../src/modules/hostBridge/cli/hostBridgeSkillRunnerEnv";
import { detectHostBridgeAdvertisedHostForBackend } from "../../src/modules/hostBridge/server/hostBridgeAdvertisedHostDetection";
import { HOST_BRIDGE_PROTOCOL_VERSION } from "../../src/modules/hostBridge/server/hostBridgeProtocol";
import {
  ensureZoteroMcpServer,
  resetZoteroMcpServerForTests,
} from "../../src/modules/hostBridge/mcp/zoteroMcpServer";
import { getPref, setPref } from "../../src/utils/prefs";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import {
  enableAcpRuntimePerformanceProfiler,
  resetAcpRuntimePerformanceProfilerForTests,
  snapshotAcpRuntimeProfiles,
  startAcpRuntimeProfile,
} from "../../src/modules/acp/diagnostics/acpRuntimePerformanceProfiler";
import { createCancellationController } from "../../src/utils/wait";
import { createSynthesisClientFromPort } from "../../src/modules/synthesisClient/clientPortAdapter";
import {
  SynthesisClientError,
  type SynthesisJsonObject,
} from "../../packages/synthesis-contracts/src/index";
import { loadHostBridgeCommandContracts } from "../../scripts/host-bridge/host-bridge-command-contracts";
import Ajv from "ajv";
import { reserveHostBridgeOperation } from "../../src/modules/hostBridge/server/hostBridgeOperationStore";
import {
  isHostBridgeAuthorizationValid,
  isHostBridgeRequestAuthorizationValid,
  issueHostBridgeTaskCredential,
  issueHostBridgeExternalCredential,
  isHostBridgeExternalCredentialValid,
  revokeHostBridgeExternalCredential,
  revokeHostBridgeTaskCredential,
} from "../../src/modules/hostBridge/server/hostBridgeAuth";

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

function withTemporaryLocalAppData<T>(run: (root: string) => Promise<T>) {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "zs-host-bridge-profile-"),
  );
  const previousLocalAppData = process.env.LOCALAPPDATA;
  const previousXdgDataHome = process.env.XDG_DATA_HOME;
  process.env.LOCALAPPDATA = root;
  process.env.XDG_DATA_HOME = root;
  return run(root).finally(() => {
    if (typeof previousLocalAppData === "string") {
      process.env.LOCALAPPDATA = previousLocalAppData;
    } else {
      delete process.env.LOCALAPPDATA;
    }
    if (typeof previousXdgDataHome === "string") {
      process.env.XDG_DATA_HOME = previousXdgDataHome;
    } else {
      delete process.env.XDG_DATA_HOME;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
}

function readTemporaryWellKnownProfile(root: string) {
  return JSON.parse(
    fs.readFileSync(
      path.join(root, "zotero-agents", "bridge-profile.json"),
      "utf8",
    ),
  );
}

describe("host bridge server phase 1", function () {
  it("revokes external connections independently and keeps them outside management authority", async function () {
    const a = await issueHostBridgeExternalCredential("Hermes");
    const b = await issueHostBridgeExternalCredential("OpenCode");
    try {
      assert.isFalse(
        await isHostBridgeAuthorizationValid({
          authorization: "Bearer " + a.token,
        }),
      );
      assert.isTrue(await isHostBridgeExternalCredentialValid(a.token));
      revokeHostBridgeExternalCredential(a.id);
      assert.isFalse(await isHostBridgeExternalCredentialValid(a.token));
      assert.isTrue(await isHostBridgeExternalCredentialValid(b.token));
    } finally {
      revokeHostBridgeExternalCredential(a.id);
      revokeHostBridgeExternalCredential(b.id);
    }
  });
  it("limits Pi gate calls to local task reads and revokes them on exit", async function () {
    const { issuePiGateAccess } =
      await import("../../src/modules/hostBridge/server/piGateAccess");
    configureHostBridgeServerForTests({
      token: "master",
      endpoint: "http://127.0.0.1:26570/bridge/v2",
    });
    const gate = await issuePiGateAccess("collection-collector", "pi-one");
    const env = gate.environment;
    const call = async (
      capability: string,
      path = "/bridge/v2/call",
      peerHost = "127.0.0.1",
      scope = env.ZOTERO_BRIDGE_SCOPE,
    ) =>
      parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: path.includes("/files/") ? "GET" : "POST",
          path,
          peerHost,
          headers: {
            authorization: "Bearer " + env.ZOTERO_BRIDGE_TOKEN,
            "x-zotero-bridge-scope": scope,
          },
          body: JSON.stringify({ capability, input: {} }),
        }),
      ).status;
    try {
      assert.notEqual(env.ZOTERO_BRIDGE_TOKEN, "master");
      assert.notInclude([401, 403], await call("library.get_item_detail"));
      for (const name of [
        "literature.ingest",
        "paper_artifacts.export_filtered",
        "workflow.submit",
      ])
        assert.equal(await call(name), 403);
      assert.equal(await call("topics.list", "/bridge/v2/files/other"), 403);
      assert.equal(
        await call("topics.list", "/bridge/v2/call", "192.0.2.1"),
        403,
      );
      assert.equal(
        await call("topics.list", "/bridge/v2/call", "127.0.0.1", "{}"),
        401,
      );
      assert.include([401, 403], await call("topics.list", "/mcp"));
    } finally {
      gate.revoke();
    }
    assert.equal(await call("topics.list"), 401);
  });

  it("limits deep reading REST calls to the approved action", async function () {
    const { issuePiGateAccess, allowsPiGateRequest, piGateAccess } =
      await import("../../src/modules/hostBridge/server/piGateAccess");
    configureHostBridgeServerForTests({
      endpoint: "http://127.0.0.1:26570/bridge/v2",
    });
    for (const action of [
      "host-gate bootstrap",
      "host-gate submit-context-request",
    ]) {
      const grant = await issuePiGateAccess(
        "literature-deep-reading",
        "pi-reading",
        action,
      );
      try {
        const headers = {
          authorization: "Bearer " + grant.environment.ZOTERO_BRIDGE_TOKEN,
          "x-zotero-bridge-scope": grant.environment.ZOTERO_BRIDGE_SCOPE,
        };
        const allows = (capability: string) =>
          allowsPiGateRequest(piGateAccess(headers)!.calls, {
            headers,
            method: "POST",
            path: "/bridge/v2/call",
            body: JSON.stringify({ capability }),
          });
        assert.isTrue(allows("reference_index.get"));
        assert.equal(
          allows("concepts.query"),
          action === "host-gate submit-context-request",
        );
        assert.equal(
          allows("topics.find_by_paper_ref"),
          action === "host-gate bootstrap",
        );
        assert.isFalse(allows("library.sync_snapshot"));
      } finally {
        grant.revoke();
      }
    }
  });

  it("recovers only the Pi task's own export files and operations across gate invocations", async function () {
    const { issuePiGateAccess } =
      await import("../../src/modules/hostBridge/server/piGateAccess");
    const { registerHostBridgeExportFile } =
      await import("../../src/modules/runtimeFileRegistry");
    const bundle = await registerHostBridgeExportFile({
      localPath: path.resolve(
        "tests/fixtures/workflow-happy-path/contract.json",
      ),
    });
    let exportCount = 0;
    configureHostBridgeServerForTests({
      endpoint: "http://127.0.0.1:26570/bridge/v2",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async exportFilteredPaperArtifacts(_input, delivery) {
            assert.equal(delivery?.mode, "remote");
            exportCount++;
            return {
              paper_refs: ["1:ABCDEFGH"],
              manifest_file: "runtime/payloads/paper-artifacts-manifest.json",
              diagnostics: [],
              artifact_statuses: [],
              delivery: {
                mode: "bridge-download",
                bundle: {
                  ...bundle,
                  sourceKind: "bridge-export",
                  contentType: "application/zip",
                  size: bundle.size!,
                  sha256: bundle.sha256!,
                  owner: { capability: "paper_artifacts.export_filtered" },
                },
                downloadCommand: "download",
                unpackHint: "unpack",
              },
            };
          },
        }),
    });
    for (const id of ["pi-export", "other", "pi-export"]) {
      const gate = await issuePiGateAccess("export-research-bundle", id);
      try {
        const headers = {
          authorization: "Bearer " + gate.environment.ZOTERO_BRIDGE_TOKEN,
          "x-zotero-bridge-scope": gate.environment.ZOTERO_BRIDGE_SCOPE,
          "x-zotero-bridge-connection-mode": "remote",
          "x-zotero-bridge-operation-id": "pi-export-receipt",
        };
        if (!exportCount) {
          const call = parseRawHttpResponse(
            await handleHostBridgeHttpRequestForTests({
              method: "POST",
              path: "/bridge/v2/call",
              headers,
              body: JSON.stringify({
                capability: "paper_artifacts.export_filtered",
                input: { paper_refs: ["1:ABCDEFGH"] },
              }),
            }),
          );
          assert.equal(call.status, 200, call.body);
          assert.equal(exportCount, 1);
        }
        for (const resource of [
          "files/" + bundle.fileId,
          "operations/pi-export-receipt",
        ]) {
          const raw = await handleHostBridgeHttpRequestForTests({
            method: "GET",
            path: "/bridge/v2/" + resource,
            headers,
          });
          assert.equal(
            Number(raw.split(" ")[1]),
            id === "pi-export" ? 200 : 403,
          );
        }
      } finally {
        gate.revoke();
      }
    }
  });

  it("binds a task credential to its scope across REST and MCP", async function () {
    const scope = {
      kind: "acp-skill-run",
      requestId: "task-auth-1",
      runId: "task-auth-1",
    };
    const taskToken = await issueHostBridgeTaskCredential(
      scope,
      "http://127.0.0.1:26570/bridge/v2",
      "master",
    );
    const headers = {
      authorization: `Bearer ${taskToken}`,
      "x-zotero-bridge-scope": JSON.stringify(scope),
    };
    try {
      assert.isFalse(await isHostBridgeAuthorizationValid(headers, "master"));
      assert.isTrue(
        await isHostBridgeRequestAuthorizationValid(headers, "master"),
      );
      assert.isFalse(
        await isHostBridgeRequestAuthorizationValid(headers, "rotated"),
      );
      assert.isFalse(
        await isHostBridgeRequestAuthorizationValid(
          {
            ...headers,
            "x-zotero-bridge-scope": JSON.stringify({
              ...scope,
              requestId: "forged",
            }),
          },
          "master",
        ),
      );
      assert.isFalse(
        await isHostBridgeRequestAuthorizationValid(
          { authorization: headers.authorization },
          "master",
        ),
      );
      setPref("hostBridgeToken", "master");
      configureHostBridgeServerForTests({ token: "master" });
      const mcp = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/mcp",
          headers,
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        }),
      );
      assert.equal(mcp.status, 200);
      assert.sameMembers(
        mcp.json.result.tools.map((tool: { name: string }) => tool.name),
        [
          "workflow_execution_acquire",
          "workflow_execution_submit_result",
          "workflow_execution_get_submission",
          "workflow_execution_report_failure",
        ],
      );
      const management = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: "/bridge/v2/manifest",
          headers,
        }),
      );
      assert.equal(management.status, 403);
      const forgedScope = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: {
            ...headers,
            "x-zotero-bridge-scope": JSON.stringify({
              ...scope,
              requestId: "forged",
            }),
          },
          body: "{}",
        }),
      );
      assert.oneOf(forgedScope.status, [401, 403]);
      reserveHostBridgeOperation({
        operationId: "task-unbound-receipt",
        requestDigest: "unbound-request",
        method: "POST",
        path: "/bridge/v2/call",
      });
      const unboundReceipt = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: "/bridge/v2/operations/task-unbound-receipt",
          headers,
        }),
      );
      assert.equal(unboundReceipt.status, 403);
    } finally {
      await revokeHostBridgeTaskCredential(taskToken);
    }
    assert.isFalse(
      await isHostBridgeRequestAuthorizationValid(headers, "master"),
    );
  });

  it("returns operation receipts accepted by the CLI result contract", async function () {
    const token = configureHostBridgeServerForTests({ token: "receipt-token" });
    reserveHostBridgeOperation({
      operationId: "receipt-contract",
      requestDigest: "synthetic-request",
      method: "POST",
      path: "/bridge/v2/call",
    });
    const result = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/operations/receipt-contract",
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    assert.equal(result.status, 200);
    const schema =
      loadHostBridgeCommandContracts().commands["operation get"].resultSchema;
    const validate = new Ajv({ strict: false }).compile(schema);
    assert.isTrue(
      validate(result.json.result),
      JSON.stringify(validate.errors),
    );
  });

  afterEach(function () {
    resetAcpRuntimePerformanceProfilerForTests();
    setDebugModeOverrideForTests();
    resetHostBridgeServerForTests();
    resetZoteroMcpServerForTests();
    setPref("hostBridgeLanEnabled", false);
    setPref("hostBridgePinPortEnabled", false);
    setPref("hostBridgePinnedPort", 26570);
    setPref("hostBridgeAdvertisedHost", "");
    setPref("hostBridgeMasterTokenEncryptedJson", "");
    setPref("hostBridgeMasterTokenMasked", "");
    setPref("hostBridgeMasterTokenUpdatedAt", "");
    setPref("hostBridgeMasterTokenKeyMaterial", "");
    setPref("hostBridgeDisableWriteApproval", false);
  });

  it("attributes scoped Host Bridge requests to the ACP runtime profile", async function () {
    setDebugModeOverrideForTests(true);
    enableAcpRuntimePerformanceProfiler();
    startAcpRuntimeProfile({
      requestId: "profiled-host-request",
      displayMode: "silent",
      transport: "stdio",
      zoteroMajor: 9,
    });
    configureHostBridgeServerForTests({ token: "phase-one-secret-token" });

    await handleHostBridgeHttpRequestForTests({
      method: "GET",
      path: "/bridge/v2/health",
      headers: {
        "X-Zotero-Bridge-Scope": JSON.stringify({
          kind: "acp-skill-run",
          requestId: "profiled-host-request",
        }),
      },
    });

    const metrics = snapshotAcpRuntimeProfiles()?.active[0].metrics;
    assert.isAbove(
      metrics?.find((entry) => entry.name === "host_response_bytes")?.counter
        ?.total || 0,
      0,
    );
    assert.equal(
      metrics?.find((entry) => entry.name === "host_request_duration")?.duration
        ?.count,
      1,
    );
    assert.deepEqual(
      metrics?.find((entry) => entry.name === "host_request_inflight")?.gauge,
      { current: 0, max: 1 },
    );
  });

  it("passes REST request cancellation into canonical capability reads", async function () {
    const token = configureHostBridgeServerForTests({
      token: "canceled-read-token",
    });
    const controller = createCancellationController();
    controller.abort();

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          capability: "library.list_items",
          input: { limit: 1 },
        }),
        signal: controller.signal,
      }),
    );

    assert.strictEqual(parsed.status, 500);
    assert.strictEqual(parsed.json.error.code, "capability_failed");
    assert.strictEqual(
      parsed.json.error.details.capability,
      "library.list_items",
    );
  });

  it("keeps topic search cursor failures typed on the real capability route", async function () {
    const token = configureHostBridgeServerForTests({
      token: "topic-search-cursor-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async searchTopics() {
            throw new SynthesisClientError(
              "conflict",
              "Topic search cursor basis changed",
              { sidecarReason: "search_cursor_stale" },
            );
          },
        }),
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          capability: "topics.search",
          input: { query: "graph", cursor: "opaque:cursor" },
        }),
      }),
    );

    assert.strictEqual(parsed.status, 409);
    assert.strictEqual(
      parsed.json.error.code,
      "synthesis_search_cursor_rejected",
    );
    assert.notEqual(
      parsed.json.error.code,
      "synthesis_maintenance_idempotency_conflict",
    );
    assert.strictEqual(parsed.json.error.category, "validation");
    assert.strictEqual(parsed.json.error.retryable, false);
    assert.strictEqual(parsed.json.error.stateChange, "unchanged");
    assert.strictEqual(parsed.json.error.details.capability, "topics.search");
    assert.strictEqual(
      parsed.json.error.details.reasonCode,
      "search_cursor_stale",
    );
  });

  it("surfaces retryable only for transient Synthesis transport failures", async function () {
    const outcomes = [
      {
        details: { sidecarReason: "transport_unavailable", retryable: true },
        retryable: true,
      },
      {
        details: {
          sidecarReason: "foreground_search_queue_full",
          retryable: true,
        },
        retryable: true,
      },
      {
        details: { reason: "service_not_ready", retryable: true },
        retryable: true,
      },
      {
        details: { sidecarReason: "sidecar_busy", retryable: true },
        retryable: false,
      },
    ];
    let failureIndex = 0;
    const token = configureHostBridgeServerForTests({
      token: "topic-search-transient-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async searchTopics() {
            const failure = outcomes[failureIndex++]!;
            throw new SynthesisClientError(
              "unavailable",
              "Synthesis transport is temporarily unavailable",
              failure.details,
            );
          },
        }),
    });

    const call = async () =>
      parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({
            capability: "topics.search",
            input: { query: "graph" },
          }),
        }),
      );
    for (const failure of outcomes) {
      const parsed = await call();
      assert.strictEqual(parsed.status, 503);
      assert.strictEqual(parsed.json.error.code, "capability_failed");
      assert.strictEqual(parsed.json.error.retryable, failure.retryable);
    }
  });

  for (const failure of [
    {
      code: "invalid_request",
      reason: "search_cursor_expired",
      status: 400,
      bridgeCode: "synthesis_search_cursor_rejected",
    },
    {
      code: "unavailable",
      reason: "topic_store_unavailable",
      status: 503,
      bridgeCode: "capability_failed",
    },
    {
      code: "internal",
      reason: "topic_search_failed",
      status: 500,
      bridgeCode: "capability_failed",
    },
    {
      code: "timeout",
      reason: "deadline_exceeded",
      status: 504,
      bridgeCode: "capability_failed",
    },
  ] as const) {
    it(`preserves Topic search ${failure.code} failures across HTTP`, async function () {
      const token = configureHostBridgeServerForTests({
        token: "topic-search-failure-token",
        resolveSynthesisClient: () =>
          createSynthesisClientFromPort({
            async searchTopics() {
              throw new SynthesisClientError(
                failure.code,
                "Topic search failed",
                { sidecarReason: failure.reason },
              );
            },
          }),
      });
      const parsed = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({
            capability: "topics.search",
            input: { query: "graph" },
          }),
        }),
      );
      assert.strictEqual(parsed.status, failure.status);
      assert.strictEqual(parsed.json.error.code, failure.bridgeCode);
      assert.strictEqual(parsed.json.error.details.reasonCode, failure.reason);
      assert.strictEqual(parsed.json.error.retryable, false);
      assert.strictEqual(parsed.json.error.stateChange, "unchanged");
    });
  }

  for (const [code, status] of [
    ["timeout", 504],
    ["unavailable", 503],
    ["internal", 500],
    ["invalid_request", 400],
    ["conflict", 409],
  ] as const) {
    it(`classifies artifact ${code} failures across HTTP`, async function () {
      const token = configureHostBridgeServerForTests({
        token: "artifact-failure-token",
        resolveSynthesisClient: () =>
          createSynthesisClientFromPort({
            async getPaperArtifactManifest() {
              throw new SynthesisClientError(code, "Artifact request failed", {
                sidecarReason: "artifact_failure_reason",
              });
            },
          }),
      });
      const parsed = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({
            capability: "paper_artifacts.get_manifest",
            input: { paper_refs: ["1:TEST0001"] },
          }),
        }),
      );
      assert.equal(parsed.status, status);
      assert.equal(
        parsed.json.error.code,
        code === "invalid_request" || code === "conflict"
          ? "invalid_capability_input"
          : "capability_failed",
      );
      assert.equal(
        parsed.json.error.details.reasonCode,
        "artifact_failure_reason",
      );
      assert.isFalse(parsed.json.error.retryable);
    });
  }

  it("keeps the Synthesis maintenance conflict mapping off the search branch", async function () {
    const token = configureHostBridgeServerForTests({
      token: "synthesis-maintenance-conflict-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async getPublicMaintenanceOperation() {
            throw new SynthesisClientError(
              "conflict",
              "Operation already recorded",
              { reasonCode: "idempotency_conflict" },
            );
          },
        }),
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          capability: "synthesis.operation.get",
          input: { operationId: "recorded-operation" },
        }),
      }),
    );

    assert.strictEqual(parsed.status, 409);
    assert.strictEqual(
      parsed.json.error.code,
      "synthesis_maintenance_idempotency_conflict",
    );
    assert.strictEqual(
      parsed.json.error.message,
      "Invalid Synthesis maintenance request",
    );
    assert.strictEqual(
      parsed.json.error.details.reasonCode,
      "idempotency_conflict",
    );
  });

  for (const failure of [
    {
      code: "invalid_request",
      status: 400,
      bridgeCode: "invalid_capability_input",
      category: "validation",
    },
    {
      code: "not_found",
      status: 404,
      bridgeCode: "capability_failed",
      category: "not_found",
    },
    {
      code: "conflict",
      status: 409,
      bridgeCode: "invalid_capability_input",
      category: "validation",
    },
    {
      code: "internal",
      status: 500,
      bridgeCode: "capability_failed",
      category: "internal",
    },
    {
      code: "unavailable",
      status: 503,
      bridgeCode: "capability_failed",
      category: "capability",
    },
    {
      code: "storage_busy",
      status: 503,
      bridgeCode: "capability_failed",
      category: "capability",
    },
    {
      code: "timeout",
      status: 504,
      bridgeCode: "capability_failed",
      category: "connection",
    },
  ] as const) {
    it(`classifies topics.get_context ${failure.code} failures across HTTP`, async function () {
      const token = configureHostBridgeServerForTests({
        token: "topic-context-failure-token",
        resolveSynthesisClient: () =>
          createSynthesisClientFromPort({
            async getTopicContext() {
              throw new SynthesisClientError(
                failure.code,
                "Topic context failed",
                { sidecarReason: "topic_context_sidecar_reason" },
              );
            },
          }),
      });
      const parsed = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({
            capability: "topics.get_context",
            input: { topicId: "topic-1", view: "digest" },
          }),
        }),
      );
      assert.strictEqual(parsed.status, failure.status);
      assert.strictEqual(parsed.json.error.code, failure.bridgeCode);
      assert.strictEqual(parsed.json.error.category, failure.category);
      assert.notEqual(
        parsed.json.error.code,
        "synthesis_maintenance_idempotency_conflict",
      );
      assert.strictEqual(
        parsed.json.error.details.capability,
        "topics.get_context",
      );
      assert.strictEqual(
        parsed.json.error.details.reasonCode,
        "topic_context_sidecar_reason",
      );
      assert.strictEqual(parsed.json.error.retryable, false);
      assert.strictEqual(parsed.json.error.stateChange, "unchanged");
    });
  }

  it("whitelists topics.get_context diagnostics against raw error details", async function () {
    const token = configureHostBridgeServerForTests({
      token: "topic-context-diagnostics-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async getTopicContext() {
            throw new SynthesisClientError(
              "invalid_request",
              "Synthesis protocol request is invalid",
              {
                location: "$.topics.get_context.request",
                token: "topic-context-leaked-token",
                rawPayload: { title: "topic-context-leaked-payload" },
                path: "C:/Users/topic-context-leaked-path/secret.txt",
                causeName: "topic-context-leaked-cause",
                violations: [
                  {
                    keyword: "required",
                    instancePath: "/topicId",
                    message: "topic-context-leaked-message",
                    params: { missingProperty: "topicId" },
                  },
                  {
                    keyword: "type",
                    // AJV reports the document root with an empty pointer.
                    instancePath: "",
                    message: "topic-context-leaked-root-message",
                  },
                ],
              },
            );
          },
        }),
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({
          capability: "topics.get_context",
          input: { topicId: "topic-1", view: "digest" },
        }),
      }),
    );

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error.code, "invalid_capability_input");
    const details = parsed.json.error.details as Record<string, unknown>;
    assert.deepEqual(Object.keys(details).sort(), [
      "capability",
      "location",
      "reasonCode",
      "violations",
    ]);
    assert.strictEqual(details.location, "$.topics.get_context.request");
    assert.strictEqual(details.reasonCode, "invalid_request");
    assert.deepEqual(details.violations, [
      { keyword: "required", instancePath: "/topicId" },
      { keyword: "type", instancePath: "" },
    ]);
    const serialized = JSON.stringify(parsed.json);
    for (const leaked of [
      "topic-context-leaked-token",
      "topic-context-leaked-payload",
      "topic-context-leaked-path",
      "topic-context-leaked-cause",
      "topic-context-leaked-message",
      "topic-context-leaked-root-message",
      "missingProperty",
    ]) {
      assert.notInclude(serialized, leaked);
    }
  });

  it("bounds topics.get_context diagnostics to the whitelisted sizes", async function () {
    let details: Record<string, unknown> | undefined;
    const token = configureHostBridgeServerForTests({
      token: "topic-context-bounds-token",
      resolveSynthesisClient: () =>
        createSynthesisClientFromPort({
          async getTopicContext() {
            throw new SynthesisClientError(
              "invalid_request",
              "Synthesis protocol request is invalid",
              details as SynthesisJsonObject,
            );
          },
        }),
    });
    const call = async () =>
      parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: "/bridge/v2/call",
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify({
            capability: "topics.get_context",
            input: { topicId: "topic-1", view: "digest" },
          }),
        }),
      );

    details = {
      location: "$." + "l".repeat(6000),
      violations: [
        {
          keyword: "k".repeat(100),
          instancePath: "/" + "p".repeat(5000),
        },
        ...Array.from({ length: 20 }, (_entry, index) => ({
          keyword: "type",
          instancePath: `/items/${index}`,
        })),
      ],
    };
    const bounded = (await call()).json.error.details as Record<
      string,
      unknown
    >;
    assert.notProperty(bounded, "location");
    const violations = bounded.violations as Record<string, unknown>[];
    // Twenty-one entries are capped at sixteen, and the oversized entry that
    // survives the cap is dropped for exceeding the keyword and path bounds.
    assert.lengthOf(violations, 15);
    assert.deepEqual(violations[0], {
      keyword: "type",
      instancePath: "/items/0",
    });
    for (const violation of violations) {
      assert.deepEqual(Object.keys(violation).sort(), [
        "instancePath",
        "keyword",
      ]);
      assert.isAtMost(String(violation.keyword).length, 64);
      assert.isAtMost(String(violation.instancePath).length, 4096);
    }

    details = { location: "$.topics.get_context\u0000control" };
    const sanitized = await call();
    assert.notProperty(
      sanitized.json.error.details as Record<string, unknown>,
      "location",
    );
    assert.notInclude(sanitized.body, "\\u0000");
  });

  it("keeps typed canonical mutations out of generic HTTP operation history", async function () {
    const token = configureHostBridgeServerForTests({
      token: "canonical-mutation-operation-token",
    });
    const operationId = "canonical-mutation-operation";

    await handleHostBridgeHttpRequestForTests({
      method: "POST",
      path: "/bridge/v2/call",
      headers: {
        authorization: `Bearer ${token}`,
        "x-zotero-bridge-operation-id": operationId,
      },
      body: JSON.stringify({
        capability: "item.updateMetadata",
        input: {
          dryRun: true,
          itemRef: { libraryId: 1, key: "ITEM0001" },
          patch: { fields: {} },
        },
      }),
    });

    const genericOperation = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: `/bridge/v2/operations/${operationId}`,
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    assert.strictEqual(genericOperation.status, 404);
    assert.strictEqual(genericOperation.json.error.code, "operation_not_found");
  });

  it("rejects a canonical mutation when its header operation id differs from its input", async function () {
    const token = configureHostBridgeServerForTests({
      token: "canonical-mutation-operation-mismatch-token",
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        headers: {
          authorization: `Bearer ${token}`,
          "x-zotero-bridge-operation-id": "header-operation",
        },
        body: JSON.stringify({
          capability: "item.updateMetadata",
          input: {
            operationId: "input-operation",
            itemRef: { libraryId: 1, key: "ITEM0001" },
            patch: { fields: { title: "Mismatch" } },
          },
        }),
      }),
    );

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.error.code, "invalid_operation_id");
  });

  it("requires operation ids for dynamic state-changing v2 routes", async function () {
    const token = configureHostBridgeServerForTests({
      token: "dynamic-operation-token",
    });
    const requests = [
      {
        path: "/bridge/v2/workflows/agent-runs/agent-1/apply",
        body: JSON.stringify({ results: [] }),
      },
      { path: "/bridge/v2/workflows/agent-runs/agent-1/renew" },
      { path: "/bridge/v2/workflows/agent-runs/agent-1/abandon" },
      { path: "/bridge/v2/workflows/runs/run-1/cancel" },
      { path: "/bridge/v2/workflows/queue/queue-1/cancel" },
      {
        path: "/bridge/v2/skill-runs/skill-1/reply",
        body: JSON.stringify({ message: "continue" }),
      },
      { path: "/bridge/v2/skill-runs/skill-1/connect" },
    ];

    for (const request of requests) {
      const parsed = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "POST",
          path: request.path,
          headers: { authorization: `Bearer ${token}` },
          body: request.body,
          disableAutomaticOperationId: true,
        }),
      );
      assert.strictEqual(parsed.status, 428, request.path);
      assert.strictEqual(
        parsed.json.error.code,
        "operation_id_required",
        request.path,
      );
    }
  });

  it("profiles asynchronous Host Bridge input waits without a real Zotero socket", async function () {
    setDebugModeOverrideForTests(true);
    enableAcpRuntimePerformanceProfiler();
    startAcpRuntimeProfile({
      requestId: "profiled-host-input",
      displayMode: "silent",
      transport: "stdio",
      zoteroMajor: 9,
    });
    const raw = rawHttpRequestBytes({
      method: "POST",
      path: "/bridge/v2/health",
      headers: {
        "X-Zotero-Bridge-Scope": JSON.stringify({
          kind: "acp-skill-run",
          requestId: "profiled-host-input",
        }),
      },
      bodyBytes: new TextEncoder().encode("{}"),
    });
    const chunks = [raw.slice(0, 23), raw.slice(23)];
    let readError: Error | null = null;
    let callback: { onInputStreamReady(input: unknown): void } | null = null;
    const inputStream = {
      asyncWait(nextCallback: typeof callback) {
        callback = nextCallback;
        if (callback && chunks.length) {
          const ready = callback;
          queueMicrotask(() => ready.onInputStreamReady(inputStream));
        }
      },
      close() {
        return;
      },
    };
    const binaryStream = {
      setInputStream() {
        return;
      },
      available() {
        return chunks[0]?.byteLength || 0;
      },
      readByteArray() {
        if (readError) throw readError;
        return Array.from(chunks.shift() || []);
      },
      close: () => inputStream.close(),
    };
    const runtime = globalThis as typeof globalThis & {
      Components?: unknown;
      Services?: unknown;
    };
    const previous = Object.getOwnPropertyDescriptor(runtime, "Components");
    const previousServices = Object.getOwnPropertyDescriptor(
      runtime,
      "Services",
    );
    Object.defineProperty(runtime, "Components", {
      configurable: true,
      value: {
        classes: {
          "@mozilla.org/binaryinputstream;1": {
            createInstance: () => binaryStream,
          },
          "@mozilla.org/thread-manager;1": {
            getService: () => ({
              mainThread: (runtime as any).Services.tm.mainThread,
            }),
          },
        },
        interfaces: {
          nsIAsyncInputStream: {},
          nsIBinaryInputStream: {},
          nsIThreadManager: {},
        },
      },
    });
    Object.defineProperty(runtime, "Services", {
      configurable: true,
      value: { tm: { mainThread: {} } },
    });
    try {
      const request =
        await hostBridgeServerInternalsForTests.readProfiledHostBridgeRequest(
          inputStream,
        );
      assert.equal(request.path, "/bridge/v2/health");
      const metrics = snapshotAcpRuntimeProfiles()?.active[0].metrics || [];
      assert.equal(
        metrics.find((entry) => entry.name === "host_input_fragment")?.counter
          ?.total,
        2,
      );
      assert.equal(
        metrics.find((entry) => entry.name === "host_input_wait")?.counter
          ?.total,
        2,
      );
      assert.equal(
        metrics.find(
          (entry) => entry.name === "host_input_callback_max_duration",
        )?.duration?.count,
        1,
      );
      assert.isUndefined(
        metrics.find((entry) => entry.name === "host_input_unavailable"),
      );

      readError = new Error("synthetic input failure");
      chunks.push(Uint8Array.of(1));
      let failure: unknown;
      try {
        await hostBridgeServerInternalsForTests.readProfiledHostBridgeRequest(
          inputStream,
        );
      } catch (error) {
        failure = error;
      }
      assert.equal((failure as { code?: string })?.code, "read_failed");
      const failedMetrics = snapshotAcpRuntimeProfiles()?.global.metrics || [];
      assert.equal(
        failedMetrics.find((entry) => entry.name === "host_input_wait")?.counter
          ?.total,
        1,
      );
      assert.equal(
        failedMetrics.find(
          (entry) => entry.name === "host_input_callback_max_duration",
        )?.duration?.count,
        1,
      );
    } finally {
      if (previous) {
        Object.defineProperty(runtime, "Components", previous);
      } else {
        delete runtime.Components;
      }
      if (previousServices) {
        Object.defineProperty(runtime, "Services", previousServices);
      } else {
        delete runtime.Services;
      }
    }
  });

  it("serves unauthenticated health without leaking token or paths", async function () {
    const token = configureHostBridgeServerForTests({
      token: "phase-one-secret-token",
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/health",
      }),
    );

    assert.strictEqual(parsed.status, 200);
    assert.deepInclude(parsed.json, { status: "ok" });
    assert.deepInclude(parsed.json.result, {
      protocol: HOST_BRIDGE_PROTOCOL_VERSION,
      bindMode: "loopback",
      lanEnabled: false,
      authRequired: true,
    });
    assert.notInclude(parsed.body, token);
    assert.notInclude(parsed.body, "localPath");
  });

  it("serves MCP JSON-RPC on the unified Host Access listener", async function () {
    setPref("hostBridgeToken", "shared-host-access-token");
    const token = configureHostBridgeServerForTests({
      token: "shared-host-access-token",
      endpoint: "http://127.0.0.1:26570/bridge/v2",
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/mcp",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "tools",
          method: "tools/list",
          params: {},
        }),
      }),
    );

    assert.strictEqual(parsed.status, 200);
    assert.isArray(parsed.json.result.tools);
    assert.include(getHostBridgeServerStatus().mcp?.endpoint || "", "/mcp");
  });

  it("requires bearer auth for manifest", async function () {
    configureHostBridgeServerForTests({ token: "manifest-token" });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
      }),
    );

    assert.strictEqual(parsed.status, 401);
    assert.deepInclude(parsed.json, { status: "error" });
    assert.strictEqual(parsed.json.error.code, "unauthorized");
    assert.notProperty(parsed.json, "result");
  });

  it("serves authenticated manifest with redacted capability metadata", async function () {
    const token = configureHostBridgeServerForTests({
      token: "manifest-token",
    });

    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }),
    );

    assert.strictEqual(parsed.status, 200);
    assert.deepInclude(parsed.json, { status: "ok" });
    assert.deepInclude(parsed.json.result, {
      protocol: HOST_BRIDGE_PROTOCOL_VERSION,
    });
    assert.include(
      parsed.json.result.capabilities.map(
        (capability: { name: string }) => capability.name,
      ),
      "library.get_item_detail",
    );
    assert.include(
      parsed.json.result.capabilities.map(
        (capability: { name: string }) => capability.name,
      ),
      "item.create",
    );
    assert.deepInclude(parsed.json.result.workflowControl, {
      supported: true,
      explicitInputRequired: true,
      submitRequiresApproval: true,
    });
    assert.deepInclude(parsed.json.result.fileDownloads, {
      supported: true,
      endpoint: "GET /bridge/v2/files/{fileId}",
      urlTemplate: "{endpoint}/files/{fileId}",
      auth: "bearer",
      supportsRemoteClients: true,
      arbitraryPathAllowed: false,
      approvalRequired: false,
    });
    assert.deepEqual(parsed.json.result.cli, {
      supported: true,
      schema: "zotero-bridge.cli.v5",
    });
    assert.strictEqual(
      parsed.json.result.auth.tokenMasked,
      redactHostBridgeToken(token),
    );
    assert.notInclude(parsed.body, token);
    assert.notInclude(parsed.body, "localPath");
    for (const capability of parsed.json.result.capabilities) {
      assert.notProperty(capability, "handler");
    }
  });

  it("pages the authenticated capability manifest with opaque criteria-bound cursors", async function () {
    const token = configureHostBridgeServerForTests({
      token: "manifest-page-token",
    });
    const names: string[] = [];
    let cursor = "";
    do {
      const parsed = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: `/bridge/v2/manifest?limit=7${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          headers: { authorization: `Bearer ${token}` },
        }),
      );
      assert.strictEqual(parsed.status, 200);
      assert.isAtMost(parsed.json.result.capabilities.length, 7);
      assert.strictEqual(
        parsed.json.result.returned,
        parsed.json.result.capabilities.length,
      );
      assert.strictEqual(parsed.json.result.limit, 7);
      names.push(
        ...parsed.json.result.capabilities.map(
          (capability: { name: string }) => capability.name,
        ),
      );
      cursor = parsed.json.result.nextCursor;
      if (!parsed.json.result.hasMore) break;
      assert.isString(cursor);
      assert.isNotEmpty(cursor);
      // eslint-disable-next-line no-constant-condition
    } while (true);
    assert.lengthOf(names, new Set(names).size);
    assert.include(names, "library.get_item_detail");
    assert.include(names, "topics.get_report");

    const invalid = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest?cursor=not-a-cursor",
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    assert.strictEqual(invalid.status, 400);
    assert.strictEqual(invalid.json.error.code, "invalid_host_bridge_cursor");
  });

  it("serves redacted Host Bridge profile diagnostics for agents", async function () {
    const token = configureHostBridgeServerForTests({
      token: "profile-secret-token",
      endpoint: "http://127.0.0.1:26570/bridge/v2",
    });

    const inspect = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/diagnostics/profile",
        headers: {
          authorization: `Bearer ${token}`,
          "x-zotero-bridge-connection-mode": "local",
        },
      }),
    );

    assert.strictEqual(inspect.status, 200);
    assert.strictEqual(
      inspect.json.result.schema,
      "host-bridge.profile-inspect.v1",
    );
    assert.deepInclude(inspect.json.result.safety, {
      stdout: "single-json-object",
      tokensRedacted: true,
      localPrivatePathsRedacted: true,
      transcriptFree: true,
    });
    assert.isString(inspect.json.result.capabilities.fingerprint);
    assert.notInclude(inspect.body, token);
    assert.notInclude(inspect.body, "profile-secret-token");

    const diagnose = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/diagnostics/profile/diagnose",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }),
    );

    assert.strictEqual(diagnose.status, 200);
    assert.strictEqual(
      diagnose.json.result.schema,
      "host-bridge.profile-diagnose.v1",
    );
    assert.isNumber(diagnose.json.result.backendSummary.total);
    assert.isArray(diagnose.json.result.backendSummary.warnings);
    assert.notInclude(diagnose.body, token);
  });

  it("redacts diagnostic URLs, credentials, and private paths", function () {
    const redacted = hostBridgeServerInternalsForTests.redactDiagnosticText(
      "failed at http://user:pass@example.test:8080/api?token=secret from /root/.config/zotero and C:\\Users\\alice\\secret with api_key=abc",
    );

    assert.include(redacted, "[redacted-url]");
    assert.include(redacted, "[redacted-path]");
    assert.notInclude(redacted, "user:pass");
    assert.notInclude(redacted, "token=secret");
    assert.notInclude(redacted, "/root/.config");
    assert.notInclude(redacted, "C:\\Users\\alice");
    assert.notInclude(redacted, "api_key=abc");
  });

  it("uploads a binary file body as an opaque Host Bridge handle", async function () {
    const token = configureHostBridgeServerForTests({ token: "upload-token" });
    const raw = await handleHostBridgeHttpRequestForTests({
      method: "POST",
      path: "/bridge/v2/files/upload",
      rawRequestBytes: rawHttpRequestBytes({
        method: "POST",
        path: "/bridge/v2/files/upload",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
          "X-Zotero-Bridge-Display-Name": "result.bin",
        },
        bodyBytes: new Uint8Array([0xff, 0x00, 0x41]),
      }),
    });

    const parsed = parseRawHttpResponse(raw);
    assert.strictEqual(parsed.status, 200);
    assert.match(parsed.json.result.file.fileId, /^file-/);
    assert.strictEqual(parsed.json.result.file.displayName, "result.bin");
    assert.strictEqual(parsed.json.result.file.size, 3);
    assert.notInclude(JSON.stringify(parsed.json), "zotero-agents");

    const empty = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/files/upload",
        headers: { authorization: `Bearer ${token}` },
        body: "",
      }),
    );
    assert.strictEqual(empty.status, 400);
    assert.strictEqual(empty.json.error.code, "upload_empty");
  });

  it("serves context read and restricted navigation endpoints", async function () {
    const item = new Zotero.Item("book");
    item.setField("title", "Navigation Target");
    await item.saveTx();

    const previousGetMainWindow = (Zotero as any).getMainWindow;
    (Zotero as any).getMainWindow = () => ({
      focus: () => {},
      ZoteroPane: {
        getSelectedItems: () => [item],
        getSelectedLibraryID: () => Zotero.Libraries.userLibraryID,
      },
      Zotero_Tabs: {
        selectedID: "",
      },
    });

    try {
      const token = configureHostBridgeServerForTests({
        token: "context-token",
      });
      const auth = { authorization: `Bearer ${token}` };

      const current = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: "/bridge/v2/context/current",
          headers: auth,
        }),
      );
      assert.strictEqual(current.status, 200);
      assert.strictEqual(current.json.result.currentItem.ref.key, item.key);

      const selection = parseRawHttpResponse(
        await handleHostBridgeHttpRequestForTests({
          method: "GET",
          path: "/bridge/v2/context/selection",
          headers: auth,
        }),
      );
      assert.strictEqual(selection.status, 200);
      assert.strictEqual(selection.json.result.items[0].ref.key, item.key);

      for (const path of [
        "/bridge/v2/context/items/open",
        "/bridge/v2/context/notes/open",
        "/bridge/v2/context/collections/open",
        "/bridge/v2/context/selection/open",
      ]) {
        const legacy = parseRawHttpResponse(
          await handleHostBridgeHttpRequestForTests({
            method: "POST",
            path,
            headers: auth,
            body: JSON.stringify({}),
          }),
        );
        assert.strictEqual(legacy.status, 404);
      }
    } finally {
      (Zotero as any).getMainWindow = previousGetMainWindow;
    }
  });

  it("rejects removed context navigation routes", async function () {
    const token = configureHostBridgeServerForTests({ token: "context-token" });
    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/context/items/open",
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ item: "file:///tmp/paper.pdf" }),
      }),
    );

    assert.strictEqual(parsed.status, 404);
  });

  it("invalidates the old bearer token after rotation", async function () {
    const oldToken = configureHostBridgeServerForTests({ token: "old-token" });
    const rotated = rotateHostBridgeToken();

    const oldTokenResponse = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${oldToken}`,
        },
      }),
    );
    assert.strictEqual(oldTokenResponse.status, 401);

    const newTokenResponse = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${rotated.token}`,
        },
      }),
    );
    assert.strictEqual(newTokenResponse.status, 200);
  });

  it("returns structured routing errors", async function () {
    configureHostBridgeServerForTests({ token: "routing-token" });

    const missing = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/unknown",
        headers: {
          authorization: "Bearer routing-token",
        },
      }),
    );
    assert.strictEqual(missing.status, 404);
    assert.strictEqual(missing.json.status, "error");
    assert.strictEqual(missing.json.error.code, "not_found");

    const invalidMethod = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/health",
      }),
    );
    assert.strictEqual(invalidMethod.status, 405);
    assert.strictEqual(invalidMethod.json.status, "error");
    assert.strictEqual(invalidMethod.json.error.code, "method_not_allowed");
  });

  it("rejects malformed UTF-8 request bodies before JSON parsing", async function () {
    const token = configureHostBridgeServerForTests({ token: "utf8-token" });
    const parsed = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "POST",
        path: "/bridge/v2/call",
        rawRequestBytes: rawHttpRequestBytes({
          method: "POST",
          path: "/bridge/v2/call",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          bodyBytes: new Uint8Array([0x7b, 0xff, 0x7d]),
        }),
      }),
    );

    assert.strictEqual(parsed.status, 400);
    assert.strictEqual(parsed.json.status, "error");
    assert.strictEqual(parsed.json.error.code, "bad_request");
    assert.include(parsed.json.error.message, "invalid_utf8_body");
  });

  it("reports loopback bind mode by default", function () {
    configureHostBridgeServerForTests();
    const status = getHostBridgeServerStatus();

    assert.strictEqual(status.protocol, HOST_BRIDGE_PROTOCOL_VERSION);
    assert.strictEqual(status.bindMode, "loopback");
    assert.isFalse(status.lanEnabled);
    assert.strictEqual(status.host, "127.0.0.1");
    assert.strictEqual(status.portMode, "random");
    assert.isFalse(status.pinPortEnabled);
    assert.strictEqual(status.pinnedPort, 26570);
  });

  it("uses the configured pinned port when pin port is enabled", async function () {
    const listened: number[] = [];
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 27654);
    hostBridgeServerInternalsForTests.setServerSocketFactory((port) => ({
      asyncListen: () => listened.push(port),
      close: () => undefined,
    }));

    const status = await restartHostBridgeServer();

    assert.strictEqual(status.status, "running");
    assert.strictEqual(status.port, 27654);
    assert.strictEqual(status.portMode, "pinned");
    assert.isTrue(status.pinPortEnabled);
    assert.deepEqual(listened, [27654]);
  });

  it("uses the Host Access port for the MCP descriptor", async function () {
    setPref("mcpServer.enabled", true);
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 27657);
    hostBridgeServerInternalsForTests.setServerSocketFactory(() => ({
      asyncListen: () => undefined,
      close: () => undefined,
    }));

    const bridge = await restartHostBridgeServer();
    const descriptor = await ensureZoteroMcpServer({
      hostBridgeStatus: bridge,
    });

    assert.strictEqual(bridge.port, 27657);
    assert.strictEqual(descriptor.url, "http://127.0.0.1:27657/mcp");
  });

  it("forces a fixed port for LAN mode and exposes remote endpoint hints", async function () {
    const listened: Array<{ port: number; bindMode: string }> = [];
    setPref("hostBridgeLanEnabled", true);
    setPref("hostBridgePinPortEnabled", false);
    setPref("hostBridgePinnedPort", 27655);
    setPref("hostBridgeAdvertisedHost", "192.0.2.25");
    hostBridgeServerInternalsForTests.setServerSocketFactory(
      (port, bindMode) => ({
        asyncListen: () => listened.push({ port, bindMode }),
        close: () => undefined,
      }),
    );

    const status = await restartHostBridgeServer();

    assert.strictEqual(status.status, "running");
    assert.strictEqual(status.bindMode, "lan");
    assert.isTrue(status.lanEnabled);
    assert.strictEqual(status.host, "0.0.0.0");
    assert.strictEqual(status.endpoint, "http://127.0.0.1:27655/bridge/v2");
    assert.isTrue(status.pinPortEnabled);
    assert.strictEqual(status.portMode, "pinned");
    assert.strictEqual(status.port, 27655);
    assert.strictEqual(
      status.remoteEndpoint,
      "http://192.0.2.25:27655/bridge/v2",
    );
    assert.isFalse(status.remoteEndpointUsesPlaceholder);
    assert.deepEqual(listened, [{ port: 27655, bindMode: "lan" }]);
    const descriptor = await ensureZoteroMcpServer({
      hostBridgeStatus: status,
    });
    assert.strictEqual(descriptor.url, "http://192.0.2.25:27655/mcp");

    const manifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${getPref("hostBridgeToken")}`,
        },
      }),
    );
    assert.strictEqual(manifest.status, 200);
    assert.strictEqual(
      manifest.json.result.endpoint.url,
      "http://127.0.0.1:27655/bridge/v2",
    );
    assert.strictEqual(
      manifest.json.result.endpoint.remoteUrl,
      "http://192.0.2.25:27655/bridge/v2",
    );
    assert.strictEqual(
      manifest.json.result.mcp.endpoint,
      "http://192.0.2.25:27655/mcp",
    );
  });

  it("classifies SkillRunner backend locality from loopback URLs", function () {
    for (const url of [
      "http://localhost:8030",
      "http://127.0.0.1:8030",
      "http://127.12.34.56:8030",
      "http://[::1]:8030",
    ]) {
      assert.strictEqual(classifySkillRunnerBackendLocality(url), "local");
    }
    assert.strictEqual(
      classifySkillRunnerBackendLocality("http://192.168.1.20:8030"),
      "remote",
    );
    assert.throws(() => classifySkillRunnerBackendLocality(""), /required/);
  });

  it("detects advertised host through SkillRunner client-address reflection", async function () {
    const requested: string[] = [];
    const result = await detectHostBridgeAdvertisedHostForBackend({
      backendUrl: "http://192.168.13.10:9813/",
      fetchImpl: async (url) => {
        requested.push(String(url));
        return new Response(JSON.stringify({ client_ip: "192.168.13.12" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.strictEqual(result.host, "192.168.13.12");
    assert.deepEqual(requested, [
      "http://192.168.13.10:9813/v1/runtime/network/client-address",
    ]);
    assert.strictEqual(
      result.diagnostics.reflectionEndpoint,
      "http://192.168.13.10:9813/v1/runtime/network/client-address",
    );
  });

  it("rejects unusable SkillRunner client-address reflection responses", async function () {
    const cases = [
      {
        response: new Response(JSON.stringify({ client_ip: "127.0.0.1" }), {
          status: 200,
        }),
        code: "host_bridge_advertised_host_reflection_invalid",
      },
      {
        response: new Response(JSON.stringify({ client_ip: "0.0.0.0" }), {
          status: 200,
        }),
        code: "host_bridge_advertised_host_reflection_invalid",
      },
      {
        response: new Response(JSON.stringify({ client_ip: "example.test" }), {
          status: 200,
        }),
        code: "host_bridge_advertised_host_reflection_invalid",
      },
      {
        response: new Response("not-json", { status: 200 }),
        code: "host_bridge_advertised_host_reflection_invalid",
      },
      {
        response: new Response(
          JSON.stringify({ error: "missing route", token: "runtime-token" }),
          { status: 404 },
        ),
        code: "host_bridge_advertised_host_reflection_unavailable",
      },
    ];

    for (const entry of cases) {
      const result = await detectHostBridgeAdvertisedHostForBackend({
        backendUrl: "http://192.168.13.10:9813",
        fetchImpl: async () => entry.response,
      });
      assert.isFalse(result.ok);
      if (!result.ok) {
        assert.strictEqual(result.code, entry.code);
        assert.notInclude(JSON.stringify(result.diagnostics), "runtime-token");
      }
    }

    const thrown = await detectHostBridgeAdvertisedHostForBackend({
      backendUrl: "http://192.168.13.10:9813",
      fetchImpl: async () => {
        throw new Error("network unavailable");
      },
    });
    assert.isFalse(thrown.ok);
    if (!thrown.ok) {
      assert.strictEqual(
        thrown.code,
        "host_bridge_advertised_host_reflection_unavailable",
      );
      assert.include(String(thrown.diagnostics.reason), "network unavailable");
      assert.notInclude(JSON.stringify(thrown.diagnostics), "runtime-token");
    }
  });

  it("builds local SkillRunner Host Bridge env from local endpoint", async function () {
    const result = await buildSkillRunnerHostBridgeRuntimeEnv({
      token: "runtime-token",
      backendUrl: "http://127.0.0.1:8030",
      scope: { kind: "skillrunner-run", frontendScopeId: "local-task" },
      status: {
        status: "running",
        protocol: HOST_BRIDGE_PROTOCOL_VERSION,
        host: "127.0.0.1",
        port: 27655,
        endpoint: "http://127.0.0.1:27655/bridge/v2",
        remoteEndpoint: "",
        advertisedHost: "",
        remoteEndpointUsesPlaceholder: true,
        bindMode: "loopback",
        lanEnabled: false,
        portMode: "random",
        pinPortEnabled: false,
        pinnedPort: 0,
        supervised: false,
        restartCount: 0,
        lastRecoveryReason: "",
        authRequired: true,
        tokenMasked: "runtime...",
        masterTokenConfigured: false,
        masterTokenMasked: "",
        masterTokenUpdatedAt: "",
        lastRequestMethod: "",
        lastResponseStatus: 0,
        lastError: "",
        requestCount: 0,
        updatedAt: "2026-06-16T00:00:00.000Z",
      },
    });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.strictEqual(result.connectionMode, "local");
    assert.equal(
      result.env.ZOTERO_BRIDGE_ENDPOINT,
      "http://127.0.0.1:27655/bridge/v2",
    );
    assert.notEqual(result.env.ZOTERO_BRIDGE_TOKEN, "runtime-token");
    assert.deepEqual(JSON.parse(result.env.ZOTERO_BRIDGE_SCOPE), {
      kind: "skillrunner-run",
      frontendScopeId: "local-task",
    });
  });

  it("builds SkillRunner Host Bridge scope env from frontend scope id", function () {
    const raw = buildSkillRunnerHostBridgeScopeEnv("skillrunner-scope-1");

    assert.deepEqual(JSON.parse(raw), {
      kind: "skillrunner-run",
      frontendScopeId: "skillrunner-scope-1",
    });
    assert.strictEqual(buildSkillRunnerHostBridgeScopeEnv(""), "");
  });

  it("builds remote SkillRunner Host Bridge env from advertised LAN endpoint", async function () {
    let reflectionCalled = false;
    const result = await buildSkillRunnerHostBridgeRuntimeEnv({
      token: "runtime-token",
      backendUrl: "http://192.168.1.20:8030",
      scope: { kind: "skillrunner-run", frontendScopeId: "remote-task" },
      detectAdvertisedHost: async () => {
        reflectionCalled = true;
        throw new Error("manual advertised host should not call reflection");
      },
      status: {
        status: "running",
        protocol: HOST_BRIDGE_PROTOCOL_VERSION,
        host: "0.0.0.0",
        port: 27655,
        endpoint: "http://127.0.0.1:27655/bridge/v2",
        remoteEndpoint: "http://192.0.2.25:27655/bridge/v2",
        advertisedHost: "192.0.2.25",
        remoteEndpointUsesPlaceholder: false,
        bindMode: "lan",
        lanEnabled: true,
        portMode: "pinned",
        pinPortEnabled: true,
        pinnedPort: 27655,
        supervised: false,
        restartCount: 0,
        lastRecoveryReason: "",
        authRequired: true,
        tokenMasked: "runtime...",
        masterTokenConfigured: false,
        masterTokenMasked: "",
        masterTokenUpdatedAt: "",
        lastRequestMethod: "",
        lastResponseStatus: 0,
        lastError: "",
        requestCount: 0,
        updatedAt: "2026-06-16T00:00:00.000Z",
      },
    });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.strictEqual(result.connectionMode, "remote");
    assert.equal(
      result.env.ZOTERO_BRIDGE_ENDPOINT,
      "http://192.0.2.25:27655/bridge/v2",
    );
    assert.notEqual(result.env.ZOTERO_BRIDGE_TOKEN, "runtime-token");
    assert.deepEqual(JSON.parse(result.env.ZOTERO_BRIDGE_SCOPE), {
      kind: "skillrunner-run",
      frontendScopeId: "remote-task",
    });
    assert.isFalse(reflectionCalled);
  });

  it("builds remote SkillRunner Host Bridge env from reflected client address", async function () {
    const result = await buildSkillRunnerHostBridgeRuntimeEnv({
      token: "runtime-token",
      backendUrl: "http://192.168.13.10:9813",
      scope: { kind: "skillrunner-run", frontendScopeId: "reflected-task" },
      scope: { kind: "skillrunner-run", frontendScopeId: "reflected-task" },
      detectAdvertisedHost: async ({ backendUrl }) => ({
        ok: true,
        host: "192.168.13.12",
        source: "auto",
        diagnostics: {
          backendUrl,
          backendHost: "192.168.13.10",
          reflectionEndpoint:
            "http://192.168.13.10:9813/v1/runtime/network/client-address",
          status: 200,
        },
      }),
      status: {
        status: "running",
        protocol: HOST_BRIDGE_PROTOCOL_VERSION,
        host: "0.0.0.0",
        port: 27655,
        endpoint: "http://127.0.0.1:27655/bridge/v2",
        remoteEndpoint: "http://<zotero-host-ip>:27655/bridge/v2",
        advertisedHost: "<zotero-host-ip>",
        advertisedHostSource: "placeholder",
        remoteEndpointUsesPlaceholder: true,
        bindMode: "lan",
        lanEnabled: true,
        portMode: "pinned",
        pinPortEnabled: true,
        pinnedPort: 27655,
        supervised: false,
        restartCount: 0,
        lastRecoveryReason: "",
        authRequired: true,
        tokenMasked: "runtime...",
        masterTokenConfigured: false,
        masterTokenMasked: "",
        masterTokenUpdatedAt: "",
        lastRequestMethod: "",
        lastResponseStatus: 0,
        lastError: "",
        requestCount: 0,
        updatedAt: "2026-06-16T00:00:00.000Z",
      },
    });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.strictEqual(result.connectionMode, "remote");
    assert.equal(
      result.env.ZOTERO_BRIDGE_ENDPOINT,
      "http://192.168.13.12:27655/bridge/v2",
    );
    assert.notEqual(result.env.ZOTERO_BRIDGE_TOKEN, "runtime-token");
    assert.deepEqual(JSON.parse(result.env.ZOTERO_BRIDGE_SCOPE), {
      kind: "skillrunner-run",
      frontendScopeId: "reflected-task",
    });
  });

  it("rejects invalid advertised hosts for SkillRunner Host Bridge env", async function () {
    const baseStatus = {
      status: "running",
      protocol: HOST_BRIDGE_PROTOCOL_VERSION,
      host: "0.0.0.0",
      port: 27655,
      endpoint: "http://127.0.0.1:27655/bridge/v2",
      remoteEndpoint: "http://192.0.2.25:27655/bridge/v2",
      advertisedHost: "192.0.2.25",
      remoteEndpointUsesPlaceholder: false,
      bindMode: "lan",
      lanEnabled: true,
      portMode: "pinned",
      pinPortEnabled: true,
      pinnedPort: 27655,
      supervised: false,
      restartCount: 0,
      lastRecoveryReason: "",
      authRequired: true,
      tokenMasked: "runtime...",
      masterTokenConfigured: false,
      masterTokenMasked: "",
      masterTokenUpdatedAt: "",
      lastRequestMethod: "",
      lastResponseStatus: 0,
      lastError: "",
      requestCount: 0,
      updatedAt: "2026-06-16T00:00:00.000Z",
    } as const;

    const cases = [
      {
        status: { ...baseStatus, lanEnabled: false, bindMode: "loopback" },
        code: "host_bridge_remote_lan_disabled",
      },
      {
        status: {
          ...baseStatus,
          advertisedHost: "<zotero-host-ip>",
          remoteEndpointUsesPlaceholder: true,
        },
        code: "host_bridge_advertised_host_reflection_unavailable",
      },
      {
        status: {
          ...baseStatus,
          advertisedHost: "127.0.0.1",
          remoteEndpoint: "http://127.0.0.1:27655/bridge/v2",
        },
        code: "host_bridge_remote_advertised_host_unreachable",
      },
      {
        status: {
          ...baseStatus,
          pinPortEnabled: false,
          pinnedPort: 0,
        },
        code: "host_bridge_remote_pinned_port_required",
      },
    ];

    for (const entry of cases) {
      const result = await buildSkillRunnerHostBridgeRuntimeEnv({
        token: "runtime-token",
        backendUrl: "http://192.168.1.20:8030",
        status: entry.status as any,
        detectAdvertisedHost: async () => ({
          ok: false,
          code: "host_bridge_advertised_host_reflection_unavailable",
          message: "reflection failed",
          diagnostics: {
            backendUrl: "http://192.168.1.20:8030",
            backendHost: "192.168.1.20",
            reflectionEndpoint:
              "http://192.168.1.20:8030/v1/runtime/network/client-address",
            status: 404,
          },
        }),
      });
      assert.isFalse(result.ok);
      if (!result.ok) {
        assert.strictEqual(result.code, entry.code);
      }
    }
  });

  it("does not fall back to a random port when the LAN fixed port is unavailable", async function () {
    setPref("hostBridgeLanEnabled", true);
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 27656);
    hostBridgeServerInternalsForTests.setServerSocketFactory(() => {
      throw new Error("port unavailable");
    });

    const status = await restartHostBridgeServer();

    assert.strictEqual(status.status, "error");
    assert.strictEqual(status.bindMode, "lan");
    assert.isTrue(status.pinPortEnabled);
    assert.strictEqual(status.portMode, "pinned");
    assert.include(status.lastRecoveryReason, "LAN port");
  });

  it("allows local token and encrypted master token authentication independently", async function () {
    const localToken = configureHostBridgeServerForTests({
      token: "local-token",
    });
    const master = await rotateHostBridgeMasterToken();

    const encrypted = String(
      getPref("hostBridgeMasterTokenEncryptedJson") || "",
    );
    assert.isNotEmpty(encrypted);
    assert.notInclude(encrypted, master.token);

    const masterManifest = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${master.token}`,
        },
      }),
    );
    assert.strictEqual(masterManifest.status, 200);
    assert.isTrue(masterManifest.json.result.auth.masterTokenConfigured);
    assert.strictEqual(
      masterManifest.json.result.auth.masterTokenMasked,
      master.tokenMasked,
    );
    assert.notInclude(masterManifest.body, master.token);

    const rotated = await rotateHostBridgeMasterToken();
    const oldMaster = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${master.token}`,
        },
      }),
    );
    assert.strictEqual(oldMaster.status, 401);

    const newMaster = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${rotated.token}`,
        },
      }),
    );
    assert.strictEqual(newMaster.status, 200);

    const local = parseRawHttpResponse(
      await handleHostBridgeHttpRequestForTests({
        method: "GET",
        path: "/bridge/v2/manifest",
        headers: {
          authorization: `Bearer ${localToken}`,
        },
      }),
    );
    assert.strictEqual(local.status, 200);
  });

  it("shares master-token derivation until encrypted material rotates", async function () {
    const originalCrypto = globalThis.crypto;
    const first = await rotateHostBridgeMasterToken();
    let derives = 0;
    const subtle = new Proxy(originalCrypto.subtle, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        if (property === "deriveKey") {
          return (...args: Parameters<SubtleCrypto["deriveKey"]>) => {
            derives += 1;
            return target.deriveKey(...args);
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    Object.defineProperty(globalThis, "crypto", {
      value: {
        subtle,
        getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
      },
      configurable: true,
    });
    try {
      assert.isTrue((await readHostBridgeMasterTokenForCopy()).ok);
      assert.isTrue((await readHostBridgeMasterTokenForCopy()).ok);
      assert.equal(derives, 1);

      const second = await rotateHostBridgeMasterToken();
      assert.notEqual(second.token, first.token);
      assert.isTrue((await readHostBridgeMasterTokenForCopy()).ok);
      assert.equal(derives, 3);
    } finally {
      Object.defineProperty(globalThis, "crypto", {
        value: originalCrypto,
        configurable: true,
      });
    }
  });

  it("disables pin port and falls back to the random range on pinned port conflict", async function () {
    const attempted: number[] = [];
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 27655);
    hostBridgeServerInternalsForTests.setServerSocketFactory((port) => {
      attempted.push(port);
      if (port === 27655) {
        throw new Error("address already in use");
      }
      return {
        asyncListen: () => undefined,
        close: () => undefined,
      };
    });

    const status = await restartHostBridgeServer();

    assert.strictEqual(status.status, "running");
    assert.strictEqual(attempted[0], 27655);
    assert.notStrictEqual(status.port, 27655);
    assert.isAtLeast(status.port, 26570);
    assert.isBelow(status.port, 26570 + 200);
    assert.strictEqual(status.portMode, "fallback");
    assert.isFalse(status.pinPortEnabled);
    assert.isFalse(getPref("hostBridgePinPortEnabled"));
    assert.include(status.lastRecoveryReason, "Pinned Host Bridge port");
  });

  it("supervisor restarts after an unexpected socket stop but not after shutdown", async function () {
    this.timeout(5000);
    let listener: { onStopListening?: () => void } | null = null;
    let listenCount = 0;
    hostBridgeServerInternalsForTests.setServerSocketFactory(() => ({
      asyncListen: (nextListener: { onStopListening?: () => void }) => {
        listener = nextListener;
        listenCount += 1;
      },
      close: () => undefined,
    }));

    startHostBridgeSupervisor();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.strictEqual(getHostBridgeServerStatus().status, "running");
    assert.strictEqual(listenCount, 1);

    listener?.onStopListening?.();
    assert.strictEqual(getHostBridgeServerStatus().status, "stopped");
    assert.include(
      getHostBridgeServerStatus().lastRecoveryReason,
      "socket stopped",
    );
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        hostBridgeServerInternalsForTests.constants.RECOVERY_DELAY_MS + 20,
      ),
    );
    assert.strictEqual(getHostBridgeServerStatus().status, "running");
    assert.strictEqual(listenCount, 2);
    assert.strictEqual(getHostBridgeServerStatus().restartCount, 1);

    await shutdownHostBridgeServer();
    assert.strictEqual(getHostBridgeServerStatus().status, "stopped");
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        hostBridgeServerInternalsForTests.constants.RECOVERY_DELAY_MS + 20,
      ),
    );
    assert.strictEqual(getHostBridgeServerStatus().status, "stopped");
    assert.strictEqual(listenCount, 2);
  });

  it("keeps LAN fixed-port profile after supervisor socket recovery", async function () {
    this.timeout(5000);
    await withTemporaryLocalAppData(async (profileRoot) => {
      let listener: { onStopListening?: () => void } | null = null;
      const listened: Array<{ port: number; bindMode: string }> = [];
      let signalRecovery!: () => void;
      const recoveryListening = new Promise<void>((resolve) => {
        signalRecovery = resolve;
      });
      setPref("hostBridgeLanEnabled", true);
      setPref("hostBridgePinPortEnabled", false);
      setPref("hostBridgePinnedPort", 27655);
      hostBridgeServerInternalsForTests.setServerSocketFactory(
        (port, bindMode) => ({
          asyncListen: (nextListener: { onStopListening?: () => void }) => {
            listener = nextListener;
            listened.push({ port, bindMode });
            if (listened.length === 2) signalRecovery();
          },
          close: () => undefined,
        }),
      );

      startHostBridgeSupervisor();
      await ensureHostBridgeServer();
      assert.deepEqual(listened, [{ port: 27655, bindMode: "lan" }]);
      const initialProfile = readTemporaryWellKnownProfile(profileRoot);

      listener?.onStopListening?.();
      await recoveryListening;
      const status = await ensureHostBridgeServer();
      assert.strictEqual(status.status, "running");
      assert.strictEqual(status.bindMode, "lan");
      assert.isTrue(status.lanEnabled);
      assert.strictEqual(status.portMode, "pinned");
      assert.strictEqual(status.port, 27655);
      assert.deepEqual(listened, [
        { port: 27655, bindMode: "lan" },
        { port: 27655, bindMode: "lan" },
      ]);
      assert.strictEqual(status.restartCount, 1);

      const profile = readTemporaryWellKnownProfile(profileRoot);
      assert.strictEqual(profile.endpoint, "http://127.0.0.1:27655/bridge/v2");
      assert.notEqual(profile.updatedAt, initialProfile.updatedAt);
    });
  });

  it("keeps the fixed LAN listener running when local discovery cannot be published", async function () {
    await withTemporaryLocalAppData(async (profileRoot) => {
      const listened: number[] = [];
      setPref("hostBridgeLanEnabled", true);
      setPref("hostBridgePinnedPort", 27656);
      hostBridgeServerInternalsForTests.setServerSocketFactory((port) => ({
        asyncListen: () => listened.push(port),
        close: () => undefined,
      }));

      const initial = await restartHostBridgeServer();
      assert.equal(initial.status, "running");
      assert.equal(
        readTemporaryWellKnownProfile(profileRoot).endpoint,
        initial.endpoint,
      );

      const profilePath = path.join(
        profileRoot,
        "zotero-agents",
        "bridge-profile.json",
      );
      fs.renameSync(
        profilePath,
        path.join(profileRoot, "initial-profile.json"),
      );
      fs.mkdirSync(profilePath);

      const degraded = await restartHostBridgeServer();
      assert.equal(degraded.status, "running");
      assert.equal(degraded.port, 27656);
      assert.equal(degraded.portMode, "pinned");
      assert.include(degraded.lastError, "well-known profile");
      assert.equal(
        parseRawHttpResponse(
          await handleHostBridgeHttpRequestForTests({
            method: "GET",
            path: "/bridge/v2/manifest",
            headers: { authorization: `Bearer ${getPref("hostBridgeToken")}` },
          }),
        ).status,
        200,
      );

      fs.rmdirSync(profilePath);
      const recovered = await restartHostBridgeServer();
      assert.equal(recovered.status, "running");
      assert.isEmpty(recovered.lastError);
      assert.equal(
        readTemporaryWellKnownProfile(profileRoot).endpoint,
        recovered.endpoint,
      );
      assert.deepEqual(listened, [27656, 27656, 27656]);
    });
  });

  it("does not publish a well-known profile before the socket is listening", async function () {
    await withTemporaryLocalAppData(async (profileRoot) => {
      setPref("hostBridgeLanEnabled", true);
      setPref("hostBridgePinPortEnabled", true);
      setPref("hostBridgePinnedPort", 27656);
      hostBridgeServerInternalsForTests.setServerSocketFactory(() => ({
        asyncListen: () => {
          throw new Error("listen failed");
        },
        close: () => undefined,
      }));

      const status = await restartHostBridgeServer();

      assert.strictEqual(status.status, "error");
      assert.strictEqual(status.bindMode, "lan");
      assert.strictEqual(status.portMode, "pinned");
      assert.isFalse(
        fs.existsSync(
          path.join(profileRoot, "zotero-agents", "bridge-profile.json"),
        ),
      );
    });
  });

  it("declares Host Bridge prefs and settings controls", function () {
    const prefs = fs.readFileSync("addon/prefs.js", "utf8");
    assert.include(prefs, 'pref("hostBridgeLanEnabled", false)');
    assert.include(prefs, 'pref("hostBridgePinPortEnabled", false)');
    assert.include(prefs, 'pref("hostBridgePinnedPort", 26570)');
    assert.include(prefs, 'pref("hostBridgeToken", "")');
    assert.include(prefs, 'pref("hostBridgeTokenCreatedAt", "")');
    assert.include(prefs, 'pref("hostBridgeTokenRotatedAt", "")');

    setPref("hostBridgeLanEnabled", true);
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 27653);
    setPref("hostBridgeToken", "typed-token");
    setPref("hostBridgeTokenCreatedAt", "created");
    setPref("hostBridgeTokenRotatedAt", "rotated");
    assert.isTrue(getPref("hostBridgeLanEnabled"));
    assert.isTrue(getPref("hostBridgePinPortEnabled"));
    assert.strictEqual(getPref("hostBridgePinnedPort"), 27653);
    assert.strictEqual(getPref("hostBridgeToken"), "typed-token");
    assert.strictEqual(getPref("hostBridgeTokenCreatedAt"), "created");
    assert.strictEqual(getPref("hostBridgeTokenRotatedAt"), "rotated");

    const preferences = fs.readFileSync(
      "addon/content/preferences.xhtml",
      "utf8",
    );
    assert.include(preferences, "host-bridge-lan-enabled");
    assert.include(preferences, "host-bridge-pin-port-enabled");
    assert.include(preferences, "host-bridge-pinned-port");
    assert.include(preferences, "host-bridge-show-endpoint");
    assert.include(preferences, "host-bridge-rotate-token");
    assert.include(preferences, "host-bridge-install-cli");
    assert.notInclude(preferences, "host-bridge-custom-cli");

    const hooks = fs.readFileSync("src/hooks.ts", "utf8");
    assert.include(hooks, "startHostBridgeSupervisor");
    assert.include(hooks, "stopHostBridgeSupervisor");
    assert.include(hooks, "setHostBridgePinPort");
  });
});
