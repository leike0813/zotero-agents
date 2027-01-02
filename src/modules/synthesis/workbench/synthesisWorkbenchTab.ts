import { config } from "../../../../package.json";
import {
  SynthesisClientError,
  rebuildSynthesisRetrievalExplorerRequest,
  type SynthesisClient,
  type SynthesisCitationGraphPageMetadata,
  type SynthesisGraphCommandResult,
  type SynthesisJsonObject,
  type SynthesisPublicMaintenanceOperationControlRequest,
  type SynthesisPublicMaintenanceOperation,
  type SynthesisPublicMaintenanceOperationRequest,
  type SynthesisReferenceMatchProposalDecision,
  type SynthesisSyncConflictResolutionAction,
  type SynthesisWorkbenchPaperDigestResult,
  type SynthesisWorkbenchSidecarStatus,
} from "../../../../packages/synthesis-contracts/src/index";
import { getString, getStringOrFallback } from "../../../utils/locale";
import { ensureWindowsD3D11Lifetime } from "../../../platform/windowsGraphicsRuntime";
import {
  SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES,
  SYNTHESIS_WORKBENCH_MESSAGE_KEYS,
  type SynthesisWorkbenchI18nEnvelope,
  type SynthesisWorkbenchMessageKey,
} from "../../../synthesisWorkbenchI18n";
import type {
  SynthesisWorkbenchBridge,
  SynthesisWorkbenchHostMessageType as SynthesisBridgeMessageType,
  SynthesisWorkbenchLegacyActionEnvelope as SynthesisWorkbenchActionEnvelope,
  SynthesisWorkbenchTopicDetailResult as SynthesisTopicDetailDto,
} from "../../../shared/synthesisWorkbenchWireContract";
import { SYNTHESIS_WORKBENCH_INDEX_PAGE_SIZE as INDEX_PAGE_SIZE } from "../../../shared/synthesisWorkbenchWireContract";
import {
  resolveAddonRef,
  resolveRuntimeToolkit,
} from "../../../utils/runtimeBridge";
import { executeWorkflowFromCurrentSelection } from "../../workflow/ui/workflowExecute";
import { getLoadedWorkflowEntries } from "../../workflow/catalog/workflowRuntime";
import { alertWindow } from "../../workflowExecution/feedbackSeam";
import { writeRuntimeTextFile } from "../../runtimePersistence";
import { readPackagedBinaryAsset } from "../../packagedAssetResolver";
import { recordCitationGraphCrashJournalPhase } from "../debug/citationGraphCrashJournal";
import { isSystemE2ETestRun } from "../../systemE2ETestRun";
import { isTransientStorageBusyError } from "../../guardedSqlite";
import {
  getDefaultSynthesisClient,
  getFreshDefaultSynthesisClient,
} from "../../synthesisClient/defaultClient";
import {
  classifySynthesisWorkbenchGraphMutationResult,
  createSynthesisWorkbenchGraphLayoutFailure,
  isSynthesisWorkbenchGraphApplicationBusyError,
  resolveSynthesisWorkbenchGraphLayoutStatus,
  selectSynthesisWorkbenchGraphLayoutFailure,
  toSynthesisUiSnapshotInput,
  toSynthesisWorkbenchPaperDigestReadRequest,
  toSynthesisWorkbenchReadState,
  type SynthesisWorkbenchGraphLayoutFailure,
} from "../../synthesisClient/workbenchUiAdapter";
import {
  registerSynthesisWorkbenchSidecarChangeListener,
  type SynthesisWorkbenchSidecarChangeEvent,
} from "./synthesisWorkbenchInvalidation";
import {
  createSynthesisEmbeddingSettingsPort,
  getSynthesisEmbeddingConnectionIdentity,
  getSynthesisEmbeddingPrefsConfig,
  personalRetrievalScope,
  submitSynthesisEmbeddingSettings,
  type SynthesisEmbeddingPrefsStatus,
} from "../synthesisEmbeddingPrefs";
import { createNativeSynthesisRetrievalPort } from "../../synthesisClient/nativeComposition";
import { isSynthesisEmbeddingConnectionCompatible } from "../synthesisEmbeddingProvider";
import type {
  SynthesisEncodingIdentity,
  SynthesisRetrievalMaintenanceRequest,
  SynthesisRetrievalState,
  SynthesisRetrievalScope,
  SynthesisRetrievalConnection,
  SynthesisWorkbenchRetrievalSnapshot,
  SynthesisWorkbenchRetrievalExplorer,
} from "../../../shared/synthesisWorkbenchWireContract";

import {
  applySynthesisUiAction,
  resolveSynthesisIndexPage,
  synthesisIndexHasNextPage,
  synthesisWorkbenchReadSurface as surfaceForTab,
  buildSynthesisUiSnapshot,
  createDefaultSynthesisUiState,
  getSynthesisUiOperationKey,
  getSynthesisUiOperationLabel,
  mergeSynthesisUiSnapshotInput,
  type SynthesisUiAction,
  type SynthesisUiActionOperation,
  type SynthesisUiLayoutAlgorithm,
  type SynthesisUiGraphEdge,
  type SynthesisUiGraphNode,
  type SynthesisUiSnapshotInput,
  type SynthesisUiState,
  type SynthesisUiTab,
  type SynthesisWorkbenchSurfaceName,
} from "../uiModel";
import {
  continueSynthesisCitationGraphWindow,
  createSynthesisCitationGraphWindow,
  failSynthesisCitationGraphWindow,
  mergeSynthesisCitationGraphPage,
  mergeSynthesisCitationGraphSlice,
  retrySynthesisCitationGraphWindow,
  type SynthesisCitationGraphWindow,
} from "../../../shared/synthesisCitationGraphWindow";
import { registerBackgroundRefreshTimer } from "../../backgroundRefreshGovernance";
import { delay, yieldToEventLoop } from "../../../utils/runtimeCompatibility";
import { BUILTIN_STATUS_FACET, isBuiltinStatusTag } from "../builtinTagPolicy";
import { resolveZoteroSynthesisTopicDigestRef } from "../libraryAdapter";
import { beginSynthesisSidecarBusinessAudit } from "../sidecar/synthesisSidecarBusinessAudit";
import {
  createSynthesisSidecarTraceContext,
  readSynthesisSidecarTraceSnapshot,
  recordSynthesisSidecarTraceEvent,
} from "../sidecar/synthesisSidecarTrace";
import { openTaskDashboard } from "../../dashboardHost";
import {
  recoverDefaultSynthesisProductionOwner,
  startDefaultSynthesisProductionOwner,
} from "../production/synthesisProductionOwner";
import { isSynthesisLiteratureScoreInvalidationEvent } from "../itemObserver";
import {
  getSynthesisWorkbenchSidecarStatus,
  observeSynthesisWorkbenchSidecarStatus,
  subscribeSynthesisWorkbenchSidecarStatus,
} from "../sidecar/synthesisSidecarRuntimeSupervisor";

const CITATION_GRAPH_CRASH_JOURNAL_ENABLED =
  typeof __debug_mode__ !== "undefined" && __debug_mode__;

/**
 * The close-lifecycle System E2E case reads the crash journal as evidence, and a
 * calibration candidate is a production build, so the journal has to follow that
 * run as well as the build mode.
 */
function citationGraphCrashJournalEnabled() {
  return CITATION_GRAPH_CRASH_JOURNAL_ENABLED || isSystemE2ETestRun();
}

type SynthesisExportGraphSnapshot = ReturnType<
  typeof buildSynthesisUiSnapshot
>["graph"];

type ZoteroTabs = {
  add?: (options: Record<string, unknown>) => {
    id?: string;
    container?: Element;
  };
  select?: (id: string) => unknown;
  close?: (id: string) => unknown;
};

type ToolkitFilePickerCtor = new (
  title: string,
  mode: string,
  filters: [string, string][],
  suggestion: string,
  window: Window | undefined,
  filterMask?: string,
  directory?: string,
) => {
  open: () => Promise<unknown> | unknown;
};

const SYNTHESIS_WORKBENCH_BRIDGE_KEY = "__zoteroSkillsSynthesisWorkbenchBridge";

type SynthesisWorkbenchDebugBridge = SynthesisWorkbenchBridge & {
  recordCitationGraphCrashJournalPhase?: (
    stage: string,
    details?: Record<string, unknown>,
  ) => unknown;
};

type SynthesisWorkbenchRuntime = {
  tabId: string;
  window: _ZoteroTypes.MainWindow;
  hostWindow: Window;
  frame: Element;
  frameWindow: Window | null;
  removeMessageListener?: () => void;
  removeFrameLoadListener?: () => void;
  handshakeTimer?: ReturnType<typeof setInterval>;
  commandProgressTimer?: ReturnType<typeof setInterval>;
  commandProgressSnapshotRunning?: boolean;
  handshakeAttemptCount: number;
  handshakeSuccessCount: number;
  handshakeComplete: boolean;
  state: SynthesisUiState;
  latestDigestRequest?: symbol;
  snapshotInput?: SynthesisUiSnapshotInput;
  snapshotInputLocked?: boolean;
  surfaceInputs: Partial<
    Record<
      SynthesisWorkbenchSurfaceName,
      { input: SynthesisUiSnapshotInput; queryKey: string }
    >
  >;
  dirtySurfaces: Set<SynthesisWorkbenchSurfaceName>;
  surfaceRequestSeq: number;
  chromeReadRevision: number;
  inFlightChromeRefresh?: Promise<void>;
  queuedChromeRefresh?: boolean;
  queuedServiceChromeRefresh?: boolean;
  latestSurfaceRequestBySurface: Partial<
    Record<SynthesisWorkbenchSurfaceName, number>
  >;
  inFlightSurfaceRefreshes: Partial<
    Record<SynthesisWorkbenchSurfaceName, Promise<void>>
  >;
  queuedServiceSurfaceRefreshes: Set<SynthesisWorkbenchSurfaceName>;
  libraryReadModelRevision: number;
  indexGeneration?: number;
  indexState?: IndexSession & {
    input: SynthesisUiSnapshotInput;
    hydrated: string[];
    identity: string;
    generation: number;
    pending: Set<string>;
    windowReady: boolean;
    windowIndex: number;
    pageGeneration: number;
    pageRefs: string[];
    queryFailed: boolean;
    pageLoading?: Promise<void>;
    scanLoading?: Promise<void>;
    scanCursor: string;
    total?: number;
    acceptedInput?: SynthesisUiSnapshotInput;
  };
  libraryReadModelDirtyTimer?: ReturnType<typeof setTimeout>;
  inFlightCommands: Map<string, SynthesisUiActionOperation>;
  lastCompletedCommand?: SynthesisUiActionOperation;
  lastFailedCommand?: SynthesisUiActionOperation;
  actionWarnings: SynthesisUiActionOperation[];
  graphLayoutFailure?: SynthesisWorkbenchGraphLayoutFailure;
  graphGeneration: number;
  graphWindow?: SynthesisCitationGraphWindow<
    SynthesisUiGraphNode,
    SynthesisUiGraphEdge
  >;
  graphPageLoop?: Promise<void>;
  topicPageRequest?: number;
  graphLayoutRefreshes: Map<string, Promise<unknown>>;
  cleanedUp?: boolean;
  sidecarStatusTimer?: ReturnType<typeof setInterval>;
  sidecarStatusObservationRunning?: boolean;
  commandProgressUnavailableRetryAt?: number;
  serviceReadiness: SynthesisWorkbenchServiceReadiness;
  serviceReadinessWaiters: Set<SynthesisWorkbenchServiceReadinessWaiter>;
  removeSidecarStatusListener?: () => void;
  // Retrieval (optional semantic enhancement): last aggregated Home snapshot
  // (kept across getState failures) and latest public maintenance operation.
  retrievalSnapshot?: SynthesisWorkbenchRetrievalSnapshot;
  retrievalExplorer?: SynthesisWorkbenchRetrievalExplorer;
  retrievalMaintenance?: SynthesisPublicMaintenanceOperation;
};

type SurfaceRefreshRequestMeta = {
  requestId: number;
  surface: SynthesisWorkbenchSurfaceName;
  selectedTabAtRequest: SynthesisUiTab;
  refreshFromService: boolean;
  libraryReadModelRevision: number;
  startedAt: string;
};

function beginSurfaceRefreshRequest(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
  refreshFromService: boolean,
): SurfaceRefreshRequestMeta {
  runtime.surfaceRequestSeq += 1;
  const requestId = runtime.surfaceRequestSeq;
  runtime.latestSurfaceRequestBySurface[surface] = requestId;
  return {
    requestId,
    surface,
    selectedTabAtRequest: runtime.state.selectedTab,
    refreshFromService,
    libraryReadModelRevision: runtime.libraryReadModelRevision,
    startedAt: new Date().toISOString(),
  };
}

function isLatestSurfaceRefreshRequest(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  return (
    runtime.latestSurfaceRequestBySurface[request.surface] === request.requestId
  );
}

function isActiveSurface(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
) {
  return surfaceForTab(runtime.state.selectedTab) === surface;
}

const SYNTHESIS_WORKBENCH_TAB_ID = "zotero-skills-synthesis-workbench";
const SYNTHESIS_WORKBENCH_TAB_ICON = "zotero-skills-workspace";
const SYNTHESIS_WORKBENCH_TAB_ICON_URI = `chrome://${config.addonRef}/content/icons/icon_workbench_32.png`;
const SYNTHESIS_WORKBENCH_EMBEDDED_ID =
  "zotero-skills-synthesis-workbench-embedded";
const SYNTHESIS_WORKBENCH_HANDSHAKE_INTERVAL_MS = 100;
const SYNTHESIS_WORKBENCH_HANDSHAKE_REQUIRED_SUCCESSES = 5;
const SYNTHESIS_WORKBENCH_HANDSHAKE_MAX_ATTEMPTS = 80;
const SYNTHESIS_WORKBENCH_COMMAND_PROGRESS_INTERVAL_MS = 500;
const SYNTHESIS_WORKBENCH_SIDECAR_STATUS_INTERVAL_MS = 5_000;
const SYNTHESIS_WORKBENCH_UNAVAILABLE_RETRY_MS = 5_000;
const SYNTHESIS_WORKBENCH_LIBRARY_INVALIDATION_DEBOUNCE_MS = 250;

let synthesisWorkbenchTab: SynthesisWorkbenchRuntime | undefined;
let synthesisLibraryReadModelRevision = 0;
let prewarmedSynthesisSnapshotInput: SynthesisUiSnapshotInput | undefined;
let prewarmSynthesisSurfacesPromise:
  | Promise<SynthesisUiSnapshotInput | undefined>
  | undefined;
const synthesisWorkbenchRuntimes = new Set<SynthesisWorkbenchRuntime>();

type SynthesisWorkbenchServiceReadiness = "unknown" | "ready" | "not-ready";
type SynthesisWorkbenchSidecarStatusSubscriber = (
  listener: (status: SynthesisWorkbenchSidecarStatus) => void,
) => () => void;

let synthesisUnavailableRetryMs = SYNTHESIS_WORKBENCH_UNAVAILABLE_RETRY_MS;
let sidecarStatusSubscriberOverride:
  | SynthesisWorkbenchSidecarStatusSubscriber
  | undefined;

type SynthesisWorkbenchServiceReadinessWaiter = {
  resolve: () => void;
  timer: ReturnType<typeof globalThis.setTimeout>;
};

export function setSynthesisWorkbenchSidecarStatusSubscriberForTests(
  subscriber?: SynthesisWorkbenchSidecarStatusSubscriber,
) {
  sidecarStatusSubscriberOverride = subscriber;
}

export function setSynthesisWorkbenchUnavailableRetryMsForTests(ms?: number) {
  synthesisUnavailableRetryMs =
    typeof ms === "number" && ms >= 0
      ? ms
      : SYNTHESIS_WORKBENCH_UNAVAILABLE_RETRY_MS;
}

function waitForSynthesisServiceReadyOrTimeout(
  runtime: SynthesisWorkbenchRuntime,
  timeoutMs: number,
) {
  if (timeoutMs <= 0 || runtime.cleanedUp) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const finish = () => {
      globalThis.clearTimeout(timer);
      runtime.serviceReadinessWaiters.delete(waiter);
      resolve();
    };
    const timer = globalThis.setTimeout(finish, timeoutMs);
    const waiter: SynthesisWorkbenchServiceReadinessWaiter = {
      resolve: finish,
      timer,
    };
    runtime.serviceReadinessWaiters.add(waiter);
  });
}

function releaseSynthesisServiceReadinessWaiters(
  runtime: SynthesisWorkbenchRuntime,
) {
  for (const waiter of [...runtime.serviceReadinessWaiters]) {
    globalThis.clearTimeout(waiter.timer);
    waiter.resolve();
  }
  runtime.serviceReadinessWaiters.clear();
}

function synthesisServiceKnownUnavailable(runtime: SynthesisWorkbenchRuntime) {
  return runtime.serviceReadiness === "not-ready";
}

type IndexSession = {
  basis?: string;
  complete: boolean;
  refs: string[];
  count: number;
  directoryBytes: number;
  directoryComplete: boolean;
  pages: Map<number, SynthesisUiSnapshotInput>;
};
const indexSessions = new Map<string, { entry: IndexSession; bytes: number }>();
let indexRevision = 0;

function indexIdentity(runtime: SynthesisWorkbenchRuntime) {
  return JSON.stringify([
    runtime.snapshotInput?.libraryId || 0,
    runtime.state.registry.scope === "referenced" ? "referenced" : "library",
    runtime.state.registry.search.trim().toLowerCase(),
    runtime.state.registry.scope === "referenced"
      ? runtime.state.registry.bindingStatus
      : runtime.state.registry.artifactCoverage,
    getSynthesisWorkbenchSidecarStatus().serviceInstanceId || "",
    synthesisLibraryReadModelRevision,
    indexRevision,
  ]);
}

function retainIndex(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState;
  if (
    !state ||
    state.input.registry?.window?.status === "failed" ||
    state.identity !== indexIdentity(runtime)
  )
    return;
  const entry: IndexSession = {
    basis: state.basis,
    complete: state.complete,
    refs: state.refs.slice(),
    count: state.count,
    directoryBytes: state.directoryBytes,
    directoryComplete: state.directoryComplete,
    pages: new Map(state.pages),
  };
  // Cursors belong to the current read loop, never to retained session data.
  const bytes = new TextEncoder().encode(
    JSON.stringify({ ...entry, pages: Array.from(entry.pages) }),
  ).byteLength;
  indexSessions.delete(state.identity);
  if (bytes > 8 * 1024 * 1024) return;
  indexSessions.set(state.identity, { entry, bytes });
  let total = Array.from(indexSessions.values()).reduce(
    (sum, value) => sum + value.bytes,
    0,
  );
  while (indexSessions.size > 4 || total > 8 * 1024 * 1024) {
    const first = indexSessions.keys().next().value!;
    total -= indexSessions.get(first)!.bytes;
    indexSessions.delete(first);
  }
}

function invalidateIndexSessions() {
  indexRevision += 1;
  indexSessions.clear();
}

export type MountedSynthesisWorkbenchRuntime = {
  refresh: () => Promise<void>;
  cleanup: () => void;
};

function localize(key: string, fallback: string) {
  try {
    const resolved = String(getString(key as any)).trim();
    const fallbackKey = `${config.addonRef}-${key}`;
    return resolved && resolved !== fallbackKey ? resolved : fallback;
  } catch {
    return fallback;
  }
}

function resolveSynthesisWorkbenchLocale() {
  const zoteroLocale = String(
    ((globalThis as any).Zotero?.locale as string) || "",
  );
  const navigatorLocale = String((globalThis as any).navigator?.language || "");
  return zoteroLocale || navigatorLocale || "en-US";
}

function buildSynthesisWorkbenchI18nEnvelope(): SynthesisWorkbenchI18nEnvelope {
  const messages = {} as Record<SynthesisWorkbenchMessageKey, string>;
  for (const key of SYNTHESIS_WORKBENCH_MESSAGE_KEYS) {
    messages[key] = resolveSynthesisWorkbenchMessage(
      key,
      SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES[key],
    );
  }
  return {
    locale: resolveSynthesisWorkbenchLocale(),
    messages,
  };
}

function resolveSynthesisWorkbenchMessage(
  key: SynthesisWorkbenchMessageKey,
  fallback: string,
) {
  const prefixed = getStringOrFallback(key, fallback);
  if (prefixed && prefixed !== fallback) {
    return prefixed;
  }
  try {
    const pattern = (addon.data.locale?.current as any)?.formatMessagesSync?.([
      { id: key },
    ])?.[0];
    const value = String(pattern?.value || "").trim();
    return value && value !== key ? value : fallback;
  } catch {
    return fallback;
  }
}

function withSynthesisWorkbenchI18n(payload: unknown) {
  const i18n = buildSynthesisWorkbenchI18nEnvelope();
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return {
      ...(payload as Record<string, unknown>),
      i18n,
    };
  }
  return { value: payload, i18n };
}

function resolveSynthesisPageUrl() {
  const addonRef = String(config.addonRef || "").trim() || resolveAddonRef("");
  if (!addonRef) {
    return "about:blank";
  }
  return `chrome://${addonRef}/content/synthesis/index.html?ui=20261215-index-graph-v1`;
}

function resolveWorkflowHostWindow(argsWindow?: _ZoteroTypes.MainWindow) {
  return (
    argsWindow ||
    synthesisWorkbenchTab?.window ||
    ((globalThis as any).Zotero?.getMainWindow?.() as
      | _ZoteroTypes.MainWindow
      | undefined)
  );
}

function resolveZoteroTabs(win: _ZoteroTypes.MainWindow | undefined) {
  return (
    (win as unknown as { Zotero_Tabs?: ZoteroTabs } | undefined)?.Zotero_Tabs ||
    ((globalThis as any).Zotero_Tabs as ZoteroTabs | undefined)
  );
}

function createSynthesisBrowser(doc: Document) {
  ensureWindowsD3D11Lifetime();
  const xulDocument = doc as Document & {
    createXULElement?: (tag: string) => Element;
  };
  const frame =
    typeof xulDocument.createXULElement === "function"
      ? xulDocument.createXULElement("browser")
      : doc.createElement("iframe");
  frame.setAttribute("data-zs-role", "synthesis-workbench-frame");
  frame.setAttribute("disableglobalhistory", "true");
  frame.setAttribute("maychangeremoteness", "true");
  frame.setAttribute("flex", "1");
  frame.setAttribute("type", "content");
  frame.setAttribute("transparent", "true");
  (frame as HTMLElement).style.width = "100%";
  (frame as HTMLElement).style.height = "100%";
  (frame as HTMLElement).style.minHeight = "0";
  (frame as HTMLElement).style.border = "none";
  return frame;
}

function setSynthesisBrowserSource(frame: Element, pageUrl: string) {
  if (
    typeof HTMLIFrameElement !== "undefined" &&
    frame instanceof HTMLIFrameElement
  ) {
    frame.src = pageUrl;
    return;
  }
  frame.setAttribute("src", pageUrl);
}

function resolveFrameWindow(frame: Element | null) {
  if (!frame) {
    return null;
  }
  return (
    (frame as Element & { contentWindow?: Window | null }).contentWindow ||
    (frame as Element & { contentDocument?: Document | null }).contentDocument
      ?.defaultView ||
    null
  );
}

function writeSynthesisWorkbenchBridgeTarget(
  target: Record<string, unknown> | null | undefined,
  bridge?: SynthesisWorkbenchBridge,
) {
  if (!target) {
    return;
  }
  if (bridge) {
    target[SYNTHESIS_WORKBENCH_BRIDGE_KEY] = bridge;
    return;
  }
  delete target[SYNTHESIS_WORKBENCH_BRIDGE_KEY];
}

function installSynthesisWorkbenchBridge(runtime: SynthesisWorkbenchRuntime) {
  const frameWindow = runtime.frameWindow || resolveFrameWindow(runtime.frame);
  if (!frameWindow) {
    return false;
  }
  runtime.frameWindow = frameWindow;
  const bridge: SynthesisWorkbenchDebugBridge = {
    postMessage: async (action, payload) => {
      handleAction(runtime, {
        type: "synthesis:action",
        action,
        payload:
          payload && typeof payload === "object" && !Array.isArray(payload)
            ? payload
            : {},
      });
    },
  };
  if (citationGraphCrashJournalEnabled()) {
    bridge.recordCitationGraphCrashJournalPhase = (stage, details = {}) =>
      recordCitationGraphCrashJournalPhase(stage, details);
  }
  const directTarget = frameWindow as Window & Record<string, unknown>;
  const wrappedTarget =
    typeof (directTarget as { wrappedJSObject?: unknown }).wrappedJSObject ===
    "object"
      ? ((directTarget as { wrappedJSObject?: Record<string, unknown> })
          .wrappedJSObject as Record<string, unknown>)
      : null;
  writeSynthesisWorkbenchBridgeTarget(directTarget, bridge);
  writeSynthesisWorkbenchBridgeTarget(wrappedTarget, bridge);
  return true;
}

function clearSynthesisWorkbenchBridge(runtime: SynthesisWorkbenchRuntime) {
  const frameWindow = runtime.frameWindow || resolveFrameWindow(runtime.frame);
  if (!frameWindow) {
    return;
  }
  const directTarget = frameWindow as Window & Record<string, unknown>;
  const wrappedTarget =
    typeof (directTarget as { wrappedJSObject?: unknown }).wrappedJSObject ===
    "object"
      ? ((directTarget as { wrappedJSObject?: Record<string, unknown> })
          .wrappedJSObject as Record<string, unknown>)
      : null;
  writeSynthesisWorkbenchBridgeTarget(directTarget, undefined);
  writeSynthesisWorkbenchBridgeTarget(wrappedTarget, undefined);
}

function buildDefaultSnapshotInput(): SynthesisUiSnapshotInput {
  const libraryId = Number(
    (globalThis as any).Zotero?.Libraries?.userLibraryID || 1,
  );
  return {
    libraryId: Number.isFinite(libraryId) && libraryId > 0 ? libraryId : 1,
    storage: {
      rootState: "unbound",
    },
    preferences: {
      sourceWatchEnabled: false,
      registryAutoRebuild: false,
      graphRebuildMode: "off",
      stalenessScanEnabled: false,
      debounceMs: 0,
      startupHashCheck: false,
    },
    artifacts: [],
    deletedArtifacts: {
      rows: [],
    },
    registry: {
      rows: [],
    },
    reviews: {
      summary: {
        openCount: 0,
        indexCount: 0,
        referenceMatchingCount: 0,
        conceptCount: 0,
        topicGraphCount: 0,
      },
    },
    graph: {
      graph_hash: "",
      nodes: [],
      edges: [],
    },
  };
}

function initialSnapshotInput(input?: SynthesisUiSnapshotInput) {
  if (input) return input;
  const fallback = buildDefaultSnapshotInput();
  return prewarmedSynthesisSnapshotInput?.libraryId === fallback.libraryId
    ? prewarmedSynthesisSnapshotInput
    : fallback;
}

