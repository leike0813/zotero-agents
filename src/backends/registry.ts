import {
  ACP_BACKEND_TYPE,
  BACKEND_TYPES,
  BUILTIN_PI_BACKEND_DISPLAY_NAME,
  BUILTIN_PI_BACKEND_ID,
  BUILTIN_PI_BACKEND_TYPE,
  PASS_THROUGH_BACKEND_TYPE,
} from "../config/defaults";
import { getPref, setPref } from "../utils/prefs";
import type { LoadedWorkflow } from "../workflows/types";
import {
  parseSettingsRecord,
  serializeSettingsRecord,
} from "../modules/workflow/settings/workflowSettingsDomain";
import { normalizeBackendDisplayName } from "./identity";
import type { BackendInstance, LoadedBackends } from "./types";
import { markAcpBackendConnectionState } from "./identity";
import { compatibleBackendTypesForManifest } from "../workflows/manifestContract";

type BackendsDocument = {
  defaultBackendId?: unknown;
  schemaVersion?: unknown;
  backends?: unknown;
};

type BackendsDocShape = {
  schemaVersion: number;
  entries: unknown[];
};

const BACKENDS_CONFIG_PREF_KEY = "backendsConfigJson";
const WORKFLOW_SETTINGS_PREF_KEY = "workflowSettingsJson";
const TASK_DASHBOARD_HISTORY_PREF_KEY = "taskDashboardHistoryJson";
const BACKENDS_SCHEMA_VERSION = 2;
const ACP_REASONING_CATALOG_LIMIT = 16;
const ACP_AGENT_FAMILIES = [
  "codex",
  "claude-code",
  "opencode",
  "opencode2",
  "gemini-cli",
  "hermes",
  "qwen-code",
  "kilo",
  "codebuddy",
  "kimi-code",
  "unknown",
] as const;

type BackendsRegistryCacheEntry = {
  rawText: string;
  loaded: LoadedBackends;
};

const backendRegistryReadDiagnostics = {
  prefReadCount: 0,
  parseCount: 0,
  normalizeCount: 0,
  cacheHitCount: 0,
  cacheMissCount: 0,
  builtinRewriteCount: 0,
};

let backendRegistryCache: BackendsRegistryCacheEntry | null = null;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function cloneBackendInstance(backend: BackendInstance): BackendInstance {
  return {
    ...backend,
    args: backend.args ? [...backend.args] : undefined,
    env: backend.env ? { ...backend.env } : undefined,
    auth: backend.auth ? { ...backend.auth } : undefined,
    defaults: backend.defaults
      ? {
          ...backend.defaults,
          headers: backend.defaults.headers
            ? { ...backend.defaults.headers }
            : undefined,
        }
      : undefined,
    management_auth: backend.management_auth
      ? { ...backend.management_auth }
      : undefined,
    acp: backend.acp
      ? {
          ...backend.acp,
          skillRoots: backend.acp.skillRoots
            ? [...backend.acp.skillRoots]
            : undefined,
          connectionTest: backend.acp.connectionTest
            ? { ...backend.acp.connectionTest }
            : undefined,
          runtimeOptionsCache: backend.acp.runtimeOptionsCache
            ? {
                ...backend.acp.runtimeOptionsCache,
                modes: backend.acp.runtimeOptionsCache.modes?.map((entry) => ({
                  ...entry,
                })),
                rawModels: backend.acp.runtimeOptionsCache.rawModels?.map(
                  (entry) => ({
                    ...entry,
                  }),
                ),
                displayModels:
                  backend.acp.runtimeOptionsCache.displayModels?.map(
                    (entry) => ({ ...entry }),
                  ),
                reasoningEfforts:
                  backend.acp.runtimeOptionsCache.reasoningEfforts?.map(
                    (entry) => ({ ...entry }),
                  ),
                reasoningCatalogs:
                  backend.acp.runtimeOptionsCache.reasoningCatalogs?.map(
                    (entry) => ({
                      ...entry,
                      reasoningEfforts: entry.reasoningEfforts?.map(
                        (effort) => ({ ...effort }),
                      ),
                    }),
                  ),
                diagnostics: backend.acp.runtimeOptionsCache.diagnostics?.map(
                  (entry) => ({
                    ...entry,
                  }),
                ),
              }
            : undefined,
        }
      : undefined,
  };
}

