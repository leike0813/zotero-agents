import { getLoadedWorkflowSourceById } from "../../workflow/catalog/workflowRuntime";
import { getSkillRunnerRunRecord } from "../../skillRunner/run/skillRunnerRunStore";
import { resolveWorkflowUpload } from "./hostBridgeWorkflowFiles";
import {
  trustedAcpExecutionOwner,
  trustedPiExecutionOwner,
  trustedSkillRunnerExecutionOwner,
} from "../server/hostBridgeExecutionOwner";
import { getVisibleLoadedWorkflowEntries } from "../../workflow/catalog/workflowVisibility";
import {
  listActiveWorkflowTaskSummaries,
  listWorkflowTasks,
  type WorkflowTaskRecord,
} from "../../taskRuntime";
import {
  listTaskDashboardHistory,
  type TaskDashboardHistoryRecord,
} from "../../taskDashboardHistory";
import { isAcpSkillRunTask } from "../../dashboardActiveTasks";
import {
  getAcpSkillRunRecord,
  listAcpSkillRunSummaries,
  type AcpSkillRunSummary,
} from "../../acp/skillRun/acpSkillRunStore";
import { canWorkflowRunWithoutSelection } from "../../../workflows/triggerPolicy";
import {
  getHostBridgeApprovalRequirement,
  requestHostBridgePermission,
  requestHostBridgePermissionForRequirement,
  type HostBridgePermissionDecision,
  type HostBridgePermissionScope,
} from "../permissions/hostBridgePermissionManager";
import { runWorkflowPreparationSeam } from "../../workflowExecution/preparationSeam";
import { runWorkflowUnitDuplicateGuardSeam } from "../../workflowExecution/duplicateGuardSeam";
import { submitPreparedWorkflowUnits } from "../../workflowExecution/submissionSeam";
import {
  workflowPreparationProductionDeps,
  workflowDuplicateGuardProductionDeps,
  workflowSubmissionProductionDeps,
} from "../../workflow/productionExecution";
import {
  getSequenceRunState,
  listSequenceRunStates,
  type SequenceRunState,
  type SequenceStepRunState,
} from "../../workflowExecution/sequenceStateStore";
import { createLocalizedMessageFormatter } from "../../workflowExecution/messageFormatter";
import { scanPluginSkillRegistry } from "../../workflow/catalog/pluginSkillRegistry";
import {
  openWorkflowAgentExecution,
  getWorkflowExecutionReceiptForRecovery,
  getWorkflowExecutionBundleForConsumer,
  type WorkflowExecutionReceipt,
} from "../../workflowExecution/workflowAgentExecution";
import {
  stageWorkflowSubmissionBundle,
  type WorkflowArtifactWorkspace,
  verifyWorkflowSubmissionBundle,
} from "../../workflowExecution/managedSubmissionBundle";
import {
  buildWorkflowExecutionBinding,
  bindWorkflowInputFiles,
  validateWorkflowSubmissionResult,
} from "./hostBridgeWorkflowExecutionBinding";
import { buildWorkflowSettingsUiDescriptor } from "../../workflow/settings/workflowSettings";
import {
  assertRequiredWorkflowParameters,
  mergeExecutionOptions,
  type WorkflowExecutionOptions,
} from "../../workflow/settings/workflowSettingsDomain";
import { workflowSubmissionQueue } from "../../../jobQueue/workflowSubmissionQueue";
import type {
  WorkflowQueueBackendScope,
  WorkflowQueueEntryId,
  WorkflowSubmissionId,
} from "../../../jobQueue/workflowSubmissionQueueContracts";
import {
  assertSelectionRef,
  buildSelectionContext,
} from "../../selectionContext";
import {
  buildHostBridgeWorkflowAgentRunHandoff,
  buildOutputContract,
  prepareHostBridgeWorkflowAgentRunHandoff,
  type HostBridgeWorkflowAgentRunApplyStatus,
  type HostBridgeWorkflowAgentRunResult,
} from "./hostBridgeWorkflowAgentRun";
import {
  acquireHostBridgeAgentRunApplyLease,
  claimPerStepWorkflowDelivery,
  resolveAcceptedAgentBatchStep,
  abandonHostBridgeAgentRunRecord,
  createHostBridgeAgentRunRecord,
  finishHostBridgeAgentRunRecord,
  getExpiredHostBridgeAgentRunRecord,
  getHostBridgeAgentRunApplyReceipt,
  getHostBridgeAgentRunRecord,
  hasCompleteHostBridgeWorkflowSelection,
  managedWorkflowExecutionAssignment,
  projectAcceptedAgentBatch,
  releaseHostBridgeAgentRunApplyLease,
  renewHostBridgeAgentRunRecord,
  resumeAcceptedHostBridgeAgentRunRecord,
  sealHostBridgeAgentRunRecord,
  type HostBridgeAgentRunPreparedRequest,
  type HostBridgeAgentRunRecord,
} from "./hostBridgeWorkflowAgentRunStore";
import type { SelectionContext } from "../../selectionContext";
import type {
  LoadedWorkflow,
  PortableItemRef,
  WorkflowResourceBindings,
  WorkflowResourceOutputDescriptor,
} from "../../../workflows/types";
import { localizeWorkflowLabel } from "../../../workflows/localization";
import { evaluateWorkflowSelection } from "../../../workflows/workflowInputPlanning";
import {
  executeApplyResult,
  executeBuildRequests,
} from "../../../workflows/runtime";
import { projectWorkflowManifestContract } from "../../../workflows/manifestContract";
import {
  createHostBridgeWorkflowResourceApi,
  createWorkflowInteractionRequiredError,
  parseWorkflowResourceBindings,
  supportsHostBridgeNonInteractive,
  validateWorkflowResourceBindings,
} from "./hostBridgeWorkflowResources";
import {
  acquireHostBridgeUploadedFileLease,
  bindHostBridgeExportOwner,
  releaseHostBridgeUploadedFileLease,
} from "../../runtimeFileRegistry";
import {
  createBoundWorkflowResearchBundleApi,
  createWorkflowHostLeafScope,
  createWorkflowHostApi,
} from "../../../workflows/hostApi";
import {
  createDirectoryBundleReader,
  type BundleReader,
} from "../../workflowExecution/bundleIO";
import { createWorkflowResultContext } from "../../workflowExecution/resultContext";
import {
  resolveTargetParentRefFromRequest,
  resolveTaskNameFromRequest,
} from "../../workflowExecution/requestMeta";
import {
  collectSkillRunFeedbackSidecar,
  requestCollectsSkillRunFeedback,
  SKILL_RUN_FEEDBACK_RUNTIME_OPTION,
} from "../../skillRunner/run/skillRunFeedback";
import {
  describeProviderProfile,
  listProviderProfileBackends,
  validateProviderProfile,
  type ProviderProfileValidationSource,
  type ProviderProfileDescriptor,
  ProviderProfileError,
} from "../../../providers/profile";
import { listBackendInstances } from "../../../backends/registry";
import { probeAcpBackendRuntimeOptions } from "../../acp/transport/acpBackendProbe";
import { persistBackendsConfig } from "../../workflow/settings/backendManager";
import {
  getWorkflowSettings,
  getWorkflowSettingsRevision,
} from "../../workflow/settings/workflowSettings";
import {
  acknowledgeHostBridgeNotificationEvents,
  listHostBridgeNotificationEvents,
  projectSkillRunNotification,
  projectWorkflowRunNotifications,
  type HostBridgeNotificationAckResult,
  type HostBridgeNotificationFilters,
  type HostBridgeNotificationListResult,
} from "../server/hostBridgeNotificationInbox";
import {
  cancelAcpSkillRun,
  connectAcpSkillRun,
  replyAcpSkillRun,
} from "../../acp/skillRun/acpSkillRunActions";
import {
  isEligibleForPostTerminalAcpSkillRunConversation,
  isPostTerminalAcpSkillRunConversationConnected,
} from "../../acp/skillRun/acpSkillRunStatus";

const BROAD_NOTIFICATION_HISTORY_PROJECTION_TTL_MS = 1000;
let broadNotificationHistoryProjectedAt = 0;

export type HostBridgeWorkflowControlManifest = {
  supported: true;
  endpoints: string[];
  explicitInputRequired: true;
  submitRequiresApproval: boolean;
};

export type HostBridgeWorkflowSummary = {
  id: string;
  label: string;
  description: string;
  executionModes: Array<"auto" | "interactive">;
  provider: string;
  version?: string;
  sourceKind: "official" | "dev-local" | "user" | "";
  packageId?: string;
  configurable: boolean;
  acceptsNoSelection: boolean;
  inputs: LoadedWorkflow["manifest"]["inputs"];
  validateSelection: LoadedWorkflow["manifest"]["validateSelection"];
  parameters: string[];
  resultEvidence: {
    fetchType?: "bundle" | "result";
    resultJson?: string;
    artifacts: string[];
    applyBack: boolean;
  };
  supportedInvocationModes: LoadedWorkflow["manifest"]["supportedInvocationModes"];
  resourceRequirements: NonNullable<
    LoadedWorkflow["manifest"]["resourceRequirements"]
  >;
  nonInteractiveSupported: boolean;
};

export type HostBridgeWorkflowSelection =
  | {
      kind: "items";
      items: PortableItemRef[];
    }
  | {
      kind: "none";
    };

export type HostBridgeWorkflowInput = HostBridgeWorkflowSelection;

export type HostBridgeWorkflowItemRef = PortableItemRef;

export type HostBridgeProviderProfileInput = {
  schema?: unknown;
  backendId?: unknown;
  providerOptions?: unknown;
};

export type HostBridgeWorkflowSubmitRequest = {
  workflowId?: unknown;
  selection?: unknown;
  workflowOptions?: unknown;
  providerProfile?: unknown;
  hostOptions?: unknown;
  input?: unknown;
  resourceBindings?: unknown;
};

export type HostBridgeWorkflowAgentRunRequest = {
  workflowId?: unknown;
  selection?: unknown;
  delivery?: unknown;
  workflowOptions?: unknown;
  providerProfile?: unknown;
  agentEngine?: unknown;
  input?: unknown;
};

export type HostBridgeWorkflowAgentApplyRequest = {
  results?: unknown;
  resumeAccepted?: unknown;
};

export type HostBridgeWorkflowAgentApplyResultRef =
  | {
      agentRequestId: string;
      bundle:
        | { kind: "managed_file"; fileId: string }
        | {
            kind: "local_path";
            path: string;
          };
    }
  | { agentRequestId: string; result: unknown };

export type HostBridgeWorkflowAgentApplyResult = {
  agentRunId: string;
  workflowId: string;
  appliedAt: string;
  permission: HostBridgePermissionDecision;
  summary: {
    total: number;
    succeeded: number;
    failed: number;
  };
  results: Array<{
    agentRequestId: string;
    requestIndex: number;
    namespace: string;
    succeeded: boolean;
    warningCount: number;
    errorCount: number;
    error?: string;
  }>;
  warnings: string[];
  stateChange: "unchanged" | "changed" | "unknown";
  handleConsumption: "consumed";
};

export type HostBridgeWorkflowAgentRunLifecycleResult = {
  agentRunId: string;
  workflowId: string;
  state: string;
  leaseExpiresAt: string;
  retentionExpiresAt: string;
  renewable: boolean;
  abandonable: boolean;
  renewedAt?: string;
  abandonedAt?: string;
};

export type HostBridgeWorkflowSubmitPlan = {
  workflowId: string;
  selection: HostBridgeWorkflowSelection;
  workflowOptions: Record<string, unknown>;
  providerProfile: {
    backendId?: string;
    providerOptions: Record<string, unknown>;
  };
  providerProfileProvided: boolean;
  executionOptions: WorkflowExecutionOptions;
  resourceBindings?: WorkflowResourceBindings;
};

export type HostBridgeWorkflowAgentRunPlan = {
  workflowId: string;
  selection: HostBridgeWorkflowSelection;
};

export type HostBridgeWorkflowSubmitResult =
  | {
      workflowId: string;
      workflowLabel: string;
      admission: "direct";
      workflowRunId: string;
      jobIds: string[];
      totalJobs: number;
      tasks: HostBridgeWorkflowTaskDto[];
      permission: HostBridgePermissionDecision;
      resourceOutputs: WorkflowResourceOutputDescriptor[];
    }
  | {
      workflowId: string;
      workflowLabel: string;
      admission: "host-queue";
      submissionId: WorkflowSubmissionId;
      totalUnits: number;
      queuedUnits: number;
      skippedUnits: number;
      submissionUrl: string;
      queueUrl: string;
      permission: HostBridgePermissionDecision;
      resourceOutputs: WorkflowResourceOutputDescriptor[];
    };

export type HostBridgeWorkflowDescribeRequest = {
  workflowId?: unknown;
  workflowOptions?: unknown;
};

export type HostBridgeWorkflowDescribeResult = {
  workflowId: string;
  workflowLabel: string;
  description: string;
  declaredExecutionModes: Array<"auto" | "interactive">;
  resultEvidence: HostBridgeWorkflowSummary["resultEvidence"];
  selection: {
    acceptsNoSelection: boolean;
    inputs: HostBridgeWorkflowSummary["inputs"];
    validateSelection: HostBridgeWorkflowSummary["validateSelection"];
  };
  workflowOptions: {
    schema: unknown[];
    normalized: Record<string, unknown>;
  };
  providerRequirements: {
    requestKind: string;
    acceptedProviderTypes: string[];
    requiredCapabilities: string[];
  };
  executionModes: {
    hostOwned: {
      supported: boolean;
      command: "workflow submit";
      acceptsWorkflowOptions: true;
      monitorable: true;
      requiresApplyBack: false;
      requiredParameters: string[];
    };
    agentOwned: {
      supported: boolean;
      command: "workflow agent-run";
      acceptsWorkflowOptions: false;
      monitorable: false;
      requiresApplyBack: true;
      requiredParameters: string[];
      blockedReason?: string;
    };
  };
  blockedReason?: string;
  supportedInvocationModes: HostBridgeWorkflowSummary["supportedInvocationModes"];
  resourceRequirements: HostBridgeWorkflowSummary["resourceRequirements"];
  nonInteractiveSupported: boolean;
};

export type HostBridgeWorkflowValidateRequest = {
  workflowId?: unknown;
  selection?: unknown;
  workflowOptions?: unknown;
  providerProfile?: unknown;
  input?: unknown;
  resourceBindings?: unknown;
};

export type HostBridgeWorkflowValidateResult = {
  workflowId: string;
  workflowLabel: string;
  ready: boolean;
  selection: HostBridgeWorkflowSubmitPlan["selection"];
  workflowOptions: Record<string, unknown>;
  diagnostics: Array<{ code: string; message: string }>;
  resourceBindings?: WorkflowResourceBindings;
};

export type HostBridgeProviderProfileDescribeRequest = {
  backendId?: unknown;
  workflowId?: unknown;
};

export type HostBridgeProviderProfileValidateRequest = {
  providerProfile?: unknown;
  workflowId?: unknown;
  source?: unknown;
};

export type HostBridgeProviderProfileValidateResult = {
  valid: true;
  normalizedProfile: {
    schema: string;
    backendId: string;
    providerOptions: Record<string, unknown>;
  };
  descriptor: ProviderProfileDescriptor;
  diagnostics: [];
  source: ProviderProfileValidationSource;
  profileFingerprint: string;
};

export type HostBridgeTaskFilters = {
  workflowId?: string;
  backendId?: string;
  backendType?: string;
  requestId?: string;
  submissionId?: string;
  runId?: string;
  state?: string;
  includeHistory?: boolean;
  activeOnly?: boolean;
  limit?: number;
};

export type HostBridgeWorkflowTaskDto = {
  id: string;
  runId: string;
  workflowRunId: string;
  submissionId?: string;
  submissionUnitId?: string;
  jobId: string;
  skillRunId?: string;
  runKey?: string;
  requestId?: string;
  sequenceStepId?: string;
  sequenceStepIndex?: number;
  sequenceFinalStepId?: string;
  sequenceRole?: "single" | "sequence_step";
  engine?: string;
  targetParentID?: number;
  workflowId: string;
  workflowLabel: string;
  taskName: string;
  inputUnitIdentity?: string;
  inputUnitLabel?: string;
  providerId?: string;
  requestKind?: string;
  backendId?: string;
  backendType?: string;
  backendBaseUrl?: string;
  state: WorkflowTaskRecord["state"];
  canReply?: boolean;
  canCancelBackendRun?: boolean;
  error?: string;
  createdAt: string;
  updatedAt: string;
  source: "active" | "history";
  archivedAt?: string;
};

export type HostBridgeRunLiveness =
  | "active"
  | "waiting"
  | "failed_retriable"
  | "terminal"
  | "unknown";

export type HostBridgeSkillRunActions = {
  canReply: boolean;
  canConnect: boolean;
  canCancelWorkflow: boolean;
  isFailedRetriable: boolean;
};

