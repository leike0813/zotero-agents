#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import semver from "semver";
import {
  HOST_BRIDGE_VERSIONS_PATH,
  hostBridgeChannelForVersion,
  readHostBridgeVersions,
  resolveHostBridgeChannel,
  resolveHostBridgeCliVersion,
} from "./host-bridge-release-channels.mjs";

export const RELEASE_MANIFEST_PATH = "releases/host-bridge/cli-release.json";
export const ADDON_RELEASE_MANIFEST_PATH =
  "addon/bin/zotero-bridge-release.json";
export const CARGO_TOML_PATH = "rust/zotero-bridge/Cargo.toml";
export const CARGO_LOCK_PATH = "rust/zotero-bridge/Cargo.lock";
export const BUILD_RECIPE_PATH = "rust/zotero-bridge/cli-build-recipe.json";

export function readHostBridgeCliBuildRecipe(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const recipe = JSON.parse(
    readFileSync(repoPath(root, BUILD_RECIPE_PATH), "utf8"),
  );
  if (
    recipe.schema !== "host-bridge.cli-build-recipe.v1" ||
    !recipe.toolchain ||
    !Array.isArray(recipe.targets) ||
    recipe.targets.length !== 7
  ) {
    throw new Error(
      "Host Bridge CLI build recipe must declare exactly seven targets",
    );
  }
  for (const field of ["node", "rust", "zig", "cargoZigbuild"]) {
    if (!String(recipe.toolchain[field] || "").trim()) {
      throw new Error(
        `Host Bridge CLI build recipe is missing toolchain.${field}`,
      );
    }
  }
  const platforms = new Set();
  for (const target of recipe.targets) {
    if (
      !String(target.runner || "").trim() ||
      !String(target.platform || "").trim() ||
      !String(target.target || "").trim() ||
      !String(target.binary || "").trim() ||
      typeof target.runtimeIdentity !== "boolean" ||
      platforms.has(target.platform)
    ) {
      throw new Error(
        "Host Bridge CLI build recipe contains an invalid or duplicate target",
      );
    }
    platforms.add(target.platform);
  }
  return recipe;
}

const MODULE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const EXPECTED_PREBUILDS = readHostBridgeCliBuildRecipe({
  root: MODULE_ROOT,
}).targets.map(({ platform, binary }) => ({ platform, binary }));

const BUILD_INPUT_EXACT_PATHS = new Set([
  BUILD_RECIPE_PATH,
  "scripts/host-bridge/build-zotero-bridge-cli.mjs",
  "scripts/host-bridge/package-zotero-bridge-cli.mjs",
  CARGO_TOML_PATH,
  CARGO_LOCK_PATH,
  "contracts/host-bridge/capabilities.v2.json",
  "contracts/host-bridge/cli-commands.v2.json",
  "contracts/host-bridge/request-policy.json",
  "contracts/host-bridge/schemas/host-bridge-capabilities.v2.schema.json",
  "contracts/host-bridge/schemas/host-bridge-cli-command-contracts.v2.schema.json",
  "contracts/host-bridge/schemas/host-bridge.agent-surface.v6.schema.json",
  "packages/synthesis-contracts/contract-set/synthesis-production-client-v1/operations.json",
]);

const BUILD_INPUT_PREFIXES = ["rust/zotero-bridge/src/"];

function normalizeRelativePath(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "");
}

function repoPath(root, relativePath) {
  return path.join(root, ...normalizeRelativePath(relativePath).split("/"));
}

async function readText(root, relativePath) {
  return fs.readFile(repoPath(root, relativePath), "utf8");
}

async function writeText(root, relativePath, value) {
  await fs.mkdir(path.dirname(repoPath(root, relativePath)), {
    recursive: true,
  });
  await fs.writeFile(repoPath(root, relativePath), value, "utf8");
}

