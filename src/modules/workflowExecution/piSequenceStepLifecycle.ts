import type { getPiSkillRunCoordinator } from "../piSkillRun";
import type { SequenceStepLifecycleAdapter } from "./sequenceRuntime";

export function piSequenceStepLifecycle(
  coordinator: ReturnType<typeof getPiSkillRunCoordinator>,
  resume?: () => Promise<boolean>,
): SequenceStepLifecycleAdapter {
  async function claim(requestId: string) {
    const result = await coordinator.claimApply(requestId);
    if (result.status === "recovery_required") {
      throw new Error("pi_sequence_apply_unconfirmed");
    }
    return result;
  }
  return {
    async waitForOutcome(requestId) {
      const result = await coordinator.waitForSequenceOutcome(requestId);
      if (result && resume && !(await resume()))
        throw new Error("pi_sequence_slot_unavailable");
      return result;
    },
    async claimStepApply(requestId) {
      if ((await claim(requestId)).status !== "claimed") {
        throw new Error("pi_sequence_apply_already_settled");
      }
    },
    async settleUnsuccessfulStep(requestId) {
      await claim(requestId);
      await coordinator.acknowledgeTerminal(requestId, requestId);
    },
    async settleStep({ state, step, requestId, applyResultStatus }) {
      // The outer Workflow owns the actual terminal step unless it applied itself.
      if (state.terminalStepId === step.id && !step.apply_result) return;
      if (!step.apply_result) await claim(requestId);
      await coordinator.recordApplyReceipt(requestId, {
        status: applyResultStatus || "skipped",
        ...(applyResultStatus === "failed"
          ? { code: "workflow_apply_failed" }
          : {}),
      });
      await coordinator.acknowledgeTerminal(requestId, requestId);
    },
  };
}