export type HostBridgeSkillRunDto = {
  skillRunId: string;
  workflowRunId: string;
  workflowId?: string;
  workflowLabel?: string;
  taskName: string;
  state: WorkflowTaskRecord["state"];
  liveness: HostBridgeRunLiveness;
  updatedAt: string;
  createdAt?: string;
  jobId?: string;
  requestId?: string;
  backendId?: string;
  backendType?: string;
  providerId?: string;
  requestKind?: string;
  skillId?: string;
  skillName?: string;
  skillLabel?: string;
  sequenceStepId?: string;
  sequenceStepIndex?: number;
  sequenceFinalStepId?: string;
  sequenceRole?: "single" | "sequence_step";
  actions: HostBridgeSkillRunActions;
};

export type HostBridgeActiveTaskDto = {
  workflowRunId: string;
  skillRunId: string;
  workflowId?: string;
  taskName: string;
  state: WorkflowTaskRecord["state"];
  liveness: HostBridgeRunLiveness;
  updatedAt: string;
  sequenceStepId?: string;
  sequenceStepIndex?: number;
  sequenceFinalStepId?: string;
  actions: HostBridgeSkillRunActions;
};

export type HostBridgeWorkflowRunStatus = {
  runId: string;
  workflowRunId: string;
  found: boolean;
  state:
    | "queued"
    | "running"
    | "waiting"
    | "succeeded"
    | "failed"
    | "canceled"
    | "unknown";
  workflowId?: string;
  workflowLabel?: string;
  liveness: HostBridgeRunLiveness;
  skillRuns: HostBridgeSkillRunDto[];
  currentSkillRunId?: string;
  tasks: HostBridgeWorkflowTaskDto[];
  summary: HostBridgeTaskSummary;
  updatedAt?: string;
};

export type HostBridgeWorkflowCancelResult = {
  accepted: boolean;
  workflowRunId: string;
  cancelRequestedAt: string;
  affectedSkillRuns: HostBridgeSkillRunDto[];
  permission: HostBridgePermissionDecision;
};

export type HostBridgeSkillRunEventDto = {
  eventId: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  workflowRunId?: string;
  skillRunId: string;
  workflowId?: string;
  taskName?: string;
  state?: string;
  liveness?: HostBridgeRunLiveness;
  summary: string;
  actions?: HostBridgeSkillRunActions;
};

export type HostBridgeTaskSummary = {
  total: number;
  queued: number;
  running: number;
  waiting_user: number;
  waiting_auth: number;
  succeeded: number;
  failed: number;
  canceled: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

export function getHostBridgeWorkflowControlManifest(): HostBridgeWorkflowControlManifest {
  return {
    supported: true,
    endpoints: [
      "GET /bridge/v2/workflows",
      "POST /bridge/v2/workflows/describe",
      "POST /bridge/v2/workflows/validate",
      "POST /bridge/v2/workflows/requirements",
      "GET /bridge/v2/workflows/provider-profiles",
      "POST /bridge/v2/workflows/provider-profiles/describe",
      "POST /bridge/v2/workflows/provider-profiles/validate",
      "POST /bridge/v2/workflows/provider-profiles/refresh",
      "POST /bridge/v2/workflows/defaults",
      "POST /bridge/v2/workflows/submit",
      "POST /bridge/v2/workflows/agent-run",
      "POST /bridge/v2/workflows/agent-runs/{agentRunId}/apply",
      "GET /bridge/v2/workflows/agent-runs/{agentRunId}/apply",
      "GET /bridge/v2/workflows/runs",
      "GET /bridge/v2/workflows/runs/{workflowRunId}",
      "POST /bridge/v2/workflows/runs/{workflowRunId}/cancel",
      "GET /bridge/v2/tasks",
      "GET /bridge/v2/tasks/active",
      "GET /bridge/v2/tasks/recent",
      "GET /bridge/v2/skill-runs/{skillRunId}",
      "GET /bridge/v2/skill-runs/{skillRunId}/events",
      "GET /bridge/v2/skill-runs/recent",
      "POST /bridge/v2/skill-runs/{skillRunId}/reply",
      "POST /bridge/v2/skill-runs/{skillRunId}/connect",
      "GET /bridge/v2/notifications",
      "POST /bridge/v2/notifications/ack",
    ],
    explicitInputRequired: true,
    submitRequiresApproval:
      getHostBridgeApprovalRequirement("workflow.submit") ===
      "zotero-ui-required",
  };
}

export function listHostBridgeWorkflows(): HostBridgeWorkflowSummary[] {
  return getVisibleLoadedWorkflowEntries().map((entry) => {
    const manifest = entry.manifest;
    const manifestContract = projectWorkflowManifestContract(manifest);
    return {
      id: manifest.id,
      label: localizeWorkflowLabel(entry),
      description: normalizeString(manifest.description),
      executionModes: manifestContract.executionModes,
      provider: manifest.provider,
      version: manifest.version,
      sourceKind:
        entry.workflowSourceKind || getLoadedWorkflowSourceById(manifest.id),
      packageId: entry.packageId,
      configurable: Object.keys(manifest.parameters || {}).length > 0,
      acceptsNoSelection: manifestContract.selection.acceptsNoSelection,
      inputs: manifestContract.selection.inputs,
      validateSelection: manifestContract.selection.validation,
      parameters: Object.keys(manifest.parameters || {}),
      resultEvidence: manifestContract.resultEvidence,
      supportedInvocationModes: manifestContract.supportedInvocationModes,
      resourceRequirements: manifestContract.resourceRequirements,
      nonInteractiveSupported: supportsHostBridgeNonInteractive(manifest),
    };
  });
}

function getWorkflowById(workflowId: string) {
  return getVisibleLoadedWorkflowEntries().find(
    (entry) => entry.manifest.id === workflowId,
  );
}

function createBridgeWindow() {
  return {
    ZoteroPane: {
      getSelectedItems: () => {
        throw new Error(
          "Host Bridge workflow preparation cannot read the Zotero UI selection",
        );
      },
    },
    alert: () => undefined,
    confirm: () => {
      throw createWorkflowInteractionRequiredError("window.confirm");
    },
  } as unknown as _ZoteroTypes.MainWindow;
}

function parseItemRef(raw: unknown): HostBridgeWorkflowItemRef | null {
  try {
    assertSelectionRef(raw);
    return { libraryId: raw.libraryId, key: raw.key.trim() };
  } catch {
    return null;
  }
}

function codedWorkflowValidationError(code: string, message: string) {
  const error = new Error(message);
  (error as { code?: string }).code = code;
  return error;
}

function isUnsafeProviderProfileKey(key: string) {
  const normalized = key.toLowerCase().replace(/[_-]/g, "");
  return (
    normalized.includes("token") ||
    normalized.includes("secret") ||
    normalized.includes("password") ||
    normalized.includes("auth") ||
    normalized.includes("baseurl") ||
    normalized.includes("path") ||
    normalized === "url" ||
    normalized === "endpoint"
  );
}

function isLocalOrBackendAddress(value: string) {
  const trimmed = value.trim();
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^file:\/\//i.test(trimmed) ||
    /^[A-Za-z]:[\\/]/.test(trimmed) ||
    /^[/\\]/.test(trimmed) ||
    /^~[/\\]/.test(trimmed)
  );
}

function rejectUnsafeProviderProfileValue(value: unknown, path: string) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      rejectUnsafeProviderProfileValue(entry, `${path}[${index}]`),
    );
    return;
  }
  if (isObject(value)) {
    for (const [key, entry] of Object.entries(value)) {
      if (isUnsafeProviderProfileKey(key)) {
        throw codedWorkflowValidationError(
          "invalid_workflow_submit_request",
          `providerProfile must not contain sensitive or environment-bound field: ${path}.${key}`,
        );
      }
      rejectUnsafeProviderProfileValue(entry, `${path}.${key}`);
    }
    return;
  }
  if (typeof value === "string" && isLocalOrBackendAddress(value)) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      `providerProfile must not contain backend URLs or local paths: ${path}`,
    );
  }
}

function parseWorkflowOptions(raw: unknown) {
  if (typeof raw === "undefined" || raw === null) {
    return {};
  }
  if (!isObject(raw)) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "workflowOptions must be a JSON object",
    );
  }
  return { ...raw };
}

function parseProviderProfile(raw: unknown) {
  if (typeof raw === "undefined" || raw === null) {
    return {
      providerOptions: {},
    };
  }
  if (!isObject(raw)) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "providerProfile must be a JSON object",
    );
  }
  const allowed = new Set(["schema", "backendId", "providerOptions"]);
  const forbidden = Object.keys(raw).filter((key) => !allowed.has(key));
  if (forbidden.length > 0) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      `providerProfile contains unsupported fields: ${forbidden.join(", ")}`,
    );
  }
  const schema = normalizeString(raw.schema);
  if (schema && schema !== "zotero-bridge.provider-profile.v1") {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "providerProfile.schema must be zotero-bridge.provider-profile.v1",
    );
  }
  const providerOptionsRaw = raw.providerOptions;
  if (
    typeof providerOptionsRaw !== "undefined" &&
    providerOptionsRaw !== null &&
    !isObject(providerOptionsRaw)
  ) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "providerProfile.providerOptions must be a JSON object",
    );
  }
  if (isObject(providerOptionsRaw)) {
    rejectUnsafeProviderProfileValue(
      providerOptionsRaw,
      "providerProfile.providerOptions",
    );
  }
  const backendId = normalizeString(raw.backendId);
  return {
    ...(backendId ? { backendId } : {}),
    providerOptions: isObject(providerOptionsRaw)
      ? { ...providerOptionsRaw }
      : {},
  };
}

function parseWorkflowSelection(
  raw: unknown,
  errorCode = "invalid_workflow_submit_request",
): HostBridgeWorkflowSelection {
  if (!isObject(raw)) {
    throw codedWorkflowValidationError(errorCode, "selection is required");
  }
  if (
    raw.kind === "none" &&
    Object.keys(raw).length === 1 &&
    Object.prototype.hasOwnProperty.call(raw, "kind")
  ) {
    return { kind: "none" };
  }
  if (raw.kind !== undefined && raw.kind !== "items") {
    throw codedWorkflowValidationError(
      errorCode,
      "selection.kind must be items or none",
    );
  }
  const hasKind = Object.prototype.hasOwnProperty.call(raw, "kind");
  if (
    Object.keys(raw).length !== (hasKind ? 2 : 1) ||
    !Object.prototype.hasOwnProperty.call(raw, "items")
  ) {
    throw codedWorkflowValidationError(
      errorCode,
      "selection.items must contain only complete portable refs",
    );
  }
  if (!Array.isArray(raw.items)) {
    throw codedWorkflowValidationError(
      errorCode,
      "selection.items must contain complete portable refs",
    );
  }
  const items = raw.items
    .map(parseItemRef)
    .filter((entry): entry is HostBridgeWorkflowItemRef => !!entry);
  if (items.length !== raw.items.length || items.length === 0) {
    throw codedWorkflowValidationError(
      errorCode,
      "selection.items must contain complete portable refs",
    );
  }
  return {
    kind: "items",
    items,
  };
}

function buildWorkflowExecutionOptions(args: {
  workflowOptions: Record<string, unknown>;
  providerProfile: HostBridgeWorkflowSubmitPlan["providerProfile"];
  hostOptions?: unknown;
}): WorkflowExecutionOptions {
  return mergeExecutionOptions(
    {},
    {
      ...(args.providerProfile.backendId
        ? { backendId: args.providerProfile.backendId }
        : {}),
      workflowParams: { ...args.workflowOptions },
      providerOptions: { ...args.providerProfile.providerOptions },
      ...(typeof args.hostOptions === "undefined"
        ? {}
        : {
            hostOptions:
              args.hostOptions as WorkflowExecutionOptions["hostOptions"],
          }),
    },
  );
}

function parseHostBridgeWorkflowRequestBase(
  payload:
    | HostBridgeWorkflowSubmitRequest
    | HostBridgeWorkflowDescribeRequest
    | HostBridgeWorkflowValidateRequest,
  errorCode: string,
) {
  const workflowId = normalizeString(payload?.workflowId);
  if (!workflowId) {
    throw codedWorkflowValidationError(errorCode, "workflowId is required");
  }
  let workflowOptions: Record<string, unknown>;
  try {
    workflowOptions = parseWorkflowOptions(payload.workflowOptions);
  } catch (error) {
    if (error && typeof error === "object") {
      (error as { code?: string }).code = errorCode;
    }
    throw error;
  }
  return {
    workflowId,
    workflowOptions,
  };
}

export function parseHostBridgeWorkflowSubmitRequest(
  payload: HostBridgeWorkflowSubmitRequest,
): HostBridgeWorkflowSubmitPlan {
  if (typeof payload?.input !== "undefined") {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "workflow submit uses selection, workflowOptions, and providerProfile; input is not supported",
    );
  }
  const base = parseHostBridgeWorkflowRequestBase(
    payload,
    "invalid_workflow_submit_request",
  );
  const providerProfile = parseProviderProfile(payload.providerProfile);
  const selection = parseWorkflowSelection(payload.selection);
  const resourceBindings = parseWorkflowResourceBindings(
    payload.resourceBindings,
  );
  return {
    ...base,
    providerProfile,
    providerProfileProvided: Object.prototype.hasOwnProperty.call(
      payload || {},
      "providerProfile",
    ),
    executionOptions: buildWorkflowExecutionOptions({
      workflowOptions: base.workflowOptions,
      providerProfile,
      hostOptions: payload.hostOptions,
    }),
    selection,
    ...(resourceBindings ? { resourceBindings } : {}),
  };
}

function assertWorkflowOnlyRequest(
  payload:
    | HostBridgeWorkflowDescribeRequest
    | HostBridgeWorkflowValidateRequest,
  errorCode: string,
) {
  if (Object.prototype.hasOwnProperty.call(payload || {}, "providerProfile")) {
    throw codedWorkflowValidationError(
      errorCode,
      "providerProfile is only accepted by workflow submit; use workflow provider-profile endpoints for discovery and validation",
    );
  }
}

export function parseHostBridgeWorkflowAgentRunRequest(
  payload: HostBridgeWorkflowAgentRunRequest,
): HostBridgeWorkflowAgentRunPlan {
  const workflowId = normalizeString(payload?.workflowId);
  if (!workflowId) {
    throw codedWorkflowValidationError(
      "invalid_workflow_agent_run_request",
      "workflowId is required",
    );
  }
  for (const key of [
    "workflowOptions",
    "providerProfile",
    "agentEngine",
    "input",
  ] as const) {
    if (typeof payload?.[key] !== "undefined") {
      throw codedWorkflowValidationError(
        "invalid_workflow_agent_run_request",
        `${key} is not accepted by workflow agent-run`,
      );
    }
  }
  if (
    typeof payload?.delivery !== "undefined" &&
    (!payload.delivery ||
      typeof payload.delivery !== "object" ||
      Array.isArray(payload.delivery))
  ) {
    throw codedWorkflowValidationError(
      "invalid_workflow_agent_run_request",
      "delivery must be an object when provided",
    );
  }
  return {
    workflowId,
    selection: parseWorkflowSelection(
      payload?.selection,
      "invalid_workflow_agent_run_request",
    ),
  };
}

export async function describeHostBridgeWorkflow(
  payload: HostBridgeWorkflowDescribeRequest,
): Promise<HostBridgeWorkflowDescribeResult> {
  assertWorkflowOnlyRequest(payload, "invalid_workflow_describe_request");
  const base = parseHostBridgeWorkflowRequestBase(
    payload,
    "invalid_workflow_describe_request",
  );
  const workflow = getWorkflowById(base.workflowId);
  if (!workflow) {
    const error = new Error("workflow not found");
    (error as { code?: string }).code = "workflow_not_found";
    throw error;
  }
  const descriptor = await buildWorkflowSettingsUiDescriptor({
    workflow,
    draft: { workflowParams: base.workflowOptions },
    candidateBackends: [],
    autoSelectFallbackProfile: false,
    ignoreSavedSettings: true,
  });
  const manifestContract = projectWorkflowManifestContract(workflow.manifest);
  const agentRequiredParameters = manifestContract.requiredWorkflowOptions;
  return {
    workflowId: workflow.manifest.id,
    workflowLabel: localizeWorkflowLabel(workflow),
    description: normalizeString(workflow.manifest.description),
    declaredExecutionModes: manifestContract.executionModes,
    supportedInvocationModes: manifestContract.supportedInvocationModes,
    resourceRequirements: manifestContract.resourceRequirements,
    nonInteractiveSupported: supportsHostBridgeNonInteractive(
      workflow.manifest,
    ),
    resultEvidence: manifestContract.resultEvidence,
    selection: {
      acceptsNoSelection: manifestContract.selection.acceptsNoSelection,
      inputs: manifestContract.selection.inputs,
      validateSelection: manifestContract.selection.validation,
    },
    workflowOptions: {
      schema: descriptor.workflowSchemaEntries,
      normalized: descriptor.workflowParams,
    },
    providerRequirements: {
      ...manifestContract.providerRequirements,
      requiredCapabilities: manifestContract.providerRequirements.requestKind
        ? [manifestContract.providerRequirements.requestKind]
        : [],
    },
    executionModes: {
      hostOwned: {
        supported:
          manifestContract.resourceRequirements.length === 0 ||
          supportsHostBridgeNonInteractive(workflow.manifest),
        command: "workflow submit",
        acceptsWorkflowOptions: true,
        monitorable: true,
        requiresApplyBack: false,
        requiredParameters: agentRequiredParameters,
      },
      agentOwned: {
        supported: agentRequiredParameters.length === 0,
        command: "workflow agent-run",
        acceptsWorkflowOptions: false,
        monitorable: false,
        requiresApplyBack: true,
        requiredParameters: agentRequiredParameters,
        ...(agentRequiredParameters.length
          ? {
              blockedReason:
                "workflow agent-run cannot supply required workflow options",
            }
          : {}),
      },
    },
    ...(descriptor.blockedReason
      ? { blockedReason: descriptor.blockedReason }
      : {}),
  };
}

