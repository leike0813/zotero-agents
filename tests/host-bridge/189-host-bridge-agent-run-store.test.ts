import { assert } from "chai";
import {
  deletePluginTaskContextEntry,
  resetPluginStateStoreForTests,
  upsertPluginTaskContextEntry,
} from "../../src/modules/pluginStateStore";
import {
  acquireHostBridgeAgentRunApplyLease,
  createHostBridgeAgentRunRecord,
  finishHostBridgeAgentRunRecord,
  getHostBridgeAgentRunApplyReceipt,
  getHostBridgeAgentRunRecord,
  hostBridgeAgentRunStoreInternalsForTests,
  projectAcceptedAgentBatch,
  recordHostBridgeAgentRunApplyReceipt,
  recoverHostBridgeAgentRunStoreAfterRestart,
  resetHostBridgeAgentRunStoreForTests,
  resumeAcceptedHostBridgeAgentRunRecord,
  resolveAcceptedAgentBatchStep,
  sealHostBridgeAgentRunRecord,
  type HostBridgeAgentRunPreparedRequest,
} from "../../src/modules/hostBridge/workflow/hostBridgeWorkflowAgentRunStore";
import { openWorkflowAgentExecution } from "../../src/modules/workflowExecution/workflowAgentExecution";

type ApplyStatus =
  | "succeeded"
  | "failed"
  | "canceled"
  | "outcome_unknown"
  | "repair_required";

const permission = {
  outcome: "approved" as const,
  requestId: "permission-1",
  channel: "global" as const,
};

const EXECUTION_DOMAIN = "workflow-agent-execution.v1";

function preparedRequest(
  id: string,
  index: number,
  options: { bound?: boolean; executionRef?: string } = {},
): HostBridgeAgentRunPreparedRequest {
  return {
    agentRequestId: id,
    requestIndex: index,
    namespace: `namespace-${index}`,
    resultJsonPath: `result/${index}/result.json`,
    bundlePath: `bundle/${index}/run_bundle.zip`,
    request: { index },
    ...(options.bound
      ? { definitionBinding: { workflowId: "covered-test" } as never }
      : {}),
    ...(options.executionRef ? { executionRef: options.executionRef } : {}),
  };
}

function acceptedBatch(ids: string[]) {
  return {
    identities: Object.fromEntries(ids.map((id) => [id, `identity:${id}`])),
    paths: Object.fromEntries(ids.map((id) => [id, `/staged/${id}.zip`])),
    permission,
    appliedAt: "2026-12-02T00:00:00.000Z",
  };
}

async function writeExecutionReceipt(
  executionRef: string,
  status: ApplyStatus,
  diagnostic?: string,
) {
  const execution = openWorkflowAgentExecution({
    executionRef,
    authorize: async () => ({}),
    prepare: async (input: { id: string }) => ({
      identity: input.id,
      resource: input,
      discard: async () => undefined,
    }),
    apply: async () => ({ status, diagnostic }),
  });
  await execution.submitResult({ id: executionRef });
  await execution.waitForProcessing();
}

async function writeAcceptedExecutionReceipt(executionRef: string) {
  const execution = openWorkflowAgentExecution({
    executionRef,
    authorize: async (action) => {
      if (action === "apply") {
        throw new Error("Explicit recovery authorization is required");
      }
      return {};
    },
    prepare: async (input: { id: string }) => ({
      identity: input.id,
      resource: input,
      discard: async () => undefined,
    }),
    apply: async () => ({ status: "succeeded" as const }),
  });
  await execution.submitResult({ id: executionRef });
  assert.equal(
    (await execution.waitForProcessing())?.status,
    "accepted",
    "apply authorization must fail before an effect is attempted",
  );
}

function createAcceptedRun(ids: string[]) {
  const record = createHostBridgeAgentRunRecord({
    workflowId: "workflow-1",
    selection: { kind: "none" },
    requests: ids.map((id, index) =>
      preparedRequest(id, index, { bound: true }),
    ),
  });
  assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
  assert.isOk(
    sealHostBridgeAgentRunRecord(
      record.agentRunId,
      undefined,
      acceptedBatch(ids),
    ),
  );
  return record;
}