function cloneLoadedBackends(loaded: LoadedBackends): LoadedBackends {
  return {
    ...loaded,
    backends: loaded.backends.map((entry) => cloneBackendInstance(entry)),
    warnings: [...loaded.warnings],
    errors: [...loaded.errors],
    invalidBackends: { ...loaded.invalidBackends },
  };
}

function cacheLoadedBackends(rawText: string, loaded: LoadedBackends) {
  backendRegistryCache = {
    rawText,
    loaded: cloneLoadedBackends(loaded),
  };
  return cloneLoadedBackends(loaded);
}

export function getBackendsRegistryReadDiagnosticsForTests() {
  return { ...backendRegistryReadDiagnostics };
}

export function resetBackendsRegistryReadDiagnosticsForTests() {
  backendRegistryReadDiagnostics.prefReadCount = 0;
  backendRegistryReadDiagnostics.parseCount = 0;
  backendRegistryReadDiagnostics.normalizeCount = 0;
  backendRegistryReadDiagnostics.cacheHitCount = 0;
  backendRegistryReadDiagnostics.cacheMissCount = 0;
  backendRegistryReadDiagnostics.builtinRewriteCount = 0;
  backendRegistryCache = null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isAcpBackendType(value: unknown) {
  return String(value || "").trim() === ACP_BACKEND_TYPE;
}

function normalizeBackendType(value: unknown): BackendInstance["type"] | null {
  const normalized = String(value || "").trim();
  return (BACKEND_TYPES as readonly string[]).includes(normalized)
    ? (normalized as BackendInstance["type"])
    : null;
}

/**
 * Canonical synthetic Built-in Pi backend. It carries no credentials and is
 * never read from `backendsConfigJson`; the registry supplies it at load time.
 */
export function builtinPiBackendInstance(): BackendInstance {
  return {
    id: BUILTIN_PI_BACKEND_ID,
    displayName: BUILTIN_PI_BACKEND_DISPLAY_NAME,
    type: BUILTIN_PI_BACKEND_TYPE,
    baseUrl: "local://" + BUILTIN_PI_BACKEND_ID,
  };
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }
  return value.map((entry) => String(entry || "").trim()).filter(Boolean);
}

function normalizeStringMap(value: unknown) {
  if (!isObject(value)) {
    return {} as Record<string, string>;
  }
  const normalized: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    const normalizedKey = String(key || "").trim();
    if (!normalizedKey || typeof entry !== "string") {
      continue;
    }
    normalized[normalizedKey] = entry;
  }
  return normalized;
}

function normalizeAcpOptionArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as NonNullable<
      NonNullable<BackendInstance["acp"]>["runtimeOptionsCache"]
    >["rawModels"];
  }
  return value
    .filter(isObject)
    .map((entry) => ({
      id: String(entry.id || "").trim(),
      label: String(entry.label || entry.name || entry.id || "").trim(),
      description: String(entry.description || "").trim() || undefined,
      ...(String(entry.providerId || "").trim()
        ? { providerId: String(entry.providerId).trim() }
        : {}),
      ...(String(entry.providerLabel || "").trim()
        ? { providerLabel: String(entry.providerLabel).trim() }
        : {}),
      ...(String(entry.modelIdentifier || "").trim()
        ? { modelIdentifier: String(entry.modelIdentifier).trim() }
        : {}),
    }))
    .filter((entry) => entry.id && entry.label);
}

function normalizeAcpReasoningSource(
  value: unknown,
): NonNullable<
  NonNullable<
    NonNullable<BackendInstance["acp"]>["runtimeOptionsCache"]
  >["reasoningSource"]
> | null {
  return value === "explicit" || value === "none" ? value : null;
}

function normalizeAcpReasoningCatalogArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as NonNullable<
      NonNullable<
        NonNullable<BackendInstance["acp"]>["runtimeOptionsCache"]
      >["reasoningCatalogs"]
    >;
  }
  return value
    .filter(isObject)
    .map((entry) => ({
      modelId: String(entry.modelId || "").trim(),
      modeId: String(entry.modeId || "").trim(),
      configFingerprint: String(entry.configFingerprint || "").trim(),
      revision: String(entry.revision || "").trim(),
      refreshedAt: String(entry.refreshedAt || "").trim(),
      reasoningSource:
        normalizeAcpReasoningSource(entry.reasoningSource) || undefined,
      reasoningEfforts: normalizeAcpOptionArray(entry.reasoningEfforts),
      currentReasoningEffortId: String(
        entry.currentReasoningEffortId || "",
      ).trim(),
    }))
    .filter((entry) => entry.configFingerprint && entry.revision)
    .slice(-ACP_REASONING_CATALOG_LIMIT);
}

function normalizeBackendsSchemaVersion(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.floor(parsed));
    }
  }
  return 0;
}

function buildInitialBackendsDocument(): {
  schemaVersion: number;
  backends: BackendInstance[];
} {
  return {
    schemaVersion: BACKENDS_SCHEMA_VERSION,
    backends: [],
  };
}

function ensureBackendsPrefsDocument() {
  const raw = String(getPref(BACKENDS_CONFIG_PREF_KEY) || "").trim();
  if (raw) {
    return raw;
  }

  const serialized = JSON.stringify(buildInitialBackendsDocument());
  setPref(BACKENDS_CONFIG_PREF_KEY, serialized);
  return serialized;
}

function normalizeBackendsDocument(parsed: unknown): BackendsDocShape {
  if (Array.isArray(parsed)) {
    return {
      schemaVersion: 0,
      entries: parsed,
    };
  }
  if (!isObject(parsed)) {
    throw new Error(
      "Backends config must be an array or object with backends[]",
    );
  }
  const doc = parsed as BackendsDocument;
  if (!Array.isArray(doc.backends)) {
    throw new Error("Backends config object must contain backends[]");
  }
  return {
    schemaVersion: normalizeBackendsSchemaVersion(doc.schemaVersion),
    entries: doc.backends,
  };
}

function applyBackendIdMappingToWorkflowSettings(args: {
  idMapping: Map<string, string>;
  removedIds: Set<string>;
}) {
  const raw = String(getPref(WORKFLOW_SETTINGS_PREF_KEY) || "").trim();
  if (!raw) {
    return false;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!isObject(parsed)) {
    return false;
  }
  const record = parseSettingsRecord(parsed);
  if (Object.keys(record).length === 0) {
    return false;
  }
  let changed = false;
  const next = { ...record };
  for (const [workflowId, value] of Object.entries(record)) {
    const options = { ...value };
    const backendId = String(options.backendId || "").trim();
    if (!backendId) {
      continue;
    }
    const mappedId = args.idMapping.get(backendId);
    if (mappedId) {
      options.backendId = mappedId;
      next[workflowId] = options;
      changed = true;
      continue;
    }
    if (args.removedIds.has(backendId)) {
      delete options.backendId;
      next[workflowId] = options;
      changed = true;
    }
  }
  if (!changed) {
    return false;
  }
  setPref(WORKFLOW_SETTINGS_PREF_KEY, serializeSettingsRecord(next));
  return true;
}

function rewriteHistoryRecordIdPrefix(
  recordId: string,
  from: string,
  to: string,
) {
  if (!recordId || !from || !to) {
    return recordId;
  }
  const prefix = `${from}:`;
  if (!recordId.startsWith(prefix)) {
    return recordId;
  }
  return `${to}:${recordId.slice(prefix.length)}`;
}

