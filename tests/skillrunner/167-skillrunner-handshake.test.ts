import { assert } from "chai";
import type { BackendInstance } from "../../src/backends/types";
import { DEFAULT_BACKEND_TYPE } from "../../src/config/defaults";
import {
  assertSkillRunnerBackendSupportsProtocol,
  resetSkillRunnerHandshakeCacheForTests,
  resolveRequiredSkillRunnerProtocolForExecution,
  resolveSkillRunnerBackendCapabilities,
} from "../../src/modules/skillRunner/connection/skillRunnerHandshake";
import {
  createLegacySkillRunnerCapabilities,
  resolveSkillRunnerInteractionFileCapability,
  SKILLRUNNER_INTERACTION_FILES_PROTOCOL,
  SKILLRUNNER_JOB_PROTOCOL,
  SKILLRUNNER_SEQUENCE_PROTOCOL,
  SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
  type SkillRunnerBackendCapabilities,
  type SkillRunnerHandshakeProtocolSupport,
} from "../../src/modules/skillRunner/connection/skillRunnerHandshakeProtocol";
import {
  resetSkillRunnerConnectionGovernorForTests,
  runSkillRunnerConnection,
  type SkillRunnerConnectionLane,
} from "../../src/modules/skillRunner/connection/skillRunnerConnectionGovernor";
import { SkillRunnerHttpError } from "../../src/providers/skillrunner/errors";
import type { SkillRunnerManagementClient } from "../../src/providers/skillrunner/managementClient";
import { SkillRunnerProvider } from "../../src/providers/skillrunner/provider";
import type { Provider } from "../../src/providers/types";
import {
  applySkillRunnerRunEvent,
  buildSkillRunnerRunKey,
  resetSkillRunnerRunStoreForTests,
} from "../../src/modules/skillRunner/run/skillRunnerRunStore";
import { getHostBridgeToken } from "../../src/modules/hostBridge/server/hostBridgeAuth";
import {
  configureHostBridgeServerForTests,
  resetHostBridgeServerForTests,
} from "../../src/modules/hostBridge/server/hostBridgeServer";

function backend(args?: Partial<BackendInstance>): BackendInstance {
  return {
    id: "backend-handshake",
    type: DEFAULT_BACKEND_TYPE,
    baseUrl: "http://127.0.0.1:8030",
    enabled: true,
    ...args,
  };
}

function remoteCapabilities(
  protocols: Record<string, SkillRunnerHandshakeProtocolSupport>,
): SkillRunnerBackendCapabilities {
  return {
    source: "remote",
    backend: {
      name: "Skill-Runner",
      version: "0.7.3",
    },
    protocols,
  };
}

