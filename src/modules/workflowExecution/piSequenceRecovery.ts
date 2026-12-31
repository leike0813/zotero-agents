import { builtinPiBackendInstance } from "../../backends/registry";
import { executeWithProvider } from "../../providers/registry";
import type { ProviderExecutionResult } from "../../providers/contracts";
import type { ProviderOrchestrationContext } from "../../providers/types";
import { registerAcpWorkflowWorkspaceForReuse } from "../acp/skillRun/acpSkillRunnerWorkspace";
import type { getPiSkillRunCoordinator } from "../piSkillRun";
import { appendRuntimeLog } from "../runtimeLogManager";
import { getLoadedWorkflowEntries } from "../workflow/catalog/workflowRuntime";
import { piSequenceStepLifecycle } from "./piSequenceStepLifecycle";
import { resolveTargetParentRefFromRequest } from "./requestMeta";
import { createSequenceStepApply } from "./runSeam";
import {
  acceptCompletedSequenceStep,
  sequenceTerminalStepOwnsApply,
} from "./sequenceRuntime";
import {
  applySequenceRunEvent,
  getSequenceRunState,
} from "./sequenceStateStore";
import { executeSequenceStepApply } from "./sequenceStepApply";

export async function recoverPiSequence(
  coordinator: ReturnType<typeof getPiSkillRunCoordinator>,
  context: ProviderOrchestrationContext,
  outcome: ProviderExecutionResult,
  resume: () => Promise<boolean>,
) {
  const sequenceRunId = context.workflowRunId || "";
  const state = getSequenceRunState(sequenceRunId);
  const stepIndex = context.sequenceStepIndex;
  const backend = builtinPiBackendInstance();
  if (
    !state ||
    state.backendId !== backend.id ||
    state.workflowId !== context.workflowId ||
    stepIndex === undefined ||
    state.currentStepIndex !== stepIndex ||
    state.steps[stepIndex]?.requestId !== outcome.requestId ||
    state.steps[stepIndex].stepId !== context.sequenceStepId ||
    state.steps[stepIndex].skillId !== context.skillId ||
    !(await resume())
  )
    throw new Error("pi_sequence_recovery_unavailable");
  const lifecycle = piSequenceStepLifecycle(coordinator, resume);
  if (outcome.status === "failed" || outcome.status === "canceled") {
    applySequenceRunEvent({
      type: "sequence.step.terminal",
      sequenceRunId,
      stepIndex,
      requestId: outcome.requestId,
      status: outcome.status,
      error: outcome.error,
    });
    await lifecycle.settleUnsuccessfulStep!(outcome.requestId);
    return;
  }
  const workflow = getLoadedWorkflowEntries().find(
    (entry) => entry.manifest.id === state.workflowId,
  );
  if (!workflow || outcome.status !== "succeeded" || !outcome.workspaceDir) {
    throw new Error("pi_sequence_inputs_unavailable");
  }
  await registerAcpWorkflowWorkspaceForReuse({
    workflowRunId: "builtin-pi:" + sequenceRunId,
    workspaceDir: outcome.workspaceDir,
  });
  const access = workflow.manifest.execution?.zoteroHostAccess;
  const result = await acceptCompletedSequenceStep({
    sequenceRunId,
    stepIndex,
    stepResult: outcome,
    backend,
    lifecycle,
    submissionId: context.submissionId,
    submissionUnitId: context.submissionUnitId,
    appendRuntimeLog,
    executeWithProvider: (dispatch) =>
      executeWithProvider({
        ...dispatch,
        orchestrationContext: {
          ...dispatch.orchestrationContext,
          executionBudgetMs: context.executionBudgetMs,
        },
        ...(access?.acquisition && access.required !== false
          ? { workflowAcquisition: true }
          : {}),
      }),
    applySequenceStepResult: createSequenceStepApply(backend, sequenceRunId),
  });
  if (
    result.status !== "succeeded" ||
    sequenceTerminalStepOwnsApply({ request: state.request, result })
  )
    return;
  const parent = resolveTargetParentRefFromRequest(state.request) || null;
  await lifecycle.claimStepApply!(result.requestId);
  try {
    await executeSequenceStepApply({
      workflow,
      parent,
      request: state.request,
      runResult: {
        ...result,
        backendId: backend.id,
        backendType: backend.type,
        runId: sequenceRunId,
      },
    });
  } catch (error) {
    await coordinator.recordApplyReceipt(result.requestId, {
      status: "failed",
      code: "workflow_apply_failed",
    });
    await coordinator.acknowledgeTerminal(result.requestId, result.requestId);
    throw error;
  }
  await coordinator.recordApplyReceipt(result.requestId, {
    status: "succeeded",
  });
  await coordinator.acknowledgeTerminal(result.requestId, result.requestId);
}