function applyBackendIdMappingToTaskHistory(args: {
  idMapping: Map<string, string>;
  removedIds: Set<string>;
}) {
  const raw = String(getPref(TASK_DASHBOARD_HISTORY_PREF_KEY) || "").trim();
  if (!raw) {
    return false;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  const rows = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.records)
      ? parsed.records
      : null;
  if (!rows) {
    return false;
  }
  let changed = false;
  const nextRows: unknown[] = [];
  for (const row of rows) {
    if (!isObject(row)) {
      nextRows.push(row);
      continue;
    }
    const nextRow = { ...row };
    const backendId = String(nextRow.backendId || "").trim();
    if (!backendId) {
      nextRows.push(nextRow);
      continue;
    }
    if (args.removedIds.has(backendId)) {
      changed = true;
      continue;
    }
    const mappedId = args.idMapping.get(backendId);
    if (!mappedId || mappedId === backendId) {
      nextRows.push(nextRow);
      continue;
    }
    nextRow.backendId = mappedId;
    nextRow.id = rewriteHistoryRecordIdPrefix(
      String(nextRow.id || ""),
      backendId,
      mappedId,
    );
    nextRows.push(nextRow);
    changed = true;
  }
  if (!changed) {
    return false;
  }
  setPref(
    TASK_DASHBOARD_HISTORY_PREF_KEY,
    JSON.stringify({
      records: nextRows,
    }),
  );
  return true;
}

function syncBackendReferences(args: {
  idMapping: Map<string, string>;
  removedIds?: Set<string>;
}) {
  const removedIds = args.removedIds || new Set<string>();
  applyBackendIdMappingToWorkflowSettings({
    idMapping: args.idMapping,
    removedIds,
  });
  applyBackendIdMappingToTaskHistory({
    idMapping: args.idMapping,
    removedIds,
  });
}

