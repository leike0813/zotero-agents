import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

import {
  CONTENT_PACKAGE_CHANNELS,
  parseContentPackageChannels,
  resolveContentPackageFreshnessChannels,
  type ContentPackageChannel,
} from "./content-package-channels";
import { resolveContentPackageVersion } from "./content-package-version";

type Channel = ContentPackageChannel;

type ContentFeedArtifact = {
  path: string;
  url?: string;
  mirrors?: string[];
  sha256: string;
  size: number;
};

type ContentFeedPackage = {
  id: string;
  version: string;
  channel: Channel;
  debug_content: boolean;
  content_api?: string;
  requires?: Record<string, unknown>;
  artifact: ContentFeedArtifact;
};

export type ContentFeedDocument = {
  publication_sequence?: number;
  publication_run?: number;
  schema: string;
  feed_id: string;
  channel: Channel;
  debug_content: boolean;
  revision: string;
  updated_at: string;
  packages: ContentFeedPackage[];
};

type GitHubContentResponse = {
  content?: string;
  encoding?: string;
};

type FetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<Pick<Response, "ok" | "status" | "arrayBuffer" | "json" | "text">>;

const DEFAULT_CHANNELS: Channel[] = ["stable", "beta"];
const ALL_CHANNELS: Channel[] = [...CONTENT_PACKAGE_CHANNELS];
const CONTENT_VERSION_FILE = "content-package.version.json";
const CONTENT_REPO = "leike0813/zotero-agents-workflows";
const CONTENT_BRANCH = "content-feed";
const GITHUB_API_CONTENT_BASE = `https://api.github.com/repos/${CONTENT_REPO}/contents`;
const GITHUB_RAW_FEED_BASE = `https://raw.githubusercontent.com/${CONTENT_REPO}/${CONTENT_BRANCH}`;
const GITEE_FEED_BASE = `https://gitee.com/${CONTENT_REPO}/raw/${CONTENT_BRANCH}`;

export function parseContentPackageCheckArgs(
  argv: string[] = process.argv.slice(2),
): {
  checkMirror: boolean;
  includeDev: boolean;
  channels: Channel[];
  currentBranch: boolean;
} {
  const checkMirror = argv.includes("--check-mirror");
  const includeDev = argv.includes("--include-dev");
  const currentBranch = argv.includes("--current-branch");
  const channelsFlagIndex = argv.findIndex((entry) => entry === "--channels");
  const channelsInline = argv.find((entry) => entry.startsWith("--channels="));
  let channels: Channel[] | undefined;
  if (channelsFlagIndex >= 0 || channelsInline) {
    const raw = channelsInline
      ? channelsInline.slice("--channels=".length)
      : String(argv[channelsFlagIndex + 1] || "");
    channels = parseContentPackageChannels(raw);
  }
  if (includeDev && channels) {
    throw new Error("Use either --include-dev or --channels, not both");
  }
  if (currentBranch && (includeDev || channels)) {
    throw new Error(
      "Do not combine --current-branch with --include-dev or --channels",
    );
  }
  if (includeDev) {
    channels = [...ALL_CHANNELS];
  }
  return {
    checkMirror,
    includeDev,
    currentBranch,
    channels: channels || [...DEFAULT_CHANNELS],
  };
}

