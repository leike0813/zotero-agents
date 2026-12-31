import { getPref, setPref } from "../../../utils/prefs";
import { joinPath } from "../../../utils/path";
import { delay } from "../../../utils/runtimeCompatibility";
import semver from "semver";
import pkg from "../../../../package.json";
import {
  contentFeedBaseline,
  contentFeedUrl,
  enabledContentMirrors,
  type ContentMirrorId,
} from "../../../shared/contentPackageSources";
import {
  copyRuntimeDirectory,
  ensureRuntimeDirectory,
  getRuntimePersistencePaths,
  listRuntimeChildDirectories,
  readRuntimeTextFile,
  removeRuntimePath,
  runtimePathExists,
  statRuntimePath,
  writeRuntimeBytes,
  writeRuntimeTextFile,
} from "../../runtimePersistence";
import { isDebugModeEnabled } from "../../debugMode";
import {
  resolveRuntimeHostCapabilities,
  resolveRuntimeWindowCandidates,
} from "../../../utils/runtimeBridge";
import {
  BoundedWaitError,
  parseRetryAfterMs,
  resolveNativeAbortControllerConstructor,
  waitForBoundedPromise,
} from "../../../utils/wait";

type DynamicImport = (specifier: string) => Promise<any>;

const dynamicImport: DynamicImport = new Function(
  "specifier",
  "return import(specifier)",
) as DynamicImport;

export type ContentFeedChannel = "stable" | "beta" | "dev";
export type ContentFeedSourceKind = "primary" | "mirror";

export type ContentFeedArtifact = {
  path: string;
  url?: string;
  mirrors?: string[];
  sha256: string;
  size: number;
};

export type ContentPackageRequires = {
  plugin?: string;
  content_api?: string;
  zotero?: string;
};

export type ContentFeedPackage = {
  id: string;
  version: string;
  channel: ContentFeedChannel;
  debug_content: boolean;
  min_plugin_version?: string;
  content_api?: string;
  requires?: ContentPackageRequires;
  artifact: ContentFeedArtifact;
};

export type ContentFeedDocument = {
  schema: "zotero-agents.content-feed.v1";
  feed_id: string;
  channel: ContentFeedChannel;
  debug_content: boolean;
  revision: string;
  updated_at: string;
  publication_sequence?: number;
  packages: ContentFeedPackage[];
};

export type ContentKnownPublication = {
  sequence: number;
  sha256: string;
  version?: string;
  source?: string;
};

export type ContentPackageManifest = {
  schema: "zotero-agents.content-package.v1";
  id: string;
  version: string;
  channel: ContentFeedChannel;
  debug_content: boolean;
  content_api?: string;
  requires?: ContentPackageRequires;
  generated_at?: string;
  revision?: string;
};

export type ContentPackageInstallState = {
  schema: "zotero-agents.content-install-state.v1";
  installed_at: string;
  source_url: string;
  feed_revision: string;
  feed_url?: string;
  feed_source?: string;
  publication_sequence?: number;
  package: ContentFeedPackage;
  package_manifest: ContentPackageManifest;
  official_root: string;
  workflows_root: string;
  skills_root: string;
};

export type ContentPackageAction =
  | "none"
  | "install"
  | "update"
  | "rollback"
  | "replace";

export type ContentPackageStaleState = {
  state: ContentPackageInstallState;
  reason:
    | "official_workflow_root_missing"
    | "official_workflow_manifest_missing";
  path: string;
};

export type ContentPackageStatus = {
  channel: ContentFeedChannel;
  debugMode: boolean;
  officialRoot: string;
  officialWorkflowDir: string;
  officialSkillDir: string;
  statePath: string;
  installed: ContentPackageInstallState | null;
  staleState?: ContentPackageStaleState;
  feeds: Array<{
    kind: ContentFeedSourceKind;
    url: string;
    source?: string;
  }>;
  knownPublication?: ContentKnownPublication;
};

type FeedFetchSuccess = {
  kind: ContentFeedSourceKind;
  url: string;
  source: string;
  feed: ContentFeedDocument;
  sequence?: number;
};

type FeedFetchFailure = {
  kind: ContentFeedSourceKind;
  url: string;
  source?: string;
  error: string;
  code?: string;
  httpStatus?: number;
};

type FeedResolution = {
  selected: FeedFetchSuccess;
  successes: FeedFetchSuccess[];
  failures: FeedFetchFailure[];
};

export type ContentPackageCheckResult =
  | {
      ok: true;
      status: ContentPackageStatus;
      selectedFeedUrl: string;
      selectedSource: string;
      publicationSequence?: number;
      feed: ContentFeedDocument;
      package: ContentFeedPackage;
      action: ContentPackageAction;
      updateAvailable: boolean;
      compatible: boolean;
      incompatibility?: ContentPackageIncompatibility;
      failures: FeedFetchFailure[];
      artifactFeedUrls: string[];
    }
  | {
      ok: false;
      status: ContentPackageStatus;
      code: string;
      message: string;
      failures: FeedFetchFailure[];
    };

export type ContentPackageInstallResult =
  | {
      ok: true;
      status: ContentPackageStatus;
      installed: ContentPackageInstallState;
      previous: ContentPackageInstallState | null;
    }
  | {
      ok: false;
      status: ContentPackageStatus;
      code: string;
      message: string;
      failures?: FeedFetchFailure[];
      downloadFailures?: ContentPackageDownloadFailure[];
    };

export type ContentPackageInstallProgressStage =
  | "check-feed"
  | "download-package"
  | "verify-package"
  | "extract-package"
  | "stage-content"
  | "promote-content"
  | "write-state"
  | "refresh-registry"
  | "complete";

export type ContentPackageInstallProgress = {
  active: boolean;
  stage: ContentPackageInstallProgressStage;
  label: string;
  current: number;
  total: number;
  percent: number;
  download?: ContentPackageDownloadProgress;
};

export type ContentPackageDownloadProgress = {
  receivedBytes: number;
  totalBytes: number;
  attempt: number;
  attempts: number;
};

export type ContentPackageDownloadFailure = {
  url: string;
  code: string;
  message: string;
  httpStatus?: number;
};

type ZipEntry = {
  name: string;
  data: Uint8Array;
};

const STATE_FILE_NAME = "content-package-install-state.json";
const CONTENT_INSTALL_SCHEMA = "zotero-agents.content-install-state.v1";
const CONTENT_FEED_SCHEMA = "zotero-agents.content-feed.v1";
const CONTENT_PACKAGE_SCHEMA = "zotero-agents.content-package.v1";
const FEED_TOTAL_BUDGET_MS = 15_000;
const OFFICIAL_PRIMARY_FEED_BUDGET_MS = 5_000;
export const CONTENT_API_VERSION = "3.0.0";

