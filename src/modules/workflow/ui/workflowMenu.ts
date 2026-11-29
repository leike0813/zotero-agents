import { config } from "../../../../package.json";
import {
  readSelectionContext,
  type SelectionContext,
} from "../../selectionContext";
import { createZoteroHostCapabilityBroker } from "../../zoteroHostCapabilityBroker";
import { executeWorkflowFromCurrentSelection } from "./workflowExecute";
import {
  getLoadedWorkflowSourceById,
  getWorkflowRegistryState,
} from "../catalog/workflowRuntime";
import { resolveWorkflowExecutionOptionsPreview } from "../settings/workflowSettings";
import { appendRuntimeLog } from "../../runtimeLogManager";
import { alertWindow } from "../../workflowExecution/feedbackSeam";
import { shouldShowWorkflowNotifications } from "../../workflowExecution/feedbackPolicy";
import {
  buildWorkflowCannotRunMessage,
  buildWorkflowInputCheckFailureMessage,
  localizeWorkflowText as getMenuLabel,
} from "../../workflowExecution/messageFormatter";
import { getVisibleLoadedWorkflowEntries } from "../catalog/workflowVisibility";
import type { LoadedWorkflow } from "../../../workflows/types";
import { canWorkflowRunWithoutSelection } from "../../../workflows/triggerPolicy";
import {
  compareWorkflowDisplayOrder,
  isCoreWorkflow,
  localizeWorkflowLabel,
} from "../../../workflows/localization";
import { evaluateWorkflowSelection } from "../../../workflows/workflowInputPlanning";

const ROOT_MENU_ID = `${config.addonRef}-workflows-menu`;
const ROOT_POPUP_ID = `${config.addonRef}-workflows-popup`;
const MENU_ICON_URI = `chrome://${config.addonRef}/content/icons/icon_play_32.png`;

export type WorkflowActionPopupBuildOptions = {
  includeSkillRunnerSidebarItem?: boolean;
  includeSynthesisWorkbenchItem?: boolean;
  includeWorkspaceItem?: boolean;
};

function unknownFailureReason() {
  return getMenuLabel("workflow-execute-unknown-error", "unknown error");
}

function recordMenuFailure(
  input: Omit<Parameters<typeof appendRuntimeLog>[0], "level" | "scope">,
) {
  try {
    appendRuntimeLog({ level: "error", scope: "workflow-trigger", ...input });
  } catch {
    // A failure while recording diagnostics must not prevent safe feedback.
  }
}

function getItemMenuPopup(win: _ZoteroTypes.MainWindow) {
  return win.document.getElementById("zotero-itemmenu") as XULElement | null;
}

function clearPopupChildren(popup: XULElement) {
  while (popup.firstChild) {
    popup.removeChild(popup.firstChild);
  }
}

function appendDisabledItem(
  win: _ZoteroTypes.MainWindow,
  popup: XULElement,
  label: string,
) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute("label", label);
  item.setAttribute("disabled", "true");
  popup.appendChild(item);
}

function appendWorkspaceItem(win: _ZoteroTypes.MainWindow, popup: XULElement) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute(
    "label",
    getMenuLabel(
      "menu-workflows-open-workspace",
      "Open Dashboard / Synthesis Workspace",
    ),
  );
  item.addEventListener("command", () => {
    void addon.hooks.onPrefsEvent("openDashboard", { window: win });
  });
  popup.appendChild(item);
}

function appendAssistantSidebarItem(
  win: _ZoteroTypes.MainWindow,
  popup: XULElement,
) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute(
    "label",
    getMenuLabel("menu-workflows-open-assistant-sidebar", "Open Sidebar"),
  );
  item.addEventListener("command", () => {
    void addon.hooks.onPrefsEvent("openSkillRunnerSidebar", { window: win });
  });
  popup.appendChild(item);
}

function appendHelpItem(win: _ZoteroTypes.MainWindow, popup: XULElement) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute(
    "label",
    getMenuLabel("menu-workflows-open-help", "Open Help"),
  );
  item.addEventListener("command", () => {
    void addon.hooks.onPrefsEvent("openHelpCenter", { window: win });
  });
  popup.appendChild(item);
}

function appendOnlineDocsItem(win: _ZoteroTypes.MainWindow, popup: XULElement) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute(
    "label",
    getMenuLabel("menu-workflows-open-online-docs", "Open Online Docs"),
  );
  item.addEventListener("command", () => {
    void addon.hooks.onPrefsEvent("openOnlineDocs", { window: win });
  });
  popup.appendChild(item);
}

