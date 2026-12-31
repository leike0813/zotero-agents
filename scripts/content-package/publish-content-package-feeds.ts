import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  contentRepository,
  enabledContentMirrors,
} from "../../src/shared/contentPackageSources";
import type { ContentFeedDocument } from "./check-content-package-release";
import { prepareDistribution } from "./distribute-content";

import {
  canonicalizeContentPackageChannels,
  parseContentPackageChannels,
  type ContentPackageChannel,
} from "./content-package-channels";

const execFileAsync = promisify(execFile);
const CONTENT_FEED_BRANCH = "content-feed";

type CommandRunner = (
  command: string,
  args: string[],
) => Promise<{ stdout: string; stderr: string }>;

export type PublishContentPackageFeedsArgs = {
  channels: readonly string[];
  sourceRoot: string;
  remoteUrl: string;
  repo: string;
  branch?: string;
  revision?: string;
  tempRoot?: string;
  runCommand?: CommandRunner;
  publicationRun?: number;
};

function usage() {
  return [
    "Usage:",
    "  node --import tsx scripts/content-package/publish-content-package-feeds.ts --repo <owner/repo> --source <content-packages-dir> --channels <stable,beta,dev> --revision <sha>",
    "  Requires RELEASE_PAT and GITHUB_RUN_NUMBER.",
  ].join("\n");
}

