import type { runFamilyLifecycle } from "../../scripts/system-e2e/familyLifecycle";
import { emitZoteroTestDebug } from "./diagnosticBridge";

export async function emitPiCase(args: {
  caseId: string;
  result: Awaited<ReturnType<typeof runFamilyLifecycle>>;
  publicOutcome: string;
  kind: string;
  terminalStatus: string;
  operationId?: string;
  durableTurns?: number;
}) {
  await emitZoteroTestDebug({
    kind: "system-e2e-family-result",
    family: {
      familyId: "PI",
      caseId: args.caseId,
      result: args.result.result,
      publicOutcome: args.result.abort ? undefined : args.publicOutcome,
      failureCode: args.result.abortCode,
      typedEvidence: args.result.abort
        ? []
        : [
            {
              kind: args.kind,
              schemaVersion: "system-e2e-pi.v1",
              terminalStatus: args.terminalStatus,
              ...(args.durableTurns !== undefined
                ? { durableTurns: args.durableTurns }
                : {}),
              ...(args.operationId ? { operationId: args.operationId } : {}),
            },
          ],
      lifecycle: args.result.transitions.map((checkpoint) => ({
        checkpoint,
        outcome: "completed",
      })),
      cleanup: args.result.cleanup,
      health: args.result.health,
      artifacts: [],
    },
  });
}
