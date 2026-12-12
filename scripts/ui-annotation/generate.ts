import { createServer } from "node:http";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { AnnotationPageFixtures } from "../../src/modules/harness/annotation/fixtureTypes";
import type { ResolvedSource } from "../../src/modules/harness/annotation/sourceMap";
import {
  rewriteCssUrls,
  rewriteSurfaceHtml,
  type AssetKind,
  type AssetMapper,
} from "./pageBuilder";
import {
  ANNOTATION_SOURCE_ROOT,
  CONTENT_ROOT,
  FIXTURE_ROOT,
  IDENTITY_NAMESPACE,
  OUTPUT_ROOT,
  REPO_ROOT,
} from "./paths";
import {
  emptyWorkspaceState,
  harvestIdentities,
  mergeSurfaceStates,
  readWorkspaceState,
  STATE_VERSION,
  writeWorkspaceState,
  type AnnotationSurfaceState,
  type AnnotationSurfaceStats,
  type AnnotationWorkspaceState,
} from "./state";
import {
  ANNOTATION_SURFACES,
  getAnnotationSurface,
  type AnnotationSurfaceDefinition,
  type AnnotationSurfaceId,
} from "./surfaces";

export const EMBEDDED_MARKER = "zs-annotation-embedded=1";

export type PageInspection = {
  identities: Record<string, string>;
  sourceMap: Record<string, ResolvedSource>;
  consoleErrors: string[];
};

export type AnnotationInspector = {
  inspect: (pagePath: string) => Promise<PageInspection>;
  close: () => Promise<void>;
};

export type OpenInspector = (root: string) => Promise<AnnotationInspector>;

export type GenerateSurfaceResult = {
  surface: AnnotationSurfaceId;
  ok: boolean;
  page?: string;
  warnings: string[];
  stats?: AnnotationSurfaceStats;
  error?: { code: string; message: string };
};

export type GenerateOutcome = {
  results: GenerateSurfaceResult[];
  state?: AnnotationWorkspaceState;
  aborted?: { code: string; message: string };
};

export type GenerateOptions = {
  surfaces?: AnnotationSurfaceId[];
  root?: string;
  fixtureRoot?: string;
  namespace?: string;
  sourceRoot?: string;
  openInspector?: OpenInspector;
  now?: () => Date;
};

type PendingAsset =
  | { kind: "file"; source: string; assetKind: AssetKind }
  | { kind: "css"; source: string }
  | { kind: "bundle" }
  | { kind: "text"; content: string };

function withEmbeddedMarker(pagePath: string): string {
  return pagePath + (pagePath.includes("?") ? "&" : "?") + EMBEDDED_MARKER;
}

function childSurfaceId(src: string): string {
  return path.posix.basename(path.posix.dirname(src));
}

function isExternal(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//");
}

function stripQuery(url: string): string {
  return url.split("?")[0].split("#")[0];
}

async function readFixtures(
  fixtureRoot: string,
  surface: string,
): Promise<AnnotationPageFixtures | null> {
  try {
    const raw = await readFile(
      path.join(fixtureRoot, surface + ".json"),
      "utf8",
    );
    return JSON.parse(raw) as AnnotationPageFixtures;
  } catch {
    return null;
  }
}