const CONTENT_PACKAGE_INSTALL_PROGRESS_STEPS: Array<{
  stage: ContentPackageInstallProgressStage;
  label: string;
}> = [
  { stage: "check-feed", label: "Checking feed" },
  { stage: "download-package", label: "Downloading package" },
  { stage: "verify-package", label: "Verifying package" },
  { stage: "extract-package", label: "Extracting package" },
  { stage: "stage-content", label: "Staging content" },
  { stage: "promote-content", label: "Installing content" },
  { stage: "write-state", label: "Saving install state" },
  { stage: "refresh-registry", label: "Refreshing workflows" },
  { stage: "complete", label: "Installation complete" },
];

type ContentPackageInstallProgressListener = (
  progress: ContentPackageInstallProgress | null,
) => void;

let contentPackageInstallProgress: ContentPackageInstallProgress | null = null;
const contentPackageInstallProgressListeners =
  new Set<ContentPackageInstallProgressListener>();

function cloneContentPackageInstallProgress(
  progress: ContentPackageInstallProgress | null,
) {
  return progress
    ? {
        ...progress,
        ...(progress.download ? { download: { ...progress.download } } : {}),
      }
    : null;
}

function notifyContentPackageInstallProgress() {
  const snapshot = cloneContentPackageInstallProgress(
    contentPackageInstallProgress,
  );
  for (const listener of Array.from(contentPackageInstallProgressListeners)) {
    try {
      listener(snapshot);
    } catch {
      // Progress notifications are best-effort UI hints.
    }
  }
}

export function buildContentPackageInstallProgress(
  stage: ContentPackageInstallProgressStage,
  options?: {
    active?: boolean;
    download?: ContentPackageDownloadProgress;
  },
): ContentPackageInstallProgress {
  const total = CONTENT_PACKAGE_INSTALL_PROGRESS_STEPS.length;
  const index = Math.max(
    0,
    CONTENT_PACKAGE_INSTALL_PROGRESS_STEPS.findIndex(
      (entry) => entry.stage === stage,
    ),
  );
  const current = Math.min(total, index + 1);
  return {
    active: options?.active !== false,
    stage,
    label:
      CONTENT_PACKAGE_INSTALL_PROGRESS_STEPS[index]?.label ||
      CONTENT_PACKAGE_INSTALL_PROGRESS_STEPS[0].label,
    current,
    total,
    percent: Math.floor(
      ((current +
        (stage === "download-package" && options?.download
          ? Math.min(
              1,
              options.download.receivedBytes / options.download.totalBytes,
            )
          : 0)) /
        total) *
        100,
    ),
    ...(options?.download ? { download: { ...options.download } } : {}),
  };
}

export function setContentPackageInstallProgress(
  stage: ContentPackageInstallProgressStage,
  options?: {
    active?: boolean;
    download?: ContentPackageDownloadProgress;
  },
) {
  contentPackageInstallProgress = buildContentPackageInstallProgress(
    stage,
    options,
  );
  notifyContentPackageInstallProgress();
  return cloneContentPackageInstallProgress(contentPackageInstallProgress);
}

export function clearContentPackageInstallProgress() {
  if (!contentPackageInstallProgress) {
    return;
  }
  contentPackageInstallProgress = null;
  notifyContentPackageInstallProgress();
}

export function getContentPackageInstallProgressSnapshot() {
  return cloneContentPackageInstallProgress(contentPackageInstallProgress);
}

export function subscribeContentPackageInstallProgress(
  listener: ContentPackageInstallProgressListener,
) {
  contentPackageInstallProgressListeners.add(listener);
  return () => {
    contentPackageInstallProgressListeners.delete(listener);
  };
}

export function resetContentPackageInstallProgressForTests() {
  contentPackageInstallProgress = null;
  contentPackageInstallProgressListeners.clear();
}

