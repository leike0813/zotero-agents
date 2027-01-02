import { getString, initLocale } from "./utils/locale";
import {
  alertWindow,
  showWorkflowProgressToast,
} from "./modules/workflowExecution/feedbackSeam";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { getPref, setPref } from "./utils/prefs";
import { isSystemE2ETestRun } from "./modules/systemE2ETestRun";
import { registerSelectionSampleMenu } from "./modules/workflow/ui/selectionSample";
import { registerAcpBackendRefreshCacheDiagnosticMenu } from "./modules/acp/diagnostics/acpBackendRefreshCacheDiagnostic";
import {
  startAcpRuntimeDependencyWarmup,
  stopAcpRuntimeDependencyWarmup,
} from "./modules/acp/skillRun/acpRuntimeDependencyWarmup";
import {
  startAcpRuntimeDependencyPreparation,
  shutdownAcpRuntimeDependencyPreparation,
} from "./modules/acp/skillRun/acpRuntimeDependencyWrapper";
import {
  ensureWorkflowMenuForWindow,
  refreshWorkflowMenus,
} from "./modules/workflow/ui/workflowMenu";
import {
  ensureDefaultWorkflowDirExistsOnStartup,
  rescanWorkflowRegistry,
} from "./modules/workflow/catalog/workflowRuntime";
import { materializeHostBridgePluginSkillBundle } from "./modules/hostBridge/cli/hostBridgePluginSkillBundle";
import {
  checkContentPackageUpdate,
  clearContentPackageInstallProgress,
  type ContentPackageInstallProgress,
  type ContentPackageInstallProgressStage,
  type ContentPackageCheckResult,
  getContentPackageInstallProgressSnapshot,
  getContentPackageStatus,
  installContentPackageFromFeed,
  type ContentPackageInstallResult,
  setContentPackageInstallProgress,
} from "./modules/workflow/catalog/contentPackageSubscription";
import { openBackendManagerDialog } from "./modules/workflow/settings/backendManager";
import { openTaskDashboard } from "./modules/dashboardHost";
import {
  releaseSynthesisWindow,
  notifySynthesisWorkbenchLibraryItemsChanged,
  prewarmSynthesisWorkbenchSurfaces,
} from "./modules/synthesis/workbench/synthesisWorkbenchTab";
import {
  openZoteroSkillsWorkspaceTab,
  releaseWorkspaceWindow,
} from "./modules/workspaceTab";
import { openHelpCenterTab } from "./modules/helpCenterTab";
import {
  LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
  getLiteratureArtifactMigrationActiveSnapshot,
  getLiteratureArtifactMigrationService,
  hasLiteratureArtifactMigrationPreview,
  subscribeLiteratureArtifactMigrationChanges,
} from "./modules/literatureArtifactMigration";
import { resolveDashboardLiteratureMigrationService } from "./modules/dashboard/dashboardSnapshot";
import { createLiteratureMigrationOnboardingCoordinator } from "./modules/literatureMigrationOnboarding";
import { createReleaseAnnouncement } from "./modules/releaseAnnouncement";
import {
  announcementAssets,
  initialAnnouncementVersion,
  selectAnnouncementIds,
  type AnnouncementAction,
  localizeReleaseAnnouncement,
} from "./modules/releaseAnnouncementContent";
import { openReleaseAnnouncementDialog } from "./modules/releaseAnnouncementDialog";
import { getDocsUrl } from "./utils/docsUrl";
import { installWorkflowEditorHostBridge } from "./modules/workflow/ui/workflowEditorHost";
import { installWorkflowRuntimeBridge } from "./modules/workflow/catalog/workflowRuntimeBridge";
import { enableWorkflowPackageDiagnosticsForDebugMode } from "./modules/workflow/catalog/workflowPackageDiagnostics";
import { installWorkflowDebugProbeBridge } from "./modules/workflow/ui/workflowDebugProbe";
import {
  ensureDashboardToolbarButton,
  removeDashboardToolbarButton,
} from "./modules/dashboardToolbarButton";
import {
  installMarkdownAttachmentOpenProbe,
  uninstallMarkdownAttachmentOpenProbe,
} from "./modules/markdownAttachmentOpenProbe";
import {
  isLibraryArtifactsColumnInvalidationEvent,
  notifyLibraryArtifactsColumnItemsChanged,
  registerLibraryArtifactsColumn,
  registerLibraryRatingColumn,
  unregisterLibraryArtifactsColumn,
  unregisterLibraryRatingColumn,
} from "./modules/libraryArtifactsColumn";
import { resolveRuntimeToolkit } from "./utils/runtimeBridge";
import { openFolderInSystemFileManager } from "./utils/fileSystem";
import { startSkillRunnerModelCacheAutoRefresh } from "./providers/skillrunner/modelCache";
import {
  purgeSkillRunnerBackendReconcileState,
  startSkillRunnerTaskReconciler,
} from "./modules/skillRunner/run/skillRunnerTaskReconciler";
import {
  deployAndConfigureLocalSkillRunner,
  getManagedLocalRuntimeStateSnapshot,
  hydrateLocalRuntimeAutoStartSessionStateFromPersistedState,
  isLocalRuntimeAutoStartPaused,
  planLocalRuntimeOneclick,
  previewLocalRuntimeUninstall,
  runManagedRuntimeStartupPreflightProbe,
  resolveManagedLocalSkillsFolderPath,
  startManagedLocalRuntimeAutoEnsureLoop,
  stopLocalRuntime,
  uninstallLocalRuntime,
} from "./modules/skillRunner/runtime/skillRunnerLocalRuntimeManager";
import { openSkillRunnerLocalDeployDebugDialog } from "./modules/skillRunner/surface/skillRunnerLocalDeployDebugDialog";
import { loadBackendsRegistry } from "./backends/registry";
import { refreshSkillRunnerModelCacheForBackend } from "./providers/skillrunner/modelCache";
import { MANAGED_LOCAL_BACKEND_ID } from "./backends/identity";
import { isDebugModeEnabled } from "./modules/debugMode";
import { emitVerboseConsole } from "./modules/diagnosticVerbosity";
import { untrackSkillRunnerBackendHealth } from "./modules/skillRunner/connection/skillRunnerBackendHealthRegistry";
import { workflowSubmissionQueue } from "./jobQueue/workflowSubmissionQueue";
import {
  startSkillRunnerBackendReachabilityCoordinator,
  stopSkillRunnerBackendReachabilityCoordinator,
} from "./modules/skillRunner/connection/skillRunnerBackendReachabilityCoordinator";
import { shutdownSkillRunnerAsyncLifecycle } from "./modules/skillRunner/runtime/skillRunnerAsyncLifecycle";
import {
  appendRuntimeLog,
  flushRuntimeLogsPersistence,
  initializeRuntimeLogsPersistence,
} from "./modules/runtimeLogManager";
import {
  closeAssistantWorkspaceSidebar,
  installAssistantWorkspaceSidebarShell,
  mountAssistantLibraryView,
  removeAssistantLibraryView,
  isAssistantWorkspaceSidebarOpen,
  openAssistantWorkspaceSidebar,
  removeAssistantWorkspaceSidebarShell,
  toggleAssistantWorkspaceSidebar,
} from "./modules/assistant/workspace/assistantWorkspaceSidebar";
import {
  getAssistantExecutionDisplayMode,
  isAssistantExecutionDisplayMode,
  setAssistantExecutionDisplayMode,
} from "./modules/assistant/publication/assistantExecutionDisplayPolicy";
import { shutdownAcpSessionManager } from "./modules/acp/chat/acpSessionManager";
import { releaseAcpSkillRunAuditTrailWrites } from "./modules/acp/skillRun/acpSkillRunAuditTrail";
import { initializeWorkflowProductStorage } from "./modules/workflow/catalog/workflowProductStore";
import { shutdownWindowsStdioBridgeService } from "./platform/windowsStdioBridgeService";
import { reconcileAcpSkillRunWorkflowTasksOnStartup } from "./modules/acp/skillRun/acpSkillRunStore";
import { getRuntimePersistencePaths } from "./modules/runtimePersistence";
import { recoverStoredAttachmentReplacements } from "./modules/zoteroHost/zoteroHostNativeMutations";
import { shutdownRuntimeFileRangeReader } from "./modules/runtimeFileRangeReader";
import { shutdownNativeAcquisition } from "./modules/zoteroHost/zoteroHostAcquisitionNative";
import { shutdownWorkflowNoteImagePreparation } from "./workflows/workflowNoteImagePreparation";
import {
  cleanupRuntimePersistenceCategory,
  cleanupRuntimePersistenceIssues,
  scanRuntimePersistenceGovernance,
  type RuntimePersistenceCategory,
} from "./modules/runtimePersistenceGovernance";
import {
  ensureHostBridgeServer,
  buildHostBridgeRemoteCliProfileForCopy,
  getHostBridgeServerStatus,
  readHostBridgeMasterTokenForCopy,
  restartHostBridgeServer,
  rotateHostBridgeMasterToken,
  rotateHostBridgeToken,
  startHostBridgeSupervisor,
  stopHostBridgeSupervisor,
} from "./modules/hostBridge/server/hostBridgeServer";
import {
  ensureZoteroMcpServer,
  getZoteroMcpServerStatus,
  shutdownZoteroMcpServer,
} from "./modules/hostBridge/mcp/zoteroMcpServer";
import { installHostBridgeCli } from "./modules/hostBridge/cli/hostBridgeCliInstaller";
import {
  promptHostBridgeCliInstallOnStartup,
  shouldRunHostBridgeCliStartupPrompt,
  type HostBridgeCliInstallPromptState,
} from "./modules/hostBridge/cli/hostBridgeCliInstallPrompt";
import { writeHostBridgeWellKnownProfile } from "./modules/hostBridge/cli/hostBridgeProfileStore";
import {
  delay,
  libraryPane,
  type LibraryView,
} from "./utils/runtimeCompatibility";
import {
  getDefaultSynthesisClient,
  invalidateDefaultSynthesisClient,
  shutdownDefaultSynthesisClient,
} from "./modules/synthesisClient/defaultClient";
import type { SynthesisClient } from "../packages/synthesis-contracts/src/index";
import { cleanupRetiredSynthesisGitSyncRuntime } from "./modules/synthesis/syncRuntimeCleanup";
import {
  clearWebDavSyncCredential,
  getWebDavSyncPrefsStatus,
  saveWebDavSyncCredential,
  saveWebDavSyncPrefs,
  testWebDavSyncConfiguration,
} from "./modules/synthesis/webDavSyncPrefs";
import {
  clearSynthesisEmbeddingConnectionCredential,
  getSynthesisEmbeddingPrefsStatus,
  submitSynthesisEmbeddingSettings,
  discoverSynthesisEmbeddingSettingsModels,
  cancelSynthesisEmbeddingDiscovery,
  inspectSynthesisEmbeddingSettingsModel,
  saveSynthesisEmbeddingConnectionCredential,
  testSynthesisEmbeddingConnection,
} from "./modules/synthesis/synthesisEmbeddingPrefs";
import {
  isSynthesisLibraryReadModelInvalidationEvent,
  recordSynthesisZoteroItemNotifications,
} from "./modules/synthesis/itemObserver";
import { reconcileWorkflowTaskProjectionsOnStartup } from "./modules/taskRuntime";
import { closeVisibleWorkflowToasts } from "./modules/workflowExecution/feedbackSeam";
import {
  getPreferredWindowsShellCommandsFromRegistry,
  preflightRuntimeCommandsOnStartup,
  type RuntimeCommandName,
  type RuntimeCommandRegistrySnapshot,
} from "./platform/command";
import {
  preflightRuntimeEnvironmentOnStartup,
  type RuntimeEnvironmentSnapshot,
} from "./platform/env";
import {
  preflightRuntimeProcessControlOnStartup,
  type RuntimeProcessControlSnapshot,
} from "./platform/processControl";
import {
  startDefaultSynthesisProductionOwner,
  stopDefaultSynthesisProductionOwner,
} from "./modules/synthesis/production/synthesisProductionOwner";
import { advanceSynthesisReverseHostLibraryRevision } from "./modules/synthesis/reverseHost/synthesisReverseHostHandlers";
import { shutdownAcpSkillRunConversations } from "./modules/acp/skillRun/acpSkillRunActions";
import {
  finishCitationGraphCrashJournal,
  initializeCitationGraphCrashJournal,
} from "./modules/synthesis/debug/citationGraphCrashJournal";