function normalizeBackendEntry(
  rawEntry: unknown,
  index: number,
): { backend?: BackendInstance; error?: string } {
  if (!isObject(rawEntry)) {
    return { error: `entry[${index}] must be an object` };
  }

  const idRaw = rawEntry.id;
  const typeRaw = rawEntry.type;
  const baseUrlRaw = rawEntry.baseUrl ?? rawEntry.base_url;
  if (!isNonEmptyString(idRaw)) {
    return { error: `entry[${index}] missing non-empty id` };
  }
  if (!isNonEmptyString(typeRaw)) {
    return { error: `entry[${index}] (${idRaw}) missing non-empty type` };
  }
  const id = idRaw.trim();
  const displayName = normalizeBackendDisplayName(rawEntry.displayName, id);
  const type = normalizeBackendType(typeRaw);
  if (!type) {
    return {
      error: `entry[${index}] (${id}) type must be one of ${BACKEND_TYPES.join(", ")}`,
    };
  }
  const enabled = rawEntry.enabled !== false;
  if (type === BUILTIN_PI_BACKEND_TYPE) {
    // Synthetic backend: never read editable fields or credentials from prefs.
    return { backend: builtinPiBackendInstance() };
  }
  const isAcp = isAcpBackendType(type);
  const isPassThrough = type === PASS_THROUGH_BACKEND_TYPE;
  const baseUrl = isAcp
    ? isNonEmptyString(baseUrlRaw)
      ? baseUrlRaw.trim()
      : `local://${id}`
    : String(baseUrlRaw || "").trim();

  if (!isAcp && !isPassThrough) {
    if (!isNonEmptyString(baseUrlRaw)) {
      return { error: `entry[${index}] (${id}) missing non-empty baseUrl` };
    }
    try {
      const parsed = new URL(baseUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return {
          error: `entry[${index}] (${id}) baseUrl protocol must be http/https`,
        };
      }
    } catch {
      return { error: `entry[${index}] (${id}) baseUrl is not a valid URL` };
    }
  } else if (isPassThrough && !isNonEmptyString(baseUrlRaw)) {
    return { error: `entry[${index}] (${id}) missing non-empty baseUrl` };
  } else if (isAcp && !isNonEmptyString(rawEntry.command)) {
    return { error: `entry[${index}] (${id}) missing non-empty command` };
  }

  const authRaw = rawEntry.auth;
  let auth: BackendInstance["auth"] | undefined;
  if (typeof authRaw !== "undefined") {
    if (!isObject(authRaw)) {
      return { error: `entry[${index}] (${id}) auth must be an object` };
    }
    const kindRaw = authRaw.kind;
    const tokenRaw = authRaw.token;
    if (
      typeof kindRaw !== "undefined" &&
      kindRaw !== "none" &&
      kindRaw !== "bearer"
    ) {
      return {
        error: `entry[${index}] (${id}) auth.kind must be "none" or "bearer"`,
      };
    }
    if (kindRaw === "bearer") {
      if (!isNonEmptyString(tokenRaw)) {
        return {
          error: `entry[${index}] (${id}) auth.token is required for bearer auth`,
        };
      }
      auth = {
        kind: "bearer",
        token: tokenRaw.trim(),
      };
    } else {
      auth = {
        kind: "none",
      };
    }
  }

  const managementAuthRaw = rawEntry.management_auth ?? rawEntry.managementAuth;
  let managementAuth: BackendInstance["management_auth"] | undefined;
  if (typeof managementAuthRaw !== "undefined") {
    if (!isObject(managementAuthRaw)) {
      return {
        error: `entry[${index}] (${id}) management_auth must be an object`,
      };
    }
    const kindRaw = managementAuthRaw.kind;
    if (
      typeof kindRaw !== "undefined" &&
      kindRaw !== "none" &&
      kindRaw !== "basic"
    ) {
      return {
        error: `entry[${index}] (${id}) management_auth.kind must be "none" or "basic"`,
      };
    }
    if (kindRaw === "basic") {
      const usernameRaw = managementAuthRaw.username;
      const passwordRaw = managementAuthRaw.password;
      if (!isNonEmptyString(usernameRaw) || !isNonEmptyString(passwordRaw)) {
        return {
          error: `entry[${index}] (${id}) management_auth.username/password are required for basic auth`,
        };
      }
      managementAuth = {
        kind: "basic",
        username: usernameRaw.trim(),
        password: passwordRaw.trim(),
      };
    } else {
      managementAuth = {
        kind: "none",
      };
    }
  }

  const defaultsRaw = rawEntry.defaults;
  let defaults: BackendInstance["defaults"] | undefined;
  if (typeof defaultsRaw !== "undefined") {
    if (!isObject(defaultsRaw)) {
      return { error: `entry[${index}] (${id}) defaults must be an object` };
    }
    const headersRaw = defaultsRaw.headers;
    const timeoutRaw = defaultsRaw.timeout_ms;
    const headers: Record<string, string> = {};
    if (typeof headersRaw !== "undefined") {
      if (!isObject(headersRaw)) {
        return {
          error: `entry[${index}] (${id}) defaults.headers must be an object`,
        };
      }
      for (const [key, value] of Object.entries(headersRaw)) {
        if (typeof value !== "string") {
          return {
            error: `entry[${index}] (${id}) defaults.headers.${key} must be a string`,
          };
        }
        headers[key] = value;
      }
    }

    if (
      typeof timeoutRaw !== "undefined" &&
      (typeof timeoutRaw !== "number" ||
        !Number.isFinite(timeoutRaw) ||
        timeoutRaw <= 0)
    ) {
      return {
        error: `entry[${index}] (${id}) defaults.timeout_ms must be a positive number`,
      };
    }

    defaults = {
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(typeof timeoutRaw === "number" ? { timeout_ms: timeoutRaw } : {}),
    };
  }

  const command = isAcp ? String(rawEntry.command || "").trim() : "";
  const args = isAcp ? normalizeStringArray(rawEntry.args) : [];
  const env = isAcp ? normalizeStringMap(rawEntry.env) : {};
  let acp: BackendInstance["acp"] | undefined;
  if (isAcp && typeof rawEntry.acp !== "undefined") {
    if (!isObject(rawEntry.acp)) {
      return { error: `entry[${index}] (${id}) acp must be an object` };
    }
    const agentFamilyRaw = String(rawEntry.acp.agentFamily || "").trim();
    const agentFamily = (ACP_AGENT_FAMILIES as readonly string[]).includes(
      agentFamilyRaw,
    )
      ? (agentFamilyRaw as NonNullable<
          NonNullable<BackendInstance["acp"]>["agentFamily"]
        >)
      : undefined;
    const skillRoots = normalizeStringArray(rawEntry.acp.skillRoots);
    const connectionTestRaw = rawEntry.acp.connectionTest;
    const runtimeOptionsCacheRaw = rawEntry.acp.runtimeOptionsCache;
    const connectionTest = isObject(connectionTestRaw)
      ? ({
          status:
            connectionTestRaw.status === "passed" ||
            connectionTestRaw.status === "failed" ||
            connectionTestRaw.status === "stale" ||
            connectionTestRaw.status === "untested"
              ? connectionTestRaw.status
              : "untested",
          testedAt:
            String(connectionTestRaw.testedAt || "").trim() || undefined,
          configFingerprint:
            String(connectionTestRaw.configFingerprint || "").trim() ||
            undefined,
          error: String(connectionTestRaw.error || "").trim() || undefined,
        } satisfies NonNullable<
          NonNullable<BackendInstance["acp"]>["connectionTest"]
        >)
      : undefined;
    const cacheRawModels: { id: string; label: string }[] =
      (isObject(runtimeOptionsCacheRaw)
        ? normalizeAcpOptionArray(runtimeOptionsCacheRaw.rawModels)
        : []) || [];
    const cacheCurrentRawModelId = isObject(runtimeOptionsCacheRaw)
      ? String(runtimeOptionsCacheRaw.currentRawModelId || "").trim()
      : "";
    // Caches written before reasoning became explicit-only: their reasoning
    // list was folded out of model ids, so it carries no backend value.
    const legacyDerivedReasoning =
      isObject(runtimeOptionsCacheRaw) &&
      runtimeOptionsCacheRaw.reasoningSource === "model-derived";
    const runtimeOptionsCache = isObject(runtimeOptionsCacheRaw)
      ? {
          refreshedAt:
            String(runtimeOptionsCacheRaw.refreshedAt || "").trim() ||
            undefined,
          revision:
            String(runtimeOptionsCacheRaw.revision || "").trim() || undefined,
          source:
            runtimeOptionsCacheRaw.source === "acp-probe" ||
            runtimeOptionsCacheRaw.source === "session" ||
            runtimeOptionsCacheRaw.source === "persisted"
              ? (runtimeOptionsCacheRaw.source as
                  | "acp-probe"
                  | "session"
                  | "persisted")
              : undefined,
          status:
            runtimeOptionsCacheRaw.status === "ready" ||
            runtimeOptionsCacheRaw.status === "stale" ||
            runtimeOptionsCacheRaw.status === "unavailable"
              ? (runtimeOptionsCacheRaw.status as
                  | "ready"
                  | "stale"
                  | "unavailable")
              : undefined,
          diagnostics: Array.isArray(runtimeOptionsCacheRaw.diagnostics)
            ? runtimeOptionsCacheRaw.diagnostics
                .filter(isObject)
                .map((entry) => ({
                  code: String(entry.code || "").trim(),
                  message: String(entry.message || "").trim(),
                }))
                .filter((entry) => entry.code && entry.message)
            : undefined,
          modes: normalizeAcpOptionArray(runtimeOptionsCacheRaw.modes),
          currentModeId: String(
            runtimeOptionsCacheRaw.currentModeId || "",
          ).trim(),
          rawModels: cacheRawModels,
          currentRawModelId: cacheCurrentRawModelId,
          displayModels: cacheRawModels.length
            ? cacheRawModels.map((entry) => ({ ...entry }))
            : normalizeAcpOptionArray(runtimeOptionsCacheRaw.displayModels),
          currentDisplayModelId: cacheRawModels.length
            ? cacheCurrentRawModelId
            : String(runtimeOptionsCacheRaw.currentDisplayModelId || "").trim(),
          reasoningEfforts: legacyDerivedReasoning
            ? []
            : normalizeAcpOptionArray(runtimeOptionsCacheRaw.reasoningEfforts),
          currentReasoningEffortId: legacyDerivedReasoning
            ? ""
            : String(
                runtimeOptionsCacheRaw.currentReasoningEffortId || "",
              ).trim(),
          reasoningSource:
            (legacyDerivedReasoning
              ? "none"
              : normalizeAcpReasoningSource(
                  runtimeOptionsCacheRaw.reasoningSource,
                )) || undefined,
          reasoningCatalogs: normalizeAcpReasoningCatalogArray(
            runtimeOptionsCacheRaw.reasoningCatalogs,
          ),
        }
      : undefined;
    acp = {
      ...(agentFamily ? { agentFamily } : {}),
      ...(skillRoots.length > 0 ? { skillRoots } : {}),
      ...(connectionTest ? { connectionTest } : {}),
      ...(runtimeOptionsCache ? { runtimeOptionsCache } : {}),
    };
  }

  const backend: BackendInstance = {
    id,
    displayName,
    type,
    baseUrl,
    ...(enabled === false ? { enabled: false } : {}),
    ...(command ? { command } : {}),
    ...(args.length > 0 ? { args } : {}),
    ...(Object.keys(env).length > 0 ? { env } : {}),
    ...(auth ? { auth } : {}),
    ...(defaults ? { defaults } : {}),
    ...(managementAuth ? { management_auth: managementAuth } : {}),
    ...(acp ? { acp } : {}),
  };
  return {
    backend: isAcp ? markAcpBackendConnectionState(backend) : backend,
  };
}

