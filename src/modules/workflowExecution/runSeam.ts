import {
  issueAcquisitionGrantForTask,
  revokeAcquisitionGrant,
} from "../zoteroHost/zoteroHostAcquisitionAuthority";
import {
  JobQueueManager,
  type JobRecord,
  type JobExecutionOutcome,
} from "../../jobQueue/manager";
import { executeWithProvider } from "../../providers/registry";
import {
  ACP_SKILL_RUN_REQUEST_KIND,
  ACP_BACKEND_TYPE,
  BUILTIN_PI_BACKEND_TYPE,
  DEFAULT_BACKEND_TYPE,
  SKILLRUNNER_SEQUENCE_REQUEST_KIND,
} from "../../config/defaults";
import { appendRuntimeLog } from "../runtimeLogManager";
import { recordWorkflowTaskUpdate } from "../taskRuntime";
import { recordTaskDashboardHistoryFromJob } from "../taskDashboardHistory";
import { subscribeAcpSkillRunWorkspaceChanges } from "../acp/skillRun/acpSkillRunStore";
import { requestAcpSkillRunForeground } from "../acp/skillRun/acpSkillRunForeground";
import type { BuiltPreparedWorkflowUnit, WorkflowRunState } from "./contracts";
import {
  resolveInputUnitIdentityFromRequest,
  resolveTaskNameFromRequest,
  resolveTargetParentRefFromRequest,
} from "./requestMeta";
import { resolveWorkflowDispatchConcurrency } from "./runConcurrency";
import {
  executeSkillRunnerSequence,
  type ApplySequenceStepResult,
} from "./sequenceRuntime";
import type {
  SkillRunnerSequenceRequestV1,
  ProviderExecutionResult,
} from "../../providers/contracts";
import type { WorkflowSubmissionQueueExecutionContext } from "../../jobQueue/workflowSubmissionQueueContracts";
import type { ProviderOrchestrationContext } from "../../providers/types";
import { localizeWorkflowLabel } from "../../workflows/localization";
import type { LoadedWorkflow } from "../../workflows/types";
import { getLoadedWorkflowEntries } from "../workflow/catalog/workflowRuntime";
import { executeSequenceStepApply } from "./sequenceStepApply";
import { acpSequenceStepLifecycle } from "./acpSequenceStepLifecycle";
import { piSequenceStepLifecycle } from "./piSequenceStepLifecycle";
import { resolveSkillRunnerExecutionModeFromRequest } from "../skillRunner/run/skillRunnerExecutionMode";
import {
  mapSkillRunnerProgressLifecycle,
  mapSkillRunnerSubmitPhase,
} from "../skillRunner/run/skillRunnerProgressMapping";
import { maybeObserveSkillRunnerAutoReplyRun } from "../skillRunner/run/skillRunnerAutoReplyObserver";
import {
  initializeSingleSkillRunnerRun,
  recordSingleSkillRunnerProgress,
  recordSequenceStepSkillRunnerProgress,
  resolveSkillRunnerDispatchOutcome,
  settleSkillRunnerDispatchOutcome,
} from "../skillRunner/run/skillRunnerRunSettlement";
import { resolveSkillRunnerSkillDisplay } from "../skillRunner/run/skillRunnerSubmissionContext";
import {
  skillRunnerWorkflowRunKey,
  getSkillRunnerRunProjection,
  getSkillRunnerRunRecord,
  registerSkillRunnerSkillDisplaySnapshot,
  subscribeSkillRunnerRunStore,
} from "../skillRunner/run/skillRunnerRunStore";
import { subscribeSequenceRunStateStore } from "./sequenceStateStore";
import { isDebugModeEnabled } from "../debugMode";
import { resolveWorkflowJobTerminalResolution } from "./terminalResolution";
import {
  beginAcpRuntimeSemanticTraceClaimAttempt,
  claimAcpRuntimeSemanticTraceRoot,
  finishAcpRuntimeSemanticTraceRoot,
  settleAcpRuntimeSemanticTraceOpenRequests,
} from "../acp/diagnostics/acpRuntimeSemanticTraceRecorder";
import { selectAcpSkillRun } from "../acp/skillRun/acpSkillRunWorkspaceSelection";
import {
  getHostBridgeToken,
  issueHostBridgeTaskCredential,
  isHostBridgeTaskCredentialBound,
  revokeHostBridgeTaskCredential,
  revokeHostBridgeTaskCredentialsForOwner,
} from "../hostBridge/server/hostBridgeAuth";

