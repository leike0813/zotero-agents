import { getStringOrFallback } from "../utils/locale";
import {
  isPiFailureCode,
  isPiOperationFailureCode,
  type PiOperationFailureCode,
  legacyPiHttpStatus,
  safePiFailureEvidence,
  type PiFailureCode,
  type PiFailureEvidence,
} from "../shared/piFailureContract";

const messages = {
  missing: "No additional diagnostic fields were recorded",
  path: "The requested path is missing or cannot be verified",
  file: "The agent could not complete the file operation",
  recovery: "Recovery is required before execution can continue",
  "apply-claimed":
    "The workflow attempted to write results, but the changes are unconfirmed",
  "apply-input": "The workflow lacks the data needed to finish writeback",
  "slot-unavailable": "The workflow queue slot is unavailable",
  "snapshot-unavailable": "The saved task preparation could not be loaded",
  "unsupported-parameter": "The model does not support this parameter",
  "invalid-parameter": "The service rejected a request parameter",
  context: "The input exceeds the model context window",
  output: "The response reached its output limit",
  model: "The requested model is unavailable or inaccessible",
  quota: "Account quota or balance is exhausted",
  forbidden: "The service denied access to this resource",
  auth: "The service rejected authentication",
  signin: "ChatGPT authorization failed",
  overloaded: "The model service is overloaded",
  content:
    "The service blocked the request or response under its content policy",
  refused: "The endpoint refused the connection",
  dns: "The service address could not be resolved",
  tls: "Could not establish a secure TLS connection",
  interrupted: "The response stream was interrupted",
  incomplete: "The model response ended before completion",
  terminal: "The response stream ended without a completion event",
  unavailable: "The model service is temporarily unavailable",
  unsupported:
    "The selected model or protocol is incompatible with this request",
  "bad-request": "The service rejected the request",
  "not-found": "The requested endpoint or resource was not found",
  "model-failed": "The model call did not complete",
  runtime: "The built-in agent stopped during execution",
  preparation: "The agent could not prepare the request",
  "stream-init": "The model response stream could not be created",
  loop: "The agent reached its execution step limit",
  input: "The request does not meet the input requirements",
  subagent: "The subagent could not use its assigned model",
  "mcp-admission": "This MCP tool is not enabled for the current run",
  "mcp-source": "The MCP source is unavailable",
  "mcp-auth": "The MCP credential is unavailable",
  "mcp-connection": "Could not connect to the MCP server",
  "mcp-schema": "The MCP tool schema is invalid",
  remote: "The remote tool reported an error",
  denied: "The security policy blocked the operation",
  capability: "A required capability is unavailable",
  limit: "The operation reached a resource limit",
  save: "The agent could not save the execution record",
  busy: "Another operation is using this session",
  cleanup: "Resources from a previous operation are still being released",
  tool: "The tool did not complete successfully",
  "shell-start": "Could not confirm whether the command started",
  "shell-state": "Could not confirm the command outcome",
  "shell-exit": "The command returned a nonzero exit status",
  "tool-timeout": "The tool did not finish within the time limit",
  integrity: "The conversation record is damaged or incomplete",
  admission: "The agent could not start this run",
  compaction: "The agent could not compact the conversation context",
  "skill-prepare": "Could not prepare the Skill for execution",
  dependencies: "Could not prepare the required runtime dependencies",
  command: "Command execution is unavailable in this environment",
  "skill-reported": "The Skill submitted a failure result",
  "skill-execution": "Skill execution did not complete",
  "skill-result": "Could not finalize the Skill result",
  mode: "The selected execution mode is invalid",
  effect: "The effects of the tool call could not be confirmed",
  title: "The conversation title could not be generated",
  audit: "Part of the diagnostic record is unavailable",
  export: "Could not export the diagnostic bundle",
  unrecognized: "This version cannot identify the recorded error type",
  adjust: "Check the request parameters and model compatibility",
  shorten: "Shorten the input or start a new conversation",
  "output-settings": "Check the model output limit",
  balance: "Check your plan, balance or quota reset time",
  login: "Sign in to ChatGPT again",
  access: "Check account permissions and model access",
  policy: "Review the service content policy",
  "mcp-settings": "Check the MCP source, credentials and tool settings",
  "check-tool": "Check the tool settings and inputs",
  "check-effects":
    "Check what has already changed before repeating the operation",
  "check-skill": "Review the Skill inputs and output requirements",
  storage: "Check available space and write permissions",
  "check-record": "Review the execution timeline and technical details",
  split: "Split the task into smaller steps",
  "check-access": "Check the permissions granted for this run",
  wait: "Wait for the current operation to finish",
  response: "Reading the model response",
  invocation: "Model call",
  request: "Service request ID",
};
const operations = {
  code: "Error code",
  cancelled: "Cancelled",
  "missing-clock":
    "The runtime is missing performance.now(), so the model response stream cannot be created",
  update: "Update the plugin and restart Zotero",
  credentials: "Credentials are missing or expired",
  "check-settings": "Check model and credential settings",
  network: "Unable to connect to the model service",
  "check-network": "Check the network and service address",
  timeout: "Model request timed out",
  "rate-limit": "Request was rate limited",
  "retry-later": "Try again later",
  provider: "Model service returned an error",
  "not-submitted": "The agent ended without submitting a Skill result",
  writeback: "Workflow writeback failed",
  "check-writeback":
    "Check the writeback receipt, confirm the impact, then retry",
  preparing: "Preparing request",
  calling: "Calling model",
};
type Label = keyof typeof messages | keyof typeof operations;
type Advice = [Label, Label?];

