import {
  ACP_BACKEND_TYPE,
  ACP_PROMPT_REQUEST_KIND,
  ACP_SKILL_RUN_REQUEST_KIND,
  BUILTIN_PI_BACKEND_TYPE,
  DEFAULT_BACKEND_TYPE,
  GENERIC_HTTP_BACKEND_TYPE,
  PASS_THROUGH_BACKEND_TYPE,
  PASS_THROUGH_REQUEST_KIND,
  SKILLRUNNER_SEQUENCE_REQUEST_KIND,
} from "../config/defaults";

type ProviderRequestContractDefinition = {
  providerType: string;
  backendType: string;
  compatiblePairs?: Array<{ providerType: string; backendType: string }>;
  validatePayload: (request: unknown, providerType?: string) => string | null;
};

const PROVIDER_REQUEST_CONTRACTS: Record<
  string,
  ProviderRequestContractDefinition
> = {
  "skillrunner.job.v1": {
    providerType: DEFAULT_BACKEND_TYPE,
    backendType: DEFAULT_BACKEND_TYPE,
    compatiblePairs: [
      {
        providerType: DEFAULT_BACKEND_TYPE,
        backendType: DEFAULT_BACKEND_TYPE,
      },
      {
        providerType: BUILTIN_PI_BACKEND_TYPE,
        backendType: BUILTIN_PI_BACKEND_TYPE,
      },
    ],
    validatePayload: validateSkillRunnerJobPayload,
  },
  [SKILLRUNNER_SEQUENCE_REQUEST_KIND]: {
    providerType: ACP_BACKEND_TYPE,
    backendType: ACP_BACKEND_TYPE,
    compatiblePairs: [
      {
        providerType: ACP_BACKEND_TYPE,
        backendType: ACP_BACKEND_TYPE,
      },
      {
        providerType: DEFAULT_BACKEND_TYPE,
        backendType: DEFAULT_BACKEND_TYPE,
      },
      {
        providerType: BUILTIN_PI_BACKEND_TYPE,
        backendType: BUILTIN_PI_BACKEND_TYPE,
      },
    ],
    validatePayload: validateSkillRunnerSequencePayload,
  },
  "generic-http.request.v1": {
    providerType: GENERIC_HTTP_BACKEND_TYPE,
    backendType: GENERIC_HTTP_BACKEND_TYPE,
    validatePayload: validateGenericHttpRequestPayload,
  },
  "generic-http.steps.v1": {
    providerType: GENERIC_HTTP_BACKEND_TYPE,
    backendType: GENERIC_HTTP_BACKEND_TYPE,
    validatePayload: validateGenericHttpStepsPayload,
  },
  [ACP_PROMPT_REQUEST_KIND]: {
    providerType: ACP_BACKEND_TYPE,
    backendType: ACP_BACKEND_TYPE,
    validatePayload: validateAcpPromptPayload,
  },
  [ACP_SKILL_RUN_REQUEST_KIND]: {
    providerType: ACP_BACKEND_TYPE,
    backendType: ACP_BACKEND_TYPE,
    validatePayload: validateAcpSkillRunPayload,
  },
  [PASS_THROUGH_REQUEST_KIND]: {
    providerType: PASS_THROUGH_BACKEND_TYPE,
    backendType: PASS_THROUGH_BACKEND_TYPE,
    validatePayload: validatePassThroughPayload,
  },
};

export type ProviderRequestContractCategory =
  | "provider_contract_error"
  | "provider_backend_mismatch"
  | "request_kind_unsupported"
  | "request_payload_invalid";

export type ProviderRequestContractReason =
  | "request_kind_missing"
  | "unsupported_request_kind"
  | "backend_type_mismatch"
  | "provider_type_mismatch"
  | "provider_not_registered"
  | "invalid_request_payload";

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeRequestKind(value: unknown) {
  return String(value || "").trim();
}

function getCompatiblePairs(contract: ProviderRequestContractDefinition) {
  return contract.compatiblePairs?.length
    ? contract.compatiblePairs
    : [
        {
          providerType: contract.providerType,
          backendType: contract.backendType,
        },
      ];
}