export function syncBackendReferenceState(args: {
  idMapping?: Map<string, string>;
  removedIds?: Iterable<string>;
}) {
  const mapping = args.idMapping || new Map<string, string>();
  const removedIds = new Set<string>(args.removedIds || []);
  if (mapping.size === 0 && removedIds.size === 0) {
    return false;
  }
  syncBackendReferences({
    idMapping: mapping,
    removedIds,
  });
  return true;
}

export function createBackendsPrefsDocument(backends: BackendInstance[]) {
  return {
    schemaVersion: BACKENDS_SCHEMA_VERSION,
    backends,
  };
}

export function loadBackendsRegistrySync(): LoadedBackends {
  const sourcePath = "prefs";
  const warnings: string[] = [];
  const errors: string[] = [];
  const invalidBackends: Record<string, string> = {};

  const rawText = ensureBackendsPrefsDocument();
  backendRegistryReadDiagnostics.prefReadCount += 1;
  if (backendRegistryCache?.rawText === rawText) {
    backendRegistryReadDiagnostics.cacheHitCount += 1;
    return cloneLoadedBackends(backendRegistryCache.loaded);
  }
  backendRegistryReadDiagnostics.cacheMissCount += 1;

  let parsed: unknown;
  try {
    backendRegistryReadDiagnostics.parseCount += 1;
    parsed = JSON.parse(rawText);
  } catch (error) {
    const fatalError = `Invalid backends JSON in prefs (${String(error)})`;
    return cacheLoadedBackends(rawText, {
      sourcePath,
      backends: [],
      warnings,
      errors,
      invalidBackends,
      fatalError,
    });
  }

  let normalized: BackendsDocShape;
  try {
    backendRegistryReadDiagnostics.normalizeCount += 1;
    normalized = normalizeBackendsDocument(parsed);
  } catch (error) {
    const fatalError = `Invalid backends config structure in prefs (${String(error)})`;
    return cacheLoadedBackends(rawText, {
      sourcePath,
      backends: [],
      warnings,
      errors,
      invalidBackends,
      fatalError,
    });
  }

  const validBackends: BackendInstance[] = [];
  const seenBackendIds = new Set<string>();
  for (let i = 0; i < normalized.entries.length; i++) {
    const normalizedEntry = normalizeBackendEntry(normalized.entries[i], i);
    if (!normalizedEntry.backend) {
      errors.push(normalizedEntry.error || `entry[${i}] invalid`);
      continue;
    }
    const backend = normalizedEntry.backend;
    if (seenBackendIds.has(backend.id)) {
      const reason = `duplicated backend id "${backend.id}"`;
      errors.push(reason);
      invalidBackends[backend.id] = reason;
      continue;
    }
    seenBackendIds.add(backend.id);
    validBackends.push(backend);
  }

  if (!validBackends.some((backend) => backend.id === BUILTIN_PI_BACKEND_ID)) {
    validBackends.push(builtinPiBackendInstance());
  }

  for (const reason of errors) {
    const idMatch = reason.match(/(?:\(|id ")([^)"\s]+)(?:\)|")?/);
    if (idMatch?.[1]) {
      invalidBackends[idMatch[1]] = reason;
    }
  }

  return cacheLoadedBackends(rawText, {
    sourcePath,
    backends: validBackends,
    warnings,
    errors,
    invalidBackends,
  });
}

export async function loadBackendsRegistry(): Promise<LoadedBackends> {
  return loadBackendsRegistrySync();
}

export function listBackendInstancesSync() {
  const loaded = loadBackendsRegistrySync();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }
  return loaded.backends;
}