function normalizeSha256(value: string) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function sha256(bytes: Uint8Array) {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function packageSignature(feed: ContentFeedDocument) {
  const entry = feed.packages[0];
  return JSON.stringify({
    channel: feed.channel,
    revision: feed.revision,
    id: entry?.id || "",
    version: entry?.version || "",
    debug_content: entry?.debug_content === true,
    content_api: entry?.content_api || "",
    requires: entry?.requires || {},
    sha256: normalizeSha256(entry?.artifact?.sha256 || ""),
    size: Number(entry?.artifact?.size || 0),
  });
}

function contentPackageAssetUrls(entry: ContentFeedPackage) {
  return [entry.artifact.url]
    .map((url) => String(url || "").trim())
    .filter(Boolean);
}

function contentPackageMirrorAssetUrls(entry: ContentFeedPackage) {
  return (entry.artifact.mirrors || [])
    .map((url) => String(url || "").trim())
    .filter(Boolean);
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
}

async function fetchJson<T>(fetchImpl: FetchLike, url: string): Promise<T> {
  const response = await fetchImpl(url, { cache: "no-store" } as RequestInit);
  if (!response.ok) {
    throw new Error(`GET ${url} failed: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

async function fetchBytes(fetchImpl: FetchLike, url: string) {
  const response = await fetchImpl(url, { cache: "no-store" } as RequestInit);
  if (!response.ok) {
    throw new Error(`GET ${url} failed: HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function fetchText(fetchImpl: FetchLike, url: string) {
  const response = await fetchImpl(url, { cache: "no-store" } as RequestInit);
  if (!response.ok) {
    throw new Error(`GET ${url} failed: HTTP ${response.status}`);
  }
  return response.text();
}

async function fetchGitHubContentJson<T>(
  fetchImpl: FetchLike,
  pathName: string,
): Promise<T> {
  const response = await fetchImpl(
    `${GITHUB_API_CONTENT_BASE}/${pathName}?ref=${CONTENT_BRANCH}`,
    {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" },
    } as RequestInit,
  );
  if (response.status === 403) {
    return fetchJson<T>(fetchImpl, `${GITHUB_RAW_FEED_BASE}/${pathName}`);
  }
  if (!response.ok) {
    throw new Error(
      `GET ${GITHUB_API_CONTENT_BASE}/${pathName}?ref=${CONTENT_BRANCH} failed: HTTP ${response.status}`,
    );
  }
  const payload = (await response.json()) as GitHubContentResponse;
  if (payload.encoding !== "base64" || !payload.content) {
    throw new Error(`GitHub content ${pathName} is not base64 encoded`);
  }
  const text = Buffer.from(payload.content, "base64").toString("utf8");
  return JSON.parse(text) as T;
}

async function fetchGitHubFeed(args: {
  fetchImpl: FetchLike;
  channel: Channel;
  githubFeedBase?: string;
}) {
  if (args.githubFeedBase) {
    return fetchJson<ContentFeedDocument>(
      args.fetchImpl,
      `${args.githubFeedBase}/${args.channel}/feed.json`,
    );
  }
  return fetchGitHubContentJson<ContentFeedDocument>(
    args.fetchImpl,
    `${args.channel}/feed.json`,
  );
}

async function runBuildContentFeeds(args: {
  outRoot: string;
  channels: Channel[];
  generatedAt: string;
  revision: string;
}) {
  const command = process.platform === "win32" ? "cmd.exe" : "npm";
  const npmArgs =
    process.platform === "win32"
      ? [
          "/d",
          "/s",
          "/c",
          "npm",
          "run",
          "build:content-feed",
          "--",
          "--channels",
          args.channels.join(","),
          "--out",
          args.outRoot,
        ]
      : [
          "run",
          "build:content-feed",
          "--",
          "--channels",
          args.channels.join(","),
          "--out",
          args.outRoot,
        ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, npmArgs, {
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        CONTENT_PACKAGE_GENERATED_AT: args.generatedAt,
        CONTENT_PACKAGE_REVISION: args.revision,
      },
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`build:content-feed failed with exit code ${code}`));
    });
  });
}

function assertSameSignature(args: {
  label: string;
  localFeed: ContentFeedDocument;
  remoteFeed: ContentFeedDocument;
}) {
  const localSignature = packageSignature(args.localFeed);
  const remoteSignature = packageSignature(args.remoteFeed);
  if (localSignature !== remoteSignature) {
    throw new Error(
      `${args.label} content feed does not match local generated package semantics`,
    );
  }
}

async function verifyReleaseAssets(args: {
  fetchImpl: FetchLike;
  feed: ContentFeedDocument;
  includeMirrors?: boolean;
}) {
  const entry = args.feed.packages[0];
  if (!entry) {
    throw new Error(`${args.feed.channel} feed has no package entry`);
  }
  const expectedDigest = normalizeSha256(entry.artifact.sha256);
  const expectedSize = Number(entry.artifact.size || 0);
  const assetUrls = [
    ...contentPackageAssetUrls(entry),
    ...(args.includeMirrors ? contentPackageMirrorAssetUrls(entry) : []),
  ];
  if (!contentPackageAssetUrls(entry).length) {
    throw new Error(
      `${args.feed.channel} GitHub release asset URL is required`,
    );
  }
  for (const assetUrl of assetUrls) {
    const bytes = await fetchBytes(args.fetchImpl, assetUrl);
    const actualDigest = sha256(bytes);
    if (actualDigest !== expectedDigest) {
      throw new Error(`${assetUrl} sha256 ${actualDigest} does not match feed`);
    }
    if (bytes.byteLength !== expectedSize) {
      throw new Error(
        `${assetUrl} size ${bytes.byteLength} does not match feed`,
      );
    }

    const checksumUrl = `${assetUrl}.sha256`;
    const checksumText = await fetchText(args.fetchImpl, checksumUrl);
    if (!checksumText.includes(expectedDigest)) {
      throw new Error(`${checksumUrl} does not include ${expectedDigest}`);
    }
  }
}

