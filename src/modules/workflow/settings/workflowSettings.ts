import {
  resolveBackendForWorkflow,
  listBackendsForProvider,
  listBackendsForWorkflow,
} from "../../../backends/registry";
import type { BackendInstance } from "../../../backends/types";
import { compatibleBackendTypesForManifest } from "../../../workflows/manifestContract";
import { resolveBackendDisplayName } from "../../../backends/displayName";
import * as piConfiguration from "../../piProviderConfiguration";
import {
  resolveProvider,
  resolveProviderById,
  normalizeProviderRuntimeOptions,
} from "../../../providers/registry";
import {
  isSkillRunnerProviderScopedEngine,
  resolveSkillRunnerModelNameForProvider,
  splitSkillRunnerModelSpec,
} from "../../../providers/skillrunner/modelCatalog";
import {
  projectAcpProviderModelOptionsForUi,
  resolveAcpModelProviderForSelection,
} from "../../acp/chat/acpModelOptionFolding";
import {
  resolveAcpReasoningCatalog,
  ACP_RUNTIME_OPTIONS_CACHE_TTL_MS,
} from "../../acp/chat/acpReasoningCatalog";
import { validateProviderOptionsForBackend } from "../../../providers/profile";
import type { LoadedWorkflow } from "../../../workflows/types";
import {
  localizeWorkflowLabel,
  localizeWorkflowParameters,
} from "../../../workflows/localization";
import { getLoadedWorkflowEntries } from "../catalog/workflowRuntime";
import { getPref, setPref } from "../../../utils/prefs";
import { resolveWorkflowRequestKind } from "../catalog/workflowRequestKind";
import {
  ACP_BACKEND_TYPE,
  BUILTIN_PI_BACKEND_ID,
  BUILTIN_PI_BACKEND_TYPE,
  ACP_SKILL_RUN_REQUEST_KIND,
  BACKEND_TYPES,
  PASS_THROUGH_BACKEND_TYPE,
  SKILLRUNNER_SEQUENCE_REQUEST_KIND,
} from "../../../config/defaults";
import { isAcpBackendConnectionTestPassed } from "../../../backends/identity";
import {
  type WorkflowExecutionOptions,
  type WorkflowSettingsRecord,
  assertRequiredWorkflowParameters,
  listMissingRequiredWorkflowParameters,
  mergeExecutionOptions,
  rebaseProviderOptionsForBackendChange,
  normalizeWorkflowParamsBySchema,
  parseSettingsRecord,
  serializeSettingsRecord,
} from "./workflowSettingsDomain";
import {
  applyExecutionWorkflowParamsNormalizer,
  applyPersistedWorkflowSettingsNormalizer,
} from "./workflowSettingsNormalizer";
import { resolveWorkflowParameterOptionsSource } from "./workflowParameterOptions";
import {
  AUTO_APPROVE_ZOTERO_WRITES_PARAM,
  buildWorkflowRunOptionsForUi,
  normalizeWorkflowRunOptions,
  workflowAllowsWriteApprovalBypass,
  type WorkflowRunOptions,
} from "../../../workflows/zoteroHostAccessOptions";
import { isSkillRunnerInteractiveAutoReplyEnabled } from "../../skillRunner/run/skillRunnerInteractiveAutoReply";
import { getStringOrFallback } from "../../../utils/locale";
import {
  localizeProviderRuntimeOptionText,
  localizeWorkflowRunOptionText,
} from "./workflowSettingsOptionLocalization";
import {
  WORKFLOW_MODEL_PROVIDER_MODEL_KEYS,
  type DashboardWorkflowSchemaEntry,
  type DashboardWorkflowSettingsDescriptor,
  type DashboardWorkflowSettingsProfile,
} from "../../../shared/dashboardWireContract";

const WORKFLOW_SETTINGS_PREF_KEY = "workflowSettingsJson";

type WorkflowExecutionContext = {
  backend: BackendInstance;
  requestKind: string;
  workflowParams: Record<string, unknown>;
  providerOptions: Record<string, unknown>;
  runOptions: WorkflowRunOptions;
  hostOptions: WorkflowExecutionOptions["hostOptions"];
  providerId: string;
  sourceWindow?: unknown;
};

type WorkflowSettingsSchemaEntry = DashboardWorkflowSchemaEntry;

export type WorkflowProviderOptionsChange = {
  backendId?: string;
  source: Record<string, unknown>;
  rebased: Record<string, unknown>;
};

export function reconcileWorkflowProviderOptionsChange(args: {
  backendId?: string;
  options?: Record<string, unknown>;
  changedKey?: string;
  pending?: WorkflowProviderOptionsChange;
}) {
  const values = { ...args.options };
  const pending = args.pending;
  if (!pending || pending.backendId !== args.backendId) return values;
  for (const key of new Set([
    ...Object.keys(pending.source),
    ...Object.keys(pending.rebased),
  ])) {
    if (key === args.changedKey || values[key] !== pending.source[key])
      continue;
    if (Object.prototype.hasOwnProperty.call(pending.rebased, key))
      values[key] = pending.rebased[key];
    else delete values[key];
  }
  return values;
}

export function rebaseWorkflowProviderOptionsForModelProviderChange(args: {
  workflow: LoadedWorkflow;
  backendId?: string;
  options?: Record<string, unknown>;
  candidateBackends: BackendInstance[];
  changedSection: string;
  changedKey: string;
  origin: "choice" | "text";
}) {
  const next = { ...args.options };
  if (args.origin !== "choice" || args.changedSection !== "providerOptions") {
    return next;
  }
  const backend = args.candidateBackends.find(
    (entry) => entry.id === args.backendId,
  );
  if (!backend) return next;
  const providerId = resolveProviderIdForBackend({
    workflow: args.workflow,
    backend,
  });
  if (providerId === BUILTIN_PI_BACKEND_TYPE) {
    if (args.changedKey === "piConnectionId") {
      delete next.piReasoning;
      const connectionId = String(next.piConnectionId || "").trim();
      if (!connectionId) {
        delete next.piConnectionId;
        delete next.piConfigurationId;
      } else {
        const first = piWorkflowChoices(next).connections.find(
          (entry) => entry.id === connectionId,
        )?.models[0];
        if (first) next.piConfigurationId = first.id;
        else delete next.piConfigurationId;
      }
      return next;
    }
    if (args.changedKey === "piConfigurationId") {
      delete next.piReasoning;
      const configurationId = String(next.piConfigurationId || "").trim();
      if (!configurationId) {
        delete next.piConfigurationId;
        delete next.piConnectionId;
      } else if (next.piConnectionId) {
        const matched = piWorkflowChoices(next).models.find(
          (entry) => entry.id === configurationId,
        );
        if (matched) next.piConnectionId = matched.connectionId;
      }
      return next;
    }
  }
  const modelKey =
    (providerId === ACP_BACKEND_TYPE &&
      args.changedKey === "acpModelProvider") ||
    (providerId === "skillrunner" && args.changedKey === "provider_id")
      ? WORKFLOW_MODEL_PROVIDER_MODEL_KEYS[args.changedKey]
      : "";
  if (modelKey) {
    const provider = resolveProviderById(providerId);
    const first = provider.getRuntimeOptionEnumValues?.({
      key: modelKey,
      options: next,
      backend,
    })?.[0];
    if (first !== undefined) next[modelKey] = first;
    else delete next[modelKey];
  }
  if (
    providerId === ACP_BACKEND_TYPE &&
    (modelKey || ["acpModelId", "acpModeId"].includes(args.changedKey))
  ) {
    const reasoning = resolveAcpReasoningCatalog({ backend, options: next });
    if (
      !reasoning.reasoningEfforts.some(
        (entry) => entry.id === next.acpReasoningEffort,
      )
    )
      delete next.acpReasoningEffort;
  }
  return next;
}

