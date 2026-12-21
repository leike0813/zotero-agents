import {
  actionSignature,
  type AnnotationActionKind,
  type AnnotationActionResponse,
  type AnnotationHostMessage,
  type AnnotationPageFixtures,
} from "./fixtureTypes";

export type AnnotationBridgeSpec = {
  key: string;
  method: "postMessage" | "sendAction";
};

/**
 * A child surface hosted by this page, the way the real host serves frames
 * embedded in a shell page.
 */
export type AnnotationChildSurface = {
  id: string;
  fixtures: AnnotationPageFixtures;
  bridges?: AnnotationBridgeSpec[];
  /** Page-to-host message types owned by this child. */
  messageTypes: string[];
  /** Selector of an iframe that already exists in the page markup. */
  frameSelector?: string;
  /** Create the child iframe in this mount when one of these actions arrives. */
  mount?: { mountId: string; src: string; on: string[] };
};

export type AnnotationActionLogEntry = {
  id: string;
  surface: string;
  kind: AnnotationActionKind;
  action: string;
  signature: string;
  outcome: "replayed" | "unavailable";
  message: string;
};

export type AnnotationStaticHostOptions = {
  surface: string;
  fixtures: AnnotationPageFixtures;
  bridges?: AnnotationBridgeSpec[];
  /** Page-to-host message types this surface posts when no bridge exists. */
  messageTypes?: string[];
  children?: AnnotationChildSurface[];
  window?: Window & typeof globalThis;
  /** Overrides host-to-page delivery; defaults to the page's own postMessage. */
  postMessage?: (message: AnnotationHostMessage) => void;
  locale?: string;
};

export type AnnotationStaticHost = {
  start: () => void;
  stop: () => void;
  setLocale: (locale: string) => boolean;
  locale: () => string;
  actionLog: () => AnnotationActionLogEntry[];
};