function validateSkillRunnerJobPayload(
  request: unknown,
  providerType?: string,
) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (String(request.kind || "").trim() !== "skillrunner.job.v1") {
    return "payload.kind must be skillrunner.job.v1";
  }
  if (!isNonEmptyString(request.skill_id)) {
    return "payload.skill_id must be non-empty string";
  }
  if (Object.prototype.hasOwnProperty.call(request, "skill_source")) {
    const skillSource = String(request.skill_source || "").trim();
    if (skillSource !== "local-package" && skillSource !== "installed") {
      return "payload.skill_source must be local-package or installed when provided";
    }
  }
  const envDetail = validateRuntimeOptionsEnv(request);
  if (envDetail) {
    return envDetail;
  }
  const workspaceDetail = validateSkillRunnerRuntimeWorkspace(request);
  if (workspaceDetail) {
    return workspaceDetail;
  }
  const executionModeDetail = validateRuntimeExecutionMode(
    request,
    providerType,
  );
  if (executionModeDetail) {
    return executionModeDetail;
  }
  if (!Object.prototype.hasOwnProperty.call(request, "upload_files")) {
    return null;
  }
  if (!Array.isArray(request.upload_files)) {
    return "payload.upload_files must be array when provided";
  }
  if (request.upload_files.length === 0) {
    return null;
  }

  if (!isObject(request.input)) {
    return "payload.input must be object when payload.upload_files is non-empty";
  }

  const seenKeys = new Set<string>();
  const seenRelativePaths = new Set<string>();
  for (let i = 0; i < request.upload_files.length; i++) {
    const entry = request.upload_files[i];
    if (!isObject(entry)) {
      return `payload.upload_files[${i}] must be object`;
    }
    const key = String(entry.key || "").trim();
    const localPath = String(entry.path || "").trim();
    if (!key) {
      return `payload.upload_files[${i}].key must be non-empty string`;
    }
    if (!localPath) {
      return `payload.upload_files[${i}].path must be non-empty string`;
    }
    if (seenKeys.has(key)) {
      return `payload.upload_files contains duplicated key: ${key}`;
    }
    seenKeys.add(key);

    if (!Object.prototype.hasOwnProperty.call(request.input, key)) {
      return `payload.input.${key} must be declared for upload mapping`;
    }
    const relativePath = String(
      (request.input as Record<string, unknown>)[key] || "",
    )
      .trim()
      .replace(/\\/g, "/")
      .replace(/^\.\/+/, "");
    if (!relativePath) {
      return `payload.input.${key} must be non-empty upload relative path`;
    }
    if (/^[A-Za-z]:\//.test(relativePath) || relativePath.startsWith("/")) {
      return `payload.input.${key} must be relative path under uploads root`;
    }
    if (relativePath.startsWith("uploads/")) {
      return `payload.input.${key} must not include uploads/ prefix`;
    }
    const segments = relativePath.split("/").filter(Boolean);
    if (
      segments.length === 0 ||
      segments.some((segment) => segment === "." || segment === "..")
    ) {
      return `payload.input.${key} must not contain '.' or '..' path segments`;
    }
    const normalizedRelativePath = segments.join("/");
    if (seenRelativePaths.has(normalizedRelativePath)) {
      return `payload.input maps duplicated upload target path: ${normalizedRelativePath}`;
    }
    seenRelativePaths.add(normalizedRelativePath);
  }
  return null;
}

function validateStringMap(value: unknown, label: string) {
  if (!isObject(value)) {
    return `${label} must be object`;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (!key.trim()) {
      return `${label} keys must be non-empty strings`;
    }
    if (!isNonEmptyString(entry)) {
      return `${label}.${key} must be non-empty string`;
    }
  }
  return null;
}

function validateRuntimeOptionsEnv(request: Record<string, unknown>) {
  const runtimeOptions = isObject(request.runtime_options)
    ? request.runtime_options
    : null;
  if (typeof runtimeOptions?.env === "undefined") {
    return null;
  }
  return validateStringMap(runtimeOptions.env, "payload.runtime_options.env");
}

function validateSkillRunnerRuntimeWorkspace(request: Record<string, unknown>) {
  const runtimeOptions = isObject(request.runtime_options)
    ? request.runtime_options
    : null;
  const workspace = runtimeOptions?.workspace;
  if (typeof workspace === "undefined") {
    return null;
  }
  if (!isObject(workspace)) {
    return "payload.runtime_options.workspace must be object when provided";
  }
  const mode = String(workspace.mode || "").trim();
  if (mode !== "reuse") {
    return "payload.runtime_options.workspace.mode must be reuse";
  }
  if (!isNonEmptyString(workspace.request_id)) {
    return "payload.runtime_options.workspace.request_id must be non-empty string";
  }
  return null;
}