export function rebaseWorkflowProviderOptionsForBackendChange(args: {
  workflow: LoadedWorkflow;
  previousBackendId?: string;
  nextBackendId?: string;
  options?: Record<string, unknown>;
  previousOptions?: Record<string, unknown>;
  candidateBackends: BackendInstance[];
  backendSelections?: Map<string, Record<string, unknown>>;
}) {
  const nextBackendId = String(args.nextBackendId || "").trim();
  const nextBackend = args.candidateBackends.find(
    (backend) => String(backend.id || "").trim() === nextBackendId,
  );
  const providerId = resolveProviderIdForBackend({
    workflow: args.workflow,
    backend: nextBackend,
  });
  const provider = resolveProviderById(providerId);
  const targetSchema = provider.getRuntimeOptionSchema?.() || {};
  const previousBackend = args.candidateBackends.find(
    (backend) => backend.id === args.previousBackendId,
  );
  if (previousBackend && args.previousBackendId !== nextBackendId) {
    const previousProvider = resolveProviderById(
      resolveProviderIdForBackend({
        workflow: args.workflow,
        backend: previousBackend,
      }),
    );
    const previousSchema = previousProvider.getRuntimeOptionSchema?.() || {};
    args.backendSelections?.set(
      previousBackend.id,
      Object.fromEntries(
        Object.entries(args.previousOptions || args.options || {}).filter(
          ([key]) => previousSchema[key]?.retention === "backend",
        ),
      ),
    );
  }
  const rebased = rebaseProviderOptionsForBackendChange({
    previousBackendId: args.previousBackendId,
    nextBackendId,
    targetSchema,
    options: args.options,
  });
  const remembered = args.backendSelections?.get(nextBackendId);
  const restored = { ...rebased };
  for (const [key, value] of Object.entries(remembered || {})) {
    if (targetSchema[key]?.retention === "backend") restored[key] = value;
  }
  for (const [key, entry] of Object.entries(targetSchema)) {
    const value = remembered?.[key];
    if (entry?.retention !== "backend") continue;
    const allowed =
      provider.getRuntimeOptionEnumValues?.({
        key,
        options: restored,
        backend: nextBackend,
      }) ||
      entry.enum ||
      [];
    if (
      typeof value === "string" &&
      (nextBackend?.type === BUILTIN_PI_BACKEND_TYPE || allowed.includes(value))
    )
      rebased[key] = value;
    else delete restored[key];
  }
  if (nextBackend?.type === "acp") {
    const reasoning = resolveAcpReasoningCatalog({
      backend: nextBackend,
      options: rebased,
    });
    if (
      !reasoning.reasoningEfforts.some(
        (entry) => entry.id === rebased.acpReasoningEffort,
      )
    )
      delete rebased.acpReasoningEffort;
  }
  return projectWorkflowProviderOptions({
    workflow: args.workflow,
    backend: nextBackend,
    options: rebased,
  });
}

type WorkflowSettingsProfileOption = DashboardWorkflowSettingsProfile;

export type WorkflowSettingsUiDescriptor = DashboardWorkflowSettingsDescriptor;

type WorkflowSettingsCacheEntry = {
  rawText: string;
  record: WorkflowSettingsRecord;
};

const workflowSettingsReadDiagnostics = {
  prefReadCount: 0,
  parseCount: 0,
  cacheHitCount: 0,
  cacheMissCount: 0,
  writeCount: 0,
};

let workflowSettingsCache: WorkflowSettingsCacheEntry | null = null;
let workflowSettingsRevision = 0;

function dynamicOptionsUnavailableReason(args: {
  key: string;
  title?: string;
  diagnostics?: Array<{ code: string; message: string }>;
}) {
  const label = String(args.title || args.key || "parameter").trim();
  const diagnostic = (args.diagnostics || [])
    .map((entry) => String(entry.message || entry.code || "").trim())
    .find(Boolean);
  if (diagnostic) {
    return `${label} options are unavailable: ${diagnostic}`;
  }
  return `No selectable options are available for ${label}.`;
}

function cloneJsonValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? {})) as T;
}

function cloneSettingsRecord(
  record: WorkflowSettingsRecord,
): WorkflowSettingsRecord {
  return cloneJsonValue(record);
}

function cloneExecutionOptions(
  options: WorkflowExecutionOptions | undefined,
): WorkflowExecutionOptions {
  return cloneJsonValue(options || {});
}

function readSettingsRecordCached(): WorkflowSettingsRecord {
  const rawText = String(getPref(WORKFLOW_SETTINGS_PREF_KEY) || "").trim();
  workflowSettingsReadDiagnostics.prefReadCount += 1;
  if (workflowSettingsCache?.rawText === rawText) {
    workflowSettingsReadDiagnostics.cacheHitCount += 1;
    return workflowSettingsCache.record;
  }
  workflowSettingsReadDiagnostics.cacheMissCount += 1;
  if (!rawText) {
    workflowSettingsCache = { rawText, record: {} };
    workflowSettingsRevision += 1;
    return {};
  }
  try {
    workflowSettingsReadDiagnostics.parseCount += 1;
    const record = parseSettingsRecord(JSON.parse(rawText));
    workflowSettingsCache = {
      rawText,
      record,
    };
    workflowSettingsRevision += 1;
    return record;
  } catch {
    workflowSettingsCache = { rawText, record: {} };
    workflowSettingsRevision += 1;
    return {};
  }
}

function readSettingsRecord(): WorkflowSettingsRecord {
  return cloneSettingsRecord(readSettingsRecordCached());
}

function writeSettingsRecord(record: WorkflowSettingsRecord) {
  const rawText = serializeSettingsRecord(record);
  setPref(WORKFLOW_SETTINGS_PREF_KEY, rawText);
  workflowSettingsReadDiagnostics.writeCount += 1;
  try {
    workflowSettingsCache = {
      rawText,
      record: parseSettingsRecord(JSON.parse(rawText)),
    };
  } catch {
    workflowSettingsCache = { rawText, record: {} };
  }
  workflowSettingsRevision += 1;
}

export function getWorkflowSettingsRevision() {
  readSettingsRecordCached();
  return workflowSettingsRevision;
}

export function getWorkflowSettingsReadDiagnosticsForTests() {
  return {
    ...workflowSettingsReadDiagnostics,
    revision: workflowSettingsRevision,
  };
}

export function resetWorkflowSettingsReadDiagnosticsForTests() {
  workflowSettingsReadDiagnostics.prefReadCount = 0;
  workflowSettingsReadDiagnostics.parseCount = 0;
  workflowSettingsReadDiagnostics.cacheHitCount = 0;
  workflowSettingsReadDiagnostics.cacheMissCount = 0;
  workflowSettingsReadDiagnostics.writeCount = 0;
  workflowSettingsRevision = 0;
  workflowSettingsCache = null;
}

