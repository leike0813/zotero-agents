import { appendRuntimeLog } from "../runtimeLogManager";
import {
  normalizeErrorMessage,
  type WorkflowMessageFormatter,
} from "./workflowExecuteMessage";
import { executeApplyResult } from "../../workflows/runtime";
import {
  createUnavailableBundleReader,
  openRunResultBundleReader,
} from "./bundleIO";
import { createWorkflowResultContext } from "./resultContext";
import {
  applySkillRunnerRunEvent,
  getSkillRunnerRunRecordByRequest,
} from "../skillRunner/run/skillRunnerRunStore";
import type { WorkflowApplySummary, WorkflowRunState } from "./contracts";
import {
  resolveTargetParentRefFromRequest,
  resolveTaskNameFromRequest,
} from "./requestMeta";
import { isActive } from "../skillRunner/run/skillRunnerProviderStateMachine";
import {
  getSkillRunnerRequestIdFromJob,
  hasRecoverableSkillRunnerRequest,
} from "../skillRunner/run/skillRunnerRecoverableState";
import {
  buildWorkflowTaskRecordFromJob,
  recordWorkflowTaskUpdate,
} from "../taskRuntime";
import { canWorkflowRunWithoutSelection } from "../../workflows/triggerPolicy";
import { collectSkillRunFeedbackSidecar } from "../skillRunner/run/skillRunFeedback";
import { normalizeWorkflowApplyDiagnostics } from "./applyDiagnostics";
import { emitWorkflowApplyDiagnosticsToast } from "./feedbackSeam";
import { sequenceTerminalStepOwnsApply } from "./sequenceRuntime";
import { resolveWorkflowJobTerminalResolution } from "./terminalResolution";
import {
  detachAcpSkillRunControllerAfterApplyResult,
  markAcpSkillRunApplyResult,
} from "../acp/skillRun/acpSkillRunActions";
import {
  BUILTIN_PI_BACKEND_TYPE,
  PASS_THROUGH_BACKEND_TYPE,
} from "../../config/defaults";

type PiSkillRunApplyReceipt = {
  status: "succeeded" | "failed" | "skipped";
  code?: string;
};

type PiSkillRunApplyClaim =
  | { status: "claimed"; applyKey: string }
  | { status: "terminal"; applyKey: string; receipt?: PiSkillRunApplyReceipt }
  | { status: "recovery_required"; applyKey: string; code?: string };

type PiSkillRunApplyModule = {
  readPiSkillRunProviderResult?: (requestId: string) => Promise<
    | {
        status: "succeeded" | "failed" | "canceled" | "deferred";
        requestId: string;
        [key: string]: unknown;
      }
    | undefined
  >;
  claimPiSkillRunApply?: (requestId: string) => Promise<PiSkillRunApplyClaim>;
  recordPiSkillRunApplyReceipt?: (
    requestId: string,
    receipt: PiSkillRunApplyReceipt,
  ) => Promise<void>;
  acknowledgePiSkillRunTerminal?: (
    requestId: string,
    ackId: string,
  ) => Promise<void>;
};

async function loadPiSkillRunApplyModule(): Promise<PiSkillRunApplyModule> {
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__) {
    return (await import("../../modules/piSkillRun").catch(
      () => ({}),
    )) as PiSkillRunApplyModule;
  }
  return {};
}

type RunResultLike = {
  workflowExecutionRef?: string;
  status?: string;
  backendStatus?: string;
  bundleBytes?: Uint8Array;
  bundleDir?: string;
  resultJson?: unknown;
  responseJson?: unknown;
  resultJsonPath?: string;
  workspaceDir?: string;
  requestId?: string;
  sequence?: {
    workflow_run_id?: string;
    final_step_id?: string;
    terminal_step_id?: string;
    short_circuit_step_id?: string;
    steps?: Array<Record<string, unknown>>;
  };
};

function resolveWorkflowRequestKind(args: {
  workflow: { manifest?: { request?: { kind?: string } } };
  request: unknown;
}) {
  const manifestRequestKind = String(
    args.workflow.manifest?.request?.kind || "",
  ).trim();
  if (manifestRequestKind) {
    return manifestRequestKind;
  }
  return isRecord(args.request) ? String(args.request.kind || "").trim() : "";
}

function isSkillRunnerSingleJobRequest(args: {
  workflow: { manifest?: { request?: { kind?: string } } };
  request: unknown;
  job?: { meta?: Record<string, unknown> };
  result?: RunResultLike;
}) {
  if (
    isAcpProviderResult({
      result: args.result,
      job: args.job,
    })
  ) {
    return false;
  }
  return (
    String(args.job?.meta?.backendType || "").trim() === "skillrunner" &&
    resolveWorkflowRequestKind({
      workflow: args.workflow,
      request: args.request,
    }) === "skillrunner.job.v1"
  );
}

function getJobResultStatus(job?: { result?: unknown }) {
  const result =
    job?.result && typeof job.result === "object" && !Array.isArray(job.result)
      ? (job.result as { status?: unknown })
      : undefined;
  return String(result?.status || "").trim();
}

function isPendingWorkflowJobState(state: string) {
  return isActive(state);
}

function isAcpProviderResult(args: {
  result?: RunResultLike;
  job?: { meta?: Record<string, unknown> };
}) {
  const responseJson =
    args.result?.responseJson &&
    typeof args.result.responseJson === "object" &&
    !Array.isArray(args.result.responseJson)
      ? (args.result.responseJson as Record<string, unknown>)
      : {};
  return (
    String(responseJson.provider || "").trim() === "acp" ||
    String(args.job?.meta?.backendType || "").trim() === "acp" ||
    String(args.job?.meta?.providerId || "").trim() === "acp"
  );
}