function appendMenuSeparator(win: _ZoteroTypes.MainWindow, popup: XULElement) {
  const separator = win.document.createXULElement("menuseparator");
  popup.appendChild(separator);
}

function shouldShowInstallOfficialPackageItem() {
  const state = getWorkflowRegistryState();
  return state.loadedFromOfficial.workflows.length === 0;
}

function appendInstallOfficialPackageItem(
  win: _ZoteroTypes.MainWindow,
  popup: XULElement,
) {
  const item = win.document.createXULElement("menuitem");
  item.setAttribute(
    "label",
    getMenuLabel(
      "menu-workflows-install-official-package",
      "📦 Install Official Workflow Package",
    ),
  );
  item.setAttribute("style", "font-weight: 700;");
  item.addEventListener("command", () => {
    item.setAttribute("disabled", "true");
    void (async () => {
      try {
        const result = (await addon.hooks.onPrefsEvent(
          "installContentPackage",
          {
            window: win,
            source: "workflow-menu",
          },
        )) as { ok?: boolean; code?: string; message?: string } | undefined;
        if (result?.ok) {
          alertWindow(
            win,
            getMenuLabel(
              "menu-workflows-install-official-success",
              "Official workflow package installed.",
            ),
          );
          return;
        }
        recordMenuFailure({
          stage: "workflow-menu-install-failed",
          message: "official workflow package installation failed",
          details: { code: result?.code },
          error: result?.message,
        });
      } catch (error) {
        recordMenuFailure({
          stage: "workflow-menu-install-failed",
          message: "official workflow package installation failed",
          error,
        });
      }
      item.removeAttribute("disabled");
      const reason = unknownFailureReason();
      alertWindow(
        win,
        getMenuLabel(
          "menu-workflows-install-official-failed",
          `Official workflow package install failed: ${reason}`,
          { reason },
        ),
      );
    })();
  });
  popup.appendChild(item);
}

function resolveDisabledReason(reasonCode?: string) {
  switch (reasonCode) {
    case "no-selection":
      return getMenuLabel("menu-workflow-no-selection", "no selection");
    case "mixed-selection-not-allowed":
    case "selection-count-parents":
    case "selection-count-attachments":
    case "selection-count-notes":
    case "selection-count-children":
    case "selection-count-total":
    case "candidate-count":
    case "no-valid-input-units":
      return getMenuLabel("menu-workflow-no-valid-input", "no valid input");
    default:
      return unknownFailureReason();
  }
}

export async function triggerWorkflowFromUnifiedEntry(args: {
  win: _ZoteroTypes.MainWindow;
  workflow: LoadedWorkflow;
  source?: string;
}) {
  try {
    await executeWorkflowFromCurrentSelection({
      win: args.win,
      workflow: args.workflow,
      requireSettingsGate: true,
    });
  } catch (error) {
    recordMenuFailure({
      workflowId: args.workflow.manifest.id,
      providerId: String(args.workflow.manifest.provider || "").trim(),
      stage: "menu-trigger-failed",
      message: "workflow menu trigger failed before execution completed",
      details: {
        workflowSource: getLoadedWorkflowSourceById(args.workflow.manifest.id),
        triggerSource: args.source || "workflow-menu",
      },
      error,
    });
    if (shouldShowWorkflowNotifications(args.workflow.manifest)) {
      alertWindow(
        args.win,
        buildWorkflowCannotRunMessage({
          workflowLabel: localizeWorkflowLabel(args.workflow),
          reason: buildWorkflowInputCheckFailureMessage(),
        }),
      );
    }
  }
}

