import { resolveRuntimeWindowCandidates } from "./runtimeBridge";

/** Retry-After accepts delay seconds or an HTTP date. */
export function parseRetryAfterMs(raw?: string | null) {
  if (!raw?.trim()) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

export type PromiseSettlementWatchdog = {
  clear: () => void;
};

export type CancellationSignal = {
  readonly aborted: boolean;
  addEventListener: (
    type: "abort",
    listener: () => void,
    options?: { once?: boolean },
  ) => void;
  removeEventListener: (type: "abort", listener: () => void) => void;
};

export type CancellationController = {
  readonly signal: CancellationSignal;
  abort: () => void;
};

type NativeAbortController = {
  readonly signal: AbortSignal;
  abort: (reason?: unknown) => void;
};

type NativeAbortControllerConstructor = new () => NativeAbortController;

export function resolveNativeAbortControllerConstructor(owner?: object | null) {
  const AbortControllerCtor =
    (owner as Record<string, unknown> | null | undefined)?.[
      "AbortController"
    ] ??
    (globalThis as Record<string, unknown>)["AbortController"] ??
    (
      resolveRuntimeWindowCandidates().find(
        (candidate) =>
          typeof (candidate as typeof globalThis).AbortController ===
          "function",
      ) as typeof globalThis | undefined
    )?.AbortController;
  return typeof AbortControllerCtor === "function"
    ? (AbortControllerCtor as NativeAbortControllerConstructor)
    : undefined;
}

export function createCancellationController(): CancellationController {
  let aborted = false;
  const listeners = new Set<() => void>();
  const signal: CancellationSignal = {
    get aborted() {
      return aborted;
    },
    addEventListener(_type, listener) {
      if (aborted) {
        listener();
        return;
      }
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };
  return {
    signal,
    abort() {
      if (aborted) {
        return;
      }
      aborted = true;
      const pending = Array.from(listeners);
      listeners.clear();
      for (const listener of pending) {
        listener();
      }
    },
  };
}

export type BoundedWaitStartupOptions = {
  signal?: CancellationSignal;
  timeoutMs?: number;
};

export type BoundedWaitResult<T> =
  | { status: "fulfilled"; value: T }
  | { status: "rejected"; error: unknown }
  | { status: "timed-out" }
  | { status: "canceled" };

export class BoundedWaitError extends Error {
  readonly kind: "timed-out" | "canceled";
  readonly phase: string;
  readonly timeoutMs?: number;

  constructor(args: {
    kind: "timed-out" | "canceled";
    phase: string;
    timeoutMs?: number;
  }) {
    super(
      args.kind === "timed-out"
        ? `${args.phase} timed out after ${args.timeoutMs} ms`
        : `${args.phase} canceled`,
    );
    this.name = "BoundedWaitError";
    this.kind = args.kind;
    this.phase = args.phase;
    this.timeoutMs = args.timeoutMs;
  }
}

export function waitForPromiseSettlement<T>(
  promise: Promise<T>,
  args: BoundedWaitStartupOptions & {
    phase: string;
    onLateFulfilled?: (value: T) => void | Promise<void>;
  },
): Promise<BoundedWaitResult<T>> {
  return new Promise((resolve) => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const signal = args.signal;
    const clear = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      signal?.removeEventListener("abort", onAbort);
    };
    const settle = (result: BoundedWaitResult<T>) => {
      if (!active) {
        return false;
      }
      active = false;
      clear();
      resolve(result);
      return true;
    };
    const onAbort = () => {
      settle({ status: "canceled" });
    };

    void promise.then(
      (value) => {
        if (!settle({ status: "fulfilled", value })) {
          void Promise.resolve(args.onLateFulfilled?.(value)).catch(
            () => undefined,
          );
        }
      },
      (error) => {
        settle({ status: "rejected", error });
      },
    );

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    if (args.timeoutMs !== undefined) {
      timer = setTimeout(
        () => settle({ status: "timed-out" }),
        Math.max(0, args.timeoutMs),
      );
    }
  });
}

export async function waitForBoundedPromise<T>(
  promise: Promise<T>,
  args: BoundedWaitStartupOptions & {
    phase: string;
    onLateFulfilled?: (value: T) => void | Promise<void>;
  },
): Promise<T> {
  const result = await waitForPromiseSettlement(promise, args);
  if (result.status === "fulfilled") {
    return result.value;
  }
  if (result.status === "rejected") {
    throw result.error;
  }
  throw new BoundedWaitError({
    kind: result.status,
    phase: args.phase,
    timeoutMs: args.timeoutMs,
  });
}

export function watchPromiseSettlement(
  promise: Promise<unknown>,
  timeoutMs: number,
  onTimeout: () => void | Promise<void>,
): PromiseSettlementWatchdog {
  let active = true;
  const timer = setTimeout(
    () => {
      if (!active) {
        return;
      }
      active = false;
      void Promise.resolve(onTimeout()).catch(() => undefined);
    },
    Math.max(0, timeoutMs),
  );
  const clear = () => {
    if (!active) {
      return;
    }
    active = false;
    clearTimeout(timer);
  };
  void promise.then(clear, clear);
  return { clear };
}
