/**
 * Sanitizer for recorded UI fixtures.
 *
 * The sanitizer keeps the JSON shape of a recorded fixture (same keys, same
 * array lengths, same primitive types) so the replayed UI still renders, while
 * replacing personal or local data with deterministic placeholders. The same
 * input always produces byte-identical output.
 */

export type SanitizeReport = {
  replaced: Record<string, number>;
};

export type SanitizeResult<T> = {
  value: T;
  report: SanitizeReport;
};

type RuleName =
  | "key-text"
  | "value-path"
  | "value-email"
  | "value-url"
  | "value-token"
  | "value-long"
  | "timestamp"
  | "epoch"
  | "identifier";

const STRUCTURAL_KEY_PATTERN =
  /^(id|.*Id|.*_id|uid|uuid|guid|type|kind|status|state|code|action|tab|surface|domain|scope|role|locale|version|schema|key|index|count|total|page|pageSize|limit|offset|cursor|revision|seq|sequence|order|position|width|height|x|y|size|length|level|depth|mime|mimeType|extension|format|encoding|charset|method|mode|stage|step|phase|severity|priority|visible|hidden|disabled|enabled|readonly|required|optional|default|fallback|source|target|origin|direction|selected|active|expanded|collapsed|checked)$/i;

const TEXT_KEY_PATTERN =
  /^(title|name|author|creator|abstract|summary|body|content|message|note|text|comment|description|label|email|url|uri|href|link|path|file|filePath|dir|directory|folder|token|secret|password|apiKey|api_key|accessToken|refreshToken|authorization|username|user|host|hostname|workspace|profile|libraryName|collectionName|tagName|journal|venue|publisher|doi|isbn|issn)$/i;

const IDENTIFIER_KEY_PATTERN =
  /^(id|.*Id|.*_id|uid|uuid|guid|requestId|taskId|runKey|scopeKey|publicationId|conversationId|backendId|workflowId|productId|assetId|itemId|collectionId|tagId|topicId|sourceId|fileId)$/i;