export type RunSeamDeps = {
  getPiSkillRunCoordinator?: typeof import("../piSkillRun").getPiSkillRunCoordinator;
  createQueue: (
    config: ConstructorParameters<typeof JobQueueManager>[0],
  ) => JobQueueManager;
  executeWithProvider: typeof executeWithProvider;
  appendRuntimeLog: typeof appendRuntimeLog;
  recordWorkflowTaskUpdate: typeof recordWorkflowTaskUpdate;
  recordTaskDashboardHistoryFromJob: typeof recordTaskDashboardHistoryFromJob;
  openAssistantWorkspaceSidebar: typeof import("../assistant/workspace/assistantWorkspaceSidebar").openAssistantWorkspaceSidebar;
  focusSkillRunnerWorkspace(args: {
    runKey: string;
    selectionChanged: boolean;
  }): void | Promise<void>;
  selectAcpSkillRun: (requestId: string) => void | Promise<void>;
  getLoadedWorkflowEntries: typeof getLoadedWorkflowEntries;
  executeSequenceStepApply: typeof executeSequenceStepApply;
  resolveWorkflowJobTerminalResolution: typeof resolveWorkflowJobTerminalResolution;
};

const defaultRunSeamDeps: Omit<
  RunSeamDeps,
  "openAssistantWorkspaceSidebar" | "focusSkillRunnerWorkspace"
> = {
  createQueue: (config) => new JobQueueManager(config),
  executeWithProvider,
  appendRuntimeLog,
  recordWorkflowTaskUpdate,
  recordTaskDashboardHistoryFromJob,
  selectAcpSkillRun,
  getLoadedWorkflowEntries,
  executeSequenceStepApply,
  resolveWorkflowJobTerminalResolution,
};

function findWorkflowById(workflows: LoadedWorkflow[], workflowId: string) {
  const normalized = String(workflowId || "").trim();
  if (!normalized) {
    return null;
  }
  return workflows.find((entry) => entry.manifest.id === normalized) || null;
}

export function createSequenceStepApply(
  backend: BuiltPreparedWorkflowUnit["executionContext"]["backend"],
  runId: string,
  runtime?: BuiltPreparedWorkflowUnit["runtime"],
  resolved: Pick<
    RunSeamDeps,
    "getLoadedWorkflowEntries" | "executeSequenceStepApply"
  > = defaultRunSeamDeps,
): ApplySequenceStepResult {
  return async (stepApply) => {
    const applyWorkflow = findWorkflowById(
      resolved.getLoadedWorkflowEntries(),
      stepApply.applyWorkflowId,
    );
    if (!applyWorkflow) {
      throw new Error(
        `sequence step apply workflow not found: ${stepApply.applyWorkflowId}`,
      );
    }
    const parent =
      resolveTargetParentRefFromRequest(stepApply.sequenceRequest) || null;
    return resolved.executeSequenceStepApply({
      workflow: applyWorkflow,
      parent,
      request: stepApply.stepRequest,
      runResult: {
        ...stepApply.stepResult,
        resultJson: stepApply.output,
        backendId: String(backend.id || "").trim() || undefined,
        backendType: String(backend.type || "").trim() || undefined,
        runId,
        sequence: {
          workflow_run_id: stepApply.workflowRunId,
          final_step_id: stepApply.sequenceRequest.final_step_id,
          steps: stepApply.sequenceSteps,
        },
      },
      sequenceStep: {
        id: stepApply.step.id,
        index: stepApply.stepIndex,
        workflowId: stepApply.applyWorkflowId,
        skillId: stepApply.step.skill_id,
        finalStep: stepApply.finalStep,
        phase: "sequence-step",
      },
      runtime: runtime,
    });
  };
}

