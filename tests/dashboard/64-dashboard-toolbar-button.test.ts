import { assert } from "chai";
import { promises as fs } from "fs";
import {
  ensureDashboardToolbarButton,
  removeDashboardToolbarButton,
  updateAssistantToolbarAttention,
} from "../../src/modules/dashboardToolbarButton";

type Listener = (event: Record<string, unknown>) => void;

class FakeXULElement {
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Listener[]>();
  private _id = "";

  public parentNode: FakeXULElement | null = null;
  public children: FakeXULElement[] = [];
  public style = {
    setProperty: () => undefined,
  };

  constructor(
    private readonly owner: FakeDocument,
    public readonly tagName: string,
  ) {}

  get id() {
    return this._id;
  }

  set id(value: string) {
    this._id = value;
    this.attrs.set("id", value);
    this.owner.register(this);
  }

  appendChild(child: FakeXULElement) {
    child.parentNode = this;
    this.children.push(child);
    if (child.id) {
      this.owner.register(child);
    }
    return child;
  }

  insertBefore(child: FakeXULElement, before: FakeXULElement | null) {
    if (!before) {
      return this.appendChild(child);
    }
    const idx = this.children.indexOf(before);
    if (idx < 0) {
      return this.appendChild(child);
    }
    child.parentNode = this;
    this.children.splice(idx, 0, child);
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

  dispatch(type: string, init: Record<string, unknown> = {}) {
    const listeners = this.listeners.get(type) || [];
    const event = {
      type,
      target: this,
      ...init,
    };
    for (const listener of listeners) {
      listener(event);
    }
  }
}

class FakeDocument {
  private elements = new Map<string, FakeXULElement>();