const WORKFLOW_MENU_RETRY_INTERVAL_MS = 100;
const WORKFLOW_MENU_RETRY_MAX_ATTEMPTS = 20;
const LEGACY_REMOVED_SKILLRUNNER_BACKEND_ID = "skillrunner-local";
const SYNTHESIS_WORKBENCH_PRELOAD_DELAY_MS = 1500;
let startupOfficialWorkflowPackageUpdateCheckStarted = false;
let startupHostBridgeCliInstallPromptStarted = false;
let startupRuntimePreflightPromise: Promise<void> | null = null;
let startupAddonVersion = "";
let releaseAnnouncement:
  | ReturnType<typeof createReleaseAnnouncement>
  | undefined;
let announcementPreview: typeof releaseAnnouncement;
let literatureMigrationOnboarding: ReturnType<
  typeof createLiteratureMigrationOnboardingCoordinator
> | null = null;
let libraryArtifactsNotifierObserverToken: unknown;
const STARTUP_SHELL_COMMANDS: RuntimeCommandName[] = ["pwsh", "powershell"];

function availableRuntimeCommands(snapshot: RuntimeCommandRegistrySnapshot) {
  return Object.entries(snapshot.commands)
    .filter(([, value]) => value?.available === true)
    .map(([command]) => command)
    .sort();
}

function unavailableRuntimeCommands(snapshot: RuntimeCommandRegistrySnapshot) {
  return Object.entries(snapshot.commands)
    .filter(([, value]) => value?.available !== true)
    .map(([command]) => command)
    .sort();
}

function appendStartupRuntimePreflightInfo(
  stage: "command" | "environment" | "process-control",
  details: Record<string, unknown>,
) {
  try {
    appendRuntimeLog({
      level: "info",
      scope: "system",
      component: "runtime-platform",
      operation: "startup-preflight",
      stage,
      message: `runtime startup ${stage} preflight completed`,
      details,
    });
  } catch {
    // Startup diagnostics must not affect plugin initialization.
  }
}

function appendCommandPreflightInfo(snapshot: RuntimeCommandRegistrySnapshot) {
  appendStartupRuntimePreflightInfo("command", {
    initialized: snapshot.initialized,
    availableCommands: availableRuntimeCommands(snapshot),
    unavailableCommands: unavailableRuntimeCommands(snapshot),
    primaryPython: snapshot.primaryPython?.command,
  });
}

function appendEnvironmentPreflightInfo(snapshot: RuntimeEnvironmentSnapshot) {
  appendStartupRuntimePreflightInfo("environment", {
    initialized: snapshot.initialized,
    platform: snapshot.platform,
    source: snapshot.source,
    pathKey: snapshot.pathKey,
    pathEntryCount: snapshot.pathEntryCount,
    diagnosticCount: snapshot.diagnostics?.length || 0,
    hasError: Boolean(snapshot.error),
  });
}

function appendProcessControlPreflightInfo(
  snapshot: RuntimeProcessControlSnapshot,
) {
  appendStartupRuntimePreflightInfo("process-control", {
    initialized: snapshot.initialized,
    platform: snapshot.platform,
    preferredCleanupStrategy: snapshot.preferredCleanupStrategy,
    supportsProcessTreeCleanup: snapshot.supportsProcessTreeCleanup,
    supportsProcessGroupLaunch: snapshot.supportsProcessGroupLaunch,
    supportsNegativePidSignal: snapshot.supportsNegativePidSignal,
    supportsPidFileSupervisor: snapshot.supportsPidFileSupervisor,
    diagnosticCount: snapshot.diagnostics?.length || 0,
  });
}

let registeredZoteroPaneStylesheet:
  | {
      uri: unknown;
      type: number;
      service: {
        unregisterSheet?: (uri: unknown, type: number) => void;
      };
    }
  | undefined;

function resolveRuntimeRootURI() {
  return typeof rootURI === "string" && rootURI
    ? rootURI
    : `chrome://${addon.data.config.addonRef}/`;
}

function registerZoteroPaneStylesheet() {
  if (registeredZoteroPaneStylesheet) {
    return;
  }
  try {
    const runtime = globalThis as {
      Services?: {
        io?: {
          newURI?: (spec: string) => unknown;
        };
      };
      Components?: {
        classes?: Record<
          string,
          {
            getService?: (iface: unknown) => {
              AUTHOR_SHEET?: number;
              sheetRegistered?: (uri: unknown, type: number) => boolean;
              loadAndRegisterSheet?: (uri: unknown, type: number) => void;
              unregisterSheet?: (uri: unknown, type: number) => void;
            };
          }
        >;
        interfaces?: {
          nsIStyleSheetService?: unknown;
        };
      };
    };
    const styleService = runtime.Components?.classes?.[
      "@mozilla.org/content/style-sheet-service;1"
    ]?.getService?.(runtime.Components.interfaces?.nsIStyleSheetService);
    const uri = runtime.Services?.io?.newURI?.(
      `${resolveRuntimeRootURI()}content/zoteroPane.css`,
    );
    const sheetType = styleService?.AUTHOR_SHEET;
    if (!styleService || !uri || typeof sheetType !== "number") {
      return;
    }
    if (!styleService.sheetRegistered?.(uri, sheetType)) {
      styleService.loadAndRegisterSheet?.(uri, sheetType);
    }
    registeredZoteroPaneStylesheet = {
      uri,
      type: sheetType,
      service: styleService,
    };
  } catch (error) {
    if (typeof console !== "undefined") {
      console.warn("[zotero-pane-css] stylesheet registration failed", error);
    }
  }
}

function localizedMessage(
  id: string,
  fallback: string,
  args?: Record<string, string>,
) {
  try {
    const localized = String(getString(id as any, { args })).trim();
    const fallbackKey = `${addon.data.config.addonRef}-${id}`;
    return localized && localized !== fallbackKey ? localized : fallback;
  } catch {
    return fallback;
  }
}

async function ensureStartupRuntimePreflight() {
  if (!startupRuntimePreflightPromise) {
    startupRuntimePreflightPromise = (async () => {
      const shellSnapshot = await preflightRuntimeCommandsOnStartup({
        commands: STARTUP_SHELL_COMMANDS,
      });
      const environmentSnapshot = await preflightRuntimeEnvironmentOnStartup({
        powershellCommands:
          getPreferredWindowsShellCommandsFromRegistry(shellSnapshot),
      });
      appendEnvironmentPreflightInfo(environmentSnapshot);
      const commandSnapshot = await preflightRuntimeCommandsOnStartup();
      appendCommandPreflightInfo(commandSnapshot);
      const processControlSnapshot =
        await preflightRuntimeProcessControlOnStartup();
      appendProcessControlPreflightInfo(processControlSnapshot);
    })().catch((error) => {
      if (typeof console !== "undefined") {
        console.warn("[runtime-preflight] startup preflight failed", error);
      }
      throw error;
    });
  }
  await startupRuntimePreflightPromise;
}

function contentPackageProgressMessage(
  progress: ContentPackageInstallProgress,
) {
  const fallback = progress.label || "Installing official Workflow package";
  const label = localizedMessage(
    `content-package-install-progress-${progress.stage}`,
    fallback,
  );
  const download = progress.download;
  if (!download || !(Number(download.totalBytes) > 0)) {
    return `[${progress.percent}%] ${label}`;
  }
  const megabytes = (bytes: number) =>
    (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1);
  return `[${progress.percent}%] ${label} ${megabytes(download.receivedBytes)}/${megabytes(download.totalBytes)} MB ${Number(download.attempt) || 0}/${Number(download.attempts) || 0}`;
}

function beginContentPackageInstallProgressToast(args?: {
  showToast?: boolean;
}) {
  const initial = setContentPackageInstallProgress("check-feed");
  const toast =
    args?.showToast === false || !initial
      ? undefined
      : showWorkflowProgressToast({
          text: contentPackageProgressMessage(initial),
          progress: initial.percent,
        });
  const publishProgress = (progress: ContentPackageInstallProgress) => {
    const snapshot = setContentPackageInstallProgress(progress.stage, {
      active: progress.active,
      download: progress.download,
    });
    if (!snapshot) {
      return;
    }
    toast?.update({
      text: contentPackageProgressMessage(snapshot),
      progress: snapshot.percent,
    });
  };
  const publishStage = (stage: ContentPackageInstallProgressStage) => {
    const snapshot = setContentPackageInstallProgress(stage);
    if (!snapshot) {
      return;
    }
    toast?.update({
      text: contentPackageProgressMessage(snapshot),
      progress: snapshot.percent,
    });
  };
  const close = () => {
    toast?.close();
    clearContentPackageInstallProgress();
  };
  return {
    publishProgress,
    publishStage,
    close,
  };
}