function normalizeText(value: unknown) {
  return String(value || "").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function taskScopeFromRequest(request: unknown) {
  if (!isRecord(request)) return null;
  const options = isRecord(request.runtime_options)
    ? request.runtime_options
    : {};
  const env = isRecord(options.env) ? options.env : {};
  try {
    const scope = JSON.parse(String(env.ZOTERO_BRIDGE_SCOPE || ""));
    return isRecord(scope) && scope.kind === "skillrunner-run" ? scope : null;
  } catch {
    return null;
  }
}

function normalizeSequenceStepIndex(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.floor(parsed) : undefined;
}

function resolveSkillIdFromRequest(request: unknown) {
  return isRecord(request) ? normalizeText(request.skill_id) : "";
}

function requestSkillRunnerSubmitFocus(args: {
  resolved: RunSeamDeps;
  skillrunnerMode?: unknown;
  taskRecord?: ReturnType<typeof recordWorkflowTaskUpdate> | null;
}) {
  const runKey = normalizeText(args.taskRecord?.runKey);
  if (!runKey) {
    return;
  }
  const focusPayload = {
    runKey,
    selectionChanged: true,
  };
  if (normalizeText(args.skillrunnerMode) === "interactive") {
    void args.resolved.openAssistantWorkspaceSidebar({
      tab: "skillrunner",
      runKey,
    });
    return;
  }
  void args.resolved.focusSkillRunnerWorkspace(focusPayload);
}

function maybeObserveSkillRunnerAutoReplyJob(args: {
  backend: BuiltPreparedWorkflowUnit["executionContext"]["backend"];
  job: JobRecord;
  source: string;
}) {
  const requestId = normalizeText(
    args.job.meta.requestId ||
      (args.job.result as { requestId?: unknown } | undefined)?.requestId,
  );
  if (!requestId || normalizeText(args.job.state) !== "waiting_user") {
    return;
  }
  maybeObserveSkillRunnerAutoReplyRun({
    backend: args.backend,
    requestId,
    source: args.source,
  });
}

function observeWorkflowRunTerminal(args: {
  queue: JobQueueManager;
  jobIds: ReadonlyArray<string>;
  runId: string;
  idlePromise: Promise<void>;
  submissionLineage?: WorkflowSubmissionQueueExecutionContext;
  resolveTerminal: typeof resolveWorkflowJobTerminalResolution;
}) {
  return new Promise<void>((resolve) => {
    if (
      typeof (args.queue as JobQueueManager & { getJob?: unknown }).getJob !==
      "function"
    ) {
      void args.idlePromise.then(resolve, resolve);
      return;
    }
    let settled = false;
    let dispatchSettled = false;
    let removeSkillRunnerSubscription: () => void = () => {};
    let removeAcpSubscription: () => void = () => {};
    let removeSequenceSubscription: () => void = () => {};
    let removeBuiltinPiSubscription: () => void = () => {};
    const cleanup = () => {
      removeSkillRunnerSubscription();
      removeAcpSubscription();
      removeSequenceSubscription();
      removeBuiltinPiSubscription();
    };
    const settle = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve();
    };
    const check = () => {
      const observations = args.jobIds.map((jobId) =>
        args.resolveTerminal({
          queue: args.queue,
          workflowRunId: args.runId,
          jobId,
        }),
      );
      if (args.submissionLineage) {
        const statuses = observations.map(
          (observation) => observation.slotStatus,
        );
        if (statuses.some((status) => status === "waiting_user")) {
          args.submissionLineage.slot.yield("waiting-user");
        } else if (statuses.some((status) => status === "waiting_auth")) {
          args.submissionLineage.slot.yield("waiting-auth");
        } else if (statuses.some((status) => status === "failed_retriable")) {
          args.submissionLineage.slot.yield("recoverable-failure");
        } else if (
          statuses.some(
            (status) => status === "running" || status === "repairing",
          ) &&
          args.submissionLineage.slot.snapshot()?.state === "yielded"
        ) {
          void args.submissionLineage.slot.ensureSlot("remote-resume");
        }
      }
      if (
        !settled &&
        observations.every(
          (observation) =>
            observation.kind !== "pending" &&
            (dispatchSettled || observation.kind !== "local-ready"),
        )
      ) {
        settle();
      }
    };

    removeSkillRunnerSubscription = subscribeSkillRunnerRunStore(check);
    removeAcpSubscription = subscribeAcpSkillRunWorkspaceChanges(() => check());
    removeSequenceSubscription = subscribeSequenceRunStateStore(
      (sequenceRunId) => {
        if (
          args.jobIds.some(
            (jobId) => sequenceRunId === `${args.runId}-${jobId}`,
          )
        ) {
          check();
        }
      },
    );
    // Built-in Pi Skill Runs seal in the owner; the Workflow owns apply, so a
    // seal must re-drive terminal resolution instead of orphaning the run.
    if (
      typeof __PI_RUNTIME_ENABLED__ === "undefined" ||
      __PI_RUNTIME_ENABLED__
    ) {
      void import("../../modules/piSkillRun")
        .then((module) => {
          if (settled) {
            return;
          }
          const subscribe = (
            module as {
              subscribePiSkillRunChanges?: (
                listener: (change: unknown) => void,
              ) => () => void;
            }
          ).subscribePiSkillRunChanges;
          if (typeof subscribe === "function") {
            removeBuiltinPiSubscription = subscribe(() => check());
          }
        })
        .catch(() => undefined);
    }
    const dispatched = () => {
      dispatchSettled = true;
      check();
    };
    void args.idlePromise.then(dispatched, dispatched);
    check();
  });
}