function getResponseJson(result?: RunResultLike) {
  return result?.responseJson &&
    typeof result.responseJson === "object" &&
    !Array.isArray(result.responseJson)
    ? (result.responseJson as Record<string, unknown>)
    : {};
}

function isAcpRecoverableNonTerminalResult(args: {
  result?: RunResultLike;
  job?: { meta?: Record<string, unknown> };
}) {
  if (!isAcpProviderResult(args)) {
    return false;
  }
  const responseJson = getResponseJson(args.result);
  const responseStatus = String(responseJson.status || "").trim();
  return (
    args.result?.status === "deferred" ||
    responseStatus === "disconnected" ||
    responseStatus === "interrupted"
  );
}

type RunResultBundleHandle = Awaited<
  ReturnType<typeof openRunResultBundleReader>
>;

type ApplySeamDeps = {
  appendRuntimeLog: typeof appendRuntimeLog;
  normalizeErrorMessage: typeof normalizeErrorMessage;
  executeApplyResult: typeof executeApplyResult;
  openRunResultBundleReader: typeof openRunResultBundleReader;
  createUnavailableBundleReader: typeof createUnavailableBundleReader;
  createWorkflowResultContext: typeof createWorkflowResultContext;
  collectSkillRunFeedback: typeof collectSkillRunFeedbackSidecar;
  resolveWorkflowJobTerminalResolution: typeof resolveWorkflowJobTerminalResolution;
  loadPiSkillRunApplyModule: typeof loadPiSkillRunApplyModule;
};

const defaultApplySeamDeps: ApplySeamDeps = {
  appendRuntimeLog,
  normalizeErrorMessage,
  executeApplyResult,
  openRunResultBundleReader,
  createUnavailableBundleReader,
  createWorkflowResultContext,
  collectSkillRunFeedback: collectSkillRunFeedbackSidecar,
  resolveWorkflowJobTerminalResolution,
  loadPiSkillRunApplyModule,
};