async function installOfficialWorkflowPackageWithProgress(args?: {
  install?: () => Promise<ContentPackageInstallResult>;
  onInstalled?: () => Promise<void> | void;
  showToast?: boolean;
}) {
  const progress = beginContentPackageInstallProgressToast({
    showToast: args?.showToast !== false,
  });
  try {
    const install = await (args?.install
      ? args.install()
      : installContentPackageFromFeed({
          onProgress: progress.publishProgress,
        }));
    if (install.ok) {
      progress.publishStage("refresh-registry");
      if (args?.onInstalled) {
        await args.onInstalled();
      } else {
        await rescanWorkflowRegistry();
        refreshWorkflowMenus();
      }
      progress.publishStage("complete");
    }
    return install;
  } finally {
    progress.close();
  }
}

export async function promptOfficialWorkflowPackageUpdateOnStartup(args: {
  win: _ZoteroTypes.MainWindow;
  check?: () => Promise<ContentPackageCheckResult>;
  install?: () => Promise<ContentPackageInstallResult>;
  onInstalled?: () => Promise<void> | void;
}) {
  const check = await (args.check || checkContentPackageUpdate)();
  if (!check.ok || !check.status.installed || !check.updateAvailable) {
    return {
      prompted: false,
      installed: false,
      check,
    };
  }

  if (!check.compatible) {
    args.win.alert(
      localizedMessage(
        "content-package-startup-update-incompatible",
        `A new official Workflow package is available, but it cannot be installed: ${String(check.incompatibility?.message || "incompatible package")}`,
        {
          reason: String(
            check.incompatibility?.message || "incompatible package",
          ),
        },
      ),
    );
    return {
      prompted: true,
      installed: false,
      check,
    };
  }

  const currentPackage = check.status.installed.package;
  const currentVersion = String(currentPackage.version || "unknown");
  const latestVersion = String(check.package.version || "unknown");
  const channel = String(
    check.feed.channel || check.status.channel || "stable",
  );
  const confirmed = args.win.confirm(
    localizedMessage(
      "content-package-startup-update-confirm",
      [
        "A new official Workflow package is available.",
        "",
        `Current: ${currentVersion}`,
        `Latest: ${latestVersion}`,
        `Channel: ${channel}`,
        "",
        "Install the update now?",
      ].join("\n"),
      {
        currentVersion,
        latestVersion,
        channel,
      },
    ),
  );
  if (!confirmed) {
    return {
      prompted: true,
      installed: false,
      check,
    };
  }

  let install: ContentPackageInstallResult;
  try {
    install = await installOfficialWorkflowPackageWithProgress({
      install: args.install,
      onInstalled: args.onInstalled,
      showToast: true,
    });
  } catch (error) {
    install = {
      ok: false,
      code: "install_failed",
      message: String(
        (error as { message?: string })?.message || error || "unknown error",
      ),
      status: await getContentPackageStatus().catch(() => check.status),
    };
  }
  if (install.ok) {
    alertWindow(
      args.win,
      localizedMessage(
        "menu-workflows-install-official-success",
        "Official workflow package installed.",
      ),
    );
    return {
      prompted: true,
      installed: true,
      check,
      install,
    };
  }

  args.win.alert(
    localizedMessage(
      "content-package-startup-update-failed",
      `Official Workflow package update failed: ${String(install.message || "unknown error")}`,
      {
        reason: String(install.message || "unknown error"),
      },
    ),
  );
  return {
    prompted: true,
    installed: false,
    check,
    install,
  };
}

function scheduleOfficialWorkflowPackageUpdateCheck() {
  if (
    startupOfficialWorkflowPackageUpdateCheckStarted ||
    isSystemE2ETestRun()
  ) {
    return;
  }
  startupOfficialWorkflowPackageUpdateCheckStarted = true;
  const win = Zotero.getMainWindows?.()[0] as _ZoteroTypes.MainWindow | null;
  if (!win) {
    return;
  }
  void promptOfficialWorkflowPackageUpdateOnStartup({ win }).catch((error) => {
    if (typeof console !== "undefined") {
      console.warn(
        "[content-package] startup official workflow package update check failed",
        error,
      );
    }
  });
}

function hostBridgeCliStartupPromptMessage(
  state: HostBridgeCliInstallPromptState,
) {
  const statusLabel = localizedMessage(
    `host-bridge-cli-startup-install-status-${state.status}`,
    state.status === "missing"
      ? "not installed"
      : state.status === "stale"
        ? "outdated"
        : state.status === "channel-mismatch"
          ? "on a different release channel than the bundled CLI"
          : "a different or unverified build",
  );
  return localizedMessage(
    "host-bridge-cli-startup-install-confirm",
    [
      `The Host Bridge CLI is ${statusLabel}.`,
      "",
      `Target: ${state.targetPath}`,
      `Installed CLI version: ${state.installedVersion || "-"}`,
      `Bundled CLI version: ${state.bundledVersion}`,
      `Bundled CLI SHA-256: ${state.bundledSha256}`,
      "",
      "Install the bundled CLI now?",
    ].join("\n"),
    {
      status: statusLabel,
      targetPath: state.targetPath,
      installedVersion: state.installedVersion || "-",
      bundledVersion: state.bundledVersion,
      bundledSha256: state.bundledSha256,
    },
  );
}

function scheduleHostBridgeCliInstallPrompt() {
  if (startupHostBridgeCliInstallPromptStarted) {
    return;
  }
  startupHostBridgeCliInstallPromptStarted = true;
  if (!shouldRunHostBridgeCliStartupPrompt()) {
    return;
  }
  const win = Zotero.getMainWindows?.()[0] as _ZoteroTypes.MainWindow | null;
  if (!win) {
    return;
  }
  void (async () => {
    await delay(1500);
    await promptHostBridgeCliInstallOnStartup({
      win,
      message: hostBridgeCliStartupPromptMessage,
      successMessage: () =>
        localizedMessage(
          "host-bridge-cli-startup-install-success",
          "Host Bridge CLI installed.",
        ),
      failureMessage: (install) =>
        localizedMessage(
          "host-bridge-cli-startup-install-failed",
          `Host Bridge CLI install failed: ${install.message}`,
          {
            reason: install.message,
          },
        ),
    });
  })().catch((error) => {
    if (typeof console !== "undefined") {
      console.warn("[host-bridge-cli] startup install prompt failed", error);
    }
  });
}

function unregisterZoteroPaneStylesheet() {
  if (!registeredZoteroPaneStylesheet) {
    return;
  }
  try {
    registeredZoteroPaneStylesheet.service.unregisterSheet?.(
      registeredZoteroPaneStylesheet.uri,
      registeredZoteroPaneStylesheet.type,
    );
  } catch (error) {
    if (typeof console !== "undefined") {
      console.warn("[zotero-pane-css] stylesheet cleanup failed", error);
    }
  } finally {
    registeredZoteroPaneStylesheet = undefined;
  }
}

function registerPrefsPane() {
  const runtimeRootURI = resolveRuntimeRootURI();
  Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    id: `zotero-prefpane-${addon.data.config.addonRef}`,
    src: runtimeRootURI + "content/preferences.xhtml",
    label: getString("prefs-title"),
    image: `chrome://${addon.data.config.addonRef}/content/icons/favicon.png`,
  });
}

async function delayMs(ms: number) {
  await delay(ms);
}

function prewarmSynthesisWorkbenchAfterStartup() {
  void (async () => {
    await delay(SYNTHESIS_WORKBENCH_PRELOAD_DELAY_MS);
    await prewarmSynthesisWorkbenchSurfaces({ surfaces: [] });
  })().catch(() => undefined);
}

function reconcileRecoveredRuntimeTasksOnStartup() {
  try {
    reconcileAcpSkillRunWorkflowTasksOnStartup();
    reconcileWorkflowTaskProjectionsOnStartup();
  } catch (error) {
    if (typeof console !== "undefined") {
      console.warn(
        "[startup-reconcile] provider task projections failed",
        error,
      );
    }
  }
}

function getRuntimeToolkit() {
  return resolveRuntimeToolkit() as
    | {
        unregisterAll?: () => void;
        log?: (...args: unknown[]) => void;
        ProgressWindow?: new (
          title: string,
          options?: { closeOnClick?: boolean; closeTime?: number },
        ) => {
          createLine: (options: {
            text: string;
            type?: string;
            progress?: number;
          }) => {
            show: () => {
              changeLine: (options: {
                progress?: number;
                text?: string;
              }) => void;
              startCloseTimer: (delayMs: number) => void;
            };
          };
        };
      }
    | undefined;
}

type StartupProgressToast = {
  update: (args: { text: string; progress: number }) => void;
  close: () => void;
};

function createStartupProgressToast(): StartupProgressToast | null {
  const ProgressWindow = getRuntimeToolkit()?.ProgressWindow;
  if (!ProgressWindow) {
    return null;
  }
  const popupWin = new ProgressWindow(addon.data.config.addonName, {
    closeOnClick: true,
    closeTime: -1,
  })
    .createLine({
      text: getString("startup-begin"),
      type: "default",
      progress: 0,
    })
    .show();
  return {
    update: (args) => {
      const progress = Math.max(0, Math.min(100, Math.round(args.progress)));
      popupWin.changeLine({
        progress,
        text: `[${progress}%] ${args.text}`,
      });
    },
    close: () => {
      popupWin.startCloseTimer(5000);
    },
  };
}

function unregisterToolkitSafely() {
  getRuntimeToolkit()?.unregisterAll?.();
}

let registryScan: Promise<unknown> | undefined;

export async function ensureWorkflowRegistryAndMenu(
  win: _ZoteroTypes.MainWindow,
  options?: {
    retryIntervalMs?: number;
    maxMenuRetryAttempts?: number;
  },
) {
  if (
    !addon.data.workflow?.workflowsDir ||
    !addon.data.workflow?.loaded?.workflows?.length
  ) {
    registryScan ??= rescanWorkflowRegistry().finally(() => {
      registryScan = undefined;
    });
    await registryScan;
  }

  const retryIntervalMs = Math.max(
    0,
    options?.retryIntervalMs ?? WORKFLOW_MENU_RETRY_INTERVAL_MS,
  );
  const maxMenuRetryAttempts = Math.max(
    1,
    options?.maxMenuRetryAttempts ?? WORKFLOW_MENU_RETRY_MAX_ATTEMPTS,
  );
  const menuId = `${addon.data.config.addonRef}-workflows-menu`;
  for (let attempt = 0; attempt < maxMenuRetryAttempts; attempt++) {
    if (win.closed) return;
    ensureWorkflowMenuForWindow(win);
    if (win.document.getElementById(menuId)) {
      return;
    }
    if (attempt < maxMenuRetryAttempts - 1 && retryIntervalMs > 0) {
      await delayMs(retryIntervalMs);
    }
  }
}