function buildSnapshotErrorInput(error: unknown): SynthesisUiSnapshotInput {
  const fallback = buildDefaultSnapshotInput();
  const fallbackMessage =
    error instanceof Error ? error.message : String(error || "unknown error");
  const sidecar = readSynthesisSidecarTraceSnapshot()
    .traces.flatMap((trace) => trace.events)
    .filter(
      (event) => event.boundary === "supervisor" && event.outcome === "failed",
    )
    .sort((left, right) => right.occurredAtMs - left.occurredAtMs)[0];
  const isSidecarFailure = Boolean(sidecar);
  const message = isSidecarFailure
    ? [
        `Synthesis sidecar startup failed during ${sidecar?.phase}.`,
        sidecar?.code ? `Code: ${sidecar.code}.` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : fallbackMessage;
  const diagnosticCode = isSidecarFailure
    ? "synthesis_sidecar_startup_failed"
    : "synthesis_snapshot_failed";
  return {
    ...fallback,
    sync: {
      status: "check_skipped",
      diagnostics: [
        {
          code: diagnosticCode,
          severity: "error",
          message,
        },
      ],
      allowedActions: [],
      requiresConfirmation: false,
    },
    maintenance: {
      summary: {
        status: "failed",
        pendingDirtyCount: 0,
        activeWorkerCount: 0,
        canonicalSyncPending: false,
        canonicalEpoch: 0,
        stale: [],
        missing: ["reference-sidecar:library", "citation-graph:library"],
        partial: [],
        recommendedCommands: [],
        diagnostics: [
          {
            code: diagnosticCode,
            severity: "error",
            message,
          },
        ],
      },
      backgroundJobs: [],
    },
  };
}

function snapshotForRuntime(runtime: SynthesisWorkbenchRuntime) {
  const base = runtime.snapshotInput || buildDefaultSnapshotInput();
  const surface = surfaceForTab(runtime.state.selectedTab);
  const cached = surface && cachedSurfaceInput(runtime, surface);
  const input = cached
    ? { ...base, ...cached.input, reviews: base.reviews }
    : base;
  const graph = input.graph;
  const graphLayoutFailure = selectSynthesisWorkbenchGraphLayoutFailure({
    graphHash: graph?.graph_hash,
    layoutAlgorithm: runtime.state.graph.layoutAlgorithm,
    failure: runtime.graphLayoutFailure,
  });
  const graphDiagnostics = { ...(graph?.diagnostics || {}) };
  delete graphDiagnostics.layout_failure;
  if (graphLayoutFailure) {
    graphDiagnostics.layout_failure = {
      graph_hash: graphLayoutFailure.graphHash,
      layout_algorithm: graphLayoutFailure.layoutAlgorithm,
      code: graphLayoutFailure.code,
      ...(graphLayoutFailure.mutationStatus
        ? { mutation_status: graphLayoutFailure.mutationStatus }
        : {}),
      message: graphLayoutFailure.message,
      occurred_at: graphLayoutFailure.occurredAt,
    };
  }
  return buildSynthesisUiSnapshot(
    {
      ...input,
      retrievalExplorer: runtime.retrievalExplorer,
      ...(runtime.retrievalSnapshot
        ? { retrieval: runtime.retrievalSnapshot }
        : {}),
      sidecarStatus: getSynthesisWorkbenchSidecarStatus(),
      actions: actionStatusInput(runtime),
      ...(graph
        ? {
            graph: {
              ...graph,
              layoutStatus: resolveSynthesisWorkbenchGraphLayoutStatus({
                graphHash: graph.graph_hash,
                layoutAlgorithm: runtime.state.graph.layoutAlgorithm,
                layoutStatus: graph.layoutStatus,
                failure: runtime.graphLayoutFailure,
              }),
              diagnostics: graphDiagnostics,
            },
          }
        : {}),
    },
    runtime.state,
  );
}

function mergeRuntimeSnapshotInput(
  runtime: SynthesisWorkbenchRuntime,
  patch: SynthesisUiSnapshotInput | undefined,
  surface?: SynthesisWorkbenchSurfaceName,
) {
  runtime.snapshotInput = mergeSynthesisUiSnapshotInput(
    runtime.snapshotInput || buildDefaultSnapshotInput(),
    patch,
  );
  const cached = surface && runtime.surfaceInputs[surface];
  if (cached && patch) cached.input = { ...cached.input, ...patch };
  prewarmedSynthesisSnapshotInput = runtime.snapshotInput;
}

function markSurfaceLoaded(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
  input: SynthesisUiSnapshotInput,
  libraryReadModelRevision = runtime.libraryReadModelRevision,
  queryKey = surfaceQueryKey(runtime.state, surface),
) {
  runtime.surfaceInputs[surface] = { input, queryKey };
  if (runtime.libraryReadModelRevision === libraryReadModelRevision) {
    runtime.dirtySurfaces.delete(surface);
  } else {
    runtime.dirtySurfaces.add(surface);
  }
}

function markSurfaceDirty(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
) {
  runtime.dirtySurfaces.add(surface);
  if (surface === "topics") runtime.topicPageRequest = undefined;
  if (surface === "index") {
    runtime.indexGeneration = (runtime.indexGeneration || 0) + 1;
    invalidateIndexSessions();
  }
}

function registerSynthesisWorkbenchRuntime(runtime: SynthesisWorkbenchRuntime) {
  synthesisWorkbenchRuntimes.add(runtime);
  runtime.commandProgressUnavailableRetryAt ??= 0;
  runtime.removeSidecarStatusListener = (
    sidecarStatusSubscriberOverride ?? subscribeSynthesisWorkbenchSidecarStatus
  )((status) => {
    if (runtime.cleanedUp) {
      return;
    }
    const readyTransition =
      status.lifecycle === "ready" && runtime.serviceReadiness !== "ready";
    runtime.serviceReadiness =
      status.lifecycle === "ready" ? "ready" : "not-ready";
    if (readyTransition) {
      runtime.commandProgressUnavailableRetryAt = 0;
      releaseSynthesisServiceReadinessWaiters(runtime);
      if (
        runtime.inFlightCommands.size ||
        isActiveRetrievalMaintenance(runtime.retrievalMaintenance)
      ) {
        void refreshWorkbenchCommandProgress(runtime);
      }
    }
    if (
      runtime.indexState &&
      runtime.indexState.identity !== indexIdentity(runtime)
    ) {
      markSurfaceDirty(runtime, "index");
      scheduleLibraryReadModelSurfaceRefresh(runtime, ["index"]);
    }
    void sendChrome(runtime, { refreshFromService: false });
  });
  const observe = async () => {
    if (
      runtime.cleanedUp ||
      runtime.sidecarStatusObservationRunning ||
      runtime.frameWindow?.document?.visibilityState === "hidden"
    ) {
      return;
    }
    runtime.sidecarStatusObservationRunning = true;
    try {
      await observeSynthesisWorkbenchSidecarStatus();
    } finally {
      runtime.sidecarStatusObservationRunning = false;
    }
  };
  registerBackgroundRefreshTimer({
    owner: "synthesis-sidecar-workbench-status",
    activationCondition: "Synthesis Workbench is mounted and foreground",
    scopeKey: runtime.tabId,
    allowedDataSources: ["sidecar supervisor snapshot", "sidecar health"],
    maxReadShape: "bounded lifecycle and compute-pool counters",
    requiresForegroundSurface: true,
    minimumIntervalMs: SYNTHESIS_WORKBENCH_SIDECAR_STATUS_INTERVAL_MS,
    intervalMs: SYNTHESIS_WORKBENCH_SIDECAR_STATUS_INTERVAL_MS,
  });
  runtime.sidecarStatusTimer = setInterval(
    () => void observe(),
    SYNTHESIS_WORKBENCH_SIDECAR_STATUS_INTERVAL_MS,
  );
  void observe();
}

function scheduleLibraryReadModelSurfaceRefresh(
  runtime: SynthesisWorkbenchRuntime,
  surfaces: SynthesisWorkbenchSurfaceName[],
) {
  if (runtime.libraryReadModelDirtyTimer) {
    clearTimeout(runtime.libraryReadModelDirtyTimer);
  }
  runtime.libraryReadModelDirtyTimer = globalThis.setTimeout(() => {
    runtime.libraryReadModelDirtyTimer = undefined;
    const activeSurface = surfaceForTab(runtime.state.selectedTab);
    if (!activeSurface || !surfaces.includes(activeSurface)) {
      return;
    }
    if (!surfaceNeedsServiceRefresh(runtime, activeSurface)) {
      return;
    }
    void sendSurface(runtime, activeSurface, {
      refreshFromService: true,
    });
  }, SYNTHESIS_WORKBENCH_LIBRARY_INVALIDATION_DEBOUNCE_MS);
}

export function notifySynthesisWorkbenchLibraryItemsChanged(args: {
  event: string;
  type: string;
  ids?: Array<string | number>;
  extraData?: Record<string, unknown>;
}) {
  synthesisLibraryReadModelRevision += 1;
  invalidateIndexSessions();
  const invalidatedSurfaces: SynthesisWorkbenchSurfaceName[] =
    isSynthesisLiteratureScoreInvalidationEvent(args)
      ? ["index", "topics", "home"]
      : ["index"];
  for (const runtime of synthesisWorkbenchRuntimes) {
    runtime.libraryReadModelRevision = synthesisLibraryReadModelRevision;
    invalidatedSurfaces.forEach((surface) =>
      markSurfaceDirty(runtime, surface),
    );
    scheduleLibraryReadModelSurfaceRefresh(runtime, invalidatedSurfaces);
  }
  return {
    revision: synthesisLibraryReadModelRevision,
    invalidatedRuntimes: synthesisWorkbenchRuntimes.size,
    invalidatedSurfaces,
    event: args.event,
    type: args.type,
    itemCount: args.ids?.length || 0,
  };
}

function handleSynthesisWorkbenchSidecarChanged(
  args: SynthesisWorkbenchSidecarChangeEvent,
) {
  const invalidatedSurfaces = args.invalidatedSurfaces;
  if (invalidatedSurfaces.includes("index")) invalidateIndexSessions();
  for (const runtime of synthesisWorkbenchRuntimes) {
    if (invalidatedSurfaces.includes("graph")) {
      runtime.graphGeneration += 1;
      runtime.graphWindow = undefined;
    }
    invalidatedSurfaces.forEach((surface) =>
      markSurfaceDirty(runtime, surface),
    );
    scheduleLibraryReadModelSurfaceRefresh(runtime, invalidatedSurfaces);
    void sendChrome(runtime, { refreshFromService: true }).catch((error) =>
      reportWorkbenchError(error, runtime.window),
    );
  }
  return {
    invalidatedRuntimes: synthesisWorkbenchRuntimes.size,
    invalidatedSurfaces,
    reason: args.reason,
    sourceRefs: (args.sourceRefs || []).filter(Boolean),
  };
}

registerSynthesisWorkbenchSidecarChangeListener(
  handleSynthesisWorkbenchSidecarChanged,
);

function surfaceNeedsServiceRefresh(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
) {
  return (
    (surface === "index" &&
      !runtime.snapshotInputLocked &&
      (!runtime.indexState?.windowReady ||
        !runtime.indexState.complete ||
        runtime.indexState.identity !== indexIdentity(runtime) ||
        runtime.indexState.generation !== runtime.indexGeneration)) ||
    !cachedSurfaceInput(runtime, surface) ||
    runtime.dirtySurfaces.has(surface)
  );
}

function surfaceQueryKey(
  state: SynthesisUiState,
  surface: SynthesisWorkbenchSurfaceName,
) {
  const readState = toSynthesisWorkbenchReadState(state);
  if (surface === "index")
    return JSON.stringify([
      readState.registry.scope,
      readState.registry.search,
      readState.registry.scope === "referenced"
        ? readState.registry.bindingStatus
        : readState.registry.artifactCoverage,
    ]);
  const key = surface === "review" ? "reviews" : surface;
  return JSON.stringify(readState[key as keyof typeof readState] || null);
}

function cachedSurfaceInput(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
) {
  const cached = runtime.surfaceInputs[surface];
  return cached &&
    cached.input.libraryId === runtime.snapshotInput?.libraryId &&
    cached.queryKey === surfaceQueryKey(runtime.state, surface)
    ? cached
    : undefined;
}

function findCreateTopicSynthesisWorkflow() {
  return (
    getLoadedWorkflowEntries().find(
      (entry) => entry.manifest.id === "create-topic-synthesis",
    ) || null
  );
}

function findUpdateTopicSynthesisWorkflow() {
  return (
    getLoadedWorkflowEntries().find(
      (entry) => entry.manifest.id === "update-topic-synthesis",
    ) || null
  );
}

async function hasCurrentWorkflowTopicOption(
  filter: "planned" | "updatable",
  topicId: string,
) {
  const client = await getDefaultSynthesisClient();
  const result = await client.topics.listWorkflowOptions({ filter });
  return result.options.some(
    (option) => String(option.value || "").trim() === topicId,
  );
}

function findTagBootstrapperWorkflow() {
  return (
    getLoadedWorkflowEntries().find(
      (entry) => entry.manifest.id === "tag-bootstrapper",
    ) || null
  );
}

function findRegistryItemWorkflow(workflowId: string) {
  if (workflowId !== "literature-analysis" && workflowId !== "tag-regulator") {
    throw new Error(`Unsupported registry item workflow: ${workflowId}`);
  }
  const workflow = getLoadedWorkflowEntries().find(
    (entry) => entry.manifest.id === workflowId,
  );
  if (!workflow) {
    throw new Error(
      `Cannot run ${workflowId}: workflow is not loaded. Rescan builtin workflows and try again.`,
    );
  }
  return workflow;
}

async function runCreateTopicSynthesisFromWorkbench(args: {
  hostWindow?: _ZoteroTypes.MainWindow;
  plannedTopicId?: string;
}) {
  const hostWindow = resolveWorkflowHostWindow(args.hostWindow);
  if (!hostWindow) {
    throw new Error("Cannot run synthesis: Zotero main window is unavailable.");
  }
  const workflow = findCreateTopicSynthesisWorkflow();
  if (!workflow) {
    alertWindow(
      hostWindow,
      "Cannot run synthesis: create-topic-synthesis workflow is not loaded. Rescan builtin workflows and try again.",
    );
    return;
  }
  const plannedTopicId = String(args.plannedTopicId || "").trim();
  if (
    plannedTopicId &&
    !(await hasCurrentWorkflowTopicOption("planned", plannedTopicId))
  ) {
    alertWindow(hostWindow, `Planned topic is unavailable: ${plannedTopicId}`);
    return;
  }
  await executeWorkflowFromCurrentSelection({
    win: hostWindow,
    workflow,
    requireSettingsGate: true,
    ...(plannedTopicId
      ? {
          settingsGateInitialOptions: {
            workflowParams: {
              usePlannedTopic: true,
              plannedTopicId,
            },
          },
        }
      : {}),
  });
}

async function runUpdateTopicSynthesisFromWorkbench(args: {
  hostWindow?: _ZoteroTypes.MainWindow;
  topicId: string;
  language?: string;
}) {
  const hostWindow = resolveWorkflowHostWindow(args.hostWindow);
  if (!hostWindow) {
    throw new Error(
      "Cannot update synthesis: Zotero main window is unavailable.",
    );
  }
  const workflow = findUpdateTopicSynthesisWorkflow();
  if (!workflow) {
    alertWindow(
      hostWindow,
      "Cannot update synthesis: update-topic-synthesis workflow is not loaded. Rescan builtin workflows and try again.",
    );
    return;
  }
  if (!(await hasCurrentWorkflowTopicOption("updatable", args.topicId))) {
    alertWindow(hostWindow, `Topic is unavailable for update: ${args.topicId}`);
    return;
  }
  await executeWorkflowFromCurrentSelection({
    win: hostWindow,
    workflow,
    requireSettingsGate: true,
    settingsGateInitialOptions: {
      workflowParams: {
        topicId: args.topicId,
      },
    },
  });
}

async function runTagBootstrapperFromWorkbench(args: {
  hostWindow?: _ZoteroTypes.MainWindow;
}) {
  const hostWindow = resolveWorkflowHostWindow(args.hostWindow);
  if (!hostWindow) {
    throw new Error(
      "Cannot bootstrap tags: Zotero main window is unavailable.",
    );
  }
  const workflow = findTagBootstrapperWorkflow();
  if (!workflow) {
    alertWindow(
      hostWindow,
      "Cannot bootstrap tags: tag-bootstrapper workflow is not loaded. Rescan builtin workflows and try again.",
    );
    return;
  }
  await executeWorkflowFromCurrentSelection({
    win: hostWindow,
    workflow,
    requireSettingsGate: true,
  });
}

async function runRegistryItemWorkflowFromWorkbench(
  runtime: SynthesisWorkbenchRuntime,
  args: { libraryId: number; itemKey: string; workflowId: string },
) {
  const hostWindow = await selectZoteroItem(runtime, args);
  await executeWorkflowFromCurrentSelection({
    win: hostWindow,
    workflow: findRegistryItemWorkflow(args.workflowId),
    requireSettingsGate: true,
  });
}

function postWorkbenchMessage(
  runtime: SynthesisWorkbenchRuntime,
  type: SynthesisBridgeMessageType,
  payload: unknown,
) {
  if (!runtime?.frameWindow) {
    return;
  }
  runtime.frameWindow.postMessage(
    {
      type,
      payload: withSynthesisWorkbenchI18n(payload),
    },
    "*",
  );
}

function commandArgsFromPayload(payload?: Record<string, unknown>) {
  return payload?.args && typeof payload.args === "object"
    ? (payload.args as Record<string, unknown>)
    : {};
}

function actionStatusInput(runtime: SynthesisWorkbenchRuntime) {
  return {
    inFlight: Array.from(runtime.inFlightCommands.values()),
    lastCompleted: runtime.lastCompletedCommand,
    lastFailed: runtime.lastFailedCommand,
    warnings: runtime.actionWarnings.slice(-4),
  };
}

function operationForHostCommand(
  command: SynthesisUiActionOperation["command"],
  args: Record<string, unknown>,
  status: SynthesisUiActionOperation["status"],
  message?: string,
): SynthesisUiActionOperation {
  const timestamp = new Date().toISOString();
  return {
    key: getSynthesisUiOperationKey(command, args),
    command,
    status,
    label: getSynthesisUiOperationLabel(command),
    started_at:
      status === "running" || status === "pending" ? timestamp : undefined,
    completed_at:
      status === "completed" || status === "failed" ? timestamp : undefined,
    message,
  };
}

function recordDuplicateActionWarning(
  runtime: SynthesisWorkbenchRuntime,
  operation: SynthesisUiActionOperation,
) {
  runtime.actionWarnings.push({
    ...operation,
    status: "queued",
    message: "This action is already running.",
  });
  runtime.actionWarnings = runtime.actionWarnings.slice(-6);
}

function ensureCommandProgressPolling(runtime: SynthesisWorkbenchRuntime) {
  if (runtime.commandProgressTimer) {
    return;
  }
  registerBackgroundRefreshTimer({
    owner: "synthesis-command-progress",
    activationCondition:
      "synthesis command is in flight or retrieval maintenance is active",
    scopeKey: "in-flight synthesis commands and active retrieval maintenance",
    allowedDataSources: [
      "synthesis command progress",
      "retrieval maintenance receipt",
    ],
    maxReadShape: "current command progress and retrieval maintenance receipt",
    requiresForegroundSurface: true,
    minimumIntervalMs: SYNTHESIS_WORKBENCH_COMMAND_PROGRESS_INTERVAL_MS,
    intervalMs: SYNTHESIS_WORKBENCH_COMMAND_PROGRESS_INTERVAL_MS,
  });
  runtime.commandProgressTimer = globalThis.setInterval(() => {
    if (
      !runtime.inFlightCommands.size &&
      !isActiveRetrievalMaintenance(runtime.retrievalMaintenance)
    ) {
      clearCommandProgressPolling(runtime);
      return;
    }
    void refreshWorkbenchCommandProgress(runtime);
  }, SYNTHESIS_WORKBENCH_COMMAND_PROGRESS_INTERVAL_MS);
}

function clearCommandProgressPolling(runtime: SynthesisWorkbenchRuntime) {
  if (!runtime.commandProgressTimer) {
    return;
  }
  globalThis.clearInterval(runtime.commandProgressTimer);
  runtime.commandProgressTimer = undefined;
}

function isSyncRuntimeCommand(
  command: SynthesisUiActionOperation["command"] | undefined,
) {
  return (
    command === "syncWebDavNow" ||
    command === "pauseWebDavSync" ||
    command === "resumeWebDavSync" ||
    command === "retryWebDavSync" ||
    command === "resolveWebDavSyncConflict"
  );
}

function hasInFlightSyncCommand(runtime: SynthesisWorkbenchRuntime) {
  return Array.from(runtime.inFlightCommands.values()).some((operation) =>
    isSyncRuntimeCommand(operation.command),
  );
}

async function refreshWorkbenchCommandProgress(
  runtime: SynthesisWorkbenchRuntime,
) {
  if (!runtime?.frameWindow) {
    return;
  }
  if (runtime.commandProgressSnapshotRunning) {
    return;
  }
  if (
    synthesisServiceKnownUnavailable(runtime) &&
    !runtime.snapshotInputLocked
  ) {
    return;
  }
  if (
    !runtime.snapshotInputLocked &&
    Date.now() < Number(runtime.commandProgressUnavailableRetryAt || 0)
  ) {
    return;
  }
  runtime.commandProgressSnapshotRunning = true;
  const readRevision = ++runtime.chromeReadRevision;
  try {
    if (hasInFlightSyncCommand(runtime)) {
      await sendChrome(runtime, {
        refreshFromService: true,
      });
      return;
    }
    if (runtime.inFlightCommands.size && !runtime.snapshotInputLocked) {
      const client = await getDefaultSynthesisClient();
      if (runtime.cleanedUp || synthesisServiceKnownUnavailable(runtime))
        return;
      const input = toSynthesisUiSnapshotInput(
        await client.workbench.readProgress(),
      );
      if (readRevision !== runtime.chromeReadRevision || runtime.cleanedUp) {
        return;
      }
      runtime.commandProgressUnavailableRetryAt = 0;
      mergeRuntimeSnapshotInput(runtime, input);
    }
    await sendChrome(runtime, {
      refreshFromService: false,
    });
  } catch (error) {
    if (readRevision !== runtime.chromeReadRevision || runtime.cleanedUp) {
      return;
    }
    recordSynthesisProgressUnavailability(runtime, error);
    await sendChrome(runtime, {
      refreshFromService: false,
    });
  } finally {
    runtime.commandProgressSnapshotRunning = false;
  }
}

function isTransientServiceUnavailableError(error: unknown) {
  return (
    error instanceof SynthesisClientError &&
    error.code === "unavailable" &&
    error.details?.sidecarCode === "service_unavailable"
  );
}

function recordSynthesisProgressUnavailability(
  runtime: SynthesisWorkbenchRuntime,
  error: unknown,
) {
  if (!(error instanceof SynthesisClientError) || error.code !== "unavailable")
    return false;
  runtime.commandProgressUnavailableRetryAt =
    Date.now() + synthesisUnavailableRetryMs;
  return true;
}

function runWorkbenchCommandOnce(
  runtime: SynthesisWorkbenchRuntime,
  command: SynthesisUiActionOperation["command"],
  args: Record<string, unknown>,
  run: () => Promise<unknown>,
  options: { refreshFromService?: boolean; deferStart?: boolean } = {},
) {
  const operation = operationForHostCommand(command, args, "running");
  if (runtime.inFlightCommands.has(operation.key)) {
    recordDuplicateActionWarning(runtime, operation);
    void sendChrome(runtime, {
      refreshFromService: false,
    });
    return;
  }
  runtime.inFlightCommands.set(operation.key, operation);
  void sendChrome(runtime, {
    refreshFromService: isSyncRuntimeCommand(command),
  });
  ensureCommandProgressPolling(runtime);
  let commandSucceeded = false;
  const start = () =>
    run()
      .then(() => {
        if (runtime.cleanedUp) return;
        commandSucceeded = true;
        runtime.lastCompletedCommand = {
          ...operation,
          status: "completed",
          completed_at: new Date().toISOString(),
        };
        runtime.lastFailedCommand = undefined;
      })
      .catch((error) => {
        if (runtime.cleanedUp) return;
        const message =
          error instanceof Error
            ? error.message
            : String(error || "unknown error");
        runtime.lastFailedCommand = {
          ...operation,
          status: "failed",
          completed_at: new Date().toISOString(),
          message,
        };
        reportWorkbenchError(error, runtime.window);
      })
      .finally(() => {
        runtime.inFlightCommands.delete(operation.key);
        if (
          !runtime.inFlightCommands.size &&
          !isActiveRetrievalMaintenance(runtime.retrievalMaintenance)
        ) {
          clearCommandProgressPolling(runtime);
        }
        if (runtime.cleanedUp) return;
        void sendChrome(runtime, {
          refreshFromService: options.refreshFromService !== false,
        });
        const invalidatedSurfaces = surfacesInvalidatedByCommand(command);
        invalidatedSurfaces.forEach((surface) =>
          markSurfaceDirty(runtime, surface),
        );
        const activeSurface = surfaceForTab(runtime.state.selectedTab);
        const activeSurfaceRefresh =
          activeSurface && invalidatedSurfaces.includes(activeSurface)
            ? sendSurface(runtime, activeSurface, {
                refreshFromService: options.refreshFromService !== false,
              })
            : Promise.resolve();
        if (
          commandSucceeded &&
          isCitationGraphCacheCommand(command) &&
          activeSurface === "graph"
        ) {
          void activeSurfaceRefresh
            .then(() => refreshGraphLayoutIfNeeded(runtime))
            .catch((error) => reportWorkbenchError(error, runtime.window));
        }
      });
  if (options.deferStart) {
    globalThis.setTimeout(() => void start(), 0);
    return;
  }
  void start();
}

function isCitationGraphCacheCommand(
  command: SynthesisUiActionOperation["command"],
) {
  return (
    command === "rebuildCitationGraphCacheNow" ||
    command === "refreshCitationGraphCacheIncrementalNow" ||
    command === "retryCitationGraphCacheRebuild"
  );
}

async function observePublicMaintenanceOperation(
  runtime: SynthesisWorkbenchRuntime,
  client: {
    maintenance: {
      getOperation(
        request: SynthesisPublicMaintenanceOperationRequest,
      ): Promise<SynthesisPublicMaintenanceOperation>;
    };
  },
  accepted: SynthesisPublicMaintenanceOperation,
  options: {
    deadlineMs?: number;
  } = {},
): Promise<SynthesisJsonObject> {
  let operation = accepted;
  const deadline = Date.now() + (options.deadlineMs ?? 31 * 60_000);
  while (operation.status === "pending" || operation.status === "running") {
    if (runtime.cleanedUp) {
      throw new Error(
        `Stopped observing Synthesis maintenance operation ${operation.operation_id}.`,
      );
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `Synthesis maintenance operation ${operation.operation_id} is still running after the observer deadline.`,
      );
    }
    if (synthesisServiceKnownUnavailable(runtime)) {
      await waitForSynthesisServiceReadyOrTimeout(
        runtime,
        Math.min(250, deadline - Date.now()),
      );
      continue;
    }
    await waitForSynthesisServiceReadyOrTimeout(
      runtime,
      Math.min(250, deadline - Date.now()),
    );
    if (runtime.cleanedUp) {
      throw new Error(
        `Stopped observing Synthesis maintenance operation ${operation.operation_id}.`,
      );
    }
    if (synthesisServiceKnownUnavailable(runtime) || Date.now() >= deadline) {
      continue;
    }
    try {
      operation = await client.maintenance.getOperation({
        operation_id: operation.operation_id,
      });
    } catch (error) {
      if (isTransientServiceUnavailableError(error)) {
        await waitForSynthesisServiceReadyOrTimeout(
          runtime,
          Math.min(synthesisUnavailableRetryMs, deadline - Date.now()),
        );
        continue;
      }
      throw error;
    }
  }
  if (operation.status === "completed") {
    return operation.receipt && typeof operation.receipt === "object"
      ? (operation.receipt as SynthesisJsonObject)
      : {};
  }
  if (operation.receipt && typeof operation.receipt === "object") {
    failOnDiagnostic(operation.receipt, operation.operation_id);
    failOnSyncFailureState(operation.receipt);
  }
  throw new Error(
    `Synthesis maintenance operation ${operation.operation_id} ended with ${operation.status}.`,
  );
}

