import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  AnnotationPageFixtures,
  AnnotationSurfaceFixture,
} from "../../src/modules/harness/annotation/fixtureTypes";
import { buildSurfaceFixture, type RecordedFrameEvent } from "./fixtureBuilder";
import {
  ANNOTATION_LOCALES,
  FIXTURE_ROOT,
  OUTPUT_ROOT,
  REPO_ROOT,
} from "./paths";
import { sanitizeFixtureValue, type SanitizeReport } from "./sanitize";
import {
  ANNOTATION_SURFACES,
  type AnnotationSurfaceDefinition,
  type AnnotationSurfaceId,
  type WalkStep,
} from "./surfaces";

/** Expression that starts the recorder inside the recorded frame. */
export const RECORDER_START_EXPRESSION =
  "window.__zsAnnotationRecorder.start()";
/** Expression that stops the recorder inside the recorded frame. */
export const RECORDER_STOP_EXPRESSION = "window.__zsAnnotationRecorder.stop()";
/** Expression that reads the recorded events inside the recorded frame. */
export const RECORDER_EVENTS_EXPRESSION =
  "window.__zsAnnotationRecorder.events";
/** Expression that counts the recorded events inside the recorded frame. */
export const RECORDER_EVENT_COUNT_EXPRESSION =
  "window.__zsAnnotationRecorder.events.length";
/** Expression that counts the recorded host answers inside the frame. */
export const RECORDER_INBOUND_COUNT_EXPRESSION =
  'window.__zsAnnotationRecorder.events.filter((event) => event.dir === "in").length';

/** Settle time after a click so the host answer reaches the recorder. */
const CLICK_SETTLE_MS = 120;
/**
 * Quiet time that ends the recording window after the last recorded event.
 *
 * The host answers an action asynchronously and the readonly harness may need
 * a moment to build its snapshot, so the window stays open well past a
 * single round trip.
 */
const RECORDING_QUIET_MS = 2500;
/** Upper bound for the recording window after the walk. */
const RECORDING_MAX_WAIT_MS = 10000;
/**
 * Upper bound for waiting for the recorded frame to appear.
 *
 * The harness builds a surface bundle on its first request, so the first
 * frame of a run can take far longer than a plain navigation.
 */
const TARGET_FRAME_TIMEOUT_MS = 60000;
/** Poll interval while waiting for a frame. */
const FRAME_POLL_INTERVAL_MS = 50;
/** Upper bound for waiting for the first host answer of a surface. */
const INITIAL_ANSWER_TIMEOUT_MS = 20000;
/** Quiet time that ends the wait once the host started answering. */
const INITIAL_QUIET_MS = 400;
/** Upper bound for one harness status request. */
const HARNESS_STATUS_TIMEOUT_MS = 15000;
/** Upper bound for the harness to build its bundles and answer. */
const HARNESS_START_TIMEOUT_MS = 180000;

/**
 * Page-to-host message types the recorder accepts for one surface.
 *
 * The surface registry owns the exact types, so sibling frames that talk to the
 * same parent window are never recorded. A trailing colon turns an entry into a
 * prefix match, which is added for each type's message family so no variant is
 * missed.
 */
function allowedOutTypesFor(surface: AnnotationSurfaceDefinition): string[] {
  const types = [...surface.messageTypes];
  for (const type of surface.messageTypes) {
    const separator = type.lastIndexOf(":");
    if (separator <= 0) {
      continue;
    }
    const prefix = type.slice(0, separator + 1);
    if (!types.includes(prefix)) {
      types.push(prefix);
    }
  }
  return types;
}

export type CaptureFrameHandle = {
  url(): string;
  evaluate<T>(fn: string, arg?: unknown): Promise<T>;
  click(selector: string, options?: { index?: number }): Promise<void>;
  clickAll(selector: string, limit: number): Promise<number>;
  waitForTimeout(ms: number): Promise<void>;
};

export type CapturePageHandle = {
  goto(url: string): Promise<void>;
  addInitScript(content: string): Promise<void>;
  frameBySuffix(suffix: string): CaptureFrameHandle | null;
  waitForTimeout(ms: number): Promise<void>;
};