function validateRuntimeExecutionMode(
  request: Record<string, unknown>,
  providerType?: string,
) {
  if (Object.prototype.hasOwnProperty.call(request, "mode")) {
    return "payload.mode must be normalized to runtime_options.execution_mode before provider dispatch";
  }
  if (String(providerType || "").trim() === BUILTIN_PI_BACKEND_TYPE) {
    // The Built-in Pi owner performs strict mode admission and seals a
    // structured failure on the early durable owner; the shared dispatch
    // contract must not reject the request before that owner exists.
    return null;
  }
  const runtimeOptions = isObject(request.runtime_options)
    ? request.runtime_options
    : null;
  const mode = String(runtimeOptions?.execution_mode || "").trim();
  if (mode && mode !== "auto" && mode !== "interactive") {
    return "payload.runtime_options.execution_mode must be auto or interactive";
  }
  return null;
}

function validateAcpRuntimeWorkspace(value: unknown, label: string) {
  if (typeof value === "undefined") {
    return null;
  }
  if (!isObject(value)) {
    return `${label} must be object when provided`;
  }
  const mode = String(value.mode || "").trim();
  if (mode !== "new" && mode !== "reuse") {
    return `${label}.mode must be new or reuse`;
  }
  if (!isNonEmptyString(value.workflow_run_id)) {
    return `${label}.workflow_run_id must be non-empty string`;
  }
  return null;
}

function validateSequenceWorkspace(value: unknown, label: string) {
  if (typeof value === "undefined") {
    return null;
  }
  const mode = String(value || "").trim();
  if (mode !== "new" && mode !== "reuse-workflow") {
    return `${label} must be new or reuse-workflow`;
  }
  return null;
}

function validateSequenceHandoff(value: unknown, label: string) {
  if (typeof value === "undefined") {
    return null;
  }
  if (!isObject(value)) {
    return `${label} must be object`;
  }
  if (!Array.isArray(value.bindings) || value.bindings.length === 0) {
    return `${label}.bindings must be non-empty array`;
  }
  for (let index = 0; index < value.bindings.length; index++) {
    const binding = value.bindings[index];
    const bindingLabel = `${label}.bindings[${index}]`;
    if (!isObject(binding)) {
      return `${bindingLabel} must be object`;
    }
    if (binding.kind !== "value" && binding.kind !== "file") {
      return `${bindingLabel}.kind must be value or file`;
    }
    const target = String(binding.target || "").trim();
    if (!target) {
      return `${bindingLabel}.target must be non-empty string`;
    }
    if (!target.startsWith("/input/") && !target.startsWith("/parameter/")) {
      return `${bindingLabel}.target must start with /input/ or /parameter/`;
    }
    if (binding.kind === "file") {
      const parts = target.split("/").filter(Boolean);
      if (parts.length !== 2 || parts[0] !== "input") {
        return `${bindingLabel}.target for file handoff must be /input/<key>`;
      }
    }
    if (
      typeof binding.source !== "undefined" &&
      !isNonEmptyString(binding.source)
    ) {
      return `${bindingLabel}.source must be non-empty string when provided`;
    }
    if (
      typeof binding.step !== "undefined" &&
      !isNonEmptyString(binding.step)
    ) {
      return `${bindingLabel}.step must be non-empty string when provided`;
    }
    if (
      typeof binding.required !== "undefined" &&
      typeof binding.required !== "boolean"
    ) {
      return `${bindingLabel}.required must be boolean when provided`;
    }
  }
  return null;
}

function validateSequenceShortCircuit(value: unknown, label: string) {
  if (typeof value === "undefined") {
    return null;
  }
  if (!isObject(value)) {
    return `${label} must be object`;
  }
  if (!isObject(value.when)) {
    return `${label}.when must be object`;
  }
  if (!isNonEmptyString(value.when.path)) {
    return `${label}.when.path must be non-empty string`;
  }
  if (!Object.prototype.hasOwnProperty.call(value.when, "equals")) {
    return `${label}.when.equals is required`;
  }
  const equalsType = typeof value.when.equals;
  if (
    value.when.equals !== null &&
    equalsType !== "string" &&
    equalsType !== "number" &&
    equalsType !== "boolean"
  ) {
    return `${label}.when.equals must be string, number, boolean, or null`;
  }
  if (value.result !== "step_output") {
    return `${label}.result must be step_output`;
  }
  return null;
}