// ---------------------------------------------------------------------------
// Retrieval (optional semantic enhancement) host integration
// ---------------------------------------------------------------------------

type SynthesisRetrievalPorts = {
  settings: ReturnType<typeof createSynthesisEmbeddingSettingsPort>;
  retrieval: ReturnType<typeof createNativeSynthesisRetrievalPort>;
};

let synthesisRetrievalPorts: SynthesisRetrievalPorts | undefined;

function getSynthesisRetrievalPorts(): SynthesisRetrievalPorts {
  return (synthesisRetrievalPorts ??= {
    settings: createSynthesisEmbeddingSettingsPort(),
    retrieval: createNativeSynthesisRetrievalPort({
      // The Workbench can open before the sidecar is ready, so the first read
      // waits for the idempotent production start instead of failing.
      recoverReadyConnection: async () => {
        await startDefaultSynthesisProductionOwner();
      },
    }),
  });
}

export function setSynthesisRetrievalPortsForTests(
  ports: {
    settings?: Partial<SynthesisRetrievalPorts["settings"]>;
    retrieval?: Partial<SynthesisRetrievalPorts["retrieval"]>;
  } | null,
) {
  synthesisRetrievalPorts = ports
    ? {
        settings: {
          ...createSynthesisEmbeddingSettingsPort(),
          ...ports.settings,
        },
        retrieval: {
          ...createNativeSynthesisRetrievalPort(),
          ...ports.retrieval,
        },
      }
    : undefined;
}

function retrievalRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function retrievalString(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/**
 * Canonical paper reference "libraryId:itemKey" to the portable host ref the
 * native retrieval port expects; the exact format the Library adapter emits.
 */
function canonicalPortablePaperRef(
  value: unknown,
): { libraryId: number; key: string } | null {
  const match = retrievalString(value).match(/^(\d+):(.+)$/);
  if (!match) return null;
  const libraryId = Number(match[1]);
  const key = match[2].trim();
  if (!Number.isInteger(libraryId) || libraryId <= 0 || !key) return null;
  return { libraryId, key };
}

function retrievalMaintenanceRequest(
  args: Record<string, unknown>,
): SynthesisRetrievalMaintenanceRequest | null {
  const identity = args.identity;
  const scope = args.scope;
  if (
    !identity ||
    typeof identity !== "object" ||
    !scope ||
    typeof scope !== "object"
  ) {
    return null;
  }
  return {
    identity: identity as SynthesisRetrievalMaintenanceRequest["identity"],
    scope: personalRetrievalScope(
      scope as SynthesisRetrievalMaintenanceRequest["scope"],
    ),
  };
}

function createRetrievalConnectionId(): string {
  const cryptoObject = (
    globalThis as { crypto?: { randomUUID?: () => string } }
  ).crypto;
  if (cryptoObject?.randomUUID) {
    return cryptoObject.randomUUID();
  }
  return (
    "embedding-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 8)
  );
}

async function refreshRetrievalMaintenance(
  runtime: SynthesisWorkbenchRuntime,
): Promise<void> {
  const operation = runtime.retrievalMaintenance;
  if (!isActiveRetrievalMaintenance(operation)) return;
  try {
    const { retrieval } = getSynthesisRetrievalPorts();
    const refreshed = await retrieval.getOperation({
      operation_id: operation.operation_id,
    });
    if (runtime.retrievalMaintenance === operation) {
      runtime.retrievalMaintenance = refreshed;
    }
  } catch {
    // Keep the last observed operation; the next refresh retries.
  }
}

/** A retrieval receipt that still owns work the Workbench has to observe. */
function isActiveRetrievalMaintenance(
  operation: SynthesisPublicMaintenanceOperation | null | undefined,
): operation is SynthesisPublicMaintenanceOperation {
  return (
    operation?.status === "running" ||
    (operation?.status === "pending" &&
      operation.phase !== "continuation_required")
  );
}

/**
 * Retrieval refresh is bounded to the Home surface and to an in-flight index
 * operation, so unrelated high-frequency snapshots never issue the read.
 */
function shouldRefreshRetrieval(runtime: SynthesisWorkbenchRuntime): boolean {
  if (
    runtime.state.selectedTab === "overview" ||
    runtime.state.selectedTab === "retrieval"
  )
    return true;
  const operation = runtime.retrievalMaintenance;
  return Boolean(
    operation &&
    (operation.status === "pending" || operation.status === "running"),
  );
}

async function readRetrievalExplorer(
  runtime: SynthesisWorkbenchRuntime,
  operation: keyof SynthesisWorkbenchRetrievalExplorer,
  args: Record<string, unknown>,
) {
  if (runtime.state.selectedTab !== "retrieval") return;
  const { requestId, ...input } = args;
  if (
    typeof requestId !== "number" ||
    !Number.isSafeInteger(requestId) ||
    requestId <= 0
  )
    return;
  const explorer = (runtime.retrievalExplorer ??= {});
  const owner = JSON.stringify(input);
  const previous =
    explorer[operation]?.owner === owner
      ? explorer[operation]?.result
      : undefined;
  const loading = {
    owner,
    requestId,
    status: "loading" as const,
    result: previous,
  };
  explorer[operation] = loading;
  const publish = () => {
    if (runtime.state.selectedTab === "retrieval" && !runtime.cleanedUp) {
      postWorkbenchMessage(
        runtime,
        "synthesis:chrome",
        snapshotForRuntime(runtime),
      );
    }
  };
  publish();
  try {
    const request = rebuildSynthesisRetrievalExplorerRequest({
      ...input,
      operation,
    });
    const result =
      await getSynthesisRetrievalPorts().retrieval.explore(request);
    if (explorer[operation] !== loading || runtime.cleanedUp) return;
    const items = (globalThis as { Zotero?: typeof Zotero }).Zotero?.Items;
    for (const row of result.rows) {
      if (!row.itemRef || row.title !== row.identity) continue;
      try {
        const item = await items?.getByLibraryAndKeyAsync?.(
          row.itemRef.libraryId,
          row.itemRef.key,
        );
        const title = item && item.getField("title");
        if (typeof title === "string" && title.trim())
          row.title = title.slice(0, 1024);
      } catch {
        // The optional display title can disappear after verification.
      }
      if (explorer[operation] !== loading || runtime.cleanedUp) return;
    }
    explorer[operation] = { owner, requestId, status: "ready", result };
  } catch (error) {
    if (explorer[operation] !== loading || runtime.cleanedUp) return;
    const reason =
      error instanceof SynthesisClientError
        ? [
            error.details?.sidecarReason,
            error.details?.reason,
            error.details?.sidecarCode,
            error.code === "internal" &&
            Array.isArray(error.details?.violations)
              ? "protocol_result_invalid"
              : error.code,
          ].find(
            (value): value is string =>
              typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value),
          )
        : undefined;
    explorer[operation] = {
      owner,
      requestId,
      status: "error",
      result: previous,
      error: reason ?? "retrieval_unavailable",
    };
  }
  publish();
}

/**
 * Aggregates native retrieval state with the Host-owned nonsecret settings and
 * the latest public maintenance operation. Host settings are authoritative for
 * "enabled", the saved pending identity (only after a synthetic test supplied
 * actual dimensions) and the saved pending scope, so a save is visible before
 * publication. A failed getState keeps the previous Home retrieval state and
 * never starts index work.
 */
const EMPTY_RETRIEVAL_STATE: SynthesisRetrievalState = {
  enabled: false,
  status: "missing",
  activeIdentity: null,
  pendingIdentity: null,
  activeScope: null,
  pendingScope: null,
  publication: null,
  progress: {
    completedGroups: 0,
    totalGroups: 0,
    completedFragments: 0,
    failedGroups: 0,
    missingGroups: 0,
  },
  updatedAt: null,
  issues: [],
};

function projectEmbeddingPerformanceDisplay(
  test: SynthesisEmbeddingPrefsStatus["connectionTests"][string],
) {
  const performance = test.performance;
  if (!performance || !test.max_concurrency) return undefined;

  const measurementsArgs = {
    first: performance.firstQuery.latencyMs,
    firstSuccess: performance.firstQuery.successCount,
    warm: performance.warmQuery.latencyMs,
    warmSuccess: performance.warmQuery.successCount,
    pairOne: performance.pairRounds[0]?.latencyMs ?? 0,
    pairOneSuccess: performance.pairRounds[0]?.successCount ?? 0,
    pairTwo: performance.pairRounds[1]?.latencyMs ?? 0,
    pairTwoSuccess: performance.pairRounds[1]?.successCount ?? 0,
    slowest: performance.slowestPairMs,
    documents: performance.documentBatch.latencyMs,
    documentSuccess: performance.documentBatch.successCount,
    tested: test.tested_at,
  };
  const messages: Record<string, [string, string]> = {
    embedding_probe_cold_query_slow: [
      "synthesis-retrieval-performance-first-slow",
      "First query exceeded 15 s",
    ],
    embedding_probe_warm_query_slow: [
      "synthesis-retrieval-performance-warm-slow",
      "Warm query exceeded 2 s",
    ],
    embedding_probe_pair_slow: [
      "synthesis-retrieval-performance-pair-slow",
      "Concurrent pair exceeded 4 s",
    ],
    embedding_probe_pair_failed: [
      "synthesis-retrieval-performance-pair-failed",
      "Concurrent pair had failed requests",
    ],
    embedding_probe_document_batch_slow: [
      "synthesis-retrieval-performance-batch-slow",
      "8-document batch exceeded 8 s",
    ],
  };

  return {
    capacity: getStringOrFallback(
      "synthesis-retrieval-performance-capacity",
      `Tested capacity: ${test.max_concurrency} concurrent requests`,
      { args: { capacity: test.max_concurrency } },
    ),
    measurements: getStringOrFallback(
      "synthesis-retrieval-performance-measurements",
      `First ${measurementsArgs.first} ms (${measurementsArgs.firstSuccess}/1); warm ${measurementsArgs.warm} ms (${measurementsArgs.warmSuccess}/1); pairs ${measurementsArgs.pairOne} ms (${measurementsArgs.pairOneSuccess}/2), ${measurementsArgs.pairTwo} ms (${measurementsArgs.pairTwoSuccess}/2), slowest ${measurementsArgs.slowest} ms; 8 documents ${measurementsArgs.documents} ms (${measurementsArgs.documentSuccess}/8); tested ${measurementsArgs.tested}`,
      { args: measurementsArgs },
    ),
    reliability: localize(
      "synthesis-retrieval-performance-reliability",
      "Synthetic results are estimates; live latency and service load may vary.",
    ),
    warnings: test.diagnostics.flatMap((diagnostic) => {
      const message = messages[diagnostic.code];
      return message ? [localize(message[0], message[1])] : [];
    }),
  };
}

/**
 * Assembles the Home retrieval snapshot from the Host settings and the native
 * state. A failed native read keeps the previously loaded native facts, and
 * with nothing to keep it still publishes the Host settings plus a bounded
 * `vector_unavailable` issue, so first-time configuration stays possible while
 * the index owner is unavailable. Nothing here starts index work.
 */
export function projectRetrievalSnapshot(args: {
  prefs: SynthesisEmbeddingPrefsStatus;
  native: SynthesisRetrievalState | null;
  previous: SynthesisWorkbenchRetrievalSnapshot | null;
  pendingIdentity: SynthesisEncodingIdentity | null;
  maintenance: SynthesisPublicMaintenanceOperation | null;
}): SynthesisWorkbenchRetrievalSnapshot {
  const state: SynthesisRetrievalState =
    args.native ??
    (args.previous
      ? {
          enabled: args.previous.enabled,
          status: args.previous.status,
          activeIdentity: args.previous.activeIdentity ?? null,
          pendingIdentity: args.previous.pendingIdentity ?? null,
          activeScope: args.previous.activeScope ?? null,
          pendingScope: args.previous.pendingScope ?? null,
          publication: args.previous.publication,
          progress: args.previous.progress,
          updatedAt: args.previous.updatedAt,
          issues: args.previous.issues,
        }
      : {
          ...EMPTY_RETRIEVAL_STATE,
          issues: [
            { code: "vector_unavailable", sourceKind: null, affectedCount: 0 },
          ],
        });
  const selected = new Set([
    args.prefs.primaryConnectionId,
    ...args.prefs.fallbackConnectionIds,
  ]);
  const compatible = args.prefs.connections.filter(
    (connection) =>
      selected.has(connection.id) &&
      state.activeIdentity &&
      isSynthesisEmbeddingConnectionCompatible(
        {
          ...connection,
          dimensions:
            connection.dimensions ??
            args.prefs.connectionTests[connection.id]?.dimensions,
        },
        state.activeIdentity,
      ),
  );
  const tested = compatible.some(
    (connection) => args.prefs.connectionTests[connection.id]?.ok,
  );
  const libraryNames: Record<string, string> = {};
  const libraries = (globalThis as { Zotero?: typeof Zotero }).Zotero
    ?.Libraries;
  for (const id of new Set([
    ...(state.activeScope?.libraryIds ?? []),
    ...(args.prefs.pendingScope?.libraryIds ?? []),
  ])) {
    const library = libraries?.get?.(id);
    if (library && library.name) libraryNames[id] = library.name;
  }
  return {
    ...state,
    libraryNames,
    stateReadFailed: !args.native,
    queryServiceStatus: !args.prefs.enabled
      ? "unavailable"
      : !args.native || !state.activeIdentity
        ? "unverified"
        : !args.native.enabled || !compatible.length
          ? "unavailable"
          : tested
            ? "available"
            : "unverified",
    enabled: args.prefs.enabled,
    pendingIdentity: args.pendingIdentity,
    pendingScope: args.prefs.pendingScope,
    connections: args.prefs.connections.map((connection) => ({
      ...connection,
      id: connection.id,
      name: connection.name,
      protocol: connection.protocol,
      baseUrl: connection.baseUrl,
      modelId: connection.modelId,
      queryPrefix: connection.queryPrefix,
      documentPrefix: connection.documentPrefix,
      dimensions:
        connection.dimensions ??
        args.prefs.connectionTests[connection.id]?.dimensions,
      tested: args.prefs.connectionTests[connection.id]?.ok === true,
      ...(args.prefs.connectionTests[connection.id]?.ok &&
      args.prefs.connectionTests[connection.id]?.configuration_key &&
      args.prefs.connectionTests[connection.id]?.performance &&
      Number.isFinite(
        Date.parse(args.prefs.connectionTests[connection.id]?.tested_at || ""),
      )
        ? {
            maxConcurrency:
              args.prefs.connectionTests[connection.id]?.max_concurrency,
            performanceTestedAt:
              args.prefs.connectionTests[connection.id]?.tested_at,
            performanceDiagnostics: args.prefs.connectionTests[
              connection.id
            ]?.diagnostics.filter((entry) => entry.severity === "warning"),
            performance: args.prefs.connectionTests[connection.id]?.performance,
            performanceDisplay: projectEmbeddingPerformanceDisplay(
              args.prefs.connectionTests[connection.id]!,
            ),
          }
        : {}),
    })),
    primaryConnectionId: args.prefs.primaryConnectionId,
    fallbackConnectionIds: args.prefs.fallbackConnectionIds,
    maintenance: args.maintenance,
  };
}

async function refreshRetrievalSnapshot(
  runtime: SynthesisWorkbenchRuntime,
): Promise<void> {
  const { settings, retrieval } = getSynthesisRetrievalPorts();
  const prefs = settings.get();
  let native: SynthesisRetrievalState | null = null;
  let durable: SynthesisPublicMaintenanceOperation | null | undefined;
  const observedOperation = runtime.retrievalMaintenance;
  try {
    native = await retrieval.getState();
    durable = native.maintenance;
  } catch {
    native = null;
  }
  if (durable === undefined) {
    // Sidecars that do not publish the receipt in the state read stay
    // observable through the operation read.
    await refreshRetrievalMaintenance(runtime);
  } else if (runtime.retrievalMaintenance === observedOperation) {
    runtime.retrievalMaintenance = durable ?? undefined;
  }
  runtime.retrievalSnapshot = projectRetrievalSnapshot({
    prefs,
    native,
    previous: runtime.retrievalSnapshot ?? null,
    pendingIdentity: prefs.primaryConnectionId
      ? getSynthesisEmbeddingConnectionIdentity(prefs.primaryConnectionId)
      : null,
    maintenance: runtime.retrievalMaintenance ?? null,
  });
  if (isActiveRetrievalMaintenance(runtime.retrievalMaintenance)) {
    ensureCommandProgressPolling(runtime);
  }
}

async function runRetrievalMaintenance(
  runtime: SynthesisWorkbenchRuntime,
  kind: "build" | "rebuild" | "update",
  request: SynthesisRetrievalMaintenanceRequest,
): Promise<void> {
  const { retrieval } = getSynthesisRetrievalPorts();
  const accepted =
    kind === "build"
      ? await retrieval.build(request)
      : kind === "rebuild"
        ? await retrieval.rebuild(request)
        : await retrieval.update(request);
  // The sidecar owns the accepted receipt and keeps the work alive past the
  // command, so the Workbench observes the durable receipt instead of
  // blocking on the operation.
  runtime.retrievalMaintenance = accepted;
  ensureCommandProgressPolling(runtime);
}

/**
 * Cleanup is the post-publication required tail and the candidate-Discovery
 * recovery route; it reuses the same public maintenance operation lifecycle.
 */
async function runRetrievalCleanup(
  runtime: SynthesisWorkbenchRuntime,
): Promise<void> {
  const { retrieval } = getSynthesisRetrievalPorts();
  const accepted = await retrieval.cleanup();
  runtime.retrievalMaintenance = accepted;
  await observePublicMaintenanceOperation(
    runtime,
    {
      maintenance: {
        getOperation: (operation) => retrieval.getOperation(operation),
      },
    },
    accepted,
  );
}

async function controlRetrievalOperation(
  runtime: SynthesisWorkbenchRuntime,
  action: "cancel" | "retry" | "continue",
  operationId: string,
  retryKey?: string,
): Promise<void> {
  const { retrieval } = getSynthesisRetrievalPorts();
  const request: SynthesisPublicMaintenanceOperationControlRequest =
    action === "retry"
      ? {
          action: "retry",
          operation_id: operationId,
          retry_key: retryKey || operationId + ":" + Date.now().toString(36),
        }
      : { action, operation_id: operationId };
  runtime.retrievalMaintenance = await retrieval.controlOperation(request);
  if (isActiveRetrievalMaintenance(runtime.retrievalMaintenance)) {
    ensureCommandProgressPolling(runtime);
  }
}

function failOnDiagnostic<T>(result: T, operationId?: string): T {
  if (!result || typeof result !== "object") {
    return result;
  }
  const row = result as Record<string, unknown>;
  const diagnostic = "diagnostic" in result && row.diagnostic;
  if (diagnostic && typeof diagnostic === "object") {
    const diagnosticRow = diagnostic as Record<string, unknown>;
    throw new Error(
      String(diagnosticRow.message || diagnosticRow.code || "Action failed."),
    );
  }
  const maintenanceFailure =
    row.schema === "synthesis.maintenance_receipt.v1" &&
    row.outcome === "failed";
  if (
    ("ok" in result && row.ok === false) ||
    maintenanceFailure ||
    operationId
  ) {
    const diagnostics = [
      ...("diagnostics" in result && Array.isArray(row.diagnostics)
        ? row.diagnostics
        : []),
      ...("warnings" in result && Array.isArray(row.warnings)
        ? row.warnings
        : []),
    ];
    const firstDiagnostic = diagnostics.find(
      (entry) =>
        typeof entry === "string" ||
        (entry !== null && typeof entry === "object"),
    );
    const message =
      firstDiagnostic && typeof firstDiagnostic === "object"
        ? (firstDiagnostic as Record<string, unknown>).message ||
          (firstDiagnostic as Record<string, unknown>).code
        : firstDiagnostic;
    const code = String(
      message || row.status || row.queue_state || "Action failed.",
    );
    throw new Error(operationId ? `${code} [${operationId}]` : code);
  }
  return result;
}

function syncStateString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function firstSyncDiagnosticMessage(
  diagnostics: unknown[],
  fallback = "Sync failed.",
) {
  const row = diagnostics.find(
    (entry) => entry && typeof entry === "object",
  ) as Record<string, unknown> | undefined;
  if (!row) {
    return fallback;
  }
  const code = syncStateString(row.code);
  const message = syncStateString(row.message);
  if (code && message) {
    return `${code}: ${message}`;
  }
  return message || code || fallback;
}

function failOnSyncFailureState<T>(result: T): T {
  if (!result || typeof result !== "object") {
    return result;
  }
  const row = result as Record<string, unknown>;
  const queueState = syncStateString(row.queue_state);
  const lastRun =
    row.last_run && typeof row.last_run === "object"
      ? (row.last_run as Record<string, unknown>)
      : {};
  const lastRunStatus = syncStateString(lastRun.status);
  const failed =
    queueState === "failed_retryable" ||
    queueState === "failed_permanent" ||
    lastRunStatus === "failed_retryable" ||
    lastRunStatus === "failed_permanent";
  if (!failed) {
    return result;
  }
  const diagnostics = [
    ...(Array.isArray(row.diagnostics) ? row.diagnostics : []),
    ...(Array.isArray(lastRun.diagnostics) ? lastRun.diagnostics : []),
  ];
  throw new Error(firstSyncDiagnosticMessage(diagnostics));
}

async function sendSnapshot(
  runtime: SynthesisWorkbenchRuntime,
  messageType: Extract<
    SynthesisBridgeMessageType,
    "synthesis:init" | "synthesis:snapshot"
  >,
  _options: { refreshFromService?: boolean } = {},
) {
  if (!runtime?.frameWindow) {
    return;
  }
  if (!runtime.snapshotInput) {
    runtime.snapshotInput = buildDefaultSnapshotInput();
  }
  postWorkbenchMessage(runtime, messageType, snapshotForRuntime(runtime));
}

async function sendChrome(
  runtime: SynthesisWorkbenchRuntime,
  options: { refreshFromService?: boolean } = {},
) {
  const refreshFromService = options.refreshFromService !== false;
  if (runtime.inFlightChromeRefresh) {
    runtime.queuedChromeRefresh = true;
    runtime.queuedServiceChromeRefresh =
      runtime.queuedServiceChromeRefresh || refreshFromService;
    return runtime.inFlightChromeRefresh;
  }

  const perform = async (nextRefreshFromService: boolean) => {
    if (!runtime?.frameWindow) {
      return;
    }
    const readRevision =
      nextRefreshFromService && !runtime.snapshotInputLocked
        ? ++runtime.chromeReadRevision
        : runtime.chromeReadRevision;
    // Retrieval is refreshed independently of the service read so switching to
    // Home (refreshFromService: false) still shows saved configuration.
    const retrievalRefresh = shouldRefreshRetrieval(runtime)
      ? refreshRetrievalSnapshot(runtime)
      : undefined;
    if (nextRefreshFromService && !runtime.snapshotInputLocked) {
      const client = await getDefaultSynthesisClient();
      if (runtime.cleanedUp || readRevision !== runtime.chromeReadRevision)
        return;
      const readInput = client.workbench
        .readChrome({
          state: toSynthesisWorkbenchReadState(runtime.state),
        })
        .then(toSynthesisUiSnapshotInput)
        .catch((error) => {
          if (
            readRevision === runtime.chromeReadRevision &&
            !runtime.cleanedUp &&
            runtime.inFlightCommands.size &&
            recordSynthesisProgressUnavailability(runtime, error)
          ) {
            return runtime.snapshotInput || buildSnapshotErrorInput(error);
          }
          return buildSnapshotErrorInput(error);
        });
      const input = retrievalRefresh
        ? (await Promise.all([readInput, retrievalRefresh]))[0]
        : await readInput;
      if (readRevision !== runtime.chromeReadRevision || runtime.cleanedUp) {
        return;
      }
      mergeRuntimeSnapshotInput(runtime, input);
    } else if (retrievalRefresh) {
      await retrievalRefresh;
      if (readRevision !== runtime.chromeReadRevision || runtime.cleanedUp) {
        return;
      }
    }
    if (readRevision !== runtime.chromeReadRevision || runtime.cleanedUp) {
      return;
    }
    postWorkbenchMessage(
      runtime,
      "synthesis:chrome",
      snapshotForRuntime(runtime),
    );
  };

  const run = (async () => {
    let nextRefreshFromService = refreshFromService;
    for (;;) {
      runtime.queuedChromeRefresh = false;
      runtime.queuedServiceChromeRefresh = false;
      await perform(nextRefreshFromService);
      if (runtime.cleanedUp || !runtime.queuedChromeRefresh) {
        return;
      }
      nextRefreshFromService = Boolean(runtime.queuedServiceChromeRefresh);
    }
  })();
  runtime.inFlightChromeRefresh = run;
  try {
    await run;
  } finally {
    if (runtime.inFlightChromeRefresh === run) {
      runtime.inFlightChromeRefresh = undefined;
    }
  }
}

function graphPageNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : fallback;
}

function mergeGraphPageInput(
  runtime: SynthesisWorkbenchRuntime,
  input: SynthesisUiSnapshotInput,
  generation: number,
  kind: "page" | "slice" = "page",
) {
  const graph = input.graph;
  const page = graph?.page;
  if (!graph || !page || generation !== runtime.graphGeneration) {
    return false;
  }
  const graphHash = String(graph.graph_hash || "").trim();
  const querySignature = String(page.querySignature || "").trim();
  if (!graphHash || !querySignature || !runtime.graphWindow) {
    return false;
  }
  const hoverNodeIds = new Set(
    (graph.hoverOnlyNodes || []).map((node) => node.id),
  );
  const hoverEdgeIds = new Set(
    (graph.hoverOnlyEdges || []).map((edge) => edge.id),
  );
  const patch = {
    generation,
    graphHash,
    querySignature,
    nodes: (graph.nodes || []).filter(
      (node) => node.visibility !== "hover_only" && !hoverNodeIds.has(node.id),
    ),
    edges: (graph.edges || []).filter(
      (edge) => edge.visibility !== "hover_only" && !hoverEdgeIds.has(edge.id),
    ),
    hoverOnlyNodes: graph.hoverOnlyNodes || [],
    hoverOnlyEdges: graph.hoverOnlyEdges || [],
    nextCursor: String(page.nextCursor || "").trim() || undefined,
    hasMore: Boolean(page.hasMore),
    totalNodes: graphPageNumber(page.totalNodes),
    totalEdges: graphPageNumber(page.totalEdges),
    totalHoverNodes: graphPageNumber(page.totalHoverNodes),
    totalHoverEdges: graphPageNumber(page.totalHoverEdges),
  };
  const merged =
    kind === "slice"
      ? mergeSynthesisCitationGraphSlice(runtime.graphWindow, patch)
      : mergeSynthesisCitationGraphPage(runtime.graphWindow, patch);
  if (!merged.accepted) {
    return false;
  }
  runtime.graphWindow = merged.window;
  graph.nodes = [...merged.window.nodes, ...merged.window.hoverOnlyNodes];
  graph.edges = [...merged.window.edges, ...merged.window.hoverOnlyEdges];
  graph.hoverOnlyNodes = [...merged.window.hoverOnlyNodes];
  graph.hoverOnlyEdges = [...merged.window.hoverOnlyEdges];
  graph.page = {
    ...page,
    nextCursor: merged.window.nextCursor || "",
    hasMore: merged.window.hasMore,
    totalNodes: merged.window.totalNodes,
    totalEdges: merged.window.totalEdges,
    totalHoverNodes: merged.window.totalHoverNodes,
    totalHoverEdges: merged.window.totalHoverEdges,
    returnedNodes: merged.addedNodes,
    returnedEdges: merged.addedEdges,
    querySignature: merged.window.querySignature || "",
    windowStatus: merged.window.status,
  };
  return true;
}