function label(key: Label) {
  return Object.hasOwn(messages, key)
    ? getStringOrFallback(
        "pi-failure-" + key,
        messages[key as keyof typeof messages],
      )
    : getStringOrFallback(
        "task-dashboard-pi-ops-" + key,
        operations[key as keyof typeof operations],
      );
}

// Exhaustive over the runtime policy. Writeback has its own workflow receipt.
const failures = {
  pi_path_invalid: ["path", "check-tool"],
  pi_path_outside_workspace: ["denied", "check-access"],
  pi_path_private_owner: ["denied", "check-access"],
  pi_path_link_unverified: ["path", "check-tool"],
  pi_path_missing: ["path", "check-tool"],
  pi_path_inspection_unavailable: ["path", "check-tool"],
  pi_owner_quota_exceeded: ["limit", "storage"],
  pi_managed_cleanup_pending: ["cleanup", "wait"],
  pi_skill_not_active: ["skill-prepare", "check-skill"],
  pi_skill_runtime_unavailable: ["skill-prepare", "check-skill"],
  pi_skill_changed: ["skill-prepare", "check-skill"],
  pi_skill_path_invalid: ["path", "check-skill"],
  runtime_temporary_in_use: ["busy", "wait"],
  mcp_local_network_denied: ["denied", "mcp-settings"],
  mcp_arguments_invalid: ["input", "check-tool"],
  mcp_catalog_invalid: ["mcp-schema", "mcp-settings"],
  mcp_source_missing: ["mcp-source", "mcp-settings"],
  mcp_canceled: ["cancelled"],
  skill_run_canceled: ["cancelled"],
  pi_execution_checkpoint_unavailable: ["recovery", "check-effects"],
  owner_recovery_hold: ["recovery", "check-effects"],
  skill_run_recovery_hold: ["recovery", "check-effects"],
  skill_run_recovery_unsafe: ["recovery", "check-effects"],
  prepared_snapshot_unavailable: ["snapshot-unavailable", "check-record"],
  skill_run_checkpoint_missing: ["recovery", "check-effects"],
  skill_run_model_unavailable: ["model", "check-settings"],
  skill_run_apply_claimed: ["apply-claimed", "check-effects"],
  skill_run_apply_input_unavailable: ["apply-input", "check-record"],
  skill_run_apply_slot_unavailable: ["slot-unavailable", "check-record"],
  skill_run_reservation_unavailable: ["slot-unavailable", "check-record"],
  pi_file_not_regular: ["file", "check-tool"],
  pi_file_binary: ["file", "check-tool"],
  pi_file_too_large: ["limit", "check-tool"],
  pi_image_too_large: ["limit", "check-tool"],
  pi_file_not_editable: ["file", "check-tool"],
  pi_file_failed: ["file", "check-tool"],
  pi_file_state_unknown: ["effect", "check-effects"],
  pi_edit_ambiguous: ["file", "check-tool"],
  pi_edit_overlap: ["file", "check-tool"],
  pi_search_not_directory: ["path", "check-tool"],
  pi_shell_private_storage_unavailable: ["file", "storage"],
  preparation_contract_invalid: ["preparation", "check-record"],
  preparation_waiting: ["busy", "wait"],
  resource_untrusted: ["denied", "check-access"],
  context_budget_exceeded: ["context", "shorten"],
  compaction_unsafe: ["compaction", "shorten"],
  compaction_stale: ["compaction", "check-record"],
  runtime_capability_missing: ["missing-clock", "update"],
  credential_missing: ["credentials", "check-settings"],
  provider_auth_failed: ["auth", "check-settings"],
  unsupported_provider: ["unsupported", "check-settings"],
  unsupported_model: ["model", "check-settings"],
  model_capability_incompatible: ["unsupported", "check-settings"],
  provider_unavailable: ["unavailable", "retry-later"],
  provider_rate_limited: ["rate-limit", "retry-later"],
  provider_network_error: ["network", "check-network"],
  provider_http_error: ["provider", "check-record"],
  provider_stream_error: ["interrupted", "check-network"],
  provider_response_incomplete: ["incomplete", "check-record"],
  provider_response_failed: ["provider", "check-record"],
  provider_terminal_missing: ["terminal", "check-record"],
  provider_plan_quota_exceeded: ["quota", "balance"],
  provider_chatgpt_auth_failed: ["signin", "login"],
  provider_timeout: ["timeout", "check-network"],
  aborted: ["cancelled"],
  model_failed: ["model-failed", "check-record"],
  runtime_failed: ["runtime", "check-record"],
  preparation_failed: ["preparation", "check-record"],
  agent_loop_limit_exceeded: ["loop", "split"],
  invalid_request: ["input", "adjust"],
  pi_subagent_model_unavailable: ["subagent", "check-settings"],
  mcp_tool_not_admitted: ["mcp-admission", "mcp-settings"],
  mcp_source_unavailable: ["mcp-source", "mcp-settings"],
  mcp_credential_unavailable: ["mcp-auth", "mcp-settings"],
  mcp_connection_failed: ["mcp-connection", "mcp-settings"],
  mcp_schema_invalid: ["mcp-schema", "mcp-settings"],
  mcp_outcome_unknown: ["effect", "check-effects"],
  remote_tool_error: ["remote", "check-tool"],
  policy_denied: ["denied", "check-access"],
  security_denied: ["denied", "check-access"],
  capability_unavailable: ["capability", "check-tool"],
  resource_limited: ["limit", "split"],
  persistence_failed: ["save", "storage"],
  owner_busy: ["busy", "wait"],
  cleanup_pending: ["cleanup", "wait"],
  execution_failed: ["tool", "check-tool"],
  pi_shell_start_unknown: ["shell-start", "check-effects"],
  pi_shell_state_unknown: ["shell-state", "check-effects"],
  pi_shell_exit_nonzero: ["shell-exit", "check-tool"],
  execution_timeout: ["tool-timeout", "check-effects"],
  canceled: ["cancelled"],
  transcript_integrity_failed: ["integrity", "check-record"],
  pi_transcript_corrupt: ["integrity", "check-record"],
  pi_transcript_torn_tail: ["integrity", "check-record"],
  admission_failed: ["admission", "check-record"],
  compaction_failed: ["compaction", "check-record"],
  skill_run_preparation_failed: ["skill-prepare", "check-skill"],
  runtime_dependencies_injection_failed: ["dependencies", "check-skill"],
  runtime_command_execution_unavailable: ["command", "check-tool"],
  skill_reported_failure: ["skill-reported", "check-skill"],
  skill_run_execution_failed: ["skill-execution", "check-skill"],
  skill_result_finalization_failed: ["skill-result", "check-skill"],
  skill_result_not_submitted: ["not-submitted", "check-skill"],
  invalid_execution_mode: ["mode", "check-skill"],
  tool_effect_unknown: ["effect", "check-effects"],
  title_failed: ["title", "check-record"],
  record_failed: ["save", "storage"],
  audit_gap: ["audit", "check-record"],
  diagnostic_export_failed: ["export", "storage"],
  writeback_failed: ["writeback", "check-writeback"],
} satisfies Record<
  PiFailureCode | PiOperationFailureCode | "writeback_failed",
  Advice
