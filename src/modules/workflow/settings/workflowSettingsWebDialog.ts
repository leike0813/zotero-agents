import type { DialogHelper } from "zotero-plugin-toolkit";
import { config } from "../../../../package.json";
import { getString } from "../../../utils/locale";
import { resolveAddonRef } from "../../../utils/runtimeBridge";
import type { LoadedWorkflow } from "../../../workflows/types";
import {
  parseExecutionOptionsPatch,
  type WorkflowExecutionOptions,
} from "./workflowSettingsDomain";
import {
  isWorkflowSettingsStructuralRefreshChange,
  normalizeWorkflowSettingsDraftChangeOrigin,
  resolveWorkflowSettingsDialogLayout,
  type WorkflowExecutionUnitPreviewState,
  type WorkflowSettingsDialogLayout,
} from "./workflowSettingsDialogModel";
import {
  buildWorkflowSettingsUiDescriptor,
  rebaseWorkflowProviderOptionsForBackendChange,
  rebaseWorkflowProviderOptionsForModelProviderChange,
  reconcileWorkflowProviderOptionsChange,
  resolveWorkflowExecutionSubmission,
  resolveWorkflowAcpCacheState,
  type WorkflowProviderOptionsChange,
} from "./workflowSettings";
import type { BackendInstance } from "../../../backends/types";
import { computeAcpBackendConfigFingerprint } from "../../../backends/identity";
import {
  ACP_BACKEND_TYPE,
  BUILTIN_PI_BACKEND_TYPE,
  DEFAULT_BACKEND_TYPE,
} from "../../../config/defaults";
import { loadBackendsRegistry } from "../../../backends/registry";
import { persistBackendsConfig } from "./backendManager";
import type { probeAcpBackendRuntimeOptions } from "../../acp/transport/acpBackendProbe";
import { createAcpFormCatalogPreparation } from "./acpFormCatalogPreparation";
import { showWorkflowToast } from "../../workflowExecution/feedbackSeam";
import { refreshSkillRunnerModelCacheForBackend } from "../../../providers/skillrunner/modelCache";
import {
  AUTO_APPROVE_ZOTERO_WRITES_PARAM,
  normalizeWorkflowRunOptions,
  type WorkflowRunOptions,
} from "../../../workflows/zoteroHostAccessOptions";
import type {
  WorkflowSettingsDialogActionEnvelope,
  DashboardWorkflowSettingsDescriptor,
} from "../../../shared/dashboardWireContract";

const WORKFLOW_SETTINGS_DIALOG_WIDTH = 700;
const WORKFLOW_SETTINGS_DIALOG_INITIAL_HEIGHT = 540;
const WORKFLOW_SETTINGS_DIALOG_MIN_HEIGHT = 440;
const WORKFLOW_SETTINGS_DIALOG_HEIGHT_PADDING = 16;
const WORKFLOW_SETTINGS_DIALOG_SCREEN_MARGIN = 48;

type WorkflowSettingsDialogSnapshot = {
  title: string;
  labels: {
    workflowLabel: string;
    providerLabel: string;
    profileLabel: string;
    workflowParamsTitle: string;
    providerOptionsTitle: string;
    runOptionsTitle: string;
    persistLabel: string;
    confirmLabel: string;
    cancelLabel: string;
    noWorkflowParams: string;
    noProviderOptions: string;
    noRunOptions: string;
    noProfiles: string;
    blockedNoProfile: string;
    configurePi: string;
    workflowSettingsNumberInvalid: string;
    workflowSettingsPositiveIntegerRequired: string;
    workflowSettingsParameterRequired: string;
    workflowExecutionUnitsTitle: string;
    workflowExecutionUnitsUnavailable: string;
    workflowHostOptionsTitle: string;
    workflowMaximumConcurrencyLabel: string;
    workflowMaximumConcurrencyUnlimited: string;
    workflowMaximumConcurrencyInvalid: string;
    refreshAcpRuntimeCache: string;
    workflowSettingsDefaultOption: string;
    refreshAcpRuntimeCacheRunning: string;
    refreshSkillRunnerModelCache: string;
    refreshSkillRunnerModelCacheRunning: string;
  };
  workflow: {
    id: string;
    label: string;
    providerId: string;
  };
  form: {
    requiresBackendProfile: boolean;
    profileEditable: boolean;
    profileMissing: boolean;
    piModelUnavailable?: boolean;
    profiles: Array<{ id: string; label: string }>;
    selectedProfile: string;
    workflowSchemaEntries: Array<{
      key: string;
      type: "string" | "number" | "boolean" | "array";
      title?: string;
      description?: string;
      enumValues?: string[];
      options?: Array<{
        value: string;
        label: string;
        description?: string;
      }>;
      allowCustom?: boolean;
      defaultValue?: unknown;
      required?: boolean;
      disabled?: boolean;
      visibleIfProviderOption?: {
        key: string;
        equals: boolean;
      };
    }>;
    providerSchemaEntries: Array<{
      key: string;
      type: "string" | "number" | "boolean" | "array";
      title?: string;
      description?: string;
      enumValues?: string[];
      options?: Array<{
        value: string;
        label: string;
        description?: string;
      }>;
      allowCustom?: boolean;
      defaultValue?: unknown;
      required?: boolean;
      disabled?: boolean;
      visibleIfProviderOption?: {
        key: string;
        equals: boolean;
      };
    }>;
    runSchemaEntries: Array<{
      key: string;
      type: "string" | "number" | "boolean" | "array";
      title?: string;
      description?: string;
      enumValues?: string[];
      options?: Array<{
        value: string;
        label: string;
        description?: string;
      }>;
      allowCustom?: boolean;
      defaultValue?: unknown;
      required?: boolean;
      disabled?: boolean;
    }>;
    workflowParams: Record<string, unknown>;
    providerOptions: Record<string, unknown>;
    runtimeCatalogState?: "unknown" | "loading" | "ready" | "error";
    runtimeCatalogError?: string;
    runtimeCatalogCacheState?: DashboardWorkflowSettingsDescriptor["runtimeCatalogCacheState"];
    runtimeCatalogCacheNotice?: string;
    runtimeCatalogRefreshMessage?: string;
    runOptions: Record<string, unknown>;
    hostOptions: {
      queueSupported: boolean;
      maxConcurrency?: number;
      validationReasonCode?: string;
    };
    executionUnitPreview: WorkflowExecutionUnitPreviewState;
    layout: WorkflowSettingsDialogLayout;
    hasConfigurableSettings: boolean;
    canOpenZoteroAgentSettings?: boolean;
    canRefreshAcpRuntimeCache?: boolean;
    canRefreshSkillRunnerModelCache?: boolean;
  };
  persistChecked: boolean;
};

