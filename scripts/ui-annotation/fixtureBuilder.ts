import {
  actionSignature,
  stableStringify,
  type AnnotationActionResponse,
  type AnnotationHostMessage,
  type AnnotationSurfaceFixture,
} from "../../src/modules/harness/annotation/fixtureTypes";

export type RecordedFrameEvent =
  | { dir: "in"; message: AnnotationHostMessage }
  | {
      dir: "out";
      id: number;
      kind: "message" | "bridge";
      name: string;
      payload: unknown;
    }
  | { dir: "result"; ref: number; value: unknown };

export type BuildFixtureResult = {
  fixture: AnnotationSurfaceFixture;
  warnings: string[];
};

type PendingAction = {
  id: number;
  kind: "message" | "bridge";
  name: string;
  payload: unknown;
  messages: AnnotationHostMessage[];
  result?: unknown;
};

function isHostMessage(value: unknown): value is AnnotationHostMessage {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { type?: unknown }).type === "string"
  );
}

/**
 * Turns one frame's ordered host traffic into a replayable fixture.
 *
 * Inbound messages before the first page action become the initial delivery;
 * every later inbound message belongs to the action that preceded it.
 */
export function buildSurfaceFixture(
  events: RecordedFrameEvent[],
  options: { surface: string; locale: string },
): BuildFixtureResult {
  const warnings: string[] = [];
  const initial: AnnotationHostMessage[] = [];
  const responses: Record<string, AnnotationActionResponse> = {};
  const ambiguous = new Set<string>();
  const pending = new Map<number, PendingAction>();
  let current: PendingAction | null = null;

  const close = (action: PendingAction | null) => {
    if (!action) {
      return;
    }
    const signature = actionSignature(action.kind, action.name, action.payload);
    const response: AnnotationActionResponse = {
      ...(action.kind === "bridge" ? { result: action.result } : {}),
      messages: action.messages,
    };
    const existing = responses[signature];
    if (!existing) {
      responses[signature] = response;
      return;
    }
    if (stableStringify(existing) !== stableStringify(response)) {
      if (!ambiguous.has(signature)) {
        ambiguous.add(signature);
        warnings.push(
          `ambiguous response for ${options.surface} ${signature}; kept the first recording`,
        );
      }
    }
  };

  for (const event of events) {
    if (event.dir === "in") {
      if (!isHostMessage(event.message)) {
        continue;
      }
      if (current) {
        current.messages.push(event.message);
      } else {
        initial.push(event.message);
      }
      continue;
    }
    if (event.dir === "out") {
      close(current);
      current = {
        id: event.id,
        kind: event.kind,
        name: event.name,
        payload: event.payload,
        messages: [],
      };
      pending.set(event.id, current);
      continue;
    }
    const action = pending.get(event.ref);
    if (action) {
      action.result = event.value;
    }
  }
  close(current);

  return {
    fixture: {
      surface: options.surface,
      locale: options.locale,
      initial,
      responses,
      ...(ambiguous.size > 0 ? { ambiguous: [...ambiguous].sort() } : {}),
    },
    warnings,
  };
}
