import {
  safePiFailureEvidence,
  type PiFailureEvidence,
} from "../shared/piFailureContract";

type PiFailureCause = NonNullable<PiFailureEvidence["cause"]>;
type PiFailureFields = Pick<
  PiFailureEvidence,
  | "cause"
  | "parameter"
  | "providerErrorCode"
  | "providerErrorType"
  | "requestId"
>;

// Classification only. Field allowlist enforcement belongs to safePiFailureEvidence.
const CAUSE_BY_SIGNAL: Record<string, PiFailureCause> = {
  unsupported_parameter: "unsupported_parameter",
  unsupported_value: "unsupported_parameter",
  invalid_parameter: "invalid_parameter",
  invalid_param: "invalid_parameter",
  invalid_value: "invalid_parameter",
  invalid_type: "invalid_parameter",
  context_length_exceeded: "context_length_exceeded",
  context_window_exceeded: "context_length_exceeded",
  model_not_found: "model_not_found",
  model_not_available: "model_not_found",
  insufficient_quota: "insufficient_quota",
  insufficient_quota_error: "insufficient_quota",
  quota_exceeded: "insufficient_quota",
  billing_hard_limit_reached: "insufficient_quota",
  insufficient_balance: "insufficient_quota",
  subscription_sharing_usage_limit_exceeded: "insufficient_quota",
  permission_denied: "permission_denied",
  permission_error: "permission_denied",
  access_denied: "permission_denied",
  insufficient_permissions: "permission_denied",
  authentication_failed: "authentication_failed",
  authentication_error: "authentication_failed",
  invalid_api_key: "authentication_failed",
  rate_limit: "rate_limit",
  rate_limit_error: "rate_limit",
  rate_limit_exceeded: "rate_limit",
  too_many_requests: "rate_limit",
  overloaded: "overloaded",
  overloaded_error: "overloaded",
  engine_overloaded: "overloaded",
  content_filter: "content_filter",
  content_policy_violation: "content_filter",
  timeout: "timeout",
  request_timeout: "timeout",
  deadline_exceeded: "timeout",
  connection_refused: "connection_refused",
  dns: "dns",
  tls: "tls",
  stream_interrupted: "stream_interrupted",
  output_limit: "output_limit",
  max_output_tokens: "output_limit",
  max_tokens_exceeded: "output_limit",
};

const STATUS_WORD: Record<string, { type: string; cause?: PiFailureCause }> = {
  INVALID_ARGUMENT: {
    type: "invalid_request_error",
    cause: "invalid_parameter",
  },
  FAILED_PRECONDITION: {
    type: "invalid_request_error",
    cause: "invalid_parameter",
  },
  OUT_OF_RANGE: { type: "invalid_request_error", cause: "invalid_parameter" },
  UNAUTHENTICATED: {
    type: "authentication_error",
    cause: "authentication_failed",
  },
  PERMISSION_DENIED: { type: "permission_error", cause: "permission_denied" },
  NOT_FOUND: { type: "not_found_error" },
  RESOURCE_EXHAUSTED: { type: "rate_limit_error", cause: "rate_limit" },
  UNAVAILABLE: { type: "overloaded_error", cause: "overloaded" },
  DEADLINE_EXCEEDED: { type: "api_error", cause: "timeout" },
  INTERNAL: { type: "api_error" },
};