async function onStartup(
  addonVersion?: string,
  upgraded = false,
  hasProfile?: () => boolean,
) {
  startupAddonVersion = String(addonVersion || "").trim();
  // Capture the profile before other startup services write their preferences.
  if (startupAddonVersion && hasProfile) {
    try {
      if (!getPref("firstAnnouncementVersion"))
        setPref(
          "firstAnnouncementVersion",
          initialAnnouncementVersion(
            startupAddonVersion,
            upgraded,
            hasProfile(),
          ),
        );
    } catch (error) {
      console.warn("[release-announcement] profile detection failed", error);
    }
  }
  await Promise.all([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);
  await initializeRuntimeLogsPersistence();
  if (typeof __debug_mode__ !== "undefined" && __debug_mode__) {
    await initializeCitationGraphCrashJournal();
  }
  await recoverStoredAttachmentReplacements();

  initLocale();
  installWorkflowEditorHostBridge();
  installWorkflowRuntimeBridge();
  installWorkflowDebugProbeBridge();
  enableWorkflowPackageDiagnosticsForDebugMode();
  installMarkdownAttachmentOpenProbe();
  registerZoteroPaneStylesheet();

  await ensureStartupRuntimePreflight();
  const synthesisProductionReady = startDefaultSynthesisProductionOwner();
  void synthesisProductionReady.catch((error) => {
    appendRuntimeLog({
      level: "error",
      scope: "system",
      component: "synthesis-production",
      operation: "startup",
      stage: "failed",
      message: "Synthesis production owner startup failed",
      error,
    });
    emitVerboseConsole(
      "warn",
      "[synthesis-production] owner startup failed",
      error,
    );
  });
  await cleanupRetiredSynthesisGitSyncRuntime(
    getRuntimePersistencePaths().runtimeRoot,
  ).catch((error) => {
    if (typeof console !== "undefined") {
      console.warn(
        "[synthesis-sync] retired Git runtime cleanup failed",
        error,
      );
    }
  });
  try {
    await initializeWorkflowProductStorage();
  } catch (error) {
    Zotero.logError(error instanceof Error ? error : new Error(String(error)));
  }
  void synthesisProductionReady
    .then(async () => {
      await initializeSynthesisBuiltinTagsOnStartup();
    })
    .catch((error) => {
      emitVerboseConsole(
        "warn",
        "[synthesis-production] post-readiness reconcile failed",
        error,
      );
    });

  await ensureDefaultWorkflowDirExistsOnStartup();
  const hostBridgeSkillBundle = await materializeHostBridgePluginSkillBundle();
  if (!hostBridgeSkillBundle.ok) {
    Zotero.logError(
      new Error(
        `[host-bridge-plugin-skill-bundle] ${hostBridgeSkillBundle.error}`,
      ),
    );
  }
  await rescanWorkflowRegistry();
  reconcileRecoveredRuntimeTasksOnStartup();
  workflowSubmissionQueue.setPiAdmissionBarrier(true);
  // Compile-time Pi entry: the measurement-only control build keeps the Pi
  // admission barrier closed and never starts the runtime lifecycle.
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__) {
    // The Pi owner tables are created lazily by the state store; make the
    // assembly ready before any Pi owner or surface can be registered.
    const { initializePiStateTables } =
      await import("./modules/pluginStateStore");
    await initializePiStateTables();
    const { initializePiChatGPTAuth } = await import("./modules/piChatGPTAuth");
    await initializePiChatGPTAuth();
    const { startPiModelCatalog } = await import("./modules/piModelCatalog");
    await startPiModelCatalog();
    // Register the Pi Assistant Workspace surfaces before the runtime
    // lifecycle starts, so no Pi owner can publish into an unbound shell.
    const { registerPiAssistantWorkspaceSurfaces } =
      await import("./modules/piAssistantWorkspaceRegistration");
    registerPiAssistantWorkspaceSurfaces();
    const { getPiRuntimeLifecycle, startPiRuntimeLifecycle } =
      await import("./modules/piRuntimeLifecycle");
    await startPiRuntimeLifecycle({
      async restoreReservations() {
        const owners = await import("./modules/piSkillRun");
        return owners.restorePiSkillRunReservationsOnStartup();
      },
      async recover() {
        const conversations = await import("./modules/piConversation");
        await conversations.reconcilePiConversationsOnStartup();
        if (getPiRuntimeLifecycle().closed) return;
        const owners = await import("./modules/piSkillRun");
        await owners.reconcilePiSkillRunsOnStartup();
      },
      async cleanup() {
        const { cleanupRuntimePersistenceRetention } =
          await import("./modules/runtimePersistenceGovernance");
        await cleanupRuntimePersistenceRetention();
      },
    });
    workflowSubmissionQueue.setPiAdmissionBarrier(
      !getPiRuntimeLifecycle().skillAdmissionOpen,
    );
  }
  workflowSubmissionQueue.start();
  purgeSkillRunnerBackendReconcileState(LEGACY_REMOVED_SKILLRUNNER_BACKEND_ID);
  untrackSkillRunnerBackendHealth(LEGACY_REMOVED_SKILLRUNNER_BACKEND_ID);
  startSkillRunnerModelCacheAutoRefresh();
  startSkillRunnerBackendReachabilityCoordinator({
    onBackendsChanged: refreshWorkflowMenus,
  });
  startSkillRunnerTaskReconciler();
  hydrateLocalRuntimeAutoStartSessionStateFromPersistedState();
  if (!isLocalRuntimeAutoStartPaused()) {
    await runManagedRuntimeStartupPreflightProbe();
  }
  startManagedLocalRuntimeAutoEnsureLoop();
  startHostBridgeSupervisor();
  if (getPref("mcpServer.enabled") !== false) {
    void ensureHostBridgeServer()
      .then((hostBridgeStatus) => ensureZoteroMcpServer({ hostBridgeStatus }))
      .catch((error) => {
        emitVerboseConsole("warn", "[zotero-mcp] startup failed", error);
      });
  }

  registerPrefsPane();
  await registerLibraryArtifactsColumn();
  await registerLibraryRatingColumn();
  registerLibraryArtifactsNotifierObserver();

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  // Mark initialized as true to confirm plugin loading status
  // outside of the plugin (e.g. scaffold testing process)
  addon.data.initialized = true;
  startAcpRuntimeDependencyPreparation();
  startAcpRuntimeDependencyWarmup();
  prewarmSynthesisWorkbenchAfterStartup();
  scheduleStartupDialogs();
}

function seenReleaseAnnouncements(): string[] {
  try {
    const ids: unknown = JSON.parse(
      String(getPref("seenReleaseAnnouncementsJson")),
    );
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === "string");
  } catch {
    // A damaged marker must not hide the current announcement.
  }
  return [];
}

function openMigrationDashboard(runId?: string) {
  void openZoteroSkillsWorkspaceTab({
    window: Zotero.getMainWindow(),
    initialView: "dashboard",
    initialDashboardTabKey: "migrations",
    initialDashboardLiteratureMigrationRunId: runId,
  }).catch((error) => console.warn("[migration] open dashboard failed", error));
}

function openAnnouncementAction(action: AnnouncementAction) {
  const window = Zotero.getMainWindow();
  if (action === "migration") return openMigrationDashboard();
  const task =
    action === "workspace"
      ? openAssistantWorkspaceSidebar({ window })
      : onPrefsEvent(
          {
            content: "openPreferencesPane",
            settings: "openZoteroAgentSettings",
            help: "openHelpCenter",
          }[action],
          { window },
        );
  void task.catch((error) =>
    console.warn("[release-announcement] action failed", error),
  );
}

function createAnnouncementWindow(debug: boolean) {
  const ids = selectAnnouncementIds({
    ids: Object.keys(announcementAssets),
    version: startupAddonVersion,
    firstVersion: String(getPref("firstAnnouncementVersion") || "legacy"),
    seen: seenReleaseAnnouncements(),
    debug,
  });
  return createReleaseAnnouncement({
    ids,
    hasMigration: ids.some((id) =>
      announcementAssets[id]?.actions?.includes("migration"),
    ),
    debug,
    markSeen: (shown) =>
      setPref(
        "seenReleaseAnnouncementsJson",
        JSON.stringify([...new Set([...seenReleaseAnnouncements(), ...shown])]),
      ),
    openDialog: (events) =>
      openReleaseAnnouncementDialog({
        pages: ids.map((id) =>
          localizeReleaseAnnouncement(id, announcementAssets[id]),
        ),
        debug,
        onAction: openAnnouncementAction,
        ...events,
      }),
    openMigration: openMigrationDashboard,
  });
}

function previewAnnouncements() {
  if (
    !isDebugModeEnabled() ||
    releaseAnnouncement?.focus() ||
    announcementPreview?.focus()
  )
    return;
  announcementPreview = createAnnouncementWindow(true);
  announcementPreview.start();
}

function scheduleStartupDialogs() {
  if (!addon.data.initialized || releaseAnnouncement || !Zotero.getMainWindow())
    return;
  const announcement = createAnnouncementWindow(isDebugModeEnabled());
  releaseAnnouncement = announcement;
  try {
    announcement.start();
  } catch (error) {
    console.warn("[release-announcement] open failed", error);
  }
  void announcement.closed.then(() => {
    if (announcement !== releaseAnnouncement) return;
    scheduleOfficialWorkflowPackageUpdateCheck();
    scheduleHostBridgeCliInstallPrompt();
  });
  scheduleLiteratureMigrationOnboarding();
}

function readLiteratureMigrationOnboardingMarker() {
  try {
    const value = JSON.parse(
      String(getPref("literatureMigrationOnboardingMarkerJson") || ""),
    );
    if (
      value &&
      typeof value.addonVersion === "string" &&
      Number.isSafeInteger(value.definitionVersion) &&
      Number.isSafeInteger(value.libraryId)
    ) {
      return value as {
        addonVersion: string;
        definitionVersion: number;
        libraryId: number;
      };
    }
  } catch {
    // An invalid preference is treated as no completed check.
  }
  return null;
}

