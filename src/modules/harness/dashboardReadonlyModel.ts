import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { BackendInstance } from "../../backends/types";
import type {
  DashboardAcpReplayProfilerView,
  DashboardLiteratureArtifactMigrationCandidatePage,
  DashboardLiteratureArtifactMigrationCandidateQuery,
  DashboardLiteratureArtifactMigrationRun,
  DashboardLiteratureArtifactMigrationView,
  DashboardLiteratureMigrationIssueItemsQuery,
} from "../../shared/dashboardWireContract";
import {
  ACP_BACKEND_TYPE,
  DEFAULT_BACKEND_TYPE,
  PASS_THROUGH_BACKEND_TYPE,
} from "../../config/defaults";
import {
  isAcpRuntimeReplayProfilerAvailable,
  isAcpRuntimeSemanticTraceRecorderAvailable,
  isDebugModeEnabled,
  isSkillRunnerConnectionAuditAvailable,
} from "../debugMode";
import {
  LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
  LITERATURE_ARTIFACT_MIGRATION_ID,
} from "../literatureArtifactMigration/definition";
import { normalizeDashboardTabKey } from "../taskDashboardSnapshot";
import { buildDashboardSnapshotLabels } from "../dashboard/dashboardSnapshotLabels";
import { loadWorkflowManifests } from "../../workflows/loader";
import type { LoadedWorkflow } from "../../workflows/types";
import {
  compareWorkflowDisplayOrder,
  isCoreWorkflow,
  localizeWorkflowLabel,
} from "../../workflows/localization";
import { canWorkflowRunWithoutSelection } from "../../workflows/triggerPolicy";
import {
  createPluginStateReadonlyStore,
  cleanHarnessString,
  parseHarnessJsonObject,
  type PluginStateReadonlyRow,
  type PluginStateReadonlyStore,
} from "./pluginStateReadonly";
import { isWorkflowVisible } from "../workflow/catalog/workflowVisibility";
import { buildWorkflowSettingsUiDescriptor } from "../workflow/settings/workflowSettings";
import { loadBackendsRegistryReadonly } from "./backendsReadonly";
import {
  readHarnessFtlMessages,
  resolveHarnessSynthesisLocale,
} from "./synthesisWorkbenchI18nEnvelope";
import { projectSkillRunnerReadonlyRuns } from "./skillRunnerReadonlyProjection";

export type DashboardReadonlyState = {
  selectedTabKey: string;
  locale: string;
  actionLog: HarnessActionLogEntry[];
  blockedActionSequence: number;
  selectedWorkflowOptionsWorkflowId: string;
  homeWorkflowDocWorkflowId: string;
  selectedProductId: string;
  selectedProductAssetId: string;
  selectedProductSection: "products" | "feedback";
  selectedFeedbackProductId: string;
  feedbackSkillFilter: string;
  selectedFeedbackProductIds: Set<string>;
  runtimeLogFilters: Record<string, unknown>;
  runtimeLogSelectedIdSet: Set<string>;
  selectedLogTaskByBackendId: Map<string, string>;
  selectedLogEntryByBackendId: Map<string, string>;
  selectedLiteratureMigrationRunId: string;
  literatureMigrationReceiptPage: number;
  literatureMigrationCandidateQuery: DashboardLiteratureArtifactMigrationCandidateQuery;
  literatureMigrationIssueItemsQuery?: DashboardLiteratureMigrationIssueItemsQuery;
  acpReplayDraftPhase: string;
  acpReplayDraftCadence: DashboardAcpReplayProfilerView["cadence"];
};

export type HarnessActionLogEntry = {
  id: string;
  ts: string;
  source: string;
  action: string;
  payload?: Record<string, unknown>;
  readonlyReason?: string;
  message: string;
};

const TERMINAL_STATES = new Set([
  "succeeded",
  "failed",
  "canceled",
  "cancelled",
  "completed",
  "done",
]);
const SKILL_RUN_FEEDBACK_KIND = "skill_run_feedback";
const SKILL_RUN_FEEDBACK_ASSET_ID = "feedback";
const DEFAULT_RUNTIME_LOG_LEVELS = ["info", "warn", "error"];

function createDefaultRuntimeLogFilters() {
  return { levels: [...DEFAULT_RUNTIME_LOG_LEVELS] };
}

function createDefaultLiteratureMigrationCandidateQuery(): DashboardLiteratureArtifactMigrationCandidateQuery {
  return {
    search: "",
    classification: "",
    reasonCode: "",
    disposition: "",
  };
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeDashboardSignatureValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeDashboardSignatureValue(entry));
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const entry = source[key];
      if (typeof entry !== "undefined") {
        normalized[key] = normalizeDashboardSignatureValue(entry);
      }
    }
    return normalized;
  }
  return value;
}

function dashboardSignature(value: unknown) {
  return JSON.stringify(normalizeDashboardSignatureValue(value));
}

function dashboardSelectedSurfaceKey(snapshot: Record<string, unknown>) {
  const tabKey = cleanString(snapshot.selectedTabKey) || "home";
  return tabKey.startsWith("backend:") ? "backend" : tabKey;
}

function dashboardSurfaceSignatures(snapshot: Record<string, unknown>) {
  const selectedSurfaceKey = dashboardSelectedSurfaceKey(snapshot);
  const selectedSurface =
    selectedSurfaceKey === "products"
      ? { selectedSurfaceKey, productStorageView: snapshot.productStorageView }
      : selectedSurfaceKey === "workflow-options"
        ? {
            selectedSurfaceKey,
            workflowOptionsView: snapshot.workflowOptionsView,
          }
        : selectedSurfaceKey === "runtime-logs"
          ? { selectedSurfaceKey, runtimeLogsView: snapshot.runtimeLogsView }
          : selectedSurfaceKey === "backend"
            ? { selectedSurfaceKey, backendView: snapshot.backendView }
            : selectedSurfaceKey === "migrations"
              ? {
                  selectedSurfaceKey,
                  literatureArtifactMigrationView:
                    snapshot.literatureArtifactMigrationView,
                }
              : selectedSurfaceKey === "skillrunner-connection-audit"
                ? {
                    selectedSurfaceKey,
                    skillRunnerConnectionAuditView:
                      snapshot.skillRunnerConnectionAuditView,
                  }
                : selectedSurfaceKey === "acp-trace-replay"
                  ? {
                      selectedSurfaceKey,
                      acpTraceRecorderView: snapshot.acpTraceRecorderView,
                      acpReplayProfilerView: snapshot.acpReplayProfilerView,
                    }
                  : {
                      selectedSurfaceKey,
                      summary: snapshot.summary,
                      runningRows: snapshot.runningRows,
                      homeWorkflows: snapshot.homeWorkflows,
                      homeWorkflowDocView: snapshot.homeWorkflowDocView,
                    };
  return {
    chrome: dashboardSignature({
      selectedTabKey: snapshot.selectedTabKey,
      title: snapshot.title,
      labels: snapshot.labels,
      tabs: snapshot.tabs,
      backendLoadError: snapshot.backendLoadError,
    }),
    selectedSurface: dashboardSignature(selectedSurface),
    selectedSurfaceKey,
  };
}