export async function rebuildWorkflowActionPopup(
  win: _ZoteroTypes.MainWindow,
  popup: XULElement,
  options?: WorkflowActionPopupBuildOptions,
) {
  const includeWorkspaceItem = options?.includeWorkspaceItem !== false;
  const includeSkillRunnerSidebarItem =
    options?.includeSkillRunnerSidebarItem !== false;
  clearPopupChildren(popup);
  const workflows = [...getVisibleLoadedWorkflowEntries()].sort(
    compareWorkflowDisplayOrder,
  );
  if (includeWorkspaceItem) {
    appendWorkspaceItem(win, popup);
  }
  if (includeSkillRunnerSidebarItem) {
    appendAssistantSidebarItem(win, popup);
  }
  if (includeWorkspaceItem || includeSkillRunnerSidebarItem) {
    appendHelpItem(win, popup);
    appendOnlineDocsItem(win, popup);
  }
  if (includeWorkspaceItem || includeSkillRunnerSidebarItem) {
    appendMenuSeparator(win, popup);
  }
  if (shouldShowInstallOfficialPackageItem()) {
    appendInstallOfficialPackageItem(win, popup);
    appendMenuSeparator(win, popup);
  }
  if (workflows.length === 0) {
    appendDisabledItem(
      win,
      popup,
      getMenuLabel("menu-workflows-empty", "No workflows loaded"),
    );
    return;
  }

  let selectionContext: SelectionContext | undefined;
  try {
    selectionContext = await readSelectionContext(
      createZoteroHostCapabilityBroker(() => win),
    );
  } catch (error) {
    recordMenuFailure({
      stage: "workflow-menu-selection-read-failed",
      message: "workflow menu selection read failed",
      error,
    });
  }
  const selectedItemCount = selectionContext?.items.length ?? 0;
  let previousWasCore = false;
  for (const workflow of workflows) {
    const currentIsCore = isCoreWorkflow(workflow);
    if (previousWasCore && !currentIsCore) {
      appendMenuSeparator(win, popup);
    }
    const menuItem = win.document.createXULElement("menuitem");
    let disabledReason = "";
    if (!selectionContext) {
      disabledReason = buildWorkflowInputCheckFailureMessage();
    } else if (
      selectedItemCount === 0 &&
      !canWorkflowRunWithoutSelection(workflow.manifest)
    ) {
      disabledReason = getMenuLabel(
        "menu-workflow-no-selection",
        "no selection",
      );
    } else if (selectedItemCount <= 1) {
      try {
        const executionOptionsPreview = resolveWorkflowExecutionOptionsPreview({
          workflow,
        });
        const selectionValidation = await evaluateWorkflowSelection({
          workflow,
          selectionContext,
          mode: "menu",
          executionOptions: {
            workflowParams: executionOptionsPreview.workflowParams,
            providerOptions: executionOptionsPreview.providerOptions,
          },
        });
        if (selectionValidation.state === "disabled") {
          disabledReason = resolveDisabledReason(
            selectionValidation.reasonCode,
          );
        }
      } catch (error) {
        recordMenuFailure({
          workflowId: workflow.manifest.id,
          providerId: String(workflow.manifest.provider || "").trim(),
          stage: "workflow-menu-input-check-failed",
          message: "workflow input availability check failed",
          error,
        });
        disabledReason = buildWorkflowInputCheckFailureMessage();
      }
    }

    const workflowLabel = localizeWorkflowLabel(workflow);
    const label = disabledReason
      ? `${workflowLabel} (${disabledReason})`
      : workflowLabel;
    menuItem.setAttribute("label", label);
    if (currentIsCore) {
      menuItem.setAttribute("style", "font-weight: 700;");
    }
    if (disabledReason) {
      menuItem.setAttribute("disabled", "true");
    } else {
      menuItem.addEventListener("command", () => {
        void triggerWorkflowFromUnifiedEntry({
          win,
          workflow,
          source: "workflow-menu",
        });
      });
    }
    popup.appendChild(menuItem);
    previousWasCore = currentIsCore;
  }
}

export function ensureWorkflowMenuForWindow(win: _ZoteroTypes.MainWindow) {
  const itemPopup = getItemMenuPopup(win);
  if (!itemPopup) {
    return;
  }

  const existing = win.document.getElementById(ROOT_MENU_ID);
  if (existing) {
    existing.remove();
  }

  const menu = win.document.createXULElement("menu");
  menu.id = ROOT_MENU_ID;
  menu.setAttribute(
    "label",
    getMenuLabel("menu-workflows-root", "Zotero Agents"),
  );
  menu.setAttribute("class", "menu-iconic");
  menu.setAttribute("image", MENU_ICON_URI);
  const popup = win.document.createXULElement("menupopup") as XULElement;
  popup.id = ROOT_POPUP_ID;
  popup.addEventListener("popupshowing", (event: Event) => {
    if (event.target !== popup) {
      return;
    }
    void rebuildWorkflowActionPopup(win, popup, {
      includeWorkspaceItem: true,
    });
  });
  menu.appendChild(popup);
  itemPopup.appendChild(menu);
}

export function refreshWorkflowMenus() {
  const wins = Zotero.getMainWindows?.() || [];
  for (const win of wins) {
    ensureWorkflowMenuForWindow(win);
  }
}