function getSequenceSteps(result: RunResultLike) {
  const steps = result.sequence?.steps;
  return Array.isArray(steps) ? steps : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function emitApplyDiagnosticsToastSafely(args: {
  taskLabel: string;
  diagnostics: ReturnType<typeof normalizeWorkflowApplyDiagnostics>;
  messageFormatter: WorkflowMessageFormatter;
}) {
  if (!args.diagnostics) return;
  try {
    emitWorkflowApplyDiagnosticsToast({
      taskLabel: args.taskLabel,
      diagnostics: args.diagnostics,
      messageFormatter: args.messageFormatter,
    });
  } catch {
    // Apply settlement remains authoritative when optional UI feedback fails.
  }
}

function summarizeSequenceStepApplyResults(result: RunResultLike) {
  return getSequenceSteps(result)
    .map((step) => {
      const applyResult = isRecord(step.apply_result)
        ? step.apply_result
        : null;
      return {
        step_id: String(step.step_id || "").trim(),
        request_id: String(step.request_id || "").trim(),
        status: String(applyResult?.status || "").trim() || "unavailable",
        workflow_id: String(applyResult?.workflow_id || "").trim() || undefined,
        error: String(applyResult?.error || "").trim() || undefined,
      };
    })
    .filter((entry) => entry.step_id);
}

function buildAggregateRequestIndexSet(runState: WorkflowRunState) {
  const indexes = new Set<number>();
  for (const aggregate of runState.preflight?.aggregates || []) {
    for (const index of aggregate.requestIndexes) {
      indexes.add(index);
    }
  }
  return indexes;
}

export async function createSequenceApplyContext(args: {
  result: RunResultLike;
  manifest: WorkflowRunState["workflow"]["manifest"];
  deps?: ApplySeamDeps;
  resources: RunResultBundleHandle[];
}) {
  const deps = args.deps ?? defaultApplySeamDeps;
  const steps = getSequenceSteps(args.result);
  if (steps.length === 0) {
    return undefined;
  }
  const sequence = args.result.sequence || {};
  const enrichedSteps = [];
  for (const step of steps) {
    const stepResult =
      step.result &&
      typeof step.result === "object" &&
      !Array.isArray(step.result)
        ? (step.result as RunResultLike)
        : undefined;
    if (!stepResult) {
      enrichedSteps.push({ ...step });
      continue;
    }
    const requestId =
      String(stepResult.requestId || "").trim() ||
      String(step.request_id || "").trim() ||
      "sequence-step";
    const resource = await deps.openRunResultBundleReader({
      result: stepResult,
      requestId,
    });
    args.resources.push(resource);
    const resultContext = await deps.createWorkflowResultContext({
      runResult: stepResult,
      bundleReader: resource.bundleReader,
      manifest: args.manifest,
    });
    enrichedSteps.push({
      ...step,
      request_id: requestId,
      result: stepResult,
      bundleReader: resource.bundleReader,
      resultContext,
    });
  }
  return {
    ...sequence,
    steps: enrichedSteps,
  };
}

export async function runWorkflowApplySeam(
  args: {
    runState: WorkflowRunState;
    messageFormatter: WorkflowMessageFormatter;
  },
  deps: Partial<ApplySeamDeps> = {},
): Promise<WorkflowApplySummary> {
  const resolved = {
    ...defaultApplySeamDeps,
    ...deps,
  };
  let succeeded = 0;
  let failed = 0;
  let pending = 0;
  const failureReasons: string[] = [];
  const jobOutcomes: WorkflowApplySummary["jobOutcomes"] = [];
  const aggregateRequestIndexes = buildAggregateRequestIndexSet(args.runState);

  for (let i = 0; i < args.runState.jobIds.length; i++) {
    const taskLabel = resolveTaskNameFromRequest(args.runState.requests[i], i);
    const jobId = args.runState.jobIds[i];
    const job = args.runState.queue.getJob(jobId);
    const providerRequestId = String(
      job?.meta.requestId ||
        (job?.result as RunResultLike | undefined)?.requestId ||
        "",
    ).trim();
    const terminalResolution = resolved.resolveWorkflowJobTerminalResolution({
      queue: args.runState.queue,
      workflowRunId: args.runState.runId,
      jobId,
    });
    if (terminalResolution.kind === "canonical-ready") {
      const terminalOutcome = terminalResolution.outcome;
      const terminalRequestId =
        terminalOutcome.requestId || providerRequestId || undefined;
      if (
        terminalOutcome.submissionId &&
        terminalOutcome.terminalState === "succeeded" &&
        terminalRequestId &&
        job?.meta.backendType === "skillrunner"
      ) {
        const runner = getSkillRunnerRunRecordByRequest({
          backendId: String(job.meta.backendId || ""),
          requestId: terminalRequestId,
        });
        const observed = job.result as RunResultLike | undefined;
        if (
          runner?.workflowExecutionRef &&
          (runner.workflowExecutionRef === observed?.workflowExecutionRef ||
            (observed?.status === "deferred" &&
              !observed.workflowExecutionRef)) &&
          runner.apply.state !== "succeeded"
        ) {
          applySkillRunnerRunEvent({
            type: "apply.succeeded",
            backendId: runner.backendId,
            requestId: terminalRequestId,
            source: "workflow-execution-canonical-receipt",
          });
        }
      }
      if (terminalOutcome.terminalState === "succeeded") {
        succeeded += 1;
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: true,
          terminalState: "succeeded",
          jobId,
          requestId: terminalRequestId,
          ...(terminalOutcome.submissionId
            ? {
                structuredApplyResult: {
                  submissionId: terminalOutcome.submissionId,
                },
              }
            : {}),
        });
      } else {
        failed += 1;
        const reason = terminalOutcome.reason || "provider execution failed";
        failureReasons.push(
          terminalRequestId
            ? `job-${i} (request_id=${terminalRequestId}): ${reason}`
            : `job-${i}: ${reason}`,
        );
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: false,
          terminalState: terminalOutcome.terminalState,
          reason,
          jobId,
          requestId: terminalRequestId,
        });
      }
      const canonicalResult = job?.result as RunResultLike | undefined;
      if (
        canonicalResult?.status === "deferred" &&
        job?.state === "succeeded"
      ) {
        resolved.appendRuntimeLog({
          level:
            terminalOutcome.terminalState === "succeeded" ? "info" : "error",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId,
          requestId: terminalRequestId,
          stage:
            terminalOutcome.terminalState === "succeeded"
              ? "provider-deferred-terminal-applied"
              : "provider-deferred-terminal-failed",
          message:
            terminalOutcome.terminalState === "succeeded"
              ? "deferred provider execution and workflow apply reached terminal success"
              : "deferred provider execution or workflow apply reached terminal failure",
          details: {
            index: i,
            taskLabel,
            terminalState: terminalOutcome.terminalState,
            ...(terminalOutcome.reason
              ? { reason: terminalOutcome.reason }
              : {}),
          },
        });
      }
      continue;
    }
    let builtinPiApplyTarget: string | undefined;
    let builtinPiApply: PiSkillRunApplyModule | undefined;
    const builtinPiRequestId =
      job &&
      String(job.meta.backendType || "").trim() === BUILTIN_PI_BACKEND_TYPE &&
      (isPendingWorkflowJobState(job.state) || job.state === "succeeded") &&
      ["deferred", "succeeded"].includes(
        (job.result as RunResultLike | undefined)?.status || "",
      )
        ? String(
            (job.result as RunResultLike | undefined)?.requestId ||
              job.meta.requestId ||
              "",
          ).trim()
        : "";
    if (job && builtinPiRequestId) {
      const applyModule = await resolved.loadPiSkillRunApplyModule();
      const claim = applyModule.claimPiSkillRunApply
        ? await applyModule.claimPiSkillRunApply(builtinPiRequestId)
        : undefined;
      if (claim?.status === "recovery_required") {
        failed += 1;
        const reason = claim.code || "skill_run_recovery_required";
        failureReasons.push(
          `job-${i} (request_id=${builtinPiRequestId}): ${reason}`,
        );
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: false,
          terminalState: "failed",
          reason,
          jobId: job.id,
          requestId: builtinPiRequestId,
        });
        resolved.appendRuntimeLog({
          level: "error",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId: job.id,
          requestId: builtinPiRequestId,
          stage: "apply-recovery-required",
          message:
            "workflow apply not rerun because the Pi Skill Run effect state is unknown",
          details: { index: i, taskLabel, reason },
        });
        continue;
      }
      if (claim?.status === "terminal") {
        if (claim.receipt?.status === "failed") {
          failed += 1;
          const reason = claim.receipt.code || "workflow apply failed";
          failureReasons.push(
            `job-${i} (request_id=${builtinPiRequestId}): ${reason}`,
          );
          jobOutcomes.push({
            index: i,
            taskLabel,
            succeeded: false,
            terminalState: "failed",
            reason,
            jobId: job.id,
            requestId: builtinPiRequestId,
          });
        } else {
          succeeded += 1;
          jobOutcomes.push({
            index: i,
            taskLabel,
            succeeded: true,
            terminalState: "succeeded",
            jobId: job.id,
            requestId: builtinPiRequestId,
          });
        }
        continue;
      }
      if (
        claim?.status === "claimed" &&
        applyModule.readPiSkillRunProviderResult
      ) {
        const ownerResult =
          await applyModule.readPiSkillRunProviderResult(builtinPiRequestId);
        if (ownerResult && ownerResult.status !== "deferred") {
          // The owner sealed the outcome; the Workflow owns the apply.
          job.state = "succeeded";
          if (!(job.result as RunResultLike | undefined)?.sequence) {
            job.result = ownerResult as RunResultLike;
          }
          builtinPiApplyTarget = builtinPiRequestId;
          builtinPiApply = applyModule;
        }
      }
    }

    if (!job || job.state !== "succeeded") {
      const recoverableRequestId = getSkillRunnerRequestIdFromJob(job as any);
      const jobResultStatus = getJobResultStatus(job as any);
      const terminalProviderResult =
        jobResultStatus === "failed" || jobResultStatus === "canceled";
      const recoverableSkillRunnerFailure =
        !!job &&
        !terminalProviderResult &&
        hasRecoverableSkillRunnerRequest(job as any) &&
        (isPendingWorkflowJobState(job.state) || job.state === "failed");
      if (recoverableSkillRunnerFailure) {
        pending += 1;
        resolved.appendRuntimeLog({
          level: "warn",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId: job.id,
          requestId: recoverableRequestId || undefined,
          stage: "job-pending-recoverable-dispatch-failure",
          message:
            "job kept pending because request was already created before local dispatch failure",
          details: {
            index: i,
            taskLabel,
            state: job.state,
            error: job.error,
          },
        });
        continue;
      }
      failed += 1;
      if (!job) {
        const reason = "record missing";
        failureReasons.push(`job-${i}: ${reason}`);
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: false,
          reason,
          jobId,
        });
        resolved.appendRuntimeLog({
          level: "error",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId,
          stage: "job-missing",
          message: "job record missing after queue drain",
          details: { index: i, taskLabel },
        });
      } else {
        const isDeferredResult =
          (job.result as RunResultLike | undefined)?.status === "deferred";
        if (isDeferredResult && isPendingWorkflowJobState(job.state)) {
          pending += 1;
          failed -= 1;
          resolved.appendRuntimeLog({
            level: "info",
            scope: "job",
            workflowId: args.runState.workflow.manifest.id,
            jobId: job.id,
            requestId: String(job.meta.requestId || "").trim() || undefined,
            stage: "job-pending",
            message: "job pending backend state reconciler",
            details: { index: i, taskLabel, state: job.state },
          });
          continue;
        }
        const reason = job.error || `state=${job.state}`;
        failureReasons.push(`job-${i}: ${reason}`);
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: false,
          reason,
          jobId: job.id,
        });
        resolved.appendRuntimeLog({
          level: "error",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId: job.id,
          stage: "job-failed",
          message: "job execution failed",
          details: { index: i, taskLabel, reason },
        });
      }
      continue;
    }

    const result = job.result as RunResultLike;
    const resultStatus = String(result?.status || "").trim();
    if (resultStatus && resultStatus !== "succeeded") {
      if (!result?.requestId) {
        failed += 1;
        const reason = "missing requestId in execution result";
        failureReasons.push(`job-${i}: ${reason}`);
        jobOutcomes.push({
          index: i,
          taskLabel,
          succeeded: false,
          reason,
          jobId: job.id,
        });
        resolved.appendRuntimeLog({
          level: "error",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId: job.id,
          stage: "provider-result-missing-request-id",
          message: "provider result missing requestId",
          details: { index: i, taskLabel, status: resultStatus },
        });
        continue;
      }
      if (resultStatus === "deferred") {
        pending += 1;
        resolved.appendRuntimeLog({
          level: "info",
          scope: "job",
          workflowId: args.runState.workflow.manifest.id,
          jobId: job.id,
          requestId: result.requestId,
          stage: "provider-result-deferred-after-succeeded-job",
          message:
            "provider returned deferred result for a locally succeeded job",
          details: {
            index: i,
            taskLabel,
            status: resultStatus,
            backendStatus: result.backendStatus,
          },
        });
        continue;
      }
      failed += 1;
      const terminalState = resultStatus === "canceled" ? "canceled" : "failed";
      const reason =
        resultStatus === "failed"
          ? "provider result failed after local job success"
          : resultStatus === "canceled"
            ? "provider result canceled after local job success"
            : `unexpected provider result status: ${resultStatus}`;
      failureReasons.push(
        `job-${i} (request_id=${result.requestId}): ${reason}`,
      );
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: false,
        terminalState,
        reason,
        jobId: job.id,
        requestId: result.requestId,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "provider-result-non-succeeded-after-succeeded-job",
        message: "provider result status does not match local job success",
        details: {
          index: i,
          taskLabel,
          status: resultStatus,
          terminalState,
        },
      });
      continue;
    }

    const applyParent = resolveTargetParentRefFromRequest(
      args.runState.requests[i],
    );
    if (
      !applyParent &&
      !canWorkflowRunWithoutSelection(args.runState.workflow.manifest)
    ) {
      failed += 1;
      const reason = "cannot resolve target parent";
      failureReasons.push(`job-${i}: ${reason}`);
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: false,
        reason,
        jobId: job.id,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        stage: "apply-parent-missing",
        message: "cannot resolve target parent before applyResult",
        details: { index: i, taskLabel },
      });
      continue;
    }

    if (!result?.requestId) {
      failed += 1;
      const reason = "missing requestId in execution result";
      failureReasons.push(`job-${i}: ${reason}`);
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: false,
        reason,
        jobId: job.id,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        stage: "provider-result-missing-request-id",
        message: "provider result missing requestId",
        details: { index: i, taskLabel },
      });
      continue;
    }

    resolved.appendRuntimeLog({
      level: "info",
      scope: "job",
      workflowId: args.runState.workflow.manifest.id,
      jobId: job.id,
      requestId: result.requestId,
      stage: "provider-finished",
      message: "provider execution finished for job",
      details: {
        index: i,
        taskLabel,
        targetParentRef: applyParent || undefined,
      },
    });

    if (
      isAcpRecoverableNonTerminalResult({
        result,
        job: job as { meta?: Record<string, unknown> },
      })
    ) {
      pending += 1;
      resolved.appendRuntimeLog({
        level: "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "foreground-apply-skipped-acp-recoverable",
        message: "foreground apply skipped for recoverable ACP skill run state",
        details: {
          index: i,
          taskLabel,
          status: result.status,
          responseStatus: String(getResponseJson(result).status || "").trim(),
          targetParentRef: applyParent || undefined,
        },
      });
      continue;
    }

    if (
      result.workflowExecutionRef &&
      !result.sequence &&
      !aggregateRequestIndexes.has(i)
    ) {
      const {
        getHostBridgeAgentRunRecord,
        getExpiredHostBridgeAgentRunRecord,
      } =
        await import("../hostBridge/workflow/hostBridgeWorkflowAgentRunStore");
      const { getWorkflowExecutionReceiptForRecovery } =
        await import("./workflowAgentExecution");
      const ref = result.workflowExecutionRef;
      const runId = ref.split("/")[0];
      const assignment =
        getHostBridgeAgentRunRecord(runId) ??
        getExpiredHostBridgeAgentRunRecord(runId);
      const isSkillRunner = job.meta.backendType === "skillrunner";
      const runner =
        isSkillRunner && result.requestId
          ? getSkillRunnerRunRecordByRequest({
              backendId: String(job.meta.backendId),
              requestId: result.requestId,
            })
          : null;
      const owned =
        assignment?.workflowId === args.runState.workflow.manifest.id &&
        assignment.requests.some(
          (r) =>
            r.executionRef === ref &&
            (isSkillRunner
              ? runner?.workflowExecutionRef === ref &&
                r.managedSkillRunner?.effect === "workflow" &&
                r.managedSkillRunner.runKey === runner.runKey
              : job.meta.backendType === BUILTIN_PI_BACKEND_TYPE
                ? r.managedPi?.effect === "workflow" &&
                  r.managedPi.requestId === builtinPiApplyTarget
                : r.managedAcp?.effect === "workflow" &&
                  r.managedAcp.requestId === result.requestId),
        );
      const receipt = owned && getWorkflowExecutionReceiptForRecovery(ref);
      const state =
        receipt && receipt.status === "succeeded" ? "succeeded" : "failed";
      if (isSkillRunner) {
        if (runner)
          applySkillRunnerRunEvent({
            type: state === "succeeded" ? "apply.succeeded" : "apply.failed",
            backendId: runner.backendId,
            requestId: result.requestId,
            source: "workflow-execution-delivery",
          });
      } else if (job.meta.backendType === BUILTIN_PI_BACKEND_TYPE) {
        if (builtinPiApplyTarget) {
          await builtinPiApply?.recordPiSkillRunApplyReceipt?.(
            builtinPiApplyTarget,
            { status: state },
          );
          await builtinPiApply?.acknowledgePiSkillRunTerminal?.(
            builtinPiApplyTarget,
            `${args.runState.runId}:${job.id}`,
          );
        }
      } else {
        markAcpSkillRunApplyResult({ requestId: result.requestId, state });
        await detachAcpSkillRunControllerAfterApplyResult({
          requestId: result.requestId,
          state,
        });
      }
      if (state === "succeeded" && receipt) {
        succeeded++;
        jobOutcomes.push({
          index: i,
          taskLabel,
          jobId: job.id,
          requestId: result.requestId,
          succeeded: true,
          terminalState: "succeeded",
          structuredApplyResult: { submissionId: receipt.submissionId },
        });
      } else {
        failed++;
        const reason =
          "Workflow execution has no successful apply receipt for this request";
        failureReasons.push(`job-${i}: ${reason}`);
        jobOutcomes.push({
          index: i,
          taskLabel,
          jobId: job.id,
          requestId: result.requestId,
          succeeded: false,
          reason,
        });
      }
      continue;
    }
    if (aggregateRequestIndexes.has(i)) {
      resolved.appendRuntimeLog({
        level: "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "apply-deferred-aggregate-child",
        message: "per-job apply deferred for aggregate preflight child",
        details: {
          index: i,
          taskLabel,
          targetParentRef: applyParent || undefined,
        },
      });
      continue;
    }

    if (
      sequenceTerminalStepOwnsApply({
        request: args.runState.requests[i],
        result,
      })
    ) {
      succeeded += 1;
      const stepApplyResults = summarizeSequenceStepApplyResults(result);
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: true,
        terminalState: "succeeded",
        structuredApplyResult: {
          skipped_final_apply: true,
          sequence_step_apply: stepApplyResults,
        },
        jobId: job.id,
        requestId: result.requestId,
      });
      resolved.appendRuntimeLog({
        level: "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "apply-skipped-sequence-step-owned",
        message:
          "final workflow apply skipped because sequence final step owns applyResult",
        details: {
          index: i,
          taskLabel,
          targetParentRef: applyParent || undefined,
          sequenceStepApply: stepApplyResults,
        },
      });
      continue;
    }

    let bundleResource: RunResultBundleHandle | undefined;
    const sequenceBundleResources: RunResultBundleHandle[] = [];
    const isForegroundSkillRunnerSingleJob = isSkillRunnerSingleJobRequest({
      workflow: args.runState.workflow,
      request: args.runState.requests[i],
      job: job as { meta?: Record<string, unknown> },
      result,
    });
    const skillRunnerBackendId =
      String(job.meta.backendId || "").trim() || undefined;
    try {
      resolved.appendRuntimeLog({
        level: "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "apply-start",
        message: "applyResult started",
        details: {
          index: i,
          taskLabel,
          targetParentRef: applyParent || undefined,
        },
      });
      if (isForegroundSkillRunnerSingleJob) {
        const updatedAt = new Date().toISOString();
        applySkillRunnerRunEvent({
          type: "backend.terminal",
          backendId: skillRunnerBackendId,
          requestId: result.requestId,
          status: "succeeded",
          updatedAt,
          payload: {
            source: "workflowExecution.applySeam",
            foreground: true,
          },
        });
        applySkillRunnerRunEvent({
          type: "apply.started",
          backendId: skillRunnerBackendId,
          requestId: result.requestId,
          updatedAt,
          source: "workflowExecution.applySeam",
          payload: {
            source: "workflowExecution.applySeam",
            foreground: true,
          },
        });
      }
      bundleResource = await resolved.openRunResultBundleReader({
        result,
        requestId: result.requestId,
      });
      const bundleReader = bundleResource.bundleReader;
      const resultContext = await resolved.createWorkflowResultContext({
        runResult: result,
        bundleReader,
        manifest: args.runState.workflow.manifest,
      });
      if (isForegroundSkillRunnerSingleJob) {
        applySkillRunnerRunEvent({
          type: "result.fetched",
          backendId: skillRunnerBackendId,
          requestId: result.requestId,
          resultJson: resultContext.resultJson,
          resultJsonPath:
            typeof result.resultJsonPath === "string"
              ? result.resultJsonPath
              : undefined,
          workspaceDir:
            typeof result.workspaceDir === "string"
              ? result.workspaceDir
              : undefined,
          updatedAt: new Date().toISOString(),
          payload: {
            source: "workflowExecution.applySeam",
            foreground: true,
          },
        });
      }
      const sequenceApplyContext = await createSequenceApplyContext({
        result,
        manifest: args.runState.workflow.manifest,
        deps: resolved,
        resources: sequenceBundleResources,
      });
      const enrichedRunResult = {
        ...(job.result as Record<string, unknown>),
        backendId: String(job.meta.backendId || "").trim() || undefined,
        backendType: String(job.meta.backendType || "").trim() || undefined,
        runKey: buildWorkflowTaskRecordFromJob(job).runKey || undefined,
        runId: String(job.meta.runId || "").trim() || undefined,
        ...(sequenceApplyContext ? { sequence: sequenceApplyContext } : {}),
      };
      const hookResult = await resolved.executeApplyResult({
        workflow: args.runState.workflow,
        parent: applyParent,
        bundleReader,
        resultContext,
        request: args.runState.requests[i],
        runResult: enrichedRunResult,
        runtime: args.runState.runtime,
        executionOptions: args.runState.executionOptions,
      });
      const applyDiagnostics = normalizeWorkflowApplyDiagnostics(hookResult);
      await resolved.collectSkillRunFeedback({
        workflow: args.runState.workflow,
        request: args.runState.requests[i],
        runResult: enrichedRunResult,
        resultContext,
        bundleReader,
        jobId: job.id,
        appendRuntimeLog: resolved.appendRuntimeLog,
      });
      if (
        isAcpProviderResult({
          result,
          job: job as { meta?: Record<string, unknown> },
        })
      ) {
        markAcpSkillRunApplyResult({
          requestId: result.requestId,
          state: "succeeded",
        });
        await detachAcpSkillRunControllerAfterApplyResult({
          requestId: result.requestId,
          state: "succeeded",
        });
      }
      if (isForegroundSkillRunnerSingleJob) {
        applySkillRunnerRunEvent({
          type: "apply.succeeded",
          backendId: skillRunnerBackendId,
          requestId: result.requestId,
          attempt: 0,
          updatedAt: new Date().toISOString(),
          source: "workflowExecution.applySeam",
          payload: {
            source: "workflowExecution.applySeam",
            foreground: true,
          },
        });
      }
      if (builtinPiApplyTarget) {
        await builtinPiApply
          ?.recordPiSkillRunApplyReceipt?.(builtinPiApplyTarget, {
            status: "succeeded",
          })
          .catch(() => undefined);
        await builtinPiApply
          ?.acknowledgePiSkillRunTerminal?.(
            builtinPiApplyTarget,
            `${args.runState.runId}:${job.id}`,
          )
          .catch(() => undefined);
      }
      succeeded += 1;
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: true,
        terminalState: "succeeded",
        jobId: job.id,
        requestId: result.requestId,
      });
      resolved.appendRuntimeLog({
        level: applyDiagnostics ? "warn" : "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "apply-succeeded",
        message: applyDiagnostics
          ? "applyResult succeeded with warnings"
          : "applyResult succeeded",
        details: {
          index: i,
          taskLabel,
          targetParentRef: applyParent || undefined,
          ...(applyDiagnostics ? { applyDiagnostics } : {}),
        },
      });
      emitApplyDiagnosticsToastSafely({
        taskLabel,
        diagnostics: applyDiagnostics,
        messageFormatter: args.messageFormatter,
      });
    } catch (error) {
      failed += 1;
      const reason = resolved.normalizeErrorMessage(
        error,
        args.messageFormatter,
      );
      if (builtinPiApplyTarget) {
        await builtinPiApply
          ?.recordPiSkillRunApplyReceipt?.(builtinPiApplyTarget, {
            status: "failed",
            code: "workflow_apply_failed",
          })
          .catch(() => undefined);
        await builtinPiApply
          ?.acknowledgePiSkillRunTerminal?.(
            builtinPiApplyTarget,
            `${args.runState.runId}:${job.id}`,
          )
          .catch(() => undefined);
      }
      const structuredApplyResult =
        error && typeof error === "object" && "structuredResult" in error
          ? (error as { structuredResult?: unknown }).structuredResult
          : undefined;
      failureReasons.push(
        `job-${i} (request_id=${result.requestId}): ${reason}`,
      );
      jobOutcomes.push({
        index: i,
        taskLabel,
        succeeded: false,
        terminalState: "failed",
        reason,
        structuredApplyResult,
        jobId: job.id,
        requestId: result.requestId,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: job.id,
        requestId: result.requestId,
        stage: "apply-failed",
        message: "applyResult failed",
        details: {
          index: i,
          taskLabel,
          reason,
          structuredApplyResult,
          targetParentRef: applyParent || undefined,
        },
        error,
      });
      if (job.meta.backendType === PASS_THROUGH_BACKEND_TYPE)
        recordWorkflowTaskUpdate(job, reason);
      if (
        isAcpProviderResult({
          result,
          job: job as { meta?: Record<string, unknown> },
        })
      ) {
        markAcpSkillRunApplyResult({
          requestId: result.requestId,
          state: "failed",
          error: reason,
        });
        await detachAcpSkillRunControllerAfterApplyResult({
          requestId: result.requestId,
          state: "failed",
        });
      }
      if (isForegroundSkillRunnerSingleJob) {
        applySkillRunnerRunEvent({
          type: "apply.failed",
          backendId: skillRunnerBackendId,
          requestId: result.requestId,
          error: reason,
          updatedAt: new Date().toISOString(),
          source: "workflowExecution.applySeam",
          payload: {
            source: "workflowExecution.applySeam",
            foreground: true,
          },
        });
      }
    } finally {
      await bundleResource?.dispose();
      for (const resource of sequenceBundleResources) {
        await resource.dispose();
      }
    }
  }

  for (const entry of args.runState.preflight?.shortCircuitApplies || []) {
    const requestId = entry.runResult.requestId;
    const bundleReader = resolved.createUnavailableBundleReader(requestId);
    try {
      const resultContext = await resolved.createWorkflowResultContext({
        runResult: entry.runResult,
        bundleReader,
        manifest: args.runState.workflow.manifest,
        preflight: entry.preflight,
      });
      const hookResult = await resolved.executeApplyResult({
        workflow: args.runState.workflow,
        parent: entry.parent,
        bundleReader,
        resultContext,
        request: entry.request,
        runResult: entry.runResult,
        runtime: args.runState.runtime,
        executionOptions: args.runState.executionOptions,
      });
      const applyDiagnostics = normalizeWorkflowApplyDiagnostics(hookResult);
      succeeded += 1;
      jobOutcomes.push({
        index: entry.index,
        taskLabel: entry.taskLabel,
        succeeded: true,
        terminalState: "succeeded",
        jobId: requestId,
        requestId,
      });
      resolved.appendRuntimeLog({
        level: applyDiagnostics ? "warn" : "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: requestId,
        requestId,
        stage: "apply-succeeded-preflight-short-circuit",
        message: applyDiagnostics
          ? "preflight short-circuit applyResult succeeded with warnings"
          : "preflight short-circuit applyResult succeeded",
        details: {
          index: entry.index,
          taskLabel: entry.taskLabel,
          ...(applyDiagnostics ? { applyDiagnostics } : {}),
        },
      });
      emitApplyDiagnosticsToastSafely({
        taskLabel: entry.taskLabel,
        diagnostics: applyDiagnostics,
        messageFormatter: args.messageFormatter,
      });
    } catch (error) {
      failed += 1;
      const reason = resolved.normalizeErrorMessage(
        error,
        args.messageFormatter,
      );
      failureReasons.push(`preflight-${entry.index}: ${reason}`);
      jobOutcomes.push({
        index: entry.index,
        taskLabel: entry.taskLabel,
        succeeded: false,
        terminalState: "failed",
        reason,
        jobId: requestId,
        requestId,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: requestId,
        requestId,
        stage: "apply-failed-preflight-short-circuit",
        message: "preflight short-circuit applyResult failed",
        details: {
          index: entry.index,
          taskLabel: entry.taskLabel,
          reason,
        },
        error,
      });
    }
  }

  for (const aggregate of args.runState.preflight?.aggregates || []) {
    const children: NonNullable<
      NonNullable<
        Awaited<ReturnType<typeof resolved.createWorkflowResultContext>>
      >["aggregate"]
    >["children"] = [];
    const cleanupResources: RunResultBundleHandle[] = [];
    const failedChild = aggregate.requestIndexes.find((requestIndex) => {
      const jobId = args.runState.jobIds[requestIndex];
      const job = jobId ? args.runState.queue.getJob(jobId) : null;
      const result = job?.result as RunResultLike | undefined;
      return (
        !job ||
        job.state !== "succeeded" ||
        String(result?.status || "succeeded").trim() !== "succeeded" ||
        !result?.requestId
      );
    });
    if (typeof failedChild === "number") {
      failed += 1;
      const reason = `aggregate child failed: index=${failedChild}`;
      failureReasons.push(`aggregate-${aggregate.id}: ${reason}`);
      jobOutcomes.push({
        index: failedChild,
        taskLabel: `Aggregate: ${aggregate.id}`,
        succeeded: false,
        terminalState: "failed",
        reason,
        jobId: `aggregate-${aggregate.id}`,
      });
      continue;
    }
    try {
      for (const requestIndex of aggregate.requestIndexes) {
        const jobId = args.runState.jobIds[requestIndex];
        const job = args.runState.queue.getJob(jobId);
        const result = job!.result as RunResultLike;
        const preflight = args.runState.preflight?.requestUnits[requestIndex];
        const bundleResource = await resolved.openRunResultBundleReader({
          result,
          requestId: result.requestId || `aggregate-${aggregate.id}`,
        });
        cleanupResources.push(bundleResource);
        const childResultContext = await resolved.createWorkflowResultContext({
          runResult: result,
          bundleReader: bundleResource.bundleReader,
          manifest: args.runState.workflow.manifest,
          preflight,
        });
        children.push({
          unitId: preflight?.unitId || `unit-${requestIndex}`,
          order:
            typeof preflight?.unitOrder === "number"
              ? preflight.unitOrder
              : requestIndex,
          context: preflight?.context,
          request: args.runState.requests[requestIndex],
          runResult: result,
          resultContext: childResultContext,
          bundleReader: bundleResource.bundleReader,
        });
      }
      children.sort((left, right) => left.order - right.order);
      const aggregateRequestId = `aggregate-${aggregate.id}`;
      const aggregateRunResult = {
        status: "succeeded" as const,
        requestId: aggregateRequestId,
        fetchType: "result" as const,
        resultJson: {
          kind: "workflow.preflight.aggregate.v1",
          aggregateId: aggregate.id,
        },
        responseJson: {
          kind: "workflow.preflight.aggregate.v1",
          aggregateId: aggregate.id,
        },
      };
      const bundleReader =
        resolved.createUnavailableBundleReader(aggregateRequestId);
      const resultContext = await resolved.createWorkflowResultContext({
        runResult: aggregateRunResult,
        bundleReader,
        manifest: args.runState.workflow.manifest,
        aggregate: {
          id: aggregate.id,
          mode: "single-apply",
          children,
        },
      });
      const firstRequestIndex = aggregate.requestIndexes[0] ?? 0;
      const targetParentRef = resolveTargetParentRefFromRequest(
        args.runState.requests[firstRequestIndex],
      );
      const hookResult = await resolved.executeApplyResult({
        workflow: args.runState.workflow,
        parent: targetParentRef,
        bundleReader,
        resultContext,
        request: {
          kind: "workflow.preflight.aggregate.v1",
          aggregateId: aggregate.id,
        },
        runResult: aggregateRunResult,
        runtime: args.runState.runtime,
        executionOptions: args.runState.executionOptions,
      });
      const applyDiagnostics = normalizeWorkflowApplyDiagnostics(hookResult);
      succeeded += 1;
      jobOutcomes.push({
        index: firstRequestIndex,
        taskLabel: `Aggregate: ${aggregate.id}`,
        succeeded: true,
        terminalState: "succeeded",
        jobId: aggregateRequestId,
        requestId: aggregateRequestId,
      });
      resolved.appendRuntimeLog({
        level: applyDiagnostics ? "warn" : "info",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: aggregateRequestId,
        requestId: aggregateRequestId,
        stage: "apply-succeeded-preflight-aggregate",
        message: applyDiagnostics
          ? "preflight aggregate applyResult succeeded with warnings"
          : "preflight aggregate applyResult succeeded",
        details: {
          aggregateId: aggregate.id,
          ...(applyDiagnostics ? { applyDiagnostics } : {}),
        },
      });
      emitApplyDiagnosticsToastSafely({
        taskLabel: `Aggregate: ${aggregate.id}`,
        diagnostics: applyDiagnostics,
        messageFormatter: args.messageFormatter,
      });
    } catch (error) {
      failed += 1;
      const reason = resolved.normalizeErrorMessage(
        error,
        args.messageFormatter,
      );
      failureReasons.push(`aggregate-${aggregate.id}: ${reason}`);
      jobOutcomes.push({
        index: aggregate.requestIndexes[0] ?? 0,
        taskLabel: `Aggregate: ${aggregate.id}`,
        succeeded: false,
        terminalState: "failed",
        reason,
        jobId: `aggregate-${aggregate.id}`,
      });
      resolved.appendRuntimeLog({
        level: "error",
        scope: "job",
        workflowId: args.runState.workflow.manifest.id,
        jobId: `aggregate-${aggregate.id}`,
        stage: "apply-failed-preflight-aggregate",
        message: "preflight aggregate applyResult failed",
        details: { aggregateId: aggregate.id, reason },
        error,
      });
    } finally {
      for (const resource of cleanupResources) {
        await resource.dispose();
      }
    }
  }

  return {
    succeeded,
    failed,
    pending,
    failureReasons,
    jobOutcomes,
  };
}
