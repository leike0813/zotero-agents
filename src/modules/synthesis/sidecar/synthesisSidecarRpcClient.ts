import {
  SYNTHESIS_SIDECAR_CALL_PATH,
  SYNTHESIS_SIDECAR_LIMITS,
  SYNTHESIS_SIDECAR_PROTOCOL,
  isSynthesisSidecarComputeCapability,
  isSynthesisSidecarErrorCode,
  type SynthesisSidecarCapability,
  type SynthesisSidecarErrorCode,
  type SynthesisSidecarProductionClientCapability,
} from "../../../../packages/synthesis-contracts/src/sidecarSystem";
import { SynthesisClientError } from "../../../../packages/synthesis-contracts/src/common";
import { readSynthesisProtocolErrorIdentifier } from "../../../../packages/synthesis-contracts/src/protocolSchema";
import {
  safeSynthesisSidecarObservationReason,
  type SynthesisSidecarObservationEvent,
  type SynthesisSidecarTraceContext,
} from "../../../../packages/synthesis-contracts/src/sidecarObservability";
import {
  createSynthesisSidecarTraceContext,
  recordSynthesisSidecarTraceEvent,
} from "./synthesisSidecarTrace";
import { resolveNativeAbortControllerConstructor } from "../../../utils/wait";

export type SynthesisSidecarRpcConnection = {
  baseUrl: string;
  profileId: string;
  clientToken: string;
  serviceInstanceId: string;
};

type FetchLike = typeof fetch;

