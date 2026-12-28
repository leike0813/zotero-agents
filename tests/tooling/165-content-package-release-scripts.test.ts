import { assert } from "chai";
import {
  prepareDistribution,
  type MirrorTarget,
} from "../../scripts/content-package/distribute-content";
import { contentAssetUrl } from "../../src/shared/contentPackageSources";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

import {
  bumpContentPackageVersion,
  resolveContentPackageVersionBump,
} from "../../scripts/content-package/bump-content-package-version";
import {
  isTrackedContentSourceFile,
  normalizeContentPackageFileBytes,
  resolveContentPackageBuildChannels,
  resolveContentPackageGeneratedAt,
} from "../../scripts/content-package/build-content-package-feed";
import {
  parseContentPackageChannels,
  resolveContentPackageFreshnessChannels,
  validateContentPackagePublicationScope,
} from "../../scripts/content-package/content-package-channels";
import { publishContentPackageFeeds } from "../../scripts/content-package/publish-content-package-feeds";
import { __contentPackageSubscriptionTestOnly } from "../../src/modules/workflow/catalog/contentPackageSubscription";
import { parseGithubContentPublicationArgs } from "../../scripts/content-package/publish-content-package-github";
import {
  canonicalFeedUrl,
  giteeGitEnv,
  giteePublicationSteps,
  giteeRemoteUrl,
  parseGiteePublicationArgs,
  publicChecksumDigest,
  resolvePublishedContentAssets,
  resolveMirrorUrls,
} from "../../scripts/sync-gitee-publication";
import {
  parseContentPackageCheckArgs,
  verifyContentPackageRelease,
} from "../../scripts/content-package/check-content-package-release";
import {
  parseContentPackageReleaseArgs,
  prepareContentPackageRelease,
} from "../../scripts/content-package/prepare-content-package-release";

type Feed = {
  schema: string;
  feed_id: string;
  channel: "stable" | "beta" | "dev";
  debug_content: boolean;
  revision: string;
  updated_at: string;
  packages: Array<{
    id: string;
    version: string;
    channel: "stable" | "beta" | "dev";
    debug_content: boolean;
    content_api: string;
    requires: Record<string, string>;
    artifact: {
      path: string;
      url: string;
      mirrors: string[];
      sha256: string;
      size: number;
    };
  }>;
};