  createXULElement(tagName: string) {
    return new FakeXULElement(this, tagName);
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

describe("dashboard toolbar button", function () {
  it("isolates toolbar actions and attention across live library views", function () {
    const document = new FakeDocument();
    const views = ["a", "b"].map((tabID) => {
      const toolbar = document.createXULElement("hbox");
      return {
        tabID,
        toolbar,
        loaded: true,
        getElement: (id: string) =>
          id === "zotero-items-toolbar" ? toolbar : null,
      };
    });
    const win = { document, ZoteroPane: { libraryViews: views } } as any;
    for (const view of views) {
      ensureDashboardToolbarButton(win, view as any);
      ensureDashboardToolbarButton(win, view as any);
      assert.lengthOf(view.toolbar.children, 3);
    }
    updateAssistantToolbarAttention(win, 2);
    for (const view of views) {
      assert.isTrue(
        view.toolbar.children.some(
          (el) => el.getAttribute("data-attention-count") === "2",
        ),
      );
    }
    removeDashboardToolbarButton(win, views[0] as any);
    assert.lengthOf(views[0].toolbar.children, 0);
    assert.lengthOf(views[1].toolbar.children, 3);
    removeDashboardToolbarButton(win);
    assert.lengthOf(views[1].toolbar.children, 0);
  });

  async function flushTasks() {
    await Promise.resolve();
    await Promise.resolve();
  }

  it("adds button to top toolbar and dispatches openDashboard", async function () {
    const calls: Array<{ type: string; data: unknown }> = [];
    (globalThis as any).addon = {
      hooks: {
        onPrefsEvent: async (type: string, data: unknown) => {
          calls.push({ type, data });
        },
      },
    };

    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-toolbar-item-tree";
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);

    const executeButton = host.children.find(
      (entry) => entry.id === "zotero-skills-tb-execute-workflow",
    );
    const skillRunnerButton = host.children.find(
      (entry) => entry.id === "zotero-skills-tb-skillrunner",
    );
    const dashboardButton = host.children.find(
      (entry) => entry.id === "zotero-skills-tb-dashboard",
    );
    assert.isOk(executeButton);
    assert.isOk(skillRunnerButton);
    assert.isOk(dashboardButton);
    assert.equal(executeButton!.getAttribute("class"), "zotero-tb-button");
    assert.include(
      skillRunnerButton!.getAttribute("class") || "",
      "zotero-tb-button",
    );
    assert.include(
      skillRunnerButton!.getAttribute("image") || "",
      "icon_sidebar_32.png",
    );
    const originalSkillRunnerTooltip =
      skillRunnerButton!.getAttribute("tooltiptext");
    assert.equal(skillRunnerButton!.getAttribute("data-attention"), "false");
    assert.include(
      dashboardButton!.getAttribute("image") || "",
      "icon_workbench_32.png",
    );
    assert.include(
      dashboardButton!.getAttribute("class") || "",
      "zotero-tb-button",
    );
    assert.include(
      dashboardButton!.getAttribute("class") || "",
      "zs-workspace-toolbar-button",
    );

    skillRunnerButton!.dispatch("command");
    assert.lengthOf(calls, 1);
    assert.equal(calls[0].type, "toggleAssistantSidebar");
    assert.deepEqual(calls[0].data, { window: win });

    dashboardButton!.dispatch("command");
    assert.lengthOf(calls, 2);
    assert.equal(calls[1].type, "openDashboard");
    assert.deepEqual(calls[1].data, { window: win });

    updateAssistantToolbarAttention(win, 2);
    assert.equal(skillRunnerButton!.getAttribute("data-attention"), "true");
    assert.equal(skillRunnerButton!.getAttribute("data-attention-count"), "2");
    assert.include(
      skillRunnerButton!.getAttribute("image") || "",
      "icon_sidebar_glow_32.png",
    );
    assert.equal(
      skillRunnerButton!.getAttribute("tooltiptext"),
      originalSkillRunnerTooltip,
    );

    updateAssistantToolbarAttention(win, 0);
    assert.equal(skillRunnerButton!.getAttribute("data-attention"), "false");
    assert.include(
      skillRunnerButton!.getAttribute("image") || "",
      "icon_sidebar_32.png",
    );
  });

  it("labels the dashboard shortcut as the unified workspace entry", async function () {
    const en = await fs.readFile("addon/locale/en-US/addon.ftl", "utf8");
    const zh = await fs.readFile("addon/locale/zh-CN/addon.ftl", "utf8");

    assert.include(
      en,
      "task-dashboard-toolbar-open = Open Zotero Agents Workspace",
    );
    assert.include(
      zh,
      "task-dashboard-toolbar-open = 打开 Zotero Agents 工作区",
    );
  });

  it("does not force the existing workspace tab back to Dashboard", async function () {
    const hooks = await fs.readFile("src/hooks.ts", "utf8");
    const openDashboardStart = hooks.indexOf('case "openDashboard":');
    const openDashboardEnd = hooks.indexOf(
      'case "listDashboardActiveTasksForPopover"',
      openDashboardStart,
    );
    assert.isAtLeast(openDashboardStart, 0);
    assert.isAbove(openDashboardEnd, openDashboardStart);
    const openDashboardBlock = hooks.slice(
      openDashboardStart,
      openDashboardEnd,
    );

    assert.include(openDashboardBlock, "openZoteroSkillsWorkspaceTab");
    assert.notInclude(openDashboardBlock, 'initialView: "dashboard"');
    assert.include(hooks, 'case "openSynthesisWorkbench":');
    assert.include(hooks, 'initialView: "synthesis"');
  });

  it("removes existing toolbar button", function () {
    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-toolbar-item-tree";
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);
    assert.lengthOf(host.children, 3);

    removeDashboardToolbarButton(win);
    assert.lengthOf(host.children, 0);
  });

  it("keeps execute and dashboard before search while skillrunner moves to the right of search when note anchor is missing", function () {
    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-toolbar-item-tree";
    const search = document.createXULElement("toolbarbutton");
    search.id = "zotero-tb-search";
    host.appendChild(search);
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);

    assert.lengthOf(host.children, 4);
    assert.equal(host.children[0].id, "zotero-skills-tb-execute-workflow");
    assert.equal(host.children[1].id, "zotero-skills-tb-dashboard");
    assert.equal(host.children[2].id, "zotero-tb-search");
    assert.equal(host.children[3].id, "zotero-skills-tb-skillrunner");
  });