function graphWindowError(error: unknown) {
  const details =
    error && typeof error === "object" && "details" in error
      ? (error as { details?: Record<string, unknown> }).details
      : undefined;
  return {
    code: String(details?.sidecarCode || "surface_refresh_failed"),
    reason: String(
      details?.sidecarReason ||
        (error instanceof Error ? error.message : error || ""),
    ).slice(0, 160),
  };
}

function publishGraphPage(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  if (!runtime.frameWindow || !runtime.snapshotInput) return;
  const graph = runtime.surfaceInputs.graph?.input.graph;
  if (graph?.page && runtime.graphWindow) {
    graph.page = {
      ...graph.page,
      windowStatus: runtime.graphWindow.status,
      error: runtime.graphWindow.error,
    };
  }
  postWorkbenchMessage(runtime, "synthesis:graph-page", {
    surface: "graph",
    request,
    requestId: request.requestId,
    generation: runtime.graphGeneration,
    snapshot: snapshotForRuntime(runtime),
  });
}

async function loadGraphContinuationPages(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
  generation: number,
) {
  if (runtime.graphPageLoop) return runtime.graphPageLoop;
  const loop = (async () => {
    while (
      !runtime.cleanedUp &&
      generation === runtime.graphGeneration &&
      isLatestSurfaceRefreshRequest(runtime, request) &&
      isActiveSurface(runtime, "graph") &&
      runtime.graphWindow?.status === "loading" &&
      runtime.graphWindow.hasMore
    ) {
      const cursor = runtime.graphWindow.nextCursor;
      const graphHash = runtime.graphWindow.graphHash;
      if (!cursor || !graphHash) break;
      try {
        const client = await getDefaultSynthesisClient();
        const input = toSynthesisUiSnapshotInput(
          await client.workbench.readSurface({
            surface: "graph",
            state: toSynthesisWorkbenchReadState(runtime.state, {
              graphWindowCursor: cursor,
              expectedGraphHash: graphHash,
            }),
          }),
        );
        if (
          !isLatestSurfaceRefreshRequest(runtime, request) ||
          !isActiveSurface(runtime, "graph") ||
          generation !== runtime.graphGeneration ||
          !mergeGraphPageInput(runtime, input, generation)
        ) {
          break;
        }
        mergeRuntimeSnapshotInput(runtime, input, "graph");
        publishGraphPage(runtime, request);
        await yieldToEventLoop();
      } catch (error) {
        if (generation !== runtime.graphGeneration || !runtime.graphWindow) {
          break;
        }
        const failure = graphWindowError(error);
        runtime.graphWindow = failSynthesisCitationGraphWindow(
          runtime.graphWindow,
          failure.code,
          failure.reason,
        );
        if (runtime.snapshotInput?.graph?.page) {
          runtime.snapshotInput.graph.page = {
            ...runtime.snapshotInput.graph.page,
            windowStatus: "failed",
            error: failure,
          };
        }
        publishGraphPage(runtime, request);
        break;
      }
    }
  })();
  runtime.graphPageLoop = loop;
  try {
    await loop;
  } finally {
    if (runtime.graphPageLoop === loop) runtime.graphPageLoop = undefined;
  }
}

function currentGraphSurfaceRequest(
  runtime: SynthesisWorkbenchRuntime,
): SurfaceRefreshRequestMeta | undefined {
  return currentSurfaceRequest(runtime, "graph");
}

async function expandGraphNeighborhood(
  runtime: SynthesisWorkbenchRuntime,
  payload: Record<string, unknown>,
) {
  const window = runtime.graphWindow;
  const request = currentGraphSurfaceRequest(runtime);
  const nodeId = String(payload.nodeId || "").trim();
  const direction = String(payload.direction || "both");
  if (
    !window?.graphHash ||
    !window.querySignature ||
    !request ||
    !nodeId ||
    !["incoming", "outgoing", "both"].includes(direction)
  ) {
    return;
  }
  const generation = runtime.graphGeneration;
  const client = await getDefaultSynthesisClient();
  const result = await client.graph.getSlice({
    startNodeId: nodeId,
    depth: 1,
    direction: direction as "incoming" | "outgoing" | "both",
    maxNodes: 100,
    maxEdges: 200,
    expectedGraphHash: window.graphHash,
    querySignature: window.querySignature,
    layoutAlgorithm: runtime.state.graph.layoutAlgorithm,
    filters: {
      ...(runtime.state.graph.topicId === "all"
        ? {}
        : { topicId: runtime.state.graph.topicId }),
      nodeKinds: runtime.state.graph.nodeKinds,
      roles:
        runtime.state.graph.role === "all" ? [] : [runtime.state.graph.role],
      includeLowSignal: runtime.state.graph.showLowSignalReferences,
      search: runtime.state.graph.search,
    },
  });
  if (
    generation !== runtime.graphGeneration ||
    !isLatestSurfaceRefreshRequest(runtime, request) ||
    !isActiveSurface(runtime, "graph")
  ) {
    return;
  }
  const input: SynthesisUiSnapshotInput = {
    libraryId: runtime.snapshotInput?.libraryId || 0,
    graph: {
      graph_hash: result.graph_hash,
      nodes: result.nodes.map((node) => ({
        id: node.node_id,
        label: node.title || node.node_id,
        kind: node.kind,
        year: node.year,
        authors: node.authors,
        low_signal: node.low_signal,
        external_degree: node.external_degree,
        visibility: node.visibility,
        display_tier: node.display_tier,
      })),
      edges: result.edges.map((edge) => ({
        id: edge.edge_id,
        source: edge.source,
        target: edge.target,
        primary_role: edge.primary_role,
        mention_count: edge.mention_count,
        visibility: edge.visibility,
      })),
      page: {
        querySignature: result.querySignature || window.querySignature,
        nextCursor: window.nextCursor || "",
        hasMore: window.hasMore,
        totalNodes: window.totalNodes,
        totalEdges: window.totalEdges,
        totalHoverNodes: window.totalHoverNodes,
        totalHoverEdges: window.totalHoverEdges,
        windowStatus: window.status,
        roleOptions: runtime.snapshotInput?.graph?.page?.roleOptions || [],
      },
    },
  };
  if (mergeGraphPageInput(runtime, input, generation, "slice")) {
    mergeRuntimeSnapshotInput(runtime, input, "graph");
    publishGraphPage(runtime, request);
  }
}

function indexCurrent(
  runtime: SynthesisWorkbenchRuntime,
  state: NonNullable<SynthesisWorkbenchRuntime["indexState"]>,
) {
  return (
    !runtime.cleanedUp &&
    !state.queryFailed &&
    runtime.indexState === state &&
    runtime.indexGeneration === state.generation &&
    state.identity === indexIdentity(runtime)
  );
}

function publishIndex(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  const state = runtime.indexState!;
  if (state.windowReady && !state.queryFailed) state.acceptedInput = undefined;
  if (state.acceptedInput && !state.input.registry?.rows?.length) {
    const input = state.acceptedInput;
    postWorkbenchMessage(runtime, "synthesis:surface", {
      surface: "index",
      request,
      requestId: request.requestId,
      snapshot: buildSynthesisUiSnapshot(
        {
          ...input,
          registry: {
            ...input.registry,
            window: {
              ...input.registry!.window!,
              status: "loading",
              queryStatus:
                state.input.registry?.window?.queryStatus ??
                input.registry!.window!.queryStatus,
            },
          },
        },
        runtime.state,
      ),
    });
    return;
  }
  const loading =
    state.input.registry?.window?.status === "loading" &&
    !state.input.registry.rows?.length;
  if (!loading) {
    mergeRuntimeSnapshotInput(runtime, state.input);
    markSurfaceLoaded(
      runtime,
      "index",
      state.input,
      request.libraryReadModelRevision,
    );
    retainIndex(runtime);
  }
  postWorkbenchMessage(runtime, "synthesis:surface", {
    surface: "index",
    request,
    requestId: request.requestId,
    snapshot: snapshotForRuntime({
      ...runtime,
      ...(loading
        ? {
            snapshotInput: mergeSynthesisUiSnapshotInput(
              runtime.snapshotInput,
              state.input,
            ),
            surfaceInputs: { ...runtime.surfaceInputs, index: undefined },
          }
        : {}),
      state: { ...runtime.state, selectedTab: "registry" },
    }),
  });
}

function postIndexSurfaceError(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
  error: unknown,
) {
  const transient =
    isTransientStorageBusyError(error) ||
    (error instanceof SynthesisClientError &&
      error.details?.sidecarReason === "repository_busy");
  postWorkbenchMessage(runtime, "synthesis:surface-error", {
    surface: "index",
    request,
    requestId: request.requestId,
    transient,
    code: transient ? "storage_busy" : "surface_refresh_failed",
    message: error instanceof Error ? error.message : String(error),
  });
}

async function hydrateIndex(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState;
  if (
    !state ||
    !indexCurrent(runtime, state) ||
    !isActiveSurface(runtime, "index") ||
    runtime.snapshotInputLocked
  )
    return;
  if (state.pending.size) return;
  const expanded = new Set(
    runtime.state.registry.scope === "referenced"
      ? (state.input.registry?.rows || []).map((row) => row.paper_ref)
      : runtime.state.registry.expandedSourceRefs,
  );
  const refs = (state.input.registry?.rows || [])
    .filter(
      (row) =>
        expanded.has(row.paper_ref) &&
        (row.reference_count || 0) > 0 &&
        !state.hydrated.includes(row.paper_ref) &&
        !state.pending.has(row.paper_ref),
    )
    .map((row) => row.paper_ref)
    .slice(0, 25);
  if (!refs.length) return;
  const pageGeneration = state.pageGeneration;
  let completed = false;
  const request = currentSurfaceRequest(runtime, "index");
  if (!request) return;
  refs.forEach((ref) => state.pending.add(ref));
  try {
    const client = await getDefaultSynthesisClient();
    const details = await client.workbench.readSurface({
      surface: "index",
      state: toSynthesisWorkbenchReadState(runtime.state, {
        indexSourceRefs: refs,
        indexExpectedBasis: state.basis,
        indexProjection: "references",
      }),
    });
    if (
      !indexCurrent(runtime, state) ||
      pageGeneration !== state.pageGeneration
    )
      return;
    const byRef = new Map(
      (toSynthesisUiSnapshotInput(details).registry?.rows || []).map((row) => [
        row.paper_ref,
        row,
      ]),
    );
    state.input = {
      ...state.input,
      registry: {
        ...state.input.registry,
        rows: (state.input.registry?.rows || []).map((row) => {
          const detail = byRef.get(row.paper_ref);
          return detail
            ? {
                ...row,
                reference_count: detail.reference_count,
                references: detail.references || [],
              }
            : row;
        }),
      },
    };
    state.hydrated = Array.from(new Set([...state.hydrated, ...refs]));
    completed = true;
    state.windowReady = indexPageReady(runtime);
    updateIndexWindow(runtime);
    rememberIndexPage(runtime);
    publishIndex(runtime, request);
  } catch (error) {
    if (
      indexCurrent(runtime, state) &&
      pageGeneration === state.pageGeneration
    ) {
      state.queryFailed = true;
      state.windowReady = true;
      updateIndexWindow(runtime);
      state.input = {
        ...state.input,
        registry: {
          ...state.input.registry,
          window: { ...state.input.registry!.window!, status: "failed" },
        },
      };
      indexSessions.delete(state.identity);
      publishIndex(runtime, request);
      postIndexSurfaceError(runtime, request, error);
    }
  } finally {
    refs.forEach((ref) => state.pending.delete(ref));
    if (
      indexCurrent(runtime, state) &&
      (completed || pageGeneration !== state.pageGeneration)
    )
      void hydrateIndex(runtime);
  }
}

function updateIndexWindow(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState!;
  const total = state.complete ? state.count : (state.total ?? null);
  state.input = {
    ...state.input,
    registry: {
      ...state.input.registry,
      window: {
        number: state.windowIndex + 1,
        offset: state.windowIndex * INDEX_PAGE_SIZE,
        total,
        hasPrevious: state.windowIndex > 0,
        hasNext: indexHasNext(state),
        status:
          state.input.registry?.window?.status === "failed"
            ? "failed"
            : state.windowReady
              ? "ready"
              : "loading",
        queryStatus: state.queryFailed
          ? "failed"
          : state.complete
            ? "ready"
            : "loading",
      },
    },
  };
}

function indexHasNext(
  state: NonNullable<SynthesisWorkbenchRuntime["indexState"]>,
) {
  return (
    !state.queryFailed &&
    synthesisIndexHasNextPage(state.windowIndex, state.count, state.total)
  );
}

function indexPageReady(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState!;
  const expected = state.complete
    ? Math.min(
        INDEX_PAGE_SIZE,
        Math.max(0, state.count - state.windowIndex * INDEX_PAGE_SIZE),
      )
    : INDEX_PAGE_SIZE;
  const rows = state.input.registry?.rows || [];
  return (
    rows.length === expected &&
    (runtime.state.registry.scope !== "referenced" ||
      rows.every(
        (row) => row.references !== undefined || row.reference_count === 0,
      ))
  );
}

function rememberIndexPage(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState!;
  state.pages.delete(state.windowIndex);
  state.pages.set(state.windowIndex, state.input);
  let bytes = state.directoryBytes;
  for (const [page, input] of Array.from(state.pages).reverse()) {
    bytes += new TextEncoder().encode(JSON.stringify(input)).byteLength;
    if (bytes > 6 * 1024 * 1024 && page !== state.windowIndex)
      state.pages.delete(page);
  }
}

async function fillIndexPage(runtime: SynthesisWorkbenchRuntime) {
  const state = runtime.indexState!;
  if (state.pageLoading) return state.pageLoading;
  const pageGeneration = state.pageGeneration;
  const run = async () => {
    const client = await getDefaultSynthesisClient();
    while (
      indexCurrent(runtime, state) &&
      isActiveSurface(runtime, "index") &&
      pageGeneration === state.pageGeneration
    ) {
      const rows = state.input.registry?.rows || [];
      const loaded = new Set(rows.map((row) => row.paper_ref));
      const refs = state.pageRefs
        .filter((ref) => !loaded.has(ref))
        // Each summary reads managed notes through the Host under its RPC deadline.
        .slice(0, 5);
      if (!refs.length) break;
      const result = await client.workbench.readSurface({
        surface: "index",
        state: toSynthesisWorkbenchReadState(runtime.state, {
          indexSourceRefs: refs,
          indexExpectedBasis: state.basis,
          indexProjection: "summary",
        }),
      });
      if (
        !indexCurrent(runtime, state) ||
        pageGeneration !== state.pageGeneration
      )
        return;
      if (result.libraryId !== state.input.libraryId)
        throw new SynthesisClientError("conflict", "Index library changed", {
          reason: "basis_mismatch",
        });
      const input = toSynthesisUiSnapshotInput(result);
      const summaries = input.registry?.rows || [];
      if (
        summaries.length !== refs.length ||
        refs.some((ref) => !summaries.some((row) => row.paper_ref === ref))
      )
        throw new SynthesisClientError("conflict", "Index sources changed", {
          reason: "basis_mismatch",
        });
      const byRef = new Map(
        [...(state.input.registry?.rows || []), ...summaries].map((row) => [
          row.paper_ref,
          row,
        ]),
      );
      state.input = {
        libraryId: result.libraryId,
        reviews: input.reviews,
        registry: {
          ...state.input.registry,
          cacheStatus: input.registry?.cacheStatus,
          rows: state.pageRefs
            .filter((ref) => byRef.has(ref))
            .map((ref) => byRef.get(ref)!),
        },
      };
      summaries.forEach((row) => {
        if (row.references !== undefined || row.reference_count === 0)
          if (!state.hydrated.includes(row.paper_ref))
            state.hydrated.push(row.paper_ref);
      });
      mergeRuntimeSnapshotInput(runtime, state.input);
      state.identity = indexIdentity(runtime);
      state.windowReady = indexPageReady(runtime);
      updateIndexWindow(runtime);
      rememberIndexPage(runtime);
      const request = currentSurfaceRequest(runtime, "index");
      if (request) publishIndex(runtime, request);
      void hydrateIndex(runtime);
    }
  };
  state.pageLoading = run();
  try {
    await state.pageLoading;
  } finally {
    if (pageGeneration === state.pageGeneration) state.pageLoading = undefined;
  }
}

async function scanIndex(
  runtime: SynthesisWorkbenchRuntime,
  locatePage = false,
  onBatch?: () => void,
) {
  const state = runtime.indexState!;
  const pageGeneration = state.pageGeneration;
  let cursor = locatePage ? "" : state.scanCursor;
  let count = locatePage ? 0 : state.count;
  const client = await getDefaultSynthesisClient();
  while (
    indexCurrent(runtime, state) &&
    isActiveSurface(runtime, "index") &&
    (!locatePage || pageGeneration === state.pageGeneration)
  ) {
    const publishedHasNext = state.input.registry?.window?.hasNext;
    const result = await client.workbench.readSurface({
      surface: "index",
      state: toSynthesisWorkbenchReadState(runtime.state, {
        indexCursor: cursor,
        indexLimit: 25,
        indexExpectedBasis: state.basis,
        indexProjection: "matches",
      }),
    });
    if (
      !indexCurrent(runtime, state) ||
      (locatePage && pageGeneration !== state.pageGeneration)
    )
      return;
    if (
      runtime.snapshotInput?.libraryId &&
      result.libraryId !== runtime.snapshotInput.libraryId
    )
      throw new SynthesisClientError("conflict", "Index library changed", {
        reason: "basis_mismatch",
      });
    const page = result.registry.page;
    if (!page || (state.basis && page.basis !== state.basis && cursor !== ""))
      throw new SynthesisClientError("conflict", "Index basis changed", {
        reason: "basis_mismatch",
      });
    state.basis = page.basis;
    if (!runtime.snapshotInput?.libraryId) {
      mergeRuntimeSnapshotInput(runtime, { libraryId: result.libraryId });
      state.identity = indexIdentity(runtime);
    }
    if (typeof page.total === "number") state.total = page.total;
    const projected = toSynthesisUiSnapshotInput(result);
    state.input = {
      ...state.input,
      libraryId: result.libraryId,
      registry: {
        ...state.input.registry,
        cacheStatus: projected.registry?.cacheStatus,
      },
    };
    // Legacy fixtures may include summaries; production scans carry references only.
    const refs =
      result.registry.matchedSourceRefs ||
      result.registry.rows.map((row) => row.paper_ref);
    const start = state.windowIndex * INDEX_PAGE_SIZE;
    for (const ref of refs) {
      if (!locatePage) {
        const bytes = ref.length * 3 + 8;
        if (
          state.directoryComplete &&
          state.directoryBytes + bytes <= 2 * 1024 * 1024
        ) {
          state.refs.push(ref);
          state.directoryBytes += bytes;
        } else state.directoryComplete = false;
      }
      if (
        count >= start &&
        count < start + INDEX_PAGE_SIZE &&
        !state.pageRefs.includes(ref)
      )
        state.pageRefs.push(ref);
      count++;
    }
    if (!locatePage) {
      state.count = count;
      state.complete = !page.hasMore;
      if (page.hasMore && (!page.nextCursor || page.nextCursor === cursor))
        throw new SynthesisClientError(
          "internal",
          "Invalid Index continuation",
        );
      state.scanCursor = page.nextCursor;
    }
    const inlineRows = (projected.registry?.rows || []).filter((row) =>
      state.pageRefs.includes(row.paper_ref),
    );
    if (inlineRows.length) {
      const byRef = new Map(
        (state.input.registry?.rows || []).map((row) => [row.paper_ref, row]),
      );
      inlineRows.forEach((row) => byRef.set(row.paper_ref, row));
      state.input = {
        ...state.input,
        registry: {
          ...state.input.registry,
          cacheStatus: projected.registry?.cacheStatus,
          rows: Array.from(byRef.values()),
        },
      };
      inlineRows.forEach((row) => {
        if (row.references !== undefined || row.reference_count === 0)
          if (!state.hydrated.includes(row.paper_ref))
            state.hydrated.push(row.paper_ref);
      });
    }
    if (onBatch) onBatch();
    else await fillIndexPage(runtime);
    if (!indexCurrent(runtime, state)) return;
    state.windowReady = indexPageReady(runtime);
    if (
      !state.input.registry?.window ||
      !page.hasMore ||
      inlineRows.length ||
      publishedHasNext !== indexHasNext(state)
    ) {
      updateIndexWindow(runtime);
      rememberIndexPage(runtime);
      mergeRuntimeSnapshotInput(runtime, state.input);
      state.identity = indexIdentity(runtime);
      const request = currentSurfaceRequest(runtime, "index");
      if (request) publishIndex(runtime, request);
    }
    if (!page.hasMore || (locatePage && count >= start + INDEX_PAGE_SIZE))
      return;
    if (!page.nextCursor || page.nextCursor === cursor)
      throw new SynthesisClientError("internal", "Invalid Index continuation");
    cursor = page.nextCursor;
    await yieldToEventLoop();
  }
}

function readIndex(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  const identity = indexIdentity(runtime);
  const resume = Boolean(
    runtime.indexState &&
    indexCurrent(runtime, runtime.indexState) &&
    !runtime.dirtySurfaces.has("index"),
  );
  const cached = !runtime.dirtySurfaces.has("index")
    ? indexSessions.get(identity)?.entry
    : undefined;
  const previousInput = cachedSurfaceInput(runtime, "index")?.input;
  const generation = resume
    ? runtime.indexGeneration!
    : (runtime.indexGeneration || 0) + 1;
  runtime.indexGeneration = generation;
  const state: NonNullable<SynthesisWorkbenchRuntime["indexState"]> = resume
    ? runtime.indexState!
    : (runtime.indexState = {
        identity,
        generation,
        pending: new Set<string>(),
        input: cached?.pages.get(0) || {
          libraryId: runtime.snapshotInput?.libraryId || 0,
          registry: { rows: [] },
        },
        basis: cached?.basis,
        complete: cached?.complete || false,
        hydrated: (cached?.pages.get(0)?.registry?.rows || [])
          .filter(
            (row) => row.references !== undefined || row.reference_count === 0,
          )
          .map((row) => row.paper_ref),
        refs: cached?.complete ? cached.refs.slice() : [],
        count: cached?.complete ? cached.count : 0,
        directoryBytes: cached?.complete ? cached.directoryBytes : 0,
        directoryComplete: cached?.complete ? cached.directoryComplete : true,
        pages: cached?.complete
          ? new Map(cached.pages)
          : new Map<number, SynthesisUiSnapshotInput>(),
        windowReady: Boolean(cached?.complete && cached.pages.has(0)),
        windowIndex: 0,
        pageGeneration: 0,
        pageRefs: cached?.complete ? cached.refs.slice(0, INDEX_PAGE_SIZE) : [],
        queryFailed: false,
        pageLoading: undefined as Promise<void> | undefined,
        scanCursor: "",
        total: cached?.pages.get(0)?.registry?.window?.total ?? undefined,
      });
  runtime.dirtySurfaces.delete("index");
  if (!resume && previousInput?.registry?.rows?.length)
    state.acceptedInput = previousInput;
  updateIndexWindow(runtime);
  publishIndex(runtime, request);
  if (state.scanLoading) return;
  const fail = (error: unknown) => {
    if (indexCurrent(runtime, state)) {
      indexSessions.delete(state.identity);
      state.queryFailed = true;
      if (
        !state.input.registry?.rows?.length &&
        (state.acceptedInput || previousInput?.registry)
      ) {
        state.input = state.acceptedInput || { ...previousInput! };
        state.windowIndex = (state.input.registry?.window?.number || 1) - 1;
        state.acceptedInput = undefined;
      }
      state.windowReady = true;
      updateIndexWindow(runtime);
      state.input = {
        ...state.input,
        registry: {
          ...state.input.registry,
          window: { ...state.input.registry!.window!, status: "failed" },
        },
      };
      const activeRequest = currentSurfaceRequest(runtime, "index") || request;
      if (state.input.registry?.rows?.length || previousInput)
        publishIndex(runtime, activeRequest);
      postIndexSurfaceError(runtime, activeRequest, error);
    }
  };
  const run = async () => {
    const fill = () => {
      if (state.pageLoading) return;
      const pageGeneration = state.pageGeneration;
      void fillIndexPage(runtime).catch((error) => {
        if (pageGeneration === state.pageGeneration) fail(error);
      });
    };
    if (state.pageRefs.length) fill();
    try {
      if (!state.complete) await scanIndex(runtime, false, fill);
    } catch (error) {
      if (
        indexCurrent(runtime, state) &&
        state.pageRefs.length &&
        !state.input.registry?.rows?.length &&
        !(error instanceof SynthesisClientError && error.code === "conflict")
      ) {
        // Settle the current page even when counting failed before its first
        // summaries arrived. A changed basis also invalidates those reads.
        await fillIndexPage(runtime).catch(fail);
      }
      throw error;
    }
    if (indexCurrent(runtime, state)) {
      if (state.pageRefs.length) fill();
      void hydrateIndex(runtime);
    }
  };
  state.scanLoading = run()
    .catch(fail)
    .finally(() => {
      state.scanLoading = undefined;
    });
}

