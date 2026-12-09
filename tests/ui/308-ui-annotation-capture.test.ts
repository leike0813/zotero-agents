import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JSDOM } from "jsdom";

import {
  buildRecorderInitScript,
  captureFixtures,
  RECORDER_EVENT_COUNT_EXPRESSION,
  RECORDER_EVENTS_EXPRESSION,
  RECORDER_INBOUND_COUNT_EXPRESSION,
  RECORDER_START_EXPRESSION,
  RECORDER_STOP_EXPRESSION,
  resolveFixtureRoot,
  type CaptureBrowser,
  type CaptureFrameHandle,
  type CaptureHarness,
  type CapturePageHandle,
} from "../../scripts/ui-annotation/capture";
import type { RecordedFrameEvent } from "../../scripts/ui-annotation/fixtureBuilder";
import type { AnnotationPageFixtures } from "../../src/modules/harness/annotation/fixtureTypes";

type RecorderState = {
  events: RecordedFrameEvent[];
  start: () => void;
  stop: () => void;
};

type RecorderTarget = EventTarget & {
  postMessage: (message: unknown, targetOrigin?: string) => void;
};

type RecorderHost = {
  dom: JSDOM;
  win: Window &
    typeof globalThis & {
      __zsAnnotationRecorder: RecorderState;
      __zoteroSkillsWorkspaceBridge?: unknown;
      __zsAssistantWorkspaceAcpBridge?: unknown;
    };
  parent: RecorderTarget;
  parentCalls: { message: unknown; targetOrigin?: string }[];
};

function createRecorderHost(
  options: {
    bridgeKeys?: string[];
    allowedOutTypes?: string[];
  } = {},
): RecorderHost {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://annotation.invalid/content/dashboard/index.html",
    runScripts: "dangerously",
  });
  const win = dom.window as unknown as RecorderHost["win"];
  // The recorder observes outbound traffic on the receiving window, so the
  // fake targets deliver a message the way a real window does.
  const createTarget = () => {
    const calls: { message: unknown; targetOrigin?: string }[] = [];
    const target = new dom.window.EventTarget() as unknown as RecorderTarget;
    target.postMessage = (message: unknown, targetOrigin?: string) => {
      calls.push({ message, targetOrigin });
      target.dispatchEvent(
        new dom.window.MessageEvent("message", {
          data: message,
          source: win as never,
        }),
      );
    };
    return { target, calls };
  };
  const parentTarget = createTarget();
  Object.defineProperty(win, "parent", {
    value: parentTarget.target,
    configurable: true,
    writable: true,
  });
  const script = dom.window.document.createElement("script");
  script.textContent = buildRecorderInitScript({
    bridgeKeys: options.bridgeKeys ?? [],
    allowedOutTypes: options.allowedOutTypes ?? ["dashboard:action"],
  });
  dom.window.document.head.appendChild(script);
  return {
    dom,
    win,
    parent: parentTarget.target,
    parentCalls: parentTarget.calls,
  };
}

/** A window outside this frame, the way the host window is. */
function hostWindow(): Window {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  return dom.window as unknown as Window;
}

/** A frame this window hosts, the way a shell page hosts its children. */
function hostedFrame(dom: JSDOM): Window {
  const iframe = dom.window.document.createElement("iframe");
  dom.window.document.body.appendChild(iframe);
  return iframe.contentWindow as unknown as Window;
}