function cleanString(value: unknown) {
  return cleanHarnessString(value);
}

function normalizeReadonlyDashboardTabKey(args: {
  requestedTabKey: string;
  backends: BackendInstance[];
  debugModeEnabled: boolean;
  skillRunnerConnectionAuditEnabled: boolean;
  acpTraceRecorderEnabled: boolean;
  acpReplayProfilerEnabled: boolean;
}) {
  const requested = cleanString(args.requestedTabKey);
  if (requested === "migrations") return requested;
  return normalizeDashboardTabKey({
    requestedTabKey: requested,
    backends: args.backends,
    debugModeEnabled: args.debugModeEnabled,
    skillRunnerConnectionAuditEnabled: args.skillRunnerConnectionAuditEnabled,
    acpTraceRecorderEnabled: args.acpTraceRecorderEnabled,
    acpReplayProfilerEnabled: args.acpReplayProfilerEnabled,
  });
}

function parseMigrationDiagnostics(value: unknown) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed)
      ? parsed.filter((entry) => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
}

function normalizeMigrationRunState(
  value: unknown,
): DashboardLiteratureArtifactMigrationRun["state"] {
  const state = cleanString(value);
  if (
    state === "preview" ||
    state === "applying" ||
    state === "completed" ||
    state === "completed_with_attention" ||
    state === "failed"
  ) {
    return state;
  }
  return "failed";
}

function listLiteratureMigrationHistory(
  store: PluginStateReadonlyStore,
): DashboardLiteratureArtifactMigrationRun[] {
  if (!store.tableExists("plugin_literature_artifact_migration_runs")) {
    return [];
  }
  const rows = store.db.all(
    `SELECT run_id, operation_id, migration_id, definition_version,
            library_id, state, reason, processed_count, remaining_count,
            set_count, created_at, updated_at, terminal_at, diagnostics_json
       FROM plugin_literature_artifact_migration_runs
      ORDER BY updated_at DESC, run_id DESC
      LIMIT 20`,
  );
  return rows.map((row) => ({
    runId: cleanString(row.run_id),
    operationId: cleanString(row.operation_id),
    migrationId: cleanString(row.migration_id),
    definitionVersion: Number(row.definition_version) || 0,
    libraryId: Number(row.library_id) || 0,
    state: normalizeMigrationRunState(row.state),
    reason: cleanString(row.reason),
    processedCount: Number(row.processed_count) || 0,
    remainingCount: Number(row.remaining_count) || 0,
    setCount: Number(row.set_count) || 0,
    createdAt: cleanString(row.created_at),
    updatedAt: cleanString(row.updated_at),
    terminalAt: cleanString(row.terminal_at),
    diagnostics: parseMigrationDiagnostics(row.diagnostics_json),
  }));
}

function emptyLiteratureMigrationCandidatePage(
  page: number,
  query: DashboardLiteratureArtifactMigrationCandidateQuery,
): DashboardLiteratureArtifactMigrationCandidatePage {
  return {
    page,
    pageSize: 25,
    pageCount: 0,
    items: [],
    summary: {
      total: 0,
      unfilteredTotal: 0,
      ready: 0,
      reviewRequired: 0,
      blocked: 0,
      selected: 0,
      filteredSelected: 0,
      filteredSelectable: 0,
    },
    query: { ...query },
    batchActions: [],
    availableReasons: [],
  };
}

function buildReadonlyLiteratureMigrationView(args: {
  history: DashboardLiteratureArtifactMigrationRun[];
  candidateQuery: DashboardLiteratureArtifactMigrationCandidateQuery;
  receiptPage: number;
  labels: Record<string, string>;
}): DashboardLiteratureArtifactMigrationView {
  return {
    migrationId: LITERATURE_ARTIFACT_MIGRATION_ID,
    definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
    availability: "unavailable",
    availabilityReason: args.labels.literatureMigrationUnavailable || "",
    libraryId: args.history[0]?.libraryId || 0,
    activeRun: null,
    activeOperationId: "",
    activeRunId: "",
    progress: null,
    primaryDiagnostic: null,
    candidatePage: emptyLiteratureMigrationCandidatePage(
      Math.max(0, Math.floor(args.receiptPage) || 0),
      args.candidateQuery,
    ),
    history: args.history,
  };
}

function buildEmptyAcpReplayProfilerView(args: {
  phase: string;
  cadence: DashboardAcpReplayProfilerView["cadence"];
}): DashboardAcpReplayProfilerView {
  return {
    state: "idle",
    tracePath: "",
    traceValidation: "empty",
    phase: args.phase,
    phaseValidation: args.phase ? "ready" : "empty",
    cadence: args.cadence,
    progress: { completed: 0, total: 9 },
    records: [],
    surfaceSummaries: [],
    warnings: [],
  };
}

function stateSemantics(state: string) {
  const normalized = cleanString(state).toLowerCase().replace(/-/g, "_");
  return {
    normalized,
    terminal: TERMINAL_STATES.has(normalized),
    waiting:
      normalized === "waiting_user" ||
      normalized === "waiting_auth" ||
      normalized === "permission_required" ||
      normalized === "auth_required",
  };
}

