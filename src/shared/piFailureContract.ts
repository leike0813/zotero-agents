/**
 * Canonical Pi failure identity and classification.
 *
 * One observed failure gets one {@link PiFailureCore}. The owning module
 * commits it to its canonical transcript; every higher projection (turn,
 * owner, audit, export) references the same `failureId` instead of
 * re-classifying or re-describing the cause. A core carries no message, stack,
 * exception cause, credential or free-form detail: those stay in the owner
 * that produced them, if anywhere.
 */

export type PiFailureOrigin =
  | "pi_runtime"
  | "pi_provider_execution"
  | "pi_tool_gateway"
  | "pi_owner_persistence"
  | "pi_conversation"
  | "pi_skill_run";

export type PiFailureCategory =
  | "input"
  | "policy"
  | "availability"
  | "resource"
  | "persistence"
  | "execution"
  | "lifecycle"
  | "integrity"
  | "contract";

/** Effect certainty is a property of what already happened, not of the cause. */
export type PiFailureEffectCertainty =
  | "not_started"
  | "not_applicable"
  | "settled"
  | "unknown";

export type PiFailureSeverity = "debug" | "info" | "warn" | "error";

export type PiFailurePolicy = {
  level: PiFailureSeverity;
  category: PiFailureCategory;
  retryable: boolean;
};

export type PiFailureEvidence = {
  stage: string;
  exceptionType?: string;
  httpStatus?: number;
  capability?: string;
  invocationId?: string;
};

export function safePiFailureEvidence(
  value: unknown,
): PiFailureEvidence | undefined {
  if (!value || typeof value !== "object") return;
  const { stage, exceptionType, httpStatus, capability, invocationId } =
    value as PiFailureEvidence;
  if (
    ![
      "preparation",
      "stream_init",
      "provider",
      "http",
      "network",
      "response",
      "tool",
      "title",
      "compaction",
      "writeback",
      "runtime",
    ].includes(stage)
  )
    return;
  return {
    stage,
    ...(exceptionType &&
    [
      "Error",
      "ReferenceError",
      "TypeError",
      "RangeError",
      "SyntaxError",
      "AbortError",
      "NetworkError",
      "TimeoutError",
    ].includes(exceptionType)
      ? { exceptionType }
      : {}),
    ...(typeof httpStatus === "number" &&
    Number.isInteger(httpStatus) &&
    httpStatus >= 100 &&
    httpStatus <= 599
      ? { httpStatus }
      : {}),
    ...(capability === "performance.now" ? { capability } : {}),
    ...(typeof invocationId === "string" &&
    /^[a-zA-Z0-9_.:@+-]{1,256}$/.test(invocationId)
      ? { invocationId }
      : {}),
  };
}

export type PiFailureCore = {
  evidence?: PiFailureEvidence;
  failureId: string;
  origin: PiFailureOrigin;
  code: string;
  category: PiFailureCategory;
  retryable: boolean;
  severity: PiFailureSeverity;
  effectCertainty: PiFailureEffectCertainty;
  createdAt: string;
};

/** Canonical owner-transcript fact kinds for failure observations. */
export const PI_FAILURE_KINDS = ["failure_observed"] as const;
export type PiFailureKind = (typeof PI_FAILURE_KINDS)[number];

// Single source of truth for classification and severity. Both the Runtime and
// the Tool Gateway project through this table, so a code means one thing
// everywhere. `origin` is accepted (and ignored) so callers can pass their own
// origin for readability without forking the policy.
const MODEL_POLICY = {
  runtime_capability_missing: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  // Provider / model availability
  credential_missing: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  provider_auth_failed: {
    level: "error",
    category: "availability",
    retryable: true,
  },
  unsupported_provider: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  unsupported_model: { level: "error", category: "contract", retryable: false },
  model_capability_incompatible: {
    level: "error",
    category: "resource",
    retryable: false,
  },
  provider_unavailable: {
    level: "error",
    category: "availability",
    retryable: true,
  },
  provider_rate_limited: {
    level: "warn",
    category: "availability",
    retryable: true,
  },
  provider_network_error: {
    level: "error",
    category: "availability",
    retryable: true,
  },
  provider_http_error: {
    level: "error",
    category: "availability",
    retryable: true,
  },
  provider_stream_error: {
    level: "error",
    category: "availability",
    retryable: true,
  },
  provider_response_incomplete: {
    level: "warn",
    category: "execution",
    retryable: false,
  },
  provider_response_failed: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  provider_terminal_missing: {
    level: "error",
    category: "integrity",
    retryable: false,
  },
  provider_plan_quota_exceeded: {
    level: "warn",
    category: "availability",
    retryable: false,
  },
  provider_chatgpt_auth_failed: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  provider_timeout: {
    level: "warn",
    category: "availability",
    retryable: true,
  },
  aborted: { level: "info", category: "lifecycle", retryable: true },
} satisfies Record<string, PiFailurePolicy>;

export type PiModelFailureCode = keyof typeof MODEL_POLICY;
export function isPiModelFailureCode(
  code: unknown,
): code is PiModelFailureCode {
  return typeof code === "string" && Object.hasOwn(MODEL_POLICY, code);
}

