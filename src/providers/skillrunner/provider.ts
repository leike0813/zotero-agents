import {
  DEFAULT_BACKEND_TYPE,
  DEFAULT_REQUEST_KIND_BY_BACKEND_TYPE,
  SKILLRUNNER_SEQUENCE_REQUEST_KIND,
} from "../../config/defaults";
import type { BackendInstance } from "../../backends/types";
import type {
  ProviderExecutionResult,
  SkillRunnerHttpStepsRequest,
  SkillRunnerJobRequestV1,
} from "../contracts";
import type {
  Provider,
  ProviderOrchestrationContext,
  ProviderProgressEvent,
  ProviderSupportsArgs,
} from "../types";
import { appendRuntimeLog } from "../../modules/runtimeLogManager";
import { resolveBackendManagementAuth } from "../../backends/managementAuth";
import {
  assertSkillRunnerBackendSupportsProtocol,
  resolveRequiredSkillRunnerProtocolForExecution,
  resolveSkillRunnerBackendCapabilities,
} from "../../modules/skillRunner/connection/skillRunnerHandshake";
import {
  isSkillRunnerProtocolSupported,
  listSupportedSkillRunnerProtocols,
  SKILLRUNNER_JOB_PROTOCOL,
  SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
} from "../../modules/skillRunner/connection/skillRunnerHandshakeProtocol";
import {
  prepareSkillRunnerWorkflowDelivery,
  settleSkillRunnerWorkflowDelivery,
} from "./workflowDelivery";
import {
  getDefaultSkillRunnerEngine,
  getSkillRunnerCanonicalProviderId,
  isSkillRunnerProviderScopedEngine,
  listSkillRunnerEngines,
  listSkillRunnerModelEffortOptions,
  listSkillRunnerModelOptions,
  listSkillRunnerModelOptionsForProvider,
  listSkillRunnerModelProviders,
  normalizeSkillRunnerEffort,
  normalizeSkillRunnerModelForProvider,
  normalizeSkillRunnerModel,
  resolveSkillRunnerModelNameForProvider,
  splitSkillRunnerModelSpec,
} from "./modelCatalog";
import { isSkillRunnerInteractiveAutoReplyEnabled } from "../../modules/skillRunner/run/skillRunnerInteractiveAutoReply";
import { SkillRunnerClient } from "./client";
import { SkillRunnerManagementClient } from "./managementClient";
import { ensureManagedLocalRuntimeForBackend } from "../../modules/skillRunner/runtime/skillRunnerLocalRuntimeManager";

function toBackendCatalogScope(backend?: BackendInstance) {
  return backend &&
    typeof backend.id === "string" &&
    typeof backend.baseUrl === "string"
    ? {
        backendId: backend.id,
        baseUrl: backend.baseUrl,
      }
    : undefined;
}

function normalizeNoCache(value: unknown) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.toLowerCase());
  }
  return false;
}

function normalizeBooleanOption(value: unknown) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (!normalized) {
      return false;
    }
    if (["1", "true", "yes", "on"].includes(normalized)) {
      return true;
    }
    if (["0", "false", "no", "off"].includes(normalized)) {
      return false;
    }
  }
  return false;
}

function normalizePositiveInteger(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) {
    return undefined;
  }
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    return undefined;
  }
  return parsed;
}

function normalizeNonNegativeInteger(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) {
    return undefined;
  }
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
    return undefined;
  }
  return parsed;
}

export class SkillRunnerProvider implements Provider {
  readonly id = "skillrunner";

  private readonly staticClient?: SkillRunnerClient;

  constructor(args?: { baseUrl: string }) {
    if (args?.baseUrl) {
      this.staticClient = new SkillRunnerClient({ baseUrl: args.baseUrl });
    }
  }

  supports(args: ProviderSupportsArgs) {
    return (
      args.backend.type === DEFAULT_BACKEND_TYPE &&
      (args.requestKind ===
        DEFAULT_REQUEST_KIND_BY_BACKEND_TYPE[DEFAULT_BACKEND_TYPE] ||
        args.requestKind === SKILLRUNNER_SEQUENCE_REQUEST_KIND)
    );
  }