function createLiteratureMigrationOnboardingProgress() {
  const ProgressWindow = getRuntimeToolkit()?.ProgressWindow;
  if (!ProgressWindow) {
    return { update: () => undefined, close: () => undefined };
  }
  const popup = new ProgressWindow(addon.data.config.addonName, {
    closeOnClick: true,
    closeTime: -1,
  })
    .createLine({
      text: localizedMessage(
        "literature-migration-onboarding-progress",
        "Checking your personal library for legacy literature artifacts",
      ),
      type: "default",
      progress: -1,
    })
    .show();
  return {
    update: (progress: {
      phase: "scanning" | "converting";
      completed: number;
      total: number | null;
      candidateCount: number;
    }) => {
      const phaseText = localizedMessage(
        progress.phase === "converting"
          ? "literature-migration-onboarding-converting"
          : "literature-migration-onboarding-scanning",
        progress.phase === "converting"
          ? "Reviewing legacy literature artifacts"
          : "Scanning your personal library",
      );
      const progressValue =
        progress.total && progress.total > 0
          ? (progress.completed / progress.total) * 100
          : -1;
      popup.changeLine({
        progress: progressValue,
        text:
          progress.total && progress.total > 0
            ? `${phaseText} (${progress.completed}/${progress.total})`
            : `${phaseText} (${progress.completed})`,
      });
    },
    close: () => {
      popup.startCloseTimer(0);
    },
  };
}

function showLiteratureMigrationOnboardingReminder(
  choose: (choice: "open" | "later") => void,
) {
  const win = Zotero.getMainWindows?.()[0] as _ZoteroTypes.MainWindow | null;
  const prompt = (globalThis as any).Services?.prompt;
  if (!win || !prompt?.confirmEx) {
    throw new Error("Native migration reminder dialog is unavailable");
  }
  const flags =
    prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING +
    prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_IS_STRING;
  const choice = prompt.confirmEx(
    win,
    localizedMessage(
      "literature-migration-onboarding-title",
      "Literature migration is ready to review",
    ),
    localizedMessage(
      "literature-migration-onboarding-message",
      "Legacy literature artifacts were found. Open the migration review now, or choose Later. You can return from Dashboard → Migrations.",
    ),
    flags,
    localizedMessage("literature-migration-onboarding-open", "Open migration"),
    localizedMessage("literature-migration-onboarding-later", "Later"),
    null,
    null,
    {},
  );
  choose(choice === 0 ? "open" : "later");
}

function scheduleLiteratureMigrationOnboarding() {
  if (!startupAddonVersion || literatureMigrationOnboarding) return;
  const libraryId = Number(Zotero.Libraries.userLibraryID);
  if (!Number.isSafeInteger(libraryId) || libraryId <= 0) return;

  const service = resolveDashboardLiteratureMigrationService();
  if (!service) return;

  literatureMigrationOnboarding =
    createLiteratureMigrationOnboardingCoordinator({
      addonVersion: startupAddonVersion,
      definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
      libraryId,
      getMarker: readLiteratureMigrationOnboardingMarker,
      setMarker: (marker) =>
        setPref(
          "literatureMigrationOnboardingMarkerJson",
          JSON.stringify(marker),
        ),
      isBusy: () =>
        !!getLiteratureArtifactMigrationActiveSnapshot() ||
        hasLiteratureArtifactMigrationPreview(),
      subscribeToChanges: subscribeLiteratureArtifactMigrationChanges,
      scan: (args) =>
        service.scan({
          libraryId: args.libraryId,
          onProgress: (progress) =>
            args.onProgress({
              phase:
                progress.phase === "converting" ? "converting" : "scanning",
              completed: progress.completed,
              total: progress.total,
              candidateCount: progress.candidateCount,
            }),
        }),
      stopActiveScan: () => {
        const active = getLiteratureArtifactMigrationActiveSnapshot();
        if (active) void service.stop({ runId: active.runId });
      },
      showProgress: createLiteratureMigrationOnboardingProgress,
      showReminder: async ({ choose }) => {
        const announcement = releaseAnnouncement;
        if (announcement) {
          if (await announcement.offerMigration(choose)) return;
          await announcement.closed;
          if (announcement !== releaseAnnouncement) return;
        }
        showLiteratureMigrationOnboardingReminder(choose);
      },
      openMigration: openMigrationDashboard,
    });
  literatureMigrationOnboarding.schedule();
}

export async function initializeSynthesisBuiltinTagsOnStartup(
  tags?: Pick<SynthesisClient["tags"], "initializeBuiltinTagPolicy">,
) {
  addon.data.startupError = undefined;
  try {
    const clientTags = tags || (await getDefaultSynthesisClient()).tags;
    await clientTags.initializeBuiltinTagPolicy();
  } catch (error) {
    addon.data.initialized = false;
    addon.data.startupError = {
      stage: "synthesis-builtin-tag-policy",
      code: "builtin_tag_policy_initialization_failed",
      message: error instanceof Error ? error.message : String(error),
      occurredAt: new Date().toISOString(),
    };
    throw error;
  }
}

const windowSetup = new WeakMap<Window, Promise<void>>();
let debugMenusRegistered = false;

function onMainWindowLoad(win: _ZoteroTypes.MainWindow) {
  const existing = windowSetup.get(win);
  if (existing) return existing;
  const setup = Promise.resolve()
    .then(() => setupMainWindow(win))
    .catch((error) => {
      windowSetup.delete(win);
      throw error;
    });
  windowSetup.set(win, setup);
  return setup;
}

function mountLibraryView(win: _ZoteroTypes.MainWindow, view: LibraryView) {
  if (!view.loaded || win.closed || !windowSetup.has(win)) return;
  try {
    ensureDashboardToolbarButton(win, view);
    mountAssistantLibraryView(win, view);
  } catch (error) {
    appendRuntimeLog({
      level: "warn",
      scope: "system",
      component: "plugin-lifecycle",
      operation: "mount-library-view",
      phase: "error",
      stage: "library_view_mount_failed",
      message: "Library view setup failed",
      error,
      details: { tabId: view.tabID, recovery: "retry-on-load" },
    });
  }
}

async function onLibraryViewLoad(
  win: _ZoteroTypes.MainWindow,
  view: LibraryView,
) {
  const setup = windowSetup.get(win);
  if (!setup) return;
  await setup;
  if (
    windowSetup.get(win) === setup &&
    libraryPane(win)?.libraryViews?.includes(view)
  )
    mountLibraryView(win, view);
}

function onLibraryViewUnload(win: _ZoteroTypes.MainWindow, view: LibraryView) {
  removeAssistantLibraryView(win, view);
  removeDashboardToolbarButton(win, view);
}

async function setupMainWindow(win: _ZoteroTypes.MainWindow) {
  const progressToast = createStartupProgressToast();
  const startupSteps: Array<{
    label: string;
    run: () => Promise<void> | void;
  }> = [
    {
      label: localizedMessage(
        "startup-stage-runtime-environment",
        "Loading runtime environment",
      ),
      run: () => ensureStartupRuntimePreflight(),
    },
    {
      label: localizedMessage(
        "startup-stage-workflows",
        "Loading workflow menu",
      ),
      run: () => ensureWorkflowRegistryAndMenu(win),
    },
    {
      label: localizedMessage(
        "startup-stage-toolbar",
        "Installing toolbar actions",
      ),
      run: () => {
        if (!libraryPane(win)?.libraryViews) ensureDashboardToolbarButton(win);
      },
    },
    {
      label: localizedMessage(
        "startup-stage-assistant-sidebar",
        "Installing assistant sidebar",
      ),
      run: () => {
        installAssistantWorkspaceSidebarShell(win);
        for (const view of libraryPane(win)?.libraryViews || [])
          mountLibraryView(win, view);
      },
    },
  ];

  if (isDebugModeEnabled()) {
    startupSteps.push({
      label: localizedMessage(
        "startup-stage-debug-menu",
        "Registering debug menu actions",
      ),
      run: () => {
        if (debugMenusRegistered) return;
        registerSelectionSampleMenu();
        registerAcpBackendRefreshCacheDiagnosticMenu();
        addon.data.ztoolkit.Menu.register("menuTools", {
          tag: "menuitem",
          id: `${addon.data.config.addonRef}-preview-announcements`,
          label: localizedMessage(
            "release-announcement-preview",
            "Preview release announcements",
          ),
          commandListener: previewAnnouncements,
        });
        debugMenusRegistered = true;
      },
    });
  }

  const progressUnit = 100 / Math.max(startupSteps.length, 1);
  try {
    for (const [index, step] of startupSteps.entries()) {
      progressToast?.update({
        progress: index * progressUnit,
        text: step.label,
      });
      if (win.closed || !windowSetup.has(win)) {
        progressToast?.close();
        return;
      }
      await step.run();
      progressToast?.update({
        progress: (index + 1) * progressUnit,
        text: step.label,
      });
    }
    progressToast?.update({
      progress: 100,
      text: getString("startup-finish"),
    });
    progressToast?.close();
    scheduleStartupDialogs();
  } catch (error) {
    progressToast?.update({
      progress: 100,
      text: localizedMessage("startup-failed", "Startup failed"),
    });
    progressToast?.close();
    throw error;
  }
}

async function onMainWindowUnload(win: Window): Promise<void> {
  windowSetup.delete(win);
  releaseWorkspaceWindow(win);
  releaseSynthesisWindow(win);
  removeDashboardToolbarButton(win);
  removeAssistantWorkspaceSidebarShell(win);
  win.document
    .getElementById(`${addon.data.config.addonRef}-workflows-menu`)
    ?.remove();
}

function registerLibraryArtifactsNotifierObserver() {
  if (libraryArtifactsNotifierObserverToken) {
    return;
  }
  const notifier = (globalThis as { Zotero?: { Notifier?: any } }).Zotero
    ?.Notifier;
  if (typeof notifier?.registerObserver !== "function") {
    return;
  }
  try {
    libraryArtifactsNotifierObserverToken = notifier.registerObserver(
      {
        notify: (
          event: string,
          type: string,
          ids: Array<string | number>,
          extraData?: Record<string, unknown>,
        ) => {
          void onNotify(event, type, ids, extraData || {}).catch(
            () => undefined,
          );
        },
      },
      ["item"],
      addon.data.config.addonID,
    );
  } catch (error) {
    emitVerboseConsole(
      "warn",
      "[library-artifacts] notifier observer registration failed",
      error,
    );
  }
}