function stateLabel(value: string) {
  const normalized = cleanString(value);
  if (!normalized) return "Unknown";
  return normalized
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function backendDisplayName(backend?: BackendInstance) {
  if (!backend) return "";
  return cleanString(backend.displayName) || cleanString(backend.id);
}

function parsePayload(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, any>;
  }
  return parseHarnessJsonObject(value);
}

function rowPayload(row: PluginStateReadonlyRow) {
  return parsePayload(row.payload || row.payload_json);
}

function resolveWorkflowLabel(row: PluginStateReadonlyRow) {
  const payload = rowPayload(row);
  return (
    cleanString(row.workflowLabel) ||
    cleanString(payload.workflowLabel) ||
    cleanString(payload.workflow?.label) ||
    cleanString(row.workflowId) ||
    cleanString(payload.workflowId)
  );
}

function resolveTaskName(row: PluginStateReadonlyRow) {
  const payload = rowPayload(row);
  return (
    cleanString(row.taskName) ||
    cleanString(payload.taskName) ||
    cleanString(payload.title) ||
    cleanString(payload.skillId) ||
    cleanString(row.taskId) ||
    cleanString(row.requestId)
  );
}

function resolveSkillName(row: PluginStateReadonlyRow) {
  const payload = rowPayload(row);
  return (
    cleanString((row as { skillName?: unknown }).skillName) ||
    cleanString(payload.skillName) ||
    cleanString(payload.skill_name)
  );
}

function resolveSkillLabel(row: PluginStateReadonlyRow) {
  const payload = rowPayload(row);
  return (
    cleanString((row as { skillLabel?: unknown }).skillLabel) ||
    cleanString(payload.skillLabel) ||
    cleanString(payload.skill_label)
  );
}

function resolveSkillId(row: PluginStateReadonlyRow) {
  const payload = rowPayload(row);
  return (
    cleanString((row as { skillId?: unknown }).skillId) ||
    cleanString(payload.skillId) ||
    cleanString(payload.skill_id)
  );
}

function normalizeDashboardRow(
  row: PluginStateReadonlyRow,
  backendById: Map<string, BackendInstance>,
) {
  const payload = rowPayload(row);
  const backendId =
    cleanString(row.backendId) || cleanString(payload.backendId);
  const backend = backendById.get(backendId);
  const backendType =
    cleanString(payload.backendType) ||
    cleanString(row.backendType) ||
    cleanString(backend?.type) ||
    (row.domain === "acp" ? ACP_BACKEND_TYPE : cleanString(row.domain));
  const state = cleanString(row.state || payload.status) || "unknown";
  const requestKind =
    cleanString(payload.requestKind) ||
    cleanString(payload.request?.kind) ||
    cleanString(payload.kind);
  const id =
    cleanString(row.taskId) ||
    cleanString(payload.taskId) ||
    cleanString(row.requestId);
  const runKey =
    cleanString(row.runKey) ||
    cleanString(payload.runKey) ||
    cleanString(payload.run_key) ||
    (backendType === DEFAULT_BACKEND_TYPE ? id : "");
  const requestId = cleanString(row.requestId || payload.requestId);
  return {
    id,
    taskId: id,
    runKey: runKey || undefined,
    workflowId:
      cleanString(payload.workflowId) ||
      cleanString(payload.workflow_id) ||
      cleanString(row.workflowId),
    workflowLabel: resolveWorkflowLabel(row) || "Unknown workflow",
    workflowName: resolveWorkflowLabel(row) || "Unknown workflow",
    skillName: resolveSkillName(row),
    skillLabel: resolveSkillLabel(row),
    skillId: resolveSkillId(row),
    backendId,
    backendType,
    backendLabel: backendDisplayName(backend) || backendId,
    taskName: resolveTaskName(row) || id,
    title: resolveTaskName(row) || id,
    state,
    status: state,
    stateSemantics: stateSemantics(state),
    stateLabel: stateLabel(state),
    statusLabel: stateLabel(state),
    requestId,
    requestKind,
    engine:
      cleanString(payload.engine) ||
      cleanString(payload.model) ||
      cleanString(payload.providerId),
    jobId: cleanString(payload.jobId || payload.job_id),
    runId: cleanString(payload.runId || payload.run_id),
    createdAt: cleanString(payload.createdAt || payload.created_at),
    updatedAt: cleanString(row.updatedAt || payload.updatedAt),
    canCancel: false,
    canOpen:
      backendType === DEFAULT_BACKEND_TYPE
        ? Boolean(runKey)
        : Boolean(requestId),
    raw: payload,
  };
}

type DashboardSnapshotLabels = ReturnType<
  typeof buildDashboardSnapshotLabels
> & {
  homeWorkflowRunDisabledSelection: string;
};

const dashboardLabelsByLocale = new Map<string, DashboardSnapshotLabels>();

function dashboardLabels(locale: string) {
  const resolvedLocale = resolveHarnessSynthesisLocale(locale);
  const cached = dashboardLabelsByLocale.get(resolvedLocale);
  if (cached) return cached;

  const messages = readHarnessFtlMessages(process.cwd(), resolvedLocale);
  const labels = buildDashboardSnapshotLabels(
    (key, fallback) => messages[key] || fallback,
  );
  const localizedLabels = {
    ...labels,
    homeWorkflowRunDisabledSelection:
      messages["task-dashboard-home-workflow-run-disabled-selection"] ||
      "Requires a Zotero selection",
  };
  dashboardLabelsByLocale.set(resolvedLocale, localizedLabels);
  return localizedLabels;
}
function isDashboardLocalAction(action: string) {
  return (
    action === "literature-migration-select-run" ||
    action === "literature-migration-set-selection" ||
    action === "literature-migration-set-filter-selection" ||
    action === "literature-migration-set-candidate-query" ||
    action === "literature-migration-list-receipts" ||
    action === "literature-migration-list-issue-items" ||
    action === "acp-replay-profiler-set-draft"
  );
}

type LoadedHarnessWorkflow = LoadedWorkflow & {
  workflowSourceKind?: "official" | "dev-local" | "user";
};

