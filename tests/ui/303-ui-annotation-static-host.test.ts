import { strict as assert } from "node:assert";
import { JSDOM } from "jsdom";

import {
  actionSignature,
  type AnnotationPageFixtures,
} from "../../src/modules/harness/annotation/fixtureTypes";
import { createAnnotationStaticHost } from "../../src/modules/harness/annotation/staticHost";

function createWindow() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://annotation.invalid/",
  });
  return dom.window as unknown as Window & typeof globalThis;
}

function createFixtures(): AnnotationPageFixtures {
  return {
    surface: "dashboard",
    defaultLocale: "en-US",
    locales: {
      "en-US": {
        surface: "dashboard",
        locale: "en-US",
        initial: [{ type: "dashboard:init", payload: { locale: "en-US" } }],
        responses: {
          [actionSignature("message", "ready", {
            type: "ready",
            payload: null,
          })]: {
            messages: [
              { type: "dashboard:snapshot", payload: { tabs: ["home"] } },
            ],
          },
          [actionSignature("bridge", "select-tab", { tab: "workflows" })]: {
            result: { ok: true, tab: "workflows" },
            messages: [
              { type: "dashboard:snapshot", payload: { tabs: ["workflows"] } },
            ],
          },
        },
      },
      "zh-CN": {
        surface: "dashboard",
        locale: "zh-CN",
        initial: [{ type: "dashboard:init", payload: { locale: "zh-CN" } }],
        responses: {},
      },
    },
  };
}