const CAUSE_BY_AUTH_FAILURE: Record<string, PiFailureCause> = {
  quota_paused: "insufficient_quota",
  probe_active: "insufficient_quota",
  permission_missing: "permission_denied",
  welcome_required: "permission_denied",
  reauthorization_required: "authentication_failed",
  identity_mismatch: "authentication_failed",
  auth_rejected: "authentication_failed",
  expired: "authentication_failed",
  invalid_state: "authentication_failed",
  auth_state_invalid: "authentication_failed",
  invalid_response: "authentication_failed",
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseProviderFailure(
  value: unknown,
  status?: number,
): PiFailureFields & { quotaExceeded: boolean } {
  const root = asRecord(value);
  if (!root) return { quotaExceeded: false };
  const nested = asRecord(root.error);
  const source = nested ?? root;
  const quotaExceeded =
    nested?.code === "subscription_sharing_usage_limit_exceeded" ||
    root.code === "subscription_sharing_usage_limit_exceeded";
  const message = asString(source.message);
  const invalid = message?.match(/^invalid params, \d{3} \((\d{1,8})\)$/);
  const unsupported = message?.match(
    /^Unsupported parameter: '([A-Za-z0-9_.-]{1,64})'\.$/,
  );
  const rawCode =
    typeof source.code === "number" && Number.isFinite(source.code)
      ? String(source.code)
      : asString(source.code);
  let providerErrorCode = (rawCode ?? invalid?.[1])?.toLowerCase();
  // Google puts the HTTP status in error.code; it is not a provider code.
  if (
    providerErrorCode &&
    status !== undefined &&
    /^\d+$/.test(providerErrorCode) &&
    Number(providerErrorCode) === status
  )
    providerErrorCode = undefined;
  const rawType = asString(source.type);
  const statusWord = asString(source.status)?.toUpperCase();
  const statusInfo = statusWord ? STATUS_WORD[statusWord] : undefined;
  const providerErrorType = (
    rawType && rawType !== "error" ? rawType : statusInfo?.type
  )?.toLowerCase();
  const parameter =
    asString(source.param) ?? asString(source.parameter) ?? unsupported?.[1];
  const requestId =
    asString(root.request_id) ??
    asString(root.requestId) ??
    asString(source.request_id);
  const cause =
    (providerErrorCode ? CAUSE_BY_SIGNAL[providerErrorCode] : undefined) ??
    (providerErrorType ? CAUSE_BY_SIGNAL[providerErrorType] : undefined) ??
    statusInfo?.cause ??
    (unsupported
      ? "unsupported_parameter"
      : invalid
        ? "invalid_parameter"
        : providerErrorType === "not_found_error" && parameter === "model"
          ? "model_not_found"
          : providerErrorType === "invalid_request_error" && parameter
            ? "invalid_parameter"
            : undefined);
  return {
    ...(cause ? { cause } : {}),
    ...(parameter ? { parameter } : {}),
    ...(providerErrorCode ? { providerErrorCode } : {}),
    ...(providerErrorType ? { providerErrorType } : {}),
    ...(requestId ? { requestId } : {}),
    quotaExceeded,
  };
}

export function classifyPiProviderFailure(
  value: unknown,
  options: { status?: number; requestId?: string } = {},
): PiFailureEvidence | undefined {
  const root = asRecord(value);
  if (!root) return undefined;
  const response = asRecord(root.response);
  const candidate =
    response && "error" in response ? { ...root, error: response.error } : root;
  const parsed = parseProviderFailure(candidate, options.status);
  const http =
    options.status !== undefined &&
    options.status >= 400 &&
    options.status <= 599;
  return safePiFailureEvidence({
    stage: http ? "http" : "response",
    ...(http ? { httpStatus: options.status } : {}),
    ...(parsed.cause ? { cause: parsed.cause } : {}),
    ...(parsed.parameter ? { parameter: parsed.parameter } : {}),
    ...(parsed.providerErrorCode
      ? { providerErrorCode: parsed.providerErrorCode }
      : {}),
    ...(parsed.providerErrorType
      ? { providerErrorType: parsed.providerErrorType }
      : {}),
    ...(parsed.requestId || options.requestId
      ? { requestId: parsed.requestId ?? options.requestId }
      : {}),
  });
}

async function readBoundedJson(response: Response): Promise<unknown> {
  if (Number(response.headers.get("content-length") || 0) > 16384)
    return undefined;
  try {
    const reader = response.clone().body?.getReader();
    if (!reader) return undefined;
    const bytes = new Uint8Array(16384);
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) {
        void reader.cancel().catch(() => undefined);
        return undefined;
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)));
  } catch {
    return undefined;
  }
}