async function navigateIndexWindow(
  runtime: SynthesisWorkbenchRuntime,
  payload: Record<string, unknown>,
) {
  const state = runtime.indexState;
  if (
    !state ||
    !indexCurrent(runtime, state) ||
    !state.windowReady ||
    state.queryFailed ||
    !state.basis
  )
    return;
  const nextIndex = resolveSynthesisIndexPage(
    state.windowIndex,
    indexHasNext(state),
    state.complete ? state.count : null,
    payload,
  );
  if (nextIndex === state.windowIndex) return;
  const previous = {
    input: state.input,
    index: state.windowIndex,
    refs: state.pageRefs,
    hydrated: state.hydrated,
  };
  state.acceptedInput = previous.input;
  const request = beginSurfaceRefreshRequest(runtime, "index", true);
  state.windowIndex = nextIndex;
  state.pageGeneration++;
  const pageGeneration = state.pageGeneration;
  state.pageLoading = undefined;
  state.windowReady = false;
  state.pageRefs = state.refs.slice(
    nextIndex * INDEX_PAGE_SIZE,
    (nextIndex + 1) * INDEX_PAGE_SIZE,
  );
  state.hydrated = [];
  const cached = state.pages.get(nextIndex);
  if (cached)
    state.hydrated = (cached.registry?.rows || [])
      .filter(
        (row) => row.references !== undefined || row.reference_count === 0,
      )
      .map((row) => row.paper_ref);
  state.input = cached || {
    libraryId: previous.input.libraryId,
    registry: { rows: [], cacheStatus: previous.input.registry?.cacheStatus },
  };
  try {
    if (cached) state.windowReady = true;
    else {
      // Keep the accepted page visible until the target produces its first rows.
      postWorkbenchMessage(runtime, "synthesis:surface", {
        surface: "index",
        request,
        requestId: request.requestId,
        snapshot: buildSynthesisUiSnapshot(
          {
            ...previous.input,
            registry: {
              ...previous.input.registry,
              window: {
                ...previous.input.registry!.window!,
                status: "loading",
              },
            },
          },
          runtime.state,
        ),
      });
      if (
        state.complete &&
        !state.directoryComplete &&
        state.pageRefs.length <
          Math.min(INDEX_PAGE_SIZE, state.count - nextIndex * INDEX_PAGE_SIZE)
      )
        await scanIndex(runtime, true);
      else await fillIndexPage(runtime);
    }
    if (
      !indexCurrent(runtime, state) ||
      pageGeneration !== state.pageGeneration
    )
      return;
    runtime.state = {
      ...runtime.state,
      registry: { ...runtime.state.registry, expandedSourceRefs: [] },
    };
    if (state.windowReady) state.acceptedInput = undefined;
    updateIndexWindow(runtime);
    publishIndex(runtime, request);
  } catch (error) {
    if (
      indexCurrent(runtime, state) &&
      pageGeneration === state.pageGeneration
    ) {
      indexSessions.delete(state.identity);
      state.windowIndex = previous.index;
      state.pageRefs = previous.refs;
      state.hydrated = previous.hydrated;
      state.input = previous.input;
      state.acceptedInput = undefined;
      state.windowReady = true;
      state.queryFailed = true;
      updateIndexWindow(runtime);
      state.input = {
        ...state.input,
        registry: {
          ...state.input.registry,
          window: { ...state.input.registry!.window!, status: "failed" },
        },
      };
      publishIndex(runtime, request);
      postIndexSurfaceError(runtime, request, error);
    }
  }
}

function publishSurfaceSnapshot(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  if (!isActiveSurface(runtime, request.surface)) return;
  postWorkbenchMessage(runtime, "synthesis:surface", {
    surface: request.surface,
    request,
    requestId: request.requestId,
    snapshot: snapshotForRuntime(runtime),
  });
}

async function loadTopicContinuationPages(
  runtime: SynthesisWorkbenchRuntime,
  request: SurfaceRefreshRequestMeta,
) {
  const cached = cachedSurfaceInput(runtime, "topics");
  if (
    !cached ||
    runtime.snapshotInputLocked ||
    runtime.dirtySurfaces.has("topics")
  )
    return;
  const first = cached.input;
  if (
    first.topicLoadFailed ||
    (!first.topicPage?.has_more && !first.topicGraphPage?.has_more) ||
    runtime.topicPageRequest === request.requestId
  )
    return;
  runtime.topicPageRequest = request.requestId;
  const current = () =>
    !runtime.cleanedUp &&
    runtime.topicPageRequest === request.requestId &&
    isLatestSurfaceRefreshRequest(runtime, request) &&
    cachedSurfaceInput(runtime, "topics") === cached;
  const artifacts = new Map(first.artifacts?.map((row) => [row.id, row]));
  const nodes = new Map(
    first.topicGraph?.nodes?.map((row) => [row.topic_id, row]),
  );
  const edges = new Map(
    first.topicGraph?.edges?.map((row) => [row.edge_id, row]),
  );
  const reviews = new Map(
    first.topicGraph?.reviewItems?.map((row) => [row.review_id, row]),
  );
  const expectedRevision = first.topicGraphPage?.revision;
  let { topicPage, topicGraphPage } = first;
  const save = (failed = false) => {
    cached.input = {
      ...first,
      topicPage,
      topicGraphPage,
      topicLoadFailed: failed,
      artifacts: [...artifacts.values()],
      topicGraph: {
        ...first.topicGraph,
        nodes: [...nodes.values()],
        edges: [...edges.values()],
        reviewItems: [...reviews.values()],
      },
    };
    publishSurfaceSnapshot(runtime, request);
  };
  try {
    const client = await getDefaultSynthesisClient();
    let lastPublish = Date.now();
    while (current() && isActiveSurface(runtime, "topics")) {
      const cursor = topicPage?.has_more ? topicPage.next_cursor : undefined;
      const graphCursor = topicGraphPage?.has_more
        ? topicGraphPage.next_cursor
        : undefined;
      if (cursor === undefined && graphCursor === undefined) break;
      if (cursor === "" || graphCursor === "")
        throw new Error("invalid_topic_cursor");
      const page = toSynthesisUiSnapshotInput(
        await client.workbench.readSurface({
          surface: "topics",
          state: toSynthesisWorkbenchReadState(runtime.state, {
            topics: {
              ...(cursor !== undefined ? { cursor } : {}),
              ...(graphCursor !== undefined ? { graphCursor } : {}),
              ...(expectedRevision !== undefined ? { expectedRevision } : {}),
            },
          }),
        }),
      );
      if (!current()) return;
      if (
        page.libraryId !== first.libraryId ||
        page.topicGraphPage?.revision !== expectedRevision
      ) {
        throw new Error("topic_basis_mismatch");
      }
      if (cursor !== undefined) {
        const next = page.topicPage;
        if (
          !next ||
          next.cursor !== cursor ||
          next.total !== topicPage?.total ||
          (next.has_more && !(Number(next.next_cursor) > Number(cursor)))
        ) {
          throw new Error("invalid_topic_cursor");
        }
      }
      if (
        graphCursor !== undefined &&
        (!page.topicGraphPage ||
          (page.topicGraphPage.has_more &&
            !(Number(page.topicGraphPage.next_cursor) > Number(graphCursor))))
      ) {
        throw new Error("invalid_topic_graph_cursor");
      }
      if (cursor !== undefined) {
        topicPage = page.topicPage;
        for (const row of page.artifacts || []) artifacts.set(row.id, row);
      }
      if (graphCursor !== undefined) {
        topicGraphPage = page.topicGraphPage;
        for (const row of page.topicGraph?.nodes || [])
          nodes.set(row.topic_id, row);
        for (const row of page.topicGraph?.edges || [])
          edges.set(row.edge_id, row);
        for (const row of page.topicGraph?.reviewItems || [])
          reviews.set(row.review_id, row);
      }
      // Coalesce fast batches before projecting and cloning the accumulated snapshot.
      if (!topicPage?.has_more && !topicGraphPage?.has_more) {
        save();
        return;
      }
      if (
        !isActiveSurface(runtime, "topics") ||
        Date.now() - lastPublish >= 250
      ) {
        save();
        lastPublish = Date.now();
      }
      await yieldToEventLoop();
    }
    if (
      current() &&
      (cached.input.topicPage !== topicPage ||
        cached.input.topicGraphPage !== topicGraphPage)
    )
      save();
  } catch (error) {
    if (!current()) return;
    save(true);
    throw error;
  } finally {
    if (runtime.topicPageRequest === request.requestId)
      runtime.topicPageRequest = undefined;
  }
}

async function performSurfaceSend(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
  options: { refreshFromService?: boolean } = {},
) {
  if (!runtime?.frameWindow) {
    return;
  }
  const refreshFromService = options.refreshFromService !== false;
  const presentationOnly = !refreshFromService;
  const request =
    (presentationOnly ? currentSurfaceRequest(runtime, surface) : undefined) ||
    beginSurfaceRefreshRequest(runtime, surface, refreshFromService);
  const queryKey = surfaceQueryKey(runtime.state, surface);
  const readState = toSynthesisWorkbenchReadState(runtime.state);
  const reportFailure = (error: unknown) => {
    if (
      !isLatestSurfaceRefreshRequest(runtime, request) ||
      !isActiveSurface(runtime, surface) ||
      queryKey !== surfaceQueryKey(runtime.state, surface)
    ) {
      return;
    }
    if (surface === "topics") {
      const previous = cachedSurfaceInput(runtime, surface)?.input;
      if (
        previous &&
        !previous.topicLoadFailed &&
        (previous.topicPage?.has_more || previous.topicGraphPage?.has_more)
      ) {
        previous.topicLoadFailed = true;
        publishSurfaceSnapshot(runtime, request);
      }
    }
    const transient = isTransientStorageBusyError(error);
    postWorkbenchMessage(runtime, "synthesis:surface-error", {
      surface,
      request,
      requestId: request.requestId,
      transient,
      code: transient ? "storage_busy" : "surface_refresh_failed",
      message: error instanceof Error ? error.message : String(error || ""),
    });
  };
  const graphGeneration =
    surface === "graph" && refreshFromService
      ? ++runtime.graphGeneration
      : runtime.graphGeneration;
  if (surface === "graph" && refreshFromService) {
    // Detach the superseded loop immediately. Its generation guard will make
    // any in-flight result inert while the replacement query starts loading.
    runtime.graphPageLoop = undefined;
    runtime.graphWindow = createSynthesisCitationGraphWindow({
      generation: graphGeneration,
    });
  }
  try {
    if (
      surface === "index" &&
      refreshFromService &&
      !runtime.snapshotInputLocked
    ) {
      readIndex(runtime, request);
      return;
    }
    if (refreshFromService && !runtime.snapshotInputLocked) {
      const client = await getDefaultSynthesisClient();
      const input = toSynthesisUiSnapshotInput(
        await client.workbench.readSurface({
          surface,
          state: readState,
        }),
      );
      if (!isLatestSurfaceRefreshRequest(runtime, request)) {
        return;
      }
      if (
        surface === "graph" &&
        String(input.graph?.graph_hash || "").trim() &&
        !mergeGraphPageInput(runtime, input, graphGeneration)
      ) {
        return;
      }
      mergeRuntimeSnapshotInput(runtime, input);
      markSurfaceLoaded(
        runtime,
        surface,
        input,
        request.libraryReadModelRevision,
        queryKey,
      );
      if (
        runtime.libraryReadModelRevision !== request.libraryReadModelRevision &&
        isActiveSurface(runtime, surface)
      ) {
        runtime.queuedServiceSurfaceRefreshes.add(surface);
      }
    }
    if (
      !isLatestSurfaceRefreshRequest(runtime, request) ||
      !isActiveSurface(runtime, surface) ||
      queryKey !== surfaceQueryKey(runtime.state, surface)
    ) {
      return;
    }
    publishSurfaceSnapshot(runtime, request);
    // A view change during refresh still presents the old batch. Only resume it when idle.
    if (
      surface === "topics" &&
      (refreshFromService || !runtime.inFlightSurfaceRefreshes.topics)
    ) {
      void loadTopicContinuationPages(runtime, request).catch(reportFailure);
    }
    if (
      surface === "graph" &&
      refreshFromService &&
      runtime.graphWindow?.status === "loading"
    ) {
      void loadGraphContinuationPages(runtime, request, graphGeneration);
    }
  } catch (error) {
    reportFailure(error);
  }
}

async function sendSurface(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
  options: { refreshFromService?: boolean } = {},
) {
  const refreshFromService = options.refreshFromService !== false;
  if (!refreshFromService) {
    await performSurfaceSend(runtime, surface, { refreshFromService: false });
    return;
  }
  const inFlight = runtime.inFlightSurfaceRefreshes[surface];
  if (inFlight) {
    runtime.queuedServiceSurfaceRefreshes.add(surface);
    return inFlight;
  }

  const run = (async () => {
    let nextRefreshFromService: boolean = refreshFromService;
    do {
      runtime.queuedServiceSurfaceRefreshes.delete(surface);
      await performSurfaceSend(runtime, surface, {
        refreshFromService: nextRefreshFromService,
      });
      nextRefreshFromService =
        runtime.queuedServiceSurfaceRefreshes.has(surface) &&
        isActiveSurface(runtime, surface);
    } while (nextRefreshFromService);
  })();
  runtime.inFlightSurfaceRefreshes[surface] = run;
  try {
    await run;
  } finally {
    if (runtime.inFlightSurfaceRefreshes[surface] === run) {
      delete runtime.inFlightSurfaceRefreshes[surface];
    }
  }
}

function currentSurfaceRequest(
  runtime: SynthesisWorkbenchRuntime,
  surface: SynthesisWorkbenchSurfaceName,
): SurfaceRefreshRequestMeta | undefined {
  const requestId = runtime.latestSurfaceRequestBySurface[surface];
  if (!requestId) return undefined;
  return {
    requestId,
    surface,
    selectedTabAtRequest: runtime.state.selectedTab,
    refreshFromService: true,
    libraryReadModelRevision: runtime.libraryReadModelRevision,
    startedAt: new Date().toISOString(),
  };
}

async function sendActiveSurface(
  runtime: SynthesisWorkbenchRuntime,
  options: { refreshFromService?: boolean } = {},
) {
  const surface = surfaceForTab(runtime.state.selectedTab);
  if (surface) await sendSurface(runtime, surface, options);
}

function scheduleActiveSurfaceRefresh(
  runtime: SynthesisWorkbenchRuntime,
  options: { refreshFromService?: boolean } = {},
) {
  const scheduledSurface = surfaceForTab(runtime.state.selectedTab);
  if (!scheduledSurface) return;
  globalThis.setTimeout(() => {
    if (!isActiveSurface(runtime, scheduledSurface)) {
      return;
    }
    const refreshFromService =
      options.refreshFromService !== undefined
        ? options.refreshFromService
        : surfaceNeedsServiceRefresh(runtime, scheduledSurface);
    void sendSurface(runtime, scheduledSurface, { refreshFromService });
  }, 0);
}

async function sendTopicDetail(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
  section?: string,
) {
  if (!runtime?.frameWindow) {
    return;
  }
  const client = await getDefaultSynthesisClient();
  const detail = await client.workbench.readTopicDetail({
    topicId,
  });
  if (
    !runtime.snapshotInputLocked &&
    surfaceNeedsServiceRefresh(runtime, "concepts")
  ) {
    const conceptInput = await client.workbench
      .readSurface({
        surface: "concepts",
        state: toSynthesisWorkbenchReadState(runtime.state),
      })
      .then(toSynthesisUiSnapshotInput)
      .catch(() => undefined);
    if (conceptInput) {
      mergeRuntimeSnapshotInput(runtime, conceptInput);
      markSurfaceLoaded(runtime, "concepts", conceptInput);
    }
  }
  const result = applySynthesisUiAction(runtime.state, {
    action: "showArtifactReader",
    payload: { topicId, section },
  });
  runtime.state = result.state;
  await sendSurface(runtime, "reader", {
    refreshFromService: false,
  });
  postWorkbenchMessage(
    runtime,
    "synthesis:topic-detail",
    detail as SynthesisTopicDetailDto,
  );
}

async function sendTopicDigest(
  runtime: SynthesisWorkbenchRuntime,
  args: Record<string, unknown>,
) {
  const { frameWindow } = runtime;
  if (!frameWindow || runtime.cleanedUp) return;

  const requestToken = Symbol();
  runtime.latestDigestRequest = requestToken;
  const ownsResult = () =>
    runtime.latestDigestRequest === requestToken &&
    runtime.frameWindow === frameWindow &&
    !runtime.cleanedUp;
  const operation = "client.resolveTopicPaperDigest";
  const audit = beginSynthesisSidecarBusinessAudit({ operation });
  let readingFromClient = false;
  let digest: SynthesisWorkbenchPaperDigestResult;
  try {
    const request = await toSynthesisWorkbenchPaperDigestReadRequest(
      args,
      resolveZoteroSynthesisTopicDigestRef,
    );
    const client = await getDefaultSynthesisClient();
    if (!ownsResult()) return;
    readingFromClient = true;
    digest = await client.workbench.readPaperDigest(request);
  } catch (error) {
    if (!readingFromClient) {
      const failure =
        error instanceof SynthesisClientError
          ? error
          : new SynthesisClientError(
              "internal",
              "Workbench Digest request failed",
            );
      audit.failed(failure);
      recordSynthesisSidecarTraceEvent({
        context: createSynthesisSidecarTraceContext(),
        source: "host",
        boundary: "operation",
        phase: "terminal",
        outcome: "failed",
        code: failure.code,
        identities: { operation },
      });
    }
    const paperRef = args.paper_ref ?? args.paperRef;
    digest = {
      ok: false,
      status: "unavailable",
      paper_ref: typeof paperRef === "string" ? paperRef.trim() : "",
      digest_markdown: "",
      recorded_hash: "",
      current_hash: "",
      source_changed: false,
      diagnostics: [],
    };
  }
  if (ownsResult()) postWorkbenchMessage(runtime, "synthesis:digest", digest);
}

function cleanReportExportString(value: unknown) {
  return String(value || "").trim();
}

function safeTopicReportExportFileName(value: unknown) {
  const base = cleanReportExportString(value)
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return `${base || "synthesis-report"}-synthesis-report.md`;
}

function ensureMarkdownExportPath(pathRaw: string) {
  const path = cleanReportExportString(pathRaw);
  if (!path) {
    return "";
  }
  return /\.md$/i.test(path) ? path : `${path}.md`;
}

function ensureHtmlExportPath(pathRaw: string) {
  const path = cleanReportExportString(pathRaw);
  if (!path) {
    return "";
  }
  return /\.html?$/i.test(path) ? path : `${path}.html`;
}

function safeTopicDetailHtmlExportFileName(value: unknown) {
  const base = cleanReportExportString(value)
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return `${base || "synthesis-topic"}-topic-details.html`;
}

function safeTopicSlidesHtmlExportFileName(value: unknown) {
  const base = cleanReportExportString(value)
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return `${base || "synthesis-topic"}-topic-slides.html`;
}

function resolveWorkbenchFilePicker() {
  const toolkit = resolveRuntimeToolkit() as
    | {
        FilePicker?: ToolkitFilePickerCtor;
      }
    | undefined;
  return typeof toolkit?.FilePicker === "function" ? toolkit.FilePicker : null;
}

async function pickTopicReportExportPath(
  runtime: SynthesisWorkbenchRuntime,
  suggestedFileName: string,
) {
  const FilePicker = resolveWorkbenchFilePicker();
  if (!FilePicker) {
    throw new Error("Zotero file picker is unavailable.");
  }
  const selected = await new FilePicker(
    "Export synthesis report",
    "save",
    [
      ["Markdown", "*.md"],
      ["All files", "*.*"],
    ],
    suggestedFileName,
    (runtime.frameWindow || runtime.hostWindow || runtime.window) as
      | Window
      | undefined,
  ).open();
  return typeof selected === "string" && selected.trim()
    ? ensureMarkdownExportPath(selected)
    : "";
}

async function pickTopicDetailHtmlExportPath(
  runtime: SynthesisWorkbenchRuntime,
  suggestedFileName: string,
) {
  const FilePicker = resolveWorkbenchFilePicker();
  if (!FilePicker) {
    throw new Error("Zotero file picker is unavailable.");
  }
  const selected = await new FilePicker(
    localize(
      "synthesis-export-topic-html-dialog-title",
      "Export topic details HTML",
    ),
    "save",
    [
      [localize("synthesis-export-topic-html-file-type", "HTML"), "*.html"],
      ["All files", "*.*"],
    ],
    suggestedFileName,
    (runtime.frameWindow || runtime.hostWindow || runtime.window) as
      | Window
      | undefined,
  ).open();
  return typeof selected === "string" && selected.trim()
    ? ensureHtmlExportPath(selected)
    : "";
}

async function pickTopicSlidesHtmlExportPath(
  runtime: SynthesisWorkbenchRuntime,
  suggestedFileName: string,
) {
  const FilePicker = resolveWorkbenchFilePicker();
  if (!FilePicker) {
    throw new Error("Zotero file picker is unavailable.");
  }
  const selected = await new FilePicker(
    localize(
      "synthesis-export-topic-slides-dialog-title",
      "Export topic slides HTML",
    ),
    "save",
    [
      [localize("synthesis-export-topic-html-file-type", "HTML"), "*.html"],
      ["All files", "*.*"],
    ],
    suggestedFileName,
    (runtime.frameWindow || runtime.hostWindow || runtime.window) as
      | Window
      | undefined,
  ).open();
  return typeof selected === "string" && selected.trim()
    ? ensureHtmlExportPath(selected)
    : "";
}