function sha256(bytes: Uint8Array) {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function response(value: unknown, status = 200) {
  if (value instanceof Uint8Array) {
    return new Response(value, { status });
  }
  return new Response(
    typeof value === "string" ? value : JSON.stringify(value),
    { status },
  );
}

async function expectRejects(promise: Promise<unknown>, pattern: RegExp) {
  try {
    await promise;
  } catch (error) {
    assert.match(
      error instanceof Error ? error.message : String(error),
      pattern,
    );
    return;
  }
  assert.fail("Expected promise to reject");
}

function makeFeed(args: {
  channel: "stable" | "beta" | "dev";
  version?: string;
  revision?: string;
  bytes?: Uint8Array;
}) {
  const version = args.version || "1.2.3";
  const bytes = args.bytes || new TextEncoder().encode(args.channel);
  const digest = sha256(bytes);
  const fileName = `zotero-agents-official-workflows-${version}-${args.channel}.zip`;
  return {
    feed: {
      schema: "zotero-agents.content-feed.v1",
      feed_id: `zotero-agents-official-${args.channel}`,
      channel: args.channel,
      debug_content: args.channel === "dev",
      revision: args.revision || "rev-1",
      updated_at: "2026-06-26T00:00:00.000Z",
      packages: [
        {
          id: "zotero-agents-official-workflows",
          version,
          channel: args.channel,
          debug_content: args.channel === "dev",
          content_api: "1.0.0",
          requires: { plugin: ">=0.5.0", content_api: "^1.0.0" },
          artifact: {
            path: `packages/${fileName}`,
            url: `https://github.example/releases/${fileName}`,
            mirrors: [`https://gitee.example/releases/${fileName}`],
            sha256: digest,
            size: bytes.byteLength,
          },
        },
      ],
    } satisfies Feed,
    bytes,
    digest,
    fileName,
  };
}

function githubContent(value: unknown) {
  return {
    encoding: "base64",
    content: Buffer.from(JSON.stringify(value), "utf8").toString("base64"),
  };
}

const execFileAsync = promisify(execFile);

async function git(args: string[], cwd?: string) {
  await execFileAsync("git", args, { cwd });
}

describe("content package release scripts", function () {
  it("reports anonymous feed rate limiting without treating it as stale cache", async function () {
    const { options } = distributionFixture();
    const original = options.request;
    options.request = async (url) =>
      url.includes("api.gitcode.com") ? response({}, 429) : original(url);
    const prepared = await prepareDistribution(options);
    await expectRejects(prepared.publishMirrors(), /gitcode.*HTTP 429/);
  });
  it("waits for branch visibility and leaves a newer mirror untouched", async function () {
    const { options, published, input } = distributionFixture();
    const original = options.request;
    let stale = true;
    options.request = async (url) => {
      if (url.includes("gitee.com") && url.endsWith("feed.json") && stale)
        return response(input.feed);
      return original(url);
    };
    options.wait = async () => {
      stale = false;
    };
    options.targets[1].api.readFeed = async () => ({
      sha: "newer",
      content: JSON.stringify({ ...input.feed, publication_sequence: 9 }),
    });
    const result = await prepareDistribution(options);
    await expectRejects(result.publishMirrors(), /gitcode.*stale mirror/);
    assert.isFalse(stale);
    assert.deepEqual([...published.keys()], ["gitee/stable"]);
  });

  it("does not accept a checksum document with the wrong file or extra text", async function () {
    const { input, options, files } = distributionFixture();
    files.set(
      input.feed.packages[0].artifact.url + ".sha256",
      new TextEncoder().encode(
        input.feed.packages[0].artifact.sha256 + "  other.zip\n",
      ),
    );
    await expectRejects(prepareDistribution(options), /checksum/);
    assert.equal(files.size, 2);
  });
  function distributionFixture() {
    const { feed, bytes, digest, fileName } = makeFeed({ channel: "stable" });
    const tag = "official-workflows-v1.2.3";
    feed.packages[0].artifact.url = contentAssetUrl("github", tag, fileName);
    const files = new Map<string, Uint8Array>();
    const checksum = new TextEncoder().encode(digest + "  " + fileName + "\n");
    files.set(feed.packages[0].artifact.url, bytes);
    files.set(feed.packages[0].artifact.url + ".sha256", checksum);
    const published = new Map<string, string>();
    function target(id: MirrorTarget["id"]): MirrorTarget {
      return {
        id,
        api: {
          async ensureRelease() {},
          async putAsset(t, n, b) {
            const key = contentAssetUrl(id, t, n);
            if (!files.has(key)) files.set(key, b);
          },
          async readFeed() {
            return null;
          },
          async writeFeed(channel, content) {
            published.set(id + "/" + channel, content);
          },
        },
      };
    }
    const input = {
      feed,
      bytes,
      checksum,
      previous: undefined as
        | import("../../scripts/content-package/check-content-package-release").ContentFeedDocument
        | undefined,
    };
    const options = {
      run: 10,
      inputs: [input],
      targets: [target("gitee"), target("gitcode")],
      request: async (url: string) => {
        const data = files.get(url);
        if (data) return response(data);
        const value = published.get(
          url.includes("gitee.com") ? "gitee/stable" : "gitcode/stable",
        );
        return value ? response(value) : response("", 404);
      },
      wait: async () => {},
    };
    return { input, options, files, published, tag, fileName };
  }

  it("publishes only verified mirrors, repairs an incomplete publication and rejects stale retries", async function () {
    const { options, input, files, published, tag, fileName } =
      distributionFixture();
    const bad = contentAssetUrl("gitee", tag, fileName);
    files.set(bad, new Uint8Array([1]));
    const first = await prepareDistribution(options);
    assert.deepEqual(first.feeds[0].packages[0].artifact.mirrors, [
      contentAssetUrl("gitcode", tag, fileName),
    ]);
    await expectRejects(first.publishMirrors(), /incomplete/);
    assert.deepEqual([...published.keys()], ["gitcode/stable"]);
    assert.deepEqual([...files.get(bad)!], [1]);
    files.delete(bad);
    input.previous = first.feeds[0];
    const repaired = await prepareDistribution(options);
    await repaired.publishMirrors();
    assert.equal(
      published.get("gitee/stable"),
      published.get("gitcode/stable"),
    );
    assert.isAbove(
      repaired.feeds[0].publication_sequence!,
      first.feeds[0].publication_sequence!,
    );
    input.previous = repaired.feeds[0];
    const retry = await prepareDistribution(options);
    assert.deepEqual(retry.feeds, repaired.feeds);
    await expectRejects(prepareDistribution({ ...options, run: 9 }), /stale/);
  });

  it("rejects shared corruption before any mirror receives bytes", async function () {
    const { input, options, files } = distributionFixture();
    input.checksum = new Uint8Array();
    await expectRejects(prepareDistribution(options), /checksum/);
    assert.equal(files.size, 2);
  });
  let tempRoot = "";

  beforeEach(async function () {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "zs-release-scripts-"));
  });

  it("uses a stable commit timestamp for repeat builds", async function () {
    const runCommand = async () => ({
      stdout: "2026-07-18T10:41:14+00:00\n",
      stderr: "",
    });

    assert.equal(
      await resolveContentPackageGeneratedAt({ runCommand }),
      "2026-07-18T10:41:14.000Z",
    );
    assert.equal(
      await resolveContentPackageGeneratedAt({ runCommand }),
      "2026-07-18T10:41:14.000Z",
    );
  });

  it("parses the single manual Gitee publication command", function () {
    assert.deepEqual(
      parseGiteePublicationArgs([], {
        pluginVersion: "0.7.0",
        contentVersion: "0.5.0",
      }),
      { pluginVersion: "v0.7.0", contentVersion: "0.5.0", contentOnly: false },
    );
    assert.deepEqual(
      parseGiteePublicationArgs(
        ["--plugin-version", "v0.8.0", "--content-version=0.6.0"],
        { pluginVersion: "0.7.0", contentVersion: "0.5.0" },
      ),
      { pluginVersion: "v0.8.0", contentVersion: "0.6.0", contentOnly: false },
    );
  });

  it("parses a content-only Gitee publication command", function () {
    assert.deepEqual(
      parseGiteePublicationArgs(
        ["--content-only", "--content-version", "0.8.10-dev.0"],
        { pluginVersion: "", contentVersion: "0.8.8" },
      ),
      { pluginVersion: "", contentVersion: "0.8.10-dev.0", contentOnly: true },
    );
  });

  it("keeps plugin synchronization out of the content-only scope", function () {
    assert.deepEqual(
      giteePublicationSteps({
        pluginVersion: "v0.9.0",
        contentVersion: "0.8.8",
        contentOnly: true,
      }),
      ["content"],
    );
    assert.deepEqual(
      giteePublicationSteps({
        pluginVersion: "v0.9.0",
        contentVersion: "0.8.8",
        contentOnly: false,
      }),
      ["plugin", "content"],
    );
  });

  it("derives published content asset pairs from the release inventory", function () {
    const devVersion = "0.8.10-dev.0";
    const independentDevZip = `zotero-agents-official-workflows-${devVersion}-dev.zip`;
    assert.deepEqual(
      resolvePublishedContentAssets(
        [independentDevZip, `${independentDevZip}.sha256`],
        devVersion,
      ).channels,
      ["dev"],
    );
    const devZip = "zotero-agents-official-workflows-0.8.8-dev.zip";
    assert.deepEqual(
      resolvePublishedContentAssets([devZip, `${devZip}.sha256`], "0.8.8"),
      { channels: ["dev"], files: [devZip, `${devZip}.sha256`] },
    );

    const names = ["stable", "beta", "dev"].flatMap((channel) => [
      `zotero-agents-official-workflows-0.8.8-${channel}.zip`,
      `zotero-agents-official-workflows-0.8.8-${channel}.zip.sha256`,
    ]);
    assert.deepEqual(resolvePublishedContentAssets(names, "0.8.8").channels, [
      "stable",
      "beta",
      "dev",
    ]);

    assert.throws(
      () => resolvePublishedContentAssets([devZip], "0.8.8"),
      /incomplete dev pair/,
    );
    assert.throws(
      () => resolvePublishedContentAssets([`${devZip}.sha256`], "0.8.8"),
      /incomplete dev pair/,
    );
    assert.throws(
      () => resolvePublishedContentAssets(["notes.txt"], "0.8.8"),
      /unexpected content release assets/,
    );
    assert.throws(
      () => resolvePublishedContentAssets([], "0.8.8"),
      /No published content release assets/,
    );
  });

  it("keeps the Gitee token out of git command arguments", function () {
    const env = giteeGitEnv("secret-token-value");
    assert.equal(env.GIT_TERMINAL_PROMPT, "0");
    assert.equal(env.GIT_CONFIG_KEY_0, "credential.helper");
    assert.equal(env.GITEE_TOKEN, "secret-token-value");
    assert.notInclude(env.GIT_CONFIG_VALUE_0 || "", "secret-token-value");
    assert.equal(
      giteeRemoteUrl("leike0813/zotero-agents-workflows"),
      "https://gitee.com/leike0813/zotero-agents-workflows.git",
    );
  });

  it("reads the canonical feed at the captured commit", function () {
    assert.equal(
      canonicalFeedUrl("dev", "72b6370"),
      "https://api.github.com/repos/leike0813/zotero-agents-workflows/contents/dev/feed.json?ref=72b6370",
    );
    assert.notInclude(canonicalFeedUrl("dev", "72b6370"), "content-feed");
  });

  it("compares a public checksum by its first digest token", function () {
    const digest = "a".repeat(64);
    assert.equal(publicChecksumDigest(`${digest}  package.zip\n`), digest);
    assert.equal(publicChecksumDigest(`SHA256:${digest}  package.zip`), digest);
    assert.equal(
      publicChecksumDigest("zotero-agents-official-workflows-0.8.8-dev.zip"),
      "zotero-agents-official-workflows-0.8.8-dev.zip",
    );
  });

  it("requires a Gitee mirror URL for anonymous verification", function () {
    assert.deepEqual(
      resolveMirrorUrls({
        mirrors: ["https://gitee.com/leike0813/repo/releases/download/t/a.zip"],
      }),
      ["https://gitee.com/leike0813/repo/releases/download/t/a.zip"],
    );
    assert.throws(() => resolveMirrorUrls({ mirrors: [] }), /no mirror URLs/);
    assert.throws(
      () => resolveMirrorUrls({ mirrors: ["https://example.com/a.zip"] }),
      /no Gitee mirror URL/,
    );
  });

  it("requires explicit immutable GitHub content release assets", function () {
    assert.deepEqual(
      parseGithubContentPublicationArgs([
        "--repo",
        "owner/repo",
        "--tag",
        "official-workflows-v0.5.0",
        "--title",
        "Official workflows v0.5.0",
        "stable.zip",
        "stable.zip.sha256",
      ]),
      {
        repo: "owner/repo",
        tag: "official-workflows-v0.5.0",
        title: "Official workflows v0.5.0",
        notes: "",
        files: ["stable.zip", "stable.zip.sha256"],
      },
    );
  });

  afterEach(async function () {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("resolves explicit semver bump targets", function () {
    assert.equal(
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "1.3.0-beta.1",
      }),
      "1.3.0-beta.1",
    );
    assert.equal(
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "patch",
      }),
      "1.2.4",
    );
    assert.equal(
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "minor",
      }),
      "1.3.0",
    );
    assert.equal(
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "major",
      }),
      "2.0.0",
    );
    assert.equal(
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "1.2.4",
      }),
      "1.2.4",
    );
    assert.throws(() =>
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "1.2.3",
      }),
    );
    assert.throws(() =>
      resolveContentPackageVersionBump({
        currentVersion: "1.2.3",
        target: "not-semver",
      }),
    );
  });

  it("bumps only the content package version file", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      `${JSON.stringify(
        {
          schema: "zotero-agents.content-version.v1",
          id: "zotero-agents-official-workflows",
          version: "1.2.3",
          content_api: "1.0.0",
        },
        null,
        2,
      )}\n`,
    );

    const result = await bumpContentPackageVersion({
      filePath,
      target: "minor",
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.deepEqual(result, {
      previousVersion: "1.2.3",
      version: "1.3.0",
    });
    assert.equal(updated.version, "1.3.0");
    assert.equal(updated.id, "zotero-agents-official-workflows");
  });

  it("increments dev iterations without consuming the release version", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      JSON.stringify({
        version: "1.2.3",
        dev_version: "1.2.4-dev.19",
      }),
    );
    const result = await bumpContentPackageVersion({
      filePath,
      target: "patch",
      channel: "dev",
    });
    assert.equal(result.version, "1.2.4-dev.20");
    assert.deepEqual(JSON.parse(await fs.readFile(filePath, "utf8")), {
      version: "1.2.3",
      dev_version: "1.2.4-dev.20",
    });
    await bumpContentPackageVersion({ filePath, target: "minor" });
    assert.deepEqual(JSON.parse(await fs.readFile(filePath, "utf8")), {
      version: "1.3.0",
      dev_version: "1.2.4-dev.20",
    });
  });

  it("prepares a dev-only version bump and rejects invalid dev targets without writing", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    const original = JSON.stringify({
      version: "1.2.3",
      dev_version: "1.2.4-dev.0",
    });
    await fs.writeFile(filePath, original);
    const parsed = parseContentPackageReleaseArgs(["patch", "--channel=dev"]);
    const result = await prepareContentPackageRelease({
      ...parsed,
      versionFile: filePath,
    });
    assert.equal(result.bump?.version, "1.2.4-dev.1");
    assert.isTrue(
      result.nextCommands.some(
        (command) =>
          command.includes("--channels dev") && command.includes("--ref dev"),
      ),
    );
    const before = await fs.readFile(filePath, "utf8");
    for (const target of [
      "minor",
      "major",
      "1.2.4",
      "1.2.4-beta.2",
      "1.2.4-dev.0",
      "1.2.4-dev.2+build",
    ]) {
      await expectRejects(
        bumpContentPackageVersion({ filePath, target, channel: "dev" }),
        /dev|greater/i,
      );
      assert.equal(await fs.readFile(filePath, "utf8"), before);
    }
    await expectRejects(
      prepareContentPackageRelease({
        dispatch: true,
        channel: "dev",
        channels: ["dev"],
        ref: "dev",
      }),
      /channel/i,
    );
  });

  it("builds each channel with its own version in the feed and ZIP", async function () {
    await fs.mkdir(path.join(tempRoot, "workflows_builtin"));
    await fs.mkdir(path.join(tempRoot, "skills_builtin"));
    await fs.writeFile(
      path.join(tempRoot, "content-package.version.json"),
      JSON.stringify({ version: "1.2.3", dev_version: "1.2.4-dev.20" }),
    );
    await execFileAsync(
      process.execPath,
      [
        "--import",
        pathToFileURL(
          path.join(process.cwd(), "node_modules/tsx/dist/loader.mjs"),
        ).href,
        path.join(
          process.cwd(),
          "scripts/content-package/build-content-package-feed.ts",
        ),
        "--channels",
        "stable,beta,dev",
        "--out",
        path.join(tempRoot, "out"),
      ],
      {
        cwd: tempRoot,
        env: {
          ...process.env,
          CONTENT_PACKAGE_VERSION: "",
          CONTENT_PACKAGE_REVISION: "published-revision",
          CONTENT_PACKAGE_GENERATED_AT: "2026-06-26T00:00:00.000Z",
        },
      },
    );
    for (const channel of ["stable", "beta", "dev"]) {
      const feed = JSON.parse(
        await fs.readFile(
          path.join(tempRoot, "out", channel, "feed.json"),
          "utf8",
        ),
      );
      const entry = feed.packages[0];
      const version = channel === "dev" ? "1.2.4-dev.20" : "1.2.3";
      assert.equal(entry.version, version);
      assert.include(entry.artifact.url, `/official-workflows-v${version}/`);
      assert.include(entry.artifact.path, `-${version}-${channel}.zip`);
      const bytes = await fs.readFile(
        path.join(tempRoot, "out", channel, entry.artifact.path),
      );
      const entries =
        __contentPackageSubscriptionTestOnly.readStoredZipEntries(bytes);
      const manifest = JSON.parse(
        new TextDecoder().decode(
          entries.find((entry) => entry.name === "content-package.json")!.data,
        ),
      );
      assert.equal(manifest.version, version);
      assert.equal(manifest.channel, channel);
    }
  });

  it("detects unpublished content changes at the same version through the real builder", async function () {
    const workflowRoot = path.join(tempRoot, "workflows_builtin", "example");
    await fs.mkdir(workflowRoot, { recursive: true });
    await fs.mkdir(path.join(tempRoot, "skills_builtin"));
    await fs.writeFile(
      path.join(workflowRoot, "workflow.json"),
      JSON.stringify({ id: "example" }),
    );
    const contentFile = path.join(workflowRoot, "README.md");
    await fs.writeFile(contentFile, "published content");
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      versionFile,
      JSON.stringify({ version: "1.2.3", dev_version: "1.2.4-dev.0" }),
    );
    const build = async (args: {
      outRoot: string;
      channels: string[];
      revision: string;
      generatedAt: string;
    }) => {
      await execFileAsync(
        process.execPath,
        [
          "--import",
          pathToFileURL(
            path.join(process.cwd(), "node_modules/tsx/dist/loader.mjs"),
          ).href,
          path.join(
            process.cwd(),
            "scripts/content-package/build-content-package-feed.ts",
          ),
          "--channels",
          args.channels.join(","),
          "--out",
          args.outRoot,
        ],
        {
          cwd: tempRoot,
          env: {
            ...process.env,
            GITHUB_SHA: "unrelated-current-head",
            CONTENT_PACKAGE_VERSION: "",
            CONTENT_PACKAGE_REVISION: args.revision,
            CONTENT_PACKAGE_GENERATED_AT: args.generatedAt,
          },
        },
      );
    };
    const publishedRoot = path.join(tempRoot, "published");
    await build({
      outRoot: publishedRoot,
      channels: ["dev"],
      revision: "old-published-head",
      generatedAt: "2026-06-26T00:00:00.000Z",
    });
    const feed = JSON.parse(
      await fs.readFile(path.join(publishedRoot, "dev", "feed.json"), "utf8"),
    ) as Feed;
    const entry = feed.packages[0];
    const bytes = await fs.readFile(
      path.join(publishedRoot, "dev", entry.artifact.path),
    );
    const args = {
      channels: ["dev"] as Feed["channel"][],
      versionFile,
      outRoot: path.join(tempRoot, "check"),
      buildContentFeeds: build,
      fetchImpl: (async (url: string) =>
        url.includes("api.github.com")
          ? response(githubContent(feed))
          : url.endsWith(".sha256")
            ? response(`${entry.artifact.sha256}  package.zip`)
            : response(bytes)) as typeof fetch,
    };
    await verifyContentPackageRelease(args);
    await fs.writeFile(contentFile, "unpublished content");
    await expectRejects(verifyContentPackageRelease(args), /does not match/);
  });

  it("bumps the version and sets requires.plugin when pluginVersion is provided", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      `${JSON.stringify(
        {
          schema: "zotero-agents.content-version.v1",
          id: "zotero-agents-official-workflows",
          version: "1.2.3",
          content_api: "1.0.0",
          requires: {
            plugin: ">=0.5.0",
            content_api: "^1.0.0",
            zotero: ">=7 <10",
          },
        },
        null,
        2,
      )}\n`,
    );

    const result = await bumpContentPackageVersion({
      filePath,
      target: "minor",
      pluginVersion: ">=0.6.0",
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.deepEqual(result, {
      previousVersion: "1.2.3",
      version: "1.3.0",
    });
    assert.equal(updated.version, "1.3.0");
    assert.deepEqual(updated.requires, {
      plugin: ">=0.6.0",
      content_api: "^1.0.0",
      zotero: ">=7 <10",
    });
  });

  it("sets requires.plugin even when the descriptor has no requires field", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      `${JSON.stringify(
        {
          schema: "zotero-agents.content-version.v1",
          id: "zotero-agents-official-workflows",
          version: "1.2.3",
          content_api: "1.0.0",
        },
        null,
        2,
      )}\n`,
    );

    await bumpContentPackageVersion({
      filePath,
      target: "patch",
      pluginVersion: ">=0.7.0",
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.equal(updated.version, "1.2.4");
    assert.deepEqual(updated.requires, { plugin: ">=0.7.0" });
  });

  it("does not touch requires when pluginVersion is not provided", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      `${JSON.stringify(
        {
          schema: "zotero-agents.content-version.v1",
          id: "zotero-agents-official-workflows",
          version: "1.2.3",
          content_api: "1.0.0",
          requires: { plugin: ">=0.5.0", content_api: "^1.0.0" },
        },
        null,
        2,
      )}\n`,
    );

    await bumpContentPackageVersion({
      filePath,
      target: "patch",
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.equal(updated.version, "1.2.4");
    assert.deepEqual(updated.requires, {
      plugin: ">=0.5.0",
      content_api: "^1.0.0",
    });
  });

  it("prepares a content package version bump without publishing by default", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(filePath, JSON.stringify({ version: "1.2.3" }, null, 2));

    const result = await prepareContentPackageRelease({
      target: "patch",
      versionFile: filePath,
      dispatch: false,
      runCommand: async () => {
        throw new Error("should not run external commands");
      },
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.deepEqual(result.bump, {
      previousVersion: "1.2.3",
      version: "1.2.4",
    });
    assert.equal(updated.version, "1.2.4");
    assert.isFalse(result.dispatched);
    assert.includeMembers(result.nextCommands, [
      "git add content-package.version.json",
      "npm run release:content-package -- --dispatch --watch --channels stable,beta --repo leike0813/zotero-agents --ref main",
    ]);
  });

  it("prepares a content package version bump with plugin version constraint", async function () {
    const filePath = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      filePath,
      JSON.stringify(
        {
          version: "1.2.3",
          requires: { plugin: ">=0.5.0" },
        },
        null,
        2,
      ),
    );

    const result = await prepareContentPackageRelease({
      target: "minor",
      versionFile: filePath,
      pluginVersion: ">=0.6.0",
      dispatch: false,
      runCommand: async () => {
        throw new Error("should not run external commands");
      },
    });
    const updated = JSON.parse(await fs.readFile(filePath, "utf8"));

    assert.deepEqual(result.bump, {
      previousVersion: "1.2.3",
      version: "1.3.0",
    });
    assert.equal(updated.version, "1.3.0");
    assert.equal(updated.requires.plugin, ">=0.6.0");
    assert.isFalse(result.dispatched);
  });

  it("dispatches the content package publish workflow only from a clean tree", async function () {
    const calls: Array<{ command: string; args: string[] }> = [];
    let runListAttempts = 0;

    const result = await prepareContentPackageRelease({
      dispatch: true,
      channels: ["beta", "stable"],
      watch: true,
      repo: "owner/repo",
      ref: "main",
      requestId: "content-request-1",
      runCommand: async (command, args) => {
        calls.push({ command, args });
        if (command === "git" && args[0] === "rev-parse") {
          return { stdout: "source-sha\n", stderr: "" };
        }
        if (command === "gh" && args[0] === "run" && args[1] === "list") {
          runListAttempts += 1;
          return {
            stdout: JSON.stringify(
              runListAttempts === 1
                ? []
                : [
                    {
                      databaseId: 123,
                      displayTitle: "Content package content-request-1",
                      event: "workflow_dispatch",
                      headBranch: "main",
                      headSha: "source-sha",
                      url: "https://example.invalid/runs/123",
                    },
                  ],
            ),
            stderr: "",
          };
        }
        return { stdout: "", stderr: "" };
      },
    });

    assert.isTrue(result.dispatched);
    assert.strictEqual(result.runId, 123);
    assert.deepEqual(calls, [
      { command: "git", args: ["status", "--porcelain"] },
      { command: "git", args: ["fetch", "origin", "main"] },
      {
        command: "git",
        args: ["merge-base", "--is-ancestor", "HEAD", "origin/main"],
      },
      {
        command: "git",
        args: ["rev-parse", "HEAD"],
      },
      {
        command: "gh",
        args: [
          "run",
          "list",
          "--repo",
          "owner/repo",
          "--workflow",
          "publish-content-feed.yml",
          "--event",
          "workflow_dispatch",
          "--limit",
          "30",
          "--json",
          "databaseId,displayTitle,event,headBranch,headSha,url",
        ],
      },
      {
        command: "gh",
        args: [
          "workflow",
          "run",
          "publish-content-feed.yml",
          "--repo",
          "owner/repo",
          "--ref",
          "main",
          "-f",
          "request_id=content-request-1",
          "-f",
          "channels=stable,beta",
        ],
      },
      {
        command: "gh",
        args: [
          "run",
          "list",
          "--repo",
          "owner/repo",
          "--workflow",
          "publish-content-feed.yml",
          "--event",
          "workflow_dispatch",
          "--limit",
          "30",
          "--json",
          "databaseId,displayTitle,event,headBranch,headSha,url",
        ],
      },
      {
        command: "gh",
        args: ["run", "watch", "123", "--repo", "owner/repo", "--exit-status"],
      },
    ]);
  });

  it("gates Host Bridge receipts only in the plugin release workflow", async function () {
    const contentWorkflow = await fs.readFile(
      ".github/workflows/publish-content-feed.yml",
      "utf8",
    );
    const pluginWorkflow = await fs.readFile(
      ".github/workflows/release.yml",
      "utf8",
    );
    assert.notInclude(contentWorkflow, "latest-complete-release-receipt.json");
    assert.include(pluginWorkflow, "latest-complete-release-receipt.json");
    assert.include(pluginWorkflow, 'test "$(jq -r .status');
    assert.include(pluginWorkflow, 'test "$(jq -r .releaseSetId');
    assert.include(contentWorkflow, "channels:");
    assert.include(contentWorkflow, "cancel-in-progress: false");
    assert.include(
      contentWorkflow,
      "check:content-package-release -- --channels",
    );
    const scopeValidation = contentWorkflow.indexOf(
      "scripts/content-package/content-package-channels.ts",
    );
    assert.isAtLeast(scopeValidation, 0);
    assert.isBelow(
      scopeValidation,
      contentWorkflow.indexOf("Build content feeds"),
    );
    assert.include(pluginWorkflow, "check-plugin-host-bridge-assets.ts");
  });

  it("rejects workflow dispatch when local HEAD has not reached the remote ref", async function () {
    await expectRejects(
      prepareContentPackageRelease({
        dispatch: true,
        channels: ["stable"],
        ref: "main",
        runCommand: async (command, args) => {
          if (command === "git" && args[0] === "merge-base") {
            throw new Error("not ancestor");
          }
          return { stdout: "", stderr: "" };
        },
      }),
      /origin\/main/,
    );
  });

  it("rejects workflow dispatch when local changes are still uncommitted", async function () {
    await expectRejects(
      prepareContentPackageRelease({
        dispatch: true,
        channels: ["stable"],
        runCommand: async (command) => ({
          stdout: command === "git" ? " M content-package.version.json\n" : "",
          stderr: "",
        }),
      }),
      /[Cc]ommit and push content package changes before dispatching/,
    );
  });

  it("parses content package release helper arguments", function () {
    assert.deepInclude(
      parseContentPackageReleaseArgs([
        "minor",
        "--dispatch",
        "--channels=dev,beta,dev",
        "--watch",
        "--repo",
        "owner/repo",
        "--ref=release-branch",
      ]),
      {
        target: "minor",
        dispatch: true,
        watch: true,
        repo: "owner/repo",
        ref: "release-branch",
        channels: ["beta", "dev"],
      },
    );
  });

  it("parses --plugin-version option", function () {
    assert.deepInclude(
      parseContentPackageReleaseArgs(["patch", "--plugin-version", ">=0.6.0"]),
      {
        target: "patch",
        pluginVersion: ">=0.6.0",
      },
    );
    assert.deepInclude(
      parseContentPackageReleaseArgs(["minor", "--plugin-version=>=0.7.0"]),
      {
        target: "minor",
        pluginVersion: ">=0.7.0",
      },
    );
  });

  it("requires an explicit channel selection for dispatch only", async function () {
    await expectRejects(
      prepareContentPackageRelease({ dispatch: true }),
      /--channels is required when using --dispatch/i,
    );
    await expectRejects(
      prepareContentPackageRelease({ target: "patch", channels: ["stable"] }),
      /--channels can only be used with --dispatch/i,
    );
  });

  it("strictly normalizes content package channel selections", function () {
    assert.throws(
      () => resolveContentPackageBuildChannels("stable,dev", "1.2.4-dev.0"),
      /override|version/i,
    );
    assert.deepEqual(resolveContentPackageBuildChannels("dev", "1.2.4-dev.0"), [
      "dev",
    ]);
    assert.deepEqual(parseContentPackageChannels("dev,beta,dev"), [
      "beta",
      "dev",
    ]);
    assert.deepEqual(resolveContentPackageBuildChannels("stable"), ["stable"]);
    assert.deepEqual(resolveContentPackageBuildChannels(), ["stable", "dev"]);
    assert.throws(
      () => parseContentPackageChannels("stable,,dev"),
      /stable.*beta.*dev/i,
    );
    assert.throws(
      () => parseContentPackageChannels("stable,nightly"),
      /stable.*beta.*dev/i,
    );
  });

  it("isolates content package publication channels by release branch", function () {
    assert.deepEqual(
      validateContentPackagePublicationScope("main", ["beta", "stable"]),
      ["stable", "beta"],
    );
    assert.deepEqual(validateContentPackagePublicationScope("dev", ["dev"]), [
      "dev",
    ]);

    for (const [ref, channels] of [
      ["main", ["dev"]],
      ["dev", ["stable"]],
      ["dev", ["beta", "dev"]],
      ["release-branch", ["stable"]],
    ] as const) {
      assert.throws(
        () => validateContentPackagePublicationScope(ref, channels),
        /main.*stable.*beta|dev.*dev|only.*main.*dev/i,
      );
    }
  });

  it("selects freshness channels from main and every dev-prefixed branch", function () {
    for (const branch of ["dev", "dev/feature", "dev-feature", "development"]) {
      assert.deepEqual(resolveContentPackageFreshnessChannels(branch), ["dev"]);
    }
    assert.deepEqual(resolveContentPackageFreshnessChannels("main"), [
      "stable",
      "beta",
    ]);
    for (const branch of ["", "HEAD", "feature/dev", "main-feature"]) {
      assert.throws(
        () => resolveContentPackageFreshnessChannels(branch),
        /branch|channels/i,
      );
    }
    assert.isTrue(
      parseContentPackageCheckArgs(["--current-branch"]).currentBranch,
    );
    for (const flags of [["--channels", "dev"], ["--include-dev"]]) {
      assert.throws(
        () => parseContentPackageCheckArgs(["--current-branch", ...flags]),
        /either|combine|exclusive/i,
      );
    }
  });

  it("rejects an invalid publication scope before running commands", async function () {
    let commandCount = 0;
    await expectRejects(
      prepareContentPackageRelease({
        dispatch: true,
        ref: "main",
        channels: ["dev"],
        runCommand: async () => {
          commandCount += 1;
          return { stdout: "", stderr: "" };
        },
      }),
      /main.*stable.*beta/i,
    );
    assert.equal(commandCount, 0);
  });

  it("patches selected feeds without changing other content-feed entries", async function () {
    this.timeout(30_000);
    const remote = path.join(tempRoot, "content-feed.git");
    const seed = path.join(tempRoot, "seed");
    const sourceRoot = path.join(tempRoot, "source");
    const clone = path.join(tempRoot, "clone");
    await git(["init", "--bare", remote]);
    await git(["init", seed]);
    await fs.mkdir(path.join(seed, "stable"), { recursive: true });
    await fs.mkdir(path.join(seed, "beta"), { recursive: true });
    await fs.mkdir(path.join(seed, "dev"), { recursive: true });
    await fs.writeFile(path.join(seed, "stable", "feed.json"), "stable-old\n");
    await fs.writeFile(path.join(seed, "beta", "feed.json"), "beta-old\n");
    await fs.writeFile(path.join(seed, "dev", "feed.json"), "dev-old\n");
    await fs.writeFile(path.join(seed, "README.md"), "existing readme\n");
    await git(["add", "."], seed);
    await git(["config", "user.name", "test"], seed);
    await git(["config", "user.email", "test@example.invalid"], seed);
    await git(["commit", "-m", "seed"], seed);
    await git(["branch", "-M", "content-feed"], seed);
    await git(["remote", "add", "origin", remote], seed);
    await git(["push", "origin", "content-feed"], seed);
    await fs.mkdir(path.join(sourceRoot, "stable"), { recursive: true });
    await fs.writeFile(
      path.join(sourceRoot, "stable", "feed.json"),
      "stable-new\n",
    );

    await publishContentPackageFeeds({
      channels: ["stable"],
      sourceRoot,
      remoteUrl: remote,
      repo: "owner/content-feed",
      revision: "test-revision",
      tempRoot,
    });

    await git(["clone", "--branch", "content-feed", remote, clone]);
    const committed = async (name: string) =>
      (await execFileAsync("git", ["show", `HEAD:${name}`], { cwd: clone }))
        .stdout;
    assert.equal(await committed("stable/feed.json"), "stable-new\n");
    assert.equal(await committed("beta/feed.json"), "beta-old\n");
    assert.equal(await committed("dev/feed.json"), "dev-old\n");
    assert.equal(await committed("README.md"), "existing readme\n");
    assert.equal(
      (
        await fs.readFile(path.join(clone, "stable", "feed.json"), "utf8")
      ).trim(),
      "stable-new",
    );
    assert.equal(
      (await fs.readFile(path.join(clone, "beta", "feed.json"), "utf8")).trim(),
      "beta-old",
    );
    assert.equal(
      (await fs.readFile(path.join(clone, "dev", "feed.json"), "utf8")).trim(),
      "dev-old",
    );
    assert.equal(
      (await fs.readFile(path.join(clone, "README.md"), "utf8")).trim(),
      "existing readme",
    );
  });

  it("verifies canonical GitHub feed and release assets by default", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    const fetchImpl = (async (url: string) => {
      if (url.includes("api.github.com")) {
        return response(githubContent(built.feed));
      }
      if (url.endsWith("/stable/feed.json")) {
        return response(built.feed);
      }
      if (url === built.feed.packages[0].artifact.url) {
        return response(built.bytes);
      }
      if (url.endsWith(".zip.sha256")) {
        return response(`${built.digest}  ${built.fileName}\n`);
      }
      return response("missing", 404);
    }) as typeof fetch;
    let buildArgs:
      | {
          generatedAt: string;
          revision: string;
        }
      | undefined;

    await verifyContentPackageRelease({
      channels: [channel],
      outRoot: tempRoot,
      versionFile,
      fetchImpl,
      buildContentFeeds: async (args) => {
        buildArgs = {
          generatedAt: args.generatedAt,
          revision: args.revision,
        };
      },
    });

    assert.deepEqual(buildArgs, {
      generatedAt: "2026-06-26T00:00:00.000Z",
      revision: "rev-1",
    });
  });

  it("verifies independent channel versions and falls back to the raw feed on HTTP 403", async function () {
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(
      versionFile,
      JSON.stringify({ version: "1.2.3", dev_version: "1.2.4-dev.20" }),
    );
    const published = ["stable", "beta", "dev"].map((channel, index) => {
      const built = makeFeed({
        channel: channel as Feed["channel"],
        version: channel === "dev" ? "1.2.4-dev.20" : "1.2.3",
        revision: `published-${index}`,
      });
      built.feed.updated_at = `2026-06-2${index + 1}T00:00:00.000Z`;
      return built;
    });
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => {
      const built = published.find(
        (entry) =>
          url.includes(`/${entry.feed.channel}/feed.json`) ||
          url === entry.feed.packages[0].artifact.url ||
          url === `${entry.feed.packages[0].artifact.url}.sha256`,
      )!;
      if (url.includes("api.github.com")) {
        if (built.feed.channel === "stable") {
          return response("forbidden", 403);
        }
        return response(githubContent(built.feed));
      }
      if (url.includes("raw.githubusercontent.com")) {
        return response(built.feed);
      }
      if (url.endsWith(".sha256")) {
        return response(`${built.digest}  ${built.fileName}`);
      }
      return response(built.bytes);
    }) as typeof fetch;
    await verifyContentPackageRelease({
      channels: ["stable", "beta", "dev"],
      versionFile,
      outRoot: path.join(tempRoot, "out"),
      fetchImpl,
      buildContentFeeds: async (args) => {
        assert.lengthOf(args.channels, 1);
        const built = published.find(
          (entry) => entry.feed.channel === args.channels[0],
        )!;
        assert.equal(args.revision, built.feed.revision);
        assert.equal(args.generatedAt, built.feed.updated_at);
        const channelRoot = path.join(args.outRoot, args.channels[0]);
        await fs.mkdir(channelRoot, { recursive: true });
        await fs.writeFile(
          path.join(channelRoot, "feed.json"),
          JSON.stringify(built.feed),
        );
        seen.push(args.channels[0]);
      },
    });
    assert.sameMembers(seen, ["stable", "beta", "dev"]);
  });

  it("reads GitHub feeds through the contents API to avoid stale raw branch cache", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel, version: "1.2.3" });
    const stale = makeFeed({ channel, version: "1.2.2" });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    const requestedUrls: string[] = [];
    const fetchImpl = (async (url: string) => {
      requestedUrls.push(url);
      if (
        url ===
        "https://api.github.com/repos/leike0813/zotero-agents-workflows/contents/stable/feed.json?ref=content-feed"
      ) {
        return response(githubContent(built.feed));
      }
      if (url.includes("raw.githubusercontent.com")) {
        return response(stale.feed);
      }
      if (url.endsWith("/stable/feed.json")) {
        return response(built.feed);
      }
      if (url === built.feed.packages[0].artifact.url) {
        return response(built.bytes);
      }
      if (url === built.feed.packages[0].artifact.mirrors[0]) {
        return response(built.bytes);
      }
      if (url.endsWith(".zip.sha256")) {
        return response(`${built.digest}  ${built.fileName}\n`);
      }
      return response("missing", 404);
    }) as typeof fetch;

    await verifyContentPackageRelease({
      channels: [channel],
      outRoot: tempRoot,
      versionFile,
      fetchImpl,
      buildContentFeeds: async () => {},
    });

    assert.include(
      requestedUrls,
      "https://api.github.com/repos/leike0813/zotero-agents-workflows/contents/stable/feed.json?ref=content-feed",
    );
    assert.notInclude(
      requestedUrls,
      "https://raw.githubusercontent.com/leike0813/zotero-agents-workflows/content-feed/stable/feed.json",
    );
  });

  it("keeps tracked skill files eligible while excluding local git metadata", function () {
    const trackedFiles = new Set([
      "skills_builtin/literature-analysis/SKILL.md",
      "skills_builtin/literature-analysis/assets/runner.json",
      "skills_builtin/literature-metadata-search/assets/input.schema.json",
      "skills_builtin/literature-metadata-search/assets/output.schema.json",
      "skills_builtin/literature-metadata-search/assets/runner.json",
      "skills_builtin/tag-regulator/SKILL.md",
      "skills_builtin/tag-regulator/references/tag_standard.md",
      "skills_builtin/tag-regulator/scripts/normalize_output.py",
      "skills_builtin/tag-regulator/assets/output.schema.json",
      "skills_builtin/tag-regulator/assets/runner.json",
    ]);

    assert.isTrue(
      isTrackedContentSourceFile({
        filePath: path.join(
          process.cwd(),
          "skills_builtin",
          "literature-analysis",
          "SKILL.md",
        ),
        trackedFiles,
      }),
    );
    assert.isFalse(
      isTrackedContentSourceFile({
        filePath: path.join(
          process.cwd(),
          "skills_builtin",
          "literature-analysis",
          ".git",
        ),
        trackedFiles,
      }),
    );
    assert.isTrue(
      isTrackedContentSourceFile({
        filePath: path.join(
          process.cwd(),
          "skills_builtin",
          "literature-metadata-search",
          "assets",
          "input.schema.json",
        ),
        trackedFiles,
      }),
    );
    assert.isTrue(
      isTrackedContentSourceFile({
        filePath: path.join(
          process.cwd(),
          "skills_builtin",
          "literature-metadata-search",
          "assets",
          "output.schema.json",
        ),
        trackedFiles,
      }),
    );
    assert.isTrue(
      isTrackedContentSourceFile({
        filePath: path.join(
          process.cwd(),
          "skills_builtin",
          "literature-metadata-search",
          "assets",
          "runner.json",
        ),
        trackedFiles,
      }),
    );
    for (const relativePath of [
      "SKILL.md",
      "references/tag_standard.md",
      "scripts/normalize_output.py",
      "assets/output.schema.json",
      "assets/runner.json",
    ]) {
      assert.isTrue(
        isTrackedContentSourceFile({
          filePath: path.join(
            process.cwd(),
            "skills_builtin",
            "tag-regulator",
            ...relativePath.split("/"),
          ),
          trackedFiles,
        }),
      );
    }
  });

  it("normalizes text package file line endings without rewriting binary files", function () {
    assert.deepEqual(
      Array.from(
        normalizeContentPackageFileBytes(
          new TextEncoder().encode("line 1\r\nline 2\r\n"),
        ),
      ),
      Array.from(new TextEncoder().encode("line 1\nline 2\n")),
    );

    const binary = new Uint8Array([0, 13, 10, 255]);
    assert.strictEqual(normalizeContentPackageFileBytes(binary), binary);
  });

  it("fails when the remote feed is missing", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    await expectRejects(
      verifyContentPackageRelease({
        channels: [channel],
        outRoot: tempRoot,
        versionFile,
        fetchImpl: (async () => response("missing", 404)) as typeof fetch,
        buildContentFeeds: async () => {},
      }),
      /HTTP 404/,
    );
  });

  it("fails when remote feed package semantics drift", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    const remote = makeFeed({
      channel,
      bytes: new TextEncoder().encode("drift"),
    });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    await expectRejects(
      verifyContentPackageRelease({
        channels: [channel],
        outRoot: tempRoot,
        versionFile,
        fetchImpl: (async (url: string) =>
          url.includes("api.github.com")
            ? response(githubContent(remote.feed))
            : url.endsWith("/stable/feed.json")
              ? response(remote.feed)
              : response("missing", 404)) as typeof fetch,
        buildContentFeeds: async () => {},
      }),
      /does not match local generated package semantics/,
    );
  });

  it("rejects missing or invalid publication evidence and corrupt assets", async function () {
    const built = makeFeed({ channel: "stable" });
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));
    const channelRoot = path.join(tempRoot, "out", "stable");
    await fs.mkdir(channelRoot, { recursive: true });
    await fs.writeFile(
      path.join(channelRoot, "feed.json"),
      JSON.stringify(built.feed),
    );
    for (const fault of [
      "revision",
      "timestamp",
      "asset-url",
      "zip",
      "checksum",
    ]) {
      const remote = structuredClone(built.feed);
      if (fault === "revision") remote.revision = "";
      if (fault === "timestamp") remote.updated_at = "invalid";
      if (fault === "asset-url") {
        remote.packages[0].artifact.url = "";
        const local = structuredClone(remote);
        await fs.writeFile(
          path.join(channelRoot, "feed.json"),
          JSON.stringify(local),
        );
      } else {
        await fs.writeFile(
          path.join(channelRoot, "feed.json"),
          JSON.stringify(built.feed),
        );
      }
      await expectRejects(
        verifyContentPackageRelease({
          channels: ["stable"],
          versionFile,
          outRoot: path.join(tempRoot, "out"),
          buildContentFeeds: async () => {},
          fetchImpl: (async (url: string) =>
            url.includes("api.github.com")
              ? response(githubContent(remote))
              : url.endsWith(".sha256")
                ? response(
                    fault === "checksum" ? "invalid checksum" : built.digest,
                  )
                : response(
                    fault === "zip" ? new Uint8Array([0]) : built.bytes,
                  )) as typeof fetch,
        }),
        /revision|updated_at|asset|sha256|checksum|digest/i,
      );
    }
  });

  it("does not block canonical release verification when the Gitee mirror feed disagrees", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    const gitee = makeFeed({
      channel,
      revision: "rev-2",
    });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    await verifyContentPackageRelease({
      channels: [channel],
      outRoot: tempRoot,
      versionFile,
      fetchImpl: (async (url: string) => {
        if (url.includes("api.github.com")) {
          return response(githubContent(built.feed));
        }
        if (url.includes("gitee")) {
          return response(gitee.feed);
        }
        if (url === built.feed.packages[0].artifact.url) {
          return response(built.bytes);
        }
        if (url.endsWith(".zip.sha256")) {
          return response(`${built.digest}  ${built.fileName}\n`);
        }
        return response(built.feed);
      }) as typeof fetch,
      buildContentFeeds: async () => {},
    });
  });

  it("can run strict mirror verification when requested", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    const gitee = makeFeed({
      channel,
      revision: "rev-2",
    });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    await expectRejects(
      verifyContentPackageRelease({
        channels: [channel],
        outRoot: tempRoot,
        versionFile,
        checkMirror: true,
        fetchImpl: (async (url: string) => {
          if (url.includes("api.github.com")) {
            return response(githubContent(built.feed));
          }
          return url.includes("gitee")
            ? response(gitee.feed)
            : response(built.feed);
        }) as typeof fetch,
        buildContentFeeds: async () => {},
      }),
      /GitHub and Gitee feeds do not match/,
    );
  });

  it("defaults content release verification to stable and beta only", function () {
    assert.deepEqual(parseContentPackageCheckArgs([]).channels, [
      "stable",
      "beta",
    ]);
    assert.deepEqual(parseContentPackageCheckArgs(["--include-dev"]).channels, [
      "stable",
      "beta",
      "dev",
    ]);
    assert.deepEqual(
      parseContentPackageCheckArgs(["--channels", "dev,beta,dev"]).channels,
      ["beta", "dev"],
    );
    assert.throws(
      () =>
        parseContentPackageCheckArgs(["--include-dev", "--channels", "dev"]),
      /either --include-dev or --channels/i,
    );
    assert.throws(
      () => parseContentPackageCheckArgs(["--channels", "nightly"]),
      /stable.*beta.*dev/i,
    );
  });

  it("does not require public Gitee feeds for canonical verification", async function () {
    const channel = "stable" as const;
    const built = makeFeed({ channel });
    await fs.mkdir(path.join(tempRoot, channel), { recursive: true });
    await fs.writeFile(
      path.join(tempRoot, channel, "feed.json"),
      JSON.stringify(built.feed),
    );
    const versionFile = path.join(tempRoot, "content-package.version.json");
    await fs.writeFile(versionFile, JSON.stringify({ version: "1.2.3" }));

    const fetchImpl = (async (url: string) => {
      if (url.includes("api.github.com")) {
        return response(githubContent(built.feed));
      }
      if (url.includes("gitee")) {
        return response("unavailable", 503);
      }
      if (url.endsWith("/stable/feed.json")) {
        return response(built.feed);
      }
      if (url === built.feed.packages[0].artifact.url) {
        return response(built.bytes);
      }
      if (url.endsWith(".zip.sha256")) {
        return response(`${built.digest}  ${built.fileName}\n`);
      }
      return response("missing", 404);
    }) as typeof fetch;

    await verifyContentPackageRelease({
      channels: [channel],
      outRoot: tempRoot,
      versionFile,
      fetchImpl,
      buildContentFeeds: async () => {},
    });
  });
});
