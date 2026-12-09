import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { watch, type FSWatcher } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  rebuildSynthesisRetrievalExplorerRequest,
  SynthesisClientError,
  type SynthesisClient,
  type SynthesisRetrievalExplorerRequest,
  type SynthesisRetrievalExplorerResult,
} from "../packages/synthesis-contracts/src/index";
import {
  applySynthesisUiAction,
  buildSynthesisUiSnapshot,
  createDefaultSynthesisUiState,
  mergeSynthesisUiSnapshotInput,
  resolveSynthesisIndexPage,
  synthesisWorkbenchReadSurface,
  type SynthesisUiActionOperation,
  type SynthesisUiSnapshotInput,
  type SynthesisUiState,
} from "../src/modules/synthesis/uiModel";
import { parseHarnessEnv } from "../src/modules/harness/env";
import { readHarnessIndexPage } from "../src/modules/harness/synthesisReadonlyIndex";
import { unavailableReadonlyDigest } from "../src/modules/harness/synthesisReadonlyTopic";
import type { SynthesisWorkbenchRetrievalSnapshot } from "../src/shared/synthesisWorkbenchWireContract";
import { isTransientStorageBusyError } from "../src/modules/guardedSqlite";
import { createSynthesisReadonlyClient } from "../src/modules/harness/synthesisReadonlyClient";
import { buildHarnessSynthesisI18nEnvelope } from "../src/modules/harness/synthesisWorkbenchI18nEnvelope";
import {
  toSynthesisUiSnapshotInput,
  toSynthesisWorkbenchPaperDigestReadRequest,
  toSynthesisWorkbenchReadState,
} from "../src/modules/synthesisClient/workbenchUiAdapter";
import {
  installReadonlyZoteroPrefs,
  readZoteroPrefsStore,
  resolveZoteroPrefsPath,
} from "../src/modules/harness/prefsReadonly";

const __filename = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(__filename), "..");
const contentRoot = path.join(root, "addon", "content");
const envPath = path.join(root, ".env");

type HarnessMessage = { type: string; payload: unknown };

const SYNTHESIS_I18N_MESSAGE_TYPES = new Set([
  "synthesis:init",
  "synthesis:snapshot",
  "synthesis:chrome",
  "synthesis:surface",
  "synthesis:surface-error",
]);

type SynthesisRuntime = {
  state: SynthesisUiState;
  input: SynthesisUiSnapshotInput;
  warnings: SynthesisUiActionOperation[];
};

type HarnessResult = {
  messages: HarnessMessage[];
  actionLog: Record<string, unknown>[];
  continuation?: number;
};

const diagnostics: string[] = [];
const actionLog: Array<Record<string, unknown>> = [];
let dashboardModel: Awaited<
  ReturnType<
    typeof import("../src/modules/harness/dashboardReadonlyModel").createDashboardReadonlyModel
  >
> | null = null;
let assistantSession: Awaited<
  ReturnType<
    typeof import("../src/modules/harness/assistantReadonlyPublication").createAssistantReadonlyPublicationSession
  >
> | null = null;
let synthesisSession: ReturnType<typeof createHarnessSynthesisSession> | null =
  null;
let closeSynthesis: (() => void) | undefined;
let workspaceBundle: string | null = null;
let synthesisBundle: string | null = null;
let dashboardBundle: string | null = null;
let assistantWorkspaceBundle: string | null = null;
let acpChildBundle: string | null = null;
let prototypeWorkspaceBundle: string | null = null;
let bundleBuildError = "";
let liveReloadSeq = 0;
let liveReloadTimer: ReturnType<typeof setTimeout> | undefined;
const liveReloadClients = new Set<ServerResponse>();
const watchers: FSWatcher[] = [];

function nowIso() {
  return new Date().toISOString();
}

function logAction(
  source: string,
  action: string,
  payload?: Record<string, unknown>,
  readonlyReason = "readonly",
) {
  const entry = {
    id: `harness-${actionLog.length + 1}`,
    ts: nowIso(),
    source,
    action,
    payload: payload || {},
    readonlyReason,
    message: `Readonly harness blocked ${source}:${action} (${readonlyReason})`,
  };
  actionLog.unshift(entry);
  actionLog.splice(80);
  return entry;
}