async function buildBundle(
  entry: string,
  options: { preactJsx: boolean },
): Promise<string> {
  const esbuild = await import("esbuild");
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: options.preactJsx ? ["firefox115"] : ["es2022"],
    ...(options.preactJsx
      ? {
          jsx: "automatic" as const,
          jsxImportSource: "preact",
          jsxDev: true,
          alias: {
            "preact/jsx-dev-runtime": path.join(
              ANNOTATION_SOURCE_ROOT,
              "jsxSourceRuntime.ts",
            ),
          },
        }
      : {}),
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

type AssetContext = {
  surface: AnnotationSurfaceDefinition;
  bundleText: string;
  pending: Map<string, PendingAsset>;
  warnings: string[];
};

function resolveAssetSource(url: string, baseDir: string): string | null {
  const clean = stripQuery(url);
  if (clean.startsWith("/content/")) {
    return path.join(CONTENT_ROOT, clean.slice("/content/".length));
  }
  if (clean.startsWith("/")) {
    return null;
  }
  return path.resolve(baseDir, clean);
}

function targetNameFor(source: string): string {
  const relative = path.relative(CONTENT_ROOT, source);
  const normalized = relative.split(path.sep).join("/");
  return normalized.replace(/\.\.\//g, "up__").replace(/\//g, "__");
}

function createAssetMapper(
  context: AssetContext,
  baseDir: string,
): AssetMapper {
  return (url: string, kind: AssetKind): string | null => {
    if (!url) {
      return null;
    }
    if (url.startsWith("data:") || url.startsWith("#")) {
      return url;
    }
    if (isExternal(url)) {
      context.warnings.push("dropped external asset " + url);
      return null;
    }
    const source = resolveAssetSource(url, baseDir);
    if (!source) {
      context.warnings.push("dropped unresolved asset " + url);
      return null;
    }
    const relative = path.relative(CONTENT_ROOT, source);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      context.warnings.push("dropped asset outside addon/content: " + url);
      return null;
    }

    const isBundle =
      kind === "script" &&
      path.basename(source) === context.surface.bundleAsset;
    let target = isBundle ? context.surface.bundleAsset : targetNameFor(source);
    const existing = context.pending.get(target);
    if (existing && !isBundle) {
      const existingSource =
        existing.kind === "file" || existing.kind === "css"
          ? existing.source
          : "";
      if (existingSource && existingSource !== source) {
        target = target + "-" + context.pending.size;
      }
    }

    if (isBundle) {
      context.pending.set(target, { kind: "bundle" });
    } else if (kind === "style") {
      context.pending.set(target, { kind: "css", source });
    } else {
      context.pending.set(target, { kind: "file", source, assetKind: kind });
    }
    return "./assets/" + target;
  };
}

async function writePendingAssets(
  context: AssetContext,
  assetsDir: string,
): Promise<void> {
  const written = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const [target, asset] of Array.from(context.pending.entries())) {
      if (written.has(target)) {
        continue;
      }
      written.add(target);
      progress = true;
      const destination = path.join(assetsDir, target);
      await mkdir(path.dirname(destination), { recursive: true });
      if (asset.kind === "bundle") {
        await writeFile(destination, context.bundleText, "utf8");
        continue;
      }
      if (asset.kind === "text") {
        await writeFile(destination, asset.content, "utf8");
        continue;
      }
      if (asset.kind === "css") {
        let css: string;
        try {
          css = await readFile(asset.source, "utf8");
        } catch {
          context.warnings.push(
            "missing stylesheet " +
              asset.source +
              "; the page keeps the reference and will 404",
          );
          continue;
        }
        const rewritten = rewriteCssUrls(
          css,
          createAssetMapper(context, path.dirname(asset.source)),
        );
        for (const unmapped of rewritten.unmapped) {
          context.warnings.push(
            "unmapped css url " + unmapped + " in " + asset.source,
          );
        }
        await writeFile(destination, rewritten.css, "utf8");
        continue;
      }
      let body: Buffer;
      try {
        body = await readFile(asset.source);
      } catch {
        if (asset.assetKind === "script") {
          throw Object.assign(
            new Error("Missing script asset " + asset.source + "."),
            { code: "asset-missing" },
          );
        }
        context.warnings.push(
          "missing asset " +
            asset.source +
            "; the page keeps the reference and will 404",
        );
        continue;
      }
      await writeFile(destination, body);
    }
  }
}