export async function listBackendInstances() {
  const loaded = loadBackendsRegistrySync();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }
  return loaded.backends;
}

function resolveCompatibleBackendTypesForWorkflow(workflow: LoadedWorkflow) {
  return compatibleBackendTypesForManifest(workflow.manifest);
}

function sortBackendsByCompatibilityPriority(
  backends: BackendInstance[],
  compatibleBackendTypes: string[],
) {
  const priority = new Map(
    compatibleBackendTypes.map((backendType, index) => [backendType, index]),
  );
  return [...backends].sort((left, right) => {
    const leftPriority = priority.get(left.type) ?? Number.MAX_SAFE_INTEGER;
    const rightPriority = priority.get(right.type) ?? Number.MAX_SAFE_INTEGER;
    return leftPriority - rightPriority;
  });
}

export async function listBackendsForProvider(providerType: string) {
  const loaded = await loadBackendsRegistry();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }
  const normalizedType = String(providerType || "").trim();
  if (!normalizedType) {
    return [];
  }
  return loaded.backends.filter((backend) => backend.type === normalizedType);
}

export async function listBackendsForWorkflow(workflow: LoadedWorkflow) {
  const loaded = await loadBackendsRegistry();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }
  const compatibleBackendTypes =
    resolveCompatibleBackendTypesForWorkflow(workflow);
  if (compatibleBackendTypes.length === 0) {
    return [];
  }
  return sortBackendsByCompatibilityPriority(
    loaded.backends.filter((backend) =>
      compatibleBackendTypes.includes(backend.type),
    ),
    compatibleBackendTypes,
  );
}