function unregisterLibraryArtifactsNotifierObserver() {
  const token = libraryArtifactsNotifierObserverToken;
  libraryArtifactsNotifierObserverToken = undefined;
  if (!token) {
    return;
  }
  const notifier = (globalThis as { Zotero?: { Notifier?: any } }).Zotero
    ?.Notifier;
  if (typeof notifier?.unregisterObserver !== "function") {
    return;
  }
  try {
    notifier.unregisterObserver(token);
  } catch (error) {
    emitVerboseConsole(
      "warn",
      "[library-artifacts] notifier observer unregistration failed",
      error,
    );
  }
}

function handleLibraryArtifactsItemNotification(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: Record<string, unknown>,
) {
  if (
    type !== "item" ||
    !isLibraryArtifactsColumnInvalidationEvent({ event, type, ids, extraData })
  ) {
    return;
  }
  notifyLibraryArtifactsColumnItemsChanged(ids);
}

const PLUGIN_SHUTDOWN_STEP_TIMEOUT_MS = 3_000;
let pluginShutdownDeadline: number | undefined;

async function runShutdownStepWithTimeout(
  stage: string,
  runner: () => void | Promise<void>,
  timeoutMs = PLUGIN_SHUTDOWN_STEP_TIMEOUT_MS,
) {
  timeoutMs = Math.max(
    0,
    Math.min(
      timeoutMs,
      (pluginShutdownDeadline ?? Number.POSITIVE_INFINITY) - Date.now(),
    ),
  );
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const task = Promise.resolve()
    .then(() => runner())
    .then(
      () => {
        settled = true;
        return { ok: true as const };
      },
      (error) => {
        settled = true;
        return { ok: false as const, error };
      },
    );
  const result = await Promise.race([
    task,
    new Promise<{ ok: false; timedOut: true }>((resolve) => {
      timer = setTimeout(() => {
        if (!settled) {
          resolve({ ok: false, timedOut: true });
        }
      }, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  if (result.ok) {
    return;
  }
  const timedOut = "timedOut" in result && result.timedOut;
  const error = "error" in result ? result.error : undefined;
  try {
    appendRuntimeLog({
      level: "warn",
      scope: "job",
      component: "plugin-lifecycle",
      operation: "shutdown",
      phase: "cleanup",
      stage,
      message: timedOut
        ? "plugin shutdown step timed out"
        : "plugin shutdown step failed",
      error,
      details: timedOut ? { timeoutMs } : undefined,
    });
  } catch {
    // Runtime logging must not block shutdown.
  }
  emitVerboseConsole(
    "warn",
    timedOut
      ? `[shutdown] ${stage} timed out after ${timeoutMs}ms`
      : `[shutdown] ${stage} failed`,
    error,
  );
}

async function onShutdown(): Promise<void> {
  const announcement = releaseAnnouncement;
  releaseAnnouncement = undefined;
  announcementPreview?.close();
  announcementPreview = undefined;
  literatureMigrationOnboarding?.shutdown();
  announcement?.close();

  const piLifecycle =
    typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__
      ? await import("./modules/piRuntimeLifecycle")
      : undefined;
  pluginShutdownDeadline = piLifecycle
    ? Date.now() + piLifecycle.PI_SHUTDOWN_BUDGET_MS
    : undefined;
  let piOwnersStopping: Promise<void> | undefined;
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__) {
    piLifecycle!.getPiRuntimeLifecycle().closeAdmission();
    workflowSubmissionQueue.setPiAdmissionBarrier(true);
    piOwnersStopping = Promise.all([
      import("./modules/piChatGPTAuth").then((module) =>
        module.shutdownPiChatGPTAuth(pluginShutdownDeadline),
      ),
      import("./modules/piModelCatalog").then((module) =>
        module.shutdownPiModelCatalog({ deadline: pluginShutdownDeadline }),
      ),
      import("./modules/piConversation").then((module) =>
        module.shutdownPiConversations(pluginShutdownDeadline),
      ),
      import("./modules/piSkillRun").then((module) =>
        module.shutdownPiSkillRuns(pluginShutdownDeadline),
      ),
    ]).then(() => undefined);
    void piOwnersStopping.catch(() => undefined);
  }
  const migration = getLiteratureArtifactMigrationActiveSnapshot();
  if (migration) {
    getLiteratureArtifactMigrationService()?.stop({
      runId: migration.runId,
      reason: "host_shutdown",
    });
  }
  await runShutdownStepWithTimeout(
    "native-acquisition-shutdown",
    shutdownNativeAcquisition,
  );
  shutdownWorkflowNoteImagePreparation();
  literatureMigrationOnboarding = null;
  await runShutdownStepWithTimeout(
    "acp-dependency-preparation-stop",
    async () => {
      await Promise.all([
        stopAcpRuntimeDependencyWarmup(),
        shutdownAcpRuntimeDependencyPreparation(),
      ]);
    },
  );
  await runShutdownStepWithTimeout("workflow-submission-queue-shutdown", () =>
    workflowSubmissionQueue.shutdown(),
  );
  await runShutdownStepWithTimeout(
    "synthesis-client-dispose",
    shutdownDefaultSynthesisClient,
  );
  await runShutdownStepWithTimeout(
    "synthesis-production-owner-stop",
    stopDefaultSynthesisProductionOwner,
  );
  await runShutdownStepWithTimeout(
    "reachability-coordinator-stop",
    stopSkillRunnerBackendReachabilityCoordinator,
  );
  await runShutdownStepWithTimeout(
    "acp-skills-detach",
    shutdownAcpSkillRunConversations,
  );
  await runShutdownStepWithTimeout(
    "acp-chat-detach",
    shutdownAcpSessionManager,
  );
  await runShutdownStepWithTimeout(
    "acp-audit-drain",
    releaseAcpSkillRunAuditTrailWrites,
  );
  if (typeof __PI_RUNTIME_ENABLED__ === "undefined" || __PI_RUNTIME_ENABLED__) {
    await runShutdownStepWithTimeout(
      "pi-owners-shutdown",
      () => piOwnersStopping,
      piLifecycle!.PI_SHUTDOWN_BUDGET_MS,
    );
    await runShutdownStepWithTimeout("pi-mcp-sources-shutdown", async () =>
      (await import("./modules/piMcpRuntimeOwner")).shutdownPiMcpToolSources(),
    );
    await runShutdownStepWithTimeout("pi-audit-drain", async () => {
      const audit = await import("./modules/piRuntimeAudit");
      await audit.shutdownPiRuntimeAudit(pluginShutdownDeadline!);
    });
  }
  await runShutdownStepWithTimeout(
    "stdio-bridge-shutdown",
    shutdownWindowsStdioBridgeService,
  );
  await runShutdownStepWithTimeout(
    "zotero-mcp-shutdown",
    shutdownZoteroMcpServer,
  );
  await runShutdownStepWithTimeout(
    "host-bridge-supervisor-stop",
    stopHostBridgeSupervisor,
  );
  await runShutdownStepWithTimeout(
    "zotero-agent-settings-window-close",
    async () => {
      const { closeZoteroAgentSettings } =
        await import("./modules/workflow/settings/zoteroAgentSettings");
      closeZoteroAgentSettings();
    },
  );
  await runShutdownStepWithTimeout(
    "skillrunner-async-lifecycle-shutdown",
    shutdownSkillRunnerAsyncLifecycle,
  );
  if (
    __acp_runtime_semantic_trace_recorder_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__)
  ) {
    await runShutdownStepWithTimeout(
      "acp-runtime-semantic-trace-recorder-shutdown",
      async () => {
        const { shutdownAcpRuntimeSemanticTraceRecorder } =
          await import("./modules/acp/diagnostics/acpRuntimeSemanticTraceRecorder");
        await shutdownAcpRuntimeSemanticTraceRecorder();
      },
    );
  }
  if (
    __acp_runtime_replay_profiler_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__)
  ) {
    await runShutdownStepWithTimeout(
      "acp-runtime-replay-controller-shutdown",
      async () => {
        const { shutdownAcpRuntimeReplayController } =
          await import("./modules/acp/diagnostics/acpRuntimeReplayController");
        await shutdownAcpRuntimeReplayController();
      },
    );
  }
  await runShutdownStepWithTimeout(
    "runtime-log-flush",
    flushRuntimeLogsPersistence,
  );
  if (typeof __debug_mode__ !== "undefined" && __debug_mode__) {
    await runShutdownStepWithTimeout(
      "citation-graph-crash-journal-finish",
      finishCitationGraphCrashJournal,
    );
  }
  await runShutdownStepWithTimeout("runtime-file-range-reader-shutdown", () => {
    shutdownRuntimeFileRangeReader();
  });
  for (const win of Zotero.getMainWindows?.() || []) {
    await onMainWindowUnload(win);
  }
  closeVisibleWorkflowToasts();
  unregisterToolkitSafely();
  unregisterZoteroPaneStylesheet();
  unregisterLibraryArtifactsNotifierObserver();
  await runShutdownStepWithTimeout("rating-column-unregister", async () => {
    await unregisterLibraryRatingColumn();
  });
  await runShutdownStepWithTimeout("artifacts-column-unregister", async () => {
    await unregisterLibraryArtifactsColumn();
  });
  uninstallMarkdownAttachmentOpenProbe();
  addon.data.dialog?.window?.close();
  // Remove addon object
  addon.data.alive = false;
  // @ts-expect-error - Plugin instance is not typed
  delete Zotero[addon.data.config.addonInstance];
}

/**
 * This function is just an example of dispatcher for Notify events.
 * Any operations should be placed in a function to keep this funcion clear.
 */
async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
  getRuntimeToolkit()?.log?.("notify", event, type, ids, extraData);
  handleLibraryArtifactsItemNotification(event, type, ids, extraData);
  if (
    isSynthesisLibraryReadModelInvalidationEvent({
      event,
      type,
      ids,
      extraData,
    })
  ) {
    advanceSynthesisReverseHostLibraryRevision();
    notifySynthesisWorkbenchLibraryItemsChanged({
      event,
      type,
      ids,
      extraData,
    });
  }
  void recordSynthesisZoteroItemNotifications({
    event,
    type,
    ids,
    extraData,
  })
    .then(({ invalidation }) => {
      if (
        invalidation.unresolved ||
        invalidation.failures > invalidation.unavailable
      ) {
        appendRuntimeLog({
          level: "warn",
          scope: "hook",
          component: "retrieval",
          operation: "invalidate-sources",
          stage: "notify",
          message:
            "Some source changes could not invalidate their retrieval groups",
          details: invalidation,
        });
      }
    })
    .catch(() => undefined);
  return;
}

async function resolveManagedLocalBackend() {
  const snapshot = getManagedLocalRuntimeStateSnapshot();
  const backendId = String(snapshot.details?.managedBackendId || "").trim();
  if (!backendId || backendId !== MANAGED_LOCAL_BACKEND_ID) {
    throw new Error("managed local backend is not configured");
  }
  const loaded = await loadBackendsRegistry();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }
  const backend = loaded.backends.find((entry) => entry.id === backendId);
  if (!backend) {
    throw new Error(`managed backend "${backendId}" is not found`);
  }
  return backend;
}