function pageConfigScript(config: unknown): string {
  return [
    "window.__ZS_ANNOTATION_PAGE__ = (function () {",
    "  var all = window.__ZS_ANNOTATION_FIXTURES__ || { self: null, children: {} };",
    "  var config = " + JSON.stringify(config, null, 2) + ";",
    "  config.fixtures = all.self;",
    "  delete config.fixturesRef;",
    "  config.children = (config.children || []).map(function (child) {",
    "    var next = Object.assign({}, child, {",
    "      fixtures: (all.children || {})[child.fixturesRef],",
    "    });",
    "    delete next.fixturesRef;",
    "    return next;",
    "  });",
    "  return config;",
    "})();",
    "",
  ].join("\n");
}

function fixturesScript(payload: unknown): string {
  return (
    "window.__ZS_ANNOTATION_FIXTURES__ = " + JSON.stringify(payload) + ";\n"
  );
}

async function buildSurfacePage(
  surface: AnnotationSurfaceDefinition,
  options: {
    root: string;
    fixtureRoot: string;
    namespace: string;
    sourceRoot: string;
  },
): Promise<{
  stagingDir: string;
  warnings: string[];
  adopted: Record<string, string>;
  page: string;
}> {
  const warnings: string[] = [];
  const fixture = await readFixtures(options.fixtureRoot, surface.id);
  if (!fixture) {
    throw Object.assign(
      new Error(
        "No recorded fixture for " +
          surface.id +
          " under " +
          options.fixtureRoot +
          ". Run the capture step first.",
      ),
      { code: "fixture-missing" },
    );
  }

  const sourceHtmlPath = path.join(CONTENT_ROOT, surface.sourceHtml);
  const html = await readFile(sourceHtmlPath, "utf8");

  let bundleText: string;
  try {
    bundleText = await buildBundle(path.join(REPO_ROOT, surface.bundleEntry), {
      preactJsx: surface.preactJsx,
    });
  } catch (error) {
    throw Object.assign(
      new Error(
        "Bundle build failed for " +
          surface.id +
          ": " +
          (error instanceof Error ? error.message : String(error)),
      ),
      { code: "bundle-build-failed" },
    );
  }

  let hostBundle: string;
  try {
    hostBundle = await buildBundle(
      path.join(ANNOTATION_SOURCE_ROOT, "pageEntry.ts"),
      { preactJsx: false },
    );
  } catch (error) {
    throw Object.assign(
      new Error(
        "Annotation host bundle failed: " +
          (error instanceof Error ? error.message : String(error)),
      ),
      { code: "host-bundle-failed" },
    );
  }

  const page = "pages/" + surface.id + "/index.html";
  const previousHtml = await readFile(
    path.join(options.root, page),
    "utf8",
  ).catch(() => "");
  const adopted = previousHtml ? harvestIdentities(previousHtml) : {};

  const childFixtures: Record<string, AnnotationPageFixtures> = {};
  const children = [] as Array<Record<string, unknown>>;
  for (const [trigger, frame] of Object.entries(surface.frames ?? {})) {
    const childId = childSurfaceId(frame.src);
    const childSurface = getAnnotationSurface(childId);
    const childFixture = await readFixtures(options.fixtureRoot, childId);
    if (!childFixture) {
      throw Object.assign(
        new Error("No recorded fixture for child surface " + childId + "."),
        { code: "fixture-missing" },
      );
    }
    childFixtures[childId] = childFixture;
    children.push({
      id: childId,
      fixturesRef: childId,
      bridges: childSurface?.bridges ?? [],
      messageTypes: childSurface?.messageTypes ?? [],
      mount: {
        mountId: frame.mountId,
        src: withEmbeddedMarker(frame.src),
        on: [trigger],
      },
    });
  }

  const context: AssetContext = {
    surface,
    bundleText,
    pending: new Map(),
    warnings,
  };
  context.pending.set("fixtures.js", {
    kind: "text",
    content: fixturesScript({ self: fixture, children: childFixtures }),
  });
  context.pending.set("annotation-host.js", {
    kind: "text",
    content: hostBundle,
  });

  const pageConfig = {
    surface: surface.id,
    namespace: options.namespace,
    fixturesRef: "self",
    bridges: surface.bridges,
    messageTypes: surface.messageTypes,
    children,
    adopted,
    sourceRoot: options.sourceRoot,
  };
  context.pending.set("page-config.js", {
    kind: "text",
    content: pageConfigScript(pageConfig),
  });

  const frameRewrites = Object.fromEntries(
    Object.entries(surface.frameRewrites ?? {}).map(([from, to]) => [
      from,
      withEmbeddedMarker(to),
    ]),
  );

  const rewritten = rewriteSurfaceHtml({
    html,
    mapAsset: createAssetMapper(context, path.dirname(sourceHtmlPath)),
    injectedScripts: [
      "./assets/fixtures.js",
      "./assets/page-config.js",
      "./assets/annotation-host.js",
    ],
    bundleAssetName: surface.bundleAsset,
    frameRewrites,
  });
  warnings.push(...rewritten.warnings);

  const stagingDir = path.join(
    options.root,
    ".staging",
    surface.id + "-" + process.pid,
  );
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(path.join(stagingDir, "assets"), { recursive: true });
  await writePendingAssets(context, path.join(stagingDir, "assets"));
  await writeFile(path.join(stagingDir, "index.html"), rewritten.html, "utf8");

  return { stagingDir, warnings, adopted, page };
}