const UNAVAILABLE_RESULT = {
  ok: false,
  error: "annotation-fixture-unavailable",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Canonical page-to-host action for a posted envelope.
 *
 * The whole envelope is the payload because envelopes carry sibling fields
 * next to `type` (dashboard sends `{ type, action, payload }`), and dropping
 * them would collapse distinct actions onto one signature.
 */
function pageAction(message: unknown): { name: string; payload: unknown } {
  if (isRecord(message) && typeof message.type === "string" && message.type) {
    return { name: message.type, payload: message };
  }
  return { name: String(message ?? ""), payload: message ?? null };
}

function bridgeAction(
  spec: AnnotationBridgeSpec,
  args: unknown[],
): { name: string; payload: unknown } {
  if (spec.method === "sendAction") {
    const envelope = args[0];
    const record = isRecord(envelope) ? envelope : {};
    const name = record.action ?? record.type ?? "";
    return { name: String(name), payload: envelope ?? null };
  }
  return { name: String(args[0] ?? ""), payload: args[1] ?? null };
}

type Replayer = {
  handle: (
    kind: AnnotationActionKind,
    name: string,
    payload: unknown,
  ) => AnnotationActionResponse;
  deliverInitial: () => void;
  setLocale: (locale: string) => boolean;
  locale: () => string;
};

/**
 * Signatures the same logical action can carry on the other transport.
 *
 * A surface picks its transport at runtime: it uses the direct bridge when
 * the host installed one and posts an envelope otherwise. A recording can
 * therefore hold the answer under either signature, so a miss on one is
 * retried on the other before the action counts as unavailable.
 */
function alternateSignatures(
  kind: AnnotationActionKind,
  name: string,
  payload: unknown,
  messageTypes: string[],
): string[] {
  if (kind === "bridge") {
    return messageTypes.map((type) =>
      actionSignature("message", type, {
        type,
        action: name,
        payload: payload ?? {},
      }),
    );
  }
  if (isRecord(payload) && typeof payload.action === "string") {
    return [actionSignature("bridge", payload.action, payload.payload ?? {})];
  }
  return [];
}

function createReplayer(
  surface: string,
  fixtures: AnnotationPageFixtures,
  emit: (message: AnnotationHostMessage) => void,
  log: AnnotationActionLogEntry[],
  messageTypes: string[],
  initialLocale?: string,
): Replayer {
  let locale =
    initialLocale && fixtures.locales[initialLocale]
      ? initialLocale
      : fixtures.defaultLocale;

  const current = () => fixtures.locales[locale];

  const deliverInitial = () => {
    for (const message of current()?.initial ?? []) {
      emit(message);
    }
  };

  const handle = (
    kind: AnnotationActionKind,
    name: string,
    payload: unknown,
  ): AnnotationActionResponse => {
    const signature = actionSignature(kind, name, payload);
    const responses = current()?.responses ?? {};
    const recorded =
      responses[signature] ??
      alternateSignatures(kind, name, payload, messageTypes)
        .map((alternate) => responses[alternate])
        .find((entry) => !!entry);
    if (!recorded) {
      log.push({
        id: `annotation-${log.length + 1}`,
        surface,
        kind,
        action: name,
        signature,
        outcome: "unavailable",
        message: `Readonly annotation host blocked ${surface}:${name} (unavailable)`,
      });
      return { result: { ...UNAVAILABLE_RESULT }, messages: [] };
    }
    for (const message of recorded.messages ?? []) {
      emit(message);
    }
    log.push({
      id: `annotation-${log.length + 1}`,
      surface,
      kind,
      action: name,
      signature,
      outcome: "replayed",
      message: `Replayed ${surface}:${name}`,
    });
    return { result: recorded.result, messages: recorded.messages ?? [] };
  };

  return {
    handle,
    deliverInitial,
    setLocale(next: string) {
      if (!fixtures.locales[next]) {
        return false;
      }
      locale = next;
      deliverInitial();
      return true;
    },
    locale: () => locale,
  };
}

/**
 * In-page stand-in for the plugin host.
 *
 * It installs the host bridge objects the surfaces look for, consumes
 * page-to-host postMessage traffic (a standalone page posts to itself) and
 * replays recorded read-only fixtures. Unknown actions are recorded and
 * answered as unavailable; nothing is ever executed. Child surfaces embedded
 * in this page are hosted the same way the real host hosts them.
 */
export function createAnnotationStaticHost(
  options: AnnotationStaticHostOptions,
): AnnotationStaticHost {
  const win =
    options.window ?? (globalThis.window as Window & typeof globalThis);
  const log: AnnotationActionLogEntry[] = [];
  const originalPostMessage = win.postMessage;
  const installedBridges: string[] = [];
  let started = false;

  const emitSelf = (message: AnnotationHostMessage) => {
    if (options.postMessage) {
      options.postMessage(message);
      return;
    }
    originalPostMessage.call(
      win,
      { type: message.type, payload: message.payload },
      "*",
    );
  };

  const self = createReplayer(
    options.surface,
    options.fixtures,
    emitSelf,
    log,
    options.messageTypes ?? [],
    options.locale,
  );

  type ChildRuntime = {
    spec: AnnotationChildSurface;
    frame: HTMLIFrameElement | null;
    created: boolean;
    installed: string[];
    replayer: Replayer;
  };

  const emitChild = (runtime: ChildRuntime, message: AnnotationHostMessage) => {
    const target = runtime.frame?.contentWindow;
    if (!target) {
      return;
    }
    target.postMessage({ type: message.type, payload: message.payload }, "*");
  };

  const children: ChildRuntime[] = (options.children ?? []).map((spec) => {
    const runtime: ChildRuntime = {
      spec,
      frame: null,
      created: false,
      installed: [],
      replayer: undefined as unknown as Replayer,
    };
    runtime.replayer = createReplayer(
      spec.id,
      spec.fixtures,
      (message) => emitChild(runtime, message),
      log,
      spec.messageTypes,
      self.locale(),
    );
    return runtime;
  });

  const handleChildBridge = (
    runtime: ChildRuntime,
    spec: AnnotationBridgeSpec,
    args: unknown[],
  ) => {
    const { name, payload } = bridgeAction(spec, args);
    const response = runtime.replayer.handle("bridge", name, payload);
    return response.result ?? { ok: true };
  };

  const installChildBridges = (runtime: ChildRuntime) => {
    const target = runtime.frame?.contentWindow as
      | (Window & Record<string, unknown>)
      | null
      | undefined;
    if (!target) {
      return;
    }
    for (const spec of runtime.spec.bridges ?? []) {
      const bridge =
        spec.method === "sendAction"
          ? {
              sendAction: (envelope: unknown) =>
                handleChildBridge(runtime, spec, [envelope]),
            }
          : {
              postMessage: (action: unknown, payload?: unknown) =>
                handleChildBridge(runtime, spec, [action, payload]),
            };
      target[spec.key] = bridge;
      runtime.installed.push(spec.key);
    }
  };

  const attachChild = (runtime: ChildRuntime) => {
    const frame = runtime.frame;
    if (!frame) {
      return;
    }
    frame.addEventListener("load", () => {
      installChildBridges(runtime);
      runtime.replayer.deliverInitial();
    });
    installChildBridges(runtime);
  };

  const mountChild = (runtime: ChildRuntime) => {
    if (runtime.frame || !runtime.spec.mount) {
      return;
    }
    const mount = win.document.getElementById(runtime.spec.mount.mountId);
    if (!mount) {
      return;
    }
    const existing = mount.querySelector("iframe");
    if (existing) {
      runtime.frame = existing as HTMLIFrameElement;
      attachChild(runtime);
      return;
    }
    const frame = win.document.createElement("iframe");
    frame.className = "harness-embedded-frame";
    frame.title = runtime.spec.id;
    frame.style.display = "block";
    frame.style.width = "100%";
    frame.style.height = "100%";
    frame.style.border = "0";
    frame.src = runtime.spec.mount.src;
    mount.append(frame);
    runtime.frame = frame;
    runtime.created = true;
    attachChild(runtime);
  };

  const mountTarget = (name: string, payload: unknown) => {
    const nested =
      isRecord(payload) && typeof payload.action === "string"
        ? payload.action
        : "";
    return children.find(
      (runtime) =>
        !!runtime.spec.mount &&
        (runtime.spec.mount.on.includes(name) ||
          (nested !== "" && runtime.spec.mount.on.includes(nested))),
    );
  };

  const route = (
    kind: AnnotationActionKind,
    name: string,
    payload: unknown,
  ): AnnotationActionResponse => {
    const child = children.find((runtime) =>
      runtime.spec.messageTypes.includes(name),
    );
    if (child) {
      return child.replayer.handle(kind, name, payload);
    }
    const mounting = mountTarget(name, payload);
    if (mounting) {
      mountChild(mounting);
      return { result: { ok: true }, messages: [] };
    }
    return self.handle(kind, name, payload);
  };

  const handleBridge = (spec: AnnotationBridgeSpec, args: unknown[]) => {
    const { name, payload } = bridgeAction(spec, args);
    const response = route("bridge", name, payload);
    return response.result ?? { ok: true };
  };

  return {
    start() {
      if (started) {
        return;
      }
      started = true;
      const patched = function patchedPostMessage(message: unknown) {
        const { name, payload } = pageAction(message);
        route("message", name, payload);
      };
      win.postMessage = patched as typeof win.postMessage;
      for (const spec of options.bridges ?? []) {
        const bridge =
          spec.method === "sendAction"
            ? {
                sendAction: (envelope: unknown) =>
                  handleBridge(spec, [envelope]),
              }
            : {
                postMessage: (action: unknown, payload?: unknown) =>
                  handleBridge(spec, [action, payload]),
              };
        (win as unknown as Record<string, unknown>)[spec.key] = bridge;
        installedBridges.push(spec.key);
      }
      (win as unknown as Record<string, unknown>).__zsAnnotationActionLog = log;
      for (const runtime of children) {
        if (!runtime.spec.frameSelector) {
          continue;
        }
        const existing = win.document.querySelector(runtime.spec.frameSelector);
        if (existing && existing.tagName === "IFRAME") {
          runtime.frame = existing as HTMLIFrameElement;
          attachChild(runtime);
        }
      }
      self.deliverInitial();
    },
    stop() {
      if (!started) {
        return;
      }
      started = false;
      win.postMessage = originalPostMessage;
      const target = win as unknown as Record<string, unknown>;
      for (const key of installedBridges.splice(0)) {
        delete target[key];
      }
      delete target.__zsAnnotationActionLog;
      for (const runtime of children) {
        const childWindow = runtime.frame?.contentWindow as
          | (Window & Record<string, unknown>)
          | null
          | undefined;
        if (childWindow) {
          for (const key of runtime.installed.splice(0)) {
            delete childWindow[key];
          }
        }
        if (runtime.created) {
          runtime.frame?.remove();
          runtime.frame = null;
          runtime.created = false;
        }
      }
    },
    setLocale(next: string) {
      if (!self.setLocale(next)) {
        return false;
      }
      for (const runtime of children) {
        runtime.replayer.setLocale(next);
      }
      return true;
    },
    locale() {
      return self.locale();
    },
    actionLog() {
      return log.slice();
    },
  };
}
