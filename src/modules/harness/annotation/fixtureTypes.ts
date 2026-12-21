export type AnnotationHostMessage = {
  type: string;
  payload?: unknown;
};

export type AnnotationActionKind = "message" | "bridge";

export type AnnotationActionResponse = {
  /** Value returned to the page for bridge-style actions. */
  result?: unknown;
  /** Host-to-page messages emitted while handling the action, in order. */
  messages: AnnotationHostMessage[];
};

export type AnnotationSurfaceFixture = {
  surface: string;
  locale: string;
  /** Host-to-page messages delivered on load and on locale switch. */
  initial: AnnotationHostMessage[];
  /** actionSignature -> recorded response. */
  responses: Record<string, AnnotationActionResponse>;
  /** Signatures recorded more than once with different responses. */
  ambiguous?: string[];
};

export type AnnotationPageFixtures = {
  surface: string;
  defaultLocale: string;
  locales: Record<string, AnnotationSurfaceFixture>;
};

function normalize(value: unknown, seen: Set<object>): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  const kind = typeof value;
  if (kind === "string" || kind === "number" || kind === "boolean") {
    return value;
  }
  if (kind === "bigint") {
    return String(value);
  }
  if (kind === "function" || kind === "symbol") {
    return null;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new Error("cyclic payload");
    }
    seen.add(value);
    const items = value.map((item) => normalize(item, seen));
    seen.delete(value);
    return items;
  }
  if (kind === "object") {
    const record = value as Record<string, unknown>;
    if (seen.has(record)) {
      throw new Error("cyclic payload");
    }
    seen.add(record);
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = normalize(record[key], seen);
    }
    seen.delete(record);
    return sorted;
  }
  return null;
}

/** Deterministic JSON with sorted object keys; throws on cyclic input. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(normalize(value, new Set<object>()));
}

/** Stable lookup key for one page-to-host action. */
export function actionSignature(
  kind: AnnotationActionKind,
  name: string,
  payload: unknown,
): string {
  return `${kind}:${name}:${stableStringify(payload ?? null)}`;
}