export async function resolveBackendForWorkflow(
  workflow: LoadedWorkflow,
  options?: {
    preferredBackendId?: string;
    strictPreferredBackendId?: boolean;
  },
) {
  const loaded = await loadBackendsRegistry();
  if (loaded.fatalError) {
    throw new Error(loaded.fatalError);
  }

  const byId = new Map(loaded.backends.map((backend) => [backend.id, backend]));
  const compatibleBackendTypes =
    resolveCompatibleBackendTypesForWorkflow(workflow);
  if (compatibleBackendTypes.length === 0) {
    throw new Error(
      `Workflow ${workflow.manifest.id} does not declare provider`,
    );
  }
  const backendsByType = sortBackendsByCompatibilityPriority(
    loaded.backends.filter((backend) =>
      compatibleBackendTypes.includes(backend.type),
    ),
    compatibleBackendTypes,
  );
  if (backendsByType.length === 0) {
    throw new Error(
      `No backend profiles found for workflow ${workflow.manifest.id} (compatible types=${compatibleBackendTypes.join(",")})`,
    );
  }

  const preferredBackendId = String(options?.preferredBackendId || "").trim();
  const strictPreferredBackendId = options?.strictPreferredBackendId !== false;
  if (preferredBackendId) {
    const preferredMatched = byId.get(preferredBackendId);
    if (preferredMatched) {
      if (!compatibleBackendTypes.includes(preferredMatched.type)) {
        if (!strictPreferredBackendId) {
          return backendsByType[0];
        }
        throw new Error(
          `Unknown or incompatible backendId "${preferredBackendId}" for workflow ${workflow.manifest.id} (compatible types=${compatibleBackendTypes.join(",")})`,
        );
      }
      return preferredMatched;
    }
    const preferredInvalidReason = loaded.invalidBackends[preferredBackendId];
    if (preferredInvalidReason) {
      if (!strictPreferredBackendId) {
        return backendsByType[0];
      }
      throw new Error(
        `Backend "${preferredBackendId}" is invalid for workflow ${workflow.manifest.id}: ${preferredInvalidReason}`,
      );
    }
    if (!strictPreferredBackendId) {
      return backendsByType[0];
    }
    throw new Error(
      `Unknown or incompatible backendId "${preferredBackendId}" for workflow ${workflow.manifest.id} (compatible types=${compatibleBackendTypes.join(",")})`,
    );
  }

  return backendsByType[0];
}