export type ContentPackageIncompatibility = {
  code:
    | "plugin_version_unsupported"
    | "content_api_unsupported"
    | "zotero_version_unsupported";
  requirement: string;
  actual: string;
  message: string;
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function normalizeChannel(value: unknown): ContentFeedChannel {
  const channel = normalizeString(value).toLowerCase();
  return channel === "beta" || channel === "dev" ? channel : "stable";
}

function normalizeVersion(value: unknown) {
  const raw = normalizeString(value).replace(/^v/i, "");
  return semver.valid(raw) || raw;
}

function normalizeRequires(value: unknown): ContentPackageRequires | undefined {
  const requires = value as Partial<ContentPackageRequires> | undefined;
  const plugin = normalizeString(requires?.plugin);
  const contentApi = normalizeString(requires?.content_api);
  const zotero = normalizeString(requires?.zotero);
  if (!plugin && !contentApi && !zotero) {
    return undefined;
  }
  return {
    ...(plugin ? { plugin } : {}),
    ...(contentApi ? { content_api: contentApi } : {}),
    ...(zotero ? { zotero } : {}),
  };
}

function feedPrefKey(
  channel: ContentFeedChannel,
  source: ContentFeedSourceKind,
) {
  const suffix = source === "primary" ? "FeedUrl" : "FeedMirrorUrl";
  if (channel === "beta") {
    return `contentBeta${suffix}` as const;
  }
  if (channel === "dev") {
    return `contentDev${suffix}` as const;
  }
  return `contentStable${suffix}` as const;
}

function defaultFeedUrl(
  channel: ContentFeedChannel,
  source: ContentFeedSourceKind,
) {
  if (source === "primary") {
    return contentFeedUrl("github", channel);
  }
  const mirror = enabledContentMirrors[0];
  return mirror ? contentFeedUrl(mirror, channel) : "";
}

type ContentFeedSourceId = "github" | ContentMirrorId | "custom";

type ConfiguredFeedSource = {
  kind: ContentFeedSourceKind;
  url: string;
  source: ContentFeedSourceId;
};

function dedupeFeedSources(sources: ConfiguredFeedSource[]) {
  const seen = new Set<string>();
  return sources.filter((source) => {
    if (!source.url || seen.has(source.url)) {
      return false;
    }
    seen.add(source.url);
    return true;
  });
}

function getCustomFeedSources(channel: ContentFeedChannel) {
  return dedupeFeedSources(
    (["primary", "mirror"] as const)
      .map((kind) => ({
        kind,
        url: normalizeString(getPref(feedPrefKey(channel, kind))),
        source: "custom" as const,
      }))
      .filter((source) => source.url),
  );
}

function getOfficialFeedSources(channel: ContentFeedChannel) {
  return dedupeFeedSources([
    {
      kind: "primary",
      url: contentFeedUrl("github", channel),
      source: "github",
    },
    ...enabledContentMirrors.map((mirror) => ({
      kind: "mirror" as const,
      url: contentFeedUrl(mirror, channel),
      source: mirror,
    })),
  ]);
}

export function getOfficialContentRoot() {
  return joinPath(getRuntimePersistencePaths().root, "content", "official");
}

export function getOfficialWorkflowDir() {
  return joinPath(getOfficialContentRoot(), "workflows");
}

export function getOfficialSkillDir() {
  return joinPath(getOfficialContentRoot(), "skills");
}

export function getContentPackageInstallStatePath() {
  return joinPath(getRuntimePersistencePaths().stateDir, STATE_FILE_NAME);
}

type ContentKnownPublicationMap = Partial<
  Record<ContentFeedChannel, ContentKnownPublication>
>;

function normalizeKnownPublication(
  value: unknown,
): ContentKnownPublication | undefined {
  const entry = value as Partial<ContentKnownPublication> | undefined;
  if (!entry || typeof entry !== "object") {
    return undefined;
  }
  const sequence = entry.sequence;
  const sha256 = normalizeString(entry.sha256).toLowerCase();
  if (
    typeof sequence !== "number" ||
    !Number.isSafeInteger(sequence) ||
    sequence < 0 ||
    !/^sha256:[a-f0-9]{64}$/.test(sha256)
  ) {
    return undefined;
  }
  const version = normalizeString(entry.version);
  const source = normalizeString(entry.source);
  return {
    sequence,
    sha256,
    ...(version ? { version } : {}),
    ...(source ? { source } : {}),
  };
}

function readKnownPublications(): ContentKnownPublicationMap {
  const raw = normalizeString(getPref("contentKnownPublicationsJson"));
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const result: ContentKnownPublicationMap = {};
    for (const channel of ["stable", "beta", "dev"] as const) {
      const entry = normalizeKnownPublication(record[channel]);
      if (entry) {
        result[channel] = entry;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function getKnownPublication(
  channel: ContentFeedChannel,
): ContentKnownPublication {
  const baseline = contentFeedBaseline[channel];
  const saved = readKnownPublications()[channel];
  if (
    saved &&
    (saved.sequence > baseline.sequence ||
      (saved.sequence === baseline.sequence &&
        saved.sha256 === baseline.sha256))
  )
    return saved;
  return { ...baseline };
}

export function getConfiguredContentFeedChannel() {
  const channel = normalizeChannel(getPref("contentFeedChannel"));
  return channel === "dev" && !isDebugModeEnabled() ? "stable" : channel;
}

export function getConfiguredContentFeedUrls(channel?: ContentFeedChannel) {
  const resolvedChannel = channel || getConfiguredContentFeedChannel();
  const customSources = getCustomFeedSources(resolvedChannel);
  return customSources.length > 0
    ? customSources
    : getOfficialFeedSources(resolvedChannel);
}

function parseJsonObject(raw: string, label: string) {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function normalizeArtifact(value: unknown): ContentFeedArtifact {
  const artifact = value as Partial<ContentFeedArtifact> | undefined;
  const path = normalizePackageEntryName(artifact?.path, {
    allowContentPackageFile: false,
    allowContentRoots: false,
    allowRelativeArtifactPath: true,
  });
  const url = normalizeString(artifact?.url);
  const mirrors = Array.isArray(artifact?.mirrors)
    ? artifact.mirrors.map(normalizeString).filter(Boolean)
    : [];
  const sha256 = normalizeString(artifact?.sha256);
  const size = Math.max(0, Number(artifact?.size || 0) || 0);
  if (!path && !url) {
    throw new Error("feed package artifact.path or artifact.url is required");
  }
  if (!/^sha256:[a-f0-9]{64}$/i.test(sha256)) {
    throw new Error("feed package artifact.sha256 is invalid");
  }
  if (size <= 0) {
    throw new Error("feed package artifact.size is invalid");
  }
  return {
    ...(path ? { path } : { path: "" }),
    ...(url ? { url } : {}),
    ...(mirrors.length > 0 ? { mirrors } : {}),
    sha256: sha256.toLowerCase(),
    size,
  };
}

function normalizeFeedPackage(
  value: unknown,
  channel: ContentFeedChannel,
): ContentFeedPackage {
  const entry = value as Partial<ContentFeedPackage> | undefined;
  const id = normalizeString(entry?.id);
  const version = normalizeString(entry?.version);
  const packageChannel = normalizeString(entry?.channel).toLowerCase();
  if (!id) {
    throw new Error("feed package id is missing");
  }
  if (!version) {
    throw new Error("feed package version is missing");
  }
  if (packageChannel !== channel) {
    throw new Error("feed package channel does not match feed channel");
  }
  return {
    id,
    version,
    channel: packageChannel as ContentFeedChannel,
    debug_content: entry?.debug_content === true,
    min_plugin_version: normalizeString(entry?.min_plugin_version) || undefined,
    content_api: normalizeString(entry?.content_api) || undefined,
    requires: normalizeRequires(entry?.requires),
    artifact: normalizeArtifact(entry?.artifact),
  };
}

function normalizeFeedDocument(raw: unknown): ContentFeedDocument {
  const feed = raw as Partial<ContentFeedDocument> | undefined;
  if (feed?.schema !== CONTENT_FEED_SCHEMA) {
    throw new Error("content feed schema is invalid");
  }
  const rawChannel = normalizeString(feed.channel).toLowerCase();
  if (
    rawChannel !== "stable" &&
    rawChannel !== "beta" &&
    rawChannel !== "dev"
  ) {
    throw new Error("content feed channel is invalid");
  }
  const channel = rawChannel as ContentFeedChannel;
  const publicationSequence =
    feed.publication_sequence === undefined
      ? undefined
      : feed.publication_sequence;
  if (
    publicationSequence !== undefined &&
    (typeof publicationSequence !== "number" ||
      !Number.isSafeInteger(publicationSequence) ||
      publicationSequence < 0)
  ) {
    throw new Error("feed publication_sequence is invalid");
  }
  const packages = Array.isArray(feed.packages)
    ? feed.packages.map((entry) => normalizeFeedPackage(entry, channel))
    : [];
  if (packages.length === 0) {
    throw new Error("content feed packages is empty");
  }
  return {
    schema: CONTENT_FEED_SCHEMA,
    feed_id: normalizeString(feed.feed_id),
    channel,
    debug_content: feed.debug_content === true,
    revision: normalizeString(feed.revision),
    updated_at: normalizeString(feed.updated_at),
    ...(publicationSequence !== undefined
      ? { publication_sequence: publicationSequence }
      : {}),
    packages,
  };
}

function normalizePackageManifest(raw: unknown): ContentPackageManifest {
  const manifest = raw as Partial<ContentPackageManifest> | undefined;
  if (manifest?.schema !== CONTENT_PACKAGE_SCHEMA) {
    throw new Error("content package manifest schema is invalid");
  }
  const id = normalizeString(manifest.id);
  const version = normalizeString(manifest.version);
  const rawChannel = normalizeString(manifest.channel).toLowerCase();
  if (
    rawChannel !== "stable" &&
    rawChannel !== "beta" &&
    rawChannel !== "dev"
  ) {
    throw new Error("content package manifest channel is invalid");
  }
  const channel = rawChannel as ContentFeedChannel;
  if (!id) {
    throw new Error("content package manifest id is missing");
  }
  if (!version) {
    throw new Error("content package manifest version is missing");
  }
  return {
    schema: CONTENT_PACKAGE_SCHEMA,
    id,
    version,
    channel,
    debug_content: manifest.debug_content === true,
    content_api: normalizeString(manifest.content_api) || undefined,
    requires: normalizeRequires(manifest.requires),
    generated_at: normalizeString(manifest.generated_at) || undefined,
    revision: normalizeString(manifest.revision) || undefined,
  };
}

export async function readContentPackageInstallState() {
  const raw = await readRuntimeTextFile(getContentPackageInstallStatePath());
  if (!raw.trim()) {
    return null;
  }
  try {
    const parsed = parseJsonObject(raw, "content install state");
    if (parsed.schema !== CONTENT_INSTALL_SCHEMA) {
      return null;
    }
    return parsed as ContentPackageInstallState;
  } catch {
    return null;
  }
}

async function hasRecognizableWorkflowManifest(workflowRoot: string) {
  if (!(await statRuntimePath(workflowRoot)).isDir) {
    return false;
  }
  if (
    (await runtimePathExists(joinPath(workflowRoot, "workflow.json"))) ||
    (await runtimePathExists(joinPath(workflowRoot, "workflow-package.json")))
  ) {
    return true;
  }
  const childDirs = await listRuntimeChildDirectories(workflowRoot);
  for (const childDir of childDirs) {
    if (
      (await runtimePathExists(joinPath(childDir, "workflow.json"))) ||
      (await runtimePathExists(joinPath(childDir, "workflow-package.json")))
    ) {
      return true;
    }
  }
  return false;
}

async function resolveEffectiveContentPackageInstallState(): Promise<{
  installed: ContentPackageInstallState | null;
  staleState?: ContentPackageStaleState;
}> {
  const state = await readContentPackageInstallState();
  if (!state) {
    return { installed: null };
  }
  const workflowRoot = getOfficialWorkflowDir();
  const workflowRootStat = await statRuntimePath(workflowRoot);
  if (!workflowRootStat.isDir) {
    return {
      installed: null,
      staleState: {
        state,
        reason: "official_workflow_root_missing",
        path: workflowRoot,
      },
    };
  }
  if (!(await hasRecognizableWorkflowManifest(workflowRoot))) {
    return {
      installed: null,
      staleState: {
        state,
        reason: "official_workflow_manifest_missing",
        path: workflowRoot,
      },
    };
  }
  return { installed: state };
}

export async function readEffectiveContentPackageInstallState() {
  return (await resolveEffectiveContentPackageInstallState()).installed;
}

async function writeContentPackageInstallState(
  state: ContentPackageInstallState,
) {
  await writeRuntimeTextFile(
    getContentPackageInstallStatePath(),
    `${JSON.stringify(state, null, 2)}\n`,
  );
}

export async function getContentPackageStatus(
  channel?: ContentFeedChannel,
): Promise<ContentPackageStatus> {
  const resolvedChannel = channel || getConfiguredContentFeedChannel();
  const installState = await resolveEffectiveContentPackageInstallState();
  const customSources = getCustomFeedSources(resolvedChannel);
  return {
    channel: resolvedChannel,
    debugMode: isDebugModeEnabled(),
    officialRoot: getOfficialContentRoot(),
    officialWorkflowDir: getOfficialWorkflowDir(),
    officialSkillDir: getOfficialSkillDir(),
    statePath: getContentPackageInstallStatePath(),
    installed: installState.installed,
    ...(installState.staleState ? { staleState: installState.staleState } : {}),
    feeds: getConfiguredContentFeedUrls(resolvedChannel),
    ...(customSources.length === 0
      ? { knownPublication: getKnownPublication(resolvedChannel) }
      : {}),
  };
}

function compactError(error: unknown) {
  const message = normalizeString(
    error && typeof error === "object" && "message" in error
      ? (error as { message?: unknown }).message
      : error,
  );
  return message || "unknown error";
}

async function withContentResponse<T>(
  url: string,
  totalMs: number,
  consume: (
    response: Response,
    wait: <V>(
      promise: Promise<V>,
      phase: string,
      timeoutMs: number,
    ) => Promise<V>,
  ) => Promise<T>,
) {
  const fetchImpl = resolveRuntimeHostCapabilities().fetch;
  if (typeof fetchImpl !== "function") {
    throw new Error("fetch is unavailable");
  }
  const Controller =
    resolveNativeAbortControllerConstructor() ||
    resolveRuntimeWindowCandidates()
      .map((win) => (win as typeof globalThis).AbortController)
      .find((ctor) => typeof ctor === "function");
  const controller = Controller ? new Controller() : undefined;
  const deadline = Date.now() + totalMs;
  const wait = <V>(promise: Promise<V>, phase: string, timeoutMs: number) => {
    const remainingMs = Math.min(timeoutMs, deadline - Date.now());
    if (remainingMs <= 0) {
      // Consume a pending rejection even when the deadline already expired.
      void promise.catch(() => undefined);
      return Promise.reject(
        new BoundedWaitError({
          kind: "timed-out",
          phase,
          timeoutMs: totalMs,
        }),
      );
    }
    return waitForBoundedPromise(promise, {
      phase,
      timeoutMs: remainingMs,
    });
  };
  let response: Response | undefined;
  try {
    response = await waitForBoundedPromise(
      fetchImpl(url, { cache: "no-store", signal: controller?.signal }),
      {
        phase: "content response headers",
        timeoutMs: Math.min(15_000, totalMs),
        onLateFulfilled: (late) => {
          void late.body?.cancel().catch(() => undefined);
        },
      },
    );
    if (!response.ok) {
      throw Object.assign(new Error(`HTTP ${response.status}`), {
        code: "http",
        httpStatus: response.status,
        retryAfterMs:
          response.status === 429
            ? parseRetryAfterMs(response.headers?.get?.("Retry-After"))
            : undefined,
      });
    }
    return await consume(response, wait);
  } catch (error) {
    controller?.abort();
    throw error;
  } finally {
    // Cancellation must not wait on an unresponsive transport.
    if (response?.body && !response.body.locked) {
      void response.body.cancel().catch(() => undefined);
    }
  }
}

async function fetchJson(url: string, timeoutMs: number, retryOn429: boolean) {
  const deadline = Date.now() + timeoutMs;
  const read = (budget: number) =>
    withContentResponse(url, budget, (response, wait) =>
      wait(response.json(), "content feed", budget),
    );
  try {
    return await read(timeoutMs);
  } catch (error) {
    const http = error as { httpStatus?: number; retryAfterMs?: number };
    if (!retryOn429 || http?.httpStatus !== 429) throw error;
    const backoff = http.retryAfterMs ?? 1000;
    if (backoff >= deadline - Date.now()) throw error;
    await delay(backoff);
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw error;
    return read(remaining);
  }
}

async function fetchBytes(
  url: string,
  totalBytes: number,
  onBytes: (receivedBytes: number, complete?: boolean) => void,
) {
  return withContentResponse(url, 120_000, async (response, wait) => {
    if (!response.body) {
      const bytes = new Uint8Array(
        await wait(response.arrayBuffer(), "content body", 30_000),
      );
      onBytes(bytes.byteLength, true);
      return bytes;
    }
    const reader =
      response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
    const bytes = new Uint8Array(totalBytes);
    let receivedBytes = 0;
    let lastReceivedAt = Date.now();
    try {
      while (true) {
        const chunk = await wait(
          reader.read(),
          "content body",
          30_000 - (Date.now() - lastReceivedAt),
        );
        if (chunk.done) break;
        if (!chunk.value.byteLength) continue;
        lastReceivedAt = Date.now();
        receivedBytes += chunk.value.byteLength;
        if (receivedBytes > totalBytes) {
          throw Object.assign(new Error("content package size mismatch"), {
            code: "integrity",
          });
        }
        bytes.set(chunk.value, receivedBytes - chunk.value.byteLength);
        onBytes(receivedBytes);
      }
      onBytes(receivedBytes, true);
      return bytes.subarray(0, receivedBytes);
    } finally {
      void reader.cancel(undefined).catch(() => undefined);
      reader.releaseLock();
    }
  });
}

function getZoteroVersionForCompatibility() {
  const runtime = globalThis as { Zotero?: { version?: string | number } };
  return normalizeVersion(runtime.Zotero?.version || "7.0.0");
}

function formatIncompatibility(args: {
  code: ContentPackageIncompatibility["code"];
  requirement: string;
  actual: string;
  label: string;
}) {
  return {
    code: args.code,
    requirement: args.requirement,
    actual: args.actual,
    message: `${args.label} ${args.actual} does not satisfy ${args.requirement}`,
  };
}

function isVersionSatisfied(actual: string, requirement: string) {
  if (!requirement) {
    return true;
  }
  const normalizedActual = normalizeVersion(actual);
  return semver.valid(normalizedActual)
    ? semver.satisfies(normalizedActual, requirement, {
        includePrerelease: true,
      })
    : false;
}

function resolvePackageRequires(entry: ContentFeedPackage) {
  return {
    ...(entry.requires || {}),
    ...(entry.min_plugin_version && !entry.requires?.plugin
      ? { plugin: `>=${entry.min_plugin_version}` }
      : {}),
    ...(entry.content_api && !entry.requires?.content_api
      ? { content_api: entry.content_api }
      : {}),
  };
}

function checkPackageCompatibility(
  entry: ContentFeedPackage,
): ContentPackageIncompatibility | undefined {
  const requires = resolvePackageRequires(entry);
  if (requires.plugin && !isVersionSatisfied(pkg.version, requires.plugin)) {
    return formatIncompatibility({
      code: "plugin_version_unsupported",
      requirement: requires.plugin,
      actual: pkg.version,
      label: "Plugin version",
    });
  }
  if (
    requires.content_api &&
    !isVersionSatisfied(CONTENT_API_VERSION, requires.content_api)
  ) {
    return formatIncompatibility({
      code: "content_api_unsupported",
      requirement: requires.content_api,
      actual: CONTENT_API_VERSION,
      label: "Content API version",
    });
  }
  if (
    requires.zotero &&
    !isVersionSatisfied(getZoteroVersionForCompatibility(), requires.zotero)
  ) {
    return formatIncompatibility({
      code: "zotero_version_unsupported",
      requirement: requires.zotero,
      actual: getZoteroVersionForCompatibility(),
      label: "Zotero version",
    });
  }
  return undefined;
}

function feedValidationError(
  code:
    | "channel_mismatch"
    | "invalid_feed"
    | "conflict"
    | "stale"
    | "unverifiable",
  message: string,
) {
  return Object.assign(new Error(message), { code });
}

function normalizeFeedResponse(raw: unknown) {
  try {
    return normalizeFeedDocument(raw);
  } catch (error) {
    throw feedValidationError("invalid_feed", compactError(error));
  }
}

function toFeedFailure(
  source: { kind: ContentFeedSourceKind; url: string; source?: string },
  error: unknown,
): FeedFetchFailure {
  const details = error as {
    code?: string;
    httpStatus?: number;
    kind?: string;
  };
  let code = details?.code;
  if (!code) {
    if (error instanceof BoundedWaitError) {
      code = error.kind === "timed-out" ? "timeout" : "canceled";
    } else if (details?.httpStatus) {
      code = "http";
    } else {
      code = "network";
    }
  }
  return {
    kind: source.kind,
    url: source.url,
    ...(source.source ? { source: source.source } : {}),
    error: compactError(error),
    code,
    ...(details?.httpStatus ? { httpStatus: details.httpStatus } : {}),
  };
}

function allFeedsFailed(failures: FeedFetchFailure[], code?: string) {
  const detail = failures
    .map(
      (failure) =>
        `${failure.url} (${failure.code || "error"}: ${failure.error})`,
    )
    .join("; ");
  return Object.assign(
    new Error(
      detail
        ? `all content feeds failed: ${detail}`
        : "all content feeds failed",
    ),
    {
      failures,
      ...(code || failures.some((failure) => failure.code === "conflict")
        ? { code: code || "feed_mirror_mismatch" }
        : {}),
    },
  );
}

function packageIdentity(entry: ContentFeedPackage) {
  return JSON.stringify({
    id: entry.id,
    version: entry.version,
    channel: entry.channel,
    debug_content: entry.debug_content,
    min_plugin_version: entry.min_plugin_version || "",
    content_api: entry.content_api || "",
    requires: entry.requires || {},
    sha256: entry.artifact.sha256,
    size: entry.artifact.size,
  });
}

function validateOfficialFeed(
  feed: ContentFeedDocument,
  known: ContentKnownPublication,
) {
  const entry = latestPackage(feed);
  const sequence = feed.publication_sequence ?? known.sequence;
  if (sequence < known.sequence)
    throw feedValidationError(
      "stale",
      `Publication ${sequence} predates ${known.sequence}`,
    );
  if (
    sequence === known.sequence &&
    (entry.artifact.sha256 !== known.sha256 ||
      (known.version && entry.version !== known.version))
  ) {
    throw feedValidationError(
      feed.publication_sequence === undefined ? "unverifiable" : "conflict",
      "Package does not match the verified publication",
    );
  }
  return sequence;
}

async function resolveOfficialFeed(
  channel: ContentFeedChannel,
  [primary, ...mirrors]: ConfiguredFeedSource[],
): Promise<FeedResolution> {
  const deadline = Date.now() + FEED_TOTAL_BUDGET_MS;
  const failures: FeedFetchFailure[] = [];
  async function attempt(source: ConfiguredFeedSource, budget: number) {
    try {
      const feed = normalizeFeedResponse(
        await fetchJson(source.url, budget, !mirrors.length),
      );
      if (feed.channel !== channel) {
        throw feedValidationError(
          "channel_mismatch",
          `content feed channel ${feed.channel} does not match ${channel}`,
        );
      }
      return { ...source, feed };
    } catch (error) {
      failures.push(toFeedFailure(source, error));
      return undefined;
    }
  }
  type Candidate = ConfiguredFeedSource & {
    feed: ContentFeedDocument;
    sequence: number;
  };
  // Re-read the per-channel floor after network waits. Another check may have finished first.
  function select(
    results: Awaited<ReturnType<typeof attempt>>[],
  ): FeedResolution | undefined {
    const known = getKnownPublication(channel);
    const valid: Candidate[] = [];
    for (const result of results) {
      if (!result) continue;
      try {
        valid.push({
          ...result,
          sequence: validateOfficialFeed(result.feed, known),
        });
      } catch (error) {
        failures.push(toFeedFailure(result, error));
      }
    }
    valid.sort((a, b) => b.sequence - a.sequence);
    const selected = valid[0];
    if (!selected) return;
    const successes = valid.filter(
      (candidate) => candidate.sequence === selected.sequence,
    );
    const entry = latestPackage(selected.feed);
    const identity = packageIdentity(entry);
    if (
      successes.some(
        (candidate) =>
          packageIdentity(latestPackage(candidate.feed)) !== identity,
      )
    ) {
      for (const source of successes)
        failures.push(
          toFeedFailure(
            source,
            feedValidationError(
              "conflict",
              "Different packages for the same publication",
            ),
          ),
        );
      throw allFeedsFailed(failures, "feed_mirror_mismatch");
    }
    for (const source of valid.slice(successes.length)) {
      failures.push({
        kind: source.kind,
        url: source.url,
        source: source.source,
        code: "older",
        error: "A newer publication is available",
      });
    }
    const all = readKnownPublications();
    const record = {
      sequence: selected.sequence,
      sha256: entry.artifact.sha256,
      version: entry.version,
      source: selected.source,
    };
    if (JSON.stringify(all[channel]) !== JSON.stringify(record)) {
      all[channel] = record;
      setPref("contentKnownPublicationsJson", JSON.stringify(all));
    }
    return { selected, successes, failures };
  }
  const first = select([
    await attempt(
      primary,
      mirrors.length ? OFFICIAL_PRIMARY_FEED_BUDGET_MS : FEED_TOTAL_BUDGET_MS,
    ),
  ]);
  if (first) return first;
  const remaining = deadline - Date.now();
  if (remaining > 0 && mirrors.length) {
    const fallback = select(
      await Promise.all(mirrors.map((source) => attempt(source, remaining))),
    );
    if (fallback) return fallback;
  }
  throw allFeedsFailed(failures);
}

async function resolveCustomFeed(
  sources: ConfiguredFeedSource[],
): Promise<FeedResolution> {
  const failures: FeedFetchFailure[] = [];
  for (const source of sources) {
    try {
      const feed = normalizeFeedResponse(
        await fetchJson(
          source.url,
          FEED_TOTAL_BUDGET_MS,
          source === sources.at(-1),
        ),
      );
      const selected: FeedFetchSuccess = { ...source, feed };
      return { selected, successes: [selected], failures };
    } catch (error) {
      failures.push(toFeedFailure(source, error));
    }
  }
  throw allFeedsFailed(failures);
}

const pendingFeeds = new Map<string, Promise<FeedResolution>>();

function resolveFeed(channel: ContentFeedChannel): Promise<FeedResolution> {
  const sources = getConfiguredContentFeedUrls(channel);
  const key = JSON.stringify([channel, sources]);
  const pending = pendingFeeds.get(key);
  if (pending) return pending;
  const request = (
    sources[0]?.source === "custom"
      ? resolveCustomFeed(sources)
      : resolveOfficialFeed(channel, sources)
  ).finally(() => pendingFeeds.delete(key));
  pendingFeeds.set(key, request);
  return request;
}

function latestPackage(feed: ContentFeedDocument) {
  const entry = feed.packages[0];
  if (!entry) {
    throw new Error("content feed has no packages");
  }
  return entry;
}

function isSameInstalledPackage(
  installed: ContentPackageInstallState | null,
  entry: ContentFeedPackage,
  feed: ContentFeedDocument,
) {
  return (
    installed?.feed_revision === feed.revision &&
    installed.package.id === entry.id &&
    installed.package.version === entry.version &&
    installed.package.artifact.sha256 === entry.artifact.sha256
  );
}

function resolvePackageAction(
  installed: ContentPackageInstallState | null,
  entry: ContentFeedPackage,
  feed: ContentFeedDocument,
): ContentPackageAction {
  if (!installed) {
    return "install";
  }
  if (isSameInstalledPackage(installed, entry, feed)) {
    return "none";
  }
  const installedVersion = normalizeVersion(installed.package.version);
  const candidateVersion = normalizeVersion(entry.version);
  if (semver.valid(installedVersion) && semver.valid(candidateVersion)) {
    const compared = semver.compare(candidateVersion, installedVersion);
    if (compared > 0) {
      return "update";
    }
    if (compared < 0) {
      return "rollback";
    }
  }
  return "replace";
}

export async function checkContentPackageUpdate(args?: {
  channel?: ContentFeedChannel;
}): Promise<ContentPackageCheckResult> {
  const channel = args?.channel || getConfiguredContentFeedChannel();
  const status = await getContentPackageStatus(channel);
  try {
    const resolution = await resolveFeed(channel);
    const entry = latestPackage(resolution.selected.feed);
    const incompatibility = checkPackageCompatibility(entry);
    const action = resolvePackageAction(
      status.installed,
      entry,
      resolution.selected.feed,
    );
    return {
      ok: true,
      status:
        resolution.selected.source === "custom"
          ? status
          : { ...status, knownPublication: getKnownPublication(channel) },
      selectedFeedUrl: resolution.selected.url,
      selectedSource: resolution.selected.source,
      ...(resolution.selected.sequence !== undefined
        ? { publicationSequence: resolution.selected.sequence }
        : {}),
      feed: resolution.selected.feed,
      package: entry,
      action,
      updateAvailable: action !== "none",
      compatible: !incompatibility,
      ...(incompatibility ? { incompatibility } : {}),
      failures: resolution.failures,
      artifactFeedUrls: resolution.successes.map((source) => source.url),
    };
  } catch (error) {
    const errorCode =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code || "")
        : "";
    return {
      ok: false,
      status,
      code:
        errorCode === "feed_mirror_mismatch" ||
        compactError(error).startsWith("content feed mirror mismatch")
          ? "feed_mirror_mismatch"
          : "feed_unavailable",
      message: compactError(error),
      failures:
        error && typeof error === "object" && "failures" in error
          ? (error as { failures?: FeedFetchFailure[] }).failures || []
          : [],
    };
  }
}

async function sha256(bytes: Uint8Array) {
  const runtime = globalThis as {
    crypto?: {
      subtle?: {
        digest?: (algorithm: string, data: Uint8Array) => Promise<ArrayBuffer>;
      };
    };
    process?: unknown;
  };
  if (typeof runtime.crypto?.subtle?.digest === "function") {
    const digest = await runtime.crypto.subtle.digest("SHA-256", bytes);
    return `sha256:${Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")}`;
  }
  if (runtime.process) {
    const crypto = await dynamicImport("crypto");
    return `sha256:${crypto.createHash("sha256").update(bytes).digest("hex")}`;
  }
  throw new Error("sha256 runtime is unavailable");
}

function readUint16LE(bytes: Uint8Array, offset: number) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function normalizePackageEntryName(
  value: unknown,
  options?: {
    allowContentPackageFile?: boolean;
    allowContentRoots?: boolean;
    allowRelativeArtifactPath?: boolean;
  },
) {
  const raw = normalizeString(value).replace(/\\/g, "/");
  if (!raw || raw.startsWith("/") || /^[A-Za-z]:/.test(raw)) {
    return "";
  }
  const segments = raw
    .replace(/^\.\/+/, "")
    .split("/")
    .filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    return "";
  }
  const normalized = segments.join("/");
  if (options?.allowRelativeArtifactPath) {
    return normalized;
  }
  if (
    options?.allowContentPackageFile !== false &&
    normalized === "content-package.json"
  ) {
    return normalized;
  }
  if (
    options?.allowContentRoots !== false &&
    (normalized.startsWith("workflows/") || normalized.startsWith("skills/"))
  ) {
    return normalized;
  }
  return "";
}

function readStoredZipEntries(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const Decoder =
    (globalThis as { TextDecoder?: typeof TextDecoder }).TextDecoder ||
    TextDecoder;
  const decoder = new Decoder("utf-8");
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const signature = readUint32LE(bytes, offset);
    if (signature === 0x02014b50 || signature === 0x06054b50) {
      break;
    }
    if (signature !== 0x04034b50) {
      throw new Error("zip local header signature is invalid");
    }
    if (offset + 30 > bytes.length) {
      throw new Error("zip local header is truncated");
    }
    const flags = readUint16LE(bytes, offset + 6);
    const method = readUint16LE(bytes, offset + 8);
    const compressedSize = readUint32LE(bytes, offset + 18);
    const uncompressedSize = readUint32LE(bytes, offset + 22);
    const nameLength = readUint16LE(bytes, offset + 26);
    const extraLength = readUint16LE(bytes, offset + 28);
    if ((flags & 0x0008) !== 0) {
      throw new Error("zip data descriptors are not supported");
    }
    if (method !== 0) {
      throw new Error("compressed zip entries are not supported");
    }
    if (compressedSize !== uncompressedSize) {
      throw new Error("zip stored entry size mismatch");
    }
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLength;
    const dataStart = nameEnd + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (nameEnd > bytes.length || dataEnd > bytes.length) {
      throw new Error("zip entry is truncated");
    }
    const name = normalizePackageEntryName(
      decoder.decode(bytes.slice(nameStart, nameEnd)),
    );
    if (!name) {
      throw new Error("zip entry path is invalid");
    }
    entries.push({
      name,
      data: bytes.slice(dataStart, dataEnd),
    });
    offset = dataEnd;
  }
  return entries.sort((left, right) => left.name.localeCompare(right.name));
}

function resolveArtifactUrl(feedUrl: string, artifactPath: string) {
  return new URL(artifactPath, feedUrl).toString();
}

function artifactUrlBelongsToSource(url: string, source: string) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (source === "github") {
      return (
        hostname === "github.com" ||
        hostname.endsWith(".github.com") ||
        hostname === "githubusercontent.com" ||
        hostname.endsWith(".githubusercontent.com")
      );
    }
    if (source === "gitee") {
      return (
        hostname === "gitee.com" ||
        hostname.endsWith(".gitee.com") ||
        hostname.endsWith(".giteeusercontent.com")
      );
    }
    if (source === "gitcode") {
      return hostname === "gitcode.com" || hostname.endsWith(".gitcode.com");
    }
    return false;
  } catch {
    return false;
  }
}