function escapeHtmlText(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function jsonScriptText(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function inlineScriptText(value: string) {
  return value.replace(/<\/script/gi, "<\\/script");
}

function cssDataUrlForSvg(value: string) {
  return `data:image/svg+xml,${encodeURIComponent(value)
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")}`;
}

async function readPackagedTextAsset(relativePath: string) {
  const read = await readPackagedBinaryAsset(relativePath);
  if (!read.ok) {
    const checked = [
      ...read.diagnostics.checkedUris,
      ...read.diagnostics.checkedPaths,
    ].join(", ");
    throw new Error(
      `Unable to read packaged asset ${relativePath}. Checked: ${checked}`,
    );
  }
  const Decoder =
    (globalThis as { TextDecoder?: typeof TextDecoder }).TextDecoder ||
    TextDecoder;
  return new Decoder("utf-8").decode(read.bytes);
}

async function inlineMaterialSymbolIconUrls(css: string) {
  const replacements = new Map<string, string>();
  const matches = css.matchAll(
    /url\(["']?(\.\.\/icons\/material-symbols\/[^"')]+\.svg)["']?\)/g,
  );
  for (const match of matches) {
    const rawUrl = match[1] || "";
    if (!rawUrl || replacements.has(rawUrl)) {
      continue;
    }
    const svgPath = rawUrl.replace(/^\.\.\//, "content/");
    const svg = await readPackagedTextAsset(svgPath);
    replacements.set(rawUrl, cssDataUrlForSvg(svg));
  }
  return Array.from(replacements.entries()).reduce(
    (nextCss, [rawUrl, dataUrl]) =>
      nextCss.replaceAll(`url("${rawUrl}")`, `url("${dataUrl}")`),
    css,
  );
}

async function readSynthesisExportAssets() {
  const [
    themeJs,
    themeCss,
    iconsCss,
    topicTimelineCss,
    katexCss,
    synthesisCss,
    markdownItJs,
    katexJs,
    texmathJs,
    markdownRendererJs,
    appJs,
  ] = await Promise.all([
    readPackagedTextAsset("content/shared/theme.js"),
    readPackagedTextAsset("content/shared/theme.css"),
    readPackagedTextAsset("content/shared/icons.css").then(
      inlineMaterialSymbolIconUrls,
    ),
    readPackagedTextAsset("content/shared/topicTimeline.css"),
    readPackagedTextAsset("content/shared/vendor/katex/katex.min.css"),
    readPackagedTextAsset("content/synthesis/styles.css"),
    readPackagedTextAsset(
      "content/shared/vendor/markdown-it/markdown-it.min.js",
    ),
    readPackagedTextAsset("content/shared/vendor/katex/katex.min.js"),
    readPackagedTextAsset(
      "content/shared/vendor/markdown-it-texmath/texmath.min.js",
    ),
    readPackagedTextAsset("content/shared/markdown-renderer.js"),
    readPackagedTextAsset("content/synthesis/topic-export.bundle.js"),
  ]);
  return {
    themeJs,
    themeCss,
    iconsCss,
    topicTimelineCss,
    katexCss,
    synthesisCss,
    markdownItJs,
    katexJs,
    texmathJs,
    markdownRendererJs,
    appJs,
  };
}

async function readSynthesisSlidesExportAssets() {
  const [
    themeJs,
    themeCss,
    iconsCss,
    katexCss,
    slidesCss,
    markdownItJs,
    katexJs,
    texmathJs,
    markdownRendererJs,
    appJs,
  ] = await Promise.all([
    readPackagedTextAsset("content/shared/theme.js"),
    readPackagedTextAsset("content/shared/theme.css"),
    readPackagedTextAsset("content/shared/icons.css").then(
      inlineMaterialSymbolIconUrls,
    ),
    readPackagedTextAsset("content/shared/vendor/katex/katex.min.css"),
    readPackagedTextAsset("content/synthesis/slides.css"),
    readPackagedTextAsset(
      "content/shared/vendor/markdown-it/markdown-it.min.js",
    ),
    readPackagedTextAsset("content/shared/vendor/katex/katex.min.js"),
    readPackagedTextAsset(
      "content/shared/vendor/markdown-it-texmath/texmath.min.js",
    ),
    readPackagedTextAsset("content/shared/markdown-renderer.js"),
    readPackagedTextAsset("content/synthesis/topic-slides-export.bundle.js"),
  ]);
  return {
    themeJs,
    themeCss,
    iconsCss,
    katexCss,
    slidesCss,
    markdownItJs,
    katexJs,
    texmathJs,
    markdownRendererJs,
    appJs,
  };
}

function cleanExportRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function exportDigestKeys(
  evidence: Record<string, unknown>,
  digest: Record<string, unknown>,
) {
  const digestRef = cleanExportRecord(
    evidence.digest_ref || evidence.digestRef,
  );
  return Array.from(
    new Set(
      [
        evidence.id,
        evidence.paper_ref,
        evidence.paperRef,
        digestRef.paper_ref,
        digestRef.paperRef,
        digestRef.note_key,
        digestRef.noteKey,
        digestRef.payload_hash,
        digestRef.payloadHash,
        digest.paper_ref,
        digest.paperRef,
        digest.payload_hash,
        digest.payloadHash,
      ]
        .map((value) => cleanReportExportString(value))
        .filter(Boolean),
    ),
  );
}

async function resolveTopicExportDigests(
  detail: SynthesisTopicDetailDto,
  topicId: string,
) {
  const digestsByKey: Record<string, Record<string, unknown>> = {};
  let clientPromise: ReturnType<typeof getDefaultSynthesisClient> | undefined;
  const resolveClient = () => (clientPromise ||= getDefaultSynthesisClient());
  const sourcePapers = Array.isArray(detail.source_papers)
    ? detail.source_papers
    : [];
  await Promise.all(
    sourcePapers.map(async (entry) => {
      const evidence = cleanExportRecord(entry);
      const paperRef = evidence.paper_ref || evidence.paperRef;
      const digestRef = evidence.digest_ref || evidence.digestRef;
      if (!paperRef && !digestRef) {
        return;
      }
      let digest: Record<string, unknown>;
      try {
        const client = await resolveClient();
        digest = cleanExportRecord(
          await client.workbench.readPaperDigest(
            await toSynthesisWorkbenchPaperDigestReadRequest(
              {
                topicId,
                paper_ref: paperRef,
                digest_ref: digestRef,
                include_representative_image: true,
              },
              resolveZoteroSynthesisTopicDigestRef,
            ),
          ),
        );
      } catch (error) {
        digest = {
          ok: false,
          status:
            error instanceof Error ? error.message : String(error || "failed"),
        };
      }
      for (const key of exportDigestKeys(evidence, digest)) {
        digestsByKey[key] = digest;
      }
    }),
  );
  return digestsByKey;
}

function pruneGraphToTopicSubgraph(
  graph: SynthesisExportGraphSnapshot,
  topicId: string,
): SynthesisExportGraphSnapshot {
  const scope = (graph.topicScopes || []).find(
    (entry) => entry.topicId === topicId,
  );
  const sourceNodeIds = new Set(scope?.nodeIds || []);
  if (!sourceNodeIds.size) {
    return {
      ...graph,
      filters: {
        ...graph.filters,
        topicId,
        search: "",
      },
      topicScopes: scope ? [scope] : [],
      selectedTopicScope: scope,
      nodes: graph.visibleNodes,
      edges: graph.visibleEdges,
      hoverOnlyNodes: [],
      hoverOnlyEdges: [],
    };
  }

  const scopedNodeIds = new Set(sourceNodeIds);
  for (const edge of [...graph.edges, ...graph.hoverOnlyEdges]) {
    if (sourceNodeIds.has(edge.source) || sourceNodeIds.has(edge.target)) {
      scopedNodeIds.add(edge.source);
      scopedNodeIds.add(edge.target);
    }
  }
  const isScopedEdge = (edge: { source: string; target: string }) =>
    scopedNodeIds.has(edge.source) &&
    scopedNodeIds.has(edge.target) &&
    (sourceNodeIds.has(edge.source) || sourceNodeIds.has(edge.target));
  const nodes = graph.nodes.filter((node) => scopedNodeIds.has(node.id));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter(
    (edge) =>
      nodeIds.has(edge.source) &&
      nodeIds.has(edge.target) &&
      isScopedEdge(edge),
  );
  const hoverOnlyNodes = graph.hoverOnlyNodes.filter((node) =>
    scopedNodeIds.has(node.id),
  );
  const hoverOnlyNodeIds = new Set(hoverOnlyNodes.map((node) => node.id));
  const hoverOnlyEdges = graph.hoverOnlyEdges.filter(
    (edge) =>
      (nodeIds.has(edge.source) || hoverOnlyNodeIds.has(edge.source)) &&
      (nodeIds.has(edge.target) || hoverOnlyNodeIds.has(edge.target)) &&
      isScopedEdge(edge),
  );
  const visibleNodeIds = new Set(
    graph.visibleNodes
      .filter((node) => nodeIds.has(node.id))
      .map((node) => node.id),
  );
  const visibleEdges = graph.visibleEdges.filter(
    (edge) =>
      visibleNodeIds.has(edge.source) &&
      visibleNodeIds.has(edge.target) &&
      isScopedEdge(edge),
  );

  return {
    ...graph,
    filters: {
      ...graph.filters,
      topicId,
      search: "",
    },
    topicScopes: scope ? [scope] : [],
    selectedTopicScope: scope,
    nodes,
    edges,
    hoverOnlyNodes,
    hoverOnlyEdges,
    visibleNodes: graph.visibleNodes.filter((node) =>
      visibleNodeIds.has(node.id),
    ),
    visibleEdges,
  };
}

const SYNTHESIS_GRAPH_EXPORT_NODE_LIMIT = 50_000;
const SYNTHESIS_GRAPH_EXPORT_EDGE_LIMIT = 100_000;

async function readCompleteGraphSurfaceForExport(
  client: Awaited<ReturnType<typeof getDefaultSynthesisClient>>,
  state: SynthesisUiState,
): Promise<SynthesisUiSnapshotInput> {
  const generation = 1;
  let window = createSynthesisCitationGraphWindow<
    SynthesisUiGraphNode,
    SynthesisUiGraphEdge
  >({
    generation,
    nodeSoftLimit: SYNTHESIS_GRAPH_EXPORT_NODE_LIMIT,
    edgeSoftLimit: SYNTHESIS_GRAPH_EXPORT_EDGE_LIMIT,
  });
  let cursor: string | undefined;
  let expectedGraphHash: string | undefined;
  let accumulated: SynthesisUiSnapshotInput | undefined;

  do {
    const pageInput = toSynthesisUiSnapshotInput(
      await client.workbench.readSurface({
        surface: "graph",
        state: toSynthesisWorkbenchReadState(state, {
          graphWindowCursor: cursor,
          expectedGraphHash,
        }),
      }),
    );
    const graph = pageInput.graph;
    const page = graph?.page as
      | (SynthesisCitationGraphPageMetadata & Record<string, unknown>)
      | undefined;
    const graphHash = String(graph?.graph_hash || "").trim();
    const querySignature = String(page?.querySignature || "").trim();
    if (!graph || !page || !graphHash || !querySignature) {
      throw new SynthesisClientError(
        "internal",
        "Citation graph export received an incomplete page",
        { reason: "graph_export_page_invalid" },
      );
    }
    const hoverNodeIds = new Set(
      (graph.hoverOnlyNodes || []).map((node) => node.id),
    );
    const hoverEdgeIds = new Set(
      (graph.hoverOnlyEdges || []).map((edge) => edge.id),
    );
    const merged = mergeSynthesisCitationGraphPage(window, {
      generation,
      graphHash,
      querySignature,
      nodes: (graph.nodes || []).filter(
        (node) =>
          node.visibility !== "hover_only" && !hoverNodeIds.has(node.id),
      ),
      edges: (graph.edges || []).filter(
        (edge) =>
          edge.visibility !== "hover_only" && !hoverEdgeIds.has(edge.id),
      ),
      hoverOnlyNodes: graph.hoverOnlyNodes || [],
      hoverOnlyEdges: graph.hoverOnlyEdges || [],
      nextCursor: String(page.nextCursor || "").trim() || undefined,
      hasMore: page.hasMore,
      totalNodes: graphPageNumber(page.totalNodes),
      totalEdges: graphPageNumber(page.totalEdges),
      totalHoverNodes: graphPageNumber(page.totalHoverNodes),
      totalHoverEdges: graphPageNumber(page.totalHoverEdges),
    });
    if (!merged.accepted) {
      throw new SynthesisClientError(
        "conflict",
        "Citation graph changed while the export was being assembled",
        { reason: merged.reason || "basis_mismatch" },
      );
    }
    window = merged.window;
    if (window.status === "paused") {
      throw new SynthesisClientError(
        "conflict",
        "Citation graph export exceeded its safety limit",
        { reason: "graph_export_limit_exceeded" },
      );
    }
    accumulated = {
      ...pageInput,
      graph: {
        ...graph,
        nodes: [...window.nodes, ...window.hoverOnlyNodes],
        edges: [...window.edges, ...window.hoverOnlyEdges],
        hoverOnlyNodes: [...window.hoverOnlyNodes],
        hoverOnlyEdges: [...window.hoverOnlyEdges],
        page: {
          ...page,
          nextCursor: window.nextCursor || "",
          hasMore: window.hasMore,
          windowStatus: window.status,
        },
      },
    };
    cursor = window.nextCursor;
    expectedGraphHash = window.graphHash;
  } while (window.hasMore && cursor);

  if (!accumulated || window.hasMore) {
    throw new SynthesisClientError(
      "internal",
      "Citation graph export could not reach a complete page window",
      { reason: "graph_export_incomplete" },
    );
  }
  return accumulated;
}

async function buildTopicDetailHtmlExport(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
) {
  const client = await getDefaultSynthesisClient();
  const detail = (await client.workbench.readTopicDetail({
    topicId,
  })) as SynthesisTopicDetailDto;
  const readerState = applySynthesisUiAction(runtime.state, {
    action: "showArtifactReader",
    payload: { topicId },
  }).state;
  const graphState = applySynthesisUiAction(readerState, {
    action: "setGraphView",
    payload: { topicId, selectedElement: null },
  }).state;
  const graphLayoutAlgorithms = ["force", "radial", "components"] as const;
  const graphLayoutStates = graphLayoutAlgorithms.map((layoutAlgorithm) => ({
    layoutAlgorithm,
    state: applySynthesisUiAction(readerState, {
      action: "setGraphView",
      payload: { topicId, selectedElement: null, layoutAlgorithm },
    }).state,
  }));
  const [conceptInput, graphInputs, digestsByKey, assets] = await Promise.all([
    client.workbench
      .readSurface({
        surface: "concepts",
        state: toSynthesisWorkbenchReadState(graphState),
      })
      .then(toSynthesisUiSnapshotInput),
    Promise.all(
      graphLayoutStates.map(async (entry) => ({
        ...entry,
        input: await readCompleteGraphSurfaceForExport(client, entry.state),
      })),
    ),
    resolveTopicExportDigests(detail, topicId),
    readSynthesisExportAssets(),
  ]);
  const primaryGraphInput =
    graphInputs.find((entry) => entry.layoutAlgorithm === "force") ||
    graphInputs[0];
  if (!primaryGraphInput) {
    throw new Error("No citation graph layout input was available for export");
  }
  const snapshot = buildSynthesisUiSnapshot(
    {
      ...conceptInput,
      ...primaryGraphInput.input,
      libraryId: primaryGraphInput.input.libraryId || conceptInput.libraryId,
    },
    primaryGraphInput.state,
  );
  const topicScopedGraph = pruneGraphToTopicSubgraph(snapshot.graph, topicId);
  const graphLayouts = Object.fromEntries(
    graphInputs.map((entry) => {
      const layoutSnapshot = buildSynthesisUiSnapshot(
        {
          ...entry.input,
          libraryId: entry.input.libraryId || conceptInput.libraryId,
        },
        entry.state,
      );
      return [
        entry.layoutAlgorithm,
        pruneGraphToTopicSubgraph(layoutSnapshot.graph, topicId),
      ];
    }),
  );
  const i18n = buildSynthesisWorkbenchI18nEnvelope();
  const envelope = {
    version: 1,
    generatedAt: new Date().toISOString(),
    i18n,
    snapshot: {
      ...snapshot,
      graph: topicScopedGraph,
    },
    topicDetail: detail,
    digestsByKey,
    graphLayouts,
  };
  const title =
    cleanReportExportString(detail.title) ||
    cleanReportExportString(detail.topicId) ||
    localize("synthesis-page-title", "Synthesis Workbench");
  return [
    "<!doctype html>",
    `<html lang="${escapeHtmlText(i18n.locale)}">`,
    "<head>",
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${escapeHtmlText(title)}</title>`,
    `<script>${inlineScriptText(assets.themeJs)}</script>`,
    `<style>${assets.themeCss}\n${assets.iconsCss}\n${assets.topicTimelineCss}\n${assets.katexCss}\n${assets.synthesisCss}</style>`,
    "</head>",
    '<body class="synthesis-standalone-export">',
    '<div id="app" class="synthesis-root"></div>',
    `<script>window.__zoteroSkillsSynthesisTopicExport=${jsonScriptText(envelope)};</script>`,
    `<script>${inlineScriptText(assets.markdownItJs)}</script>`,
    `<script>${inlineScriptText(assets.katexJs)}</script>`,
    `<script>${inlineScriptText(assets.texmathJs)}</script>`,
    `<script>${inlineScriptText(assets.markdownRendererJs)}</script>`,
    `<script>${inlineScriptText(assets.appJs)}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

async function exportTopicDetailHtml(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
  outputPath: string,
) {
  if (!topicId) {
    throw new Error("exportTopicDetailHtml requires topicId");
  }
  if (!outputPath) {
    return;
  }
  await writeRuntimeTextFile(
    outputPath,
    await buildTopicDetailHtmlExport(runtime, topicId),
  );
}

async function buildTopicSlidesHtmlExport(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
) {
  const client = await getDefaultSynthesisClient();
  const detail = (await client.workbench.readTopicDetail({
    topicId,
  })) as SynthesisTopicDetailDto;
  const readerState = applySynthesisUiAction(runtime.state, {
    action: "showArtifactReader",
    payload: { topicId },
  }).state;
  const [conceptInput, digestsByKey, assets] = await Promise.all([
    client.workbench
      .readSurface({
        surface: "concepts",
        state: toSynthesisWorkbenchReadState(readerState),
      })
      .then(toSynthesisUiSnapshotInput),
    resolveTopicExportDigests(detail, topicId),
    readSynthesisSlidesExportAssets(),
  ]);
  const snapshot = buildSynthesisUiSnapshot(conceptInput, readerState);
  const i18n = buildSynthesisWorkbenchI18nEnvelope();
  const envelope = {
    version: 1,
    generatedAt: new Date().toISOString(),
    i18n,
    libraryId: snapshot.libraryId,
    topicDetail: detail,
    concepts: snapshot.concepts,
    digestsByKey,
  };
  const title =
    cleanReportExportString(detail.title) ||
    cleanReportExportString(detail.topicId) ||
    localize("synthesis-page-title", "Synthesis Workbench");
  return [
    "<!doctype html>",
    `<html lang="${escapeHtmlText(i18n.locale)}">`,
    "<head>",
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${escapeHtmlText(title)}</title>`,
    `<script>${inlineScriptText(assets.themeJs)}</script>`,
    `<style>${assets.themeCss}\n${assets.iconsCss}\n${assets.katexCss}\n${assets.slidesCss}</style>`,
    "</head>",
    '<body class="synthesis-standalone-slides-export">',
    '<div id="app" class="synthesis-root standalone-topic-slides-export-root"></div>',
    `<script>window.__zoteroSkillsSynthesisTopicSlidesExport=${jsonScriptText(envelope)};</script>`,
    `<script>${inlineScriptText(assets.markdownItJs)}</script>`,
    `<script>${inlineScriptText(assets.katexJs)}</script>`,
    `<script>${inlineScriptText(assets.texmathJs)}</script>`,
    `<script>${inlineScriptText(assets.markdownRendererJs)}</script>`,
    `<script>${inlineScriptText(assets.appJs)}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

async function exportTopicSlidesHtml(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
  outputPath: string,
) {
  if (!topicId) {
    throw new Error("exportTopicSlidesHtml requires topicId");
  }
  if (!outputPath) {
    return;
  }
  await writeRuntimeTextFile(
    outputPath,
    await buildTopicSlidesHtmlExport(runtime, topicId),
  );
}

async function exportTopicSynthesisReport(
  runtime: SynthesisWorkbenchRuntime,
  topicId: string,
) {
  if (!topicId) {
    throw new Error("exportTopicSynthesisReport requires topicId");
  }
  const client = await getDefaultSynthesisClient();
  const report = await client.topics.getTopicReport({
    topicId,
  });
  const markdown = cleanReportExportString(
    (report as Record<string, unknown>).markdown,
  );
  if (!markdown) {
    throw new Error("Synthesis report body is unavailable.");
  }
  const title =
    cleanReportExportString((report as Record<string, unknown>).title) ||
    topicId;
  const outputPath = await pickTopicReportExportPath(
    runtime,
    safeTopicReportExportFileName(title),
  );
  if (!outputPath) {
    return;
  }
  await writeRuntimeTextFile(
    outputPath,
    markdown.endsWith("\n") ? markdown : `${markdown}\n`,
  );
}

function citationGraphItemKeyFromNodeId(nodeId: string) {
  const prefix = "zotero:item:";
  return nodeId.startsWith(prefix) ? nodeId.slice(prefix.length).trim() : "";
}

async function selectZoteroItem(
  runtime: SynthesisWorkbenchRuntime,
  args: { libraryId: number; itemKey: string },
) {
  const itemKey = String(args.itemKey || "").trim();
  const libraryId = Math.max(0, Math.floor(Number(args.libraryId) || 0));
  if (!libraryId || !itemKey) {
    throw new Error("A Zotero library item is required.");
  }
  const zotero = (globalThis as any).Zotero;
  const item = zotero?.Items?.getByLibraryAndKey?.(libraryId, itemKey);
  if (!item) {
    throw new Error(`Zotero item ${libraryId}:${itemKey} was not found.`);
  }
  const itemId = Math.max(0, Math.floor(Number(item.id || item.itemID) || 0));
  if (!itemId) {
    throw new Error(`Zotero item ${libraryId}:${itemKey} has no item id.`);
  }
  const hostWindow = resolveWorkflowHostWindow(runtime.window);
  if (!hostWindow) {
    throw new Error("Zotero main window is unavailable.");
  }
  const pane = (hostWindow as unknown as { ZoteroPane?: unknown } | undefined)
    ?.ZoteroPane as
    | {
        selectItem?: (itemId: number) => Promise<unknown> | unknown;
        selectItems?: (itemIds: number[]) => Promise<unknown> | unknown;
      }
    | undefined;
  if (typeof pane?.selectItem === "function") {
    await pane.selectItem(itemId);
  } else if (typeof pane?.selectItems === "function") {
    await pane.selectItems([itemId]);
  } else {
    throw new Error("Zotero pane cannot select items.");
  }
  (hostWindow as unknown as { focus?: () => void } | undefined)?.focus?.();
  return hostWindow;
}

async function openZoteroItemFromCitationGraphNode(
  runtime: SynthesisWorkbenchRuntime,
  args: Record<string, unknown>,
) {
  const nodeId = String(args.nodeId || "").trim();
  const itemKey =
    citationGraphItemKeyFromNodeId(nodeId) || String(args.itemKey || "").trim();
  const libraryId = Math.max(0, Math.floor(Number(args.libraryId) || 0));
  await selectZoteroItem(runtime, { libraryId, itemKey });
}

function currentGraphLayoutBasis(
  runtime: SynthesisWorkbenchRuntime,
  layoutAlgorithm: SynthesisUiLayoutAlgorithm,
):
  | Pick<SynthesisWorkbenchGraphLayoutFailure, "graphHash" | "layoutAlgorithm">
  | undefined {
  const graphHash = String(
    runtime.snapshotInput?.graph?.graph_hash || "",
  ).trim();
  return graphHash ? { graphHash, layoutAlgorithm } : undefined;
}

async function recomputeWorkbenchCitationGraphLayout(
  runtime: SynthesisWorkbenchRuntime,
  layoutAlgorithm: SynthesisUiLayoutAlgorithm,
  force = false,
) {
  const basis = currentGraphLayoutBasis(runtime, layoutAlgorithm);
  const key = `${basis?.graphHash || "missing"}:${layoutAlgorithm}`;
  const existing = runtime.graphLayoutRefreshes.get(key);
  if (existing) return existing;
  const refresh = (async () => {
    const otherRefresh = Array.from(
      runtime.graphLayoutRefreshes.entries(),
    ).find(([otherKey]) => otherKey !== key)?.[1];
    if (otherRefresh) await otherRefresh.catch(() => undefined);
    const client = await getDefaultSynthesisClient();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const result = classifySynthesisWorkbenchGraphMutationResult(
          (await observePublicMaintenanceOperation(
            runtime,
            client,
            await client.graph.recomputeCitationGraphLayout({
              algorithm: layoutAlgorithm,
              ...(force ? { force: true } : {}),
            }),
            {
              deadlineMs: 130_000,
            },
          )) as SynthesisGraphCommandResult,
        );
        runtime.graphLayoutFailure = undefined;
        return result;
      } catch (error) {
        if (!isSynthesisWorkbenchGraphApplicationBusyError(error)) {
          if (basis) {
            runtime.graphLayoutFailure =
              createSynthesisWorkbenchGraphLayoutFailure({
                ...basis,
                error,
              });
            await sendSurface(runtime, "graph", {
              refreshFromService: false,
            }).catch(() => undefined);
          }
          throw error;
        }
        runtime.graphLayoutFailure = undefined;
        const observed = await observeCurrentCitationGraphLayout(
          runtime,
          layoutAlgorithm,
          { maxAttempts: 8 },
        );
        if (observed || attempt === 2) {
          return { status: "busy_observed" };
        }
        await sendSurface(runtime, "graph", {
          refreshFromService: true,
        });
        await delay(250 * (attempt + 1));
      }
    }
    return { status: "busy_observed" };
  })();
  runtime.graphLayoutRefreshes.set(key, refresh);
  try {
    return await refresh;
  } finally {
    if (runtime.graphLayoutRefreshes.get(key) === refresh) {
      runtime.graphLayoutRefreshes.delete(key);
    }
  }
}

async function observeCurrentCitationGraphLayout(
  runtime: SynthesisWorkbenchRuntime,
  layoutAlgorithm: SynthesisUiLayoutAlgorithm,
  options: { maxAttempts?: number } = {},
) {
  const maxAttempts = Math.max(1, options.maxAttempts || 20);
  const expectedGraphHash = String(
    runtime.snapshotInput?.graph?.graph_hash || "",
  ).trim();
  const client = await getDefaultSynthesisClient();
  for (
    let attempt = 0;
    !runtime.cleanedUp && attempt < maxAttempts;
    attempt += 1
  ) {
    const layout = await client.graph.getPersistedLayout({
      scope: "full",
      algorithm: layoutAlgorithm,
      maxNodes: 1,
      maxEdges: 1,
      allowTruncated: true,
    });
    if (
      expectedGraphHash &&
      layout.graph_hash &&
      layout.graph_hash !== expectedGraphHash
    ) {
      return undefined;
    }
    if (layout.layout_status === "ready" || layout.layout_status === "failed") {
      return layout.layout_status;
    }
    await delay(250);
  }
  return undefined;
}

function reportWorkbenchError(error: unknown, win?: _ZoteroTypes.MainWindow) {
  const hostWindow = resolveWorkflowHostWindow(win);
  if (!hostWindow) {
    return;
  }
  const message =
    error instanceof Error ? error.message : String(error || "unknown error");
  const details =
    error && typeof error === "object"
      ? (error as { details?: unknown }).details
      : undefined;
  const record =
    details && typeof details === "object" && !Array.isArray(details)
      ? (details as Record<string, unknown>)
      : undefined;
  const code = [record?.reason, record?.sidecarCode].find(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  alertWindow(hostWindow, code ? `${message} (reason: ${code})` : message);
}

function confirmWorkbenchAction(
  message: string,
  win?: _ZoteroTypes.MainWindow,
) {
  const hostWindow = resolveWorkflowHostWindow(win);
  const confirmFn = (
    hostWindow as unknown as { confirm?: (message: string) => boolean }
  )?.confirm;
  if (typeof confirmFn === "function") {
    return confirmFn.call(hostWindow, message);
  }
  const globalConfirm = (
    globalThis as { confirm?: (message: string) => boolean }
  ).confirm;
  return typeof globalConfirm === "function" ? globalConfirm(message) : true;
}

function handleAction(
  runtime: SynthesisWorkbenchRuntime,
  envelope: SynthesisWorkbenchActionEnvelope,
) {
  if (!runtime) {
    return;
  }
  if (envelope.action === "navigateIndexWindow") {
    void navigateIndexWindow(runtime, envelope.payload || {});
    return;
  }
  if (
    envelope.action === "continueGraphWindow" ||
    envelope.action === "retryGraphWindow"
  ) {
    const current = runtime.graphWindow;
    const requestId = runtime.latestSurfaceRequestBySurface.graph;
    if (!current || !requestId || !isActiveSurface(runtime, "graph")) return;
    runtime.graphWindow =
      envelope.action === "continueGraphWindow"
        ? continueSynthesisCitationGraphWindow(current)
        : retrySynthesisCitationGraphWindow(current);
    if (runtime.snapshotInput?.graph?.page) {
      runtime.snapshotInput.graph.page = {
        ...runtime.snapshotInput.graph.page,
        windowStatus: runtime.graphWindow.status,
      };
    }
    const request: SurfaceRefreshRequestMeta = {
      requestId,
      surface: "graph",
      selectedTabAtRequest: "graph",
      refreshFromService: true,
      libraryReadModelRevision: runtime.libraryReadModelRevision,
      startedAt: new Date().toISOString(),
    };
    publishGraphPage(runtime, request);
    void loadGraphContinuationPages(runtime, request, runtime.graphGeneration);
    return;
  }
  if (envelope.action === "openSynthesisSidecarDiagnostics") {
    void openTaskDashboard({
      initialTabKey: "synthesis-sidecar",
      chromeWindow: runtime.window,
    });
    return;
  }
  if (envelope.action === "retrySynthesisSidecar") {
    void recoverDefaultSynthesisProductionOwner()
      .then(() => sendChrome(runtime, { refreshFromService: false }))
      .catch((error) => reportWorkbenchError(error, runtime.window));
    return;
  }
  if (envelope.action === "expandGraphNeighborhood") {
    void expandGraphNeighborhood(runtime, envelope.payload || {}).catch(
      (error) => reportWorkbenchError(error, runtime.window),
    );
    return;
  }
  const previousState = runtime.state;
  const result = applySynthesisUiAction(runtime.state, {
    action: envelope.action,
    payload: envelope.payload,
  } satisfies SynthesisUiAction);
  if (!result.handled) {
    void sendActiveSurface(runtime, {
      refreshFromService: false,
    });
    return;
  }
  runtime.state = result.state;
  const graphQueryChanged =
    runtime.state.selectedTab === "graph" &&
    ((envelope.action === "setFilters" && Boolean(envelope.payload?.graph)) ||
      (envelope.action === "setGraphView" &&
        ["role", "topicId", "nodeKinds", "showLowSignalReferences"].some(
          (field) => field in (envelope.payload || {}),
        )));
  if (graphQueryChanged) {
    void sendSurface(runtime, "graph", { refreshFromService: true });
    return;
  }
  if (envelope.action === "ready") {
    void sendChrome(runtime, { refreshFromService: true });
    return;
  }
  if (envelope.action === "refresh") {
    if (runtime.state.selectedTab === "registry")
      markSurfaceDirty(runtime, "index");
    void sendChrome(runtime, { refreshFromService: true });
    scheduleActiveSurfaceRefresh(runtime, { refreshFromService: true });
    return;
  }
  if (envelope.action === "selectTab") {
    void sendChrome(runtime, { refreshFromService: false });
    if (runtime.state.selectedTab === "graph") {
      void refreshGraphLayoutIfNeeded(runtime).catch((error) =>
        reportWorkbenchError(error, runtime.window),
      );
    } else {
      scheduleActiveSurfaceRefresh(runtime);
    }
    return;
  }
  if (envelope.action === "setFilters") {
    const registryFilters =
      envelope.payload &&
      typeof envelope.payload === "object" &&
      "registry" in envelope.payload &&
      envelope.payload.registry &&
      typeof envelope.payload.registry === "object"
        ? (envelope.payload.registry as Record<string, unknown>)
        : undefined;
    const registryScopeChanged =
      runtime.state.selectedTab === "registry" &&
      surfaceQueryKey(previousState, "index") !==
        surfaceQueryKey(runtime.state, "index");
    const registryExpandedChanged =
      runtime.state.selectedTab === "registry" &&
      Boolean(registryFilters && "expandedSourceRefs" in registryFilters) &&
      previousState.registry.expandedSourceRefs.join("\n") !==
        runtime.state.registry.expandedSourceRefs.join("\n");
    const reviewsFilterChanged =
      runtime.state.selectedTab === "reviews" &&
      envelope.payload &&
      typeof envelope.payload === "object" &&
      "reviews" in envelope.payload;
    if (registryScopeChanged) {
      runtime.indexGeneration = (runtime.indexGeneration || 0) + 1;
      runtime.state = {
        ...runtime.state,
        registry: { ...runtime.state.registry, expandedSourceRefs: [] },
      };
    }
    if (
      registryExpandedChanged &&
      !registryScopeChanged &&
      !runtime.snapshotInputLocked
    ) {
      void hydrateIndex(runtime);
      void sendActiveSurface(runtime, { refreshFromService: false });
      return;
    }
    void sendActiveSurface(runtime, {
      refreshFromService:
        reviewsFilterChanged || registryScopeChanged || registryExpandedChanged,
    });
    return;
  }
  if (result.hostCommand?.command === "openPreferences") {
    void addon.hooks.onPrefsEvent("openPreferencesPane", {
      window: runtime.window,
    });
  }
  if (result.hostCommand?.command === "runSynthesizeTopic") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const plannedTopicId = String(commandArgs.plannedTopicId || "").trim();
    runWorkbenchCommandOnce(
      runtime,
      "runSynthesizeTopic",
      plannedTopicId ? { plannedTopicId } : {},
      () =>
        runCreateTopicSynthesisFromWorkbench({
          hostWindow: runtime.window,
          ...(plannedTopicId ? { plannedTopicId } : {}),
        }),
    );
    return;
  }
  if (result.hostCommand?.command === "runTagBootstrapper") {
    runWorkbenchCommandOnce(runtime, "runTagBootstrapper", {}, () =>
      runTagBootstrapperFromWorkbench({
        hostWindow: runtime.window,
      }),
    );
    return;
  }
  if (result.hostCommand?.command === "runRegistryItemWorkflow") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const libraryId = Math.max(
      0,
      Math.floor(Number(commandArgs.libraryId) || 0),
    );
    const itemKey = String(commandArgs.itemKey || "").trim();
    const workflowId = String(commandArgs.workflowId || "").trim();
    runWorkbenchCommandOnce(
      runtime,
      "runRegistryItemWorkflow",
      { libraryId, itemKey, workflowId },
      () =>
        runRegistryItemWorkflowFromWorkbench(runtime, {
          libraryId,
          itemKey,
          workflowId,
        }),
    );
    return;
  }
  if (result.hostCommand?.command === "submitTopicSynthesisUpdate") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    const language = String(commandArgs.language || "auto").trim();
    runWorkbenchCommandOnce(
      runtime,
      "submitTopicSynthesisUpdate",
      { topicId, language },
      () =>
        runUpdateTopicSynthesisFromWorkbench({
          hostWindow: runtime.window,
          topicId,
          language,
        }),
    );
    return;
  }
  if (result.hostCommand?.command === "manualRecomputeLayout") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const algorithm =
      String(
        commandArgs.algorithm ||
          commandArgs.preset ||
          runtime.state.graph.layoutAlgorithm,
      ).trim() || runtime.state.graph.layoutAlgorithm;
    runWorkbenchCommandOnce(
      runtime,
      "manualRecomputeLayout",
      { algorithm },
      () =>
        recomputeWorkbenchCitationGraphLayout(
          runtime,
          algorithm as SynthesisUiLayoutAlgorithm,
          true,
        ),
    );
    return;
  }
  if (result.hostCommand?.command === "rebuildCitationGraphCacheNow") {
    runWorkbenchCommandOnce(
      runtime,
      "rebuildCitationGraphCacheNow",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return classifySynthesisWorkbenchGraphMutationResult(
          (await observePublicMaintenanceOperation(
            runtime,
            client,
            await client.graph.rebuildCitationGraphCacheNow(),
          )) as SynthesisGraphCommandResult,
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (
    result.hostCommand?.command === "refreshCitationGraphCacheIncrementalNow"
  ) {
    runWorkbenchCommandOnce(
      runtime,
      "refreshCitationGraphCacheIncrementalNow",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return classifySynthesisWorkbenchGraphMutationResult(
          (await observePublicMaintenanceOperation(
            runtime,
            client,
            await client.graph.refreshCitationGraphCacheIncrementalNow(),
          )) as SynthesisGraphCommandResult,
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "retryCitationGraphCacheRebuild") {
    runWorkbenchCommandOnce(
      runtime,
      "retryCitationGraphCacheRebuild",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return classifySynthesisWorkbenchGraphMutationResult(
          (await observePublicMaintenanceOperation(
            runtime,
            client,
            await client.graph.retryCitationGraphCacheRebuild(),
          )) as SynthesisGraphCommandResult,
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "validateTagVocabulary") {
    runWorkbenchCommandOnce(runtime, "validateTagVocabulary", {}, async () => {
      const client = await getDefaultSynthesisClient();
      return client.tags.validateTagVocabulary();
    });
    return;
  }
  if (result.hostCommand?.command === "rebuildTagVocabularyIndex") {
    runWorkbenchCommandOnce(
      runtime,
      "rebuildTagVocabularyIndex",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.tags.rebuildTagVocabularyIndex(),
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "auditConceptAliases") {
    runWorkbenchCommandOnce(runtime, "auditConceptAliases", {}, async () => {
      const client = await getDefaultSynthesisClient();
      return client.concepts.auditConceptAliases();
    });
    return;
  }
  if (result.hostCommand?.command === "rebuildConceptKbIndex") {
    runWorkbenchCommandOnce(
      runtime,
      "rebuildConceptKbIndex",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.concepts.rebuildConceptKbIndex(),
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "rebuildTopicGraphIndex") {
    runWorkbenchCommandOnce(
      runtime,
      "rebuildTopicGraphIndex",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.topicGraph.rebuildTopicGraphIndex(),
        );
      },
      { deferStart: true },
    );
    return;
  }
  if (
    result.hostCommand?.command === "acceptTopicGraphRelation" ||
    result.hostCommand?.command === "rejectTopicGraphRelation"
  ) {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const edgeId = String(commandArgs.edgeId || "").trim();
    if (edgeId) {
      const command = result.hostCommand.command;
      runWorkbenchCommandOnce(runtime, command, { edgeId }, async () => {
        const client = await getDefaultSynthesisClient();
        return (
          command === "acceptTopicGraphRelation"
            ? client.topicGraph.acceptTopicGraphRelation({ edgeId })
            : client.topicGraph.rejectTopicGraphRelation({ edgeId })
        ).then(failOnDiagnostic);
      });
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "applyTopicGraphReviewAction") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const reviewId = String(commandArgs.reviewId || "").trim();
    const action =
      String(commandArgs.action || "").trim() === "approve_suggested"
        ? "approve_suggested"
        : "reject";
    runWorkbenchCommandOnce(
      runtime,
      "applyTopicGraphReviewAction",
      { reviewId, action },
      async () => {
        const client = await getDefaultSynthesisClient();
        return client.topicGraph
          .applyTopicGraphReviewAction({
            reviewId,
            action,
          })
          .then(failOnDiagnostic);
      },
    );
    return;
  }
  if (
    result.hostCommand?.command === "rejectTopicDiscoveryHint" ||
    result.hostCommand?.command === "restoreTopicDiscoveryHint"
  ) {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const hintId = String(commandArgs.hintId || "").trim();
    if (hintId) {
      const command = result.hostCommand.command;
      runWorkbenchCommandOnce(runtime, command, { hintId }, async () => {
        const client = await getDefaultSynthesisClient();
        return (
          command === "rejectTopicDiscoveryHint"
            ? client.topics.rejectTopicDiscoveryHint({ hintId })
            : client.topics.restoreTopicDiscoveryHint({ hintId })
        ).then(failOnDiagnostic);
      });
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "updateConceptDisplayText") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const conceptId = String(commandArgs.conceptId || "").trim();
    const fields =
      commandArgs.fields && typeof commandArgs.fields === "object"
        ? (commandArgs.fields as Record<string, string>)
        : {};
    if (conceptId && Object.keys(fields).length) {
      runWorkbenchCommandOnce(
        runtime,
        "updateConceptDisplayText",
        { conceptId },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.concepts.updateConceptDisplayText({
            conceptId,
            fields,
          });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "applyConceptReviewAction") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const reviewId = String(commandArgs.reviewId || "").trim();
    const action = String(commandArgs.action || "").trim();
    const targetConceptId = String(commandArgs.targetConceptId || "").trim();
    if (
      reviewId &&
      (action === "approve_create" ||
        action === "merge_into_existing" ||
        action === "reject" ||
        action === "keep_alias" ||
        action === "remove_alias")
    ) {
      runWorkbenchCommandOnce(
        runtime,
        "applyConceptReviewAction",
        { reviewId, action, targetConceptId },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.concepts
            .applyConceptReviewAction({
              reviewId,
              action,
              targetConceptId: targetConceptId || undefined,
            })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "deleteConceptEntry") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const conceptIds = Array.isArray(commandArgs.conceptIds)
      ? commandArgs.conceptIds
          .map((conceptId) => String(conceptId || "").trim())
          .filter(Boolean)
      : [String(commandArgs.conceptId || "").trim()].filter(Boolean);
    if (conceptIds.length) {
      runWorkbenchCommandOnce(
        runtime,
        "deleteConceptEntry",
        { conceptId: conceptIds[0], conceptIds },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.concepts.deleteConceptEntries({
            conceptIds,
          });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "refreshReferenceSidecarNow") {
    runWorkbenchCommandOnce(
      runtime,
      "refreshReferenceSidecarNow",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.references.refreshReferenceSidecarNow(),
        ).then(failOnDiagnostic);
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "retryReferenceSidecarRefresh") {
    runWorkbenchCommandOnce(
      runtime,
      "retryReferenceSidecarRefresh",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.references.retryReferenceSidecarRefresh(),
        ).then(failOnDiagnostic);
      },
    );
    return;
  }
  if (result.hostCommand?.command === "runAdvancedReferenceMatchingNow") {
    runWorkbenchCommandOnce(
      runtime,
      "runAdvancedReferenceMatchingNow",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.references.runAdvancedReferenceMatchingNow(),
        ).then(failOnDiagnostic);
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "retryAdvancedReferenceMatching") {
    runWorkbenchCommandOnce(
      runtime,
      "retryAdvancedReferenceMatching",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.references.retryAdvancedReferenceMatching(),
        ).then(failOnDiagnostic);
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "applyCanonicalRevisionReviewAction") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const reviewItemId = String(
      commandArgs.reviewItemId || commandArgs.review_item_id || "",
    ).trim();
    const action =
      String(commandArgs.action || "").trim() === "reject"
        ? "reject"
        : "accept";
    if (reviewItemId) {
      runWorkbenchCommandOnce(
        runtime,
        "applyCanonicalRevisionReviewAction",
        { reviewItemId, action },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .applyCanonicalRevisionReviewAction({ reviewItemId, action })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "applyReferenceMatchProposalActions") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const decisions = Array.isArray(commandArgs.decisions)
      ? commandArgs.decisions
          .filter(
            (entry): entry is Record<string, unknown> =>
              !!entry && typeof entry === "object" && !Array.isArray(entry),
          )
          .flatMap((entry): SynthesisReferenceMatchProposalDecision[] => {
            const proposalId = String(
              entry.proposalId || entry.proposal_id || "",
            ).trim();
            const requestedAction = String(entry.action || "").trim();
            const action:
              | "accept"
              | "reverse_accept"
              | "reject"
              | "reopen"
              | "delete"
              | "manual_target" =
              requestedAction === "reject" ||
              requestedAction === "reverse_accept" ||
              requestedAction === "reopen" ||
              requestedAction === "delete" ||
              requestedAction === "manual_target"
                ? requestedAction
                : "accept";
            const target =
              entry.target &&
              typeof entry.target === "object" &&
              !Array.isArray(entry.target)
                ? (entry.target as Record<string, unknown>)
                : {};
            const normalizedTarget =
              String(target.kind || "") === "canonical_reference"
                ? {
                    kind: "canonical_reference" as const,
                    canonicalReferenceId: String(
                      target.canonicalReferenceId ||
                        target.canonical_reference_id ||
                        "",
                    ).trim(),
                  }
                : String(target.kind || "") === "zotero_item"
                  ? {
                      kind: "zotero_item" as const,
                      libraryId: Number(target.libraryId || target.library_id),
                      itemKey: String(
                        target.itemKey || target.item_key || "",
                      ).trim(),
                    }
                  : undefined;
            if (!proposalId) {
              return [];
            }
            if (action === "manual_target") {
              return normalizedTarget
                ? [{ proposalId, action, target: normalizedTarget }]
                : [];
            }
            return [{ proposalId, action }];
          })
      : [];
    if (decisions.length) {
      runWorkbenchCommandOnce(
        runtime,
        "applyReferenceMatchProposalActions",
        {},
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .applyReferenceMatchProposalActions({ decisions })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "applyReferenceMatchProposalAction") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const proposalId = String(commandArgs.proposalId || "").trim();
    const requestedAction = String(commandArgs.action || "").trim();
    const action =
      requestedAction === "reject" ||
      requestedAction === "reverse_accept" ||
      requestedAction === "reopen" ||
      requestedAction === "delete"
        ? requestedAction
        : "accept";
    if (proposalId) {
      runWorkbenchCommandOnce(
        runtime,
        "applyReferenceMatchProposalAction",
        { proposalId, action },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .applyReferenceMatchProposalAction({ proposalId, action })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "mergeEffectiveCanonicalReference") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const sourceEffectiveCanonicalId = String(
      commandArgs.sourceEffectiveCanonicalId ||
        commandArgs.source_effective_canonical_id ||
        "",
    ).trim();
    const targetEffectiveCanonicalId = String(
      commandArgs.targetEffectiveCanonicalId ||
        commandArgs.target_effective_canonical_id ||
        "",
    ).trim();
    if (sourceEffectiveCanonicalId && targetEffectiveCanonicalId) {
      runWorkbenchCommandOnce(
        runtime,
        "mergeEffectiveCanonicalReference",
        { sourceEffectiveCanonicalId, targetEffectiveCanonicalId },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .mergeEffectiveCanonicalReference({
              sourceEffectiveCanonicalId,
              targetEffectiveCanonicalId,
              confirmRetargetGroup: Boolean(commandArgs.confirmRetargetGroup),
            })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "applyCanonicalRevisionMergeRequests") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const requests = Array.isArray(commandArgs.requests)
      ? commandArgs.requests
          .filter(
            (entry): entry is Record<string, unknown> =>
              Boolean(entry) &&
              typeof entry === "object" &&
              !Array.isArray(entry),
          )
          .map((request) => ({
            sourceEffectiveCanonicalId: String(
              request.sourceEffectiveCanonicalId ||
                request.source_effective_canonical_id ||
                "",
            ).trim(),
            targetEffectiveCanonicalId: String(
              request.targetEffectiveCanonicalId ||
                request.target_effective_canonical_id ||
                "",
            ).trim(),
          }))
      : [];
    if (requests.length) {
      runWorkbenchCommandOnce(
        runtime,
        "applyCanonicalRevisionMergeRequests",
        { count: requests.length },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .applyCanonicalRevisionMergeRequests({ requests })
            .then(failOnDiagnostic);
        },
        { deferStart: true },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "updateCanonicalReferenceMetadata") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const canonicalReferenceId = String(
      commandArgs.canonicalReferenceId ||
        commandArgs.canonical_reference_id ||
        "",
    ).trim();
    const patch =
      commandArgs.patch &&
      typeof commandArgs.patch === "object" &&
      !Array.isArray(commandArgs.patch)
        ? { ...(commandArgs.patch as Record<string, unknown>) }
        : {};
    if ("normalizedTitle" in patch || "normalized_title" in patch) {
      patch.normalizedTitle = patch.normalizedTitle || patch.normalized_title;
      delete patch.normalized_title;
    }
    if (canonicalReferenceId) {
      runWorkbenchCommandOnce(
        runtime,
        "updateCanonicalReferenceMetadata",
        { canonicalReferenceId },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .updateCanonicalReferenceMetadata({
              canonicalReferenceId,
              patch,
            })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "archiveCanonicalReference") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const canonicalReferenceId = String(
      commandArgs.canonicalReferenceId ||
        commandArgs.canonical_reference_id ||
        "",
    ).trim();
    if (canonicalReferenceId) {
      runWorkbenchCommandOnce(
        runtime,
        "archiveCanonicalReference",
        { canonicalReferenceId },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.references
            .archiveCanonicalReference({ canonicalReferenceId })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "syncWebDavNow") {
    runWorkbenchCommandOnce(
      runtime,
      "syncWebDavNow",
      {},
      async () => {
        const client = await getFreshDefaultSynthesisClient();
        return observePublicMaintenanceOperation(
          runtime,
          client,
          await client.sync.webDav.runNow(),
        ).then(failOnSyncFailureState);
      },
      { deferStart: true },
    );
    return;
  }
  if (result.hostCommand?.command === "pauseWebDavSync") {
    runWorkbenchCommandOnce(runtime, "pauseWebDavSync", {}, async () => {
      const client = await getFreshDefaultSynthesisClient();
      return client.sync.webDav.pause();
    });
    return;
  }
  if (result.hostCommand?.command === "resumeWebDavSync") {
    runWorkbenchCommandOnce(runtime, "resumeWebDavSync", {}, async () => {
      const client = await getFreshDefaultSynthesisClient();
      return client.sync.webDav.resume();
    });
    return;
  }
  if (result.hostCommand?.command === "retryWebDavSync") {
    runWorkbenchCommandOnce(runtime, "retryWebDavSync", {}, async () => {
      const client = await getFreshDefaultSynthesisClient();
      return observePublicMaintenanceOperation(
        runtime,
        client,
        await client.sync.webDav.retry(),
      ).then(failOnSyncFailureState);
    });
    return;
  }
  if (result.hostCommand?.command === "resolveWebDavSyncConflict") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const action = (String(commandArgs.action || "").trim() ||
      "keep_local") as SynthesisSyncConflictResolutionAction;
    runWorkbenchCommandOnce(
      runtime,
      "resolveWebDavSyncConflict",
      { action },
      async () => {
        const client = await getFreshDefaultSynthesisClient();
        return client.sync.webDav.resolveConflict({ action });
      },
    );
    return;
  }
  if (result.hostCommand?.command === "exportTagVocabulary") {
    runWorkbenchCommandOnce(runtime, "exportTagVocabulary", {}, async () => {
      const client = await getDefaultSynthesisClient();
      const { allowedTags } =
        await client.tags.exportTagVocabularyForRegulator();
      const clipboard = runtime.hostWindow.navigator?.clipboard;
      if (typeof clipboard?.writeText !== "function") {
        throw new Error("Clipboard unavailable");
      }
      await clipboard.writeText(`${allowedTags.join("\n")}\n`);
    });
    return;
  }
  if (
    result.hostCommand?.command === "importTagVocabulary" ||
    result.hostCommand?.command === "previewTagVocabularyImport"
  ) {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    if (typeof commandArgs.payload === "string" && commandArgs.payload.trim()) {
      runWorkbenchCommandOnce(
        runtime,
        "previewTagVocabularyImport",
        {},
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.tags.previewTagVocabularyImport({
            payload: commandArgs.payload as string,
          });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "updateStagedTagSuggestion") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const originalTag = String(
      commandArgs.originalTag || commandArgs.tag || "",
    ).trim();
    const tag = String(commandArgs.tag || "").trim();
    if (tag) {
      const facet = String(commandArgs.facet || tag.split(":")[0] || "topic");
      const note = String(commandArgs.note || "");
      const sourceFlow = String(
        commandArgs.source_flow || "tag-regulator-suggest",
      );
      const parentBindings = Array.isArray(commandArgs.parent_bindings)
        ? commandArgs.parent_bindings
        : [];
      runWorkbenchCommandOnce(
        runtime,
        "updateStagedTagSuggestion",
        { tag },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.tags.updateStagedTagSuggestion({
            originalTag,
            tag,
            facet,
            note,
            sourceFlow,
            parentBindings,
          });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "updateTagVocabularyEntry") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const originalTag = String(
      commandArgs.originalTag || commandArgs.tag || "",
    ).trim();
    const tag = String(commandArgs.tag || "").trim();
    if (originalTag && tag) {
      const facet = String(commandArgs.facet || tag.split(":")[0] || "topic");
      const note = String(commandArgs.note || "");
      runWorkbenchCommandOnce(
        runtime,
        "updateTagVocabularyEntry",
        { originalTag },
        async () => {
          const requestedFacet = String(
            commandArgs.facet || tag.split(":")[0] || "topic",
          );
          if (
            (isBuiltinStatusTag(originalTag) &&
              (tag !== originalTag ||
                requestedFacet !== BUILTIN_STATUS_FACET ||
                commandArgs.deprecated === true ||
                String(commandArgs.replacement || "").trim())) ||
            (!isBuiltinStatusTag(originalTag) && isBuiltinStatusTag(tag))
          ) {
            throw new Error("Builtin tag identity is protected");
          }
          const client = await getDefaultSynthesisClient();
          return client.tags
            .updateTagVocabularyEntry({ originalTag, tag, facet, note })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "deleteTagVocabularyEntry") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const originalTag = String(
      commandArgs.originalTag || commandArgs.tag || "",
    ).trim();
    if (originalTag) {
      runWorkbenchCommandOnce(
        runtime,
        "deleteTagVocabularyEntry",
        { originalTag },
        async () => {
          if (isBuiltinStatusTag(originalTag)) {
            throw new Error("Builtin tags cannot be deleted");
          }
          const client = await getDefaultSynthesisClient();
          return client.tags
            .deleteTagVocabularyEntry({ originalTag })
            .then(failOnDiagnostic);
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "promoteStagedTagSuggestions") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const tags = Array.isArray(commandArgs.tags)
      ? commandArgs.tags.map((tag) => String(tag || "").trim()).filter(Boolean)
      : [String(commandArgs.tag || "").trim()].filter(Boolean);
    if (tags.length) {
      runWorkbenchCommandOnce(
        runtime,
        "promoteStagedTagSuggestions",
        { tag: tags[0], tags },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.tags.promoteStagedTagSuggestions({ tags });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "discardStagedTagSuggestions") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const tags = Array.isArray(commandArgs.tags)
      ? commandArgs.tags.map((tag) => String(tag || "").trim()).filter(Boolean)
      : [String(commandArgs.tag || "").trim()].filter(Boolean);
    if (tags.length) {
      runWorkbenchCommandOnce(
        runtime,
        "discardStagedTagSuggestions",
        { tag: tags[0], tags },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.tags.discardStagedTagSuggestions({ tags });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "clearStagedTagSuggestions") {
    runWorkbenchCommandOnce(
      runtime,
      "clearStagedTagSuggestions",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return client.tags.clearStagedTagSuggestions();
      },
    );
    return;
  }
  if (result.hostCommand?.command === "applyTagVocabularyImport") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const action = String(commandArgs.action || "").trim();
    if (
      typeof commandArgs.payload === "string" &&
      commandArgs.payload.trim() &&
      (action === "use-imported" || action === "merge-non-conflicting")
    ) {
      runWorkbenchCommandOnce(
        runtime,
        "applyTagVocabularyImport",
        { action },
        async () => {
          const client = await getDefaultSynthesisClient();
          return client.tags.applyTagVocabularyImport({
            payload: commandArgs.payload as string,
            action,
          });
        },
      );
      return;
    }
    void sendActiveSurface(runtime, { refreshFromService: false });
    return;
  }
  if (result.hostCommand?.command === "openTopicArtifact") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    const section =
      typeof commandArgs.section === "string" ? commandArgs.section : undefined;
    void sendTopicDetail(runtime, topicId, section).catch((error) =>
      reportWorkbenchError(error, runtime.window),
    );
    return;
  }
  if (result.hostCommand?.command === "exportTopicSynthesisReport") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    runWorkbenchCommandOnce(
      runtime,
      "exportTopicSynthesisReport",
      { topicId },
      () => exportTopicSynthesisReport(runtime, topicId),
      { refreshFromService: false },
    );
    return;
  }
  if (result.hostCommand?.command === "exportTopicDetailHtml") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    const title = String(commandArgs.title || "").trim();
    void (async () => {
      const outputPath = await pickTopicDetailHtmlExportPath(
        runtime,
        safeTopicDetailHtmlExportFileName(title || topicId),
      );
      if (!outputPath) {
        return;
      }
      runWorkbenchCommandOnce(
        runtime,
        "exportTopicDetailHtml",
        { topicId },
        () => exportTopicDetailHtml(runtime, topicId, outputPath),
        { refreshFromService: false },
      );
    })().catch((error) => reportWorkbenchError(error, runtime.window));
    return;
  }
  if (result.hostCommand?.command === "exportTopicSlidesHtml") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    const title = String(commandArgs.title || "").trim();
    void (async () => {
      const outputPath = await pickTopicSlidesHtmlExportPath(
        runtime,
        safeTopicSlidesHtmlExportFileName(title || topicId),
      );
      if (!outputPath) {
        return;
      }
      runWorkbenchCommandOnce(
        runtime,
        "exportTopicSlidesHtml",
        { topicId },
        () => exportTopicSlidesHtml(runtime, topicId, outputPath),
        { refreshFromService: false },
      );
    })().catch((error) => reportWorkbenchError(error, runtime.window));
    return;
  }
  if (result.hostCommand?.command === "openZoteroItem") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const nodeId = String(commandArgs.nodeId || "").trim();
    const libraryId = Math.max(
      0,
      Math.floor(Number(commandArgs.libraryId) || 0),
    );
    runWorkbenchCommandOnce(
      runtime,
      "openZoteroItem",
      { nodeId, libraryId },
      () => openZoteroItemFromCitationGraphNode(runtime, commandArgs),
      { refreshFromService: false },
    );
    return;
  }
  if (result.hostCommand?.command === "resolveTopicPaperDigest") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    void sendTopicDigest(runtime, commandArgs).catch((error) =>
      reportWorkbenchError(error, runtime.window),
    );
    return;
  }
  if (
    result.hostCommand?.command === "retrievalSemanticSearch" ||
    result.hostCommand?.command === "retrievalBrowseIndex" ||
    result.hostCommand?.command === "retrievalReadFragments"
  ) {
    const operation =
      result.hostCommand.command === "retrievalSemanticSearch"
        ? "search"
        : result.hostCommand.command === "retrievalBrowseIndex"
          ? "browse"
          : "fragments";
    void readRetrievalExplorer(
      runtime,
      operation,
      commandArgsFromPayload(envelope.payload),
    );
    return;
  }
  if (result.hostCommand?.command === "retrievalSaveSettings") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    runWorkbenchCommandOnce(
      runtime,
      "retrievalSaveSettings",
      {},
      async () => {
        const existing = getSynthesisEmbeddingPrefsConfig();
        const connectionInput = retrievalRecord(commandArgs.connection);
        const hasConnectionInput = Object.keys(connectionInput).length > 0;
        const removeConnectionId = retrievalString(
          commandArgs.removeConnectionId,
        );
        const connectionId =
          retrievalString(connectionInput.id) || createRetrievalConnectionId();
        const dimensions = Math.floor(Number(connectionInput.dimensions));
        const connection = {
          ...connectionInput,
          id: connectionId,
          name: retrievalString(connectionInput.name),
          protocol:
            connectionInput.protocol as SynthesisRetrievalConnection["protocol"],
          baseUrl: retrievalString(connectionInput.baseUrl),
          modelId: retrievalString(connectionInput.modelId),
          queryPrefix: String(connectionInput.queryPrefix || ""),
          documentPrefix: String(connectionInput.documentPrefix || ""),
          ...(Number.isFinite(dimensions) && dimensions > 0
            ? { dimensions }
            : {}),
        };
        const connections = existing.connections
          .map((entry) => ({ ...entry }))
          .filter(
            (entry) =>
              entry.id !== connectionId && entry.id !== removeConnectionId,
          );
        if (hasConnectionInput) connections.push(connection);
        const pendingScope =
          commandArgs.scope && typeof commandArgs.scope === "object"
            ? (commandArgs.scope as SynthesisRetrievalScope)
            : existing.pendingScope;
        const fallbackConnectionIds = (
          Array.isArray(commandArgs.fallbackConnectionIds)
            ? commandArgs.fallbackConnectionIds.map((entry) => String(entry))
            : existing.fallbackConnectionIds
        ).filter((id) => connections.some((entry) => entry.id === id));
        // An explicit null clears the primary selection, a string selects one,
        // and an absent value keeps the current selection. A primary that was
        // removed by this save cannot stay selected.
        const requestedPrimary =
          commandArgs.primaryConnectionId === null
            ? null
            : typeof commandArgs.primaryConnectionId === "string"
              ? commandArgs.primaryConnectionId
              : existing.primaryConnectionId;
        const primaryConnectionId =
          requestedPrimary !== null &&
          requestedPrimary === existing.primaryConnectionId &&
          !connections.some((entry) => entry.id === requestedPrimary)
            ? null
            : requestedPrimary;
        const saved = await submitSynthesisEmbeddingSettings({
          ...(hasConnectionInput ? { connection } : {}),
          ...(removeConnectionId ? { removeConnectionId } : {}),
          ...(hasConnectionInput && retrievalString(commandArgs.secret)
            ? { credential: retrievalString(commandArgs.secret) }
            : {}),
          ...(typeof commandArgs.enabled === "boolean"
            ? { enabled: commandArgs.enabled }
            : {}),
          primaryConnectionId,
          fallbackConnectionIds,
          pendingScope,
        });
        if (saved.ok === false) {
          throw new Error(firstSyncDiagnosticMessage(saved.diagnostics));
        }
      },
      { refreshFromService: false },
    );
    return;
  }
  if (result.hostCommand?.command === "retrievalTestConnection") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const connectionId = retrievalString(
      commandArgs.connectionId || commandArgs.connection_id,
    );
    runWorkbenchCommandOnce(
      runtime,
      "retrievalTestConnection",
      { connectionId },
      async () => {
        if (!connectionId) {
          throw new Error(
            "A connection identity is required to test embeddings.",
          );
        }
        const { settings } = getSynthesisRetrievalPorts();
        const result = await settings.test({ connectionId });
        if (!result.ok) {
          throw new Error(firstSyncDiagnosticMessage(result.diagnostics));
        }
      },
    );
    return;
  }
  if (
    result.hostCommand?.command === "retrievalBuildIndex" ||
    result.hostCommand?.command === "retrievalRebuildIndex" ||
    result.hostCommand?.command === "retrievalUpdateIndex"
  ) {
    const command = result.hostCommand.command;
    const commandArgs = commandArgsFromPayload(envelope.payload);
    runWorkbenchCommandOnce(runtime, command, {}, async () => {
      const request = retrievalMaintenanceRequest(commandArgs);
      if (!request)
        throw new Error("Select an index scope and embedding model.");
      await runRetrievalMaintenance(
        runtime,
        command === "retrievalBuildIndex"
          ? "build"
          : command === "retrievalRebuildIndex"
            ? "rebuild"
            : "update",
        request,
      );
    });
    return;
  }
  if (
    result.hostCommand?.command === "retrievalCancelIndex" ||
    result.hostCommand?.command === "retrievalRetryIndex" ||
    result.hostCommand?.command === "retrievalContinueIndex"
  ) {
    const command = result.hostCommand.command;
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const operationId = retrievalString(
      commandArgs.operationId || commandArgs.operation_id,
    );
    if (!operationId) {
      void sendChrome(runtime, { refreshFromService: false });
      return;
    }
    const retryKey =
      retrievalString(commandArgs.retryKey || commandArgs.retry_key) ||
      undefined;
    runWorkbenchCommandOnce(runtime, command, { operationId }, () =>
      controlRetrievalOperation(
        runtime,
        command === "retrievalCancelIndex"
          ? "cancel"
          : command === "retrievalRetryIndex"
            ? "retry"
            : "continue",
        operationId,
        retryKey,
      ),
    );
    return;
  }
  if (result.hostCommand?.command === "retrievalCleanupIndex") {
    runWorkbenchCommandOnce(runtime, "retrievalCleanupIndex", {}, () =>
      runRetrievalCleanup(runtime),
    );
    return;
  }
  if (result.hostCommand?.command === "retrievalRecommendSimilar") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const seedRef = retrievalString(
      commandArgs.paper_ref || commandArgs.paperRef,
    );
    runWorkbenchCommandOnce(
      runtime,
      "retrievalRecommendSimilar",
      { paperRef: seedRef },
      async () => {
        const paperRef = canonicalPortablePaperRef(seedRef);
        if (!paperRef) {
          throw new Error(
            "Similarity requires a canonical libraryId:itemKey paper reference.",
          );
        }
        const limit = Number(commandArgs.limit);
        const { retrieval } = getSynthesisRetrievalPorts();
        const result = await retrieval.recommend({
          paperRef,
          ...(Number.isFinite(limit) && limit > 0 ? { limit } : {}),
        });
        postWorkbenchMessage(runtime, "synthesis:retrieval-similarity", {
          requestId: ++runtime.surfaceRequestSeq,
          seedRef,
          result,
        });
      },
      { refreshFromService: false },
    );
    return;
  }

  if (result.hostCommand?.command === "deleteTopicArtifact") {
    const commandArgs = commandArgsFromPayload(envelope.payload);
    const topicId = String(commandArgs.topicId || "").trim();
    if (
      !confirmWorkbenchAction(
        resolveSynthesisWorkbenchMessage(
          "synthesis-confirm-delete-topic-artifact",
          SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES[
            "synthesis-confirm-delete-topic-artifact"
          ],
        ),
        runtime.window,
      )
    ) {
      void sendActiveSurface(runtime, { refreshFromService: false });
      return;
    }
    runWorkbenchCommandOnce(
      runtime,
      "deleteTopicArtifact",
      { topicId },
      async () => {
        const client = await getDefaultSynthesisClient();
        return client.topics
          .deleteTopicArtifact({ topicId })
          .then((deleteResult) => {
            if (!deleteResult.ok) {
              throw new Error(
                String(deleteResult.reason || "Topic artifact deletion failed"),
              );
            }
          });
      },
    );
    return;
  }
  if (result.hostCommand?.command === "purgeDeletedTopicArtifacts") {
    if (
      !confirmWorkbenchAction(
        resolveSynthesisWorkbenchMessage(
          "synthesis-confirm-purge-deleted-topic-artifacts",
          SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES[
            "synthesis-confirm-purge-deleted-topic-artifacts"
          ],
        ),
        runtime.window,
      )
    ) {
      void sendActiveSurface(runtime, { refreshFromService: false });
      return;
    }
    runWorkbenchCommandOnce(
      runtime,
      "purgeDeletedTopicArtifacts",
      {},
      async () => {
        const client = await getDefaultSynthesisClient();
        return client.topics.purgeDeletedTopicArtifacts();
      },
    );
    return;
  }
  if (shouldRefreshGraphLayoutForAction(envelope)) {
    void refreshGraphLayoutIfNeeded(runtime).catch((error) =>
      reportWorkbenchError(error, runtime.window),
    );
    return;
  }
  void sendActiveSurface(runtime, {
    refreshFromService: false,
  });
}

function surfacesInvalidatedByCommand(
  command: SynthesisUiActionOperation["command"],
): SynthesisWorkbenchSurfaceName[] {
  if (command === "retrievalRecommendSimilar") {
    // A per-paper reader read delivers its result through its own message
    // channel; refreshing the reader surface here would reset the open drawer.
    return [];
  }
  if (command === "runRegistryItemWorkflow") {
    return ["index"];
  }
  if (
    command === "refreshReferenceSidecarNow" ||
    command === "retryReferenceSidecarRefresh" ||
    command === "runAdvancedReferenceMatchingNow" ||
    command === "retryAdvancedReferenceMatching"
  ) {
    return ["index", "review", "graph"];
  }
  if (
    command === "applyReferenceMatchProposalAction" ||
    command === "applyReferenceMatchProposalActions" ||
    command === "applyCanonicalRevisionReviewAction" ||
    command === "mergeEffectiveCanonicalReference" ||
    command === "applyCanonicalRevisionMergeRequests"
  ) {
    return ["index", "review", "graph"];
  }
  if (
    command === "updateCanonicalReferenceMetadata" ||
    command === "archiveCanonicalReference"
  ) {
    return ["index", "review"];
  }
  if (
    command === "refreshCitationGraphCacheIncrementalNow" ||
    command === "rebuildCitationGraphCacheNow" ||
    command === "retryCitationGraphCacheRebuild" ||
    command === "manualRecomputeLayout"
  ) {
    return ["graph"];
  }
  if (
    command === "rebuildTagVocabularyIndex" ||
    command === "runTagBootstrapper" ||
    command === "previewTagVocabularyImport" ||
    command === "applyTagVocabularyImport" ||
    command === "updateStagedTagSuggestion" ||
    command === "updateTagVocabularyEntry" ||
    command === "deleteTagVocabularyEntry" ||
    command === "promoteStagedTagSuggestions" ||
    command === "discardStagedTagSuggestions" ||
    command === "clearStagedTagSuggestions"
  ) {
    return ["tags"];
  }
  if (
    command === "rebuildConceptKbIndex" ||
    command === "auditConceptAliases" ||
    command === "deleteConceptEntry" ||
    command === "updateConceptDisplayText" ||
    command === "applyConceptReviewAction"
  ) {
    return ["concepts", "review"];
  }
  if (
    command === "runSynthesizeTopic" ||
    command === "submitTopicSynthesisUpdate"
  ) {
    return ["home", "topics", "concepts", "graph", "review"];
  }
  if (
    command === "acceptTopicGraphRelation" ||
    command === "rejectTopicGraphRelation" ||
    command === "applyTopicGraphReviewAction"
  ) {
    return ["home", "topics", "graph", "review"];
  }
  if (
    command === "deleteTopicArtifact" ||
    command === "purgeDeletedTopicArtifacts"
  ) {
    return ["home", "topics"];
  }
  if (
    command === "retrievalSaveSettings" ||
    command === "retrievalTestConnection" ||
    command === "retrievalBuildIndex" ||
    command === "retrievalRebuildIndex" ||
    command === "retrievalUpdateIndex" ||
    command === "retrievalCancelIndex" ||
    command === "retrievalRetryIndex" ||
    command === "retrievalContinueIndex" ||
    command === "retrievalCleanupIndex"
  ) {
    return ["home"];
  }
  return ["home"];
}

function shouldRefreshGraphLayoutForAction(
  envelope: SynthesisWorkbenchActionEnvelope,
) {
  if (envelope.action === "selectTab") {
    return String(envelope.payload?.tab || "").trim() === "graph";
  }
  return (
    envelope.action === "setGraphView" &&
    ("layoutAlgorithm" in (envelope.payload || {}) ||
      "layoutPreset" in (envelope.payload || {}))
  );
}

async function refreshGraphLayoutIfNeeded(runtime: SynthesisWorkbenchRuntime) {
  if (runtime.state.selectedTab !== "graph") {
    return;
  }
  await sendSurface(runtime, "graph", { refreshFromService: true });
  const graph = runtime.snapshotInput?.graph;
  const status = resolveSynthesisWorkbenchGraphLayoutStatus({
    graphHash: graph?.graph_hash,
    layoutAlgorithm: runtime.state.graph.layoutAlgorithm,
    layoutStatus: graph?.layoutStatus,
    failure: runtime.graphLayoutFailure,
  });
  if (status === "ready" || status === "failed" || !graph?.graph_hash) {
    return;
  }
  try {
    if (status === "refreshing") {
      await observeCurrentCitationGraphLayout(
        runtime,
        runtime.state.graph.layoutAlgorithm,
      );
    } else {
      await recomputeWorkbenchCitationGraphLayout(
        runtime,
        runtime.state.graph.layoutAlgorithm,
      );
    }
  } finally {
    await sendSurface(runtime, "graph", {
      refreshFromService: true,
    });
    await sendChrome(runtime, { refreshFromService: true });
  }
}

function cleanupSynthesisRuntime(runtime: SynthesisWorkbenchRuntime) {
  if (runtime.cleanedUp) return;
  if (citationGraphCrashJournalEnabled()) {
    void recordCitationGraphCrashJournalPhase("host-cleanup-start", {
      tabId: runtime.tabId,
      frameConnected: runtime.frame.isConnected,
      handshakeComplete: runtime.handshakeComplete,
    });
  }
  runtime.cleanedUp = true;
  runtime.chromeReadRevision += 1;
  releaseSynthesisServiceReadinessWaiters(runtime);
  runtime.commandProgressUnavailableRetryAt = 0;
  runtime.queuedChromeRefresh = false;
  runtime.queuedServiceChromeRefresh = false;
  runtime.graphGeneration += 1;
  runtime.graphWindow = undefined;
  runtime.graphPageLoop = undefined;
  runtime.graphLayoutRefreshes.clear();
  if (runtime.handshakeTimer) {
    clearInterval(runtime.handshakeTimer);
    runtime.handshakeTimer = undefined;
  }
  if (runtime.libraryReadModelDirtyTimer) {
    clearTimeout(runtime.libraryReadModelDirtyTimer);
    runtime.libraryReadModelDirtyTimer = undefined;
  }
  clearCommandProgressPolling(runtime);
  if (runtime.sidecarStatusTimer) {
    clearInterval(runtime.sidecarStatusTimer);
    runtime.sidecarStatusTimer = undefined;
  }
  runtime.removeSidecarStatusListener?.();
  runtime.removeSidecarStatusListener = undefined;
  const frameWindow = runtime.frameWindow || resolveFrameWindow(runtime.frame);
  try {
    if (citationGraphCrashJournalEnabled()) {
      void recordCitationGraphCrashJournalPhase("host-pagehide-dispatch", {
        frameConnected: runtime.frame.isConnected,
        frameWindowPresent: Boolean(frameWindow),
      });
    }
    frameWindow?.dispatchEvent(new frameWindow.Event("pagehide"));
  } catch (error) {
    Zotero.logError?.(
      error instanceof Error ? error : new Error(String(error)),
    );
  }
  clearSynthesisWorkbenchBridge(runtime);
  runtime.removeFrameLoadListener?.();
  runtime.removeFrameLoadListener = undefined;
  runtime.removeMessageListener?.();
  if (citationGraphCrashJournalEnabled()) {
    void recordCitationGraphCrashJournalPhase("host-cleanup-complete", {
      frameConnected: runtime.frame.isConnected,
    });
  }
  runtime.frameWindow = null;
  synthesisWorkbenchRuntimes.delete(runtime);
}

export function releaseSynthesisWindow(win: Window) {
  if (synthesisWorkbenchTab?.window === win) cleanupSynthesisWorkbenchTab();
}

function cleanupSynthesisWorkbenchTab() {
  if (synthesisWorkbenchTab) {
    cleanupSynthesisRuntime(synthesisWorkbenchTab);
  }
  synthesisWorkbenchTab = undefined;
}

function attachWorkbenchBridge(runtime: SynthesisWorkbenchRuntime) {
  const frame = runtime.frame;
  const onLoad = () => {
    void ensureWorkbenchHandshake(runtime);
  };
  frame.addEventListener("load", onLoad);
  runtime.removeFrameLoadListener = () => {
    frame.removeEventListener("load", onLoad);
  };
  const onMessage = (event: MessageEvent) => {
    if (!runtime.frameWindow || event.source !== runtime.frameWindow) {
      return;
    }
    const data = event.data as { type?: unknown };
    if (!data || data.type !== "synthesis:action") return;
    handleAction(runtime, data as SynthesisWorkbenchActionEnvelope);
  };
  runtime.hostWindow.addEventListener("message", onMessage);
  if (citationGraphCrashJournalEnabled()) {
    void recordCitationGraphCrashJournalPhase("host-bridge-attached", {
      tabId: runtime.tabId,
      frameConnected: runtime.frame.isConnected,
    });
  }
  runtime.removeMessageListener = () => {
    runtime.hostWindow.removeEventListener("message", onMessage);
  };
}

async function ensureWorkbenchHandshake(runtime: SynthesisWorkbenchRuntime) {
  runtime.frameWindow = resolveFrameWindow(runtime.frame);
  if (!runtime.frameWindow || !installSynthesisWorkbenchBridge(runtime)) {
    return false;
  }
  return true;
}

function stopWorkbenchHandshake(runtime: SynthesisWorkbenchRuntime) {
  if (!runtime.handshakeTimer) {
    return;
  }
  clearInterval(runtime.handshakeTimer);
  runtime.handshakeTimer = undefined;
}

function finalizeWorkbenchHandshake(runtime: SynthesisWorkbenchRuntime) {
  if (runtime.handshakeComplete) {
    return;
  }
  runtime.handshakeComplete = true;
  stopWorkbenchHandshake(runtime);
  if (!runtime.snapshotInput) {
    runtime.snapshotInput = buildDefaultSnapshotInput();
  }
  void sendSnapshot(runtime, "synthesis:init", { refreshFromService: false });
  void sendChrome(runtime, { refreshFromService: false });
  void sendActiveSurface(runtime);
}

function scheduleWorkbenchHandshake(runtime: SynthesisWorkbenchRuntime) {
  if (runtime.handshakeComplete || runtime.handshakeTimer) {
    return;
  }
  const run = () => {
    runtime.handshakeAttemptCount += 1;
    void ensureWorkbenchHandshake(runtime).then((ok) => {
      if (ok) {
        runtime.handshakeSuccessCount += 1;
      }
      if (
        runtime.handshakeSuccessCount >=
        SYNTHESIS_WORKBENCH_HANDSHAKE_REQUIRED_SUCCESSES
      ) {
        finalizeWorkbenchHandshake(runtime);
        return;
      }
      if (
        runtime.handshakeAttemptCount >=
        SYNTHESIS_WORKBENCH_HANDSHAKE_MAX_ATTEMPTS
      ) {
        stopWorkbenchHandshake(runtime);
        if (runtime.handshakeSuccessCount > 0) {
          finalizeWorkbenchHandshake(runtime);
        }
      }
    });
  };
  run();
  registerBackgroundRefreshTimer({
    owner: "synthesis-workbench-handshake",
    activationCondition: "synthesis workbench frame is mounting",
    scopeKey: "current synthesis workbench frame",
    allowedDataSources: ["synthesis workbench frame handshake"],
    maxReadShape: "frame handshake signal only",
    requiresForegroundSurface: true,
    minimumIntervalMs: SYNTHESIS_WORKBENCH_HANDSHAKE_INTERVAL_MS,
    intervalMs: SYNTHESIS_WORKBENCH_HANDSHAKE_INTERVAL_MS,
  });
  runtime.handshakeTimer = setInterval(
    run,
    SYNTHESIS_WORKBENCH_HANDSHAKE_INTERVAL_MS,
  );
}

export async function mountSynthesisWorkbenchRuntime(args: {
  root: HTMLElement;
  hostWindow: Window;
  chromeWindow: _ZoteroTypes.MainWindow;
  snapshotInput?: SynthesisUiSnapshotInput;
}): Promise<MountedSynthesisWorkbenchRuntime> {
  const doc = args.root.ownerDocument || args.hostWindow.document;
  const frame = createSynthesisBrowser(doc);
  while (args.root.firstChild) {
    args.root.removeChild(args.root.firstChild);
  }
  args.root.appendChild(frame);
  const runtime: SynthesisWorkbenchRuntime = {
    tabId: SYNTHESIS_WORKBENCH_EMBEDDED_ID,
    window: args.chromeWindow,
    hostWindow: args.hostWindow,
    frame,
    frameWindow: resolveFrameWindow(frame),
    handshakeAttemptCount: 0,
    handshakeSuccessCount: 0,
    handshakeComplete: false,
    state: createDefaultSynthesisUiState(),
    snapshotInput: initialSnapshotInput(args.snapshotInput),
    snapshotInputLocked: Boolean(args.snapshotInput),
    surfaceInputs: {},
    dirtySurfaces: new Set(),
    surfaceRequestSeq: 0,
    chromeReadRevision: 0,
    queuedChromeRefresh: false,
    queuedServiceChromeRefresh: false,
    latestSurfaceRequestBySurface: {},
    inFlightSurfaceRefreshes: {},
    queuedServiceSurfaceRefreshes: new Set(),
    libraryReadModelRevision: synthesisLibraryReadModelRevision,
    inFlightCommands: new Map(),
    actionWarnings: [],
    graphGeneration: 0,
    graphLayoutRefreshes: new Map(),
    serviceReadiness: "unknown",
    serviceReadinessWaiters: new Set(),
  };
  registerSynthesisWorkbenchRuntime(runtime);
  attachWorkbenchBridge(runtime);
  setSynthesisBrowserSource(frame, resolveSynthesisPageUrl());
  scheduleWorkbenchHandshake(runtime);
  return {
    refresh: async () => {
      if (runtime.state.selectedTab === "registry")
        markSurfaceDirty(runtime, "index");
      await sendChrome(runtime, { refreshFromService: true });
      await sendActiveSurface(runtime, { refreshFromService: true });
    },
    cleanup: () => cleanupSynthesisRuntime(runtime),
  };
}

export async function openSynthesisWorkbenchTab(
  args: {
    window?: _ZoteroTypes.MainWindow;
    snapshotInput?: SynthesisUiSnapshotInput;
  } = {},
) {
  if (synthesisWorkbenchTab?.window.closed) cleanupSynthesisWorkbenchTab();
  const hostWindow =
    synthesisWorkbenchTab?.window || resolveWorkflowHostWindow(args.window);
  const tabs = resolveZoteroTabs(hostWindow);
  if (!hostWindow || !tabs?.add || !tabs.select) {
    throw new Error(
      "Cannot open Synthesis Workbench: Zotero_Tabs is unavailable.",
    );
  }
  const Zotero_Tabs = tabs as ZoteroTabs & {
    add: NonNullable<ZoteroTabs["add"]>;
    select: NonNullable<ZoteroTabs["select"]>;
  };
  if (synthesisWorkbenchTab) {
    if (args.window && args.window !== hostWindow) hostWindow.focus();
    Zotero_Tabs.select(SYNTHESIS_WORKBENCH_TAB_ID);
    return;
  }
  const frame = createSynthesisBrowser(hostWindow.document);
  const result = Zotero_Tabs.add({
    id: SYNTHESIS_WORKBENCH_TAB_ID,
    type: "synthesis-workbench",
    title: localize("synthesis-workbench-title", "Synthesis"),
    data: {
      kind: "synthesis-workbench",
      icon: SYNTHESIS_WORKBENCH_TAB_ICON,
      iconURI: SYNTHESIS_WORKBENCH_TAB_ICON_URI,
    },
    select: true,
    onClose: () => {
      if (synthesisWorkbenchTab === runtime) cleanupSynthesisWorkbenchTab();
    },
  });
  const container = result?.container;
  if (!container) {
    throw new Error(
      "Cannot open Synthesis Workbench: tab container is missing.",
    );
  }
  container.appendChild(frame);
  const runtime: SynthesisWorkbenchRuntime = {
    tabId: SYNTHESIS_WORKBENCH_TAB_ID,
    window: hostWindow,
    hostWindow,
    frame,
    frameWindow: resolveFrameWindow(frame),
    handshakeAttemptCount: 0,
    handshakeSuccessCount: 0,
    handshakeComplete: false,
    state: createDefaultSynthesisUiState(),
    snapshotInput: initialSnapshotInput(args.snapshotInput),
    snapshotInputLocked: Boolean(args.snapshotInput),
    surfaceInputs: {},
    dirtySurfaces: new Set(),
    surfaceRequestSeq: 0,
    chromeReadRevision: 0,
    queuedChromeRefresh: false,
    queuedServiceChromeRefresh: false,
    latestSurfaceRequestBySurface: {},
    inFlightSurfaceRefreshes: {},
    queuedServiceSurfaceRefreshes: new Set(),
    libraryReadModelRevision: synthesisLibraryReadModelRevision,
    inFlightCommands: new Map(),
    actionWarnings: [],
    graphGeneration: 0,
    graphLayoutRefreshes: new Map(),
    serviceReadiness: "unknown",
    serviceReadinessWaiters: new Set(),
  };
  synthesisWorkbenchTab = runtime;
  registerSynthesisWorkbenchRuntime(runtime);
  attachWorkbenchBridge(runtime);
  setSynthesisBrowserSource(frame, resolveSynthesisPageUrl());
  scheduleWorkbenchHandshake(runtime);
  Zotero_Tabs.select(SYNTHESIS_WORKBENCH_TAB_ID);
}

export async function resetSynthesisWorkbenchTabRuntimeForTests() {
  cleanupSynthesisWorkbenchTab();
  indexSessions.clear();
  prewarmedSynthesisSnapshotInput = undefined;
  sidecarStatusSubscriberOverride = undefined;
  synthesisUnavailableRetryMs = SYNTHESIS_WORKBENCH_UNAVAILABLE_RETRY_MS;
}

async function publishSynthesisWorkbenchPrewarmPhase(
  surface: "chrome" | SynthesisWorkbenchSurfaceName,
  input: SynthesisUiSnapshotInput,
  queryKey?: string,
  libraryReadModelRevision?: number,
) {
  prewarmedSynthesisSnapshotInput = mergeSynthesisUiSnapshotInput(
    prewarmedSynthesisSnapshotInput || buildDefaultSnapshotInput(),
    input,
  );
  const runtime = synthesisWorkbenchTab;
  if (!runtime) {
    return;
  }
  mergeRuntimeSnapshotInput(runtime, input);
  if (surface === "chrome") {
    await sendChrome(runtime, { refreshFromService: false });
    return;
  }
  markSurfaceLoaded(
    runtime,
    surface,
    input,
    libraryReadModelRevision,
    queryKey,
  );
  if (
    isActiveSurface(runtime, surface) &&
    cachedSurfaceInput(runtime, surface)
  ) {
    await sendSurface(runtime, surface, { refreshFromService: false });
  }
}

export function prewarmSynthesisWorkbenchSurfaces(
  args: {
    surfaces?: SynthesisWorkbenchSurfaceName[];
  } = {},
): Promise<SynthesisUiSnapshotInput | undefined> {
  if (prewarmSynthesisSurfacesPromise) {
    return prewarmSynthesisSurfacesPromise;
  }
  prewarmSynthesisSurfacesPromise = (async () => {
    const state =
      synthesisWorkbenchTab?.state || createDefaultSynthesisUiState();
    const readState = toSynthesisWorkbenchReadState(state);
    const libraryReadModelRevision = synthesisLibraryReadModelRevision;
    const client = await getDefaultSynthesisClient();
    const surfaces =
      args.surfaces !== undefined
        ? args.surfaces
        : ([
            "index",
            "review",
            "graph",
            "tags",
            "concepts",
            "topics",
          ] satisfies SynthesisWorkbenchSurfaceName[]);
    let input = toSynthesisUiSnapshotInput(
      await client.workbench.readChrome({ state: readState }),
    );
    await publishSynthesisWorkbenchPrewarmPhase("chrome", input);
    for (const surface of surfaces) {
      await yieldToEventLoop();
      try {
        const surfaceInput = toSynthesisUiSnapshotInput(
          await client.workbench.readSurface({ surface, state: readState }),
        );
        await publishSynthesisWorkbenchPrewarmPhase(
          surface,
          surfaceInput,
          surfaceQueryKey(state, surface),
          libraryReadModelRevision,
        );
        input = mergeSynthesisUiSnapshotInput(input, surfaceInput);
      } catch {
        continue;
      }
    }
    return input;
  })()
    .then((input) => {
      prewarmedSynthesisSnapshotInput = mergeSynthesisUiSnapshotInput(
        prewarmedSynthesisSnapshotInput || buildDefaultSnapshotInput(),
        input,
      );
      return prewarmedSynthesisSnapshotInput;
    })
    .catch(() => undefined)
    .finally(() => {
      prewarmSynthesisSurfacesPromise = undefined;
    });
  return prewarmSynthesisSurfacesPromise;
}

export async function closeSynthesisWorkbenchTab() {
  const tabs = resolveZoteroTabs(synthesisWorkbenchTab?.window);
  if (tabs?.close) {
    await Promise.resolve(tabs.close(SYNTHESIS_WORKBENCH_TAB_ID));
    return;
  }
  cleanupSynthesisWorkbenchTab();
}
