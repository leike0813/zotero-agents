import { defineConfig } from "zotero-plugin-scaffold";
import type { BuildOptions, Plugin } from "esbuild";
import path from "node:path";
import { promises as fs } from "node:fs";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import pkg from "./package.json";
import { assertPluginHostBridgeAssets } from "./scripts/host-bridge/check-plugin-host-bridge-assets";
import {
  patchGeneratedZoteroTestRunner,
  preserveZoteroStartupBudget,
} from "./scripts/patch-zotero-test-runner";
import { stageDirectSynthesisBundle } from "./scripts/run-zotero-direct";
import { profileSpan } from "./scripts/test-profile";
import {
  loadReleaseAnnouncements,
  RELEASE_ANNOUNCEMENTS_DEFINE,
} from "./scripts/release-announcements";
import {
  dashboardSynthesisSidecarRegionElisionPlugin,
  runtimeDiagnosticsSideEffectsPlugin,
} from "./scripts/runtime-diagnostics-esbuild";
import {
  ACP_RUNTIME_PERFORMANCE_PROFILER_ENABLED,
  ACP_RUNTIME_REPLAY_PROFILER_ENABLED,
  ACP_RUNTIME_SEMANTIC_TRACE_RECORDER_ENABLED,
  SKILLRUNNER_CONNECTION_AUDIT_ENABLED,
  SYNTHESIS_SIDECAR_DIAGNOSTICS_ENABLED,
  WORKSPACE_PUBLICATION_WIRE_ASSERT_ENABLED,
} from "./src/modules/debugMode";
import { LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION } from "./src/modules/literatureArtifactMigration/definition";
import {
  materializeCommittedSeed,
  readFixtureRegistry,
} from "./scripts/system-e2e/fixture";
import {
  PI_RUNTIME_CAPACITY_DEFAULT,
  PI_RUNTIME_CAPACITY_OPTIONS,
} from "./src/modules/piRuntimeLifecycle";
import {
  PI_RUNTIME_BUILD_IDENTITY_ENTRY,
  type PiRuntimeBuildIdentity,
} from "./src/config/piRuntimeBuild";

export const piProviderEnvGuardPlugin: Plugin = {
  name: "pi-provider-env-guard",
  setup(build) {
    // Only the measurement control can drop unused synchronous provider imports.
    if (build.initialOptions.define?.[PI_RUNTIME_ENABLED_DEFINE] === "false") {
      build.onResolve({ filter: /\/piProviderConfiguration$/ }, (args) => ({
        path: path.resolve(args.resolveDir, args.path + ".ts"),
        sideEffects: false,
      }));
    }
    build.onResolve({ filter: /^node:fs$/ }, (args) =>
      args.importer
        .replace(/\\/g, "/")
        .endsWith(
          "/node_modules/@earendil-works/pi-ai/dist/utils/provider-env.js",
        )
        ? { path: args.path, namespace: "pi-provider-env-guard" }
        : undefined,
    );
    build.onLoad({ filter: /.*/, namespace: "pi-provider-env-guard" }, () => ({
      contents:
        'throw new Error("provider-env node:fs branch is unavailable in Zotero");',
      loader: "js",
    }));
  },
};

/**
 * Build-only switches for the Pi runtime. Production builds keep Pi enabled;
 * the excluded control exists only so C20 can measure the same-source size
 * delta (issue #26 Q240) and must never be published.
 */
export const PI_RUNTIME_BUILD_ENV = "ZOTERO_PI_RUNTIME";
export const PI_RUNTIME_CAPACITY_ENV = "PI_RUNTIME_CAPACITY";
export const PI_RUNTIME_ENABLED_DEFINE = "__PI_RUNTIME_ENABLED__";
export const PI_RUNTIME_CAPACITY_DEFINE = "__PI_RUNTIME_CAPACITY__";
export const PLUGIN_BUILD_DIST_ENV = "ZOTERO_PLUGIN_DIST";
export const PLUGIN_BUILD_DIST_DEFAULT = ".scaffold/build";

