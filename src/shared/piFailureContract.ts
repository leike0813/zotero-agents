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

export type PiPreparationFailureCode =
  | "preparation_contract_invalid"
  | "transcript_integrity_failed"
  | "preparation_waiting"
  | "recovery_required"
  | "resource_untrusted"
  | "model_capability_incompatible"
  | "context_budget_exceeded"
  | "compaction_unsafe"
  | "compaction_failed"
  | "compaction_stale"
  | "record_failed";

export class PreparationError extends Error {
  constructor(readonly code: PiPreparationFailureCode) {
    super(code);
  }
}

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

const causes = [
  "unsupported_parameter",
  "invalid_parameter",
  "context_length_exceeded",
  "model_not_found",
  "insufficient_quota",
  "permission_denied",
  "authentication_failed",
  "rate_limit",
  "overloaded",
  "content_filter",
  "timeout",
  "connection_refused",
  "dns",
  "tls",
  "stream_interrupted",
  "output_limit",
] as const;

// A provider may echo user input in any field, including code and param.
const parameters = new Set([
  "model",
  "messages",
  "input",
  "instructions",
  "tools",
  "tool_choice",
  "parallel_tool_calls",
  "response_format",
  "stream",
  "stream_options",
  "temperature",
  "top_p",
  "top_k",
  "max_tokens",
  "max_output_tokens",
  "max_completion_tokens",
  "reasoning_effort",
  "reasoning",
  "reasoning.effort",
  "reasoning.summary",
  "thinking",
  "stop",
  "frequency_penalty",
  "presence_penalty",
  "seed",
  "n",
  "store",
  "text",
  "text.verbosity",
  "service_tier",
  "include",
]);
const providerCodes = new Set<string>([
  ...causes,
  "invalid_request_error",
  "invalid_api_key",
  "rate_limit_exceeded",
  "unsupported_value",
  "invalid_value",
  "invalid_param",
  "billing_hard_limit_reached",
  "server_error",
  "access_denied",
  "quota_exceeded",
  "content_policy_violation",
  "max_output_tokens",
  "insufficient_permissions",
  "insufficient_balance",
  "subscription_sharing_usage_limit_exceeded",
]);

export type PiFailureEvidence = {
  cause?: (typeof causes)[number];
  parameter?: string;
  providerErrorCode?: string;
  providerErrorType?: string;
  requestId?: string;
  toolName?: string;
  stage: string;
  exceptionType?: string;
  httpStatus?: number;
  capability?: string;
  invocationId?: string;
};

// Older transcripts can contain arbitrary text after the status prefix.
export function legacyPiHttpStatus(value: unknown): number | undefined {
  const match =
    typeof value === "string" && /^HTTP ([45]\d\d)(?:$| · )/.exec(value);
  return match ? Number(match[1]) : undefined;
}

export function safePiFailureEvidence(
  value: unknown,
): PiFailureEvidence | undefined {
  if (!value || typeof value !== "object") return;
  const { stage, exceptionType, httpStatus, capability, invocationId } =
    value as PiFailureEvidence;
  const {
    cause,
    parameter,
    providerErrorCode,
    providerErrorType,
    requestId,
    toolName,
  } = value as PiFailureEvidence;
  if (
    ![
      "preparation",
      "stream_init",
      "provider",
      "http",
      "network",
      "response",
      "tool",
      "skill_result",
      "title",
      "compaction",
      "writeback",
      "runtime",
    ].includes(stage)
  )
    return;
  return {
    stage,
    ...(stage === "tool" &&
    typeof toolName === "string" &&
    /^(?:ask_user|subagent|skill|submit_skill_result|web_fetch|web_search|mcp|read|write|edit|grep|find|ls|bash|powershell|shell|zotero_[a-z][a-z0-9_]{1,80})$/.test(
      toolName,
    )
      ? { toolName }
      : {}),
    ...(cause && causes.includes(cause) ? { cause } : {}),
    ...(parameter && parameters.has(parameter) ? { parameter } : {}),
    ...(typeof providerErrorCode === "string" &&
    (providerCodes.has(providerErrorCode) ||
      /^\d{1,8}$/.test(providerErrorCode))
      ? { providerErrorCode }
      : {}),
    ...(typeof providerErrorType === "string" &&
    /^(?:insufficient_quota|(?:invalid_request|authentication|permission|not_found|rate_limit|api|overloaded|bad_request|server|insufficient_quota)_error)$/.test(
      providerErrorType,
    )
      ? { providerErrorType }
      : {}),
    ...(typeof requestId === "string" &&
    /^(?:req_)?[a-f0-9-]{16,64}$/i.test(requestId)
      ? { requestId }
      : {}),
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
    /^(?!sk-)[a-zA-Z0-9_.:@+-]{1,256}$/.test(invocationId)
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

const POLICY = {
  ...MODEL_POLICY,
  // Runtime / preparation
  preparation_contract_invalid: {
    level: "error",
    category: "input",
    retryable: false,
  },
  preparation_waiting: {
    level: "warn",
    category: "lifecycle",
    retryable: false,
  },
  resource_untrusted: { level: "warn", category: "policy", retryable: false },
  context_budget_exceeded: {
    level: "error",
    category: "resource",
    retryable: false,
  },
  compaction_unsafe: { level: "error", category: "input", retryable: false },
  compaction_stale: { level: "warn", category: "persistence", retryable: true },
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
} satisfies Record<string, PiFailurePolicy>;

export type PiFailureCode = keyof typeof POLICY;

// Local operation codes retain their original execution policy.
const operationCodes = [
  "pi_path_invalid",
  "pi_path_outside_workspace",
  "pi_path_private_owner",
  "pi_path_link_unverified",
  "pi_path_missing",
  "pi_path_inspection_unavailable",
  "pi_owner_quota_exceeded",
  "pi_managed_cleanup_pending",
  "pi_skill_not_active",
  "pi_skill_runtime_unavailable",
  "pi_skill_changed",
  "pi_skill_path_invalid",
  "runtime_temporary_in_use",
  "mcp_local_network_denied",
  "mcp_arguments_invalid",
  "mcp_catalog_invalid",
  "mcp_source_missing",
  "mcp_canceled",
  "skill_run_canceled",
  "pi_execution_checkpoint_unavailable",
  "owner_recovery_hold",
  "skill_run_recovery_hold",
  "skill_run_recovery_unsafe",
  "prepared_snapshot_unavailable",
  "skill_run_checkpoint_missing",
  "skill_run_model_unavailable",
  "skill_run_apply_claimed",
  "skill_run_apply_input_unavailable",
  "skill_run_apply_slot_unavailable",
  "skill_run_reservation_unavailable",
  "pi_file_not_regular",
  "pi_file_binary",
  "pi_file_too_large",
  "pi_image_too_large",
  "pi_file_not_editable",
  "pi_file_failed",
  "pi_file_state_unknown",
  "pi_edit_ambiguous",
  "pi_edit_overlap",
  "pi_search_not_directory",
  "pi_shell_private_storage_unavailable",
] as const;
export type PiOperationFailureCode = (typeof operationCodes)[number];
export function isPiOperationFailureCode(
  code: unknown,
): code is PiOperationFailureCode {
  return (
    typeof code === "string" &&
    (operationCodes as readonly string[]).includes(code)
  );
}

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
  return isPiFailureCode(code) ? { ...POLICY[code] } : { ...UNMAPPED };
}

/**
 * Narrowing guard over the canonical code set. Export uses it so an unknown
 * stored code is classified structurally and reported as an evidence gap
 * rather than trusted as a known classification.
 */
export function isPiFailureCode(code: unknown): code is PiFailureCode {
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