export async function validateHostBridgeWorkflow(
  payload: HostBridgeWorkflowValidateRequest,
): Promise<HostBridgeWorkflowValidateResult> {
  assertWorkflowOnlyRequest(payload, "invalid_workflow_validate_request");
  if (typeof payload?.input !== "undefined") {
    throw codedWorkflowValidationError(
      "invalid_workflow_validate_request",
      "workflow validate uses selection and workflowOptions; input is not supported",
    );
  }
  const base = parseHostBridgeWorkflowRequestBase(
    payload,
    "invalid_workflow_validate_request",
  );
  const selection = parseWorkflowSelection(
    payload.selection,
    "invalid_workflow_validate_request",
  );
  const workflow = getWorkflowById(base.workflowId);
  if (!workflow) {
    const error = new Error("workflow not found");
    (error as { code?: string }).code = "workflow_not_found";
    throw error;
  }
  if (
    selection.kind === "none" &&
    !canWorkflowRunWithoutSelection(workflow.manifest)
  ) {
    throw codedWorkflowValidationError(
      "invalid_workflow_validate_request",
      "selection.kind=none is only valid for no-selection workflows",
    );
  }
  const descriptor = await buildWorkflowSettingsUiDescriptor({
    workflow,
    draft: { workflowParams: base.workflowOptions },
    candidateBackends: [],
    ignoreSavedSettings: true,
    resolveDynamicOptions: false,
  });
  assertRequiredWorkflowParameters(
    workflow.manifest,
    descriptor.workflowParams,
  );
  const resources = await validateWorkflowResourceBindings({
    manifest: workflow.manifest,
    raw: payload.resourceBindings,
  });
  return {
    workflowId: workflow.manifest.id,
    workflowLabel: localizeWorkflowLabel(workflow),
    ready: true,
    selection,
    workflowOptions: { ...descriptor.workflowParams },
    diagnostics: [],
    ...(resources.bindings ? { resourceBindings: resources.bindings } : {}),
  };
}

export async function requirementsForHostBridgeWorkflow(
  payload: HostBridgeWorkflowDescribeRequest,
): Promise<HostBridgeWorkflowDescribeResult> {
  return describeHostBridgeWorkflow(payload);
}

export async function listHostBridgeProviderProfiles() {
  return {
    schema: "zotero-bridge.provider-profile-list.v1",
    profiles: await listProviderProfileBackends(),
  };
}

export async function getHostBridgeWorkflowDefaults(payload: {
  workflowId?: unknown;
}) {
  const workflowId = normalizeString(payload?.workflowId);
  if (!workflowId) {
    throw codedWorkflowValidationError(
      "invalid_workflow_defaults_request",
      "workflowId is required",
    );
  }
  const workflow = getWorkflowById(workflowId);
  if (!workflow) {
    const error = new Error("workflow not found");
    (error as { code?: string }).code = "workflow_not_found";
    throw error;
  }
  const settings = getWorkflowSettings(workflowId);
  const backendId = normalizeString(settings.backendId);
  const providerOptions = isObject(settings.providerOptions)
    ? { ...settings.providerOptions }
    : {};
  let candidateDiagnostics: Array<{ code: string; message: string }> = [];
  let descriptor: ProviderProfileDescriptor | undefined;
  try {
    rejectUnsafeProviderProfileValue(
      providerOptions,
      "providerProfile.providerOptions",
    );
  } catch (error) {
    candidateDiagnostics = [
      {
        code: "invalid_provider_profile",
        message:
          error instanceof Error
            ? error.message
            : String(error || "invalid provider profile"),
      },
    ];
  }
  if (backendId && candidateDiagnostics.length === 0) {
    try {
      descriptor = await describeProviderProfile(backendId);
    } catch (error) {
      candidateDiagnostics = [
        {
          code:
            (error as { code?: string }).code || "provider_profile_unavailable",
          message:
            error instanceof Error
              ? error.message
              : String(error || "unknown error"),
        },
      ];
    }
  }
  return {
    schema: "zotero-bridge.workflow-defaults.v1",
    workflowId,
    workflowLabel: localizeWorkflowLabel(workflow),
    settingsRevision: getWorkflowSettingsRevision(),
    hasDefault: Boolean(backendId),
    diagnostics: candidateDiagnostics,
    ...(backendId &&
    candidateDiagnostics.every(
      (entry) => entry.code !== "invalid_provider_profile",
    )
      ? {
          providerProfile: {
            schema: "zotero-bridge.provider-profile.v1",
            backendId,
            providerOptions,
          },
          ...(descriptor ? { descriptor } : {}),
        }
      : {}),
  };
}

export async function describeHostBridgeProviderProfile(
  payload: HostBridgeProviderProfileDescribeRequest,
) {
  if (Object.prototype.hasOwnProperty.call(payload || {}, "workflowId")) {
    throw codedWorkflowValidationError(
      "invalid_provider_profile_request",
      "provider profile describe does not accept workflowId",
    );
  }
  return describeProviderProfile(payload?.backendId);
}

export async function validateHostBridgeProviderProfile(
  payload: HostBridgeProviderProfileValidateRequest,
): Promise<HostBridgeProviderProfileValidateResult> {
  if (Object.prototype.hasOwnProperty.call(payload || {}, "workflowId")) {
    throw codedWorkflowValidationError(
      "invalid_provider_profile_request",
      "provider profile validate does not accept workflowId",
    );
  }
  const source =
    payload?.source === "environment-default" ||
    payload?.source === "host-default"
      ? payload.source
      : "explicit";
  const result = await validateProviderProfile(
    payload?.providerProfile,
    source,
  );
  return {
    valid: true,
    normalizedProfile: result.normalizedProfile,
    descriptor: result.descriptor,
    diagnostics: [],
    source: result.source,
    profileFingerprint: result.profileFingerprint,
  };
}

export async function refreshHostBridgeProviderProfile(payload: {
  backendId?: unknown;
}) {
  const backendId = normalizeString(payload?.backendId);
  if (!backendId) {
    throw codedWorkflowValidationError(
      "invalid_provider_profile_request",
      "backendId is required",
    );
  }
  const backends = await listBackendInstances();
  const backend = backends.find((entry) => entry.id === backendId);
  if (!backend) {
    throw new ProviderProfileError(
      "provider_profile_backend_not_found",
      `Backend not found: ${backendId}`,
      { backendId },
    );
  }
  if (backend.type !== "acp") {
    throw codedWorkflowValidationError(
      "provider_profile_refresh_unsupported",
      "Profile refresh is only supported for ACP backends",
    );
  }
  const result = await probeAcpBackendRuntimeOptions({ backend });
  persistBackendsConfig(
    backends.map((entry) => (entry.id === backendId ? result.backend : entry)),
  );
  if (!result.ok) {
    throw codedWorkflowValidationError(
      "provider_profile_refresh_failed",
      result.error || "ACP profile refresh failed",
    );
  }
  return {
    schema: "zotero-bridge.provider-profile-refresh.v1",
    backendId,
    refreshed: true,
    descriptor: await describeProviderProfile(backendId),
  };
}

function selectionRefsForSelection(
  selection: HostBridgeWorkflowSelection,
): PortableItemRef[] {
  return selection.kind === "none" ? [] : [...selection.items];
}

export async function prepareHostBridgeWorkflowSubmit(
  payload: HostBridgeWorkflowSubmitRequest,
): Promise<{ plan: HostBridgeWorkflowSubmitPlan; workflow: LoadedWorkflow }> {
  let plan = parseHostBridgeWorkflowSubmitRequest(payload);
  const workflow = getWorkflowById(plan.workflowId);
  if (!workflow) {
    const error = new Error("workflow not found");
    (error as { code?: string }).code = "workflow_not_found";
    throw error;
  }
  if (
    plan.selection.kind === "none" &&
    !canWorkflowRunWithoutSelection(workflow.manifest)
  ) {
    throw codedWorkflowValidationError(
      "invalid_workflow_submit_request",
      "selection.kind=none is only valid for no-selection workflows",
    );
  }
  const descriptor = await buildWorkflowSettingsUiDescriptor({
    workflow,
    draft: plan.executionOptions,
    resolveDynamicOptions: false,
    ignoreSavedSettings: true,
  });
  assertRequiredWorkflowParameters(
    workflow.manifest,
    descriptor.workflowParams,
  );
  const resources = await validateWorkflowResourceBindings({
    manifest: workflow.manifest,
    raw: plan.resourceBindings,
  });
  plan = {
    ...plan,
    ...(resources.bindings ? { resourceBindings: resources.bindings } : {}),
  };
  const explicitBackendId = normalizeString(plan.providerProfile.backendId);
  if (explicitBackendId && descriptor.selectedProfile !== explicitBackendId) {
    throw codedWorkflowValidationError(
      "workflow_provider_incompatible",
      "providerProfile.backendId is not compatible with this workflow",
    );
  }
  if (
    descriptor.requiresBackendProfile &&
    (!plan.providerProfileProvided || !explicitBackendId)
  ) {
    throw codedWorkflowValidationError(
      "provider_profile_required",
      "A provider profile is required for this workflow; validate and submit an explicit profile.",
    );
  }
  if (explicitBackendId) {
    const validated = await validateProviderProfile({
      schema: "zotero-bridge.provider-profile.v1",
      backendId: explicitBackendId,
      providerOptions: plan.providerProfile.providerOptions,
    });
    plan = {
      ...plan,
      providerProfile: {
        backendId: validated.normalizedProfile.backendId,
        providerOptions: validated.normalizedProfile.providerOptions,
      },
      executionOptions: buildWorkflowExecutionOptions({
        workflowOptions: plan.workflowOptions,
        providerProfile: {
          backendId: validated.normalizedProfile.backendId,
          providerOptions: validated.normalizedProfile.providerOptions,
        },
      }),
    };
  }
  return { plan, workflow };
}

export async function prepareHostBridgeWorkflowAgentRun(
  payload: HostBridgeWorkflowAgentRunRequest,
): Promise<{ plan: HostBridgeWorkflowAgentRunPlan; workflow: LoadedWorkflow }> {
  const plan = parseHostBridgeWorkflowAgentRunRequest(payload);
  const workflow = getWorkflowById(plan.workflowId);
  if (!workflow) {
    const error = new Error("workflow not found");
    (error as { code?: string }).code = "workflow_not_found";
    throw error;
  }
  assertRequiredWorkflowParameters(workflow.manifest, {});
  return { plan, workflow };
}

function safeAgentRunSegment(value: unknown, fallback: string) {
  const text = normalizeString(value)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return text || fallback;
}

function requestRecord(request: unknown): Record<string, unknown> {
  return isObject(request) ? request : {};
}

function nestedRecord(
  source: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = source[key];
  return isObject(value) ? value : {};
}

function resolveAgentRunRequestKind(args: {
  workflow: LoadedWorkflow;
  request: unknown;
}) {
  const record = requestRecord(args.request);
  return (
    normalizeString(record.kind) ||
    normalizeString(args.workflow.manifest.request?.kind)
  );
}

function resolveAgentRunSkillId(args: {
  workflow: LoadedWorkflow;
  request: unknown;
  index: number;
}) {
  const record = requestRecord(args.request);
  const create = nestedRecord(record, "create");
  const requestJson = nestedRecord(nestedRecord(record, "request"), "json");
  const sequenceSteps = args.workflow.manifest.request?.sequence?.steps || [];
  const sequenceStep = sequenceSteps[args.index];
  return (
    normalizeString(record.skill_id) ||
    normalizeString(record.skillId) ||
    normalizeString(create.skill_id) ||
    normalizeString(requestJson.skill_id) ||
    normalizeString(sequenceStep?.skill_id) ||
    normalizeString(args.workflow.manifest.request?.create?.skill_id)
  );
}

function buildAgentRunNamespace(args: {
  workflow: LoadedWorkflow;
  request: unknown;
  index: number;
}) {
  const record = requestRecord(args.request);
  return safeAgentRunSegment(
    normalizeString(record.namespace) ||
      resolveAgentRunSkillId(args) ||
      `${args.workflow.manifest.id}-${args.index + 1}`,
    `request-${args.index + 1}`,
  );
}

function buildAgentRunPreparedRequests(args: {
  workflow: LoadedWorkflow;
  requests: unknown[];
}): HostBridgeAgentRunPreparedRequest[] {
  return args.requests.map((request, index) => {
    const namespace = buildAgentRunNamespace({
      workflow: args.workflow,
      request,
      index,
    });
    const requestIndex = index;
    const agentRequestId = `req-${(index + 1).toString().padStart(3, "0")}-${namespace}`;
    const requestKind = resolveAgentRunRequestKind({
      workflow: args.workflow,
      request,
    });
    const skillId = resolveAgentRunSkillId({
      workflow: args.workflow,
      request,
      index,
    });
    return {
      agentRequestId,
      requestIndex,
      taskName: resolveTaskNameFromRequest(request, index),
      ...(requestKind ? { requestKind } : {}),
      ...(skillId ? { skillId } : {}),
      namespace,
      resultJsonPath: `result/${namespace}/result.json`,
      bundlePath: `bundle/${namespace}/run_bundle.zip`,
      request,
    };
  });
}

export async function buildHostBridgeWorkflowAgentRun(args: {
  payload: HostBridgeWorkflowAgentRunRequest;
  getExecutionOwner: () => Promise<string>;
  approveExternalAssignment?: boolean;
}): Promise<HostBridgeWorkflowAgentRunResult> {
  const { plan, workflow } = await prepareHostBridgeWorkflowAgentRun(
    args.payload,
  );
  if (args.approveExternalAssignment) {
    await requestHostBridgePermission({
      action: "workflow.submit",
      title: "Assign workflow to external connection",
      summary: localizeWorkflowLabel(workflow),
      detail: JSON.stringify({
        workflowId: workflow.manifest.id,
        selection: plan.selection,
      }),
      source: "host-bridge-cli",
    });
    await args.getExecutionOwner();
  }
  const selectionContext = await buildSelectionContext(
    selectionRefsForSelection(plan.selection),
  );
  const applyStatus = await evaluateAgentRunApplyStatus({
    workflow,
    selectionContext,
  });
  const rawRequests = await executeBuildRequests({
    workflow,
    selectionContext,
    validationMode: "handoff",
  });
  const preparedRequests = buildAgentRunPreparedRequests({
    workflow,
    requests: rawRequests,
  });
  const preparedHandoff = await prepareHostBridgeWorkflowAgentRunHandoff({
    selectionContext,
    preparedRequests,
  });
  const inputFiles = await bindWorkflowInputFiles(preparedHandoff.bundleFiles);
  const registry = await scanPluginSkillRegistry();
  for (const request of preparedHandoff.preparedRequests) {
    request.definitionBinding = await buildWorkflowExecutionBinding(
      workflow,
      request,
      inputFiles,
      registry,
    );
  }
  const record = createHostBridgeAgentRunRecord({
    inputFiles,
    executionOwner: await args.getExecutionOwner(),
    workflowId: workflow.manifest.id,
    selection: plan.selection,
    requests: preparedHandoff.preparedRequests,
  });
  try {
    const handoff = await buildHostBridgeWorkflowAgentRunHandoff({
      agentRunId: record.agentRunId,
      expiresAt: record.expiresAt,
      workflow,
      selection: plan.selection,
      selectionContext,
      applyStatus,
      preparedRequests: record.requests,
      selectedFiles: preparedHandoff.selectedFiles,
      bundleFiles: inputFiles,
      registry,
    });
    assertExecutionOwner(record, await args.getExecutionOwner());
    bindHostBridgeExportOwner(
      handoff.bundle.file.fileId,
      record.executionOwner!,
    );
    return handoff;
  } catch (error) {
    abandonHostBridgeAgentRunRecord(record.agentRunId);
    throw error;
  }
}

function parseAgentApplyResults(
  payload: HostBridgeWorkflowAgentApplyRequest,
): HostBridgeWorkflowAgentApplyResultRef[] {
  if (!isObject(payload) || !Array.isArray(payload.results)) {
    throw codedWorkflowValidationError(
      "invalid_agent_run_apply_request",
      "agent-run apply requires body.results",
    );
  }
  const results = payload.results.map(
    (entry): HostBridgeWorkflowAgentApplyResultRef => {
      if (!isObject(entry)) {
        throw codedWorkflowValidationError(
          "invalid_agent_run_apply_request",
          "each result must be an object",
        );
      }
      const agentRequestId = normalizeString(entry.agentRequestId);
      if (
        agentRequestId &&
        Object.prototype.hasOwnProperty.call(entry, "result")
      ) {
        if ("bundle" in entry)
          throw codedWorkflowValidationError(
            "invalid_agent_run_apply_request",
            "Choose one result source",
          );
        return { agentRequestId, result: entry.result };
      }
      const bundle = isObject(entry.bundle) ? entry.bundle : {};
      const kind = normalizeString(bundle.kind);
      if (
        agentRequestId &&
        kind === "managed_file" &&
        typeof bundle.fileId === "string"
      ) {
        return { agentRequestId, bundle: { kind, fileId: bundle.fileId } };
      }
      const path = normalizeString(bundle.path);
      if (!agentRequestId || kind !== "local_path" || !path) {
        throw codedWorkflowValidationError(
          "invalid_agent_run_apply_request",
          "each result requires agentRequestId and bundle { kind: local_path, path }",
        );
      }
      return {
        agentRequestId,
        bundle: {
          kind: "local_path",
          path,
        },
      };
    },
  );
  if (results.length === 0) {
    throw codedWorkflowValidationError(
      "invalid_agent_run_apply_request",
      "agent-run apply requires at least one result",
    );
  }
  return results;
}

