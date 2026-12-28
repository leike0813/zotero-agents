import { getPiFailurePolicy } from "./piFailureContract";

export function piGatewayFailure(code: string) {
  const policy = getPiFailurePolicy(code, "pi_tool_gateway");
  return {
    origin: "tool_gateway",
    category: policy.category,
    code,
    retryable: policy.retryable,
    effectCertainty: "not_started",
  } as const;
}

export function rejectedPiToolCall<Details = never>(
  call: { callId: string; name: string } | null | undefined,
  code: string,
  details?: Details,
) {
  return {
    callId: call?.callId || "",
    name: call?.name || "",
    status: "failed",
    effectCertainty: "not_started",
    failure: {
      ...piGatewayFailure(code),
      ...(details === undefined ? {} : { details }),
    },
  } as const;
}

export type PiGatewayEffect =
  | "bounded-read"
  | "workspace-mutation"
  | "code-execution"
  | "external-egress"
  | "external-mutation"
  | "local-network"
  | "zotero-mutation"
  | "host-control"
  | "task-acquisition"
  | "forbidden";