function prioritizeArtifactUrls(urls: string[], source?: string) {
  const deduped = Array.from(
    new Set(urls.map(normalizeString).filter(Boolean)),
  );
  if (!source || source === "custom") {
    return deduped;
  }
  const local = deduped.filter((url) =>
    artifactUrlBelongsToSource(url, source),
  );
  if (local.length === 0) {
    return deduped;
  }
  return [...local, ...deduped.filter((url) => !local.includes(url))];
}

function resolveArtifactUrls(args: {
  feedUrls: string[];
  artifact: ContentFeedArtifact;
  preferredSource?: string;
}) {
  const explicit = prioritizeArtifactUrls(
    [args.artifact.url || "", ...(args.artifact.mirrors || [])],
    args.preferredSource,
  );
  if (explicit.length > 0) {
    return explicit;
  }
  return Array.from(
    new Set(
      args.feedUrls
        .map((feedUrl) =>
          args.artifact.path
            ? resolveArtifactUrl(feedUrl, args.artifact.path)
            : "",
        )
        .map(normalizeString)
        .filter(Boolean),
    ),
  );
}

async function writeEntriesToStagingRoot(args: {
  stagingRoot: string;
  entries: ZipEntry[];
}) {
  await removeRuntimePath(args.stagingRoot);
  await ensureRuntimeDirectory(args.stagingRoot);
  for (const entry of args.entries) {
    if (entry.name === "content-package.json") {
      continue;
    }
    await writeRuntimeBytes(
      joinPath(args.stagingRoot, ...entry.name.split("/")),
      entry.data,
    );
  }
}

