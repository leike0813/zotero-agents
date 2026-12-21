import { DEFAULT_BACKEND_TYPE } from "../../config/defaults";
import type { WorkflowSubmissionQueue } from "../../jobQueue/workflowSubmissionQueue";
import { BUILTIN_PI_BACKEND_TYPE } from "../../config/defaults";
import type {
  WorkflowExecutionUnitOutcome,
  WorkflowSubmissionId,
  WorkflowSubmissionQueueExecutionContext,
  WorkflowSubmissionSummary,
} from "../../jobQueue/workflowSubmissionQueueContracts";
import type { appendRuntimeLog } from "../runtimeLogManager";
import { trackSkillRunnerForegroundWorkflowUnit } from "../skillRunner/run/skillRunnerRunStore";
import type { WorkflowMessageFormatter } from "./workflowExecuteMessage";
import type {
  PreparedWorkflowExecution,
  PreparedWorkflowUnit,
  WorkflowApplySummary,
  WorkflowRunState,
} from "./contracts";
import type { buildPreparedWorkflowUnitExecution } from "./preparationSeam";
import type { runWorkflowApplySeam } from "./applySeam";
import type { runWorkflowExecutionSeam } from "./runSeam";

export type PreparedWorkflowUnitExecutionResult = {
  outcome: WorkflowExecutionUnitOutcome;
  runState?: WorkflowRunState;
  applySummary?: WorkflowApplySummary;
  failureReason?: string;
};

export type PreparedWorkflowSubmission = Readonly<{
  admission: "host-queue" | "direct";
  submissionId?: WorkflowSubmissionId;
  total: number;
  queued: number;
  skipped: number;
  executionResults: Map<string, PreparedWorkflowUnitExecutionResult>;
  completion: Promise<WorkflowSubmissionSummary>;
}>;

export type SubmissionSeamDeps = Readonly<{
  submissionQueue: WorkflowSubmissionQueue;
  executePreparedUnit: (
    args: Parameters<typeof executePreparedWorkflowUnit>[0],
  ) => ReturnType<typeof executePreparedWorkflowUnit>;
  appendRuntimeLog: typeof appendRuntimeLog;
}>;

export type PreparedWorkflowUnitDeps = Readonly<{
  buildPreparedUnit: (
    args: Parameters<typeof buildPreparedWorkflowUnitExecution>[0],
  ) => ReturnType<typeof buildPreparedWorkflowUnitExecution>;
  runPreparedUnit: (
    args: Parameters<typeof runWorkflowExecutionSeam>[0],
  ) => ReturnType<typeof runWorkflowExecutionSeam>;
  applyPreparedUnit: (
    args: Parameters<typeof runWorkflowApplySeam>[0],
  ) => ReturnType<typeof runWorkflowApplySeam>;
}>;

function summarizeDirectOutcomes(
  outcomes: ReadonlyArray<WorkflowExecutionUnitOutcome>,
): WorkflowSubmissionSummary {
  return Object.freeze({
    submissionId: "workflow-submission-direct" as WorkflowSubmissionId,
    total: outcomes.length,
    succeeded: outcomes.filter((entry) => entry.status === "succeeded").length,
    failed: outcomes.filter((entry) => entry.status === "failed").length,
    skipped: outcomes.filter((entry) => entry.status === "skipped").length,
  });
}

function resolvePreparedUnitOutcome(
  applySummary: WorkflowApplySummary,
): WorkflowExecutionUnitOutcome {
  return applySummary.failed > 0
    ? {
        status: "failed",
        reasonCode: "workflow-unit-execution-or-apply-failed",
      }
    : applySummary.pending > 0
      ? {
          status: "failed",
          reasonCode: "workflow-unit-terminal-result-pending",
        }
      : { status: "succeeded" };
}

export async function executePreparedWorkflowUnit(
  args: {
    prepared: PreparedWorkflowExecution;
    unit: PreparedWorkflowUnit;
    messageFormatter: WorkflowMessageFormatter;
    submissionContext?: WorkflowSubmissionQueueExecutionContext;
  },
  deps: PreparedWorkflowUnitDeps,
): Promise<PreparedWorkflowUnitExecutionResult> {
  const buildResult = await deps.buildPreparedUnit({
    prepared: args.prepared,
    unit: args.unit,
  });
  if (buildResult.status === "skipped") {
    return {
      outcome: {
        status: "skipped",
        reasonCode: "workflow-unit-preflight-skipped",
      },
    };
  }
  const runState = deps.runPreparedUnit({
    prepared: buildResult.built,
    submissionLineage: args.submissionContext,
  });
  if (runState.agentSubmissionCompletion) {
    const applySummary = await runState.agentSubmissionCompletion;
    return {
      outcome: resolvePreparedUnitOutcome(applySummary),
      runState,
      applySummary,
    };
  }
  await runState.terminalPromise;
  if (args.submissionContext) {
    args.submissionContext.slot.cancelPendingResumption();
    const admitted = await args.submissionContext.slot.ensureSlot("host-apply");
    if (!admitted) {
      return {
        outcome: {
          status: "skipped",
          reasonCode: "workflow-unit-apply-admission-canceled",
        },
        runState,
        failureReason: "Host apply admission was canceled before execution.",
      };
    }
  }
  const applySummary = await deps.applyPreparedUnit({
    runState,
    messageFormatter: args.messageFormatter,
  });
  return {
    outcome: resolvePreparedUnitOutcome(applySummary),
    runState,
    applySummary,
  };
}