/**
 * This function is just an example of dispatcher for Preference UI events.
 * Any operations should be placed in a function to keep this funcion clear.
 * @param type event type
 * @param data event data
 */
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  switch (type) {
    case "load":
      registerPrefsScripts(data.window);
      break;
    case "scanWorkflows": {
      const requestedDir = String(data.workflowsDir || "").trim();
      const state = requestedDir
        ? await rescanWorkflowRegistry({ workflowsDir: requestedDir })
        : await rescanWorkflowRegistry();
      refreshWorkflowMenus();
      const messageLines = [
        `Workflow scan finished: loaded=${state.loaded.workflows.length}, warnings=${state.loaded.warnings.length}, errors=${state.loaded.errors.length}`,
      ];
      if (state.loaded.errors.length > 0) {
        messageLines.push(`First error: ${state.loaded.errors[0]}`);
      }
      if (state.loaded.warnings.length > 0) {
        messageLines.push(`First warning: ${state.loaded.warnings[0]}`);
      }
      if (state.loaded.errors.length > 0) {
        emitVerboseConsole(
          "error",
          `[workflow-scan] dir=${state.workflowsDir} errors=${JSON.stringify(state.loaded.errors)} warnings=${JSON.stringify(state.loaded.warnings)}`,
        );
      } else {
        emitVerboseConsole(
          "info",
          `[workflow-scan] dir=${state.workflowsDir} loaded=${state.loaded.workflows.length} warnings=${state.loaded.warnings.length}`,
        );
      }
      const message = messageLines.join("\n");
      data.window?.alert?.(message);
      break;
    }
    case "stateContentPackage":
      return {
        ...(await getContentPackageStatus()),
        actionProgress: getContentPackageInstallProgressSnapshot(),
      };
    case "checkContentPackageUpdate":
      return checkContentPackageUpdate();
    case "installContentPackage": {
      return installOfficialWorkflowPackageWithProgress({
        showToast: data.source !== "preferences",
      });
    }
    case "openBackendManager":
      await openBackendManagerDialog({
        window: data.window,
      });
      break;
    case "openZoteroAgentSettings": {
      // Lazy edge: the independent settings window owner (and the Pi graph it
      // composes) must stay out of the plugin entry graph until it is opened.
      // Compile-time Pi entry: the measurement-only control build has no
      // settings owner to open, so neither this edge nor the Pi graph behind
      // it can reach the plugin entry graph.
      if (
        typeof __PI_RUNTIME_ENABLED__ === "undefined" ||
        __PI_RUNTIME_ENABLED__
      ) {
        const { openZoteroAgentSettings } =
          await import("./modules/workflow/settings/zoteroAgentSettings");
        await openZoteroAgentSettings({ window: data.window });
      }
      break;
    }
    case "openWorkflowSettings":
      await openTaskDashboard({
        initialTabKey: "workflow-options",
        initialWorkflowId:
          typeof data.workflowId === "string" ? data.workflowId : undefined,
      });
      break;
    case "openPreferencesPane": {
      const paneId = `zotero-prefpane-${addon.data.config.addonRef}`;
      const opener = (Zotero as any).Utilities?.Internal?.openPreferences;
      if (typeof opener === "function") {
        opener(paneId);
      }
      break;
    }
    case "openDashboard":
      await openZoteroSkillsWorkspaceTab({
        window: data.window,
      });
      break;
    case "openHelpCenter":
      await openHelpCenterTab({
        window: data.window,
      });
      break;
    case "openOnlineDocs": {
      const zotero = (globalThis as any).Zotero || (data.window as any)?.Zotero;
      zotero?.launchURL?.(getDocsUrl());
      break;
    }
    case "listDashboardActiveTasksForPopover": {
      const limitRaw =
        typeof data.limit === "number" && Number.isFinite(data.limit)
          ? Math.floor(data.limit)
          : 12;
      const limit = Math.max(1, Math.min(50, limitRaw));
      const [activeTasks, acpSkillRunStore, filter, displayName] =
        await Promise.all([
          import("./modules/taskRuntime"),
          import("./modules/acp/skillRun/acpSkillRunStore"),
          import("./modules/dashboardActiveTasks"),
          import("./backends/displayName"),
        ]);
      const backendMetaById = new Map(
        (await loadBackendsRegistry()).backends.map((entry) => [
          String(entry.id || "").trim(),
          {
            displayName: String(entry.displayName || "").trim(),
          },
        ]),
      );
      return filter
        .projectDashboardActiveTasks({
          activeTasks: activeTasks.listActiveWorkflowTaskSummaries({ limit }),
          acpSkillRuns: acpSkillRunStore.listAcpSkillRunSummaries({
            activeOnly: true,
            limit,
          }),
          limit,
        })
        .map((entry) => {
          const backendId = String(entry.backendId || "").trim();
          const backendMeta = backendId
            ? backendMetaById.get(backendId)
            : undefined;
          return {
            ...entry,
            backendLabel: backendId
              ? displayName.resolveBackendDisplayName(
                  backendId,
                  backendMeta?.displayName,
                )
              : "",
          };
        });
    }
    case "openSynthesisWorkbench":
      await openZoteroSkillsWorkspaceTab({
        window: data.window,
        initialView: "synthesis",
      });
      break;
    case "openSkillRunnerSidebar":
      {
        const requestId =
          typeof data.requestId === "string" ? data.requestId.trim() : "";
        const backendId =
          typeof data.backendId === "string" ? data.backendId.trim() : "";
        const backend = backendId
          ? (await loadBackendsRegistry()).backends.find(
              (entry) => entry.id === backendId,
            )
          : undefined;
        await openAssistantWorkspaceSidebar({
          window: data.window,
          tab: "skillrunner",
          backend,
          requestId: requestId || undefined,
        });
      }
      break;
    case "openAcpSidebar":
      await openAssistantWorkspaceSidebar({
        window: data.window,
        tab: "acp-chat",
      });
      break;
    case "openAcpSkillRunnerSidebar":
      await openAssistantWorkspaceSidebar({
        window: data.window,
        tab: "acp-skills",
        requestId:
          typeof data.requestId === "string"
            ? data.requestId.trim() || undefined
            : undefined,
      });
      break;
    case "toggleAssistantSidebar":
      if (isAssistantWorkspaceSidebarOpen({ window: data.window })) {
        closeAssistantWorkspaceSidebar({ window: data.window });
      } else {
        await openAssistantWorkspaceSidebar({
          window: data.window,
        });
      }
      break;
    case "toggleSkillRunnerSidebar":
      await toggleAssistantWorkspaceSidebar({
        window: data.window,
        tab: "skillrunner",
      });
      break;
    case "openLogViewer":
      await openTaskDashboard({
        initialTabKey: "runtime-logs",
      });
      break;
    case "cleanupRuntimePersistenceCategory":
      return cleanupRuntimePersistenceCategory(
        String(data.category || "") as RuntimePersistenceCategory,
      );
    case "scanPersistenceGovernance": {
      const onProgress =
        typeof data.onProgress === "function" ? data.onProgress : null;
      const emitProgress = (progress: {
        stage: string;
        label: string;
        current: number;
        total: number;
        percent: number;
      }) => {
        try {
          onProgress?.(progress);
        } catch (error) {
          console.warn("[runtime-persistence] progress callback failed", error);
        }
      };
      return scanRuntimePersistenceGovernance({ onProgress: emitProgress });
    }
    case "cleanupPersistenceGovernanceIssues": {
      const issueIds = Array.isArray(data.issueIds)
        ? data.issueIds.map((entry: unknown) => String(entry || "").trim())
        : [];
      return cleanupRuntimePersistenceIssues({
        issueIds: issueIds.filter(Boolean),
        dryRun: data.dryRun !== false,
      });
    }
    case "resetSynthesisDatabase":
      return (await getDefaultSynthesisClient()).maintenance.resetDatabase({
        confirmationText: String(data.confirmationText || ""),
      });
    case "getWebDavSyncPrefsStatus":
      return getWebDavSyncPrefsStatus();
    case "saveWebDavSyncPrefs": {
      const result = saveWebDavSyncPrefs({
        enabled: data.enabled,
        baseUrl: data.baseUrl,
        remotePath: data.remotePath,
        username: data.username,
        autoSyncEnabled: data.autoSyncEnabled,
        autoRetryEnabled: data.autoRetryEnabled,
      });
      if (result.ok) {
        invalidateDefaultSynthesisClient();
      }
      return result;
    }
    case "saveWebDavSyncCredential": {
      const result = await saveWebDavSyncCredential(
        String(data.credential || ""),
      );
      invalidateDefaultSynthesisClient();
      return result;
    }
    case "clearWebDavSyncCredential": {
      const result = await clearWebDavSyncCredential();
      invalidateDefaultSynthesisClient();
      return result;
    }
    case "testWebDavSyncConfiguration":
      return testWebDavSyncConfiguration();
    case "getEmbeddingPrefsStatus":
      return getSynthesisEmbeddingPrefsStatus();
    case "saveEmbeddingPrefs": {
      return submitSynthesisEmbeddingSettings(data);
    }
    case "discoverEmbeddingModels":
      return discoverSynthesisEmbeddingSettingsModels(
        {
          connection: data.connection,
          connectionId: data.connectionId,
          credential: data.credential,
        },
        data.window || addon,
      );
    case "inspectEmbeddingModel":
      return inspectSynthesisEmbeddingSettingsModel(
        {
          connection: data.connection,
          connectionId: data.connectionId,
          credential: data.credential,
        },
        data.window || addon,
      );
    case "cancelEmbeddingDiscovery":
      cancelSynthesisEmbeddingDiscovery(data.window || addon);
      return { ok: true };
    case "testEmbeddingConnection":
      return testSynthesisEmbeddingConnection({
        connectionId:
          typeof data.connectionId === "string" ? data.connectionId : undefined,
      });
    case "saveEmbeddingCredential":
      return saveSynthesisEmbeddingConnectionCredential(
        String(data.connectionId || ""),
        String(data.credential || ""),
      );
    case "clearEmbeddingCredential":
      return clearSynthesisEmbeddingConnectionCredential(
        String(data.connectionId || ""),
      );
    case "openRuntimePersistenceRoot":
      try {
        openFolderInSystemFileManager(getRuntimePersistencePaths().root, {
          label: "runtime folder",
        });
        return {
          ok: true,
          stage: "open-runtime-persistence-root",
          message: "runtime persistence root opened",
        };
      } catch (error) {
        return {
          ok: false,
          stage: "open-runtime-persistence-root",
          message: String(error),
        };
      }
    case "stateHostBridge":
      return {
        ok: true,
        stage: "host-bridge-state",
        details: getHostBridgeServerStatus(),
      };
    case "stateMcpServer":
      return {
        ok: true,
        stage: "mcp-server-state",
        details: {
          enabled: getPref("mcpServer.enabled") !== false,
          server: getZoteroMcpServerStatus(),
        },
      };
    case "setMcpServerEnabled": {
      const enabled = data.enabled === true;
      setPref("mcpServer.enabled", enabled);
      if (enabled) {
        try {
          const hostBridgeStatus = await ensureHostBridgeServer();
          await ensureZoteroMcpServer({ hostBridgeStatus });
        } catch {
          // The returned status carries the startup failure for the preferences UI.
        }
      } else {
        await shutdownZoteroMcpServer();
      }
      return {
        ok: true,
        stage: "mcp-server-enabled-setting",
        message: enabled
          ? "Zotero MCP server enabled."
          : "Zotero MCP server disabled.",
        details: {
          enabled,
          server: getZoteroMcpServerStatus(),
        },
      };
    }
    case "setAssistantExecutionDisplayMode": {
      const mode = isAssistantExecutionDisplayMode(data.mode)
        ? setAssistantExecutionDisplayMode(data.mode)
        : getAssistantExecutionDisplayMode();
      return {
        ok: true,
        stage: "assistant-execution-display-setting",
        mode,
      };
    }
    case "showHostBridgeEndpoint": {
      try {
        const details = await ensureHostBridgeServer();
        return {
          ok: true,
          stage: "host-bridge-show-endpoint",
          message: "Host Bridge endpoint is available.",
          details,
        };
      } catch (error) {
        return {
          ok: false,
          stage: "host-bridge-show-endpoint",
          message: String(error),
          details: getHostBridgeServerStatus(),
        };
      }
    }
    case "setHostBridgeLanEnabled": {
      const enabled = data.enabled === true;
      setPref("hostBridgeLanEnabled", enabled);
      if (enabled) {
        setPref("hostBridgePinPortEnabled", true);
      }
      if (getHostBridgeServerStatus().status === "running") {
        await restartHostBridgeServer();
      }
      return {
        ok: true,
        stage: "host-bridge-lan-setting",
        message: enabled
          ? "Host Bridge LAN binding enabled."
          : "Host Bridge LAN binding disabled.",
        details: getHostBridgeServerStatus(),
      };
    }
    case "setHostBridgePinPort": {
      const enabled = data.enabled === true;
      const rawPort = Number(data.port);
      const port =
        Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535
          ? rawPort
          : 26570;
      const lanEnabled = getHostBridgeServerStatus().lanEnabled === true;
      setPref("hostBridgePinPortEnabled", lanEnabled || enabled);
      setPref("hostBridgePinnedPort", port);
      await restartHostBridgeServer();
      return {
        ok: true,
        stage: "host-bridge-pin-port-setting",
        message:
          lanEnabled || enabled
            ? `Host Bridge fixed port enabled on ${port}.`
            : "Host Bridge fixed port disabled.",
        details: getHostBridgeServerStatus(),
      };
    }
    case "setHostBridgeAdvertisedHost": {
      const host = String(data.host || "").trim();
      setPref("hostBridgeAdvertisedHost", host);
      return {
        ok: true,
        stage: "host-bridge-advertised-host",
        message: host
          ? "Host Bridge local IP override updated."
          : "Host Bridge local IP override cleared; auto-detection will be used.",
        details: getHostBridgeServerStatus(),
      };
    }
    case "rotateHostBridgeToken": {
      const rotated = rotateHostBridgeToken();
      const server = getHostBridgeServerStatus();
      if (server.status === "running" && server.endpoint) {
        await writeHostBridgeWellKnownProfile({
          endpoint:
            server.bindMode === "lan"
              ? `http://127.0.0.1:${server.port}/bridge/v2`
              : server.endpoint,
          token: rotated.token,
          updatedAt: rotated.rotatedAt,
        });
      }
      return {
        ok: true,
        stage: "host-bridge-token-rotate",
        message: "Host Bridge token rotated.",
        details: {
          tokenMasked: rotated.tokenMasked,
          rotatedAt: rotated.rotatedAt,
          server: getHostBridgeServerStatus(),
        },
      };
    }
    case "rotateHostBridgeMasterToken": {
      try {
        const rotated = await rotateHostBridgeMasterToken();
        return {
          ok: true,
          stage: "host-bridge-master-token-rotate",
          message: "Host Bridge master token rotated.",
          details: {
            tokenMasked: rotated.tokenMasked,
            rotatedAt: rotated.rotatedAt,
            server: getHostBridgeServerStatus(),
          },
        };
      } catch (error) {
        return {
          ok: false,
          stage: "host-bridge-master-token-rotate",
          message: String(error),
          details: {
            server: getHostBridgeServerStatus(),
          },
        };
      }
    }
    case "copyHostBridgeMasterToken": {
      const result = await readHostBridgeMasterTokenForCopy();
      if (!result.ok) {
        return {
          ok: false,
          stage: "host-bridge-master-token-copy",
          message: result.message,
          details: {
            code: result.code,
            server: getHostBridgeServerStatus(),
          },
        };
      }
      return {
        ok: true,
        stage: "host-bridge-master-token-copy",
        message: "Host Bridge master token copied.",
        details: {
          clipboardText: result.token,
          server: getHostBridgeServerStatus(),
        },
      };
    }
    case "copyHostBridgeRemoteProfile": {
      const result = await buildHostBridgeRemoteCliProfileForCopy();
      if (!result.ok) {
        return {
          ok: false,
          stage: "host-bridge-remote-profile-copy",
          message: result.message,
          details: {
            code: result.code,
            server: getHostBridgeServerStatus(),
          },
        };
      }
      return {
        ok: true,
        stage: "host-bridge-remote-profile-copy",
        message: "Host Bridge remote CLI profile copied.",
        details: {
          clipboardText: `${JSON.stringify(result.profile, null, 2)}\n`,
          endpoint: result.endpoint,
          server: getHostBridgeServerStatus(),
        },
      };
    }
    case "installHostBridgeCli":
      return installHostBridgeCli({
        confirmAddToPath: (dir) =>
          data.window?.confirm?.(
            `Install directory is not in PATH:\n\n${dir}\n\nAdd it to the user PATH? Restarting terminals may be required.`,
          ) === true,
      });
    case "openSkillRunnerLocalDeployDebugConsole":
      if (!isDebugModeEnabled()) {
        return {
          ok: false,
          stage: "open-debug-console-disabled",
          message: "debug mode is disabled",
        };
      }
      await openSkillRunnerLocalDeployDebugDialog();
      return {
        ok: true,
        stage: "open-debug-console",
        message: "local deploy debug console opened",
      };
    case "deploySkillRunnerLocalRuntime":
      return deployAndConfigureLocalSkillRunner({
        version: typeof data.version === "string" ? data.version : undefined,
        forcedBranch:
          data.forcedBranch === "deploy" || data.forcedBranch === "start"
            ? data.forcedBranch
            : undefined,
      });
    case "planSkillRunnerLocalRuntimeOneclick":
      return planLocalRuntimeOneclick({
        version: typeof data.version === "string" ? data.version : undefined,
      });
    case "previewSkillRunnerLocalRuntimeUninstall":
      return previewLocalRuntimeUninstall({
        clearData: data.clearData === true,
        clearAgentHome: data.clearAgentHome === true,
      });
    case "stateSkillRunnerLocalRuntime":
      return getManagedLocalRuntimeStateSnapshot();
    case "openSkillRunnerManagedBackendPage": {
      try {
        const backend = await resolveManagedLocalBackend();
        await openZoteroSkillsWorkspaceTab({
          initialView: "dashboard",
          initialDashboardTabKey: `backend:${backend.id}`,
          initialDashboardBackendSubview: "management",
        });
        return {
          ok: true,
          stage: "open-managed-backend-page",
          message: "managed backend page opened",
        };
      } catch (error) {
        return {
          ok: false,
          stage: "open-managed-backend-page",
          message: String(error),
        };
      }
    }
    case "refreshSkillRunnerManagedModelCache": {
      try {
        const backend = await resolveManagedLocalBackend();
        const refreshed = await refreshSkillRunnerModelCacheForBackend({
          backend,
        });
        return {
          ok: true,
          stage: "refresh-managed-model-cache",
          message: "managed backend model cache refreshed",
          details: refreshed as Record<string, unknown>,
        };
      } catch (error) {
        return {
          ok: false,
          stage: "refresh-managed-model-cache",
          message: String(error),
        };
      }
    }
    case "openSkillRunnerManagedSkillsFolder": {
      try {
        const resolved = resolveManagedLocalSkillsFolderPath();
        if (!resolved.ok) {
          return {
            ok: false,
            stage: "open-managed-skills-folder",
            message: resolved.reason,
            details: resolved.details,
          };
        }
        openFolderInSystemFileManager(resolved.skillsFolder, {
          label: "skills folder",
        });
        return {
          ok: true,
          stage: "open-managed-skills-folder",
          message: "managed local backend skills folder opened",
          details: {
            localRoot: resolved.localRoot,
            skillsFolder: resolved.skillsFolder,
          },
        };
      } catch (error) {
        return {
          ok: false,
          stage: "open-managed-skills-folder",
          message: String(error),
        };
      }
    }
    case "stopSkillRunnerLocalRuntime":
      return stopLocalRuntime();
    case "uninstallSkillRunnerLocalRuntime":
      return uninstallLocalRuntime({
        clearData: data.clearData === true,
        clearAgentHome: data.clearAgentHome === true,
      });
    default:
      return;
  }
}

function onShortcuts(_type: string) {
  return;
}

function onDialogEvents(_type: string) {
  return;
}

// Add your hooks here. For element click, etc.
// Keep in mind hooks only do dispatch. Don't add code that does real jobs in hooks.
// Otherwise the code would be hard to read and maintain.

export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onLibraryViewLoad,
  onLibraryViewUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  onDialogEvents,
};