function readonlyReasonForAction(action: string) {
  if (action.includes("copy")) return "clipboard";
  if (action.includes("open") || action.includes("export")) return "host-api";
  if (
    action.includes("run") ||
    action.includes("submit") ||
    action.includes("cancel") ||
    action.includes("connect") ||
    action.includes("reply")
  ) {
    return "backend-submit";
  }
  if (
    action.includes("merge") ||
    action.includes("update") ||
    action.includes("archive") ||
    action.includes("delete") ||
    action.includes("apply") ||
    action.includes("accept") ||
    action.includes("reject") ||
    action.includes("save")
  ) {
    return "db-write";
  }
  return "readonly";
}

function json(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function text(res: ServerResponse, status: number, body: string, mime: string) {
  res.writeHead(status, {
    "content-type": mime,
    "cache-control": "no-store",
  });
  res.end(body);
}

function bytes(
  res: ServerResponse,
  status: number,
  body: Buffer,
  mime: string,
) {
  res.writeHead(status, {
    "content-type": mime,
    "cache-control": "no-store",
  });
  res.end(body);
}

function mimeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".woff2") return "font/woff2";
  return "application/octet-stream";
}

async function readJsonBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function safeResolveContent(urlPath: string) {
  const relative = decodeURIComponent(urlPath.replace(/^\/content\//, ""));
  const resolved = path.resolve(contentRoot, relative);
  if (
    !resolved.startsWith(contentRoot + path.sep) &&
    resolved !== contentRoot
  ) {
    throw new Error("invalid content path");
  }
  return resolved;
}

async function exists(filePath: string) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function buildBrowserBundle(
  entryPoint: string,
  options?: { jsx?: "automatic"; jsxImportSource?: string; target?: string[] },
) {
  const esbuild = await import("esbuild");
  const result = await esbuild.build({
    entryPoints: [path.join(root, entryPoint)],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: options?.target || ["es2022"],
    jsx: options?.jsx,
    jsxImportSource: options?.jsxImportSource,
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

function sse(res: ServerResponse, event: string, payload: unknown) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcastLiveReload(event: string, payload: Record<string, unknown>) {
  for (const client of liveReloadClients) {
    try {
      sse(client, event, payload);
    } catch {
      liveReloadClients.delete(client);
    }
  }
}

export async function rebuildHarnessBundles(reason: string) {
  try {
    const sidebarOptions = {
      jsx: "automatic" as const,
      jsxImportSource: "preact",
      target: ["firefox115"],
    };
    const [
      nextWorkspaceBundle,
      nextSynthesisBundle,
      nextDashboardBundle,
      nextAssistantWorkspaceBundle,
      nextAcpChildBundle,
      nextPrototypeWorkspaceBundle,
    ] = await Promise.all([
      buildBrowserBundle("src/workspaceApp.ts"),
      buildBrowserBundle("src/synthesisWorkbenchApp.ts", sidebarOptions),
      buildBrowserBundle("src/dashboard/dashboardApp.ts", sidebarOptions),
      buildBrowserBundle(
        "src/sidebar/assistantWorkspaceApp.js",
        sidebarOptions,
      ),
      buildBrowserBundle("src/sidebar/acpChildApp.js", sidebarOptions),
      buildBrowserBundle(
        "src/sidebar/prototypeWorkspaceApp.js",
        sidebarOptions,
      ),
    ]);
    workspaceBundle = nextWorkspaceBundle;
    synthesisBundle = nextSynthesisBundle;
    dashboardBundle = nextDashboardBundle;
    assistantWorkspaceBundle = nextAssistantWorkspaceBundle;
    acpChildBundle = nextAcpChildBundle;
    prototypeWorkspaceBundle = nextPrototypeWorkspaceBundle;
    bundleBuildError = "";
    console.log(`[harness] rebuilt browser bundles (${reason})`);
    return true;
  } catch (error) {
    bundleBuildError = error instanceof Error ? error.message : String(error);
    console.error(
      `[harness] browser bundle rebuild failed: ${bundleBuildError}`,
    );
    return false;
  }
}

function shouldRebuildBundles(filePath: string) {
  const normalized = filePath.split(path.sep).join("/");
  if (!normalized.includes("/src/")) return false;
  return /\.(ts|tsx|js|jsx|css|html)$/.test(normalized);
}

function shouldReloadForContent(filePath: string) {
  const normalized = filePath.split(path.sep).join("/");
  if (!normalized.includes("/addon/content/")) return false;
  return /\.(html|xhtml|js|css|svg|png|json|woff2)$/.test(normalized);
}

function scheduleLiveReload(filePath: string) {
  const rebuild = shouldRebuildBundles(filePath);
  const reload = rebuild || shouldReloadForContent(filePath);
  if (!reload) return;
  if (liveReloadTimer) {
    clearTimeout(liveReloadTimer);
  }
  liveReloadTimer = setTimeout(() => {
    void (async () => {
      liveReloadTimer = undefined;
      const ok = rebuild ? await rebuildHarnessBundles(filePath) : true;
      liveReloadSeq += 1;
      if (!ok) {
        broadcastLiveReload("build-error", {
          seq: liveReloadSeq,
          path: path.relative(root, filePath),
          error: bundleBuildError,
        });
        return;
      }
      broadcastLiveReload("reload", {
        seq: liveReloadSeq,
        path: path.relative(root, filePath),
        rebuiltBundles: rebuild,
      });
    })();
  }, 120);
}

function startLiveReloadWatchers() {
  const watchRoots = [path.join(root, "src"), contentRoot];
  for (const watchRoot of watchRoots) {
    try {
      const watcher = watch(
        watchRoot,
        { recursive: true },
        (_eventType, filename) => {
          if (!filename) return;
          const relative = Buffer.isBuffer(filename)
            ? filename.toString("utf8")
            : String(filename);
          scheduleLiveReload(path.join(watchRoot, relative));
        },
      );
      watchers.push(watcher);
    } catch (error) {
      diagnostics.push(
        `Live reload watcher failed for ${watchRoot}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

function buildDefaultSnapshotInput(): SynthesisUiSnapshotInput {
  return {
    libraryId: 1,
    storage: {
      rootState: "unbound",
      anchorState: "missing",
      mirrorState: "missing",
    },
    preferences: {
      sourceWatchEnabled: false,
      registryAutoRebuild: false,
      graphRebuildMode: "off",
      stalenessScanEnabled: false,
      debounceMs: 0,
      startupHashCheck: false,
    },
    artifacts: [],
    deletedArtifacts: { rows: [] },
    registry: { rows: [] },
    graph: {
      graph_hash: "",
      nodes: [],
      edges: [],
    },
  };
}

function snapshot(runtime: SynthesisRuntime) {
  return buildSynthesisUiSnapshot(
    {
      ...runtime.input,
      actions: {
        warnings: runtime.warnings,
      },
    },
    runtime.state,
  );
}

function localeFromRequest(
  req: IncomingMessage,
  body?: Record<string, unknown>,
) {
  return String(
    body?.locale ||
      req.headers["x-zs-harness-locale"] ||
      req.headers["accept-language"] ||
      "",
  );
}

function withSynthesisHarnessI18n(payload: unknown, localeInput: string) {
  const i18n = buildHarnessSynthesisI18nEnvelope(localeInput, {
    rootDir: root,
  });
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return {
      ...(payload as Record<string, unknown>),
      i18n,
    };
  }
  return { value: payload, i18n };
}

function decorateSynthesisHarnessResult<
  T extends { messages?: HarnessMessage[] },
>(result: T, localeInput: string): T {
  return {
    ...result,
    messages: (result.messages || []).map((message) =>
      SYNTHESIS_I18N_MESSAGE_TYPES.has(message.type)
        ? {
            ...message,
            payload: withSynthesisHarnessI18n(message.payload, localeInput),
          }
        : message,
    ),
  };
}

type ReadonlyRetrieval = {
  readState():
    | Promise<SynthesisWorkbenchRetrievalSnapshot>
    | SynthesisWorkbenchRetrievalSnapshot;
  explore(
    request: SynthesisRetrievalExplorerRequest,
  ):
    | Promise<SynthesisRetrievalExplorerResult>
    | SynthesisRetrievalExplorerResult;
};

export function createHarnessSynthesisSession(
  client: SynthesisClient,
  retrieval?: ReadonlyRetrieval,
) {
  const runtime: SynthesisRuntime = {
    state: createDefaultSynthesisUiState(),
    input: buildDefaultSnapshotInput(),
    warnings: [],
  };
  let generation = 0;
  let pageIndex = 0;
  let indexQuery = "";
  let indexTotal: number | null = null;
  let cachedIndex: SynthesisUiSnapshotInput | undefined;
  let pageRead: ReturnType<typeof readHarnessIndexPage> | undefined;

  const chrome = (): HarnessMessage => ({
    type: "synthesis:chrome",
    payload: snapshot(runtime),
  });
  const empty = (): HarnessResult => ({ messages: [], actionLog: [] });

  async function dispatch(
    action: string,
    payload: Record<string, unknown>,
  ): Promise<HarnessResult> {
    const id = ++generation;
    pageRead = undefined;
    const result = applySynthesisUiAction(runtime.state, { action, payload });
    runtime.state = result.state;
    const reply = empty();
    if (action === "ready") {
      const projection = await client.workbench.readChrome({
        state: toSynthesisWorkbenchReadState(runtime.state),
      });
      if (id !== generation) return reply;
      runtime.input = mergeSynthesisUiSnapshotInput(
        runtime.input,
        toSynthesisUiSnapshotInput(projection),
      );
      reply.messages.push({
        type: "synthesis:init",
        payload: snapshot(runtime),
      });
    }
    if (result.hostCommand) {
      const { command, args } = result.hostCommand;
      if (command === "openTopicArtifact") {
        runtime.state = applySynthesisUiAction(runtime.state, {
          action: "showArtifactReader",
          payload: { ...args, topicId: args.topicId || args.id },
        }).state;
      } else if (command === "resolveTopicPaperDigest") {
        let digest;
        try {
          digest = await client.workbench.readPaperDigest(
            await toSynthesisWorkbenchPaperDigestReadRequest(args),
          );
        } catch (error) {
          const paperRef = args.paper_ref ?? args.paperRef;
          if (
            !(error instanceof SynthesisClientError) ||
            typeof paperRef !== "string" ||
            !paperRef.trim()
          )
            throw error;
          digest = unavailableReadonlyDigest(paperRef, error.code);
        }
        if (id === generation)
          reply.messages.push({ type: "synthesis:digest", payload: digest });
        return reply;
      } else if (
        command === "retrievalBrowseIndex" ||
        command === "retrievalReadFragments" ||
        command === "retrievalSemanticSearch"
      ) {
        if (runtime.state.selectedTab !== "retrieval") return reply;
        const { requestId, ...input } = args;
        if (
          typeof requestId !== "number" ||
          !Number.isSafeInteger(requestId) ||
          requestId < 1
        )
          return reply;
        const operation =
          command === "retrievalBrowseIndex"
            ? "browse"
            : command === "retrievalReadFragments"
              ? "fragments"
              : "search";
        const owner = JSON.stringify(input);
        const explorer = (runtime.input.retrievalExplorer ??= {});
        const previous =
          explorer[operation]?.owner === owner
            ? explorer[operation]?.result
            : undefined;
        try {
          if (!retrieval || operation === "search")
            throw new Error("vector_unavailable");
          const result = await retrieval.explore(
            rebuildSynthesisRetrievalExplorerRequest({ ...input, operation }),
          );
          if (id === generation)
            explorer[operation] = { owner, requestId, status: "ready", result };
        } catch (error) {
          if (id === generation)
            explorer[operation] = {
              owner,
              requestId,
              status: "error",
              result: previous,
              error:
                error instanceof SynthesisClientError
                  ? String(error.details?.reason ?? error.code)
                  : "vector_unavailable",
            };
        }
        if (id === generation) reply.messages.push(chrome());
        return reply;
      } else {
        const entry = logAction(
          "synthesis",
          command,
          command === "retrievalSaveSettings" ||
            command === "retrievalTestConnection"
            ? {}
            : args,
          readonlyReasonForAction(command),
        );
        reply.actionLog.push(entry);
        runtime.warnings.unshift({
          key: entry.id,
          command,
          status: "failed",
          label: command,
          completed_at: entry.ts,
          message: entry.message,
        });
        runtime.warnings.splice(8);
      }
    }
    const surface = synthesisWorkbenchReadSurface(runtime.state.selectedTab);
    if (
      retrieval &&
      (surface === null || surface === "home") &&
      (action === "ready" || action === "refresh" || action === "selectTab")
    ) {
      const state = await retrieval.readState();
      if (id !== generation) return empty();
      runtime.input.retrieval = state;
    }
    if (
      surface === "index" &&
      runtime.state.registry.activeIndexTool === "none"
    ) {
      const { scope, search, artifactCoverage, bindingStatus } =
        toSynthesisWorkbenchReadState(runtime.state).registry;
      const key = JSON.stringify([
        scope,
        search,
        artifactCoverage,
        bindingStatus,
      ]);
      if (key !== indexQuery || action === "refresh") {
        pageIndex = 0;
        indexQuery = key;
        indexTotal = null;
        cachedIndex = undefined;
      }
      const window = runtime.input.registry?.window;
      let target = pageIndex;
      if (action === "navigateIndexWindow") {
        if (!window || window.status !== "ready") return reply;
        target = resolveSynthesisIndexPage(
          pageIndex,
          window.hasNext,
          indexTotal,
          payload,
        );
      }
      const pageState =
        target === pageIndex
          ? runtime.state
          : {
              ...runtime.state,
              registry: { ...runtime.state.registry, expandedSourceRefs: [] },
            };
      pageRead = readHarnessIndexPage(
        client,
        pageState,
        target,
        indexTotal,
        () => id === generation,
        cachedIndex?.registry?.window?.number === target + 1
          ? cachedIndex
          : undefined,
      );
    }
    reply.messages.push(chrome());
    if (surface) reply.continuation = id;
    return reply;
  }

  async function readSurface(id: number): Promise<HarnessResult> {
    const reply = empty();
    const surface = synthesisWorkbenchReadSurface(runtime.state.selectedTab);
    if (!surface || id !== generation) return reply;
    const request = {
      requestId: id,
      surface,
      selectedTabAtRequest: runtime.state.selectedTab,
      refreshFromService: true,
      libraryReadModelRevision: 0,
      startedAt: nowIso(),
    };
    try {
      let input: SynthesisUiSnapshotInput;
      let detail;
      if (surface === "index" && pageRead) {
        const step = await pageRead.next();
        if (id !== generation || step.done) return reply;
        input = step.value;
        const window = step.value.registry.window;
        if (window.number !== pageIndex + 1)
          runtime.state.registry.expandedSourceRefs = [];
        pageIndex = window.number - 1;
        indexTotal = window.total;
        if (window.status === "loading" || window.queryStatus === "loading")
          reply.continuation = id;
        else cachedIndex = input;
      } else if (surface === "reader") {
        const reader = await client.workbench.readSurface({
          surface: "reader",
          state: toSynthesisWorkbenchReadState(runtime.state),
        });
        detail = reader.reader;
        input = toSynthesisUiSnapshotInput(reader);
      } else {
        const response = await client.workbench.readSurface({
          surface,
          state: toSynthesisWorkbenchReadState(runtime.state),
        });
        input = toSynthesisUiSnapshotInput(response);
      }
      if (surface === "reader") {
        const concepts = await client.workbench
          .readSurface({
            surface: "concepts",
            state: toSynthesisWorkbenchReadState(runtime.state),
          })
          .catch(() => undefined);
        if (concepts)
          input = mergeSynthesisUiSnapshotInput(
            input,
            toSynthesisUiSnapshotInput(concepts),
          );
      }
      if (id !== generation) return empty();
      runtime.input = mergeSynthesisUiSnapshotInput(runtime.input, input);
      reply.messages.push({
        type: "synthesis:surface",
        payload: {
          surface,
          request,
          requestId: id,
          snapshot: snapshot(runtime),
        },
      });
      if (detail)
        reply.messages.push({
          type: "synthesis:topic-detail",
          payload: detail,
        });
    } catch (error) {
      if (id !== generation) return empty();
      reply.messages.push({
        type: "synthesis:surface-error",
        payload: {
          surface,
          request,
          requestId: id,
          transient: isTransientStorageBusyError(error),
          code: isTransientStorageBusyError(error)
            ? "storage_busy"
            : "surface_refresh_failed",
          message: error instanceof Error ? error.message : String(error),
        },
      });
    }
    return reply;
  }
  return { runtime, dispatch, readSurface };
}

export async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  try {
    if (url.pathname === "/" || url.pathname === "/content/harness/") {
      const file = path.join(contentRoot, "harness", "index.html");
      text(res, 200, await readFile(file, "utf8"), mimeFor(file));
      return;
    }
    if (url.pathname === "/content/workspace/app.bundle.js") {
      text(res, 200, workspaceBundle || "", "text/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/content/synthesis/app.bundle.js") {
      text(res, 200, synthesisBundle || "", "text/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/content/dashboard/app.js") {
      text(res, 200, dashboardBundle || "", "text/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/content/sidebar/assistant-workspace.bundle.js") {
      text(
        res,
        200,
        assistantWorkspaceBundle || "",
        "text/javascript; charset=utf-8",
      );
      return;
    }
    if (url.pathname === "/content/sidebar/acp-child.bundle.js") {
      text(res, 200, acpChildBundle || "", "text/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/content/harness/prototype-workspace.bundle.js") {
      text(
        res,
        200,
        prototypeWorkspaceBundle || "",
        "text/javascript; charset=utf-8",
      );
      return;
    }
    if (url.pathname === "/api/harness/live") {
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      liveReloadClients.add(res);
      sse(res, "connected", {
        seq: liveReloadSeq,
        bundleBuildError,
      });
      req.on("close", () => {
        liveReloadClients.delete(res);
      });
      return;
    }
    if (url.pathname === "/api/harness/status") {
      json(res, 200, {
        ok: diagnostics.length === 0,
        diagnostics,
        actionLog,
        modelDiagnostics: {
          dashboard:
            dashboardModel && "diagnostics" in dashboardModel
              ? dashboardModel.diagnostics()
              : null,
          assistant:
            assistantSession && "diagnostics" in assistantSession
              ? assistantSession.diagnostics()
              : null,
          synthesis: {
            canonicalRevisionProposals:
              synthesisSession?.runtime.input.registry?.cleanupProposals?.filter(
                (proposal) =>
                  String(proposal.review_kind || proposal.kind || "") ===
                  "canonical_revision",
              ).length || 0,
            mockActionCount: actionLog.length,
          },
        },
        liveReload: {
          clients: liveReloadClients.size,
          seq: liveReloadSeq,
          bundleBuildError,
        },
      });
      return;
    }
    if (url.pathname === "/api/harness/assistant/bootstrap") {
      if (!assistantSession) {
        json(res, 503, {
          error: diagnostics.join("\n") || "Assistant session unavailable.",
        });
        return;
      }
      json(res, 200, await assistantSession.bootstrap());
      return;
    }
    if (
      req.method === "POST" &&
      url.pathname === "/api/harness/assistant/message"
    ) {
      if (!assistantSession) {
        json(res, 503, {
          error: diagnostics.join("\n") || "Assistant session unavailable.",
        });
        return;
      }
      const body = await readJsonBody(req);
      const result = await assistantSession.handleMessage({
        type: String(body.type || ""),
        payload: body.payload ?? {},
      });
      const logEntry = result.mockAction
        ? logAction(
            "assistant",
            result.mockAction.action,
            result.mockAction.payload,
            readonlyReasonForAction(result.mockAction.action),
          )
        : undefined;
      json(res, 200, { publications: result.publications, logEntry });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/harness/mock-action") {
      const body = await readJsonBody(req);
      json(res, 200, {
        logEntry: logAction(
          String(body.source || "harness"),
          String(body.action || "unknown"),
          body.payload || {},
          readonlyReasonForAction(String(body.action || "unknown")),
        ),
      });
      return;
    }
    if (
      req.method === "POST" &&
      url.pathname === "/api/harness/dashboard/action"
    ) {
      if (!dashboardModel) {
        json(res, 503, {
          error: diagnostics.join("\n") || "Dashboard model unavailable.",
        });
        return;
      }
      const body = await readJsonBody(req);
      const action = String(body.action || "");
      const previous = dashboardModel.getLastBlockedAction();
      const pendingSnapshot = dashboardModel.handleAction(
        action,
        body.payload || {},
        localeFromRequest(req, body),
      );
      const blocked = dashboardModel.getLastBlockedAction();
      const logEntry =
        blocked && blocked !== previous
          ? logAction(
              "dashboard",
              blocked.action,
              blocked.payload,
              blocked.readonlyReason || readonlyReasonForAction(action),
            )
          : undefined;
      json(res, 200, { snapshot: await pendingSnapshot, logEntry });
      return;
    }
    if (
      req.method === "POST" &&
      url.pathname === "/api/harness/synthesis/action"
    ) {
      const body = await readJsonBody(req);
      const localeInput = localeFromRequest(
        req,
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : {},
      );
      const result: HarnessResult = !synthesisSession
        ? {
            messages: [
              {
                type: "synthesis:surface-error",
                payload: {
                  surface: "home",
                  message:
                    diagnostics.join("\n") ||
                    "Synthesis readonly client unavailable.",
                },
              },
            ],
            actionLog: [],
          }
        : body.continuation !== undefined
          ? await synthesisSession.readSurface(body.continuation)
          : await synthesisSession.dispatch(
              String(body.action || ""),
              body.payload || {},
            );
      json(res, 200, decorateSynthesisHarnessResult(result, localeInput));
      return;
    }
    if (url.pathname.startsWith("/content/")) {
      const file = safeResolveContent(url.pathname);
      bytes(res, 200, await readFile(file), mimeFor(file));
      return;
    }
    json(res, 404, { error: "not found" });
  } catch (error) {
    json(res, 500, {
      error:
        error instanceof Error
          ? error.message
          : String(error || "unknown error"),
    });
  }
}

async function main() {
  const env = parseHarnessEnv(await readFile(envPath, "utf8").catch(() => ""));
  const dataDir = env.zoteroPluginDataDir;
  if (!dataDir) {
    diagnostics.push("ZOTERO_PLUGIN_DATA_DIR is missing from .env.");
  }
  const zoteroDbPath = dataDir ? path.join(dataDir, "zotero.sqlite") : "";
  const pluginRuntimeRoot = dataDir ? path.join(dataDir, "zotero-agents") : "";
  const pluginDbPath = pluginRuntimeRoot
    ? path.join(pluginRuntimeRoot, "state", "zotero-agents.db")
    : "";
  const synthesisDbPath = pluginRuntimeRoot
    ? path.join(pluginRuntimeRoot, "state", "synthesis.db")
    : "";
  const prefsPath = resolveZoteroPrefsPath({
    explicitPrefsPath: env.zoteroPrefsPath,
    profilePath: env.zoteroPluginProfilePath,
  });
  if (zoteroDbPath && !(await exists(zoteroDbPath))) {
    diagnostics.push(`Zotero DB not found: ${zoteroDbPath}`);
  }
  if (pluginDbPath && !(await exists(pluginDbPath))) {
    diagnostics.push(`Plugin DB not found: ${pluginDbPath}`);
  }
  if (synthesisDbPath && !(await exists(synthesisDbPath))) {
    diagnostics.push(`Synthesis DB not found: ${synthesisDbPath}`);
  }
  if (prefsPath && (await exists(prefsPath))) {
    installReadonlyZoteroPrefs(await readZoteroPrefsStore(prefsPath));
  } else {
    diagnostics.push(
      prefsPath
        ? `Zotero prefs not found: ${prefsPath}`
        : "ZOTERO_PLUGIN_PROFILE_PATH or ZOTERO_PREFS_PATH is missing from .env.",
    );
  }

  if (!(await rebuildHarnessBundles("startup"))) {
    diagnostics.push(`Browser bundle build failed: ${bundleBuildError}`);
  }

  if (pluginDbPath && (await exists(pluginDbPath))) {
    const { createDashboardReadonlyModel } =
      await import("../src/modules/harness/dashboardReadonlyModel");
    const { createAssistantReadonlyPublicationSession } =
      await import("../src/modules/harness/assistantReadonlyPublication");
    const workflowsDir = String(
      (globalThis as any).Zotero?.Prefs?.get?.(
        "extensions.zotero.zotero-skills.workflowDir",
      ) || path.join(pluginRuntimeRoot, "data", "workflows"),
    ).trim();
    dashboardModel = await createDashboardReadonlyModel(pluginDbPath, {
      workflowsDir,
      builtinWorkflowsDir: path.join(
        pluginRuntimeRoot,
        "data",
        "workflows_builtin",
      ),
    }).catch((error) => {
      diagnostics.push(
        `Dashboard readonly model failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    });
    assistantSession = await createAssistantReadonlyPublicationSession({
      pluginDbPath,
      workflowsDir,
      builtinWorkflowsDir: path.join(
        pluginRuntimeRoot,
        "data",
        "workflows_builtin",
      ),
    }).catch((error) => {
      diagnostics.push(
        `Assistant readonly session failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    });
  }
  if (
    zoteroDbPath &&
    pluginDbPath &&
    synthesisDbPath &&
    (await exists(zoteroDbPath)) &&
    (await exists(pluginDbPath)) &&
    (await exists(synthesisDbPath))
  ) {
    const clientHandle = await createSynthesisReadonlyClient({
      zoteroDbPath,
      pluginDbPath,
      synthesisDbPath,
      pluginRuntimeRoot,
      libraryId: 1,
    }).catch((error) => {
      diagnostics.push(
        `Synthesis readonly client failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    });
    if (clientHandle) {
      closeSynthesis = clientHandle.close;
      synthesisSession = createHarnessSynthesisSession(
        clientHandle.client,
        clientHandle.retrieval,
      );
    }
  }

  if (process.argv.includes("--check")) {
    console.log(
      JSON.stringify(
        {
          ok: diagnostics.length === 0,
          diagnostics,
          bundles: {
            workspace: Boolean(workspaceBundle),
            synthesis: Boolean(synthesisBundle),
            dashboard: Boolean(dashboardBundle),
            assistantWorkspace: Boolean(assistantWorkspaceBundle),
            acpChild: Boolean(acpChildBundle),
          },
          dashboard: Boolean(dashboardModel),
          assistant: Boolean(assistantSession),
          synthesis: Boolean(synthesisSession),
        },
        null,
        2,
      ),
    );
    dashboardModel?.close();
    assistantSession?.close();
    closeSynthesis?.();
    return;
  }

  const port = Number(process.env.HARNESS_UI_PORT || 5177);
  const server = createServer((req, res) => void handleRequest(req, res));
  server.listen(port, "127.0.0.1", () => {
    console.log(`Readonly UI harness: http://127.0.0.1:${port}/`);
  });
  startLiveReloadWatchers();
  const close = () => {
    watchers.splice(0).forEach((watcher) => watcher.close());
    liveReloadClients.forEach((client) => client.end());
    liveReloadClients.clear();
    dashboardModel?.close();
    assistantSession?.close();
    closeSynthesis?.();
    server.close();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