  supportsRequestKind(requestKind: string) {
    return (
      requestKind ===
        DEFAULT_REQUEST_KIND_BY_BACKEND_TYPE[DEFAULT_BACKEND_TYPE] ||
      requestKind === SKILLRUNNER_SEQUENCE_REQUEST_KIND
    );
  }

  getRuntimeOptionSchema() {
    const defaultEngine = getDefaultSkillRunnerEngine() || "gemini";
    const defaultModelProvider =
      getSkillRunnerCanonicalProviderId(defaultEngine) || "";
    return {
      engine: {
        type: "string" as const,
        retention: "backend" as const,
        title: "Engine",
        description: "Skill-Runner execution engine.",
        default: defaultEngine,
        enum: listSkillRunnerEngines(),
      },
      provider_id: {
        type: "string" as const,
        retention: "backend" as const,
        title: "Model Provider",
        description:
          "Model provider for the selected engine. Model-provider-aware engines require an explicit model provider.",
        default: defaultModelProvider,
      },
      model: {
        type: "string" as const,
        retention: "backend" as const,
        title: "Model",
        description: "Optional model override for selected engine.",
        default: "",
      },
      effort: {
        type: "string" as const,
        retention: "backend" as const,
        title: "Effort",
        description:
          "Reasoning effort for the selected model. Unsupported models stay on default.",
        default: "default",
      },
      no_cache: {
        type: "boolean" as const,
        retention: "workflow" as const,
        title: "Bypass Cache",
        description: "When true, force backend execution without cache.",
        default: false,
      },
      interactive_auto_reply: {
        type: "boolean" as const,
        retention: "workflow" as const,
        title: "Auto Reply",
        description:
          "Interactive mode only. Automatically continue after waiting timeout.",
        default: false,
      },
      interactive_reply_timeout_sec: {
        type: "number" as const,
        retention: "workflow" as const,
        title: "Auto Reply Timeout (sec)",
        description:
          "Interactive auto reply timeout in seconds. Empty means backend default.",
      },
      hard_timeout_seconds: {
        type: "number" as const,
        retention: "workflow" as const,
        title: "Job Timeout (sec)",
        description:
          "Optional positive integer timeout in seconds. Empty means backend default.",
        placeholder:
          "Leave empty to use default; 20 min if skill has no default.",
      },
    };
  }

  getRuntimeOptionEnumValues(args: {
    key: string;
    options: Record<string, unknown>;
    backend?: BackendInstance;
  }) {
    const backendContext =
      args.backend &&
      typeof args.backend.id === "string" &&
      typeof args.backend.baseUrl === "string"
        ? {
            backendId: args.backend.id,
            baseUrl: args.backend.baseUrl,
          }
        : undefined;
    if (args.key === "engine") {
      return listSkillRunnerEngines(backendContext);
    }
    const rawEngine = args.options.engine;
    const normalizedEngine =
      typeof rawEngine === "string" && rawEngine.trim()
        ? rawEngine.trim()
        : getDefaultSkillRunnerEngine();
    if (args.key === "provider_id") {
      if (
        !isSkillRunnerProviderScopedEngine(normalizedEngine, backendContext)
      ) {
        return [];
      }
      return listSkillRunnerModelProviders(normalizedEngine, backendContext);
    }
    if (args.key === "model") {
      if (isSkillRunnerProviderScopedEngine(normalizedEngine, backendContext)) {
        const modelProviderRaw = String(
          args.options.provider_id || args.options.model_provider || "",
        ).trim();
        const modelProvider = modelProviderRaw;
        if (!modelProvider) {
          return [];
        }
        return listSkillRunnerModelOptionsForProvider(
          normalizedEngine,
          modelProvider,
          backendContext,
        ).map((entry) => entry.value);
      }
      return listSkillRunnerModelOptions(normalizedEngine, backendContext).map(
        (entry) => entry.value,
      );
    }
    if (args.key === "effort") {
      const providerId = isSkillRunnerProviderScopedEngine(
        normalizedEngine,
        backendContext,
      )
        ? String(
            args.options.provider_id || args.options.model_provider || "",
          ).trim()
        : getSkillRunnerCanonicalProviderId(normalizedEngine);
      return listSkillRunnerModelEffortOptions({
        engine: normalizedEngine,
        provider: providerId,
        model: String(args.options.model || "").trim(),
        scope: backendContext,
      });
    }
    return [];
  }

