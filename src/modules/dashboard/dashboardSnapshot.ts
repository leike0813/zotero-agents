import type { BackendInstance } from "../../backends/types";
import { resolveBackendDisplayName } from "../../backends/displayName";
import { ACP_SKILL_RUN_REQUEST_KIND } from "../../config/defaults";
import { workflowSubmissionQueue } from "../../jobQueue/workflowSubmissionQueue";
import type {
  DashboardLiteratureArtifactMigrationView,
  DashboardLiteratureArtifactMigrationCandidateQuery,
  DashboardLiteratureMigrationIssueItemsQuery,
  DashboardLiteratureMigrationIssueItemsPage,
  DashboardLogRow,
  DashboardRow,
  DashboardRuntimeLogFilters,
  DashboardSnapshot,
  DashboardWorkflowProductPreview,
} from "../../shared/dashboardWireContract";
import { getString } from "../../utils/locale";
import { resolveSkillRunnerBackendUnavailableToastText } from "../../utils/localizationGovernance";
import { joinPath } from "../../utils/path";
import { canWorkflowRunWithoutSelection } from "../../workflows/triggerPolicy";
import {
  compareWorkflowDisplayOrder,
  isCoreWorkflow,
  localizeWorkflowDisplayText,
  localizeWorkflowLabel,
} from "../../workflows/localization";
import { mapAcpSkillRunSummaryToWorkflowTask } from "../acp/skillRun/acpSkillRunTaskProjection";
import { listAcpSkillRunSummaries } from "../acp/skillRun/acpSkillRunStore";
import {
  isAcpRuntimeReplayProfilerAvailable,
  isAcpRuntimeSemanticTraceRecorderAvailable,
  isDebugModeEnabled,
  isSkillRunnerConnectionAuditAvailable,
  isSynthesisSidecarDiagnosticsAvailable,
} from "../debugMode";
import {
  configureLiteratureArtifactMigrationHost,
  createLiteratureArtifactMigrationHostFromZoteroBroker,
  getLiteratureArtifactMigrationService,
  LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
  LITERATURE_ARTIFACT_MIGRATION_ID,
  type LiteratureArtifactMigrationPrimaryDiagnostic,
} from "../literatureArtifactMigration";
import { readRuntimeTextFileStrict } from "../runtimePersistence";
import {
  listRuntimeLogs,
  runtimeLogSessionStartedAt,
  type RuntimeLogListFilters,
} from "../runtimeLogManager";
import { isSkillRunnerBackendAvailable } from "../skillRunner/connection/skillRunnerBackendHealthRegistry";
import {
  isTerminal,
  isWaiting,
  normalizeStatus,
} from "../skillRunner/run/skillRunnerProviderStateMachine";
import { buildSkillRunnerManagementUiUrl } from "../skillRunner/surface/skillRunnerManagementDialog";
import {
  summarizeTaskDashboardHistory,
  type TaskDashboardHistoryRecord,
  type TaskDashboardHistorySummary,
} from "../taskDashboardHistory";
import {
  mergeDashboardTaskRows,
  normalizeDashboardTabKey,
  projectDashboardQueuedRows,
} from "../taskDashboardSnapshot";
import type { WorkflowTaskRecord } from "../taskRuntime";
import { getLoadedWorkflowSourceById } from "../workflow/catalog/workflowRuntime";
import {
  getWorkflowProductMigrationStatus,
  listSkillRunFeedbackProducts,
  listWorkflowProducts,
  readProductAssetPreview,
  SKILL_RUN_FEEDBACK_ASSET_ID,
  WORKFLOW_PRODUCT_KIND_SKILL_RUN_FEEDBACK,
} from "../workflow/catalog/workflowProductStore";
import { getVisibleLoadedWorkflowEntries } from "../workflow/catalog/workflowVisibility";
import { buildWorkflowSettingsUiDescriptor } from "../workflow/settings/workflowSettings";
import type { WorkflowExecutionOptions } from "../workflow/settings/workflowSettingsDomain";
import { resolveZoteroHostCapabilityBroker } from "../zoteroHostCapabilityBroker";

const SYNTHESIS_SIDECAR_DIAGNOSTICS_AVAILABLE =
  typeof __debug_mode__ === "undefined"
    ? isSynthesisSidecarDiagnosticsAvailable()
    : __debug_mode__ && __synthesis_sidecar_diagnostics_enabled__;

export type DashboardState = {
  piQuery?: DashboardSelection["piQuery"];
  piView?: DashboardSnapshot["piOperationsView"];
  piNotice?: string;
  backends: BackendInstance[];
  backendLoadError?: string;
  selectedTabKey: string;
  selectedLiteratureMigrationRunId: string;
  literatureMigrationReceiptPage?: number;
  literatureMigrationCandidateQuery: DashboardLiteratureArtifactMigrationCandidateQuery;
  literatureMigrationIssueItemsQuery?: DashboardLiteratureMigrationIssueItemsQuery;
  selectedBackendSubviewById: Map<string, "runs" | "management">;
  selectedLogTaskByBackendId: Map<string, string>;
  selectedLogEntryByBackendId: Map<string, string>;
  selectedWorkflowOptionsWorkflowId: string;
  workflowSettingsDraftById: Map<string, WorkflowExecutionOptions>;
  workflowSettingsSaveStateById: Map<
    string,
    "idle" | "saving" | "saved" | "error"
  >;
  workflowSettingsSaveErrorById: Map<string, string>;
  workflowSettingsSaveTimerById: Map<string, number>;
  workflowCatalogPreparation?: import("./dashboardActions").DashboardActionState["workflowCatalogPreparation"];
  workflowCatalogWorkflowId?: string;
  runtimeLogFilters: DashboardRuntimeLogFilters;
  runtimeLogSelectedIdSet: Set<string>;
  homeWorkflowDocWorkflowId: string;
  selectedProductId: string;
  selectedProductAssetId: string;
  selectedProductSection: "products" | "feedback";
  selectedFeedbackProductId: string;
  feedbackSkillFilter: string;
  selectedFeedbackProductIds: Set<string>;
  productExportInProgress: boolean;
  homeWorkflowDocCacheByWorkflowId: Map<
    string,
    {
      html: string;
      markdown: string;
      baseFileUri: string;
      missingReadme: boolean;
    }
  >;
};

export const DEFAULT_RUNTIME_LOG_LEVELS = ["info", "warn", "error"];

export function createDefaultRuntimeLogFilters(): DashboardState["runtimeLogFilters"] {
  return { levels: [...DEFAULT_RUNTIME_LOG_LEVELS], timeRange: "current" };
}

export function resolveDashboardRuntimeLogQuery(
  filters: DashboardRuntimeLogFilters,
): RuntimeLogListFilters {
  const { timeRange, ...query } = filters;
  return {
    ...(query as RuntimeLogListFilters),
    ...(timeRange !== "history" &&
    !query.requestId &&
    !query.jobId &&
    !query.runId
      ? { fromTs: runtimeLogSessionStartedAt }
      : {}),
  };
}