const POLICY: Readonly<Record<string, PiFailurePolicy>> = {
  ...MODEL_POLICY,
  // Runtime / preparation
  model_failed: { level: "error", category: "execution", retryable: true },
  runtime_failed: { level: "error", category: "execution", retryable: true },
  preparation_failed: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  agent_loop_limit_exceeded: {
    level: "warn",
    category: "resource",
    retryable: false,
  },
  // Gateway
  invalid_request: { level: "warn", category: "input", retryable: false },
  pi_subagent_model_unavailable: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  mcp_tool_not_admitted: {
    level: "warn",
    category: "policy",
    retryable: false,
  },
  mcp_source_unavailable: {
    level: "warn",
    category: "availability",
    retryable: false,
  },
  mcp_credential_unavailable: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  mcp_connection_failed: {
    level: "warn",
    category: "availability",
    retryable: true,
  },
  mcp_schema_invalid: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  mcp_outcome_unknown: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  remote_tool_error: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  policy_denied: { level: "warn", category: "policy", retryable: false },
  security_denied: { level: "warn", category: "policy", retryable: false },
  capability_unavailable: {
    level: "warn",
    category: "availability",
    retryable: true,
  },
  resource_limited: { level: "warn", category: "resource", retryable: true },
  persistence_failed: {
    level: "error",
    category: "persistence",
    retryable: true,
  },
  owner_busy: { level: "info", category: "lifecycle", retryable: true },
  cleanup_pending: { level: "warn", category: "resource", retryable: true },
  execution_failed: { level: "error", category: "execution", retryable: true },
  pi_shell_start_unknown: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  pi_shell_state_unknown: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  pi_shell_exit_nonzero: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  // A logical tool deadline: the caller stops waiting, but the effect's
  // outcome stays unknown until the physical claim settles.
  execution_timeout: { level: "warn", category: "lifecycle", retryable: true },
  // Cancellation / lifecycle
  canceled: { level: "info", category: "lifecycle", retryable: true },
  // Integrity
  transcript_integrity_failed: {
    level: "error",
    category: "integrity",
    retryable: false,
  },
  pi_transcript_corrupt: {
    level: "error",
    category: "integrity",
    retryable: false,
  },
  pi_transcript_torn_tail: {
    level: "warn",
    category: "integrity",
    retryable: true,
  },
  // Owner / run
  admission_failed: { level: "error", category: "lifecycle", retryable: false },
  compaction_failed: {
    level: "warn",
    category: "persistence",
    retryable: true,
  },
  skill_run_preparation_failed: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  runtime_dependencies_injection_failed: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  runtime_command_execution_unavailable: {
    level: "error",
    category: "availability",
    retryable: false,
  },
  skill_reported_failure: {
    level: "error",
    category: "execution",
    retryable: false,
  },
  skill_run_execution_failed: {
    level: "error",
    category: "execution",
    retryable: true,
  },
  skill_result_finalization_failed: {
    level: "error",
    category: "persistence",
    retryable: true,
  },
  skill_result_not_submitted: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  invalid_execution_mode: {
    level: "error",
    category: "contract",
    retryable: false,
  },
  tool_effect_unknown: {
    level: "error",
    category: "execution",
    retryable: true,
  },
  title_failed: { level: "warn", category: "execution", retryable: true },
  record_failed: { level: "error", category: "persistence", retryable: true },
  // Audit / export
  audit_gap: { level: "warn", category: "persistence", retryable: true },
  diagnostic_export_failed: {
    level: "error",
    category: "persistence",
    retryable: true,
  },
};

// An unmapped code is still a failure. It must never degrade to info-level:
// a code this table has not seen is a gap in the table, not a benign event.
const UNMAPPED: PiFailurePolicy = {
  level: "error",
  category: "execution",
  retryable: false,
};

export function getPiFailurePolicy(
  code: string,
  _origin?: string,
): PiFailurePolicy {
  const policy = POLICY[code];
  return policy ? { ...policy } : { ...UNMAPPED };
}

/**
 * Narrowing guard over the canonical code set. Export uses it so an unknown
 * stored code is classified structurally and reported as an evidence gap
 * rather than trusted as a known classification.
 */
export function isPiFailureCode(code: unknown): code is string {
  return typeof code === "string" && Object.hasOwn(POLICY, code);
}

export function createPiFailureCore(input: {
  evidence?: PiFailureEvidence;
  origin: PiFailureOrigin;
  code: string;
  effectCertainty?: PiFailureEffectCertainty;
  failureId: string;
  at?: string;
}): PiFailureCore {
  const policy = getPiFailurePolicy(input.code, input.origin);
  const evidence = safePiFailureEvidence(input.evidence);
  return {
    ...(evidence ? { evidence } : {}),
    failureId: input.failureId,
    origin: input.origin,
    code: input.code,
    category: policy.category,
    retryable: policy.retryable,
    severity: policy.level,
    effectCertainty: input.effectCertainty ?? "not_applicable",
    createdAt: input.at ?? new Date().toISOString(),
  };
}