describe("Host Bridge agent-run store", function () {
  beforeEach(function () {
    resetPluginStateStoreForTests();
    resetHostBridgeAgentRunStoreForTests();
  });

  it("persists DTO additions and stamps bound execution refs without mutating callers", function () {
    const bound = preparedRequest("req-bound", 0, {
      bound: true,
      executionRef: "caller-value",
    });
    const legacy = preparedRequest("req-legacy", 1, {
      executionRef: "legacy-ref",
    });
    const inputFiles = [
      {
        sourcePath: "/private/host/input.pdf",
        bundlePath: "agent-run/input.pdf",
        sha256: "sha256:input",
      },
    ];
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      executionOwner: "owner-1",
      inputFiles,
      requests: [bound, legacy],
    });

    assert.equal(record.executionOwner, "owner-1");
    assert.deepEqual(record.inputFiles, inputFiles);
    assert.notProperty(record.requests[0], "inputFiles");
    assert.notProperty(record.requests[1], "inputFiles");
    assert.equal(record.requests[0].definitionBinding, bound.definitionBinding);
    assert.equal(
      record.requests[0].executionRef,
      `${record.agentRunId}/req-bound`,
    );
    assert.equal(record.requests[1].executionRef, "legacy-ref");
    assert.equal(bound.executionRef, "caller-value");
    assert.notProperty(legacy, "definitionBinding");

    const persisted = getHostBridgeAgentRunRecord(record.agentRunId);
    assert.equal(persisted?.executionOwner, "owner-1");
    assert.deepEqual(persisted?.inputFiles, inputFiles);
    assert.equal(
      persisted?.requests[0].executionRef,
      `${record.agentRunId}/req-bound`,
    );
  });

  it("atomically seals receipt and accepted batch and rejects stale receipt writes", function () {
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [preparedRequest("req-1", 0, { bound: true })],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    const sealed = sealHostBridgeAgentRunRecord(
      record.agentRunId,
      {
        agentRunId: record.agentRunId,
        workflowId: record.workflowId,
        status: "applying",
        stateChange: "unchanged",
        handleConsumption: "consumed",
        recoverable: false,
        results: [{ agentRequestId: "req-1", status: "pending" }],
      },
      acceptedBatch(["req-1"]),
    );
    assert.equal(sealed?.state, "applying");
    assert.equal(sealed?.applyReceipt?.status, "applying");
    assert.deepEqual(sealed?.acceptedBatch?.identities, {
      "req-1": "identity:req-1",
    });
    assert.deepEqual(sealed?.acceptedBatch?.paths, {
      "req-1": "/staged/req-1.zip",
    });

    const finished = finishHostBridgeAgentRunRecord({
      agentRunId: record.agentRunId,
      outcome: "outcome_unknown",
      receipt: {
        agentRunId: record.agentRunId,
        workflowId: record.workflowId,
        status: "outcome_unknown",
        stateChange: "unknown",
        handleConsumption: "consumed",
        recoverable: false,
        results: [{ agentRequestId: "req-1", status: "unknown" }],
      },
    });
    assert.equal(finished?.state, "outcome_unknown");
    assert.equal(finished?.outcome, "outcome_unknown");
    assert.equal(finished?.applyReceipt?.status, "outcome_unknown");
    assert.isNull(
      recordHostBridgeAgentRunApplyReceipt(record.agentRunId, {
        agentRunId: record.agentRunId,
        workflowId: record.workflowId,
        status: "applying",
        stateChange: "unknown",
        handleConsumption: "consumed",
        recoverable: false,
        results: [],
      }),
    );
    assert.equal(
      getHostBridgeAgentRunApplyReceipt(record.agentRunId)?.status,
      "outcome_unknown",
    );
  });

  it("retains preflight, applying, and unknown recovery records past retention", function () {
    const preflight = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(preflight.agentRunId));

    const applying = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(applying.agentRunId));
    assert.isOk(sealHostBridgeAgentRunRecord(applying.agentRunId));

    hostBridgeAgentRunStoreInternalsForTests.cleanupRetained(
      Date.now() + hostBridgeAgentRunStoreInternalsForTests.RETENTION_MS + 1,
    );
    assert.equal(
      getHostBridgeAgentRunRecord(preflight.agentRunId)?.state,
      "preflighting",
    );
    assert.equal(
      getHostBridgeAgentRunRecord(applying.agentRunId)?.state,
      "applying",
    );

    recoverHostBridgeAgentRunStoreAfterRestart();
    assert.equal(
      getHostBridgeAgentRunRecord(applying.agentRunId)?.state,
      "outcome_unknown",
    );

    const partial = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [
        preparedRequest("req-known", 0, { bound: true }),
        preparedRequest("req-unknown", 1, { bound: true }),
      ],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(partial.agentRunId));
    assert.isOk(
      sealHostBridgeAgentRunRecord(
        partial.agentRunId,
        undefined,
        acceptedBatch(["req-known", "req-unknown"]),
      ),
    );
    assert.isOk(
      finishHostBridgeAgentRunRecord({
        agentRunId: partial.agentRunId,
        outcome: "partial",
        receipt: {
          agentRunId: partial.agentRunId,
          workflowId: partial.workflowId,
          status: "partial",
          stateChange: "changed",
          handleConsumption: "consumed",
          recoverable: false,
          results: [
            { agentRequestId: "req-known", status: "succeeded" },
            { agentRequestId: "req-unknown", status: "unknown" },
          ],
        },
        batchResult: {
          agentRunId: partial.agentRunId,
          workflowId: partial.workflowId,
          appliedAt: "2026-12-02T00:00:00.000Z",
          permission,
          summary: { total: 2, succeeded: 1, failed: 1 },
          results: [],
          warnings: [],
          stateChange: "changed",
          handleConsumption: "consumed",
        },
      }),
    );
    hostBridgeAgentRunStoreInternalsForTests.cleanupRetained(
      Date.now() + hostBridgeAgentRunStoreInternalsForTests.RETENTION_MS + 1,
    );
    assert.equal(
      getHostBridgeAgentRunRecord(partial.agentRunId)?.state,
      "partial",
    );
  });

  it("projects representative recovered batch outcomes without replaying effects", async function () {
    const cases = [
      {
        label: "all succeeded",
        statuses: ["succeeded", "succeeded"] as const,
        expected: "succeeded" as const,
        batchResult: true,
      },
      {
        label: "known mixed facts",
        statuses: ["succeeded", "failed"] as const,
        expected: "partial" as const,
        batchResult: true,
      },
      {
        label: "known failure",
        statuses: ["failed"] as const,
        expected: "failed" as const,
        batchResult: true,
      },
      {
        label: "accepted without an effect",
        statuses: ["accepted"] as const,
        expected: "outcome_unknown" as const,
        batchResult: false,
      },
    ];

    for (const [caseIndex, testCase] of cases.entries()) {
      const ids = testCase.statuses.map(
        (_status, index) => `req-${caseIndex}-${index}`,
      );
      const record = createAcceptedRun(ids);
      for (const [index, status] of testCase.statuses.entries()) {
        const executionRef = record.requests[index].executionRef!;
        if (status === "accepted") {
          await writeAcceptedExecutionReceipt(executionRef);
        } else {
          await writeExecutionReceipt(
            executionRef,
            status,
            status === "failed" ? "apply failed" : undefined,
          );
        }
      }

      recoverHostBridgeAgentRunStoreAfterRestart();
      const recovered = getHostBridgeAgentRunRecord(record.agentRunId);
      assert.equal(recovered?.state, testCase.expected, testCase.label);
      assert.equal(recovered?.outcome, testCase.expected, testCase.label);
      assert.deepEqual(
        recovered?.acceptedBatch?.identities,
        Object.fromEntries(ids.map((id) => [id, `identity:${id}`])),
        testCase.label,
      );
      assert.equal(
        recovered?.batchResult !== undefined,
        testCase.batchResult,
        testCase.label,
      );
      if (testCase.batchResult) {
        assert.deepEqual(
          recovered?.batchResult?.summary,
          {
            total: ids.length,
            succeeded: testCase.statuses.filter(
              (status) => status === "succeeded",
            ).length,
            failed: testCase.statuses.filter((status) => status !== "succeeded")
              .length,
          },
          testCase.label,
        );
      }
    }
  });

  it("preserves accepted rows as pending across restart and resumes only the sealed batch", async function () {
    const record = createAcceptedRun(["req-done", "req-accepted"]);
    await writeExecutionReceipt(record.requests[0].executionRef!, "succeeded");
    await writeAcceptedExecutionReceipt(record.requests[1].executionRef!);
    recoverHostBridgeAgentRunStoreAfterRestart();
    const recovered = getHostBridgeAgentRunRecord(record.agentRunId)!;
    assert.equal(recovered.state, "partial");
    assert.deepEqual(
      recovered.applyReceipt?.results.map((row) => row.status),
      ["succeeded", "pending"],
    );

    deletePluginTaskContextEntry(
      EXECUTION_DOMAIN,
      record.requests[1].executionRef!,
    );
    const resolution = resolveAcceptedAgentBatchStep(
      getHostBridgeAgentRunRecord(record.agentRunId)!,
      "req-accepted",
    );
    assert.equal(resolution.status, "not_started");
    assert.equal(resolution.source, "applyReceipt");

    const resumed = resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId);
    assert.equal(resumed?.state, "applying");
    assert.isUndefined(resumed?.outcome);
    assert.isUndefined(resumed?.batchResult);
    assert.deepEqual(resumed?.acceptedBatch?.paths, {
      "req-done": "/staged/req-done.zip",
      "req-accepted": "/staged/req-accepted.zip",
    });
    assert.equal(resumed?.applyReceipt?.status, "applying");
    assert.equal(resumed?.applyReceipt?.results[0].status, "succeeded");
    assert.equal(resumed?.applyReceipt?.results[1].status, "pending");
    assert.isNull(resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId));
  });

  it("fails closed without a pending row or execution evidence", function () {
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [preparedRequest("req-no-evidence", 0, { bound: true })],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    const sealed = sealHostBridgeAgentRunRecord(
      record.agentRunId,
      undefined,
      acceptedBatch(["req-no-evidence"]),
    );
    assert.isOk(sealed);

    const initialResolution = resolveAcceptedAgentBatchStep(
      sealed!,
      "req-no-evidence",
    );
    assert.equal(initialResolution.status, "unknown");
    assert.equal(initialResolution.reason, "missing_evidence");

    recoverHostBridgeAgentRunStoreAfterRestart();
    const recovered = getHostBridgeAgentRunRecord(record.agentRunId)!;
    assert.equal(recovered.state, "outcome_unknown");
    assert.isUndefined(recovered.batchResult);
    const resolution = resolveAcceptedAgentBatchStep(
      recovered,
      "req-no-evidence",
    );
    assert.equal(resolution.status, "unknown");
    assert.equal(resolution.source, "applyReceipt");
    assert.deepEqual(
      projectAcceptedAgentBatch(recovered).applyReceipt.results.map(
        (row) => row.status,
      ),
      ["unknown"],
    );
    assert.isNull(resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId));
  });

  it("fails closed when an execution receipt cannot be read", function () {
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [preparedRequest("req-broken", 0, { bound: true })],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    const sealed = sealHostBridgeAgentRunRecord(
      record.agentRunId,
      undefined,
      acceptedBatch(["req-broken"]),
    );
    assert.isOk(sealed);
    const executionRef = record.requests[0].executionRef!;
    upsertPluginTaskContextEntry(EXECUTION_DOMAIN, {
      contextId: executionRef,
      requestId: executionRef,
      backendId: EXECUTION_DOMAIN,
      state: "corrupt",
      updatedAt: "2026-12-02T00:00:00.000Z",
      payload: "{",
    });

    const initialResolution = resolveAcceptedAgentBatchStep(
      sealed!,
      "req-broken",
    );
    assert.equal(initialResolution.status, "unknown");
    assert.equal(initialResolution.reason, "receipt_read_failed");

    recoverHostBridgeAgentRunStoreAfterRestart();
    const recovered = getHostBridgeAgentRunRecord(record.agentRunId)!;
    assert.equal(recovered.state, "outcome_unknown");
    assert.isUndefined(recovered.batchResult);
    assert.deepEqual(
      recovered.applyReceipt?.results.map((row) => row.status),
      ["unknown"],
    );
    const resolution = resolveAcceptedAgentBatchStep(recovered, "req-broken");
    assert.equal(resolution.status, "unknown");
    assert.equal(resolution.source, "applyReceipt");
    assert.isNull(resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId));
  });

  it("keeps aged historical terminal facts in projection and distinguishes unknown from never started", function () {
    const ids = [
      "req-succeeded",
      "req-failed",
      "req-reconcile",
      "req-not-started",
    ];
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: ids.map((id, index) =>
        preparedRequest(id, index, { bound: true }),
      ),
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    const sealed = sealHostBridgeAgentRunRecord(
      record.agentRunId,
      {
        agentRunId: record.agentRunId,
        workflowId: record.workflowId,
        status: "applying",
        stateChange: "changed",
        handleConsumption: "consumed",
        recoverable: false,
        results: [
          { agentRequestId: ids[0], status: "succeeded" },
          {
            agentRequestId: ids[1],
            status: "failed",
            error: "apply failed",
          },
          { agentRequestId: ids[2], status: "unknown" },
          { agentRequestId: ids[3], status: "pending" },
        ],
      },
      acceptedBatch(ids),
    );
    assert.isOk(sealed);

    assert.deepEqual(
      ids.map((id) => resolveAcceptedAgentBatchStep(sealed!, id).status),
      ["succeeded", "failed", "unknown", "not_started"],
    );

    const projection = projectAcceptedAgentBatch(sealed!);
    assert.equal(projection.outcome, "partial");
    assert.equal(projection.applyReceipt.stateChange, "changed");
    assert.deepEqual(
      projection.applyReceipt.results.map((row) => [
        row.agentRequestId,
        row.status,
      ]),
      [
        [ids[0], "succeeded"],
        [ids[1], "failed"],
        [ids[2], "unknown"],
        [ids[3], "pending"],
      ],
    );
    assert.deepEqual(projection.batchResult.summary, {
      total: 4,
      succeeded: 1,
      failed: 3,
    });
    assert.equal(projection.batchResult.results[1].error, "apply failed");
    assert.match(
      projection.batchResult.results[2].error || "",
      /manual reconciliation/,
    );
    assert.match(
      projection.batchResult.results[3].error || "",
      /has not started/,
    );

    assert.isOk(
      finishHostBridgeAgentRunRecord({
        agentRunId: record.agentRunId,
        outcome: "partial",
        receipt: {
          agentRunId: record.agentRunId,
          workflowId: record.workflowId,
          status: "partial",
          stateChange: "changed",
          handleConsumption: "consumed",
          recoverable: false,
          results: projection.applyReceipt.results
            .filter((row) => row.agentRequestId !== ids[3])
            .concat([
              {
                agentRequestId: ids[3],
                status: "pending",
              },
            ]),
        },
        batchResult: projection.batchResult,
      }),
    );
    hostBridgeAgentRunStoreInternalsForTests.cleanupRetained(
      Date.now() + hostBridgeAgentRunStoreInternalsForTests.RETENTION_MS + 1,
    );
    assert.equal(
      getHostBridgeAgentRunRecord(record.agentRunId)?.state,
      "partial",
    );
    const resumed = resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId);
    assert.equal(resumed?.state, "applying");
    assert.deepEqual(
      resumed?.applyReceipt?.results.map((row) => row.status),
      ["succeeded", "failed", "unknown", "pending"],
    );
  });

  it("does not resume historical failed or manual-review steps when no accepted or unstarted step exists", function () {
    const ids = ["req-succeeded", "req-failed", "req-reconcile"];
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: ids.map((id, index) =>
        preparedRequest(id, index, { bound: true }),
      ),
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    assert.isOk(
      sealHostBridgeAgentRunRecord(
        record.agentRunId,
        {
          agentRunId: record.agentRunId,
          workflowId: record.workflowId,
          status: "applying",
          stateChange: "changed",
          handleConsumption: "consumed",
          recoverable: false,
          results: [
            { agentRequestId: ids[0], status: "succeeded" },
            { agentRequestId: ids[1], status: "failed" },
            { agentRequestId: ids[2], status: "unknown" },
          ],
        },
        acceptedBatch(ids),
      ),
    );
    assert.isOk(
      finishHostBridgeAgentRunRecord({
        agentRunId: record.agentRunId,
        outcome: "partial",
        receipt: {
          agentRunId: record.agentRunId,
          workflowId: record.workflowId,
          status: "partial",
          stateChange: "changed",
          handleConsumption: "consumed",
          recoverable: false,
          results: [
            { agentRequestId: ids[0], status: "succeeded" },
            { agentRequestId: ids[1], status: "failed" },
            { agentRequestId: ids[2], status: "unknown" },
          ],
        },
      }),
    );

    const finished = getHostBridgeAgentRunRecord(record.agentRunId)!;
    assert.deepEqual(
      ids.map((id) => resolveAcceptedAgentBatchStep(finished, id).status),
      ["succeeded", "failed", "unknown"],
    );
    assert.isNull(resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId));
  });

  it("projects only sealed batch facts with caller diagnostics and warnings", async function () {
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [
        preparedRequest("req-succeeded", 0, { bound: true }),
        preparedRequest("req-unknown", 1, { bound: true }),
        preparedRequest("req-unsealed", 2, { bound: true }),
      ],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    const sealed = sealHostBridgeAgentRunRecord(
      record.agentRunId,
      undefined,
      acceptedBatch(["req-succeeded", "req-unknown"]),
    );
    assert.isOk(sealed);
    await writeExecutionReceipt(record.requests[0].executionRef!, "succeeded");
    await writeAcceptedExecutionReceipt(record.requests[1].executionRef!);

    const diagnostics = new Map([
      ["req-unknown", "live apply hook failed"],
      ["req-unsealed", "must not be projected"],
    ]);
    const warnings = ["batch warning"];
    const projection = projectAcceptedAgentBatch(
      sealed!,
      diagnostics,
      warnings,
    );

    assert.equal(projection.outcome, "partial");
    assert.equal(projection.applyReceipt.status, "partial");
    assert.equal(projection.applyReceipt.stateChange, "changed");
    assert.deepEqual(
      projection.applyReceipt.results.map((row) => [
        row.agentRequestId,
        row.status,
      ]),
      [
        ["req-succeeded", "succeeded"],
        ["req-unknown", "pending"],
      ],
    );
    assert.deepEqual(projection.batchResult.summary, {
      total: 2,
      succeeded: 1,
      failed: 1,
    });
    assert.equal(projection.batchResult.stateChange, "changed");
    assert.lengthOf(projection.batchResult.results, 2);
    assert.equal(
      projection.batchResult.results[1].error,
      "live apply hook failed",
    );
    assert.deepEqual(projection.batchResult.warnings, [
      "batch warning",
      "req-unknown: live apply hook failed",
    ]);
    assert.deepEqual(warnings, ["batch warning"]);
  });

  it("does not resume when only unsealed requests lack receipts", function () {
    const record = createHostBridgeAgentRunRecord({
      workflowId: "workflow-1",
      selection: { kind: "none" },
      requests: [
        preparedRequest("req-sealed", 0, { bound: true }),
        preparedRequest("req-unsealed", 1, { bound: true }),
      ],
    });
    assert.isOk(acquireHostBridgeAgentRunApplyLease(record.agentRunId));
    assert.isOk(
      sealHostBridgeAgentRunRecord(
        record.agentRunId,
        undefined,
        acceptedBatch(["req-sealed"]),
      ),
    );
    assert.isOk(
      finishHostBridgeAgentRunRecord({
        agentRunId: record.agentRunId,
        outcome: "partial",
        receipt: {
          agentRunId: record.agentRunId,
          workflowId: record.workflowId,
          status: "partial",
          stateChange: "unchanged",
          handleConsumption: "consumed",
          recoverable: false,
          results: [{ agentRequestId: "req-sealed", status: "succeeded" }],
        },
      }),
    );

    assert.isNull(resumeAcceptedHostBridgeAgentRunRecord(record.agentRunId));
  });
});
