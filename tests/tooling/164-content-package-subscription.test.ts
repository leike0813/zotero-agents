import { assert } from "chai";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";
import {
  __contentPackageSubscriptionTestOnly,
  clearContentPackageInstallProgress,
  getOfficialContentRoot,
  getContentPackageStatus,
  getConfiguredContentFeedChannel,
  installContentPackageFromFeed,
  checkContentPackageUpdate,
  resetContentPackageInstallProgressForTests,
  type ContentPackageInstallProgress,
  getContentPackageInstallProgressSnapshot,
} from "../../src/modules/workflow/catalog/contentPackageSubscription";
import { promptOfficialWorkflowPackageUpdateOnStartup } from "../../src/hooks";
import { createZipFromNamedFiles } from "../../src/providers/skillrunner/zipTransport";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import { setPref } from "../../src/utils/prefs";
import {
  installRuntimeBridgeOverrideForTests,
  resetRuntimeBridgeOverrideForTests,
} from "../../src/utils/runtimeBridge";
import { resetWorkflowToastStateForTests } from "../../src/modules/workflowExecution/feedbackSeam";

const encoder = new TextEncoder();

function utf8(value: string) {
  return encoder.encode(value);
}

function sha256(bytes: Uint8Array) {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function bytesResponse(bytes: Uint8Array, status = 200) {
  return new Response(bytes, { status });
}

function makePackageZip(args?: {
  channel?: "stable" | "beta" | "dev";
  debug?: boolean;
  version?: string;
  contentApi?: string;
  requires?: Record<string, string>;
}) {
  const channel = args?.channel || "stable";
  const debug = args?.debug === true;
  const version = args?.version || "1.0.0";
  const contentApi = args?.contentApi;
  const requires = args?.requires;
  return createZipFromNamedFiles([
    {
      name: "content-package.json",
      data: utf8(
        JSON.stringify({
          schema: "zotero-agents.content-package.v1",
          id: "official-content",
          version,
          channel,
          debug_content: debug,
          ...(contentApi ? { content_api: contentApi } : {}),
          ...(requires ? { requires } : {}),
        }),
      ),
    },
    {
      name: "workflows/demo/workflow.json",
      data: utf8(
        JSON.stringify({
          schemaVersion: 2,
          id: "demo",
          label: "Demo",
          provider: "pass-through",
          trigger: { requiresSelection: false },
          inputs: {
            member: { kind: "selection" },
            grouping: { mode: "all" },
          },
          validateSelection: {
            select: { policy: "selection" },
            filters: [],
          },
          hooks: { applyResult: "hooks/applyResult.js" },
        }),
      ),
    },
    {
      name: "skills/demo/SKILL.md",
      data: utf8("---\nname: demo\n---\n\n# demo\n"),
    },
  ]);
}

function makeFeed(args: {
  channel?: "stable" | "beta" | "dev";
  revision?: string;
  zip: Uint8Array;
  debug?: boolean;
  version?: string;
  contentApi?: string;
  requires?: Record<string, string>;
  artifactUrl?: string;
  artifactMirrors?: string[];
}) {
  const channel = args.channel || "stable";
  const debug = args.debug === true;
  return {
    schema: "zotero-agents.content-feed.v1",
    feed_id: "official",
    channel,
    debug_content: debug,
    revision: args.revision || "rev-1",
    updated_at: "2026-06-23T00:00:00.000Z",
    packages: [
      {
        id: "official-content",
        version: args.version || "1.0.0",
        channel,
        debug_content: debug,
        ...(args.contentApi ? { content_api: args.contentApi } : {}),
        ...(args.requires ? { requires: args.requires } : {}),
        artifact: {
          path: "packages/official-content.zip",
          ...(args.artifactUrl ? { url: args.artifactUrl } : {}),
          ...(args.artifactMirrors ? { mirrors: args.artifactMirrors } : {}),
          sha256: sha256(args.zip),
          size: args.zip.byteLength,
        },
      },
    ],
  };
}

describe("content package subscription", function () {
  let tempRoot = "";
  let previousRuntimeRoot: string | undefined;
  let previousFetch: typeof fetch | undefined;

  beforeEach(async function () {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "zs-content-sub-"));
    previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    previousFetch = globalThis.fetch;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = tempRoot;
    setPref("contentFeedChannel", "stable");
    setPref("contentStableFeedUrl", "https://primary.example/stable/feed.json");
    setPref(
      "contentStableFeedMirrorUrl",
      "https://mirror.example/stable/feed.json",
    );
    setPref("contentBetaFeedUrl", "https://primary.example/beta/feed.json");
    setPref(
      "contentBetaFeedMirrorUrl",
      "https://mirror.example/beta/feed.json",
    );
    setPref("contentDevFeedUrl", "https://primary.example/dev/feed.json");
    setPref("contentDevFeedMirrorUrl", "https://mirror.example/dev/feed.json");
    setDebugModeOverrideForTests(false);
    resetContentPackageInstallProgressForTests();
    resetRuntimeBridgeOverrideForTests();
    resetWorkflowToastStateForTests();
  });

  afterEach(async function () {
    mock.timers.reset();
    if (typeof previousRuntimeRoot === "undefined") {
      delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    } else {
      process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
    }
    globalThis.fetch = previousFetch as typeof fetch;
    setDebugModeOverrideForTests();
    clearContentPackageInstallProgress();
    resetContentPackageInstallProgressForTests();
    resetRuntimeBridgeOverrideForTests();
    resetWorkflowToastStateForTests();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("rejects zip entries outside managed content roots", function () {
    const zip = createZipFromNamedFiles([
      { name: "other/file.txt", data: utf8("bad") },
    ]);

    assert.throws(
      () => __contentPackageSubscriptionTestOnly.readStoredZipEntries(zip),
      /zip entry path is invalid/,
    );
  });

  it("installs a stable package and falls back to the mirror artifact", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({ zip });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      if (
        href === "https://primary.example/stable/packages/official-content.zip"
      ) {
        return bytesResponse(utf8("missing"), 503);
      }
      if (
        href === "https://mirror.example/stable/packages/official-content.zip"
      ) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const result = await installContentPackageFromFeed({ channel: "stable" });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.equal(
      result.installed.source_url,
      "https://mirror.example/stable/packages/official-content.zip",
    );
    assert.equal(result.installed.feed_revision, "rev-1");
    assert.isTrue(
      await fs
        .stat(
          path.join(
            getOfficialContentRoot(),
            "workflows",
            "demo",
            "workflow.json",
          ),
        )
        .then(() => true)
        .catch(() => false),
    );
  });

  it("reports coarse official package install progress stages", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({ zip });
    const progress: Array<{ stage: string; current: number; total: number }> =
      [];
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const result = await installContentPackageFromFeed({
      channel: "stable",
      onProgress: (entry) => {
        progress.push({
          stage: entry.stage,
          current: entry.current,
          total: entry.total,
        });
      },
    });

    assert.isTrue(result.ok);
    assert.deepEqual(
      progress
        .map((entry) => entry.stage)
        .filter(
          (stage, index, stages) => index === 0 || stage !== stages[index - 1],
        ),
      [
        "check-feed",
        "download-package",
        "verify-package",
        "extract-package",
        "stage-content",
        "promote-content",
        "write-state",
      ],
    );
    assert.deepInclude(progress[0], {
      stage: "check-feed",
      current: 1,
      total: 9,
    });
    assert.deepInclude(progress.at(-1), {
      stage: "write-state",
      current: 7,
      total: 9,
    });
  });

  it("treats install state as stale when official workflow files are missing", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({ zip });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isTrue(install.ok);

    await fs.rm(path.join(getOfficialContentRoot(), "workflows"), {
      recursive: true,
      force: true,
    });
    const status = await getContentPackageStatus("stable");

    assert.isNull(status.installed);
    assert.equal(status.staleState?.reason, "official_workflow_root_missing");

    const check = await checkContentPackageUpdate({ channel: "stable" });
    assert.isTrue(check.ok);
    if (check.ok) {
      assert.isTrue(check.updateAvailable);
      assert.equal(check.action, "install");
      assert.isNull(check.status.installed);
    }
  });

  it("returns a valid primary feed without waiting for the mirror", async function () {
    const zip = makePackageZip();
    const primaryFeed = makeFeed({ zip, revision: "rev-1" });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.includes("primary.example")) {
        return jsonResponse(primaryFeed);
      }
      if (href.includes("mirror.example")) {
        assert.fail("a valid primary feed must not request the mirror");
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const result = await checkContentPackageUpdate({ channel: "stable" });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.equal(
      result.selectedFeedUrl,
      "https://primary.example/stable/feed.json",
    );
    assert.equal(result.feed.revision, "rev-1");
    assert.deepEqual(result.artifactFeedUrls, [
      "https://primary.example/stable/feed.json",
    ]);
    assert.isEmpty(result.failures);
  });

  for (const stalledPhase of ["headers", "body", "total"] as const) {
    it(`falls back when package ${stalledPhase} exceeds its deadline`, async function () {
      const zip = makePackageZip();
      const feed = makeFeed({
        zip,
        artifactUrl: "https://assets.example/primary.zip",
        artifactMirrors: ["https://assets.example/mirror.zip"],
      });
      let started!: () => void;
      const requestStarted = new Promise<void>((resolve) => {
        started = resolve;
      });
      let signal: AbortSignal | null | undefined;
      let body!: ReadableStreamDefaultController<Uint8Array>;
      globalThis.fetch = (async (url, options) => {
        if (String(url).endsWith("feed.json")) return jsonResponse(feed);
        if (String(url).endsWith("mirror.zip")) return bytesResponse(zip);
        signal = options?.signal;
        started();
        if (stalledPhase === "headers") return new Promise<Response>(() => {});
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              body = controller;
            },
          }),
        );
      }) as typeof fetch;
      mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
      const installation = installContentPackageFromFeed();
      await requestStarted;
      const flush = async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
      };
      await flush();
      if (stalledPhase === "total") {
        for (let i = 0; i < 12; i++) {
          mock.timers.tick(10_000);
          body.enqueue(zip.subarray(i, i + 1));
          await flush();
        }
      } else {
        mock.timers.tick(stalledPhase === "headers" ? 15_000 : 30_000);
        await flush();
      }
      mock.timers.reset();
      const result = await installation;
      assert.isTrue(signal?.aborted, "the stalled request is aborted");
      assert.isTrue(result.ok);
      if (result.ok) assert.include(result.installed.source_url, "mirror.zip");
    });
  }

  it("bounds the complete feed read before selecting the mirror", async function () {
    const feed = makeFeed({ zip: makePackageZip() });
    let started!: () => void;
    const primaryStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    let signal: AbortSignal | null | undefined;
    globalThis.fetch = (async (url, options) => {
      if (String(url).includes("mirror.example")) return jsonResponse(feed);
      signal = options?.signal;
      started();
      return new Response(new ReadableStream({ start() {} }));
    }) as typeof fetch;
    mock.timers.enable({ apis: ["setTimeout"] });
    const checking = checkContentPackageUpdate();
    await primaryStarted;
    for (let i = 0; i < 12; i++) await Promise.resolve();
    mock.timers.tick(15_000);
    mock.timers.reset();
    const result = await checking;
    assert.isTrue(signal?.aborted);
    assert.isTrue(result.ok);
    if (result.ok) {
      assert.include(result.selectedFeedUrl, "mirror.example");
      assert.lengthOf(result.failures, 1);
    }
  });

  it("reports byte progress and retries only explicit assets", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({
      zip,
      artifactUrl: "https://assets.example/primary.zip",
      artifactMirrors: [
        "https://assets.example/mirror.zip",
        "https://assets.example/mirror.zip",
      ],
    });
    const progress: ContentPackageInstallProgress[] = [];
    const urls: string[] = [];
    globalThis.fetch = (async (url) => {
      const href = String(url);
      if (href.endsWith("feed.json")) return jsonResponse(feed);
      urls.push(href);
      return href.endsWith("primary.zip")
        ? bytesResponse(utf8("missing"), 503)
        : bytesResponse(zip);
    }) as typeof fetch;
    const result = await installContentPackageFromFeed({
      onProgress: (entry) => progress.push(entry),
    });
    assert.isTrue(result.ok);
    assert.deepEqual(urls, [
      "https://assets.example/primary.zip",
      "https://assets.example/mirror.zip",
    ]);
    const downloads = progress.filter((entry) => entry.download);
    assert.deepInclude(downloads[0]?.download, {
      receivedBytes: 0,
      attempt: 1,
      attempts: 2,
    });
    assert.deepInclude(downloads.at(-1)?.download, {
      receivedBytes: zip.byteLength,
      totalBytes: zip.byteLength,
      attempt: 2,
    });
    assert.isBelow(downloads.at(-1)!.percent, 100);
    assert.isAbove(downloads.at(-1)!.percent, downloads[0]!.percent);
  });

  it("retains installed content and every failed source diagnosis", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({
      zip,
      artifactUrl: "https://assets.example/primary.zip",
      artifactMirrors: ["https://assets.example/mirror.zip"],
    });
    let fail = false;
    globalThis.fetch = (async (url) => {
      if (String(url).endsWith("feed.json")) return jsonResponse(feed);
      if (!fail) return bytesResponse(zip);
      return String(url).endsWith("primary.zip")
        ? bytesResponse(utf8("missing"), 404)
        : bytesResponse(utf8("corrupt"));
    }) as typeof fetch;
    assert.isTrue((await installContentPackageFromFeed()).ok);
    fail = true;
    const result = await installContentPackageFromFeed();
    assert.isFalse(result.ok);
    if (!result.ok) {
      assert.equal(result.status.installed?.package.version, "1.0.0");
      assert.deepInclude(result.downloadFailures?.[0], {
        code: "http",
        httpStatus: 404,
      });
      assert.equal(result.downloadFailures?.[1]?.code, "integrity");
      assert.include(result.message, "primary.zip");
      assert.include(result.message, "mirror.zip");
    }
  });

  it("publishes throttled byte progress before the stream completes", async function () {
    const zip = makePackageZip();
    const feed = makeFeed({
      zip,
      artifactUrl: "https://assets.example/package.zip",
    });
    const progress: ContentPackageInstallProgress[] = [];
    let body!: ReadableStreamDefaultController<Uint8Array>;
    let started!: () => void;
    const requestStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const flush = async () => {
      for (let i = 0; i < 12; i++) await Promise.resolve();
    };
    globalThis.fetch = (async (url) => {
      if (String(url).endsWith("feed.json")) return jsonResponse(feed);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            body = controller;
            started();
          },
        }),
      );
    }) as typeof fetch;
    mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const installation = installContentPackageFromFeed({
      onProgress: (entry) => progress.push(entry),
    });
    await requestStarted;
    await flush();
    const midpoint = Math.floor(zip.byteLength / 2);
    body.enqueue(zip.subarray(0, midpoint));
    await flush();
    assert.lengthOf(
      progress.filter((entry) => entry.download),
      1,
    );
    mock.timers.tick(200);
    body.enqueue(zip.subarray(midpoint, midpoint + 1));
    await flush();
    assert.equal(progress.at(-1)?.download?.receivedBytes, midpoint + 1);
    mock.timers.tick(50);
    body.enqueue(zip.subarray(midpoint + 1));
    await flush();
    assert.lengthOf(
      progress.filter((entry) => entry.download),
      2,
    );
    body.close();
    await flush();
    mock.timers.reset();
    assert.isTrue((await installation).ok);
    assert.equal(
      progress.filter((entry) => entry.download).at(-1)?.download
        ?.receivedBytes,
      zip.byteLength,
    );
  });

  it("accepts mirror feeds with different artifact URLs when package semantics match", async function () {
    const zip = makePackageZip({
      contentApi: "3.0.0",
      requires: { plugin: ">=0.5.0", content_api: "^3.0.0" },
    });
    const primaryFeed = makeFeed({
      zip,
      contentApi: "3.0.0",
      requires: { plugin: ">=0.5.0", content_api: "^3.0.0" },
      artifactUrl: "https://github.example/releases/official-content.zip",
    });
    const mirrorFeed = makeFeed({
      zip,
      contentApi: "3.0.0",
      requires: { plugin: ">=0.5.0", content_api: "^3.0.0" },
      artifactUrl: "https://gitee.example/releases/official-content.zip",
    });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.includes("primary.example")) {
        return jsonResponse(primaryFeed);
      }
      if (href.includes("mirror.example")) {
        return jsonResponse(mirrorFeed);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const result = await checkContentPackageUpdate({ channel: "stable" });

    assert.isTrue(result.ok);
    if (!result.ok) {
      return;
    }
    assert.isTrue(result.compatible);
    assert.equal(result.action, "install");
  });

  it("rejects packages that require a newer plugin version", async function () {
    const requires = { plugin: ">=99.0.0", content_api: "^3.0.0" };
    const zip = makePackageZip({ contentApi: "3.0.0", requires });
    const feed = makeFeed({ zip, contentApi: "3.0.0", requires });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const check = await checkContentPackageUpdate({ channel: "stable" });
    assert.isTrue(check.ok);
    if (!check.ok) {
      return;
    }
    assert.isFalse(check.compatible);
    assert.equal(check.incompatibility?.code, "plugin_version_unsupported");

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isFalse(install.ok);
    if (!install.ok) {
      assert.equal(install.code, "plugin_version_unsupported");
    }
  });

  it("rejects packages that require an unsupported content API", async function () {
    const requires = { plugin: ">=0.5.0", content_api: "^99.0.0" };
    const zip = makePackageZip({ contentApi: "99.0.0", requires });
    const feed = makeFeed({ zip, contentApi: "99.0.0", requires });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      return bytesResponse(zip);
    }) as typeof fetch;

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isFalse(install.ok);
    if (!install.ok) {
      assert.equal(install.code, "content_api_unsupported");
    }
  });

  it("rejects packages that require an unsupported Zotero version", async function () {
    const requires = { plugin: ">=0.5.0", zotero: ">=99" };
    const zip = makePackageZip({ requires });
    const feed = makeFeed({ zip, requires });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      return bytesResponse(zip);
    }) as typeof fetch;

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isFalse(install.ok);
    if (!install.ok) {
      assert.equal(install.code, "zotero_version_unsupported");
    }
  });

  it("installs a Zotero 10-compatible package through the public feed API", async function () {
    const previousVersion = Zotero.version;
    const requires = { plugin: ">=0.5.0", zotero: ">=7 <11" };
    const zip = makePackageZip({ requires });
    const feed = makeFeed({ zip, requires });
    try {
      (Zotero as unknown as { version: string }).version = "10.0.1";
      globalThis.fetch = (async (url: RequestInfo | URL) => {
        const href = String(url);
        if (href.endsWith("/stable/feed.json")) {
          return jsonResponse(feed);
        }
        return bytesResponse(zip);
      }) as typeof fetch;

      const install = await installContentPackageFromFeed({
        channel: "stable",
      });
      assert.isTrue(install.ok);
    } finally {
      (Zotero as unknown as { version: string }).version = previousVersion;
    }
  });

  it("allows feed-directed replacement with a lower package version", async function () {
    const zip2 = makePackageZip({ version: "2.0.0" });
    const feed2 = makeFeed({ zip: zip2, version: "2.0.0", revision: "rev-2" });
    const zip1 = makePackageZip({ version: "1.0.0" });
    const feed1 = makeFeed({ zip: zip1, version: "1.0.0", revision: "rev-3" });
    let activeFeed = feed2;
    let activeZip = zip2;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(activeFeed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(activeZip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const first = await installContentPackageFromFeed({ channel: "stable" });
    assert.isTrue(first.ok);

    activeFeed = feed1;
    activeZip = zip1;
    const check = await checkContentPackageUpdate({ channel: "stable" });
    assert.isTrue(check.ok);
    if (check.ok) {
      assert.equal(check.action, "rollback");
      assert.isTrue(check.updateAvailable);
    }
    const rollback = await installContentPackageFromFeed({ channel: "stable" });
    assert.isTrue(rollback.ok);
    if (rollback.ok) {
      assert.equal(rollback.installed.package.version, "1.0.0");
      assert.equal(rollback.previous?.package.version, "2.0.0");
    }
  });

  it("reports no action when the installed package matches the feed", async function () {
    const zip = makePackageZip({ version: "1.0.0" });
    const feed = makeFeed({ zip, version: "1.0.0", revision: "rev-1" });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(feed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isTrue(install.ok);

    const check = await checkContentPackageUpdate({ channel: "stable" });
    assert.isTrue(check.ok);
    if (check.ok) {
      assert.equal(check.action, "none");
      assert.isFalse(check.updateAvailable);
    }
  });

  it("reports replacement when the same package version has a different revision", async function () {
    const zip1 = makePackageZip({ version: "1.0.0" });
    const feed1 = makeFeed({ zip: zip1, version: "1.0.0", revision: "rev-1" });
    const zip2 = makePackageZip({
      version: "1.0.0",
      requires: { plugin: ">=0.5.0" },
    });
    const feed2 = makeFeed({
      zip: zip2,
      version: "1.0.0",
      revision: "rev-2",
      requires: { plugin: ">=0.5.0" },
    });
    let activeFeed = feed1;
    let activeZip = zip1;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/stable/feed.json")) {
        return jsonResponse(activeFeed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(activeZip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const install = await installContentPackageFromFeed({ channel: "stable" });
    assert.isTrue(install.ok);

    activeFeed = feed2;
    activeZip = zip2;
    const check = await checkContentPackageUpdate({ channel: "stable" });
    assert.isTrue(check.ok);
    if (check.ok) {
      assert.equal(check.action, "replace");
      assert.isTrue(check.updateAvailable);
    }
  });

  it("uses stable as the effective channel when dev is configured outside debug mode", async function () {
    setPref("contentFeedChannel", "dev");

    assert.equal(getConfiguredContentFeedChannel(), "stable");
    assert.equal((await getContentPackageStatus()).channel, "stable");

    setDebugModeOverrideForTests(true);

    assert.equal(getConfiguredContentFeedChannel(), "dev");
    assert.equal((await getContentPackageStatus()).channel, "dev");
  });

  it("requires debug mode before installing dev content", async function () {
    const zip = makePackageZip({ channel: "dev", debug: true });
    const feed = makeFeed({ channel: "dev", zip, debug: true });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith("/dev/feed.json")) {
        return jsonResponse(feed);
      }
      if (href.endsWith("/packages/official-content.zip")) {
        return bytesResponse(zip);
      }
      return bytesResponse(utf8("not found"), 404);
    }) as typeof fetch;

    const blocked = await installContentPackageFromFeed({ channel: "dev" });
    assert.isFalse(blocked.ok);
    if (!blocked.ok) {
      assert.equal(blocked.code, "debug_mode_required");
    }

    setDebugModeOverrideForTests(true);
    const installed = await installContentPackageFromFeed({ channel: "dev" });
    assert.isTrue(installed.ok);
  });

  it("prompts and installs official Workflow package updates on startup", async function () {
    const prompts: string[] = [];
    const alerts: string[] = [];
    let installCalls = 0;
    let afterInstallCalls = 0;
    const startupArgs: Parameters<
      typeof promptOfficialWorkflowPackageUpdateOnStartup
    >[0] = {
      win: {
        confirm: (message: string) => {
          prompts.push(message);
          return true;
        },
        alert: (message: string) => {
          alerts.push(message);
        },
      } as unknown as _ZoteroTypes.MainWindow,
      check: async () =>
        ({
          ok: true,
          status: {
            channel: "stable",
            installed: {
              feed_revision: "rev-1",
              package: {
                id: "official-content",
                version: "1.0.0",
                artifact: { sha256: "sha256:old" },
              },
            },
          },
          feed: { channel: "stable", revision: "rev-2" },
          package: {
            id: "official-content",
            version: "1.1.0",
            artifact: { sha256: "sha256:new" },
          },
          updateAvailable: true,
          compatible: true,
          selectedFeedUrl: "https://primary.example/stable/feed.json",
          failures: [],
          artifactFeedUrls: ["https://primary.example/stable/feed.json"],
        }) as any,
      install: async () => {
        installCalls += 1;
        return {
          ok: true,
          status: {} as any,
          installed: {} as any,
        };
      },
      onInstalled: () => {
        afterInstallCalls += 1;
      },
    };
    const result =
      await promptOfficialWorkflowPackageUpdateOnStartup(startupArgs);

    assert.isTrue(result.prompted);
    assert.isTrue(result.installed);
    assert.lengthOf(prompts, 1);
    assert.include(prompts[0], "1.0.0");
    assert.include(prompts[0], "1.1.0");
    assert.equal(installCalls, 1);
    assert.equal(afterInstallCalls, 1);
    assert.deepEqual(alerts, []);
    const rejected = await promptOfficialWorkflowPackageUpdateOnStartup({
      ...startupArgs,
      install: async () => {
        throw new Error("startup download failed");
      },
    });
    assert.isFalse(rejected.installed);
    assert.include(alerts.at(-1) || "", "startup download failed");
    assert.isNull(getContentPackageInstallProgressSnapshot());
  });

  it("shows startup official Workflow package install progress before install completes", async function () {
    const toastEvents: Array<Record<string, unknown>> = [];
    class MockProgressWindow {
      static setIconURI() {}

      createLine(args: Record<string, unknown>) {
        toastEvents.push({ event: "create", ...args });
        return this;
      }

      show(closeTime?: number) {
        toastEvents.push({ event: "show", closeTime });
        return this;
      }

      changeLine(args: Record<string, unknown>) {
        toastEvents.push({ event: "change", ...args });
      }

      updateIcons() {}

      close() {
        toastEvents.push({ event: "close" });
      }
    }
    installRuntimeBridgeOverrideForTests({
      addon: {
        data: {
          config: {
            addonName: "Zotero Agents",
            addonRef: "zotero-agents",
          },
          ztoolkit: {
            ProgressWindow: MockProgressWindow,
          },
        },
      },
      ztoolkit: {
        ProgressWindow: MockProgressWindow,
      },
    });

    const zip = makePackageZip();
    const feed = makeFeed({ zip });
    const snapshots: Array<ContentPackageInstallProgress | null> = [];
    globalThis.fetch = (async (url) => {
      if (String(url).endsWith("feed.json")) return jsonResponse(feed);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            snapshots.push(getContentPackageInstallProgressSnapshot());
            controller.enqueue(zip);
            controller.close();
          },
        }),
      );
    }) as typeof fetch;
    const result = await promptOfficialWorkflowPackageUpdateOnStartup({
      win: {
        confirm: () => true,
        alert: () => {},
      } as unknown as _ZoteroTypes.MainWindow,
      check: async () =>
        ({
          ok: true,
          status: {
            channel: "stable",
            installed: {
              feed_revision: "rev-1",
              package: {
                id: "official-content",
                version: "1.0.0",
                artifact: { sha256: "sha256:old" },
              },
            },
          },
          feed: { channel: "stable", revision: "rev-2" },
          package: {
            id: "official-content",
            version: "1.1.0",
            artifact: { sha256: "sha256:new" },
          },
          updateAvailable: true,
          compatible: true,
          selectedFeedUrl: "https://primary.example/stable/feed.json",
          failures: [],
          artifactFeedUrls: ["https://primary.example/stable/feed.json"],
        }) as any,
      onInstalled: () => {},
    });

    assert.isTrue(result.installed);
    assert.deepInclude(snapshots[0]?.download, {
      receivedBytes: 0,
      totalBytes: zip.byteLength,
      attempt: 1,
    });
    assert.isTrue(
      toastEvents.some((entry) => String(entry.text || "").includes("MB")),
    );
    assert.isTrue(
      toastEvents.some(
        (entry) =>
          entry.event === "change" &&
          String(entry.text || "").includes("[100%]"),
      ),
    );
    assert.isTrue(toastEvents.some((entry) => entry.event === "close"));
  });

  it("does not show startup upgrade prompt before official Workflow package is installed", async function () {
    const prompts: string[] = [];
    let installCalls = 0;
    const result = await promptOfficialWorkflowPackageUpdateOnStartup({
      win: {
        confirm: (message: string) => {
          prompts.push(message);
          return true;
        },
        alert: () => {},
      } as unknown as _ZoteroTypes.MainWindow,
      check: async () =>
        ({
          ok: true,
          status: {
            channel: "stable",
            installed: null,
          },
          feed: { channel: "stable", revision: "rev-1" },
          package: {
            id: "official-content",
            version: "1.0.0",
            artifact: { sha256: "sha256:new" },
          },
          updateAvailable: true,
          compatible: true,
          selectedFeedUrl: "https://primary.example/stable/feed.json",
          failures: [],
          artifactFeedUrls: ["https://primary.example/stable/feed.json"],
        }) as any,
      install: async () => {
        installCalls += 1;
        return {
          ok: true,
          status: {} as any,
          installed: {} as any,
        };
      },
      onInstalled: () => {},
    });

    assert.isFalse(result.prompted);
    assert.isFalse(result.installed);
    assert.deepEqual(prompts, []);
    assert.equal(installCalls, 0);
  });

  it("does not install incompatible startup updates", async function () {
    const prompts: string[] = [];
    const alerts: string[] = [];
    let installCalls = 0;
    const result = await promptOfficialWorkflowPackageUpdateOnStartup({
      win: {
        confirm: (message: string) => {
          prompts.push(message);
          return true;
        },
        alert: (message: string) => {
          alerts.push(message);
        },
      } as unknown as _ZoteroTypes.MainWindow,
      check: async () =>
        ({
          ok: true,
          status: {
            channel: "stable",
            installed: {
              feed_revision: "rev-1",
              package: {
                id: "official-content",
                version: "1.0.0",
                artifact: { sha256: "sha256:old" },
              },
            },
          },
          feed: { channel: "stable", revision: "rev-2" },
          package: {
            id: "official-content",
            version: "1.1.0",
            artifact: { sha256: "sha256:new" },
          },
          updateAvailable: true,
          compatible: false,
          incompatibility: {
            code: "plugin_version_unsupported",
            requirement: ">=99.0.0",
            actual: "0.5.0",
            message: "Plugin version 0.5.0 does not satisfy >=99.0.0",
          },
          selectedFeedUrl: "https://primary.example/stable/feed.json",
          failures: [],
          artifactFeedUrls: ["https://primary.example/stable/feed.json"],
        }) as any,
      install: async () => {
        installCalls += 1;
        return {
          ok: true,
          status: {} as any,
          installed: {} as any,
        };
      },
      onInstalled: () => {},
    });

    assert.isTrue(result.prompted);
    assert.isFalse(result.installed);
    assert.deepEqual(prompts, []);
    assert.lengthOf(alerts, 1);
    assert.include(alerts[0], ">=99.0.0");
    assert.equal(installCalls, 0);
  });
});