>;

const causes = {
  unsupported_parameter: ["unsupported-parameter", "adjust"],
  invalid_parameter: ["invalid-parameter", "adjust"],
  context_length_exceeded: ["context", "shorten"],
  model_not_found: ["model", "check-settings"],
  insufficient_quota: ["quota", "balance"],
  permission_denied: ["forbidden", "access"],
  authentication_failed: ["auth", "check-settings"],
  rate_limit: ["rate-limit", "retry-later"],
  overloaded: ["overloaded", "retry-later"],
  content_filter: ["content", "policy"],
  timeout: ["timeout", "check-network"],
  connection_refused: ["refused", "check-network"],
  dns: ["dns", "check-network"],
  tls: ["tls", "check-network"],
  stream_interrupted: ["interrupted", "check-network"],
  output_limit: ["output", "output-settings"],
} satisfies Record<NonNullable<PiFailureEvidence["cause"]>, Advice>;

const stages: Record<string, Label> = {
  preparation: "preparing",
  stream_init: "stream-init",
  provider: "calling",
  network: "network",
  http: "calling",
  response: "response",
  title: "title",
  compaction: "compaction",
  writeback: "writeback",
  runtime: "runtime",
};

function explain(code: string, evidence?: PiFailureEvidence): Advice {
  if (code === "writeback_failed" || code === "aborted" || code === "canceled")
    return failures[code];
  const known = isPiFailureCode(code);
  if (isPiOperationFailureCode(code)) return failures[code];
  if (!known && evidence?.stage === "skill_result")
    return failures.skill_reported_failure;
  if (
    code === "model_failed" ||
    code === "unsupported_model" ||
    !known ||
    code.startsWith("provider_")
  ) {
    if (evidence?.cause) return causes[evidence.cause];
    if (
      code === "provider_plan_quota_exceeded" ||
      code === "provider_chatgpt_auth_failed"
    )
      return failures[code];
    const status = evidence?.httpStatus;
    if (status === 403) return causes.permission_denied;
    if (status === 401) return causes.authentication_failed;
    if (status === 404) return ["not-found", "check-settings"];
    if (status === 429) return causes.rate_limit;
    if (
      status === 408 ||
      status === 504 ||
      evidence?.exceptionType === "TimeoutError"
    )
      return causes.timeout;
    if (status && status >= 500) return failures.provider_unavailable;
    if (status && status >= 400) return ["bad-request", "adjust"];
    if (evidence?.stage === "network") return failures.provider_network_error;
  }
  if (
    evidence?.stage === "stream_init" &&
    (code === "model_failed" || !known || code === "runtime_failed")
  )
    return ["stream-init", "check-record"];
  return known ? failures[code] : ["unrecognized", "check-record"];
}