export type CaptureBrowser = {
  newPage(): Promise<CapturePageHandle>;
  close(): Promise<void>;
};

export type CaptureHarness = { baseUrl: string; stop(): Promise<void> };

export type CaptureDeps = {
  launchBrowser?: () => Promise<CaptureBrowser>;
  startHarness?: (options: { port: number }) => Promise<CaptureHarness>;
};

export type CaptureSurfaceResult = {
  surface: AnnotationSurfaceId;
  ok: boolean;
  fixturePath?: string;
  warnings: string[];
  sanitized?: SanitizeReport;
  error?: { code: string; message: string };
};

export type CaptureOutcome = {
  results: CaptureSurfaceResult[];
  aborted?: { code: string; message: string };
};

export type CaptureOptions = {
  surfaces?: AnnotationSurfaceId[];
  locales?: string[];
  fromLocalDb?: boolean;
  /** Overrides the fixture output root; defaults to the sanitized or local root. */
  fixtureRoot?: string;
  deps?: CaptureDeps;
};

/**
 * Builds the recorder init script injected into every frame.
 *
 * The script is a pure string so it can be asserted in tests without a
 * browser. Every frame installs the recorder and starts it right away, so
 * the handshake a frame sends before the driver acts is never missed; the
 * driver only reads the frame it targets.
 */