describe("skillrunner handshake capabilities", function () {
  afterEach(function () {
    resetSkillRunnerHandshakeCacheForTests();
    resetSkillRunnerConnectionGovernorForTests();
  });

  it("resolves remote capabilities and caches by backend id plus baseUrl", async function () {
    let handshakeCount = 0;
    const client = {
      handshake: async () => {
        handshakeCount += 1;
        return remoteCapabilities({
          [SKILLRUNNER_JOB_PROTOCOL]: {
            supported: true,
          },
        });
      },
    } as unknown as SkillRunnerManagementClient;
    const firstBackend = backend();
    const first = await resolveSkillRunnerBackendCapabilities({
      backend: firstBackend,
      client,
    });
    const second = await resolveSkillRunnerBackendCapabilities({
      backend: firstBackend,
      client,
    });
    const third = await resolveSkillRunnerBackendCapabilities({
      backend: backend({ baseUrl: "http://127.0.0.1:8031" }),
      client,
    });

    assert.equal(first.source, "remote");
    assert.equal(second.source, "remote");
    assert.equal(third.source, "remote");
    assert.equal(handshakeCount, 2);
  });

  it("uses legacy capabilities when handshake endpoint is missing but ping is reachable", async function () {
    let probeCount = 0;
    const client = {
      handshake: async () => {
        throw new SkillRunnerHttpError({
          message: "missing",
          status: 404,
          path: "/v1/system/handshake",
        });
      },
      probeReachability: async () => {
        probeCount += 1;
      },
    } as unknown as SkillRunnerManagementClient;

    const capabilities = await resolveSkillRunnerBackendCapabilities({
      backend: backend(),
      client,
    });

    assert.equal(probeCount, 1);
    assert.equal(capabilities.source, "legacy-fallback");
    assert.equal(
      capabilities.protocols[SKILLRUNNER_JOB_PROTOCOL]?.supported,
      true,
    );
    assert.equal(
      capabilities.protocols[SKILLRUNNER_SEQUENCE_PROTOCOL]?.supported,
      false,
    );
    assert.equal(
      capabilities.protocols[SKILLRUNNER_INTERACTION_FILES_PROTOCOL]?.supported,
      false,
    );
  });

  it("applies lower remote interaction-file limits and plugin ceilings", function () {
    const capability = resolveSkillRunnerInteractionFileCapability(
      remoteCapabilities({
        [SKILLRUNNER_INTERACTION_FILES_PROTOCOL]: {
          supported: true,
          max_files: 3,
          max_file_bytes: 1024,
          max_total_bytes: 2048,
        },
      }),
    );

    assert.deepEqual(capability, {
      supported: true,
      maxFiles: 3,
      maxFileBytes: 1024,
      maxTotalBytes: 2048,
    });
  });

  it("uses the requested lane for legacy reachability fallback", async function () {
    let probeLane: SkillRunnerConnectionLane | undefined;
    const client = {
      handshake: async () => {
        throw new SkillRunnerHttpError({
          message: "missing",
          status: 404,
          path: "/v1/system/handshake",
        });
      },
      probeReachability: async (options?: {
        lane?: SkillRunnerConnectionLane;
      }) => {
        probeLane = options?.lane;
      },
    } as unknown as SkillRunnerManagementClient;

    const capabilities = await resolveSkillRunnerBackendCapabilities({
      backend: backend(),
      client,
      requestOptions: {
        lane: "submit",
      },
    });

    assert.equal(capabilities.source, "legacy-fallback");
    assert.equal(probeLane, "submit");
  });

  it("does not convert auth failures into legacy capabilities", async function () {
    let probeCount = 0;
    const client = {
      handshake: async () => {
        throw new SkillRunnerHttpError({
          message: "unauthorized",
          status: 401,
          path: "/v1/system/handshake",
        });
      },
      probeReachability: async () => {
        probeCount += 1;
      },
    } as unknown as SkillRunnerManagementClient;

    let thrown: unknown;
    try {
      await resolveSkillRunnerBackendCapabilities({
        backend: backend(),
        client,
      });
    } catch (error) {
      thrown = error;
    }

    assert.instanceOf(thrown, SkillRunnerHttpError);
    assert.equal(probeCount, 0);
  });

  it("maps current sequence execution to the job protocol requirement", function () {
    assert.equal(
      resolveRequiredSkillRunnerProtocolForExecution({
        requestKind: SKILLRUNNER_SEQUENCE_PROTOCOL,
      }),
      SKILLRUNNER_JOB_PROTOCOL,
    );
  });

  it("fails preflight when a required protocol is unsupported", function () {
    const capabilities = createLegacySkillRunnerCapabilities();

    assert.throws(
      () =>
        assertSkillRunnerBackendSupportsProtocol({
          backend: backend(),
          capabilities,
          protocolId: SKILLRUNNER_SEQUENCE_PROTOCOL,
        }),
      /不支持该执行协议/,
    );
  });

  it("blocks provider submission before creating a job when job protocol is unsupported", async function () {
    const runtime = globalThis as { fetch?: typeof fetch };
    const originalFetch = runtime.fetch;
    const calls: Array<{ url: string; method: string }> = [];
    runtime.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method || "GET");
      calls.push({ url, method });
      if (url.endsWith("/v1/system/handshake")) {
        return new Response(
          JSON.stringify({
            schema: "zotero-agents.skillrunner-handshake.response.v1",
            backend: {
              name: "Skill-Runner",
              version: "0.7.3",
            },
            protocols: {
              [SKILLRUNNER_JOB_PROTOCOL]: {
                supported: false,
              },
              [SKILLRUNNER_SEQUENCE_PROTOCOL]: {
                supported: false,
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      return new Response(JSON.stringify({ request_id: "unexpected" }), {
        status: 200,
        headers: {
          "content-type": "application/json",
        },
      });
    }) as typeof fetch;
    try {
      const provider = new SkillRunnerProvider();
      let thrown: unknown;
      try {
        await provider.execute({
          requestKind: SKILLRUNNER_JOB_PROTOCOL,
          backend: backend({
            id: "backend-provider-preflight",
            baseUrl: "http://127.0.0.1:8032",
          }),
          request: {
            kind: SKILLRUNNER_JOB_PROTOCOL,
            skill_id: "example",
            input: {},
          },
        });
      } catch (error) {
        thrown = error;
      }

      assert.instanceOf(thrown, Error);
      assert.match(String((thrown as Error).message), /不支持该执行协议/);
      assert.deepEqual(
        calls.map((entry) => `${entry.method} ${new URL(entry.url).pathname}`),
        ["POST /v1/system/handshake"],
      );
    } finally {
      runtime.fetch = originalFetch;
    }
  });

  it("allows provider job submission when job protocol is supported", async function () {
    const runtime = globalThis as { fetch?: typeof fetch };
    const originalFetch = runtime.fetch;
    const calls: Array<{ url: string; method: string }> = [];
    runtime.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method || "GET");
      const pathname = new URL(url).pathname;
      calls.push({ url, method });
      if (pathname === "/v1/system/handshake") {
        return new Response(
          JSON.stringify({
            schema: "zotero-agents.skillrunner-handshake.response.v1",
            backend: {
              name: "Skill-Runner",
              version: "0.7.3",
            },
            protocols: {
              [SKILLRUNNER_JOB_PROTOCOL]: {
                supported: true,
              },
              [SKILLRUNNER_SEQUENCE_PROTOCOL]: {
                supported: false,
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      if (pathname === "/v1/jobs" && method === "POST") {
        return new Response(JSON.stringify({ request_id: "job-1" }), {
          status: 200,
          headers: {
            "content-type": "application/json",
          },
        });
      }
      if (pathname === "/v1/jobs/job-1") {
        return new Response(
          JSON.stringify({
            request_id: "job-1",
            status: "succeeded",
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      if (pathname === "/v1/jobs/job-1/result") {
        return new Response(
          JSON.stringify({
            request_id: "job-1",
            result: {
              status: "success",
              data: {
                ok: true,
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      return new Response(JSON.stringify({ error: "unexpected" }), {
        status: 404,
        headers: {
          "content-type": "application/json",
        },
      });
    }) as typeof fetch;
    try {
      const provider: Provider = new SkillRunnerProvider();
      let prepareCalls = 0;
      const result = await provider.execute({
        requestKind: SKILLRUNNER_JOB_PROTOCOL,
        backend: backend({
          id: "backend-provider-supported",
          baseUrl: "http://127.0.0.1:8033",
        }),
        request: {
          kind: SKILLRUNNER_JOB_PROTOCOL,
          skill_id: "example",
          skill_source: "installed",
          fetch_type: "result",
          input: {},
        },
        orchestrationContext: {
          workflowId: "legacy-workflow",
          workflowRunId: "legacy-run",
          jobId: "legacy-job",
          prepareWorkflowExecution: async () => {
            prepareCalls += 1;
            return "must-not-prepare";
          },
        },
      });

      assert.equal(result.status, "succeeded");
      assert.equal(result.requestId, "job-1");
      assert.equal(prepareCalls, 0);
      assert.deepEqual(
        calls.map((entry) => `${entry.method} ${new URL(entry.url).pathname}`),
        [
          "POST /v1/system/handshake",
          "POST /v1/jobs",
          "GET /v1/jobs/job-1",
          "GET /v1/jobs/job-1/result",
        ],
      );
    } finally {
      runtime.fetch = originalFetch;
    }
  });

  it("submits workflow delivery jobs with run-scoped Host Bridge context", async function () {
    const runtime = globalThis as { fetch?: typeof fetch };
    const originalFetch = runtime.fetch;
    const calls: Array<{ pathname: string; method: string; body?: any }> = [];
    const backendId = "backend-provider-workflow-delivery";
    const workflowRunId = "workflow-run-delivery";
    const jobId = "workflow-job-delivery";
    const runKey = buildSkillRunnerRunKey({ workflowRunId, jobId });
    const executionRef = "host-execution-ref";
    const token = getHostBridgeToken();
    configureHostBridgeServerForTests({ token });
    applySkillRunnerRunEvent({
      type: "submit.local_created",
      init: {
        backendId,
        workflowId: "delivery-workflow",
        workflowRunId,
        jobId,
        taskName: "Workflow delivery",
      },
    });
    runtime.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const pathname = new URL(String(input)).pathname;
      const method = String(init?.method || "GET");
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ pathname, method, body });
      if (pathname === "/v1/system/handshake") {
        return new Response(
          JSON.stringify({
            schema: "zotero-agents.skillrunner-handshake.response.v1",
            backend: { name: "Skill-Runner", version: "0.7.3" },
            protocols: {
              [SKILLRUNNER_JOB_PROTOCOL]: { supported: true },
              [SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL]: { supported: true },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (pathname === "/v1/jobs" && method === "POST") {
        return new Response(JSON.stringify({ request_id: "job-delivery" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (pathname === "/v1/jobs/job-delivery") {
        return new Response(
          JSON.stringify({
            request_id: "job-delivery",
            status: "waiting_user",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ error: "unexpected route" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    try {
      const provider: Provider = new SkillRunnerProvider();
      const result = await provider.execute({
        requestKind: SKILLRUNNER_JOB_PROTOCOL,
        backend: backend({ id: backendId, baseUrl: "http://127.0.0.1:8034" }),
        request: {
          kind: SKILLRUNNER_JOB_PROTOCOL,
          skill_id: "example",
          skill_source: "installed",
          input: {},
          runtime_options: { execution_mode: "auto" },
        },
        orchestrationContext: {
          workflowId: "delivery-workflow",
          workflowRunId,
          jobId,
          prepareWorkflowExecution: async () => executionRef,
        },
      });

      assert.equal(result.status, "deferred");
      const post = calls.find(
        (call) => call.pathname === "/v1/jobs" && call.method === "POST",
      );
      assert.exists(post);
      assert.deepEqual(post!.body.runtime_options.workflow_delivery, {
        protocol: SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
        execution_ref: executionRef,
      });
      assert.equal(post!.body.runtime_options.no_cache, true);
      assert.deepEqual(
        JSON.parse(post!.body.runtime_options.env.ZOTERO_BRIDGE_SCOPE),
        {
          kind: "skillrunner-run",
          frontendScopeId: runKey,
        },
      );
      assert.notEqual(
        post!.body.runtime_options.env.ZOTERO_BRIDGE_TOKEN,
        token,
      );
      assert.deepEqual(
        calls.map(({ pathname, method }) => `${method} ${pathname}`),
        [
          "POST /v1/system/handshake",
          "POST /v1/jobs",
          "GET /v1/jobs/job-delivery",
        ],
      );
    } finally {
      runtime.fetch = originalFetch;
      resetSkillRunnerRunStoreForTests();
      resetHostBridgeServerForTests();
    }
  });

  it("rechecks delivery support before creating a managed successor", async function () {
    const target = backend({ id: "delivery-downgrade" });
    const advertised = (supported: boolean) => ({
      [SKILLRUNNER_JOB_PROTOCOL]: { supported: true },
      [SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL]: { supported },
    });
    await resolveSkillRunnerBackendCapabilities({
      backend: target,
      client: {
        handshake: async () => remoteCapabilities(advertised(true)),
      } as unknown as SkillRunnerManagementClient,
    });

    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = async (input) => {
      calls.push(new URL(String(input)).pathname);
      return Response.json({
        schema: "zotero-agents.skillrunner-handshake.response.v1",
        protocols: advertised(false),
      });
    };
    try {
      const error = await new SkillRunnerProvider()
        .execute({
          requestKind: SKILLRUNNER_JOB_PROTOCOL,
          backend: target,
          request: {
            kind: SKILLRUNNER_JOB_PROTOCOL,
            skill_id: "example",
            skill_source: "installed",
            input: {},
          },
          orchestrationContext: {
            requireSkillRunnerWorkflowDelivery: true,
            prepareWorkflowExecution: async () => {
              throw new Error("unexpected assignment");
            },
          },
        })
        .catch((caught) => caught);
      assert.instanceOf(error, Error);
      assert.include(error.message, SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL);
      assert.deepEqual(calls, ["/v1/system/handshake"]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps provider preflight handshake on the submit lane while the backend has active work", async function () {
    const runtime = globalThis as { fetch?: typeof fetch };
    const originalFetch = runtime.fetch;
    const calls: Array<{ url: string; method: string }> = [];
    let releaseBackground!: () => void;
    const backgroundStarted = new Promise<void>((resolve) => {
      const backgroundTask = runSkillRunnerConnection({
        backendId: "backend-provider-busy",
        lane: "background",
        operation: "GET /v1/jobs/job-background/events/history",
        task: async () => {
          resolve();
          await new Promise<void>((release) => {
            releaseBackground = release;
          });
        },
      });
      backgroundTask.catch(() => undefined);
    });
    await backgroundStarted;

    runtime.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method || "GET");
      const pathname = new URL(url).pathname;
      calls.push({ url, method });
      if (pathname === "/v1/system/handshake") {
        return new Response(
          JSON.stringify({
            schema: "zotero-agents.skillrunner-handshake.response.v1",
            backend: {
              name: "Skill-Runner",
              version: "0.7.3",
            },
            protocols: {
              [SKILLRUNNER_JOB_PROTOCOL]: {
                supported: true,
              },
              [SKILLRUNNER_SEQUENCE_PROTOCOL]: {
                supported: false,
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      if (pathname === "/v1/jobs" && method === "POST") {
        releaseBackground();
        return new Response(JSON.stringify({ request_id: "job-busy" }), {
          status: 200,
          headers: {
            "content-type": "application/json",
          },
        });
      }
      if (pathname === "/v1/jobs/job-busy") {
        return new Response(
          JSON.stringify({
            request_id: "job-busy",
            status: "succeeded",
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      if (pathname === "/v1/jobs/job-busy/result") {
        return new Response(
          JSON.stringify({
            request_id: "job-busy",
            result: {
              status: "success",
              data: {
                ok: true,
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
      return new Response(JSON.stringify({ error: "unexpected" }), {
        status: 404,
        headers: {
          "content-type": "application/json",
        },
      });
    }) as typeof fetch;
    try {
      const provider = new SkillRunnerProvider();
      const result = await provider.execute({
        requestKind: SKILLRUNNER_JOB_PROTOCOL,
        backend: backend({
          id: "backend-provider-busy",
          baseUrl: "http://127.0.0.1:8034",
        }),
        request: {
          kind: SKILLRUNNER_JOB_PROTOCOL,
          skill_id: "example",
          skill_source: "installed",
          fetch_type: "result",
          input: {},
        },
      });

      assert.equal(result.status, "succeeded");
      assert.deepEqual(
        calls
          .slice(0, 2)
          .map((entry) => `${entry.method} ${new URL(entry.url).pathname}`),
        ["POST /v1/system/handshake", "POST /v1/jobs"],
      );
    } finally {
      releaseBackground();
      runtime.fetch = originalFetch;
    }
  });
});