function normalizeRuntimeLogFilters(
  filters: DashboardState["runtimeLogFilters"],
): DashboardState["runtimeLogFilters"] {
  const normalized = {
    ...createDefaultRuntimeLogFilters(),
    ...filters,
  };
  normalized.levels = Array.isArray(filters.levels)
    ? [...filters.levels]
    : [...DEFAULT_RUNTIME_LOG_LEVELS];
  return normalized;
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

function dashboardSelectedSurfaceKey(snapshot: DashboardSnapshot) {
  const tabKey = String(snapshot.selectedTabKey || "home").trim() || "home";
  return tabKey.startsWith("backend:") ? "backend" : tabKey;
}

function dashboardChromeSignatureInput(snapshot: DashboardSnapshot) {
  return {
    selectedTabKey: snapshot.selectedTabKey,
    title: snapshot.title,
    labels: snapshot.labels,
    tabs: snapshot.tabs,
    backendLoadError: snapshot.backendLoadError,
  };
}

function dashboardSelectedSurfaceSignatureInput(snapshot: DashboardSnapshot) {
  const surfaceKey = dashboardSelectedSurfaceKey(snapshot);
  if (surfaceKey === "products") {
    return {
      surfaceKey,
      productStorageView: snapshot.productStorageView,
    };
  }
  if (surfaceKey === "workflow-options") {
    return {
      surfaceKey,
      workflowOptionsView: snapshot.workflowOptionsView,
    };
  }
  if (surfaceKey === "pi-operations") {
    return { surfaceKey, piOperationsView: snapshot.piOperationsView };
  }
  if (surfaceKey === "runtime-logs") {
    return {
      surfaceKey,
      runtimeLogsView: snapshot.runtimeLogsView,
    };
  }
  if (surfaceKey === "migrations") {
    return {
      surfaceKey,
      literatureArtifactMigrationView: snapshot.literatureArtifactMigrationView,
    };
  }
  if (surfaceKey === "synthesis-sidecar") {
    return {
      surfaceKey,
      synthesisSidecarView: snapshot.synthesisSidecarView,
    };
  }
  if (surfaceKey === "skillrunner-connection-audit") {
    return {
      surfaceKey,
      governor: snapshot.skillRunnerConnectionAuditView?.governor,
    };
  }
  if (surfaceKey === "acp-trace-replay") {
    return {
      surfaceKey,
      acpTraceRecorderView: snapshot.acpTraceRecorderView,
      acpReplayProfilerView: snapshot.acpReplayProfilerView,
    };
  }
  if (surfaceKey === "backend") {
    return {
      surfaceKey,
      backendView: snapshot.backendView,
    };
  }
  return {
    surfaceKey,
    summary: snapshot.summary,
    runningRows: snapshot.runningRows,
    homeWorkflows: snapshot.homeWorkflows,
    homeWorkflowDocView: snapshot.homeWorkflowDocView,
  };
}

function finalizeDashboardSnapshot(snapshot: DashboardSnapshot) {
  const selectedSurfaceKey = dashboardSelectedSurfaceKey(snapshot);
  snapshot.surfaceSignatures = {
    chrome: dashboardSignature(dashboardChromeSignatureInput(snapshot)),
    selectedSurface: dashboardSignature(
      dashboardSelectedSurfaceSignatureInput(snapshot),
    ),
    selectedSurfaceKey,
  };
  return snapshot;
}

export type MountedTaskDashboardRuntime = {
  refresh: () => void;
  selectTab: (args: DashboardSelection) => void;
  cleanup: () => void;
};

export type DashboardSelection = {
  piQuery?: import("../../shared/dashboardWireContract").PiOperationsQuery;
  literatureMigrationRunId?: string;
  tabKey?: string;
  workflowId?: string;
  backendSubview?: "runs" | "management";
};

export function localize(
  key: string,
  fallback: string,
  options?: { args?: Record<string, unknown> },
) {
  try {
    const resolved = String(
      options ? getString(key as any, options) : getString(key as any),
    ).trim();
    return resolved || fallback;
  } catch {
    return fallback;
  }
}

type DynamicImport = (specifier: string) => Promise<any>;
const dynamicImport: DynamicImport = new Function(
  "specifier",
  "return import(specifier)",
) as DynamicImport;

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeRenderedMarkdownHtml(html: string) {
  const runtime = globalThis as {
    DOMParser?: typeof DOMParser;
    XMLSerializer?: typeof XMLSerializer;
    document?: Document;
  };
  const ParserCtor = runtime.DOMParser;
  if (typeof ParserCtor !== "function") {
    return escapeHtml(html);
  }
  const allowedTags = new Set([
    "A",
    "B",
    "BLOCKQUOTE",
    "BR",
    "CODE",
    "DEL",
    "DIV",
    "EM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HR",
    "I",
    "LI",
    "OL",
    "P",
    "PRE",
    "S",
    "SPAN",
    "STRONG",
    "TABLE",
    "TBODY",
    "TD",
    "TH",
    "THEAD",
    "TR",
    "UL",
  ]);
  const allowedAttrs = new Set(["class", "title", "href", "target", "rel"]);
  const parser = new ParserCtor();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body?.firstElementChild;
  if (!root) {
    return "";
  }
  const sanitizeNode = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (!allowedTags.has(child.tagName)) {
        child.replaceWith(doc.createTextNode(child.textContent || ""));
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const value = String(attr.value || "").trim();
        if (!allowedAttrs.has(name) || name.startsWith("on")) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (
          (name === "href" || name === "src") &&
          /^javascript:/i.test(value)
        ) {
          child.removeAttribute(attr.name);
        }
      }
      if (child.tagName === "A") {
        const href = child.getAttribute("href") || "";
        if (href) {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
      }
      sanitizeNode(child);
    }
  };
  sanitizeNode(root);
  return String(root.innerHTML || "");
}

function renderInlineMarkdownFallback(value: string) {
  let text = escapeHtml(value);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  return text;
}