function codedAgentApplyError(
  code: string,
  message: string,
  details?: Record<string, unknown>,
) {
  const error = new Error(message);
  (error as { code?: string; details?: Record<string, unknown> }).code = code;
  if (details) {
    (error as { details?: Record<string, unknown> }).details = details;
  }
  return error;
}

async function readRequiredBundleJson(args: {
  bundleReader: BundleReader;
  entryPath: string;
  errorCode: string;
}) {
  let text = "";
  try {
    text = await args.bundleReader.readText(args.entryPath);
  } catch (error) {
    throw codedAgentApplyError(
      args.errorCode,
      `agent-run bundle is missing ${args.entryPath}: ${error instanceof Error ? error.message : String(error || "")}`,
      { entryPath: args.entryPath },
    );
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw codedAgentApplyError(
      args.errorCode,
      `agent-run bundle entry is not valid JSON: ${args.entryPath}`,
      { entryPath: args.entryPath },
    );
  }
}

async function validateAgentApplyBundle(args: {
  bundleReader: BundleReader;
  prepared: HostBridgeAgentRunPreparedRequest;
}) {
  const result = await readRequiredBundleJson({
    bundleReader: args.bundleReader,
    entryPath: args.prepared.resultJsonPath,
    errorCode: "invalid_bundle",
  });
  const manifestPath = `bundle/${args.prepared.namespace}/manifest.json`;
  if (!args.prepared.definitionBinding)
    throw codedAgentApplyError("conflict", "Missing bound workflow contract");
  await validateWorkflowSubmissionResult(
    args.prepared.definitionBinding,
    result,
    args.bundleReader,
  );
  const manifest = await readRequiredBundleJson({
    bundleReader: args.bundleReader,
    entryPath: manifestPath,
    errorCode: "invalid_bundle",
  });
  const manifestRecord = isObject(manifest) ? manifest : {};
  const manifestNamespace = normalizeString(
    manifestRecord.namespace ??
      nestedRecord(manifestRecord, "run").namespace ??
      nestedRecord(manifestRecord, "result").namespace,
  );
  if (manifestNamespace && manifestNamespace !== args.prepared.namespace) {
    throw codedAgentApplyError(
      "invalid_bundle",
      "agent-run bundle namespace does not match prepared request",
      {
        expected: args.prepared.namespace,
        actual: manifestNamespace,
      },
    );
  }
}

async function requestAgentRunApplyPermission(args: {
  workflow: LoadedWorkflow;
  resultCount: number;
  scope?: HostBridgePermissionScope | null;
}) {
  return requestHostBridgePermissionForRequirement({
    action: "workflow.submit",
    title: "Apply workflow agent-run results",
    summary: `Apply ${args.resultCount} agent-run result bundle(s) for workflow ${localizeWorkflowLabel(args.workflow)}.`,
    detail:
      "Host Bridge will import the finalized result bundle(s) into Zotero using the workflow applyResult hook.",
    source: "host-bridge-cli",
    scope: args.scope,
  });
}

function assertExecutionOwner(
  record: HostBridgeAgentRunRecord,
  owner: string | undefined,
) {
  if (!owner || !record.executionOwner || record.executionOwner !== owner) {
    throw codedAgentApplyError(
      "permission_denied",
      "Execution belongs to a different or unavailable assignment",
    );
  }
}

async function requireBoundWorkflow(
  record: HostBridgeAgentRunRecord,
  prepared: HostBridgeAgentRunPreparedRequest,
  batch?: {
    files: Awaited<ReturnType<typeof bindWorkflowInputFiles>>;
    registry: Awaited<ReturnType<typeof scanPluginSkillRegistry>>;
  },
) {
  const workflow = getWorkflowById(record.workflowId);
  if (!workflow || !prepared.definitionBinding) {
    throw codedAgentApplyError(
      "unavailable",
      "The assigned workflow definition is unavailable",
    );
  }
  const paths = new Set(
    prepared.definitionBinding.inputs.map((file) => file.path),
  );
  const files =
    batch?.files ??
    (await bindWorkflowInputFiles(
      (record.inputFiles || []).filter((file) => paths.has(file.bundlePath)),
    ));
  const current = await buildWorkflowExecutionBinding(
    workflow,
    prepared,
    files,
    batch?.registry,
  );
  if (JSON.stringify(current) !== JSON.stringify(prepared.definitionBinding)) {
    throw codedAgentApplyError(
      "conflict",
      "The assigned workflow definition or inputs changed",
    );
  }
  return workflow;
}

async function applyManagedAgentBundle(
  path: string,
  workflow: LoadedWorkflow,
  prepared: HostBridgeAgentRunPreparedRequest,
) {
  const managed = managedWorkflowExecutionAssignment(prepared);
  const bundleReader = createDirectoryBundleReader(path);
  const warnings: string[] = [];
  const runResult = {
    status: "succeeded",
    requestId:
      managed?.kind === "skillrunner-run"
        ? getSkillRunnerRunRecord(managed.runKey)?.requestId
        : (managed?.requestId ?? prepared.agentRequestId),
    ...(managed?.kind === "skillrunner-run"
      ? { fetchType: "bundle" as const }
      : {}),
    resultJsonPath: prepared.resultJsonPath,
    resultArtifactBasePath: `result/${prepared.namespace}`,
    workspaceDir: path,
    bundleDir: path,
    responseJson: {
      provider:
        managed?.kind === "acp" || managed?.kind === "builtin-pi"
          ? managed.kind
          : managed?.kind === "skillrunner-run"
            ? "skillrunner"
            : "agent-run",
      namespace: prepared.namespace,
      resultJsonPath: prepared.resultJsonPath,
    },
  };
  const resultContext = await createWorkflowResultContext({
    bundleOnly: true,
    runResult,
    bundleReader,
    manifest: workflow.manifest,
  });
  await executeApplyResult({
    workflow,
    parent: resolveTargetParentRefFromRequest(prepared.request),
    bundleReader,
    resultContext,
    request: prepared.request,
    runResult,
  });
  // Feedback follows the business write. Its failure cannot revoke successful apply.
  try {
    await collectSkillRunFeedbackSidecar({
      workflow,
      request: prepared.request,
      runResult,
      resultContext,
      bundleReader,
      jobId: prepared.agentRequestId,
    });
  } catch (error) {
    warnings.push(String(error));
  }
  warnings.push(
    ...resultContext.warnings.map(
      (warning) => `${warning.code}: ${warning.message}`,
    ),
  );
  return {
    status: "succeeded" as const,
    evidence: { warnings, errorCount: resultContext.errors.length },
  };
}

type StagedAgentBundle = Awaited<
  ReturnType<typeof stageWorkflowSubmissionBundle>
>;

async function prepareAgentSubmission(
  result: HostBridgeWorkflowAgentApplyResultRef,
  prepared: HostBridgeAgentRunPreparedRequest,
  workspace?: WorkflowArtifactWorkspace,
) {
  let source: Parameters<typeof stageWorkflowSubmissionBundle>[0];
  if (!("bundle" in result))
    source = { inlineJson: JSON.stringify(result.result), workspace };
  else if (result.bundle.kind === "local_path") source = result.bundle.path;
  else {
    const upload = await resolveWorkflowUpload(
      prepared.executionRef!,
      result.bundle.fileId,
    );
    source = result.bundle.fileId.endsWith(".json")
      ? { jsonFile: upload.path }
      : upload.path;
  }
  const bundle = await stageWorkflowSubmissionBundle(
    source,
    prepared.resultJsonPath,
  );
  try {
    await validateAgentApplyBundle({
      bundleReader: createDirectoryBundleReader(bundle.path),
      prepared,
    });
    return bundle;
  } catch (error) {
    await bundle.dispose();
    throw error;
  }
}

export function openAssignedWorkflowExecution(
  executionRef: string,
  caller: {
    getExecutionOwner: () => Promise<string>;
    scope?: HostBridgePermissionScope | null;
    piWorkspace?: WorkflowArtifactWorkspace;
  },
) {
  const runId = executionRef.split("/")[0];
  let assigned: HostBridgeAgentRunPreparedRequest;
  let workflow: LoadedWorkflow;
  let staged = false;
  return openWorkflowAgentExecution({
    executionRef,
    get retainForConsumer() {
      return !!(assigned && managedWorkflowExecutionAssignment(assigned));
    },
    authorize: async (action) => {
      const owner = await caller.getExecutionOwner();
      const record =
        getHostBridgeAgentRunRecord(runId) ??
        getExpiredHostBridgeAgentRunRecord(runId);
      if (!record)
        throw codedAgentApplyError(
          "agent_run_not_found",
          "Execution unavailable",
        );
      assertExecutionOwner(record, owner);
      const prepared = record.requests.find(
        (request) => request.executionRef === executionRef,
      );
      if (!prepared?.definitionBinding)
        throw codedAgentApplyError(
          "unknown_request",
          "Unknown assigned attempt",
        );
      assigned = prepared;
      const managed = managedWorkflowExecutionAssignment(prepared);
      const receipt = getWorkflowExecutionReceiptForRecovery(executionRef);
      if (action !== "get_submission") {
        if (
          record.state !== "prepared" ||
          (action === "acquire" && receipt && receipt.nextAction !== "revise")
        ) {
          throw codedAgentApplyError("conflict", "Execution is closed");
        }
        workflow = await requireBoundWorkflow(record, prepared);
        if (action === "apply" && !managed) {
          const selectionContext = await buildSelectionContext(
            selectionRefsForSelection(record.selection),
          );
          const status = await evaluateAgentRunApplyStatus({
            workflow,
            selectionContext,
          });
          if (!status.allowed)
            throw codedAgentApplyError("apply_not_allowed", status.message);
        }
        assertExecutionOwner(record, await caller.getExecutionOwner());
        const live = getHostBridgeAgentRunRecord(runId);
        if (live?.state !== "prepared")
          throw codedAgentApplyError(
            "conflict",
            "Assignment is no longer active",
          );
        if (
          (action === "report_failure" ||
            (action === "submit_result" && staged)) &&
          !live.perStepDelivery &&
          !claimPerStepWorkflowDelivery(runId)
        )
          throw codedAgentApplyError(
            "conflict",
            "Assignment is already in use",
          );
      }
      const request = requestRecord(prepared.request);
      const contract = buildOutputContract(
        prepared,
        runId,
        record.inputFiles || [],
      );
      return {
        executionRef,
        workflowId: record.workflowId,
        stepId: prepared.definitionBinding.stepId,
        skillId: prepared.skillId,
        input: request.input,
        parameter: request.parameter,
        outputSchema: prepared.definitionBinding.outputSchema,
        expectedArtifacts: prepared.definitionBinding.expectedArtifacts,
        resultJsonPath: prepared.resultJsonPath,
        expectedBundleManifestPath: contract.expectedBundleManifestPath,
        namespace: prepared.namespace,
        fileChannel: contract.fileChannel,
      };
    },
    prepare: async (result: unknown) => {
      const agentRequestId = assigned.agentRequestId;
      const bundle = await prepareAgentSubmission(
        !assigned.managedPi &&
          isObject(result) &&
          result.kind === "managed_file" &&
          typeof result.fileId === "string"
          ? {
              agentRequestId,
              bundle: { kind: "managed_file", fileId: result.fileId },
            }
          : { agentRequestId, result },
        assigned,
        assigned.managedPi ? caller.piWorkspace : undefined,
      );
      const prior = getWorkflowExecutionReceiptForRecovery(executionRef);
      if (
        !managedWorkflowExecutionAssignment(assigned) &&
        (!prior || prior.nextAction === "revise")
      ) {
        try {
          await requestAgentRunApplyPermission({
            workflow,
            resultCount: 1,
            scope: caller.scope,
          });
        } catch (error) {
          await bundle.dispose();
          throw error;
        }
      }
      staged = true;
      return {
        identity: bundle.identity,
        resource: { kind: "managed-bundle" as const, path: bundle.path },
        discard: bundle.dispose,
      };
    },
    verifyAccepted: (resource, identity) =>
      verifyWorkflowSubmissionBundle(
        resource.path,
        assigned.resultJsonPath,
        identity,
      ),
    apply: (resource) =>
      managedWorkflowExecutionAssignment(assigned)?.effect === "step-output"
        ? Promise.resolve({
            status: "succeeded" as const,
            evidence: { effect: "step-output" },
          })
        : applyManagedAgentBundle(resource.path, workflow, assigned),
  });
}

type ManagedWorkflowExecutionOwner =
  | { kind: "acp"; requestId: string }
  | { kind: "skillrunner-run"; runKey: string };

async function prepareManagedWorkflowExecution(
  args: {
    workflow: LoadedWorkflow;
    request: unknown;
    selectionContext: SelectionContext;
    stepId?: string;
    aggregateChild: boolean;
  },
  owner:
    | ManagedWorkflowExecutionOwner
    | { kind: "builtin-pi"; requestId: string },
) {
  const preparedRequests = buildAgentRunPreparedRequests({
    workflow: args.workflow,
    requests: [args.request],
  });
  const handoff = await prepareHostBridgeWorkflowAgentRunHandoff({
    selectionContext: args.selectionContext,
    preparedRequests,
  });
  const inputFiles = await bindWorkflowInputFiles(handoff.bundleFiles);
  const [prepared] = handoff.preparedRequests;
  const effect =
    args.stepId || args.aggregateChild ? "step-output" : "workflow";
  if (owner.kind !== "skillrunner-run") {
    prepared[owner.kind === "acp" ? "managedAcp" : "managedPi"] = {
      requestId: owner.requestId,
      stepId: args.stepId,
      effect,
    };
  } else {
    prepared.managedSkillRunner = {
      runKey: owner.runKey,
      stepId: args.stepId,
      effect,
    };
  }
  prepared.definitionBinding = await buildWorkflowExecutionBinding(
    args.workflow,
    prepared,
    inputFiles,
  );
  const refs = args.selectionContext.items.map((item) => item.ref);
  const record = createHostBridgeAgentRunRecord({
    executionOwner: await (owner.kind === "acp"
      ? trustedAcpExecutionOwner(owner.requestId)
      : owner.kind === "builtin-pi"
        ? trustedPiExecutionOwner(owner.requestId)
        : trustedSkillRunnerExecutionOwner(owner.runKey)),
    workflowId: args.workflow.manifest.id,
    selection: refs.length ? { kind: "items", items: refs } : { kind: "none" },
    inputFiles,
    requests: [prepared],
  });
  return record.requests[0].executionRef!;
}

export function prepareManagedAcpWorkflowExecution(args: {
  requestId: string;
  workflow: LoadedWorkflow;
  request: unknown;
  selectionContext: SelectionContext;
  stepId?: string;
  aggregateChild: boolean;
}) {
  return prepareManagedWorkflowExecution(args, {
    kind: "acp",
    requestId: args.requestId,
  });
}

export function prepareManagedPiWorkflowExecution(
  args: Parameters<typeof prepareManagedAcpWorkflowExecution>[0],
) {
  return prepareManagedWorkflowExecution(
    { ...args, request: managedSkillRequest(args.request) },
    {
      kind: "builtin-pi",
      requestId: args.requestId,
    },
  );
}

function managedSkillRequest(input: unknown) {
  const request = { ...requestRecord(input) };
  // Only business inputs and the feedback flag belong in custody.
  delete request.runtime_options;
  if (requestCollectsSkillRunFeedback(input))
    request.runtime_options = { [SKILL_RUN_FEEDBACK_RUNTIME_OPTION]: true };
  return request;
}

export function prepareManagedSkillRunnerWorkflowExecution(args: {
  runKey: string;
  workflow: LoadedWorkflow;
  request: unknown;
  selectionContext: SelectionContext;
  stepId?: string;
  aggregateChild: boolean;
}) {
  return prepareManagedWorkflowExecution(
    { ...args, request: managedSkillRequest(args.request) },
    {
      kind: "skillrunner-run",
      runKey: args.runKey,
    },
  );
}

export function prepareRecoveredAcpSequenceExecution(
  previousRef: string,
  previousRequestId: string,
  requestId: string,
  stepId: string,
  request: unknown,
) {
  return prepareRecoveredSequenceExecution(
    previousRef,
    previousRequestId,
    requestId,
    stepId,
    request,
    "acp",
  );
}