function resolveProviderId(workflow: LoadedWorkflow) {
  const providerId = String(workflow.manifest.provider || "").trim();
  if (!providerId) {
    throw new Error(
      `Workflow ${workflow.manifest.id} does not declare provider`,
    );
  }
  return providerId;
}

function isSkillRunnerJobWorkflow(workflow: LoadedWorkflow) {
  return (
    String(workflow.manifest.request?.kind || "").trim() ===
    "skillrunner.job.v1"
  );
}

function isSkillRunnerSequenceWorkflow(workflow: LoadedWorkflow) {
  return (
    String(workflow.manifest.request?.kind || "").trim() ===
    SKILLRUNNER_SEQUENCE_REQUEST_KIND
  );
}

function isSkillRunnerContractWorkflow(workflow: LoadedWorkflow) {
  return (
    isSkillRunnerJobWorkflow(workflow) ||
    isSkillRunnerSequenceWorkflow(workflow)
  );
}

function resolveEffectiveRequestKindForBackend(args: {
  workflow: LoadedWorkflow;
  backend: BackendInstance;
}) {
  const declared = resolveWorkflowRequestKind(args.workflow, args.backend.type);
  if (
    declared === "skillrunner.job.v1" &&
    String(args.backend.type || "").trim() === ACP_BACKEND_TYPE
  ) {
    return ACP_SKILL_RUN_REQUEST_KIND;
  }
  return declared;
}

function resolveProviderIdForBackend(args: {
  workflow: LoadedWorkflow;
  backend?: BackendInstance;
}) {
  const backend = args.backend;
  if (!backend) {
    return resolveProviderId(args.workflow);
  }
  const requestKind = resolveEffectiveRequestKindForBackend({
    workflow: args.workflow,
    backend,
  });
  return resolveProvider({
    requestKind,
    backend,
  }).id;
}

function buildLocalBackendForProvider(providerId: string): BackendInstance {
  const normalizedProvider = String(providerId || "").trim();
  const backendType = (BACKEND_TYPES as readonly string[]).includes(
    normalizedProvider,
  )
    ? (normalizedProvider as BackendInstance["type"])
    : PASS_THROUGH_BACKEND_TYPE;
  return {
    id: `${backendType}-local`,
    type: backendType,
    baseUrl: `local://${backendType}`,
    auth: {
      kind: "none",
    },
  };
}

function assertWorkflowExecutionProviderSupported(providerIdRaw: string) {
  const providerId = String(providerIdRaw || "").trim();
  if (providerId === ACP_BACKEND_TYPE) {
    throw new Error(
      "ACP global chat is not available through workflow execution in phase 1",
    );
  }
}

function toStringEnum(values: unknown) {
  if (!Array.isArray(values)) {
    return [] as string[];
  }
  const normalized: string[] = [];
  for (const value of values) {
    if (typeof value === "string") {
      normalized.push(value);
    }
  }
  return normalized;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function resolveLoadedWorkflowById(workflowId: string): LoadedWorkflow | null {
  const normalizedWorkflowId = String(workflowId || "").trim();
  if (!normalizedWorkflowId) {
    return null;
  }
  return (
    getLoadedWorkflowEntries().find(
      (entry) => entry.manifest.id === normalizedWorkflowId,
    ) || null
  );
}

type SkillRunnerModeCapability = {
  applies: boolean;
  hasAuto: boolean;
  hasInteractive: boolean;
};

function resolveSkillRunnerModeCapability(
  workflow: LoadedWorkflow | null | undefined,
): SkillRunnerModeCapability {
  if (!workflow) {
    return { applies: false, hasAuto: false, hasInteractive: false };
  }
  const providerId = String(workflow.manifest.provider || "").trim();
  const requestKind = String(workflow.manifest.request?.kind || "").trim();
  if (
    providerId !== "skillrunner" &&
    requestKind !== "skillrunner.job.v1" &&
    requestKind !== SKILLRUNNER_SEQUENCE_REQUEST_KIND
  ) {
    return { applies: false, hasAuto: false, hasInteractive: false };
  }
  if (requestKind === SKILLRUNNER_SEQUENCE_REQUEST_KIND) {
    const steps = workflow.manifest.request?.sequence?.steps || [];
    if (!Array.isArray(steps) || steps.length === 0) {
      return { applies: true, hasAuto: false, hasInteractive: false };
    }
    const modes = Array.from(
      new Set(
        steps
          .map((step) =>
            String(step.mode || "")
              .trim()
              .toLowerCase(),
          )
          .filter((mode) => mode === "auto" || mode === "interactive"),
      ),
    );
    return {
      applies: true,
      hasAuto: modes.includes("auto"),
      hasInteractive: modes.includes("interactive"),
    };
  }
  const mode = String(workflow.manifest.request?.create?.mode || "")
    .trim()
    .toLowerCase();
  if (mode === "interactive") {
    return { applies: true, hasAuto: false, hasInteractive: true };
  }
  if (mode === "auto") {
    return { applies: true, hasAuto: true, hasInteractive: false };
  }
  return { applies: true, hasAuto: true, hasInteractive: true };
}

function constrainSkillRunnerProviderOptionsByMode(args: {
  workflow: LoadedWorkflow | null | undefined;
  options: Record<string, unknown>;
}) {
  const modeCapability = resolveSkillRunnerModeCapability(args.workflow);
  if (!modeCapability.applies) {
    return { ...args.options };
  }
  const next: Record<string, unknown> = { ...args.options };
  if (!modeCapability.hasAuto) {
    delete next.no_cache;
  }
  if (
    !isSkillRunnerInteractiveAutoReplyEnabled() ||
    !modeCapability.hasInteractive
  ) {
    delete next.interactive_auto_reply;
  }
  if (
    !isSkillRunnerInteractiveAutoReplyEnabled() ||
    !modeCapability.hasInteractive ||
    next.interactive_auto_reply !== true
  ) {
    delete next.interactive_reply_timeout_sec;
  }
  return next;
}

const PI_REASONING_FALLBACK_LABELS: Record<string, string> = {
  off: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Very high",
  max: "Max",
};

function piReasoningOptionLabel(level: string) {
  return getStringOrFallback(
    `zotero-agent-settings-reasoning-${level}` as any,
    PI_REASONING_FALLBACK_LABELS[level] || level,
  );
}

function piProviders() {
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__)
    return piConfiguration;
  throw invalidPiSelection();
}