export type PiRuntimeBuildControl = {
  /** `false` builds the measurement-only control without Pi entry/registration. */
  enabled: boolean;
  /** Active-turn capacity baked in for the accepted 4/6/8/12 exploration. */
  capacity: number;
};

export function resolvePiRuntimeBuildControl(
  env: NodeJS.ProcessEnv = process.env,
): PiRuntimeBuildControl {
  const requested = String(env[PI_RUNTIME_BUILD_ENV] ?? "")
    .trim()
    .toLowerCase();
  const parsedCapacity = Number(env[PI_RUNTIME_CAPACITY_ENV]);
  return {
    enabled: !["0", "false", "no", "off"].includes(requested),
    capacity: (PI_RUNTIME_CAPACITY_OPTIONS as readonly number[]).includes(
      parsedCapacity,
    )
      ? parsedCapacity
      : PI_RUNTIME_CAPACITY_DEFAULT,
  };
}

export const PI_RUNTIME_BUILD = resolvePiRuntimeBuildControl();

export const PLUGIN_BUILD_DIST =
  String(process.env[PLUGIN_BUILD_DIST_ENV] || "").trim() ||
  PLUGIN_BUILD_DIST_DEFAULT;

/** Resolves a bundle path inside the resolved build directory. */
function distFile(relativePath: string) {
  return path.join(PLUGIN_BUILD_DIST, relativePath);
}

/** Shapes the two compile-time Pi defines every plugin bundle shares. */
export function piRuntimeBuildDefines(
  control: PiRuntimeBuildControl = PI_RUNTIME_BUILD,
): Record<string, string> {
  return {
    [PI_RUNTIME_ENABLED_DEFINE]: String(control.enabled),
    [PI_RUNTIME_CAPACITY_DEFINE]: String(control.capacity),
  };
}

/**
 * A Pi-excluded control is measurement-only evidence. Refuse to pack it at the
 * canonical publish location so a control artifact can never be shipped.
 */
export function assertPiRuntimeBuildPublishable(
  dist: string = PLUGIN_BUILD_DIST,
) {
  if (PI_RUNTIME_BUILD.enabled) return;
  if (path.resolve(dist) !== path.resolve(PLUGIN_BUILD_DIST_DEFAULT)) return;
  throw new Error(
    "pi_runtime_control_build_is_measurement_only: set " +
      `${PLUGIN_BUILD_DIST_ENV} for the control build; never publish it`,
  );
}

export type TestDomain = "all" | "core" | "ui" | "workflow" | "e2e";
type TestMode = "lite" | "full";

/**
 * ZoteroPane opens `https://www.zotero.org/start` through `Zotero.launchURL()`
 * (the system default browser) whenever `extensions.zotero.firstRun2` is true at
 * startup, and only clears the flag afterwards. Test runs start from a fresh
 * profile, so that first run would open a browser tab every time.
 */
export const ZOTERO_TEST_FIRST_RUN_PREFS = {
  "app.update.auto": false,
  "app.update.enabled": false,
  "extensions.update.enabled": false,
  "extensions.zotero.firstRun2": false,
  "extensions.zotero.firstRunGuidance": false,
  "extensions.zotero.firstRunGuidanceShown.readAloud": false,
} as const;

export const SYSTEM_E2E_EVENT_URL_ENV = "ZOTERO_SYSTEM_E2E_EVENT_URL";
export const SYSTEM_E2E_EVENT_URL_PREF =
  "extensions.zotero-agents.test.systemE2EEventUrl";
export const SYSTEM_E2E_LITERATURE_MIGRATION_MARKER_PREF = `${pkg.config.prefsPrefix}.literatureMigrationOnboardingMarkerJson`;

/**
 * The System E2E runner also writes this preference into the runner page, but
 * that happens after the plugin has already started. Profile preferences are in
 * place before Zotero launches, so publish the same value here; the plugin
 * needs it at startup to decide whether the sidecar has to expose its
 * test-private checkpoints.
 */