describe("annotation static host", () => {
  it("delivers initial host messages through the page window", async () => {
    const win = createWindow();
    const received: unknown[] = [];
    win.addEventListener("message", (event) => {
      received.push((event as MessageEvent).data);
    });
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
    });
    host.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(received, [
      { type: "dashboard:init", payload: { locale: "en-US" } },
    ]);
    host.stop();
  });

  it("consumes page-to-host messages and replays recorded responses", () => {
    const win = createWindow();
    const emitted: unknown[] = [];
    const pageSeen: unknown[] = [];
    win.addEventListener("message", (event) => {
      pageSeen.push((event as MessageEvent).data);
    });
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    win.postMessage({ type: "ready", payload: null }, "*");
    assert.deepEqual(emitted, [
      { type: "dashboard:snapshot", payload: { tabs: ["home"] } },
    ]);
    assert.deepEqual(pageSeen, []);
    assert.equal(host.actionLog().at(-1)?.outcome, "replayed");
    host.stop();
  });

  it("keeps sibling envelope fields in the action signature", () => {
    const win = createWindow();
    const fixtures = createFixtures();
    fixtures.locales["en-US"].responses[
      actionSignature("message", "dashboard:action", {
        type: "dashboard:action",
        action: "ready",
        payload: {},
      })
    ] = {
      messages: [{ type: "dashboard:init", payload: { tabs: ["home"] } }],
    };
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures,
      window: win,
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    win.postMessage(
      { type: "dashboard:action", action: "ready", payload: {} },
      "*",
    );
    assert.deepEqual(emitted, [
      { type: "dashboard:init", payload: { tabs: ["home"] } },
    ]);
    win.postMessage(
      { type: "dashboard:action", action: "select-tab", payload: {} },
      "*",
    );
    assert.equal(host.actionLog().at(-1)?.outcome, "unavailable");
    host.stop();
  });

  it("returns recorded bridge results and installs bridge objects", () => {
    const win = createWindow();
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      bridges: [
        { key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" },
      ],
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    const bridge = (
      win as unknown as Record<
        string,
        {
          postMessage: (action: string, payload?: unknown) => unknown;
        }
      >
    )["__zoteroSkillsWorkspaceBridge"];
    assert.equal(typeof bridge.postMessage, "function");
    assert.deepEqual(bridge.postMessage("select-tab", { tab: "workflows" }), {
      ok: true,
      tab: "workflows",
    });
    assert.deepEqual(emitted, [
      { type: "dashboard:snapshot", payload: { tabs: ["workflows"] } },
    ]);
    host.stop();
  });

  it("supports sendAction bridges used by assistant child panels", () => {
    const win = createWindow();
    const fixtures = createFixtures();
    fixtures.locales["en-US"].responses[
      actionSignature("bridge", "reply", {
        action: "reply",
        actionId: "a1",
        text: "hi",
      })
    ] = { result: { ok: true, actionId: "a1" }, messages: [] };
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures,
      window: win,
      bridges: [
        { key: "__zsAssistantWorkspaceAcpBridge", method: "sendAction" },
      ],
      postMessage: () => undefined,
    });
    host.start();
    const bridge = (
      win as unknown as Record<
        string,
        {
          sendAction: (envelope: unknown) => unknown;
        }
      >
    )["__zsAssistantWorkspaceAcpBridge"];
    assert.deepEqual(
      bridge.sendAction({ action: "reply", actionId: "a1", text: "hi" }),
      { ok: true, actionId: "a1" },
    );
    host.stop();
  });

  it("replays a recorded envelope when the page uses the bridge", () => {
    const win = createWindow();
    const fixtures = createFixtures();
    fixtures.locales["en-US"].responses[
      actionSignature("message", "synthesis:action", {
        type: "synthesis:action",
        action: "ready",
        payload: {},
      })
    ] = {
      messages: [{ type: "synthesis:init", payload: { tabs: ["index"] } }],
    };
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "synthesis",
      fixtures,
      window: win,
      bridges: [
        {
          key: "__zoteroSkillsSynthesisWorkbenchBridge",
          method: "postMessage",
        },
      ],
      messageTypes: ["synthesis:action"],
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    const bridge = (
      win as unknown as Record<
        string,
        { postMessage: (action: string, payload?: unknown) => unknown }
      >
    )["__zoteroSkillsSynthesisWorkbenchBridge"];

    assert.deepEqual(bridge.postMessage("ready"), { ok: true });
    assert.deepEqual(emitted, [
      { type: "synthesis:init", payload: { tabs: ["index"] } },
    ]);
    assert.equal(host.actionLog().at(-1)?.outcome, "replayed");
    host.stop();
  });

  it("replays a recorded bridge answer when the page posts an envelope", () => {
    const win = createWindow();
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      messageTypes: ["dashboard:action"],
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    win.postMessage(
      {
        type: "dashboard:action",
        action: "select-tab",
        payload: { tab: "workflows" },
      },
      "*",
    );

    assert.deepEqual(emitted, [
      { type: "dashboard:snapshot", payload: { tabs: ["workflows"] } },
    ]);
    assert.equal(host.actionLog().at(-1)?.outcome, "replayed");
    host.stop();
  });

  it("records unavailable actions without emitting messages", () => {
    const win = createWindow();
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      bridges: [
        { key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" },
      ],
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    const bridge = (
      win as unknown as Record<
        string,
        {
          postMessage: (action: string, payload?: unknown) => unknown;
        }
      >
    )["__zoteroSkillsWorkspaceBridge"];
    assert.deepEqual(bridge.postMessage("run-workflow", { id: "x" }), {
      ok: false,
      error: "annotation-fixture-unavailable",
    });
    win.postMessage(
      { type: "dashboard:action", payload: { action: "x" } },
      "*",
    );
    assert.deepEqual(emitted, []);
    const log = host.actionLog();
    assert.equal(log.length, 2);
    assert.deepEqual(
      log.map((entry) => entry.outcome),
      ["unavailable", "unavailable"],
    );
    assert.equal(new Set(log.map((entry) => entry.id)).size, 2);
    assert.equal(log[0].surface, "dashboard");
    host.stop();
  });

  it("switches locale and re-delivers initial messages", () => {
    const win = createWindow();
    const emitted: unknown[] = [];
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      postMessage: (message) => emitted.push(message),
    });
    host.start();
    emitted.length = 0;
    assert.equal(host.setLocale("zh-CN"), true);
    assert.equal(host.locale(), "zh-CN");
    assert.deepEqual(emitted, [
      { type: "dashboard:init", payload: { locale: "zh-CN" } },
    ]);
    assert.equal(host.setLocale("fr-FR"), false);
    assert.equal(host.locale(), "zh-CN");
    host.stop();
  });

  it("restores the page window on stop", () => {
    const win = createWindow();
    const original = win.postMessage;
    const host = createAnnotationStaticHost({
      surface: "dashboard",
      fixtures: createFixtures(),
      window: win,
      bridges: [
        { key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" },
      ],
      postMessage: () => undefined,
    });
    host.start();
    assert.notEqual(win.postMessage, original);
    host.stop();
    assert.equal(win.postMessage, original);
    assert.equal(
      (win as unknown as Record<string, unknown>).__zoteroSkillsWorkspaceBridge,
      undefined,
    );
  });
});