function findContentPackageManifest(entries: ZipEntry[]) {
  const entry = entries.find(
    (candidate) => candidate.name === "content-package.json",
  );
  if (!entry) {
    throw new Error("content package manifest is missing");
  }
  const Decoder =
    (globalThis as { TextDecoder?: typeof TextDecoder }).TextDecoder ||
    TextDecoder;
  return normalizePackageManifest(
    JSON.parse(new Decoder("utf-8").decode(entry.data)),
  );
}

function validatePackageManifestAgainstFeed(args: {
  manifest: ContentPackageManifest;
  feed: ContentFeedDocument;
  entry: ContentFeedPackage;
}) {
  if (args.manifest.id !== args.entry.id) {
    throw new Error("content package id does not match feed");
  }
  if (args.manifest.version !== args.entry.version) {
    throw new Error("content package version does not match feed");
  }
  if (args.manifest.channel !== args.feed.channel) {
    throw new Error("content package channel does not match feed");
  }
  if (args.manifest.debug_content !== args.entry.debug_content) {
    throw new Error("content package debug flag does not match feed");
  }
  if (
    normalizeString(args.manifest.content_api) !==
    normalizeString(args.entry.content_api)
  ) {
    throw new Error("content package content_api does not match feed");
  }
  if (
    JSON.stringify(args.manifest.requires || {}) !==
    JSON.stringify(args.entry.requires || {})
  ) {
    throw new Error("content package requirements do not match feed");
  }
  if (
    (args.feed.channel === "dev" || args.entry.debug_content) &&
    !isDebugModeEnabled()
  ) {
    throw new Error("dev content packages require debug mode");
  }
}

