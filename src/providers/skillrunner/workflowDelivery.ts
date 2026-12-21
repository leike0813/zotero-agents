import type {
  ProviderExecutionResult,
  SkillRunnerJobRequestV1,
} from "../contracts";
import type { BackendInstance } from "../../backends/types";
import type { ProviderOrchestrationContext } from "../types";
import type { SkillRunnerWorkflowDelivery } from "./client";
import {
  bindSkillRunnerWorkflowExecution,
  skillRunnerWorkflowRunKey,
  getSkillRunnerRunRecord,
} from "../../modules/skillRunner/run/skillRunnerRunStore";
import {
  isHostBridgeTaskCredentialBound,
  revokeHostBridgeTaskCredentialsForOwner,
} from "../../modules/hostBridge/server/hostBridgeAuth";
import { SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL } from "../../modules/skillRunner/connection/skillRunnerHandshakeProtocol";

export async function prepareSkillRunnerWorkflowDelivery(
  request: SkillRunnerJobRequestV1,
  backend: BackendInstance,
  context: ProviderOrchestrationContext,
) {
  const runKey = skillRunnerWorkflowRunKey(context);
  const record = getSkillRunnerRunRecord(runKey);
  if (
    !record ||
    !context.prepareWorkflowExecution ||
    record.backendId !== backend.id ||
    record.requestId ||
    record.workflowExecutionRef
  )
    throw new Error("SkillRunner workflow assignment requires a new local run");
  const { ensureHostBridgeServer } =
    await import("../../modules/hostBridge/server/hostBridgeServer");
  const { ensureZoteroMcpServer } =
    await import("../../modules/hostBridge/mcp/zoteroMcpServer");
  const { buildSkillRunnerHostBridgeRuntimeEnv } =
    await import("../../modules/hostBridge/cli/hostBridgeSkillRunnerEnv");
  const status = await ensureHostBridgeServer();
  await ensureZoteroMcpServer({ hostBridgeStatus: status });
  const originalEnv = request.runtime_options?.env ?? {};
  const scope = { kind: "skillrunner-run", frontendScopeId: runKey };
  let credentialScope = scope;
  let executionOnly = true;
  if (originalEnv.ZOTERO_BRIDGE_TOKEN && originalEnv.ZOTERO_BRIDGE_SCOPE) {
    const candidate = JSON.parse(originalEnv.ZOTERO_BRIDGE_SCOPE);
    if (
      candidate?.kind === scope.kind &&
      candidate.frontendScopeId === runKey &&
      (await isHostBridgeTaskCredentialBound(
        originalEnv.ZOTERO_BRIDGE_TOKEN,
        candidate,
      ))
    ) {
      credentialScope = candidate;
      executionOnly = originalEnv.ZOTERO_BRIDGE_TOKEN.startsWith("zbrw1.");
    }
  }
  const connection = await buildSkillRunnerHostBridgeRuntimeEnv({
    status,
    backendUrl: backend.baseUrl,
    scope: credentialScope,
    executionOnly,
  });
  if (!connection.ok) throw new Error(connection.message);
  let executionRef: string;
  try {
    executionRef = await context.prepareWorkflowExecution(runKey);
    if (!bindSkillRunnerWorkflowExecution(runKey, executionRef))
      throw new Error(
        "SkillRunner workflow assignment changed before dispatch",
      );
  } catch (error) {
    await connection.revokeTaskCredential?.();
    throw error;
  }
  return {
    runKey,
    executionRef,
    request: {
      ...request,
      runtime_options: {
        ...request.runtime_options,
        no_cache: true,
        env: { ...originalEnv, ...connection.env },
        workflow_delivery: {
          protocol: SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
          execution_ref: executionRef,
        },
      },
    },
    revoke: connection.revokeTaskCredential,
  };
}

export async function settleSkillRunnerWorkflowDelivery(
  args: Parameters<SkillRunnerWorkflowDelivery>[0] & {
    executionRef: string;
    runKey: string;
  },
): Promise<ProviderExecutionResult> {
  const record = getSkillRunnerRunRecord(args.runKey);
  if (
    record &&
    (record.workflowExecutionRef !== args.executionRef ||
      (record.requestId && record.requestId !== args.requestId))
  ) {
    throw new Error(
      "SkillRunner workflow delivery does not match the assigned run",
    );
  }
  const { readManagedSkillRunnerWorkflowExecutionResult } =
    await import("../../modules/hostBridge/workflow/hostBridgeWorkflowControl");
  const delivery = await readManagedSkillRunnerWorkflowExecutionResult(
    args.executionRef,
    args.runKey,
  );
  revokeHostBridgeTaskCredentialsForOwner("skillrunner-run", args.runKey);
  const facts = {
    requestId: args.requestId,
    workflowExecutionRef: args.executionRef,
    fetchType: "bundle" as const,
    backendStatus: args.status,
    responseJson: args.responseJson,
  };
  if (delivery.receipt?.status === "succeeded" && delivery.bundleDir) {
    return {
      ...facts,
      status: "succeeded",
      workflowExecutionEffect: delivery.effect,
      resultJson: delivery.resultJson,
      resultJsonPath: delivery.resultJsonPath,
      bundleDir: delivery.bundleDir,
    };
  }
  const receipt = delivery.receipt;
  return {
    ...facts,
    status: receipt?.status === "canceled" ? "canceled" : "failed",
    error:
      receipt?.diagnostic ||
      (receipt?.status === "succeeded"
        ? "workflow_delivery_bundle_unavailable"
        : receipt
          ? "workflow_delivery_" + receipt.status
          : "workflow_delivery_missing"),
  };
}