export function prepareRecoveredSkillRunnerSequenceExecution(
  previousRef: string,
  previousRunKey: string,
  runKey: string,
  stepId: string,
  request: unknown,
) {
  return prepareRecoveredSequenceExecution(
    previousRef,
    previousRunKey,
    runKey,
    stepId,
    request,
    "skillrunner-run",
  );
}

async function prepareRecoveredSequenceExecution(
  previousRef: string,
  previousId: string,
  id: string,
  stepId: string,
  request: unknown,
  kind: ManagedWorkflowExecutionOwner["kind"],
) {
  const previous =
    getHostBridgeAgentRunRecord(previousRef.split("/")[0]) ??
    getExpiredHostBridgeAgentRunRecord(previousRef.split("/")[0]);
  const assignment = previous?.requests.find(
    (r) =>
      r.executionRef === previousRef &&
      (kind === "acp"
        ? r.managedAcp?.requestId === previousId
        : r.managedSkillRunner?.runKey === previousId),
  );
  if (
    !previous ||
    !assignment ||
    getWorkflowExecutionReceiptForRecovery(previousRef)?.status !== "succeeded"
  )
    throw codedAgentApplyError(
      "conflict",
      "Recovered sequence has no successful preceding assignment",
    );
  const workflow = await requireBoundWorkflow(previous, assignment);
  const selectionContext = await buildSelectionContext(
    selectionRefsForSelection(previous.selection),
  );
  const args = {
    workflow,
    selectionContext,
    stepId,
    request,
    aggregateChild: false,
  };
  return kind === "acp"
    ? prepareManagedAcpWorkflowExecution({ ...args, requestId: id })
    : prepareManagedSkillRunnerWorkflowExecution({ ...args, runKey: id });
}

async function readManagedWorkflowExecutionResultForOwner(
  executionRef: string,
  owner: ManagedWorkflowExecutionOwner,
) {
  const runId = executionRef.split("/")[0];
  const record =
    getHostBridgeAgentRunRecord(runId) ??
    getExpiredHostBridgeAgentRunRecord(runId);
  const prepared = record?.requests.find(
    (r) =>
      r.executionRef === executionRef &&
      (owner.kind === "acp"
        ? r.managedAcp?.requestId === owner.requestId
        : r.managedSkillRunner?.runKey === owner.runKey),
  );
  if (!record || !prepared)
    throw codedAgentApplyError(
      "permission_denied",
      owner.kind === "acp"
        ? "Workflow execution is not assigned to this ACP request"
        : "Workflow execution is not assigned to this SkillRunner run",
    );
  const effect =
    owner.kind === "acp"
      ? prepared.managedAcp!.effect
      : prepared.managedSkillRunner!.effect;
  let bundleDir = await getWorkflowExecutionBundleForConsumer(executionRef);
  let receipt = getWorkflowExecutionReceiptForRecovery(executionRef);
  if (receipt?.status === "accepted" && receipt.nextAction === "wait") {
    const execution = openAssignedWorkflowExecution(executionRef, {
      getExecutionOwner: () =>
        owner.kind === "acp"
          ? trustedAcpExecutionOwner(owner.requestId)
          : trustedSkillRunnerExecutionOwner(owner.runKey),
    });
    receipt = await execution.resumeAccepted();
    bundleDir = await getWorkflowExecutionBundleForConsumer(executionRef);
  }
  const workflowId = record.workflowId;
  if (!bundleDir) return { workflowId, receipt };
  const resultJson = await readRequiredBundleJson({
    bundleReader: createDirectoryBundleReader(bundleDir),
    entryPath: prepared.resultJsonPath,
    errorCode: "invalid_bundle",
  });
  return {
    workflowId,
    receipt,
    resultJson,
    bundleDir,
    resultJsonPath: prepared.resultJsonPath,
    effect,
  };
}

export function readManagedWorkflowExecutionResult(
  executionRef: string,
  requestId: string,
) {
  return readManagedWorkflowExecutionResultForOwner(executionRef, {
    kind: "acp",
    requestId,
  });
}

export function readManagedSkillRunnerWorkflowExecutionResult(
  executionRef: string,
  runKey: string,
) {
  return readManagedWorkflowExecutionResultForOwner(executionRef, {
    kind: "skillrunner-run",
    runKey,
  });
}

async function runAcceptedAgentBatch(
  record: HostBridgeAgentRunRecord,
  getOwner: () => Promise<string>,
  recovery: boolean,
) {
  const { agentRunId, workflowId } = record;
  const batch = record.acceptedBatch!;
  const diagnostics = new Map<string, string>();
  const warnings: string[] = [];
  const ids = Object.keys(batch.identities);
  const requests = new Map(
    record.requests.map((req) => [req.agentRequestId, req]),
  );
  for (const id of ids) {
    if (
      recovery &&
      !["accepted", "not_started"].includes(
        resolveAcceptedAgentBatchStep(record, id).status,
      )
    )
      continue;
    const prepared = requests.get(id)!;
    const ref = prepared.executionRef!;
    const path = batch.paths[id];
    let boundWorkflow: LoadedWorkflow;
    const execution = openWorkflowAgentExecution({
      executionRef: ref,
      authorize: async (action) => {
        if (action === "apply") {
          boundWorkflow = await requireBoundWorkflow(record, prepared);
          const selectionContext = await buildSelectionContext(
            selectionRefsForSelection(record.selection),
          );
          const status = await evaluateAgentRunApplyStatus({
            workflow: boundWorkflow,
            selectionContext,
          });
          if (!status.allowed)
            throw codedAgentApplyError("apply_not_allowed", status.message);
        }
        const owner = await getOwner();
        const live = getHostBridgeAgentRunRecord(agentRunId);
        if (!live)
          throw codedAgentApplyError("agent_run_expired", "Execution expired");
        assertExecutionOwner(live, owner);
        if (
          action !== "get_submission" &&
          (live.state !== "applying" ||
            live.acceptedBatch?.identities[id] !== batch.identities[id])
        ) {
          throw codedAgentApplyError(
            "permission_denied",
            "Execution has no active apply grant",
          );
        }
        return {
          executionRef: ref,
          workflowId,
          request: prepared.request,
          binding: prepared.definitionBinding,
        };
      },
      prepare: async () => ({
        identity: batch.identities[id],
        resource: { kind: "managed-bundle" as const, path },
        // The sealed batch already owns this copy.
        discard: async () => {},
      }),
      apply: (resource) =>
        applyManagedAgentBundle(resource.path, boundWorkflow, prepared),
    });
    let receipt: WorkflowExecutionReceipt | undefined;
    let diagnostic: string | undefined;
    try {
      receipt = await execution.getSubmission();
      if (receipt?.status === "accepted" || !receipt) {
        if (recovery) {
          // Verify the protected bytes before resuming a write the Host knows never started.
          await verifyWorkflowSubmissionBundle(
            path,
            prepared.resultJsonPath,
            batch.identities[id],
          );
        }
        if (receipt) receipt = await execution.resumeAccepted();
        else {
          await execution.submitResult(undefined);
          receipt = await execution.waitForProcessing();
        }
      }
    } catch (error) {
      diagnostic = String(error);
      receipt = getWorkflowExecutionReceiptForRecovery(ref);
    }
    if (diagnostic) diagnostics.set(id, diagnostic);
    if (receipt?.status === "succeeded") {
      try {
        await execution.releaseConsumedResult();
      } catch (error) {
        warnings.push(String(error));
      }
    }
  }
  const { outcome, applyReceipt, batchResult } = projectAcceptedAgentBatch(
    record,
    diagnostics,
    warnings,
  );
  if (
    !finishHostBridgeAgentRunRecord({
      agentRunId,
      outcome,
      batchResult,
      receipt: applyReceipt,
    })
  ) {
    throw codedAgentApplyError(
      "conflict",
      "Batch receipt changed during apply",
    );
  }
  assertExecutionOwner(record, await getOwner());
  return batchResult;
}

function pendingAgentBatch(record: HostBridgeAgentRunRecord): never {
  const receipt = getHostBridgeAgentRunApplyReceipt(record.agentRunId);
  throw codedAgentApplyError(
    "agent_run_submission_pending",
    "Read the durable submission receipt",
    {
      status: receipt?.status,
      stateChange: receipt?.stateChange,
      handleConsumption: receipt?.handleConsumption,
      receiptUrl: `/bridge/v2/workflows/agent-runs/${encodeURIComponent(record.agentRunId)}/apply`,
    },
  );
}

export async function applyHostBridgeWorkflowAgentRun(args: {
  allowLocalResultPath?: boolean;
  agentRunId: string;
  payload: HostBridgeWorkflowAgentApplyRequest;
  scope?: HostBridgePermissionScope | null;
  getExecutionOwner?: () => Promise<string>;
}): Promise<HostBridgeWorkflowAgentApplyResult> {
  const agentRunId = normalizeString(args.agentRunId);
  const record = getHostBridgeAgentRunRecord(agentRunId);
  if (!record) {
    const expired = getExpiredHostBridgeAgentRunRecord(agentRunId);
    if (expired)
      assertExecutionOwner(expired, await args.getExecutionOwner?.());
    throw codedAgentApplyError(
      expired ? "agent_run_expired" : "agent_run_not_found",
      "Agent-run is unavailable",
      { agentRunId },
    );
  }
  if (!hasCompleteHostBridgeWorkflowSelection(record.selection)) {
    throw codedAgentApplyError(
      "agent_run_selection_incomplete",
      "Agent-run selection lacks complete portable refs",
    );
  }
  const getOwner = args.getExecutionOwner;
  if (!getOwner)
    throw codedAgentApplyError(
      "permission_denied",
      "Authenticated execution owner required",
    );
  assertExecutionOwner(record, await getOwner());
  if (record.state === "abandoned")
    throw codedAgentApplyError(
      "agent_run_lifecycle_conflict",
      "This assignment was abandoned",
    );
  if (record.sealedAt && !record.acceptedBatch)
    throw codedAgentApplyError(
      "agent_run_already_consumed",
      "Agent-run has already been consumed",
    );

  const workflow = getWorkflowById(record.workflowId);
  async function checkApplyAllowed() {
    if (!workflow)
      throw codedAgentApplyError(
        "workflow_not_found",
        "Assigned workflow is unavailable",
      );
    const selectionContext = await buildSelectionContext(
      selectionRefsForSelection(record!.selection),
    );
    const status = await evaluateAgentRunApplyStatus({
      workflow,
      selectionContext,
    });
    if (!status.allowed)
      throw codedAgentApplyError("apply_not_allowed", status.message, {
        reasonCode: status.reasonCode,
      });
    return workflow;
  }
  if (args.payload?.resumeAccepted === true) {
    if (Object.keys(args.payload).length !== 1 || !record.acceptedBatch)
      throw codedAgentApplyError(
        "invalid_agent_run_apply_request",
        "Recovery requires a previously accepted batch",
      );
    if (record.state === "applying") pendingAgentBatch(record);
    const bound = await checkApplyAllowed();
    await requestAgentRunApplyPermission({
      workflow: bound,
      resultCount: Object.keys(record.acceptedBatch.identities).length,
      scope: args.scope,
    });
    assertExecutionOwner(record, await getOwner());
    const resumed = resumeAcceptedHostBridgeAgentRunRecord(agentRunId);
    if (!resumed) {
      if (record.batchResult) return record.batchResult;
      pendingAgentBatch(record);
    }
    return runAcceptedAgentBatch(resumed, getOwner, true);
  }
  const results = parseAgentApplyResults(args.payload);
  if (
    args.allowLocalResultPath === false &&
    results.some(
      (result) => "bundle" in result && result.bundle.kind === "local_path",
    )
  )
    throw codedAgentApplyError(
      "permission_denied",
      "Remote submissions require an uploaded file or inline result",
    );
  const requests = new Map(
    record.requests.map((request) => [request.agentRequestId, request]),
  );
  const submitted = new Set<string>();
  const units = results.map((result) => {
    const prepared = requests.get(result.agentRequestId);
    if (!prepared)
      throw codedAgentApplyError("unknown_request", "Unknown assigned request");
    if (submitted.has(result.agentRequestId))
      throw codedAgentApplyError(
        "invalid_agent_run_apply_request",
        "Repeated request in batch",
      );
    submitted.add(result.agentRequestId);
    if (!prepared.executionRef || !prepared.definitionBinding)
      throw codedAgentApplyError(
        "conflict",
        "This handoff requires a new execution",
      );
    return { prepared, result };
  });
  const staged = new Map<string, StagedAgentBundle>();
  const uploadedFiles = Object.fromEntries(
    units.flatMap(({ prepared, result }) =>
      "bundle" in result && result.bundle.kind === "managed_file"
        ? [[prepared.agentRequestId, result.bundle.fileId]]
        : [],
    ),
  );
  const knownIdentities = new Map<string, string>();
  let leased = false;
  try {
    if (!record.acceptedBatch) {
      await checkApplyAllowed();
      const paths = new Set(
        units.flatMap(({ prepared }) =>
          prepared.definitionBinding!.inputs.map((file) => file.path),
        ),
      );
      const batch = {
        files: await bindWorkflowInputFiles(
          (record.inputFiles || []).filter((file) =>
            paths.has(file.bundlePath),
          ),
        ),
        registry: await scanPluginSkillRegistry(),
      };
      for (const { prepared } of units)
        await requireBoundWorkflow(record, prepared, batch);
    }
    for (const { result, prepared } of units) {
      const id = result.agentRequestId;
      if (
        uploadedFiles[id] &&
        record.acceptedBatch?.uploadedFiles?.[id] === uploadedFiles[id]
      ) {
        knownIdentities.set(id, record.acceptedBatch.identities[id]);
        continue;
      }
      staged.set(
        result.agentRequestId,
        await prepareAgentSubmission(result, prepared),
      );
    }
    const owner = await getOwner();
    const current = getHostBridgeAgentRunRecord(agentRunId);
    if (!current)
      throw codedAgentApplyError("agent_run_expired", "Execution expired");
    assertExecutionOwner(current, owner);
    const identities = Object.fromEntries([
      ...knownIdentities,
      ...Array.from(staged, ([id, bundle]) => [id, bundle.identity]),
    ]);
    if (current.acceptedBatch) {
      const accepted = current.acceptedBatch.identities;
      if (
        Object.keys(accepted).length !== units.length ||
        Object.entries(identities).some(
          ([id, identity]) => accepted[id] !== identity,
        )
      ) {
        throw codedAgentApplyError(
          "conflict",
          "This attempt already has a different submission",
        );
      }
      if (current.batchResult) return current.batchResult;
      pendingAgentBatch(current);
    }
    if (!acquireHostBridgeAgentRunApplyLease(agentRunId))
      throw codedAgentApplyError(
        "agent_run_lifecycle_conflict",
        "Batch is awaiting admission",
      );
    leased = true;
    const bound = await checkApplyAllowed();
    const permission = await requestAgentRunApplyPermission({
      workflow: bound,
      resultCount: units.length,
      scope: args.scope,
    });
    assertExecutionOwner(record, await getOwner());
    const paths = Object.fromEntries(
      Array.from(staged, ([id, bundle]) => [id, bundle.path]),
    );
    const sealed = sealHostBridgeAgentRunRecord(
      agentRunId,
      {
        agentRunId,
        workflowId: record.workflowId,
        recoverable: false,
        handleConsumption: "consumed",
        status: "applying",
        stateChange: "unchanged",
        results: units.map(({ prepared }) => ({
          agentRequestId: prepared.agentRequestId,
          status: "pending",
        })),
      },
      {
        identities,
        paths,
        uploadedFiles,
        appliedAt: new Date().toISOString(),
        permission,
      },
    );
    if (!sealed)
      throw codedAgentApplyError(
        "agent_run_lifecycle_conflict",
        "Batch admission expired",
      );
    leased = false;
    staged.clear(); // The sealed record owns every path, including requests waiting for their turn.
    return await runAcceptedAgentBatch(sealed, getOwner, false);
  } finally {
    if (leased) releaseHostBridgeAgentRunApplyLease(agentRunId);
    await Promise.allSettled(
      Array.from(staged.values(), (bundle) => bundle.dispose()),
    );
  }
}

export function getHostBridgeWorkflowAgentRunApplyReceipt(
  agentRunId: string,
  owner?: string,
) {
  const record =
    getHostBridgeAgentRunRecord(agentRunId) ||
    getExpiredHostBridgeAgentRunRecord(agentRunId);
  if (record?.executionOwner) assertExecutionOwner(record, owner);
  return getHostBridgeAgentRunApplyReceipt(normalizeString(agentRunId));
}

function projectAgentRunLifecycle(
  record: NonNullable<ReturnType<typeof getHostBridgeAgentRunRecord>>,
): HostBridgeWorkflowAgentRunLifecycleResult {
  const mutable = record.state === "prepared" || record.state === "expired";
  return {
    agentRunId: record.agentRunId,
    workflowId: record.workflowId,
    state: record.state,
    leaseExpiresAt: record.expiresAt,
    retentionExpiresAt: record.retentionExpiresAt,
    renewable: mutable,
    abandonable: mutable,
    ...(record.renewedAt ? { renewedAt: record.renewedAt } : {}),
    ...(record.abandonedAt ? { abandonedAt: record.abandonedAt } : {}),
  };
}