const EPOCH_KEY_PATTERN = /(^|_)(at|time|timestamp|ms|epoch)$/i;
const EPOCH_KEY_SUFFIX_PATTERN = /(At|Time|Timestamp|Ms)$/;

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const WINDOWS_PATH_PATTERN = /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/;
const POSIX_PATH_PATTERN =
  /(\/Users\/|\/home\/|\/Volumes\/|\/mnt\/|\/tmp\/|\/var\/|\/opt\/|\/private\/|\/root\/|\/workspace\/|\/data\/|\/srv\/)/;
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const CREDENTIAL_URL_PATTERN = /https?:\/\/[^\s]*:[^\s]*@[^\s]*/;
const QUERY_URL_PATTERN = /https?:\/\/[^\s]*\?[^\s]*/;
const FILE_URL_PATTERN = /file:\/\/[^\s]*/;
const JWT_PATTERN = /[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;
const LONG_TOKEN_RUN_PATTERN = /[A-Za-z0-9_-]{32,}/;

const LONG_TEXT_LENGTH = 160;
const TIME_BASE_MS = 1767225600000;

const ALLOWED_TEXT_VALUES = new Set([
  "",
  "0",
  "1",
  "true",
  "false",
  "null",
  "undefined",
  "dashboard",
  "synthesis",
  "workspace",
  "acp-chat",
  "acp-skills",
  "skillrunner",
  "open",
  "closed",
  "running",
  "succeeded",
  "failed",
  "canceled",
  "queued",
  "pending",
  "idle",
  "ready",
  "error",
  "warning",
  "info",
  "debug",
  "live",
  "silent",
  "boundary",
  "readonly",
  "unavailable",
  "none",
  "all",
  "any",
  "left",
  "right",
  "top",
  "bottom",
  "center",
  "start",
  "end",
  "auto",
  "inherit",
  "initial",
  "unset",
  "block",
  "inline",
  "flex",
  "grid",
  "hidden",
  "visible",
  "asc",
  "desc",
  "en-US",
  "zh-CN",
  "zh-TW",
  "ja-JP",
  "fr-FR",
  "de",
  "es-ES",
  "pt-BR",
  "ko-KR",
  "it-IT",
  "ru-RU",
  "GET",
  "POST",
  "PUT",
  "DELETE",
  "PATCH",
  "SELECT",
  "WITH",
  "PRAGMA",
  "text",
  "json",
  "html",
  "markdown",
  "utf-8",
  "utf8",
]);

type SanitizerState = {
  textNumbers: Map<string, number>;
  identifierNumbers: Map<string, number>;
  timeNumbers: Map<string, number>;
  nextTextNumber: number;
  nextIdentifierNumber: number;
  nextTimeNumber: number;
  replaced: Record<string, number>;
};

function createState(): SanitizerState {
  return {
    textNumbers: new Map(),
    identifierNumbers: new Map(),
    timeNumbers: new Map(),
    nextTextNumber: 1,
    nextIdentifierNumber: 1,
    nextTimeNumber: 1,
    replaced: {},
  };
}

function countRule(state: SanitizerState, rule: RuleName): void {
  state.replaced[rule] = (state.replaced[rule] ?? 0) + 1;
}

function textPlaceholder(original: string, state: SanitizerState): string {
  let index = state.textNumbers.get(original);
  if (index === undefined) {
    index = state.nextTextNumber;
    state.nextTextNumber += 1;
    state.textNumbers.set(original, index);
  }
  return `text:${index}`;
}

function identifierPlaceholder(
  original: string,
  state: SanitizerState,
): string {
  let index = state.identifierNumbers.get(original);
  if (index === undefined) {
    index = state.nextIdentifierNumber;
    state.nextIdentifierNumber += 1;
    state.identifierNumbers.set(original, index);
  }
  return `id-${index}`;
}

function timeIndex(original: unknown, state: SanitizerState): number {
  const key = `${typeof original}:${String(original)}`;
  let index = state.timeNumbers.get(key);
  if (index === undefined) {
    index = state.nextTimeNumber;
    state.nextTimeNumber += 1;
    state.timeNumbers.set(key, index);
  }
  return index;
}

function isStructuralKey(key: string, value: unknown): boolean {
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  return STRUCTURAL_KEY_PATTERN.test(key);
}

function isEpochKey(key: string): boolean {
  return EPOCH_KEY_PATTERN.test(key) || EPOCH_KEY_SUFFIX_PATTERN.test(key);
}

function isLongToken(value: string): boolean {
  const run = value.match(LONG_TOKEN_RUN_PATTERN);
  if (!run) {
    return false;
  }
  const candidate = run[0];
  return (
    /[0-9]/.test(candidate) &&
    /[A-Z]/.test(candidate) &&
    /[a-z]/.test(candidate)
  );
}

function detectValueRule(value: string): RuleName | null {
  if (WINDOWS_PATH_PATTERN.test(value) || POSIX_PATH_PATTERN.test(value)) {
    return "value-path";
  }
  if (EMAIL_PATTERN.test(value)) {
    return "value-email";
  }
  if (
    CREDENTIAL_URL_PATTERN.test(value) ||
    QUERY_URL_PATTERN.test(value) ||
    FILE_URL_PATTERN.test(value)
  ) {
    return "value-url";
  }
  if (JWT_PATTERN.test(value) || isLongToken(value)) {
    return "value-token";
  }
  if (value.length > LONG_TEXT_LENGTH) {
    return "value-long";
  }
  return null;
}

function sanitizeString(
  original: string,
  key: string | null,
  state: SanitizerState,
): string {
  if (key !== null && IDENTIFIER_KEY_PATTERN.test(key)) {
    countRule(state, "identifier");
    return identifierPlaceholder(original, state);
  }
  if (ISO_TIMESTAMP_PATTERN.test(original)) {
    countRule(state, "timestamp");
    const index = timeIndex(original, state);
    return new Date(TIME_BASE_MS + index * 1000).toISOString();
  }
  if (
    key !== null &&
    TEXT_KEY_PATTERN.test(key) &&
    !isStructuralKey(key, original) &&
    !ALLOWED_TEXT_VALUES.has(original)
  ) {
    countRule(state, "key-text");
    return textPlaceholder(original, state);
  }
  const valueRule = detectValueRule(original);
  if (valueRule) {
    countRule(state, valueRule);
    return textPlaceholder(original, state);
  }
  return original;
}

function sanitizeValue(
  value: unknown,
  key: string | null,
  state: SanitizerState,
): unknown {
  if (typeof value === "string") {
    return sanitizeString(value, key, state);
  }
  if (typeof value === "number") {
    if (key !== null && isEpochKey(key) && Number.isFinite(value)) {
      countRule(state, "epoch");
      return TIME_BASE_MS + timeIndex(value, state) * 1000;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeValue(entry, null, state));
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [entryKey, entryValue] of Object.entries(value)) {
      result[entryKey] = sanitizeValue(entryValue, entryKey, state);
    }
    return result;
  }
  return value;
}

/**
 * Sanitize any JSON value (objects, arrays, strings, numbers, booleans, null).
 */
export function sanitizeFixtureValue<T>(value: T): SanitizeResult<T> {
  const state = createState();
  const sanitized = sanitizeValue(value, null, state);
  return {
    value: sanitized as T,
    report: { replaced: state.replaced },
  };
}

/**
 * Convenience wrapper for a recorded surface fixture (arbitrary JSON object).
 */
export function sanitizeSurfaceFixture<T>(fixture: T): SanitizeResult<T> {
  return sanitizeFixtureValue(fixture);
}

/**
 * True when a string still looks like personal/local data after sanitization.
 */
export function containsSensitiveText(value: string): boolean {
  return detectValueRule(value) !== null;
}