function piWorkflowChoices(options: Record<string, unknown>) {
  const state = piProviders().loadPiProviderConfigurationState();
  const models = piProviders().listPiModelConfigurationChoices({ state });
  const cardById = new Map(state.configurations.map((item) => [item.id, item]));
  const shortLabelOf = (item: (typeof models)[number]) => {
    const card = cardById.get(item.id);
    const customName = String(card?.customModel?.name || "").trim();
    return customName || item.modelId || item.label;
  };
  const connections = state.connections
    .map((connection) => {
      const connectionModels = models.filter(
        (item) => item.connectionId === connection.id,
      );
      return {
        id: connection.id,
        label:
          String(connection.label || "").trim() ||
          String(connection.provider || "").trim() ||
          connection.id,
        models: connectionModels,
      };
    })
    .filter((entry) => entry.models.length > 0);
  const fallback = state.defaults.skillRun ?? state.defaults.global;
  const defaultModel = models.find(
    (item) => item.id === fallback?.configurationId,
  );
  const defaultConnection = defaultModel
    ? connections.find((entry) => entry.id === defaultModel.connectionId)
    : undefined;
  const explicitConfigurationId = String(
    options.piConfigurationId || "",
  ).trim();
  const explicitConnectionId = String(options.piConnectionId || "").trim();
  const selected = explicitConfigurationId
    ? models.find((item) => item.id === explicitConfigurationId)
    : explicitConnectionId
      ? undefined
      : defaultModel;
  const selectedConnectionId =
    explicitConnectionId ||
    (explicitConfigurationId ? selected?.connectionId || "" : "");
  const scopedModels = selectedConnectionId
    ? models.filter((item) => item.connectionId === selectedConnectionId)
    : defaultConnection
      ? models.filter((item) => item.connectionId === defaultConnection.id)
      : models;
  const reasoning =
    (!explicitConfigurationId && fallback?.reasoning) ||
    state.configurations.find((item) => item.id === selected?.id)?.reasoning ||
    "off";
  return {
    connections,
    models,
    scopedModels,
    defaultConnection,
    defaultModel,
    selectedConnectionId,
    selected,
    reasoning,
    shortLabelOf,
  };
}

function piWorkflowOverride(options: Record<string, unknown>) {
  if (!options.piConfigurationId && !options.piReasoning) return undefined;
  const { selected } = piWorkflowChoices(options);
  const reasoning = selected?.reasoning.find(
    (level) => level === options.piReasoning,
  );
  if (!selected || (options.piReasoning && !reasoning))
    throw invalidPiSelection();
  return { configurationId: selected.id, reasoning };
}