export function runWorkflowExecutionSeam(
  args: {
    prepared: BuiltPreparedWorkflowUnit;
    submissionLineage?: WorkflowSubmissionQueueExecutionContext;
  },
  deps: Partial<
    Omit<
      RunSeamDeps,
      "openAssistantWorkspaceSidebar" | "focusSkillRunnerWorkspace"
    >
  > &
    Pick<
      RunSeamDeps,
      "openAssistantWorkspaceSidebar" | "focusSkillRunnerWorkspace"
    >,
): WorkflowRunState {
  const resolved = {
    ...defaultRunSeamDeps,
    ...deps,
  };
  const runId = `run-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  const workflowLabel = localizeWorkflowLabel(args.prepared.workflow);
  const taskCredentialOwnerIds = new Set<string>();
  registerSkillRunnerSkillDisplaySnapshot(args.prepared.skillDisplayById);
  const dispatchConcurrency = resolveWorkflowDispatchConcurrency({
    providerId: args.prepared.executionContext.providerId,
    requestCount: args.prepared.requests.length,
  });
  let workflowTraceClaim:
    | ReturnType<typeof claimAcpRuntimeSemanticTraceRoot>
    | undefined;
  if (
    __acp_runtime_semantic_trace_recorder_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    args.prepared.executionContext.backend.type === ACP_BACKEND_TYPE &&
    (args.prepared.executionContext.requestKind ===
      ACP_SKILL_RUN_REQUEST_KIND ||
      args.prepared.executionContext.requestKind ===
        SKILLRUNNER_SEQUENCE_REQUEST_KIND) &&
    args.prepared.requests.length > 0
  ) {
    const attempt = beginAcpRuntimeSemanticTraceClaimAttempt(
      "acp-workflow-execution",
    );
    if (attempt) {
      workflowTraceClaim = claimAcpRuntimeSemanticTraceRoot({
        attempt,
        binding: {
          sourceKind: "acp-workflow-execution",
          workflowId: args.prepared.workflow.manifest.id,
          workflowRunId: runId,
        },
        owner: {
          rootId: runId,
          workflowId: args.prepared.workflow.manifest.id,
          workflowRunId: runId,
        },
        payload: { workflowLabel },
      });
    }
  }
  const dispatchWithAcquisition: typeof executeWithProvider = async (
    dispatch,
  ) => {
    const declaration =
      args.prepared.workflow.manifest.execution?.zoteroHostAccess;
    if (
      dispatch.backend.type === BUILTIN_PI_BACKEND_TYPE &&
      declaration?.acquisition &&
      declaration.required !== false
    ) {
      dispatch = { ...dispatch, workflowAcquisition: true };
    }
    if (
      (dispatch.backend.type === ACP_BACKEND_TYPE ||
        dispatch.backend.type === BUILTIN_PI_BACKEND_TYPE) &&
      [ACP_SKILL_RUN_REQUEST_KIND, "skillrunner.job.v1"].includes(
        dispatch.requestKind,
      )
    ) {
      const context = dispatch.orchestrationContext;
      const index = args.prepared.requests.indexOf(dispatch.request);
      return resolved.executeWithProvider({
        ...dispatch,
        workflowHostAccessRequired: declaration?.required === true,
        orchestrationContext: {
          ...context,
          prepareWorkflowExecution: async (requestId) => {
            const {
              prepareManagedAcpWorkflowExecution,
              prepareManagedPiWorkflowExecution,
            } =
              await import("../hostBridge/workflow/hostBridgeWorkflowControl");
            const prepare =
              dispatch.backend.type === BUILTIN_PI_BACKEND_TYPE
                ? prepareManagedPiWorkflowExecution
                : prepareManagedAcpWorkflowExecution;
            return prepare({
              requestId,
              workflow: args.prepared.workflow,
              request: dispatch.request,
              selectionContext: args.prepared.unit.selectionContext,
              stepId: context?.sequenceStepId,
              aggregateChild: !!args.prepared.preflight?.aggregates.some(
                (aggregate) => aggregate.requestIndexes.includes(index),
              ),
            });
          },
        },
      });
    }
    if (dispatch.backend.type !== "skillrunner") {
      return resolved.executeWithProvider(dispatch);
    }
    const context = dispatch.orchestrationContext || {};
    const sequenceStepId = context.sequenceStepId;
    const sequenceDispatch = !!sequenceStepId;
    const ownerId = skillRunnerWorkflowRunKey(context);
    const original = isRecord(dispatch.request) ? dispatch.request : {};
    if (original.kind === "skillrunner.job.v1" && ownerId) {
      const index = args.prepared.requests.indexOf(dispatch.request);
      dispatch = {
        ...dispatch,
        orchestrationContext: {
          ...context,
          prepareWorkflowExecution: async (runKey) => {
            if (runKey !== ownerId)
              throw new Error("SkillRunner workflow owner mismatch");
            const { prepareManagedSkillRunnerWorkflowExecution } =
              await import("../hostBridge/workflow/hostBridgeWorkflowControl");
            return prepareManagedSkillRunnerWorkflowExecution({
              workflow: args.prepared.workflow,
              request: original,
              runKey,
              stepId: sequenceStepId,
              selectionContext: args.prepared.unit.selectionContext,
              aggregateChild: !!args.prepared.preflight?.aggregates.some((a) =>
                a.requestIndexes.includes(index),
              ),
            });
          },
        },
      };
    }
    const options = isRecord(original.runtime_options)
      ? original.runtime_options
      : {};
    const env = isRecord(options.env) ? { ...options.env } : {};
    const initialScope = taskScopeFromRequest(original);
    const endpoint = normalizeText(env.ZOTERO_BRIDGE_ENDPOINT);
    const initialToken = normalizeText(env.ZOTERO_BRIDGE_TOKEN);
    const manifestAuthorizesHostAccess =
      args.prepared.workflow.manifest.execution?.zoteroHostAccess?.required ===
      true;
    if (
      !manifestAuthorizesHostAccess ||
      !ownerId ||
      !initialScope ||
      !endpoint ||
      !initialToken ||
      !(await isHostBridgeTaskCredentialBound(
        initialToken,
        initialScope,
        getHostBridgeToken(),
      ))
    ) {
      return resolved.executeWithProvider(dispatch);
    }
    const acquisition =
      args.prepared.workflow.manifest.execution?.zoteroHostAccess
        ?.acquisition === true;
    const grantId = acquisition
      ? issueAcquisitionGrantForTask("skillrunner-run", ownerId)
      : undefined;
    const finalScope = {
      kind: "skillrunner-run",
      frontendScopeId: ownerId,
      ...(grantId ? { acquisitionGrantId: grantId } : {}),
    };
    try {
      const taskToken = await issueHostBridgeTaskCredential(
        finalScope,
        endpoint,
        getHostBridgeToken(),
      );
      if (!sequenceDispatch) await revokeHostBridgeTaskCredential(initialToken);
      env.ZOTERO_BRIDGE_TOKEN = taskToken;
      taskCredentialOwnerIds.add(ownerId);
    } catch (error) {
      if (grantId) revokeAcquisitionGrant(grantId);
      revokeHostBridgeTaskCredentialsForOwner("skillrunner-run", ownerId);
      throw error;
    }
    const request = {
      ...original,
      runtime_options: {
        ...options,
        env: {
          ...env,
          ZOTERO_BRIDGE_SCOPE: JSON.stringify(finalScope),
        },
      },
    };
    try {
      return await resolved.executeWithProvider({ ...dispatch, request });
    } catch (error) {
      // A disconnected foreground call can leave an accepted backend task running.
      if (ownerId && !getSkillRunnerRunRecord(ownerId)?.requestId) {
        if (grantId) revokeAcquisitionGrant(grantId);
        revokeHostBridgeTaskCredentialsForOwner("skillrunner-run", ownerId);
      }
      throw error;
    }
  };
  const executeJob: ConstructorParameters<
    typeof JobQueueManager
  >[0]["executeJob"] = async (job, runtime) => {
    const execute = async (): Promise<ProviderExecutionResult> => {
      let traceContext: Awaited<
        ReturnType<typeof claimAcpRuntimeSemanticTraceRoot>
      >;
      if (
        __acp_runtime_semantic_trace_recorder_enabled__ &&
        (typeof __debug_mode__ === "undefined"
          ? isDebugModeEnabled()
          : __debug_mode__) &&
        workflowTraceClaim
      ) {
        traceContext = await workflowTraceClaim;
      }
      if (
        args.prepared.executionContext.requestKind ===
        SKILLRUNNER_SEQUENCE_REQUEST_KIND
      ) {
        const backendType = normalizeText(
          args.prepared.executionContext.backend.type,
        );
        const applySequenceStepResult = createSequenceStepApply(
          args.prepared.executionContext.backend,
          runId,
          args.prepared.runtime,
          resolved,
        );
        const sequenceTraceContext: Pick<
          ProviderOrchestrationContext,
          "parentWorkflowRunId" | "semanticTraceContext"
        > = {};
        if (
          __acp_runtime_semantic_trace_recorder_enabled__ &&
          (typeof __debug_mode__ === "undefined"
            ? isDebugModeEnabled()
            : __debug_mode__) &&
          traceContext
        ) {
          sequenceTraceContext.parentWorkflowRunId = runId;
          sequenceTraceContext.semanticTraceContext = traceContext;
        }
        const pi =
          backendType === BUILTIN_PI_BACKEND_TYPE &&
          (typeof __PI_RUNTIME_ENABLED__ === "undefined" ||
            __PI_RUNTIME_ENABLED__)
            ? (
                resolved.getPiSkillRunCoordinator ??
                (await import("../piSkillRun")).getPiSkillRunCoordinator
              )()
            : undefined;
        return executeSkillRunnerSequence({
          request: job.request as SkillRunnerSequenceRequestV1,
          backend: args.prepared.executionContext.backend,
          providerOptions: args.prepared.executionContext.providerOptions,
          skillDisplayById: args.prepared.skillDisplayById,
          workflowId: args.prepared.workflow.manifest.id,
          workflowLabel,
          workflowRunId: `${runId}-${job.id}`,
          jobId: job.id,
          submissionId: args.submissionLineage?.submissionId,
          submissionUnitId: args.submissionLineage?.submissionUnitId,
          executeWithProvider: pi
            ? (dispatch) =>
                dispatchWithAcquisition({
                  ...dispatch,
                  providerOptions: {
                    ...dispatch.providerOptions,
                    originWindow: args.prepared.executionContext.sourceWindow,
                  },
                  orchestrationContext: {
                    ...dispatch.orchestrationContext,
                    executionBudgetMs:
                      args.prepared.workflow.manifest.execution?.timeout_ms,
                  },
                })
            : dispatchWithAcquisition,
          applySequenceStepResult,
          appendRuntimeLog: resolved.appendRuntimeLog,
          lifecycle: pi
            ? piSequenceStepLifecycle(
                pi,
                args.submissionLineage
                  ? () => args.submissionLineage!.slot.ensureSlot("host-apply")
                  : undefined,
              )
            : backendType === ACP_BACKEND_TYPE
              ? acpSequenceStepLifecycle
              : undefined,
          ...sequenceTraceContext,
          onProgress: (event) => {
            runtime.reportProgress(event);
          },
        });
      }
      const orchestrationContext: ProviderOrchestrationContext = {
        workflowId: args.prepared.workflow.manifest.id,
        workflowLabel,
        workflowRunId: runId,
        jobId: job.id,
        submissionId: args.submissionLineage?.submissionId,
        submissionUnitId: args.submissionLineage?.submissionUnitId,
      };
      if (
        __acp_runtime_semantic_trace_recorder_enabled__ &&
        (typeof __debug_mode__ === "undefined"
          ? isDebugModeEnabled()
          : __debug_mode__) &&
        traceContext
      ) {
        orchestrationContext.parentWorkflowRunId = runId;
        orchestrationContext.semanticTraceContext = traceContext;
      }
      return dispatchWithAcquisition({
        requestKind: args.prepared.executionContext.requestKind,
        request: job.request,
        backend: args.prepared.executionContext.backend,
        providerOptions: {
          ...(args.prepared.executionContext.providerOptions || {}),
          ...(args.prepared.executionContext.sourceWindow &&
          args.prepared.executionContext.backend.type ===
            BUILTIN_PI_BACKEND_TYPE
            ? { originWindow: args.prepared.executionContext.sourceWindow }
            : {}),
        },
        orchestrationContext: {
          ...orchestrationContext,
          ...(args.prepared.workflow.manifest.execution?.timeout_ms ===
          undefined
            ? {}
            : {
                executionBudgetMs:
                  args.prepared.workflow.manifest.execution.timeout_ms,
              }),
        },
        onProgress: (event) => {
          runtime.reportProgress(event);
        },
      });
    };
    let outcome: JobExecutionOutcome;
    try {
      const result = await execute();
      outcome = {
        state:
          result.status === "deferred"
            ? result.detachReason === "workspace_dependency"
              ? "running"
              : result.backendStatus
            : result.status,
        result,
        error:
          result.status === "failed" || result.status === "canceled"
            ? result.error || `provider execution ${result.status}`
            : undefined,
      };
    } catch (error) {
      outcome = { state: "failed", error };
    }
    return isSingleSkillRunner
      ? resolveSkillRunnerDispatchOutcome(queue.getJob(job.id) || job, outcome)
      : outcome;
  };
  const isSingleSkillRunner =
    args.prepared.executionContext.requestKind === "skillrunner.job.v1" &&
    args.prepared.executionContext.backend.type === DEFAULT_BACKEND_TYPE;
  const queue = resolved.createQueue({
    concurrency: dispatchConcurrency,
    executeJob,
    onJobSettled: (job, outcome) => {
      if (isSingleSkillRunner) {
        settleSkillRunnerDispatchOutcome(job, outcome);
        maybeObserveSkillRunnerAutoReplyJob({
          backend: args.prepared.executionContext.backend,
          job,
          source: "workflowExecution.runSeam.job-waiting",
        });
      }
    },
    onJobProgress: (job, event) => {
      const isRequestCreating = event.type === "request-creating";
      const isRequestCreated = event.type === "request-created";
      const isRequestUploading = event.type === "request-uploading";
      const isRequestReady = event.type === "request-ready";
      const executionContext = args.prepared.executionContext;
      const backendType = String(executionContext.backend.type || "").trim();
      const isSkillRunnerSequence =
        executionContext.requestKind === SKILLRUNNER_SEQUENCE_REQUEST_KIND &&
        backendType === "skillrunner";
      if (isSkillRunnerSequence && normalizeText(event.sequenceStepId)) {
        const runRecord = recordSequenceStepSkillRunnerProgress({
          event,
          workflowId: args.prepared.workflow.manifest.id,
          backendId: executionContext.backend.id,
          providerOptions: executionContext.providerOptions,
          submissionId: args.submissionLineage?.submissionId,
          submissionUnitId: args.submissionLineage?.submissionUnitId,
        });
        if (runRecord?.requestId && runRecord.status === "waiting_user") {
          maybeObserveSkillRunnerAutoReplyRun({
            backend: executionContext.backend,
            requestId: runRecord.requestId,
            record: runRecord,
            source: "workflowExecution.runSeam.sequence-waiting",
          });
        }
        if (runRecord && isRequestCreated) {
          const projection = getSkillRunnerRunProjection(runRecord.runKey);
          if (projection) {
            requestSkillRunnerSubmitFocus({
              resolved,
              skillrunnerMode: resolveSkillRunnerExecutionModeFromRequest(
                isRecord((event as Record<string, unknown>).sequenceStepRequest)
                  ? (event as Record<string, unknown>).sequenceStepRequest
                  : {},
                "auto",
              ),
              taskRecord: projection,
            });
          }
        }
        return;
      }
      if (
        isRequestCreating ||
        isRequestCreated ||
        isRequestUploading ||
        isRequestReady
      ) {
        const lifecycle = mapSkillRunnerProgressLifecycle(event);
        const submitPhase = mapSkillRunnerSubmitPhase(event);
        if (lifecycle) {
          job.meta.skillRunnerLifecycleState = lifecycle;
        }
        if (submitPhase) {
          job.meta.skillRunnerSubmitPhase = submitPhase;
          job.meta.skillRunnerSubmitStartedAt =
            job.meta.skillRunnerSubmitStartedAt || job.createdAt;
        }
        const requestId = String(event.requestId || "").trim();
        if (requestId) {
          job.meta.requestId = requestId;
        }
        if (isRequestReady) {
          job.meta.skillRunnerRequestReady = true;
        }
        const requestIndex =
          typeof job.meta.index === "number" && Number.isFinite(job.meta.index)
            ? Math.floor(job.meta.index)
            : -1;
        const request =
          requestIndex >= 0 && requestIndex < args.prepared.requests.length
            ? args.prepared.requests[requestIndex]
            : undefined;
        const requestForMode = isRecord(event.sequenceStepRequest)
          ? event.sequenceStepRequest
          : request;
        if (
          executionContext.requestKind === "skillrunner.job.v1" &&
          backendType === "skillrunner"
        ) {
          const runRecord = recordSingleSkillRunnerProgress({
            job,
            event,
            workflowRunId: runId,
          });
          if (isRequestCreating) {
            const projection = runRecord
              ? getSkillRunnerRunProjection(runRecord.runKey)
              : null;
            requestSkillRunnerSubmitFocus({
              resolved,
              skillrunnerMode: resolveSkillRunnerExecutionModeFromRequest(
                requestForMode,
                "auto",
              ),
              taskRecord: projection || undefined,
            });
          }
        }
        const isAcpSkillRun =
          executionContext.requestKind === ACP_SKILL_RUN_REQUEST_KIND ||
          executionContext.requestKind === SKILLRUNNER_SEQUENCE_REQUEST_KIND;
        if (isAcpSkillRun && backendType === "acp" && requestId) {
          const sequenceStepId = normalizeText(event.sequenceStepId);
          const sequenceWorkflowRunId = normalizeText(
            (event as Record<string, unknown>).workflowRunId,
          );
          const sequenceJobId = normalizeText(
            (event as Record<string, unknown>).sequenceJobId,
          );
          const sequenceStepTaskName = normalizeText(
            (event as Record<string, unknown>).sequenceStepTaskName,
          );
          const sequenceFinalStepId = normalizeText(
            (event as Record<string, unknown>).sequenceFinalStepId,
          );
          const isSequenceStep =
            executionContext.requestKind ===
              SKILLRUNNER_SEQUENCE_REQUEST_KIND && !!sequenceStepId;
          requestAcpSkillRunForeground({
            requestId,
            backend: executionContext.backend,
            workflowId: args.prepared.workflow.manifest.id,
            workflowLabel: localizeWorkflowLabel(args.prepared.workflow),
            jobId:
              isSequenceStep && sequenceJobId
                ? `${sequenceJobId}:${sequenceStepId}`
                : job.id,
            runId:
              (isSequenceStep ? sequenceWorkflowRunId : "") ||
              String(job.meta.runId || "").trim() ||
              undefined,
            sequenceStepId: sequenceStepId || undefined,
            sequenceStepIndex: normalizeSequenceStepIndex(
              event.sequenceStepIndex,
            ),
            sequenceFinalStepId: sequenceFinalStepId || undefined,
            taskName:
              (isSequenceStep ? sequenceStepTaskName : "") ||
              resolveTaskNameFromRequest(requestForMode, requestIndex),
            skillId:
              requestForMode && typeof requestForMode === "object"
                ? String(
                    (requestForMode as { skill_id?: unknown }).skill_id || "",
                  ).trim() || undefined
                : undefined,
            request: requestForMode,
            deps: {
              selectAcpSkillRun: resolved.selectAcpSkillRun,
              openAssistantWorkspaceSidebar:
                resolved.openAssistantWorkspaceSidebar,
            },
          });
        }
      }
    },
    onJobUpdated: (job) => {
      if (
        isSingleSkillRunner ||
        args.prepared.executionContext.requestKind ===
          SKILLRUNNER_SEQUENCE_REQUEST_KIND
      ) {
        return;
      }
      resolved.recordWorkflowTaskUpdate(job);
      resolved.recordTaskDashboardHistoryFromJob(job);
    },
  });

  const jobIds = args.prepared.requests.map((request, index) => {
    const taskName = resolveTaskNameFromRequest(request, index);
    const inputUnitIdentity = resolveInputUnitIdentityFromRequest(request);
    const inputUnitLabel = resolveTaskNameFromRequest(request, index);
    const inputMemberIdentities =
      args.prepared.unit?.memberIdentities?.length > 0
        ? [...args.prepared.unit.memberIdentities]
        : inputUnitIdentity
          ? [inputUnitIdentity]
          : [];
    const inputMemberCount =
      args.prepared.unit?.memberCount || inputMemberIdentities.length;
    const skillId = resolveSkillIdFromRequest(request);
    const skillDisplay = resolveSkillRunnerSkillDisplay({
      skillDisplayById: args.prepared.skillDisplayById,
      skillId,
    });
    const engine = String(
      args.prepared.executionContext.providerOptions?.engine || "",
    ).trim();
    const enqueueArgs = {
      workflowId: args.prepared.workflow.manifest.id,
      request,
      meta: {
        index,
        runId,
        workflowLabel,
        taskName,
        inputUnitIdentity,
        inputUnitLabel,
        inputMemberIdentities,
        inputMemberCount,
        providerId: args.prepared.executionContext.providerId,
        providerOptions: args.prepared.executionContext.providerOptions,
        executionMode: resolveSkillRunnerExecutionModeFromRequest(
          request,
          "auto",
        ),
        requestKind: args.prepared.executionContext.requestKind,
        backendId: args.prepared.executionContext.backend.id,
        backendType: args.prepared.executionContext.backend.type,
        backendBaseUrl: args.prepared.executionContext.backend.baseUrl,
        skillId: skillId || undefined,
        skillName: skillDisplay.skillName || undefined,
        skillLabel: skillDisplay.skillLabel || undefined,
        engine: engine || undefined,
        submissionId: args.submissionLineage?.submissionId,
        submissionUnitId: args.submissionLineage?.submissionUnitId,
      },
    };
    const jobId = queue.enqueue(enqueueArgs);
    resolved.appendRuntimeLog({
      level: "info",
      scope: "job",
      workflowId: args.prepared.workflow.manifest.id,
      jobId,
      stage: "job-enqueued",
      message: "job enqueued",
      details: {
        runId,
        index,
        taskName,
      },
    });
    if (isSingleSkillRunner) {
      initializeSingleSkillRunnerRun({ ...enqueueArgs, id: jobId });
    }
    return jobId;
  });

  const queueIdlePromise = queue.waitForIdle();
  let idlePromise = queueIdlePromise;
  if (
    __acp_runtime_semantic_trace_recorder_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    workflowTraceClaim
  ) {
    idlePromise = queueIdlePromise.then(async () => {
      const traceContext = await workflowTraceClaim;
      if (!traceContext) return;
      const states = jobIds
        .map((jobId) => queue.getJob(jobId)?.state)
        .filter(Boolean);
      const outcome = states.includes("canceled")
        ? "canceled"
        : states.includes("failed")
          ? "failed"
          : "succeeded";
      await settleAcpRuntimeSemanticTraceOpenRequests({
        context: traceContext,
        payload: { outcome, forced: true, boundary: "workflow-idle" },
      });
      await finishAcpRuntimeSemanticTraceRoot({
        context: traceContext,
        payload: { outcome },
        waitForActivities: true,
      });
    });
  }
  const terminalPromise = observeWorkflowRunTerminal({
    queue,
    jobIds,
    runId,
    idlePromise,
    submissionLineage: args.submissionLineage,
    resolveTerminal: resolved.resolveWorkflowJobTerminalResolution,
  }).then(async () => {
    if (
      args.prepared.executionContext.providerId === "skillrunner" &&
      args.prepared.workflow.manifest.execution?.zoteroHostAccess?.required ===
        true
    ) {
      for (const request of args.prepared.requests) {
        const scope = taskScopeFromRequest(request);
        if (!scope || !isRecord(request)) continue;
        const options = isRecord(request.runtime_options)
          ? request.runtime_options
          : {};
        const env = isRecord(options.env) ? options.env : {};
        const token = normalizeText(env.ZOTERO_BRIDGE_TOKEN);
        if (
          token &&
          (await isHostBridgeTaskCredentialBound(
            token,
            scope,
            getHostBridgeToken(),
          ))
        ) {
          await revokeHostBridgeTaskCredential(token);
        }
      }
    }
    for (const ownerId of taskCredentialOwnerIds) {
      revokeHostBridgeTaskCredentialsForOwner("skillrunner-run", ownerId);
    }
  });

  return {
    workflow: args.prepared.workflow,
    unit: args.prepared.unit,
    requests: args.prepared.requests,
    preflight: args.prepared.preflight,
    queue,
    jobIds,
    runId,
    totalJobs:
      jobIds.length +
      (args.prepared.preflight?.shortCircuitApplies.length || 0),
    idlePromise,
    terminalPromise,
    runtime: args.prepared.runtime,
    executionOptions: args.prepared.executionOptions,
  };
}