function changeHostBridgeWorkflowAgentRunLifecycle(
  agentRunIdInput: string,
  action: "renew" | "abandon",
  owner?: string,
) {
  const agentRunId = normalizeString(agentRunIdInput);
  const existing =
    getHostBridgeAgentRunRecord(agentRunId) ||
    getExpiredHostBridgeAgentRunRecord(agentRunId);
  if (!existing) {
    throw codedAgentApplyError("agent_run_not_found", "agent-run not found", {
      agentRunId,
    });
  }
  assertExecutionOwner(existing, owner);
  const updated =
    action === "renew"
      ? renewHostBridgeAgentRunRecord(agentRunId)
      : abandonHostBridgeAgentRunRecord(agentRunId);
  if (!updated) {
    throw codedAgentApplyError(
      "agent_run_lifecycle_conflict",
      `agent-run cannot be ${action === "renew" ? "renewed" : "abandoned"} from its current state`,
      { agentRunId, state: existing.state },
    );
  }
  return projectAgentRunLifecycle(updated);
}

export function renewHostBridgeWorkflowAgentRun(
  agentRunId: string,
  owner?: string,
) {
  return changeHostBridgeWorkflowAgentRunLifecycle(agentRunId, "renew", owner);
}

export function abandonHostBridgeWorkflowAgentRun(
  agentRunId: string,
  owner?: string,
) {
  return changeHostBridgeWorkflowAgentRunLifecycle(
    agentRunId,
    "abandon",
    owner,
  );
}

async function evaluateAgentRunApplyStatus(args: {
  workflow: LoadedWorkflow;
  selectionContext: SelectionContext;
}): Promise<HostBridgeWorkflowAgentRunApplyStatus> {
  const validation = await evaluateWorkflowSelection({
    workflow: args.workflow,
    selectionContext: args.selectionContext,
  });
  const allowed = validation.state === "enabled";
  return {
    allowed,
    ...(validation.reasonCode ? { reasonCode: validation.reasonCode } : {}),
    stats: validation.stats,
    message: allowed
      ? "Host-side apply is currently allowed for this selection."
      : "Self-owned execution is allowed, but host-side apply is disabled for this selection.",
  };
}

function describeWorkflowSelection(selection: HostBridgeWorkflowSelection) {
  if (selection.kind === "none") {
    return "Input: no Zotero selection.";
  }
  const count = selection.items.length;
  return `Input: ${count} explicit Zotero item${count === 1 ? "" : "s"}.`;
}

function describeWorkflowExecutionOptions(
  executionOptions: WorkflowExecutionOptions,
) {
  const keys = Object.keys(executionOptions);
  if (!keys.length) {
    return "";
  }
  const preview = keys.slice(0, 4).join(", ");
  const rest = keys.length > 4 ? `, and ${keys.length - 4} more` : "";
  return `Options: ${preview}${rest}.`;
}

function buildWorkflowApprovalRequest(
  workflow: LoadedWorkflow,
  plan: HostBridgeWorkflowSubmitPlan,
) {
  const workflowLabel = localizeWorkflowLabel(workflow);
  const detailLines = [
    `Workflow: ${workflowLabel}`,
    describeWorkflowSelection(plan.selection),
    describeWorkflowExecutionOptions(plan.executionOptions),
    "Source: zotero-bridge CLI.",
    "This may start a workflow backend task and apply workflow results back to Zotero after it completes.",
  ].filter(Boolean);
  return {
    action: "workflow.submit",
    title: "Approve workflow run?",
    summary: `Run "${workflowLabel}" from zotero-bridge.`,
    detail: detailLines.join("\n"),
  };
}

async function resolveWorkflowSubmitPermission(args: {
  approvalRequest: ReturnType<typeof buildWorkflowApprovalRequest>;
  scope?: HostBridgePermissionScope | null;
  timeoutMs?: number;
}): Promise<HostBridgePermissionDecision> {
  return requestHostBridgePermissionForRequirement({
    ...args.approvalRequest,
    source: "host-bridge-cli",
    scope: args.scope,
    timeoutMs: args.timeoutMs,
  });
}

export async function submitHostBridgeWorkflow(args: {
  payload: HostBridgeWorkflowSubmitRequest;
  scope?: HostBridgePermissionScope | null;
  timeoutMs?: number;
}): Promise<HostBridgeWorkflowSubmitResult> {
  const { plan, workflow } = await prepareHostBridgeWorkflowSubmit(
    args.payload,
  );
  const approvalRequest = buildWorkflowApprovalRequest(workflow, plan);
  const permission = await resolveWorkflowSubmitPermission({
    approvalRequest,
    scope: args.scope,
    timeoutMs: args.timeoutMs,
  });
  const inputFileIds = Object.values(
    plan.resourceBindings?.inputs || {},
  ).flatMap((binding) => binding.fileIds);
  const lease = inputFileIds.length
    ? await acquireHostBridgeUploadedFileLease(inputFileIds)
    : null;
  let releaseLeaseOnExit = true;
  let resourceApi:
    | Awaited<ReturnType<typeof createHostBridgeWorkflowResourceApi>>
    | undefined;
  let resourceCleanupDeferred = false;
  let hostLeafScope: ReturnType<typeof createWorkflowHostLeafScope> | undefined;
  try {
    const validatedResources = await validateWorkflowResourceBindings({
      manifest: workflow.manifest,
      raw: plan.resourceBindings,
    });
    resourceApi = await createHostBridgeWorkflowResourceApi({
      workflowId: workflow.manifest.id,
      manifest: workflow.manifest,
      inputs: validatedResources.inputs,
      outputBindings: validatedResources.bindings?.outputs || {},
    });
    const ownerId = `host-bridge-workflow:${workflow.manifest.id}`;
    hostLeafScope = createWorkflowHostLeafScope({
      interactionMode: "non_interactive",
      runScopeId: ownerId,
      logBinding: {
        workflowId: workflow.manifest.id,
        packageId: workflow.packageId || "unknown",
        runId: ownerId,
      },
      resources: resourceApi,
    });
    const researchBundles = createBoundWorkflowResearchBundleApi({
      ownerId,
      images: hostLeafScope.owners.images,
      preparedImages: hostLeafScope.preparedImages,
      resources: resourceApi,
    });
    const runtime = {
      invocationMode: "non-interactive" as const,
      hostApi: createWorkflowHostApi({
        interactionMode: "non_interactive",
        ownerId,
        owners: hostLeafScope.owners,
        preparedImages: hostLeafScope.preparedImages,
        resources: resourceApi,
        researchBundles,
      }),
    };
    const selectionContext = await buildSelectionContext(
      selectionRefsForSelection(plan.selection),
    );
    const messageFormatter = createLocalizedMessageFormatter();
    const win = createBridgeWindow();
    const preparation = await runWorkflowPreparationSeam(
      {
        win,
        workflow,
        messageFormatter,
        executionOptionsOverride:
          plan.executionOptions as unknown as WorkflowExecutionOptions,
        ignoreSavedWorkflowSettings: true,
        selectionContextOverride: selectionContext,
        suppressUiFeedback: true,
        runtime,
      },
      workflowPreparationProductionDeps,
    );
    if (preparation.status !== "ready") {
      throw new Error("workflow preparation halted");
    }

    const duplicateGuard = await runWorkflowUnitDuplicateGuardSeam(
      {
        win,
        workflowId: workflow.manifest.id,
        workflowLabel: localizeWorkflowLabel(workflow),
        units: preparation.prepared.plan.units,
      },
      {
        ...workflowDuplicateGuardProductionDeps,
        confirmDuplicateSubmission: () => {
          throw createWorkflowInteractionRequiredError(
            "workflow.duplicate-confirmation",
          );
        },
      },
    );
    if (duplicateGuard.allowedUnits.length === 0) {
      throw new Error("workflow submission produced no allowed requests");
    }

    const workflowLabel = localizeWorkflowLabel(workflow);
    const submission = await submitPreparedWorkflowUnits(
      {
        prepared: preparation.prepared,
        units: duplicateGuard.allowedUnits,
        workflowLabel,
        skippedByGuard: duplicateGuard.skippedByDuplicate,
        messageFormatter,
        onTerminal: () => {
          hostLeafScope?.dispose();
          void resourceApi?.cleanup();
          if (lease) {
            void releaseHostBridgeUploadedFileLease(lease.leaseId);
            releaseLeaseOnExit = false;
          }
        },
      },
      workflowSubmissionProductionDeps,
    );
    if (submission.admission === "host-queue") {
      resourceCleanupDeferred = true;
      if (lease) {
        releaseLeaseOnExit = false;
      }
      return {
        workflowId: workflow.manifest.id,
        workflowLabel,
        admission: "host-queue",
        submissionId: submission.submissionId!,
        totalUnits: submission.total,
        queuedUnits: submission.queued,
        skippedUnits: submission.skipped,
        submissionUrl: `/bridge/v2/workflows/submissions/${submission.submissionId}`,
        queueUrl: "/bridge/v2/workflows/queue",
        permission,
        resourceOutputs: resourceApi.listOutputs(),
      };
    }

    const summary = await submission.completion;
    const runStates = [...submission.executionResults.values()]
      .map((entry) => entry.runState)
      .filter((entry): entry is NonNullable<typeof entry> => !!entry);
    const workflowRunId = runStates[0]?.runId || "";
    if (summary.failed > 0) {
      throw Object.assign(
        new Error("Workflow execution or Host apply failed"),
        {
          code: "workflow_submit_failed",
          details: {
            workflowId: workflow.manifest.id,
            workflowRunId,
            failedUnits: summary.failed,
            succeededUnits: summary.succeeded,
          },
        },
      );
    }
    return {
      workflowId: workflow.manifest.id,
      workflowLabel,
      admission: "direct",
      workflowRunId,
      jobIds: runStates.flatMap((entry) => entry.jobIds),
      totalJobs: runStates.reduce((total, entry) => total + entry.totalJobs, 0),
      tasks: runStates.flatMap((entry) =>
        listHostBridgeTasks({
          runId: entry.runId,
          includeHistory: false,
        }),
      ),
      permission,
      resourceOutputs: resourceApi.listOutputs(),
    };
  } finally {
    try {
      if (!resourceCleanupDeferred) {
        hostLeafScope?.dispose();
        await resourceApi?.cleanup();
      }
    } finally {
      if (lease && releaseLeaseOnExit) {
        await releaseHostBridgeUploadedFileLease(lease.leaseId);
      }
    }
  }
}

export function listHostBridgeWorkflowQueue(scope?: WorkflowQueueBackendScope) {
  return {
    units: workflowSubmissionQueue.listQueued(scope),
  };
}

export function getHostBridgeWorkflowSubmission(submissionId: string) {
  const submission = workflowSubmissionQueue.getActiveSubmission(
    submissionId as WorkflowSubmissionId,
  );
  if (!submission) {
    const error = new Error("workflow submission not found or already settled");
    (error as { code?: string }).code = "workflow_submission_not_found";
    throw error;
  }
  return submission;
}

export function cancelHostBridgeWorkflowQueueUnit(queueId: string) {
  const result = workflowSubmissionQueue.cancel(
    queueId as WorkflowQueueEntryId,
  );
  if (result.status !== "canceled") {
    const error = new Error("workflow queue unit is not pending");
    (error as { code?: string }).code = "queue_unit_not_pending";
    throw error;
  }
  return result;
}

function resolveSkillRunIdFromTask(task: Partial<WorkflowTaskRecord>) {
  return (
    normalizeString(task.runKey) ||
    normalizeString(task.requestId) ||
    normalizeString(task.localRunId) ||
    normalizeString(task.id)
  );
}

function isTerminalTaskState(state: string) {
  return state === "succeeded" || state === "failed" || state === "canceled";
}

function isWaitingTaskState(state: string) {
  return state === "waiting_user" || state === "waiting_auth";
}

function isActiveTaskState(state: string) {
  return state === "queued" || state === "running";
}

function isRecoverableAcpSummary(summary?: AcpSkillRunSummary | null) {
  return summary?.status === "failed_retriable";
}

function acpSummaryWorkflowTaskState(
  summary: AcpSkillRunSummary,
): WorkflowTaskRecord["state"] {
  if (isTerminalTaskState(summary.status)) {
    return summary.status;
  }
  if (summary.status === "repairing") {
    return "running";
  }
  if (summary.pendingPermission) {
    return "waiting_user";
  }
  if (summary.status === "failed_retriable") {
    return summary.pendingInteraction ? "waiting_user" : "failed";
  }
  return summary.status;
}

function livenessForSkillRun(args: {
  state: string;
  acp?: AcpSkillRunSummary | null;
}): HostBridgeRunLiveness {
  if (isRecoverableAcpSummary(args.acp)) {
    return "failed_retriable";
  }
  if (isWaitingTaskState(args.state)) {
    return "waiting";
  }
  if (isActiveTaskState(args.state)) {
    return "active";
  }
  if (isTerminalTaskState(args.state)) {
    return "terminal";
  }
  return "unknown";
}

function actionsForSkillRun(args: {
  state: string;
  acp?: AcpSkillRunSummary | null;
  canReply?: boolean;
  canCancelBackendRun?: boolean;
}): HostBridgeSkillRunActions {
  const failedRetriable = isRecoverableAcpSummary(args.acp);
  const terminalConversation = isEligibleForPostTerminalAcpSkillRunConversation(
    args.acp,
  );
  const terminalConnected =
    terminalConversation &&
    isPostTerminalAcpSkillRunConversationConnected(args.acp?.requestId || "");
  const terminalBusy = Boolean(
    args.acp?.activePrompt ||
    args.acp?.replyState === "submitted" ||
    args.acp?.replyState === "accepted",
  );
  return {
    canReply:
      ((args.state === "waiting_user" ||
        (failedRetriable && !!args.acp?.pendingInteraction)) &&
        (!!args.acp || args.canReply === true)) ||
      (terminalConnected && !terminalBusy),
    canConnect:
      failedRetriable ||
      (terminalConversation &&
        !terminalConnected &&
        args.acp?.connectionActionState !== "connecting"),
    canCancelWorkflow:
      !isTerminalTaskState(args.state) ||
      failedRetriable ||
      args.canCancelBackendRun === true,
    isFailedRetriable: failedRetriable,
  };
}

function acpSummaryByRequestId() {
  const byRequest = new Map<string, AcpSkillRunSummary>();
  for (const summary of listAcpSkillRunSummaries({ includeArchived: true })) {
    const requestId = normalizeString(summary.requestId);
    if (requestId) {
      byRequest.set(requestId, summary);
    }
  }
  return byRequest;
}

function buildSkillRunFromTask(
  task: HostBridgeWorkflowTaskDto,
  acpByRequest: Map<string, AcpSkillRunSummary>,
): HostBridgeSkillRunDto | null {
  const skillRunId = normalizeString(task.skillRunId);
  if (!skillRunId) {
    return null;
  }
  const acp = task.requestId ? acpByRequest.get(task.requestId) : undefined;
  const workflowTask = task as HostBridgeWorkflowTaskDto & {
    canReply?: boolean;
    canCancelBackendRun?: boolean;
    skillName?: string;
    skillLabel?: string;
    skillId?: string;
  };
  const state = acp
    ? isTerminalTaskState(acp.status)
      ? acp.status
      : acp.status === "repairing"
        ? "running"
        : task.state
    : task.state;
  const actions = actionsForSkillRun({
    state,
    acp,
    canReply: workflowTask.canReply,
    canCancelBackendRun: isTerminalTaskState(state)
      ? false
      : workflowTask.canCancelBackendRun,
  });
  const dto: HostBridgeSkillRunDto = {
    skillRunId,
    workflowRunId: task.workflowRunId,
    workflowId: task.workflowId,
    workflowLabel: task.workflowLabel,
    taskName: acp?.taskName || task.taskName,
    state,
    liveness: livenessForSkillRun({ state, acp }),
    updatedAt: acp?.updatedAt || task.updatedAt,
    createdAt: acp?.createdAt || task.createdAt,
    jobId: acp?.jobId || task.jobId,
    requestId: acp?.requestId || task.requestId,
    backendId: acp?.backendId || task.backendId,
    backendType: acp?.backendType || task.backendType,
    providerId: task.providerId,
    requestKind: task.requestKind,
    skillId: acp?.skillId || workflowTask.skillId,
    skillName: acp?.skillName || workflowTask.skillName,
    skillLabel: acp?.skillLabel || workflowTask.skillLabel,
    sequenceStepId: acp?.sequenceStepId || task.sequenceStepId,
    sequenceStepIndex:
      typeof acp?.sequenceStepIndex === "number"
        ? acp.sequenceStepIndex
        : task.sequenceStepIndex,
    sequenceFinalStepId: acp?.sequenceFinalStepId || task.sequenceFinalStepId,
    sequenceRole:
      acp?.sequenceStepId || task.sequenceStepId ? "sequence_step" : "single",
    actions,
  };
  return dto;
}

function skillRunRank(run: HostBridgeSkillRunDto) {
  if (run.liveness === "waiting") {
    return 4;
  }
  if (run.liveness === "failed_retriable") {
    return 3;
  }
  if (run.liveness === "active") {
    return 2;
  }
  if (run.liveness === "terminal") {
    return 1;
  }
  return 0;
}