function renderMarkdownFallback(markdown: string) {
  const lines = String(markdown || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let inUnorderedList = false;
  let inOrderedList = false;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) {
      return;
    }
    const joined = paragraphLines.join(" ").trim();
    paragraphLines = [];
    if (!joined) {
      return;
    }
    html.push(`<p>${renderInlineMarkdownFallback(joined)}</p>`);
  };

  const closeLists = () => {
    if (inUnorderedList) {
      html.push("</ul>");
      inUnorderedList = false;
    }
    if (inOrderedList) {
      html.push("</ol>");
      inOrderedList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine || "";
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      flushParagraph();
      closeLists();
      if (inCodeBlock) {
        html.push(
          `<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`,
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }
    if (!trimmed) {
      flushParagraph();
      closeLists();
      continue;
    }
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      closeLists();
      const level = headingMatch[1].length;
      const content = renderInlineMarkdownFallback(headingMatch[2]);
      html.push(`<h${level}>${content}</h${level}>`);
      continue;
    }
    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (inOrderedList) {
        html.push("</ol>");
        inOrderedList = false;
      }
      if (!inUnorderedList) {
        html.push("<ul>");
        inUnorderedList = true;
      }
      html.push(`<li>${renderInlineMarkdownFallback(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (inUnorderedList) {
        html.push("</ul>");
        inUnorderedList = false;
      }
      if (!inOrderedList) {
        html.push("<ol>");
        inOrderedList = true;
      }
      html.push(`<li>${renderInlineMarkdownFallback(olMatch[1])}</li>`);
      continue;
    }
    paragraphLines.push(trimmed);
  }

  if (inCodeBlock) {
    html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushParagraph();
  closeLists();
  return html.join("\n");
}

async function renderMarkdownToSafeHtml(markdown: string) {
  const moduleName = "marked";
  try {
    const loaded = (await import(moduleName)) as {
      parse?: (source: string, options?: Record<string, unknown>) => string;
      marked?: {
        parse?: (source: string, options?: Record<string, unknown>) => string;
      };
    };
    const parse =
      typeof loaded.parse === "function"
        ? loaded.parse
        : typeof loaded.marked?.parse === "function"
          ? loaded.marked.parse
          : undefined;
    if (parse) {
      const rendered = String(
        parse(markdown, {
          gfm: true,
          breaks: true,
          headerIds: false,
          mangle: false,
        }),
      );
      return sanitizeRenderedMarkdownHtml(rendered);
    }
  } catch {
    // fallback renderer below
  }
  return renderMarkdownFallback(markdown);
}

async function readUtf8TextFile(filePath: string) {
  return readRuntimeTextFileStrict(filePath);
}

export function toBackendTabKey(backendId: string) {
  return `backend:${backendId}`;
}

export function fromBackendTabKey(tabKey: string) {
  if (!tabKey.startsWith("backend:")) {
    return "";
  }
  return tabKey.slice("backend:".length).trim();
}

export function maybeBuildSkillRunnerManagementUiUrl(baseUrl: string) {
  try {
    return buildSkillRunnerManagementUiUrl(baseUrl);
  } catch {
    return "";
  }
}

export function isSkillRunnerBackend(backend: BackendInstance) {
  return String(backend.type || "").trim() === "skillrunner";
}

export function isAcpBackend(backend: BackendInstance) {
  return String(backend.type || "").trim() === "acp";
}

function resolveDashboardBackendHealth(
  backend: BackendInstance,
  disabled: boolean,
): "online" | "degraded" | "offline" {
  if (disabled || backend.enabled === false) {
    return "offline";
  }
  if (isSkillRunnerBackend(backend)) {
    return isSkillRunnerBackendAvailable(backend.id) ? "online" : "offline";
  }
  if (isAcpBackend(backend)) {
    const status = String(backend.acp?.connectionTest?.status || "").trim();
    if (status === "failed") {
      return "degraded";
    }
    return "online";
  }
  return "online";
}

function resolveDashboardBackendEndpoint(backend: BackendInstance): string {
  if (isAcpBackend(backend)) {
    const command = String(backend.command || "").trim();
    const args = Array.isArray(backend.args)
      ? backend.args
          .map((arg) => String(arg || "").trim())
          .filter(Boolean)
          .join(" ")
      : "";
    if (command) {
      return args ? `${command} ${args}` : command;
    }
  }
  return String(backend.baseUrl || "").trim();
}

export function isAcpSkillRunnerTask(row: {
  backendType?: string;
  requestKind?: string;
}) {
  return (
    String(row.backendType || "").trim() === "acp" &&
    String(row.requestKind || "").trim() === ACP_SKILL_RUN_REQUEST_KIND
  );
}

export function filterWorkflowSubmitVisibleBackends(
  backends: BackendInstance[],
) {
  return backends.filter((backend) => {
    if (String(backend.type || "").trim() !== "skillrunner") {
      return true;
    }
    return (
      backend.enabled !== false && isSkillRunnerBackendAvailable(backend.id)
    );
  });
}

export function isBackendReconcileFlagged(args: {
  backendId?: string;
  backendType?: string;
}) {
  const backendId = String(args.backendId || "").trim();
  const backendType = String(args.backendType || "")
    .trim()
    .toLowerCase();
  if (!backendId || backendType !== "skillrunner") {
    return false;
  }
  return !isSkillRunnerBackendAvailable(backendId);
}

export function resolveBackendUnavailableMessageForDialog(args: {
  backendId?: string;
  backendDisplayName?: string;
}) {
  const displayName =
    String(args.backendDisplayName || "").trim() ||
    resolveBackendDisplayName(String(args.backendId || "").trim(), undefined) ||
    "-";
  return resolveSkillRunnerBackendUnavailableToastText(displayName);
}

function resolveStatusLabel(state: string) {
  const normalized = normalizeStatus(state, "running");
  if (normalized === "queued") {
    return localize("task-dashboard-status-queued", "Queued");
  }
  if (normalized === "running") {
    return localize("task-dashboard-status-running", "Running");
  }
  if (normalized === "waiting_user") {
    return localize("task-dashboard-status-waiting-user", "Waiting User");
  }
  if (normalized === "waiting_auth") {
    return localize("task-dashboard-status-waiting-auth", "Waiting Auth");
  }
  if (normalized === "succeeded") {
    return localize("task-dashboard-status-succeeded", "Succeeded");
  }
  if (normalized === "failed") {
    return localize("task-dashboard-status-failed", "Failed");
  }
  if (normalized === "canceled") {
    return localize("task-dashboard-status-canceled", "Canceled");
  }
  return normalized || localize("task-dashboard-status-unknown", "Unknown");
}

export function isTerminalWorkflowTaskState(state: string) {
  return isTerminal(state);
}

export function mapTaskRow(task: WorkflowTaskRecord): DashboardRow {
  return mapTaskRowWithMeta(task);
}

function mergeAcpBackendTaskRows(args: {
  backendId: string;
  backendMetaById: Map<
    string,
    {
      type?: string;
      displayName?: string;
    }
  >;
}) {
  const backendId = String(args.backendId || "").trim();
  return listAcpSkillRunSummaries({ backendId })
    .filter((run) => !run.removedAt && !run.archivedAt)
    .map((run) => mapAcpSkillRunSummaryToWorkflowTask(run))
    .map((entry) =>
      mapTaskRowWithMeta(entry, {
        backendMetaById: args.backendMetaById,
      }),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function mapTaskRowWithMeta(
  task: WorkflowTaskRecord,
  options?: {
    backendMetaById?: Map<
      string,
      {
        type?: string;
        displayName?: string;
      }
    >;
  },
): DashboardRow {
  const normalizedState = normalizeStatus(task.state, "running");
  const backendId = String(task.backendId || "").trim();
  const backendMeta = backendId
    ? options?.backendMetaById?.get(backendId)
    : undefined;
  const backendType =
    String(task.backendType || "").trim() ||
    String(backendMeta?.type || "").trim();
  const backendDisplayName = backendId
    ? resolveBackendDisplayName(
        backendId,
        String(backendMeta?.displayName || "").trim() || undefined,
      )
    : "";
  const backendLabel = backendDisplayName
    ? backendType
      ? `${backendDisplayName} (${backendType})`
      : backendDisplayName
    : backendType || "-";
  return {
    id: task.id,
    workflowId: task.workflowId,
    workflowLabel: task.workflowLabel,
    backendId,
    backendType,
    backendLabel,
    taskName: task.taskName,
    state: normalizedState,
    stateSemantics: {
      normalized: normalizedState,
      terminal: isTerminal(normalizedState),
      waiting: isWaiting(normalizedState),
    },
    stateLabel: resolveStatusLabel(normalizedState),
    runKey: task.runKey,
    requestId: task.requestId,
    requestKind: task.requestKind,
    skillId: task.skillId,
    sequenceStepId: task.sequenceStepId,
    sequenceStepIndex: task.sequenceStepIndex,
    workflowRunId: task.workflowRunId,
    engine: task.engine,
    jobId: task.jobId,
    runId: task.runId,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

function toLogFilter(row: DashboardRow) {
  if (row.requestId) {
    return {
      requestId: row.requestId,
    };
  }
  if (row.jobId) {
    return {
      jobId: row.jobId,
    };
  }
  return {
    workflowId: row.workflowId,
  };
}

function mapLogRow(
  entry: ReturnType<typeof listRuntimeLogs>[number],
): DashboardLogRow {
  return {
    id: entry.id,
    ts: entry.ts,
    level: entry.level,
    scope: entry.scope,
    stage: entry.stage,
    message: entry.message,
    workflowId: entry.workflowId,
    requestId: entry.requestId,
    jobId: entry.jobId,
    detailPayload: {
      ...entry,
    },
  };
}

async function buildWorkflowOptionsView(args: {
  state: DashboardState;
  backends: BackendInstance[];
}) {
  const loaded = getVisibleLoadedWorkflowEntries();
  const candidateBackends = filterWorkflowSubmitVisibleBackends(args.backends);
  if (loaded.length === 0) {
    return {
      workflows: [],
      selectedWorkflowId: "",
      saveState: "idle" as const,
    };
  }
  const baseDescriptors = await Promise.all(
    loaded.map(async (workflow) => ({
      workflow,
      descriptor: await buildWorkflowSettingsUiDescriptor({
        workflow,
        candidateBackends,
        resolveDynamicOptions: false,
      }),
    })),
  );
  const configurable = baseDescriptors.filter(
    (entry) => entry.descriptor.hasConfigurableSettings,
  );
  if (configurable.length === 0) {
    return {
      workflows: [],
      selectedWorkflowId: "",
      saveState: "idle" as const,
    };
  }
  const selectedWorkflowId = configurable.some(
    (entry) =>
      entry.workflow.manifest.id ===
      args.state.selectedWorkflowOptionsWorkflowId,
  )
    ? args.state.selectedWorkflowOptionsWorkflowId
    : configurable[0].workflow.manifest.id;
  args.state.selectedWorkflowOptionsWorkflowId = selectedWorkflowId;
  const selectedWorkflow = configurable.find(
    (entry) => entry.workflow.manifest.id === selectedWorkflowId,
  )?.workflow;
  const selectedDescriptor = selectedWorkflow
    ? await buildWorkflowSettingsUiDescriptor({
        workflow: selectedWorkflow,
        candidateBackends,
        draft: args.state.workflowSettingsDraftById.get(selectedWorkflowId),
        runtimeCatalogPreparation:
          args.state.workflowCatalogWorkflowId === selectedWorkflowId
            ? args.state.workflowCatalogPreparation?.snapshot()
            : undefined,
      })
    : undefined;
  const saveState =
    args.state.workflowSettingsSaveStateById.get(selectedWorkflowId) || "idle";
  const saveError =
    args.state.workflowSettingsSaveErrorById.get(selectedWorkflowId);
  if (selectedDescriptor && saveError)
    selectedDescriptor.runtimeCatalogError = saveError;
  return {
    workflows: configurable.map((entry) => ({
      workflowId: entry.workflow.manifest.id,
      workflowLabel: localizeWorkflowLabel(entry.workflow),
      providerId: entry.descriptor.providerId,
    })),
    selectedWorkflowId,
    selectedDescriptor,
    saveState,
    saveError: saveError || undefined,
  };
}

export async function buildHomeWorkflowSummaries(args: {
  backends: BackendInstance[];
}) {
  const loaded = getVisibleLoadedWorkflowEntries();
  const candidateBackends = filterWorkflowSubmitVisibleBackends(args.backends);
  const entries = await Promise.all(
    [...loaded].sort(compareWorkflowDisplayOrder).map(async (workflow) => {
      const descriptor = await buildWorkflowSettingsUiDescriptor({
        workflow,
        candidateBackends,
        resolveDynamicOptions: false,
      });
      const localizedDescription = localizeWorkflowDisplayText({
        workflow,
        key: "description",
        rawFallback: workflow.manifest.description || "",
        keyFallback: "",
      });
      return {
        workflowId: workflow.manifest.id,
        workflowLabel: localizeWorkflowLabel(workflow),
        ...(localizedDescription ? { description: localizedDescription } : {}),
        providerId: descriptor.providerId,
        configurable: descriptor.hasConfigurableSettings,
        official:
          getLoadedWorkflowSourceById(workflow.manifest.id) === "official",
        core: isCoreWorkflow(workflow),
        quickRunEnabled:
          canWorkflowRunWithoutSelection(workflow.manifest) &&
          !descriptor.blockedReason,
        quickRunDisabledReason: descriptor.blockedReason
          ? descriptor.blockedReason
          : !canWorkflowRunWithoutSelection(workflow.manifest)
            ? localize(
                "task-dashboard-home-workflow-run-disabled-selection",
                "Requires a Zotero selection",
              )
            : undefined,
      };
    }),
  );
  return entries;
}

export async function resolveHomeWorkflowQuickRun(args: {
  workflowId: string;
  backends: BackendInstance[];
}) {
  const workflow = getVisibleLoadedWorkflowEntries().find(
    (entry) => entry.manifest.id === args.workflowId,
  );
  if (!workflow) {
    return {
      workflow: undefined,
      enabled: false,
      reason: localize(
        "task-dashboard-home-workflow-run-missing",
        "Workflow is not loaded",
      ),
    };
  }
  if (!canWorkflowRunWithoutSelection(workflow.manifest)) {
    return {
      workflow,
      enabled: false,
      reason: localize(
        "task-dashboard-home-workflow-run-disabled-selection",
        "Requires a Zotero selection",
      ),
    };
  }
  const descriptor = await buildWorkflowSettingsUiDescriptor({
    workflow,
    candidateBackends: filterWorkflowSubmitVisibleBackends(args.backends),
    resolveDynamicOptions: false,
  });
  if (descriptor.blockedReason) {
    return {
      workflow,
      enabled: false,
      reason: descriptor.blockedReason,
    };
  }
  if (descriptor.missingRequiredWorkflowParams.length > 0) {
    return {
      workflow,
      enabled: false,
      reason: localize(
        "task-dashboard-home-workflow-run-disabled-settings",
        "Requires settings before running",
      ),
    };
  }
  return {
    workflow,
    enabled: true,
    reason: "",
  };
}

async function buildHomeWorkflowDocView(args: {
  state: DashboardState;
  workflowId: string;
}) {
  const loaded = getVisibleLoadedWorkflowEntries();
  const matched = loaded.find((entry) => entry.manifest.id === args.workflowId);
  if (!matched) {
    return undefined;
  }
  const cached = args.state.homeWorkflowDocCacheByWorkflowId.get(
    args.workflowId,
  );
  if (cached) {
    return {
      workflowId: args.workflowId,
      workflowLabel: localizeWorkflowLabel(matched),
      html: cached.html,
      markdown: cached.markdown,
      baseFileUri: cached.baseFileUri,
      missingReadme: cached.missingReadme,
    };
  }
  const readmePath = joinPath(matched.rootDir, "README.md");
  let markdown = "";
  let missingReadme = false;
  try {
    markdown = await readUtf8TextFile(readmePath);
  } catch {
    missingReadme = true;
  }
  const html = missingReadme ? "" : await renderMarkdownToSafeHtml(markdown);
  const baseFileUri = missingReadme
    ? ""
    : (globalThis as any).Zotero?.File?.pathToFileURI?.(readmePath) ||
      readmePath;
  const cachedEntry = {
    html,
    markdown,
    baseFileUri,
    missingReadme,
  };
  args.state.homeWorkflowDocCacheByWorkflowId.set(args.workflowId, cachedEntry);
  return {
    workflowId: args.workflowId,
    workflowLabel: localizeWorkflowLabel(matched),
    html,
    markdown,
    baseFileUri,
    missingReadme,
  };
}

function migrationRunToDashboardView(entry: {
  runId: string;
  operationId: string;
  migrationId: string;
  definitionVersion: number;
  libraryId: string;
  state:
    | "preview"
    | "applying"
    | "completed"
    | "completed_with_attention"
    | "failed";
  reason: string;
  processedCount: number;
  remainingCount: number;
  setCount: number;
  createdAt: string;
  updatedAt: string;
  terminalAt: string;
  diagnostics: string[];
}) {
  return {
    runId: entry.runId,
    operationId: entry.operationId,
    migrationId: entry.migrationId,
    definitionVersion: entry.definitionVersion,
    libraryId: Number(entry.libraryId) || 0,
    state: entry.state,
    reason: entry.reason,
    processedCount: entry.processedCount,
    remainingCount: entry.remainingCount,
    setCount: entry.setCount,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    terminalAt: entry.terminalAt,
    diagnostics: entry.diagnostics,
  };
}

function migrationDiagnosticToDashboardView(
  diagnostic: LiteratureArtifactMigrationPrimaryDiagnostic,
) {
  const authority = diagnostic.authority;
  const attempt = authority.attempt;
  return {
    candidateId: diagnostic.candidateId,
    ordinal: diagnostic.ordinal,
    outcome: diagnostic.outcome,
    operationId: diagnostic.operationId,
    authorityState: authority.state,
    operation: authority.operation || "",
    attemptId: attempt?.attemptId || "",
    status: attempt?.status || authority.outcome || "",
    code: attempt?.code || "",
    phase: attempt?.phase || "",
    effectPhase: attempt?.details.phase || "",
    recovery: attempt?.recovery || "",
    message: attempt?.message || "",
    affectedCount:
      attempt?.details.affectedCount ?? attempt?.affectedCount ?? null,
    residualCount:
      attempt?.details.residualCount ?? attempt?.residualCount ?? null,
    diagnostics: [...diagnostic.diagnostics],
  };
}

export function resolveDashboardLiteratureMigrationService() {
  const configured = getLiteratureArtifactMigrationService();
  if (configured) return configured;
  try {
    const broker = resolveZoteroHostCapabilityBroker();
    configureLiteratureArtifactMigrationHost(
      createLiteratureArtifactMigrationHostFromZoteroBroker(broker),
    );
  } catch {
    return null;
  }
  return getLiteratureArtifactMigrationService();
}

function buildLiteratureArtifactMigrationView(
  state?: DashboardState,
): DashboardLiteratureArtifactMigrationView {
  const service = resolveDashboardLiteratureMigrationService();
  if (!service) {
    return {
      migrationId: LITERATURE_ARTIFACT_MIGRATION_ID,
      definitionVersion: 0,
      availability: "unavailable",
      availabilityReason: localize(
        "task-dashboard-literature-migration-unavailable",
        "Literature artifact migration is unavailable in this runtime.",
      ),
      libraryId: 0,
      activeRun: null,
      activeOperationId: "",
      activeRunId: "",
      progress: null,
      primaryDiagnostic: null,
      candidatePage: {
        page: 0,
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
        query: {
          search: "",
          classification: "",
          reasonCode: "",
          disposition: "",
        },
        batchActions: [],
        availableReasons: [],
      },
      history: [],
    };
  }
  const activeSnapshot = service.getActiveSnapshot();
  const activeEntry = activeSnapshot
    ? service.getRun(activeSnapshot.runId)
    : null;
  const selectedEntry = state?.selectedLiteratureMigrationRunId
    ? service.getRun(state.selectedLiteratureMigrationRunId)
    : null;
  const displayedEntry =
    selectedEntry ||
    activeEntry ||
    service
      .listHistory({ limit: 20 })
      .find(
        (entry) =>
          entry.state === "preview" && service.getPreviewForRun(entry.runId),
      );
  const history = service
    .listHistory({ limit: 20 })
    .map(migrationRunToDashboardView);
  const receiptPage = Math.max(
    0,
    Math.floor(Number(state?.literatureMigrationReceiptPage) || 0),
  );
  const candidateQuery = state?.literatureMigrationCandidateQuery || {
    search: "",
    classification: "" as const,
    reasonCode: "",
    disposition: "" as const,
  };
  const candidatePage = displayedEntry
    ? service.listCandidatePage({
        runId: displayedEntry.runId,
        limit: 25,
        page: receiptPage,
        query: {
          ...(candidateQuery.search ? { search: candidateQuery.search } : {}),
          ...(candidateQuery.classification
            ? { classification: candidateQuery.classification }
            : {}),
          ...(candidateQuery.reasonCode
            ? { reasonCode: candidateQuery.reasonCode }
            : {}),
          ...(candidateQuery.disposition
            ? { disposition: candidateQuery.disposition }
            : {}),
        },
      })
    : {
        page: 0,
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
        batchActions: [],
        availableReasons: [],
      };
  const primaryDiagnostic = displayedEntry
    ? service.getPrimaryDiagnostic({ runId: displayedEntry.runId })
    : null;
  const issueItemsQuery = state?.literatureMigrationIssueItemsQuery;
  const issueItemsPage: DashboardLiteratureMigrationIssueItemsPage | undefined =
    issueItemsQuery
      ? displayedEntry?.operationId === issueItemsQuery.scanOperationId
        ? (() => {
            const result = service.listIssueItemsPage(issueItemsQuery);
            return result.ok
              ? result
              : {
                  ...issueItemsQuery,
                  ok: false as const,
                  code: result.code,
                  message: result.message,
                };
          })()
        : {
            ...issueItemsQuery,
            ok: false as const,
            code: "fresh_scan_required",
            message:
              "Issue item query does not match the displayed migration run.",
          }
      : undefined;
  return {
    migrationId: LITERATURE_ARTIFACT_MIGRATION_ID,
    definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
    availability: activeSnapshot ? "busy" : "available",
    availabilityReason: activeSnapshot
      ? localize(
          "task-dashboard-literature-migration-busy",
          "A literature migration is already active.",
        )
      : "",
    libraryId: Number(
      displayedEntry?.libraryId || Zotero.Libraries.userLibraryID,
    ),
    activeRun:
      activeSnapshot && activeEntry
        ? migrationRunToDashboardView(activeEntry)
        : displayedEntry
          ? migrationRunToDashboardView(displayedEntry)
          : null,
    activeOperationId:
      activeSnapshot?.operationId || displayedEntry?.operationId || "",
    activeRunId: activeSnapshot?.runId || "",
    progress: activeSnapshot
      ? {
          phase: activeSnapshot.phase,
          completed: activeSnapshot.progress?.completed || 0,
          total: activeSnapshot.progress?.total ?? null,
          candidateCount: activeSnapshot.progress?.candidateCount || 0,
          ...(activeSnapshot.progress?.outcomes
            ? { outcomes: activeSnapshot.progress.outcomes }
            : {}),
        }
      : null,
    primaryDiagnostic: primaryDiagnostic
      ? migrationDiagnosticToDashboardView(primaryDiagnostic)
      : null,
    candidatePage: {
      page: candidatePage.page,
      pageSize: candidatePage.pageSize,
      pageCount: candidatePage.pageCount,
      items: candidatePage.items,
      summary: candidatePage.summary,
      query: candidateQuery,
      availableReasons: candidatePage.availableReasons,
      batchActions: candidatePage.batchActions,
    },
    ...(issueItemsPage ? { issueItemsPage } : {}),
    history,
    decisionGroups:
      "decisionGroups" in candidatePage ? candidatePage.decisionGroups : [],
    lastDecision:
      "lastDecision" in candidatePage ? candidatePage.lastDecision : undefined,
  };
}

export async function buildDashboardSnapshot(args: {
  state: DashboardState;
  backends: BackendInstance[];
  history: TaskDashboardHistoryRecord[];
  active: WorkflowTaskRecord[];
  historySummary?: TaskDashboardHistorySummary;
  homeWorkflows?: DashboardSnapshot["homeWorkflows"];
}) {
  const summary =
    args.historySummary || summarizeTaskDashboardHistory(args.history);
  const debugModeEnabled = isDebugModeEnabled();
  const synthesisSidecarDiagnosticsEnabled =
    SYNTHESIS_SIDECAR_DIAGNOSTICS_AVAILABLE;
  const skillRunnerConnectionAuditEnabled =
    __skillrunner_connection_audit_enabled__ &&
    debugModeEnabled &&
    isSkillRunnerConnectionAuditAvailable();
  const acpTraceRecorderEnabled =
    debugModeEnabled && isAcpRuntimeSemanticTraceRecorderAvailable();
  const acpReplayProfilerEnabled =
    debugModeEnabled && isAcpRuntimeReplayProfilerAvailable();
  const requestedTabKey = args.state.selectedTabKey;
  let selectedTabKey = normalizeDashboardTabKey({
    requestedTabKey,
    backends: args.backends,
    debugModeEnabled,
    synthesisSidecarDiagnosticsEnabled,
    skillRunnerConnectionAuditEnabled,
    acpTraceRecorderEnabled,
    acpReplayProfilerEnabled,
  });
  if (requestedTabKey === "migrations") {
    selectedTabKey = "migrations";
  }
  args.state.selectedTabKey = selectedTabKey;

  const backendMetaById = new Map<
    string,
    {
      type?: string;
      displayName?: string;
    }
  >(
    args.backends.map((entry) => [
      String(entry.id || "").trim(),
      {
        type: String(entry.type || "").trim() || undefined,
        displayName: String(entry.displayName || "").trim() || undefined,
      },
    ]),
  );

  const runningRows = args.active
    .map((entry) =>
      mapTaskRowWithMeta(entry, {
        backendMetaById,
      }),
    )
    .filter(
      (row) =>
        !isBackendReconcileFlagged({
          backendId: row.backendId,
          backendType: row.backendType,
        }),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  let homeWorkflows: DashboardSnapshot["homeWorkflows"] = [];
  let homeWorkflowDocView: DashboardSnapshot["homeWorkflowDocView"] = undefined;
  const selectedBackendFromRequestedTab = args.backends.find(
    (entry) => entry.id === fromBackendTabKey(selectedTabKey),
  );
  if (
    selectedBackendFromRequestedTab &&
    isBackendReconcileFlagged({
      backendId: selectedBackendFromRequestedTab.id,
      backendType: selectedBackendFromRequestedTab.type,
    })
  ) {
    selectedTabKey = "home";
    args.state.selectedTabKey = "home";
  }
  if (selectedTabKey === "home") {
    homeWorkflows =
      args.homeWorkflows ||
      (await buildHomeWorkflowSummaries({
        backends: args.backends,
      }));
    const requestedWorkflowId = String(
      args.state.homeWorkflowDocWorkflowId || "",
    ).trim();
    if (requestedWorkflowId) {
      homeWorkflowDocView = await buildHomeWorkflowDocView({
        state: args.state,
        workflowId: requestedWorkflowId,
      });
      if (!homeWorkflowDocView) {
        args.state.homeWorkflowDocWorkflowId = "";
      }
    }
  }

  const labels = buildDashboardSnapshotLabels(
    localize,
    getWorkflowProductMigrationStatus().state === "failed",
  );

  const activeCountByBackendId = new Map<string, number>();
  for (const row of runningRows) {
    const key = String(row.backendId || "").trim();
    if (!key) continue;
    activeCountByBackendId.set(key, (activeCountByBackendId.get(key) || 0) + 1);
  }

  const tabs = [
    {
      key: "home",
      label: labels.home,
      group: "system" as const,
      ...(runningRows.length > 0
        ? { badgeCount: runningRows.length, badgeTone: "accent" as const }
        : {}),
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
      key: "pi-operations",
      label: (labels as Record<string, string>).piOpsTab || "Built-in Agent",
      group: "system" as const,
    },
    {
      key: "migrations",
      label: labels.tabMigrations,
      group: "system" as const,
    },
    ...(synthesisSidecarDiagnosticsEnabled
      ? [
          {
            key: "synthesis-sidecar",
            label: labels.synthesisSidecarTabTitle,
            group: "system" as const,
          },
        ]
      : []),
    ...(skillRunnerConnectionAuditEnabled
      ? [
          {
            key: "skillrunner-connection-audit",
            label: labels.skillRunnerConnectionAuditTabTitle,
            group: "system" as const,
          },
        ]
      : []),
    ...(acpTraceRecorderEnabled || acpReplayProfilerEnabled
      ? [
          {
            key: "acp-trace-replay",
            label: labels.acpTraceReplayTabTitle,
            group: "system" as const,
          },
        ]
      : []),
    ...args.backends.map((backend) => {
      const backendId = String(backend.id || "").trim();
      const backendType = String(backend.type || "").trim();
      const backendDisplayName = resolveBackendDisplayName(
        backend.id,
        backend.displayName,
      );
      const disabled = isBackendReconcileFlagged({
        backendId,
        backendType,
      });
      const activeCount = activeCountByBackendId.get(backendId) || 0;
      const health = resolveDashboardBackendHealth(backend, disabled);
      return {
        key: toBackendTabKey(backend.id),
        label: `${backendDisplayName} (${backend.type})`,
        displayName: backendDisplayName,
        group: "backend" as const,
        backendId: backend.id,
        backendType: backend.type,
        health,
        activeCount,
        disabled,
        disabledReason: disabled
          ? resolveBackendUnavailableMessageForDialog({
              backendId,
              backendDisplayName,
            })
          : undefined,
      };
    }),
  ];

  const resolvedSelectedTabKey = args.state.selectedTabKey;
  const selectedBackendId = fromBackendTabKey(resolvedSelectedTabKey);
  const selectedBackend = args.backends.find(
    (entry) => entry.id === selectedBackendId,
  );

  const snapshot: DashboardSnapshot = {
    generatedAt: new Date().toISOString(),
    title: localize("task-dashboard-title", "Task Dashboard"),
    labels,
    selectedTabKey: resolvedSelectedTabKey,
    tabs,
    summary: {
      total: summary.total,
      running: runningRows.length,
      succeeded: summary.succeeded,
      failed: summary.failed,
      canceled: summary.canceled,
    },
    runningRows,
    homeWorkflows,
    homeWorkflowDocView,
    backendLoadError: args.state.backendLoadError,
    literatureArtifactMigrationView: buildLiteratureArtifactMigrationView(
      args.state,
    ),
  };

  if (
    synthesisSidecarDiagnosticsEnabled &&
    resolvedSelectedTabKey === "synthesis-sidecar"
  ) {
    const { readSynthesisSidecarTraceSnapshot } =
      await import("../synthesis/sidecar/synthesisSidecarTrace");
    const { getSynthesisWorkbenchSidecarStatus } =
      await import("../synthesis/sidecar/synthesisSidecarRuntimeSupervisor");
    const sidecarStatus = getSynthesisWorkbenchSidecarStatus();
    snapshot.synthesisSidecarView = {
      traceSnapshot: readSynthesisSidecarTraceSnapshot(),
      status: {
        lifecycle: sidecarStatus.lifecycle,
        recoveryState: sidecarStatus.recoveryState,
        ...(sidecarStatus.reasonCode
          ? { reasonCode: sidecarStatus.reasonCode }
          : {}),
        ...(sidecarStatus.healthObservedAt
          ? { healthObservedAt: sidecarStatus.healthObservedAt }
          : {}),
        ...(sidecarStatus.serviceVersion
          ? { serviceVersion: sidecarStatus.serviceVersion }
          : {}),
        ...(sidecarStatus.bundleId ? { bundleId: sidecarStatus.bundleId } : {}),
      },
    };
    return finalizeDashboardSnapshot(snapshot);
  }

  if (resolvedSelectedTabKey === "workflow-options") {
    snapshot.workflowOptionsView = await buildWorkflowOptionsView({
      state: args.state,
      backends: args.backends,
    });
    return finalizeDashboardSnapshot(snapshot);
  }

  if (resolvedSelectedTabKey === "products") {
    const allProducts = listWorkflowProducts();
    const products = allProducts.filter(
      (entry) => entry.kind !== WORKFLOW_PRODUCT_KIND_SKILL_RUN_FEEDBACK,
    );
    const feedbackSkillOptions = Array.from(
      new Set(
        listSkillRunFeedbackProducts()
          .map((entry) => String(entry.metadata?.skillId || "").trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b));
    if (
      args.state.feedbackSkillFilter &&
      !feedbackSkillOptions.includes(args.state.feedbackSkillFilter)
    ) {
      args.state.feedbackSkillFilter = "";
    }
    const feedbackProducts = listSkillRunFeedbackProducts(
      args.state.feedbackSkillFilter,
    );
    const section = args.state.selectedProductSection || "products";
    const selectedProduct =
      products.find(
        (entry) => entry.productId === args.state.selectedProductId,
      ) ||
      products[0] ||
      null;
    args.state.selectedProductId = selectedProduct?.productId || "";
    const selectedAsset =
      selectedProduct?.assets.find(
        (entry) => entry.assetId === args.state.selectedProductAssetId,
      ) ||
      selectedProduct?.assets[0] ||
      null;
    args.state.selectedProductAssetId = selectedAsset?.assetId || "";
    let selectedPreview: DashboardWorkflowProductPreview | undefined;
    if (selectedProduct && selectedAsset) {
      selectedPreview = await readProductAssetPreview(
        selectedProduct.productId,
        selectedAsset.assetId,
      );
    }
    const selectedFeedbackProduct =
      feedbackProducts.find(
        (entry) => entry.productId === args.state.selectedFeedbackProductId,
      ) ||
      feedbackProducts[0] ||
      null;
    args.state.selectedFeedbackProductId =
      selectedFeedbackProduct?.productId || "";
    for (const selectedId of Array.from(
      args.state.selectedFeedbackProductIds,
    )) {
      if (!feedbackProducts.some((entry) => entry.productId === selectedId)) {
        args.state.selectedFeedbackProductIds.delete(selectedId);
      }
    }
    let selectedFeedbackPreview: DashboardWorkflowProductPreview | undefined;
    if (selectedFeedbackProduct) {
      const feedbackAsset =
        selectedFeedbackProduct.assets.find(
          (entry) => entry.assetId === SKILL_RUN_FEEDBACK_ASSET_ID,
        ) || selectedFeedbackProduct.assets[0];
      if (feedbackAsset) {
        selectedFeedbackPreview = await readProductAssetPreview(
          selectedFeedbackProduct.productId,
          feedbackAsset.assetId,
        );
      }
    }
    snapshot.productStorageView = {
      section,
      products,
      selectedProduct: selectedProduct || undefined,
      selectedAssetId: selectedAsset?.assetId,
      selectedPreview,
      feedbackProducts,
      feedbackSkillOptions,
      feedbackSkillFilter: args.state.feedbackSkillFilter,
      selectedFeedbackProduct: selectedFeedbackProduct || undefined,
      selectedFeedbackProductIds: Array.from(
        args.state.selectedFeedbackProductIds,
      ),
      selectedFeedbackPreview,
      isExporting: args.state.productExportInProgress,
    };
    return finalizeDashboardSnapshot(snapshot);
  }

  if (resolvedSelectedTabKey === "pi-operations") {
    if (
      typeof __PI_RUNTIME_ENABLED__ === "undefined" ||
      __PI_RUNTIME_ENABLED__
    ) {
      const { readPiOperations } = await import("./piOperations");
      snapshot.piOperationsView = await readPiOperations(args.state, labels);
      args.state.piView = snapshot.piOperationsView;
    }
    return finalizeDashboardSnapshot(snapshot);
  }
  if (resolvedSelectedTabKey === "runtime-logs") {
    const { getRuntimeLogDiagnosticMode, getRuntimeLogSummary } =
      await import("../runtimeLogManager");
    const diagnosticMode = getRuntimeLogDiagnosticMode();
    const logSummary = getRuntimeLogSummary();
    const runtimeLogFilters = normalizeRuntimeLogFilters(
      args.state.runtimeLogFilters,
    );
    args.state.runtimeLogFilters = runtimeLogFilters;
    const rawLogs = listRuntimeLogs({
      ...resolveDashboardRuntimeLogQuery(runtimeLogFilters),
      order: "desc",
      limit: 300,
    });
    const { getVisibleLoadedWorkflowEntries } =
      await import("../workflow/catalog/workflowVisibility");
    const loadedWorkflows = getVisibleLoadedWorkflowEntries();

    const mappedBackends = logSummary.facets.backendIds.sort().map((bId) => {
      const foundBackend = args.backends.find((b) => b.id === bId);
      return {
        value: bId,
        label: foundBackend
          ? resolveBackendDisplayName(bId, foundBackend.displayName)
          : bId,
      };
    });

    const mappedWorkflows = logSummary.facets.workflowIds.sort().map((wId) => {
      const match = loadedWorkflows.find((w) => w.manifest.id === wId);
      return {
        value: wId,
        label: match ? localizeWorkflowLabel(match) : wId,
      };
    });

    snapshot.runtimeLogsView = {
      filters: runtimeLogFilters,
      diagnosticMode,
      totalEntries: logSummary.entryCount,
      budget: {
        maxEntries: logSummary.maxEntries,
        maxBytes: logSummary.maxBytes,
        estimatedBytes: logSummary.estimatedBytes,
        droppedEntries: logSummary.droppedEntries,
        droppedByReason: logSummary.droppedByReason,
        retentionMode: logSummary.retentionMode,
        maxImportantEntries: logSummary.maxImportantEntries,
        importantEntryCount: logSummary.importantEntryCount,
      },
      logs: rawLogs.map((entry) => mapLogRow(entry)),
      selectedEntryIds: Array.from(args.state.runtimeLogSelectedIdSet),
      filterOptions: {
        backends: mappedBackends,
        workflows: mappedWorkflows,
      },
    };
    return finalizeDashboardSnapshot(snapshot);
  }

  if (
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    __skillrunner_connection_audit_enabled__ &&
    skillRunnerConnectionAuditEnabled &&
    resolvedSelectedTabKey === "skillrunner-connection-audit"
  ) {
    const { getSkillRunnerConnectionGovernorSnapshot } =
      await import("../skillRunner/connection/skillRunnerConnectionAudit");
    snapshot.skillRunnerConnectionAuditView = {
      generatedAt: new Date().toISOString(),
      governor: getSkillRunnerConnectionGovernorSnapshot(),
    };
    return finalizeDashboardSnapshot(snapshot);
  }

  if (
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    resolvedSelectedTabKey === "acp-trace-replay"
  ) {
    if (
      __acp_runtime_semantic_trace_recorder_enabled__ &&
      acpTraceRecorderEnabled
    ) {
      const { getAcpRuntimeSemanticTraceRecorderView } =
        await import("../acp/diagnostics/acpRuntimeSemanticTraceRecorder");
      snapshot.acpTraceRecorderView = getAcpRuntimeSemanticTraceRecorderView();
    }
    if (__acp_runtime_replay_profiler_enabled__ && acpReplayProfilerEnabled) {
      const { getAcpRuntimeReplayControllerView } =
        await import("../acp/diagnostics/acpRuntimeReplayController");
      snapshot.acpReplayProfilerView = getAcpRuntimeReplayControllerView();
    }
    return finalizeDashboardSnapshot(snapshot);
  }

  if (!selectedBackend) {
    return finalizeDashboardSnapshot(snapshot);
  }

  const rows = mergeDashboardTaskRows({
    backendId: selectedBackend.id,
    history: args.history,
    active: args.active,
  }).map((entry) =>
    mapTaskRowWithMeta(entry, {
      backendMetaById,
    }),
  );

  const selectedBackendDisabled = isBackendReconcileFlagged({
    backendId: String(selectedBackend.id || "").trim(),
    backendType: String(selectedBackend.type || "").trim(),
  });
  const backendView: DashboardSnapshot["backendView"] = {
    backendId: selectedBackend.id,
    backendType: selectedBackend.type,
    backendBaseUrl: selectedBackend.baseUrl,
    backendEndpoint: resolveDashboardBackendEndpoint(selectedBackend),
    backendHealth: resolveDashboardBackendHealth(
      selectedBackend,
      selectedBackendDisabled,
    ),
    activeCount:
      activeCountByBackendId.get(String(selectedBackend.id || "").trim()) || 0,
    selectedSubview: isSkillRunnerBackend(selectedBackend)
      ? args.state.selectedBackendSubviewById.get(selectedBackend.id) || "runs"
      : undefined,
    managementUiUrl: isSkillRunnerBackend(selectedBackend)
      ? maybeBuildSkillRunnerManagementUiUrl(selectedBackend.baseUrl)
      : undefined,
    title: isSkillRunnerBackend(selectedBackend)
      ? localize(
          "task-dashboard-skillrunner-title",
          "SkillRunner Backend: {id}",
          {
            args: {
              id: resolveBackendDisplayName(
                selectedBackend.id,
                selectedBackend.displayName,
              ),
            },
          },
        )
      : isAcpBackend(selectedBackend)
        ? localize("task-dashboard-acp-backend-title", "ACP Backend: {id}", {
            args: {
              id: resolveBackendDisplayName(
                selectedBackend.id,
                selectedBackend.displayName,
              ),
            },
          })
        : localize(
            "task-dashboard-generic-title",
            "Generic HTTP Backend: {id}",
            {
              args: {
                id: resolveBackendDisplayName(
                  selectedBackend.id,
                  selectedBackend.displayName,
                ),
              },
            },
          ),
    rows,
    emptyRowsText: labels.backendNoTasks,
    logRows: [],
  };

  if (isSkillRunnerBackend(selectedBackend)) {
    backendView.rows = [
      ...projectDashboardQueuedRows({
        backend: selectedBackend,
        queuedStateLabel: resolveStatusLabel("queued"),
        queued: workflowSubmissionQueue.listQueued({
          backendType: "skillrunner",
          backendId: selectedBackend.id,
        }),
      }),
      ...backendView.rows,
    ];
    snapshot.backendView = backendView;
    return finalizeDashboardSnapshot(snapshot);
  }

  if (isAcpBackend(selectedBackend)) {
    backendView.rows = [
      ...projectDashboardQueuedRows({
        backend: selectedBackend,
        queuedStateLabel: resolveStatusLabel("queued"),
        queued: workflowSubmissionQueue.listQueued({
          backendType: "acp",
          backendId: selectedBackend.id,
        }),
      }),
      ...mergeAcpBackendTaskRows({
        backendId: selectedBackend.id,
        backendMetaById,
      }),
    ];
    backendView.emptyRowsText =
      backendView.emptyRowsText ||
      labels.backendNoTasks ||
      "No ACP skill runs.";
    snapshot.backendView = backendView;
    return finalizeDashboardSnapshot(snapshot);
  }

  const selectedLogTaskId =
    args.state.selectedLogTaskByBackendId.get(selectedBackend.id) ||
    rows[0]?.id ||
    "";
  if (selectedLogTaskId) {
    args.state.selectedLogTaskByBackendId.set(
      selectedBackend.id,
      selectedLogTaskId,
    );
  } else {
    args.state.selectedLogTaskByBackendId.delete(selectedBackend.id);
  }
  backendView.selectedLogTaskId = selectedLogTaskId || undefined;
  const selectedRow = rows.find((entry) => entry.id === selectedLogTaskId);
  if (selectedRow) {
    backendView.selectedLogTaskRequestId = selectedRow.requestId;
    backendView.selectedLogTaskJobId = selectedRow.jobId;
    const logs = listRuntimeLogs({
      ...toLogFilter(selectedRow),
      order: "desc",
      limit: 300,
    }).map((entry) => mapLogRow(entry));
    backendView.logRows = logs;
    const selectedLogEntryId =
      args.state.selectedLogEntryByBackendId.get(selectedBackend.id) ||
      logs[0]?.id ||
      "";
    if (selectedLogEntryId) {
      args.state.selectedLogEntryByBackendId.set(
        selectedBackend.id,
        selectedLogEntryId,
      );
    } else {
      args.state.selectedLogEntryByBackendId.delete(selectedBackend.id);
    }
    backendView.selectedLogEntryId = selectedLogEntryId || undefined;
    backendView.selectedLogEntryPayload =
      logs.find((entry) => entry.id === selectedLogEntryId)?.detailPayload ||
      undefined;
  } else {
    args.state.selectedLogEntryByBackendId.delete(selectedBackend.id);
    backendView.logRows = [];
    backendView.selectedLogEntryId = undefined;
    backendView.selectedLogEntryPayload = undefined;
  }
  snapshot.backendView = backendView;
  return finalizeDashboardSnapshot(snapshot);
}
import { buildDashboardSnapshotLabels } from "./dashboardSnapshotLabels";