export function presentPiFailure(
  code: string,
  evidence?: PiFailureEvidence,
  legacyHttp?: string,
) {
  const useLegacy =
    !evidence &&
    code !== "writeback_failed" &&
    !isPiOperationFailureCode(code) &&
    (code === "model_failed" ||
      code.startsWith("provider_") ||
      !isPiFailureCode(code));
  const legacy = useLegacy && legacyPiHttpStatus(legacyHttp);
  const facts = safePiFailureEvidence(
    evidence ?? (legacy ? { stage: "http", httpStatus: legacy } : undefined),
  );
  const [key, action] = explain(code, facts);
  const title = label(key);
  const stage =
    facts?.stage === "tool"
      ? getStringOrFallback("task-dashboard-pi-ops-tool", "Running tool")
      : facts && stages[facts.stage] && label(stages[facts.stage]);
  const reason = [
    stage && stage !== title ? stage : "",
    title,
    facts?.parameter,
    facts?.httpStatus && "HTTP " + facts.httpStatus,
    facts?.exceptionType,
    facts?.toolName,
  ]
    .filter(Boolean)
    .join(" · ");
  const suggestion = action ? label(action) : "";
  const technicalDetails = [
    /^[a-z][a-z0-9_]{1,95}$/.test(code) && label("code") + " · " + code,
    !facts && code !== "writeback_failed" && label("missing"),
    facts?.httpStatus && "HTTP " + facts.httpStatus,
    facts?.providerErrorType,
    facts?.providerErrorCode,
    facts?.requestId && label("request") + " · " + facts.requestId,
    facts?.invocationId && label("invocation") + " · " + facts.invocationId,
  ].filter((item): item is string => Boolean(item));
  return {
    title,
    reason,
    suggestion,
    technicalDetails,
    summary: [reason, suggestion].filter(Boolean).join("\n"),
  };
}

export function piFailureSummary(
  code: string,
  legacyHttp?: string,
  evidence?: PiFailureEvidence,
) {
  return presentPiFailure(code, evidence, legacyHttp).summary;
}