  normalizeRuntimeOptions(options: unknown, backend?: BackendInstance) {
    const source =
      options && typeof options === "object" && !Array.isArray(options)
        ? (options as Record<string, unknown>)
        : {};
    const rawEngine = source.engine;
    const rawProviderId = source.provider_id;
    const rawLegacyModelProvider = source.model_provider;
    const rawModel = source.model;
    const rawEffort = source.effort;
    const rawNoCache = source.no_cache;
    const rawInteractiveAutoReply = source.interactive_auto_reply;
    const rawInteractiveReplyTimeout = source.interactive_reply_timeout_sec;
    const rawHardTimeoutSeconds = source.hard_timeout_seconds;
    const normalizedEngine =
      typeof rawEngine === "string" && rawEngine.trim()
        ? rawEngine.trim()
        : getDefaultSkillRunnerEngine() || "gemini";
    const backendContext = toBackendCatalogScope(backend);
    const rawModelText = String(rawModel || "").trim();
    const parsedRawModel = rawModelText
      ? splitSkillRunnerModelSpec(rawModelText)
      : null;
    const providerCandidates = listSkillRunnerModelProviders(
      normalizedEngine,
      backendContext,
    );
    const explicitProvider =
      typeof rawProviderId === "string"
        ? rawProviderId.trim()
        : typeof rawLegacyModelProvider === "string"
          ? rawLegacyModelProvider.trim()
          : "";
    const isProviderScoped = isSkillRunnerProviderScopedEngine(
      normalizedEngine,
      backendContext,
    );
    const hasExplicitProvider =
      isProviderScoped &&
      !!explicitProvider &&
      providerCandidates.includes(explicitProvider);
    let normalizedProviderId = isProviderScoped
      ? (explicitProvider && providerCandidates.includes(explicitProvider)
          ? explicitProvider
          : "") ||
        (parsedRawModel &&
        parsedRawModel.provider &&
        providerCandidates.includes(parsedRawModel.provider)
          ? parsedRawModel.provider
          : "")
      : getSkillRunnerCanonicalProviderId(normalizedEngine) ||
        explicitProvider ||
        String(parsedRawModel?.provider || "").trim();

    let normalizedModel = "";
    if (isProviderScoped) {
      const rawModelName = parsedRawModel ? parsedRawModel.model : rawModelText;
      if (normalizedProviderId && rawModelName) {
        normalizedModel =
          normalizeSkillRunnerModelForProvider({
            engine: normalizedEngine,
            provider: normalizedProviderId,
            model: rawModelName,
            scope: backendContext,
          }) ||
          resolveSkillRunnerModelNameForProvider({
            engine: normalizedEngine,
            provider: normalizedProviderId,
            model: rawModelText,
            scope: backendContext,
          });
      }
      if (!normalizedModel && parsedRawModel) {
        if (!hasExplicitProvider) {
          normalizedProviderId =
            (parsedRawModel.provider &&
            providerCandidates.includes(parsedRawModel.provider)
              ? parsedRawModel.provider
              : "") || normalizedProviderId;
        }
        if (normalizedProviderId) {
          normalizedModel =
            normalizeSkillRunnerModelForProvider({
              engine: normalizedEngine,
              provider: normalizedProviderId,
              model: parsedRawModel.model,
              scope: backendContext,
            }) || parsedRawModel.model;
        }
      }
    } else {
      normalizedModel = normalizeSkillRunnerModel(
        normalizedEngine,
        parsedRawModel ? parsedRawModel.model : rawModel,
        backendContext,
      );
    }
    const normalizedEffort = normalizeSkillRunnerEffort({
      engine: normalizedEngine,
      provider: normalizedProviderId,
      model: normalizedModel,
      effort:
        rawEffort ??
        (parsedRawModel && parsedRawModel.effort
          ? parsedRawModel.effort
          : "default"),
      scope: backendContext,
    });

    const normalizedNoCache = normalizeNoCache(rawNoCache);
    const normalizedInteractiveAutoReply =
      isSkillRunnerInteractiveAutoReplyEnabled()
        ? normalizeBooleanOption(rawInteractiveAutoReply)
        : undefined;
    const normalizedInteractiveReplyTimeout =
      isSkillRunnerInteractiveAutoReplyEnabled() &&
      normalizedInteractiveAutoReply === true
        ? normalizeNonNegativeInteger(rawInteractiveReplyTimeout)
        : undefined;
    const normalizedHardTimeout = normalizePositiveInteger(
      rawHardTimeoutSeconds,
    );
    if (typeof rawNoCache === "boolean") {
      return {
        engine: normalizedEngine,
        provider_id: normalizedProviderId,
        model: normalizedModel,
        effort: normalizedEffort,
        no_cache: normalizedNoCache,
        ...(typeof normalizedInteractiveAutoReply === "boolean"
          ? { interactive_auto_reply: normalizedInteractiveAutoReply }
          : {}),
        ...(typeof normalizedInteractiveReplyTimeout === "number"
          ? { interactive_reply_timeout_sec: normalizedInteractiveReplyTimeout }
          : {}),
        ...(typeof normalizedHardTimeout === "number"
          ? { hard_timeout_seconds: normalizedHardTimeout }
          : {}),
      };
    }
    if (typeof rawNoCache === "string") {
      return {
        engine: normalizedEngine,
        provider_id: normalizedProviderId,
        model: normalizedModel,
        effort: normalizedEffort,
        no_cache: normalizedNoCache,
        ...(typeof normalizedInteractiveAutoReply === "boolean"
          ? { interactive_auto_reply: normalizedInteractiveAutoReply }
          : {}),
        ...(typeof normalizedInteractiveReplyTimeout === "number"
          ? { interactive_reply_timeout_sec: normalizedInteractiveReplyTimeout }
          : {}),
        ...(typeof normalizedHardTimeout === "number"
          ? { hard_timeout_seconds: normalizedHardTimeout }
          : {}),
      };
    }
    return {
      engine: normalizedEngine,
      provider_id: normalizedProviderId,
      model: normalizedModel,
      effort: normalizedEffort,
      no_cache: normalizedNoCache,
      ...(typeof normalizedInteractiveAutoReply === "boolean"
        ? { interactive_auto_reply: normalizedInteractiveAutoReply }
        : {}),
      ...(typeof normalizedInteractiveReplyTimeout === "number"
        ? { interactive_reply_timeout_sec: normalizedInteractiveReplyTimeout }
        : {}),
      ...(typeof normalizedHardTimeout === "number"
        ? { hard_timeout_seconds: normalizedHardTimeout }
        : {}),
    };
  }