export type PiHttpFailureInspection = {
  evidence: PiFailureEvidence;
  detail: string;
  quotaExceeded: boolean;
};

export async function inspectPiHttpFailure(
  response: Response,
): Promise<PiHttpFailureInspection> {
  const body = asRecord(await readBoundedJson(response));
  const evidence =
    classifyPiProviderFailure(body, {
      status: response.status,
      requestId: response.headers.get("x-request-id") ?? undefined,
    }) ??
    safePiFailureEvidence({ stage: "http", httpStatus: response.status })!;
  const nested = asRecord(body?.error);
  const quotaExceeded =
    nested?.code === "subscription_sharing_usage_limit_exceeded" ||
    body?.code === "subscription_sharing_usage_limit_exceeded";
  const detail = [
    `HTTP ${response.status}`,
    evidence.providerErrorType,
    evidence.providerErrorCode,
    evidence.requestId,
  ]
    .filter(Boolean)
    .join(" · ");
  return { evidence, detail, quotaExceeded };
}

function networkFailureCause(error: unknown): PiFailureCause | undefined {
  const visited = new Set<unknown>();
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 5 &&
    current &&
    typeof current === "object" &&
    !visited.has(current);
    depth++
  ) {
    visited.add(current);
    const record = current as {
      code?: unknown;
      name?: unknown;
      cause?: unknown;
    };
    const tokens: string[] = [];
    if (typeof record.code === "string" || typeof record.code === "number")
      tokens.push(String(record.code).toUpperCase());
    if (typeof record.name === "string") tokens.push(record.name.toUpperCase());
    for (const token of tokens) {
      if (
        [
          "ETIMEDOUT",
          "ESOCKETTIMEDOUT",
          "UND_ERR_CONNECT_TIMEOUT",
          "UND_ERR_HEADERS_TIMEOUT",
          "UND_ERR_BODY_TIMEOUT",
          "TIMEOUTERROR",
        ].includes(token)
      )
        return "timeout";
      if (token === "ECONNREFUSED") return "connection_refused";
      if (
        [
          "ENOTFOUND",
          "EAI_AGAIN",
          "EAI_FAIL",
          "EAI_NONAME",
          "EAI_NODATA",
        ].includes(token)
      )
        return "dns";
      if (
        [
          "ECONNRESET",
          "EPIPE",
          "ECONNABORTED",
          "UND_ERR_SOCKET",
          "UND_ERR_CLOSED",
          "ERR_STREAM_PREMATURE_CLOSE",
          "ERR_INCOMPLETE_CHUNKED_ENCODING",
        ].includes(token)
      )
        return "stream_interrupted";
      if (
        token.startsWith("CERT_") ||
        token.startsWith("ERR_TLS_") ||
        token.startsWith("ERR_SSL_") ||
        token.startsWith("ERR_OSSL_") ||
        [
          "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
          "SELF_SIGNED_CERT_IN_CHAIN",
          "DEPTH_ZERO_SELF_SIGNED_CERT",
          "UNABLE_TO_GET_ISSUER_CERT",
        ].includes(token)
      )
        return "tls";
    }
    current = record.cause;
  }
  return undefined;
}

export function classifyPiNetworkFailure(
  error: unknown,
): PiFailureEvidence | undefined {
  const cause = networkFailureCause(error);
  return safePiFailureEvidence({
    stage: "network",
    ...(cause ? { cause } : {}),
    exceptionType: error instanceof Error ? error.name : undefined,
  });
}

export function chatGPTAuthFailureEvidence(
  error: unknown,
): PiFailureEvidence | undefined {
  const code = asRecord(error)?.code;
  const cause =
    typeof code === "string" ? CAUSE_BY_AUTH_FAILURE[code] : undefined;
  return cause
    ? safePiFailureEvidence({ stage: "provider", cause })
    : undefined;
}