function mergeWorkflows(args: {
  official: LoadedHarnessWorkflow[];
  user: LoadedHarnessWorkflow[];
}) {
  const byId = new Map<string, LoadedHarnessWorkflow>();
  for (const workflow of args.official) {
    byId.set(workflow.manifest.id, {
      ...workflow,
      workflowSourceKind: "official",
    });
  }
  for (const workflow of args.user) {
    byId.set(workflow.manifest.id, {
      ...workflow,
      workflowSourceKind: "user",
    });
  }
  return Array.from(byId.values()).sort(compareWorkflowDisplayOrder);
}

export function filterHarnessVisibleWorkflows(
  workflows: LoadedHarnessWorkflow[],
) {
  return workflows.filter((workflow) => isWorkflowVisible(workflow));
}

async function loadHarnessWorkflows(args: {
  workflowsDir: string;
  builtinWorkflowsDir: string;
}) {
  const [official, user] = await Promise.all([
    args.builtinWorkflowsDir
      ? loadWorkflowManifests(args.builtinWorkflowsDir, {
          workflowSourceKind: "official",
        })
      : Promise.resolve({ workflows: [] }),
    args.workflowsDir
      ? loadWorkflowManifests(args.workflowsDir, {
          workflowSourceKind: "user",
        })
      : Promise.resolve({ workflows: [] }),
  ]);
  return filterHarnessVisibleWorkflows(
    mergeWorkflows({
      official: official.workflows as LoadedHarnessWorkflow[],
      user: user.workflows as LoadedHarnessWorkflow[],
    }),
  );
}

function workflowRoot(workflow: LoadedHarnessWorkflow) {
  return (
    cleanString(workflow.rootDir) ||
    path.dirname(cleanString(workflow.manifestPath))
  );
}

function minimalMarkdownHtml(source: string) {
  return cleanString(source)
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith("# ")) return `<h1>${escapeHtml(line.slice(2))}</h1>`;
      if (line.startsWith("## "))
        return `<h2>${escapeHtml(line.slice(3))}</h2>`;
      if (!line.trim()) return "";
      return `<p>${escapeHtml(line)}</p>`;
    })
    .join("\n");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function readWorkflowDoc(workflow: LoadedHarnessWorkflow) {
  const root = workflowRoot(workflow);
  const readme = root ? path.join(root, "README.md") : "";
  if (!readme) {
    return { html: "", markdown: "", baseFileUri: "", missingReadme: true };
  }
  const source = await readFile(readme, "utf8").catch(() => "");
  return {
    html: source ? minimalMarkdownHtml(source) : "",
    markdown: source,
    baseFileUri: pathToFileURL(readme).href,
    missingReadme: !source,
  };
}

function normalizeProduct(row: PluginStateReadonlyRow) {
  const product = rowPayload(row);
  const productId = cleanString(product.productId || product.id || row.taskId);
  const assets = Array.isArray(product.assets) ? product.assets : [];
  return {
    productId,
    productKey: cleanString(product.productKey || productId),
    kind: cleanString(product.kind) || "workflow.product",
    title: cleanString(product.title) || productId,
    workflowId: cleanString(product.workflowId),
    workflowLabel: cleanString(product.workflowLabel),
    backendId: cleanString(product.backendId || row.backendId),
    backendType: cleanString(product.backendType || row.backendId),
    requestId: cleanString(product.requestId || row.requestId),
    runId: cleanString(product.runId),
    schemaVersion: Number(product.schemaVersion) || 2,
    assets: assets.map((asset: any, index: number) => ({
      assetId: cleanString(asset.assetId || asset.id || `asset-${index + 1}`),
      label: cleanString(asset.label || asset.assetId || `Asset ${index + 1}`),
      path: cleanString(asset.relativePath),
      relativePath: cleanString(asset.relativePath),
      contentType: cleanString(asset.contentType),
      availability: cleanString(asset.availability || "missing"),
      size: Number.isFinite(Number(asset.size))
        ? Number(asset.size)
        : undefined,
      diagnostics: Array.isArray(asset.diagnostics) ? asset.diagnostics : [],
    })),
    metadata:
      product.metadata && typeof product.metadata === "object"
        ? product.metadata
        : {},
    createdAt: cleanString(product.createdAt),
    updatedAt: cleanString(product.updatedAt || row.updatedAt),
  };
}

function previewForProductAsset(product: any, assetId: string) {
  const asset =
    (Array.isArray(product.assets) ? product.assets : []).find(
      (entry: any) => cleanString(entry.assetId) === assetId,
    ) || product.assets?.[0];
  if (!asset) return undefined;
  return {
    productId: product.productId,
    assetId: asset.assetId,
    path: asset.path || asset.relativePath || "",
    exists: false,
    previewable: false,
    truncated: false,
    kind: "missing",
    language: "text",
    text: "",
    error:
      "Readonly harness does not read workflow product files outside the plugin DB.",
  };
}

function readonlyReasonForAction(action: string) {
  if (action.includes("copy")) return "clipboard";
  if (action.includes("open") || action.includes("folder")) return "host-api";
  if (action.includes("run") || action.includes("cancel"))
    return "backend-submit";
  if (action.includes("save") || action.includes("remove")) return "db-write";
  return "readonly";
}