function validateSequenceStepApplyResult(value: unknown, label: string) {
  if (typeof value === "undefined") {
    return null;
  }
  if (!isObject(value)) {
    return `${label} must be object`;
  }
  if (
    typeof value.workflow_id !== "undefined" &&
    !isNonEmptyString(value.workflow_id)
  ) {
    return `${label}.workflow_id must be non-empty string when provided`;
  }
  if (
    typeof value.on_failure !== "undefined" &&
    value.on_failure !== "continue" &&
    value.on_failure !== "fail_sequence"
  ) {
    return `${label}.on_failure must be continue or fail_sequence when provided`;
  }
  return null;
}

function validateSkillRunnerSequencePayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (String(request.kind || "").trim() !== SKILLRUNNER_SEQUENCE_REQUEST_KIND) {
    return `payload.kind must be ${SKILLRUNNER_SEQUENCE_REQUEST_KIND}`;
  }
  if (!Array.isArray(request.steps) || request.steps.length === 0) {
    return "payload.steps must be non-empty array";
  }
  if (!isNonEmptyString(request.final_step_id)) {
    return "payload.final_step_id must be non-empty string";
  }
  const envDetail = validateRuntimeOptionsEnv(request);
  if (envDetail) {
    return envDetail;
  }
  const seen = new Set<string>();
  for (let i = 0; i < request.steps.length; i++) {
    const step = request.steps[i];
    if (!isObject(step)) {
      return `payload.steps[${i}] must be object`;
    }
    const id = String(step.id || "").trim();
    if (!id) {
      return `payload.steps[${i}].id must be non-empty string`;
    }
    if (seen.has(id)) {
      return `payload.steps contains duplicated id: ${id}`;
    }
    seen.add(id);
    if (!isNonEmptyString(step.skill_id)) {
      return `payload.steps[${i}].skill_id must be non-empty string`;
    }
    const stepMode = String(step.mode || "").trim();
    if (stepMode !== "auto" && stepMode !== "interactive") {
      return `payload.steps[${i}].mode must be auto or interactive`;
    }
    const workspaceDetail = validateSequenceWorkspace(
      step.workspace,
      `payload.steps[${i}].workspace`,
    );
    if (workspaceDetail) {
      return workspaceDetail;
    }
    const handoffDetail = validateSequenceHandoff(
      step.handoff,
      `payload.steps[${i}].handoff`,
    );
    if (handoffDetail) {
      return handoffDetail;
    }
    const shortCircuitDetail = validateSequenceShortCircuit(
      step.short_circuit,
      `payload.steps[${i}].short_circuit`,
    );
    if (shortCircuitDetail) {
      return shortCircuitDetail;
    }
    const applyResultDetail = validateSequenceStepApplyResult(
      step.apply_result,
      `payload.steps[${i}].apply_result`,
    );
    if (applyResultDetail) {
      return applyResultDetail;
    }
    if (
      typeof step.fetch_type !== "undefined" &&
      step.fetch_type !== "bundle" &&
      step.fetch_type !== "result"
    ) {
      return `payload.steps[${i}].fetch_type must be bundle or result when provided`;
    }
  }
  if (!seen.has(String(request.final_step_id).trim())) {
    return "payload.final_step_id must match a declared step id";
  }
  for (let i = 0; i < request.steps.length; i++) {
    const step = request.steps[i] as Record<string, unknown>;
    const handoff = isObject(step.handoff) ? step.handoff : null;
    const bindings = Array.isArray(handoff?.bindings)
      ? handoff?.bindings || []
      : [];
    for (let j = 0; j < bindings.length; j++) {
      const binding = isObject(bindings[j]) ? bindings[j] : null;
      const sourceStep = String(binding?.step || "").trim();
      if (sourceStep && !seen.has(sourceStep)) {
        return `payload.steps[${i}].handoff.bindings[${j}].step must match a declared step id`;
      }
    }
  }
  return null;
}

function validateGenericHttpRequestPayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (!isObject(request.request)) {
    return "payload.request must be object";
  }
  if (!isNonEmptyString(request.request.method)) {
    return "payload.request.method must be non-empty string";
  }
  if (!isNonEmptyString(request.request.path)) {
    return "payload.request.path must be non-empty string";
  }
  return null;
}

function validateGenericHttpStepsPayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (!Array.isArray(request.steps) || request.steps.length === 0) {
    return "payload.steps must be non-empty array";
  }
  return null;
}

function validatePassThroughPayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (String(request.kind || "").trim() !== PASS_THROUGH_REQUEST_KIND) {
    return `payload.kind must be ${PASS_THROUGH_REQUEST_KIND}`;
  }
  if (!Object.prototype.hasOwnProperty.call(request, "selectionContext")) {
    return "payload.selectionContext is required";
  }
  return null;
}

function validateAcpPromptPayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (String(request.kind || "").trim() !== ACP_PROMPT_REQUEST_KIND) {
    return `payload.kind must be ${ACP_PROMPT_REQUEST_KIND}`;
  }
  if (!isNonEmptyString(request.message)) {
    return "payload.message must be non-empty string";
  }
  if (
    typeof request.hostContext !== "undefined" &&
    !isObject(request.hostContext)
  ) {
    return "payload.hostContext must be object when provided";
  }
  return null;
}

function validateAcpSkillRunPayload(request: unknown) {
  if (!isObject(request)) {
    return "payload must be object";
  }
  if (String(request.kind || "").trim() !== ACP_SKILL_RUN_REQUEST_KIND) {
    return `payload.kind must be ${ACP_SKILL_RUN_REQUEST_KIND}`;
  }
  if (!isNonEmptyString(request.skill_id)) {
    return "payload.skill_id must be non-empty string";
  }
  if (Object.prototype.hasOwnProperty.call(request, "upload_files")) {
    return "payload.upload_files is not allowed for acp.skill.run.v1";
  }
  const runtimeOptions = isObject(request.runtime_options)
    ? request.runtime_options
    : null;
  const workspaceDetail = validateAcpRuntimeWorkspace(
    runtimeOptions?.workspace,
    "payload.runtime_options.workspace",
  );
  if (workspaceDetail) {
    return workspaceDetail;
  }
  const legacyWorkspaceDetail = validateAcpRuntimeWorkspace(
    runtimeOptions?.workflow_workspace,
    "payload.runtime_options.workflow_workspace",
  );
  if (legacyWorkspaceDetail) {
    return legacyWorkspaceDetail;
  }
  if (!isObject(request.input)) {
    return null;
  }
  for (const [key, value] of Object.entries(request.input)) {
    if (typeof value !== "string") {
      continue;
    }
    const normalized = value
      .trim()
      .replace(/\\/g, "/")
      .replace(/^\.\/+/, "");
    if (
      normalized === "inputs" ||
      normalized.startsWith("inputs/") ||
      normalized.startsWith("uploads/")
    ) {
      return `payload.input.${key} must be a local absolute path, not upload-relative path`;
    }
  }
  return null;
}

function buildContractErrorMessage(args: {
  category: ProviderRequestContractCategory;
  reason: ProviderRequestContractReason;
  requestKind?: string;
  backendType?: string;
  providerId?: string;
  detail?: string;
}) {
  const parts = [
    `category=${args.category}`,
    `reason=${args.reason}`,
    `requestKind=${String(args.requestKind || "")}`,
    `backendType=${String(args.backendType || "")}`,
    `providerId=${String(args.providerId || "")}`,
  ];
  if (String(args.detail || "").trim()) {
    parts.push(`detail=${String(args.detail).trim()}`);
  }
  return `Provider request contract error (${parts.join(", ")})`;
}

export class ProviderRequestContractError extends Error {
  readonly category: ProviderRequestContractCategory;

  readonly reason: ProviderRequestContractReason;

  readonly requestKind?: string;

  readonly backendType?: string;

  readonly providerId?: string;

  readonly detail?: string;

  constructor(args: {
    category: ProviderRequestContractCategory;
    reason: ProviderRequestContractReason;
    requestKind?: string;
    backendType?: string;
    providerId?: string;
    detail?: string;
  }) {
    super(
      buildContractErrorMessage({
        category: args.category,
        reason: args.reason,
        requestKind: args.requestKind,
        backendType: args.backendType,
        providerId: args.providerId,
        detail: args.detail,
      }),
    );
    this.name = "ProviderRequestContractError";
    this.category = args.category;
    this.reason = args.reason;
    this.requestKind = args.requestKind;
    this.backendType = args.backendType;
    this.providerId = args.providerId;
    this.detail = args.detail;
  }
}