export type SynthesisSidecarRpcTransportErrors = {
  canceled: SynthesisSidecarErrorCode;
  timeout: SynthesisSidecarErrorCode;
  invalidResponse: SynthesisSidecarErrorCode;
  unavailable: SynthesisSidecarErrorCode;
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
let requestSequence = 0;
const foregroundSearchAdmissions = new Map<
  string,
  { active: boolean; waiting: Array<(release: () => void) => void> }
>();
const MAX_FOREGROUND_SEARCH_QUEUE = 8;
const FOREGROUND_SEARCH_CAPABILITIES = new Set([
  "library.retrieval.execute",
  "client.searchEvidence",
  "client.searchTopics",
  "client.searchSemanticEvidence",
  "client.recommendSimilarPapers",
]);

export function isSynthesisSidecarForegroundSearch(
  capability: string,
  payload: unknown,
) {
  if (FOREGROUND_SEARCH_CAPABILITIES.has(capability)) return true;
  if (capability !== "client.exploreRetrievalIndex") return false;
  const envelope =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const args = Array.isArray(envelope.args) ? envelope.args : [];
  const request =
    args[0] && typeof args[0] === "object" && !Array.isArray(args[0])
      ? (args[0] as Record<string, unknown>)
      : {};
  const meta =
    envelope.meta &&
    typeof envelope.meta === "object" &&
    !Array.isArray(envelope.meta)
      ? (envelope.meta as Record<string, unknown>)
      : {};
  const requestMeta =
    request.meta &&
    typeof request.meta === "object" &&
    !Array.isArray(request.meta)
      ? (request.meta as Record<string, unknown>)
      : {};
  return [
    request.operation,
    requestMeta.operation,
    meta.operation,
    envelope.operation,
  ].some(
    (operation) => operation === "search" || operation === "explorer.search",
  );
}

function acquireForegroundSearchAdmission(
  serviceInstanceId: string,
  signal: AbortSignal | undefined,
) {
  let queue = foregroundSearchAdmissions.get(serviceInstanceId);
  if (!queue) {
    queue = { active: false, waiting: [] };
    foregroundSearchAdmissions.set(serviceInstanceId, queue);
  }
  if (!queue.active) {
    queue.active = true;
    return Promise.resolve(() =>
      releaseForegroundSearchAdmission(serviceInstanceId, queue!),
    );
  }
  if (queue.waiting.length >= MAX_FOREGROUND_SEARCH_QUEUE) {
    return Promise.reject(
      new SynthesisSidecarRpcError("worker_unavailable", {
        reason: "foreground_search_queue_full",
        retryable: true,
      }),
    );
  }
  return new Promise<() => void>((resolve, reject) => {
    const waiter = (release: () => void) => {
      signal?.removeEventListener("abort", abort);
      resolve(release);
    };
    const abort = () => {
      const index = queue!.waiting.indexOf(waiter);
      if (index >= 0) queue!.waiting.splice(index, 1);
      signal?.removeEventListener("abort", abort);
      reject(new Error("sidecar_rpc_canceled"));
    };
    queue!.waiting.push(waiter);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}

function releaseForegroundSearchAdmission(
  serviceInstanceId: string,
  queue: { active: boolean; waiting: Array<(release: () => void) => void> },
) {
  const next = queue.waiting.shift();
  if (next) {
    next(() => releaseForegroundSearchAdmission(serviceInstanceId, queue));
  } else {
    queue.active = false;
    foregroundSearchAdmissions.delete(serviceInstanceId);
  }
}

export class SynthesisSidecarRpcError extends Error {
  constructor(
    readonly code: SynthesisSidecarErrorCode,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(code);
    this.name = "SynthesisSidecarRpcError";
  }
}

export function normalizeSynthesisSidecarRpcError(
  error: SynthesisSidecarRpcError,
  message = "The native Synthesis request failed",
) {
  const reason =
    readSynthesisProtocolErrorIdentifier(error.details.reason) ?? error.code;
  const location =
    typeof error.details.location === "string" &&
    error.details.location.length <= 4096
      ? error.details.location
      : "";
  const violations = Array.isArray(error.details.violations)
    ? error.details.violations.slice(0, 16).flatMap((violation) => {
        if (!violation || typeof violation !== "object") return [];
        const row = violation as Record<string, unknown>;
        return typeof row.keyword === "string" &&
          row.keyword.length <= 64 &&
          typeof row.instancePath === "string" &&
          row.instancePath.length <= 4096
          ? [{ keyword: row.keyword, instancePath: row.instancePath }]
          : [];
      })
    : [];
  return new SynthesisClientError(
    error.code === "invalid_request"
      ? "invalid_request"
      : error.code === "not_found"
        ? "not_found"
        : error.code === "request_timeout" ||
            error.code === "operation_timeout" ||
            error.code === "worker_timeout"
          ? "timeout"
          : error.code === "internal_error" ||
              error.code === "response_invalid" ||
              error.code === "worker_result_invalid" ||
              error.code === "response_body_too_large"
            ? "internal"
            : error.code === "basis_mismatch" ||
                error.code === "schema_mismatch" ||
                error.code === "repository_schema_incompatible"
              ? "conflict"
              : "unavailable",
    message,
    {
      sidecarCode: error.code,
      sidecarReason: reason,
      ...(typeof error.details.capability === "string" &&
      /^[A-Za-z][A-Za-z0-9_.]{0,159}$/.test(error.details.capability)
        ? { capability: error.details.capability }
        : {}),
      ...((reason === "protocol_result_invalid" ||
        error.code === "invalid_request") &&
      location
        ? { location }
        : {}),
      ...((reason === "protocol_result_invalid" ||
        error.code === "invalid_request") &&
      violations.length
        ? { violations }
        : {}),
      ...(typeof error.details.retryable === "boolean"
        ? { retryable: error.details.retryable }
        : (error.code === "worker_unavailable" ||
              error.code === "service_unavailable") &&
            (reason === "transport_unavailable" ||
              reason === "foreground_search_queue_full")
          ? { retryable: true }
          : {}),
    },
  );
}

function fail(
  code: SynthesisSidecarErrorCode,
  details: Readonly<Record<string, unknown>> = {},
): never {
  throw new SynthesisSidecarRpcError(code, details);
}

function protocolResultFailureDetails(error: unknown) {
  const details =
    error && typeof error === "object" && "details" in error
      ? (error as { details?: unknown }).details
      : null;
  const record =
    details && typeof details === "object" && !Array.isArray(details)
      ? (details as Record<string, unknown>)
      : null;
  const bounded = (value: unknown, max: number) =>
    typeof value === "string" && value.length <= max ? value : "";
  const location = bounded(record?.location, 4096);
  const violations = Array.isArray(record?.violations)
    ? record.violations.slice(0, 16).flatMap((violation) => {
        if (!violation || typeof violation !== "object") return [];
        const row = violation as Record<string, unknown>;
        const keyword = bounded(row.keyword, 64);
        const instancePath = bounded(row.instancePath, 4096);
        return keyword &&
          typeof row.instancePath === "string" &&
          row.instancePath.length <= 4096
          ? [{ keyword, instancePath }]
          : [];
      })
    : [];
  return {
    reason: "protocol_result_invalid",
    ...(location ? { location } : {}),
    ...(violations.length ? { violations } : {}),
  };
}

function contentLength(response: Response) {
  const value = response.headers.get("content-length");
  if (!value || !/^(0|[1-9][0-9]*)$/.test(value)) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

async function readBoundedResponse(response: Response, maxBytes: number) {
  const declaredLength = contentLength(response);
  if (declaredLength !== undefined && declaredLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return fail("response_body_too_large");
  }
  if (!response.body || typeof response.body.getReader !== "function") {
    const source = await response.text();
    if (textEncoder.encode(source).byteLength > maxBytes) {
      return fail("response_body_too_large");
    }
    return source;
  }
  const reader =
    response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return fail("response_body_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return textDecoder.decode(bytes);
}

function composedSignal(parent: AbortSignal | undefined, timeoutMs: number) {
  const AbortControllerCtor = resolveNativeAbortControllerConstructor();
  const controller = AbortControllerCtor
    ? new AbortControllerCtor()
    : undefined;
  let timedOut = false;
  let rejectBoundary: (reason: Error) => void = () => undefined;
  const boundary = new Promise<never>((_resolve, reject) => {
    rejectBoundary = reject;
  });
  const abort = () => {
    controller?.abort(parent?.reason);
    rejectBoundary(new Error("sidecar_rpc_canceled"));
  };
  if (parent?.aborted) {
    abort();
  } else {
    parent?.addEventListener("abort", abort, { once: true });
  }
  const timeout = globalThis.setTimeout(() => {
    timedOut = true;
    controller?.abort(new Error("sidecar_rpc_timeout"));
    rejectBoundary(new Error("sidecar_rpc_timeout"));
  }, timeoutMs);
  return {
    signal: controller?.signal,
    race<T>(task: Promise<T>) {
      return Promise.race([task, boundary]);
    },
    timedOut: () => timedOut,
    dispose() {
      globalThis.clearTimeout(timeout);
      parent?.removeEventListener("abort", abort);
    },
  };
}

function nextRequestId(prefix: string) {
  requestSequence = (requestSequence + 1) % Number.MAX_SAFE_INTEGER;
  return `${prefix}:${Date.now()}:${requestSequence}`;
}

export function createSynthesisSidecarRpcClient(options?: {
  fetch?: FetchLike;
  deadlineMs?: number;
  requestIdPrefix?: string;
  transportErrors?: SynthesisSidecarRpcTransportErrors;
  now?: () => number;
  recordTraceEvent?: (event: SynthesisSidecarObservationEvent) => void;
}) {
  const fetchImpl = options?.fetch ?? globalThis.fetch;
  const defaultDeadlineMs = options?.deadlineMs ?? 5_000;
  const requestIdPrefix = options?.requestIdPrefix ?? "rpc";
  const transportErrors = options?.transportErrors ?? {
    canceled: "worker_canceled",
    timeout: "worker_timeout",
    invalidResponse: "worker_result_invalid",
    unavailable: "worker_unavailable",
  };
  const now = options?.now ?? Date.now;
  if (typeof fetchImpl !== "function") {
    throw new Error("sidecar_rpc_fetch_unavailable");
  }
  return {
    async call<Result>(args: {
      connection: SynthesisSidecarRpcConnection;
      capability:
        | SynthesisSidecarCapability
        | SynthesisSidecarProductionClientCapability;
      payload: unknown;
      rebuildResult(value: unknown): Result;
      signal?: AbortSignal;
      deadlineMs?: number;
      trace?: SynthesisSidecarTraceContext;
    }): Promise<Result> {
      if (args.signal?.aborted) {
        return fail(transportErrors.canceled);
      }
      const deadline = composedSignal(
        args.signal,
        args.deadlineMs ?? defaultDeadlineMs,
      );
      const requestId = nextRequestId(requestIdPrefix);
      const startedAt = now();
      const trace = createSynthesisSidecarTraceContext({ parent: args.trace });
      let queueWaitMs: number | undefined;
      const record = (
        event: Parameters<typeof recordSynthesisSidecarTraceEvent>[0],
      ) => {
        const retained = recordSynthesisSidecarTraceEvent(event);
        if (retained) options?.recordTraceEvent?.(retained);
      };
      const requestSource = JSON.stringify({
        protocol: SYNTHESIS_SIDECAR_PROTOCOL,
        requestId,
        profileId: args.connection.profileId,
        capability: args.capability,
        payload: args.payload,
        ...(trace ? { trace } : {}),
      });
      const isCompute = isSynthesisSidecarComputeCapability(args.capability);
      if (
        textEncoder.encode(requestSource).byteLength >
        (isCompute
          ? SYNTHESIS_SIDECAR_LIMITS.computeRequestBodyBytes
          : SYNTHESIS_SIDECAR_LIMITS.requestBodyBytes)
      ) {
        record({
          context: trace,
          source: "host",
          boundary: "host-rpc",
          phase: "request-rejected",
          outcome: "failed",
          code: "request_body_too_large",
          identities: { capability: args.capability },
          metrics: {
            requestBytes: textEncoder.encode(requestSource).byteLength,
          },
        });
        deadline.dispose();
        return fail("request_body_too_large");
      }
      let releaseAdmission: (() => void) | undefined;
      try {
        if (isSynthesisSidecarForegroundSearch(args.capability, args.payload)) {
          const admissionStartedAt = now();
          releaseAdmission = await deadline.race(
            acquireForegroundSearchAdmission(
              args.connection.serviceInstanceId,
              deadline.signal,
            ),
          );
          queueWaitMs = Math.max(0, now() - admissionStartedAt);
        }
        record({
          context: trace,
          source: "host",
          boundary: "host-rpc",
          phase: "request",
          outcome: "started",
          identities: { capability: args.capability },
          metrics: {
            requestBytes: textEncoder.encode(requestSource).byteLength,
            ...(queueWaitMs === undefined ? {} : { queueWaitMs }),
          },
        });
        const response = await deadline.race(
          fetchImpl(
            `${args.connection.baseUrl}${SYNTHESIS_SIDECAR_CALL_PATH}`,
            {
              method: "POST",
              headers: {
                authorization: `Bearer ${args.connection.clientToken}`,
                "content-type": "application/json",
              },
              body: requestSource,
              signal: deadline.signal,
            },
          ),
        );
        const responseSource = await deadline.race(
          readBoundedResponse(
            response,
            isCompute
              ? SYNTHESIS_SIDECAR_LIMITS.computeResponseBodyBytes
              : SYNTHESIS_SIDECAR_LIMITS.requestBodyBytes,
          ),
        );
        let body: {
          ok?: unknown;
          requestId?: unknown;
          serviceInstanceId?: unknown;
          data?: unknown;
          error?: { code?: unknown; details?: unknown };
        };
        try {
          body = JSON.parse(responseSource) as typeof body;
        } catch {
          return fail(transportErrors.invalidResponse);
        }
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          typeof body.ok !== "boolean" ||
          (body.ok && (!response.ok || !Object.hasOwn(body, "data"))) ||
          (!body.ok &&
            (!body.error ||
              typeof body.error !== "object" ||
              Array.isArray(body.error) ||
              typeof body.error.code !== "string" ||
              !body.error.code.trim()))
        ) {
          return fail(transportErrors.invalidResponse);
        }
        if (!body.ok) {
          const code = isSynthesisSidecarErrorCode(body.error?.code)
            ? body.error.code
            : "internal_error";
          const details =
            body.error?.details &&
            typeof body.error.details === "object" &&
            !Array.isArray(body.error.details)
              ? (body.error.details as Record<string, unknown>)
              : {};
          return fail(code, details);
        }
        if (
          body.requestId !== requestId ||
          body.serviceInstanceId !== args.connection.serviceInstanceId
        ) {
          return fail("runtime_mismatch");
        }
        try {
          const result = args.rebuildResult(body.data);
          record({
            context: trace,
            source: "host",
            boundary: "host-rpc",
            phase: "terminal",
            outcome: "succeeded",
            identities: { capability: args.capability },
            metrics: {
              requestBytes: textEncoder.encode(requestSource).byteLength,
              responseBytes: textEncoder.encode(responseSource).byteLength,
              durationMs: Math.max(0, now() - startedAt),
            },
          });
          return result;
        } catch (error) {
          return fail(
            transportErrors.invalidResponse,
            protocolResultFailureDetails(error),
          );
        }
      } catch (error) {
        if (error instanceof SynthesisSidecarRpcError) {
          const reason = safeSynthesisSidecarObservationReason(
            error.details.reason,
          );
          record({
            context: trace,
            source: "host",
            boundary: "host-rpc",
            phase: "terminal",
            outcome: "failed",
            code: error.code,
            identities: {
              capability: args.capability,
              ...(reason ? { reason } : {}),
            },
            metrics: { durationMs: Math.max(0, now() - startedAt) },
          });
          throw error;
        }
        if (args.signal?.aborted) {
          record({
            context: trace,
            source: "host",
            boundary: "host-rpc",
            phase: "terminal",
            outcome: "canceled",
            code: transportErrors.canceled,
            identities: { capability: args.capability },
            metrics: { durationMs: Math.max(0, now() - startedAt) },
          });
          return fail(transportErrors.canceled);
        }
        if (deadline.timedOut()) {
          record({
            context: trace,
            source: "host",
            boundary: "host-rpc",
            phase: "terminal",
            outcome: "timed-out",
            code: transportErrors.timeout,
            identities: { capability: args.capability },
            metrics: { durationMs: Math.max(0, now() - startedAt) },
          });
          return fail(transportErrors.timeout);
        }
        record({
          context: trace,
          source: "host",
          boundary: "host-rpc",
          phase: "terminal",
          outcome: "failed",
          code: transportErrors.unavailable,
          identities: {
            capability: args.capability,
            reason: "transport_unavailable",
          },
          metrics: { durationMs: Math.max(0, now() - startedAt) },
        });
        return fail(transportErrors.unavailable, {
          reason: "transport_unavailable",
        });
      } finally {
        releaseAdmission?.();
        deadline.dispose();
      }
    },
  };
}
