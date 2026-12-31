import { assert } from "chai";
import { SkillRunnerClient } from "../../src/providers/skillrunner/client";
import type {
  ProviderExecutionResult,
  SkillRunnerHttpStepsRequest,
} from "../../src/providers/contracts";

function createJsonResponse(payload: unknown, status = 200): Response {
  const text = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "ERROR",
    text: async () => text,
  } as Response;
}

describe("skillrunner client: workflow delivery", function () {
  it("keeps the run credential out of echoed create errors", async function () {
    const token = "zbrw1." + "1".repeat(48);
    const client = new SkillRunnerClient({
      baseUrl: "http://127.0.0.1:8030",
      fetchImpl: async () =>
        createJsonResponse({ detail: { input: token } }, 422),
    });
    const error = await client
      .executeSkillRunnerJob(
        {
          kind: "skillrunner.job.v1",
          skill_id: "fixture",
          skill_source: "installed",
          input: {},
          runtime_options: { env: { ZOTERO_BRIDGE_TOKEN: token } },
        },
        {},
      )
      .catch((caught) => caught);
    assert.equal(error.status, 422);
    assert.notInclude(error.message, token);
    assert.notInclude(JSON.stringify(error.body), token);
  });

  it("delivers a created run terminal snapshot without fetching result or bundle", async function () {
    const paths: string[] = [];
    let delivered:
      | {
          requestId: string;
          status: "succeeded" | "failed" | "canceled";
          responseJson?: unknown;
        }
      | undefined;
    const deliveredResult: ProviderExecutionResult = {
      status: "succeeded",
      requestId: "req-delivered",
      fetchType: "result",
      resultJson: { delivered: true },
    };
    const client = new SkillRunnerClient({
      baseUrl: "http://127.0.0.1:8030",
      fetchImpl: async (url) => {
        const path = new URL(url).pathname;
        paths.push(path);
        if (path === "/v1/jobs") {
          return createJsonResponse({ request_id: "req-delivered" });
        }
        if (path === "/v1/jobs/req-delivered") {
          return createJsonResponse({
            request_id: "req-delivered",
            status: "succeeded",
            outcome: "complete",
          });
        }
        return createJsonResponse({ error: "unexpected route" }, 404);
      },
    });
    const request: SkillRunnerHttpStepsRequest = {
      kind: "http.steps",
      poll: { interval_ms: 0 },
      steps: [
        {
          id: "create",
          request: { method: "POST", path: "/v1/jobs", json: {} },
          extract: { request_id: "$.request_id" },
        },
        {
          id: "poll",
          request: { method: "GET", path: "/v1/jobs/{request_id}" },
        },
      ],
    };

    const result = await client.executeHttpSteps(request, {
      workflowDelivery: async (snapshot) => {
        delivered = snapshot;
        return deliveredResult;
      },
    });

    assert.strictEqual(result, deliveredResult);
    assert.deepEqual(delivered, {
      requestId: "req-delivered",
      status: "succeeded",
      responseJson: {
        request_id: "req-delivered",
        status: "succeeded",
        outcome: "complete",
        fetch_type: "result",
      },
    });
    assert.deepEqual(paths, ["/v1/jobs", "/v1/jobs/req-delivered"]);
  });

  it("delivers failed and canceled existing-run terminals before returning", async function () {
    for (const status of ["failed", "canceled"] as const) {
      const deliveredStatuses: string[] = [];
      const client = new SkillRunnerClient({
        baseUrl: "http://127.0.0.1:8030",
        fetchImpl: async () =>
          createJsonResponse({
            request_id: "req-existing",
            status,
            error: status === "failed" ? "backend failed" : undefined,
          }),
      });

      const result = await client.settleExistingRun(
        {
          requestId: "req-existing",
          fetchType: "result",
        },
        {
          workflowDelivery: async ({ status: deliveredStatus }) => {
            deliveredStatuses.push(deliveredStatus);
            return {
              status: deliveredStatus,
              requestId: "req-existing",
              fetchType: "result",
              error: "settled by workflow",
            } as ProviderExecutionResult;
          },
        },
      );

      assert.deepEqual(deliveredStatuses, [status]);
      assert.equal(result.status, status);
      assert.equal((result as { error?: string }).error, "settled by workflow");
    }
  });

  it("keeps waiting terminals deferred and rejects missing settlement without delivery", async function () {
    let deliveryCalls = 0;
    const client = new SkillRunnerClient({
      baseUrl: "http://127.0.0.1:8030",
      fetchImpl: async (url) =>
        createJsonResponse(
          url.endsWith("/v1/jobs")
            ? { request_id: "req-waiting" }
            : { status: "waiting_user" },
        ),
    });
    const steps = [
      {
        id: "create",
        request: { method: "POST", path: "/v1/jobs", json: {} },
        extract: { request_id: "$.request_id" },
      },
      {
        id: "poll",
        request: { method: "GET", path: "/v1/jobs/{request_id}" },
      },
    ];

    const result = await client.executeHttpSteps(
      { kind: "http.steps", steps },
      {
        workflowDelivery: async () => {
          deliveryCalls += 1;
          throw new Error("waiting status must stay deferred");
        },
      },
    );

    assert.equal(result.status, "deferred");
    assert.equal(deliveryCalls, 0);
    const missingSettlementError = await client
      .executeHttpSteps({
        kind: "http.steps",
        steps: [steps[0], steps[1]],
      })
      .catch((error: unknown) => error);
    assert.instanceOf(missingSettlementError, Error);
    assert.match(
      (missingSettlementError as Error).message,
      /missing terminal fetch step/,
    );
  });
});