  it("inserts skillrunner after a nested search container", function () {
    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-toolbar-item-tree";
    const searchWrap = document.createXULElement("hbox");
    searchWrap.id = "zotero-search-wrap";
    const search = document.createXULElement("toolbarbutton");
    search.id = "zotero-tb-search";
    searchWrap.appendChild(search);
    host.appendChild(searchWrap);
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);

    assert.lengthOf(host.children, 4);
    assert.equal(host.children[0].id, "zotero-skills-tb-execute-workflow");
    assert.equal(host.children[1].id, "zotero-skills-tb-dashboard");
    assert.equal(host.children[2].id, "zotero-search-wrap");
    assert.equal(host.children[3].id, "zotero-skills-tb-skillrunner");
  });

  it("prefers zotero-items-toolbar as host to avoid left-edge insertion", function () {
    const document = new FakeDocument();
    const toolbar = document.createXULElement("toolbar");
    toolbar.id = "zotero-toolbar-item-tree";
    const itemsToolbar = document.createXULElement("hbox");
    itemsToolbar.id = "zotero-items-toolbar";
    const search = document.createXULElement("toolbarbutton");
    search.id = "zotero-tb-search";
    itemsToolbar.appendChild(search);
    toolbar.appendChild(itemsToolbar);
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);

    assert.lengthOf(toolbar.children, 1);
    assert.equal(toolbar.children[0].id, "zotero-items-toolbar");
    assert.lengthOf(itemsToolbar.children, 4);
    assert.equal(
      itemsToolbar.children[0].id,
      "zotero-skills-tb-execute-workflow",
    );
    assert.equal(itemsToolbar.children[1].id, "zotero-skills-tb-dashboard");
    assert.equal(itemsToolbar.children[2].id, "zotero-tb-search");
    assert.equal(itemsToolbar.children[3].id, "zotero-skills-tb-skillrunner");
  });

  it("keeps execute after note, dashboard before search, and moves skillrunner after search", function () {
    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-items-toolbar";
    const note = document.createXULElement("toolbarbutton");
    note.id = "zotero-tb-note-add";
    const search = document.createXULElement("toolbarbutton");
    search.id = "zotero-tb-search";
    host.appendChild(note);
    host.appendChild(search);
    const win = {
      document,
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);

    assert.lengthOf(host.children, 5);
    assert.equal(host.children[0].id, "zotero-tb-note-add");
    assert.equal(host.children[1].id, "zotero-skills-tb-execute-workflow");
    assert.equal(host.children[2].id, "zotero-skills-tb-dashboard");
    assert.equal(host.children[3].id, "zotero-tb-search");
    assert.equal(host.children[4].id, "zotero-skills-tb-skillrunner");
  });

  it("rebuilds execute popup without dashboard shortcut and shows official install action before empty item", async function () {
    (globalThis as any).addon = {
      data: {},
      hooks: {
        onPrefsEvent: async () => {},
      },
    };
    const document = new FakeDocument();
    const host = document.createXULElement("hbox");
    host.id = "zotero-items-toolbar";
    const note = document.createXULElement("toolbarbutton");
    note.id = "zotero-tb-note-add";
    host.appendChild(note);
    const win = {
      document,
      ZoteroPane: {
        getSelectedItems: () => [],
      },
    } as unknown as _ZoteroTypes.MainWindow;

    ensureDashboardToolbarButton(win);
    const execute = host.children.find(
      (entry) => entry.id === "zotero-skills-tb-execute-workflow",
    );
    assert.isOk(execute);
    const popup = execute!.children[0];
    assert.isOk(popup);

    popup.dispatch("popupshowing");
    await flushTasks();

    assert.lengthOf(popup.children, 3);
    assert.equal(popup.children[0].getAttribute("disabled"), null);
    assert.match(
      popup.children[0].getAttribute("label") || "",
      /📦.*(Install Official Workflow Package|安装官方 Workflow 包)/,
    );
    assert.equal(popup.children[1].tagName, "menuseparator");
    assert.equal(popup.children[2].getAttribute("disabled"), "true");
    assert.include(
      ["No workflows loaded", "未加载任何 Workflow"],
      popup.children[2].getAttribute("label"),
    );
  });
});