function currentSkillRunId(skillRuns: HostBridgeSkillRunDto[]) {
  return [...skillRuns].sort((left, right) => {
    const rank = skillRunRank(right) - skillRunRank(left);
    if (rank !== 0) {
      return rank;
    }
    return right.updatedAt.localeCompare(left.updatedAt);
  })[0]?.skillRunId;
}

function workflowLiveness(skillRuns: HostBridgeSkillRunDto[]) {
  if (skillRuns.some((run) => run.liveness === "waiting")) {
    return "waiting" as const;
  }
  if (skillRuns.some((run) => run.liveness === "failed_retriable")) {
    return "failed_retriable" as const;
  }
  if (skillRuns.some((run) => run.liveness === "active")) {
    return "active" as const;
  }
  if (
    skillRuns.length > 0 &&
    skillRuns.every((run) => run.liveness === "terminal")
  ) {
    return "terminal" as const;
  }
  return "unknown" as const;
}

function taskToDto(
  task: WorkflowTaskRecord | TaskDashboardHistoryRecord,
  source: "active" | "history",
): HostBridgeWorkflowTaskDto {
  const workflowTask = task as Partial<WorkflowTaskRecord>;
  const skillRunId = resolveSkillRunIdFromTask(workflowTask);
  const dto: HostBridgeWorkflowTaskDto = {
    id: task.id,
    runId: task.runId,
    workflowRunId: task.runId,
    jobId: task.jobId,
    ...(skillRunId ? { skillRunId } : {}),
    workflowId: task.workflowId,
    workflowLabel: task.workflowLabel,
    taskName: task.taskName,
    state: task.state,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    source,
  };
  assignIfString(dto, "runKey", workflowTask.runKey);
  assignIfString(dto, "requestId", task.requestId);
  assignIfString(dto, "submissionId", workflowTask.submissionId);
  assignIfString(dto, "submissionUnitId", workflowTask.submissionUnitId);
  assignIfString(dto, "sequenceStepId", workflowTask.sequenceStepId);
  if (typeof workflowTask.sequenceStepIndex === "number") {
    dto.sequenceStepIndex = workflowTask.sequenceStepIndex;
  }
  assignIfString(dto, "sequenceFinalStepId", workflowTask.sequenceFinalStepId);
  dto.sequenceRole = workflowTask.sequenceStepId ? "sequence_step" : "single";
  if (typeof workflowTask.canReply === "boolean") {
    dto.canReply = workflowTask.canReply;
  }
  if (typeof workflowTask.canCancelBackendRun === "boolean") {
    dto.canCancelBackendRun = workflowTask.canCancelBackendRun;
  }
  assignIfString(dto, "engine", task.engine);
  if (typeof task.targetParentID === "number") {
    dto.targetParentID = task.targetParentID;
  }
  const safeInputUnitIdentity = sanitizeExternalInputUnitIdentity(
    task.inputUnitIdentity,
  );
  if (safeInputUnitIdentity) {
    dto.inputUnitIdentity = safeInputUnitIdentity;
  }
  assignIfString(dto, "inputUnitLabel", task.inputUnitLabel);
  assignIfString(dto, "providerId", task.providerId);
  assignIfString(dto, "requestKind", task.requestKind);
  assignIfString(dto, "backendId", task.backendId);
  assignIfString(dto, "backendType", task.backendType);
  assignIfString(dto, "backendBaseUrl", task.backendBaseUrl);
  const safeError = sanitizeExternalTaskError(task.error);
  if (safeError) {
    dto.error = safeError;
  }
  if ("archivedAt" in task && task.archivedAt) {
    dto.archivedAt = task.archivedAt;
  }
  return dto;
}

function assignIfString<T extends Record<string, unknown>, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
) {
  const normalized = normalizeString(value);
  if (normalized) {
    target[key] = normalized as T[K];
  }
}

function sanitizeExternalInputUnitIdentity(value: unknown) {
  const identity = normalizeString(value);
  if (!identity) {
    return "";
  }
  if (
    identity.toLowerCase().startsWith("attachment-path:") ||
    /^[A-Za-z]:[\\/]/.test(identity) ||
    identity.startsWith("/") ||
    identity.includes("\\") ||
    identity.includes("/")
  ) {
    return "";
  }
  return identity;
}

function sanitizeExternalTaskError(value: unknown) {
  const error = normalizeString(value);
  if (!error) {
    return "";
  }
  return error
    .replace(/[A-Za-z]:[\\/][^\r\n.;,)]*/g, "[redacted-path]")
    .replace(
      /\/(?:Users|home|var|tmp|private|Volumes)\/[^\r\n.;,)]*/g,
      "[redacted-path]",
    );
}

function matchesRunIdFilter(taskRunIdRaw: unknown, requestedRunIdRaw: unknown) {
  const taskRunId = normalizeString(taskRunIdRaw);
  const requestedRunId = normalizeString(requestedRunIdRaw);
  if (!requestedRunId) {
    return true;
  }
  if (taskRunId === requestedRunId) {
    return true;
  }
  if (requestedRunId.includes("-job-")) {
    return false;
  }
  return taskRunId.startsWith(`${requestedRunId}-job-`);
}

function matchesFilters(
  task: HostBridgeWorkflowTaskDto,
  filters: HostBridgeTaskFilters,
) {
  if (filters.workflowId && task.workflowId !== filters.workflowId) {
    return false;
  }
  if (filters.backendId && task.backendId !== filters.backendId) {
    return false;
  }
  if (filters.backendType && task.backendType !== filters.backendType) {
    return false;
  }
  if (filters.requestId && task.requestId !== filters.requestId) {
    return false;
  }
  if (filters.submissionId && task.submissionId !== filters.submissionId) {
    return false;
  }
  if (!matchesRunIdFilter(task.runId, filters.runId)) {
    return false;
  }
  if (filters.state && task.state !== filters.state) {
    return false;
  }
  return true;
}

export function listHostBridgeTasks(
  filters: HostBridgeTaskFilters = {},
): HostBridgeWorkflowTaskDto[] {
  const byId = new Map<string, HostBridgeWorkflowTaskDto>();
  const activeOnly = filters.activeOnly || filters.includeHistory === false;
  const workflowTasks = activeOnly
    ? listActiveWorkflowTaskSummaries({
        backendId: filters.backendId,
        requestId: filters.requestId,
        submissionId: filters.submissionId,
      })
    : listWorkflowTasks();
  for (const task of workflowTasks) {
    if (isAcpSkillRunTask(task)) {
      continue;
    }
    const dto = taskToDto(task, "active");
    if (matchesFilters(dto, filters)) {
      byId.set(dto.id, dto);
    }
  }
  if (!activeOnly && filters.includeHistory !== false) {
    for (const task of listTaskDashboardHistory(filters)) {
      if (isAcpSkillRunTask(task)) {
        continue;
      }
      const dto = taskToDto(task, "history");
      if (matchesFilters(dto, filters) && !byId.has(dto.id)) {
        byId.set(dto.id, dto);
      }
    }
  }
  return Array.from(byId.values()).sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

function historyLimit(value: unknown, fallback = 20) {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(1, Math.min(200, Math.floor(parsed)));
  }
  return fallback;
}

export function listHostBridgeRecentTasks(filters: HostBridgeTaskFilters = {}) {
  return {
    tasks: listHostBridgeTasks({
      ...filters,
      includeHistory: true,
    }).slice(0, historyLimit(filters.limit)),
  };
}

function summarizeRunState(tasks: HostBridgeWorkflowTaskDto[]) {
  if (tasks.length === 0) {
    return "unknown" as const;
  }
  const states = new Set(tasks.map((task) => task.state));
  if (states.has("failed")) {
    return "failed" as const;
  }
  if (states.has("canceled")) {
    return "canceled" as const;
  }
  if (states.has("running")) {
    return "running" as const;
  }
  if (states.has("waiting_user") || states.has("waiting_auth")) {
    return "waiting" as const;
  }
  if (states.has("queued")) {
    return "queued" as const;
  }
  if (states.size === 1 && states.has("succeeded")) {
    return "succeeded" as const;
  }
  return "unknown" as const;
}

function summarizeTasks(
  tasks: HostBridgeWorkflowTaskDto[],
): HostBridgeTaskSummary {
  const summary: HostBridgeTaskSummary = {
    total: tasks.length,
    queued: 0,
    running: 0,
    waiting_user: 0,
    waiting_auth: 0,
    succeeded: 0,
    failed: 0,
    canceled: 0,
  };
  for (const task of tasks) {
    switch (task.state) {
      case "queued":
        summary.queued += 1;
        break;
      case "running":
        summary.running += 1;
        break;
      case "waiting_user":
        summary.waiting_user += 1;
        break;
      case "waiting_auth":
        summary.waiting_auth += 1;
        break;
      case "succeeded":
        summary.succeeded += 1;
        break;
      case "failed":
        summary.failed += 1;
        break;
      case "canceled":
        summary.canceled += 1;
        break;
    }
  }
  return summary;
}

function skillRunsAsWorkflowTasks(
  skillRuns: HostBridgeSkillRunDto[],
): HostBridgeWorkflowTaskDto[] {
  return skillRuns.map((skillRun) => ({
    id: skillRun.skillRunId,
    workflowRunId: skillRun.workflowRunId,
    runId: skillRun.workflowRunId,
    jobId: skillRun.jobId || "",
    requestId: skillRun.requestId || skillRun.skillRunId,
    workflowId: skillRun.workflowId || "",
    workflowLabel: skillRun.workflowLabel || skillRun.workflowId || "",
    taskName: skillRun.taskName,
    providerId: skillRun.providerId || skillRun.backendType || "",
    requestKind: skillRun.requestKind || "",
    backendId: skillRun.backendId || "",
    backendType: skillRun.backendType || "",
    backendBaseUrl: "",
    engine: "",
    state: skillRun.state,
    error: undefined,
    createdAt: skillRun.createdAt || skillRun.updatedAt,
    updatedAt: skillRun.updatedAt,
    source: "active" as const,
    skillRunId: skillRun.skillRunId,
  }));
}

function summarizeSkillRuns(skillRuns: HostBridgeSkillRunDto[]) {
  return summarizeTasks(skillRunsAsWorkflowTasks(skillRuns));
}

function workflowStateFromSequenceState(state: SequenceRunState) {
  switch (state.status) {
    case "completed":
      return "succeeded" as const;
    case "failed":
      return "failed" as const;
    case "canceled":
      return "canceled" as const;
    case "waiting_interaction":
      return "waiting" as const;
    case "running_step":
    case "continuing":
      return "running" as const;
    default:
      return "unknown" as const;
  }
}

function workflowStateFromSequenceStateAndSkillRuns(
  state: SequenceRunState,
  skillRuns: HostBridgeSkillRunDto[],
) {
  const rootState = workflowStateFromSequenceState(state);
  if (
    rootState === "succeeded" ||
    rootState === "failed" ||
    rootState === "canceled"
  ) {
    return rootState;
  }
  const stepState = summarizeRunState(skillRunsAsWorkflowTasks(skillRuns));
  if (
    stepState === "waiting" ||
    stepState === "failed" ||
    stepState === "canceled" ||
    stepState === "running"
  ) {
    return stepState;
  }
  return rootState;
}

function workflowLivenessFromSequenceState(
  state: SequenceRunState | null,
  skillRuns: HostBridgeSkillRunDto[],
) {
  const projected = workflowLiveness(skillRuns);
  if (projected !== "unknown" || !state) {
    return projected;
  }
  switch (state.status) {
    case "waiting_interaction":
      return "waiting" as const;
    case "running_step":
    case "continuing":
      return "active" as const;
    case "completed":
    case "failed":
    case "canceled":
      return "terminal" as const;
    default:
      return "unknown" as const;
  }
}

function sequenceStepWorkflowTaskState(
  state: SequenceRunState,
  step: SequenceStepRunState,
): WorkflowTaskRecord["state"] {
  if (step.status === "succeeded") {
    return "succeeded";
  }
  if (step.status === "failed") {
    return "failed";
  }
  if (step.status === "canceled") {
    return "canceled";
  }
  if (step.status === "deferred" || state.status === "waiting_interaction") {
    return "waiting_user";
  }
  if (step.status === "running" || state.status === "continuing") {
    return "running";
  }
  return "queued";
}

function hasSkillRunForRequest(
  runs: Map<string, HostBridgeSkillRunDto>,
  requestId: string,
) {
  if (!requestId) {
    return false;
  }
  if (runs.has(requestId)) {
    return true;
  }
  for (const run of runs.values()) {
    if (normalizeString(run.requestId) === requestId) {
      return true;
    }
  }
  return false;
}

function addSequenceStepSkillRunFallbacks(args: {
  byId: Map<string, HostBridgeSkillRunDto>;
  state?: SequenceRunState | null;
}) {
  const state = args.state;
  if (!state) {
    return;
  }
  for (const step of state.steps) {
    const requestId = normalizeString(step.requestId);
    if (!requestId || hasSkillRunForRequest(args.byId, requestId)) {
      continue;
    }
    const taskState = sequenceStepWorkflowTaskState(state, step);
    args.byId.set(requestId, {
      skillRunId: requestId,
      workflowRunId: state.workflowRunId,
      workflowId: state.workflowId,
      workflowLabel: state.workflowLabel,
      taskName:
        normalizeString(step.skillName) ||
        `${state.workflowLabel || state.workflowId} / ${step.stepId}`,
      state: taskState,
      liveness: livenessForSkillRun({ state: taskState }),
      updatedAt: step.updatedAt || state.updatedAt,
      createdAt: state.createdAt,
      jobId: `${state.jobId}:${step.stepId}`,
      requestId,
      backendId: state.backendId,
      backendType: state.backendType,
      skillId: step.skillId,
      skillName: step.skillName,
      sequenceStepId: step.stepId,
      sequenceStepIndex: step.index,
      sequenceFinalStepId: state.finalStepId,
      sequenceRole: "sequence_step",
      actions: actionsForSkillRun({
        state: taskState,
        canReply: taskState === "waiting_user",
        canCancelBackendRun: !isTerminalTaskState(taskState),
      }),
    });
  }
}

function acpSummaryToSkillRun(
  summary: AcpSkillRunSummary,
): HostBridgeSkillRunDto {
  const state = acpSummaryWorkflowTaskState(summary);
  return {
    skillRunId: summary.requestId,
    workflowRunId: summary.runId || summary.requestId,
    workflowId: summary.workflowId,
    workflowLabel: summary.workflowLabel,
    taskName:
      summary.taskName ||
      summary.skillLabel ||
      summary.skillName ||
      summary.requestId,
    state,
    liveness: livenessForSkillRun({ state, acp: summary }),
    updatedAt: summary.updatedAt,
    createdAt: summary.createdAt,
    jobId: summary.jobId,
    requestId: summary.requestId,
    backendId: summary.backendId,
    backendType: summary.backendType,
    skillId: summary.skillId,
    skillName: summary.skillName,
    skillLabel: summary.skillLabel,
    sequenceStepId: summary.sequenceStepId,
    sequenceStepIndex: summary.sequenceStepIndex,
    sequenceFinalStepId: summary.sequenceFinalStepId,
    sequenceRole: summary.sequenceStepId ? "sequence_step" : "single",
    actions: actionsForSkillRun({
      state,
      acp: summary,
      canReply: summary.status === "waiting_user",
      canCancelBackendRun: !isTerminalTaskState(state),
    }),
  };
}