async function copyRuntimeTreeTransactional(args: {
  sourceRoot: string;
  targetRoot: string;
}) {
  const backupRoot = `${args.targetRoot}.backup`;
  const hadTarget = await runtimePathExists(args.targetRoot);
  await removeRuntimePath(backupRoot);
  if (hadTarget) {
    await copyRuntimeDirectoryCompat({
      sourceDir: args.targetRoot,
      targetDir: backupRoot,
    });
  }
  try {
    await copyRuntimeDirectoryCompat({
      sourceDir: args.sourceRoot,
      targetDir: args.targetRoot,
    });
    await removeRuntimePath(backupRoot);
  } catch (error) {
    await removeRuntimePath(args.targetRoot);
    if (hadTarget && (await runtimePathExists(backupRoot))) {
      await copyRuntimeDirectoryCompat({
        sourceDir: backupRoot,
        targetDir: args.targetRoot,
      });
    }
    throw error;
  }
}

async function copyRuntimeDirectoryCompat(args: {
  sourceDir: string;
  targetDir: string;
}) {
  await copyRuntimeDirectory(args);
}

async function fetchPackageBytesWithFallback(args: {
  feedUrls: string[];
  artifact: ContentFeedArtifact;
  preferredSource?: string;
  onDownload: (download: ContentPackageDownloadProgress) => void;
}) {
  const downloadFailures: ContentPackageDownloadFailure[] = [];
  const urls = resolveArtifactUrls(args);
  for (const [index, artifactUrl] of urls.entries()) {
    let lastPublished = 0;
    const publish = (receivedBytes: number, immediate = false) => {
      const now = Date.now();
      if (!immediate && now - lastPublished < 200) return;
      lastPublished = now;
      args.onDownload({
        receivedBytes,
        totalBytes: args.artifact.size,
        attempt: index + 1,
        attempts: urls.length,
      });
    };
    publish(0, true);
    try {
      const bytes = await fetchBytes(artifactUrl, args.artifact.size, publish);
      const digest = await sha256(bytes);
      if (digest !== args.artifact.sha256) {
        throw Object.assign(new Error("content package sha256 mismatch"), {
          code: "integrity",
        });
      }
      if (bytes.byteLength !== args.artifact.size) {
        throw Object.assign(new Error("content package size mismatch"), {
          code: "integrity",
        });
      }
      return { bytes, sourceUrl: artifactUrl };
    } catch (error) {
      const details = error as { code?: string; httpStatus?: number };
      downloadFailures.push({
        url: artifactUrl,
        code:
          error instanceof BoundedWaitError
            ? "timeout"
            : details?.code || "network",
        message: compactError(error),
        ...(details?.httpStatus ? { httpStatus: details.httpStatus } : {}),
      });
    }
  }
  throw Object.assign(
    new Error(
      downloadFailures
        .map((failure) => `${failure.url}: ${failure.message}`)
        .join("; ") || "content package artifact is unavailable",
    ),
    { downloadFailures },
  );
}