  private resolveBackend(args: { backend?: BackendInstance }) {
    if (args.backend) {
      return args.backend;
    }
    if (this.staticClient) {
      return null;
    }
    throw new Error(
      "SkillRunnerProvider requires backend config when baseUrl is not provided in constructor",
    );
  }

  async execute(args: {
    requestKind: string;
    request: unknown;
    backend?: BackendInstance;
    providerOptions?: Record<string, unknown>;
    onProgress?: (event: ProviderProgressEvent) => void;
    orchestrationContext?: ProviderOrchestrationContext;
  }): Promise<ProviderExecutionResult> {
    const backend = this.resolveBackend(args);
    if (
      !backend &&
      args.orchestrationContext?.requireSkillRunnerWorkflowDelivery
    )
      throw new Error(
        "SkillRunner workflow delivery requires a negotiated backend",
      );
    if (backend && !this.supports({ requestKind: args.requestKind, backend })) {
      throw new Error(
        `Unsupported request kind/backend for SkillRunner: requestKind=${args.requestKind}, backendType=${backend.type}`,
      );
    }
    if (!backend && !this.supportsRequestKind(args.requestKind)) {
      throw new Error(
        `Unsupported request kind for SkillRunner: ${args.requestKind}`,
      );
    }
    const normalizedProviderOptions: Record<string, unknown> =
      this.normalizeRuntimeOptions(
        args.providerOptions || {},
        backend || undefined,
      );
    const backendId = backend?.id;
    const backendType = backend?.type || "skillrunner";
    for (const [optionKey, requested] of Object.entries(
      args.providerOptions || {},
    )) {
      const applied = normalizedProviderOptions[optionKey];
      const allowedValues =
        this.getRuntimeOptionEnumValues({
          key: optionKey,
          options: args.providerOptions || {},
          backend: backend || undefined,
        }) || [];
      if (
        !Object.prototype.hasOwnProperty.call(
          normalizedProviderOptions,
          optionKey,
        ) ||
        (typeof requested === "string" &&
          requested.trim() &&
          allowedValues.length > 0 &&
          !allowedValues.includes(requested)) ||
        (typeof requested === "string" &&
          requested.trim() &&
          typeof applied === "string" &&
          (!applied.trim() ||
            (["engine", "provider_id", "model", "effort"].includes(optionKey) &&
              applied !== requested)))
      ) {
        appendRuntimeLog({
          level: "error",
          scope: "provider",
          backendId,
          backendType,
          providerId: this.id,
          component: "skillrunner-provider",
          operation: "execute",
          phase: "terminal",
          stage: "provider-profile-option-rejected",
          message: "skillrunner provider profile option was rejected",
          details: {
            optionKey,
            reasonCode: "provider_profile_option_unavailable",
          },
        });
        const error = new Error(
          `Provider profile option is unavailable: ${optionKey}`,
        );
        (error as { code?: string }).code =
          "provider_profile_option_unavailable";
        throw error;
      }
    }
    let managed:
      | Awaited<ReturnType<typeof prepareSkillRunnerWorkflowDelivery>>
      | undefined;
    if (backend && backend.type === "skillrunner") {
      const ensureResult = await ensureManagedLocalRuntimeForBackend(
        backend.id,
      );
      if (!ensureResult.ok) {
        throw new Error(
          `managed local runtime ensure failed: ${ensureResult.message}`,
        );
      }
      const requiredProtocol = resolveRequiredSkillRunnerProtocolForExecution({
        requestKind: args.requestKind,
      });
      const managementClient = new SkillRunnerManagementClient({
        baseUrl: backend.baseUrl,
        backendId: backend.id,
        getManagementAuth: () => resolveBackendManagementAuth(backend),
      });
      const capabilities = await resolveSkillRunnerBackendCapabilities({
        backend,
        client: managementClient,
        refresh: !!(
          args.orchestrationContext?.prepareWorkflowExecution ||
          args.orchestrationContext?.requireSkillRunnerWorkflowDelivery
        ),
        requestOptions: {
          lane: "submit",
        },
      });
      appendRuntimeLog({
        level: "info",
        scope: "provider",
        backendId,
        backendType,
        providerId: this.id,
        component: "skillrunner-provider",
        operation: "handshake",
        phase: "terminal",
        stage: "skillrunner-handshake-resolved",
        message: "skillrunner handshake resolved",
        details: {
          source: capabilities.source,
          backendVersion: capabilities.backend?.version,
          supportedProtocols: listSupportedSkillRunnerProtocols(capabilities),
          requiredProtocol,
        },
      });
      assertSkillRunnerBackendSupportsProtocol({
        backend,
        capabilities,
        protocolId: requiredProtocol,
      });
      const context = args.orchestrationContext;
      const isWorkflowJob =
        args.requestKind === SKILLRUNNER_JOB_PROTOCOL &&
        (args.request as { kind?: unknown } | null)?.kind ===
          SKILLRUNNER_JOB_PROTOCOL;
      if (context?.requireSkillRunnerWorkflowDelivery) {
        assertSkillRunnerBackendSupportsProtocol({
          backend,
          capabilities,
          protocolId: SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
        });
        if (!context.prepareWorkflowExecution || !isWorkflowJob) {
          throw new Error(
            "SkillRunner workflow delivery requires a local workflow assignment",
          );
        }
      }
      if (
        context?.prepareWorkflowExecution &&
        isWorkflowJob &&
        isSkillRunnerProtocolSupported({
          capabilities,
          protocolId: SKILLRUNNER_WORKFLOW_DELIVERY_PROTOCOL,
        })
      ) {
        managed = await prepareSkillRunnerWorkflowDelivery(
          args.request as SkillRunnerJobRequestV1,
          backend,
          context,
        );
      }
    }
    appendRuntimeLog({
      level: "info",
      scope: "provider",
      backendId,
      backendType,
      providerId: this.id,
      component: "skillrunner-provider",
      operation: "execute",
      phase: "start",
      stage: "provider-execute-start",
      message: "skillrunner provider execute started",
      details: {
        requestKind: args.requestKind,
        engine: normalizedProviderOptions.engine,
        provider_id: normalizedProviderOptions.provider_id,
        model: normalizedProviderOptions.model,
      },
    });
    for (const optionKey of Object.keys(args.providerOptions || {})) {
      appendRuntimeLog({
        level: "info",
        scope: "provider",
        backendId,
        backendType,
        providerId: this.id,
        component: "skillrunner-provider",
        operation: "execute",
        phase: "start",
        stage: "provider-profile-option-applied",
        message: "skillrunner provider profile option was applied",
        details: { optionKey },
      });
    }
    const client =
      (!managed && this.staticClient) ||
      new SkillRunnerClient({
        baseUrl: backend!.baseUrl,
        backendId,
      });
    let created = false;
    try {
      let result: ProviderExecutionResult;
      if (
        args.request &&
        typeof args.request === "object" &&
        (args.request as { kind?: unknown }).kind === "http.steps"
      ) {
        result = await client.executeHttpSteps(
          args.request as SkillRunnerHttpStepsRequest,
          {
            onProgress: args.onProgress,
          },
        );
      } else {
        const request =
          managed?.request ?? (args.request as SkillRunnerJobRequestV1);
        if (request.kind !== "skillrunner.job.v1") {
          throw new Error(
            `Unsupported skillrunner request payload kind: ${String(request.kind || "")}`,
          );
        }
        result = await client.executeSkillRunnerJob(
          request,
          normalizedProviderOptions,
          {
            onProgress: (event) => {
              if (event.type === "request-created") created = true;
              args.onProgress?.(event);
            },
            workflowDelivery:
              managed &&
              ((snapshot) =>
                settleSkillRunnerWorkflowDelivery({
                  ...snapshot,
                  runKey: managed.runKey,
                  executionRef: managed.executionRef,
                })),
          },
        );
      }
      appendRuntimeLog({
        level: "info",
        scope: "provider",
        backendId,
        backendType,
        providerId: this.id,
        requestId: String(result.requestId || "").trim() || undefined,
        component: "skillrunner-provider",
        operation: "execute",
        phase: result.status === "deferred" ? "deferred" : "terminal",
        stage: "provider-execute-succeeded",
        message: "skillrunner provider execute succeeded",
        details: {
          status: result.status,
          fetchType: result.fetchType,
          backendStatus: (result as { backendStatus?: unknown }).backendStatus,
        },
      });
      return result;
    } catch (error) {
      if (managed && !created) await managed.revoke?.();
      appendRuntimeLog({
        level: "error",
        scope: "provider",
        backendId,
        backendType,
        providerId: this.id,
        component: "skillrunner-provider",
        operation: "execute",
        phase: "terminal",
        stage: "provider-execute-failed",
        message: "skillrunner provider execute failed",
        error,
      });
      throw error;
    }
  }
}