function buildSkillRunsForWorkflow(args: {
  workflowRunId?: string;
  tasks: HostBridgeWorkflowTaskDto[];
  sequenceState?: SequenceRunState | null;
}) {
  const acpByRequest = acpSummaryByRequestId();
  const byId = new Map<string, HostBridgeSkillRunDto>();
  for (const task of args.tasks) {
    const skillRun = buildSkillRunFromTask(task, acpByRequest);
    if (skillRun) {
      byId.set(skillRun.skillRunId, skillRun);
    }
  }
  const workflowRunId = normalizeString(args.workflowRunId);
  for (const summary of acpByRequest.values()) {
    if (workflowRunId && normalizeString(summary.runId) !== workflowRunId) {
      continue;
    }
    const skillRun = acpSummaryToSkillRun(summary);
    byId.set(skillRun.skillRunId, {
      ...byId.get(skillRun.skillRunId),
      ...skillRun,
    });
  }
  addSequenceStepSkillRunFallbacks({
    byId,
    state: args.sequenceState,
  });
  return Array.from(byId.values()).sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

export function getHostBridgeWorkflowRunStatus(
  runId: string,
): HostBridgeWorkflowRunStatus {
  const normalizedRunId = normalizeString(runId);
  const sequenceState = normalizedRunId
    ? getSequenceRunState(normalizedRunId)
    : null;
  const tasks = normalizedRunId
    ? listHostBridgeTasks({ runId: normalizedRunId, includeHistory: true })
    : [];
  const skillRuns = buildSkillRunsForWorkflow({
    workflowRunId: normalizedRunId,
    tasks,
    sequenceState,
  });
  const first = tasks[0];
  const firstSkillRun = skillRuns[0];
  const found = !!sequenceState || tasks.length > 0 || skillRuns.length > 0;
  const state = sequenceState
    ? workflowStateFromSequenceStateAndSkillRuns(sequenceState, skillRuns)
    : tasks.length > 0
      ? summarizeRunState(tasks)
      : summarizeRunState(skillRunsAsWorkflowTasks(skillRuns));
  return {
    runId: normalizedRunId,
    workflowRunId: normalizedRunId,
    found,
    state,
    workflowId:
      sequenceState?.workflowId ||
      first?.workflowId ||
      firstSkillRun?.workflowId,
    workflowLabel:
      sequenceState?.workflowLabel ||
      first?.workflowLabel ||
      firstSkillRun?.workflowLabel,
    liveness: workflowLivenessFromSequenceState(sequenceState, skillRuns),
    skillRuns,
    currentSkillRunId: currentSkillRunId(skillRuns),
    tasks,
    summary:
      sequenceState || tasks.length === 0
        ? summarizeSkillRuns(skillRuns)
        : summarizeTasks(tasks),
    updatedAt:
      sequenceState?.updatedAt || first?.updatedAt || firstSkillRun?.updatedAt,
  };
}

function sequenceStateMatchesFilters(
  state: SequenceRunState,
  filters: HostBridgeTaskFilters,
) {
  if (filters.workflowId && state.workflowId !== filters.workflowId) {
    return false;
  }
  if (filters.backendId && state.backendId !== filters.backendId) {
    return false;
  }
  if (filters.backendType && state.backendType !== filters.backendType) {
    return false;
  }
  if (
    filters.runId &&
    !matchesRunIdFilter(state.workflowRunId, filters.runId)
  ) {
    return false;
  }
  if (filters.state) {
    const workflowState = workflowStateFromSequenceState(state);
    if (
      filters.state !== workflowState &&
      !(filters.state === "waiting_user" && workflowState === "waiting")
    ) {
      return false;
    }
  }
  return true;
}

export function listHostBridgeWorkflowRuns(
  filters: HostBridgeTaskFilters = {},
) {
  const tasks = listHostBridgeTasks({
    ...filters,
    includeHistory: true,
  });
  const runIds = new Set<string>();
  const runs: HostBridgeWorkflowRunStatus[] = [];
  for (const task of tasks) {
    const runId = normalizeString(task.workflowRunId || task.runId);
    if (!runId || runIds.has(runId)) {
      continue;
    }
    runIds.add(runId);
    runs.push(getHostBridgeWorkflowRunStatus(runId));
  }
  for (const sequenceState of listSequenceRunStates()) {
    const runId = normalizeString(sequenceState.workflowRunId);
    if (
      !runId ||
      runIds.has(runId) ||
      !sequenceStateMatchesFilters(sequenceState, filters)
    ) {
      continue;
    }
    runIds.add(runId);
    runs.push(getHostBridgeWorkflowRunStatus(runId));
  }
  return {
    runs: runs.sort((left, right) =>
      normalizeString(right.updatedAt).localeCompare(
        normalizeString(left.updatedAt),
      ),
    ),
  };
}

export function listHostBridgeActiveTasks(): HostBridgeActiveTaskDto[] {
  const tasks = listHostBridgeTasks({
    includeHistory: false,
    activeOnly: true,
  });
  const acpByRequest = acpSummaryByRequestId();
  const rows = new Map<string, HostBridgeActiveTaskDto>();
  for (const task of tasks) {
    const skillRun = buildSkillRunFromTask(task, acpByRequest);
    if (!skillRun) {
      continue;
    }
    if (
      skillRun.liveness !== "active" &&
      skillRun.liveness !== "waiting" &&
      skillRun.liveness !== "failed_retriable"
    ) {
      continue;
    }
    rows.set(skillRun.skillRunId, {
      workflowRunId: skillRun.workflowRunId,
      skillRunId: skillRun.skillRunId,
      workflowId: skillRun.workflowId,
      taskName: skillRun.taskName,
      state: skillRun.state,
      liveness: skillRun.liveness,
      updatedAt: skillRun.updatedAt,
      sequenceStepId: skillRun.sequenceStepId,
      sequenceStepIndex: skillRun.sequenceStepIndex,
      sequenceFinalStepId: skillRun.sequenceFinalStepId,
      actions: skillRun.actions,
    });
  }
  for (const acp of acpByRequest.values()) {
    const skillRun = acpSummaryToSkillRun(acp);
    if (
      skillRun.liveness === "active" ||
      skillRun.liveness === "waiting" ||
      skillRun.liveness === "failed_retriable"
    ) {
      rows.set(skillRun.skillRunId, {
        workflowRunId: skillRun.workflowRunId,
        skillRunId: skillRun.skillRunId,
        workflowId: skillRun.workflowId,
        taskName: skillRun.taskName,
        state: skillRun.state,
        liveness: skillRun.liveness,
        updatedAt: skillRun.updatedAt,
        sequenceStepId: skillRun.sequenceStepId,
        sequenceStepIndex: skillRun.sequenceStepIndex,
        sequenceFinalStepId: skillRun.sequenceFinalStepId,
        actions: skillRun.actions,
      });
    }
  }
  return Array.from(rows.values()).sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

export function listHostBridgeRecentSkillRuns(
  filters: HostBridgeTaskFilters = {},
) {
  const acpByRequest = acpSummaryByRequestId();
  const byId = new Map<string, HostBridgeSkillRunDto>();
  for (const task of listHostBridgeTasks({
    ...filters,
    includeHistory: true,
  })) {
    const skillRun = buildSkillRunFromTask(task, acpByRequest);
    if (skillRun && (!filters.state || skillRun.state === filters.state)) {
      byId.set(skillRun.skillRunId, skillRun);
    }
  }
  for (const summary of acpByRequest.values()) {
    const skillRun = acpSummaryToSkillRun(summary);
    if (filters.workflowId && skillRun.workflowId !== filters.workflowId) {
      continue;
    }
    if (filters.backendId && skillRun.backendId !== filters.backendId) {
      continue;
    }
    if (filters.backendType && skillRun.backendType !== filters.backendType) {
      continue;
    }
    if (filters.state && skillRun.state !== filters.state) {
      continue;
    }
    byId.set(skillRun.skillRunId, skillRun);
  }
  return {
    skillRuns: Array.from(byId.values()).sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    ),
  };
}

function skillRunError(code: string, message: string, details?: unknown) {
  const error = new Error(message);
  (error as { code?: string; details?: unknown }).code = code;
  if (typeof details !== "undefined") {
    (error as { details?: unknown }).details = details;
  }
  return error;
}

export function getHostBridgeSkillRun(
  skillRunIdRaw: string,
): HostBridgeSkillRunDto {
  const skillRunId = normalizeString(skillRunIdRaw);
  if (!skillRunId) {
    throw skillRunError("invalid_skill_run_id", "skillRunId is required");
  }
  const acp = getAcpSkillRunRecord(skillRunId);
  if (acp) {
    return acpSummaryToSkillRun({
      requestId: acp.requestId,
      status: acp.status,
      backendStatus: acp.backendStatus,
      backendId: acp.backendId,
      backendType: acp.backendType,
      backendLabel: acp.backendLabel,
      workflowId: acp.workflowId,
      workflowLabel: acp.workflowLabel,
      jobId: acp.jobId,
      runId: acp.runId,
      sequenceStepId: acp.sequenceStepId,
      sequenceStepIndex: acp.sequenceStepIndex,
      taskName: acp.taskName,
      skillName: acp.skillName,
      skillLabel: acp.skillLabel,
      skillId: acp.skillId,
      executionMode: acp.executionMode,
      workspaceDir: acp.workspaceDir,
      agentFamily: acp.agentFamily,
      conversationState: acp.conversationState,
      conversationRecoveryState: acp.conversationRecoveryState,
      conversationError: acp.conversationError,
      replyState: acp.replyState,
      connectionActionState: acp.connectionActionState,
      applyResultState: acp.applyResultState,
      appliedAt: acp.appliedAt,
      sessionId: acp.sessionId,
      outputConvergenceState: acp.outputConvergenceState,
      pendingInteraction: acp.pendingInteraction,
      pendingPermission: acp.pendingPermission || null,
      activePrompt: acp.activePrompt,
      error: acp.error,
      removedAt: acp.removedAt,
      archivedAt: acp.archivedAt,
      createdAt: acp.createdAt,
      updatedAt: acp.updatedAt,
    });
  }
  for (const task of listHostBridgeTasks({ includeHistory: true })) {
    if (task.skillRunId === skillRunId) {
      const skillRun = buildSkillRunFromTask(task, acpSummaryByRequestId());
      if (skillRun) {
        return skillRun;
      }
    }
  }
  throw skillRunError("skill_run_not_found", "Skill run not found", {
    skillRunId,
  });
}

export function listHostBridgeSkillRunEvents(
  skillRunIdRaw: string,
  filters: { sinceUpdatedAt?: string; limit?: number } = {},
) {
  const skillRun = getHostBridgeSkillRun(skillRunIdRaw);
  refreshHostBridgeNotificationProjection({ skillRunId: skillRun.skillRunId });
  const notifications = listHostBridgeNotificationEvents({
    skillRunId: skillRun.skillRunId,
    limit: historyLimit(filters.limit),
  }).notifications;
  const sinceUpdatedAt = normalizeString(filters.sinceUpdatedAt);
  const events = notifications
    .filter((event) => !sinceUpdatedAt || event.createdAt > sinceUpdatedAt)
    .map(
      (event): HostBridgeSkillRunEventDto => ({
        eventId: event.eventId,
        type: event.type,
        createdAt: event.createdAt,
        updatedAt: event.createdAt,
        workflowRunId: event.workflowRunId,
        skillRunId: skillRun.skillRunId,
        workflowId: event.workflowId,
        taskName: event.taskName,
        state: event.state,
        liveness: event.liveness,
        summary: event.summary,
        actions: event.actions,
      }),
    );
  return {
    skillRun,
    events,
    returned: events.length,
  };
}

function refreshHostBridgeNotificationProjection(
  filters: HostBridgeNotificationFilters = {},
) {
  const workflowRunId = normalizeString(filters.workflowRunId);
  const skillRunId = normalizeString(filters.skillRunId);
  const runIds = new Set<string>();

  if (workflowRunId) {
    projectWorkflowRunNotifications(
      getHostBridgeWorkflowRunStatus(workflowRunId),
    );
    return;
  }

  if (skillRunId) {
    try {
      const skillRun = getHostBridgeSkillRun(skillRunId);
      projectSkillRunNotification(skillRun);
      if (skillRun.workflowRunId) {
        runIds.add(skillRun.workflowRunId);
      }
    } catch {
      return;
    }
  } else {
    const acpByRequest = acpSummaryByRequestId();
    for (const task of listHostBridgeTasks({ includeHistory: false })) {
      if (task.workflowRunId) {
        runIds.add(task.workflowRunId);
      }
      const skillRun = buildSkillRunFromTask(task, acpByRequest);
      if (skillRun) {
        projectSkillRunNotification(skillRun);
      }
    }
    for (const acp of acpByRequest.values()) {
      const skillRun = acpSummaryToSkillRun(acp);
      projectSkillRunNotification(skillRun);
      if (skillRun.workflowRunId) {
        runIds.add(skillRun.workflowRunId);
      }
    }
    const now = Date.now();
    if (
      now - broadNotificationHistoryProjectedAt >=
      BROAD_NOTIFICATION_HISTORY_PROJECTION_TTL_MS
    ) {
      broadNotificationHistoryProjectedAt = now;
      for (const task of listHostBridgeTasks({ includeHistory: true })) {
        if (task.source !== "history") {
          continue;
        }
        if (task.workflowRunId) {
          runIds.add(task.workflowRunId);
        }
        const skillRun = buildSkillRunFromTask(task, acpByRequest);
        if (skillRun) {
          projectSkillRunNotification(skillRun);
        }
      }
    }
  }

  for (const runId of runIds) {
    projectWorkflowRunNotifications(getHostBridgeWorkflowRunStatus(runId));
  }
}

export function listHostBridgeNotifications(
  filters: HostBridgeNotificationFilters = {},
): HostBridgeNotificationListResult {
  return listHostBridgeNotificationEvents(filters);
}

export function ackHostBridgeNotifications(
  eventIds: string[],
  clientId?: string,
): HostBridgeNotificationAckResult {
  return acknowledgeHostBridgeNotificationEvents(eventIds, clientId);
}

export function resetHostBridgeNotificationProjectionForTests() {
  broadNotificationHistoryProjectedAt = 0;
}

function scopedCancelDecision(args: {
  scope?: HostBridgePermissionScope | null;
  workflowRunId: string;
  skillRuns: HostBridgeSkillRunDto[];
}): HostBridgePermissionDecision | null {
  const scopeRequestId = normalizeString(args.scope?.requestId);
  const scopeRunId = normalizeString(args.scope?.runId);
  const scopeIds = new Set([scopeRequestId, scopeRunId].filter(Boolean));
  if (scopeIds.size === 0) {
    return null;
  }
  const matchesWorkflow = scopeIds.has(args.workflowRunId);
  const matchesSkillRun = args.skillRuns.some(
    (run) =>
      scopeIds.has(run.skillRunId) ||
      (run.requestId ? scopeIds.has(run.requestId) : false),
  );
  if (!matchesWorkflow && !matchesSkillRun) {
    return null;
  }
  const channel =
    args.scope?.kind === "skillrunner-run"
      ? "skillrunner-run"
      : args.scope?.kind === "acp-chat"
        ? "acp-chat"
        : args.scope?.kind === "acp-skill-run" || args.scope?.kind === "acp-run"
          ? "acp-skill-run"
          : "global";
  return {
    outcome: "approved",
    requestId: "host-bridge-workflow-cancel-scoped",
    channel,
  };
}

async function resolveWorkflowCancelPermission(args: {
  workflowRunId: string;
  skillRuns: HostBridgeSkillRunDto[];
  scope?: HostBridgePermissionScope | null;
  timeoutMs?: number;
}) {
  const scoped = scopedCancelDecision(args);
  if (scoped) {
    return scoped;
  }
  return requestHostBridgePermissionForRequirement({
    action: "workflow.cancel",
    title: "Cancel workflow run?",
    summary: `Cancel workflow run ${args.workflowRunId}.`,
    detail:
      "This records a cancellation intent and attempts to cancel active supported skill runs. It does not guarantee immediate terminal status.",
    source: "host-bridge-cli",
    scope: args.scope,
    timeoutMs: args.timeoutMs,
  });
}

export async function cancelHostBridgeWorkflowRun(args: {
  workflowRunId: string;
  reason?: string;
  message?: string;
  scope?: HostBridgePermissionScope | null;
  timeoutMs?: number;
}): Promise<HostBridgeWorkflowCancelResult> {
  const workflowRunId = normalizeString(args.workflowRunId);
  if (!workflowRunId) {
    throw skillRunError("workflow_run_not_found", "Workflow run not found");
  }
  const status = getHostBridgeWorkflowRunStatus(workflowRunId);
  if (!status.found) {
    throw skillRunError("workflow_run_not_found", "Workflow run not found", {
      workflowRunId,
    });
  }
  const permission = await resolveWorkflowCancelPermission({
    workflowRunId,
    skillRuns: status.skillRuns,
    scope: args.scope,
    timeoutMs: args.timeoutMs,
  });
  for (const skillRun of status.skillRuns) {
    if (
      skillRun.backendType === "acp" &&
      skillRun.requestId &&
      !isTerminalTaskState(skillRun.state)
    ) {
      try {
        await cancelAcpSkillRun(skillRun.requestId);
      } catch {
        // Cancellation is an intent; individual backend failures are reflected by later status reads.
      }
    }
  }
  return {
    accepted: true,
    workflowRunId,
    cancelRequestedAt: new Date().toISOString(),
    affectedSkillRuns: status.skillRuns,
    permission,
  };
}

export async function replyHostBridgeSkillRun(args: {
  skillRunId: string;
  message: string;
}) {
  const skillRun = getHostBridgeSkillRun(args.skillRunId);
  if (skillRun.backendType !== "acp" || !skillRun.requestId) {
    throw skillRunError(
      "unsupported_interaction_backend",
      "Skill run reply is only supported for ACP skill runs",
      { skillRunId: skillRun.skillRunId },
    );
  }
  if (!skillRun.actions.canReply) {
    throw skillRunError("skill_run_not_waiting", "Skill run is not waiting", {
      skillRunId: skillRun.skillRunId,
      state: skillRun.state,
    });
  }
  await replyAcpSkillRun({
    requestId: skillRun.requestId,
    message: args.message,
  });
  return getHostBridgeSkillRun(skillRun.skillRunId);
}

export async function connectHostBridgeSkillRun(args: { skillRunId: string }) {
  const skillRun = getHostBridgeSkillRun(args.skillRunId);
  if (skillRun.backendType !== "acp" || !skillRun.requestId) {
    throw skillRunError(
      "unsupported_interaction_backend",
      "Skill run connect is only supported for ACP skill runs",
      { skillRunId: skillRun.skillRunId },
    );
  }
  if (!skillRun.actions.canConnect) {
    throw skillRunError(
      "skill_run_not_recoverable",
      "Skill run is not recoverable",
      { skillRunId: skillRun.skillRunId, state: skillRun.state },
    );
  }
  await connectAcpSkillRun(skillRun.requestId);
  return getHostBridgeSkillRun(skillRun.skillRunId);
}
