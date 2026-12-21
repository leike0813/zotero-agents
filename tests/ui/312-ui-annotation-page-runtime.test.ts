import { strict as assert } from "node:assert";
import { JSDOM } from "jsdom";

import { bootstrapAnnotationPage } from "../../src/modules/harness/annotation/annotationPage";
import {
  actionSignature,
  type AnnotationPageFixtures,
} from "../../src/modules/harness/annotation/fixtureTypes";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function createWindow(body: string) {
  const dom = new JSDOM(`<!doctype html><html><body>${body}</body></html>`, {
    url: "https://annotation.invalid/",
  });
  return dom.window as unknown as Window & typeof globalThis;
}

function parentFixtures(): AnnotationPageFixtures {
  return {
    surface: "workspace",
    defaultLocale: "en-US",
    locales: {
      "en-US": {
        surface: "workspace",
        locale: "en-US",
        initial: [{ type: "workspace:init", payload: { view: "dashboard" } }],
        responses: {
          [actionSignature("bridge", "select-view", { view: "synthesis" })]: {
            result: { ok: true },
            messages: [
              { type: "workspace:snapshot", payload: { view: "synthesis" } },
            ],
          },
        },
      },
      "zh-CN": {
        surface: "workspace",
        locale: "zh-CN",
        initial: [{ type: "workspace:init", payload: { view: "dashboard" } }],
        responses: {},
      },
    },
  };
}

function childFixtures(): AnnotationPageFixtures {
  return {
    surface: "dashboard",
    defaultLocale: "en-US",
    locales: {
      "en-US": {
        surface: "dashboard",
        locale: "en-US",
        initial: [{ type: "dashboard:init", payload: { from: "initial" } }],
        responses: {
          [actionSignature("message", "dashboard:action", {
            type: "dashboard:action",
            action: "ready",
            payload: {},
          })]: {
            messages: [{ type: "dashboard:snapshot", payload: { tabs: [] } }],
          },
          [actionSignature("bridge", "select-tab", { tab: "workflows" })]: {
            result: { ok: true, tab: "workflows" },
            messages: [],
          },
        },
      },
      "zh-CN": {
        surface: "dashboard",
        locale: "zh-CN",
        initial: [{ type: "dashboard:init", payload: { from: "initial" } }],
        responses: {},
      },
    },
  };
}