async function listFiles(root, relativeDir) {
  const dir = repoPath(root, relativeDir);
  if (!existsSync(dir)) {
    return [];
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const child = `${normalizeRelativePath(relativeDir)}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, child)));
    } else if (entry.isFile()) {
      files.push(child);
    }
  }
  return files;
}

export function isHostBridgeCliBuildInputPath(relativePath) {
  const normalized = normalizeRelativePath(relativePath);
  return (
    BUILD_INPUT_EXACT_PATHS.has(normalized) ||
    BUILD_INPUT_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  );
}

export function normalizeCargoTomlForFingerprint(source) {
  let inPackage = false;
  return String(source || "")
    .split(/\r?\n/)
    .map((line) => {
      const section = line.match(/^\s*\[([^\]]+)\]\s*$/)?.[1] || "";
      if (section) {
        inPackage = section === "package";
      }
      if (inPackage && /^\s*version\s*=/.test(line)) {
        return 'version = "<fingerprint-ignored>"';
      }
      return line;
    })
    .join("\n");
}

export function normalizeCargoLockForFingerprint(source) {
  const lines = String(source || "").split(/\r?\n/);
  let blockStart = -1;
  let blockName = "";
  const output = [...lines];
  for (let index = 0; index <= lines.length; index += 1) {
    const line = lines[index] || "";
    const startsBlock = index === lines.length || line.trim() === "[[package]]";
    if (startsBlock && blockStart >= 0) {
      if (blockName === "zotero-bridge") {
        for (let blockIndex = blockStart; blockIndex < index; blockIndex += 1) {
          if (/^\s*version\s*=/.test(output[blockIndex] || "")) {
            output[blockIndex] = 'version = "<fingerprint-ignored>"';
          }
        }
      }
      blockName = "";
    }
    if (line.trim() === "[[package]]") {
      blockStart = index;
      blockName = "";
      continue;
    }
    if (blockStart >= 0 && !blockName) {
      const name = line.match(/^\s*name\s*=\s*"([^"]+)"/)?.[1] || "";
      if (name) {
        blockName = name;
      }
    }
  }
  return output.join("\n");
}

async function collectBuildInputFiles(root) {
  const files = new Set([...BUILD_INPUT_EXACT_PATHS]);
  for (const prefix of BUILD_INPUT_PREFIXES) {
    const dir = prefix.replace(/\/+$/, "");
    for (const file of await listFiles(root, dir)) {
      files.add(file);
    }
  }
  return Array.from(files)
    .filter((file) => existsSync(repoPath(root, file)))
    .sort((left, right) => left.localeCompare(right));
}

async function readFingerprintContent(root, relativePath) {
  const text = await readText(root, relativePath);
  if (relativePath === CARGO_TOML_PATH) {
    return normalizeCargoTomlForFingerprint(text);
  }
  if (relativePath === CARGO_LOCK_PATH) {
    return normalizeCargoLockForFingerprint(text);
  }
  return text;
}

export async function computeHostBridgeCliBuildFingerprint(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const files = await collectBuildInputFiles(root);
  const hash = createHash("sha256");
  for (const file of files) {
    const content = await readFingerprintContent(root, file);
    hash.update(`${file}\0`);
    hash.update(content);
    hash.update("\0");
  }
  return {
    fingerprint: hash.digest("hex"),
    files,
  };
}

export function readCargoPackageVersion(source) {
  let inPackage = false;
  for (const line of String(source || "").split(/\r?\n/)) {
    const section = line.match(/^\s*\[([^\]]+)\]\s*$/)?.[1] || "";
    if (section) {
      inPackage = section === "package";
    }
    if (!inPackage) {
      continue;
    }
    const version = line.match(/^\s*version\s*=\s*"([^"]+)"/)?.[1] || "";
    if (version) {
      return version;
    }
  }
  throw new Error("Cargo.toml package version is missing");
}

export function bumpPatchVersion(version) {
  const channel = hostBridgeChannelForVersion(version);
  return channel === "dev"
    ? semver.inc(version, "prerelease", "dev")
    : semver.inc(version, "patch");
}

export function bumpMinorVersion(version) {
  const channel = hostBridgeChannelForVersion(version);
  return `${semver.inc(version, "minor")}${channel === "dev" ? "-dev.0" : ""}`;
}

export function replaceCargoPackageVersion(source, version) {
  let inPackage = false;
  return String(source || "")
    .split(/\r?\n/)
    .map((line) => {
      const section = line.match(/^\s*\[([^\]]+)\]\s*$/)?.[1] || "";
      if (section) {
        inPackage = section === "package";
      }
      if (inPackage && /^\s*version\s*=/.test(line)) {
        return `version = "${version}"`;
      }
      return line;
    })
    .join("\n");
}

export function replaceCargoLockPackageVersion(source, packageName, version) {
  const lines = String(source || "").split(/\r?\n/);
  let blockStart = -1;
  let blockName = "";
  const output = [...lines];
  for (let index = 0; index <= lines.length; index += 1) {
    const line = lines[index] || "";
    const startsBlock = index === lines.length || line.trim() === "[[package]]";
    if (startsBlock && blockStart >= 0) {
      if (blockName === packageName) {
        for (let blockIndex = blockStart; blockIndex < index; blockIndex += 1) {
          if (/^\s*version\s*=/.test(output[blockIndex] || "")) {
            output[blockIndex] = `version = "${version}"`;
          }
        }
      }
      blockName = "";
    }
    if (line.trim() === "[[package]]") {
      blockStart = index;
      blockName = "";
      continue;
    }
    if (blockStart >= 0 && !blockName) {
      const name = line.match(/^\s*name\s*=\s*"([^"]+)"/)?.[1] || "";
      if (name) {
        blockName = name;
      }
    }
  }
  return output.join("\n");
}

async function readReleaseManifest(root) {
  const manifestPath = repoPath(root, RELEASE_MANIFEST_PATH);
  if (!existsSync(manifestPath)) {
    return {
      schema: "zotero-bridge-cli-release.v1",
      version: "",
      buildFingerprint: "",
      binariesBuildFingerprint: "",
      fingerprintInputs: [],
      binaries: [],
    };
  }
  return JSON.parse(await fs.readFile(manifestPath, "utf8"));
}

export async function readHostBridgeCliReleaseManifest(options = {}) {
  return readReleaseManifest(path.resolve(options.root || process.cwd()));
}

async function writeReleaseManifest(root, manifest) {
  await writeText(
    root,
    RELEASE_MANIFEST_PATH,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

export async function getHostBridgeCliReleaseStatus(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const { fingerprint, files } = await computeHostBridgeCliBuildFingerprint({
    root,
  });
  const manifest = await readReleaseManifest(root);
  const currentVersion = readCargoPackageVersion(
    await readText(root, CARGO_TOML_PATH),
  );
  return {
    changed: manifest.buildFingerprint !== fingerprint,
    currentVersion,
    manifestVersion: String(manifest.version || ""),
    fingerprint,
    manifestFingerprint: String(manifest.buildFingerprint || ""),
    files,
  };
}

export async function bumpHostBridgeCliPatchVersion(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const status = await getHostBridgeCliReleaseStatus({ root });
  const manifest = await readReleaseManifest(root);
  const channel = resolveHostBridgeChannel(options.channel);
  const versions = readHostBridgeVersions(root);
  const counter = resolveHostBridgeCliVersion(versions, channel);
  const switching = status.currentVersion !== counter;
  const prepared =
    options.preparationKey &&
    manifest.preparationKey === options.preparationKey &&
    !status.changed &&
    !switching;
  if (prepared || (!status.changed && !switching && !options.force)) {
    return {
      changed: false,
      previousVersion: status.currentVersion,
      version: status.currentVersion,
      fingerprint: status.fingerprint,
    };
  }

  const previousVersion = status.currentVersion;
  const version =
    options.version ||
    (options.noBump
      ? counter
      : channel === "dev" && switching && options.intent !== "minor"
        ? counter
        : options.intent === "minor"
          ? bumpMinorVersion(counter)
          : bumpPatchVersion(counter));
  if (hostBridgeChannelForVersion(version) !== channel) {
    throw new Error("CLI version must belong to the selected release channel");
  }
  if (version !== previousVersion) {
    const cargoToml = await readText(root, CARGO_TOML_PATH);
    const cargoLock = await readText(root, CARGO_LOCK_PATH);
    await writeText(
      root,
      CARGO_TOML_PATH,
      replaceCargoPackageVersion(cargoToml, version),
    );
    await writeText(
      root,
      CARGO_LOCK_PATH,
      replaceCargoLockPackageVersion(cargoLock, "zotero-bridge", version),
    );
  }
  await writeReleaseManifest(root, {
    ...manifest,
    schema: "zotero-bridge-cli-release.v1",
    version,
    binariesVersion:
      manifest.binariesVersion || manifest.version || previousVersion,
    preparationKey: options.preparationKey || "",
    buildFingerprint: status.fingerprint,
    binariesBuildFingerprint: String(
      manifest.binariesBuildFingerprint || manifest.buildFingerprint || "",
    ),
    fingerprintInputs: status.files,
    binaries: Array.isArray(manifest.binaries) ? manifest.binaries : [],
    dispatchReason: options.dispatchReason || manifest.dispatchReason || "",
  });
  versions[channel === "dev" ? "dev_version" : "version"] = version;
  await writeText(
    root,
    HOST_BRIDGE_VERSIONS_PATH,
    `${JSON.stringify(versions, null, 2)}\n`,
  );
  return {
    changed: true,
    previousVersion,
    version,
    fingerprint: status.fingerprint,
  };
}

async function readSha256File(binaryRoot, platform, binary) {
  const raw = await fs.readFile(
    path.join(binaryRoot, platform, `${binary}.sha256`),
    "utf8",
  );
  const checksum = raw.trim().split(/\s+/)[0] || "";
  if (!/^[a-f0-9]{64}$/i.test(checksum)) {
    throw new Error(`Invalid sha256 file for ${platform}/${binary}`);
  }
  return checksum.toLowerCase();
}

export async function recordHostBridgeCliBinaryChecksums(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const binaryRoot = path.resolve(
    options.binaryRoot || repoPath(root, "addon/bin"),
  );
  const status = await getHostBridgeCliReleaseStatus({ root });
  const manifest = await readReleaseManifest(root);
  const currentVersion = readCargoPackageVersion(
    await readText(root, CARGO_TOML_PATH),
  );
  const binaries = [];
  const aggregate = createHash("sha256");
  for (const entry of EXPECTED_PREBUILDS) {
    const binaryPath = path.join(binaryRoot, entry.platform, entry.binary);
    const stat = await fs.stat(binaryPath);
    const sha256 = await readSha256File(
      binaryRoot,
      entry.platform,
      entry.binary,
    );
    const actualSha256 = createHash("sha256")
      .update(await fs.readFile(binaryPath))
      .digest("hex");
    if (actualSha256 !== sha256) {
      throw new Error(
        `Binary checksum does not match sidecar for ${entry.platform}/${entry.binary}`,
      );
    }
    aggregate.update(
      `${entry.platform}/${entry.binary}:${sha256}:${stat.size}\n`,
    );
    binaries.push({
      platform: entry.platform,
      binary: entry.binary,
      sha256,
      bytes: stat.size,
    });
  }
  const next = {
    schema: "zotero-bridge-cli-release.v1",
    version: currentVersion,
    binariesVersion: currentVersion,
    preparationKey: manifest.preparationKey || "",
    buildFingerprint: status.fingerprint,
    binariesBuildFingerprint: status.fingerprint,
    fingerprintInputs: status.files,
    binaryAggregateSha256: aggregate.digest("hex"),
    binaries,
    dispatchReason: options.dispatchReason || manifest.dispatchReason || "",
  };
  if (options.write) {
    await writeReleaseManifest(root, next);
    await writeText(
      root,
      ADDON_RELEASE_MANIFEST_PATH,
      `${JSON.stringify(next, null, 2)}\n`,
    );
  }
  return next;
}

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function main(argv) {
  const [command = "status", ...args] = argv;
  const write = args.includes("--write");
  const force = args.includes("--force");
  const json = args.includes("--json") || true;
  const option = (name) => {
    const inline = args.find((entry) => entry.startsWith(`${name}=`));
    const index = args.indexOf(name);
    return (
      inline?.slice(name.length + 1) ||
      (index >= 0 ? args[index + 1] : undefined)
    );
  };
  const channel = resolveHostBridgeChannel(option("--channel"));
  const dispatchReasonArg = args.find((entry) =>
    entry.startsWith("--dispatch-reason="),
  );
  const dispatchReason = dispatchReasonArg
    ? dispatchReasonArg.slice("--dispatch-reason=".length)
    : "";
  if (command === "fingerprint") {
    printJson(await computeHostBridgeCliBuildFingerprint());
    return;
  }
  if (command === "recipe") {
    printJson(readHostBridgeCliBuildRecipe());
    return;
  }
  if (command === "status") {
    printJson(await getHostBridgeCliReleaseStatus());
    return;
  }
  if (command === "bump-patch") {
    if (!write) {
      throw new Error("bump-patch requires --write");
    }
    const noBump = args.includes("--no-bump");
    printJson(
      await bumpHostBridgeCliPatchVersion({
        force,
        dispatchReason,
        noBump,
        channel,
      }),
    );
    return;
  }
  if (command === "bump-minor") {
    if (!write) {
      throw new Error("bump-minor requires --write");
    }
    printJson(
      await bumpHostBridgeCliPatchVersion({
        force,
        channel,
        dispatchReason,
        intent: "minor",
      }),
    );
    return;
  }
  if (command === "record-binaries") {
    printJson(
      await recordHostBridgeCliBinaryChecksums({ write, dispatchReason }),
    );
    return;
  }
  if (json) {
    printJson({ ok: false, error: `Unknown command: ${command}` });
  }
  process.exitCode = 2;
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (
  invokedFile &&
  pathToFileURL(invokedFile).href === pathToFileURL(currentFile).href
) {
  main(process.argv.slice(2)).catch((error) => {
    printJson({
      ok: false,
      error: error instanceof Error ? error.message : String(error || ""),
    });
    process.exitCode = 1;
  });
}