export async function installContentPackageFromFeed(args?: {
  channel?: ContentFeedChannel;
  onProgress?: (progress: ContentPackageInstallProgress) => void;
}): Promise<ContentPackageInstallResult> {
  const channel = args?.channel || getConfiguredContentFeedChannel();
  const emitProgress = (
    stage: ContentPackageInstallProgressStage,
    download?: ContentPackageDownloadProgress,
  ) => {
    const progress = buildContentPackageInstallProgress(stage, { download });
    try {
      args?.onProgress?.(progress);
    } catch {
      // Progress callbacks must not affect install correctness.
    }
    return progress;
  };
  const previousStatus = await getContentPackageStatus(channel);
  emitProgress("check-feed");
  const check = await checkContentPackageUpdate({ channel });
  if (!check.ok) {
    return {
      ok: false,
      status: previousStatus,
      code: check.code,
      message: check.message,
      failures: check.failures,
    };
  }
  if (!check.compatible) {
    return {
      ok: false,
      status: previousStatus,
      code: check.incompatibility?.code || "content_package_incompatible",
      message:
        check.incompatibility?.message ||
        "content package is not compatible with this runtime",
    };
  }
  if (
    (check.feed.channel === "dev" || check.package.debug_content) &&
    !isDebugModeEnabled()
  ) {
    return {
      ok: false,
      status: previousStatus,
      code: "debug_mode_required",
      message: "dev content packages require debug mode",
    };
  }

  try {
    const feedUrls = Array.from(
      new Set(
        [
          check.selectedFeedUrl,
          ...check.artifactFeedUrls,
          ...getConfiguredContentFeedUrls(channel).map((source) => source.url),
        ].filter(Boolean),
      ),
    );
    const artifact = await fetchPackageBytesWithFallback({
      feedUrls,
      preferredSource: check.selectedSource,
      artifact: check.package.artifact,
      onDownload: (download) => emitProgress("download-package", download),
    });
    const bytes = artifact.bytes;
    emitProgress("verify-package");
    const entries = readStoredZipEntries(bytes);
    const manifest = findContentPackageManifest(entries);
    validatePackageManifestAgainstFeed({
      manifest,
      feed: check.feed,
      entry: check.package,
    });
    emitProgress("extract-package");
    const stagingRoot = joinPath(
      getRuntimePersistencePaths().tmpDir,
      `content-package-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    );
    emitProgress("stage-content");
    await writeEntriesToStagingRoot({ stagingRoot, entries });
    try {
      emitProgress("promote-content");
      await copyRuntimeTreeTransactional({
        sourceRoot: stagingRoot,
        targetRoot: getOfficialContentRoot(),
      });
    } finally {
      await removeRuntimePath(stagingRoot);
    }
    const state: ContentPackageInstallState = {
      schema: CONTENT_INSTALL_SCHEMA,
      installed_at: new Date().toISOString(),
      source_url: artifact.sourceUrl,
      feed_revision: check.feed.revision,
      ...(check.selectedFeedUrl ? { feed_url: check.selectedFeedUrl } : {}),
      ...(check.selectedSource ? { feed_source: check.selectedSource } : {}),
      ...(check.publicationSequence !== undefined
        ? { publication_sequence: check.publicationSequence }
        : {}),
      package: check.package,
      package_manifest: manifest,
      official_root: getOfficialContentRoot(),
      workflows_root: getOfficialWorkflowDir(),
      skills_root: getOfficialSkillDir(),
    };
    emitProgress("write-state");
    await writeContentPackageInstallState(state);
    return {
      ok: true,
      status: await getContentPackageStatus(channel),
      installed: state,
      previous: previousStatus.installed,
    };
  } catch (error) {
    return {
      ok: false,
      status: await getContentPackageStatus(channel),
      code: "install_failed",
      message: compactError(error),
      ...(error && typeof error === "object" && "downloadFailures" in error
        ? {
            downloadFailures: (
              error as { downloadFailures: ContentPackageDownloadFailure[] }
            ).downloadFailures,
          }
        : {}),
    };
  }
}

export const __contentPackageSubscriptionTestOnly = {
  normalizeFeedDocument,
  normalizePackageManifest,
  readStoredZipEntries,
  sha256,
  defaultFeedUrl,
  buildContentPackageInstallProgress,
};