export async function verifyContentPackageRelease(args?: {
  channels?: Channel[];
  outRoot?: string;
  fetchImpl?: FetchLike;
  buildContentFeeds?: (args: {
    outRoot: string;
    channels: Channel[];
    generatedAt: string;
    revision: string;
  }) => Promise<void>;
  githubFeedBase?: string;
  giteeFeedBase?: string;
  versionFile?: string;
  keepOutRoot?: boolean;
  checkMirror?: boolean;
}) {
  const channels = args?.channels || DEFAULT_CHANNELS;
  const fetchImpl =
    args?.fetchImpl || (globalThis.fetch as unknown as FetchLike);
  if (typeof fetchImpl !== "function") {
    throw new Error("fetch is unavailable");
  }

  const descriptor = await readJsonFile<{
    version?: unknown;
    dev_version?: unknown;
  }>(args?.versionFile || CONTENT_VERSION_FILE);

  const outRoot =
    args?.outRoot ||
    (await fs.mkdtemp(path.join(os.tmpdir(), "zs-content-release-")));
  const shouldCleanup = !args?.outRoot && !args?.keepOutRoot;
  try {
    for (const channel of channels) {
      const version = resolveContentPackageVersion(descriptor, channel);
      const githubFeed = await fetchGitHubFeed({
        fetchImpl,
        channel,
        githubFeedBase: args?.githubFeedBase,
      });
      let giteeFeed: ContentFeedDocument | undefined;
      if (args?.checkMirror) {
        giteeFeed = await fetchJson<ContentFeedDocument>(
          fetchImpl,
          `${args?.giteeFeedBase || GITEE_FEED_BASE}/${channel}/feed.json`,
        );
        if (packageSignature(githubFeed) !== packageSignature(giteeFeed)) {
          throw new Error(`${channel} GitHub and Gitee feeds do not match`);
        }
      }
      const remotePackage = githubFeed.packages[0];
      if (!remotePackage) {
        throw new Error(`${channel} remote feed has no package entry`);
      }
      if (remotePackage.version !== version) {
        throw new Error(
          `${channel} remote feed version ${remotePackage.version} does not match ${version}`,
        );
      }
      const generatedAt = String(githubFeed.updated_at || "").trim();
      const revision = String(githubFeed.revision || "").trim();
      if (!generatedAt || !Number.isFinite(Date.parse(generatedAt))) {
        throw new Error(
          `${channel} remote content feed updated_at is required and must be valid`,
        );
      }
      if (!revision) {
        throw new Error(`${channel} remote content feed revision is required`);
      }
      await (args?.buildContentFeeds || runBuildContentFeeds)({
        outRoot,
        channels: [channel],
        generatedAt,
        revision,
      });
      const localFeed = await readJsonFile<ContentFeedDocument>(
        path.join(outRoot, channel, "feed.json"),
      );
      const localPackage = localFeed.packages[0];
      if (!localPackage) {
        throw new Error(`${channel} local feed has no package entry`);
      }
      if (localPackage.version !== version) {
        throw new Error(
          `${channel} local feed version ${localPackage.version} does not match ${version}`,
        );
      }
      assertSameSignature({
        label: `${channel} GitHub`,
        localFeed,
        remoteFeed: githubFeed,
      });
      if (args?.checkMirror && giteeFeed) {
        assertSameSignature({
          label: `${channel} Gitee`,
          localFeed,
          remoteFeed: giteeFeed,
        });
      }
      await verifyReleaseAssets({
        fetchImpl,
        feed: args?.checkMirror ? githubFeed : localFeed,
        includeMirrors: args?.checkMirror === true,
      });
    }
  } finally {
    if (shouldCleanup) {
      await fs.rm(outRoot, { recursive: true, force: true });
    }
  }
}

async function main() {
  const args = parseContentPackageCheckArgs(process.argv.slice(2));
  const channels = args.currentBranch
    ? resolveContentPackageFreshnessChannels(
        (
          await promisify(execFile)("git", ["branch", "--show-current"], {
            windowsHide: true,
          })
        ).stdout.trim(),
      )
    : args.channels;
  await verifyContentPackageRelease({
    checkMirror: args.checkMirror,
    channels,
  });
  console.log(
    `[content-package] release verification passed (channels=${channels.join(",")})`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  void main().catch((error) => {
    console.error(
      error instanceof Error ? error.stack || error.message : error,
    );
    process.exitCode = 1;
  });
}