/** Normalizes a value recorded inside the jsdom realm for deep comparison. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function dispatchInbound(
  host: RecorderHost,
  data: unknown,
  source: unknown,
): void {
  const event = new host.dom.window.MessageEvent("message", {
    data,
    source: source as never,
  });
  host.win.dispatchEvent(event);
}

describe("annotation recorder init script", () => {
  it("records inbound and outbound traffic from install until stop", () => {
    const host = createRecorderHost();
    const recorder = host.win.__zsAnnotationRecorder;
    const envelope = {
      type: "dashboard:action",
      action: "ready",
      payload: {},
    };

    // Installing the recorder already starts it, so the handshake a frame
    // sends before any driver step is never missed.
    host.parent.postMessage(envelope, "*");
    assert.equal(host.parentCalls.length, 1);
    assert.deepEqual(plain(recorder.events[0]), {
      dir: "out",
      id: 1,
      kind: "message",
      name: "dashboard:action",
      payload: envelope,
    });
    assert.equal(
      recorder.events[0].dir === "out" && recorder.events[0].payload,
      envelope,
    );

    dispatchInbound(
      host,
      { type: "dashboard:init", payload: { locale: "en-US" } },
      hostWindow(),
    );
    assert.deepEqual(plain(recorder.events[1]), {
      dir: "in",
      message: { type: "dashboard:init", payload: { locale: "en-US" } },
    });

    dispatchInbound(host, { type: "self:message" }, host.win);
    assert.equal(recorder.events.length, 2);

    recorder.stop();
    host.parent.postMessage(envelope, "*");
    assert.equal(recorder.events.length, 2);
    assert.equal(host.parentCalls.length, 2);
  });

  it("ignores outbound message types outside the allowed list", () => {
    const host = createRecorderHost();
    host.win.__zsAnnotationRecorder.start();
    host.parent.postMessage({ type: "synthesis:action", action: "ready" }, "*");
    assert.deepEqual(plain(host.win.__zsAnnotationRecorder.events), []);
    host.parent.postMessage({ type: "dashboard:action", action: "ready" }, "*");
    assert.equal(host.win.__zsAnnotationRecorder.events.length, 1);
  });

  it("records bridge actions and their results and restores the bridge", async () => {
    const host = createRecorderHost({
      bridgeKeys: ["__zoteroSkillsWorkspaceBridge"],
    });
    const rawBridge = {
      postMessage: (action: string, payload?: unknown) =>
        Promise.resolve({ ok: true, action, payload }),
    };
    host.win.__zoteroSkillsWorkspaceBridge = rawBridge;
    const recorder = host.win.__zsAnnotationRecorder;
    recorder.start();

    const bridge = host.win.__zoteroSkillsWorkspaceBridge as {
      postMessage: (action: string, payload?: unknown) => Promise<unknown>;
    };
    assert.notEqual(bridge, rawBridge);
    const returned = bridge.postMessage("select-tab", { tab: "workflows" });
    assert.ok(returned instanceof Promise);
    assert.deepEqual(await returned, {
      ok: true,
      action: "select-tab",
      payload: { tab: "workflows" },
    });
    await Promise.resolve();

    assert.deepEqual(plain(recorder.events[0]), {
      dir: "out",
      id: 1,
      kind: "bridge",
      name: "select-tab",
      payload: { tab: "workflows" },
    });
    assert.deepEqual(plain(recorder.events[1]), {
      dir: "result",
      ref: 1,
      value: { ok: true, action: "select-tab", payload: { tab: "workflows" } },
    });

    recorder.stop();
    assert.equal(host.win.__zoteroSkillsWorkspaceBridge, rawBridge);
  });

  it("normalizes sendAction envelopes to the envelope action name", () => {
    const host = createRecorderHost({
      bridgeKeys: ["__zsAssistantWorkspaceAcpBridge"],
    });
    host.win.__zsAssistantWorkspaceAcpBridge = {
      sendAction: (envelope: unknown) => ({ ok: true, envelope }),
    };
    const recorder = host.win.__zsAnnotationRecorder;
    recorder.start();
    const bridge = host.win.__zsAssistantWorkspaceAcpBridge as {
      sendAction: (envelope: unknown) => unknown;
    };
    const envelope = {
      source: "acp-chat",
      action: "send-prompt",
      payload: { text: "hi" },
      actionId: "a1",
    };
    bridge.sendAction(envelope);

    assert.deepEqual(plain(recorder.events[0]), {
      dir: "out",
      id: 1,
      kind: "bridge",
      name: "send-prompt",
      payload: envelope,
    });
    assert.deepEqual(plain(recorder.events[1]), {
      dir: "result",
      ref: 1,
      value: { ok: true, envelope },
    });
  });

  it("collapses one send that arrives several times before an answer", () => {
    const host = createRecorderHost();
    const recorder = host.win.__zsAnnotationRecorder;

    // A page posts one action to parent, top and opener as separate
    // envelopes, so the recorder sees the same send more than once.
    host.parent.postMessage({ type: "dashboard:action", action: "ready" }, "*");
    host.parent.postMessage({ type: "dashboard:action", action: "ready" }, "*");
    assert.equal(host.parentCalls.length, 2);
    assert.equal(recorder.events.length, 1);

    // A host answer ends the window, so a real repeat is recorded again.
    dispatchInbound(
      host,
      { type: "dashboard:init", payload: {} },
      hostWindow(),
    );
    host.parent.postMessage({ type: "dashboard:action", action: "ready" }, "*");
    assert.equal(recorder.events.length, 3);
    assert.deepEqual(plain(recorder.events.map((event) => event.dir)), [
      "out",
      "in",
      "out",
    ]);
  });

  it("ignores traffic a frame hosted by this frame sends", () => {
    const host = createRecorderHost();
    const recorder = host.win.__zsAnnotationRecorder;

    dispatchInbound(
      host,
      { type: "dashboard:action", payload: {} },
      hostedFrame(host.dom),
    );
    assert.deepEqual(plain(recorder.events), []);

    dispatchInbound(
      host,
      { type: "dashboard:init", payload: {} },
      hostWindow(),
    );
    assert.equal(recorder.events.length, 1);
  });

  it("installs in every frame and keeps a second install idempotent", () => {
    // A child frame starts on about:blank, so the init script cannot pick a
    // frame by path; every frame installs and the driver reads the target.
    const host = createRecorderHost();
    const recorder = host.win.__zsAnnotationRecorder;
    assert.ok(recorder);

    const script = host.dom.window.document.createElement("script");
    script.textContent = buildRecorderInitScript({
      bridgeKeys: [],
      allowedOutTypes: ["dashboard:action"],
    });
    host.dom.window.document.head.appendChild(script);
    assert.equal(host.win.__zsAnnotationRecorder, recorder);
  });
});

type FakeFrameOptions = {
  suffix: string;
  events: RecordedFrameEvent[];
};

function createFakeFrame(options: FakeFrameOptions): CaptureFrameHandle {
  return {
    url: () => `https://annotation.invalid/content/${options.suffix}`,
    evaluate: async <T>(fn: string): Promise<T> => {
      if (fn === RECORDER_EVENTS_EXPRESSION) {
        return options.events as unknown as T;
      }
      if (fn === RECORDER_EVENT_COUNT_EXPRESSION) {
        return options.events.length as unknown as T;
      }
      if (fn === RECORDER_INBOUND_COUNT_EXPRESSION) {
        return options.events.filter((event) => event.dir === "in")
          .length as unknown as T;
      }
      if (fn === RECORDER_START_EXPRESSION || fn === RECORDER_STOP_EXPRESSION) {
        return undefined as unknown as T;
      }
      return undefined as unknown as T;
    },
    click: async () => undefined,
    clickAll: async () => 0,
    waitForTimeout: async () => undefined,
  };
}

function createFakeBrowser(options: {
  eventsBySuffix: Record<string, RecordedFrameEvent[]>;
  failingSuffix?: string;
}): CaptureBrowser {
  const page: CapturePageHandle = {
    goto: async () => undefined,
    addInitScript: async () => undefined,
    frameBySuffix: (suffix) => {
      if (options.failingSuffix && suffix === options.failingSuffix) {
        throw new Error(`frame ${suffix} is unavailable`);
      }
      const events = options.eventsBySuffix[suffix];
      if (!events) {
        return null;
      }
      return createFakeFrame({ suffix, events });
    },
    waitForTimeout: async () => undefined,
  };
  return {
    newPage: async () => page,
    close: async () => undefined,
  };
}

async function startStatusServer(payload: unknown): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

const DASHBOARD_EVENTS: RecordedFrameEvent[] = [
  {
    dir: "out",
    id: 1,
    kind: "message",
    name: "dashboard:action",
    payload: { type: "dashboard:action", action: "ready", payload: {} },
  },
  {
    dir: "in",
    message: {
      type: "dashboard:init",
      payload: { title: "person@example.com" },
    },
  },
];

describe("annotation fixture capture", () => {
  let root = "";

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "zs-annotation-capture-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes a sanitized page fixture per surface", async () => {
    const server = await startStatusServer({ ok: true, diagnostics: [] });
    try {
      const outcome = await captureFixtures({
        surfaces: ["dashboard"],
        locales: ["en-US"],
        fixtureRoot: root,
        deps: {
          launchBrowser: async () =>
            createFakeBrowser({
              eventsBySuffix: { "dashboard/index.html": DASHBOARD_EVENTS },
            }),
          startHarness: async (): Promise<CaptureHarness> => ({
            baseUrl: server.baseUrl,
            stop: async () => undefined,
          }),
        },
      });

      assert.equal(outcome.aborted, undefined);
      assert.equal(outcome.results.length, 1);
      const result = outcome.results[0];
      assert.equal(result.ok, true);
      assert.equal(result.surface, "dashboard");
      assert.deepEqual(result.warnings, []);
      assert.equal(result.fixturePath, path.join(root, "dashboard.json"));

      const raw = await readFile(path.join(root, "dashboard.json"), "utf8");
      assert.equal(raw.includes("person@example.com"), false);
      const fixtures = JSON.parse(raw) as AnnotationPageFixtures;
      assert.equal(fixtures.surface, "dashboard");
      assert.equal(fixtures.defaultLocale, "en-US");
      const locale = fixtures.locales["en-US"];
      assert.ok(locale);
      const signature = Object.keys(locale.responses)[0];
      assert.ok(signature.startsWith("message:dashboard:action:"));
      const messages = locale.responses[signature].messages;
      assert.equal(messages.length, 1);
      assert.equal((messages[0].payload as { title: string }).title, "text:1");
      assert.ok((result.sanitized?.replaced["key-text"] ?? 0) > 0);
    } finally {
      await server.close();
    }
  });

  it("keeps local recordings untouched when fromLocalDb is set", async () => {
    const server = await startStatusServer({ ok: true, diagnostics: [] });
    try {
      const outcome = await captureFixtures({
        surfaces: ["dashboard"],
        locales: ["en-US"],
        fromLocalDb: true,
        fixtureRoot: root,
        deps: {
          launchBrowser: async () =>
            createFakeBrowser({
              eventsBySuffix: { "dashboard/index.html": DASHBOARD_EVENTS },
            }),
          startHarness: async (): Promise<CaptureHarness> => ({
            baseUrl: server.baseUrl,
            stop: async () => undefined,
          }),
        },
      });

      assert.equal(outcome.aborted, undefined);
      assert.equal(outcome.results[0].ok, true);
      assert.equal(outcome.results[0].sanitized, undefined);
      const raw = await readFile(path.join(root, "dashboard.json"), "utf8");
      assert.equal(raw.includes("person@example.com"), true);
    } finally {
      await server.close();
    }
  });

  it("resolves the fixture roots of both modes", () => {
    assert.match(
      resolveFixtureRoot({}),
      /tests[\\/]fixtures[\\/]ui-annotation$/,
    );
    assert.match(
      resolveFixtureRoot({ fromLocalDb: true }),
      /\.scaffold[\\/]ui-annotation[\\/]fixtures$/,
    );
  });

  it("fails one surface without stopping the others", async () => {
    const server = await startStatusServer({ ok: true, diagnostics: [] });
    try {
      const outcome = await captureFixtures({
        surfaces: ["dashboard", "synthesis"],
        locales: ["en-US"],
        fixtureRoot: root,
        deps: {
          launchBrowser: async () =>
            createFakeBrowser({
              eventsBySuffix: { "dashboard/index.html": DASHBOARD_EVENTS },
              failingSuffix: "synthesis/index.html",
            }),
          startHarness: async (): Promise<CaptureHarness> => ({
            baseUrl: server.baseUrl,
            stop: async () => undefined,
          }),
        },
      });

      assert.equal(outcome.aborted, undefined);
      assert.equal(outcome.results.length, 2);
      const dashboard = outcome.results.find(
        (entry) => entry.surface === "dashboard",
      );
      const synthesis = outcome.results.find(
        (entry) => entry.surface === "synthesis",
      );
      assert.equal(dashboard?.ok, true);
      assert.equal(synthesis?.ok, false);
      assert.ok(synthesis?.error?.code);
      const written = await readdir(root);
      assert.deepEqual(written, ["dashboard.json"]);
    } finally {
      await server.close();
    }
  });

  it("aborts the whole run when the harness reports diagnostics", async () => {
    const server = await startStatusServer({
      ok: false,
      diagnostics: ["dashboard model missing"],
    });
    try {
      const outcome = await captureFixtures({
        surfaces: ["dashboard"],
        locales: ["en-US"],
        fixtureRoot: root,
        deps: {
          launchBrowser: async () =>
            createFakeBrowser({
              eventsBySuffix: { "dashboard/index.html": DASHBOARD_EVENTS },
            }),
          startHarness: async (): Promise<CaptureHarness> => ({
            baseUrl: server.baseUrl,
            stop: async () => undefined,
          }),
        },
      });

      assert.equal(outcome.aborted?.code, "harness-diagnostics");
      assert.match(outcome.aborted?.message ?? "", /dashboard model missing/);
      assert.deepEqual(outcome.results, []);
      assert.deepEqual(await readdir(root), []);
    } finally {
      await server.close();
    }
  });

  it("aborts the whole run when the browser cannot start", async () => {
    const server = await startStatusServer({ ok: true, diagnostics: [] });
    try {
      const outcome = await captureFixtures({
        surfaces: ["dashboard"],
        locales: ["en-US"],
        fixtureRoot: root,
        deps: {
          launchBrowser: async () => {
            throw new Error("no browser binary");
          },
          startHarness: async (): Promise<CaptureHarness> => ({
            baseUrl: server.baseUrl,
            stop: async () => undefined,
          }),
        },
      });

      assert.equal(outcome.aborted?.code, "browser-unavailable");
      assert.match(outcome.aborted?.message ?? "", /no browser binary/);
      assert.deepEqual(await readdir(root), []);
    } finally {
      await server.close();
    }
  });

  it("aborts the whole run when the harness cannot start", async () => {
    const outcome = await captureFixtures({
      surfaces: ["dashboard"],
      locales: ["en-US"],
      fixtureRoot: root,
      deps: {
        launchBrowser: async () =>
          createFakeBrowser({
            eventsBySuffix: { "dashboard/index.html": DASHBOARD_EVENTS },
          }),
        startHarness: async () => {
          throw new Error("harness port is busy");
        },
      },
    });

    assert.equal(outcome.aborted?.code, "harness-unavailable");
    assert.match(outcome.aborted?.message ?? "", /harness port is busy/);
    assert.deepEqual(await readdir(root), []);
  });
});