async function piWorkflowReady(options: Record<string, unknown>) {
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__) {
    try {
      const explicit = piWorkflowOverride(options);
      if (!explicit) {
        const { defaults } = piProviders().loadPiProviderConfigurationState();
        if (!defaults.skillRun && !defaults.global) return false;
      }
      const { loadPiSelectionCatalog } = await import("../../piModelCatalog");
      const { listPiCredentials } = await import("../../piCredentialStore");
      piProviders().resolvePiModelSelection({
        kind: "skillRun",
        catalog: await loadPiSelectionCatalog(),
        credentials: listPiCredentials(),
        explicit,
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function invalidPiSelection() {
  return new Error(
    getStringOrFallback(
      "workflow-settings-pi-invalid" as any,
      "The selected model or reasoning effort is unavailable. Please choose again.",
    ),
  );
}

export async function resolveWorkflowExecutionSubmission(
  args: Parameters<typeof resolveWorkflowSettingsSubmission>[0],
) {
  const submission = resolveWorkflowSettingsSubmission(args);
  if (
    args.backend.type === BUILTIN_PI_BACKEND_TYPE &&
    !(await piWorkflowReady(submission.settings.providerOptions || {}))
  )
    throw invalidPiSelection();
  return submission;
}

export function resolveWorkflowSettingsSubmission(args: {
  workflow: LoadedWorkflow;
  backend: BackendInstance;
  settings: WorkflowExecutionOptions;
  saved?: WorkflowExecutionOptions;
}) {
  const settings = mergeExecutionOptions(args.saved, args.settings);
  settings.providerOptions = constrainSkillRunnerProviderOptionsByMode({
    workflow: args.workflow,
    options: projectWorkflowProviderOptions({
      workflow: args.workflow,
      backend: args.backend,
      options: settings.providerOptions || {},
    }),
  });
  const options = settings.providerOptions;
  let providerOptions = options;
  if (args.backend.type === BUILTIN_PI_BACKEND_TYPE) {
    const explicit = piWorkflowOverride(options);
    delete options.piConnectionId;
    if (explicit)
      providerOptions = {
        ...options,
        piConfigurationId: explicit.configurationId,
      };
  }
  const runtimeProviderOptions = validateProviderOptionsForBackend({
    backend: args.backend,
    providerOptions,
  });
  return {
    settings,
    runtimeProviderOptions: constrainSkillRunnerProviderOptionsByMode({
      workflow: args.workflow,
      options: runtimeProviderOptions,
    }),
  };
}

function normalizeProviderOptionsForUi(args: {
  workflow: LoadedWorkflow;
  backend: BackendInstance | undefined;
  options: Record<string, unknown>;
}) {
  const next: Record<string, unknown> = { ...args.options };
  const effectiveProviderId = resolveProviderIdForBackend({
    workflow: args.workflow,
    backend: args.backend,
  });
  if (effectiveProviderId === BUILTIN_PI_BACKEND_TYPE) {
    if (next.piConnectionId === "") delete next.piConnectionId;
    if (next.piConfigurationId === "") delete next.piConfigurationId;
    if (next.piReasoning === "") delete next.piReasoning;
    const explicitConfigId = String(next.piConfigurationId || "").trim();
    if (explicitConfigId && !String(next.piConnectionId || "").trim()) {
      const card = piProviders()
        .loadPiProviderConfigurationState()
        .configurations.find((item) => item.id === explicitConfigId);
      if (card) next.piConnectionId = card.connectionId;
    }
    return next;
  }
  if (
    effectiveProviderId === ACP_BACKEND_TYPE &&
    String(args.backend?.type || "").trim() === ACP_BACKEND_TYPE
  ) {
    return projectAcpProviderModelOptionsForUi({
      modelOptions: args.backend?.acp?.runtimeOptionsCache?.rawModels || [],
      options: next,
      currentDisplayModelId:
        args.backend?.acp?.runtimeOptionsCache?.currentDisplayModelId,
    });
  }
  const modeCapability = resolveSkillRunnerModeCapability(args.workflow);
  if (!modeCapability.applies) {
    return next;
  }
  const engine = String(next.engine || "").trim();
  const scope =
    args.backend &&
    typeof args.backend.id === "string" &&
    typeof args.backend.baseUrl === "string"
      ? {
          backendId: args.backend.id,
          baseUrl: args.backend.baseUrl,
        }
      : undefined;
  const isProviderScoped = isSkillRunnerProviderScopedEngine(engine, scope);
  if (next.provider_id !== undefined && typeof next.provider_id !== "string")
    return next;
  const selectedProviderId = String(
    next.provider_id || next.model_provider || "",
  ).trim();
  const model = String(next.model || "").trim();
  delete next.model_provider;
  if (!isProviderScoped) {
    return next;
  }
  if (!selectedProviderId) return next;
  next.provider_id = selectedProviderId;
  if (!model) {
    return next;
  }
  const uiModelName = resolveSkillRunnerModelNameForProvider({
    engine,
    provider: selectedProviderId,
    model,
    scope,
  });
  if (uiModelName) {
    next.model = uiModelName;
  }
  return next;
}

function projectWorkflowProviderOptions(args: {
  workflow: LoadedWorkflow;
  backend: BackendInstance | undefined;
  options: Record<string, unknown>;
}) {
  const options = normalizeProviderOptionsForUi(args);
  if (args.backend?.type !== "skillrunner" || typeof options.model !== "string")
    return options;
  const parsed = splitSkillRunnerModelSpec(options.model);
  if (!parsed || (!parsed.provider && !parsed.effort)) return options;
  const provider = resolveProviderById("skillrunner");
  const normalized = normalizeProviderRuntimeOptions({
    providerId: provider.id,
    backend: args.backend,
    options,
  });
  const models =
    provider.getRuntimeOptionEnumValues?.({
      key: "model",
      backend: args.backend,
      options: normalized,
    }) || [];
  if (!models.includes(String(normalized.model || ""))) return options;
  return {
    ...options,
    model: normalized.model,
    ...(options.provider_id === undefined
      ? { provider_id: normalized.provider_id }
      : {}),
    ...(options.effort === undefined && parsed.effort
      ? { effort: parsed.effort }
      : {}),
  };
}

export type { WorkflowExecutionOptions, WorkflowSettingsRecord };

export function getWorkflowSettings(
  workflowId: string,
): WorkflowExecutionOptions {
  const record = readSettingsRecordCached();
  return cloneExecutionOptions(record[String(workflowId || "").trim()]);
}

export function updateWorkflowSettings(
  workflowId: string,
  next: WorkflowExecutionOptions,
) {
  const normalizedWorkflowId = String(workflowId || "").trim();
  if (!normalizedWorkflowId) {
    throw new Error("workflowId is required");
  }
  const record = readSettingsRecord();
  const previous = record[normalizedWorkflowId];
  const merged = mergeExecutionOptions(record[normalizedWorkflowId], next);
  const normalized = applyPersistedWorkflowSettingsNormalizer({
    workflowId: normalizedWorkflowId,
    previous,
    merged,
    incoming: next,
  });
  const providerOptions = { ...normalized.providerOptions };
  if (normalized.backendId === BUILTIN_PI_BACKEND_ID) {
    delete providerOptions.piConnectionId;
  }
  record[normalizedWorkflowId] = {
    ...normalized,
    providerOptionsMode: undefined,
    runOptions: undefined,
    providerOptions,
  };
  writeSettingsRecord(record);
}

export function clearWorkflowSettings(workflowId: string) {
  const normalizedWorkflowId = String(workflowId || "").trim();
  if (!normalizedWorkflowId) {
    return;
  }
  const record = readSettingsRecord();
  delete record[normalizedWorkflowId];
  writeSettingsRecord(record);
}

export function listWorkflowSettingsRecord() {
  return readSettingsRecord();
}

async function toWorkflowSchemaEntries(
  workflow: LoadedWorkflow,
  options?: {
    resolveDynamicOptions?: boolean;
    workflowParams?: Record<string, unknown>;
  },
): Promise<WorkflowSettingsSchemaEntry[]> {
  const rawSchema = workflow.manifest.parameters || {};
  const schema = localizeWorkflowParameters(workflow);
  const shouldResolveDynamicOptions = options?.resolveDynamicOptions !== false;
  const entries = await Promise.all(
    Object.entries(schema).map(async ([key, entry]) => {
      const dynamic =
        entry.type === "string" && shouldResolveDynamicOptions
          ? await resolveWorkflowParameterOptionsSource(entry.optionsSource)
          : { options: [], diagnostics: [] };
      const sourceKind =
        entry.optionsSource && typeof entry.optionsSource === "object"
          ? String(entry.optionsSource.kind || "").trim()
          : "";
      const strictDynamicOptionsMissing = Boolean(
        shouldResolveDynamicOptions &&
        sourceKind &&
        entry.type === "string" &&
        entry.allowCustom !== true &&
        dynamic.options.length === 0,
      );
      const dynamicDiagnostics = [...dynamic.diagnostics];
      if (strictDynamicOptionsMissing) {
        dynamicDiagnostics.push({
          code: "dynamic_options_empty",
          message: dynamicOptionsUnavailableReason({
            key,
            title: entry.title,
            diagnostics: dynamic.diagnostics,
          }),
        });
      }
      return {
        key,
        type: entry.type,
        title: entry.title,
        description: entry.description,
        enumValues: entry.type === "string" ? toStringEnum(entry.enum) : [],
        options: dynamic.options.length > 0 ? dynamic.options : undefined,
        allowCustom: entry.type === "string" && entry.allowCustom === true,
        defaultValue: entry.default,
        required: entry.required === true,
        disabled: strictDynamicOptionsMissing,
        diagnostics:
          dynamicDiagnostics.length > 0 ? dynamicDiagnostics : undefined,
        min: entry.type === "number" ? entry.min : undefined,
        max: entry.type === "number" ? entry.max : undefined,
        integer: entry.type === "number" && entry.integer === true,
      };
    }),
  );
  return entries.filter((entry) => {
    const condition = rawSchema[entry.key]?.visible_if;
    const parameter = String(condition?.parameter || "").trim();
    if (!parameter) {
      return true;
    }
    const value = options?.workflowParams?.[parameter];
    return (typeof value === "boolean" ? value : false) === condition?.equals;
  });
}

function toRunSchemaEntries(
  workflow: LoadedWorkflow,
): WorkflowSettingsSchemaEntry[] {
  if (!workflowAllowsWriteApprovalBypass(workflow.manifest)) {
    return [];
  }
  return [
    {
      key: AUTO_APPROVE_ZOTERO_WRITES_PARAM,
      type: "boolean",
      ...localizeWorkflowRunOptionText({
        optionKey: AUTO_APPROVE_ZOTERO_WRITES_PARAM,
        title: "Auto-approve Zotero writes",
        description:
          "Applies only to Zotero write actions in the current workflow run. Workflow submission still requires approval unless Host Bridge write approval is globally disabled, and this option is not saved as a default parameter.",
      }),
      defaultValue: false,
    },
  ];
}

function toProviderSchemaEntries(args: {
  forSubmission?: boolean;
  workflow: LoadedWorkflow;
  backend: BackendInstance | undefined;
  providerOptions: Record<string, unknown>;
}): WorkflowSettingsSchemaEntry[] {
  const providerId = resolveProviderIdForBackend({
    workflow: args.workflow,
    backend: args.backend,
  });
  const provider = resolveProviderById(providerId);
  const schema = provider.getRuntimeOptionSchema?.() || {};
  const displayOptions =
    providerId === "skillrunner"
      ? {
          ...normalizeProviderRuntimeOptions({
            providerId,
            backend: args.backend,
            options: args.providerOptions,
          }),
          ...args.providerOptions,
        }
      : args.providerOptions;
  const acpCache = args.backend?.acp?.runtimeOptionsCache;
  const reasoning =
    args.backend?.type === "acp"
      ? resolveAcpReasoningCatalog({
          backend: args.backend,
          options: args.providerOptions,
        })
      : undefined;
  const observed: Record<string, string | undefined> = {
    acpModeId: reasoning?.modeId,
    acpModelId: reasoning?.modelId,
    acpModelProvider: resolveAcpModelProviderForSelection({
      modelOptions: acpCache?.rawModels || [],
      displayModelId: reasoning?.modelId,
    }),
    acpReasoningEffort: reasoning?.currentReasoningEffortId,
  };
  const catalogOptions = {
    ...displayOptions,
    ...(providerId === "acp" &&
    !args.providerOptions.acpModelProvider &&
    !args.providerOptions.acpModelId &&
    observed.acpModelProvider
      ? { acpModelProvider: observed.acpModelProvider }
      : {}),
  };
  const providerEngine = String(displayOptions.engine || "").trim();
  const providerScope =
    args.backend &&
    typeof args.backend.id === "string" &&
    typeof args.backend.baseUrl === "string"
      ? {
          backendId: args.backend.id,
          baseUrl: args.backend.baseUrl,
        }
      : undefined;
  const isProviderScopedFieldVisible =
    providerId === "skillrunner" &&
    isSkillRunnerProviderScopedEngine(providerEngine, providerScope);
  const localizedPlaceholder = (key: string, fallback?: string) =>
    key === "hard_timeout_seconds"
      ? getStringOrFallback(
          "workflow-settings-job-timeout-placeholder" as any,
          fallback ||
            "Leave empty to use default; 20 min if skill has no default.",
        )
      : fallback;
  const pi =
    providerId === BUILTIN_PI_BACKEND_TYPE
      ? piWorkflowChoices(args.providerOptions)
      : undefined;
  const baseEntries = Object.entries(schema).map(([key, entry]) => {
    const enumValues = entry.type === "string" ? toStringEnum(entry.enum) : [];
    const dynamicEnum =
      entry.type === "string"
        ? provider.getRuntimeOptionEnumValues?.({
            key,
            options: catalogOptions,
            backend: args.backend,
          }) || []
        : [];
    const resolvedEnumValues =
      key === "effort" && entry.type === "string"
        ? toStringEnum(
            dynamicEnum.length > 0
              ? dynamicEnum
              : enumValues.length > 0
                ? enumValues
                : ["default"],
          )
        : entry.type === "string" && dynamicEnum.length > 0
          ? toStringEnum(dynamicEnum)
          : enumValues;
    const localizedText = localizeProviderRuntimeOptionText({
      providerId,
      optionKey: key,
      entry,
    });
    const field = {
      key,
      type: entry.type,
      title: localizedText.title,
      description: localizedText.description,
      placeholder: localizedPlaceholder(key, localizedText.placeholder),
      enumValues: resolvedEnumValues,
      defaultValue: displayOptions[key] ?? entry.default,
      ...(providerId === "acp" &&
      [
        "acpModeId",
        "acpModelProvider",
        "acpModelId",
        "acpReasoningEffort",
      ].includes(key)
        ? {
            allowUnset: true,
            observedValue: resolvedEnumValues.includes(observed[key] || "")
              ? observed[key]
              : resolvedEnumValues[0],
          }
        : {}),
      disabled:
        key === "acpReasoningEffort"
          ? reasoning?.state !== "ready" ||
            (resolvedEnumValues.length === 0 &&
              !args.providerOptions.acpReasoningEffort)
          : providerId === "acp" &&
              ["acpModeId", "acpModelId", "acpModelProvider"].includes(key)
            ? resolvedEnumValues.length === 0
            : key === "effort" &&
              entry.type === "string" &&
              resolvedEnumValues.length <= 1,
      visibleIfProviderOption:
        key === "interactive_reply_timeout_sec"
          ? {
              key: "interactive_auto_reply",
              equals: true,
            }
          : undefined,
    };
    if (
      pi &&
      (key === "piConnectionId" ||
        key === "piConfigurationId" ||
        key === "piReasoning")
    ) {
      const follow = getStringOrFallback(
        "workflow-settings-pi-default" as any,
        "Follow default",
      );
      if (key === "piConnectionId") {
        const defaultLabel = pi.defaultConnection?.label;
        return {
          ...field,
          allowUnset: true,
          observedValue: "",
          disabled: pi.connections.length === 0,
          options: [
            {
              value: "",
              label: defaultLabel ? `${follow} (${defaultLabel})` : follow,
            },
            ...pi.connections.map(({ id, label }) => ({ value: id, label })),
          ],
        };
      }
      if (key === "piConfigurationId") {
        if (pi.selectedConnectionId) {
          const choices = pi.scopedModels.map((item) => ({
            value: item.id,
            label: pi.shortLabelOf(item),
          }));
          return {
            ...field,
            allowUnset: false,
            disabled: choices.length === 0,
            options: choices,
          };
        }
        const defaultLabel = pi.defaultModel?.label;
        const choices = pi.scopedModels.map((item) => ({
          value: item.id,
          label: pi.defaultConnection ? pi.shortLabelOf(item) : item.label,
        }));
        return {
          ...field,
          allowUnset: true,
          observedValue: "",
          options: [
            {
              value: "",
              label: defaultLabel ? `${follow} (${defaultLabel})` : follow,
            },
            ...choices,
          ],
        };
      }
      const reasoningLabel = pi.reasoning
        ? piReasoningOptionLabel(pi.reasoning)
        : "";
      const choices = (pi.selected?.reasoning ?? []).map((value) => ({
        value,
        label: piReasoningOptionLabel(value),
      }));
      return {
        ...field,
        allowUnset: true,
        observedValue: "",
        options: [
          {
            value: "",
            label: reasoningLabel ? `${follow} (${reasoningLabel})` : follow,
          },
          ...choices,
        ],
      };
    }
    return field;
  });
  const filteredEntries = baseEntries.filter((entry) => {
    if (entry.key === "piConnectionId") return !!pi;
    if (entry.key === "piConfigurationId") return !!pi;
    if (entry.key === "piReasoning")
      return pi?.selected?.reasoning.some((level) => level !== "off");
    if (
      entry.key === "acpModelProvider" &&
      (!entry.enumValues || entry.enumValues.length === 0)
    ) {
      return false;
    }
    if (entry.key === "provider_id" && !isProviderScopedFieldVisible) {
      return false;
    }
    return true;
  });
  const modeCapability = resolveSkillRunnerModeCapability(args.workflow);
  if (providerId !== "skillrunner" || !modeCapability.applies) {
    return filteredEntries;
  }
  return filteredEntries.filter((entry) => {
    if (entry.key === "no_cache") {
      return modeCapability.hasAuto;
    }
    if (
      entry.key === "interactive_auto_reply" ||
      entry.key === "interactive_reply_timeout_sec"
    ) {
      return (
        modeCapability.hasInteractive &&
        isSkillRunnerInteractiveAutoReplyEnabled()
      );
    }
    return true;
  });
}

export function resolveWorkflowAcpCacheState(
  backend: BackendInstance | undefined,
): WorkflowSettingsUiDescriptor["runtimeCatalogCacheState"] {
  if (backend?.type !== ACP_BACKEND_TYPE) return undefined;
  const cache = backend.acp?.runtimeOptionsCache;
  if (!cache || cache.status === "unavailable") return "missing";
  const refreshedAt = Date.parse(cache.refreshedAt || "");
  return cache.status === "stale" ||
    !Number.isFinite(refreshedAt) ||
    Date.now() - refreshedAt > ACP_RUNTIME_OPTIONS_CACHE_TTL_MS
    ? "stale"
    : "ready";
}

export async function buildWorkflowSettingsUiDescriptor(args: {
  forSubmission?: boolean;
  workflow: LoadedWorkflow;
  draft?: WorkflowExecutionOptions;
  candidateBackends?: BackendInstance[];
  excludedBackendIds?: string[];
  autoSelectFallbackProfile?: boolean;
  resolveDynamicOptions?: boolean;
  ignoreSavedSettings?: boolean;
  runtimeCatalogPreparation?: {
    state: "loading" | "ready" | "error";
    error?: string;
  };
}): Promise<WorkflowSettingsUiDescriptor> {
  const manifestProviderId = resolveProviderId(args.workflow);
  if (!isSkillRunnerContractWorkflow(args.workflow)) {
    assertWorkflowExecutionProviderSupported(manifestProviderId);
  }
  const manifestProvider = resolveProviderById(manifestProviderId);
  const requiresBackendProfile =
    manifestProvider.requiresBackendProfile !== false;
  const rawCandidateBackends = Array.isArray(args.candidateBackends)
    ? args.candidateBackends
    : isSkillRunnerContractWorkflow(args.workflow)
      ? await listBackendsForWorkflow(args.workflow)
      : await listBackendsForProvider(manifestProviderId);
  const compatibleTypes = compatibleBackendTypesForManifest(
    args.workflow.manifest,
  );
  const availableBackends = rawCandidateBackends.filter((backend) => {
    if (!compatibleTypes.includes(String(backend.type || "").trim())) {
      return false;
    }
    const backendId = String(backend.id || "").trim();
    if (!backendId) {
      return false;
    }
    if (
      Array.isArray(args.excludedBackendIds) &&
      args.excludedBackendIds.some(
        (id) => String(id || "").trim() === backendId,
      )
    ) {
      return false;
    }
    return true;
  });
  const profiles = requiresBackendProfile
    ? availableBackends.map((backend) => ({
        id: backend.id,
        label:
          backend.id === BUILTIN_PI_BACKEND_ID
            ? getStringOrFallback(
                "backend-manager-pi-title" as any,
                "Built-in Agent",
              )
            : `${resolveBackendDisplayName(backend.id, backend.displayName)} (${backend.type})`,
      }))
    : [];
  const saved = args.ignoreSavedSettings
    ? {}
    : getWorkflowSettings(args.workflow.manifest.id);
  const merged = mergeExecutionOptions(saved, args.draft);
  const profileFromMerged = String(merged.backendId || "").trim();
  const piIndex = profiles.findIndex(
    (profile) => profile.id === BUILTIN_PI_BACKEND_ID,
  );
  if (piIndex > 0) profiles.unshift(...profiles.splice(piIndex, 1));
  let selectedProfile =
    profiles.find((profile) => profile.id === profileFromMerged)?.id || "";
  let piReady: boolean | undefined;
  if (
    !selectedProfile &&
    profiles.length &&
    (profiles.length === 1 || args.autoSelectFallbackProfile)
  ) {
    selectedProfile = profiles[0].id;
    if (piIndex >= 0 && profiles.length > 1)
      piReady = await piWorkflowReady(merged.providerOptions || {});
    if (piReady === false) {
      selectedProfile =
        availableBackends.find(
          (backend) =>
            backend.id !== BUILTIN_PI_BACKEND_ID &&
            backend.enabled !== false &&
            (backend.type !== ACP_BACKEND_TYPE ||
              isAcpBackendConnectionTestPassed(backend)),
        )?.id ?? BUILTIN_PI_BACKEND_ID;
    }
  }
  const selectedBackend = selectedProfile
    ? availableBackends.find((entry) => entry.id === selectedProfile)
    : undefined;
  const providerId = resolveProviderIdForBackend({
    workflow: args.workflow,
    backend: selectedBackend,
  });
  const schemaNormalizedWorkflowParams = normalizeWorkflowParamsBySchema(
    args.workflow.manifest,
    merged.workflowParams,
  );
  const workflowParams = applyExecutionWorkflowParamsNormalizer({
    workflow: args.workflow,
    rawWorkflowParams:
      (merged.workflowParams as Record<string, unknown> | undefined) || {},
    normalizedWorkflowParams: schemaNormalizedWorkflowParams,
  });
  const workflowSchemaEntries = await toWorkflowSchemaEntries(args.workflow, {
    resolveDynamicOptions: args.resolveDynamicOptions,
    workflowParams,
  });
  const runSchemaEntries = toRunSchemaEntries(args.workflow);
  const runOptions = buildWorkflowRunOptionsForUi({
    manifest: args.workflow.manifest,
    source: merged.runOptions,
  });
  const constrainedProviderOptions = constrainSkillRunnerProviderOptionsByMode({
    workflow: args.workflow,
    options: merged.providerOptions || {},
  });
  const uiProviderOptions = projectWorkflowProviderOptions({
    workflow: args.workflow,
    backend: selectedBackend,
    options: {
      ...constrainedProviderOptions,
    },
  });
  const providerSchemaEntries = toProviderSchemaEntries({
    forSubmission: args.forSubmission,
    workflow: args.workflow,
    backend: selectedBackend,
    providerOptions: uiProviderOptions,
  });
  const runtimeCatalogState =
    args.runtimeCatalogPreparation?.state === "loading" ||
    args.runtimeCatalogPreparation?.state === "error"
      ? args.runtimeCatalogPreparation.state
      : "ready";
  if (runtimeCatalogState === "loading") {
    for (const entry of providerSchemaEntries) {
      if (entry.key === "acpReasoningEffort") entry.disabled = true;
    }
  }
  const blockedReason = workflowSchemaEntries
    .filter((entry) => entry.disabled === true)
    .flatMap((entry) => entry.diagnostics || [])
    .map((entry) => String(entry.message || entry.code || "").trim())
    .find(Boolean);
  const missingRequiredWorkflowParams = listMissingRequiredWorkflowParameters(
    args.workflow.manifest,
    workflowParams,
  );
  const profileEditable = requiresBackendProfile && profiles.length > 1;
  const profileMissing = requiresBackendProfile && profiles.length === 0;
  const hasProfileConfigDimension =
    requiresBackendProfile && profiles.length !== 1;
  const hostQueueSupported =
    String(selectedBackend?.type || "").trim() === "acp" ||
    String(selectedBackend?.type || "").trim() === "skillrunner";
  const hasConfigurableSettings =
    hasProfileConfigDimension ||
    workflowSchemaEntries.length > 0 ||
    providerSchemaEntries.length > 0 ||
    runSchemaEntries.length > 0 ||
    hostQueueSupported;

  const runtimeCatalogCacheState =
    resolveWorkflowAcpCacheState(selectedBackend);
  const runtimeCatalogCacheNotice =
    runtimeCatalogCacheState === "missing"
      ? getStringOrFallback(
          "workflow-settings-acp-cache-missing" as any,
          "ACP configuration cache is missing. Refresh it before submitting.",
        )
      : runtimeCatalogCacheState === "stale"
        ? getStringOrFallback(
            "workflow-settings-acp-cache-stale" as any,
            "ACP configuration cache may be out of date. Consider refreshing it; existing cached choices remain available.",
          )
        : undefined;
  let runtimeCatalogError = args.runtimeCatalogPreparation?.error || undefined;
  if (selectedBackend?.type === "acp" && runtimeCatalogState === "ready") {
    try {
      validateProviderOptionsForBackend({
        backend: selectedBackend,
        providerOptions: uiProviderOptions,
      });
    } catch (error) {
      runtimeCatalogError =
        error instanceof Error ? error.message : String(error);
    }
  }
  return {
    workflowId: args.workflow.manifest.id,
    workflowLabel: localizeWorkflowLabel(args.workflow),
    providerId,
    requiresBackendProfile,
    profiles,
    profileEditable,
    profileMissing,
    piModelUnavailable:
      args.forSubmission === true &&
      selectedBackend?.type === BUILTIN_PI_BACKEND_TYPE &&
      !(piReady ?? (await piWorkflowReady(uiProviderOptions))),
    selectedProfile,
    workflowParams,
    providerOptions: uiProviderOptions,
    runOptions,
    hostOptions: merged.hostOptions?.queue
      ? { queue: { ...merged.hostOptions.queue } }
      : {},
    hostQueueSupported,
    workflowSchemaEntries,
    providerSchemaEntries,
    runSchemaEntries,
    hasConfigurableSettings,
    blockedReason,
    runtimeCatalogState,
    runtimeCatalogError,
    runtimeCatalogCacheState,
    runtimeCatalogCacheNotice,
    missingRequiredWorkflowParams,
  };
}

export async function isWorkflowConfigurable(args: {
  workflow: LoadedWorkflow;
  candidateBackends?: BackendInstance[];
}) {
  const descriptor = await buildWorkflowSettingsUiDescriptor({
    workflow: args.workflow,
    candidateBackends: args.candidateBackends,
    resolveDynamicOptions: false,
  });
  return descriptor.hasConfigurableSettings;
}

export function setRunOnceWorkflowOverrides(
  workflowId: string,
  overrides: WorkflowExecutionOptions,
) {
  void workflowId;
  void overrides;
}

export function clearRunOnceWorkflowOverrides(workflowId: string) {
  void workflowId;
}

export function resetRunOnceOverridesForSettingsOpen(
  workflowId: string,
): WorkflowExecutionOptions {
  const normalizedWorkflowId = String(workflowId || "").trim();
  if (!normalizedWorkflowId) {
    throw new Error("workflowId is required");
  }
  return getWorkflowSettings(normalizedWorkflowId);
}

export async function listProviderProfilesForWorkflow(
  workflow: LoadedWorkflow,
) {
  const providerId = resolveProviderId(workflow);
  if (!isSkillRunnerContractWorkflow(workflow)) {
    assertWorkflowExecutionProviderSupported(providerId);
    return listBackendsForProvider(providerId);
  }
  return listBackendsForWorkflow(workflow);
}

export async function resolveWorkflowExecutionContext(args: {
  workflow: LoadedWorkflow;
  executionOptionsOverride?: WorkflowExecutionOptions;
  ignoreSavedSettings?: boolean;
}): Promise<WorkflowExecutionContext> {
  const manifestProviderId = resolveProviderId(args.workflow);
  if (!isSkillRunnerContractWorkflow(args.workflow)) {
    assertWorkflowExecutionProviderSupported(manifestProviderId);
  }
  const manifestProvider = resolveProviderById(manifestProviderId);
  const saved = args.ignoreSavedSettings
    ? {}
    : getWorkflowSettings(args.workflow.manifest.id);
  const merged = mergeExecutionOptions(saved, args.executionOptionsOverride);
  const hasExplicitBackendOverride = Boolean(
    String(args.executionOptionsOverride?.backendId || "").trim(),
  );

  const backend =
    manifestProvider.requiresBackendProfile === false
      ? buildLocalBackendForProvider(manifestProvider.id)
      : await resolveBackendForWorkflow(args.workflow, {
          preferredBackendId: merged.backendId,
          strictPreferredBackendId: hasExplicitBackendOverride,
        });
  const requestKind = resolveEffectiveRequestKindForBackend({
    workflow: args.workflow,
    backend,
  });
  if (
    requestKind === ACP_SKILL_RUN_REQUEST_KIND &&
    String(backend.type || "").trim() === ACP_BACKEND_TYPE &&
    !isAcpBackendConnectionTestPassed(backend)
  ) {
    const status = backend.acp?.connectionTest?.status || "untested";
    const error = backend.acp?.connectionTest?.error || "";
    throw new Error(
      `ACP Skills backend "${backend.displayName || backend.id}" is not ready. Run connection test / refresh config cache first. status=${status}${
        error ? `; error=${error}` : ""
      }`,
    );
  }
  const providerId = resolveProvider({
    requestKind,
    backend,
  }).id;
  const schemaNormalizedWorkflowParams = normalizeWorkflowParamsBySchema(
    args.workflow.manifest,
    merged.workflowParams,
  );
  const workflowParams = applyExecutionWorkflowParamsNormalizer({
    workflow: args.workflow,
    rawWorkflowParams:
      (merged.workflowParams as Record<string, unknown> | undefined) || {},
    normalizedWorkflowParams: schemaNormalizedWorkflowParams,
  });
  assertRequiredWorkflowParameters(args.workflow.manifest, workflowParams);
  const submission = await resolveWorkflowExecutionSubmission({
    workflow: args.workflow,
    backend,
    settings: merged,
  });
  const runOptions = buildWorkflowRunOptionsForUi({
    manifest: args.workflow.manifest,
    source: normalizeWorkflowRunOptions(merged.runOptions),
  });

  return {
    backend,
    requestKind,
    workflowParams,
    providerOptions: submission.runtimeProviderOptions,
    runOptions,
    hostOptions: merged.hostOptions?.queue
      ? { queue: { ...merged.hostOptions.queue } }
      : {},
    providerId,
    sourceWindow: args.executionOptionsOverride?.sourceWindow,
  };
}

export function resolveWorkflowExecutionOptionsPreview(args: {
  workflow: LoadedWorkflow;
  executionOptionsOverride?: WorkflowExecutionOptions;
  ignoreSavedSettings?: boolean;
}) {
  const saved = args.ignoreSavedSettings
    ? {}
    : getWorkflowSettings(args.workflow.manifest.id);
  const merged = mergeExecutionOptions(saved, args.executionOptionsOverride);
  const schemaNormalizedWorkflowParams = normalizeWorkflowParamsBySchema(
    args.workflow.manifest,
    merged.workflowParams,
  );
  const workflowParams = applyExecutionWorkflowParamsNormalizer({
    workflow: args.workflow,
    rawWorkflowParams:
      (merged.workflowParams as Record<string, unknown> | undefined) || {},
    normalizedWorkflowParams: schemaNormalizedWorkflowParams,
  });
  let providerId = "";
  let constrainedProviderOptions =
    (merged.providerOptions as Record<string, unknown> | undefined) || {};
  try {
    providerId = resolveProviderId(args.workflow);
    const provider = resolveProviderById(providerId);
    const providerOptions = normalizeProviderRuntimeOptions({
      providerId: provider.id,
      options: merged.providerOptions,
      backend: undefined,
    });
    constrainedProviderOptions = constrainSkillRunnerProviderOptionsByMode({
      workflow: args.workflow,
      options: providerOptions,
    });
  } catch {
    constrainedProviderOptions = isObject(merged.providerOptions)
      ? { ...merged.providerOptions }
      : {};
  }
  return {
    providerId,
    workflowParams,
    providerOptions: constrainedProviderOptions,
    runOptions: buildWorkflowRunOptionsForUi({
      manifest: args.workflow.manifest,
      source: normalizeWorkflowRunOptions(merged.runOptions),
    }),
    hostOptions: merged.hostOptions?.queue
      ? { queue: { ...merged.hostOptions.queue } }
      : {},
  };
}