function recorderSource(options: RecorderOptions): string {
  const bridgeKeys = JSON.stringify(options.bridgeKeys ?? []);
  const allowedOutTypes = JSON.stringify(options.allowedOutTypes ?? []);
  return `(() => {
  "use strict";
  const BRIDGE_KEYS = ${bridgeKeys};
  const ALLOWED_OUT_TYPES = ${allowedOutTypes};
  if (window.__zsAnnotationRecorder) {
    return;
  }

  const events = [];
  let recording = false;
  let nextId = 1;
  let messageListener = null;
  const bridgeSlots = [];
  const outTargets = [];
  const seenOutMessages = new WeakSet();
  let lastOutKey = "";
  let awaitingAnswer = false;

  const isObject = (value) => typeof value === "object" && value !== null;
  const isAllowedType = (type) =>
    ALLOWED_OUT_TYPES.some(
      (entry) =>
        type === entry ||
        (entry.charAt(entry.length - 1) === ":" && type.indexOf(entry) === 0),
    );
  const errorText = (error) => {
    if (!error) {
      return "unknown error";
    }
    if (typeof error === "string") {
      return error;
    }
    if (typeof error.message === "string") {
      return error.message;
    }
    return String(error);
  };

  const outKey = (kind, name, payload) => {
    let body;
    try {
      body = JSON.stringify(payload);
    } catch (error) {
      body = String(payload);
    }
    return kind + "|" + name + "|" + body;
  };

  const recordOut = (kind, name, payload) => {
    if (!recording) {
      return 0;
    }
    // A page that posts one action to parent, top and opener delivers it
    // several times; the copies arrive before the host answers, so an
    // identical repeat with no answer in between is the same send.
    const key = outKey(kind, name, payload);
    if (awaitingAnswer && key === lastOutKey) {
      return 0;
    }
    lastOutKey = key;
    awaitingAnswer = true;
    const id = nextId;
    nextId += 1;
    events.push({ dir: "out", id, kind, name, payload });
    return id;
  };

  const recordResult = (ref, value) => {
    if (!recording || !ref) {
      return;
    }
    awaitingAnswer = false;
    events.push({ dir: "result", ref, value });
  };

  // A shell page also receives what its own child frames post to it; that
  // is child traffic, not an answer from the host.
  const isHostedFrame = (source) => {
    if (!source || source === window) {
      return false;
    }
    try {
      return source.parent === window;
    } catch (error) {
      return false;
    }
  };

  const handleMessage = (event) => {
    if (
      !recording ||
      event.source === window ||
      isHostedFrame(event.source)
    ) {
      return;
    }
    const data = event.data;
    if (!isObject(data) || typeof data.type !== "string") {
      return;
    }
    awaitingAnswer = false;
    events.push({
      dir: "in",
      message: { type: data.type, payload: data.payload },
    });
  };

  const bridgeAction = (method, args) => {
    if (method === "sendAction") {
      const envelope = args[0];
      const record = isObject(envelope) ? envelope : {};
      const name = record.action ?? record.type ?? "";
      return { name: String(name), payload: envelope ?? null };
    }
    const action = args[0];
    return {
      name: action === undefined || action === null ? "" : String(action),
      payload: args[1] ?? null,
    };
  };

  const makeBridgeMethod = (method, original, thisArg) => {
    const wrapped = function (...args) {
      const action = bridgeAction(method, args);
      const id = recordOut("bridge", action.name, action.payload);
      const result = original.apply(thisArg, args);
      if (result && typeof result.then === "function") {
        result.then(
          (value) => recordResult(id, value),
          (error) => recordResult(id, { ok: false, error: errorText(error) }),
        );
        return result;
      }
      recordResult(id, result);
      return result;
    };
    return wrapped;
  };

  const wrapBridge = (key, source) => {
    if (!isObject(source) && typeof source !== "function") {
      return source;
    }
    const wrapper = {};
    for (const name of Object.getOwnPropertyNames(source)) {
      if (name === "constructor") {
        continue;
      }
      const descriptor = Object.getOwnPropertyDescriptor(source, name);
      if (!descriptor) {
        continue;
      }
      const value = descriptor.value;
      if (
        (name === "postMessage" || name === "sendAction") &&
        typeof value === "function"
      ) {
        wrapper[name] = makeBridgeMethod(name, value, source);
        continue;
      }
      try {
        Object.defineProperty(wrapper, name, descriptor);
      } catch (error) {
        wrapper[name] = value;
      }
    }
    return wrapper;
  };

  const installBridgeSlots = () => {
    for (const key of BRIDGE_KEYS) {
      if (bridgeSlots.some((slot) => slot.key === key)) {
        continue;
      }
      const descriptor = Object.getOwnPropertyDescriptor(window, key);
      const slot = {
        key,
        previous: descriptor ? descriptor.value : undefined,
        stored: undefined,
        source: undefined,
        wrapper: null,
      };
      try {
        Object.defineProperty(window, key, {
          configurable: true,
          enumerable: true,
          get() {
            const source = slot.stored !== undefined ? slot.stored : slot.previous;
            if (slot.wrapper && slot.source === source) {
              return slot.wrapper;
            }
            slot.source = source;
            slot.wrapper = wrapBridge(key, source);
            return slot.wrapper;
          },
          set(value) {
            slot.stored = value;
            slot.source = undefined;
            slot.wrapper = null;
          },
        });
        bridgeSlots.push(slot);
      } catch (error) {
        // A frame that refuses the redefinition keeps its own bridge object.
      }
    }
  };

  const restoreBridgeSlots = () => {
    while (bridgeSlots.length) {
      const slot = bridgeSlots.pop();
      try {
        delete window[slot.key];
        const value = slot.stored !== undefined ? slot.stored : slot.previous;
        if (value !== undefined) {
          Object.defineProperty(window, slot.key, {
            configurable: true,
            enumerable: true,
            writable: true,
            value,
          });
        }
      } catch (error) {
        // Restore failures leave the page with its own bridge object.
      }
    }
  };

  // Outbound traffic is observed on the receiving window instead of by
  // wrapping postMessage: a wrapper defined in one frame and called from
  // another reattributes the message to the frame that defined it, which
  // breaks every host that resolves the sender from event.source.
  const outListener = (event) => {
    if (event.source !== window) {
      return;
    }
    try {
      const message = event.data;
      if (
        !recording ||
        !isObject(message) ||
        typeof message.type !== "string" ||
        !isAllowedType(message.type) ||
        seenOutMessages.has(message)
      ) {
        return;
      }
      seenOutMessages.add(message);
      recordOut("message", message.type, message);
    } catch (error) {
      // Recording must never break the page.
    }
  };

  const watchTarget = (target) => {
    if (!target || target === window) {
      return;
    }
    if (outTargets.indexOf(target) !== -1) {
      return;
    }
    try {
      target.addEventListener("message", outListener);
      outTargets.push(target);
    } catch (error) {
      // Cross-origin windows cannot be observed.
    }
  };

  const unwatchTargets = () => {
    while (outTargets.length) {
      const target = outTargets.pop();
      try {
        target.removeEventListener("message", outListener);
      } catch (error) {
        // Ignore restore failures.
      }
    }
  };

  const start = () => {
    if (!messageListener) {
      messageListener = handleMessage;
      window.addEventListener("message", messageListener);
    }
    installBridgeSlots();
    for (const target of [window.parent, window.top, window.opener]) {
      watchTarget(target);
    }
    recording = true;
  };

  const stop = () => {
    recording = false;
    if (messageListener) {
      window.removeEventListener("message", messageListener);
      messageListener = null;
    }
    unwatchTargets();
    restoreBridgeSlots();
  };

  window.__zsAnnotationRecorder = { events, start, stop };
  start();
})();
`;
}

