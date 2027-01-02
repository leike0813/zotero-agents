import {
  openAssistantWorkspaceSidebar,
  toggleAssistantWorkspaceSidebar,
} from "../../src/modules/assistant/workspace/assistantWorkspaceSidebar";
import { listRuntimeLogs } from "../../src/modules/runtimeLogManager";
import { assert } from "chai";
import { config } from "../../package.json";
import { JSDOM } from "jsdom";
import hooks, { ensureWorkflowRegistryAndMenu } from "../../src/hooks";
import { getWorkflowRegistryState } from "../../src/modules/workflow/catalog/workflowRuntime";
import { joinPath, mkTempDir, workflowsPath } from "./workflow-test-utils";

type Listener = (event: Record<string, unknown>) => void;

class FakeXULElement {
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Listener[]>();
  private _id = "";

  public parentNode: FakeXULElement | null = null;
  public children: FakeXULElement[] = [];

  constructor(private readonly owner: FakeDocument) {}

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
  }

  getAttribute(name: string) {
    return this.attrs.get(name) || null;
  }

  addEventListener(type: string, listener: Listener) {
    const existing = this.listeners.get(type) || [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  dispatch(type: string) {
    const listeners = this.listeners.get(type) || [];
    const event = {
      type,
      target: this,
    };
    for (const listener of listeners) {
      listener(event);
    }
  }
}

class FakeDocument {
  private elements = new Map<string, FakeXULElement>();

  createXULElement() {
    return new FakeXULElement(this);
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
}

function createMainWindow() {
  const document = new FakeDocument();
  const itemMenu = document.createXULElement();
  itemMenu.id = "zotero-itemmenu";
  return {
    document,
    ZoteroPane: {
      getSelectedItems: () => [],
    },
  } as unknown as _ZoteroTypes.MainWindow;
}

function createMainWindowWithoutMenu() {
  const document = new FakeDocument();
  return {
    document,
    ZoteroPane: {
      getSelectedItems: () => [],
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

describe("startup workflow scan + menu init", function () {
  const workflowDirPrefKey = `${config.prefsPrefix}.workflowDir`;

  let prevAddon: unknown;
  let prevWorkflowDirPref: unknown;
  let prevDataDirectory: unknown;
  let prevTestWorkflowDirEnv: string | undefined;
  let prevDevContentRootEnv: string | undefined;
  let prevDisableWorkflowDirOverride: boolean | undefined;

  beforeEach(function () {
    const runtime = globalThis as { addon?: unknown };
    prevAddon = runtime.addon;
    runtime.addon = {
      data: {
        config,
      },
    };

    prevWorkflowDirPref = Zotero.Prefs.get(workflowDirPrefKey, true);
    Zotero.Prefs.clear(workflowDirPrefKey, true);

    prevDataDirectory = (Zotero as unknown as { DataDirectory?: unknown })
      .DataDirectory;
    prevTestWorkflowDirEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env?.ZOTERO_TEST_WORKFLOW_DIR;
    prevDevContentRootEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env?.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
    prevDisableWorkflowDirOverride = (
      globalThis as {
        __zoteroSkillsDisableWorkflowDirOverride?: boolean;
      }
    ).__zoteroSkillsDisableWorkflowDirOverride;
  });

  afterEach(function () {
    if (typeof prevWorkflowDirPref === "undefined") {
      Zotero.Prefs.clear(workflowDirPrefKey, true);
    } else {
      Zotero.Prefs.set(workflowDirPrefKey, prevWorkflowDirPref, true);
    }

    const runtime = globalThis as { addon?: unknown };
    runtime.addon = prevAddon;

    const zoteroRuntime = Zotero as unknown as { DataDirectory?: unknown };
    zoteroRuntime.DataDirectory = prevDataDirectory as
      | { dir?: string }
      | undefined;

    const processEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    if (processEnv) {
      if (typeof prevTestWorkflowDirEnv === "undefined") {
        delete processEnv.ZOTERO_TEST_WORKFLOW_DIR;
      } else {
        processEnv.ZOTERO_TEST_WORKFLOW_DIR = prevTestWorkflowDirEnv;
      }
      if (typeof prevDevContentRootEnv === "undefined") {
        delete processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
      } else {
        processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT = prevDevContentRootEnv;
      }
    }
    (
      globalThis as {
        __zoteroSkillsDisableWorkflowDirOverride?: boolean;
      }
    ).__zoteroSkillsDisableWorkflowDirOverride = prevDisableWorkflowDirOverride;
  });

  it("scans default data-directory workflow path once and still initializes menu when no workflows are found", async function () {
    const processEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    if (processEnv) {
      delete processEnv.ZOTERO_TEST_WORKFLOW_DIR;
      delete processEnv.ZOTERO_AGENTS_CONTENT_DEV_ROOT;
    }

    const dataDir = await mkTempDir("zotero-skills-startup-empty");
    (Zotero as unknown as { DataDirectory?: { dir?: string } }).DataDirectory =
      {
        dir: dataDir,
      };
    (
      globalThis as {
        __zoteroSkillsDisableWorkflowDirOverride?: boolean;
      }
    ).__zoteroSkillsDisableWorkflowDirOverride = true;

    const win = createMainWindow();
    await ensureWorkflowRegistryAndMenu(win);

    const state = getWorkflowRegistryState();
    const expectedDir = joinPath(
      dataDir,
      "zotero-agents",
      "content",
      "user",
      "workflows",
    );
    assert.equal(state.workflowsDir, expectedDir);
    assert.isUndefined(Zotero.Prefs.get(workflowDirPrefKey, true));
    assert.lengthOf(state.loaded.workflows, 0);
    assert.isAtLeast(state.loaded.errors.length, 1);

    const menu = win.document.getElementById(
      `${config.addonRef}-workflows-menu`,
    ) as FakeXULElement | null;
    const popup = win.document.getElementById(
      `${config.addonRef}-workflows-popup`,
    ) as FakeXULElement | null;
    assert.isOk(menu);
    assert.isOk(popup);

    popup!.dispatch("popupshowing");
    await flushTasks();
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
    assert.equal(popup!.children[1].getAttribute("disabled"), null);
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
    assert.equal(popup!.children[4].getAttribute("label"), null);
    assertMenuLabel(
      popup!.children[5].getAttribute("label"),
      ["📦 Install Official Workflow Package", "📦 安装官方 Workflow 包"],
      "install official package label",
    );
    assert.equal(popup!.children[6].getAttribute("label"), null);
    assert.equal(popup!.children[7].getAttribute("disabled"), "true");
    assertMenuLabel(
      popup!.children[7].getAttribute("label"),
      ["No workflows loaded", "未加载任何 Workflow"],
      "empty label",
    );
  });

  it("mounts healthy library views around a failed view and cleans up only the unloaded view", async function () {
    const dom = new JSDOM('<body><div id="zotero-itemmenu"></div></body>');
    const win = dom.window as any;
    const doc = win.document;
    doc.body.insertAdjacentHTML(
      "beforeend",
      '<div id="zotero-context-pane"><div id="zotero-context-pane-inner"></div><div id="zotero-context-pane-sidenav"></div></div>',
    );
    win.ZoteroContextPane = { collapsed: true };
    doc.createXULElement = (tag: string) =>
      doc.createElement(tag === "browser" ? "iframe" : tag);
    const views = ["a", "b", "c"].map((tabID) => {
      const root = doc.createElement("section");
      root.innerHTML =
        '<div class="zotero-items-toolbar"></div><div class="zotero-items-splitter"></div><div class="zotero-item-pane" collapsed=""><div class="zotero-item-pane-content"></div><div id="zotero-view-item-sidenav"></div></div>';
      doc.body.appendChild(root);
      return {
        tabID,
        loaded: true,
        root,
        getElement(id: string) {
          if (tabID === "b") throw new Error("view unavailable");
          return root.querySelector("." + id);
        },
      };
    });
    win.ZoteroPane = { libraryViews: views, libraryView: views[0] };
    win.Zotero_Tabs = {
      selectedIsLibrary: true,
      selectedID: "a",
      windowID: "window-1",
    };
    const register = Zotero.Notifier.registerObserver;
    const unregister = Zotero.Notifier.unregisterObserver;
    let notify: _ZoteroTypes.Notifier.Notify | undefined;
    Zotero.Notifier.registerObserver = (ref, types, id, priority) => {
      if (!types?.includes("tab")) return register(ref, types, id, priority);
      notify = ref.notify;
      return "library-tabs";
    };
    Zotero.Notifier.unregisterObserver = (token) => {
      if (token === "library-tabs") notify = undefined;
      else unregister(token);
    };
    try {
      await hooks.onMainWindowLoad(win);
      await hooks.onLibraryViewLoad(win, views[2]);
      for (const view of [views[0], views[2]]) {
        assert.lengthOf(
          view.root.querySelectorAll(".zs-workspace-toolbar-button"),
          1,
        );
        assert.lengthOf(
          view.root.querySelectorAll(".zs-assistant-sidebar-button"),
          1,
          view.tabID,
        );
      }
      assert.isTrue(
        listRuntimeLogs().some(
          (entry) =>
            entry.stage === "library_view_mount_failed" &&
            entry.details?.tabId === "b",
        ),
      );
      assert.isTrue(
        await openAssistantWorkspaceSidebar({ window: win, tab: "acp-skills" }),
      );
      const shell = views[0].root.querySelector("[data-zs-assistant-shell]");
      assert.exists(shell);
      win.ZoteroPane.libraryView = views[2];
      win.Zotero_Tabs.selectedID = "c";
      assert.isFunction(notify);
      await notify!("select", "tab", ["c"], { c: { windowID: "window-2" } });
      assert.isTrue(views[0].root.contains(shell));
      await notify!("select", "tab", ["c"], { c: { windowID: "window-1" } });
      assert.isTrue(views[2].root.contains(shell));
      assert.isFalse(
        views[2].getElement("zotero-item-pane").hasAttribute("collapsed"),
      );
      assert.isFalse(
        views[0].getElement("zotero-item-pane-content").hasAttribute("hidden"),
      );
      assert.isTrue(
        await toggleAssistantWorkspaceSidebar({
          window: win,
          target: "reader",
        }),
      );
      assert.isTrue(doc.getElementById("zotero-context-pane").contains(shell));
      assert.isTrue(await toggleAssistantWorkspaceSidebar({ window: win }));
      hooks.onLibraryViewUnload(win, views[0]);
      assert.isTrue(views[2].root.contains(shell));
      assert.isNull(
        views[0].root.querySelector(".zs-assistant-sidebar-button"),
      );
      assert.exists(
        views[2].root.querySelector(".zs-assistant-sidebar-button"),
      );
    } finally {
      await hooks.onMainWindowUnload(win);
      Zotero.Notifier.registerObserver = register;
      Zotero.Notifier.unregisterObserver = unregister;
      dom.window.close();
    }
    assert.isUndefined(notify);
  });

  it("retries menu initialization when item menu appears late", async function () {
    const processEnv = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    if (processEnv) {
      processEnv.ZOTERO_TEST_WORKFLOW_DIR = workflowsPath();
    }

    const win = createMainWindowWithoutMenu();
    setTimeout(() => {
      const itemMenu = (
        win.document as unknown as FakeDocument
      ).createXULElement();
      itemMenu.id = "zotero-itemmenu";
    }, 2);

    await ensureWorkflowRegistryAndMenu(win, {
      retryIntervalMs: 1,
      maxMenuRetryAttempts: 40,
    });

    const menu = (win.document as unknown as FakeDocument).getElementById(
      `${config.addonRef}-workflows-menu`,
    ) as FakeXULElement | null;
    assert.isOk(menu);
  });
});