export function resolveSystemE2ETestPrefs(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const eventUrl = String(env[SYSTEM_E2E_EVENT_URL_ENV] || "").trim();
  const workflowDir = String(env.ZOTERO_TEST_WORKFLOW_DIR || "").trim();
  return eventUrl
    ? {
        [SYSTEM_E2E_EVENT_URL_PREF]: eventUrl,
        ...(workflowDir && env.ZOTERO_WORKFLOW_E2E_MODE !== "live"
          ? {
              [`${pkg.config.prefsPrefix}.skillDir`]: path.resolve(
                path.dirname(workflowDir),
                "skills_builtin",
              ),
            }
          : {}),
        [SYSTEM_E2E_LITERATURE_MIGRATION_MARKER_PREF]: JSON.stringify({
          addonVersion: pkg.version,
          definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
          libraryId: 1,
        }),
      }
    : {};
}

export const ZOTERO_TEST_HEADLESS_ENV = "ZOTERO_TEST_HEADLESS";
export const MOZ_HEADLESS_ENV = "MOZ_HEADLESS";
export const ZOTERO_TEST_HEADLESS_WIDTH = "1280";
export const ZOTERO_TEST_HEADLESS_HEIGHT = "1024";

export type ZoteroTestDisplayMode = {
  /** Zotero runs through the native headless backend or a virtual display. */
  headless: boolean;
  /** The `zotero-plugin-scaffold` Xvfb path is needed to supply a virtual display. */
  needsXvfb: boolean;
};

export type ZoteroTestDisplayEnvironment = Pick<
  NodeJS.ProcessEnv,
  "DISPLAY" | "WAYLAND_DISPLAY" | typeof ZOTERO_TEST_HEADLESS_ENV
>;

/**
 * Headless is the default on every platform. Display-less Linux uses Xvfb;
 * other hosts use the native `MOZ_HEADLESS` backend. Set
 * `ZOTERO_TEST_HEADLESS=0` to use a visible Zotero window.
 */
export function resolveZoteroTestDisplayMode(
  platform: NodeJS.Platform = process.platform,
  env: ZoteroTestDisplayEnvironment = process.env,
): ZoteroTestDisplayMode {
  const requested = String(env[ZOTERO_TEST_HEADLESS_ENV] ?? "")
    .trim()
    .toLowerCase();
  const headless = !["0", "false", "no", "off"].includes(requested);
  return {
    headless,
    needsXvfb:
      headless &&
      platform === "linux" &&
      !String(env.DISPLAY || "").trim() &&
      !String(env.WAYLAND_DISPLAY || "").trim(),
  };
}

/**
 * Applies the headless launch environment to a process environment that will
 * spawn Zotero, so the exported variables survive the whole
 * npm -> tsx -> zotero-plugin-scaffold -> Zotero process chain.
 */
export function applyZoteroTestHeadlessEnvironment(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const mode = resolveZoteroTestDisplayMode(platform, env);
  if (!mode.headless || mode.needsXvfb) {
    delete env[MOZ_HEADLESS_ENV];
    return env;
  }
  env[MOZ_HEADLESS_ENV] = "1";
  env.MOZ_HEADLESS_WIDTH ??= ZOTERO_TEST_HEADLESS_WIDTH;
  env.MOZ_HEADLESS_HEIGHT ??= ZOTERO_TEST_HEADLESS_HEIGHT;
  return env;
}

