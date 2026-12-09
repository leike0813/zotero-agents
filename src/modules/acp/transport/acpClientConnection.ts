import {
  ACP_AGENT_METHODS,
  ACP_CANCEL_REQUEST_METHOD,
  ACP_CLIENT_METHODS,
  type AcpInitializeRequest,
  type AcpInitializeResponse,
  type AcpSessionConfigOption,
  type JsonRpcErrorObject,
  type JsonRpcId,
  type JsonRpcMessage,
  type JsonRpcNotification,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type NewSessionResponse,
  type SessionAttachResponse,
  RequestError,
  type RequestPermissionRequest,
  type RequestPermissionOutcome,
  type SessionNotification,
  isJsonRpcNotification,
  isJsonRpcRequest,
  isJsonRpcResponse,
} from "../../acpProtocol";
import { isDebugModeEnabled } from "../../debugMode";
import {
  createCancellationController,
  type CancellationController,
  type CancellationSignal,
} from "../../../utils/wait";
import type { AcpElicitationResponse } from "./acpElicitation";
import { incrementAcpRuntimeMetric } from "../diagnostics/acpRuntimePerformanceProfiler";

type AcpMessageReader<T> = {
  read: () => Promise<{ done: boolean; value?: T }>;
  releaseLock: () => void;
};

type AcpMessageWriter<T> = {
  write: (value: T) => Promise<void>;
  close?: () => Promise<void>;
  abort?: (reason?: unknown) => Promise<void>;
  releaseLock: () => void;
};

type AcpMessageStream = {
  readable: {
    getReader: () => AcpMessageReader<unknown>;
  };
  writable: {
    getWriter: () => AcpMessageWriter<unknown>;
  };
};

type PendingResponse = {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  attachingSessionId?: string;
};

type IncomingRequest = {
  cancellation?: CancellationController;
  scope?: { sessionId?: string; requestId?: JsonRpcId };
};

export type AcpClientTraceEvent = {
  direction: "in" | "out";
  kind: "request" | "notification" | "response";
  id?: JsonRpcId;
  method?: string;
  errorCode?: number;
  errorMessage?: string;
};

export type AcpClientHandler = {
  requestPermission: (
    params: RequestPermissionRequest,
  ) => Promise<{ outcome: RequestPermissionOutcome }>;
  createElicitation?: (
    params: unknown,
    signal: CancellationSignal,
  ) => Promise<AcpElicitationResponse>;
  sessionUpdate: (params: SessionNotification) => Promise<void>;
  providerNotification?: (notification: JsonRpcNotification) => Promise<void>;
};

export type AcpClientConnectionCloseResult = {
  origin: "local" | "remote-eof" | "receive-error";
  reason?: unknown;
};

export class AcpClientConnection {
  private readonly pendingResponses = new Map<JsonRpcId, PendingResponse>();
  private readonly incomingRequests = new Map<JsonRpcId, IncomingRequest>();
  private readonly client: AcpClientHandler;
  private nextRequestId = 0;
  private writeQueue = Promise.resolve();
  private acceptingWrites = true;
  private closePromise: Promise<void> | null = null;
  private closedResolved = false;
  private closedResolver!: (result: AcpClientConnectionCloseResult) => void;
  readonly closed: Promise<AcpClientConnectionCloseResult>;

  constructor(
    toClient: (connection: AcpClientConnection) => AcpClientHandler,
    private readonly stream: AcpMessageStream,
    private readonly options?: {
      onTrace?: (event: AcpClientTraceEvent) => void | Promise<void>;
      performanceProfileRequestId?: string;
    },
  ) {
    this.client = toClient(this);
    this.closed = new Promise<AcpClientConnectionCloseResult>((resolve) => {
      this.closedResolver = resolve;
    });
    void this.receiveLoop();
  }

  private resolveClosed(result: AcpClientConnectionCloseResult) {
    if (this.closedResolved) {
      return;
    }
    this.closedResolved = true;
    this.acceptingWrites = false;
    for (const incoming of this.incomingRequests.values()) {
      incoming.cancellation?.abort();
    }
    this.incomingRequests.clear();
    const reason = result.reason;
    const closeError =
      reason instanceof Error
        ? reason
        : new Error(
            reason
              ? String(reason || "ACP connection closed")
              : "ACP connection closed",
          );
    for (const [, pending] of this.pendingResponses) {
      pending.reject(closeError);
    }
    this.pendingResponses.clear();
    this.closedResolver(result);
  }