type WorkflowSettingsDialogResult =
  | {
      status: "confirmed";
      executionOptions: WorkflowExecutionOptions;
      persist: boolean;
    }
  | {
      status: "canceled";
    }
  | {
      status: "error";
      stage: string;
      reason: string;
    };

function localize(
  key: string,
  fallback: string,
  options?: { args?: Record<string, unknown>; branch?: string },
) {
  try {
    const value = String(
      options ? getString(key as any, options) : getString(key as any),
    ).trim();
    return value || fallback;
  } catch {
    return fallback;
  }
}

function resolveDialogPageUrl() {
  const addonRef = String(config.addonRef || "").trim() || resolveAddonRef("");
  if (!addonRef) {
    return "about:blank";
  }
  return `chrome://${addonRef}/content/dashboard/workflow-settings-dialog.html?ui=20260612-provider-split-v2`;
}

function createDialogFrame(doc: Document, pageUrl: string) {
  const frame = doc.createElement("iframe");
  frame.setAttribute("data-zs-role", "workflow-settings-dialog-frame");
  frame.src = pageUrl;
  frame.style.width = "100%";
  frame.style.height = "100%";
  frame.style.minHeight = "420px";
  frame.style.border = "none";
  return frame;
}

function resolveFrameWindow(frame: Element | null) {
  if (!frame) {
    return null;
  }
  const candidate = frame as Element & { contentWindow?: Window | null };
  return candidate.contentWindow || null;
}