function mimeFor(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  switch (extension) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".woff2":
      return "font/woff2";
    case ".woff":
      return "font/woff";
    case ".ttf":
      return "font/ttf";
    default:
      return "application/octet-stream";
  }
}

/**
 * Serves the output root over loopback HTTP so embedded child pages stay
 * same-origin, the way they are under the Open Design preview.
 */
async function startStaticServer(root: string): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const target = path.join(root, decodeURIComponent(url.pathname));
    if (!target.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    readFile(target)
      .then((body) => {
        res.writeHead(200, { "content-type": mimeFor(target) });
        res.end(body);
      })
      .catch(() => {
        res.writeHead(404).end("not found");
      });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: "http://127.0.0.1:" + port,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

export async function openBrowserInspector(
  root: string,
): Promise<AnnotationInspector> {
  const { chromium } = await import("playwright");
  const server = await startStaticServer(root);
  const browser = await chromium.launch();
  return {
    async inspect(pagePath: string): Promise<PageInspection> {
      const page = await browser.newPage();
      const consoleErrors: string[] = [];
      page.on("pageerror", (error) => {
        consoleErrors.push(String(error));
      });
      page.on("console", (message) => {
        if (message.type() === "error") {
          consoleErrors.push(message.text());
        }
      });
      try {
        await page.goto(server.baseUrl + "/" + pagePath, {
          waitUntil: "load",
        });
        await page.waitForFunction(
          () =>
            Boolean((window as { __zsAnnotation?: unknown }).__zsAnnotation),
          undefined,
          { timeout: 20000 },
        );
        await page.waitForTimeout(500);
        const collected = await page.evaluate(() => {
          const api = (
            window as unknown as {
              __zsAnnotation: { collect: () => unknown };
            }
          ).__zsAnnotation;
          return api.collect();
        });
        const inspection = collected as {
          identities: Record<string, string>;
          sourceMap: Record<string, ResolvedSource>;
        };
        return {
          identities: inspection.identities,
          sourceMap: inspection.sourceMap,
          consoleErrors,
        };
      } finally {
        await page.close();
      }
    },
    async close(): Promise<void> {
      await browser.close();
      await server.close();
    },
  };
}

function errorOf(error: unknown): { code: string; message: string } {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code)
      : "generate-failed";
  return { code: code || "generate-failed", message };
}

function countStats(
  identities: Record<string, string>,
  adopted: Record<string, string>,
): AnnotationSurfaceStats {
  const anchors = Object.keys(identities).length;
  let adoptedCount = 0;
  for (const [anchor, uuid] of Object.entries(identities)) {
    if (adopted[anchor] === uuid) {
      adoptedCount += 1;
    }
  }
  return {
    anchors,
    adopted: adoptedCount,
    minted: anchors - adoptedCount,
  };
}

