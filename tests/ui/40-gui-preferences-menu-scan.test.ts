import { assert } from "chai";
import { readFile } from "fs/promises";
import { config } from "../../package.json";
import { nativeFixtureMutations as handlers } from "../helpers/nativeFixtureMutations";
import { registerPrefsScripts } from "../../src/modules/preferenceScript";
import {
  emitManagedLocalRuntimeStateChangedForTests,
  resetManagedLocalRuntimeStateChangeListenersForTests,
} from "../../src/modules/skillRunner/runtime/skillRunnerLocalRuntimeManager";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import {
  ensureWorkflowMenuForWindow,
  rebuildWorkflowActionPopup,
} from "../../src/modules/workflow/ui/workflowMenu";
import {
  getDefaultSkillDirForWorkflowDir,
  getEffectiveWorkflowDir,
  getLoadedWorkflowEntries,
  getWorkflowRegistryState,
  rescanWorkflowRegistry,
} from "../../src/modules/workflow/catalog/workflowRuntime";
import type { LoadedWorkflow } from "../../src/workflows/types";
import {
  joinPath,
  mkTempDir,
  workflowsPath,
  writeUtf8,
} from "./workflow-test-utils";
import { isFullTestMode } from "../zotero/testMode";
import { getPref, setPref } from "../../src/utils/prefs";
import { installMutablePrefsForTest } from "../mutablePrefsTestUtils";
import {
  clearContentPackageInstallProgress,
  resetContentPackageInstallProgressForTests,
  setContentPackageInstallProgress,
} from "../../src/modules/workflow/catalog/contentPackageSubscription";
import {
  resetZoteroLibrarySourcePageQueryAdapterForTests,
  setZoteroLibrarySourcePageQueryAdapterForTests,
} from "../../src/modules/zoteroHost/zoteroLibraryPageQuery";
import { createMockZoteroLibrarySourcePageQueryAdapter } from "../helpers/zoteroLibraryPageQueryAdapter";
import { isZoteroRuntime } from "../zotero/workflow-test-utils";
import { resolveSynthesisEmbeddingEndpoints } from "../../src/modules/synthesis/synthesisEmbeddingProtocol";
import { SYNTHESIS_EMBEDDING_PRESETS } from "../../src/modules/synthesis/synthesisEmbeddingProvider";
import {
  clearRuntimeLogs,
  listRuntimeLogs,
} from "../../src/modules/runtimeLogManager";
import { listNotificationHubEvents } from "../../src/modules/notificationHub";

type Listener = (event: Record<string, unknown>) => void;

class FakeXULElement {
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Listener[]>();
  private _id = "";
  private classTokens = new Set<string>();

  public style: Record<string, string> = {};
  public value = "";
  public placeholder = "";
  public textContent = "";
  public checked = false;
  public disabled = false;
  public hidden = false;
  public state = "closed";
  public parentNode: FakeXULElement | null = null;
  public children: FakeXULElement[] = [];
  public classList = {
    add: (...tokens: string[]) => {
      for (const token of tokens) {
        const normalized = String(token || "").trim();
        if (!normalized) {
          continue;
        }
        this.classTokens.add(normalized);
      }
      this.syncClassNameFromTokens();
    },
    remove: (...tokens: string[]) => {
      for (const token of tokens) {
        const normalized = String(token || "").trim();
        if (!normalized) {
          continue;
        }
        this.classTokens.delete(normalized);
      }
      this.syncClassNameFromTokens();
    },
    contains: (token: string) =>
      this.classTokens.has(String(token || "").trim()),
  };
  public className = "";

  constructor(
    private readonly owner: FakeDocument,
    public readonly tagName: string,
  ) {}

  private syncClassNameFromTokens() {
    this.className = Array.from(this.classTokens.values()).join(" ").trim();
  }

  get id() {
    return this._id;
  }

  set id(value: string) {
    this._id = value;
    this.attrs.set("id", value);
    this.owner.register(this);
  }

  get firstChild() {
    return this.children[0] || null;
  }

  appendChild(child: FakeXULElement) {
    child.parentNode = this;
    this.children.push(child);
    if (child.id) {
      this.owner.register(child);
    }
    return child;
  }

  removeChild(child: FakeXULElement) {
    this.children = this.children.filter((entry) => entry !== child);
    child.parentNode = null;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.removeChild(this);
    }
    this.owner.unregister(this.id);
  }

  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
    if (name === "id") {
      this.id = value;
    }
    if (name === "class") {
      this.className = String(value || "");
      this.classTokens = new Set(
        this.className
          .split(/\s+/)
          .map((entry) => entry.trim())
          .filter(Boolean),
      );
    }
  }

  getAttribute(name: string) {
    return this.attrs.get(name) || null;
  }

  removeAttribute(name: string) {
    this.attrs.delete(name);
  }

  addEventListener(type: string, listener: Listener) {
    const existing = this.listeners.get(type) || [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  removeEventListener(type: string, listener: Listener) {
    this.listeners.set(
      type,
      (this.listeners.get(type) || []).filter((entry) => entry !== listener),
    );
  }

  dispatch(type: string, init: Record<string, unknown> = {}) {
    const listeners = this.listeners.get(type) || [];
    const event = {
      type,
      target: this,
      currentTarget: this,
      ...init,
    };
    for (const listener of listeners) {
      listener(event);
    }
  }

  focus() {}

  getBoundingClientRect() {
    return { width: 240 };
  }

  openPopup() {
    this.state = "open";
    this.dispatch("popupshown");
  }

  hidePopup() {
    this.state = "closed";
    this.dispatch("popuphidden");
  }

  querySelectorAll(selector: string) {
    const matches: FakeXULElement[] = [];
    const visit = (node: FakeXULElement) => {
      if (
        selector === '[role="radio"][data-mode]' &&
        node.getAttribute("role") === "radio" &&
        node.getAttribute("data-mode")
      ) {
        matches.push(node);
      }
      for (const child of node.children) visit(child);
    };
    visit(this);
    return matches;
  }
}

class FakeDocument {
  private elements = new Map<string, FakeXULElement>();

  createXULElement(tagName: string) {
    return new FakeXULElement(this, tagName);
  }

  createElement(tagName: string) {
    return this.createXULElement(tagName);
  }

  createElementNS(_namespace: string, tagName: string) {
    return this.createXULElement(tagName);
  }

  register(element: FakeXULElement) {
    if (element.id) {
      this.elements.set(element.id, element);
    }
  }

  unregister(id: string) {
    if (!id) {
      return;
    }
    this.elements.delete(id);
  }

  getElementById(id: string) {
    return this.elements.get(id) || null;
  }

  querySelector(selector: string) {
    if (!selector.startsWith("#")) {
      return null;
    }
    return this.getElementById(selector.slice(1));
  }
}

function makeLoadedWorkflow(id: string, label: string): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "skillrunner",
      trigger: { requiresSelection: true },
      inputs: {
        member: { kind: "parent" },
        grouping: { mode: "each" },
      },
      validateSelection: {
        select: { policy: "input-member", source: "selected" },
        filters: [],
      },
      request: {
        kind: "skillrunner.job.v1",
      },
      hooks: {
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "declarative",
  };
}

function makePassThroughWorkflow(
  id: string,
  label: string,
  options?: {
    requiresSelection?: boolean;
  },
): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "pass-through",
      trigger: {
        requiresSelection: options?.requiresSelection !== false,
      },
      inputs:
        options?.requiresSelection === false
          ? {
              member: { kind: "selection" },
              grouping: { mode: "all" },
            }
          : {
              member: { kind: "parent" },
              grouping: { mode: "each" },
            },
      validateSelection:
        options?.requiresSelection === false
          ? {
              select: { policy: "selection" },
              filters: [],
            }
          : {
              select: { policy: "input-member", source: "selected" },
              filters: [],
            },
      hooks: {
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "declarative",
  };
}

function makeDebugOnlyWorkflow(id: string, label: string): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "pass-through",
      debug_only: true,
      trigger: {
        requiresSelection: false,
      },
      inputs: {
        member: { kind: "selection" },
        grouping: { mode: "all" },
      },
      validateSelection: {
        select: { policy: "selection" },
        filters: [],
      },
      hooks: {
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "declarative",
  };
}

function makeNoValidInputWorkflow(id: string, label: string): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "pass-through",
      trigger: { requiresSelection: true },
      inputs: {
        member: { kind: "parent" },
        grouping: { mode: "each" },
      },
      validateSelection: {
        require: {
          selection: {
            counts: {
              parents: { exact: 2 },
            },
          },
        },
        select: { policy: "input-member", source: "selected" },
        filters: [],
      },
      hooks: {
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "declarative",
  };
}

function makeCountingNoValidInputWorkflow(
  id: string,
  label: string,
  _counter: { calls: number },
): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "pass-through",
      trigger: { requiresSelection: true },
      inputs: {
        member: { kind: "parent" },
        grouping: { mode: "each" },
      },
      validateSelection: {
        require: {
          selection: {
            counts: {
              parents: { exact: 2 },
            },
          },
        },
        select: { policy: "input-member", source: "selected" },
        filters: [],
      },
      hooks: {
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "declarative",
  };
}

function makeExplodingBuildRequestWorkflow(
  id: string,
  label: string,
): LoadedWorkflow {
  return {
    manifest: {
      schemaVersion: 2,
      id,
      label,
      provider: "pass-through",
      trigger: { requiresSelection: true },
      inputs: {
        member: { kind: "parent" },
        grouping: { mode: "each" },
      },
      validateSelection: {
        select: { policy: "input-member", source: "selected" },
        filters: [],
      },
      hooks: {
        buildRequest: "hooks/buildRequest.js",
        applyResult: "hooks/applyResult.js",
      },
    },
    rootDir: joinPath("workflows", id),
    hooks: {
      buildRequest: async () => {
        throw new Error(
          "buildRequest should not run during workflow menu validation",
        );
      },
      applyResult: async () => ({ ok: true }),
    },
    buildStrategy: "hook",
  };
}

function buildLoadedWorkflowsForTest(workflows: LoadedWorkflow[]) {
  return {
    workflows,
    manifests: workflows.map((entry) => entry.manifest),
    warnings: [],
    errors: [],
    diagnostics: [],
  };
}

function setWorkflowState(
  workflows: LoadedWorkflow[],
  sources?: {
    officialWorkflows?: LoadedWorkflow[];
    devLocalWorkflows?: LoadedWorkflow[];
    userWorkflows?: LoadedWorkflow[];
  },
) {
  const officialWorkflows = sources?.officialWorkflows ?? workflows;
  const devLocalWorkflows = sources?.devLocalWorkflows ?? [];
  const userWorkflows = sources?.userWorkflows ?? [];
  const runtime = globalThis as {
    addon: {
      data: {
        workflow?: {
          workflowsDir: string;
          loaded: ReturnType<typeof buildLoadedWorkflowsForTest>;
          loadedFromOfficial: ReturnType<typeof buildLoadedWorkflowsForTest>;
          loadedFromDevLocal: ReturnType<typeof buildLoadedWorkflowsForTest>;
          loadedFromUser: ReturnType<typeof buildLoadedWorkflowsForTest>;
        };
      };
    };
  };
  runtime.addon.data.workflow = {
    workflowsDir: "test-workflows",
    loaded: buildLoadedWorkflowsForTest(workflows),
    loadedFromOfficial: buildLoadedWorkflowsForTest(officialWorkflows),
    loadedFromDevLocal: buildLoadedWorkflowsForTest(devLocalWorkflows),
    loadedFromUser: buildLoadedWorkflowsForTest(userWorkflows),
  };
}