function readOptionValue(argv: string[], name: string) {
  const index = argv.findIndex((entry) => entry === name);
  if (index >= 0) {
    return argv[index + 1] || "";
  }
  const prefix = `${name}=`;
  const inline = argv.find((entry) => entry.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : "";
}

async function runCommand(command: string, args: string[]) {
  const result = await execFileAsync(command, args, { windowsHide: true });
  return { stdout: result.stdout || "", stderr: result.stderr || "" };
}

async function pathExists(filePath: string) {
  try {
    await fs.stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function readme(repo: string) {
  return [
    "# Zotero Agents Official Workflow Feed",
    "",
    "Feed URLs:",
    "",
    `- stable: https://raw.githubusercontent.com/${repo}/${CONTENT_FEED_BRANCH}/stable/feed.json`,
    `- beta: https://raw.githubusercontent.com/${repo}/${CONTENT_FEED_BRANCH}/beta/feed.json`,
    `- dev: https://raw.githubusercontent.com/${repo}/${CONTENT_FEED_BRANCH}/dev/feed.json`,
    "",
  ].join("\n");
}

export async function publishContentPackageFeeds(
  args: PublishContentPackageFeedsArgs,
) {
  const channels = canonicalizeContentPackageChannels(args.channels);
  const branch = args.branch || CONTENT_FEED_BRANCH;
  const commandRunner = args.runCommand || runCommand;
  const worktree = await fs.mkdtemp(
    path.join(args.tempRoot || os.tmpdir(), "zs-content-feed-publish-"),
  );

  try {
    await commandRunner("git", ["init", worktree]);
    await commandRunner("git", [
      "-C",
      worktree,
      "remote",
      "add",
      "origin",
      args.remoteUrl,
    ]);
    const remoteBranch = await commandRunner("git", [
      "-C",
      worktree,
      "ls-remote",
      "--heads",
      "origin",
      branch,
    ]);
    if (remoteBranch.stdout.trim()) {
      await commandRunner("git", ["-C", worktree, "fetch", "origin", branch]);
      await commandRunner("git", [
        "-C",
        worktree,
        "checkout",
        "-B",
        branch,
        "FETCH_HEAD",
      ]);
    } else {
      await commandRunner("git", [
        "-C",
        worktree,
        "checkout",
        "--orphan",
        branch,
      ]);
    }

    let distribution:
      | Awaited<ReturnType<typeof prepareDistribution>>
      | undefined;
    if (args.publicationRun !== undefined) {
      const inputs = await Promise.all(
        channels.map(async (channel) => {
          const source = path.join(args.sourceRoot, channel);
          const feed: ContentFeedDocument = JSON.parse(
            await fs.readFile(path.join(source, "feed.json"), "utf8"),
          );
          const entry = feed.packages[0];
          const file = `zotero-agents-official-workflows-${entry.version}-${channel}.zip`;
          if (
            feed.channel !== channel ||
            feed.revision !== args.revision ||
            entry.artifact.path !== "packages/" + file ||
            path.basename(file) !== file
          )
            throw new Error("Unexpected content package identity");
          const prior = path.join(worktree, channel, "feed.json");
          const previous = await fs
            .readFile(prior, "utf8")
            .then((s) => JSON.parse(s) as ContentFeedDocument)
            .catch((error: NodeJS.ErrnoException) => {
              if (error.code !== "ENOENT") throw error;
              return undefined;
            });
          const zip = path.join(source, "packages", file);
          return {
            feed,
            previous,
            bytes: await fs.readFile(zip),
            checksum: await fs.readFile(zip + ".sha256"),
          };
        }),
      );
      const { createContentMirrorApi } = await import("./content-mirror-api");
      const targets = enabledContentMirrors.map((id) => ({
        id,
        api: createContentMirrorApi(
          id,
          args.repo,
          process.env[id.toUpperCase() + "_TOKEN"]?.trim() || "",
        ),
      }));
      distribution = await prepareDistribution({
        inputs,
        targets,
        run: args.publicationRun,
      });
    }
    for (const channel of channels) {
      const source = path.join(args.sourceRoot, channel, "feed.json");
      const target = path.join(worktree, channel, "feed.json");
      await fs.mkdir(path.dirname(target), { recursive: true });
      if (distribution) {
        const feed = distribution.feeds.find(
          (item) => item.channel === channel,
        );
        if (!feed) throw new Error("Missing prepared feed");
        await fs.writeFile(target, JSON.stringify(feed, null, 2) + "\n");
      } else await fs.copyFile(source, target);
    }
    const readmePath = path.join(worktree, "README.md");
    if (!(await pathExists(readmePath))) {
      await fs.writeFile(readmePath, readme(args.repo), "utf8");
    }

    await commandRunner("git", ["-C", worktree, "add", "-A"]);
    let changed = false;
    try {
      await commandRunner("git", [
        "-C",
        worktree,
        "diff",
        "--cached",
        "--quiet",
      ]);
    } catch (error) {
      if ((error as { code?: number }).code !== 1) throw error;
      changed = true;
    }
    if (!changed) {
      await distribution?.publishMirrors();
      return { published: false, channels };
    }
    await commandRunner("git", [
      "-C",
      worktree,
      "config",
      "user.name",
      "github-actions[bot]",
    ]);
    await commandRunner("git", [
      "-C",
      worktree,
      "config",
      "user.email",
      "41898282+github-actions[bot]@users.noreply.github.com",
    ]);
    await commandRunner("git", [
      "-C",
      worktree,
      "commit",
      "-m",
      `publish content feed ${args.revision || "unknown"}`,
    ]);
    await commandRunner("git", ["-C", worktree, "push", "origin", branch]);
    await distribution?.publishMirrors();
    return { published: true, channels };
  } finally {
    await fs.rm(worktree, { recursive: true, force: true });
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const repo = readOptionValue(argv, "--repo");
  const sourceRoot = readOptionValue(argv, "--source");
  const channels = readOptionValue(argv, "--channels");
  const revision = readOptionValue(argv, "--revision");
  const token = String(process.env.RELEASE_PAT || "").trim();
  if (
    repo !== contentRepository ||
    !sourceRoot ||
    !channels ||
    !token ||
    !revision
  ) {
    throw new Error(`${usage()}\nRELEASE_PAT is required.`);
  }
  const result = await publishContentPackageFeeds({
    channels: parseContentPackageChannels(channels),
    sourceRoot,
    repo,
    remoteUrl: `https://github.com/${repo}.git`,
    publicationRun: Number(process.env.GITHUB_RUN_NUMBER),
    runCommand: async (command, args) => {
      const auth = Buffer.from("x-access-token:" + token).toString("base64");
      const { GITEE_TOKEN, GITCODE_TOKEN, RELEASE_PAT, ...env } = process.env;
      return execFileAsync(command, args, {
        windowsHide: true,
        env: {
          ...env,
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
          GIT_CONFIG_VALUE_0: "AUTHORIZATION: basic " + auth,
        },
      });
    },
    revision,
  });
  console.log(
    `[content-package] ${result.published ? "published" : "unchanged"} feeds=${result.channels.join(",")}`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  void main().catch((error) => {
    console.error(
      error instanceof Error ? error.stack || error.message : error,
    );
    process.exit(1);
  });
}