export type RecorderOptions = {
  bridgeKeys: string[];
  allowedOutTypes: string[];
};

/**
 * Init script injected into every frame of the recorded page.
 *
 * The recorder installs in every frame and starts immediately, so the initial
 * handshake with the host is never missed; the driver only reads the frame it
 * targets. Hooking is idempotent, so an explicit `start()` stays safe.
 */
export function buildRecorderInitScript(options: RecorderOptions): string {
  return recorderSource(options);
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return String(error);
}

function createCaptureError(
  code: string,
  message: string,
): Error & {
  code: string;
} {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function toCaptureError(error: unknown): { code: string; message: string } {
  if (
    error &&
    typeof error === "object" &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return {
      code: (error as { code: string }).code,
      message: errorMessage(error),
    };
  }
  return { code: "capture-failed", message: errorMessage(error) };
}

function resolveSurfaces(
  requested?: AnnotationSurfaceId[],
): AnnotationSurfaceDefinition[] {
  if (!requested || requested.length === 0) {
    return [...ANNOTATION_SURFACES];
  }
  const selected: AnnotationSurfaceDefinition[] = [];
  for (const id of requested) {
    const surface = ANNOTATION_SURFACES.find((entry) => entry.id === id);
    if (!surface) {
      throw new Error(`Unknown annotation surface: ${id}`);
    }
    if (!selected.includes(surface)) {
      selected.push(surface);
    }
  }
  return selected;
}

function resolveLocales(requested?: string[]): string[] {
  if (!requested || requested.length === 0) {
    return [...ANNOTATION_LOCALES];
  }
  return [...new Set(requested)];
}

/** Resolves the fixture output root of one capture run. */
export function resolveFixtureRoot(options: CaptureOptions): string {
  if (options.fixtureRoot) {
    return options.fixtureRoot;
  }
  return options.fromLocalDb
    ? path.join(OUTPUT_ROOT, "fixtures")
    : FIXTURE_ROOT;
}

function buildHarnessUrl(
  baseUrl: string,
  harnessUrl: string,
  locale: string,
): string {
  const [pathname, query] = harnessUrl.split("?");
  const params = new URLSearchParams(query ?? "");
  params.set("locale", locale);
  return `${baseUrl.replace(/\/+$/, "")}${pathname}?${params.toString()}`;
}

async function writeJsonAtomic(target: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", "utf8");
  await rename(temporary, target);
}

async function readHarnessStatus(
  baseUrl: string,
): Promise<{ ok: boolean; diagnostics: string[] }> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/harness/status`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HARNESS_STATUS_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: unknown;
    diagnostics?: unknown;
  };
  const diagnostics = Array.isArray(payload.diagnostics)
    ? payload.diagnostics.map((entry) => String(entry))
    : [];
  return { ok: payload.ok === true, diagnostics };
}

async function waitForTargetFrame(
  page: CapturePageHandle,
  suffix: string,
): Promise<CaptureFrameHandle> {
  const deadline = Date.now() + TARGET_FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page.frameBySuffix(suffix);
    if (frame) {
      return frame;
    }
    if (Date.now() >= deadline) {
      throw createCaptureError(
        "target-frame-timeout",
        `Target frame "${suffix}" did not appear within ${TARGET_FRAME_TIMEOUT_MS}ms.`,
      );
    }
    await page.waitForTimeout(FRAME_POLL_INTERVAL_MS);
  }
}

async function resolveWalkFrame(
  page: CapturePageHandle,
  suffix: string,
): Promise<CaptureFrameHandle | null> {
  const deadline = Date.now() + TARGET_FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page.frameBySuffix(suffix);
    if (frame) {
      return frame;
    }
    if (Date.now() >= deadline) {
      return null;
    }
    await page.waitForTimeout(FRAME_POLL_INTERVAL_MS);
  }
}

async function runWalkStep(
  step: WalkStep,
  page: CapturePageHandle,
  target: CaptureFrameHandle,
): Promise<void> {
  if (step.kind === "wait") {
    await target.waitForTimeout(step.ms);
    return;
  }
  const frame = step.frame ? await resolveWalkFrame(page, step.frame) : target;
  if (!frame) {
    throw createCaptureError(
      "walk-frame-missing",
      `Frame "${step.frame}" was not found for step "${step.selector}".`,
    );
  }
  if (step.kind === "click") {
    await frame.click(
      step.selector,
      step.index === undefined ? undefined : { index: step.index },
    );
    return;
  }
  await frame.clickAll(step.selector, step.limit ?? 8);
}

type RecordedSurface = {
  fixture: AnnotationSurfaceFixture;
  warnings: string[];
};

/**
 * Waits until the recorder stops receiving traffic.
 *
 * The host answers an action asynchronously, so the recording window stays
 * open until the traffic went quiet instead of ending after a fixed delay.
 */
async function waitForRecorderQuiet(frame: CaptureFrameHandle): Promise<void> {
  const deadline = Date.now() + RECORDING_MAX_WAIT_MS;
  let lastCount = -1;
  let lastChange = Date.now();
  for (;;) {
    const count = await frame.evaluate<number>(RECORDER_EVENT_COUNT_EXPRESSION);
    if (typeof count === "number" && count !== lastCount) {
      lastCount = count;
      lastChange = Date.now();
    }
    if (Date.now() - lastChange >= RECORDING_QUIET_MS) {
      return;
    }
    if (Date.now() >= deadline) {
      return;
    }
    await frame.waitForTimeout(50);
  }
}

/**
 * Waits until the host answered the surface at least once and the traffic
 * settled, so the walk acts on a rendered surface instead of an empty one.
 */
async function waitForInitialAnswer(
  frame: CaptureFrameHandle,
): Promise<boolean> {
  const deadline = Date.now() + INITIAL_ANSWER_TIMEOUT_MS;
  let lastCount = -1;
  let lastChange = Date.now();
  let answered = false;
  for (;;) {
    const count = await frame
      .evaluate<number>(RECORDER_INBOUND_COUNT_EXPRESSION)
      .catch(() => 0);
    const inbound = typeof count === "number" ? count : 0;
    if (inbound > 0) {
      answered = true;
    }
    if (inbound !== lastCount) {
      lastCount = inbound;
      lastChange = Date.now();
    }
    if (answered && Date.now() - lastChange >= INITIAL_QUIET_MS) {
      return true;
    }
    if (Date.now() >= deadline) {
      return answered;
    }
    await frame.waitForTimeout(FRAME_POLL_INTERVAL_MS);
  }
}

async function recordSurface(
  surface: AnnotationSurfaceDefinition,
  locale: string,
  browser: CaptureBrowser,
  baseUrl: string,
): Promise<RecordedSurface> {
  const page = await browser.newPage();
  await page.addInitScript(
    buildRecorderInitScript({
      bridgeKeys: surface.bridges.map((bridge) => bridge.key),
      allowedOutTypes: allowedOutTypesFor(surface),
    }),
  );
  await page.goto(buildHarnessUrl(baseUrl, surface.harnessUrl, locale));
  const frame = await waitForTargetFrame(page, surface.targetFrameSuffix);
  for (const step of surface.preSteps) {
    await runWalkStep(step, page, frame);
  }
  const warnings: string[] = [];
  if (!(await waitForInitialAnswer(frame))) {
    warnings.push(
      "no host answer before the walk for " + surface.id + " " + locale,
    );
  }
  await frame.evaluate(RECORDER_START_EXPRESSION);
  for (const step of surface.walk) {
    await runWalkStep(step, page, frame);
  }
  await waitForRecorderQuiet(frame);
  await frame.evaluate(RECORDER_STOP_EXPRESSION);
  const events = await frame.evaluate<RecordedFrameEvent[]>(
    RECORDER_EVENTS_EXPRESSION,
  );
  const built = buildSurfaceFixture(Array.isArray(events) ? events : [], {
    surface: surface.id,
    locale,
  });
  return { fixture: built.fixture, warnings: [...warnings, ...built.warnings] };
}

async function captureSurface(
  surface: AnnotationSurfaceDefinition,
  locales: string[],
  options: CaptureOptions,
  browser: CaptureBrowser,
  baseUrl: string,
): Promise<CaptureSurfaceResult> {
  const warnings: string[] = [];
  try {
    const recorded: Record<string, AnnotationSurfaceFixture> = {};
    for (const locale of locales) {
      const result = await recordSurface(surface, locale, browser, baseUrl);
      warnings.push(...result.warnings);
      recorded[locale] = result.fixture;
    }
    const fixtures: AnnotationPageFixtures = {
      surface: surface.id,
      defaultLocale: locales[0],
      locales: recorded,
    };
    let payload: AnnotationPageFixtures = fixtures;
    let sanitized: SanitizeReport | undefined;
    if (!options.fromLocalDb) {
      const result = sanitizeFixtureValue(fixtures);
      payload = result.value;
      sanitized = result.report;
    }
    const target = path.join(resolveFixtureRoot(options), `${surface.id}.json`);
    await writeJsonAtomic(target, payload);
    return {
      surface: surface.id,
      ok: true,
      fixturePath: target,
      warnings,
      ...(sanitized ? { sanitized } : {}),
    };
  } catch (error) {
    return {
      surface: surface.id,
      ok: false,
      warnings,
      error: toCaptureError(error),
    };
  }
}

/**
 * Records one fixture per surface and locale from the readonly UI harness.
 *
 * The browser and the harness are shared prerequisites: when one of them
 * fails the whole run aborts. A single surface failure only fails that
 * surface; every other surface is still recorded and written.
 */
export async function captureFixtures(
  options: CaptureOptions = {},
): Promise<CaptureOutcome> {
  const surfaces = resolveSurfaces(options.surfaces);
  const locales = resolveLocales(options.locales);
  const deps = options.deps ?? {};
  const launchBrowser = deps.launchBrowser ?? launchPlaywrightBrowser;
  const startHarness = deps.startHarness ?? startLocalHarness;
  const results: CaptureSurfaceResult[] = [];
  let aborted: { code: string; message: string } | undefined;
  let harness: CaptureHarness | undefined;
  let browser: CaptureBrowser | undefined;
  let stage: "harness" | "status" | "browser" | "capture" = "harness";
  try {
    harness = await startHarness({ port: await findFreePort() });
    stage = "status";
    const status = await readHarnessStatus(harness.baseUrl);
    if (!status.ok) {
      aborted = {
        code: "harness-diagnostics",
        message:
          "Harness diagnostics: " +
          (status.diagnostics.length ? status.diagnostics.join("; ") : "none"),
      };
    } else {
      stage = "browser";
      browser = await launchBrowser();
      stage = "capture";
      for (const surface of surfaces) {
        results.push(
          await captureSurface(
            surface,
            locales,
            options,
            browser,
            harness.baseUrl,
          ),
        );
      }
    }
  } catch (error) {
    const code =
      stage === "browser"
        ? "browser-unavailable"
        : stage === "capture"
          ? "capture-failed"
          : "harness-unavailable";
    aborted = { code, message: errorMessage(error) };
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    if (harness) {
      await harness.stop().catch(() => undefined);
    }
  }
  return aborted ? { results, aborted } : { results };
}

// ---------------------------------------------------------------------------
// Default browser and harness adapters
// ---------------------------------------------------------------------------

type PlaywrightLocator = {
  count(): Promise<number>;
  nth(index: number): PlaywrightLocator;
  evaluate<R>(fn: (element: unknown) => R): Promise<R>;
  click(options?: { timeout?: number }): Promise<void>;
};

type PlaywrightFrame = {
  url(): string;
  evaluate<R, Arg>(
    fn: string | ((arg: Arg) => R | Promise<R>),
    arg?: Arg,
  ): Promise<R>;
  locator(selector: string): PlaywrightLocator;
  waitForTimeout(ms: number): Promise<void>;
};

type PlaywrightPage = {
  goto(url: string, options?: { waitUntil?: string }): Promise<unknown>;
  addInitScript(script: { content: string }): Promise<void>;
  frames(): PlaywrightFrame[];
  waitForTimeout(ms: number): Promise<void>;
};

type PlaywrightBrowser = {
  newPage(): Promise<PlaywrightPage>;
  close(): Promise<void>;
};

/**
 * Collects the elements a click may land on.
 *
 * Elements that would navigate the frame away (`a[href]` and its
 * descendants) and disabled elements are skipped. The predicate runs inside
 * the frame, so it must not reference anything from this module.
 */
async function safeLocators(
  frame: PlaywrightFrame,
  selector: string,
): Promise<PlaywrightLocator[]> {
  const locator = frame.locator(selector);
  const total = await locator.count();
  const safe: PlaywrightLocator[] = [];
  for (let index = 0; index < total; index += 1) {
    const candidate = locator.nth(index);
    const unsafe = await candidate.evaluate((element) => {
      const node = element as {
        closest?: (query: string) => unknown;
        disabled?: boolean;
      } | null;
      if (!node || typeof node.closest !== "function") {
        return true;
      }
      if (node.closest("a[href]")) {
        return true;
      }
      if (node.closest("[disabled], [aria-disabled='true']")) {
        return true;
      }
      return node.disabled === true;
    });
    if (!unsafe) {
      safe.push(candidate);
    }
  }
  return safe;
}

function createPlaywrightFrameHandle(
  frame: PlaywrightFrame,
): CaptureFrameHandle {
  return {
    url: () => frame.url(),
    evaluate: <T>(fn: string, arg?: unknown) =>
      frame.evaluate<T, unknown>(fn as unknown as (value: unknown) => T, arg),
    click: async (selector, options) => {
      const safe = await safeLocators(frame, selector);
      const target = safe[options?.index ?? 0];
      if (!target) {
        return;
      }
      await target.click({ timeout: 5000 }).catch(() => undefined);
      await frame.waitForTimeout(CLICK_SETTLE_MS);
    },
    clickAll: async (selector, limit) => {
      const safe = await safeLocators(frame, selector);
      let clicked = 0;
      for (const target of safe.slice(0, Math.max(0, limit))) {
        await target.click({ timeout: 5000 }).catch(() => undefined);
        await frame.waitForTimeout(CLICK_SETTLE_MS);
        clicked += 1;
      }
      return clicked;
    },
    waitForTimeout: (ms) => frame.waitForTimeout(ms),
  };
}

function createPlaywrightPageHandle(page: PlaywrightPage): CapturePageHandle {
  return {
    goto: async (url) => {
      // The init script runs before any page script in every frame, so
      // waiting for the document only costs time, never the handshake.
      await page.goto(url, { waitUntil: "load" });
    },
    addInitScript: async (content) => {
      await page.addInitScript({ content });
    },
    frameBySuffix: (suffix) => {
      for (const frame of page.frames()) {
        if (frame.url().endsWith(suffix)) {
          return createPlaywrightFrameHandle(frame);
        }
      }
      return null;
    },
    waitForTimeout: (ms) => page.waitForTimeout(ms),
  };
}

/** Launches the Playwright Chromium build used by the readonly harness. */
export async function launchPlaywrightBrowser(): Promise<CaptureBrowser> {
  const playwright = (await import("playwright")) as unknown as {
    chromium: {
      launch(options?: { headless?: boolean }): Promise<PlaywrightBrowser>;
    };
  };
  const browser = await playwright.chromium.launch({ headless: true });
  return {
    newPage: async () => createPlaywrightPageHandle(await browser.newPage()),
    close: () => browser.close(),
  };
}

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** Kills the harness process and the children it spawned. */
async function killProcessTree(child: ChildProcess): Promise<void> {
  if (child.pid === undefined) {
    return;
  }
  if (process.platform === "win32") {
    await new Promise<void>((resolve) => {
      const killer = spawn(
        "taskkill",
        ["/pid", String(child.pid), "/T", "/F"],
        { windowsHide: true, stdio: "ignore" },
      );
      killer.on("exit", () => resolve());
      killer.on("error", () => resolve());
    });
    return;
  }
  child.kill("SIGTERM");
}

/** Starts the readonly harness on a free port and waits for it to answer. */
export async function startLocalHarness(options: {
  port: number;
}): Promise<CaptureHarness> {
  // The harness runs in this process, so stopping it terminates the server
  // instead of leaving an orphan process behind.
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "scripts/ui-harness-serve.ts"],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, HARNESS_UI_PORT: String(options.port) },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  // Drain the pipes so the harness never blocks on a full buffer.
  child.stdout?.resume();
  child.stderr?.resume();
  const baseUrl = `http://127.0.0.1:${options.port}`;
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }
    await killProcessTree(child);
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  };
  const deadline = Date.now() + HARNESS_START_TIMEOUT_MS;
  for (;;) {
    if (child.exitCode !== null) {
      throw new Error(
        `The readonly UI harness exited with code ${child.exitCode}.`,
      );
    }
    try {
      const response = await fetch(`${baseUrl}/api/harness/status`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        return { baseUrl, stop };
      }
    } catch {
      // The harness is not listening yet.
    }
    if (Date.now() >= deadline) {
      await stop();
      throw new Error(
        `The readonly UI harness did not answer on port ${options.port}.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

// ---------------------------------------------------------------------------
// Command line entry
// ---------------------------------------------------------------------------

function parseCliOptions(argv: string[]): CaptureOptions {
  const surfaces: AnnotationSurfaceId[] = [];
  const locales: string[] = [];
  let fromLocalDb = false;
  let fixtureRoot: string | undefined;
  for (const argument of argv) {
    if (argument.startsWith("--surface=")) {
      surfaces.push(argument.slice("--surface=".length) as AnnotationSurfaceId);
      continue;
    }
    if (argument.startsWith("--locale=")) {
      locales.push(argument.slice("--locale=".length));
      continue;
    }
    if (argument === "--from-local-db") {
      fromLocalDb = true;
      continue;
    }
    if (argument.startsWith("--fixture-root=")) {
      fixtureRoot = argument.slice("--fixture-root=".length);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }
  return {
    ...(surfaces.length ? { surfaces } : {}),
    ...(locales.length ? { locales } : {}),
    ...(fromLocalDb ? { fromLocalDb } : {}),
    ...(fixtureRoot ? { fixtureRoot } : {}),
  };
}

async function main(argv: string[]): Promise<void> {
  const outcome = await captureFixtures(parseCliOptions(argv));
  console.log(JSON.stringify(outcome, null, 2));
  const failed = outcome.results.some((result) => !result.ok);
  if (outcome.aborted || failed) {
    process.exitCode = 1;
  }
}

const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return path.resolve(entry) === fileURLToPath(import.meta.url);
})();

if (invokedDirectly) {
  void main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