export async function createDashboardReadonlyModel(
  dbPath: string,
  options: {
    workflowsDir?: string;
    builtinWorkflowsDir?: string;
  } = {},
) {
  const store = await createPluginStateReadonlyStore(dbPath);
  const backendResult = await loadBackendsRegistryReadonly();
  const configuredBackends = (backendResult.backends || []).filter(
    (backend) => backend.type !== PASS_THROUGH_BACKEND_TYPE,
  );
  const backendById = new Map(
    configuredBackends.map((backend) => [backend.id, backend]),
  );
  const workflows = await loadHarnessWorkflows({
    workflowsDir: cleanString(options.workflowsDir),
    builtinWorkflowsDir: cleanString(options.builtinWorkflowsDir),
  });
  const state: DashboardReadonlyState = {
    selectedTabKey: "home",
    locale: "en-US",
    actionLog: [],
    blockedActionSequence: 0,
    selectedWorkflowOptionsWorkflowId: "",
    homeWorkflowDocWorkflowId: "",
    selectedProductId: "",
    selectedProductAssetId: "",
    selectedProductSection: "products",
    selectedFeedbackProductId: "",
    feedbackSkillFilter: "",
    selectedFeedbackProductIds: new Set(),
    runtimeLogFilters: createDefaultRuntimeLogFilters(),
    runtimeLogSelectedIdSet: new Set(),
    selectedLogTaskByBackendId: new Map(),
    selectedLogEntryByBackendId: new Map(),
    selectedLiteratureMigrationRunId: "",
    literatureMigrationReceiptPage: 0,
    literatureMigrationCandidateQuery:
      createDefaultLiteratureMigrationCandidateQuery(),
    acpReplayDraftPhase: "",
    acpReplayDraftCadence: "recorded",
  };

  function log(
    source: string,
    action: string,
    payload?: Record<string, unknown>,
  ) {
    const reason = readonlyReasonForAction(action);
    state.blockedActionSequence += 1;
    const entry = {
      id: `mock-${state.blockedActionSequence}`,
      ts: nowIso(),
      source,
      action,
      payload,
      readonlyReason: reason,
      message: `Readonly harness blocked ${source}:${action} (${reason})`,
    };
    state.actionLog.unshift(entry);
    state.actionLog.splice(80);
    return entry;
  }

  async function buildHomeWorkflows(backends: BackendInstance[]) {
    const labels = dashboardLabels(state.locale);
    const entries = await Promise.all(
      [...workflows].sort(compareWorkflowDisplayOrder).map(async (workflow) => {
        const descriptor = await buildWorkflowSettingsUiDescriptor({
          workflow,
          candidateBackends: backends,
          resolveDynamicOptions: false,
        });
        return {
          workflowId: workflow.manifest.id,
          workflowLabel: localizeWorkflowLabel(workflow),
          providerId: descriptor.providerId,
          configurable: descriptor.hasConfigurableSettings,
          official: workflow.workflowSourceKind === "official",
          core: isCoreWorkflow(workflow),
          quickRunEnabled:
            canWorkflowRunWithoutSelection(workflow.manifest) &&
            !descriptor.blockedReason,
          quickRunDisabledReason: descriptor.blockedReason
            ? descriptor.blockedReason
            : !canWorkflowRunWithoutSelection(workflow.manifest)
              ? labels.homeWorkflowRunDisabledSelection
              : undefined,
        };
      }),
    );
    return entries;
  }

  async function buildWorkflowOptionsView(backends: BackendInstance[]) {
    const descriptors = await Promise.all(
      workflows.map(async (workflow) => ({
        workflow,
        descriptor: await buildWorkflowSettingsUiDescriptor({
          workflow,
          candidateBackends: backends,
          resolveDynamicOptions: false,
        }),
      })),
    );
    const configurable = descriptors.filter(
      (entry) => entry.descriptor.hasConfigurableSettings,
    );
    if (!configurable.length) {
      return {
        workflows: [],
        selectedWorkflowId: "",
        saveState: "idle" as const,
      };
    }
    const selectedWorkflowId = configurable.some(
      (entry) =>
        entry.workflow.manifest.id === state.selectedWorkflowOptionsWorkflowId,
    )
      ? state.selectedWorkflowOptionsWorkflowId
      : configurable[0].workflow.manifest.id;
    state.selectedWorkflowOptionsWorkflowId = selectedWorkflowId;
    const selected = configurable.find(
      (entry) => entry.workflow.manifest.id === selectedWorkflowId,
    );
    return {
      workflows: configurable.map((entry) => ({
        workflowId: entry.workflow.manifest.id,
        workflowLabel: localizeWorkflowLabel(entry.workflow),
        providerId: entry.descriptor.providerId,
      })),
      selectedWorkflowId,
      selectedDescriptor: selected
        ? await buildWorkflowSettingsUiDescriptor({
            workflow: selected.workflow,
            candidateBackends: backends,
            resolveDynamicOptions: false,
          })
        : undefined,
      saveState: "idle" as const,
    };
  }

  function allRows() {
    const genericRows = store
      .listTaskRows({ limit: 300 })
      .filter((row) => row.domain !== DEFAULT_BACKEND_TYPE)
      .map((row) => normalizeDashboardRow(row, backendById));
    const skillRunnerRows = projectSkillRunnerReadonlyRuns({
      runRows: store.listSkillRunnerRunRows({ limit: 300 }),
      sequenceRows: store.listSkillRunnerSequenceStateRows({ limit: 300 }),
      backendById,
      workflows,
    });
    return [...genericRows, ...skillRunnerRows].sort((left, right) =>
      cleanString(right.updatedAt).localeCompare(cleanString(left.updatedAt)),
    );
  }

  function productsView() {
    const allProducts = store
      .listTaskRows({
        domain: "workflow-products",
        scope: "products",
        limit: 200,
      })
      .map(normalizeProduct);
    const products = allProducts.filter(
      (entry) => entry.kind !== SKILL_RUN_FEEDBACK_KIND,
    );
    const feedbackAll = allProducts.filter(
      (entry) => entry.kind === SKILL_RUN_FEEDBACK_KIND,
    );
    const feedbackSkillOptions = Array.from(
      new Set(
        feedbackAll
          .map((entry) => cleanString(entry.metadata?.skillId))
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b));
    if (
      state.feedbackSkillFilter &&
      !feedbackSkillOptions.includes(state.feedbackSkillFilter)
    ) {
      state.feedbackSkillFilter = "";
    }
    const feedbackProducts = state.feedbackSkillFilter
      ? feedbackAll.filter(
          (entry) =>
            cleanString(entry.metadata?.skillId) === state.feedbackSkillFilter,
        )
      : feedbackAll;
    const selected =
      products.find((entry) => entry.productId === state.selectedProductId) ||
      products[0];
    state.selectedProductId = selected?.productId || "";
    const selectedAsset =
      selected?.assets.find(
        (entry: any) => entry.assetId === state.selectedProductAssetId,
      ) || selected?.assets[0];
    state.selectedProductAssetId = selectedAsset?.assetId || "";
    const selectedFeedback =
      feedbackProducts.find(
        (entry) => entry.productId === state.selectedFeedbackProductId,
      ) || feedbackProducts[0];
    state.selectedFeedbackProductId = selectedFeedback?.productId || "";
    for (const id of Array.from(state.selectedFeedbackProductIds)) {
      if (!feedbackProducts.some((entry) => entry.productId === id)) {
        state.selectedFeedbackProductIds.delete(id);
      }
    }
    const feedbackAsset =
      selectedFeedback?.assets.find(
        (entry: any) => entry.assetId === SKILL_RUN_FEEDBACK_ASSET_ID,
      ) || selectedFeedback?.assets[0];
    return {
      section: state.selectedProductSection,
      products,
      selectedProduct: selected,
      selectedAssetId: selectedAsset?.assetId,
      selectedPreview: selected
        ? previewForProductAsset(selected, selectedAsset?.assetId || "")
        : undefined,
      feedbackProducts,
      feedbackSkillOptions,
      feedbackSkillFilter: state.feedbackSkillFilter,
      selectedFeedbackProduct: selectedFeedback,
      selectedFeedbackProductIds: Array.from(state.selectedFeedbackProductIds),
      selectedFeedbackPreview:
        selectedFeedback && feedbackAsset
          ? previewForProductAsset(selectedFeedback, feedbackAsset.assetId)
          : undefined,
    };
  }

  function runtimeLogsView() {
    const logs = state.actionLog.map((entry) => ({
      id: entry.id,
      ts: entry.ts,
      level: "warn",
      stage: "harness-readonly",
      scope: entry.source,
      message: entry.message,
      workflowId: cleanString(entry.payload?.workflowId),
      requestId: cleanString(entry.payload?.requestId),
      jobId: cleanString(entry.payload?.jobId),
      detailPayload: {
        ...entry.payload,
        readonlyReason: entry.readonlyReason,
      },
    }));
    return {
      filters: state.runtimeLogFilters,
      diagnosticMode: true,
      totalEntries: logs.length,
      budget: {
        maxEntries: 80,
        maxBytes: 0,
        estimatedBytes: JSON.stringify(logs).length,
        droppedEntries: 0,
        droppedByReason: {
          entry_limit: 0,
          byte_budget: 0,
          expired: 0,
        },
        retentionMode: "harness-action-log",
        maxImportantEntries: 0,
        importantEntryCount: 0,
      },
      logs,
      selectedEntryIds: Array.from(state.runtimeLogSelectedIdSet),
      filterOptions: {
        backends: configuredBackends.map((backend) => ({
          value: backend.id,
          label: backendDisplayName(backend),
        })),
        workflows: workflows.map((workflow) => ({
          value: workflow.manifest.id,
          label: localizeWorkflowLabel(workflow),
        })),
      },
    };
  }

  async function snapshot() {
    const labels = dashboardLabels(state.locale);
    const debugModeEnabled = isDebugModeEnabled();
    const skillRunnerConnectionAuditEnabled =
      isSkillRunnerConnectionAuditAvailable();
    const acpTraceRecorderEnabled =
      isAcpRuntimeSemanticTraceRecorderAvailable();
    const acpReplayProfilerEnabled = isAcpRuntimeReplayProfilerAvailable();
    const rows = allRows();
    const runningRows = rows.filter((row) => !row.stateSemantics.terminal);
    const backends = configuredBackends;
    const homeWorkflows = await buildHomeWorkflows(backends);
    const tabs = [
      {
        key: "home",
        label: labels.home,
        group: "system" as const,
      },
      {
        key: "workflow-options",
        label: labels.tabWorkflowOptions,
        group: "system" as const,
      },
      {
        key: "products",
        label: labels.tabProducts,
        group: "system" as const,
      },
      {
        key: "runtime-logs",
        label: labels.runtimeLogsTabTitle,
        group: "system" as const,
      },
      {
        key: "migrations",
        label: labels.tabMigrations,
        group: "system" as const,
      },
      ...(debugModeEnabled && skillRunnerConnectionAuditEnabled
        ? [
            {
              key: "skillrunner-connection-audit",
              label: labels.skillRunnerConnectionAuditTabTitle,
              group: "system" as const,
            },
          ]
        : []),
      ...(debugModeEnabled &&
      (acpTraceRecorderEnabled || acpReplayProfilerEnabled)
        ? [
            {
              key: "acp-trace-replay",
              label: labels.acpTraceReplayTabTitle,
              group: "system" as const,
            },
          ]
        : []),
      ...backends.map((backend) => ({
        key: `backend:${backend.id}`,
        label: `${backendDisplayName(backend)} (${backend.type})`,
        group: "backend" as const,
        backendId: backend.id,
        backendType: backend.type,
        disabled: false,
      })),
    ];
    if (!tabs.some((tab) => tab.key === state.selectedTabKey)) {
      state.selectedTabKey = "home";
    }
    state.selectedTabKey = normalizeReadonlyDashboardTabKey({
      requestedTabKey: state.selectedTabKey,
      backends: configuredBackends,
      debugModeEnabled,
      skillRunnerConnectionAuditEnabled,
      acpTraceRecorderEnabled,
      acpReplayProfilerEnabled,
    });
    const selectedBackendTab = tabs.find(
      (tab) => tab.key === state.selectedTabKey && "backendId" in tab,
    ) as
      | { backendId?: string; backendType?: string; label?: string }
      | undefined;
    const backendRows = selectedBackendTab?.backendId
      ? rows.filter((row) => row.backendId === selectedBackendTab.backendId)
      : rows;
    const snapshotPayload: Record<string, unknown> = {
      generatedAt: nowIso(),
      title: "Task Dashboard",
      labels,
      selectedTabKey: state.selectedTabKey,
      tabs,
      summary: {
        total: rows.length,
        running: runningRows.length,
        succeeded: rows.filter(
          (row) => row.stateSemantics.normalized === "succeeded",
        ).length,
        failed: rows.filter((row) => row.stateSemantics.normalized === "failed")
          .length,
        canceled: rows.filter((row) =>
          ["canceled", "cancelled"].includes(row.stateSemantics.normalized),
        ).length,
      },
      runningRows,
      homeWorkflows,
      backendLoadError:
        store.tableExists("plugin_task_rows") ||
        store.tableExists("plugin_skillrunner_runs")
          ? cleanString(backendResult.fatalError)
          : "Readonly harness could not find Dashboard task tables in the plugin DB.",
    };
    if (state.selectedTabKey === "migrations") {
      snapshotPayload.literatureArtifactMigrationView =
        buildReadonlyLiteratureMigrationView({
          history: listLiteratureMigrationHistory(store),
          candidateQuery: state.literatureMigrationCandidateQuery,
          receiptPage: state.literatureMigrationReceiptPage,
          labels,
        });
    }
    if (state.selectedTabKey === "acp-trace-replay") {
      snapshotPayload.acpReplayProfilerView = buildEmptyAcpReplayProfilerView({
        phase: state.acpReplayDraftPhase,
        cadence: state.acpReplayDraftCadence,
      });
    }
    if (state.homeWorkflowDocWorkflowId && state.selectedTabKey === "home") {
      const workflow = workflows.find(
        (entry) => entry.manifest.id === state.homeWorkflowDocWorkflowId,
      );
      if (workflow) {
        const doc = await readWorkflowDoc(workflow);
        snapshotPayload.homeWorkflowDocView = {
          workflowId: workflow.manifest.id,
          workflowLabel: localizeWorkflowLabel(workflow),
          html: doc.html,
          markdown: doc.markdown,
          baseFileUri: doc.baseFileUri,
          missingReadme: doc.missingReadme,
        };
      }
    }
    if (state.selectedTabKey === "workflow-options") {
      snapshotPayload.workflowOptionsView =
        await buildWorkflowOptionsView(backends);
    }
    if (state.selectedTabKey === "products") {
      snapshotPayload.productStorageView = productsView();
    }
    if (state.selectedTabKey === "runtime-logs") {
      snapshotPayload.runtimeLogsView = runtimeLogsView();
    }
    if (selectedBackendTab) {
      const backendId = cleanString(selectedBackendTab.backendId);
      const selectedLogTaskId =
        state.selectedLogTaskByBackendId.get(backendId) ||
        backendRows[0]?.id ||
        "";
      const selectedTask = backendRows.find(
        (row) => row.id === selectedLogTaskId,
      );
      const logRows = selectedTask
        ? state.actionLog
            .filter(
              (entry) =>
                cleanString(entry.payload?.backendId) === backendId &&
                cleanString(entry.payload?.taskId) === selectedTask.id,
            )
            .map((entry) => ({
              id: entry.id,
              ts: entry.ts,
              level: "warn",
              stage: "harness-readonly",
              scope: entry.source,
              message: entry.message,
              requestId: cleanString(entry.payload?.requestId),
              jobId: cleanString(entry.payload?.jobId),
              detailPayload: {
                ...entry.payload,
                readonlyReason: entry.readonlyReason,
              },
            }))
        : [];
      const selectedLogEntryId = logRows.some(
        (entry) =>
          entry.id === state.selectedLogEntryByBackendId.get(backendId),
      )
        ? state.selectedLogEntryByBackendId.get(backendId) || ""
        : logRows[0]?.id || "";
      if (selectedLogEntryId) {
        state.selectedLogEntryByBackendId.set(backendId, selectedLogEntryId);
      } else {
        state.selectedLogEntryByBackendId.delete(backendId);
      }
      snapshotPayload.backendView = {
        backendId,
        backendType: cleanString(selectedBackendTab.backendType) || "readonly",
        backendBaseUrl:
          cleanString(
            backendById.get(cleanString(selectedBackendTab.backendId))?.baseUrl,
          ) || "",
        title:
          cleanString(selectedBackendTab.label) || "Readonly plugin database",
        rows: backendRows,
        emptyRowsText: labels.backendNoTasks,
        selectedLogTaskId: selectedTask?.id || "",
        selectedLogTaskRequestId: selectedTask?.requestId,
        selectedLogTaskJobId: selectedTask?.jobId,
        selectedLogEntryId,
        selectedLogEntryPayload: logRows.find(
          (entry) => entry.id === selectedLogEntryId,
        )?.detailPayload,
        logRows,
      };
    }
    snapshotPayload.surfaceSignatures =
      dashboardSurfaceSignatures(snapshotPayload);
    return snapshotPayload;
  }

  async function handleAction(
    action: string,
    payload?: Record<string, unknown>,
    locale?: string,
  ) {
    if (locale) state.locale = resolveHarnessSynthesisLocale(locale);
    const data = payload || {};
    if (
      action.startsWith("literature-migration-") &&
      !isDashboardLocalAction(action)
    ) {
      log("dashboard", action, data);
      return snapshot();
    }
    if (
      (action.startsWith("acp-trace-recorder-") ||
        action.startsWith("acp-replay-profiler-") ||
        action.startsWith("acp-replay-trace-")) &&
      !isDashboardLocalAction(action)
    ) {
      log("dashboard", action, data);
      return snapshot();
    }
    if (action === "select-tab") {
      state.selectedTabKey = normalizeReadonlyDashboardTabKey({
        requestedTabKey:
          cleanString(data.tabKey || data.key) ||
          state.selectedTabKey ||
          "home",
        backends: configuredBackends,
        debugModeEnabled: isDebugModeEnabled(),
        skillRunnerConnectionAuditEnabled:
          isSkillRunnerConnectionAuditAvailable(),
        acpTraceRecorderEnabled: isAcpRuntimeSemanticTraceRecorderAvailable(),
        acpReplayProfilerEnabled: isAcpRuntimeReplayProfilerAvailable(),
      });
      if (state.selectedTabKey !== "home") {
        state.homeWorkflowDocWorkflowId = "";
      }
      if (cleanString(data.workflowId)) {
        state.selectedWorkflowOptionsWorkflowId = cleanString(data.workflowId);
      }
    } else if (action === "open-home-workflow-doc") {
      state.selectedTabKey = "home";
      state.homeWorkflowDocWorkflowId = cleanString(data.workflowId);
    } else if (action === "close-home-workflow-doc") {
      state.homeWorkflowDocWorkflowId = "";
    } else if (action === "open-home-workflow-settings") {
      state.selectedTabKey = "workflow-options";
      state.selectedWorkflowOptionsWorkflowId = cleanString(data.workflowId);
    } else if (action === "select-workflow-settings-workflow") {
      state.selectedTabKey = "workflow-options";
      state.selectedWorkflowOptionsWorkflowId = cleanString(data.workflowId);
    } else if (action === "select-product") {
      state.selectedTabKey = "products";
      state.selectedProductSection = "products";
      state.selectedProductId = cleanString(data.productId);
      state.selectedProductAssetId = "";
    } else if (action === "select-product-asset") {
      state.selectedProductSection = "products";
      state.selectedProductAssetId = cleanString(data.assetId);
    } else if (action === "select-product-section") {
      state.selectedTabKey = "products";
      state.selectedProductSection =
        cleanString(data.section) === "feedback" ? "feedback" : "products";
    } else if (action === "select-feedback-skill-filter") {
      state.selectedTabKey = "products";
      state.selectedProductSection = "feedback";
      state.feedbackSkillFilter = cleanString(data.skillId);
      state.selectedFeedbackProductId = "";
      state.selectedFeedbackProductIds.clear();
    } else if (action === "select-feedback-product") {
      state.selectedTabKey = "products";
      state.selectedProductSection = "feedback";
      state.selectedFeedbackProductId = cleanString(data.productId);
    } else if (action === "toggle-feedback-product-selected") {
      const productId = cleanString(data.productId);
      if (productId) {
        if (data.selected === true) {
          state.selectedFeedbackProductIds.add(productId);
        } else {
          state.selectedFeedbackProductIds.delete(productId);
        }
      }
    } else if (action === "toggle-all-feedback-products-selected") {
      const feedbackProducts = productsView().feedbackProducts as Array<{
        productId: string;
      }>;
      for (const product of feedbackProducts) {
        if (data.selected === true) {
          state.selectedFeedbackProductIds.add(product.productId);
        } else {
          state.selectedFeedbackProductIds.delete(product.productId);
        }
      }
      state.selectedTabKey = "products";
      state.selectedProductSection = "feedback";
    } else if (action === "export-selected-feedback") {
      log("dashboard", action, {
        productIds: Array.from(state.selectedFeedbackProductIds),
      });
    } else if (action === "delete-selected-feedback") {
      log("dashboard", action, {
        productIds: Array.from(state.selectedFeedbackProductIds),
      });
    } else if (action === "delete-all-feedback") {
      log("dashboard", action, {
        skillId: state.feedbackSkillFilter,
      });
    } else if (action === "runtime-logs-set-filters") {
      state.runtimeLogFilters =
        data.filters && typeof data.filters === "object"
          ? {
              ...state.runtimeLogFilters,
              ...(data.filters as Record<string, unknown>),
            }
          : {};
    } else if (action === "select-log-entry") {
      const id = cleanString(data.logEntryId);
      if (id) state.runtimeLogSelectedIdSet.add(id);
    } else if (action === "runtime-logs-select-entries") {
      state.runtimeLogSelectedIdSet = new Set(
        Array.isArray(data.entryIds)
          ? data.entryIds.filter(
              (id): id is string => typeof id === "string" && id.length > 0,
            )
          : [],
      );
    } else if (action === "view-logs" || action === "select-log-task") {
      const backendId = cleanString(data.backendId);
      const taskId = cleanString(data.taskId);
      if (
        backendId &&
        taskId &&
        configuredBackends.some((backend) => backend.id === backendId) &&
        allRows().some(
          (row) => row.backendId === backendId && row.id === taskId,
        )
      ) {
        state.selectedTabKey = `backend:${backendId}`;
        state.selectedLogTaskByBackendId.set(backendId, taskId);
        state.selectedLogEntryByBackendId.delete(backendId);
      }
    } else if (action === "literature-migration-select-run") {
      state.selectedLiteratureMigrationRunId = cleanString(data.runId);
      state.literatureMigrationReceiptPage = 0;
      state.literatureMigrationCandidateQuery =
        createDefaultLiteratureMigrationCandidateQuery();
      state.literatureMigrationIssueItemsQuery = undefined;
    } else if (
      action === "literature-migration-set-selection" ||
      action === "literature-migration-set-filter-selection"
    ) {
      // Selection is a UI draft; the readonly harness has no candidate source.
    } else if (action === "literature-migration-set-candidate-query") {
      state.literatureMigrationCandidateQuery = {
        search: cleanString(data.search).slice(0, 200),
        classification:
          data.classification === "ready" ||
          data.classification === "review_required" ||
          data.classification === "blocked"
            ? data.classification
            : "",
        reasonCode: cleanString(data.reasonCode).slice(0, 80),
        disposition:
          data.disposition === "pending" ||
          data.disposition === "include" ||
          data.disposition === "skip"
            ? data.disposition
            : "",
      };
      state.literatureMigrationReceiptPage = 0;
    } else if (action === "literature-migration-list-receipts") {
      if (cleanString(data.runId) === state.selectedLiteratureMigrationRunId) {
        state.literatureMigrationReceiptPage = Math.max(
          0,
          Math.floor(Number(data.page) || 0),
        );
      }
    } else if (action === "literature-migration-list-issue-items") {
      const page = Number(data.page);
      state.literatureMigrationIssueItemsQuery = {
        scanOperationId: cleanString(data.scanOperationId),
        candidateId: cleanString(data.candidateId),
        issueId: cleanString(data.issueId),
        page: Number.isFinite(page) ? Math.max(0, Math.floor(page)) : 0,
      };
    } else if (action === "acp-replay-profiler-set-draft") {
      state.acpReplayDraftPhase = cleanString(data.phase).slice(0, 100);
      state.acpReplayDraftCadence =
        data.cadence === "recorded" ||
        data.cadence === "logical" ||
        data.cadence === "burst"
          ? data.cadence
          : "recorded";
    } else if (action !== "ready") {
      log("dashboard", action, data);
    }
    return snapshot();
  }

  return {
    snapshot,
    handleAction,
    log,
    getLastBlockedAction() {
      return state.actionLog[0];
    },
    diagnostics() {
      return store.diagnostics();
    },
    close() {
      store.close();
    },
  };
}
