import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { persistCompatibilityHostFactsEvent } from "./zotero-compatibility-fixture";

function requiredEnvironment(name: string) {
  const value = String(process.env[name] || "").trim();
  if (!value)
    throw new Error(`Missing compatibility worker environment: ${name}`);
  return value;
}

async function createDirectoryLink(source: string, target: string) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.symlink(
      source,
      target,
      process.platform === "win32" ? "junction" : "dir",
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

export function resolveCompatibilityWorkerEntries(
  mode: string,
  configuredEntries: readonly unknown[],
  domain = "all",
  installCandidateXpi = false,
) {
  return mode === "xpi-smoke"
    ? ["tests/zotero/compatibility/xpi"]
    : domain === "e2e"
      ? [
          ...(installCandidateXpi ? ["tests/zotero/compatibility/xpi"] : []),
          ...configuredEntries.map(String),
        ]
      : [...configuredEntries.map(String), "tests/zotero/compatibility/probe"];
}

export async function materializeCompatibilityTestWorkspace(
  projectRoot: string,
  runRoot: string,
) {
  await fs.mkdir(path.join(runRoot, "tests"), { recursive: true });
  await fs.cp(
    path.join(projectRoot, "tests/zotero"),
    path.join(runRoot, "tests/zotero"),
    { recursive: true },
  );
  for (const relative of [
    "tests/fixtures",
    "tests/helpers",
    "tests/mock-skillrunner",
    "tests/runtime",
    "src",
    "scripts",
    "packages",
    "skills_builtin",
    "artifacts/pi-agent-runtime/siwc-host-prototype",
  ]) {
    await createDirectoryLink(
      path.join(projectRoot, relative),
      path.join(runRoot, relative),
    );
  }
  await fs.copyFile(
    path.join(projectRoot, "package.json"),
    path.join(runRoot, "package.json"),
  );
}

async function main() {
  const projectRoot = path.resolve(
    requiredEnvironment("ZOTERO_COMPAT_PROJECT_ROOT"),
  );
  const runRoot = path.resolve(requiredEnvironment("ZOTERO_COMPAT_RUN_ROOT"));
  const buildRoot = path.resolve(
    requiredEnvironment("ZOTERO_COMPAT_BUILD_ROOT"),
  );
  const mode = requiredEnvironment("ZOTERO_COMPAT_MODE");
  const domain = requiredEnvironment("ZOTERO_TEST_DOMAIN");
  await createDirectoryLink(
    path.join(projectRoot, "node_modules"),
    path.join(runRoot, "node_modules"),
  );
  await createDirectoryLink(
    path.join(projectRoot, "workflows_builtin"),
    path.join(runRoot, "workflows_builtin"),
  );
  await materializeCompatibilityTestWorkspace(projectRoot, runRoot);
  try {
    await fs.access(path.join(projectRoot, ".scaffold", "cache"));
    await createDirectoryLink(
      path.join(projectRoot, ".scaffold", "cache"),
      path.join(runRoot, ".scaffold", "cache"),
    );
  } catch {
    // Fresh CI workers can let scaffold populate their run-local cache.
  }

  process.chdir(runRoot);
  const { Config, Test } = await import("zotero-plugin-scaffold");
  const { resolveZoteroTestDisplayMode } =
    await import("../zotero-plugin.config");
  process.chdir(projectRoot);
  const context = await Config.loadConfig({ dist: buildRoot });
  const configuredEntries = Array.isArray(context.test.entries)
    ? context.test.entries
    : [context.test.entries];
  context.test.entries = resolveCompatibilityWorkerEntries(
    mode,
    configuredEntries,
    domain,
    process.env.ZOTERO_COMPAT_INSTALL_CANDIDATE_XPI === "1",
  );
  context.test.watch = false;
  context.test.headless = resolveZoteroTestDisplayMode().needsXvfb;
  const feedCommit = process.env.ZOTERO_TEST_CONTENT_FEED_COMMIT?.trim();
  const channel = process.env.ZOTERO_TEST_CONTENT_CHANNEL;
  if (feedCommit) {
    if (
      !/^[a-f0-9]{40}$/.test(feedCommit) ||
      !channel ||
      !["stable", "beta", "dev"].includes(channel)
    )
      throw new Error("Invalid compatibility content feed identity");
    const prefix =
      "extensions.zotero.zotero-skills.content" +
      channel[0].toUpperCase() +
      channel.slice(1);
    const url = `https://raw.githubusercontent.com/leike0813/zotero-agents-workflows/${feedCommit}/${channel}/feed.json`;
    context.test.prefs = {
      ...context.test.prefs,
      [prefix + "FeedUrl"]: url,
      [prefix + "FeedMirrorUrl"]: url,
    };
  }
  context.test.prefs = {
    ...context.test.prefs,
    "extensions.zotero.zotero-skills.compatibilityTestXpiPath": String(
      process.env.ZOTERO_COMPAT_XPI_PATH || "",
    ).trim(),
    "extensions.zotero.zotero-skills.compatibilityKeepXpiInstalled":
      process.env.ZOTERO_COMPAT_INSTALL_CANDIDATE_XPI === "1",
    "extensions.zotero.zotero-skills.compatibilityPreviousXpiPath": String(
      process.env.ZOTERO_COMPAT_PREVIOUS_XPI_PATH || "",
    ).trim(),
  };
  process.chdir(runRoot);
  const test = new Test(context);
  context.test.headless = resolveZoteroTestDisplayMode().needsXvfb;
  const internals = test as unknown as {
    builder: { run: () => Promise<void> };
    reporter: {
      onData: (body: { type?: string; data?: any }) => Promise<void>;
    };
  };
  internals.builder.run = async () => undefined;
  const originalOnData = internals.reporter.onData.bind(internals.reporter);
  internals.reporter.onData = async (body) => {
    await persistCompatibilityHostFactsEvent(runRoot, body);
    await originalOnData(body);
  };
  await test.run();
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  void main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