function createPrefsWindow(args?: {
  confirmResults?: boolean[];
  promptResults?: Array<string | null>;
  includeRuntimeDataControls?: boolean;
  includeHostAccessControls?: boolean;
  includeContentPackageControls?: boolean;
  includeAssistantStreamingRenderControl?: boolean;
  includeAssistantTranscriptRenderingControl?: boolean;
  includeEmbeddingPreferencesControls?: boolean;
}) {
  const document = new FakeDocument();
  const confirmResults = Array.isArray(args?.confirmResults)
    ? [...args!.confirmResults!]
    : [];
  const promptResults = Array.isArray(args?.promptResults)
    ? [...args!.promptResults!]
    : [];
  const confirmMessages: string[] = [];
  const promptMessages: string[] = [];
  const windowListeners = new Map<
    string,
    Array<{ listener: Listener; once: boolean }>
  >();

  const workflowDirInput = document.createXULElement("input");
  workflowDirInput.id = `zotero-prefpane-${config.addonRef}-workflow-dir`;
  const skillDirInput = document.createXULElement("input");
  skillDirInput.id = `zotero-prefpane-${config.addonRef}-skill-dir`;

  const workflowBrowseButton = document.createXULElement("button");
  workflowBrowseButton.id = `zotero-prefpane-${config.addonRef}-workflow-browse`;
  const skillBrowseButton = document.createXULElement("button");
  skillBrowseButton.id = `zotero-prefpane-${config.addonRef}-skill-browse`;
  const scanButton = document.createXULElement("button");
  scanButton.id = `zotero-prefpane-${config.addonRef}-workflow-scan`;
  const workflowSettingsButton = document.createXULElement("button");
  workflowSettingsButton.id = `zotero-prefpane-${config.addonRef}-workflow-settings`;
  const workflowOpenLogsButton = document.createXULElement("button");
  workflowOpenLogsButton.id = `zotero-prefpane-${config.addonRef}-workflow-open-logs`;
  const contentPackageStatus = args?.includeContentPackageControls
    ? document.createXULElement("div")
    : null;
  if (contentPackageStatus) {
    contentPackageStatus.id = `zotero-prefpane-${config.addonRef}-content-package-status`;
  }
  const contentPackageChannelSelect = args?.includeContentPackageControls
    ? document.createXULElement("menulist")
    : null;
  const contentPackageChannelPopup = args?.includeContentPackageControls
    ? document.createXULElement("menupopup")
    : null;
  if (contentPackageChannelSelect) {
    contentPackageChannelSelect.id = `zotero-prefpane-${config.addonRef}-content-package-channel`;
  }
  if (contentPackageChannelPopup) {
    contentPackageChannelPopup.id = `zotero-prefpane-${config.addonRef}-content-package-channel-popup`;
    contentPackageChannelSelect?.appendChild(contentPackageChannelPopup);
  }
  const contentPackageCheckButton = args?.includeContentPackageControls
    ? document.createXULElement("button")
    : null;
  if (contentPackageCheckButton) {
    contentPackageCheckButton.id = `zotero-prefpane-${config.addonRef}-content-package-check`;
  }
  const contentPackageInstallButton = args?.includeContentPackageControls
    ? document.createXULElement("button")
    : null;
  if (contentPackageInstallButton) {
    contentPackageInstallButton.id = `zotero-prefpane-${config.addonRef}-content-package-install`;
  }
  const contentPackageProgressRow = args?.includeContentPackageControls
    ? document.createXULElement("hbox")
    : null;
  const contentPackageProgressmeterContainer =
    args?.includeContentPackageControls
      ? document.createXULElement("div")
      : null;
  const contentPackageProgressmeter = args?.includeContentPackageControls
    ? document.createXULElement("div")
    : null;
  const contentPackageProgressText = args?.includeContentPackageControls
    ? document.createXULElement("span")
    : null;
  if (contentPackageProgressRow) {
    contentPackageProgressRow.id = `zotero-prefpane-${config.addonRef}-content-package-progress-row`;
  }
  if (contentPackageProgressmeterContainer) {
    contentPackageProgressmeterContainer.className =
      "custom-progress-container";
  }
  if (contentPackageProgressmeter) {
    contentPackageProgressmeter.id = `zotero-prefpane-${config.addonRef}-content-package-progressmeter`;
    contentPackageProgressmeter.className = "custom-progress-bar";
    contentPackageProgressmeter.style.width = "0%";
  }
  if (contentPackageProgressText) {
    contentPackageProgressText.id = `zotero-prefpane-${config.addonRef}-content-package-progress-text`;
  }
  if (
    contentPackageProgressRow &&
    contentPackageProgressmeterContainer &&
    contentPackageProgressmeter &&
    contentPackageProgressText
  ) {
    contentPackageProgressmeterContainer.appendChild(
      contentPackageProgressmeter,
    );
    contentPackageProgressRow.appendChild(contentPackageProgressmeterContainer);
    contentPackageProgressRow.appendChild(contentPackageProgressText);
  }

  const backendManageButton = document.createXULElement("button");
  backendManageButton.id = `zotero-prefpane-${config.addonRef}-backend-manage`;
  const zoteroAgentSettingsButton = document.createXULElement("button");
  zoteroAgentSettingsButton.id = `zotero-prefpane-${config.addonRef}-zotero-agent-settings`;
  const assistantExecutionDisplayModeControl =
    args?.includeAssistantStreamingRenderControl
      ? document.createXULElement("div")
      : null;
  const assistantExecutionDisplayModeButtons = [
    "live",
    "boundary",
    "silent",
  ].map((mode) => {
    const button = document.createXULElement("button");
    button.setAttribute("role", "radio");
    button.setAttribute("data-mode", mode);
    assistantExecutionDisplayModeControl?.appendChild(button);
    return button;
  });
  if (assistantExecutionDisplayModeControl) {
    assistantExecutionDisplayModeControl.id = `zotero-prefpane-${config.addonRef}-assistant-execution-display-mode`;
  }
  const assistantTranscriptPaginationVirtualizationEnabledCheckbox =
    args?.includeAssistantTranscriptRenderingControl
      ? document.createXULElement("input")
      : null;
  if (assistantTranscriptPaginationVirtualizationEnabledCheckbox) {
    assistantTranscriptPaginationVirtualizationEnabledCheckbox.id = `zotero-prefpane-${config.addonRef}-assistant-transcript-pagination-virtualization-enabled`;
  }
  const hostBridgeDisableWriteApprovalCheckbox =
    document.createXULElement("input");
  hostBridgeDisableWriteApprovalCheckbox.id = `zotero-prefpane-${config.addonRef}-host-bridge-disable-write-approval`;
  const hostBridgeLanCheckbox = args?.includeHostAccessControls
    ? document.createXULElement("input")
    : null;
  if (hostBridgeLanCheckbox) {
    hostBridgeLanCheckbox.id = `zotero-prefpane-${config.addonRef}-host-bridge-lan-enabled`;
  }
  const mcpServerEnabledCheckbox = args?.includeHostAccessControls
    ? document.createXULElement("input")
    : null;
  if (mcpServerEnabledCheckbox) {
    mcpServerEnabledCheckbox.id = `zotero-prefpane-${config.addonRef}-mcp-server-enabled`;
  }
  const mcpServerStatusText = args?.includeHostAccessControls
    ? document.createXULElement("description")
    : null;
  if (mcpServerStatusText) {
    mcpServerStatusText.id = `zotero-prefpane-${config.addonRef}-mcp-server-status`;
    mcpServerStatusText.setAttribute(
      "data-l10n-id",
      "pref-mcp-server-status-idle",
    );
  }
  const hostBridgeLed = args?.includeHostAccessControls
    ? document.createXULElement("span")
    : null;
  if (hostBridgeLed) {
    hostBridgeLed.id = `zotero-prefpane-${config.addonRef}-host-bridge-led`;
    hostBridgeLed.setAttribute("class", "zs-runtime-led is-gray");
  }
  const mcpServerLed = args?.includeHostAccessControls
    ? document.createXULElement("span")
    : null;
  if (mcpServerLed) {
    mcpServerLed.id = `zotero-prefpane-${config.addonRef}-mcp-server-led`;
    mcpServerLed.setAttribute("class", "zs-runtime-led is-gray");
  }
  const hostBridgePinPortCheckbox = args?.includeHostAccessControls
    ? document.createXULElement("input")
    : null;
  if (hostBridgePinPortCheckbox) {
    hostBridgePinPortCheckbox.id = `zotero-prefpane-${config.addonRef}-host-bridge-pin-port-enabled`;
  }
  const hostBridgePinnedPortInput = args?.includeHostAccessControls
    ? document.createXULElement("input")
    : null;
  if (hostBridgePinnedPortInput) {
    hostBridgePinnedPortInput.id = `zotero-prefpane-${config.addonRef}-host-bridge-pinned-port`;
  }
  const hostBridgeAdvertisedHostInput = args?.includeHostAccessControls
    ? document.createXULElement("input")
    : null;
  if (hostBridgeAdvertisedHostInput) {
    hostBridgeAdvertisedHostInput.id = `zotero-prefpane-${config.addonRef}-host-bridge-advertised-host`;
  }
  const hostBridgeEndpointText = args?.includeHostAccessControls
    ? document.createXULElement("description")
    : null;
  if (hostBridgeEndpointText) {
    hostBridgeEndpointText.id = `zotero-prefpane-${config.addonRef}-host-bridge-endpoint`;
  }
  const hostBridgeStatusText = args?.includeHostAccessControls
    ? document.createXULElement("description")
    : null;
  if (hostBridgeStatusText) {
    hostBridgeStatusText.id = `zotero-prefpane-${config.addonRef}-host-bridge-status`;
    hostBridgeStatusText.setAttribute(
      "data-l10n-id",
      "pref-host-bridge-status-idle",
    );
  }
  const hostBridgeShowEndpointButton = args?.includeHostAccessControls
    ? document.createXULElement("button")
    : null;
  if (hostBridgeShowEndpointButton) {
    hostBridgeShowEndpointButton.id = `zotero-prefpane-${config.addonRef}-host-bridge-show-endpoint`;
  }
  const hostBridgeRotateMasterTokenButton = args?.includeHostAccessControls
    ? document.createXULElement("button")
    : null;
  if (hostBridgeRotateMasterTokenButton) {
    hostBridgeRotateMasterTokenButton.id = `zotero-prefpane-${config.addonRef}-host-bridge-rotate-master-token`;
  }
  const hostBridgeInstallCliButton = args?.includeHostAccessControls
    ? document.createXULElement("button")
    : null;
  if (hostBridgeInstallCliButton) {
    hostBridgeInstallCliButton.id = `zotero-prefpane-${config.addonRef}-host-bridge-install-cli`;
  }
  const hostBridgeOperationNotice = args?.includeHostAccessControls
    ? document.createXULElement("div")
    : null;
  if (hostBridgeOperationNotice) {
    hostBridgeOperationNotice.id = `zotero-prefpane-${config.addonRef}-host-bridge-operation-notice`;
    hostBridgeOperationNotice.setAttribute(
      "class",
      "zs-host-access-operation-notice",
    );
  }
  const hostBridgeOperationNoticeText = args?.includeHostAccessControls
    ? document.createXULElement("span")
    : null;
  if (hostBridgeOperationNoticeText) {
    hostBridgeOperationNoticeText.id = `zotero-prefpane-${config.addonRef}-host-bridge-operation-notice-text`;
  }
  const hostBridgeSecurityToggle = args?.includeHostAccessControls
    ? document.createXULElement("button")
    : null;
  if (hostBridgeSecurityToggle) {
    hostBridgeSecurityToggle.id = `zotero-prefpane-${config.addonRef}-host-bridge-security-toggle`;
    hostBridgeSecurityToggle.setAttribute("aria-expanded", "false");
  }
  const hostBridgeSecurityPanel = args?.includeHostAccessControls
    ? document.createXULElement("vbox")
    : null;
  if (hostBridgeSecurityPanel) {
    hostBridgeSecurityPanel.id = `zotero-prefpane-${config.addonRef}-host-bridge-security-panel`;
    hostBridgeSecurityPanel.setAttribute(
      "class",
      "zs-host-access-security-panel",
    );
  }
  const runtimeDataRoot = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  if (runtimeDataRoot) {
    runtimeDataRoot.id = `zotero-prefpane-${config.addonRef}-runtime-data-root`;
  }
  const runtimeDataSummary = args?.includeRuntimeDataControls
    ? document.createXULElement("description")
    : null;
  if (runtimeDataSummary) {
    runtimeDataSummary.id = `zotero-prefpane-${config.addonRef}-runtime-data-summary`;
  }
  const runtimeDataCategories = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  if (runtimeDataCategories) {
    runtimeDataCategories.id = `zotero-prefpane-${config.addonRef}-runtime-data-categories`;
  }
  const runtimeDataIssuesToggleButton = args?.includeRuntimeDataControls
    ? document.createXULElement("button")
    : null;
  if (runtimeDataIssuesToggleButton) {
    runtimeDataIssuesToggleButton.id = `zotero-prefpane-${config.addonRef}-runtime-data-toggle-issues`;
  }
  const runtimeDataIssuesPanel = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  if (runtimeDataIssuesPanel) {
    runtimeDataIssuesPanel.id = `zotero-prefpane-${config.addonRef}-runtime-data-issues-panel`;
  }
  const runtimeDataStateDbInfo = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  if (runtimeDataStateDbInfo) {
    runtimeDataStateDbInfo.id = `zotero-prefpane-${config.addonRef}-runtime-data-state-db-info`;
  }
  const runtimeDataProgressRow = args?.includeRuntimeDataControls
    ? document.createXULElement("hbox")
    : null;
  const runtimeDataProgressmeterContainer = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  const runtimeDataProgressmeter = args?.includeRuntimeDataControls
    ? document.createXULElement("div")
    : null;
  const runtimeDataProgressText = args?.includeRuntimeDataControls
    ? document.createXULElement("span")
    : null;
  if (runtimeDataProgressRow) {
    runtimeDataProgressRow.id = `zotero-prefpane-${config.addonRef}-runtime-data-progress-row`;
  }
  if (runtimeDataProgressmeterContainer) {
    runtimeDataProgressmeterContainer.className = "custom-progress-container";
  }
  if (runtimeDataProgressmeter) {
    runtimeDataProgressmeter.id = `zotero-prefpane-${config.addonRef}-runtime-data-progressmeter`;
    runtimeDataProgressmeter.className = "custom-progress-bar";
    runtimeDataProgressmeter.style.width = "0%";
  }
  if (runtimeDataProgressText) {
    runtimeDataProgressText.id = `zotero-prefpane-${config.addonRef}-runtime-data-progress-text`;
  }
  if (
    runtimeDataProgressRow &&
    runtimeDataProgressmeterContainer &&
    runtimeDataProgressmeter &&
    runtimeDataProgressText
  ) {
    runtimeDataProgressmeterContainer.appendChild(runtimeDataProgressmeter);
    runtimeDataProgressRow.appendChild(runtimeDataProgressmeterContainer);
    runtimeDataProgressRow.appendChild(runtimeDataProgressText);
  }
  const runtimeDataRescanButton = args?.includeRuntimeDataControls
    ? document.createXULElement("button")
    : null;
  if (runtimeDataRescanButton) {
    runtimeDataRescanButton.id = `zotero-prefpane-${config.addonRef}-runtime-data-rescan`;
  }
  const runtimeDataCopyRootButton = args?.includeRuntimeDataControls
    ? document.createXULElement("button")
    : null;
  if (runtimeDataCopyRootButton) {
    runtimeDataCopyRootButton.id = `zotero-prefpane-${config.addonRef}-runtime-data-copy-root`;
  }
  const runtimeDataOpenRootButton = args?.includeRuntimeDataControls
    ? document.createXULElement("button")
    : null;
  if (runtimeDataOpenRootButton) {
    runtimeDataOpenRootButton.id = `zotero-prefpane-${config.addonRef}-runtime-data-open-root`;
  }
  const synthesisDbResetButton = args?.includeRuntimeDataControls
    ? document.createXULElement("button")
    : null;
  if (synthesisDbResetButton) {
    synthesisDbResetButton.id = `zotero-prefpane-${config.addonRef}-synthesis-db-reset`;
  }
  const synthesisDbResetStatus = args?.includeRuntimeDataControls
    ? document.createXULElement("description")
    : null;
  if (synthesisDbResetStatus) {
    synthesisDbResetStatus.id = `zotero-prefpane-${config.addonRef}-synthesis-db-reset-status`;
  }
  const localRuntimeDeployButton = document.createXULElement("button");
  localRuntimeDeployButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-deploy`;
  const localRuntimeStopButton = document.createXULElement("button");
  localRuntimeStopButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-stop`;
  const localRuntimeUninstallButton = document.createXULElement("button");
  localRuntimeUninstallButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall`;
  const localRuntimeOpenDebugConsoleButton =
    document.createXULElement("button");
  localRuntimeOpenDebugConsoleButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-open-debug-console`;
  const localRuntimeOpenManagementButton = document.createXULElement("button");
  localRuntimeOpenManagementButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-open-management`;
  const localRuntimeOpenSkillsFolderButton =
    document.createXULElement("button");
  localRuntimeOpenSkillsFolderButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-open-skills-folder`;
  const localRuntimeRefreshModelCacheButton =
    document.createXULElement("button");
  localRuntimeRefreshModelCacheButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-refresh-model-cache`;
  const localRuntimeLed = document.createXULElement("span");
  localRuntimeLed.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-runtime-led`;
  const localRuntimeAutoStartIcon = document.createXULElement("span");
  localRuntimeAutoStartIcon.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-autostart-icon`;
  const localRuntimeStatusText = document.createXULElement("description");
  localRuntimeStatusText.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-status-text`;
  const localRuntimeUninstallOptionsDialog = document.createXULElement("hbox");
  localRuntimeUninstallOptionsDialog.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall-options-dialog`;
  const localRuntimeUninstallOptionClearData =
    document.createXULElement("checkbox");
  localRuntimeUninstallOptionClearData.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall-option-clear-data`;
  localRuntimeUninstallOptionClearData.checked = false;
  const localRuntimeUninstallOptionClearAgentHome =
    document.createXULElement("checkbox");
  localRuntimeUninstallOptionClearAgentHome.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall-option-clear-agent-home`;
  localRuntimeUninstallOptionClearAgentHome.checked = false;
  const localRuntimeUninstallOptionsConfirmButton =
    document.createXULElement("button");
  localRuntimeUninstallOptionsConfirmButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall-options-confirm`;
  const localRuntimeUninstallOptionsCancelButton =
    document.createXULElement("button");
  localRuntimeUninstallOptionsCancelButton.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-uninstall-options-cancel`;
  const localRuntimeProgressRow = document.createXULElement("hbox");
  localRuntimeProgressRow.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-progress-row`;
  const localRuntimeProgressmeterContainer = document.createXULElement("div");
  localRuntimeProgressmeterContainer.className = "custom-progress-container";
  localRuntimeProgressmeterContainer.id = "mock-progress-container";

  const localRuntimeProgressmeter = document.createXULElement("div");
  localRuntimeProgressmeter.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-progressmeter`;
  localRuntimeProgressmeter.className = "custom-progress-bar";
  localRuntimeProgressmeter.style.width = "0%";

  localRuntimeProgressmeterContainer.appendChild(localRuntimeProgressmeter);
  localRuntimeProgressRow.appendChild(localRuntimeProgressmeterContainer);

  const localRuntimeProgressText = document.createXULElement("span");
  localRuntimeProgressText.id = `zotero-prefpane-${config.addonRef}-skillrunner-local-progress-text`;
  localRuntimeProgressRow.appendChild(localRuntimeProgressText);

  const embeddingControl = (
    suffix: string,
    tagName = "input",
  ): FakeXULElement | null => {
    if (!args?.includeEmbeddingPreferencesControls) return null;
    const element = document.createXULElement(tagName);
    element.id = `zotero-prefpane-${config.addonRef}-retrieval-${suffix}`;
    if (tagName === "menulist") {
      const popup = document.createXULElement("menupopup");
      popup.id = `${element.id}-popup`;
      element.appendChild(popup);
    }
    return element;
  };
  const embeddingPreferences = args?.includeEmbeddingPreferencesControls
    ? {
        root: embeddingControl("root", "vbox")!,
        enabled: embeddingControl("enabled")!,
        connections: embeddingControl("connections", "menulist")!,
        add: embeddingControl("add", "button")!,
        delete: embeddingControl("delete", "button")!,
        primary: embeddingControl("primary", "menulist")!,
        fallbacks: embeddingControl("fallbacks", "menulist")!,
        fallbackAdd: embeddingControl("fallback-add", "button")!,
        fallbackRemove: embeddingControl("fallback-remove", "button")!,
        fallbackUp: embeddingControl("fallback-up", "button")!,
        fallbackDown: embeddingControl("fallback-down", "button")!,
        preset: embeddingControl("preset", "menulist")!,
        name: embeddingControl("name")!,
        protocol: embeddingControl("protocol", "menulist")!,
        baseUrl: embeddingControl("base-url")!,
        model: embeddingControl("model")!,
        discover: embeddingControl("discover", "button")!,
        modelPopup: embeddingControl("model-popup", "menupopup")!,
        modelToggle: embeddingControl("model-toggle", "button")!,
        credential: embeddingControl("credential")!,
        clearCredential: embeddingControl("clear-credential", "button")!,
        embeddingUrl: embeddingControl("embedding-url")!,
        discoveryProtocol: embeddingControl("discovery-protocol", "menulist")!,
        discoveryUrl: embeddingControl("discovery-url")!,
        authType: embeddingControl("auth-type", "menulist")!,
        headerName: embeddingControl("header-name")!,
        dimensions: embeddingControl("dimensions")!,
        queryPrefix: embeddingControl("query-prefix", "html:textarea")!,
        documentPrefix: embeddingControl("document-prefix", "html:textarea")!,
        parameters: embeddingControl("parameters", "html:textarea")!,
        preview: embeddingControl("preview", "description")!,
        sourceMetadata: embeddingControl("source-metadata")!,
        sourceFulltext: embeddingControl("source-fulltext")!,
        sourceAnalysis: embeddingControl("source-analysis")!,
        includeTopics: embeddingControl("include-topics")!,
        save: embeddingControl("save", "button")!,
        saveTest: embeddingControl("save-test", "button")!,
        status: embeddingControl("status", "description")!,
      }
    : null;

  const windowObject = {
    document,
    confirm: (message: string) => {
      confirmMessages.push(message);
      if (confirmResults.length > 0) {
        return confirmResults.shift() === true;
      }
      return true;
    },
    prompt: (message: string) => {
      promptMessages.push(message);
      if (promptResults.length > 0) {
        return promptResults.shift() ?? null;
      }
      return null;
    },
    addEventListener: (
      type: string,
      listener: Listener,
      options?: { once?: boolean },
    ) => {
      const existing = windowListeners.get(type) || [];
      existing.push({ listener, once: options?.once === true });
      windowListeners.set(type, existing);
    },
    removeEventListener: (type: string, listener: Listener) => {
      windowListeners.set(
        type,
        (windowListeners.get(type) || []).filter(
          (entry) => entry.listener !== listener,
        ),
      );
    },
  } as unknown as Window;

  const dispatchWindowEvent = (type: string) => {
    const listeners = windowListeners.get(type) || [];
    windowListeners.set(
      type,
      listeners.filter((entry) => !entry.once),
    );
    for (const entry of listeners) {
      entry.listener({ type, target: windowObject as unknown as Window });
    }
  };

  return {
    window: windowObject,
    dispatchWindowEvent,
    workflowDirInput,
    skillDirInput,
    workflowBrowseButton,
    skillBrowseButton,
    scanButton,
    workflowSettingsButton,
    workflowOpenLogsButton,
    contentPackageStatus,
    contentPackageChannelSelect,
    contentPackageChannelPopup,
    contentPackageCheckButton,
    contentPackageInstallButton,
    contentPackageProgressRow,
    contentPackageProgressmeter,
    contentPackageProgressText,
    backendManageButton,
    zoteroAgentSettingsButton,
    assistantExecutionDisplayModeControl,
    assistantExecutionDisplayModeButtons,
    assistantTranscriptPaginationVirtualizationEnabledCheckbox,
    hostBridgeDisableWriteApprovalCheckbox,
    hostBridgeLanCheckbox,
    mcpServerEnabledCheckbox,
    mcpServerStatusText,
    hostBridgeLed,
    mcpServerLed,
    hostBridgePinPortCheckbox,
    hostBridgePinnedPortInput,
    hostBridgeAdvertisedHostInput,
    hostBridgeEndpointText,
    hostBridgeStatusText,
    hostBridgeShowEndpointButton,
    hostBridgeRotateMasterTokenButton,
    hostBridgeInstallCliButton,
    hostBridgeOperationNotice,
    hostBridgeOperationNoticeText,
    hostBridgeSecurityToggle,
    hostBridgeSecurityPanel,
    runtimeDataRoot,
    runtimeDataSummary,
    runtimeDataCategories,
    runtimeDataIssuesToggleButton,
    runtimeDataIssuesPanel,
    runtimeDataStateDbInfo,
    runtimeDataProgressRow,
    runtimeDataProgressmeter,
    runtimeDataProgressText,
    runtimeDataRescanButton,
    runtimeDataCopyRootButton,
    runtimeDataOpenRootButton,
    synthesisDbResetButton,
    synthesisDbResetStatus,
    localRuntimeDeployButton,
    localRuntimeStopButton,
    localRuntimeUninstallButton,
    localRuntimeOpenDebugConsoleButton,
    localRuntimeOpenManagementButton,
    localRuntimeOpenSkillsFolderButton,
    localRuntimeRefreshModelCacheButton,
    localRuntimeLed,
    localRuntimeAutoStartIcon,
    localRuntimeStatusText,
    localRuntimeUninstallOptionsDialog,
    localRuntimeUninstallOptionClearData,
    localRuntimeUninstallOptionClearAgentHome,
    localRuntimeUninstallOptionsConfirmButton,
    localRuntimeUninstallOptionsCancelButton,
    localRuntimeProgressRow,
    localRuntimeProgressmeter,
    localRuntimeProgressText,
    embeddingPreferences,
    confirmMessages,
    promptMessages,
  };
}

function createMainWindow(selectedItems: unknown[]) {
  const document = new FakeDocument();
  const itemMenu = document.createXULElement("menupopup");
  itemMenu.id = "zotero-itemmenu";

  return {
    document,
    ZoteroPane: {
      getSelectedItems: () => selectedItems,
    },
  } as unknown as _ZoteroTypes.MainWindow;
}

async function flushTasks() {
  await Promise.resolve();
  await Promise.resolve();
}

function assertMenuLabel(
  actual: string | null,
  options: readonly string[],
  context: string,
) {
  assert.isString(actual, `${context} should be a string`);
  assert.include(options, actual as string, `${context} should match locale`);
}

const itFullOnly = isFullTestMode() ? it : it.skip;

describe("gui: preference scripts", function () {
  const workflowDirPrefKey = `${config.prefsPrefix}.workflowDir`;
  const skillDirPrefKey = `${config.prefsPrefix}.skillDir`;

  let prevAddon: unknown;
  let prevWorkflowDirPref: unknown;
  let prevSkillDirPref: unknown;
  let prevTestWorkflowDirEnv: string | undefined;
  let prevContentDevRootEnv: string | undefined;
  let restorePrefs: (() => void) | undefined;

  beforeEach(function () {
    restorePrefs = installMutablePrefsForTest();
    const runtime = globalThis as { addon?: unknown };
    prevAddon = runtime.addon;
    prevWorkflowDirPref = Zotero.Prefs.get(workflowDirPrefKey, true);
    prevSkillDirPref = Zotero.Prefs.get(skillDirPrefKey, true);
    const processEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    prevTestWorkflowDirEnv = processEnv?.ZOTERO_TEST_WORKFLOW_DIR;
    prevContentDevRootEnv = processEnv?.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
    if (processEnv) {
      delete processEnv.ZOTERO_TEST_WORKFLOW_DIR;
      delete processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
    }
    runtime.addon = {
      data: {
        config,
      },
      hooks: {
        onPrefsEvent: async () => {},
      },
    };
    setDebugModeOverrideForTests(true);
    Zotero.Prefs.clear(workflowDirPrefKey, true);
    Zotero.Prefs.clear(skillDirPrefKey, true);
    resetManagedLocalRuntimeStateChangeListenersForTests();
    resetContentPackageInstallProgressForTests();
  });

  afterEach(function () {
    if (typeof prevWorkflowDirPref === "undefined") {
      Zotero.Prefs.clear(workflowDirPrefKey, true);
    } else {
      Zotero.Prefs.set(workflowDirPrefKey, prevWorkflowDirPref, true);
    }
    if (typeof prevSkillDirPref === "undefined") {
      Zotero.Prefs.clear(skillDirPrefKey, true);
    } else {
      Zotero.Prefs.set(skillDirPrefKey, prevSkillDirPref, true);
    }

    const processEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    if (processEnv) {
      if (prevTestWorkflowDirEnv === undefined) {
        delete processEnv.ZOTERO_TEST_WORKFLOW_DIR;
      } else {
        processEnv.ZOTERO_TEST_WORKFLOW_DIR = prevTestWorkflowDirEnv;
      }
      if (prevContentDevRootEnv === undefined) {
        delete processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
      } else {
        processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT = prevContentDevRootEnv;
      }
    }

    const runtime = globalThis as { addon?: unknown };
    runtime.addon = prevAddon;
    setDebugModeOverrideForTests();
    setPref("hostBridgeDisableWriteApproval", false);
    resetManagedLocalRuntimeStateChangeListenersForTests();
    resetContentPackageInstallProgressForTests();
    restorePrefs?.();
    restorePrefs = undefined;
  });

  it("binds preference inputs and dispatches workflow scan/settings/log-viewer/backend manager commands", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<void>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
    };

    const {
      window,
      workflowDirInput,
      skillDirInput,
      workflowBrowseButton,
      skillBrowseButton,
      scanButton,
      workflowSettingsButton,
      workflowOpenLogsButton,
      backendManageButton,
      zoteroAgentSettingsButton,
    } = createPrefsWindow();
    await registerPrefsScripts(window);
    assert.lengthOf(calls, 1);
    assert.equal(calls[0].type, "stateSkillRunnerLocalRuntime");
    assert.deepEqual(calls[0].data, {
      window,
    });

    const defaultWorkflowDir = getEffectiveWorkflowDir();
    assert.equal(workflowDirInput.value, "");
    assert.equal(
      Zotero.Prefs.get(workflowDirPrefKey, true),
      "",
      "empty workflowDir pref should keep input empty",
    );
    assert.equal(
      workflowDirInput.placeholder,
      "<Zotero Data Directory>/content/user/workflows",
      "workflow default should be shown as input hint",
    );
    assert.equal(skillDirInput.value, "");
    assert.equal(Zotero.Prefs.get(skillDirPrefKey, true), "");
    assert.equal(
      skillDirInput.placeholder,
      "<Zotero Data Directory>/content/user/skills",
      "skill default should be shown as input hint",
    );

    workflowDirInput.value = "D:/tmp/workflows-custom";
    workflowDirInput.dispatch("input", { target: workflowDirInput });
    workflowDirInput.dispatch("change", { target: workflowDirInput });
    await flushTasks();
    assert.equal(
      workflowDirInput.value,
      "D:/tmp/workflows-custom",
      "workflowDirInput value should keep custom path after input/change",
    );
    assert.equal(
      Zotero.Prefs.get(workflowDirPrefKey, true),
      "D:/tmp/workflows-custom",
      "workflowDir pref should persist custom path after input/change",
    );
    assert.equal(
      skillDirInput.placeholder,
      getDefaultSkillDirForWorkflowDir("D:/tmp/workflows-custom"),
      "skill hint should follow the explicit workflow directory",
    );

    skillDirInput.value = "D:/tmp/skills-custom";
    skillDirInput.dispatch("input", { target: skillDirInput });
    skillDirInput.dispatch("change", { target: skillDirInput });
    await flushTasks();
    assert.equal(skillDirInput.value, "D:/tmp/skills-custom");
    assert.equal(
      Zotero.Prefs.get(skillDirPrefKey, true),
      "D:/tmp/skills-custom",
    );

    const runtime = globalThis as { ztoolkit?: unknown };
    const previousZtoolkit = runtime.ztoolkit;
    const pickerInitialDirectoryByTitle = new Map<string, string>();
    try {
      runtime.ztoolkit = {
        FilePicker: class {
          private readonly title: string;
          constructor(
            title: string,
            _mode: string,
            _filters: [string, string][],
            _suggestion: string,
            _window: Window,
            _filterMask?: string,
            directory?: string,
          ) {
            this.title = title;
            pickerInitialDirectoryByTitle.set(title, String(directory || ""));
          }
          async open() {
            return this.title === "pref-skill-dir"
              ? "D:/tmp/skills-picked"
              : "D:/tmp/workflows-picked";
          }
        },
      };
      workflowBrowseButton.dispatch("command");
      await flushTasks();
      const workflowPickerInitialDirectory =
        pickerInitialDirectoryByTitle.get("pref-workflow-dir") || "";
      if (workflowPickerInitialDirectory) {
        assert.equal(
          workflowPickerInitialDirectory,
          "D:/tmp/workflows-custom",
          "browse picker should start from current workflow dir",
        );
        assert.equal(workflowDirInput.value, "D:/tmp/workflows-picked");
        assert.equal(
          Zotero.Prefs.get(workflowDirPrefKey, true),
          "D:/tmp/workflows-picked",
        );
      } else {
        assert.equal(
          workflowDirInput.value,
          "D:/tmp/workflows-custom",
          "workflow dir should stay unchanged when picker is unavailable",
        );
        assert.equal(
          Zotero.Prefs.get(workflowDirPrefKey, true),
          "D:/tmp/workflows-custom",
          "workflowDir pref should stay unchanged when picker is unavailable",
        );
      }
      skillBrowseButton.dispatch("command");
      await flushTasks();
      const skillPickerInitialDirectory =
        pickerInitialDirectoryByTitle.get("pref-skill-dir") || "";
      if (skillPickerInitialDirectory) {
        assert.equal(
          skillPickerInitialDirectory,
          "D:/tmp/skills-custom",
          "skill browse picker should start from current skill dir",
        );
        assert.equal(skillDirInput.value, "D:/tmp/skills-picked");
        assert.equal(
          Zotero.Prefs.get(skillDirPrefKey, true),
          "D:/tmp/skills-picked",
        );
      }
    } finally {
      runtime.ztoolkit = previousZtoolkit;
    }

    const directScanWorkflowDir = "D:/tmp/workflows-scan-direct";
    workflowDirInput.value = directScanWorkflowDir;
    scanButton.dispatch("command");
    assert.equal(
      Zotero.Prefs.get(workflowDirPrefKey, true),
      directScanWorkflowDir,
    );
    assert.lengthOf(calls, 2);
    assert.equal(calls[1].type, "scanWorkflows");
    assert.deepEqual(calls[1].data, {
      window,
      workflowsDir: directScanWorkflowDir,
    });

    workflowDirInput.value = "  ";
    scanButton.dispatch("command");
    assert.lengthOf(calls, 3);
    assert.equal(calls[2].type, "scanWorkflows");
    assert.equal(
      (calls[2].data as { workflowsDir?: string }).workflowsDir,
      undefined,
    );
    assert.equal(workflowDirInput.value, "");
    assert.equal(Zotero.Prefs.get(workflowDirPrefKey, true), "");

    workflowSettingsButton.dispatch("command");
    assert.lengthOf(calls, 4);
    assert.equal(calls[3].type, "openWorkflowSettings");
    assert.deepEqual(calls[3].data, {
      window,
      source: "preferences",
    });

    backendManageButton.dispatch("command");
    assert.lengthOf(calls, 5);
    assert.equal(calls[4].type, "openBackendManager");
    assert.deepEqual(calls[4].data, {
      window,
    });

    workflowOpenLogsButton.dispatch("command");
    assert.lengthOf(calls, 6);
    assert.equal(calls[5].type, "openLogViewer");
    assert.deepEqual(calls[5].data, {
      window,
    });

    // The built-in Agent settings window has its own entry; it never routes
    // through Backend Manager.
    zoteroAgentSettingsButton.dispatch("command");
    assert.lengthOf(calls, 7);
    assert.equal(calls[6].type, "openZoteroAgentSettings");
    assert.deepEqual(calls[6].data, {
      window,
    });
  });

  it("persists the assistant execution display mode and deduplicates follow-up events", async function () {
    const prefKey = `${config.prefsPrefix}.assistantExecutionDisplayMode`;
    const transcriptRenderingPrefKey = `${config.prefsPrefix}.assistantTranscriptPaginationVirtualizationEnabled`;
    const calls: Array<{ type: string; data: any }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "setAssistantExecutionDisplayMode") {
        return { ok: true, mode: data.mode };
      }
      return { ok: true };
    };

    Zotero.Prefs.set(prefKey, "live", true);
    Zotero.Prefs.set(transcriptRenderingPrefKey, true, true);
    const {
      window,
      dispatchWindowEvent,
      assistantExecutionDisplayModeControl,
      assistantExecutionDisplayModeButtons,
      assistantTranscriptPaginationVirtualizationEnabledCheckbox,
    } = createPrefsWindow({
      includeAssistantStreamingRenderControl: true,
      includeAssistantTranscriptRenderingControl: true,
    });
    assert.isNotNull(assistantExecutionDisplayModeControl);
    assert.isNotNull(
      assistantTranscriptPaginationVirtualizationEnabledCheckbox,
    );
    const boundaryButton = assistantExecutionDisplayModeButtons[1]!;
    const transcriptRenderingCheckbox =
      assistantTranscriptPaginationVirtualizationEnabledCheckbox!;

    await registerPrefsScripts(window);
    assert.equal(
      assistantExecutionDisplayModeButtons[0]?.getAttribute("aria-checked"),
      "true",
    );
    assert.isTrue(transcriptRenderingCheckbox.checked);

    boundaryButton.dispatch("click");
    await flushTasks();

    assert.equal(Zotero.Prefs.get(prefKey, true), "boundary");
    assert.deepInclude(
      calls.map((call) => ({
        type: call.type,
        mode: call.data?.mode,
      })),
      { type: "setAssistantExecutionDisplayMode", mode: "boundary" },
    );

    const submittedCount = calls.filter(
      (call) => call.type === "setAssistantExecutionDisplayMode",
    ).length;
    boundaryButton.dispatch("input");
    boundaryButton.dispatch("change");
    await flushTasks();

    assert.lengthOf(
      calls.filter((call) => call.type === "setAssistantExecutionDisplayMode"),
      submittedCount,
      "same-value follow-up events should not submit again",
    );

    transcriptRenderingCheckbox.checked = false;
    transcriptRenderingCheckbox.dispatch("change", {
      target: transcriptRenderingCheckbox,
    });
    await flushTasks();

    assert.isFalse(Zotero.Prefs.get(transcriptRenderingPrefKey, true));
    assert.notInclude(
      calls.map((call) => call.type),
      "setAssistantTranscriptPaginationVirtualizationEnabled",
      "transcript rendering preference should persist locally without a live workspace event",
    );

    dispatchWindowEvent("unload");
  });

  it("enables official Workflow package install only when missing or an update is available", async function () {
    const calls: string[] = [];
    let installed: any = null;
    let checkResult: any = null;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      calls.push(type);
      if (type === "stateContentPackage") {
        return { channel: "stable", installed };
      }
      if (type === "checkContentPackageUpdate") {
        return checkResult;
      }
      return { ok: true, details: {} };
    };

    const { window, contentPackageInstallButton, contentPackageCheckButton } =
      createPrefsWindow({ includeContentPackageControls: true });
    await registerPrefsScripts(window);
    await flushTasks();
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      null,
      "install should be enabled when no official package is detected",
    );

    installed = {
      feed_revision: "rev-1",
      package: { id: "official-content", version: "1.0.0" },
    };
    checkResult = {
      ok: true,
      status: { channel: "stable", installed },
      feed: { revision: "rev-1" },
      package: { version: "1.0.0" },
      compatible: true,
      updateAvailable: false,
      action: "none",
    };
    contentPackageCheckButton?.dispatch("command");
    await flushTasks();
    await flushTasks();
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      "true",
      "install should be disabled when installed package is current",
    );

    checkResult = {
      ...checkResult,
      feed: { revision: "rev-2" },
      package: { version: "1.1.0" },
      compatible: true,
      updateAvailable: true,
      action: "update",
    };
    contentPackageCheckButton?.dispatch("command");
    await flushTasks();
    await flushTasks();
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      null,
      "install should be enabled when a compatible update is available",
    );

    checkResult = {
      ...checkResult,
      compatible: false,
      updateAvailable: true,
      action: "update",
      incompatibility: { message: "requires newer plugin" },
    };
    contentPackageCheckButton?.dispatch("command");
    await flushTasks();
    await flushTasks();
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      "true",
      "install should be disabled for incompatible updates",
    );

    assert.includeMembers(calls, [
      "stateContentPackage",
      "checkContentPackageUpdate",
    ]);
  });

  it("renders shared official Workflow package install progress in preferences", async function () {
    const calls: string[] = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      calls.push(type);
      if (type === "stateContentPackage") {
        return {
          channel: "stable",
          installed: null,
          debugMode: false,
        };
      }
      return undefined;
    };

    const {
      window,
      contentPackageCheckButton,
      contentPackageInstallButton,
      contentPackageProgressRow,
      contentPackageProgressmeter,
      contentPackageProgressText,
    } = createPrefsWindow({ includeContentPackageControls: true });

    await registerPrefsScripts(window);
    await flushTasks();

    assert.isFalse(
      contentPackageProgressRow?.classList.contains("is-visible") || false,
    );

    setContentPackageInstallProgress("download-package");
    await flushTasks();

    assert.isTrue(
      contentPackageProgressRow?.classList.contains("is-visible") || false,
    );
    assert.equal(contentPackageProgressmeter?.style.width, "22%");
    assert.match(contentPackageProgressText?.textContent || "", /2\/9/);
    assert.equal(contentPackageCheckButton?.getAttribute("disabled"), "true");
    assert.equal(contentPackageInstallButton?.getAttribute("disabled"), "true");

    clearContentPackageInstallProgress();
    await flushTasks();
    await flushTasks();

    assert.isFalse(
      contentPackageProgressRow?.classList.contains("is-visible") || false,
    );
    assert.equal(contentPackageProgressmeter?.style.width, "0%");
    assert.isAtLeast(
      calls.filter((entry) => entry === "stateContentPackage").length,
      2,
    );
  });

  it("renders official Workflow package download byte progress in preferences", async function () {
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateContentPackage") {
        return { channel: "stable", installed: null, debugMode: false };
      }
      return undefined;
    };

    const { window, contentPackageProgressText } = createPrefsWindow({
      includeContentPackageControls: true,
    });
    await registerPrefsScripts(window);
    await flushTasks();

    setContentPackageInstallProgress("download-package", {
      download: {
        receivedBytes: 2 * 1024 * 1024,
        totalBytes: 4 * 1024 * 1024,
        attempt: 2,
        attempts: 2,
      },
    });
    await flushTasks();

    assert.match(
      contentPackageProgressText?.textContent || "",
      /2\.0\s*\/\s*4\.0\s*MB/i,
      "progress row should show the received/total byte pair in MB",
    );
    assert.match(
      contentPackageProgressText?.textContent || "",
      /2\s*\/\s*2/,
      "progress row should show the active attempt index/count",
    );

    clearContentPackageInstallProgress();
    await flushTasks();
  });

  it("keeps official Workflow package install failure feedback through late status refresh", async function () {
    const deferred: Array<() => void> = [];
    const installDeferred: Array<() => void> = [];
    let installCalls = 0;
    let deferStatusRefresh = false;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateContentPackage") {
        const status = {
          channel: "stable",
          installed: {
            feed_revision: "rev-1",
            package: { id: "official-content", version: "1.0.0" },
          },
          debugMode: false,
        };
        if (!deferStatusRefresh) {
          return status;
        }
        await new Promise<void>((resolve) => deferred.push(resolve));
        return status;
      }
      if (type === "installContentPackage") {
        installCalls += 1;
        await new Promise<void>((resolve) => installDeferred.push(resolve));
        return {
          ok: false,
          code: "all_sources_failed",
          message: "download failed",
          status: {
            channel: "stable",
            installed: {
              feed_revision: "rev-1",
              package: { id: "official-content", version: "1.0.0" },
            },
          },
        };
      }
      return { ok: true, details: {} };
    };

    const {
      window,
      contentPackageChannelSelect,
      contentPackageInstallButton,
      contentPackageCheckButton,
      contentPackageStatus,
    } = createPrefsWindow({ includeContentPackageControls: true });
    await registerPrefsScripts(window);
    await flushTasks();

    // A refresh that is already in flight when the action starts.
    deferStatusRefresh = true;
    contentPackageChannelSelect?.dispatch("command");
    await flushTasks();
    contentPackageInstallButton?.dispatch("command");
    contentPackageInstallButton?.dispatch("command");
    await flushTasks();
    assert.equal(contentPackageChannelSelect?.getAttribute("disabled"), "true");

    // A refresh started by progress teardown while the action is still pending.
    setContentPackageInstallProgress("download-package");
    clearContentPackageInstallProgress();
    await flushTasks();

    installDeferred.splice(0).forEach((resolve) => resolve());
    await flushTasks();
    assert.equal(
      installCalls,
      1,
      "a command dispatched while the install action is pending must be ignored",
    );
    deferred.splice(0).forEach((resolve) => resolve());
    await flushTasks();
    await flushTasks();

    assert.match(
      contentPackageStatus?.textContent || "",
      /install failed/i,
      "late status refresh must not overwrite install failure feedback",
    );
    assert.equal(
      contentPackageCheckButton?.getAttribute("disabled"),
      null,
      "check control should recover after install failure",
    );
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      null,
      "a failed update over an installed package must stay retryable",
    );
    assert.equal(contentPackageChannelSelect?.getAttribute("disabled"), null);
  });

  it("keeps the newest official Workflow package status when refreshes resolve out of order", async function () {
    const deferred: Array<{ resolve: () => void; channel: string }> = [];
    let deferStatusRefresh = false;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateContentPackage") {
        const channel = deferred.length ? "beta" : "stable";
        if (!deferStatusRefresh) {
          return { channel, installed: null, debugMode: true };
        }
        await new Promise<void>((resolve) =>
          deferred.push({ resolve, channel }),
        );
        return { channel, installed: null, debugMode: true };
      }
      return { ok: true, details: {} };
    };

    const { window, contentPackageChannelSelect } = createPrefsWindow({
      includeContentPackageControls: true,
    });
    await registerPrefsScripts(window);
    await flushTasks();

    deferStatusRefresh = true;
    contentPackageChannelSelect!.value = "beta";
    contentPackageChannelSelect?.dispatch("command");
    await flushTasks();
    contentPackageChannelSelect!.value = "stable";
    contentPackageChannelSelect?.dispatch("command");
    await flushTasks();

    assert.lengthOf(deferred, 2);
    // Resolve the newer refresh first, then let the older one land late.
    deferred[1].resolve();
    await flushTasks();
    deferred[0].resolve();
    await flushTasks();
    await flushTasks();

    assert.equal(
      contentPackageChannelSelect?.value,
      "beta",
      "a stale refresh must not overwrite the newest status projection",
    );
  });

  it("restores official Workflow package controls when the install action rejects", async function () {
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateContentPackage") {
        return { channel: "stable", installed: null, debugMode: false };
      }
      if (type === "installContentPackage") {
        throw new Error("install crashed");
      }
      return { ok: true, details: {} };
    };

    const {
      window,
      contentPackageInstallButton,
      contentPackageCheckButton,
      contentPackageStatus,
    } = createPrefsWindow({ includeContentPackageControls: true });
    await registerPrefsScripts(window);
    await flushTasks();

    contentPackageInstallButton?.dispatch("command");
    await flushTasks();
    await flushTasks();

    assert.match(
      contentPackageStatus?.textContent || "",
      /install failed/i,
      "an unexpected rejection should surface failure feedback",
    );
    assert.equal(
      contentPackageCheckButton?.getAttribute("disabled"),
      null,
      "check control should recover after an unexpected rejection",
    );
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      null,
      "retry control should recover after an unexpected rejection",
    );
  });

  it("switches official Workflow package channels and exposes rollback actions", async function () {
    setDebugModeOverrideForTests(false);
    setPref("contentFeedChannel", "stable");
    const calls: string[] = [];
    const installed = {
      feed_revision: "rev-2",
      package: { id: "official-content", version: "2.0.0" },
    };
    let statusChannel = "stable";
    const checkResult: any = {
      ok: true,
      status: { channel: "stable", installed },
      feed: { revision: "rev-1" },
      package: { version: "1.0.0" },
      compatible: true,
      updateAvailable: true,
      action: "rollback",
    };
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      calls.push(type);
      if (type === "stateContentPackage") {
        return { channel: statusChannel, installed, debugMode: false };
      }
      if (type === "checkContentPackageUpdate") {
        return checkResult;
      }
      return { ok: true, details: {} };
    };

    const {
      window,
      contentPackageChannelSelect,
      contentPackageChannelPopup,
      contentPackageInstallButton,
      contentPackageCheckButton,
      contentPackageStatus,
    } = createPrefsWindow({ includeContentPackageControls: true });
    await registerPrefsScripts(window);
    await flushTasks();

    assert.deepEqual(
      (contentPackageChannelPopup?.children || []).map((entry) => entry.value),
      ["stable", "beta"],
      "dev channel should stay hidden outside debug mode",
    );
    assert.equal(contentPackageChannelSelect?.value, "stable");

    statusChannel = "beta";
    contentPackageChannelSelect!.value = "beta";
    contentPackageChannelSelect?.dispatch("command");
    await flushTasks();
    assert.equal(getPref("contentFeedChannel"), "beta");
    assert.equal(contentPackageChannelSelect?.value, "beta");
    assert.equal(
      contentPackageInstallButton?.getAttribute("disabled"),
      "true",
      "switching channel should not preserve a prior check action",
    );

    contentPackageCheckButton?.dispatch("command");
    await flushTasks();
    await flushTasks();
    assert.equal(contentPackageInstallButton?.getAttribute("disabled"), null);
    assert.match(
      contentPackageInstallButton?.getAttribute("label") || "",
      /Roll\s?back/i,
    );
    assert.include(contentPackageStatus?.textContent || "", "Rollback");
    assert.includeMembers(calls, [
      "stateContentPackage",
      "checkContentPackageUpdate",
    ]);
  });

  it("shows dev official Workflow package channel only in debug mode", async function () {
    setDebugModeOverrideForTests(true);
    setPref("contentFeedChannel", "dev");
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateContentPackage") {
        return { channel: "dev", installed: null, debugMode: true };
      }
      return { ok: true, details: {} };
    };

    const { window, contentPackageChannelSelect, contentPackageChannelPopup } =
      createPrefsWindow({
        includeContentPackageControls: true,
      });
    await registerPrefsScripts(window);
    await flushTasks();

    assert.deepEqual(
      (contentPackageChannelPopup?.children || []).map((entry) => entry.value),
      ["stable", "beta", "dev"],
    );
    assert.equal(contentPackageChannelSelect?.value, "dev");
  });

  it("confirms before disabling Host Bridge write approvals", async function () {
    setPref("hostBridgeDisableWriteApproval", false);
    const rejected = createPrefsWindow({
      confirmResults: [false],
    });
    await registerPrefsScripts(rejected.window);

    rejected.hostBridgeDisableWriteApprovalCheckbox.checked = true;
    rejected.hostBridgeDisableWriteApprovalCheckbox.dispatch("change");

    assert.lengthOf(rejected.confirmMessages, 1);
    assert.include(
      rejected.confirmMessages[0],
      "pref-host-bridge-disable-write-approval-confirm",
    );
    assert.isFalse(rejected.hostBridgeDisableWriteApprovalCheckbox.checked);
    assert.isFalse(getPref("hostBridgeDisableWriteApproval") === true);

    const accepted = createPrefsWindow({
      confirmResults: [true],
    });
    await registerPrefsScripts(accepted.window);

    accepted.hostBridgeDisableWriteApprovalCheckbox.checked = true;
    accepted.hostBridgeDisableWriteApprovalCheckbox.dispatch("change");

    assert.lengthOf(accepted.confirmMessages, 1);
    assert.isTrue(getPref("hostBridgeDisableWriteApproval") === true);

    accepted.hostBridgeDisableWriteApprovalCheckbox.checked = false;
    accepted.hostBridgeDisableWriteApprovalCheckbox.dispatch("change");

    assert.lengthOf(accepted.confirmMessages, 1);
    assert.isFalse(getPref("hostBridgeDisableWriteApproval") === true);
  });

  it("renders Host Bridge and MCP preference status from runtime snapshots", async function () {
    setPref("hostBridgeLanEnabled", true);
    setPref("hostBridgePinPortEnabled", true);
    setPref("hostBridgePinnedPort", 26570);
    setPref("mcpServer.enabled", true);
    const prefs = createPrefsWindow({ includeHostAccessControls: true });
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateHostBridge") {
        return {
          ok: true,
          details: {
            status: "running",
            bindMode: "lan",
            lanEnabled: true,
            pinPortEnabled: true,
            pinnedPort: 26570,
            portMode: "pinned",
            endpoint: "http://127.0.0.1:26570/bridge/v2",
            remoteEndpoint: "http://192.168.1.10:26570/bridge/v2",
            tokenMasked: "abc...def",
          },
        };
      }
      if (type === "stateMcpServer") {
        return {
          ok: true,
          details: {
            enabled: true,
            server: {
              status: "running",
              endpoint: "http://192.168.1.10:26570/mcp",
              tokenMasked: "abc...def",
            },
          },
        };
      }
      if (type === "showHostBridgeEndpoint") {
        return {
          ok: true,
          message: "Host Bridge endpoint is available.",
          details: {
            status: "running",
            bindMode: "lan",
            lanEnabled: true,
            pinPortEnabled: true,
            pinnedPort: 26570,
            portMode: "pinned",
            endpoint: "http://127.0.0.1:26570/bridge/v2",
            remoteEndpoint: "http://192.168.1.10:26570/bridge/v2",
          },
        };
      }
      return { ok: true, details: {} };
    };

    await registerPrefsScripts(prefs.window);
    await flushTasks();

    assert.match(prefs.hostBridgeLed?.className || "", /is-green/);
    assert.include(
      prefs.hostBridgeStatusText?.textContent || "",
      "Status=Running",
    );
    assert.include(prefs.hostBridgeStatusText?.textContent || "", "Bind=lan");
    assert.include(
      prefs.hostBridgeStatusText?.textContent || "",
      "Port=pinned 26570",
    );
    assert.isNull(prefs.hostBridgeStatusText?.getAttribute("data-l10n-id"));
    assert.notInclude(prefs.hostBridgeStatusText?.textContent || "", "token");
    assert.notInclude(
      prefs.hostBridgeStatusText?.textContent || "",
      "abc...def",
    );
    assert.include(
      prefs.hostBridgeEndpointText?.textContent || "",
      "http://127.0.0.1:26570/bridge/v2",
    );
    assert.match(prefs.mcpServerLed?.className || "", /is-green/);
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Enabled=Enabled",
    );
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Status=Running",
    );
    assert.isNull(prefs.mcpServerStatusText?.getAttribute("data-l10n-id"));
    assert.notInclude(prefs.mcpServerStatusText?.textContent || "", "token");
    assert.notInclude(
      prefs.mcpServerStatusText?.textContent || "",
      "abc...def",
    );
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "http://192.168.1.10:26570/mcp",
    );
    assert.isTrue(prefs.hostBridgeLanCheckbox?.checked);
    assert.isTrue(prefs.hostBridgePinPortCheckbox?.checked);
    assert.isTrue(prefs.hostBridgePinPortCheckbox?.disabled);
    assert.isTrue(prefs.mcpServerEnabledCheckbox?.checked);
    assert.isFalse(
      prefs.hostBridgeSecurityPanel?.classList.contains("is-visible") || false,
    );
    assert.equal(
      prefs.hostBridgeSecurityToggle?.getAttribute("aria-expanded"),
      "false",
    );
    prefs.hostBridgeSecurityToggle?.dispatch("command");
    assert.isTrue(
      prefs.hostBridgeSecurityPanel?.classList.contains("is-visible") || false,
    );
    assert.equal(
      prefs.hostBridgeSecurityToggle?.getAttribute("aria-expanded"),
      "true",
    );
    prefs.hostBridgeShowEndpointButton?.dispatch("command");
    await flushTasks();
    assert.isTrue(
      prefs.hostBridgeOperationNotice?.classList.contains("is-visible") ||
        false,
    );
    assert.include(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "Host Bridge endpoint is available.",
    );
    assert.notInclude(
      prefs.hostBridgeStatusText?.textContent || "",
      "Host Bridge endpoint is available.",
    );
  });

  it("renders Host Bridge and MCP preference status failures as errors", async function () {
    setPref("hostBridgeLanEnabled", true);
    setPref("mcpServer.enabled", true);
    const prefs = createPrefsWindow({ includeHostAccessControls: true });
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateHostBridge" || type === "stateMcpServer") {
        throw new Error(`${type} failed`);
      }
      return { ok: true, details: {} };
    };

    await registerPrefsScripts(prefs.window);
    await flushTasks();

    assert.match(prefs.hostBridgeLed?.className || "", /is-red/);
    assert.include(
      prefs.hostBridgeStatusText?.textContent || "",
      "Status=Error",
    );
    assert.include(
      prefs.hostBridgeStatusText?.textContent || "",
      "stateHostBridge failed",
    );
    assert.match(prefs.mcpServerLed?.className || "", /is-red/);
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Enabled=Enabled",
    );
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Status=Error",
    );
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "stateMcpServer failed",
    );
  });

  it("renders Host Bridge operations in a separate notice area", async function () {
    const prefs = createPrefsWindow({ includeHostAccessControls: true });
    let installResponse: Record<string, unknown> = {
      ok: false,
      message:
        "Failed to install zotero-bridge CLI binary at C:\\Users\\me\\secret\\zotero-bridge.exe with Bearer abc.def",
      details: {},
    };
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateHostBridge") {
        return {
          ok: true,
          details: {
            status: "running",
            bindMode: "loopback",
            portMode: "random",
            port: 26571,
            endpoint: "http://127.0.0.1:26571/bridge/v2",
          },
        };
      }
      if (type === "stateMcpServer") {
        return {
          ok: true,
          details: {
            enabled: true,
            server: {
              status: "running",
              endpoint: "http://127.0.0.1:26571/mcp",
            },
          },
        };
      }
      if (type === "installHostBridgeCli") {
        return installResponse;
      }
      if (type === "rotateHostBridgeMasterToken") {
        return {
          ok: true,
          message: "Host Bridge master token rotated.",
          details: {
            server: {
              status: "running",
              bindMode: "loopback",
              portMode: "random",
              port: 26571,
              endpoint: "http://127.0.0.1:26571/bridge/v2",
            },
          },
        };
      }
      return { ok: true, details: {} };
    };

    await registerPrefsScripts(prefs.window);
    await flushTasks();

    prefs.hostBridgeInstallCliButton?.dispatch("command");
    await flushTasks();
    assert.isTrue(
      prefs.hostBridgeOperationNotice?.classList.contains("is-visible") ||
        false,
    );
    assert.isTrue(
      prefs.hostBridgeOperationNotice?.classList.contains("is-error") || false,
    );
    assert.include(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "Failed to install zotero-bridge CLI binary",
    );
    assert.notInclude(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "C:\\Users\\me",
    );
    assert.notInclude(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "abc.def",
    );
    assert.notInclude(
      prefs.hostBridgeStatusText?.textContent || "",
      "Failed to install",
    );

    installResponse = {
      ok: true,
      message: "zotero-bridge CLI installed.",
      manualPathSetupRequired: true,
    };
    prefs.hostBridgeInstallCliButton?.dispatch("command");
    await flushTasks();
    assert.isFalse(
      prefs.hostBridgeOperationNotice?.classList.contains("is-error") || false,
    );
    assert.include(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      'export PATH="$HOME/.local/bin:$PATH"',
    );
    assert.include(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "fish_add_path $HOME/.local/bin",
    );

    prefs.hostBridgeRotateMasterTokenButton?.dispatch("command");
    await flushTasks();
    assert.isFalse(
      prefs.hostBridgeOperationNotice?.classList.contains("is-error") || false,
    );
    assert.include(
      prefs.hostBridgeOperationNoticeText?.textContent || "",
      "Host Bridge master token rotated.",
    );
    assert.notInclude(
      prefs.hostBridgeStatusText?.textContent || "",
      "master token rotated",
    );
  });

  it("renders disabled MCP preference status without exposing tokens", async function () {
    setPref("mcpServer.enabled", false);
    const prefs = createPrefsWindow({ includeHostAccessControls: true });
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateHostBridge") {
        return { ok: true, details: { status: "idle" } };
      }
      if (type === "stateMcpServer") {
        return {
          ok: true,
          details: {
            enabled: false,
            server: {
              status: "running",
              endpoint: "http://127.0.0.1:26455/mcp",
              tokenMasked: "abc...def",
            },
          },
        };
      }
      return { ok: true, details: {} };
    };

    await registerPrefsScripts(prefs.window);
    await flushTasks();

    assert.match(prefs.mcpServerLed?.className || "", /is-gray/);
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Enabled=Disabled",
    );
    assert.include(
      prefs.mcpServerStatusText?.textContent || "",
      "Status=Disabled",
    );
    assert.notInclude(prefs.mcpServerStatusText?.textContent || "", "token");
    assert.notInclude(
      prefs.mcpServerStatusText?.textContent || "",
      "abc...def",
    );
    assert.isFalse(prefs.mcpServerEnabledCheckbox?.checked);
  });

  it("renders persistence governance data and dispatches issue cleanup", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "scanPersistenceGovernance") {
        return {
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-04-28T00:00:00.000Z",
            totalBytes: 2048,
            categories: [
              {
                category: "logs",
                label: "Runtime logs",
                path: "C:\\RuntimeRoot\\logs",
                bytes: 2048,
                exists: true,
                cleanable: true,
              },
              {
                category: "skillrunner-ledger",
                label: "SkillRunner local ledger",
                path: "C:\\RuntimeRoot\\state\\zotero-agents.db",
                bytes: 0,
                exists: true,
                cleanable: true,
                recordCount: 2,
              },
            ],
            stateDatabase: {
              path: "C:\\RuntimeRoot\\state\\zotero-agents.db",
              bytes: 4096,
              exists: true,
            },
          },
          integrity: {
            root: "C:\\RuntimeRoot",
            issueCount: 1,
            issues: [
              {
                id: "expired_runtime_asset:1",
                type: "expired_runtime_asset",
                severity: "info",
                relativePath: "runtime/tmp/old.json",
                eligibleForCleanup: true,
                reason: "tmp asset exceeded configured TTL",
              },
            ],
          },
        };
      }
      if (type === "cleanupPersistenceGovernanceIssues") {
        return {
          cleanup: {
            ok: true,
            dryRun: data.dryRun !== false,
            removedPaths:
              data.dryRun === false
                ? ["C:\\RuntimeRoot\\runtime\\tmp\\old.json"]
                : [],
            skippedIssueIds: [],
            report: {
              root: "C:\\RuntimeRoot",
              issueCount: data.dryRun === false ? 0 : 1,
              issues:
                data.dryRun === false
                  ? []
                  : [
                      {
                        id: "expired_runtime_asset:1",
                        type: "expired_runtime_asset",
                        severity: "info",
                        relativePath: "runtime/tmp/old.json",
                        eligibleForCleanup: true,
                        reason: "tmp asset exceeded configured TTL",
                      },
                    ],
            },
          },
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-04-28T00:01:00.000Z",
            totalBytes: 0,
            categories: [],
          },
          integrity: {
            root: "C:\\RuntimeRoot",
            issueCount: data.dryRun === false ? 0 : 1,
            issues:
              data.dryRun === false
                ? []
                : [
                    {
                      id: "expired_runtime_asset:1",
                      type: "expired_runtime_asset",
                      severity: "info",
                      relativePath: "runtime/tmp/old.json",
                      eligibleForCleanup: true,
                      reason: "tmp asset exceeded configured TTL",
                    },
                  ],
          },
        };
      }
      return {};
    };

    const {
      window,
      runtimeDataRoot,
      runtimeDataSummary,
      runtimeDataCategories,
      runtimeDataIssuesToggleButton,
      runtimeDataIssuesPanel,
      runtimeDataStateDbInfo,
      confirmMessages,
    } = createPrefsWindow({ includeRuntimeDataControls: true });
    await registerPrefsScripts(window);
    await flushTasks();

    assert.equal(runtimeDataRoot?.textContent, "C:\\RuntimeRoot");
    assert.include(String(runtimeDataSummary?.textContent || ""), "2.00 KB");
    assert.include(String(runtimeDataSummary?.textContent || ""), "1");
    assert.lengthOf(runtimeDataCategories?.children || [], 21);
    const categoryText = (runtimeDataCategories?.children || [])
      .map((entry) => entry.textContent)
      .join("\n");
    assert.include(categoryText, "Runtime logs");
    assert.include(categoryText, "SkillRunner local ledger");
    assert.include(categoryText, "Workflow products");
    assert.include(categoryText, "2");
    assert.notInclude(categoryText, "Protected durable data");
    assert.notInclude(categoryText, "State database");
    assert.include(
      String(runtimeDataStateDbInfo?.textContent || ""),
      "pref-runtime-data-state-db",
    );
    assert.include(
      String(runtimeDataStateDbInfo?.textContent || ""),
      "4.00 KB",
    );
    assert.notInclude(categoryText, "expired_runtime_asset");
    assert.isFalse(
      runtimeDataIssuesPanel?.classList.contains("is-visible") || false,
    );
    assert.equal(
      runtimeDataIssuesToggleButton?.getAttribute("aria-expanded"),
      "false",
    );

    runtimeDataIssuesToggleButton?.dispatch("command");
    await flushTasks();

    assert.isTrue(
      runtimeDataIssuesPanel?.classList.contains("is-visible") || false,
    );
    const issueGrid = runtimeDataIssuesPanel?.children[0];
    assert.include(
      (issueGrid?.children || []).map((entry) => entry.textContent).join("\n"),
      "expired_runtime_asset",
    );

    issueGrid?.children[2]?.dispatch("click");
    await flushTasks();

    assert.include(
      calls.map((entry) => entry.type),
      "cleanupPersistenceGovernanceIssues",
    );
    assert.deepEqual(
      calls.find(
        (entry) =>
          entry.type === "cleanupPersistenceGovernanceIssues" &&
          entry.data?.dryRun === true,
      )?.data,
      {
        window,
        issueIds: ["expired_runtime_asset:1"],
        dryRun: true,
      },
    );
    assert.deepEqual(
      calls.find(
        (entry) =>
          entry.type === "cleanupPersistenceGovernanceIssues" &&
          entry.data?.dryRun === false,
      )?.data,
      {
        window,
        issueIds: ["expired_runtime_asset:1"],
        dryRun: false,
      },
    );
    assert.lengthOf(confirmMessages, 1);
    assert.isFalse(
      runtimeDataIssuesPanel?.classList.contains("is-visible") || false,
    );
    assert.equal(
      runtimeDataIssuesToggleButton?.getAttribute("disabled"),
      "true",
    );
  });

  it("keeps persistence categories visible while scanning and enables category cleanup after scan", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    let resolveScan:
      | ((value: {
          usage: Record<string, unknown>;
          integrity: Record<string, unknown>;
        }) => void)
      | null = null;
    let scanCalls = 0;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "scanPersistenceGovernance") {
        scanCalls += 1;
        data.onProgress?.({
          stage: "usage:logs",
          label: "Runtime logs",
          current: 2,
          total: 14,
          percent: 14,
        });
        if (scanCalls > 1) {
          return {
            usage: {
              root: "C:\\RuntimeRoot",
              scannedAt: "2026-04-28T00:02:00.000Z",
              totalBytes: 0,
              categories: [
                {
                  category: "logs",
                  label: "Runtime logs",
                  path: "C:\\RuntimeRoot\\logs",
                  bytes: 0,
                  exists: false,
                  cleanable: true,
                },
              ],
            },
            integrity: { root: "C:\\RuntimeRoot", issueCount: 0, issues: [] },
          };
        }
        return new Promise((resolve) => {
          resolveScan = resolve;
        });
      }
      if (type === "cleanupRuntimePersistenceCategory") {
        return {
          ok: true,
          category: data.category,
          removedPaths: ["C:\\RuntimeRoot\\logs"],
          details: {},
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-04-28T00:01:00.000Z",
            totalBytes: 0,
            categories: [
              {
                category: "logs",
                label: "Runtime logs",
                path: "C:\\RuntimeRoot\\logs",
                bytes: 0,
                exists: false,
                cleanable: true,
              },
            ],
          },
        };
      }
      return {};
    };

    const {
      window,
      runtimeDataSummary,
      runtimeDataCategories,
      runtimeDataProgressRow,
      runtimeDataProgressmeter,
      runtimeDataProgressText,
      runtimeDataRescanButton,
      confirmMessages,
    } = createPrefsWindow({
      includeRuntimeDataControls: true,
      confirmResults: [true],
    });
    await registerPrefsScripts(window);

    assert.lengthOf(runtimeDataCategories?.children || [], 21);
    assert.notInclude(
      String(runtimeDataSummary?.textContent || ""),
      "pref-runtime-data-scanning",
    );
    assert.include(
      String(runtimeDataSummary?.textContent || ""),
      "pref-runtime-data-summary-idle",
    );
    assert.match(String(runtimeDataProgressRow?.className || ""), /is-visible/);
    assert.equal(runtimeDataProgressmeter?.style.width, "14%");
    assert.include(
      String(runtimeDataProgressText?.textContent || ""),
      "pref-runtime-data-scanning",
    );
    assert.include(String(runtimeDataProgressText?.textContent || ""), "2/14");
    assert.notInclude(String(runtimeDataSummary?.textContent || ""), "1/7");
    assert.notInclude(
      (runtimeDataCategories?.children || [])
        .map((entry) => entry.textContent)
        .join("\n"),
      "pref-runtime-data-scanning",
    );
    assert.notInclude(
      (runtimeDataCategories?.children || [])
        .map((entry) => entry.textContent)
        .join("\n"),
      "1/7",
    );
    assert.include(
      (runtimeDataCategories?.children || [])
        .map((entry) => entry.textContent)
        .join("\n"),
      "pref-runtime-data-not-scanned",
    );
    assert.equal(
      runtimeDataCategories?.children[2]?.getAttribute("disabled"),
      "true",
    );
    runtimeDataRescanButton?.dispatch("command");
    await flushTasks();
    assert.equal(scanCalls, 1);

    resolveScan?.({
      usage: {
        root: "C:\\RuntimeRoot",
        scannedAt: "2026-04-28T00:00:00.000Z",
        totalBytes: 2048,
        categories: [
          {
            category: "logs",
            label: "Runtime logs",
            path: "C:\\RuntimeRoot\\logs",
            bytes: 2048,
            exists: true,
            cleanable: true,
          },
        ],
      },
      integrity: { root: "C:\\RuntimeRoot", issueCount: 0, issues: [] },
    });
    await flushTasks();

    assert.notMatch(
      String(runtimeDataProgressRow?.className || ""),
      /is-visible/,
    );
    assert.equal(runtimeDataProgressmeter?.style.width, "0%");

    assert.notEqual(
      runtimeDataCategories?.children[2]?.getAttribute("disabled"),
      "true",
    );
    runtimeDataCategories?.children[2]?.dispatch("click");
    await flushTasks();

    assert.include(
      calls.map((entry) => entry.type),
      "cleanupRuntimePersistenceCategory",
    );
    assert.deepEqual(
      calls.find((entry) => entry.type === "cleanupRuntimePersistenceCategory")
        ?.data,
      {
        window,
        category: "logs",
      },
    );
    assert.lengthOf(confirmMessages, 1);
  });

  it("disables all persistence cleanup buttons while a category cleanup is running", async function () {
    let cleanupResolve:
      | ((value: { usage: Record<string, unknown> }) => void)
      | null = null;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      if (type === "scanPersistenceGovernance") {
        return {
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-04-28T00:00:00.000Z",
            totalBytes: 3072,
            categories: [
              {
                category: "logs",
                label: "Runtime logs",
                path: "C:\\RuntimeRoot\\logs",
                bytes: 1024,
                exists: true,
                cleanable: true,
              },
              {
                category: "skillrunner-ledger",
                label: "SkillRunner local ledger",
                path: "C:\\RuntimeRoot\\state\\zotero-agents.db",
                bytes: 2048,
                exists: true,
                cleanable: true,
              },
            ],
          },
          integrity: {
            root: "C:\\RuntimeRoot",
            issueCount: 1,
            issues: [
              {
                id: "expired_runtime_asset:1",
                type: "expired_runtime_asset",
                severity: "info",
                relativePath: "runtime/tmp/old.json",
                eligibleForCleanup: true,
              },
            ],
          },
        };
      }
      if (type === "cleanupRuntimePersistenceCategory") {
        return new Promise((resolve) => {
          cleanupResolve = resolve;
        });
      }
      return {};
    };

    const {
      window,
      runtimeDataCategories,
      runtimeDataIssuesToggleButton,
      runtimeDataIssuesPanel,
    } = createPrefsWindow({
      includeRuntimeDataControls: true,
      confirmResults: [true],
    });
    await registerPrefsScripts(window);
    await flushTasks();

    runtimeDataIssuesToggleButton?.dispatch("command");
    await flushTasks();

    assert.notEqual(
      runtimeDataCategories?.children[2]?.getAttribute("disabled"),
      "true",
    );
    assert.notEqual(
      runtimeDataCategories?.children[5]?.getAttribute("disabled"),
      "true",
    );
    assert.notEqual(
      runtimeDataIssuesPanel?.children[0]?.children[2]?.getAttribute(
        "disabled",
      ),
      "true",
    );

    runtimeDataCategories?.children[2]?.dispatch("click");
    await flushTasks();

    assert.equal(
      runtimeDataCategories?.children[2]?.getAttribute("disabled"),
      "true",
    );
    assert.equal(
      runtimeDataCategories?.children[5]?.getAttribute("disabled"),
      "true",
    );
    assert.equal(
      runtimeDataIssuesPanel?.children[0]?.children[2]?.getAttribute(
        "disabled",
      ),
      "true",
    );

    cleanupResolve?.({
      usage: {
        root: "C:\\RuntimeRoot",
        scannedAt: "2026-04-28T00:01:00.000Z",
        totalBytes: 0,
        categories: [],
      },
    });
    await flushTasks();
  });

  it("hides legacy runtime data from persistence categories when debug mode is disabled", async function () {
    setDebugModeOverrideForTests(false);
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "scanPersistenceGovernance") {
        return {
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-04-28T00:00:00.000Z",
            totalBytes: 0,
            categories: [
              {
                category: "logs",
                label: "Runtime logs",
                path: "C:\\RuntimeRoot\\logs",
                bytes: 0,
                exists: false,
                cleanable: true,
              },
              {
                category: "legacy",
                label: "Legacy runtime data",
                path: "C:\\LegacyRoot",
                bytes: 1024,
                exists: true,
                cleanable: true,
              },
            ],
          },
          integrity: { root: "C:\\RuntimeRoot", issueCount: 0, issues: [] },
        };
      }
      return {};
    };

    const { window, runtimeDataCategories } = createPrefsWindow({
      includeRuntimeDataControls: true,
    });
    await registerPrefsScripts(window);
    await flushTasks();

    assert.lengthOf(runtimeDataCategories?.children || [], 21);
    assert.notInclude(
      (runtimeDataCategories?.children || [])
        .map((entry) => entry.textContent)
        .join("\n"),
      "Legacy runtime data",
    );
  });

  it("defines the dangerous Synthesis database reset preference controls", async function () {
    const [xhtml, enLocale, zhLocale] = await Promise.all([
      readFile("addon/content/preferences.xhtml", "utf8"),
      readFile("addon/locale/en-US/preferences.ftl", "utf8"),
      readFile("addon/locale/zh-CN/preferences.ftl", "utf8"),
    ]);

    assert.include(xhtml, "synthesis-db-reset");
    assert.include(xhtml, "synthesis-db-reset-status");
    assert.include(xhtml, "pref-synthesis-db-reset-warning");
    assert.include(xhtml, "runtime-data-toggle-issues");
    assert.include(xhtml, "runtime-data-issues-panel");
    assert.include(xhtml, "runtime-data-state-db-info");
    assert.include(xhtml, "content-package-progress-row");
    assert.include(xhtml, "content-package-progressmeter");
    assert.include(xhtml, "runtime-data-progress-row");
    assert.include(xhtml, "runtime-data-progressmeter");
    assert.include(xhtml, "host-bridge-led");
    assert.include(xhtml, "mcp-server-led");
    assert.include(xhtml, "host-bridge-operation-notice");
    assert.include(xhtml, "host-bridge-operation-notice-text");
    assert.include(xhtml, "host-bridge-security-toggle");
    assert.include(xhtml, "host-bridge-security-panel");
    assert.include(xhtml, "host-bridge-disable-write-approval");
    assert.include(xhtml, "zs-host-bridge-write-approval-danger");
    assert.include(xhtml, "skill-dir");
    assert.include(xhtml, "skill-browse");
    assert.include(xhtml, "pref-section-user-interface");
    assert.include(
      xhtml,
      "assistant-transcript-pagination-virtualization-enabled",
    );
    assert.include(xhtml, "markdown-reader-enabled");
    assert.include(xhtml, "assistant-execution-display-mode");
    assert.isBelow(
      xhtml.indexOf("pref-section-backends"),
      xhtml.indexOf("pref-section-user-interface"),
    );
    assert.isBelow(
      xhtml.indexOf("pref-section-user-interface"),
      xhtml.indexOf("pref-section-host-bridge"),
    );
    assert.notInclude(xhtml, "pref-workflow-dir-help");
    assert.include(enLocale, "pref-runtime-data-show-issues");
    assert.include(enLocale, "pref-runtime-data-hide-issues");
    assert.include(enLocale, "pref-runtime-data-category-cleanup-confirm");
    assert.include(enLocale, "pref-runtime-data-cleaning-target");
    assert.include(enLocale, "pref-runtime-data-category-logs");
    assert.include(enLocale, "pref-runtime-data-category-workflow-products");
    assert.include(enLocale, "pref-runtime-data-category-tmp");
    assert.include(enLocale, "pref-runtime-data-state-db-idle");
    assert.include(enLocale, "pref-synthesis-db-reset-confirm-message");
    assert.include(enLocale, "pref-host-bridge-disable-write-approval");
    assert.include(enLocale, "pref-host-bridge-disable-write-approval-confirm");
    assert.include(enLocale, "pref-host-bridge-security-show");
    assert.include(enLocale, "pref-host-bridge-operation-notice");
    assert.include(enLocale, "pref-host-access-status-running");
    assert.include(enLocale, "pref-section-user-interface");
    assert.include(
      enLocale,
      "pref-assistant-transcript-pagination-virtualization-enabled",
    );
    assert.include(enLocale, "pref-section-host-bridge = Agent Interface");
    assert.include(enLocale, "pref-skill-dir");
    assert.include(enLocale, "RESET SYNTHESIS DATABASE");
    assert.include(zhLocale, "pref-runtime-data-show-issues");
    assert.include(zhLocale, "pref-runtime-data-hide-issues");
    assert.include(zhLocale, "pref-runtime-data-category-cleanup-confirm");
    assert.include(zhLocale, "pref-runtime-data-cleaning-target");
    assert.include(zhLocale, "pref-runtime-data-category-logs");
    assert.include(zhLocale, "pref-runtime-data-category-workflow-products");
    assert.include(zhLocale, "pref-runtime-data-category-tmp");
    assert.include(zhLocale, "pref-runtime-data-state-db-idle");
    assert.include(zhLocale, "pref-synthesis-db-reset-confirm-message");
    assert.include(zhLocale, "pref-host-bridge-disable-write-approval");
    assert.include(zhLocale, "pref-host-bridge-disable-write-approval-confirm");
    assert.include(zhLocale, "pref-host-bridge-security-show");
    assert.include(zhLocale, "pref-host-bridge-operation-notice");
    assert.include(zhLocale, "pref-host-access-status-running");
    assert.include(zhLocale, "pref-section-user-interface");
    assert.include(
      zhLocale,
      "pref-assistant-transcript-pagination-virtualization-enabled",
    );
    assert.include(zhLocale, "pref-section-host-bridge = Agent界面");
    assert.include(zhLocale, "pref-skill-dir");
    assert.include(zhLocale, "RESET SYNTHESIS DATABASE");
  });

  it("does not dispatch Synthesis database reset when the danger confirm is cancelled", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "scanPersistenceGovernance") {
        return {
          usage: { root: "C:\\RuntimeRoot", totalBytes: 0, categories: [] },
          integrity: { root: "C:\\RuntimeRoot", issueCount: 0, issues: [] },
        };
      }
      return {};
    };

    const { window, synthesisDbResetButton, synthesisDbResetStatus } =
      createPrefsWindow({
        includeRuntimeDataControls: true,
        confirmResults: [false],
      });
    await registerPrefsScripts(window);
    await flushTasks();

    synthesisDbResetButton?.dispatch("command");
    await flushTasks();

    assert.notInclude(
      calls.map((entry) => entry.type),
      "resetSynthesisDatabase",
    );
    assert.isNotEmpty(String(synthesisDbResetStatus?.textContent || ""));
  });

  it("does not dispatch Synthesis database reset when the typed phrase mismatches", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "scanPersistenceGovernance") {
        return {
          usage: { root: "C:\\RuntimeRoot", totalBytes: 0, categories: [] },
          integrity: { root: "C:\\RuntimeRoot", issueCount: 0, issues: [] },
        };
      }
      return {};
    };

    const { window, synthesisDbResetButton, synthesisDbResetStatus } =
      createPrefsWindow({
        includeRuntimeDataControls: true,
        confirmResults: [true],
        promptResults: ["RESET"],
      });
    await registerPrefsScripts(window);
    await flushTasks();

    synthesisDbResetButton?.dispatch("command");
    await flushTasks();

    assert.notInclude(
      calls.map((entry) => entry.type),
      "resetSynthesisDatabase",
    );
    assert.isNotEmpty(String(synthesisDbResetStatus?.textContent || ""));
  });

  it("dispatches protected Synthesis database reset and refreshes persistence data", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "scanPersistenceGovernance") {
        return {
          usage: {
            root: "C:\\RuntimeRoot",
            scannedAt: "2026-05-28T00:00:00.000Z",
            totalBytes: 0,
            categories: [],
          },
          integrity: {
            root: "C:\\RuntimeRoot",
            issueCount: 0,
            issues: [],
          },
        };
      }
      if (type === "resetSynthesisDatabase") {
        return {
          ok: true,
          status: "reset",
          resetAt: "2026-05-28T00:00:00.000Z",
          deletedRowsByTable: {
            synt_artifact_sidecar: 1,
            synt_review_item: 2,
          },
        };
      }
      return {};
    };

    const { window, synthesisDbResetButton, synthesisDbResetStatus } =
      createPrefsWindow({
        includeRuntimeDataControls: true,
        confirmResults: [true],
        promptResults: ["RESET SYNTHESIS DATABASE"],
      });
    await registerPrefsScripts(window);
    await flushTasks();

    synthesisDbResetButton?.dispatch("command");
    await flushTasks();

    const resetCall = calls.find(
      (entry) => entry.type === "resetSynthesisDatabase",
    );
    assert.deepEqual(resetCall?.data, {
      window,
      confirmationText: "RESET SYNTHESIS DATABASE",
    });
    assert.isAtLeast(
      calls.filter((entry) => entry.type === "scanPersistenceGovernance")
        .length,
      2,
    );
    assert.include(String(synthesisDbResetStatus?.textContent || ""), "3");
  });

  it("binds local backend controls and dispatches oneclick/stop/uninstall/debug actions", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    let stateCalls = 0;
    let releaseDeploy: (() => void) | null = null;
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        stateCalls += 1;
        if (stateCalls <= 1) {
          return {
            ok: true,
            details: {
              runtimeState: "stopped",
              leaseState: "pending",
              autoStartPaused: true,
              hasRuntimeInfo: true,
              inFlightAction: "",
              monitoringState: "inactive",
            },
          };
        }
        return {
          ok: true,
          details: {
            runtimeState: "running",
            leaseState: "acquired",
            autoStartPaused: false,
            hasRuntimeInfo: true,
            inFlightAction: "",
            monitoringState: "heartbeat",
          },
        };
      }
      if (type === "planSkillRunnerLocalRuntimeOneclick") {
        return {
          ok: true,
          details: {
            plannedAction: "start",
          },
        };
      }
      if (type === "previewSkillRunnerLocalRuntimeUninstall") {
        return {
          ok: true,
          details: {
            removableTargets: [
              {
                path: "C:\\SkillRunner\\releases",
                purpose: "release artifacts",
              },
            ],
            preservedTargets: [
              { path: "C:\\SkillRunner\\data", purpose: "runtime data" },
            ],
          },
        };
      }
      if (type === "deploySkillRunnerLocalRuntime") {
        await new Promise<void>((resolve) => {
          releaseDeploy = resolve;
        });
        return {
          ok: true,
          message: "oneclick complete",
        };
      }
      return {
        ok: true,
        message: `ok-${type}`,
      };
    };

    const {
      window,
      localRuntimeDeployButton,
      localRuntimeStopButton,
      localRuntimeUninstallButton,
      localRuntimeOpenDebugConsoleButton,
      localRuntimeOpenManagementButton,
      localRuntimeOpenSkillsFolderButton,
      localRuntimeRefreshModelCacheButton,
      localRuntimeUninstallOptionsConfirmButton,
      localRuntimeLed,
      localRuntimeAutoStartIcon,
      localRuntimeStatusText,
      confirmMessages,
    } = createPrefsWindow({
      confirmResults: [true],
    });
    await registerPrefsScripts(window);

    assert.equal(
      localRuntimeOpenDebugConsoleButton.getAttribute("disabled"),
      null,
    );
    localRuntimeDeployButton.dispatch("command");
    await flushTasks();
    const statusBeforeDebugClick = localRuntimeStatusText.textContent || "";
    localRuntimeOpenDebugConsoleButton.dispatch("command");
    await flushTasks();
    assert.equal(
      localRuntimeStatusText.textContent || "",
      statusBeforeDebugClick,
    );
    releaseDeploy?.();
    await flushTasks();
    await flushTasks();
    emitManagedLocalRuntimeStateChangedForTests();
    await flushTasks();
    localRuntimeStopButton.dispatch("command");
    await flushTasks();
    localRuntimeUninstallButton.dispatch("command");
    await flushTasks();
    localRuntimeUninstallOptionsConfirmButton.dispatch("command");
    await flushTasks();
    localRuntimeOpenManagementButton.dispatch("command");
    await flushTasks();
    localRuntimeOpenSkillsFolderButton.dispatch("command");
    await flushTasks();
    localRuntimeRefreshModelCacheButton.dispatch("command");
    await flushTasks();

    const callTypes = calls.map((entry) => entry.type);
    assert.equal(callTypes[0], "stateSkillRunnerLocalRuntime");
    assert.include(callTypes, "planSkillRunnerLocalRuntimeOneclick");
    assert.include(callTypes, "deploySkillRunnerLocalRuntime");
    assert.include(callTypes, "previewSkillRunnerLocalRuntimeUninstall");
    assert.include(callTypes, "stopSkillRunnerLocalRuntime");
    assert.include(callTypes, "uninstallSkillRunnerLocalRuntime");
    assert.include(callTypes, "openSkillRunnerLocalDeployDebugConsole");
    assert.include(callTypes, "openSkillRunnerManagedBackendPage");
    assert.include(callTypes, "openSkillRunnerManagedSkillsFolder");
    assert.include(callTypes, "refreshSkillRunnerManagedModelCache");
    assert.notInclude(callTypes, "statusSkillRunnerLocalRuntime");
    assert.notInclude(callTypes, "startSkillRunnerLocalRuntime");
    assert.notInclude(callTypes, "doctorSkillRunnerLocalRuntime");
    assert.notInclude(callTypes, "copySkillRunnerLocalDeployCommands");
    assert.notInclude(callTypes, "toggleSkillRunnerLocalRuntimeAutoPull");

    const deployCall = calls.find(
      (entry) => entry.type === "deploySkillRunnerLocalRuntime",
    );
    assert.deepEqual(deployCall?.data, { window, forcedBranch: "start" });
    const stopCall = calls.find(
      (entry) => entry.type === "stopSkillRunnerLocalRuntime",
    );
    assert.deepEqual(stopCall?.data, { window });
    const uninstallCall = calls.find(
      (entry) => entry.type === "uninstallSkillRunnerLocalRuntime",
    );
    assert.deepEqual(uninstallCall?.data, {
      window,
      clearData: false,
      clearAgentHome: false,
    });
    const snapshotCalls = calls.filter(
      (entry) => entry.type === "stateSkillRunnerLocalRuntime",
    );
    assert.isAtLeast(snapshotCalls.length, 5);
    assert.match(
      localRuntimeStatusText.textContent || "",
      /Success:|成功：|pref-skillrunner-local-status-ok-prefix/,
    );
    assert.lengthOf(confirmMessages, 1);
    assert.match(
      localRuntimeLed.className,
      /is-green|is-red|is-gray|is-orange/,
    );
    assert.match(localRuntimeAutoStartIcon.className, /is-green|is-red/);
  });

  it("replaces the local runtime binding without letting an old window unload dispose the new one", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      return {
        ok: true,
        details: {
          runtimeState: "stopped",
          autoStartPaused: true,
          hasRuntimeInfo: true,
          inFlightAction: "",
        },
      };
    };

    const oldPrefs = createPrefsWindow();
    const currentPrefs = createPrefsWindow();
    await registerPrefsScripts(oldPrefs.window);
    await registerPrefsScripts(currentPrefs.window);
    await flushTasks();

    oldPrefs.localRuntimeStopButton.dispatch("command");
    currentPrefs.localRuntimeStopButton.dispatch("command");
    await flushTasks();
    assert.lengthOf(
      calls.filter((entry) => entry.type === "stopSkillRunnerLocalRuntime"),
      1,
      "only the current preference window should retain command listeners",
    );

    const currentStateCallsBeforeUnload = calls.filter(
      (entry) =>
        entry.type === "stateSkillRunnerLocalRuntime" &&
        entry.data.window === currentPrefs.window,
    ).length;
    oldPrefs.dispatchWindowEvent("unload");
    emitManagedLocalRuntimeStateChangedForTests();
    await flushTasks();
    assert.equal(
      calls.filter(
        (entry) =>
          entry.type === "stateSkillRunnerLocalRuntime" &&
          entry.data.window === currentPrefs.window,
      ).length,
      currentStateCallsBeforeUnload + 1,
      "a late unload from the old window must not dispose the current subscription",
    );
  });

  it("does not continue a pending local runtime plan after its preference binding is replaced", async function () {
    let resolvePlan!: (value: unknown) => void;
    const plan = new Promise<unknown>((resolve) => {
      resolvePlan = resolve;
    });
    const calls: Array<{ type: string; data: any }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "planSkillRunnerLocalRuntimeOneclick") {
        return plan;
      }
      return {
        ok: true,
        details: {
          runtimeState: "stopped",
          autoStartPaused: true,
          hasRuntimeInfo: true,
          inFlightAction: "",
        },
      };
    };

    const oldPrefs = createPrefsWindow();
    const currentPrefs = createPrefsWindow();
    await registerPrefsScripts(oldPrefs.window);
    oldPrefs.localRuntimeDeployButton.dispatch("command");
    await flushTasks();
    const oldStatusAtCleanup = oldPrefs.localRuntimeStatusText.textContent;

    await registerPrefsScripts(currentPrefs.window);
    resolvePlan({ ok: true, details: { plannedAction: "start" } });
    await flushTasks();
    await flushTasks();

    assert.notInclude(
      calls.map((entry) => entry.type),
      "deploySkillRunnerLocalRuntime",
      "a disposed plan must not dispatch its next Host effect",
    );
    assert.equal(
      oldPrefs.localRuntimeStatusText.textContent,
      oldStatusAtCleanup,
      "a disposed async action must not update its old DOM",
    );
    assert.lengthOf(
      calls.filter(
        (entry) =>
          entry.type === "stateSkillRunnerLocalRuntime" &&
          entry.data.window === oldPrefs.window,
      ),
      1,
      "a disposed async action must not refresh its old window",
    );
  });

  it("hides debug console control and skips debug event when debug mode is disabled", async function () {
    setDebugModeOverrideForTests(false);
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "stopped",
            autoStartPaused: true,
            hasRuntimeInfo: true,
            inFlightAction: "",
            monitoringState: "inactive",
          },
        };
      }
      return {
        ok: true,
        message: `ok-${type}`,
      };
    };

    const { window, localRuntimeOpenDebugConsoleButton } = createPrefsWindow();
    await registerPrefsScripts(window);
    await flushTasks();
    assert.equal(
      localRuntimeOpenDebugConsoleButton.getAttribute("hidden"),
      "true",
    );

    localRuntimeOpenDebugConsoleButton.dispatch("command");
    await flushTasks();
    const callTypes = calls.map((entry) => entry.type);
    assert.notInclude(callTypes, "openSkillRunnerLocalDeployDebugConsole");
  });

  it("shows deploy confirm only for deploy branch and can cancel before execution", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "stopped",
            autoStartPaused: true,
            hasRuntimeInfo: false,
            inFlightAction: "",
            monitoringState: "inactive",
          },
        };
      }
      if (type === "planSkillRunnerLocalRuntimeOneclick") {
        return {
          ok: true,
          details: {
            plannedAction: "deploy",
            installLayout: {
              paths: [
                {
                  path: "C:\\SkillRunner\\releases",
                  purpose: "release artifacts",
                },
              ],
            },
          },
        };
      }
      return {
        ok: true,
        message: `ok-${type}`,
      };
    };

    const {
      window,
      localRuntimeDeployButton,
      localRuntimeStatusText,
      confirmMessages,
    } = createPrefsWindow({
      confirmResults: [false],
    });
    await registerPrefsScripts(window);
    await flushTasks();

    localRuntimeDeployButton.dispatch("command");
    await flushTasks();

    const callTypes = calls.map((entry) => entry.type);
    assert.include(callTypes, "planSkillRunnerLocalRuntimeOneclick");
    assert.notInclude(callTypes, "deploySkillRunnerLocalRuntime");
    assert.match(
      localRuntimeStatusText.textContent || "",
      /取消|cancelled|canceled|pref-skillrunner-local-status-cancelled/,
    );
    assert.isAtLeast(confirmMessages.length, 1);
  });

  it("uses action-specific working status text for start/stop/uninstall", async function () {
    const deployDeferred = (() => {
      let resolve!: () => void;
      const promise = new Promise<void>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    })();
    const stopDeferred = (() => {
      let resolve!: () => void;
      const promise = new Promise<void>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    })();

    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "stopped",
            autoStartPaused: true,
            hasRuntimeInfo: true,
            inFlightAction: "",
            monitoringState: "inactive",
          },
        };
      }
      if (type === "planSkillRunnerLocalRuntimeOneclick") {
        return {
          ok: true,
          details: {
            plannedAction: "start",
          },
        };
      }
      if (type === "deploySkillRunnerLocalRuntime") {
        await deployDeferred.promise;
        return {
          ok: true,
          stage: "oneclick-start-complete",
          message: "ok-start",
        };
      }
      if (type === "stopSkillRunnerLocalRuntime") {
        await stopDeferred.promise;
        return {
          ok: true,
          stage: "stop-complete",
          message: "ok-stop",
        };
      }
      if (type === "previewSkillRunnerLocalRuntimeUninstall") {
        return {
          ok: true,
          details: {
            removableTargets: [
              {
                path: "C:\\SkillRunner\\releases",
                purpose: "release artifacts",
              },
            ],
            preservedTargets: [],
          },
        };
      }
      return {
        ok: true,
        message: `ok-${type}`,
      };
    };

    const {
      window,
      localRuntimeDeployButton,
      localRuntimeStopButton,
      localRuntimeUninstallButton,
      localRuntimeUninstallOptionsCancelButton,
      localRuntimeStatusText,
    } = createPrefsWindow();
    await registerPrefsScripts(window);
    await flushTasks();

    localRuntimeDeployButton.dispatch("command");
    await flushTasks();
    assert.match(
      localRuntimeStatusText.textContent || "",
      /Starting local backend|正在启动本地后端|pref-skillrunner-local-status-working-start/,
    );
    deployDeferred.resolve();
    await flushTasks();
    await flushTasks();

    localRuntimeStopButton.dispatch("command");
    await flushTasks();
    assert.match(
      localRuntimeStatusText.textContent || "",
      /Stopping local backend|正在停止本地后端|pref-skillrunner-local-status-working-stop/,
    );
    stopDeferred.resolve();
    await flushTasks();
    await flushTasks();

    localRuntimeUninstallButton.dispatch("command");
    await flushTasks();
    assert.match(
      localRuntimeStatusText.textContent || "",
      /Uninstalling local backend|正在卸载本地后端|pref-skillrunner-local-status-working-uninstall/,
    );
    localRuntimeUninstallOptionsCancelButton.dispatch("command");
    await flushTasks();
  });

  it("prefers stage-localized runtime status body over raw internal message", async function () {
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type) => {
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "running",
            autoStartPaused: false,
            hasRuntimeInfo: true,
            inFlightAction: "",
            monitoringState: "heartbeat",
          },
        };
      }
      if (type === "stopSkillRunnerLocalRuntime") {
        return {
          ok: false,
          stage: "stop-status-running",
          message: "runtime still running after stop chain",
        };
      }
      return {
        ok: true,
      };
    };

    const { window, localRuntimeStopButton, localRuntimeStatusText } =
      createPrefsWindow();
    await registerPrefsScripts(window);
    await flushTasks();

    localRuntimeStopButton.dispatch("command");
    await flushTasks();
    const rendered = localRuntimeStatusText.textContent || "";
    assert.match(
      rendered,
      /Runtime is still running after stop chain|停止链路后本地后端仍处于 running|pref-skillrunner-local-status-stage-stop-status-running/,
    );
  });

  it("renders inline progressmeter from runtime snapshot actionProgress", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "stopped",
            autoStartPaused: true,
            hasRuntimeInfo: true,
            inFlightAction: "oneclick-deploy-start",
            monitoringState: "inactive",
            actionProgress: {
              action: "deploy",
              current: 2,
              total: 5,
              percent: 40,
              stage: "deploy-release-download-checksum",
              label: "Download and checksum",
            },
          },
        };
      }
      return {
        ok: true,
      };
    };

    const {
      window,
      localRuntimeProgressRow,
      localRuntimeProgressmeter,
      localRuntimeProgressText,
    } = createPrefsWindow();

    // Wire up defaultView for tests since it's used directly in standard browser environments
    (window.document as any).defaultView = window;
    await registerPrefsScripts(window);
    await flushTasks();

    assert.match(localRuntimeProgressRow.className || "", /is-visible/);
    assert.equal(localRuntimeProgressmeter.style.width, "40%");
    assert.match(
      localRuntimeProgressText.textContent || "",
      /Download and checksum|下载与校验|deploy-release-download-checksum|pref-skillrunner-local-progress-deploy-step-2/,
    );
  });

  it("disables oneclick/stop/uninstall when snapshot is starting or in-flight while keeping debug enabled", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: unknown) => Promise<unknown>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "stateSkillRunnerLocalRuntime") {
        return {
          ok: true,
          details: {
            runtimeState: "starting",
            leaseState: "pending",
            autoStartPaused: false,
            hasRuntimeInfo: true,
            inFlightAction: "auto-ensure-starting",
            monitoringState: "heartbeat",
          },
        };
      }
      return {
        ok: true,
        message: `ok-${type}`,
      };
    };

    const {
      window,
      localRuntimeDeployButton,
      localRuntimeStopButton,
      localRuntimeUninstallButton,
      localRuntimeOpenDebugConsoleButton,
      localRuntimeOpenManagementButton,
      localRuntimeOpenSkillsFolderButton,
      localRuntimeRefreshModelCacheButton,
      localRuntimeStatusText,
    } = createPrefsWindow();

    await registerPrefsScripts(window);
    await flushTasks();

    assert.equal(localRuntimeDeployButton.getAttribute("disabled"), "true");
    assert.equal(localRuntimeStopButton.getAttribute("disabled"), "true");
    assert.equal(localRuntimeUninstallButton.getAttribute("disabled"), "true");
    assert.equal(
      localRuntimeOpenManagementButton.getAttribute("disabled"),
      "true",
    );
    assert.equal(
      localRuntimeOpenSkillsFolderButton.getAttribute("disabled"),
      "true",
    );
    assert.equal(
      localRuntimeRefreshModelCacheButton.getAttribute("disabled"),
      "true",
    );
    assert.equal(
      localRuntimeOpenDebugConsoleButton.getAttribute("disabled"),
      null,
    );

    const statusBeforeDebugClick = localRuntimeStatusText.textContent || "";
    localRuntimeOpenDebugConsoleButton.dispatch("command");
    await flushTasks();
    assert.equal(
      localRuntimeStatusText.textContent || "",
      statusBeforeDebugClick,
    );
  });
});

describe("gui: workflow runtime scan", function () {
  const workflowDirPrefKey = `${config.prefsPrefix}.workflowDir`;
  const skillDirPrefKey = `${config.prefsPrefix}.skillDir`;
  let prevAddon: unknown;
  let prevWorkflowDirPref: unknown;
  let prevSkillDirPref: unknown;
  let restorePrefs: (() => void) | undefined;

  beforeEach(function () {
    restorePrefs = installMutablePrefsForTest();
    const runtime = globalThis as { addon?: unknown };
    prevAddon = runtime.addon;
    runtime.addon = {
      data: {
        config,
      },
    };
    prevWorkflowDirPref = Zotero.Prefs.get(workflowDirPrefKey, true);
    prevSkillDirPref = Zotero.Prefs.get(skillDirPrefKey, true);
    Zotero.Prefs.clear(workflowDirPrefKey, true);
    Zotero.Prefs.clear(skillDirPrefKey, true);
  });

  afterEach(function () {
    if (typeof prevWorkflowDirPref === "undefined") {
      Zotero.Prefs.clear(workflowDirPrefKey, true);
    } else {
      Zotero.Prefs.set(workflowDirPrefKey, prevWorkflowDirPref, true);
    }
    if (typeof prevSkillDirPref === "undefined") {
      Zotero.Prefs.clear(skillDirPrefKey, true);
    } else {
      Zotero.Prefs.set(skillDirPrefKey, prevSkillDirPref, true);
    }
    const runtime = globalThis as { addon?: unknown };
    runtime.addon = prevAddon;
    restorePrefs?.();
    restorePrefs = undefined;
  });

  it("rescans workflow registry and exposes loaded entries", async function () {
    const root = await mkTempDir("zotero-skills-gui-scan");
    const workflowRoot = joinPath(root, "gui-scan-workflow");
    const skillRoot = joinPath(root, "skills");
    setPref("skillDir", skillRoot);
    await writeUtf8(
      joinPath(skillRoot, "gui-scan-workflow", "SKILL.md"),
      "---\nname: gui-scan-workflow\n---\n\n# gui-scan-workflow\n",
    );
    await writeUtf8(
      joinPath(skillRoot, "gui-scan-workflow", "assets", "output.schema.json"),
      `${JSON.stringify({ type: "object" }, null, 2)}\n`,
    );
    await writeUtf8(
      joinPath(skillRoot, "gui-scan-workflow", "assets", "runner.json"),
      `${JSON.stringify(
        {
          id: "gui-scan-workflow",
          execution_modes: ["auto"],
          schemas: { output: "assets/output.schema.json" },
        },
        null,
        2,
      )}\n`,
    );
    await writeUtf8(
      joinPath(workflowRoot, "workflow.json"),
      JSON.stringify(
        {
          schemaVersion: 2,
          id: "gui-scan-workflow",
          label: "GUI Scan Workflow",
          provider: "skillrunner",
          trigger: { requiresSelection: true },
          inputs: {
            member: { kind: "parent" },
            grouping: { mode: "each" },
          },
          validateSelection: {
            select: { policy: "input-member", source: "selected" },
            filters: [],
          },
          request: {
            kind: "skillrunner.job.v1",
            create: {
              skill_id: "gui-scan-workflow",
              mode: "auto",
            },
          },
          hooks: { applyResult: "hooks/applyResult.js" },
        },
        null,
        2,
      ),
    );
    await writeUtf8(
      joinPath(workflowRoot, "hooks", "applyResult.js"),
      "export async function applyResult(){ return { ok: true }; }",
    );

    const state = await rescanWorkflowRegistry({ workflowsDir: root });
    assert.equal(state.workflowsDir, root);
    assert.isAtLeast(state.loaded.workflows.length, 1);
    assert.lengthOf(state.loadedFromUser.workflows, 1);
    assert.equal(
      state.loadedFromUser.workflows[0].manifest.id,
      "gui-scan-workflow",
    );
    assert.notEqual(state.workflowsDir, state.builtinWorkflowsDir);

    const entries = getLoadedWorkflowEntries();
    const guiScan = entries.find(
      (entry) => entry.manifest.id === "gui-scan-workflow",
    );
    assert.isOk(guiScan);
    assert.equal(guiScan?.manifest.label, "GUI Scan Workflow");
    assert.equal(getWorkflowRegistryState().workflowsDir, root);
  });

  itFullOnly(
    "resolves the default workflow dir without persisting it when preference is empty",
    function () {
      const processEnv = (
        globalThis as { process?: { env?: Record<string, string | undefined> } }
      ).process?.env;
      const previousOverride = processEnv?.ZOTERO_TEST_WORKFLOW_DIR;
      try {
        if (processEnv) {
          processEnv.ZOTERO_TEST_WORKFLOW_DIR = workflowsPath();
        }
        const effectiveDir = getEffectiveWorkflowDir();
        assert.isTrue(
          /[\\/]workflows_builtin$/.test(effectiveDir),
          `effectiveDir=${effectiveDir}`,
        );
        assert.isUndefined(Zotero.Prefs.get(workflowDirPrefKey, true));
      } finally {
        if (processEnv) {
          if (typeof previousOverride === "undefined") {
            delete processEnv.ZOTERO_TEST_WORKFLOW_DIR;
          } else {
            processEnv.ZOTERO_TEST_WORKFLOW_DIR = previousOverride;
          }
        }
      }
    },
  );
});

describe("gui: workflow context menu", function () {
  this.timeout(5000);

  let prevAddon: unknown;
  let restorePrefs: (() => void) | undefined;

  beforeEach(function () {
    restorePrefs = installMutablePrefsForTest();
    if (!isZoteroRuntime()) {
      setZoteroLibrarySourcePageQueryAdapterForTests(
        createMockZoteroLibrarySourcePageQueryAdapter(),
      );
    }
    const runtime = globalThis as { addon?: unknown };
    prevAddon = runtime.addon;
    runtime.addon = {
      data: {
        config,
        workflow: {
          workflowsDir: "test-workflows",
          loaded: {
            workflows: [],
            manifests: [],
            warnings: [],
            errors: [],
          },
        },
      },
      hooks: {
        onPrefsEvent: async () => {},
      },
    };
  });

  afterEach(function () {
    resetZoteroLibrarySourcePageQueryAdapterForTests();
    const runtime = globalThis as { addon?: unknown };
    runtime.addon = prevAddon;
    restorePrefs?.();
    restorePrefs = undefined;
  });

  it("adds workflows root menu and shows empty state when registry is empty", async function () {
    setWorkflowState([]);
    const win = createMainWindow([]);
    ensureWorkflowMenuForWindow(win);

    const menu = win.document.getElementById(
      `${config.addonRef}-workflows-menu`,
    ) as FakeXULElement | null;
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement | null;

    assert.isOk(menu);
    assert.isOk(popup);
    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeWorkspaceItem: true,
    });

    assert.lengthOf(popup!.children, 8);
    assertMenuLabel(
      popup!.children[0].getAttribute("label"),
      ["Open Dashboard / Synthesis Workspace", "打开 Dashboard/综合工作区"],
      "workspace label",
    );
    assertMenuLabel(
      popup!.children[1].getAttribute("label"),
      ["Open Sidebar", "打开侧边栏"],
      "assistant sidebar label",
    );
    assertMenuLabel(
      popup!.children[2].getAttribute("label"),
      ["Open Help", "打开帮助"],
      "help label",
    );
    assertMenuLabel(
      popup!.children[3].getAttribute("label"),
      ["Open Online Docs", "打开在线文档"],
      "online docs label",
    );
    assert.equal(popup!.children[4].tagName, "menuseparator");
    assert.match(
      popup!.children[5].getAttribute("label") || "",
      /📦.*(Install Official Workflow Package|安装官方 Workflow 包|公式 Workflow パッケージ|Installer le package Workflow officiel)/,
    );
    assert.equal(popup!.children[6].tagName, "menuseparator");
    assert.equal(popup!.children[7].getAttribute("disabled"), "true");
    assertMenuLabel(
      popup!.children[7].getAttribute("label"),
      ["No workflows loaded", "未加载任何 Workflow"],
      "root empty label",
    );
  });

  it("context menu respects requiresSelection and disabled rendering when no items are selected", async function () {
    const cases: Array<{
      label: string;
      workflows: LoadedWorkflow[];
      expectedLabels: RegExp[];
      expectedDisabledStates: Array<string | null>;
      expectedLength: number;
      rebuildOnly?: boolean;
    }> = [
      {
        label: "renders disabled entries for ordinary workflows",
        workflows: [
          makeLoadedWorkflow("workflow-a", "Workflow A"),
          makeLoadedWorkflow("workflow-b", "Workflow B"),
        ],
        expectedLabels: [
          /^Workflow A \((no selection|未选择条目)\)$/,
          /^Workflow B \((no selection|未选择条目)\)$/,
        ],
        expectedDisabledStates: ["true", "true"],
        expectedLength: 5,
      },
      {
        label: "keeps requiresSelection=false workflow enabled",
        workflows: [
          makePassThroughWorkflow("workflow-a", "Workflow A"),
          makePassThroughWorkflow(
            "optional-selection-workflow",
            "Optional Selection",
            {
              requiresSelection: false,
            },
          ),
        ],
        expectedLabels: [/^Optional Selection$/],
        expectedDisabledStates: [null],
        expectedLength: 5,
        rebuildOnly: true,
      },
      {
        label: "keeps pass-through workflow disabled without explicit override",
        workflows: [
          makePassThroughWorkflow("manual-pass-through", "Manual Pass-through"),
        ],
        expectedLabels: [/^Manual Pass-through \((no selection|未选择条目)\)$/],
        expectedDisabledStates: ["true"],
        expectedLength: 4,
        rebuildOnly: true,
      },
    ];

    for (const entry of cases) {
      setWorkflowState(entry.workflows);
      const win = createMainWindow([]);
      ensureWorkflowMenuForWindow(win);
      const popup = win.document.getElementById(
        `${config.addonRef}-workflows-popup`,
      ) as FakeXULElement;

      if (entry.rebuildOnly) {
        await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
          includeWorkspaceItem: true,
        });
      } else {
        await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
          includeWorkspaceItem: true,
        });
      }

      assert.isAtLeast(popup.children.length, entry.expectedLabels.length);
      for (const [index, expectedLabel] of entry.expectedLabels.entries()) {
        const child = popup.children.find((candidate) =>
          expectedLabel.test(candidate.getAttribute("label") || ""),
        );
        assert.isOk(child, entry.label);
        assert.match(
          child!.getAttribute("label") || "",
          expectedLabel,
          entry.label,
        );
        assert.equal(
          child!.getAttribute("disabled"),
          entry.expectedDisabledStates[index],
          `${entry.label}: disabled state mismatch for item ${index}`,
        );
      }
    }
  });

  itFullOnly(
    "dispatches openDashboard from context-menu dashboard action",
    async function () {
      setWorkflowState([]);
      const calls: Array<{ type: string; data: unknown }> = [];
      (
        globalThis as {
          addon: {
            hooks: {
              onPrefsEvent: (type: string, data: unknown) => Promise<void>;
            };
          };
        }
      ).addon.hooks.onPrefsEvent = async (type, data) => {
        calls.push({ type, data });
      };

      const win = createMainWindow([]);
      ensureWorkflowMenuForWindow(win);
      const popup = win.document.getElementById(
        `${config.addonRef}-workflows-popup`,
      ) as FakeXULElement;
      await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
        includeWorkspaceItem: true,
      });
      popup.children[0].dispatch("command");

      assert.lengthOf(calls, 1);
      assert.equal(calls[0].type, "openDashboard");
      assert.deepEqual(calls[0].data, { window: win });
    },
  );

  it("shows official workflow package install action before user workflows when official content is missing", async function () {
    const userWorkflow = makePassThroughWorkflow(
      "user-only-workflow",
      "User Only Workflow",
    );
    setWorkflowState([userWorkflow], {
      officialWorkflows: [],
      userWorkflows: [userWorkflow],
    });
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (
              type: string,
              data: unknown,
            ) => Promise<{ ok: boolean; message?: string }>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      return { ok: true };
    };

    const win = createMainWindow([]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeWorkspaceItem: true,
    });

    const installItem = popup.children.find((entry) =>
      /📦.*(Install Official Workflow Package|安装官方 Workflow 包|公式 Workflow パッケージ|Installer le package Workflow officiel)/.test(
        entry.getAttribute("label") || "",
      ),
    );
    assert.isOk(installItem);
    const installIndex = popup.children.indexOf(installItem!);
    assert.equal(popup.children[installIndex - 1].tagName, "menuseparator");
    assert.equal(installItem!.tagName, "menuitem");
    assert.match(
      installItem!.getAttribute("label") || "",
      /📦.*(Install Official Workflow Package|安装官方 Workflow 包|公式 Workflow パッケージ|Installer le package Workflow officiel)/,
    );
    assert.equal(installItem!.getAttribute("style"), "font-weight: 700;");
    assert.equal(popup.children[installIndex + 1].tagName, "menuseparator");
    const workflowItem = popup.children.find((entry) =>
      (entry.getAttribute("label") || "").startsWith("User Only Workflow"),
    );
    assert.isOk(workflowItem);
    assert.isAbove(popup.children.indexOf(workflowItem!), installIndex);

    installItem!.dispatch("command");
    await flushTasks();
    await flushTasks();

    assert.lengthOf(calls, 1);
    assert.equal(calls[0].type, "installContentPackage");
    assert.deepEqual(calls[0].data, {
      window: win,
      source: "workflow-menu",
    });
  });

  it("restores the workflow menu install item when the install action rejects", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (
              type: string,
              data: unknown,
            ) => Promise<{ ok: boolean; message?: string }>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      throw new Error("private install diagnostic");
    };

    const win = createMainWindow([]);
    const notifications = () =>
      listNotificationHubEvents({
        includeSuppressed: true,
        matches: (entry) => entry.source === "zotero-alert-window",
      }).notifications;
    const existingIds = new Set(notifications().map((entry) => entry.eventId));
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;
    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement);

    const installItem = popup.children.find((entry) =>
      /📦.*(Install Official Workflow Package|安装官方 Workflow 包|公式 Workflow パッケージ|Installer le package Workflow officiel)/.test(
        entry.getAttribute("label") || "",
      ),
    );
    assert.isOk(installItem);

    installItem!.dispatch("command");
    await flushTasks();
    await flushTasks();

    assert.equal(
      installItem!.getAttribute("disabled"),
      null,
      "menu install item should be usable again after an unexpected rejection",
    );
    const alerts = notifications().filter(
      (entry) => !existingIds.has(entry.eventId),
    );
    assert.lengthOf(alerts, 1);
    assert.match(alerts[0].text || "", /unknown error|未知错误/i);
    assert.notInclude(alerts[0].text || "", "private install diagnostic");
  });

  it("keeps pass-through workflow menu item enabled without backend profile", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Pass Through GUI Parent" },
    });
    setWorkflowState([
      makePassThroughWorkflow("pass-through-gui", "Pass Through GUI"),
    ]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;
    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeWorkspaceItem: true,
    });
    const workflowItem = popup.children.find((entry) =>
      (entry.getAttribute("label") || "").startsWith("Pass Through GUI"),
    );

    assert.isOk(workflowItem);
    assert.equal(workflowItem!.getAttribute("label"), "Pass Through GUI");
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("keeps workflow menu item enabled when persisted default backend is incompatible", async function () {
    setPref(
      "backendsConfigJson",
      JSON.stringify({
        schemaVersion: 2,
        backends: [
          {
            id: "skillrunner-menu-compatible",
            displayName: "SkillRunner Menu Compatible",
            type: "skillrunner",
            baseUrl: "http://127.0.0.1:8030",
            auth: { kind: "none" },
          },
          {
            id: "generic-menu-incompatible",
            displayName: "Generic Menu Incompatible",
            type: "generic-http",
            baseUrl: "http://127.0.0.1:8031",
            auth: { kind: "none" },
          },
        ],
      }),
    );
    setPref(
      "workflowSettingsJson",
      JSON.stringify({
        schemaVersion: 1,
        workflows: {
          "workflow-menu-backend-fallback": {
            backendId: "generic-menu-incompatible",
          },
        },
      }),
    );

    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Backend Menu Fallback Parent" },
    });
    const workflow = makeLoadedWorkflow(
      "workflow-menu-backend-fallback",
      "Backend Menu Fallback",
    );
    workflow.manifest.inputs = {
      member: { kind: "selection" },
      grouping: { mode: "all" },
    };
    workflow.manifest.validateSelection = {
      select: { policy: "selection" },
      filters: [],
    };
    setWorkflowState([workflow]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((entry) =>
      (entry.getAttribute("label") || "").startsWith("Backend Menu Fallback"),
    );
    assert.isOk(workflowItem);
    assert.equal(workflowItem!.getAttribute("label"), "Backend Menu Fallback");
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("hides debug-only workflows when debug mode is disabled and shows them when enabled", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Debug Visibility Parent" },
    });
    setWorkflowState([
      makePassThroughWorkflow("normal-workflow", "Normal Workflow"),
      makeDebugOnlyWorkflow("workflow-debug-probe", "Workflow Debug Probe"),
    ]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    setDebugModeOverrideForTests(false);
    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeWorkspaceItem: true,
    });
    const labelsWhenHidden = popup.children.map(
      (entry) => entry.getAttribute("label") || "",
    );
    assert.isTrue(
      labelsWhenHidden.some((entry) => entry.startsWith("Normal Workflow")),
    );
    assert.isFalse(
      labelsWhenHidden.some((entry) =>
        entry.startsWith("Workflow Debug Probe"),
      ),
    );

    setDebugModeOverrideForTests(true);
    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeWorkspaceItem: true,
    });
    const labelsWhenVisible = popup.children.map(
      (entry) => entry.getAttribute("label") || "",
    );
    assert.isTrue(
      labelsWhenVisible.some((entry) =>
        entry.startsWith("Workflow Debug Probe"),
      ),
    );
  });

  it("context menu shows no-valid-input hint instead of raw error names", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "No Valid Input Parent" },
    });
    const cases = [
      {
        label: "no-valid-input workflow hint",
        workflow: makeNoValidInputWorkflow("workflow-a", "Workflow A"),
        expectedLabel: /^Workflow A \((no valid input|无合法输入)\)$/,
      },
    ];

    for (const entry of cases) {
      setWorkflowState([entry.workflow]);
      const win = createMainWindow([parent]);
      ensureWorkflowMenuForWindow(win);
      const popup = win.document.getElementById(
        `${config.addonRef}-workflows-popup`,
      ) as FakeXULElement;
      await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
        includeWorkspaceItem: true,
      });
      const workflowItem = popup.children.find((child) =>
        (child.getAttribute("label") || "").startsWith("Workflow A"),
      );

      assert.isOk(workflowItem, entry.label);
      assert.match(
        workflowItem.getAttribute("label") || "",
        entry.expectedLabel,
        entry.label,
      );
      assert.equal(workflowItem.getAttribute("disabled"), "true", entry.label);
    }
  });

  it("context menu keeps precise workflow validation for a single selected item", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Single Selection Precise Menu Parent" },
    });
    const counter = { calls: 0 };
    setWorkflowState([
      makeCountingNoValidInputWorkflow("workflow-a", "Workflow A", counter),
    ]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith("Workflow A"),
    );
    assert.equal(counter.calls, 0);
    assert.isOk(workflowItem);
    assert.match(
      workflowItem!.getAttribute("label") || "",
      /^Workflow A \((no valid input|无合法输入)\)$/,
    );
    assert.equal(workflowItem!.getAttribute("disabled"), "true");
  });

  it("context menu uses a safe disabled hint for unexpected input check failures", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Unexpected Menu Input Check Parent" },
    });
    const workflow = makeLoadedWorkflow(
      "unsafe-menu-error",
      "Unsafe Menu Error",
    );
    Object.defineProperty(workflow.manifest, "validateSelection", {
      configurable: true,
      get() {
        throw new Error("raw menu validation secret");
      },
    });
    await clearRuntimeLogs();
    setWorkflowState([workflow]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith("Unsafe Menu Error"),
    );
    assert.isOk(workflowItem);
    assert.equal(workflowItem!.getAttribute("disabled"), "true");
    assert.match(
      workflowItem!.getAttribute("label") || "",
      /Unable to check workflow inputs|无法检查工作流输入/,
    );
    assert.notInclude(
      workflowItem!.getAttribute("label") || "",
      "raw menu validation secret",
    );
    const logs = listRuntimeLogs({ workflowId: "unsafe-menu-error" });
    assert.isTrue(
      logs.some(
        (entry) =>
          entry.stage === "workflow-menu-input-check-failed" &&
          /raw menu validation secret/.test(entry.error?.message || ""),
      ),
      `missing sanitized menu failure runtime log: ${JSON.stringify(logs)}`,
    );
  });

  it("context menu disables workflows with a readable hint when selection cannot be read", async function () {
    setWorkflowState([
      makeLoadedWorkflow("unreadable-menu", "Unreadable Menu"),
    ]);
    const win = createMainWindow([]);
    win.ZoteroPane!.getSelectedItems = () => {
      throw new Error("private selection diagnostic");
    };
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement);

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith("Unreadable Menu"),
    );
    assert.equal(workflowItem?.getAttribute("disabled"), "true");
    const label = workflowItem?.getAttribute("label") || "";
    assert.match(label, /Unable to check workflow inputs|无法检查工作流输入/);
    assert.notInclude(label, "private selection diagnostic");
  });

  it("context menu ignores parameterized artifact exclusion before settings confirmation", async function () {
    const tempDir = await mkTempDir("zotero-skills-menu-parameter-artifact");
    const sourcePath = joinPath(tempDir, "paper.pdf");
    await writeUtf8(sourcePath, "pdf");
    await writeUtf8(joinPath(tempDir, "paper_variant-a.md"), "exists");
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Parameterized Artifact Menu Parent" },
    });
    await handlers.attachment.createFromPath({
      parent,
      path: sourcePath,
      title: "paper.pdf",
      mimeType: "application/pdf",
    });
    const workflow = makePassThroughWorkflow(
      "parameterized-artifact-menu",
      "Parameterized Artifact Menu",
    );
    workflow.manifest.inputs = {
      member: { kind: "attachment" },
      grouping: { mode: "each" },
    };
    workflow.manifest.parameters = {
      target_language: {
        type: "string",
        title: "Output Variant",
        default: "variant-a",
      },
    };
    workflow.manifest.validateSelection = {
      select: { policy: "literature-source" },
      filters: [
        {
          kind: "artifact-absent",
          phase: "execute",
          target: "translator-markdown",
          parameter: "target_language",
        },
      ],
    };
    setWorkflowState([workflow]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith(
        "Parameterized Artifact Menu",
      ),
    );
    assert.isOk(workflowItem);
    assert.equal(
      workflowItem!.getAttribute("label"),
      "Parameterized Artifact Menu",
    );
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("context menu lets workflow-unit parameterized workflows open settings before request build", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Unit Settings Parent" },
    });
    const workflow = makeExplodingBuildRequestWorkflow(
      "update-topic-synthesis",
      "Update Topic Synthesis",
    );
    workflow.manifest.inputs = {
      member: { kind: "selection" },
      grouping: { mode: "all" },
    };
    workflow.manifest.validateSelection = {
      select: { policy: "selection" },
      filters: [],
    };
    workflow.manifest.parameters = {
      topicId: {
        type: "string",
        title: "Topic ID",
      },
    };
    setWorkflowState([workflow]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith("Update Topic Synthesis"),
    );
    assert.isOk(workflowItem);
    assert.equal(workflowItem!.getAttribute("label"), "Update Topic Synthesis");
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("context menu skips request preflight for workflow-unit workflows without parameters", async function () {
    const parent = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Workflow Unit No Params Parent" },
    });
    const workflow = makeExplodingBuildRequestWorkflow(
      "debug-apply-single-bundle",
      "Debug Apply Single Bundle",
    );
    workflow.manifest.inputs = {
      member: { kind: "selection" },
      grouping: { mode: "all" },
    };
    workflow.manifest.validateSelection = {
      select: { policy: "selection" },
      filters: [],
    };
    setWorkflowState([workflow]);
    const win = createMainWindow([parent]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith(
        "Debug Apply Single Bundle",
      ),
    );
    assert.isOk(workflowItem);
    assert.equal(
      workflowItem!.getAttribute("label"),
      "Debug Apply Single Bundle",
    );
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("context menu skips workflow request preflight for multiple selected items", async function () {
    const parentA = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Multi Selection Lazy Menu Parent A" },
    });
    const parentB = await handlers.item.create({
      itemType: "journalArticle",
      fields: { title: "Multi Selection Lazy Menu Parent B" },
    });
    setWorkflowState([
      makeExplodingBuildRequestWorkflow("workflow-a", "Workflow A"),
    ]);
    const win = createMainWindow([parentA, parentB]);
    ensureWorkflowMenuForWindow(win);
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement;

    await rebuildWorkflowActionPopup(win, popup as unknown as XULElement, {
      includeSkillRunnerSidebarItem: false,
      includeWorkspaceItem: false,
      includeSynthesisWorkbenchItem: false,
    });

    const workflowItem = popup.children.find((child) =>
      (child.getAttribute("label") || "").startsWith("Workflow A"),
    );
    assert.isOk(workflowItem);
    assert.equal(workflowItem!.getAttribute("label"), "Workflow A");
    assert.equal(workflowItem!.getAttribute("disabled"), null);
  });

  it("preserves explicit endpoint and disabled authentication while discarding an old owner's save result", async function () {
    const connection = {
      id: "c1",
      name: "First",
      protocol: "openai",
      baseUrl: "https://svc/v1",
      modelId: "raw:model@tag",
      queryPrefix: "",
      documentPrefix: "",
    };
    const status = {
      enabled: false,
      connections: [connection, { ...connection, id: "c2", name: "Second" }],
      primaryConnectionId: null,
      fallbackConnectionIds: [],
      pendingScope: null,
      presets: [],
      connectionTests: {},
    };
    let release!: (value: unknown) => void;
    let saved: any;
    const runtime = globalThis as any;
    runtime.addon.hooks.onPrefsEvent = async (type: string, data: any) => {
      if (type === "getEmbeddingPrefsStatus") return status;
      if (type === "saveEmbeddingPrefs") {
        saved = data;
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      return { ok: true };
    };
    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window as unknown as Window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;
    assert.equal(controls.authType.value, "bearer");
    assert.equal(controls.discoveryProtocol.value, "openai");
    controls.embeddingUrl.value =
      "https://proxy/custom/embeddings?api-version=1";
    controls.embeddingUrl.dispatch("input");
    controls.authType.value = "none";
    controls.authType.dispatch("command");
    controls.discoveryProtocol.value = "none";
    controls.discoveryProtocol.dispatch("command");
    controls.saveTest.dispatch("command");
    await flushTasks();
    assert.equal(
      saved.connection.embeddingUrl,
      "https://proxy/custom/embeddings?api-version=1",
    );
    assert.equal(saved.connection.auth.type, "none");
    assert.equal(saved.connection.discovery.protocol, "none");
    assert.equal(saved.connection.modelId, "raw:model@tag");
    controls.connections.value = "c2";
    controls.connections.dispatch("command");
    controls.name.value = "Second draft";
    controls.name.dispatch("input");
    release({
      ok: true,
      status,
      test: { ok: true, dimensions: 3, latency_ms: 10 },
    });
    await flushTasks();
    assert.equal(controls.name.value, "Second draft");
    assert.notInclude(controls.status.textContent, "Connection OK");
  });

  it("uses personal library for paper sources when saving new or legacy embedding scopes", async function () {
    const previousLibraryId = Zotero.Libraries.userLibraryID;
    Zotero.Libraries.userLibraryID = 42;
    let status: any = {
      enabled: true,
      connections: [
        {
          id: "c1",
          name: "Local",
          protocol: "ollama",
          baseUrl: "http://127.0.0.1:11434",
          modelId: "fixture",
          queryPrefix: "",
          documentPrefix: "",
        },
      ],
      primaryConnectionId: "c1",
      fallbackConnectionIds: [],
      pendingScope: null,
      connectionTests: {},
      presets: [],
    };
    addon.hooks.onPrefsEvent = (async (type: string, data: any) => {
      if (type === "getEmbeddingPrefsStatus") return status;
      if (type === "saveEmbeddingPrefs") {
        status = { ...status, pendingScope: data.pendingScope };
        return { ok: true, status };
      }
    }) as typeof addon.hooks.onPrefsEvent;

    const open = async () => {
      const fixture = createPrefsWindow({
        includeEmbeddingPreferencesControls: true,
      });
      await registerPrefsScripts(fixture.window);
      await flushTasks();
      return fixture;
    };
    const save = async (fixture: ReturnType<typeof createPrefsWindow>) => {
      fixture.embeddingPreferences!.save.dispatch("command");
      await flushTasks();
    };
    try {
      const first = await open();
      await save(first);
      assert.deepInclude(status.pendingScope, {
        libraryIds: [42],
        includeTopics: true,
      });
      first.dispatchWindowEvent("unload");

      status = {
        ...status,
        pendingScope: {
          libraryIds: [],
          sourceKinds: ["metadata"],
          includeTopics: true,
        },
      };
      const legacy = await open();
      await save(legacy);
      assert.deepEqual(status.pendingScope.libraryIds, [42]);
      legacy.dispatchWindowEvent("unload");

      status = {
        ...status,
        pendingScope: { ...status.pendingScope, libraryIds: [7, 42] },
      };
      const reopened = await open();
      const controls = reopened.embeddingPreferences!;
      controls.includeTopics.checked = false;
      controls.includeTopics.dispatch("change");
      await save(reopened);
      assert.deepEqual(status.pendingScope, {
        libraryIds: [42],
        sourceKinds: ["metadata"],
        includeTopics: false,
      });
      controls.sourceMetadata.checked = false;
      controls.sourceMetadata.dispatch("change");
      await save(reopened);
      assert.deepEqual(status.pendingScope.sourceKinds, ["metadata"]);
      assert.isNotEmpty(controls.status.textContent);
      controls.includeTopics.checked = true;
      controls.includeTopics.dispatch("change");
      await save(reopened);
      assert.deepEqual(status.pendingScope, {
        libraryIds: [],
        sourceKinds: [],
        includeTopics: true,
      });
      reopened.dispatchWindowEvent("unload");
    } finally {
      Zotero.Libraries.userLibraryID = previousLibraryId;
    }
  });

  it("keeps the edited embedding connection independent from primary and fallback routing", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    let status: any = {
      enabled: true,
      connections: [
        {
          id: "c1",
          name: "First",
          protocol: "openai",
          baseUrl: "https://embed.example/v1",
          modelId: "model-1",
          queryPrefix: "query:",
          documentPrefix: "document:",
        },
        {
          id: "c2",
          name: "Second",
          protocol: "ollama",
          baseUrl: "https://fallback.example",
          modelId: "model-2",
          queryPrefix: "",
          documentPrefix: "",
        },
        {
          id: "c3",
          name: "Third",
          protocol: "voyage",
          baseUrl: "https://third.example/v1",
          modelId: "model-3",
          queryPrefix: "",
          documentPrefix: "",
        },
      ],
      primaryConnectionId: "c1",
      fallbackConnectionIds: ["c2"],
      pendingScope: {
        libraryIds: [42],
        sourceKinds: ["metadata", "fulltext"],
        includeTopics: false,
      },
      connectionTests: { c2: { ok: true } },
      presets: [
        {
          id: "preset-tei",
          name: "TEI preset",
          connection: {
            protocol: "tei",
            baseUrl: "https://tei.example",
            modelId: "preset-model",
            queryPrefix: "q:",
          },
        },
      ],
    };
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "getEmbeddingPrefsStatus") return status;
      if (type === "discoverEmbeddingModels") {
        return {
          status: "failed",
          models: [],
          partial: false,
          diagnostics: [],
        };
      }
      if (type === "saveEmbeddingPrefs") {
        if (data.connection) {
          status = {
            ...status,
            connections: [
              ...status.connections.filter(
                (entry: any) => entry.id !== data.connection.id,
              ),
              data.connection,
            ],
          };
        }
        if (data.removeConnectionId) {
          status = {
            ...status,
            connections: status.connections.filter(
              (entry: any) => entry.id !== data.removeConnectionId,
            ),
            primaryConnectionId:
              status.primaryConnectionId === data.removeConnectionId
                ? null
                : status.primaryConnectionId,
            fallbackConnectionIds: status.fallbackConnectionIds.filter(
              (id: string) => id !== data.removeConnectionId,
            ),
          };
        }
        if (data.primaryConnectionId !== undefined) {
          status = {
            ...status,
            primaryConnectionId: data.primaryConnectionId,
          };
        }
        if (data.fallbackConnectionIds !== undefined) {
          status = {
            ...status,
            fallbackConnectionIds: [...data.fallbackConnectionIds],
          };
        }
        return { ok: true, status, diagnostics: [] };
      }
      return { ok: true, status, diagnostics: [] };
    };

    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;

    assert.equal(controls.connections.value, "c1");
    assert.equal(controls.primary.value, "c1");
    assert.deepEqual(
      controls.fallbacks
        .firstChild!.children.filter(
          (entry) => entry.getAttribute("data-fallback") === "active",
        )
        .map((entry) => entry.value),
      ["c2"],
    );

    controls.connections.value = "c2";
    controls.connections.dispatch("command");
    assert.equal(controls.name.value, "Second");
    assert.equal(controls.primary.value, "c1");

    controls.name.value = "Second edited";
    controls.name.dispatch("input");
    controls.save.dispatch("command");
    await flushTasks();
    const existingSave = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.notProperty(existingSave.data.connection, "embeddingUrl");

    controls.baseUrl.value = "https://fallback.example/api";
    controls.baseUrl.dispatch("input");
    controls.save.dispatch("command");
    await flushTasks();
    const endpointSave = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.equal(
      endpointSave.data.connection.embeddingUrl,
      "https://fallback.example/api/embed",
    );

    controls.primary.value = "c3";
    controls.primary.dispatch("command");
    await flushTasks();
    const primarySave = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.deepInclude(primarySave.data, {
      primaryConnectionId: "c3",
      fallbackConnectionIds: ["c2"],
    });
    assert.notProperty(primarySave.data, "connection");

    controls.fallbacks.value = "c1";
    controls.fallbackAdd.dispatch("command");
    await flushTasks();
    controls.fallbacks.value = "c2";
    controls.fallbackDown.dispatch("command");
    await flushTasks();
    const fallbackSave = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.deepEqual(fallbackSave.data.fallbackConnectionIds, ["c1", "c2"]);
    assert.notProperty(fallbackSave.data, "connection");

    controls.connections.value = "c2";
    controls.connections.dispatch("command");
    controls.delete.dispatch("command");
    await flushTasks();
    const deleteCall = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.equal(deleteCall.data.removeConnectionId, "c2");
    for (const key of [
      "connection",
      "primaryConnectionId",
      "fallbackConnectionIds",
      "credential",
    ]) {
      assert.notProperty(deleteCall.data, key);
    }

    controls.preset.value = "preset-tei";
    controls.preset.dispatch("command");
    assert.equal(controls.preset.value, "preset-tei");
    assert.equal(controls.name.value, "TEI preset");
    assert.equal(controls.protocol.value, "tei");
    assert.equal(controls.queryPrefix.value, "q:");
    assert.equal(controls.primary.value, "c3");
    assert.equal(
      calls.filter((entry) => entry.type === "discoverEmbeddingModels").length,
      0,
    );

    controls.baseUrl.value = "https://remote-tei.example/proxy";
    controls.baseUrl.dispatch("input");
    assert.equal(controls.preset.value, "");
    assert.equal(
      controls.embeddingUrl.value,
      "https://remote-tei.example/proxy/embed",
    );
    controls.discover.dispatch("command");
    await flushTasks();
    const discovery = calls.findLast(
      (entry) => entry.type === "discoverEmbeddingModels",
    )!;
    assert.equal(
      resolveSynthesisEmbeddingEndpoints(discovery.data.connection)
        .discoveryUrl,
      "https://remote-tei.example/proxy/info",
    );
    assert.notProperty(discovery.data, "connectionId");
    controls.baseUrl.value = "https://tei.example";
    controls.baseUrl.dispatch("input");
    assert.equal(controls.preset.value, "preset-tei");

    controls.credential.value = "new-secret";
    controls.save.dispatch("command");
    await flushTasks();
    const connectionSave = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.equal(connectionSave.data.connection.name, "TEI preset");
    assert.equal(
      connectionSave.data.connection.embeddingUrl,
      "https://tei.example/embed",
    );
    assert.equal(connectionSave.data.credential, "new-secret");
    assert.equal(connectionSave.data.enabled, true);
    assert.deepEqual(connectionSave.data.pendingScope.libraryIds, [
      Zotero.Libraries.userLibraryID,
    ]);
    assert.equal(connectionSave.data.test, undefined);
    for (const key of ["primaryConnectionId", "fallbackConnectionIds"]) {
      assert.notProperty(connectionSave.data, key);
    }
    assert.equal(controls.primary.value, "c3");
    assert.equal(controls.credential.value, "");

    controls.saveTest.dispatch("command");
    await flushTasks();
    const saveTestCall = calls.findLast(
      (entry) => entry.type === "saveEmbeddingPrefs",
    )!;
    assert.equal(saveTestCall.data.test, true);
    assert.equal(saveTestCall.data.connection.name, "TEI preset");
  });

  it("recognizes every service preset before it is customized", async function () {
    const status = {
      enabled: false,
      connections: [],
      primaryConnectionId: null,
      fallbackConnectionIds: [],
      pendingScope: null,
      presets: SYNTHESIS_EMBEDDING_PRESETS,
      connectionTests: {},
    };
    const runtime = globalThis as any;
    runtime.addon.hooks.onPrefsEvent = async (type: string) =>
      type === "getEmbeddingPrefsStatus" ? status : { ok: true };
    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;
    for (const preset of SYNTHESIS_EMBEDDING_PRESETS) {
      controls.preset.value = preset.id;
      controls.preset.dispatch("command");
      assert.equal(controls.preset.value, preset.id);
    }
    controls.parameters.value = '{"query":{"task":"other"}}';
    controls.parameters.dispatch("input");
    assert.equal(controls.preset.value, "");
  });

  it("updates automatic advanced fields while preserving manual overrides", async function () {
    const status = {
      enabled: false,
      connections: [
        {
          id: "c1",
          name: "Draft",
          protocol: "openai",
          baseUrl: "https://svc.example/v1",
          modelId: "first",
          queryPrefix: "",
          documentPrefix: "",
        },
      ],
      primaryConnectionId: null,
      fallbackConnectionIds: [],
      pendingScope: null,
      presets: [],
      connectionTests: {},
    };
    const runtime = globalThis as any;
    runtime.addon.hooks.onPrefsEvent = async (type: string) =>
      type === "getEmbeddingPrefsStatus" ? status : { ok: true };
    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;
    controls.baseUrl.value = "https://generative.example/v1beta";
    controls.baseUrl.dispatch("input");
    controls.protocol.value = "gemini";
    controls.protocol.dispatch("command");
    assert.equal(controls.discoveryProtocol.value, "gemini");
    assert.equal(controls.authType.value, "header");
    assert.equal(controls.headerName.value, "x-goog-api-key");
    assert.isFalse(controls.headerName.disabled);
    controls.model.value = "second";
    controls.model.dispatch("input");
    assert.equal(
      controls.embeddingUrl.value,
      "https://generative.example/v1beta/models/second:batchEmbedContents",
    );
    controls.embeddingUrl.value = "https://proxy.example/embed";
    controls.embeddingUrl.dispatch("input");
    controls.discoveryUrl.value = "https://catalog.example/models";
    controls.discoveryUrl.dispatch("input");
    controls.authType.value = "header";
    controls.authType.dispatch("command");
    controls.headerName.value = "x-custom-key";
    controls.headerName.dispatch("input");
    controls.protocol.value = "ollama";
    controls.protocol.dispatch("command");
    assert.equal(controls.embeddingUrl.value, "https://proxy.example/embed");
    assert.equal(controls.discoveryUrl.value, "https://catalog.example/models");
    assert.equal(controls.headerName.value, "x-custom-key");
    controls.embeddingUrl.value = "";
    controls.embeddingUrl.dispatch("input");
    assert.equal(
      controls.embeddingUrl.value,
      "https://generative.example/v1beta/api/embed",
    );
  });

  it("discovers embedding models only on demand and never backfills credentials", async function () {
    const calls: Array<{ type: string; data: any }> = [];
    let resolveStaleDiscovery: ((value: any) => void) | undefined;
    let resolveClosedDiscovery: ((value: any) => void) | undefined;
    let discoveryCount = 0;
    let status: any = {
      enabled: true,
      connections: [
        {
          id: "c1",
          name: "Primary",
          protocol: "ollama",
          baseUrl: "https://primary.example",
          modelId: "manual-primary",
          queryPrefix: "",
          documentPrefix: "",
          credentialConfigured: true,
        },
        {
          id: "c2",
          name: "Other",
          protocol: "cohere",
          baseUrl: "https://other.example/v2",
          modelId: "manual-other",
          queryPrefix: "",
          documentPrefix: "",
        },
      ],
      primaryConnectionId: "c1",
      fallbackConnectionIds: [],
      pendingScope: {
        libraryIds: [7],
        sourceKinds: ["metadata"],
        includeTopics: true,
      },
      connectionTests: {},
      presets: [],
    };
    (
      globalThis as {
        addon: {
          hooks: {
            onPrefsEvent: (type: string, data: any) => Promise<any>;
          };
        };
      }
    ).addon.hooks.onPrefsEvent = async (type, data) => {
      calls.push({ type, data });
      if (type === "getEmbeddingPrefsStatus") return status;
      if (type === "clearEmbeddingCredential") {
        status = {
          ...status,
          connections: status.connections.map((entry: any) =>
            entry.id === data.connectionId
              ? { ...entry, credentialConfigured: false }
              : entry,
          ),
        };
        return { ok: true, status, diagnostics: [] };
      }
      if (type === "cancelEmbeddingDiscovery") {
        return { ok: true };
      }
      if (type === "inspectEmbeddingModel") {
        return {
          id: data.connection.modelId,
          embedding: "supported",
          dimensions: 1024,
        };
      }
      if (type === "discoverEmbeddingModels") {
        discoveryCount += 1;
        if (discoveryCount === 1) {
          return new Promise((resolve) => {
            resolveStaleDiscovery = resolve;
          });
        }
        if (discoveryCount === 2) {
          return {
            status: "failed",
            models: [],
            partial: false,
            diagnostics: [{ code: "network_failed" }],
          };
        }
        if (discoveryCount === 3 || discoveryCount === 4) {
          return {
            status: "ok",
            models: [
              {
                id: "supported-model",
                name: "Supported",
                embedding: "supported",
                dimensions: 1024,
              },
              {
                id: "unknown-model",
                embedding: "unknown",
              },
              {
                id: "unsupported-model",
                embedding: "unsupported",
              },
            ],
            partial: false,
            diagnostics: [],
          };
        }
        if (discoveryCount === 5)
          return {
            status: "failed",
            models: [],
            partial: false,
            diagnostics: [{ code: "network_failed" }],
          };
        if (discoveryCount === 6)
          return {
            status: "ok",
            models: [{ id: "partial-model", embedding: "unknown" }],
            partial: true,
            diagnostics: [],
          };
        return new Promise((resolve) => {
          resolveClosedDiscovery = resolve;
        });
      }
      return { ok: true, status, diagnostics: [] };
    };

    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;
    assert.equal(controls.credential.value, "");
    assert.isTrue(controls.modelToggle.disabled);
    assert.notEqual(controls.credential.placeholder, "new-secret");

    controls.discover.dispatch("command");
    controls.connections.value = "c2";
    controls.connections.dispatch("command");
    resolveStaleDiscovery?.({
      status: "ok",
      models: [{ id: "stale-model", name: "Stale", embedding: "supported" }],
      partial: false,
      diagnostics: [],
    });
    await flushTasks();
    assert.equal(controls.model.value, "manual-other");
    assert.equal(
      controls.modelPopup.children.some(
        (entry) => entry.value === "stale-model",
      ),
      false,
    );

    controls.model.value = "manual-other";
    controls.discover.dispatch("command");
    await flushTasks();
    assert.equal(controls.model.value, "manual-other");
    assert.notEqual(controls.status.textContent, "");
    assert.isTrue(controls.modelToggle.disabled);

    controls.connections.value = "c1";
    controls.connections.dispatch("command");
    controls.credential.value = "unsaved-key";
    controls.discover.dispatch("command");
    await flushTasks();
    const discoveryCall = calls.findLast(
      (entry) => entry.type === "discoverEmbeddingModels",
    )!;
    assert.equal(discoveryCall.data.window, fixture.window);
    assert.equal(discoveryCall.data.connectionId, "c1");
    assert.equal(discoveryCall.data.credential, "unsaved-key");
    assert.notProperty(discoveryCall.data.connection, "id");
    assert.notProperty(discoveryCall.data.connection, "name");
    assert.notProperty(discoveryCall.data.connection, "modelId");
    const modelOptions = controls.modelPopup.children.filter(
      (entry) => entry.value,
    );
    assert.deepEqual(
      modelOptions.map((entry) => entry.value),
      ["supported-model", "unknown-model"],
    );
    assert.isFalse(controls.modelToggle.disabled);
    assert.equal(controls.model.value, "supported-model");
    const unknown = modelOptions.find(
      (entry) => entry.value === "unknown-model",
    )!;
    assert.equal(unknown.getAttribute("data-state"), "unknown");
    assert.include(unknown.getAttribute("label"), "unknown-model");
    let prevented = false;
    controls.model.dispatch("keydown", {
      key: "ArrowDown",
      preventDefault() {
        prevented = true;
      },
    });
    assert.isTrue(prevented);
    assert.equal(controls.modelPopup.state, "open");
    controls.model.dispatch("keydown", {
      key: "ArrowDown",
      preventDefault() {},
    });
    controls.model.dispatch("keydown", { key: "Enter", preventDefault() {} });
    assert.equal(controls.model.value, "unknown-model");
    assert.equal(controls.modelPopup.state, "closed");
    controls.model.value = "unknown";
    controls.model.dispatch("input");
    assert.isTrue(
      (modelOptions.find((entry) => entry.value === "supported-model") as any)
        .hidden,
    );
    assert.isFalse((unknown as any).hidden);
    controls.model.value = "";
    controls.model.dispatch("input");

    controls.modelPopup.dispatch("command", { target: modelOptions[0] });
    await flushTasks();
    assert.equal(controls.model.value, "supported-model");
    assert.equal(controls.dimensions.value, "");
    const inspectCall = calls.findLast(
      (entry) => entry.type === "inspectEmbeddingModel",
    )!;
    assert.equal(inspectCall.data.window, fixture.window);
    assert.equal(inspectCall.data.connection.modelId, "supported-model");

    controls.model.value = "unknown-model";
    controls.model.dispatch("input");
    controls.discover.dispatch("command");
    await flushTasks();
    assert.equal(controls.model.value, "unknown-model");

    controls.model.value = "custom:model@tag";
    controls.model.dispatch("input");
    controls.discover.dispatch("command");
    await flushTasks();
    assert.equal(controls.model.value, "custom:model@tag");
    controls.discover.dispatch("command");
    await flushTasks();
    assert.equal(controls.model.value, "partial-model");
    assert.include(controls.status.textContent, "Partial results");
    controls.baseUrl.value = "https://changed.example";
    controls.baseUrl.dispatch("input");
    assert.isTrue(controls.modelToggle.disabled);

    controls.clearCredential.dispatch("command");
    await flushTasks();
    const clearCall = calls.findLast(
      (entry) => entry.type === "clearEmbeddingCredential",
    )!;
    assert.equal(clearCall.data.connectionId, "c1");
    assert.equal(clearCall.data.window, fixture.window);
    assert.equal(controls.credential.value, "");

    controls.discover.dispatch("command");
    fixture.dispatchWindowEvent("unload");
    await flushTasks();
    const cancelCall = calls.findLast(
      (entry) => entry.type === "cancelEmbeddingDiscovery",
    );
    assert.isOk(cancelCall);
    assert.equal(cancelCall!.data.window, fixture.window);
    resolveClosedDiscovery?.({ status: "failed", models: [] });
  });

  it("reports a saved configuration separately from a failed connection probe", async function () {
    let status: any = {
      enabled: false,
      connections: [
        {
          id: "c1",
          name: "Offline",
          protocol: "ollama",
          baseUrl: "https://offline.example",
          modelId: "fixture",
          queryPrefix: "",
          documentPrefix: "",
        },
      ],
      primaryConnectionId: null,
      fallbackConnectionIds: [],
      pendingScope: null,
      presets: [],
      connectionTests: {},
    };
    const runtime = globalThis as any;
    runtime.addon.hooks.onPrefsEvent = async (type: string, data: any) => {
      if (type === "getEmbeddingPrefsStatus") return status;
      if (type === "saveEmbeddingPrefs") {
        status = { ...status, connections: [data.connection] };
        return {
          ok: true,
          status,
          test: { ok: false, diagnostics: [{ code: "embedding_unavailable" }] },
        };
      }
      return { ok: true };
    };
    const fixture = createPrefsWindow({
      includeEmbeddingPreferencesControls: true,
    });
    await registerPrefsScripts(fixture.window);
    await flushTasks();
    const controls = fixture.embeddingPreferences!;
    controls.baseUrl.value = "https://changed-offline.example";
    controls.baseUrl.dispatch("input");
    controls.saveTest.dispatch("command");
    await flushTasks();
    assert.equal(
      status.connections[0].baseUrl,
      "https://changed-offline.example",
    );
    assert.include(controls.status.textContent, "Saved");
    assert.include(controls.status.textContent, "embedding_unavailable");
    assert.equal(controls.baseUrl.value, "https://changed-offline.example");
  });
});