export function assertRequestKindSupported(requestKind: unknown) {
  const normalized = normalizeRequestKind(requestKind);
  if (!normalized) {
    throw new ProviderRequestContractError({
      category: "request_kind_unsupported",
      reason: "request_kind_missing",
      requestKind: normalized,
      detail: "requestKind is required",
    });
  }
  const contract = PROVIDER_REQUEST_CONTRACTS[normalized];
  if (!contract) {
    throw new ProviderRequestContractError({
      category: "request_kind_unsupported",
      reason: "unsupported_request_kind",
      requestKind: normalized,
    });
  }
  return {
    requestKind: normalized,
    contract,
  };
}

export function assertRequestKindBackendCompatible(args: {
  requestKind: unknown;
  backendType: unknown;
}) {
  const normalizedBackendType = String(args.backendType || "").trim();
  const resolved = assertRequestKindSupported(args.requestKind);
  const matchedPair = getCompatiblePairs(resolved.contract).find(
    (pair) => pair.backendType === normalizedBackendType,
  );
  if (!matchedPair) {
    throw new ProviderRequestContractError({
      category: "provider_backend_mismatch",
      reason: "backend_type_mismatch",
      requestKind: resolved.requestKind,
      backendType: normalizedBackendType,
      providerId: resolved.contract.providerType,
      detail: `expected backendType=${getCompatiblePairs(resolved.contract)
        .map((pair) => pair.backendType)
        .join("|")}`,
    });
  }
  return {
    ...resolved,
    backendType: normalizedBackendType,
    providerType: matchedPair.providerType,
  };
}

export function assertRequestKindProviderCompatible(args: {
  requestKind: unknown;
  providerId: unknown;
}) {
  const normalizedProviderId = String(args.providerId || "").trim();
  const resolved = assertRequestKindSupported(args.requestKind);
  if (
    !getCompatiblePairs(resolved.contract).some(
      (pair) => pair.providerType === normalizedProviderId,
    )
  ) {
    throw new ProviderRequestContractError({
      category: "provider_contract_error",
      reason: "provider_type_mismatch",
      requestKind: resolved.requestKind,
      providerId: normalizedProviderId,
      detail: `expected providerId=${getCompatiblePairs(resolved.contract)
        .map((pair) => pair.providerType)
        .join("|")}`,
    });
  }
  return {
    ...resolved,
    providerId: normalizedProviderId,
  };
}

export function assertRequestPayloadContract(args: {
  requestKind: unknown;
  request: unknown;
  providerId?: unknown;
}) {
  const resolved = assertRequestKindSupported(args.requestKind);
  const detail = resolved.contract.validatePayload(
    args.request,
    String(args.providerId || "").trim() || undefined,
  );
  if (detail) {
    throw new ProviderRequestContractError({
      category: "request_payload_invalid",
      reason: "invalid_request_payload",
      requestKind: resolved.requestKind,
      detail,
    });
  }
  return resolved;
}

export function assertProviderRequestDispatchContract(args: {
  requestKind: unknown;
  backendType: unknown;
  providerId: unknown;
  request: unknown;
}) {
  const byBackend = assertRequestKindBackendCompatible({
    requestKind: args.requestKind,
    backendType: args.backendType,
  });
  const byProvider = assertRequestKindProviderCompatible({
    requestKind: byBackend.requestKind,
    providerId: args.providerId,
  });
  const normalizedProviderId = String(args.providerId || "").trim();
  const normalizedBackendType = String(args.backendType || "").trim();
  const pairMatched = getCompatiblePairs(byProvider.contract).some(
    (pair) =>
      pair.providerType === normalizedProviderId &&
      pair.backendType === normalizedBackendType,
  );
  if (!pairMatched) {
    throw new ProviderRequestContractError({
      category: "provider_backend_mismatch",
      reason: "backend_type_mismatch",
      requestKind: byProvider.requestKind,
      backendType: normalizedBackendType,
      providerId: normalizedProviderId,
      detail: "request kind does not allow this provider/backend pair",
    });
  }
  assertRequestPayloadContract({
    requestKind: byProvider.requestKind,
    request: args.request,
    providerId: normalizedProviderId,
  });
  return byProvider;
}