function toFiniteNumber(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeExecutionOptions(raw: unknown): WorkflowExecutionOptions {
  if (!isObject(raw)) {
    return {};
  }
  return parseExecutionOptionsPatch({
    providerOptionsMode: "replace",
    backendId:
      typeof raw.backendId === "string"
        ? raw.backendId.trim() || undefined
        : undefined,
    workflowParams: isObject(raw.workflowParams)
      ? { ...raw.workflowParams }
      : {},
    providerOptions: isObject(raw.providerOptions)
      ? { ...raw.providerOptions }
      : {},
    runOptions: normalizeWorkflowRunOptions(raw.runOptions),
    ...(Object.prototype.hasOwnProperty.call(raw, "hostOptions")
      ? { hostOptions: raw.hostOptions }
      : {}),
  });
}

function toRunOptionsFormValues(
  runOptions: WorkflowRunOptions | undefined,
): Record<string, unknown> {
  return {
    [AUTO_APPROVE_ZOTERO_WRITES_PARAM]:
      runOptions?.zoteroHostAccess?.autoApproveWrites === true,
  };
}

function normalizeDraftChangedSection(raw: unknown) {
  const section = String(raw || "").trim();
  if (
    section === "backend" ||
    section === "workflowParams" ||
    section === "providerOptions" ||
    section === "runOptions" ||
    section === "hostOptions"
  ) {
    return section;
  }
  return "";
}

function normalizeDraftChangedKey(raw: unknown) {
  return String(raw || "").trim();
}

function buildDialogErrorResult(args: {
  stage: string;
  error: unknown;
  fallback: string;
}): WorkflowSettingsDialogResult {
  const text =
    args.error instanceof Error
      ? String(args.error.message || args.error.name || "").trim()
      : String(args.error || "").trim();
  return {
    status: "error",
    stage: args.stage,
    reason: text || args.fallback,
  };
}

function resolveErrorText(error: unknown, fallback: string) {
  const text =
    error instanceof Error
      ? String(error.message || error.name || "").trim()
      : String(error || "").trim();
  return text || fallback;
}

function showSkillRunnerModelCacheRefreshToast(args: {
  ok: boolean;
  refreshedAt?: string;
  error?: unknown;
}) {
  if (args.ok) {
    showWorkflowToast({
      text: localize(
        "backend-manager-refresh-model-cache-success",
        "Model cache refreshed. updatedAt={refreshedAt}",
        {
          args: {
            refreshedAt: String(args.refreshedAt || ""),
          },
        },
      ),
      type: "success",
      owner: "settings",
      scope: "cache-refresh",
      displayGroupKey: "settings:model-cache-refresh",
    });
    return;
  }
  showWorkflowToast({
    text: localize(
      "backend-manager-refresh-model-cache-failed",
      "Failed to refresh model cache: {error}",
      {
        args: {
          error: resolveErrorText(args.error, "unknown error"),
        },
      },
    ),
    type: "error",
    owner: "settings",
    scope: "cache-refresh",
    displayGroupKey: "settings:model-cache-refresh",
  });
}

export async function openWorkflowSettingsWebDialog(args: {
  catalogProbe?: typeof probeAcpBackendRuntimeOptions;
  openZoteroAgentSettings?: (args?: { window?: Window }) => Promise<void>;
  workflow: LoadedWorkflow;
  ownerWindow?: _ZoteroTypes.MainWindow;
  initialDraft?: WorkflowExecutionOptions;
  candidateBackends?: BackendInstance[];
  executionUnitPreview?: WorkflowExecutionUnitPreviewState;
}): Promise<WorkflowSettingsDialogResult> {
  const executionUnitPreview =
    args.executionUnitPreview ||
    Object.freeze({
      status: "empty" as const,
      units: Object.freeze([]),
    });
  let candidateBackends: BackendInstance[] = Array.isArray(
    args.candidateBackends,
  )
    ? args.candidateBackends
    : (await loadBackendsRegistry()).backends;
  let descriptor = await buildWorkflowSettingsUiDescriptor({
    forSubmission: true,
    workflow: args.workflow,
    draft: args.initialDraft,
    candidateBackends,
    autoSelectFallbackProfile: true,
  });
  if (descriptor.blockedReason) {
    return {
      status: "error",
      stage: "descriptor",
      reason: descriptor.blockedReason,
    };
  }
  let draft: WorkflowExecutionOptions = {
    providerOptionsMode: "replace",
    backendId: descriptor.selectedProfile || undefined,
    workflowParams: { ...descriptor.workflowParams },
    providerOptions: { ...descriptor.providerOptions },
    runOptions: normalizeWorkflowRunOptions(descriptor.runOptions),
    hostOptions: descriptor.hostOptions?.queue
      ? { queue: { ...descriptor.hostOptions.queue } }
      : {},
  };
  let hostValidationReasonCode = "";
  let providerValidationError = "";
  let runtimeCatalogRefreshMessage = "";
  const backendSelections = new Map<string, Record<string, unknown>>();
  let pendingProviderOptionsChange: WorkflowProviderOptionsChange | undefined;
  const catalogPreparation = createAcpFormCatalogPreparation({
    probe: args.catalogProbe,
  });
  const reconcilePendingProviderOptions = (
    options: WorkflowExecutionOptions,
    changedKey?: string,
  ) => {
    options.providerOptions = reconcileWorkflowProviderOptionsChange({
      backendId: options.backendId,
      options: options.providerOptions,
      changedKey,
      pending: pendingProviderOptionsChange,
    });
  };
  let persistChecked = true;
  let result: WorkflowSettingsDialogResult = { status: "canceled" };
  let dialog: DialogHelper | undefined;
  let frameWindow: Window | null = null;
  let removeMessageListener: (() => void) | undefined;
  let lastRequestedDialogHeight = 0;

  const resizeWorkflowSettingsDialogToContent = (contentHeight: unknown) => {
    const dialogWindow = dialog?.window;
    if (!dialogWindow || dialogWindow.closed) {
      return;
    }
    const measuredContentHeight = Math.ceil(toFiniteNumber(contentHeight));
    if (measuredContentHeight <= 0) {
      return;
    }
    const outerWidth =
      Math.ceil(toFiniteNumber(dialogWindow.outerWidth)) ||
      WORKFLOW_SETTINGS_DIALOG_WIDTH;
    const chromeHeight = Math.max(
      0,
      Math.ceil(
        toFiniteNumber(dialogWindow.outerHeight) -
          toFiniteNumber(dialogWindow.innerHeight),
      ),
    );
    const screenAvailHeight = Math.floor(
      toFiniteNumber(dialogWindow.screen?.availHeight) || 900,
    );
    const maxOuterHeight = Math.max(
      WORKFLOW_SETTINGS_DIALOG_MIN_HEIGHT,
      screenAvailHeight - WORKFLOW_SETTINGS_DIALOG_SCREEN_MARGIN,
    );
    const targetOuterHeight = Math.min(
      maxOuterHeight,
      Math.max(
        WORKFLOW_SETTINGS_DIALOG_MIN_HEIGHT,
        measuredContentHeight +
          chromeHeight +
          WORKFLOW_SETTINGS_DIALOG_HEIGHT_PADDING,
      ),
    );
    if (
      Math.abs(targetOuterHeight - lastRequestedDialogHeight) < 8 &&
      Math.abs(targetOuterHeight - toFiniteNumber(dialogWindow.outerHeight)) < 8
    ) {
      return;
    }
    lastRequestedDialogHeight = targetOuterHeight;
    try {
      dialogWindow.resizeTo(outerWidth, targetOuterHeight);
    } catch {
      // ignore resize failures in hosts that disallow window resizing
    }
  };

  const resolveSelectedBackendForSnapshot = () => {
    const selectedProfile = String(
      draft.backendId || descriptor.selectedProfile || "",
    ).trim();
    return (candidateBackends || []).find(
      (backend) => String(backend.id || "").trim() === selectedProfile,
    );
  };

  const pushSnapshot = (
    messageType:
      | "workflow-settings-dialog:init"
      | "workflow-settings-dialog:snapshot",
  ) => {
    if (!frameWindow) {
      return;
    }
    const draftBackendId = String(draft.backendId || "").trim();
    const selectedProfile = descriptor.profiles.some(
      (profile) => profile.id === draftBackendId,
    )
      ? draftBackendId
      : descriptor.selectedProfile;
    const snapshot: WorkflowSettingsDialogSnapshot = {
      title: localize("workflow-settings-submit-title", "Workflow Settings"),
      labels: {
        workflowLabel: localize("workflow-settings-workflow-label", "Workflow"),
        providerLabel: localize("workflow-settings-provider-label", "Provider"),
        profileLabel: localize("workflow-settings-profile-label", "Profile"),
        workflowParamsTitle: localize(
          "workflow-settings-persisted-workflow-params-title",
          "Workflow Parameters",
        ),
        providerOptionsTitle: localize(
          "workflow-settings-persisted-provider-options-title",
          "Provider Runtime Options",
        ),
        runOptionsTitle: localize(
          "workflow-settings-run-options-title",
          "Run Options",
        ),
        persistLabel: localize(
          "workflow-settings-submit-persist-checkbox",
          "Save as default settings",
        ),
        confirmLabel: localize(
          "workflow-settings-submit-confirm",
          "Confirm & Submit",
        ),
        cancelLabel: localize("workflow-settings-cancel", "Cancel"),
        noWorkflowParams: localize(
          "workflow-settings-no-workflow-params",
          "This workflow has no configurable parameters.",
        ),
        noProviderOptions: localize(
          "workflow-settings-no-provider-options",
          "This provider has no configurable runtime options.",
        ),
        noRunOptions: localize(
          "workflow-settings-no-run-options",
          "This workflow has no configurable run options.",
        ),
        noProfiles: localize(
          "workflow-settings-no-profiles",
          "No backend profile available.",
        ),
        blockedNoProfile: localize(
          "workflow-settings-submit-blocked-no-profile",
          "No backend profile available. Please configure one first.",
        ),
        configurePi: localize(
          "pref-zotero-agent-settings",
          "Open Built-in Agent Settings",
          { branch: "label" },
        ),
        workflowSettingsNumberInvalid: localize(
          "workflow-settings-number-invalid",
          "Please enter a valid number.",
        ),
        workflowSettingsPositiveIntegerRequired: localize(
          "workflow-settings-positive-integer-required",
          "Please enter a positive integer.",
        ),
        workflowSettingsParameterRequired: localize(
          "workflow-settings-parameter-required",
          "This field is required.",
        ),
        workflowExecutionUnitsTitle: localize(
          "workflow-settings-execution-units-title",
          "Execution units",
        ),
        workflowExecutionUnitsUnavailable: localize(
          "workflow-settings-execution-units-unavailable",
          "Execution units could not be previewed.",
        ),
        workflowHostOptionsTitle: localize(
          "workflow-queue-section-title",
          "Host queue",
        ),
        workflowMaximumConcurrencyLabel: localize(
          "workflow-settings-host-max-concurrency-label",
          "Maximum concurrency",
        ),
        workflowMaximumConcurrencyUnlimited: localize(
          "workflow-settings-host-max-concurrency-unlimited",
          "Unlimited",
        ),
        workflowMaximumConcurrencyInvalid: localize(
          "workflow-settings-host-max-concurrency-invalid",
          "Enter 0 or a positive whole number.",
        ),
        workflowSettingsDefaultOption: localize(
          "workflow-settings-default-option",
          "Default",
        ),
        refreshAcpRuntimeCache: localize(
          "workflow-settings-refresh-acp-runtime-cache",
          "Refresh ACP Config Cache",
        ),
        refreshAcpRuntimeCacheRunning: localize(
          "workflow-settings-refresh-acp-runtime-cache-running",
          "Refreshing ACP Config Cache...",
        ),
        refreshSkillRunnerModelCache: localize(
          "workflow-settings-refresh-skillrunner-model-cache",
          "Refresh Model Cache",
        ),
        refreshSkillRunnerModelCacheRunning: localize(
          "workflow-settings-refresh-skillrunner-model-cache-running",
          "Refreshing Model Cache...",
        ),
      },
      workflow: {
        id: descriptor.workflowId,
        label: descriptor.workflowLabel,
        providerId: descriptor.providerId,
      },
      form: {
        requiresBackendProfile: descriptor.requiresBackendProfile,
        profileEditable: descriptor.profileEditable,
        profileMissing: descriptor.profileMissing,
        piModelUnavailable: descriptor.piModelUnavailable,
        profiles: descriptor.profiles,
        selectedProfile,
        workflowSchemaEntries: descriptor.workflowSchemaEntries,
        providerSchemaEntries: descriptor.providerSchemaEntries,
        runSchemaEntries: descriptor.runSchemaEntries,
        workflowParams: { ...(draft.workflowParams || {}) },
        providerOptions: { ...(draft.providerOptions || {}) },
        runtimeCatalogState:
          catalogPreparation.snapshot().state === "loading"
            ? "loading"
            : descriptor.runtimeCatalogState,
        runtimeCatalogError:
          providerValidationError ||
          (catalogPreparation.snapshot().state === "loading"
            ? undefined
            : descriptor.runtimeCatalogError),
        runtimeCatalogCacheState: descriptor.runtimeCatalogCacheState,
        runtimeCatalogCacheNotice: descriptor.runtimeCatalogCacheNotice,
        runtimeCatalogRefreshMessage,
        runOptions: toRunOptionsFormValues(draft.runOptions),
        hostOptions: {
          queueSupported: descriptor.hostQueueSupported,
          maxConcurrency: draft.hostOptions?.queue?.maxConcurrency,
          ...(hostValidationReasonCode
            ? { validationReasonCode: hostValidationReasonCode }
            : {}),
        },
        executionUnitPreview,
        layout: resolveWorkflowSettingsDialogLayout({
          hostQueueSupported: descriptor.hostQueueSupported,
          executionUnitPreview,
        }),
        hasConfigurableSettings: descriptor.hasConfigurableSettings,
        canOpenZoteroAgentSettings:
          resolveSelectedBackendForSnapshot()?.type === BUILTIN_PI_BACKEND_TYPE,
        canRefreshAcpRuntimeCache:
          resolveSelectedBackendForSnapshot()?.type === ACP_BACKEND_TYPE,
        canRefreshSkillRunnerModelCache:
          resolveSelectedBackendForSnapshot()?.type === DEFAULT_BACKEND_TYPE,
      },
      persistChecked,
    };
    frameWindow.postMessage(
      {
        type: messageType,
        payload: snapshot,
      },
      "*",
    );
  };

  const refreshDescriptor = async () => {
    const sourceDraft = draft;
    let nextDescriptor: typeof descriptor;
    try {
      nextDescriptor = await buildWorkflowSettingsUiDescriptor({
        forSubmission: true,
        workflow: args.workflow,
        draft: sourceDraft,
        candidateBackends,
        autoSelectFallbackProfile: true,
        runtimeCatalogPreparation: catalogPreparation.snapshot(),
      });
    } catch (error) {
      if (draft !== sourceDraft || dialog?.window?.closed) return false;
      throw error;
    }
    if (draft !== sourceDraft || dialog?.window?.closed) return false;
    descriptor = nextDescriptor;
    draft = {
      ...draft,
      providerOptions: { ...descriptor.providerOptions },
      runOptions: normalizeWorkflowRunOptions(draft.runOptions),
    };
    const draftBackendId = String(draft.backendId || "").trim();
    if (!draftBackendId) {
      if (descriptor.selectedProfile) {
        draft = {
          ...draft,
          backendId: descriptor.selectedProfile,
        };
      }
      return true;
    }
    if (descriptor.profiles.some((profile) => profile.id === draftBackendId)) {
      return true;
    }
    draft = {
      ...draft,
      backendId: descriptor.selectedProfile || undefined,
    };
    return true;
  };

  const closeDialog = () => {
    catalogPreparation.dispose();
    dialog?.window?.close();
  };

  const prepareSelectedCatalog = async (force = false) => {
    const backend = resolveSelectedBackendForSnapshot();
    if (backend?.type !== "acp") {
      catalogPreparation.cancel();
      return;
    }
    const options = { ...draft.providerOptions };
    const pending = catalogPreparation.prepare(backend, options, force);
    const loading = catalogPreparation.snapshot().state === "loading";
    if (loading) {
      pushSnapshot("workflow-settings-dialog:snapshot");
      if (await refreshDescriptor())
        pushSnapshot("workflow-settings-dialog:snapshot");
    }
    const prepared = await pending;
    const currentBackend = resolveSelectedBackendForSnapshot();
    if (
      !prepared ||
      !currentBackend ||
      !catalogPreparation.matches(currentBackend, draft.providerOptions || {})
    )
      return;
    if (prepared.ok && prepared.backend !== backend) {
      candidateBackends = candidateBackends.map((entry) =>
        entry.id === backend.id
          ? {
              ...entry,
              acp: {
                ...entry.acp,
                runtimeOptionsCache: prepared.backend.acp?.runtimeOptionsCache,
              },
            }
          : entry,
      );
      const latest = await loadBackendsRegistry();
      if (
        !catalogPreparation.matches(
          resolveSelectedBackendForSnapshot() || backend,
          draft.providerOptions || {},
        )
      )
        return;
      const index = latest.backends.findIndex(
        (entry) => entry.id === backend.id,
      );
      if (
        index >= 0 &&
        computeAcpBackendConfigFingerprint(latest.backends[index]) ===
          computeAcpBackendConfigFingerprint(backend)
      ) {
        latest.backends[index] = {
          ...latest.backends[index],
          acp: {
            ...latest.backends[index].acp,
            runtimeOptionsCache: prepared.backend.acp?.runtimeOptionsCache,
          },
        };
        persistBackendsConfig(latest.backends);
      }
    }
    if (force && prepared.ok)
      runtimeCatalogRefreshMessage = localize(
        "backend-manager-status-acp-runtime-cache-refreshed",
        "ACP config cache refreshed",
      );
    if (loading || force) {
      while (
        catalogPreparation.matches(
          resolveSelectedBackendForSnapshot() || backend,
          draft.providerOptions || {},
        )
      ) {
        if (await refreshDescriptor()) {
          pushSnapshot("workflow-settings-dialog:snapshot");
          break;
        }
        if (dialog?.window?.closed) break;
      }
    }
  };

  const refreshPiSettings = async () => {
    if (
      resolveSelectedBackendForSnapshot()?.type !== BUILTIN_PI_BACKEND_TYPE ||
      !frameWindow
    )
      return;
    try {
      if (!(await refreshDescriptor())) return;
      providerValidationError = "";
    } catch {
      providerValidationError = localize(
        "workflow-settings-pi-invalid",
        "Check the model settings.",
      );
    }
    pushSnapshot("workflow-settings-dialog:snapshot");
  };

  const handleAction = async (
    envelope: WorkflowSettingsDialogActionEnvelope,
  ) => {
    try {
      const action = String(envelope.action || "").trim();
      if (!action) {
        return;
      }
      const payload = isObject(envelope.payload) ? envelope.payload : {};
      if (action === "ready") {
        pushSnapshot("workflow-settings-dialog:init");
        return;
      }
      if (
        action === "open-zotero-agent-settings" &&
        resolveSelectedBackendForSnapshot()?.type === BUILTIN_PI_BACKEND_TYPE
      ) {
        try {
          const openSettings =
            args.openZoteroAgentSettings ??
            (await import("./zoteroAgentSettings")).openZoteroAgentSettings;
          await openSettings({ window: dialog?.window });
        } catch {
          providerValidationError = localize(
            "task-dashboard-pi-ops-error",
            "Operation failed. Refresh and try again.",
          );
          pushSnapshot("workflow-settings-dialog:snapshot");
        }
        return;
      }
      if (action === "update-draft") {
        providerValidationError = "";
        const changedSection = normalizeDraftChangedSection(
          payload.changedSection,
        );
        const changedKey = normalizeDraftChangedKey(payload.changedKey);
        const changeOrigin = normalizeWorkflowSettingsDraftChangeOrigin(
          payload.changedOrigin,
        );
        if (
          changedSection === "backend" ||
          (changedSection === "providerOptions" &&
            ["acpModelProvider", "acpModelId", "acpModeId"].includes(
              changedKey,
            ))
        ) {
          catalogPreparation.cancel();
          runtimeCatalogRefreshMessage = "";
        }
        const previousBackendId = String(
          draft.backendId || descriptor.selectedProfile || "",
        ).trim();
        const nextDraft = normalizeExecutionOptions(payload.executionOptions);
        const sourceProviderOptions = { ...nextDraft.providerOptions };
        if (changedSection !== "backend")
          reconcilePendingProviderOptions(nextDraft, changedKey);
        const nextBackendId = String(nextDraft.backendId || "").trim();
        draft =
          changedSection === "backend" && changedKey === "backendId"
            ? {
                ...nextDraft,
                providerOptions: rebaseWorkflowProviderOptionsForBackendChange({
                  workflow: args.workflow,
                  previousBackendId,
                  nextBackendId,
                  options: nextDraft.providerOptions,
                  previousOptions: draft.providerOptions,
                  candidateBackends,
                  backendSelections,
                }),
              }
            : nextDraft;
        draft = {
          ...draft,
          providerOptionsMode: "replace",
          providerOptions: rebaseWorkflowProviderOptionsForModelProviderChange({
            workflow: args.workflow,
            backendId: draft.backendId || descriptor.selectedProfile,
            options: draft.providerOptions,
            candidateBackends,
            changedSection,
            changedKey,
            origin: changeOrigin,
          }),
        };
        if (
          changedSection === "backend" ||
          changedSection === "providerOptions"
        ) {
          pendingProviderOptionsChange = {
            backendId: nextBackendId,
            source: sourceProviderOptions,
            rebased: { ...draft.providerOptions },
          };
        }
        if (
          isWorkflowSettingsStructuralRefreshChange({
            changedSection,
            changedKey,
            origin: changeOrigin,
          }) ||
          (changedSection === "workflowParams" && changeOrigin !== "text")
        ) {
          if (await refreshDescriptor()) {
            pushSnapshot("workflow-settings-dialog:snapshot");
          }
        }
        return;
      }
      if (action === "toggle-persist") {
        persistChecked = payload.checked !== false;
        pushSnapshot("workflow-settings-dialog:snapshot");
        return;
      }
      if (action === "resize-to-content") {
        resizeWorkflowSettingsDialogToContent(payload.contentHeight);
        return;
      }
      if (action === "refresh-acp-runtime-cache") {
        if (Object.prototype.hasOwnProperty.call(payload, "executionOptions")) {
          const edited = normalizeExecutionOptions(payload.executionOptions);
          draft = {
            ...draft,
            workflowParams: edited.workflowParams,
            runOptions: edited.runOptions,
            hostOptions: edited.hostOptions,
          };
        }
        providerValidationError = "";
        runtimeCatalogRefreshMessage = "";
        const refreshBackend = resolveSelectedBackendForSnapshot();
        const refreshOptions = { ...draft.providerOptions };
        try {
          await prepareSelectedCatalog(true);
        } catch (error) {
          if (
            !refreshBackend ||
            !catalogPreparation.matches(refreshBackend, refreshOptions) ||
            !catalogPreparation.matches(
              resolveSelectedBackendForSnapshot() || refreshBackend,
              draft.providerOptions || {},
            )
          )
            return;
          providerValidationError = resolveErrorText(
            error,
            "ACP config cache refresh failed.",
          );
          runtimeCatalogRefreshMessage = "";
          if (await refreshDescriptor())
            pushSnapshot("workflow-settings-dialog:snapshot");
        }
        return;
      }
      if (action === "refresh-skillrunner-model-cache") {
        try {
          const selectedBackendId = String(
            draft.backendId || descriptor.selectedProfile || "",
          ).trim();
          const loaded = await loadBackendsRegistry();
          const backend = loaded.backends.find(
            (entry) => String(entry.id || "").trim() === selectedBackendId,
          );
          if (!backend) {
            throw new Error(
              `Skill Runner backend not found: ${selectedBackendId}`,
            );
          }
          if (String(backend.type || "").trim() !== DEFAULT_BACKEND_TYPE) {
            throw new Error(
              `Selected backend is not a Skill Runner backend: ${selectedBackendId}`,
            );
          }
          const refreshed = await refreshSkillRunnerModelCacheForBackend({
            backend,
          });
          candidateBackends = loaded.backends;
          if (await refreshDescriptor()) {
            pushSnapshot("workflow-settings-dialog:snapshot");
          }
          showSkillRunnerModelCacheRefreshToast({
            ok: refreshed.ok,
            refreshedAt: refreshed.refreshedAt,
            error: refreshed.error,
          });
        } catch (error) {
          pushSnapshot("workflow-settings-dialog:snapshot");
          showSkillRunnerModelCacheRefreshToast({
            ok: false,
            error,
          });
        }
        return;
      }
      if (action === "confirm") {
        if (catalogPreparation.snapshot().state === "loading") return;
        if (descriptor.profileMissing) {
          pushSnapshot("workflow-settings-dialog:snapshot");
          return;
        }
        let finalExecutionOptions: WorkflowExecutionOptions;
        try {
          const payloadExecutionOptions = normalizeExecutionOptions(
            payload.executionOptions,
          );
          finalExecutionOptions = Object.prototype.hasOwnProperty.call(
            payload,
            "executionOptions",
          )
            ? payloadExecutionOptions
            : normalizeExecutionOptions(draft);
          reconcilePendingProviderOptions(finalExecutionOptions);
          hostValidationReasonCode = "";
        } catch {
          hostValidationReasonCode = "invalid_host_queue_max_concurrency";
          pushSnapshot("workflow-settings-dialog:snapshot");
          return;
        }
        const backend = candidateBackends.find(
          (entry) => entry.id === finalExecutionOptions.backendId,
        );
        if (resolveWorkflowAcpCacheState(backend) === "missing") {
          draft = finalExecutionOptions;
          if (await refreshDescriptor())
            pushSnapshot("workflow-settings-dialog:snapshot");
          return;
        }
        try {
          if (!backend && descriptor.requiresBackendProfile)
            throw new Error("Selected backend is unavailable.");
          if (backend)
            finalExecutionOptions = (
              await resolveWorkflowExecutionSubmission({
                workflow: args.workflow,
                backend,
                settings: finalExecutionOptions,
              })
            ).settings;
          providerValidationError = "";
        } catch (error) {
          providerValidationError =
            error instanceof Error ? error.message : String(error);
          if (backend?.type === BUILTIN_PI_BACKEND_TYPE)
            await refreshDescriptor();
          pushSnapshot("workflow-settings-dialog:snapshot");
          return;
        }
        if (!frameWindow || dialog?.window?.closed) return;
        result = {
          status: "confirmed",
          executionOptions: finalExecutionOptions,
          persist: persistChecked,
        };
        closeDialog();
        return;
      }
      if (action === "cancel") {
        result = { status: "canceled" };
        closeDialog();
      }
    } catch (error) {
      result = buildDialogErrorResult({
        stage: "message-action",
        error,
        fallback: "workflow settings dialog action failed",
      });
      closeDialog();
    }
  };

  const dialogData: Record<string, unknown> = {
    loadCallback: () => {
      try {
        const doc = dialog?.window?.document;
        const dialogWindow = dialog?.window;
        if (!doc || !dialogWindow) {
          throw new Error("workflow settings dialog window is unavailable");
        }
        const root = doc.getElementById(
          "zs-workflow-settings-dialog-root",
        ) as HTMLElement | null;
        if (!root) {
          throw new Error("workflow settings dialog root is unavailable");
        }
        root.innerHTML = "";
        const frame = createDialogFrame(doc, resolveDialogPageUrl());
        root.appendChild(frame);
        frameWindow = resolveFrameWindow(frame);
        frame.addEventListener("load", () => {
          frameWindow = resolveFrameWindow(frame);
          if (!frameWindow) {
            result = buildDialogErrorResult({
              stage: "iframe-load",
              error: new Error(
                "workflow settings iframe window is unavailable",
              ),
              fallback: "workflow settings dialog frame failed to initialize",
            });
            closeDialog();
            return;
          }
          pushSnapshot("workflow-settings-dialog:init");
        });
        const onMessage = (event: MessageEvent) => {
          const data = event.data as { type?: unknown };
          if (!data || data.type !== "workflow-settings-dialog:action") {
            return;
          }
          void handleAction(data as WorkflowSettingsDialogActionEnvelope);
        };
        dialogWindow.addEventListener("message", onMessage);
        dialogWindow.addEventListener("focus", refreshPiSettings);
        const observer = Zotero.Prefs.registerObserver?.(
          `${config.prefsPrefix}.piProviderConfigurationJson`,
          refreshPiSettings,
          true,
        );
        removeMessageListener = () => {
          if (observer !== undefined) Zotero.Prefs.unregisterObserver(observer);
          dialogWindow.removeEventListener("focus", refreshPiSettings);
          dialogWindow.removeEventListener("message", onMessage);
        };
        pushSnapshot("workflow-settings-dialog:snapshot");
      } catch (error) {
        result = buildDialogErrorResult({
          stage: "load-callback",
          error,
          fallback: "workflow settings dialog failed to initialize",
        });
        if (!dialog?.window?.closed) {
          closeDialog();
        }
      }
    },
    unloadCallback: () => {
      catalogPreparation.dispose();
      if (removeMessageListener) {
        removeMessageListener();
        removeMessageListener = undefined;
      }
      frameWindow = null;
    },
  };

  try {
    const dialogBuilder = new ztoolkit.Dialog(1, 1).addCell(0, 0, {
      tag: "div",
      namespace: "html",
      id: "zs-workflow-settings-dialog-root",
      styles: {
        width: "100%",
        height: "100%",
        minWidth: "640px",
        minHeight: "420px",
        padding: "0",
        margin: "0",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      },
    });
    dialogBuilder.setDialogData(dialogData);
    dialog = dialogBuilder.open(
      localize("workflow-settings-submit-title", "Workflow Settings"),
      {
        centerscreen: true,
        resizable: true,
        fitContent: false,
        width: WORKFLOW_SETTINGS_DIALOG_WIDTH,
        height: WORKFLOW_SETTINGS_DIALOG_INITIAL_HEIGHT,
      },
    );
  } catch (error) {
    return buildDialogErrorResult({
      stage: "dialog-open",
      error,
      fallback: "workflow settings dialog could not be opened",
    });
  }

  await (dialogData as { unloadLock?: { promise?: Promise<void> } }).unloadLock
    ?.promise;

  return result;
}