export async function generateAnnotationPages(
  options: GenerateOptions = {},
): Promise<GenerateOutcome> {
  const root = options.root ?? OUTPUT_ROOT;
  const fixtureRoot = options.fixtureRoot ?? FIXTURE_ROOT;
  const namespace = options.namespace ?? IDENTITY_NAMESPACE;
  const sourceRoot = options.sourceRoot ?? REPO_ROOT;
  const now = options.now ?? (() => new Date());
  const surfaces = (options.surfaces ?? ANNOTATION_SURFACES.map((s) => s.id))
    .map((id) => getAnnotationSurface(id))
    .filter((surface): surface is AnnotationSurfaceDefinition => !!surface);

  let inspector: AnnotationInspector;
  try {
    inspector = await (options.openInspector ?? openBrowserInspector)(root);
  } catch (error) {
    return {
      results: [],
      aborted: {
        code: "browser-unavailable",
        message:
          "The annotation page inspector could not start: " +
          errorOf(error).message,
      },
    };
  }

  const previous = await readWorkspaceState(root);
  const next: Record<string, AnnotationSurfaceState> = {};
  const results: GenerateSurfaceResult[] = [];

  try {
    for (const surface of surfaces) {
      const target = path.join(root, "pages", surface.id);
      const backup = path.join(
        root,
        ".staging",
        surface.id + "-previous-" + process.pid,
      );
      let stagingDir = "";
      let moved = false;
      try {
        const built = await buildSurfacePage(surface, {
          root,
          fixtureRoot,
          namespace,
          sourceRoot,
        });
        stagingDir = built.stagingDir;

        await mkdir(path.dirname(target), { recursive: true });
        await mkdir(path.dirname(backup), { recursive: true });
        await rm(backup, { recursive: true, force: true });
        const hadPrevious = await readFile(
          path.join(target, "index.html"),
          "utf8",
        )
          .then(() => true)
          .catch(() => false);
        if (hadPrevious) {
          await rename(target, backup);
        }
        await rename(stagingDir, target);
        moved = true;

        const inspection = await inspector.inspect(built.page);
        const html = await readFile(path.join(target, "index.html"), "utf8");
        const stats = countStats(inspection.identities, built.adopted);
        const warnings = [...built.warnings];
        for (const consoleError of inspection.consoleErrors) {
          warnings.push("page console error: " + consoleError);
        }
        next[surface.id] = {
          surface: surface.id,
          page: built.page,
          generatedAt: now().toISOString(),
          identities: inspection.identities,
          sourceMap: inspection.sourceMap,
          ...(surface.fallbackSource
            ? { fallbackSource: surface.fallbackSource }
            : {}),
          warnings,
          stats,
          bytes: Buffer.byteLength(html, "utf8"),
        };
        results.push({
          surface: surface.id,
          ok: true,
          page: built.page,
          warnings,
          stats,
        });
        await rm(backup, { recursive: true, force: true });
      } catch (error) {
        const failure = errorOf(error);
        if (moved) {
          await rm(target, { recursive: true, force: true });
          await rename(backup, target).catch(() => undefined);
        }
        if (stagingDir) {
          await rm(stagingDir, { recursive: true, force: true });
        }
        results.push({
          surface: surface.id,
          ok: false,
          warnings: [],
          error: failure,
        });
      }
    }
  } finally {
    await inspector.close().catch(() => undefined);
  }

  const state: AnnotationWorkspaceState = {
    ...(previous ?? emptyWorkspaceState(namespace)),
    version: STATE_VERSION,
    namespace,
    updatedAt: now().toISOString(),
    surfaces: mergeSurfaceStates(previous?.surfaces ?? {}, next),
  };
  await writeWorkspaceState(state, root);
  return { results, state };
}