export async function submitPreparedWorkflowUnits(
  args: {
    prepared: PreparedWorkflowExecution;
    units: ReadonlyArray<PreparedWorkflowUnit>;
    workflowLabel: string;
    skippedByGuard: number;
    messageFormatter: WorkflowMessageFormatter;
    onTerminal?: (summary: WorkflowSubmissionSummary) => void;
  },
  deps: SubmissionSeamDeps,
): Promise<PreparedWorkflowSubmission> {
  const executionResults = new Map<
    string,
    PreparedWorkflowUnitExecutionResult
  >();
  const backendType = String(
    args.prepared.executionContext.backend.type || "",
  ).trim();
  const executeUnit = async (
    unit: PreparedWorkflowUnit,
    submissionContext?: WorkflowSubmissionQueueExecutionContext,
  ) => {
    const releaseForegroundUnit =
      backendType === DEFAULT_BACKEND_TYPE && submissionContext
        ? trackSkillRunnerForegroundWorkflowUnit(
            submissionContext.submissionUnitId,
          )
        : undefined;
    let result: PreparedWorkflowUnitExecutionResult;
    try {
      result = await deps.executePreparedUnit({
        prepared: args.prepared,
        unit,
        messageFormatter: args.messageFormatter,
        submissionContext,
      });
    } catch (error) {
      result = {
        outcome: {
          status: "failed",
          reasonCode: "workflow-unit-build-or-execution-failed",
        },
        failureReason:
          error instanceof Error ? error.message : String(error || "unknown"),
      };
      deps.appendRuntimeLog({
        level: "error",
        scope: "workflow-trigger",
        workflowId: args.prepared.workflow.manifest.id,
        stage: "workflow-unit-execution-failed",
        message: "workflow execution unit failed",
        details: {
          unitId: unit.unitId,
          taskName: unit.taskName,
          reason: result.failureReason,
        },
        error,
      });
    } finally {
      releaseForegroundUnit?.();
    }
    executionResults.set(unit.unitId, result);
    return result.outcome;
  };
  const initialOutcomes: WorkflowExecutionUnitOutcome[] = Array.from(
    { length: args.skippedByGuard },
    () => ({
      status: "skipped",
      reasonCode: "workflow-unit-filtered-or-duplicate",
    }),
  );
  if (
    backendType === BUILTIN_PI_BACKEND_TYPE &&
    deps.submissionQueue.isPiAdmissionBlocked
  ) {
    throw new Error(
      `builtin-pi admission is blocked while durable reservations are restored`,
    );
  }
  if (
    backendType === "acp" ||
    backendType === "skillrunner" ||
    backendType === BUILTIN_PI_BACKEND_TYPE
  ) {
    const providerOptions =
      args.prepared.executionContext.providerOptions || {};
    const handle = deps.submissionQueue.enqueueSubmission({
      backend: {
        backendType,
        backendId: args.prepared.executionContext.backend.id,
      },
      workflow: {
        workflowId: args.prepared.workflow.manifest.id,
        workflowLabel: args.workflowLabel,
      },
      units: args.units.map((unit) => ({
        unit,
        display: {
          unitId: unit.unitId,
          order: unit.order,
          taskName: unit.taskName,
          inputUnitIdentity: unit.inputUnitIdentity,
          memberIdentities: unit.memberIdentities,
          memberCount: unit.memberCount,
        },
      })),
      maxConcurrency:
        args.prepared.executionOptions.hostOptions?.queue?.maxConcurrency,
      presentation:
        backendType === "acp"
          ? {
              provider: String(providerOptions.acpModelProvider || "").trim(),
              model: String(providerOptions.acpModelId || "").trim(),
            }
          : backendType === BUILTIN_PI_BACKEND_TYPE
            ? {
                provider: String(
                  providerOptions.provider || BUILTIN_PI_BACKEND_TYPE,
                ).trim(),
                model: String(providerOptions.model || "").trim(),
              }
            : {
                provider: String(
                  providerOptions.provider_id || providerOptions.engine || "",
                ).trim(),
                model: String(providerOptions.model || "").trim(),
              },
      initialOutcomes,
      onTerminal: args.onTerminal,
      executeUnit,
    });
    return Object.freeze({
      admission: "host-queue",
      submissionId: handle.submissionId,
      total: args.units.length + args.skippedByGuard,
      queued: args.units.length,
      skipped: args.skippedByGuard,
      executionResults,
      completion: handle.completion,
    });
  }

  const outcomes = [...initialOutcomes];
  if (backendType === "pass-through") {
    for (const unit of args.units) {
      outcomes.push(await executeUnit(unit));
    }
  } else {
    outcomes.push(
      ...(await Promise.all(args.units.map((unit) => executeUnit(unit)))),
    );
  }
  const summary = summarizeDirectOutcomes(outcomes);
  return Object.freeze({
    admission: "direct",
    total: summary.total,
    queued: 0,
    skipped: args.skippedByGuard,
    executionResults,
    completion: Promise.resolve(summary),
  });
}