describe("annotation page runtime", () => {
  it("stamps anchors and collects identities and source locations without a host", () => {
    const win = createWindow(
      '<main id="app"><section data-role="panel">' +
        '<button data-tab="home" data-zs-src="src/a.ts:12:6">Home</button>' +
        "</section></main>",
    );
    const original = win.postMessage;
    const api = bootstrapAnnotationPage(
      {
        surface: "dashboard",
        fixtures: childFixtures(),
        namespace: "ns",
        selfHost: false,
      },
      win,
    );
    assert.equal(api.host, null);
    assert.equal(win.postMessage, original);

    const { identities, sourceMap } = api.collect();
    const anchors = Object.keys(identities);
    assert.ok(anchors.length >= 3);
    for (const uuid of Object.values(identities)) {
      assert.match(uuid, UUID_PATTERN);
    }
    const buttonAnchor = anchors.find((anchor) => anchor.includes("button"));
    assert.ok(buttonAnchor);
    assert.equal(sourceMap[buttonAnchor].precision, "exact");
    assert.deepEqual(sourceMap[buttonAnchor].location, {
      file: "src/a.ts",
      line: 12,
      column: 6,
    });
    api.stop();
  });

  it("derives the same identities for the same markup and namespace", () => {
    const markup =
      '<main id="app"><button data-tab="home">Home</button></main>';
    const first = bootstrapAnnotationPage(
      {
        surface: "dashboard",
        fixtures: childFixtures(),
        namespace: "ns",
        selfHost: false,
      },
      createWindow(markup),
    );
    const second = bootstrapAnnotationPage(
      {
        surface: "dashboard",
        fixtures: childFixtures(),
        namespace: "ns",
        selfHost: false,
      },
      createWindow(markup),
    );
    assert.deepEqual(first.collect().identities, second.collect().identities);
    first.stop();
    second.stop();
  });

  it("mounts a child surface on its trigger action and routes child traffic to it", async () => {
    const win = createWindow(
      '<div id="app"></div><div id="dashboard-mount"></div>',
    );
    const parentSeen: Array<{ type?: unknown }> = [];
    win.addEventListener("message", (event) => {
      parentSeen.push((event as MessageEvent).data);
    });
    const api = bootstrapAnnotationPage(
      {
        surface: "workspace",
        fixtures: parentFixtures(),
        namespace: "ns",
        bridges: [
          { key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" },
        ],
        children: [
          {
            id: "dashboard",
            fixtures: childFixtures(),
            bridges: [
              {
                key: "__zoteroSkillsSynthesisWorkbenchBridge",
                method: "postMessage",
              },
            ],
            messageTypes: ["dashboard:action"],
            mount: {
              mountId: "dashboard-mount",
              src: "../dashboard/index.html?zs-annotation-embedded=1",
              on: ["dashboard-mount-ready"],
            },
          },
        ],
      },
      win,
    );
    assert.ok(api.host);

    const bridge = (
      win as unknown as Record<
        string,
        { postMessage: (action: string, payload?: unknown) => unknown }
      >
    ).__zoteroSkillsWorkspaceBridge;
    assert.deepEqual(bridge.postMessage("select-view", { view: "synthesis" }), {
      ok: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(
      parentSeen.some((message) => message.type === "workspace:snapshot"),
    );

    bridge.postMessage("dashboard-mount-ready", {});
    const frame = win.document.querySelector(
      "#dashboard-mount iframe",
    ) as HTMLIFrameElement | null;
    assert.ok(frame);
    assert.equal(
      frame.getAttribute("src"),
      "../dashboard/index.html?zs-annotation-embedded=1",
    );

    const childWindow = frame.contentWindow as
      | (Window & typeof globalThis)
      | null;
    assert.ok(childWindow);
    const childSeen: Array<{ type?: unknown }> = [];
    childWindow.postMessage = ((message: { type?: unknown }) => {
      childSeen.push(message);
    }) as typeof childWindow.postMessage;

    frame.dispatchEvent(new win.Event("load"));
    assert.ok(childSeen.some((message) => message.type === "dashboard:init"));

    win.postMessage(
      { type: "dashboard:action", action: "ready", payload: {} },
      "*",
    );
    assert.ok(
      childSeen.some((message) => message.type === "dashboard:snapshot"),
    );

    const childBridge = (
      childWindow as unknown as Record<
        string,
        { postMessage: (action: string, payload?: unknown) => unknown }
      >
    ).__zoteroSkillsSynthesisWorkbenchBridge;
    assert.deepEqual(
      childBridge.postMessage("select-tab", { tab: "workflows" }),
      {
        ok: true,
        tab: "workflows",
      },
    );

    const log = api.host.actionLog();
    assert.ok(log.some((entry) => entry.surface === "dashboard"));
    api.stop();
    assert.equal(win.document.querySelector("#dashboard-mount iframe"), null);
  });

  it("routes child traffic for frames that already exist in the markup", () => {
    const win = createWindow('<iframe id="child" src="./child.html"></iframe>');
    const api = bootstrapAnnotationPage(
      {
        surface: "workspace",
        fixtures: parentFixtures(),
        namespace: "ns",
        children: [
          {
            id: "dashboard",
            fixtures: childFixtures(),
            messageTypes: ["dashboard:action"],
            frameSelector: "#child",
          },
        ],
      },
      win,
    );
    const frame = win.document.querySelector("#child") as HTMLIFrameElement;
    const childWindow = frame.contentWindow as
      | (Window & typeof globalThis)
      | null;
    assert.ok(childWindow);
    const childSeen: Array<{ type?: unknown }> = [];
    childWindow.postMessage = ((message: { type?: unknown }) => {
      childSeen.push(message);
    }) as typeof childWindow.postMessage;
    win.postMessage(
      { type: "dashboard:action", action: "ready", payload: {} },
      "*",
    );
    assert.ok(
      childSeen.some((message) => message.type === "dashboard:snapshot"),
    );
    api.stop();
    assert.ok(win.document.querySelector("#child"));
  });

  it("propagates locale switches to hosted children", () => {
    const win = createWindow('<div id="dashboard-mount"></div>');
    const api = bootstrapAnnotationPage(
      {
        surface: "workspace",
        fixtures: parentFixtures(),
        namespace: "ns",
        bridges: [
          { key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" },
        ],
        children: [
          {
            id: "dashboard",
            fixtures: childFixtures(),
            messageTypes: ["dashboard:action"],
            mount: {
              mountId: "dashboard-mount",
              src: "../dashboard/index.html",
              on: ["dashboard-mount-ready"],
            },
          },
        ],
      },
      win,
    );
    const bridge = (
      win as unknown as Record<
        string,
        { postMessage: (action: string, payload?: unknown) => unknown }
      >
    ).__zoteroSkillsWorkspaceBridge;
    bridge.postMessage("dashboard-mount-ready", {});
    const frame = win.document.querySelector(
      "#dashboard-mount iframe",
    ) as HTMLIFrameElement;
    const childWindow = frame.contentWindow as Window & typeof globalThis;
    const childSeen: Array<{ type?: unknown }> = [];
    childWindow.postMessage = ((message: { type?: unknown }) => {
      childSeen.push(message);
    }) as typeof childWindow.postMessage;
    assert.equal(api.host?.setLocale("zh-CN"), true);
    frame.dispatchEvent(new win.Event("load"));
    assert.ok(childSeen.some((message) => message.type === "dashboard:init"));
    api.stop();
  });
});
