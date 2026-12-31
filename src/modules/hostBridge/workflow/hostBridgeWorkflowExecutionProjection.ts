import type { HostBridgePermissionScope } from "../permissions/hostBridgePermissionManager";

const operations = {
  acquire: "Read the assigned step, its versioned inputs and result contract.",
  submit_result:
    "Submit business JSON or an uploaded managed file and obtain its durable receipt.",
  get_submission:
    "Read the existing submission receipt for this execution attempt.",
  report_failure:
    "Report an execution failure and read the authoritative receipt.",
} as const;
type Operation = keyof typeof operations;
export const workflowExecutionRoutePrefix = "/bridge/v2/workflow-executions/";
export const workflowExecutionToolDefinitions = Object.entries(operations).map(
  ([action, description]) => ({
    name: "workflow_execution_" + action,
    description,
    inputSchema: {
      type: "object" as const,
      properties: {
        executionRef: { type: "string", minLength: 1 },
        ...(action === "submit_result" ? { result: {} } : {}),
        ...(action === "report_failure"
          ? {
              reason: { type: "string", minLength: 1 },
              details: { type: "object" },
            }
          : {}),
      },
      required: [
        "executionRef",
        ...(action === "submit_result"
          ? ["result"]
          : action === "report_failure"
            ? ["reason"]
            : []),
      ],
      additionalProperties: false,
    },
  }),
);

export async function executeWorkflowExecutionTool(
  name: string,
  input: unknown,
  context: {
    getExecutionOwner: () => Promise<string>;
    scope?: HostBridgePermissionScope | null;
  },
) {
  const tool = workflowExecutionToolDefinitions.find(
    (item) => item.name === name,
  );
  if (!tool)
    throw Object.assign(new Error("Unknown workflow execution operation"), {
      code: "capability_not_found",
    });
  const args = input as Record<string, unknown> | null;
  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    Object.keys(args).some(
      (key) => !Object.hasOwn(tool.inputSchema.properties, key),
    ) ||
    tool.inputSchema.required.some((key) => !Object.hasOwn(args, key)) ||
    typeof args.executionRef !== "string" ||
    !args.executionRef.trim() ||
    ("reason" in args &&
      (typeof args.reason !== "string" || !args.reason.trim())) ||
    ("details" in args &&
      (!args.details ||
        typeof args.details !== "object" ||
        Array.isArray(args.details)))
  ) {
    throw Object.assign(new Error("Invalid workflow execution arguments"), {
      code: "invalid_request",
    });
  }
  const action = name.slice("workflow_execution_".length) as Operation;
  // Workflow control reaches the MCP server through ACP during initialization.
  const { openAssignedWorkflowExecution } =
    await import("./hostBridgeWorkflowControl");
  const execution = openAssignedWorkflowExecution(args.executionRef, context);
  switch (action) {
    case "acquire": {
      const { context: assignment, receipt } = await execution.acquire();
      return { ...assignment, receipt: receipt ?? null };
    }
    case "get_submission":
      return { receipt: (await execution.getSubmission()) ?? null };
    case "submit_result":
      return { receipt: await execution.submitResult(args.result) };
    case "report_failure":
      return {
        receipt: await execution.reportFailure(
          args.reason as string,
          args.details as Record<string, unknown> | undefined,
        ),
      };
  }
}