  private async receiveLoop() {
    const reader = this.stream.readable.getReader();
    let failure: unknown = null;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        if (this.closedResolved) {
          break;
        }
        if (!value) {
          continue;
        }
        await this.processMessage(value as JsonRpcMessage);
      }
    } catch (error) {
      failure = error;
    } finally {
      reader.releaseLock();
      this.resolveClosed(
        failure
          ? { origin: "receive-error", reason: failure }
          : { origin: "remote-eof" },
      );
    }
  }

  private async processMessage(message: JsonRpcMessage) {
    this.traceMessage("in", message);
    if (isJsonRpcRequest(message)) {
      void this.respondToRequest(message).catch((error) => {
        this.resolveClosed({ origin: "receive-error", reason: error });
      });
      return;
    }
    if (isJsonRpcNotification(message)) {
      await this.tryHandleNotification(message);
      return;
    }
    if (isJsonRpcResponse(message)) {
      this.handleResponse(message);
    }
  }

  private async respondToRequest(request: JsonRpcRequest) {
    if (this.incomingRequests.has(request.id)) return;
    const incoming: IncomingRequest =
      request.method === ACP_CLIENT_METHODS.elicitation_create
        ? {
            scope: (request.params || {}) as IncomingRequest["scope"],
            cancellation: createCancellationController(),
          }
        : {};
    this.incomingRequests.set(request.id, incoming);
    try {
      const response = await this.tryHandleRequest(request, incoming);
      if (this.closedResolved) return;
      await this.sendMessage({
        jsonrpc: "2.0",
        id: request.id,
        ...response,
      });
    } finally {
      this.incomingRequests.delete(request.id);
    }
  }

  private async tryHandleRequest(
    request: JsonRpcRequest,
    incoming: IncomingRequest,
  ) {
    try {
      switch (request.method) {
        case ACP_CLIENT_METHODS.session_request_permission:
          return {
            result: await this.client.requestPermission(
              (request.params || {}) as RequestPermissionRequest,
            ),
          };
        case ACP_CLIENT_METHODS.elicitation_create: {
          const signal = incoming.cancellation?.signal;
          const scope = incoming.scope;
          if (
            !this.client.createElicitation ||
            !signal ||
            (scope?.requestId !== undefined &&
              !this.pendingResponses.has(scope.requestId))
          ) {
            throw RequestError.invalidParams();
          }
          return {
            result: await this.client.createElicitation(request.params, signal),
          };
        }
        default:
          throw RequestError.methodNotFound(request.method);
      }
    } catch (error) {
      return this.normalizeHandlerError(error);
    }
  }

  private async tryHandleNotification(notification: JsonRpcNotification) {
    try {
      switch (notification.method) {
        case ACP_CANCEL_REQUEST_METHOD: {
          const params = notification.params as
            | { requestId?: JsonRpcId }
            | undefined;
          if (params?.requestId !== undefined) {
            this.incomingRequests.get(params.requestId)?.cancellation?.abort();
          }
          return;
        }
        case ACP_CLIENT_METHODS.session_update:
          await this.client.sessionUpdate(
            (notification.params || {}) as SessionNotification,
          );
          return;
        default:
          await this.client.providerNotification?.(notification);
          return;
      }
    } catch (error) {
      console.error("ACP notification handling failed:", error);
    }
  }

  private normalizeHandlerError(error: unknown): { error: JsonRpcErrorObject } {
    if (error instanceof RequestError) {
      return error.toResult();
    }
    const detail =
      error instanceof Error
        ? error.message
        : String(error || "unknown error").trim();
    return RequestError.internalError(
      detail ? { details: detail } : undefined,
    ).toResult();
  }

  private handleResponse(response: JsonRpcResponse) {
    const pending = this.pendingResponses.get(response.id);
    if (!pending) {
      return;
    }
    this.pendingResponses.delete(response.id);
    for (const incoming of this.incomingRequests.values()) {
      if (incoming.scope?.requestId === response.id) {
        incoming.cancellation?.abort();
      }
    }
    if ("error" in response) {
      pending.reject(RequestError.fromJsonRpc(response.error));
      return;
    }
    pending.resolve(response.result);
  }

  private async sendMessage(message: JsonRpcMessage) {
    if (!this.acceptingWrites) {
      throw new Error("ACP connection is closing");
    }
    this.writeQueue = this.writeQueue.then(async () => {
      const writer = this.stream.writable.getWriter();
      try {
        this.traceMessage("out", message);
        await writer.write(message);
      } finally {
        writer.releaseLock();
      }
    });
    return this.writeQueue;
  }

  close() {
    if (this.closePromise) {
      return this.closePromise;
    }
    this.acceptingWrites = false;
    this.resolveClosed({
      origin: "local",
      reason: "ACP connection closed by client",
    });
    this.closePromise = (async () => {
      await Promise.race([
        this.writeQueue.catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 2_000)),
      ]);
      const writer = this.stream.writable.getWriter();
      try {
        if (typeof writer.close === "function") {
          await Promise.race([
            writer.close().catch(() => undefined),
            new Promise<void>((resolve) => setTimeout(resolve, 2_000)),
          ]);
        }
      } finally {
        writer.releaseLock();
      }
    })();
    return this.closePromise;
  }

  private traceMessage(direction: "in" | "out", message: JsonRpcMessage) {
    if (
      __acp_runtime_performance_profiler_enabled__ &&
      (typeof __debug_mode__ === "undefined"
        ? isDebugModeEnabled()
        : __debug_mode__)
    ) {
      incrementAcpRuntimeMetric(
        this.options?.performanceProfileRequestId,
        "jsonrpc_message",
        {
          updateClass: isJsonRpcRequest(message)
            ? "request"
            : isJsonRpcNotification(message)
              ? "notification"
              : isJsonRpcResponse(message)
                ? "response"
                : "other",
        },
      );
    }
    const onTrace = this.options?.onTrace;
    if (!onTrace) {
      return;
    }
    try {
      if (isJsonRpcRequest(message)) {
        void onTrace({
          direction,
          kind: "request",
          id: message.id,
          method: message.method,
        });
        return;
      }
      if (isJsonRpcNotification(message)) {
        void onTrace({
          direction,
          kind: "notification",
          method: message.method,
        });
        return;
      }
      if (isJsonRpcResponse(message)) {
        const error = "error" in message ? message.error : undefined;
        void onTrace({
          direction,
          kind: "response",
          id: message.id,
          errorCode: error?.code,
          errorMessage: error?.message,
        });
      }
    } catch {
      // Diagnostics hooks must never break protocol handling.
    }
  }

  private async sendRequest<TResponse>(
    method: string,
    params?: unknown,
    attachingSessionId?: string,
  ): Promise<TResponse> {
    if (!this.acceptingWrites) {
      throw new Error("ACP connection is closing");
    }
    const id = this.nextRequestId++;
    const response = new Promise<TResponse>((resolve, reject) => {
      this.pendingResponses.set(id, {
        attachingSessionId,
        resolve: (value) => resolve(value as TResponse),
        reject,
      });
    });
    try {
      await this.sendMessage({
        jsonrpc: "2.0",
        id,
        method,
        params,
      });
    } catch (error) {
      this.pendingResponses.delete(id);
      throw error;
    }
    return response;
  }

  private async sendNotification(method: string, params?: unknown) {
    await this.sendMessage({
      jsonrpc: "2.0",
      method,
      params,
    });
  }

  async initialize(params: AcpInitializeRequest) {
    const response = await this.sendRequest<AcpInitializeResponse>(
      ACP_AGENT_METHODS.initialize,
      params,
    );
    if (
      response?.protocolVersion !== undefined &&
      response.protocolVersion !== params.protocolVersion
    ) {
      throw new Error(
        `Unsupported ACP protocol version: ${String(response.protocolVersion)}`,
      );
    }
    return response;
  }

  isAttachingSession(sessionId: string) {
    return Array.from(this.pendingResponses.values()).some(
      (pending) => pending.attachingSessionId === sessionId,
    );
  }

  cancelSessionElicitations(sessionId: string) {
    for (const incoming of this.incomingRequests.values()) {
      if (incoming.scope?.sessionId === sessionId) {
        incoming.cancellation?.abort();
      }
    }
  }

  async newSession(params: {
    cwd: string;
    mcpServers: unknown[];
    _meta?: unknown;
  }) {
    return await this.sendRequest<NewSessionResponse>(
      ACP_AGENT_METHODS.session_new,
      params,
    );
  }

  async loadSession(params: {
    sessionId: string;
    cwd: string;
    mcpServers: unknown[];
    _meta?: unknown;
  }) {
    return await this.sendRequest<SessionAttachResponse>(
      ACP_AGENT_METHODS.session_load,
      params,
      params.sessionId,
    );
  }

  async resumeSession(params: {
    sessionId: string;
    cwd: string;
    mcpServers: unknown[];
    _meta?: unknown;
  }) {
    return await this.sendRequest<SessionAttachResponse>(
      ACP_AGENT_METHODS.session_resume,
      params,
      params.sessionId,
    );
  }

  async prompt(params: { sessionId: string; prompt: unknown }) {
    return await this.sendRequest<{ stopReason: string }>(
      ACP_AGENT_METHODS.session_prompt,
      params,
    );
  }

  async notifySessionCancel(params: { sessionId: string }) {
    try {
      await this.sendNotification(ACP_AGENT_METHODS.session_cancel, params);
    } finally {
      this.cancelSessionElicitations(params.sessionId);
    }
  }

  async setSessionMode(params: { sessionId: string; modeId: string }) {
    return await this.sendRequest<Record<string, never>>(
      ACP_AGENT_METHODS.session_set_mode,
      params,
    );
  }

  async setSessionModel(params: { sessionId: string; modelId: string }) {
    return await this.sendRequest<Record<string, never>>(
      ACP_AGENT_METHODS.session_set_model,
      params,
    );
  }

  async setSessionConfigOption(params: {
    sessionId: string;
    configId: string;
    value: string;
  }) {
    return await this.sendRequest<{
      configOptions?: AcpSessionConfigOption[] | null;
    }>(ACP_AGENT_METHODS.session_set_config_option, params);
  }

  async authenticate(params: { methodId: string }) {
    return await this.sendRequest<Record<string, never>>(
      ACP_AGENT_METHODS.authenticate,
      params,
    );
  }
}
