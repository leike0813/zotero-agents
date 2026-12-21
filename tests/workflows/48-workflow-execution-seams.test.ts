import { assert } from "chai";
import {
  acquisitionScopeFromPermission,
  hasAcquisitionGrant,
} from "../../src/modules/zoteroHost/zoteroHostAcquisitionAuthority";
import { readFile } from "fs/promises";
import { nativeFixtureMutations as handlers } from "../helpers/nativeFixtureMutations";
import { executeWorkflowFromCurrentSelection } from "../../src/modules/workflow/ui/workflowExecute";
import {
  resetZoteroLibrarySourcePageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import {
  clearRuntimeLogs,
  listRuntimeLogs,
} from "../../src/modules/runtimeLogManager";
import {
  closeVisibleWorkflowToasts,
  createWorkflowNotificationOwner,
  emitWorkflowFinishSummary,
  emitWorkflowJobToasts,
  emitWorkflowStartToast,
  resetWorkflowToastStateForTests,
  selectWorkflowJobOutcomesForToasts,
  showWorkflowToast,
  shouldEmitWorkflowFinishSummaryToast,
} from "../../src/modules/workflowExecution/feedbackSeam";
import { createLocalizedMessageFormatter } from "../../src/modules/workflowExecution/messageFormatter";
import {
  buildPreparedWorkflowUnitExecution,
  buildWorkflowExecutionUnitPreview,
  runWorkflowPreparationSeam,
} from "../../src/modules/workflowExecution/preparationSeam";
import { runWorkflowApplySeam } from "../../src/modules/workflowExecution/applySeam";
import { runWorkflowExecutionSeam } from "../../src/modules/workflowExecution/runSeam";
import {
  getHostBridgeToken,
  issueHostBridgeTaskCredential,
  isHostBridgeTaskCredentialBound,
} from "../../src/modules/hostBridge/server/hostBridgeAuth";
import { resolveWorkflowJobTerminalResolution } from "../../src/modules/workflowExecution/terminalResolution";
import {
  executePreparedWorkflowUnit,
  submitPreparedWorkflowUnits,
} from "../../src/modules/workflowExecution/submissionSeam";
import { WorkflowSubmissionQueue } from "../../src/jobQueue/workflowSubmissionQueue";
import { buildWorkflowTaskRecordFromJob } from "../../src/modules/taskRuntime";
import {
  listSkillRunnerRunRecords,
  projectSkillRunnerRun,
  resetSkillRunnerRunStoreForTests,
  applySkillRunnerRunEvent,
  listSkillRunnerRunEvents,
  subscribeSkillRunnerRunStore,
} from "../../src/modules/skillRunner/run/skillRunnerRunStore";
import {
  getAcpSkillRunRecord,
  resetAcpSkillRunsForTests,
  upsertAcpSkillRun,
} from "../../src/modules/acp/skillRun/acpSkillRunStore";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import { listHostBridgeNotificationEvents } from "../../src/modules/hostBridge/server/hostBridgeNotificationInbox";
import { loadWorkflowManifests } from "../../src/workflows/loader";
import {
  executeBuildRequests,
  planWorkflowExecutionUnits,
} from "../../src/workflows/runtime";
import {
  createCancellationController,
  type CancellationSignal,
} from "../../src/utils/wait";
import { joinPath, mkTempDir, writeUtf8 } from "../zotero/workflow-test-utils";
import {
  armAcpRuntimeSemanticTraceRecorder,
  discardAcpRuntimeSemanticTracePartialForTests,
  getAcpRuntimeSemanticTraceRecorderView,
  recordAcpRuntimeSemanticTraceEvent,
  recordAcpRuntimeSemanticTraceRequestTerminal,
} from "../../src/modules/acp/diagnostics/acpRuntimeSemanticTraceRecorder";
import { loadAcpRuntimeSemanticTrace } from "../../src/modules/acp/diagnostics/acpRuntimeSemanticTrace";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import {
  applySequenceRunEvent,
  initializeSequenceRunState,
} from "../../src/modules/workflowExecution/sequenceStateStore";

const parentInputPlanningV2 = {
  schemaVersion: 2,
  trigger: { requiresSelection: true },
  inputs: {
    member: { kind: "parent" },
    grouping: { mode: "each" },
  },
  validateSelection: {
    select: { policy: "input-member", source: "selected" },
    filters: [],
  },
} as const;

function makeCanonicalSelectionContext(keys: readonly string[] = ["PARENT01"]) {
  return {
    items: keys.map((key, index) => ({
      kind: "parent" as const,
      ref: { libraryId: 1, key },
      itemType: "journalArticle",
      title: index === 0 ? "Locked Parent" : `Locked Parent ${index + 1}`,
    })),
    sampledAt: "2026-01-01T00:00:00.000Z",
  };
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks() {
  for (let index = 0; index < 8; index += 1) {
    await Promise.resolve();
  }
}

async function planSingleWorkflowUnit(args: { selectionContext: unknown }) {
  return {
    units: [
      {
        unitId: "unit-1",
        order: 0,
        taskName: "Test unit",
        inputUnitIdentity: "parent:1",
        memberIdentities: ["parent:1"],
        memberCount: 1,
        members: [],
        selectionContext: args.selectionContext as any,
      },
    ],
    stats: {
      totalUnits: 1,
      executableUnits: 1,
      skippedUnits: 0,
      candidateStats: {
        total: 1,
        accepted: 1,
        skipped: 0,
        reasons: {},
      },
    },
  } as any;
}

async function createWorkflowRoot(args: {
  id: string;
  preflightBody?: string;
  buildRequestBody?: string;
  applyResultBody?: string;
  parameters?: Record<string, unknown>;
  execution?: Record<string, unknown>;
}) {
  const root = await mkTempDir(`zotero-skills-seam-${args.id}`);
  const workflowRoot = joinPath(root, args.id);
  await writeUtf8(
    joinPath(workflowRoot, "workflow.json"),
    JSON.stringify(
      {
        id: args.id,
        label: `Seam ${args.id}`,
        provider: "pass-through",
        ...parentInputPlanningV2,
        ...(args.execution ? { execution: args.execution } : {}),
        ...(args.parameters ? { parameters: args.parameters } : {}),
        hooks: {
          ...(args.preflightBody ? { preflight: "hooks/preflight.js" } : {}),
          ...(args.buildRequestBody
            ? { buildRequest: "hooks/buildRequest.js" }
            : {}),
          applyResult: "hooks/applyResult.js",
        },
      },
      null,
      2,
    ),
  );
  if (args.preflightBody) {
    await writeUtf8(
      joinPath(workflowRoot, "hooks", "preflight.js"),
      args.preflightBody,
    );
  }
  if (args.buildRequestBody) {
    await writeUtf8(
      joinPath(workflowRoot, "hooks", "buildRequest.js"),
      args.buildRequestBody,
    );
  }
  await writeUtf8(
    joinPath(workflowRoot, "hooks", "applyResult.js"),
    args.applyResultBody ||
      [
        "export async function applyResult() {",
        "  return { ok: true };",
        "}",
        "",
      ].join("\n"),
  );
  return root;
}

describe("workflow execution seams", function () {
  it("settles a submitted step during an open run and reuses its durable receipt", async function () {
    const { openWorkflowAgentExecution } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    let finish!: () => void;
    let started!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    const barrier = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let writes = 0;
    let authorized = true;
    const adapter = {
      executionRef: "test-open-run/step",
      authorize: async () => {
        if (!authorized) throw new Error("revoked");
        return { step: 1 };
      },
      prepare: async (result: string) => ({
        identity: result,
        resource: { value: result },
        discard: async () => {},
      }),
      apply: async () => {
        writes++;
        started();
        await barrier;
        return { status: "succeeded" as const };
      },
    };
    const execution = openWorkflowAgentExecution(adapter);
    assert.deepEqual((await execution.acquire()).context, { step: 1 });
    const accepted = await execution.submitResult("validated-result");
    assert.equal(accepted.status, "accepted");
    await entered;
    const duplicate = await execution.submitResult("validated-result");
    assert.equal(duplicate.submissionId, accepted.submissionId);
    assert.equal(duplicate.status, "applying");
    finish();
    assert.equal((await execution.waitForProcessing())?.nextAction, "complete");
    const reopened = openWorkflowAgentExecution(adapter);
    assert.equal(
      (await reopened.reportFailure("backend exited"))?.status,
      "succeeded",
    );
    assert.equal(
      (await reopened.submitResult("validated-result")).status,
      "succeeded",
    );
    assert.equal(writes, 1);
    authorized = false;
    let denied = false;
    try {
      await reopened.getSubmission();
    } catch {
      denied = true;
    }
    assert.isTrue(denied);
  });

  it("waits for an authorized in-flight submission before resolving its bundle", async function () {
    const {
      getWorkflowExecutionBundleForConsumer,
      openWorkflowAgentExecution,
    } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    const prepared = deferred<any>();
    const entered = deferred<void>();
    const ref = "bundle-awaits-submission";
    const execution = openWorkflowAgentExecution({
      executionRef: ref,
      authorize: async () => ({}),
      prepare: async () => {
        entered.resolve();
        return prepared.promise;
      },
      apply: async () => ({ status: "succeeded" as const }),
    });
    const submitting = execution.submitResult("result");
    await entered.promise;
    assert.isUndefined(await execution.getSubmission());
    let bundleResolved = false;
    const bundle = getWorkflowExecutionBundleForConsumer(ref).then((value) => {
      bundleResolved = true;
      return value;
    });
    await flushMicrotasks();
    assert.isFalse(bundleResolved);
    prepared.resolve({
      identity: "result",
      resource: { kind: "managed-bundle", path: "/tmp/result" },
      discard: async () => {},
    });
    assert.equal((await submitting).status, "accepted");
    assert.equal(await bundle, "/tmp/result");
  });

  it("does not let an unauthorized submission hold bundle lookup open", async function () {
    const {
      getWorkflowExecutionBundleForConsumer,
      openWorkflowAgentExecution,
    } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    const rejectAuthorization = deferred<void>();
    const ref = "bundle-unauthorized-submit";
    const execution = openWorkflowAgentExecution({
      executionRef: ref,
      authorize: async (action: string) => {
        if (action === "submit_result") {
          await rejectAuthorization.promise;
          throw new Error("revoked");
        }
      },
      prepare: async () => ({
        identity: "x",
        resource: "x",
        discard: async () => {},
      }),
      apply: async () => ({ status: "succeeded" as const }),
    });
    const pendingSubmission = execution.submitResult("x");
    assert.isUndefined(await getWorkflowExecutionBundleForConsumer(ref));
    rejectAuthorization.resolve();
    try {
      await pendingSubmission;
      assert.fail("authorization should reject");
    } catch (error) {
      assert.match(String(error), /revoked/);
    }
  });

  it("resumes accepted custody after revalidation and keeps a corrected submission linked to its predecessor", async function () {
    const { openWorkflowAgentExecution } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    let definitionAvailable = false;
    let sourceAvailable = true;
    const applied: string[] = [];
    const adapter = {
      executionRef: "test-recovery/step",
      authorize: async (action: string) => {
        if (action === "apply" && !definitionAvailable)
          throw new Error("definition unavailable");
      },
      prepare: async (value: string) => {
        if (!sourceAvailable) throw new Error("source removed");
        return { identity: value, resource: value, discard: async () => {} };
      },
      apply: async (value: string) => {
        applied.push(value);
        return value === "first"
          ? {
              status: "failed" as const,
              correction: "safe-to-revise" as const,
              evidence: { effects: "rolled_back" },
            }
          : { status: "succeeded" as const };
      },
    };
    const first = openWorkflowAgentExecution(adapter);
    const accepted = await first.submitResult("first");
    assert.equal((await first.waitForProcessing())?.nextAction, "needs_user");
    sourceAvailable = false;
    definitionAvailable = true;
    const reopened = openWorkflowAgentExecution(adapter);
    const failed = await reopened.resumeAccepted();
    assert.equal(failed?.nextAction, "revise");
    sourceAvailable = true;
    const second = await reopened.submitResult("fixed");
    assert.equal(second.supersedes, accepted.submissionId);
    await reopened.waitForProcessing();
    assert.deepEqual(await reopened.submitResult("first"), failed);
    assert.deepEqual(applied, ["first", "fixed"]);
  });

  it("retries a never-started submission only after verifying the retained result", async function () {
    const { openWorkflowAgentExecution } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    const { upsertPluginTaskContextEntry } =
      await import("../../src/modules/pluginStateStore");
    for (const intact of [true, false]) {
      const ref = "restart-before-apply/" + intact;
      const receipt = {
        executionRef: ref,
        submissionId: ref + "/1",
        status: "accepted",
        nextAction: "wait",
      };
      upsertPluginTaskContextEntry("workflow-agent-execution.v1", {
        contextId: ref,
        requestId: ref,
        backendId: "workflow-agent-execution.v1",
        state: "1",
        updatedAt: new Date().toISOString(),
        payload: JSON.stringify({
          revision: 1,
          current: { receipt, identity: "digest", resource: "protected-copy" },
          history: [],
        }),
      });
      let writes = 0;
      const execution = openWorkflowAgentExecution({
        executionRef: ref,
        authorize: async () => {},
        prepare: async () => ({
          identity: "digest",
          resource: "retry-copy",
          discard: async () => {},
        }),
        verifyAccepted: async (resource: string, identity: string) => {
          assert.equal(resource, "protected-copy");
          assert.equal(identity, "digest");
          if (!intact) throw new Error("Stored result changed");
        },
        apply: async (resource: string) => {
          assert.equal(resource, "protected-copy");
          writes++;
          return { status: "succeeded" as const };
        },
      });
      assert.deepEqual(await execution.getSubmission(), receipt);
      assert.equal(writes, 0);
      assert.equal(
        (await execution.submitResult(undefined)).submissionId,
        receipt.submissionId,
      );
      assert.equal(
        (await execution.waitForProcessing())?.nextAction,
        intact ? "complete" : "needs_user",
      );
      assert.equal(writes, intact ? 1 : 0);
    }
  });

  it("preserves an indeterminate write across recovery and subsequent failure reports", async function () {
    const { openWorkflowAgentExecution, recoverWorkflowAgentExecutions } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    let effects = 0;
    const execution = openWorkflowAgentExecution({
      executionRef: "test-unknown/step",
      authorize: async () => {},
      prepare: async (value: string) => ({
        identity: value,
        resource: value,
        discard: async () => {},
      }),
      apply: async () => {
        effects++;
        throw new Error("effect acknowledgment lost");
      },
    });
    await execution.submitResult("result");
    const unknown = await execution.waitForProcessing();
    assert.equal(unknown?.status, "outcome_unknown");
    assert.equal(unknown?.nextAction, "needs_user");
    recoverWorkflowAgentExecutions();
    assert.deepEqual(await execution.resumeAccepted(), unknown);
    assert.deepEqual(
      await execution.reportFailure("connection closed"),
      unknown,
    );
    assert.equal(effects, 1);
  });
  for (const sequence of [false, true])
    it(`binds acquisition to SkillRunner ${sequence ? "sequence" : "single"} dispatch and revokes it on submission failure`, async function () {
      let scope: ReturnType<typeof acquisitionScopeFromPermission>;
      let validAtDispatch = false;
      let scopedCredential = "";
      let finalScope: Record<string, unknown> | undefined;
      const initialScope = {
        kind: "skillrunner-run",
        frontendScopeId: "preparation-owner",
      };
      const initialCredential = await issueHostBridgeTaskCredential(
        initialScope,
        "http://127.0.0.1:27655/bridge/v2",
        getHostBridgeToken(),
      );
      const run = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "acquisition-dispatch",
                label: "Acquire",
                execution: {
                  zoteroHostAccess: { required: true, acquisition: true },
                },
              },
            } as any,
            requests: [
              sequence
                ? {
                    kind: "skillrunner.sequence.v1",
                    runtime_options: {
                      env: {
                        ZOTERO_BRIDGE_ENDPOINT:
                          "http://127.0.0.1:27655/bridge/v2",
                        ZOTERO_BRIDGE_TOKEN: initialCredential,
                        ZOTERO_BRIDGE_SCOPE: JSON.stringify(initialScope),
                      },
                    },
                    steps: [
                      {
                        id: "ingest",
                        skill_id: "literature-search-ingest",
                        mode: "auto",
                        workspace: "new",
                      },
                    ],
                    final_step_id: "ingest",
                  }
                : {
                    kind: "skillrunner.job.v1",
                    skill_id: "literature-search-ingest",
                    runtime_options: {
                      env: {
                        ZOTERO_BRIDGE_ENDPOINT:
                          "http://127.0.0.1:27655/bridge/v2",
                        ZOTERO_BRIDGE_TOKEN: initialCredential,
                        ZOTERO_BRIDGE_SCOPE: JSON.stringify(initialScope),
                      },
                    },
                  },
            ],
            candidateSkipped: 0,
            executionContext: {
              providerId: "skillrunner",
              requestKind: sequence
                ? "skillrunner.sequence.v1"
                : "skillrunner.job.v1",
              providerOptions: {},
              backend: {
                id: "acquisition-backend",
                type: "skillrunner",
                baseUrl: "http://127.0.0.1:8030",
              },
            },
          } as any,
        },
        {
          executeWithProvider: async ({ request }) => {
            const scopedEnv = (request as any).runtime_options.env;
            scopedCredential = scopedEnv.ZOTERO_BRIDGE_TOKEN;
            finalScope = JSON.parse(scopedEnv.ZOTERO_BRIDGE_SCOPE);
            scope = acquisitionScopeFromPermission(
              finalScope,
            );
            validAtDispatch = hasAcquisitionGrant(scope);
            assert.notEqual(scope?.ownerId, "caller-chosen");
            assert.isTrue(
              await isHostBridgeTaskCredentialBound(
                scopedCredential,
                finalScope,
                getHostBridgeToken(),
              ),
            );
            throw new Error("synthetic dispatch failure");
          },
          openAssistantWorkspaceSidebar: () => undefined,
          focusSkillRunnerWorkspace: () => undefined,
        },
      );
      await run.idlePromise;
      await run.terminalPromise;
      assert.isOk(scope);
      assert.isTrue(validAtDispatch);
      assert.isFalse(hasAcquisitionGrant(scope));
      assert.isFalse(
        await isHostBridgeTaskCredentialBound(
          scopedCredential,
          finalScope,
          getHostBridgeToken(),
        ),
      );
    });

  it("revokes SkillRunner task credentials on terminal failure without an acquisition grant", async function () {
    const scope = {
      kind: "skillrunner-run",
      frontendScopeId: "terminal-owned-task",
    };
    const token = await issueHostBridgeTaskCredential(
      scope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    let dispatchedToken = "";
    let dispatchedScope: Record<string, unknown> | undefined;
    const run = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "terminal-revoke",
              execution: { zoteroHostAccess: { required: true } },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.job.v1",
              skill_id: "test-skill",
              runtime_options: {
                env: {
                  ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
                  ZOTERO_BRIDGE_TOKEN: token,
                  ZOTERO_BRIDGE_SCOPE: JSON.stringify(scope),
                },
              },
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "terminal-backend",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        } as any,
      },
      {
        executeWithProvider: async ({ request }) => {
          const env = (request as any).runtime_options.env;
          dispatchedToken = env.ZOTERO_BRIDGE_TOKEN;
          dispatchedScope = JSON.parse(env.ZOTERO_BRIDGE_SCOPE);
          assert.isTrue(
            await isHostBridgeTaskCredentialBound(
              dispatchedToken,
              dispatchedScope,
              getHostBridgeToken(),
            ),
          );
          throw new Error("terminal failure");
        },
        openAssistantWorkspaceSidebar: () => undefined,
        focusSkillRunnerWorkspace: () => undefined,
      },
    );
    await run.idlePromise;
    await run.terminalPromise;
    assert.isFalse(
      await isHostBridgeTaskCredentialBound(
        token,
        scope,
        getHostBridgeToken(),
      ),
    );
    assert.isFalse(
      await isHostBridgeTaskCredentialBound(
        dispatchedToken,
        dispatchedScope,
        getHostBridgeToken(),
      ),
    );
  });

  it("revokes runKey-owned task credentials when the persisted SkillRunner run becomes terminal", async function () {
    const run = applySkillRunnerRunEvent({
      type: "submit.local_created",
      init: {
        backendId: "credential-terminal-backend",
        workflowId: "credential-terminal-workflow",
        workflowRunId: "credential-terminal-run",
        jobId: "credential-terminal-job",
        taskName: "credential terminal",
      },
    });
    assert.isOk(run);
    const scope = {
      kind: "skillrunner-run",
      frontendScopeId: run!.runKey,
    };
    const token = await issueHostBridgeTaskCredential(
      scope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    assert.isTrue(
      await isHostBridgeTaskCredentialBound(token, scope, getHostBridgeToken()),
    );

    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey: run!.runKey,
      status: "failed",
      error: "terminal test",
    });

    assert.isFalse(
      await isHostBridgeTaskCredentialBound(token, scope, getHostBridgeToken()),
    );
  });

  it("does not reissue or revoke credentials for an unbound caller supplied scope", async function () {
    const otherScope = {
      kind: "skillrunner-run",
      frontendScopeId: "another-live-task",
    };
    const otherToken = await issueHostBridgeTaskCredential(
      otherScope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    const callerScope = {
      kind: "skillrunner-run",
      frontendScopeId: "another-live-task",
    };
    const run = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "unbound-task-credential",
              execution: { zoteroHostAccess: { required: true } },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.job.v1",
              skill_id: "test-skill",
              runtime_options: {
                env: {
                  ZOTERO_BRIDGE_ENDPOINT:
                    "http://127.0.0.1:27655/bridge/v2",
                  ZOTERO_BRIDGE_TOKEN: "zbrt1." + "0".repeat(48),
                  ZOTERO_BRIDGE_SCOPE: JSON.stringify(callerScope),
                },
              },
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "unbound-backend",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        } as any,
      },
      {
        executeWithProvider: async ({ request }) => {
          const env = (request as any).runtime_options.env;
          assert.equal(env.ZOTERO_BRIDGE_TOKEN, "zbrt1." + "0".repeat(48));
          assert.deepEqual(JSON.parse(env.ZOTERO_BRIDGE_SCOPE), callerScope);
          throw new Error("terminal failure");
        },
        openAssistantWorkspaceSidebar: () => undefined,
        focusSkillRunnerWorkspace: () => undefined,
      },
    );
    await run.idlePromise;
    await run.terminalPromise;
    assert.isTrue(
      await isHostBridgeTaskCredentialBound(
        otherToken,
        otherScope,
        getHostBridgeToken(),
      ),
    );
  });

  it("retains the preparation credential across sequence steps and revokes every step credential at terminal", async function () {
    const preparationScope = {
      kind: "skillrunner-run",
      frontendScopeId: "sequence-preparation-owner",
    };
    const preparationToken = await issueHostBridgeTaskCredential(
      preparationScope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    const dispatched: Array<{
      token: string;
      scope: Record<string, unknown>;
    }> = [];
    const run = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "sequence-credential-lifecycle",
              execution: { zoteroHostAccess: { required: true } },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              runtime_options: {
                env: {
                  ZOTERO_BRIDGE_ENDPOINT:
                    "http://127.0.0.1:27655/bridge/v2",
                  ZOTERO_BRIDGE_TOKEN: preparationToken,
                  ZOTERO_BRIDGE_SCOPE: JSON.stringify(preparationScope),
                },
              },
              steps: [
                {
                  id: "first",
                  skill_id: "first-skill",
                  mode: "auto",
                  workspace: "new",
                },
                {
                  id: "second",
                  skill_id: "second-skill",
                  mode: "auto",
                  workspace: "reuse-workflow",
                },
              ],
              final_step_id: "second",
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.sequence.v1",
            providerOptions: {},
            backend: {
              id: "sequence-credential-backend",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        } as any,
      },
      {
        executeWithProvider: async ({ request }) => {
          const env = (request as any).runtime_options.env;
          const token = env.ZOTERO_BRIDGE_TOKEN;
          const scope = JSON.parse(env.ZOTERO_BRIDGE_SCOPE);
          assert.notEqual(token, preparationToken);
          assert.isTrue(
            await isHostBridgeTaskCredentialBound(
              token,
              scope,
              getHostBridgeToken(),
            ),
          );
          assert.isTrue(
            await isHostBridgeTaskCredentialBound(
              preparationToken,
              preparationScope,
              getHostBridgeToken(),
            ),
          );
          dispatched.push({ token, scope });
          return {
            status: "succeeded",
            requestId: `sequence-request-${dispatched.length}`,
            fetchType: "result",
            resultJson: { ok: true },
          };
        },
        openAssistantWorkspaceSidebar: () => undefined,
        focusSkillRunnerWorkspace: () => undefined,
      },
    );
    await run.idlePromise;
    await run.terminalPromise;
    assert.lengthOf(dispatched, 2);
    for (const credential of dispatched) {
      assert.isFalse(
        await isHostBridgeTaskCredentialBound(
          credential.token,
          credential.scope,
          getHostBridgeToken(),
        ),
      );
    }
    assert.isFalse(
      await isHostBridgeTaskCredentialBound(
        preparationToken,
        preparationScope,
        getHostBridgeToken(),
      ),
    );
  });

  it("revokes only verified preparation credentials when a queued SkillRunner run terminates before dispatch", async function () {
    const preparedScope = {
      kind: "skillrunner-run",
      frontendScopeId: "queued-preparation-owner",
    };
    const preparedToken = await issueHostBridgeTaskCredential(
      preparedScope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    const unrelatedScope = {
      kind: "skillrunner-run",
      frontendScopeId: "unrelated-owner",
    };
    const unrelatedToken = await issueHostBridgeTaskCredential(
      unrelatedScope,
      "http://127.0.0.1:27655/bridge/v2",
      getHostBridgeToken(),
    );
    let dispatchCount = 0;
    const run = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "queued-credential-cleanup",
              execution: { zoteroHostAccess: { required: true } },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.job.v1",
              skill_id: "prepared-skill",
              runtime_options: {
                env: {
                  ZOTERO_BRIDGE_ENDPOINT:
                    "http://127.0.0.1:27655/bridge/v2",
                  ZOTERO_BRIDGE_TOKEN: preparedToken,
                  ZOTERO_BRIDGE_SCOPE: JSON.stringify(preparedScope),
                },
              },
            },
            {
              kind: "skillrunner.job.v1",
              skill_id: "untrusted-skill",
              runtime_options: {
                env: {
                  ZOTERO_BRIDGE_ENDPOINT:
                    "http://127.0.0.1:27655/bridge/v2",
                  ZOTERO_BRIDGE_TOKEN: "zbrt1." + "f".repeat(48),
                  ZOTERO_BRIDGE_SCOPE: JSON.stringify(unrelatedScope),
                },
              },
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "queued-cleanup-backend",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        } as any,
      },
      {
        createQueue: () =>
          ({
            enqueue: () => "queued-job",
            waitForIdle: () => Promise.resolve(),
            getJob: () => ({ id: "queued-job", state: "canceled" }),
          }) as any,
        resolveWorkflowJobTerminalResolution: () =>
          ({ kind: "canonical-ready", slotStatus: "canceled" }) as any,
        executeWithProvider: async () => {
          dispatchCount++;
          throw new Error("must remain queued");
        },
        openAssistantWorkspaceSidebar: () => undefined,
        focusSkillRunnerWorkspace: () => undefined,
      },
    );
    await run.idlePromise;
    await run.terminalPromise;
    assert.equal(dispatchCount, 0);
    assert.isFalse(
      await isHostBridgeTaskCredentialBound(
        preparedToken,
        preparedScope,
        getHostBridgeToken(),
      ),
    );
    assert.isTrue(
      await isHostBridgeTaskCredentialBound(
        unrelatedToken,
        unrelatedScope,
        getHostBridgeToken(),
      ),
    );
  });

  for (const backendStatus of [
    "waiting_user",
    "waiting_auth",
    "unknown-backend-state",
  ]) {
    it(`keeps SkillRunner deferred ${backendStatus} nonterminal while dispatch becomes idle`, async function () {
      const result = {
        status: "deferred" as const,
        requestId: "deferred-request",
        fetchType: "result" as const,
        backendStatus,
      };
      const run = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "deferred",
                label: "Deferred",
                provider: "skillrunner",
              },
            } as any,
            requests: [{ kind: "skillrunner.job.v1", skill_id: "test-skill" }],
            candidateSkipped: 0,
            executionContext: {
              providerId: "skillrunner",
              requestKind: "skillrunner.job.v1",
              providerOptions: {},
              backend: {
                id: "settlement-backend",
                type: "skillrunner",
                baseUrl: "http://127.0.0.1:8030",
              },
            },
          },
        },
        {
          executeWithProvider: async ({ onProgress }) => {
            onProgress?.({
              type: "request-created",
              requestId: result.requestId,
            });
            onProgress?.({
              type: "request-ready",
              requestId: result.requestId,
            });
            return result as any;
          },
          openAssistantWorkspaceSidebar: async () => undefined,
          focusSkillRunnerWorkspace: async () => undefined,
        },
      );
      await run.idlePromise;
      const job = run.queue.getJob(run.jobIds[0])!;
      const expected =
        backendStatus === "unknown-backend-state" ? "running" : backendStatus;
      const record = listSkillRunnerRunRecords().find(
        (entry) => entry.workflowRunId === run.runId,
      )!;
      assert.strictEqual(job.result, result);
      assert.equal(job.state, expected);
      assert.equal(record.status, expected);
      assert.equal(
        resolveWorkflowJobTerminalResolution({
          queue: run.queue,
          workflowRunId: run.runId,
          jobId: job.id,
        }).kind,
        "pending",
      );
      applySkillRunnerRunEvent({
        type: "backend.terminal",
        runKey: record.runKey,
        status: "canceled",
      });
      await run.terminalPromise;
    });
  }

  for (const status of ["succeeded", "failed", "canceled"] as const) {
    it(`makes raw SkillRunner ${status} results readable before canonical terminal publication`, async function () {
      const result = {
        status,
        requestId: "settlement-success",
        fetchType: "result" as const,
        resultJson: { items: ["payload"] },
      };
      const observed: Array<{
        result: unknown;
        state: unknown;
        resolution: string;
      }> = [];
      const run = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "settlement-success",
                label: "Settlement",
                provider: "skillrunner",
              },
            } as any,
            requests: [{ kind: "skillrunner.job.v1", skill_id: "test-skill" }],
            candidateSkipped: 0,
            executionContext: {
              providerId: "skillrunner",
              requestKind: "skillrunner.job.v1",
              providerOptions: {},
              backend: {
                id: "settlement-backend",
                type: "skillrunner",
                baseUrl: "http://127.0.0.1:8030",
              },
            },
          },
        },
        {
          executeWithProvider: async ({ onProgress }) => {
            onProgress?.({
              type: "request-created",
              requestId: result.requestId,
            });
            onProgress?.({
              type: "request-ready",
              requestId: result.requestId,
            });
            return result;
          },
          openAssistantWorkspaceSidebar: async () => undefined,
          focusSkillRunnerWorkspace: async () => undefined,
        },
      );
      const unsubscribe = subscribeSkillRunnerRunStore(() => {
        const record = listSkillRunnerRunRecords().find(
          (entry) => entry.workflowRunId === run.runId,
        );
        if (record?.status !== status) return;
        const job = run.queue.getJob(run.jobIds[0]);
        observed.push({
          result: job?.result,
          state: job?.state,
          resolution: resolveWorkflowJobTerminalResolution({
            queue: run.queue,
            workflowRunId: run.runId,
            jobId: run.jobIds[0],
          }).kind,
        });
      });
      try {
        await run.terminalPromise;
        await run.idlePromise;
        assert.isNotEmpty(observed);
        for (const sample of observed) {
          assert.strictEqual(sample.result, result);
          assert.equal(sample.state, status);
          assert.equal(
            sample.resolution,
            status === "succeeded" ? "local-ready" : "canonical-ready",
          );
        }
      } finally {
        unsubscribe();
      }
    });
  }

  for (const scenario of [
    {
      phase: "creating",
      terminal: false,
      jobState: "failed",
      event: "submit.failed",
    },
    {
      phase: "created",
      terminal: false,
      jobState: "failed",
      event: "submit.failed",
    },
    {
      phase: "ready",
      terminal: false,
      jobState: "running",
      event: "run.observer_detached",
    },
    {
      phase: "ready",
      terminal: true,
      jobState: "failed",
      event: "run.terminal_client_error",
    },
  ]) {
    it(`settles SkillRunner ${scenario.phase} ${scenario.terminal ? "terminal" : "transport"} failure through its run owner`, async function () {
      const run = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "settlement",
                label: "Settlement",
                provider: "skillrunner",
              },
            } as any,
            requests: [{ kind: "skillrunner.job.v1", skill_id: "test-skill" }],
            candidateSkipped: 0,
            executionContext: {
              providerId: "skillrunner",
              requestKind: "skillrunner.job.v1",
              providerOptions: {},
              backend: {
                id: "settlement-backend",
                type: "skillrunner",
                baseUrl: "http://127.0.0.1:8030",
              },
            },
          },
        },
        {
          executeWithProvider: async ({ onProgress }) => {
            onProgress?.({ type: "request-creating" });
            if (scenario.phase !== "creating") {
              onProgress?.({
                type: "request-created",
                requestId: "settlement-request",
              });
            }
            if (scenario.phase === "ready") {
              onProgress?.({
                type: "request-ready",
                requestId: "settlement-request",
              });
            }
            const error = new Error("dispatch unavailable");
            throw scenario.terminal
              ? Object.assign(error, { status: 404 })
              : error;
          },
          openAssistantWorkspaceSidebar: async () => undefined,
          focusSkillRunnerWorkspace: async () => undefined,
        },
      );
      await run.idlePromise;
      const job = run.queue.getJob(run.jobIds[0])!;
      const record = listSkillRunnerRunRecords().find(
        (entry) => entry.workflowRunId === run.runId,
      )!;
      assert.equal(job.state, scenario.jobState);
      assert.equal(job.error, "dispatch unavailable");
      assert.isOk(record);
      assert.equal(record.status, scenario.jobState);
      assert.equal(record.backendId, "settlement-backend");
      assert.equal(record.skillId, "test-skill");
      assert.equal(record.jobId, job.id);
      assert.equal(
        record.requestId,
        scenario.phase === "creating" ? undefined : "settlement-request",
      );
      const events = listSkillRunnerRunEvents(record.runKey);
      assert.includeMembers(events.map((event) => event.type), [
        "submit.local_created",
        "submit.request_creating",
      ]);
      assert.include(
        events.map((event) => event.type),
        scenario.event,
      );
      assert.notInclude(
        events.map((event) => event.type),
        "backend.terminal",
      );
      assert.notInclude(
        events.map((event) => event.type),
        "backend.snapshot",
      );
      if (scenario.jobState === "failed") {
        await run.terminalPromise;
        assert.equal(
          job.meta.skillRunnerLifecycleState,
          scenario.phase === "ready" ? "running" : "failed",
        );
        assert.equal(
          job.meta.skillRunnerTerminalRunError === true,
          scenario.terminal,
        );
      } else {
        assert.equal(record.observerState, "detached");
        let terminal = false;
        void run.terminalPromise.then(() => {
          terminal = true;
        });
        await flushMicrotasks();
        assert.isFalse(terminal);
        applySkillRunnerRunEvent({
          type: "backend.terminal",
          runKey: record.runKey,
          status: "canceled",
        });
        await run.terminalPromise;
      }
    });
  }

  it("reacquires a yielded submission slot before Host apply", async function () {
    const admission = deferred<boolean>();
    const calls: string[] = [];
    const execution = executePreparedWorkflowUnit(
      {
        prepared: {} as any,
        unit: {} as any,
        messageFormatter: (() => "") as any,
        submissionContext: {
          submissionId: "submission-a" as never,
          submissionUnitId: "unit-a" as never,
          slot: {
            yield: () => false,
            ensureSlot: async (reason) => {
              calls.push(`ensure:${reason}`);
              return admission.promise;
            },
            runWithPrioritySlot: async () => false,
            cancelPendingResumption: () => {
              calls.push("cancel-pending-resumption");
              return true;
            },
            snapshot: () => null,
          },
        },
      },
      {
        buildPreparedUnit: async () => ({
          status: "ready",
          built: {} as any,
        }),
        runPreparedUnit: () => ({ terminalPromise: Promise.resolve() }) as any,
        applyPreparedUnit: async () => {
          calls.push("apply");
          return { failed: 0, pending: 0 } as any;
        },
      },
    );

    await flushMicrotasks();
    assert.deepEqual(calls, ["cancel-pending-resumption", "ensure:host-apply"]);
    admission.resolve(true);
    assert.deepInclude(await execution, {
      outcome: { status: "succeeded" },
    });
    assert.deepEqual(calls, [
      "cancel-pending-resumption",
      "ensure:host-apply",
      "apply",
    ]);
  });

  it("skips Host apply when resumption admission is canceled", async function () {
    let applyCalls = 0;
    const execution = await executePreparedWorkflowUnit(
      {
        prepared: {} as any,
        unit: {} as any,
        messageFormatter: (() => "") as any,
        submissionContext: {
          submissionId: "submission-a" as never,
          submissionUnitId: "unit-a" as never,
          slot: {
            yield: () => false,
            ensureSlot: async () => false,
            runWithPrioritySlot: async () => false,
            cancelPendingResumption: () => false,
            snapshot: () => null,
          },
        },
      },
      {
        buildPreparedUnit: async () => ({
          status: "ready",
          built: {} as any,
        }),
        runPreparedUnit: () => ({ terminalPromise: Promise.resolve() }) as any,
        applyPreparedUnit: async () => {
          applyCalls += 1;
          return {} as any;
        },
      },
    );
    assert.equal(execution.outcome.status, "skipped");
    assert.equal(applyCalls, 0);
  });

  it("submits the approved Input Planning v2 units unchanged and holds a queue slot through terminal apply", async function () {
    const scheduled: Array<() => void> = [];
    const queue = new WorkflowSubmissionQueue({
      scheduleMicrotask: (run) => scheduled.push(run),
      appendRuntimeLog: () => null,
    });
    const firstApply = deferred<void>();
    const observedUnits: unknown[] = [];
    const confirmedOptions = Object.freeze({
      engine: "gemini",
      model: "",
      no_cache: false,
      hard_timeout_seconds: 17,
    });
    const observedOptions: unknown[] = [];
    const units = Object.freeze([
      Object.freeze({
        unitId: "unit-1",
        order: 0,
        taskName: "First approved unit",
        inputUnitIdentity: "parent-id:1",
        memberIdentities: Object.freeze(["parent-id:1"]),
        memberCount: 1,
      }),
      Object.freeze({
        unitId: "unit-2",
        order: 1,
        taskName: "Second approved unit",
        inputUnitIdentity: "parent-id:2",
        memberIdentities: Object.freeze(["parent-id:2"]),
        memberCount: 1,
      }),
    ]) as any;

    const submission = await submitPreparedWorkflowUnits(
      {
        prepared: {
          workflow: { manifest: { id: "shared-seam" } },
          executionContext: {
            backend: { type: "skillrunner", id: "backend-a" },
            providerOptions: confirmedOptions,
          },
          executionOptions: {
            hostOptions: { queue: { maxConcurrency: 1 } },
          },
        } as any,
        units,
        workflowLabel: "Shared seam",
        skippedByGuard: 0,
        messageFormatter: (() => "") as any,
      },
      {
        submissionQueue: queue,
        appendRuntimeLog: () => undefined,
        executePreparedUnit: async ({ unit, prepared }) => {
          observedUnits.push(unit);
          observedOptions.push({
            ...prepared.executionContext.providerOptions,
          });
          if (unit.unitId === "unit-1") {
            await firstApply.promise;
          }
          return { outcome: { status: "succeeded" } };
        },
      },
    );

    assert.equal(submission.admission, "host-queue");
    assert.equal(submission.total, 2);
    assert.equal(submission.queued, 2);
    assert.equal(observedUnits.length, 0);
    scheduled.shift()!();
    await flushMicrotasks();
    assert.deepEqual(observedUnits, [units[0]]);
    assert.strictEqual(observedUnits[0], units[0]);

    firstApply.resolve();
    await flushMicrotasks();
    scheduled.shift()!();
    await flushMicrotasks();
    assert.deepEqual(observedUnits, [units[0], units[1]]);
    assert.strictEqual(observedUnits[1], units[1]);
    assert.deepEqual(observedOptions, [confirmedOptions, confirmedOptions]);
    assert.deepInclude(await submission.completion, {
      total: 2,
      succeeded: 2,
      failed: 0,
      skipped: 0,
    });
  });

  it("uses the startup toast icon path for workflow toast lines", async function () {
    const feedback = await readFile(
      "src/modules/workflowExecution/feedbackSeam.ts",
      "utf8",
    );
    const ztoolkit = await readFile("src/utils/ztoolkit.ts", "utf8");

    assert.include(feedback, 'type: payload.type || "default"');
    assert.include(feedback, "updateIcons");
    assert.include(feedback, "progress: 100");
    assert.include(feedback, "resolveWorkflowToastIconURI");
    assert.include(feedback, "content/icons/favicon.png");
    assert.include(ztoolkit, "setIconURI(");
    assert.include(ztoolkit, '"default"');
  });

  beforeEach(function () {
    clearRuntimeLogs();
    resetWorkflowToastStateForTests();
  });

  it("Workflow Job Terminal Resolution classifies a missing job explicitly", function () {
    assert.deepEqual(
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => undefined } as any,
        workflowRunId: "run-missing",
        jobId: "job-missing",
      }),
      { kind: "missing", slotStatus: "missing" },
    );
  });

  it("Workflow Job Terminal Resolution separates local terminal and deferred work", function () {
    const cases = [
      {
        state: "running",
        resultStatus: "",
        expected: "pending",
        slotStatus: "running",
      },
      {
        state: "succeeded",
        resultStatus: "succeeded",
        expected: "local-ready",
        slotStatus: "succeeded",
      },
      {
        state: "failed",
        resultStatus: "failed",
        expected: "local-ready",
        slotStatus: "failed",
      },
      {
        state: "canceled",
        resultStatus: "canceled",
        expected: "local-ready",
        slotStatus: "canceled",
      },
      {
        state: "succeeded",
        resultStatus: "deferred",
        expected: "pending",
        slotStatus: "succeeded",
      },
      {
        state: "bogus-corrupt-state",
        resultStatus: "",
        expected: "pending",
        slotStatus: "failed",
      },
    ] as const;

    for (const entry of cases) {
      const job = {
        id: "job-local",
        state: entry.state,
        request: { kind: "pass-through.run.v1" },
        result: entry.resultStatus ? { status: entry.resultStatus } : undefined,
        meta: {},
      };
      assert.deepEqual(
        resolveWorkflowJobTerminalResolution({
          queue: { getJob: () => job } as any,
          workflowRunId: "run-local",
          jobId: job.id,
        }),
        { kind: entry.expected, slotStatus: entry.slotStatus },
        `${entry.state}/${entry.resultStatus || "no-result"}`,
      );
    }
  });

  it("Workflow Job Terminal Resolution reads ACP canonical lifecycle evidence", function () {
    const backendId = "resolution-acp-backend";
    const requestId = "resolution-acp-request";
    const job = {
      id: "job-acp",
      state: "running",
      request: { kind: "acp.skill-run.v1" },
      result: { status: "deferred", requestId },
      meta: { backendId, backendType: "acp", requestId },
    };
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId: "run-acp",
        jobId: job.id,
      });

    resetAcpSkillRunsForTests();
    assert.deepEqual(resolve(), { kind: "pending", slotStatus: "unobserved" });

    upsertAcpSkillRun({
      requestId,
      status: "canceled",
      backendId,
      backendType: "acp",
      error: "canceled by user",
      conversationState: "ended",
      conversationRecoveryState: "unavailable",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "canceled",
      outcome: {
        terminalState: "canceled",
        requestId,
        reason: "canceled by user",
      },
    });

    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId,
      status: "succeeded",
      backendId,
      backendType: "acp",
      applyResultState: "succeeded",
      conversationState: "ended",
      conversationRecoveryState: "unavailable",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "succeeded",
      outcome: { terminalState: "succeeded", requestId },
    });

    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId,
      status: "failed",
      backendStatus: "succeeded",
      backendId,
      backendType: "acp",
      applyResultState: "failed",
      error: "apply exploded",
      conversationState: "ended",
      conversationRecoveryState: "unavailable",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "failed",
      outcome: {
        terminalState: "failed",
        requestId,
        reason: "apply exploded",
      },
    });
  });

  it("Workflow Job Terminal Resolution reads built-in Pi owner projections", function () {
    const requestId = "resolution-pi-request";
    const job = {
      id: "job-pi",
      state: "running",
      request: { kind: "skillrunner.job.v1" },
      result: { status: "deferred", requestId },
      meta: { backendId: "builtin-pi", backendType: "builtin-pi", requestId },
    };
    const resolve = (projection?: {
      status: string;
      error?: string;
      applyState?: string;
      applyError?: string;
    }) =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId: "run-pi",
        jobId: job.id,
        resolvePiProviderProjection: () => projection as never,
      });

    assert.deepEqual(resolve(undefined), {
      kind: "pending",
      slotStatus: "unobserved",
    });
    assert.deepEqual(resolve({ status: "waiting_user" }), {
      kind: "pending",
      slotStatus: "waiting_user",
    });
    assert.deepEqual(resolve({ status: "failed", error: "boom" }), {
      kind: "canonical-ready",
      slotStatus: "failed",
      outcome: { terminalState: "failed", requestId, reason: "boom" },
    });
    assert.deepEqual(resolve({ status: "recovery_required" }), {
      kind: "canonical-ready",
      slotStatus: "failed",
      outcome: {
        terminalState: "failed",
        requestId,
        reason: "skill_run_recovery_required",
      },
    });
    assert.deepEqual(
      resolve({ status: "succeeded", applyState: "succeeded" }),
      {
        kind: "canonical-ready",
        slotStatus: "succeeded",
        outcome: { terminalState: "succeeded", requestId },
      },
    );
    assert.deepEqual(resolve({ status: "succeeded" }), {
      kind: "local-ready",
      slotStatus: "succeeded",
    });
  });

  it("Workflow Job Terminal Resolution reads SkillRunner request and run-key evidence", function () {
    const backendId = "resolution-skillrunner-backend";
    const workflowRunId = "run-skillrunner";
    const jobId = "job-skillrunner";
    const requestId = "resolution-skillrunner-request";
    const job = {
      id: jobId,
      state: "running",
      request: { kind: "skillrunner.job.v1" },
      result: { status: "deferred" } as { status: string; requestId?: string },
      meta: { backendId, backendType: "skillrunner" } as Record<
        string,
        unknown
      >,
    };
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId,
        jobId,
      });
    const createRun = () => {
      const run = applySkillRunnerRunEvent({
        type: "submit.local_created",
        init: {
          backendId,
          workflowId: "resolution-skillrunner-workflow",
          workflowRunId,
          jobId,
          taskName: "Resolution SkillRunner Job",
        },
      });
      assert.isOk(run);
      return run!;
    };

    resetSkillRunnerRunStoreForTests();
    const localRun = createRun();
    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey: localRun.runKey,
      status: "canceled",
      error: "stopped before request identity",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "canceled",
      outcome: {
        terminalState: "canceled",
        reason: "stopped before request identity",
      },
    });

    resetSkillRunnerRunStoreForTests();
    const succeededRun = createRun();
    applySkillRunnerRunEvent({
      type: "request.created",
      runKey: succeededRun.runKey,
      requestId,
    });
    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey: succeededRun.runKey,
      status: "succeeded",
      backendStatus: "succeeded",
    });
    applySkillRunnerRunEvent({
      type: "apply.skipped",
      backendId,
      requestId,
    });
    job.meta.requestId = requestId;
    job.result.requestId = requestId;
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "succeeded",
      outcome: { terminalState: "succeeded", requestId },
    });

    job.state = "succeeded";
    job.result.status = "succeeded";
    assert.deepEqual(resolve(), {
      kind: "local-ready",
      slotStatus: "succeeded",
    });

    applySkillRunnerRunEvent({
      type: "apply.failed",
      backendId,
      requestId,
      error: "SkillRunner apply failed",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "failed",
      outcome: {
        terminalState: "failed",
        requestId,
        reason: "SkillRunner apply failed",
      },
    });
  });

  it("Workflow Job Terminal Resolution reports normalized ACP slot statuses", function () {
    const backendId = "resolution-acp-slot-backend";
    const requestId = "resolution-acp-slot-request";
    const job = {
      id: "job-acp-slot",
      state: "running",
      request: { kind: "acp.skill-run.v1" },
      result: { status: "deferred", requestId },
      meta: { backendId, backendType: "acp", requestId },
    };
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId: "run-acp-slot",
        jobId: job.id,
      });

    resetAcpSkillRunsForTests();
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "unobserved",
    });

    for (const status of [
      "waiting_user",
      "repairing",
      "failed_retriable",
    ] as const) {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId,
        status,
        backendId,
        backendType: "acp",
        conversationState: status === "waiting_user" ? "prompting" : "running",
        conversationRecoveryState: "unavailable",
      });
      assert.deepEqual(resolve(), { kind: "pending", slotStatus: status });
    }
  });

  it("Workflow Job Terminal Resolution reports SkillRunner slot statuses and keeps local-ready sampling canonical-first", function () {
    const backendId = "resolution-skillrunner-slot-backend";
    const workflowRunId = "run-skillrunner-slot";
    const jobId = "job-skillrunner-slot";
    const requestId = "resolution-skillrunner-slot-request";
    const job = {
      id: jobId,
      state: "running",
      request: { kind: "skillrunner.job.v1" },
      result: { status: "deferred" } as { status: string; requestId?: string },
      meta: { backendId, backendType: "skillrunner", requestId },
    };
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId,
        jobId,
      });

    resetSkillRunnerRunStoreForTests();
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "unobserved",
    });

    const run = applySkillRunnerRunEvent({
      type: "submit.local_created",
      init: {
        backendId,
        workflowId: "resolution-skillrunner-slot-workflow",
        workflowRunId,
        jobId,
        taskName: "Resolution SkillRunner Slot Job",
      },
    });
    assert.isOk(run);
    applySkillRunnerRunEvent({
      type: "request.created",
      runKey: run!.runKey,
      requestId,
    });
    applySkillRunnerRunEvent({
      type: "backend.snapshot",
      backendId,
      requestId,
      state: "waiting_auth",
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "waiting_auth",
    });

    job.state = "succeeded";
    job.result.status = "succeeded";
    assert.deepEqual(resolve(), {
      kind: "local-ready",
      slotStatus: "waiting_auth",
    });
  });

  it("Workflow Job Terminal Resolution reports sequence slot status and terminal outcome", function () {
    resetPluginStateStoreForTests();
    resetSkillRunnerRunStoreForTests();
    const backendId = "resolution-sequence-slot-backend";
    const workflowRunId = "run-sequence-slot";
    const jobId = "job-sequence-slot";
    const stepRequestId = "resolution-sequence-step-request";
    const request = {
      kind: "skillrunner.sequence.v1",
      steps: [
        {
          id: "prepare",
          skill_id: "prepare-skill",
          mode: "auto" as const,
          workspace: "new" as const,
        },
        {
          id: "finalize",
          skill_id: "finalize-skill",
          mode: "auto" as const,
          workspace: "reuse-workflow" as const,
        },
      ],
      final_step_id: "finalize",
    };
    const job = {
      id: jobId,
      state: "running",
      request,
      result: { status: "deferred" },
      meta: { backendId, backendType: "skillrunner", requestId: stepRequestId },
    };
    const sequenceRunId = `${workflowRunId}-${jobId}`;
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId,
        jobId,
      });

    initializeSequenceRunState({
      request,
      backend: {
        id: backendId,
        type: "skillrunner",
        baseUrl: "http://127.0.0.1:8030",
        auth: { kind: "none" },
      },
      workflowId: "resolution-sequence-slot-workflow",
      workflowRunId: sequenceRunId,
      jobId,
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "running",
    });

    applySequenceRunEvent({
      type: "sequence.step.request_created",
      sequenceRunId,
      stepIndex: 0,
      requestId: stepRequestId,
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "unobserved",
    });

    const run = applySkillRunnerRunEvent({
      type: "submit.local_created",
      init: {
        backendId,
        workflowId: "resolution-sequence-slot-workflow",
        workflowRunId: sequenceRunId,
        jobId: `${jobId}:prepare`,
        taskName: "Resolution Sequence Slot / prepare",
        skillId: "prepare-skill",
        sequenceRunId,
        sequenceJobId: jobId,
        sequenceStepId: "prepare",
      },
    });
    assert.isOk(run);
    applySkillRunnerRunEvent({
      type: "request.created",
      runKey: run!.runKey,
      requestId: stepRequestId,
    });
    applySkillRunnerRunEvent({
      type: "backend.snapshot",
      backendId,
      requestId: stepRequestId,
      state: "waiting_user",
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "waiting_user",
    });

    applySequenceRunEvent({
      type: "sequence.run.terminal",
      sequenceRunId,
      status: "failed",
      error: "sequence failed before terminal step",
    });
    assert.deepEqual(resolve(), {
      kind: "canonical-ready",
      slotStatus: "failed",
      outcome: {
        terminalState: "failed",
        reason: "sequence failed before terminal step",
      },
    });
  });

  it("Workflow Job Terminal Resolution preserves ACP sequence slot fallback from job request identity", function () {
    resetPluginStateStoreForTests();
    resetAcpSkillRunsForTests();
    const backendId = "resolution-acp-sequence-slot-backend";
    const workflowRunId = "run-acp-sequence-slot";
    const jobId = "job-acp-sequence-slot";
    const jobRequestId = "resolution-acp-sequence-root-request";
    const request = {
      kind: "skillrunner.sequence.v1",
      steps: [
        {
          id: "prepare",
          skill_id: "prepare-skill",
          mode: "auto" as const,
          workspace: "new" as const,
        },
      ],
      final_step_id: "prepare",
    };
    const job = {
      id: jobId,
      state: "running",
      request,
      result: { status: "deferred" },
      meta: { backendId, backendType: "acp", requestId: jobRequestId },
    };
    const sequenceRunId = `${workflowRunId}-${jobId}`;
    const resolve = () =>
      resolveWorkflowJobTerminalResolution({
        queue: { getJob: () => job } as any,
        workflowRunId,
        jobId,
      });

    initializeSequenceRunState({
      request,
      backend: {
        id: backendId,
        type: "acp",
        baseUrl: "local://acp",
        auth: { kind: "none" },
      },
      workflowId: "resolution-acp-sequence-slot-workflow",
      workflowRunId: sequenceRunId,
      jobId,
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "unobserved",
    });

    upsertAcpSkillRun({
      requestId: jobRequestId,
      status: "waiting_user",
      backendId,
      backendType: "acp",
      conversationState: "prompting",
      conversationRecoveryState: "unavailable",
    });
    assert.deepEqual(resolve(), {
      kind: "pending",
      slotStatus: "waiting_user",
    });
  });

  it("plans ordered declarative units without running preflight or request hooks", async function () {
    let preflightCalled = false;
    let buildCalled = false;
    const workflow = {
      manifest: {
        id: "deferred-unit-plan",
        label: "Deferred Unit Plan",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          preflight: "hooks/preflight.js",
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        preflight: async () => {
          preflightCalled = true;
          return { kind: "continue" };
        },
        buildRequest: async () => {
          buildCalled = true;
          return { kind: "pass-through.run.v1" };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const plan = await planWorkflowExecutionUnits({
      workflow,
      selectionContext: makeCanonicalSelectionContext(["PARENT01", "PARENT02"]),
    });

    assert.deepEqual(
      plan.units.map((unit) => ({
        unitId: unit.unitId,
        order: unit.order,
        taskName: unit.taskName,
        targetParentRef: unit.targetParentRef,
        inputUnitIdentity: unit.inputUnitIdentity,
      })),
      [
        {
          unitId: "unit-1",
          order: 0,
          taskName: "Locked Parent",
          targetParentRef: { libraryId: 1, key: "PARENT01" },
          inputUnitIdentity: "parent:1:PARENT01",
        },
        {
          unitId: "unit-2",
          order: 1,
          taskName: "Locked Parent 2",
          targetParentRef: { libraryId: 1, key: "PARENT02" },
          inputUnitIdentity: "parent:1:PARENT02",
        },
      ],
    );
    assert.deepEqual(plan.stats, {
      totalUnits: 2,
      executableUnits: 2,
      skippedUnits: 0,
      candidateStats: {
        total: 2,
        accepted: 2,
        skipped: 0,
        reasons: {},
      },
    });
    assert.isFalse(preflightCalled);
    assert.isFalse(buildCalled);
  });

  it("passes preflight continue context to buildRequest without mutating selection", async function () {
    const captured: any[] = [];
    const workflow = {
      manifest: {
        id: "preflight-continue",
        label: "Preflight Continue",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          preflight: "hooks/preflight.js",
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        preflight: async () => ({
          kind: "continue",
          context: { source: "local-probe" },
        }),
        buildRequest: async (args: any) => {
          captured.push(args);
          return {
            kind: "pass-through.run.v1",
            taskName: "Preflight Continue",
            selectionContext: args.selectionContext,
          };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const selectionContext = makeCanonicalSelectionContext();
    const requests = await executeBuildRequests({
      workflow,
      selectionContext,
    });

    assert.lengthOf(requests, 1);
    assert.deepEqual(captured[0].preflight.context, {
      source: "local-probe",
    });
    assert.equal(captured[0].selectionContext.items[0].ref.key, "PARENT01");
    assert.notProperty(captured[0].selectionContext, "preflight");
    assert.deepEqual((requests as any).__preflight.requestUnits[0].context, {
      source: "local-probe",
    });
  });

  it("executes without a global AbortController and aborts its signal when the hook run ends", async function () {
    const capturedSignals: CancellationSignal[] = [];
    const workflow = {
      manifest: {
        id: "execution-signal",
        label: "Execution Signal",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        buildRequest: async (args: any) => {
          const signal = args.runtime.signal as CancellationSignal;
          capturedSignals.push(signal);
          assert.isFalse(signal.aborted);
          return {
            kind: "pass-through.run.v1",
            taskName: "Execution Signal",
            selectionContext: args.selectionContext,
          };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const abortControllerDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "AbortController",
    );
    let requests;
    try {
      delete (globalThis as { AbortController?: unknown }).AbortController;
      requests = await executeBuildRequests({
        workflow,
        selectionContext: makeCanonicalSelectionContext(),
      });
    } finally {
      if (abortControllerDescriptor) {
        Object.defineProperty(
          globalThis,
          "AbortController",
          abortControllerDescriptor,
        );
      }
    }

    assert.lengthOf(requests, 1);
    assert.lengthOf(capturedSignals, 1);
    assert.isTrue(capturedSignals[0].aborted);
  });

  it("links the caller-provided runtime signal into host cancellation", async function () {
    const upstream = createCancellationController();
    upstream.abort();
    let observedSignalAborted: boolean | undefined;
    let observedHostErrorCode: string | undefined;
    const workflow = {
      manifest: {
        id: "execution-signal-upstream",
        label: "Execution Signal Upstream",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        buildRequest: async (args: any) => {
          observedSignalAborted = (args.runtime.signal as CancellationSignal)
            .aborted;
          try {
            await args.runtime.hostApi.file.readText("E:/missing/probe.txt");
          } catch (error) {
            observedHostErrorCode = (error as { code?: string })?.code;
          }
          return {
            kind: "pass-through.run.v1",
            taskName: "Execution Signal Upstream",
            selectionContext: args.selectionContext,
          };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const requests = await executeBuildRequests({
      workflow,
      selectionContext: makeCanonicalSelectionContext(),
      runtime: { signal: upstream.signal },
    });

    assert.lengthOf(requests, 1);
    assert.isTrue(observedSignalAborted);
    assert.equal(observedHostErrorCode, "canceled");
  });

  it("expands preflight replacement units and records aggregate metadata", async function () {
    const buildPreflights: any[] = [];
    const workflow = {
      manifest: {
        id: "preflight-replace",
        label: "Preflight Replace",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          preflight: "hooks/preflight.js",
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        preflight: async () => ({
          kind: "replace-units",
          context: { file: "paper.pdf" },
          aggregate: {
            id: "paper",
            mode: "single-apply",
            applyWhen: "all-succeeded",
            orderBy: "unit.order",
          },
          units: [
            { id: "part-2", order: 2, context: { page_ranges: "201-300" } },
            { id: "part-1", order: 1, context: { page_ranges: "1-200" } },
          ],
        }),
        buildRequest: async (args: any) => {
          buildPreflights.push(args.preflight);
          return {
            kind: "pass-through.run.v1",
            taskName: args.preflight.unitId,
            selectionContext: args.selectionContext,
          };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const requests = await executeBuildRequests({
      workflow,
      selectionContext: makeCanonicalSelectionContext(),
    });

    assert.lengthOf(requests, 2);
    assert.deepEqual(
      buildPreflights.map((entry) => entry.unitId),
      ["part-2", "part-1"],
    );
    assert.deepEqual(buildPreflights[0].context, {
      file: "paper.pdf",
      page_ranges: "201-300",
    });
    assert.deepEqual((requests as any).__preflight.aggregates[0], {
      id: "paper",
      mode: "single-apply",
      applyWhen: "all-succeeded",
      orderBy: "unit.order",
      requestIndexes: [0, 1],
    });
  });

  it("records preflight short-circuit apply without calling buildRequest", async function () {
    let buildCalled = false;
    const workflow = {
      manifest: {
        id: "preflight-short-circuit",
        label: "Preflight Short Circuit",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          preflight: "hooks/preflight.js",
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        preflight: async () => ({
          kind: "short-circuit-apply",
          context: { source: "zotero-translate-search" },
          apply: {
            resultJson: { kind: "metadata", title: "Resolved" },
          },
        }),
        buildRequest: async () => {
          buildCalled = true;
          return { kind: "pass-through.run.v1" };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const requests = await executeBuildRequests({
      workflow,
      selectionContext: makeCanonicalSelectionContext(),
    });

    assert.lengthOf(requests, 0);
    assert.isFalse(buildCalled);
    assert.lengthOf((requests as any).__preflight.shortCircuitApplies, 1);
    assert.deepEqual(
      (requests as any).__preflight.shortCircuitApplies[0].runResult.resultJson,
      { kind: "metadata", title: "Resolved" },
    );
  });

  it("executes preflight short-circuit apply when no provider requests remain", async function () {
    const root = await createWorkflowRoot({
      id: "seam-preflight-short-circuit-entry",
      preflightBody: [
        "export async function preflight({ selectionContext }) {",
        "  const parent = selectionContext.items[0].ref;",
        "  return {",
        "    kind: 'short-circuit-apply',",
        "    context: { source: 'entry-short-circuit' },",
        "    apply: {",
        "      parent,",
        "      resultJson: { kind: 'metadata', title: 'Resolved From Preflight' },",
        "    },",
        "  };",
        "}",
        "",
      ].join("\n"),
      applyResultBody: [
        "export async function applyResult({ parent, runtime, resultContext }) {",
        "  await runtime.hostApi.notes.create({",
        "    operationId: `short-circuit:${parent.libraryId}:${parent.key}`,",
        "    placement: { kind: 'child', parentRef: parent },",
        "    content: { format: 'html', value: `<p data-zs-short-circuit='ok'>${resultContext.resultJson.title}</p>` },",
        "  });",
        "  return { ok: true };",
        "}",
        "",
      ].join("\n"),
    });
    const loaded = await loadWorkflowManifests(root);
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "seam-preflight-short-circuit-entry",
    );
    assert.isOk(workflow);

    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Short Circuit Entry Parent" },
    });
    const toasts: string[] = [];
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      createLine(args: { text?: string }) {
        toasts.push(String(args?.text || ""));
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
      close() {
        return this;
      }
    };

    try {
      await executeWorkflowFromCurrentSelection({
        win: {
          ZoteroPane: {
            getSelectedItems: () => [parent],
          },
          alert: (message: string) => {
            throw new Error(`unexpected modal alert: ${message}`);
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: workflow!,
      });
    } finally {
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    const parentItem = Zotero.Items.get(parent.id)!;
    const notes = parentItem.getNotes();
    assert.isAtLeast(notes.length, 1);
    const newest = Zotero.Items.get(notes[notes.length - 1])!;
    assert.include(newest.getNote(), "data-zs-short-circuit");
    assert.include(newest.getNote(), "Resolved From Preflight");
    assert.isTrue(
      toasts.some(
        (entry) => /succeeded=1/.test(entry) && /failed=0/.test(entry),
      ),
      `missing short-circuit completion toast: ${JSON.stringify(toasts)}`,
    );
    assert.isFalse(
      listRuntimeLogs({
        workflowId: "seam-preflight-short-circuit-entry",
      }).some(
        (entry) => entry.stage === "trigger-no-requests-after-duplicate-guard",
      ),
      "short-circuit apply should not halt at duplicate guard",
    );
  });

  it("records preflight skip without building provider requests", async function () {
    let buildCalled = false;
    const workflow = {
      manifest: {
        id: "preflight-skip",
        label: "Preflight Skip",
        provider: "pass-through",
        ...parentInputPlanningV2,
        hooks: {
          preflight: "hooks/preflight.js",
          buildRequest: "hooks/buildRequest.js",
          applyResult: "hooks/applyResult.js",
        },
      },
      hooks: {
        preflight: async () => ({ kind: "skip", reason: "not applicable" }),
        buildRequest: async () => {
          buildCalled = true;
          return { kind: "pass-through.run.v1" };
        },
        applyResult: async () => ({ ok: true }),
      },
    } as any;

    const requests = await executeBuildRequests({
      workflow,
      selectionContext: makeCanonicalSelectionContext(),
    });

    assert.lengthOf(requests, 0);
    assert.isFalse(buildCalled);
    assert.equal((requests as any).__preflight.skippedUnits, 1);
  });

  it("supports deterministic preparation testing via injected seam dependencies", async function () {
    const alerts: string[] = [];
    const logs: string[] = [];
    const fakeWorkflow = {
      manifest: {
        id: "seam-prepare-no-valid",
        label: "Seam Prepare No Valid",
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "pass-through-local",
        type: "pass-through",
        baseUrl: "local://pass-through",
        auth: { kind: "none" },
      },
      requestKind: "pass-through.run.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "pass-through",
    };

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: (message: string) => {
            alerts.push(message);
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        messageFormatter: createLocalizedMessageFormatter(),
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        appendRuntimeLog: (entry) => {
          logs.push(entry.stage);
        },
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        planWorkflowExecutionUnits: async () => {
          const error = new Error("skip all");
          (error as any).code = "NO_VALID_INPUT_UNITS";
          (error as any).skippedUnits = 2;
          throw error;
        },
        alertWindow: (_win, message) => {
          alerts.push(message);
        },
      },
    );

    assert.equal(result.status, "halted");
    assert.include(alerts[0], "skipped=2");
    assert.include(logs, "trigger-no-valid-input");
  });

  it("reuses an explicit selection-context snapshot across preview and preparation", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-selection-context-override",
        label: "Selection Context Override",
        hooks: { applyResult: "hooks/applyResult.js" },
        inputs: { member: { kind: "parent" }, grouping: { mode: "each" } },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "pass-through-local",
        type: "pass-through",
        baseUrl: "local://pass-through",
        auth: { kind: "none" },
      },
      requestKind: "pass-through.run.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "pass-through",
    };
    const lockedContext = makeCanonicalSelectionContext();
    const plannedContexts: unknown[] = [];
    const deps = {
      resolveWorkflowExecutionOptionsPreview: () =>
        ({
          workflowParams: {},
          providerOptions: {},
          runOptions: {},
        }) as any,
      planWorkflowExecutionUnits: async (args: {
        selectionContext: unknown;
      }) => {
        plannedContexts.push(args.selectionContext);
        return planSingleWorkflowUnit({
          selectionContext: args.selectionContext,
        });
      },
      resolveWorkflowExecutionContext: async () => fakeExecutionContext as any,
      appendRuntimeLog: () => undefined,
      alertWindow: () => undefined,
    };

    const preview = await buildWorkflowExecutionUnitPreview(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => {
              throw new Error("preview must not read live selection");
            },
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: lockedContext,
      },
      deps,
    );
    assert.equal(preview.status, "success");

    const preparation = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => {
              throw new Error("preparation must not read live selection");
            },
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        messageFormatter: createLocalizedMessageFormatter(),
        selectionContextOverride: lockedContext,
      },
      deps,
    );
    assert.equal(preparation.status, "ready");
    assert.lengthOf(plannedContexts, 2);
    assert.strictEqual(plannedContexts[0], lockedContext);
    assert.strictEqual(plannedContexts[1], lockedContext);
  });

  it("resolves SkillRunner skill display metadata during preparation", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-prepare-skill-display",
        label: "Seam Prepare Skill Display",
        i18n: {
          defaultLocale: "zh-CN",
          messages: {
            "zh-CN": {
              "skills.literature-analysis.name": "文献分析",
              "skills.tag-regulator.name": "标签规范器",
            },
          },
        },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "skillrunner-local",
        type: "skillrunner",
        baseUrl: "http://127.0.0.1:8030",
        auth: { kind: "none" },
      },
      requestKind: "skillrunner.sequence.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "skillrunner",
    };

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        messageFormatter: createLocalizedMessageFormatter(),
        suppressUiFeedback: true,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        appendRuntimeLog: () => undefined,
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        resolveWorkflowExecutionOptionsPreview: () =>
          ({
            workflowParams: {},
            providerOptions: {},
            runOptions: {},
          }) as any,
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                { id: "digest", skill_id: "literature-analysis" },
                { id: "tag", skill_id: "tag-regulator" },
              ],
              final_step_id: "tag",
            },
          ] as any,
        scanPluginSkillRegistry: async () =>
          ({
            entries: [],
            entriesById: {
              "literature-analysis": {
                skillId: "literature-analysis",
                skillName: "Literature Analysis",
              },
              "tag-regulator": {
                skillId: "tag-regulator",
                skillName: "Tag Regulator",
              },
            },
            diagnostics: [],
          }) as any,
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    const built = await buildPreparedWorkflowUnitExecution(
      {
        prepared: result.prepared,
        unit: result.prepared.plan.units[0],
      },
      {
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                { id: "digest", skill_id: "literature-analysis" },
                { id: "tag", skill_id: "tag-regulator" },
              ],
              final_step_id: "tag",
            },
          ] as any,
        scanPluginSkillRegistry: async () =>
          ({
            entries: [],
            entriesById: {
              "literature-analysis": {
                skillId: "literature-analysis",
                skillName: "Literature Analysis",
              },
              "tag-regulator": {
                skillId: "tag-regulator",
                skillName: "Tag Regulator",
              },
            },
            diagnostics: [],
          }) as any,
      },
    );
    assert.equal(built.status, "ready");
    if (built.status !== "ready") {
      return;
    }
    assert.deepEqual(built.built.skillDisplayById, {
      "literature-analysis": {
        skillId: "literature-analysis",
        skillName: "文献分析",
      },
      "tag-regulator": {
        skillId: "tag-regulator",
        skillName: "标签规范器",
      },
    });
  });

  it("adapts SkillRunner-style requests to ACP skill run requests during preparation", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-acp-adapt",
        label: "Seam ACP Adapt",
        request: { kind: "skillrunner.job.v1" },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "acp-local",
        type: "acp",
        baseUrl: "local://acp",
        auth: { kind: "none" },
      },
      requestKind: "acp.skill.run.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "acp",
    };

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.job.v1",
              skill_id: "literature-analysis",
              taskName: "Example",
              upload_files: [
                { key: "source_path", path: "D:/real/example.md" },
              ],
              input: {
                source_path: "inputs/source_path/example.md",
              },
            },
          ] as any,
        resolveWorkflowExecutionContext: async () => fakeExecutionContext,
        alertWindow: () => undefined,
        appendRuntimeLog: () => undefined,
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    assert.equal(
      result.prepared.executionContext.requestKind,
      "acp.skill.run.v1",
    );
    const built = await buildPreparedWorkflowUnitExecution(
      {
        prepared: result.prepared,
        unit: result.prepared.plan.units[0],
      },
      {
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.job.v1",
              skill_id: "literature-analysis",
              taskName: "Example",
              upload_files: [
                { key: "source_path", path: "D:/real/example.md" },
              ],
              input: {
                source_path: "inputs/source_path/example.md",
              },
            },
          ] as any,
      },
    );
    assert.equal(built.status, "ready");
    if (built.status !== "ready") {
      return;
    }
    assert.deepEqual(built.built.requests, [
      {
        kind: "acp.skill.run.v1",
        skill_id: "literature-analysis",
        taskName: "Example",
        input: {
          source_path: "D:/real/example.md",
        },
        runtime_options: {
          zotero_host_access: {
            required: true,
          },
        },
      },
    ]);
  });

  it("translates required ZoteroHostAccess into SkillRunner runtime env", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-skillrunner-zotero-host-access",
        label: "Seam SkillRunner ZoteroHostAccess",
        provider: "skillrunner",
        execution: {
          zoteroHostAccess: {
            required: true,
          },
        },
        request: { kind: "skillrunner.job.v1" },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "skillrunner-local",
        type: "skillrunner",
        baseUrl: "http://127.0.0.1:8030",
        auth: { kind: "none" },
      },
      requestKind: "skillrunner.job.v1",
      workflowParams: {},
      providerOptions: {},
      runOptions: {
        zoteroHostAccess: {
          autoApproveWrites: true,
        },
      },
      providerId: "skillrunner",
    };
    const logs: Array<{ stage: string; details?: unknown }> = [];

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.job.v1",
              skill_id: "literature-search-ingest",
              runtime_options: {
                execution_mode: "interactive",
                env: {
                  KEEP_ME: "yes",
                  ZOTERO_BRIDGE_ENDPOINT: "http://old.example/bridge/v2",
                  ZOTERO_BRIDGE_CONNECTION_MODE: "local",
                },
                zotero_host_access: {
                  required: true,
                  auto_approve_writes: true,
                },
              },
              parameter: { query: "exact paper" },
            },
          ] as any,
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        buildSkillRunnerHostBridgeEnv: async (args) => {
          assert.equal(args.backendUrl, "http://127.0.0.1:8030");
          return {
            ok: true,
            endpoint: "http://127.0.0.1:27655/bridge/v2",
            connectionMode: "local",
            env: {
              ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
              ZOTERO_BRIDGE_TOKEN: "runtime-token",
              ZOTERO_BRIDGE_CONNECTION_MODE: "local",
            },
          };
        },
        alertWindow: () => undefined,
        appendRuntimeLog: (entry) => {
          logs.push({ stage: entry.stage, details: entry.details });
        },
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    const issuedScopes: Array<{ kind: string; frontendScopeId: string }> = [];
    const built = await buildPreparedWorkflowUnitExecution(
      {
        prepared: result.prepared,
        unit: result.prepared.plan.units[0],
      },
      {
        executeBuildRequests: async () => {
          const request = {
            kind: "skillrunner.job.v1",
            skill_id: "literature-search-ingest",
            runtime_options: {
              execution_mode: "interactive",
              env: {
                KEEP_ME: "yes",
                ZOTERO_BRIDGE_ENDPOINT: "http://old.example/bridge/v2",
                ZOTERO_BRIDGE_CONNECTION_MODE: "local",
              },
              zotero_host_access: {
                required: true,
                auto_approve_writes: true,
              },
            },
            parameter: { query: "exact paper" },
          };
          return [
            request,
            { ...request, parameter: { query: "second paper" } },
          ] as any;
        },
        buildSkillRunnerHostBridgeEnv: async (args) => {
          assert.equal(args.backendUrl, "http://127.0.0.1:8030");
          assert.equal(args.scope.kind, "skillrunner-run");
          assert.match(args.scope.frontendScopeId, /^skillrunner-scope-/);
          issuedScopes.push(args.scope);
          return {
            ok: true,
            endpoint: "http://127.0.0.1:27655/bridge/v2",
            connectionMode: "local",
            env: {
              ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
              ZOTERO_BRIDGE_TOKEN: `runtime-token-${args.scope.frontendScopeId}`,
              ZOTERO_BRIDGE_CONNECTION_MODE: "local",
            },
          };
        },
        appendRuntimeLog: (entry) => {
          logs.push({ stage: entry.stage, details: entry.details });
        },
      },
    );
    assert.equal(built.status, "ready");
    if (built.status !== "ready") {
      return;
    }
    const runtimeOptions = (built.built.requests[0] as any).runtime_options;
    assert.equal(runtimeOptions.execution_mode, "interactive");
    assert.isTrue(runtimeOptions.no_cache);
    assert.notProperty(runtimeOptions, "workspace");
    const env = runtimeOptions.env;
    const scope = JSON.parse(env.ZOTERO_BRIDGE_SCOPE);
    const secondEnv = (built.built.requests[1] as any).runtime_options.env;
    const secondScope = JSON.parse(secondEnv.ZOTERO_BRIDGE_SCOPE);
    assert.deepEqual(scope, issuedScopes[0]);
    assert.deepEqual(secondScope, issuedScopes[1]);
    assert.notEqual(scope.frontendScopeId, secondScope.frontendScopeId);
    assert.notEqual(env.ZOTERO_BRIDGE_TOKEN, secondEnv.ZOTERO_BRIDGE_TOKEN);
    assert.deepEqual(
      { ...env, ZOTERO_BRIDGE_SCOPE: undefined },
      {
        KEEP_ME: "yes",
        ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
        ZOTERO_BRIDGE_TOKEN: `runtime-token-${scope.frontendScopeId}`,
        ZOTERO_BRIDGE_CONNECTION_MODE: "local",
        ZOTERO_BRIDGE_SCOPE: undefined,
      },
    );
    assert.equal(scope.kind, "skillrunner-run");
    assert.match(scope.frontendScopeId, /^skillrunner-scope-/);
    assert.notProperty(scope, "requestId");
    assert.notProperty(scope, "runId");
    assert.include(
      logs.map((entry) => entry.stage),
      "skillrunner_zotero_host_access_env_injected",
    );
    assert.isUndefined(
      (built.built.requests[0] as any).runtime_options.zotero_host_access,
    );
  });

  it("translates sequence ZoteroHostAccess into SkillRunner runtime env", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-skillrunner-sequence-zotero-host-access",
        label: "Seam SkillRunner Sequence ZoteroHostAccess",
        provider: "skillrunner",
        execution: {
          zoteroHostAccess: {
            required: true,
          },
        },
        request: { kind: "skillrunner.sequence.v1" },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "skillrunner-local",
        type: "skillrunner",
        baseUrl: "http://127.0.0.1:8030",
        auth: { kind: "none" },
      },
      requestKind: "skillrunner.sequence.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "skillrunner",
    };

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "one",
                  skill_id: "debug-sequence-probe-emit",
                  mode: "auto",
                },
              ],
              final_step_id: "one",
              runtime_options: {
                env: {
                  KEEP_ME: "yes",
                  ZOTERO_BRIDGE_TOKEN: "old-token",
                },
                zotero_host_access: {
                  required: true,
                },
              },
            },
          ] as any,
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        buildSkillRunnerHostBridgeEnv: async () => ({
          ok: true,
          endpoint: "http://127.0.0.1:27655/bridge/v2",
          connectionMode: "local",
          env: {
            ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
            ZOTERO_BRIDGE_TOKEN: "runtime-token",
            ZOTERO_BRIDGE_CONNECTION_MODE: "local",
          },
        }),
        alertWindow: () => undefined,
        appendRuntimeLog: () => undefined,
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    const built = await buildPreparedWorkflowUnitExecution(
      {
        prepared: result.prepared,
        unit: result.prepared.plan.units[0],
      },
      {
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "one",
                  skill_id: "debug-sequence-probe-emit",
                  mode: "auto",
                },
              ],
              final_step_id: "one",
              runtime_options: {
                env: {
                  KEEP_ME: "yes",
                  ZOTERO_BRIDGE_TOKEN: "old-token",
                },
                zotero_host_access: {
                  required: true,
                },
              },
            },
          ] as any,
        buildSkillRunnerHostBridgeEnv: async () => ({
          ok: true,
          endpoint: "http://127.0.0.1:27655/bridge/v2",
          connectionMode: "local",
          env: {
            ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
            ZOTERO_BRIDGE_TOKEN: "runtime-token",
            ZOTERO_BRIDGE_CONNECTION_MODE: "local",
          },
        }),
      },
    );
    assert.equal(built.status, "ready");
    if (built.status !== "ready") {
      return;
    }
    const runtimeOptions = (built.built.requests[0] as any).runtime_options;
    assert.isTrue(runtimeOptions.no_cache);
    assert.notProperty(runtimeOptions, "workspace");
    const env = runtimeOptions.env;
    const scope = JSON.parse(env.ZOTERO_BRIDGE_SCOPE);
    assert.deepEqual(
      { ...env, ZOTERO_BRIDGE_SCOPE: undefined },
      {
        KEEP_ME: "yes",
        ZOTERO_BRIDGE_ENDPOINT: "http://127.0.0.1:27655/bridge/v2",
        ZOTERO_BRIDGE_TOKEN: "runtime-token",
        ZOTERO_BRIDGE_CONNECTION_MODE: "local",
        ZOTERO_BRIDGE_SCOPE: undefined,
      },
    );
    assert.equal(scope.kind, "skillrunner-run");
    assert.match(scope.frontendScopeId, /^skillrunner-scope-/);
    assert.notProperty(scope, "requestId");
    assert.notProperty(scope, "runId");
  });

  it("does not translate sequence ZoteroHostAccess for ACP backends", async function () {
    const fakeWorkflow = {
      manifest: {
        id: "seam-acp-sequence-zotero-host-access",
        label: "Seam ACP Sequence ZoteroHostAccess",
        provider: "skillrunner",
        execution: {
          zoteroHostAccess: {
            required: true,
          },
        },
        request: { kind: "skillrunner.sequence.v1" },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "acp-local",
        type: "acp",
        baseUrl: "local://acp",
        auth: { kind: "none" },
      },
      requestKind: "skillrunner.sequence.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "acp",
    };
    let envBuilderCalled = false;

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: () => undefined,
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "one",
                  skill_id: "debug-sequence-probe-emit",
                  mode: "auto",
                },
              ],
              final_step_id: "one",
              runtime_options: {
                zotero_host_access: {
                  required: true,
                },
              },
            },
          ] as any,
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        buildSkillRunnerHostBridgeEnv: async () => {
          envBuilderCalled = true;
          return {
            ok: false,
            code: "should_not_be_called",
            message: "ACP backend must not use SkillRunner env injection",
          };
        },
        alertWindow: () => undefined,
        appendRuntimeLog: () => undefined,
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    const built = await buildPreparedWorkflowUnitExecution(
      {
        prepared: result.prepared,
        unit: result.prepared.plan.units[0],
      },
      {
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "one",
                  skill_id: "debug-sequence-probe-emit",
                  mode: "auto",
                },
              ],
              final_step_id: "one",
              runtime_options: {
                zotero_host_access: {
                  required: true,
                },
              },
            },
          ] as any,
        buildSkillRunnerHostBridgeEnv: async () => {
          envBuilderCalled = true;
          return {
            ok: false,
            code: "should_not_be_called",
            message: "ACP backend must not use SkillRunner env injection",
          };
        },
      },
    );
    assert.equal(built.status, "ready");
    assert.equal(envBuilderCalled, false);
    if (built.status !== "ready") {
      return;
    }
    assert.deepEqual((built.built.requests[0] as any).runtime_options, {
      zotero_host_access: {
        required: true,
      },
    });
  });

  it("halts SkillRunner preparation when required Host Bridge env is unavailable", async function () {
    const alerts: string[] = [];
    const fakeWorkflow = {
      manifest: {
        id: "seam-skillrunner-zotero-host-access-missing-env",
        label: "Seam SkillRunner Missing Host Bridge Env",
        provider: "skillrunner",
        execution: {
          zoteroHostAccess: {
            required: true,
          },
        },
        request: { kind: "skillrunner.job.v1" },
        hooks: {
          applyResult: "hooks/applyResult.js",
        },
      },
    } as any;
    const fakeExecutionContext = {
      backend: {
        id: "skillrunner-local",
        type: "skillrunner",
        baseUrl: "http://127.0.0.1:8030",
        auth: { kind: "none" },
      },
      requestKind: "skillrunner.job.v1",
      workflowParams: {},
      providerOptions: {},
      providerId: "skillrunner",
    };

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
          alert: (message: string) => {
            alerts.push(message);
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: fakeWorkflow,
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        executeBuildRequests: async () =>
          [
            {
              kind: "skillrunner.job.v1",
              skill_id: "literature-search-ingest",
              runtime_options: {
                zotero_host_access: {
                  required: true,
                },
              },
            },
          ] as any,
        resolveWorkflowExecutionContext: async () =>
          fakeExecutionContext as any,
        buildSkillRunnerHostBridgeEnv: async () => ({
          ok: false,
          code: "host_bridge_remote_lan_disabled",
          message: "LAN access is disabled",
          details: {
            backendUrl: "http://192.168.13.10:9813",
            advertisedHostSource: "auto",
            token: "must-not-appear",
          },
        }),
        alertWindow: (_win, message) => {
          alerts.push(message);
        },
        appendRuntimeLog: (entry) => {
          if (entry.stage === "skillrunner-host-bridge-env-unavailable") {
            assert.include(
              JSON.stringify(entry.details),
              "advertisedHostSource",
            );
            assert.notInclude(JSON.stringify(entry.details), "must-not-appear");
          }
        },
      },
    );

    assert.equal(result.status, "ready");
    if (result.status !== "ready") {
      return;
    }
    let thrown: unknown;
    try {
      await buildPreparedWorkflowUnitExecution(
        {
          prepared: result.prepared,
          unit: result.prepared.plan.units[0],
        },
        {
          executeBuildRequests: async () =>
            [
              {
                kind: "skillrunner.job.v1",
                skill_id: "literature-search-ingest",
                runtime_options: {
                  zotero_host_access: {
                    required: true,
                  },
                },
              },
            ] as any,
          buildSkillRunnerHostBridgeEnv: async () => ({
            ok: false,
            code: "host_bridge_remote_lan_disabled",
            message: "LAN access is disabled",
            details: {
              backendUrl: "http://192.168.13.10:9813",
              advertisedHostSource: "auto",
              token: "must-not-appear",
            },
          }),
        },
      );
    } catch (error) {
      thrown = error;
    }
    assert.equal(
      (thrown as { code?: string } | undefined)?.code,
      "host_bridge_remote_lan_disabled",
    );
    assert.lengthOf(alerts, 0);
  });

  it("keeps request-build failure messaging parity through seam entrypoint", async function () {
    const root = await createWorkflowRoot({
      id: "seam-build-failed",
      buildRequestBody: [
        "export async function buildRequest() {",
        "  throw new Error('build request exploded');",
        "}",
        "",
      ].join("\n"),
    });
    const loaded = await loadWorkflowManifests(root);
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "seam-build-failed",
    );
    assert.isOk(workflow);

    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Build Failed Parent" },
    });
    const toasts: string[] = [];
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      createLine(args: { text?: string }) {
        toasts.push(String(args?.text || ""));
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
      close() {
        return this;
      }
    };
    const win = {
      ZoteroPane: {
        getSelectedItems: () => [parent],
      },
      alert: (message: string) => {
        throw new Error(`unexpected modal alert: ${message}`);
      },
    } as unknown as _ZoteroTypes.MainWindow;

    try {
      await executeWorkflowFromCurrentSelection({
        win,
        workflow: workflow!,
      });
    } finally {
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.isTrue(
      toasts.some(
        (entry) =>
          /failed=1/.test(entry) && /build request exploded/.test(entry),
      ),
      `missing build failure toast: ${JSON.stringify(toasts)}`,
    );
  });

  it("uses safe preparation error messaging when input planning throws unexpectedly", async function () {
    const alerts: string[] = [];
    const logs: Array<{ stage?: string; details?: unknown }> = [];
    const workflow = {
      manifest: {
        id: "seam-planning-error",
        label: "Seam Planning Error",
        provider: "pass-through",
        trigger: { requiresSelection: true },
        request: { kind: "skillrunner.job.v1" },
        hooks: { applyResult: "hooks/applyResult.js" },
      },
    } as any;

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow,
        messageFormatter: createLocalizedMessageFormatter(),
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: (async () => {
          throw new Error("raw input planning secret");
        }) as any,
        resolveWorkflowExecutionContext: (async () => ({})) as any,
        buildSkillRunnerHostBridgeEnv: async () => ({ ok: true, env: {} }),
        alertWindow: (_win, message) => {
          alerts.push(message);
        },
        appendRuntimeLog: (entry) => {
          logs.push(entry);
        },
      },
    );

    assert.equal(result.status, "halted");
    assert.isTrue(
      alerts.some((message) =>
        /Unable to check workflow inputs|无法检查工作流输入/.test(message),
      ),
      `missing safe preparation alert: ${JSON.stringify(alerts)}`,
    );
    assert.isFalse(
      alerts.some((message) => message.includes("raw input planning secret")),
      `preparation alert leaked raw exception: ${JSON.stringify(alerts)}`,
    );
    const failureLog = logs.find((entry) => entry.stage === "build-requests-failed");
    assert.isOk(failureLog);
    assert.include(JSON.stringify(failureLog!.details), "raw input planning secret");
  });

  it("uses safe preparation error messaging when execution context resolution throws unexpectedly", async function () {
    const alerts: string[] = [];
    const logs: Array<{ stage?: string; details?: unknown }> = [];
    const workflow = {
      manifest: {
        id: "seam-context-error",
        label: "Seam Context Error",
        provider: "pass-through",
        trigger: { requiresSelection: true },
        request: { kind: "skillrunner.job.v1" },
        hooks: { applyResult: "hooks/applyResult.js" },
      },
    } as any;

    const result = await runWorkflowPreparationSeam(
      {
        win: {
          ZoteroPane: {
            getSelectedItems: () => [{ id: 1 }],
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow,
        messageFormatter: createLocalizedMessageFormatter(),
        selectionContextOverride: makeCanonicalSelectionContext(),
      },
      {
        planWorkflowExecutionUnits: planSingleWorkflowUnit as any,
        resolveWorkflowExecutionContext: (async () => {
          throw new Error("raw execution context secret");
        }) as any,
        buildSkillRunnerHostBridgeEnv: async () => ({ ok: true, env: {} }),
        alertWindow: (_win, message) => {
          alerts.push(message);
        },
        appendRuntimeLog: (entry) => {
          logs.push(entry);
        },
      },
    );

    assert.equal(result.status, "halted");
    assert.isTrue(
      alerts.some((message) =>
        /Unable to check workflow inputs|无法检查工作流输入/.test(message),
      ),
      `missing safe preparation alert: ${JSON.stringify(alerts)}`,
    );
    assert.isFalse(
      alerts.some((message) => message.includes("raw execution context secret")),
      `preparation alert leaked raw exception: ${JSON.stringify(alerts)}`,
    );
    const failureLog = logs.find(
      (entry) => entry.stage === "execution-context-failed",
    );
    assert.isOk(failureLog);
    assert.include(JSON.stringify(failureLog!.details), "raw execution context secret");
  });

  it("keeps mixed success/failure summary parity after seam refactor", async function () {
    const root = await createWorkflowRoot({
      id: "seam-mixed-outcomes",
      applyResultBody: [
        "export async function applyResult({ request, runtime }) {",
        "  const ref = request.targetParentRef;",
        "  const detail = await runtime.hostApi.library.getItemDetail(ref);",
        "  const title = String(detail.item?.title || '');",
        "  if (/Fail/.test(title)) {",
        "    throw new Error('forced apply failure');",
        "  }",
        "  await runtime.hostApi.notes.create({",
        "    operationId: `seam-mixed:${ref.libraryId}:${ref.key}`,",
        "    placement: { kind: 'child', parentRef: ref },",
        "    content: { format: 'html', value: '<p data-zs-seam-mixed=\"ok\">ok</p>' },",
        "  });",
        "  return { ok: true };",
        "}",
        "",
      ].join("\n"),
    });
    const loaded = await loadWorkflowManifests(root);
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "seam-mixed-outcomes",
    );
    assert.isOk(workflow);

    const parentA = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Mixed Success Parent" },
    });
    const parentB = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Mixed Fail Parent" },
    });
    const toasts: string[] = [];
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      createLine(args: { text?: string }) {
        toasts.push(String(args?.text || ""));
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
    };
    const win = {
      ZoteroPane: {
        getSelectedItems: () => [parentA, parentB],
      },
      alert: (message: string) => {
        throw new Error(`unexpected modal alert: ${message}`);
      },
    } as unknown as _ZoteroTypes.MainWindow;

    setZoteroLibrarySourcePageQueryAdapterForTests({
      async queryAsync(_sql, _params, context) {
        assert.include([parentA.id, parentB.id], context.criteria.parentItemId);
        assert.include(["notes", "attachments", "annotations"], context.domain);
        return context.kind === "count" ? [{ total: 0 }] : [];
      },
      async hydrateItems() {
        assert.fail("the fixture parents have no children to hydrate");
      },
    });
    try {
      await executeWorkflowFromCurrentSelection({
        win,
        workflow: workflow!,
      });
    } finally {
      resetZoteroLibrarySourcePageQueryAdapterForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.isTrue(
      toasts.some((entry) => /started\. jobs=2/i.test(entry)),
      `missing start toast: ${JSON.stringify(toasts)}`,
    );
    assert.isFalse(
      toasts.some((entry) => /job 1\/2 succeeded/i.test(entry)),
      `success job toast should be summarized instead: ${JSON.stringify(toasts)}`,
    );
    assert.isTrue(
      toasts.some((entry) => /job 2\/2 failed/i.test(entry)),
      `missing failed job toast: ${JSON.stringify(toasts)}`,
    );
    assert.isTrue(
      toasts.some(
        (entry) =>
          /succeeded=1/.test(entry) &&
          /failed=1/.test(entry) &&
          /Failure reasons:/.test(entry) &&
          /job-[01] .*forced apply failure/.test(entry),
      ),
      `missing summary toast: ${JSON.stringify(toasts)}`,
    );
  });

  it("suppresses workflow execution toasts when showNotifications is false", async function () {
    const root = await createWorkflowRoot({
      id: "seam-notifications-disabled",
      execution: {
        feedback: {
          showNotifications: false,
        },
      },
    });
    const loaded = await loadWorkflowManifests(root);
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "seam-notifications-disabled",
    );
    assert.isOk(workflow);

    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Notifications Disabled Parent" },
    });
    const toasts: string[] = [];
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      createLine(args: { text?: string }) {
        toasts.push(String(args?.text || ""));
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
      close() {
        return this;
      }
    };
    const win = {
      ZoteroPane: {
        getSelectedItems: () => [parent],
      },
      alert: (message: string) => {
        throw new Error(`unexpected modal alert: ${message}`);
      },
    } as unknown as _ZoteroTypes.MainWindow;

    try {
      await executeWorkflowFromCurrentSelection({
        win,
        workflow: workflow!,
      });
    } finally {
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(toasts, []);
    assert.isAtLeast(
      listHostBridgeNotificationEvents({}).notifications.length,
      1,
      "expected hidden workflow notifications to remain in the Hub",
    );
    const logs = listRuntimeLogs({
      workflowId: "seam-notifications-disabled",
    });
    assert.isTrue(
      logs.some((entry) => entry.stage === "trigger-finished"),
      "expected runtime logs to remain available",
    );
  });

  it("surfaces configurable workflow settings-gate failures instead of silently no-oping", async function () {
    const root = await createWorkflowRoot({
      id: "seam-configurable-gate-failure",
      parameters: {
        mode: {
          type: "string",
          default: "strict",
        },
      },
    });
    const loaded = await loadWorkflowManifests(root);
    const workflow = loaded.workflows.find(
      (entry) => entry.manifest.id === "seam-configurable-gate-failure",
    );
    assert.isOk(workflow);

    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Seam Configurable Gate Failure Parent" },
    });
    let selectionReads = 0;
    const toasts: string[] = [];
    const runtime = globalThis as typeof globalThis & {
      ztoolkit?: Record<string, unknown>;
      addon?: { data?: { ztoolkit?: Record<string, unknown> } };
    };
    const previousToolkit = runtime.ztoolkit;
    const previousAddonToolkit = runtime.addon?.data?.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    runtime.ztoolkit.Dialog = class MockFailingDialog {
      addCell() {
        return this;
      }
      setDialogData() {
        return this;
      }
      open() {
        throw new Error("dialog exploded");
      }
    };
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      createLine(args: { text?: string }) {
        toasts.push(String(args?.text || ""));
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
      close() {
        return this;
      }
    };
    runtime.addon = runtime.addon || {};
    runtime.addon.data = runtime.addon.data || {};
    runtime.addon.data.ztoolkit = runtime.ztoolkit;

    try {
      await executeWorkflowFromCurrentSelection({
        win: {
          ZoteroPane: {
            getSelectedItems: () => {
              selectionReads += 1;
              return [parent];
            },
          },
          alert: (message: string) => {
            throw new Error(`unexpected modal alert: ${message}`);
          },
        } as unknown as _ZoteroTypes.MainWindow,
        workflow: workflow!,
        requireSettingsGate: true,
      });
    } finally {
      if (typeof previousToolkit === "undefined") {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit = previousToolkit;
      }
      if (runtime.addon?.data) {
        if (typeof previousAddonToolkit === "undefined") {
          delete runtime.addon.data.ztoolkit;
        } else {
          runtime.addon.data.ztoolkit = previousAddonToolkit;
        }
      }
    }

    assert.isTrue(
      toasts.some(
        (entry) =>
          /settings gate failed/.test(entry) && /dialog exploded/.test(entry),
      ),
      `missing settings gate failure toast: ${JSON.stringify(toasts)}`,
    );
    assert.equal(selectionReads, 1);

    const logs = listRuntimeLogs({
      workflowId: "seam-configurable-gate-failure",
    });
    const failureLog = logs.find(
      (entry) => entry.stage === "settings-gate-failed",
    );
    const failureDetails = (failureLog?.details || {}) as Record<
      string,
      unknown
    >;
    assert.isOk(failureLog);
    assert.equal(failureDetails.workflowSource, "");
    assert.equal(failureDetails.gateStage, "dialog-open");
  });

  it("fails closed when the trigger-time selection snapshot cannot be captured", async function () {
    clearRuntimeLogs();
    const workflow = {
      manifest: {
        id: "seam-selection-capture-failure",
        label: "Selection Capture Failure",
        provider: "pass-through",
        execution: { feedback: { showNotifications: true } },
        hooks: { applyResult: "hooks/applyResult.js" },
      },
    } as any;

    await executeWorkflowFromCurrentSelection({
      win: {
        ZoteroPane: {
          getSelectedItems: () => {
            throw new Error("selection unavailable");
          },
        },
        alert: () => undefined,
      } as unknown as _ZoteroTypes.MainWindow,
      workflow,
    });

    const logs = listRuntimeLogs({
      workflowId: "seam-selection-capture-failure",
    });
    const failure = logs.find(
      (entry) => entry.stage === "selection-context-capture-failed",
    );
    assert.isOk(failure);
    assert.isString((failure?.details as Record<string, unknown>)?.reason);
    assert.isFalse(logs.some((entry) => entry.stage === "trigger-start"));
  });

  it("supports feedback seam verification without UI runtime", function () {
    const toasts: string[] = [];
    const formatter = createLocalizedMessageFormatter();
    emitWorkflowStartToast(
      {
        workflowLabel: "Seam Feedback",
        totalJobs: 2,
        messageFormatter: formatter,
      },
      {
        showToast: (payload) => toasts.push(payload.text),
      },
    );
    emitWorkflowJobToasts(
      {
        workflowLabel: "Seam Feedback",
        totalJobs: 2,
        outcomes: [
          {
            index: 0,
            taskLabel: "task-a",
            succeeded: true,
            jobId: "job-1",
          },
          {
            index: 1,
            taskLabel: "task-b",
            succeeded: false,
            reason: "failed",
            jobId: "job-2",
          },
        ],
        messageFormatter: formatter,
      },
      {
        showToast: (payload) => toasts.push(payload.text),
      },
    );
    emitWorkflowFinishSummary(
      {
        win: {} as _ZoteroTypes.MainWindow,
        workflowLabel: "Seam Feedback",
        succeeded: 1,
        failed: 1,
        skipped: 0,
        failureReasons: ["job-1: failed"],
        messageFormatter: formatter,
      },
      {
        showToast: (payload) => toasts.push(payload.text),
      },
    );

    assert.lengthOf(toasts, 4);
    assert.include(
      toasts,
      formatter.startToast({
        workflowLabel: "Seam Feedback",
        totalJobs: 2,
      }),
    );
    assert.include(
      toasts,
      formatter.jobToastSuccess({
        workflowLabel: "Seam Feedback",
        taskLabel: "task-a",
        index: 1,
        total: 2,
      }),
    );
    assert.include(
      toasts,
      formatter.jobToastFailed({
        workflowLabel: "Seam Feedback",
        taskLabel: "task-b",
        index: 2,
        total: 2,
        reason: "failed",
      }),
    );
    assert.include(
      toasts,
      formatter.summary({
        workflowLabel: "Seam Feedback",
        succeeded: 1,
        failed: 1,
        skipped: 0,
      }) +
        "\n" +
        formatter.failureReasonsTitle +
        "\n" +
        "1. job-1: failed",
    );
  });

  it("auto-closes the workflow start toast", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const closeTimers: number[] = [];
    const showCloseTimes: Array<number | undefined> = [];
    const options: Array<Record<string, unknown> | undefined> = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      constructor(_title: string, ctorOptions?: Record<string, unknown>) {
        options.push(ctorOptions);
      }

      createLine() {
        return this;
      }

      show(closeTime?: number) {
        showCloseTimes.push(closeTime);
        return this;
      }

      startCloseTimer(ms: number) {
        closeTimers.push(ms);
        return this;
      }
    };

    try {
      emitWorkflowStartToast({
        workflowLabel: "Seam Feedback",
        totalJobs: 2,
        messageFormatter: createLocalizedMessageFormatter(),
      });
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(closeTimers, [2000]);
    assert.deepEqual(showCloseTimes, [2000]);
    assert.equal(options[0]?.closeTime, 2000);
  });

  it("prefixes workflow toast text with semantic emoji without duplicating existing prefixes", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const texts: string[] = [];
    const icons: string[] = [];
    const types: string[] = [];
    let updateIconCalls = 0;
    const registeredIcons: Array<[string, string]> = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";

      static setIconURI(key: string, uri: string) {
        registeredIcons.push([key, uri]);
      }

      createLine(args: { text?: string; icon?: string; type?: string }) {
        this.text = String(args?.text || "");
        texts.push(this.text);
        icons.push(String(args?.icon || ""));
        types.push(String(args?.type || ""));
        return this;
      }

      updateIcons() {
        updateIconCalls += 1;
        return this;
      }

      show() {
        return this;
      }

      startCloseTimer() {
        return this;
      }
    };

    try {
      showWorkflowToast({
        text: "Workflow started.",
        type: "default",
        semantic: "start",
      });
      showWorkflowToast({
        text: "Workflow succeeded.",
        type: "success",
      });
      showWorkflowToast({
        text: "✅ Already prefixed.",
        type: "success",
      });
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(texts, [
      "🚀 Workflow started.",
      "✅ Workflow succeeded.",
      "✅ Already prefixed.",
    ]);
    assert.deepEqual(types, ["default", "success", "success"]);
    assert.equal(updateIconCalls, 3);
    assert.isTrue(
      registeredIcons.every(
        ([key, icon]) =>
          ["default", "success", "error"].includes(key) &&
          icon.endsWith("/content/icons/favicon.png"),
      ),
      `workflow toast should register plugin favicon on current ProgressWindow: ${JSON.stringify(registeredIcons)}`,
    );
    assert.isTrue(
      icons.every((icon) => icon.endsWith("/content/icons/favicon.png")),
      `workflow toast icons should use plugin favicon: ${JSON.stringify(icons)}`,
    );
  });

  it("keeps apply completion summary visible while suppressing successful per-job noise", function () {
    const outcomes = [
      {
        index: 0,
        taskLabel: "task-a",
        succeeded: true,
        jobId: "job-1",
      },
      {
        index: 1,
        taskLabel: "task-b",
        succeeded: false,
        reason: "failed",
        jobId: "job-2",
      },
    ];

    assert.deepEqual(
      selectWorkflowJobOutcomesForToasts({
        outcomes,
        totalJobs: 2,
        skipped: 0,
      }),
      [outcomes[1]],
    );
    assert.isTrue(
      shouldEmitWorkflowFinishSummaryToast({
        outcomes: [outcomes[0]],
        totalJobs: 1,
        skipped: 0,
      }),
      "single successful apply should still emit a finish summary toast",
    );
  });

  it("caps visible workflow execution toasts at three newest sticky notifications", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: string[] = [];
    const closed: string[] = [];
    const closeTimers: number[] = [];
    const options: Array<Record<string, unknown> | undefined> = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";

      constructor(_title: string, ctorOptions?: Record<string, unknown>) {
        options.push(ctorOptions);
      }

      createLine(args: { text?: string }) {
        this.text = String(args?.text || "");
        return this;
      }

      show() {
        shown.push(this.text);
        return this;
      }

      startCloseTimer(ms: number) {
        closeTimers.push(ms);
        return this;
      }

      close() {
        closed.push(this.text);
        return this;
      }
    };

    try {
      for (const text of ["one", "two", "three", "four"]) {
        showWorkflowToast(
          {
            text,
            type: "default",
          },
          {
            sticky: true,
            bounded: true,
          },
        );
      }
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(shown, ["one", "two", "three", "four"]);
    assert.deepEqual(closed, ["one"]);
    assert.deepEqual(closeTimers, []);
    assert.isTrue(options.every((entry) => entry?.closeOnClick === true));
    assert.isTrue(options.every((entry) => entry?.closeTime === 0));
  });

  it("bounds workflow-callable toasts per caller and denies non-interactive display", async function () {
    resetWorkflowToastStateForTests();
    await clearRuntimeLogs();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: Array<{ text: string; type: string }> = [];
    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";
      private type = "";
      createLine(args: { text?: string; type?: string }) {
        this.text = String(args.text || "");
        this.type = String(args.type || "");
        return this;
      }
      show() {
        shown.push({ text: this.text, type: this.type });
        return this;
      }
      startCloseTimer() {
        return this;
      }
    };

    try {
      const first = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const second = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      for (let index = 0; index < 5; index += 1) {
        assert.isUndefined(first.toast({ text: `first-${index}` }));
      }
      assert.isUndefined(second.toast({ text: "second", type: "success" }));
      let limited: unknown;
      try {
        first.toast({ text: "sixth" });
      } catch (error) {
        limited = error;
      }
      assert.strictEqual(
        (limited as { code?: string })?.code,
        "resource_limited",
      );
      assert.lengthOf(shown, 6);
      assert.strictEqual(shown[0].type, "default");
      assert.lengthOf(listHostBridgeNotificationEvents({}).notifications, 6);

      const nonInteractive = createWorkflowNotificationOwner({
        interactionMode: "non_interactive",
      });
      let denied: unknown;
      try {
        nonInteractive.toast({ text: "hidden" });
      } catch (error) {
        denied = error;
      }
      assert.strictEqual(
        (denied as { code?: string })?.code,
        "interaction_required",
      );
      assert.isTrue(
        listRuntimeLogs({}).some(
          (entry) => entry.stage === "workflow-host.notifications",
        ),
      );
      assert.throws(
        () => first.toast({ text: "x".repeat(4097) }),
        /character limit/,
      );
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("shows one workflow progress window and coalesces rapid updates", async function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const created: Array<{ text: string; progress?: number }> = [];
    const changed: Array<{ text?: string; progress?: number }> = [];
    const nativeCloses: string[] = [];
    let lineText = "";
    let lineProgress: number | undefined;

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      win = {
        close: () => nativeCloses.push(lineText),
      };

      createLine(args: { text?: string; progress?: number }) {
        lineText = String(args.text || "");
        lineProgress = args.progress;
        created.push({ text: lineText, progress: lineProgress });
        return this;
      }

      show() {
        return this;
      }

      changeLine(args: { text?: string; progress?: number }) {
        if (typeof args.text === "string") lineText = args.text;
        lineProgress = args.progress;
        changed.push(args);
        return this;
      }

      updateIcons() {
        return this;
      }
    };

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const progress = owner.createProgress({ text: "Exporting" });
      progress.update({ text: "Exporting 1/3", progress: 33 });
      progress.update({ text: "Exporting 2/3", progress: 66 });

      assert.deepEqual(changed, []);
      await new Promise((resolve) => setTimeout(resolve, 130));
      assert.deepEqual(created, [{ text: "Exporting", progress: 100 }]);
      assert.deepEqual(changed, [
        { text: "Exporting 2/3", progress: 66 },
      ]);
      assert.lengthOf(
        listHostBridgeNotificationEvents({}).notifications.filter(
          (event) => event.type === "toast.progress",
        ),
        1,
      );
      progress.close();
      assert.deepEqual(nativeCloses, ["Exporting 2/3"]);
      assert.lengthOf(created, 1);
      assert.lengthOf(
        listHostBridgeNotificationEvents({}).notifications.filter(
          (event) => event.type === "toast.progress",
        ),
        1,
      );
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("validates workflow progress and shares the caller quota without evicting other callers", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const closed: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";
      win = {
        close: () => closed.push(this.text),
      };

      createLine(args: { text?: string }) {
        this.text = String(args.text || "");
        return this;
      }
      show() {
        return this;
      }
      startCloseTimer() {
        return this;
      }
      changeLine(args: { text?: string }) {
        if (typeof args.text === "string") this.text = args.text;
        return this;
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const first = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const second = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      for (const progress of [Number.NaN, -1, 101]) {
        let invalid: unknown;
        try {
          first.createProgress({ text: "Invalid", progress });
        } catch (error) {
          invalid = error;
        }
        assert.strictEqual(
          (invalid as { code?: string })?.code,
          "invalid_request",
        );
      }
      for (const text of ["", "   "]) {
        let invalid: unknown;
        try {
          first.createProgress({ text });
        } catch (error) {
          invalid = error;
        }
        assert.strictEqual(
          (invalid as { code?: string })?.code,
          "invalid_request",
        );
      }
      let limitedText: unknown;
      try {
        first.createProgress({ text: "x".repeat(4097) });
      } catch (error) {
        limitedText = error;
      }
      assert.strictEqual(
        (limitedText as { code?: string })?.code,
        "resource_limited",
      );

      const progress = first.createProgress({
        text: "Exporting",
        progress: 10,
      });
      let invalidUpdate: unknown;
      try {
        progress.update({ progress: Number.POSITIVE_INFINITY });
      } catch (error) {
        invalidUpdate = error;
      }
      assert.strictEqual(
        (invalidUpdate as { code?: string })?.code,
        "invalid_request",
      );
      for (let index = 0; index < 4; index += 1) {
        first.toast({ text: `toast-${index}` });
      }
      let limited: unknown;
      try {
        first.toast({ text: "sixth" });
      } catch (error) {
        limited = error;
      }
      assert.strictEqual(
        (limited as { code?: string })?.code,
        "resource_limited",
      );

      for (let index = 0; index < 4; index += 1) {
        showWorkflowToast(
          { text: `bounded-${index}` },
          { sticky: true, bounded: true },
        );
      }
      assert.deepEqual(closed, ["bounded-0"]);
      closed.length = 0;

      const otherProgress = second.createProgress({
        text: "Other caller",
      });
      assert.deepEqual(closed, []);
      progress.close();
      assert.deepEqual(closed, ["Exporting"]);
      otherProgress.close();
      assert.deepEqual(closed, ["Exporting", "Other caller"]);

      const nonInteractive = createWorkflowNotificationOwner({
        interactionMode: "non_interactive",
      });
      let denied: unknown;
      try {
        nonInteractive.createProgress({ text: "hidden" });
      } catch (error) {
        denied = error;
      }
      assert.strictEqual(
        (denied as { code?: string })?.code,
        "interaction_required",
      );
      assert.deepEqual((denied as { details?: unknown })?.details, {
        member: "notifications.createProgress",
      });
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("rejects malformed workflow progress requests as invalid_request", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      win = { close: () => undefined };
      createLine() {
        return this;
      }
      show() {
        return this;
      }
      changeLine() {
        return this;
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      for (const request of [null, undefined, { text: null }, { text: 42 }]) {
        let invalid: unknown;
        try {
          owner.createProgress(request as never);
        } catch (error) {
          invalid = error;
        }
        assert.strictEqual(
          (invalid as { code?: string })?.code,
          "invalid_request",
        );
      }
      const progress = owner.createProgress({ text: "Exporting" });
      for (const update of [
        null,
        undefined,
        { text: null },
        { text: 42 },
      ]) {
        let invalid: unknown;
        try {
          progress.update(update as never);
        } catch (error) {
          invalid = error;
        }
        assert.strictEqual(
          (invalid as { code?: string })?.code,
          "invalid_request",
        );
      }
      progress.close();
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("preserves shared caller quota when one notification owner disposes", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: string[] = [];
    const closed: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";
      win = { close: () => closed.push(this.text) };
      createLine(args: { text?: string }) {
        this.text = String(args.text || "");
        return this;
      }
      show() {
        shown.push(this.text);
        return this;
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const callerScope = {};
      const first = createWorkflowNotificationOwner({
        interactionMode: "interactive",
        callerScope,
      });
      const second = createWorkflowNotificationOwner({
        interactionMode: "interactive",
        callerScope,
      });
      for (let index = 0; index < 4; index += 1) {
        second.createProgress({ text: `second-${index}` });
      }
      first.createProgress({ text: "first" });
      first.dispose();
      assert.deepEqual(closed, ["first"]);

      second.createProgress({ text: "second-4" });
      let limited: unknown;
      try {
        second.createProgress({ text: "second-5" });
      } catch (error) {
        limited = error;
      }
      assert.strictEqual(
        (limited as { code?: string })?.code,
        "resource_limited",
      );
      assert.lengthOf(shown, 6);
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("returns an inert progress controller after notification owner dispose", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";
      win = { close: () => undefined };
      createLine(args: { text?: string }) {
        this.text = String(args.text || "");
        return this;
      }
      show() {
        shown.push(this.text);
        return this;
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      owner.createProgress({ text: "Before dispose" });
      owner.dispose();
      const late = owner.createProgress({ text: "After dispose" });
      late.update({ text: "Ignored", progress: 50 });
      late.close();

      assert.deepEqual(shown, ["Before dispose"]);
      assert.lengthOf(
        listHostBridgeNotificationEvents({}).notifications.filter(
          (event) => event.type === "toast.progress",
        ),
        1,
      );
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("clears delayed workflow progress icon refreshes on termination", async function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const refreshes = new Map<string, number>();

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";
      win = { close: () => undefined };
      createLine(args: { text?: string }) {
        this.text = String(args.text || "");
        return this;
      }
      show() {
        return this;
      }
      updateIcons() {
        refreshes.set(this.text, (refreshes.get(this.text) || 0) + 1);
        return this;
      }
    };

    try {
      const explicitOwner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const explicit = explicitOwner.createProgress({ text: "explicit" });
      explicit.close();

      const disposeOwner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      disposeOwner.createProgress({ text: "dispose" });
      disposeOwner.dispose();

      const globalOwner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      globalOwner.createProgress({ text: "global" });
      closeVisibleWorkflowToasts();

      await new Promise((resolve) => setTimeout(resolve, 550));
      assert.deepEqual(Object.fromEntries(refreshes), {
        explicit: 1,
        dispose: 1,
        global: 1,
      });
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("terminates workflow progress on user close, dispose, global close, and reset", async function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const instances: Array<{
      text: string;
      progress?: number;
      win: { close: () => void };
    }> = [];
    const changed: Array<{ text?: string; progress?: number }> = [];
    const nativeCloses: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      text = "";
      progress: number | undefined;
      win = {
        close: () => nativeCloses.push(this.text),
      };

      constructor() {
        instances.push(this);
      }
      createLine(args: { text?: string; progress?: number }) {
        this.text = String(args.text || "");
        this.progress = args.progress;
        return this;
      }
      show() {
        return this;
      }
      changeLine(args: { text?: string; progress?: number }) {
        if (typeof args.text === "string") this.text = args.text;
        this.progress = args.progress;
        changed.push(args);
        return this;
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const stage = owner.createProgress({ text: "Reading stage" });
      assert.strictEqual(instances[0].progress, 100);
      stage.update({ progress: 40 });
      await new Promise((resolve) => setTimeout(resolve, 130));
      stage.update({ text: "Next stage" });
      await new Promise((resolve) => setTimeout(resolve, 130));
      assert.deepEqual(changed, [
        { progress: 40 },
        { text: "Next stage", progress: 100 },
      ]);

      const userClosed = owner.createProgress({ text: "User closes" });
      userClosed.update({ text: "Late update", progress: 50 });
      instances[1].win.close();
      await new Promise((resolve) => setTimeout(resolve, 130));
      userClosed.update({ text: "Reopen attempt", progress: 60 });
      userClosed.close();
      await new Promise((resolve) => setTimeout(resolve, 130));
      assert.deepEqual(changed, [
        { progress: 40 },
        { text: "Next stage", progress: 100 },
      ]);
      assert.deepEqual(nativeCloses, ["User closes"]);

      owner.dispose();
      stage.update({ text: "After dispose" });
      await new Promise((resolve) => setTimeout(resolve, 130));
      assert.notInclude(nativeCloses, "After dispose");
      assert.deepEqual(changed, [
        { progress: 40 },
        { text: "Next stage", progress: 100 },
      ]);
      assert.include(nativeCloses, "Next stage");

      const globalOwner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const globallyClosed = globalOwner.createProgress({ text: "Global" });
      globallyClosed.update({ text: "Global late" });
      closeVisibleWorkflowToasts();
      await new Promise((resolve) => setTimeout(resolve, 130));
      globallyClosed.update({ text: "Global reopened" });
      assert.deepEqual(changed, [
        { progress: 40 },
        { text: "Next stage", progress: 100 },
      ]);

      const resetOwner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const resetClosed = resetOwner.createProgress({ text: "Reset" });
      resetClosed.update({ text: "Reset late" });
      resetWorkflowToastStateForTests();
      await new Promise((resolve) => setTimeout(resolve, 130));
      resetClosed.update({ text: "Reset reopened" });
      assert.deepEqual(changed, [
        { progress: 40 },
        { text: "Next stage", progress: 100 },
      ]);
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("returns an inert workflow progress controller when the UI is unavailable", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      runtime.ztoolkit.ProgressWindow = undefined;
      const missing = owner.createProgress({ text: "No UI" });
      assert.deepEqual(Object.keys(missing).sort(), ["close", "update"]);
      missing.update({ text: "Still inert", progress: 10 });
      missing.close();

      runtime.ztoolkit.ProgressWindow = class BrokenProgressWindow {
        createLine() {
          throw new Error("progress UI failed");
        }
      };
      const broken = owner.createProgress({ text: "Broken UI" });
      assert.deepEqual(Object.keys(broken).sort(), ["close", "update"]);
      broken.update({ text: "Still inert" });
      broken.close();

      runtime.ztoolkit.ProgressWindow = class WorkingProgressWindow {
        win = { close: () => undefined };
        createLine() {
          return this;
        }
        show() {
          return this;
        }
        updateIcons() {
          return this;
        }
      };
      const recovered = owner.createProgress({ text: "Recovered" });
      recovered.close();
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("ignores workflow progress UI update failures", async function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const nativeCloses: string[] = [];

    runtime.ztoolkit.ProgressWindow = class FailingProgressWindow {
      private text = "";
      win = { close: () => nativeCloses.push(this.text) };

      createLine(args: { text?: string }) {
        this.text = String(args.text || "");
        return this;
      }
      show() {
        return this;
      }
      changeLine() {
        throw new Error("progress update failed");
      }
      updateIcons() {
        return this;
      }
    };

    try {
      const owner = createWorkflowNotificationOwner({
        interactionMode: "interactive",
      });
      const progress = owner.createProgress({ text: "Exporting" });
      progress.update({ text: "Exporting halfway", progress: 50 });
      await new Promise((resolve) => setTimeout(resolve, 130));
      progress.close();
      assert.deepEqual(nativeCloses, ["Exporting"]);
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) delete runtime.ztoolkit;
      else runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
    }
  });

  it("deduplicates workflow toasts by key and clears dedup state on reset or close", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";

      createLine(args: { text?: string }) {
        this.text = String(args?.text || "");
        return this;
      }

      show() {
        shown.push(this.text);
        return this;
      }

      startCloseTimer() {
        return this;
      }

      close() {
        return this;
      }
    };

    try {
      showWorkflowToast({
        text: "first",
        type: "default",
        dedupKey: "backend:one",
        dedupWindowMs: 60_000,
      });
      showWorkflowToast({
        text: "duplicate",
        type: "default",
        dedupKey: "backend:one",
        dedupWindowMs: 60_000,
      });
      showWorkflowToast({
        text: "second backend",
        type: "default",
        dedupKey: "backend:two",
        dedupWindowMs: 60_000,
      });
      resetWorkflowToastStateForTests();
      showWorkflowToast({
        text: "after reset",
        type: "default",
        dedupKey: "backend:one",
        dedupWindowMs: 60_000,
      });
      closeVisibleWorkflowToasts();
      showWorkflowToast({
        text: "after close",
        type: "default",
        dedupKey: "backend:one",
        dedupWindowMs: 60_000,
      });
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(shown, [
      "first",
      "second backend",
      "after reset",
      "after close",
    ]);
  });

  it("records short toasts in the Hub and suppresses duplicate display groups across owners", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const shown: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";

      createLine(args: { text?: string }) {
        this.text = String(args?.text || "");
        return this;
      }
      show() {
        shown.push(this.text);
        return this;
      }
      startCloseTimer() {
        return this;
      }
      close() {
        return this;
      }
    };

    try {
      showWorkflowToast({
        text: "Task submitted.",
        type: "default",
        semantic: "start",
        owner: "workflow",
        displayGroupKey: "task:submit:run-1",
      });
      showWorkflowToast({
        text: "Backend accepted task.",
        type: "default",
        semantic: "start",
        owner: "backend",
        displayGroupKey: "task:submit:run-1",
      });
    } finally {
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(shown, ["🚀 Task submitted."]);
    assert.lengthOf(listHostBridgeNotificationEvents({}).notifications, 1);
    const allEvents = listHostBridgeNotificationEvents({
      includeSuppressed: true,
    }).notifications;
    assert.lengthOf(allEvents, 2);
    assert.strictEqual(allEvents[1].suppressed, true);
  });

  it("closes visible workflow toasts when the plugin window unloads", function () {
    resetWorkflowToastStateForTests();
    const runtime = globalThis as { ztoolkit?: Record<string, unknown> };
    const createdToolkit = !runtime.ztoolkit;
    runtime.ztoolkit = runtime.ztoolkit || {};
    const originalProgressWindow = runtime.ztoolkit.ProgressWindow;
    const closed: string[] = [];

    runtime.ztoolkit.ProgressWindow = class MockProgressWindow {
      private text = "";

      createLine(args: { text?: string }) {
        this.text = String(args?.text || "");
        return this;
      }

      show() {
        return this;
      }

      startCloseTimer() {
        return this;
      }

      close() {
        closed.push(this.text);
        return this;
      }
    };

    try {
      showWorkflowToast(
        {
          text: "one",
          type: "default",
        },
        {
          sticky: true,
          bounded: true,
        },
      );
      showWorkflowToast(
        {
          text: "two",
          type: "default",
        },
        {
          sticky: true,
          bounded: true,
        },
      );

      closeVisibleWorkflowToasts();
      closeVisibleWorkflowToasts();
    } finally {
      resetWorkflowToastStateForTests();
      if (createdToolkit) {
        delete runtime.ztoolkit;
      } else {
        runtime.ztoolkit!.ProgressWindow = originalProgressWindow;
      }
    }

    assert.deepEqual(closed, ["one", "two"]);
  });

  it("uses full-parallel queue concurrency for backend-backed providers", function () {
    let capturedConcurrency = -1;
    let enqueueCount = 0;
    const queueStub = {
      enqueue() {
        enqueueCount += 1;
        return `job-${enqueueCount}`;
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-skillrunner-parallel",
              label: "Seam SkillRunner Parallel",
            },
          } as any,
          requests: [{ id: 1 }, { id: 2 }, { id: 3 }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "backend-1",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedConcurrency = config.concurrency;
          return queueStub as any;
        },
      },
    );

    assert.equal(capturedConcurrency, 3);
    assert.deepEqual(runState.jobIds, ["job-1", "job-2", "job-3"]);
  });

  it("carries single SkillRunner request skill id into task metadata", function () {
    const enqueuedJobs: any[] = [];
    const queueStub = {
      enqueue(job: any) {
        enqueuedJobs.push(job);
        return `job-${enqueuedJobs.length}`;
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-single-skillrunner-skill",
              label: "Seam Single SkillRunner Skill",
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.job.v1",
              skill_id: "literature-analysis",
              taskName: "Selected Paper",
            },
          ],
          skillDisplayById: {
            "literature-analysis": {
              skillId: "literature-analysis",
              skillName: "Literature Analysis",
            },
          },
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "backend-1",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        createQueue: () => queueStub as any,
      },
    );

    assert.deepEqual(runState.jobIds, ["job-1"]);
    assert.equal(enqueuedJobs[0].meta.skillId, "literature-analysis");
    assert.equal(enqueuedJobs[0].meta.skillName, "Literature Analysis");
  });

  it("passes sequence step result contexts to applyResult hooks", async function () {
    let capturedSequence: any;
    const queueStub = {
      getJob() {
        return {
          id: "job-1",
          state: "succeeded",
          meta: {
            targetParentID: 123,
            backendId: "acp-backend",
            backendType: "acp",
            providerId: "acp",
            runId: "run-1",
          },
          result: {
            status: "succeeded",
            requestId: "tag-request",
            fetchType: "result",
            resultJson: { ok: true },
            responseJson: {},
            sequence: {
              workflow_run_id: "workflow-run-1",
              final_step_id: "tag",
              steps: [
                {
                  step_id: "digest",
                  request_id: "digest-request",
                  output: { digest_path: "D:/workspace/result/digest.md" },
                  result: {
                    status: "succeeded",
                    requestId: "digest-request",
                    fetchType: "result",
                    resultJson: {
                      digest_path: "D:/workspace/result/digest.md",
                    },
                    responseJson: {},
                  },
                },
                {
                  step_id: "tag",
                  request_id: "tag-request",
                  output: { add_tags: ["topic:sequence"] },
                  result: {
                    status: "succeeded",
                    requestId: "tag-request",
                    fetchType: "result",
                    resultJson: {
                      add_tags: ["topic:sequence"],
                    },
                    responseJson: {},
                  },
                },
              ],
            },
          },
        };
      },
    };

    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "sequence-apply",
              label: "Sequence Apply",
              provider: "acp",
              request: { kind: "skillrunner.sequence.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [{ targetParentRef: { libraryId: 1, key: "PARENT01" } }],
          queue: queueStub as any,
          jobIds: ["job-1"],
          runId: "run-1",
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined as any,
        executeApplyResult: async (args) => {
          capturedSequence = (args.runResult as any).sequence;
          return { ok: true };
        },
      },
    );

    assert.equal(summary.succeeded, 1);
    assert.equal(capturedSequence?.steps?.[0]?.step_id, "digest");
    assert.deepEqual(capturedSequence.steps[0].resultContext.resultJson, {
      digest_path: "D:/workspace/result/digest.md",
    });
    assert.deepEqual(capturedSequence.steps[1].resultContext.resultJson, {
      add_tags: ["topic:sequence"],
    });
  });

  it("waits for provider dispatch settlement before exposing a sealed owner to apply", async function () {
    let releaseDispatch!: () => void;
    const dispatch = new Promise<void>((resolve) => {
      releaseDispatch = resolve;
    });
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "sealed-before-dispatch",
              label: "Sealed before dispatch",
            },
          } as any,
          requests: [{ kind: "skillrunner.job.v1", skill_id: "deterministic" }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "builtin-pi",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "builtin-pi",
              type: "builtin-pi",
              baseUrl: "local://builtin-pi",
            },
          },
        },
      },
      {
        executeWithProvider: async () => {
          await dispatch;
          return {
            status: "succeeded",
            requestId: "sealed-owner",
            fetchType: "result",
            resultJson: {},
            responseJson: {},
          };
        },
        resolveWorkflowJobTerminalResolution: () => ({
          kind: "local-ready",
          slotStatus: "succeeded",
        }),
      },
    );
    let terminalSettled = false;
    void runState.terminalPromise.then(() => {
      terminalSettled = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isFalse(
        terminalSettled,
        "apply must wait for the queue's provider result",
      );
    } finally {
      releaseDispatch();
      await runState.terminalPromise;
    }
    assert.equal(runState.queue.getJob(runState.jobIds[0])?.state, "succeeded");
  });

  it("settles terminal observation when an admitted queue job is missing", async function () {
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "missing-terminal-job",
              label: "Missing Terminal Job",
              provider: "pass-through",
              request: { kind: "pass-through.run.v1" },
            },
          } as any,
          requests: [{ kind: "pass-through.run.v1" }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "pass-through",
            requestKind: "pass-through.run.v1",
            providerOptions: {},
            backend: {
              id: "missing-terminal-job",
              type: "pass-through",
              baseUrl: "local://missing-terminal-job",
            },
          },
        },
      },
      {
        createQueue: () =>
          ({
            enqueue() {
              return "job-missing-after-admission";
            },
            getJob() {
              return undefined;
            },
            waitForIdle() {
              return Promise.resolve();
            },
          }) as any,
      },
    );

    await Promise.race([
      runState.terminalPromise,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("missing job kept terminal observer pending")),
          100,
        ),
      ),
    ]);
  });

  it("maps Workflow Job Terminal Resolution slot statuses to submission slot actions", async function () {
    const cases = [
      {
        slotStatus: "waiting_user",
        initialSlotState: "held",
        expected: ["yield:waiting-user"],
      },
      {
        slotStatus: "waiting_auth",
        initialSlotState: "held",
        expected: ["yield:waiting-auth"],
      },
      {
        slotStatus: "failed_retriable",
        initialSlotState: "held",
        expected: ["yield:recoverable-failure"],
      },
      {
        slotStatus: "running",
        initialSlotState: "yielded",
        expected: ["ensure:remote-resume"],
      },
      {
        slotStatus: "repairing",
        initialSlotState: "yielded",
        expected: ["ensure:remote-resume"],
      },
      {
        slotStatus: "succeeded",
        initialSlotState: "held",
        expected: [],
      },
      {
        slotStatus: "unobserved",
        initialSlotState: "held",
        expected: [],
      },
    ] as const;

    for (const entry of cases) {
      const calls: string[] = [];
      let slotState = entry.initialSlotState;
      runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "slot-observer-workflow",
                label: "Slot Observer Workflow",
                provider: "pass-through",
                request: { kind: "pass-through.run.v1" },
              },
            } as any,
            requests: [{ kind: "pass-through.run.v1" }],
            candidateSkipped: 0,
            executionContext: {
              providerId: "pass-through",
              requestKind: "pass-through.run.v1",
              providerOptions: {},
              backend: {
                id: "slot-observer-backend",
                type: "pass-through",
                baseUrl: "local://slot-observer-backend",
              },
            },
          },
          submissionLineage: {
            submissionId: `submission-${entry.slotStatus}` as never,
            submissionUnitId: `unit-${entry.slotStatus}` as never,
            slot: {
              yield: (reason) => {
                if (slotState === "yielded") {
                  return false;
                }
                calls.push(`yield:${reason}`);
                slotState = "yielded";
                return true;
              },
              ensureSlot: async (reason) => {
                calls.push(`ensure:${reason}`);
                slotState = "resumption-pending";
                return true;
              },
              runWithPrioritySlot: async () => false,
              cancelPendingResumption: () => false,
              snapshot: () =>
                ({
                  state: slotState,
                }) as any,
            },
          } as any,
        },
        {
          createQueue: () =>
            ({
              enqueue() {
                return "job-slot-observer";
              },
              getJob() {
                return {
                  id: "job-slot-observer",
                  state: "running",
                  request: { kind: "pass-through.run.v1" },
                  meta: {},
                };
              },
              waitForIdle() {
                return Promise.resolve();
              },
            }) as any,
          resolveWorkflowJobTerminalResolution: () =>
            ({
              kind: "local-ready",
              slotStatus: entry.slotStatus,
            }) as any,
        },
      );

      await flushMicrotasks();
      assert.deepEqual(calls, entry.expected, entry.slotStatus);
    }
  });

  it("keeps the workflow terminal observer pending until the sequence root is terminal", async function () {
    for (const backendType of ["acp", "skillrunner"] as const) {
      resetPluginStateStoreForTests();
      resetAcpSkillRunsForTests();
      resetSkillRunnerRunStoreForTests();
      const backendId = `${backendType}-observer-backend`;
      const requestId = `${backendType}-observer-prepare-request`;
      const request = {
        kind: "skillrunner.sequence.v1" as const,
        steps: [
          {
            id: "prepare",
            skill_id: "prepare-skill",
            mode: "auto" as const,
            workspace: "new" as const,
          },
          {
            id: "finalize",
            skill_id: "finalize-skill",
            mode: "auto" as const,
            workspace: "reuse-workflow" as const,
          },
        ],
        final_step_id: "finalize",
      };
      let rootJob: any;
      const runState = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: `${backendType}-observer-workflow`,
                label: `${backendType} Observer Workflow`,
                provider: backendType,
                request: { kind: "skillrunner.sequence.v1" },
              },
            } as any,
            requests: [request],
            candidateSkipped: 0,
            executionContext: {
              providerId: backendType,
              requestKind: "skillrunner.sequence.v1",
              providerOptions: {},
              backend: {
                id: backendId,
                type: backendType,
                baseUrl:
                  backendType === "acp"
                    ? "local://acp"
                    : "http://127.0.0.1:8030",
              },
            },
          },
        },
        {
          createQueue: () =>
            ({
              enqueue(job: any) {
                rootJob = job;
                rootJob.id = "job-1";
                rootJob.state = "running";
                return rootJob.id;
              },
              getJob() {
                return rootJob;
              },
              waitForIdle() {
                return Promise.resolve();
              },
            }) as any,
        },
      );
      const jobId = runState.jobIds[0];
      const sequenceRunId = `${runState.runId}-${jobId}`;
      rootJob.meta.requestId = requestId;
      initializeSequenceRunState({
        request,
        backend: {
          id: backendId,
          type: backendType,
          baseUrl:
            backendType === "acp" ? "local://acp" : "http://127.0.0.1:8030",
          auth: { kind: "none" },
        },
        workflowId: `${backendType}-observer-workflow`,
        workflowRunId: sequenceRunId,
        jobId,
      });
      applySequenceRunEvent({
        type: "sequence.step.request_created",
        sequenceRunId,
        stepIndex: 0,
        requestId,
      });
      applySequenceRunEvent({
        type: "sequence.step.succeeded",
        sequenceRunId,
        stepIndex: 0,
        requestId,
        output: { status: "short_circuit" },
        result: {
          status: "succeeded",
          requestId,
          fetchType: "result",
          resultJson: { status: "short_circuit" },
          responseJson: { provider: backendType },
        },
      });

      let terminalSettled = false;
      void runState.terminalPromise.then(() => {
        terminalSettled = true;
      });
      if (backendType === "acp") {
        upsertAcpSkillRun({
          requestId,
          status: "succeeded",
          backendId,
          backendType,
          applyResultState: "succeeded",
          conversationState: "ended",
          conversationRecoveryState: "unavailable",
        });
      } else {
        const run = applySkillRunnerRunEvent({
          type: "submit.local_created",
          init: {
            backendId,
            workflowId: `${backendType}-observer-workflow`,
            workflowRunId: sequenceRunId,
            jobId: `${jobId}:prepare`,
            taskName: "Observer Workflow / prepare",
            skillId: "prepare-skill",
            sequenceRunId,
            sequenceJobId: jobId,
            sequenceStepId: "prepare",
          },
        });
        assert.isOk(run);
        applySkillRunnerRunEvent({
          type: "request.created",
          runKey: run!.runKey,
          requestId,
        });
        applySkillRunnerRunEvent({
          type: "sequence.step.settled",
          runKey: run!.runKey,
          requestId,
          status: "succeeded",
          payload: {
            type: "sequence-step-succeeded",
            requestId,
          },
        });
        applySkillRunnerRunEvent({
          type: "apply.succeeded",
          backendId,
          requestId,
        });
      }
      await flushMicrotasks();
      assert.isFalse(
        terminalSettled,
        `${backendType} observer must ignore a terminal non-final child`,
      );
      assert.deepEqual(
        resolveWorkflowJobTerminalResolution({
          queue: runState.queue,
          workflowRunId: runState.runId,
          jobId,
        }),
        { kind: "pending", slotStatus: "succeeded" },
      );

      initializeSequenceRunState({
        request: {
          kind: "skillrunner.sequence.v1" as const,
          steps: [
            {
              id: "prepare",
              skill_id: "prepare-skill",
              mode: "auto" as const,
              workspace: "new" as const,
            },
          ],
          final_step_id: "prepare",
        },
        backend: {
          id: backendId,
          type: backendType,
          baseUrl:
            backendType === "acp" ? "local://acp" : "http://127.0.0.1:8030",
          auth: { kind: "none" },
        },
        workflowId: `${backendType}-observer-workflow`,
        workflowRunId: sequenceRunId,
        jobId,
      });
      applySequenceRunEvent({
        type: "sequence.step.succeeded",
        sequenceRunId,
        stepIndex: 0,
        requestId,
        output: { status: "done" },
        result: {
          status: "succeeded",
          requestId,
          fetchType: "result",
          resultJson: { status: "done" },
          responseJson: { provider: backendType },
        },
      });
      await runState.terminalPromise;
      assert.isTrue(terminalSettled);
      assert.deepEqual(
        resolveWorkflowJobTerminalResolution({
          queue: runState.queue,
          workflowRunId: runState.runId,
          jobId,
        }),
        {
          kind: "canonical-ready",
          slotStatus: "succeeded",
          outcome: { terminalState: "succeeded", requestId },
        },
        `${backendType} completed short-circuit root should use its last materialized step`,
      );
      if (backendType === "skillrunner") {
        resetSkillRunnerRunStoreForTests();
        const syntheticRootRun = applySkillRunnerRunEvent({
          type: "submit.local_created",
          init: {
            backendId,
            workflowId: `${backendType}-observer-workflow`,
            workflowRunId: runState.runId,
            jobId,
            taskName: "Synthetic sequence root",
          },
        });
        assert.isOk(syntheticRootRun);
        applySkillRunnerRunEvent({
          type: "request.created",
          runKey: syntheticRootRun!.runKey,
          requestId: "synthetic-root-request",
        });
        applySkillRunnerRunEvent({
          type: "backend.terminal",
          runKey: syntheticRootRun!.runKey,
          status: "succeeded",
          backendStatus: "succeeded",
        });
        applySkillRunnerRunEvent({
          type: "apply.succeeded",
          backendId,
          requestId: "synthetic-root-request",
        });
        assert.deepEqual(
          resolveWorkflowJobTerminalResolution({
            queue: runState.queue,
            workflowRunId: runState.runId,
            jobId,
          }),
          { kind: "pending", slotStatus: "unobserved" },
          "completed roots must not fall back to a synthetic root run record",
        );
      }
    }
  });

  it("settles a running ACP job from the canonical canceled run state", async function () {
    resetAcpSkillRunsForTests();
    const providerStarted = deferred<void>();
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-acp-running-terminal",
              label: "ACP Running Terminal",
              provider: "acp",
              request: { kind: "acp.skill-run.v1" },
            },
          } as any,
          requests: [{ kind: "acp.skill-run.v1", skill_id: "demo" }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "acp",
            requestKind: "acp.skill-run.v1",
            providerOptions: {},
            backend: {
              id: "acp-running-terminal",
              type: "acp",
              baseUrl: "local://acp-running-terminal",
            },
          },
        },
      },
      {
        executeWithProvider: async ({ onProgress }) => {
          onProgress?.({
            type: "request-created",
            requestId: "acp-running-request",
          });
          providerStarted.resolve();
          return new Promise(() => undefined);
        },
        openAssistantWorkspaceSidebar: () => undefined,
        selectAcpSkillRun: () => undefined,
      },
    );
    await providerStarted.promise;
    upsertAcpSkillRun({
      requestId: "acp-running-request",
      status: "canceled",
      backendId: "acp-running-terminal",
      backendType: "acp",
      conversationState: "ended",
      conversationRecoveryState: "unavailable",
    });

    await Promise.race([
      runState.terminalPromise,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("terminal observer did not settle")),
          500,
        ),
      ),
    ]);
  });

  it("settles a managed SkillRunner Host success from its receipt after a late backend failure", async function () {
    const { openWorkflowAgentExecution } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    const { bindSkillRunnerWorkflowExecution, buildSkillRunnerSingleRunKey } =
      await import("../../src/modules/skillRunner/run/skillRunnerRunStore");
    resetSkillRunnerRunStoreForTests();
    const workflowRunId = "managed-terminal-run";
    const jobId = "managed-terminal-job";
    const requestId = "managed-terminal-request";
    const backendId = "managed-terminal-backend";
    const executionRef = "managed-terminal-assignment/request";
    const runKey = buildSkillRunnerSingleRunKey({ workflowRunId, jobId });
    applySkillRunnerRunEvent({
      type: "submit.local_created",
      backendId,
      init: {
        runKey,
        backendId,
        workflowId: "managed-terminal-workflow",
        workflowRunId,
        jobId,
        taskName: "managed result",
      } as any,
    });
    applySkillRunnerRunEvent({
      type: "request.created",
      runKey,
      requestId,
    });
    assert.isOk(bindSkillRunnerWorkflowExecution(runKey, executionRef));
    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey,
      status: "failed",
      backendStatus: "failed",
    });

    const execution = openWorkflowAgentExecution({
      executionRef,
      authorize: async () => ({}),
      prepare: async () => ({
        identity: "bundle-id",
        resource: "bundle",
        discard: async () => {},
      }),
      apply: async () => ({ status: "succeeded" as const }),
    });
    await execution.submitResult("bundle");
    const receipt = await execution.waitForProcessing();

    const resolution = resolveWorkflowJobTerminalResolution({
      workflowRunId,
      jobId,
      queue: {
        getJob: () => ({
          id: jobId,
          state: "failed",
          request: { kind: "skillrunner.job.v1" },
          meta: { backendId, backendType: "skillrunner", requestId },
          result: {
            status: "failed",
            requestId,
            workflowExecutionRef: executionRef,
          },
        }),
      } as any,
    });
    assert.deepEqual(resolution, {
      kind: "canonical-ready",
      slotStatus: "succeeded",
      outcome: {
        terminalState: "succeeded",
        requestId,
        submissionId: receipt?.submissionId,
      },
    });
    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey,
      status: "succeeded",
      backendStatus: "succeeded",
    });
    const deferredRecovery = resolveWorkflowJobTerminalResolution({
      workflowRunId,
      jobId,
      queue: {
        getJob: () => ({
          id: jobId,
          state: "succeeded",
          request: { kind: "skillrunner.job.v1" },
          meta: { backendId, backendType: "skillrunner", requestId },
          result: {
            status: "deferred",
            requestId,
          },
        }),
      } as any,
    });
    assert.deepEqual(deferredRecovery, resolution);
    let duplicateApplyCalls = 0;
    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "managed-terminal-workflow",
              label: "Managed terminal workflow",
              provider: "skillrunner",
              request: { kind: "skillrunner.job.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [{ kind: "skillrunner.job.v1" }],
          queue: {
            getJob: () => ({
              id: jobId,
              state: "failed",
              request: { kind: "skillrunner.job.v1" },
              meta: { backendId, backendType: "skillrunner", requestId },
              result: {
                status: "failed",
                requestId,
                workflowExecutionRef: executionRef,
              },
            }),
          } as any,
          jobIds: [jobId],
          runId: workflowRunId,
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined,
        executeApplyResult: async () => {
          duplicateApplyCalls += 1;
          return { ok: true };
        },
      },
    );
    assert.equal(duplicateApplyCalls, 0);
    assert.equal(summary.succeeded, 1);
    assert.deepInclude(summary.jobOutcomes[0], {
      terminalState: "succeeded",
      structuredApplyResult: { submissionId: receipt?.submissionId },
    });
    const settledRun = (
      await import("../../src/modules/skillRunner/run/skillRunnerRunStore")
    ).getSkillRunnerRunRecord(runKey);
    assert.equal(settledRun?.apply.state, "succeeded");
  });

  it("keeps managed aggregate child receipts on the aggregate apply path", async function () {
    const { openWorkflowAgentExecution } =
      await import("../../src/modules/workflowExecution/workflowAgentExecution");
    const { bindSkillRunnerWorkflowExecution, buildSkillRunnerSingleRunKey } =
      await import("../../src/modules/skillRunner/run/skillRunnerRunStore");
    resetSkillRunnerRunStoreForTests();
    const workflowRunId = "managed-aggregate-run";
    const jobId = "managed-aggregate-job";
    const requestId = "managed-aggregate-request";
    const backendId = "managed-aggregate-backend";
    const executionRef = "managed-aggregate-assignment/request";
    const runKey = buildSkillRunnerSingleRunKey({ workflowRunId, jobId });
    applySkillRunnerRunEvent({
      type: "submit.local_created",
      backendId,
      init: {
        runKey,
        backendId,
        workflowId: "managed-aggregate-workflow",
        workflowRunId,
        jobId,
        taskName: "aggregate child",
      } as any,
    });
    applySkillRunnerRunEvent({ type: "request.created", runKey, requestId });
    assert.isOk(bindSkillRunnerWorkflowExecution(runKey, executionRef));
    applySkillRunnerRunEvent({
      type: "backend.terminal",
      runKey,
      status: "failed",
      backendStatus: "failed",
    });
    const execution = openWorkflowAgentExecution({
      executionRef,
      authorize: async () => ({}),
      prepare: async () => ({
        identity: "child-id",
        resource: "child-bundle",
        discard: async () => {},
      }),
      apply: async () => ({
        status: "succeeded" as const,
        evidence: { effect: "step-output" },
      }),
    });
    await execution.submitResult("child-bundle");
    await execution.waitForProcessing();

    const job = {
      id: jobId,
      state: "succeeded",
      request: { kind: "skillrunner.job.v1" },
      meta: { backendId, backendType: "skillrunner", requestId },
      result: {
        status: "succeeded",
        requestId,
        workflowExecutionRef: executionRef,
        resultJson: { artifact: "ready" },
      },
    };
    assert.deepEqual(
      resolveWorkflowJobTerminalResolution({
        workflowRunId,
        jobId,
        queue: { getJob: () => job } as any,
      }),
      { kind: "local-ready", slotStatus: "succeeded" },
    );
    assert.deepEqual(
      resolveWorkflowJobTerminalResolution({
        workflowRunId,
        jobId,
        queue: {
          getJob: () => ({
            ...job,
            request: { kind: "skillrunner.sequence.v1" },
          }),
        } as any,
      }),
      { kind: "pending", slotStatus: "succeeded" },
    );

    let aggregateApplyCalls = 0;
    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "managed-aggregate-workflow",
              label: "Managed aggregate workflow",
              provider: "skillrunner",
              request: { kind: "skillrunner.job.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [{ targetParentRef: { libraryId: 1, key: "PARENT01" } }],
          preflight: {
            requestUnits: [{ unitId: "child-1", unitOrder: 1 }],
            aggregates: [
              {
                id: "group-1",
                mode: "single-apply",
                applyWhen: "all-succeeded",
                orderBy: "unit.order",
                requestIndexes: [0],
              },
            ],
          },
          queue: { getJob: () => job } as any,
          jobIds: [jobId],
          runId: workflowRunId,
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined,
        openRunResultBundleReader: async () =>
          ({
            bundleReader: {},
            dispose: async () => {},
          }) as any,
        createWorkflowResultContext: async ({ runResult }: any) =>
          ({
            resultJson: runResult.resultJson,
            responseJson: runResult.responseJson,
          }) as any,
        createUnavailableBundleReader: () => ({}) as any,
        executeApplyResult: async () => {
          aggregateApplyCalls += 1;
          return { ok: true };
        },
      },
    );
    assert.equal(aggregateApplyCalls, 1);
    assert.equal(summary.succeeded, 1);
    assert.deepEqual(summary.failureReasons, []);
  });

  it("skips apply when terminal resolution is already canonically canceled", async function () {
    let applyCalls = 0;
    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "seam-acp-apply-canceled",
              label: "ACP Apply Canceled",
              provider: "acp",
              request: { kind: "acp.skill-run.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [{ kind: "acp.skill-run.v1", skill_id: "demo" }],
          queue: {
            getJob: () => ({
              id: "job-1",
              state: "running",
              request: { kind: "acp.skill-run.v1" },
              meta: {
                backendId: "acp-apply-canceled",
                backendType: "acp",
                requestId: "stale-acp-apply-request",
              },
            }),
          } as any,
          jobIds: ["job-1"],
          runId: "run-acp-apply-canceled",
          totalJobs: 1,
          idlePromise: new Promise(() => undefined),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined,
        executeApplyResult: async () => {
          applyCalls += 1;
          return { ok: true };
        },
        resolveWorkflowJobTerminalResolution: () => ({
          kind: "canonical-ready",
          slotStatus: "canceled",
          outcome: {
            terminalState: "canceled",
            requestId: "canonical-acp-apply-request",
            reason: "canceled by canonical lifecycle",
          },
        }),
      },
    );

    assert.equal(applyCalls, 0);
    assert.equal(summary.failed, 1);
    assert.equal(summary.jobOutcomes[0]?.terminalState, "canceled");
    assert.equal(
      summary.jobOutcomes[0]?.requestId,
      "canonical-acp-apply-request",
    );
  });

  it("applies preflight short-circuit records through the apply seam", async function () {
    let captured: any;
    const runtimeLogs: any[] = [];
    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "preflight-short-apply",
              label: "Preflight Short Apply",
              provider: "pass-through",
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [],
          preflight: {
            requestUnits: [],
            aggregates: [],
            skippedUnits: 0,
            shortCircuitApplies: [
              {
                index: 0,
                taskLabel: "Metadata",
                parent: 123,
                request: { kind: "workflow.preflight.short-circuit.v1" },
                runResult: {
                  status: "succeeded",
                  requestId: "preflight-request",
                  fetchType: "result",
                  resultJson: { kind: "metadata", title: "Resolved" },
                  responseJson: { kind: "metadata", title: "Resolved" },
                },
                preflight: {
                  planId: "unit-1",
                  unitId: "short-circuit",
                  unitOrder: 0,
                  context: { source: "local" },
                },
              },
            ],
          },
          queue: { getJob: () => undefined } as any,
          jobIds: [],
          runId: "run-1",
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: (entry) => {
          runtimeLogs.push(entry);
        },
        executeApplyResult: async (args) => {
          captured = args;
          return {
            ok: true,
            applyDiagnostics: {
              warningCount: 1,
              warningCodeCounts: { markdown_image_missing: 1 },
            },
          };
        },
      },
    );

    assert.equal(summary.succeeded, 1);
    assert.equal(captured.parent, 123);
    assert.deepEqual(captured.resultContext.resultJson, {
      kind: "metadata",
      title: "Resolved",
    });
    assert.deepEqual(captured.resultContext.preflight.context, {
      source: "local",
    });
    const successLog = runtimeLogs.find(
      (entry) => entry.stage === "apply-succeeded-preflight-short-circuit",
    );
    assert.equal(successLog?.level, "warn");
    assert.equal(successLog?.details?.applyDiagnostics?.warningCount, 1);
  });

  it("applies preflight aggregate children once in unit order", async function () {
    let applyCalls = 0;
    let capturedAggregate: any;
    const runtimeLogs: any[] = [];
    const jobs: Record<string, any> = {
      "job-1": {
        id: "job-1",
        state: "succeeded",
        meta: { targetParentID: 123 },
        result: {
          status: "succeeded",
          requestId: "request-1",
          fetchType: "result",
          resultJson: { part: 2 },
          responseJson: {},
        },
      },
      "job-2": {
        id: "job-2",
        state: "succeeded",
        meta: { targetParentID: 123 },
        result: {
          status: "succeeded",
          requestId: "request-2",
          fetchType: "result",
          resultJson: { part: 1 },
          responseJson: {},
        },
      },
    };

    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "preflight-aggregate-apply",
              label: "Preflight Aggregate Apply",
              provider: "pass-through",
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [{ targetParentID: 123 }, { targetParentID: 123 }],
          preflight: {
            requestUnits: [
              {
                planId: "unit-1",
                unitId: "part-2",
                unitOrder: 2,
                context: { page_ranges: "201-300" },
                aggregate: { id: "paper", mode: "single-apply" },
              },
              {
                planId: "unit-1",
                unitId: "part-1",
                unitOrder: 1,
                context: { page_ranges: "1-200" },
                aggregate: { id: "paper", mode: "single-apply" },
              },
            ],
            shortCircuitApplies: [],
            skippedUnits: 0,
            aggregates: [
              {
                id: "paper",
                mode: "single-apply",
                applyWhen: "all-succeeded",
                orderBy: "unit.order",
                requestIndexes: [0, 1],
              },
            ],
          },
          queue: {
            getJob: (id: string) => jobs[id],
          } as any,
          jobIds: ["job-1", "job-2"],
          runId: "run-1",
          totalJobs: 2,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: (entry) => {
          runtimeLogs.push(entry);
        },
        executeApplyResult: async (args) => {
          applyCalls += 1;
          capturedAggregate = args.resultContext?.aggregate;
          return {
            ok: true,
            applyDiagnostics: {
              warningCount: 2,
              warningCodeCounts: { paper_missing: 2 },
            },
          };
        },
      },
    );

    assert.equal(summary.succeeded, 1);
    assert.equal(applyCalls, 1);
    assert.deepEqual(
      capturedAggregate.children.map((entry: any) => entry.unitId),
      ["part-1", "part-2"],
    );
    assert.deepEqual(capturedAggregate.children[0].resultContext.resultJson, {
      part: 1,
    });
    const successLog = runtimeLogs.find(
      (entry) => entry.stage === "apply-succeeded-preflight-aggregate",
    );
    assert.equal(successLog?.level, "warn");
    assert.equal(successLog?.details?.applyDiagnostics?.warningCount, 2);
  });

  it("projects SkillRunner sequence steps as independent task rows", async function () {
    const taskUpdates: any[] = [];
    const historyUpdates: any[] = [];
    const focusCalls: Array<Record<string, unknown>> = [];
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-skillrunner-sequence-step-tasks",
              label: "Seam SkillRunner Sequence Step Tasks",
              provider: "skillrunner",
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "digest",
                  skill_id: "literature-analysis",
                  mode: "auto",
                },
                {
                  id: "tag",
                  skill_id: "tag-regulator",
                  mode: "auto",
                  workspace: "reuse-workflow",
                },
              ],
              final_step_id: "tag",
            },
          ],
          skillDisplayById: {
            "literature-analysis": {
              skillId: "literature-analysis",
              skillName: "Literature Analysis",
            },
            "tag-regulator": {
              skillId: "tag-regulator",
              skillName: "Tag Regulator",
            },
          },
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.sequence.v1",
            providerOptions: {},
            backend: {
              id: "skillrunner-backend",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        executeWithProvider: async ({ request, onProgress }) => {
          const skillId = String((request as any).skill_id || "");
          onProgress?.({
            type: "request-created",
            requestId: `${skillId}-request`,
          });
          onProgress?.({
            type: "request-ready",
            requestId: `${skillId}-request`,
          });
          return {
            status: "succeeded",
            requestId: `${skillId}-request`,
            fetchType: "result",
            resultJson: { skillId },
            responseJson: {},
          };
        },
        recordWorkflowTaskUpdate: (job: any) => {
          taskUpdates.push(job);
          return buildWorkflowTaskRecordFromJob(job);
        },
        recordTaskDashboardHistoryFromJob: (job: any) => {
          historyUpdates.push(job);
          return null as any;
        },
        focusSkillRunnerWorkspace: async (args) => {
          focusCalls.push(args as unknown as Record<string, unknown>);
        },
      },
    );

    await runState.idlePromise;

    assert.notInclude(
      taskUpdates.map((job) => job.id),
      "job-1",
    );
    assert.notIncludeMembers(
      taskUpdates.map((job) => job.id),
      ["job-1:digest", "job-1:tag"],
    );
    const projectedSteps = listSkillRunnerRunRecords()
      .filter((row) => row.sequenceJobId === "job-1")
      .map((run) => projectSkillRunnerRun({ run }))
      .sort((a, b) =>
        String(a.sequenceStepId || "").localeCompare(
          String(b.sequenceStepId || ""),
        ),
      );
    assert.deepEqual(
      projectedSteps.map((row) => ({
        id: row.id,
        runKey: row.runKey,
        requestId: row.requestId,
        skillId: row.skillId,
        skillName: row.skillName,
        sequenceStepId: row.sequenceStepId,
        state: row.state,
        submitPhase: row.submitPhase,
      })),
      [
        {
          id: `local:${runState.runId}-job-1:job-1:digest`,
          runKey: `local:${runState.runId}-job-1:job-1:digest`,
          requestId: "literature-analysis-request",
          skillId: "literature-analysis",
          skillName: "Literature Analysis",
          sequenceStepId: "digest",
          state: "succeeded",
          submitPhase: "request_ready",
        },
        {
          id: `local:${runState.runId}-job-1:job-1:tag`,
          runKey: `local:${runState.runId}-job-1:job-1:tag`,
          requestId: "tag-regulator-request",
          skillId: "tag-regulator",
          skillName: "Tag Regulator",
          sequenceStepId: "tag",
          state: "succeeded",
          submitPhase: "request_ready",
        },
      ],
    );
    assert.lengthOf(historyUpdates, 0);
    const focusedSteps = focusCalls
      .map((entry) => ({
        runKey: String(entry.runKey || ""),
        selectionChanged: entry.selectionChanged,
      }))
      .filter((entry) => entry.runKey.includes(":job-1:"));
    assert.includeMembers(
      focusedSteps.map((entry) => entry.runKey),
      [
        `local:${runState.runId}-job-1:job-1:digest`,
        `local:${runState.runId}-job-1:job-1:tag`,
      ],
    );
    assert.isTrue(
      focusedSteps.some(
        (entry) =>
          entry.runKey.endsWith(":job-1:digest") &&
          entry.selectionChanged === true,
      ),
      JSON.stringify(focusedSteps),
    );
    assert.isTrue(
      focusedSteps.some(
        (entry) =>
          entry.runKey.endsWith(":job-1:tag") &&
          entry.selectionChanged === true,
      ),
      JSON.stringify(focusedSteps),
    );
  });

  it("keeps ACP sequence roots out of task projections and registers concrete step identity", async function () {
    resetPluginStateStoreForTests();
    resetAcpSkillRunsForTests();
    const taskUpdates: any[] = [];
    const historyUpdates: any[] = [];
    let capturedQueueConfig: any;

    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-acp-sequence",
              label: "Seam ACP Sequence",
              provider: "acp",
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "digest",
                  skill_id: "digest-skill",
                  workspace: "new",
                },
              ],
              final_step_id: "digest",
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "acp",
            requestKind: "skillrunner.sequence.v1",
            providerOptions: {},
            backend: {
              id: "acp-backend",
              type: "acp",
              baseUrl: "http://127.0.0.1:8031",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedQueueConfig = config;
          return {
            enqueue() {
              return "job-1";
            },
            waitForIdle() {
              return Promise.resolve();
            },
          } as any;
        },
        recordWorkflowTaskUpdate: (job: any) => {
          taskUpdates.push(job);
          return buildWorkflowTaskRecordFromJob(job);
        },
        recordTaskDashboardHistoryFromJob: (job: any) => {
          historyUpdates.push(job);
          return null as any;
        },
        selectAcpSkillRun: () => undefined,
        openAssistantWorkspaceSidebar: async () => undefined,
      } as any,
    );

    await runState.idlePromise;

    const rootJob = {
      id: "job-1",
      workflowId: "seam-acp-sequence",
      request: {
        kind: "skillrunner.sequence.v1",
        steps: [
          {
            id: "digest",
            skill_id: "digest-skill",
            workspace: "new",
          },
        ],
        final_step_id: "digest",
      },
      meta: {
        index: 0,
        runId: runState.runId,
        providerId: "acp",
        requestKind: "skillrunner.sequence.v1",
        backendId: "acp-backend",
        backendType: "acp",
        backendBaseUrl: "http://127.0.0.1:8031",
      },
      state: "running",
      createdAt: "2026-04-17T00:00:00.000Z",
      updatedAt: "2026-04-17T00:00:00.000Z",
    };
    capturedQueueConfig.onJobProgress(rootJob, {
      type: "request-created",
      requestId: "digest-skill-request",
      workflowRunId: `${runState.runId}-job-1`,
      sequenceJobId: "job-1",
      sequenceStepId: "digest",
      sequenceStepIndex: 0,
      sequenceFinalStepId: "digest",
      sequenceStepTaskName: "Seam ACP Sequence / digest",
      sequenceStepRequest: {
        kind: "acp.skill.run.v1",
        skill_id: "digest-skill",
        workspace: "new",
      },
    });
    capturedQueueConfig.onJobUpdated(rootJob);

    assert.lengthOf(taskUpdates, 0);
    assert.lengthOf(historyUpdates, 0);
    const stepRun = getAcpSkillRunRecord("digest-skill-request");
    assert.isOk(stepRun);
    assert.equal(stepRun?.runId, `${runState.runId}-job-1`);
    assert.equal(stepRun?.jobId, "job-1:digest");
    assert.equal(stepRun?.sequenceStepId, "digest");
    assert.equal(stepRun?.sequenceStepIndex, 0);
    assert.equal(stepRun?.sequenceFinalStepId, "digest");
  });

  it("stores sequence step auto-reply runtime facts without providerOptions", async function () {
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-skillrunner-sequence-auto-reply",
              label: "Seam SkillRunner Sequence Auto Reply",
              provider: "skillrunner",
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              steps: [
                {
                  id: "interactive",
                  skill_id: "interactive-skill",
                  mode: "interactive",
                },
              ],
              final_step_id: "interactive",
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.sequence.v1",
            providerOptions: {
              interactive_auto_reply: true,
              interactive_reply_timeout_sec: 30,
            },
            backend: {
              id: "skillrunner-backend-auto-reply",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        executeWithProvider: async ({ request, onProgress }) => {
          const skillId = String((request as any).skill_id || "");
          onProgress?.({
            type: "request-created",
            requestId: `${skillId}-request`,
          });
          onProgress?.({
            type: "request-ready",
            requestId: `${skillId}-request`,
          });
          return {
            status: "succeeded",
            requestId: `${skillId}-request`,
            fetchType: "result",
            resultJson: { skillId },
            responseJson: {},
          };
        },
        openAssistantWorkspaceSidebar: async () => undefined,
      } as any,
    );

    await runState.idlePromise;

    const stepRun = listSkillRunnerRunRecords().find(
      (row) =>
        row.sequenceRunId === `${runState.runId}-job-1` &&
        row.sequenceStepId === "interactive",
    );
    const payload = stepRun?.requestPayload as any;
    assert.isOk(stepRun);
    assert.isUndefined(payload?.providerOptions);
    assert.equal(payload?.runtime_options?.execution_mode, "interactive");
    assert.equal(payload?.runtime_options?.interactive_auto_reply, true);
    assert.equal(payload?.runtime_options?.interactive_reply_timeout_sec, 30);
  });

  it("does not register ACP-compatible runs for SkillRunner settlement", async function () {
    const selectedAcpRuns: string[] = [];
    const taskUpdates: any[] = [];
    const runState = runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-acp-compatible-skillrunner-provider",
              label: "Seam ACP Compatible SkillRunner Provider",
              provider: "skillrunner",
            },
          } as any,
          requests: [
            {
              kind: "acp.skill.run.v1",
              skill_id: "debug-host-bridge-connectivity-probe",
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "acp.skill.run.v1",
            providerOptions: {},
            backend: {
              id: "acp-backend",
              type: "acp",
              baseUrl: "http://127.0.0.1:8031",
            },
          },
        },
      },
      {
        executeWithProvider: async ({ onProgress }) => {
          onProgress?.({
            type: "request-ready",
            requestId: "acp-skill-compatible-request",
          });
          return {
            status: "succeeded",
            requestId: "acp-skill-compatible-request",
            fetchType: "result",
            resultJson: { ok: true },
            responseJson: { provider: "acp" },
          };
        },
        recordWorkflowTaskUpdate: (job: any) => {
          taskUpdates.push(job);
        },
        recordTaskDashboardHistoryFromJob: () => null as any,
        selectAcpSkillRun: (requestId: string) => {
          selectedAcpRuns.push(requestId);
        },
      },
    );

    await runState.idlePromise;

    assert.deepEqual(selectedAcpRuns, ["acp-skill-compatible-request"]);
    assert.isTrue(taskUpdates.every((job) => job.meta.backendType === "acp"));
  });

  it("skips final apply when the final sequence step owns applyResult", async function () {
    let applyCalled = false;
    const queueStub = {
      getJob() {
        return {
          id: "job-1",
          state: "succeeded",
          meta: {
            targetParentID: 123,
            backendId: "acp-backend",
            backendType: "acp",
            providerId: "acp",
            runId: "run-1",
          },
          result: {
            status: "succeeded",
            requestId: "final-request",
            fetchType: "result",
            resultJson: { ok: true },
            responseJson: {},
            sequence: {
              workflow_run_id: "workflow-run-1",
              final_step_id: "final",
              steps: [
                {
                  step_id: "final",
                  request_id: "final-request",
                  output: { ok: true },
                  result: {
                    status: "succeeded",
                    requestId: "final-request",
                    fetchType: "result",
                    resultJson: { ok: true },
                    responseJson: {},
                  },
                  apply_result: {
                    status: "succeeded",
                    workflow_id: "final-workflow",
                  },
                },
              ],
            },
          },
        };
      },
    };

    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "sequence-apply",
              label: "Sequence Apply",
              provider: "acp",
              request: { kind: "skillrunner.sequence.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              targetParentRef: { libraryId: 1, key: "PARENT01" },
              final_step_id: "final",
              steps: [
                {
                  id: "final",
                  skill_id: "final-skill",
                  mode: "auto",
                  apply_result: { workflow_id: "final-workflow" },
                },
              ],
            },
          ],
          queue: queueStub as any,
          jobIds: ["job-1"],
          runId: "run-1",
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined as any,
        executeApplyResult: async () => {
          applyCalled = true;
          return { ok: true };
        },
      },
    );

    assert.equal(summary.succeeded, 1);
    assert.equal(applyCalled, false);
    assert.deepInclude(
      summary.jobOutcomes[0].structuredApplyResult as Record<string, unknown>,
      { skipped_final_apply: true },
    );
  });

  it("applies a short-circuit result when only the unexecuted declared final step owns applyResult", async function () {
    let applyCalled = false;
    const queueStub = {
      getJob() {
        return {
          id: "job-1",
          state: "succeeded",
          meta: {
            targetParentID: 123,
            backendId: "acp-backend",
            backendType: "acp",
            providerId: "acp",
            runId: "run-1",
          },
          result: {
            status: "succeeded",
            requestId: "prepare-request",
            fetchType: "result",
            resultJson: { canceled: true },
            responseJson: {},
            sequence: {
              workflow_run_id: "workflow-run-1",
              final_step_id: "final",
              terminal_step_id: "prepare",
              short_circuited: true,
              short_circuit_step_id: "prepare",
              declared_final_step_id: "final",
              steps: [
                {
                  step_id: "prepare",
                  request_id: "prepare-request",
                  output: { canceled: true },
                  result: {
                    status: "succeeded",
                    requestId: "prepare-request",
                    fetchType: "result",
                    resultJson: { canceled: true },
                    responseJson: {},
                  },
                },
              ],
            },
          },
        };
      },
    };

    const summary = await runWorkflowApplySeam(
      {
        runState: {
          workflow: {
            manifest: {
              id: "sequence-apply",
              label: "Sequence Apply",
              provider: "acp",
              request: { kind: "skillrunner.sequence.v1" },
              hooks: { applyResult: "hooks/applyResult.js" },
            },
          } as any,
          requests: [
            {
              kind: "skillrunner.sequence.v1",
              targetParentRef: { libraryId: 1, key: "PARENT01" },
              final_step_id: "final",
              steps: [
                {
                  id: "prepare",
                  skill_id: "prepare-skill",
                  mode: "auto",
                },
                {
                  id: "final",
                  skill_id: "final-skill",
                  mode: "auto",
                  apply_result: { workflow_id: "final-workflow" },
                },
              ],
            },
          ],
          queue: queueStub as any,
          jobIds: ["job-1"],
          runId: "run-1",
          totalJobs: 1,
          idlePromise: Promise.resolve(),
        },
        messageFormatter: createLocalizedMessageFormatter(),
      },
      {
        appendRuntimeLog: () => undefined as any,
        executeApplyResult: async () => {
          applyCalled = true;
          return { ok: true };
        },
      },
    );

    assert.equal(summary.succeeded, 1);
    assert.equal(applyCalled, true);
    assert.notEqual(
      (
        summary.jobOutcomes[0].structuredApplyResult as
          | Record<string, unknown>
          | undefined
      )?.skipped_final_apply,
      true,
    );
  });

  it("uses full-parallel queue concurrency for generic-http providers", function () {
    let capturedConcurrency = -1;
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-generic-http-parallel",
              label: "Seam Generic HTTP Parallel",
            },
          } as any,
          requests: [{ id: 1 }, { id: 2 }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "generic-http",
            requestKind: "generic-http.request.v1",
            providerOptions: {},
            backend: {
              id: "backend-gh",
              type: "generic-http",
              baseUrl: "https://example.test",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedConcurrency = config.concurrency;
          return queueStub as any;
        },
      },
    );

    assert.equal(capturedConcurrency, 2);
  });

  it("keeps serialized queue concurrency for pass-through providers", function () {
    let capturedConcurrency = -1;
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-pass-through-serial",
              label: "Seam PassThrough Serial",
            },
          } as any,
          requests: [{ id: 1 }, { id: 2 }, { id: 3 }],
          candidateSkipped: 0,
          executionContext: {
            providerId: "pass-through",
            requestKind: "pass-through.run.v1",
            providerOptions: {},
            backend: {
              id: "backend-pt",
              type: "pass-through",
              baseUrl: "local://pass-through",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedConcurrency = config.concurrency;
          return queueStub as any;
        },
      },
    );

    assert.equal(capturedConcurrency, 1);
  });

  it("selects auto SkillRunner tasks on submit without opening the Assistant shell", function () {
    let capturedQueueConfig: Record<string, unknown> | undefined;
    const assistantCalls: Array<Record<string, unknown>> = [];
    const focusCalls: Array<Record<string, unknown>> = [];
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-skillrunner-auto-focus",
              label: "Seam SkillRunner Auto Focus",
            },
          } as any,
          requests: [
            { targetParentID: 3, runtime_options: { execution_mode: "auto" } },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "backend-1",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedQueueConfig = config as unknown as Record<string, unknown>;
          return queueStub as any;
        },
        openAssistantWorkspaceSidebar: (args) => {
          assistantCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
        focusSkillRunnerWorkspace: (args) => {
          focusCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
      } as any,
    );

    assert.isOk(capturedQueueConfig);
    const onJobProgress = capturedQueueConfig?.onJobProgress as
      | ((job: Record<string, unknown>, event: Record<string, unknown>) => void)
      | undefined;
    assert.isFunction(onJobProgress);
    onJobProgress?.(
      {
        id: "job-1",
        workflowId: "seam-skillrunner-auto-focus",
        request: {
          targetParentID: 3,
          runtime_options: { execution_mode: "auto" },
        },
        meta: {
          index: 0,
          runId: "run-sr-auto-focus",
          providerId: "skillrunner",
          requestKind: "skillrunner.job.v1",
          backendId: "backend-1",
          backendType: "skillrunner",
          backendBaseUrl: "http://127.0.0.1:8030",
        },
        state: "running",
        createdAt: "2026-04-17T00:00:00.000Z",
        updatedAt: "2026-04-17T00:00:00.000Z",
      },
      {
        type: "request-creating",
      },
    );

    assert.lengthOf(assistantCalls, 0);
    assert.lengthOf(focusCalls, 1);
    assert.match(String(focusCalls[0].runKey || ""), /^local:run-[^:]+:job-1$/);
    assert.isUndefined(focusCalls[0].taskId);
    assert.isUndefined(focusCalls[0].localRunId);
    assert.isUndefined(focusCalls[0].requestId);

    const onJobUpdated = capturedQueueConfig?.onJobUpdated as
      | ((job: Record<string, unknown>) => void)
      | undefined;
    assert.isFunction(onJobUpdated);
    const readyJob = {
      id: "job-1",
      workflowId: "seam-skillrunner-auto-focus",
      request: {
        targetParentID: 3,
        runtime_options: { execution_mode: "auto" },
      },
      meta: {
        index: 0,
        runId: "run-sr-auto-focus",
        providerId: "skillrunner",
        requestKind: "skillrunner.job.v1",
        backendId: "backend-1",
        backendType: "skillrunner",
        backendBaseUrl: "http://127.0.0.1:8030",
        requestId: "req-auto-focus",
      },
      state: "running",
      createdAt: "2026-04-17T00:00:00.000Z",
      updatedAt: "2026-04-17T00:00:00.000Z",
    };
    onJobProgress?.(readyJob, {
      type: "request-ready",
      requestId: "req-auto-focus",
    });
    onJobUpdated?.(readyJob);

    assert.lengthOf(assistantCalls, 0);
    assert.lengthOf(focusCalls, 1);
  });

  it("opens interactive SkillRunner tasks in the Assistant shell on submit", function () {
    let capturedQueueConfig: Record<string, unknown> | undefined;
    const assistantCalls: Array<Record<string, unknown>> = [];
    const focusCalls: Array<Record<string, unknown>> = [];
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-skillrunner-interactive-sidebar",
              label: "Seam SkillRunner Interactive Sidebar",
            },
          } as any,
          requests: [
            {
              targetParentID: 3,
              runtime_options: { execution_mode: "interactive" },
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "skillrunner",
            requestKind: "skillrunner.job.v1",
            providerOptions: {},
            backend: {
              id: "backend-1",
              type: "skillrunner",
              baseUrl: "http://127.0.0.1:8030",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedQueueConfig = config as unknown as Record<string, unknown>;
          return queueStub as any;
        },
        openAssistantWorkspaceSidebar: (args) => {
          assistantCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
        focusSkillRunnerWorkspace: (args) => {
          focusCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
      } as any,
    );

    assert.isOk(capturedQueueConfig);
    const onJobProgress = capturedQueueConfig?.onJobProgress as
      | ((job: Record<string, unknown>, event: Record<string, unknown>) => void)
      | undefined;
    const onJobUpdated = capturedQueueConfig?.onJobUpdated as
      | ((job: Record<string, unknown>) => void)
      | undefined;
    assert.isFunction(onJobProgress);
    assert.isFunction(onJobUpdated);

    onJobProgress?.(
      {
        id: "job-1",
        workflowId: "seam-skillrunner-interactive-sidebar",
        request: {
          targetParentID: 3,
          runtime_options: { execution_mode: "interactive" },
        },
        meta: {
          index: 0,
          runId: "run-sr-interactive-focus",
          providerId: "skillrunner",
          requestKind: "skillrunner.job.v1",
          backendId: "backend-1",
          backendType: "skillrunner",
          backendBaseUrl: "http://127.0.0.1:8030",
        },
        state: "running",
        createdAt: "2026-04-17T00:00:00.000Z",
        updatedAt: "2026-04-17T00:00:00.000Z",
      },
      {
        type: "request-creating",
      },
    );

    assert.lengthOf(focusCalls, 0);
    assert.lengthOf(assistantCalls, 1);
    assert.equal(assistantCalls[0].tab, "skillrunner");
    assert.match(
      String(assistantCalls[0].runKey || ""),
      /^local:run-[^:]+:job-1$/,
    );
    assert.isUndefined(assistantCalls[0].taskId);
    assert.isUndefined(assistantCalls[0].localRunId);
    assert.isUndefined(assistantCalls[0].requestId);

    const readyJob = {
      id: "job-1",
      workflowId: "seam-skillrunner-interactive-sidebar",
      request: {
        targetParentID: 3,
        runtime_options: { execution_mode: "interactive" },
      },
      meta: {
        index: 0,
        runId: "run-sr-interactive-focus",
        providerId: "skillrunner",
        requestKind: "skillrunner.job.v1",
        backendId: "backend-1",
        backendType: "skillrunner",
        backendBaseUrl: "http://127.0.0.1:8030",
        requestId: "req-1",
      },
      state: "running",
      createdAt: "2026-04-17T00:00:00.000Z",
      updatedAt: "2026-04-17T00:00:00.000Z",
    };
    onJobProgress?.(readyJob, {
      type: "request-ready",
      requestId: "req-1",
    });
    onJobUpdated?.(readyJob);

    assert.lengthOf(focusCalls, 0);
    assert.lengthOf(assistantCalls, 1);
  });

  it("selects auto ACP skill runs without opening the Assistant shell", function () {
    let capturedQueueConfig: Record<string, unknown> | undefined;
    const selectedRequestIds: string[] = [];
    const assistantCalls: Array<Record<string, unknown>> = [];
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-acp-auto-select",
              label: "Seam ACP Auto Select",
            },
          } as any,
          requests: [
            { targetParentID: 3, runtime_options: { execution_mode: "auto" } },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "acp",
            requestKind: "acp.skill.run.v1",
            providerOptions: {},
            backend: {
              id: "backend-acp",
              type: "acp",
              baseUrl: "local://backend-acp",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedQueueConfig = config as unknown as Record<string, unknown>;
          return queueStub as any;
        },
        selectAcpSkillRun: (requestId) => {
          selectedRequestIds.push(String(requestId));
        },
        openAssistantWorkspaceSidebar: (args) => {
          assistantCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
      } as any,
    );

    const onJobProgress = capturedQueueConfig?.onJobProgress as
      | ((job: Record<string, unknown>, event: Record<string, unknown>) => void)
      | undefined;
    onJobProgress?.(
      {
        id: "job-1",
        workflowId: "seam-acp-auto-select",
        request: {
          targetParentID: 3,
          runtime_options: { execution_mode: "auto" },
        },
        meta: { index: 0 },
        state: "running",
        createdAt: "2026-04-17T00:00:00.000Z",
        updatedAt: "2026-04-17T00:00:00.000Z",
      },
      {
        type: "request-created",
        requestId: "acp-req-1",
      },
    );

    assert.deepEqual(selectedRequestIds, ["acp-req-1"]);
    assert.lengthOf(assistantCalls, 0);
  });

  it("opens interactive ACP skill runs in the Assistant shell ACP Skills tab", function () {
    let capturedQueueConfig: Record<string, unknown> | undefined;
    const selectedRequestIds: string[] = [];
    const assistantCalls: Array<Record<string, unknown>> = [];
    const queueStub = {
      enqueue() {
        return "job-1";
      },
      waitForIdle() {
        return Promise.resolve();
      },
    };

    runWorkflowExecutionSeam(
      {
        prepared: {
          workflow: {
            manifest: {
              id: "seam-acp-interactive-open",
              label: "Seam ACP Interactive Open",
            },
          } as any,
          requests: [
            {
              targetParentID: 3,
              runtime_options: { execution_mode: "interactive" },
            },
          ],
          candidateSkipped: 0,
          executionContext: {
            providerId: "acp",
            requestKind: "acp.skill.run.v1",
            providerOptions: {},
            backend: {
              id: "backend-acp",
              type: "acp",
              baseUrl: "local://backend-acp",
            },
          },
        },
      },
      {
        createQueue: (config) => {
          capturedQueueConfig = config as unknown as Record<string, unknown>;
          return queueStub as any;
        },
        selectAcpSkillRun: (requestId) => {
          selectedRequestIds.push(String(requestId));
        },
        openAssistantWorkspaceSidebar: (args) => {
          assistantCalls.push(args as unknown as Record<string, unknown>);
          return Promise.resolve();
        },
      } as any,
    );

    const onJobProgress = capturedQueueConfig?.onJobProgress as
      | ((job: Record<string, unknown>, event: Record<string, unknown>) => void)
      | undefined;
    onJobProgress?.(
      {
        id: "job-1",
        workflowId: "seam-acp-interactive-open",
        request: { targetParentID: 3 },
        meta: { index: 0 },
        state: "running",
        createdAt: "2026-04-17T00:00:00.000Z",
        updatedAt: "2026-04-17T00:00:00.000Z",
      },
      {
        type: "request-created",
        requestId: "acp-req-2",
      },
    );

    assert.deepEqual(selectedRequestIds, ["acp-req-2"]);
    assert.lengthOf(assistantCalls, 1);
    assert.equal(assistantCalls[0].tab, "acp-skills");
    assert.equal(assistantCalls[0].requestId, "acp-req-2");
  });

  it("records concurrent ACP jobs under one canonical workflow execution root", async function () {
    const traceRoot = await mkTempDir("zotero-skills-workflow-trace");
    const orchestrationContexts: any[] = [];
    setDebugModeOverrideForTests(true);
    try {
      await armAcpRuntimeSemanticTraceRecorder({
        sourceKind: "acp-workflow-execution",
        root: traceRoot,
      });
      const runState = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "seam-acp-trace-root",
                label: "Seam ACP Trace Root",
              },
            } as any,
            requests: [
              { skill_id: "skill-a", requestId: "request-a" },
              { skill_id: "skill-b", requestId: "request-b" },
            ],
            candidateSkipped: 0,
            executionContext: {
              providerId: "acp",
              requestKind: "acp.skill.run.v1",
              providerOptions: {},
              backend: {
                id: "backend-acp",
                type: "acp",
                baseUrl: "local://backend-acp",
              },
            },
          },
        },
        {
          executeWithProvider: async (args: any) => {
            orchestrationContexts.push(args.orchestrationContext);
            const context = args.orchestrationContext.semanticTraceContext;
            const requestId = String(args.request.requestId);
            const owner = {
              rootId: context.rootId,
              workflowId: args.orchestrationContext.workflowId,
              workflowRunId: args.orchestrationContext.parentWorkflowRunId,
              jobId: args.orchestrationContext.jobId,
              requestId,
            };
            await recordAcpRuntimeSemanticTraceEvent(context, {
              kind: "request-start",
              sourceKind: "acp-workflow-execution",
              owner,
              payload: {},
            });
            await recordAcpRuntimeSemanticTraceRequestTerminal({
              requestId,
              payload: { status: "succeeded" },
            });
            return {
              status: "succeeded",
              requestId,
              resultJson: { ok: true },
            };
          },
          selectAcpSkillRun: () => undefined,
          openAssistantWorkspaceSidebar: async () => undefined,
        } as any,
      );

      await runState.idlePromise;
      const view = getAcpRuntimeSemanticTraceRecorderView();
      assert.deepInclude(view, {
        state: "frozen",
        completion: "complete",
        activeRequestCount: 0,
      });
      assert.deepInclude(view.binding, {
        sourceKind: "acp-workflow-execution",
        workflowId: "seam-acp-trace-root",
        workflowRunId: runState.runId,
      });
      assert.lengthOf(orchestrationContexts, 2);
      assert.isTrue(
        orchestrationContexts.every(
          (entry) =>
            entry.parentWorkflowRunId === runState.runId &&
            entry.semanticTraceContext.rootId === runState.runId,
        ),
      );
      const trace = await loadAcpRuntimeSemanticTrace(view.partialPath || "");
      assert.equal(trace.events[0].kind, "root-start");
      assert.equal(trace.events.at(-1)?.kind, "root-end");
      assert.deepEqual(
        trace.events
          .filter((event) => event.kind === "request-start")
          .map((event) => event.owner.rootId),
        [runState.runId, runState.runId],
      );
    } finally {
      await discardAcpRuntimeSemanticTracePartialForTests();
      setDebugModeOverrideForTests();
    }
  });

  it("keeps multi-stage ACP sequence requests on the canonical trace root", async function () {
    const traceRoot = await mkTempDir("zotero-skills-sequence-trace");
    const orchestrationContexts: any[] = [];
    setDebugModeOverrideForTests(true);
    try {
      await armAcpRuntimeSemanticTraceRecorder({
        sourceKind: "acp-workflow-execution",
        root: traceRoot,
      });
      const runState = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "seam-acp-sequence-trace-root",
                label: "Seam ACP Sequence Trace Root",
              },
            } as any,
            requests: [
              {
                kind: "skillrunner.sequence.v1",
                steps: [
                  {
                    id: "prepare",
                    skill_id: "prepare-skill",
                    mode: "auto",
                  },
                  {
                    id: "finalize",
                    skill_id: "finalize-skill",
                    mode: "auto",
                    workspace: "reuse-workflow",
                  },
                ],
                final_step_id: "finalize",
              },
            ],
            candidateSkipped: 0,
            executionContext: {
              providerId: "acp",
              requestKind: "skillrunner.sequence.v1",
              providerOptions: {},
              backend: {
                id: "backend-acp-sequence",
                type: "acp",
                baseUrl: "local://backend-acp-sequence",
              },
            },
          },
        },
        {
          executeWithProvider: async (args: any) => {
            orchestrationContexts.push(args.orchestrationContext);
            const context = args.orchestrationContext.semanticTraceContext;
            const requestId = `${String(args.request.skill_id)}-request`;
            const owner = {
              rootId: context.rootId,
              workflowId: args.orchestrationContext.workflowId,
              workflowRunId: args.orchestrationContext.parentWorkflowRunId,
              jobId: args.orchestrationContext.jobId,
              requestId,
            };
            await recordAcpRuntimeSemanticTraceEvent(context, {
              kind: "request-start",
              sourceKind: "acp-workflow-execution",
              owner,
              payload: {},
            });
            await recordAcpRuntimeSemanticTraceRequestTerminal({
              requestId,
              payload: { status: "succeeded" },
            });
            return {
              status: "succeeded",
              requestId,
              fetchType: "result",
              resultJson: { skillId: args.request.skill_id },
              responseJson: {},
            };
          },
          selectAcpSkillRun: () => undefined,
          openAssistantWorkspaceSidebar: async () => undefined,
        } as any,
      );

      await runState.idlePromise;
      const view = getAcpRuntimeSemanticTraceRecorderView();
      assert.equal(
        view.state,
        "frozen",
        JSON.stringify({ view, orchestrationContexts }),
      );
      const trace = await loadAcpRuntimeSemanticTrace(view.partialPath || "");
      assert.lengthOf(orchestrationContexts, 2);
      assert.isTrue(
        orchestrationContexts.every(
          (entry) =>
            entry.parentWorkflowRunId === runState.runId &&
            entry.semanticTraceContext.rootId === runState.runId &&
            entry.workflowRunId !== runState.runId,
        ),
      );
      assert.deepEqual(
        trace.events
          .filter((event) => event.kind === "request-start")
          .map((event) => event.owner.rootId),
        [runState.runId, runState.runId],
      );
      assert.equal(trace.events.at(-1)?.kind, "root-end");
    } finally {
      await discardAcpRuntimeSemanticTracePartialForTests();
      setDebugModeOverrideForTests();
    }
  });

  it("records terminal workflow outcomes and leaves zero-request execution armed", async function () {
    const traceRoot = await mkTempDir("zotero-skills-terminal-trace");
    setDebugModeOverrideForTests(true);
    try {
      for (const outcome of ["failed", "canceled"] as const) {
        await armAcpRuntimeSemanticTraceRecorder({
          sourceKind: "acp-workflow-execution",
          root: traceRoot,
        });
        const runState = runWorkflowExecutionSeam(
          {
            prepared: {
              workflow: {
                manifest: {
                  id: `seam-acp-${outcome}-trace`,
                  label: `Seam ACP ${outcome} Trace`,
                },
              } as any,
              requests: [{ skill_id: `${outcome}-skill`, requestId: outcome }],
              candidateSkipped: 0,
              executionContext: {
                providerId: "acp",
                requestKind: "acp.skill.run.v1",
                providerOptions: {},
                backend: {
                  id: `backend-acp-${outcome}`,
                  type: "acp",
                  baseUrl: `local://backend-acp-${outcome}`,
                },
              },
            },
          },
          {
            executeWithProvider: async (args: any) => {
              const context = args.orchestrationContext.semanticTraceContext;
              const requestId = String(args.request.requestId);
              const owner = {
                rootId: context.rootId,
                workflowId: args.orchestrationContext.workflowId,
                workflowRunId: args.orchestrationContext.parentWorkflowRunId,
                jobId: args.orchestrationContext.jobId,
                requestId,
              };
              await recordAcpRuntimeSemanticTraceEvent(context, {
                kind: "request-start",
                sourceKind: "acp-workflow-execution",
                owner,
                payload: {},
              });
              await recordAcpRuntimeSemanticTraceRequestTerminal({
                requestId,
                payload: { status: outcome },
              });
              return {
                status: outcome,
                requestId,
                fetchType: "result",
                error: outcome,
              };
            },
            selectAcpSkillRun: () => undefined,
            openAssistantWorkspaceSidebar: async () => undefined,
          } as any,
        );

        await runState.idlePromise;
        const view = getAcpRuntimeSemanticTraceRecorderView();
        const trace = await loadAcpRuntimeSemanticTrace(view.partialPath || "");
        assert.equal(view.state, "frozen");
        assert.deepEqual(trace.events.at(-1)?.payload, { outcome });
        await discardAcpRuntimeSemanticTracePartialForTests();
      }

      await armAcpRuntimeSemanticTraceRecorder({
        sourceKind: "acp-workflow-execution",
        root: traceRoot,
      });
      const emptyRun = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "seam-acp-empty-trace",
                label: "Seam ACP Empty Trace",
              },
            } as any,
            requests: [],
            candidateSkipped: 0,
            executionContext: {
              providerId: "acp",
              requestKind: "acp.skill.run.v1",
              providerOptions: {},
              backend: {
                id: "backend-acp-empty",
                type: "acp",
                baseUrl: "local://backend-acp-empty",
              },
            },
          },
        },
        {
          selectAcpSkillRun: () => undefined,
          openAssistantWorkspaceSidebar: async () => undefined,
        } as any,
      );
      await emptyRun.idlePromise;
      assert.deepInclude(getAcpRuntimeSemanticTraceRecorderView(), {
        state: "armed",
        eventCount: 0,
      });
    } finally {
      await discardAcpRuntimeSemanticTracePartialForTests();
      setDebugModeOverrideForTests();
    }
  });

  for (const backendType of ["builtin-pi", "acp", "skillrunner"] as const) {
    it(`passes the invocation window only to built-in Pi (${backendType})`, async function () {
      const sourceWindow = { id: "invocation-window" };
      let captured: Record<string, unknown> | undefined;
      const runState = runWorkflowExecutionSeam(
        {
          prepared: {
            workflow: {
              manifest: {
                id: "seam-builtin-pi-origin-window",
                label: "Seam Built-in Pi Origin Window",
                provider: "skillrunner",
              },
            } as any,
            requests: [
              { kind: "skillrunner.job.v1", skill_id: "deterministic" },
            ],
            skillDisplayById: {},
            candidateSkipped: 0,
            executionContext: {
              providerId: backendType,
              requestKind: "skillrunner.job.v1",
              providerOptions: { engine: "deterministic" },
              backend: {
                id: backendType,
                type: backendType,
                baseUrl: "local://builtin-pi",
              },
              sourceWindow,
            },
          },
        },
        {
          executeWithProvider: async ({ providerOptions }) => {
            captured = providerOptions as Record<string, unknown>;
            return {
              status: "succeeded",
              requestId: "pi-origin-window",
              fetchType: "result",
              resultJson: {},
              responseJson: {},
            };
          },
        },
      );
      await runState.idlePromise;
      assert.isOk(captured, "provider dispatch should have run");
      assert.equal(
        captured?.originWindow,
        backendType === "builtin-pi" ? sourceWindow : undefined,
      );
      assert.equal(captured?.engine, "deterministic");
    });
  }
});