function quoteForPosixShell(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Keep scaffold's unread stderr pipe from blocking the Zotero main thread. */
export function resolveZoteroStderrDrainLauncher(args: {
  binPath: string;
  root: string;
  platform: NodeJS.Platform;
}): string | undefined {
  if (args.platform === "win32") return undefined;
  const launcherPath = path.resolve(
    args.root,
    ".scaffold/zotero-stderr-drain.sh",
  );
  if (path.resolve(args.binPath) === launcherPath) return undefined;
  const logPath = path.resolve(args.root, ".scaffold/zotero-stderr.log");
  mkdirSync(path.dirname(launcherPath), { recursive: true });
  writeFileSync(logPath, "");
  writeFileSync(
    launcherPath,
    `#!/bin/sh\nexec ${quoteForPosixShell(args.binPath)} "$@" 2>>${quoteForPosixShell(logPath)}\n`,
    { mode: 0o755 },
  );
  chmodSync(launcherPath, 0o755);
  return launcherPath;
}

const ZOTERO_TEST_ENTRIES = {
  lite: {
    core: ["tests/zotero/core/lite"],
    ui: ["tests/zotero/ui/lite"],
    workflow: ["tests/zotero/workflow/lite"],
  },
  full: {
    core: ["tests/zotero/core/lite", "tests/zotero/core/full"],
    ui: ["tests/zotero/ui/lite", "tests/zotero/ui/full"],
    workflow: ["tests/zotero/workflow/lite", "tests/zotero/workflow/full"],
    e2e: ["tests/zotero/e2e/full"],
  },
} as const;

function normalizeTestMode(value: string | undefined): TestMode {
  return String(value || "")
    .trim()
    .toLowerCase() === "full"
    ? "full"
    : "lite";
}

function normalizeTestDomain(value: string | undefined): TestDomain {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (
    normalized === "core" ||
    normalized === "ui" ||
    normalized === "workflow" ||
    normalized === "e2e"
  ) {
    return normalized;
  }
  return "all";
}

export function resolveTestEntries(
  domain: TestDomain,
  mode: TestMode,
  requestedEntry?: string,
): string | string[] {
  const setup = "tests/zotero/setup";
  const entry = String(requestedEntry || "").trim();
  if (entry) return [setup, path.extname(entry) ? path.dirname(entry) : entry];
  const entries = ZOTERO_TEST_ENTRIES[mode];
  if (domain === "core") {
    return [setup, ...entries.core];
  }
  if (domain === "ui") {
    return [setup, ...entries.ui];
  }
  if (domain === "workflow") {
    return [setup, ...entries.workflow];
  }
  if (domain === "e2e") {
    return [setup, ...(mode === "full" ? ZOTERO_TEST_ENTRIES.full.e2e : [])];
  }
  return [setup, ...entries.core, ...entries.ui, ...entries.workflow];
}

export function shouldStageDirectSynthesisBundle(
  domain: TestDomain = TEST_DOMAIN,
  env: NodeJS.ProcessEnv = process.env,
) {
  return (
    domain === "e2e" &&
    env.ZOTERO_COMPAT_PREBUILT_ARTIFACTS?.trim() !== "1" &&
    env.ZOTERO_TEST_BUILD_PREPARED !== "1"
  );
}

const TEST_MODE = normalizeTestMode(process.env.ZOTERO_TEST_MODE);
const TEST_DOMAIN = normalizeTestDomain(process.env.ZOTERO_TEST_DOMAIN);
const TEST_ENTRIES = resolveTestEntries(
  TEST_DOMAIN,
  TEST_MODE,
  process.env.ZOTERO_TEST_ENTRY,
);
const RELEASE_REPO = "leike0813/zotero-agents";
const RELEASE_UPLOAD_REPO = process.env.GITHUB_REPOSITORY || RELEASE_REPO;

async function resolveGitBranch(): Promise<string> {
  return execGit("git rev-parse --abbrev-ref HEAD");
}

async function execGit(command: string): Promise<string> {
  try {
    // @ts-expect-error -- dynamic import for ESM/CJS compatibility
    const { createRequire } = await import("node:module");
    // @ts-expect-error -- createRequire result typed as any
    const { execSync } = createRequire(import.meta.url)("node:child_process");
    return execSync(command, {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 5000,
    }).trim();
  } catch {
    return "";
  }
}

export const PI_RUNTIME_BUILD_IDENTITY_PATH = path.join(
  "addon",
  PI_RUNTIME_BUILD_IDENTITY_ENTRY,
);

export async function writePiRuntimeBuildIdentity(
  dist: string,
): Promise<PiRuntimeBuildIdentity> {
  const commit = await execGit("git rev-parse HEAD");
  const clean = !(await execGit("git status --porcelain"));
  const identity: PiRuntimeBuildIdentity = {
    schema: "zotero-agents.pi-runtime-build.v1",
    enabled: PI_RUNTIME_BUILD.enabled,
    capacity: PI_RUNTIME_BUILD.capacity,
    measurementOnly: !PI_RUNTIME_BUILD.enabled,
    debug: DEBUG_MODE,
    buildTime: new Date().toISOString(),
    source: { commit, clean },
  };
  await fs.mkdir(
    path.dirname(path.join(dist, PI_RUNTIME_BUILD_IDENTITY_PATH)),
    {
      recursive: true,
    },
  );
  await fs.writeFile(
    path.join(dist, PI_RUNTIME_BUILD_IDENTITY_PATH),
    `${JSON.stringify(identity, null, 2)}\n`,
  );
  return identity;
}

const branch = await resolveGitBranch();
export const DEBUG_MODE_ENV = "ZOTERO_BUILD_DEBUG";

/**
 * Development branches build in debug mode; release builds on other branches
 * do not. `ZOTERO_BUILD_DEBUG` pins the formal setting when a measurement runs
 * from a development branch.
 */
export function resolveDebugMode(
  currentBranch: string = branch,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const requested = String(env[DEBUG_MODE_ENV] ?? "")
    .trim()
    .toLowerCase();
  if (["1", "true", "yes", "on"].includes(requested)) return true;
  if (["0", "false", "no", "off"].includes(requested)) return false;
  return currentBranch === "dev" || currentBranch.startsWith("dev-");
}

const DEBUG_MODE = resolveDebugMode();

export async function stageZoteroE2EFixture(
  options: {
    domain?: TestDomain;
    env?: NodeJS.ProcessEnv;
    testRoot?: string;
  } = {},
) {
  const domain = options.domain || TEST_DOMAIN;
  const env = options.env || process.env;
  const testRoot = path.resolve(options.testRoot || ".scaffold/test");
  if (domain !== "e2e") return;
  const { stageWorkflowCapture } =
    await import("./scripts/system-e2e/workflowCapture");
  const workflowMode = env.ZOTERO_WORKFLOW_E2E_MODE || "offline";
  if (workflowMode !== "offline") await stageWorkflowCapture({ testRoot, env });
  const resumeRoot = String(env.ZOTERO_SYSTEM_E2E_RESUME_ROOT || "").trim();
  if (resumeRoot) {
    await Promise.all(
      ["data", "profile"].map((name) =>
        fs.cp(path.join(resumeRoot, name), path.join(testRoot, name), {
          recursive: true,
          force: true,
        }),
      ),
    );
    await Promise.all(
      ["parent.lock", ".parentlock", "lock"].map((name) =>
        fs.rm(path.join(testRoot, "profile", name), { force: true }),
      ),
    );
    return { kind: "resume" as const };
  }
  const dataSource = String(env.ZOTERO_E2E_GOLD_DATA_DIR || "").trim();
  const profileSource = String(env.ZOTERO_E2E_GOLD_PROFILE_DIR || "").trim();
  const goldSelected =
    String(env.ZOTERO_E2E_FIXTURE || "")
      .trim()
      .toLowerCase() === "gold" || Boolean(dataSource || profileSource);
  const fixtureRoot = path.resolve("tests/fixtures/zotero-e2e");
  const materializeScenarioBaseline = async () => {
    const fixture = await materializeCommittedSeed({
      sourceDir: path.join(fixtureRoot, "committed-seed-v1"),
      targetDir: path.join(testRoot, "data", "system-e2e"),
      registry: await readFixtureRegistry(
        path.join(fixtureRoot, "registry.json"),
      ),
    });
    env.ZOTERO_E2E_FIXTURE_ID = fixture.identity.fixtureId;
    env.ZOTERO_E2E_FIXTURE_SCHEMA_VERSION = fixture.identity.schemaVersion;
    env.ZOTERO_E2E_FIXTURE_REVISION = String(fixture.identity.fixtureRevision);
    return fixture;
  };
  if (!goldSelected) {
    const fixture = await materializeScenarioBaseline();
    if (workflowMode === "offline")
      await stageWorkflowCapture({ testRoot, env });
    return { kind: "committed-seed" as const, fixture: fixture.identity };
  }
  if (!dataSource) {
    throw new Error("ZOTERO_E2E_GOLD_DATA_DIR is required for a gold run");
  }
  const dataTarget = path.join(testRoot, "data");
  await fs.cp(dataSource, dataTarget, {
    recursive: true,
    force: true,
  });
  await Promise.all(
    [
      path.join(dataTarget, "zotero-agents/data/synthesis/identity.json"),
      path.join(dataTarget, "zotero-agents/runtime/logs"),
      path.join(dataTarget, "zotero-agents/runtime/synthesis/service-runtime"),
    ].map((target) => fs.rm(target, { recursive: true, force: true })),
  );
  await materializeScenarioBaseline();
  if (workflowMode === "offline") await stageWorkflowCapture({ testRoot, env });
  if (profileSource) {
    await fs.cp(profileSource, path.join(testRoot, "profile"), {
      recursive: true,
      force: true,
    });
  }
  env.ZOTERO_E2E_GOLD_ID ||= "lisongtao-v1";
  return { kind: "private-gold" as const, fixtureId: env.ZOTERO_E2E_GOLD_ID };
}

export default defineConfig({
  source: ["src", "addon"],
  // 关闭开发模式下的热重载，避免大文件变更导致频繁 rebuild + reload
  watchIgnore: ["**/*"],
  dist: PLUGIN_BUILD_DIST,
  name: pkg.config.addonName,
  id: pkg.config.addonID,
  namespace: pkg.config.addonRef,
  updateURL: `https://github.com/${RELEASE_REPO}/releases/download/release/${
    pkg.version.includes("-") ? "update-beta.json" : "update.json"
  }`,
  xpiDownloadLink: `https://github.com/${RELEASE_REPO}/releases/download/v{{version}}/{{xpiName}}.xpi`,

  server: {
    devtools: process.env.ZOTERO_PI_CAPACITY_PROBE !== "1",
  },

  release: {
    bumpp: {
      execute: "npm run check:synthesis-sidecar-runtime-xpi",
    },
    github: {
      repository: RELEASE_UPLOAD_REPO,
    },
  },

  build: {
    hooks: {
      "build:init": async (ctx) => {
        const announcements = await loadReleaseAnnouncements();
        const mainBundle = ctx.build.esbuildOptions.find(
          (option: BuildOptions) =>
            option.entryPoints === "src/index.ts" ||
            (Array.isArray(option.entryPoints) &&
              option.entryPoints.includes("src/index.ts")),
        );
        if (!mainBundle) {
          throw new Error("release_announcements_main_bundle_missing");
        }
        mainBundle.define = {
          ...mainBundle.define,
          [RELEASE_ANNOUNCEMENTS_DEFINE]: JSON.stringify(announcements),
        };
      },
      "build:bundle": (ctx) => writePiRuntimeBuildIdentity(ctx.dist),
      "build:pack": (ctx) => {
        assertPiRuntimeBuildPublishable(ctx.dist);
        assertPluginHostBridgeAssets({
          xpiPath: path.join(ctx.dist, `${ctx.xpiName}.xpi`),
          hostBridgeReleasePath: path.join(
            "releases",
            "host-bridge",
            "cli-release.json",
          ),
        });
      },
    },
    assets: [
      "addon/**/*.*",
      "!addon/content/harness/prototype-*.html",
      "!addon/content/harness/prototype-*.bundle.js",
      "addon/bin/**/*",
      "addon/bin/**/zotero-bridge",
      "addon/bin/**/synthesis-sidecar/**/*",
      "addon/content/host-bridge-skills/**/*",
    ],
    define: {
      ...pkg.config,
      author: pkg.author,
      description: pkg.description,
      homepage: pkg.homepage,
      buildVersion: pkg.version,
      buildTime: "{{buildTime}}",
    },
    prefs: {
      prefix: pkg.config.prefsPrefix,
    },
    esbuildOptions: [
      {
        entryPoints: ["src/index.ts"],
        define: {
          __env__: `"${process.env.NODE_ENV}"`,
          __debug_mode__: String(DEBUG_MODE),
          ...piRuntimeBuildDefines(),
          __acp_runtime_performance_profiler_enabled__: String(
            ACP_RUNTIME_PERFORMANCE_PROFILER_ENABLED,
          ),
          __acp_runtime_semantic_trace_recorder_enabled__: String(
            ACP_RUNTIME_SEMANTIC_TRACE_RECORDER_ENABLED,
          ),
          __acp_runtime_replay_profiler_enabled__: String(
            ACP_RUNTIME_REPLAY_PROFILER_ENABLED,
          ),
          __skillrunner_connection_audit_enabled__: String(
            SKILLRUNNER_CONNECTION_AUDIT_ENABLED,
          ),
          __synthesis_sidecar_diagnostics_enabled__: String(
            SYNTHESIS_SIDECAR_DIAGNOSTICS_ENABLED,
          ),
          __workspace_publication_wire_assert_enabled__: String(
            WORKSPACE_PUBLICATION_WIRE_ASSERT_ENABLED,
          ),
        },
        bundle: true,
        minifySyntax: true,
        plugins: [
          runtimeDiagnosticsSideEffectsPlugin,
          piProviderEnvGuardPlugin,
        ],
        target: "firefox115",
        outfile: distFile(`addon/content/scripts/${pkg.config.addonRef}.js`),
      },
      {
        entryPoints: ["src/synthesisWorkbenchApp.ts"],
        jsx: "automatic",
        jsxImportSource: "preact",
        define: {
          __debug_mode__: String(DEBUG_MODE),
          ...piRuntimeBuildDefines(),
        },
        bundle: true,
        minifySyntax: true,
        plugins: [runtimeDiagnosticsSideEffectsPlugin],
        target: "firefox115",
        outfile: distFile("addon/content/synthesis/app.bundle.js"),
      },
      {
        entryPoints: ["src/synthesis/standaloneTopicApp.ts"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile("addon/content/synthesis/topic-export.bundle.js"),
      },
      {
        entryPoints: ["src/synthesis/standaloneTopicSlidesApp.ts"],
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile(
          "addon/content/synthesis/topic-slides-export.bundle.js",
        ),
      },
      {
        entryPoints: ["src/dashboard/dashboardApp.ts"],
        define: {
          __debug_mode__: String(DEBUG_MODE),
          ...piRuntimeBuildDefines(),
          __synthesis_sidecar_diagnostics_enabled__: String(
            SYNTHESIS_SIDECAR_DIAGNOSTICS_ENABLED,
          ),
        },
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        plugins: [dashboardSynthesisSidecarRegionElisionPlugin],
        target: "firefox115",
        outfile: distFile("addon/content/dashboard/app.js"),
      },
      {
        entryPoints: ["src/dashboard/workflowSettingsDialogApp.ts"],
        define: {
          __debug_mode__: String(DEBUG_MODE),
          ...piRuntimeBuildDefines(),
          __synthesis_sidecar_diagnostics_enabled__: String(
            SYNTHESIS_SIDECAR_DIAGNOSTICS_ENABLED,
          ),
        },
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile(
          "addon/content/dashboard/workflow-settings-dialog.js",
        ),
      },
      {
        entryPoints: ["src/dashboard/backendManagerApp.ts"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile("addon/content/dashboard/backend-manager.js"),
      },
      {
        // Independently hosted settings window. The page is served inside its
        // own iframe by the settings host owner and never imports prototype
        // code.
        entryPoints: ["src/dashboard/zoteroAgentSettingsApp.ts"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        minifySyntax: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile("addon/content/dashboard/zotero-agent-settings.js"),
      },
      {
        entryPoints: ["src/workspaceApp.ts"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        target: "firefox115",
        outfile: distFile("addon/content/workspace/app.bundle.js"),
      },
      {
        entryPoints: ["src/sidebar/acpChildApp.js"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile("addon/content/sidebar/acp-child.bundle.js"),
      },
      {
        entryPoints: ["src/sidebar/assistantWorkspaceApp.js"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        jsx: "automatic",
        jsxImportSource: "preact",
        target: "firefox115",
        outfile: distFile(
          "addon/content/sidebar/assistant-workspace.bundle.js",
        ),
      },
      {
        entryPoints: ["src/workers/runtimeFileRangeWorker.ts"],
        define: piRuntimeBuildDefines(),
        bundle: true,
        target: "firefox115",
        outfile: distFile("addon/content/workers/runtime-file-range-worker.js"),
      },
      {
        entryPoints: ["src/workers/noteImageWorker.ts"],
        bundle: true,
        target: "firefox115",
        outfile: distFile("addon/content/workers/note-image-worker.js"),
      },
    ],
  },

  test: {
    entries: TEST_ENTRIES,
    headless: resolveZoteroTestDisplayMode().needsXvfb,
    // Poll readiness immediately; the generated bootstrap retains the 40s budget.
    startupDelay: 100,
    // ZoteroPane opens https://www.zotero.org/start through Zotero.launchURL()
    // (i.e. the system default browser) whenever `extensions.zotero.firstRun2`
    // is true at startup, and only clears the flag afterwards. Every test run
    // starts from a fresh profile, so that first run would open a browser tab
    // each time. Pin the first-run flags here instead of relying on upstream
    // scaffold defaults.
    prefs: {
      ...ZOTERO_TEST_FIRST_RUN_PREFS,
      ...resolveSystemE2ETestPrefs(),
      ...(process.env.ZOTERO_WORKFLOW_E2E_MODE === "live"
        ? {
            [`${pkg.config.prefsPrefix}.contentFeedChannel`]:
              process.env.ZOTERO_TEST_CONTENT_CHANNEL || "dev",
            "extensions.zotero.sync.autoSync": false,
            "app.update.auto": false,
            "app.update.enabled": false,
          }
        : {}),
    },
    waitForPlugin: `() => Zotero.${pkg.config.addonInstance}.data.initialized`,
    hooks: {
      "test:init": () =>
        profileSpan(
          "test:init",
          async () => {
            // Config loading resolves .env before this hook runs.
            const binPath = String(
              process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH || "",
            ).trim();
            if (binPath) {
              process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH =
                resolveZoteroStderrDrainLauncher({
                  binPath,
                  root: process.cwd(),
                  platform: process.platform,
                }) || binPath;
            }
            await profileSpan("fixture stage", stageZoteroE2EFixture, {
              kind: "prepare",
            });
          },
          { kind: "hook" },
        ),
      "test:prebuild": (ctx) =>
        profileSpan(
          "test:prebuild",
          async () => {
            if (shouldStageDirectSynthesisBundle()) {
              await profileSpan(
                "synthesis bundle stage",
                async () =>
                  stageDirectSynthesisBundle(path.resolve(ctx.dist, "addon")),
                { kind: "prepare" },
              );
            }
          },
          { kind: "hook" },
        ),
      "test:bundleTests": (ctx) =>
        profileSpan(
          "test:bundleTests",
          async () => {
            await patchGeneratedZoteroTestRunner();
            await preserveZoteroStartupBudget();
            if (TEST_DOMAIN === "e2e") {
              // Content-process actors must live in the profile's sandbox-readable extension tree.
              const runtimeDist = path.resolve(
                ".scaffold/test/profile/extensions/system-e2e-plugin",
              );
              await profileSpan(
                "runtime addon copy",
                () =>
                  fs.cp(
                    path.join(ctx.dist, "addon"),
                    path.join(runtimeDist, "addon"),
                    { recursive: true },
                  ),
                { kind: "prepare" },
              );
              ctx.dist = runtimeDist;
            }
          },
          { kind: "hook" },
        ),
    },
  },

  // If you need to see a more detailed log, uncomment the following line:
  // logLevel: "trace",
});
