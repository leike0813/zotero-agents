import { spawnSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  STDIO_BRIDGE_TARGET,
  STDIO_BRIDGE_LOCAL_OUTPUT,
  STDIO_BRIDGE_RECORD,
  STDIO_BRIDGE_BINARY,
  stdioBridgeFailure,
  stdioBridgeSha256,
  computeStdioBridgeBuildFingerprint,
  resolveStdioBridgeTarget,
} from "./stdio-bridge-build.mjs";
import { packageStdioBridge } from "./package-stdio-bridge.mjs";

export async function buildStdioBridge({
  root = process.cwd(),
  platform = process.platform,
  runCommand = (command, args, options) => spawnSync(command, args, options),
} = {}) {
  if (platform !== "win32") {
    throw stdioBridgeFailure(
      "windows_build_required",
      "Stdio bridge prebuilds must be built on Windows.",
    );
  }
  const directory = path.join(root, STDIO_BRIDGE_LOCAL_OUTPUT);
  const recordPath = path.join(directory, STDIO_BRIDGE_RECORD);
  await rm(recordPath, { force: true });
  const before = await computeStdioBridgeBuildFingerprint(root);
  const head = await runCommand("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  });
  if (head.error) throw head.error;
  const sourceHead = String(head.stdout || "").trim();
  if (head.status !== 0 || !/^[a-f0-9]{40}$/.test(sourceHead)) {
    throw stdioBridgeFailure(
      "source_head_unavailable",
      "Cannot identify the stdio bridge source HEAD.",
    );
  }
  const result = await runCommand(
    "cargo",
    [
      "build",
      "--release",
      "--locked",
      "--manifest-path",
      "rust/stdio-bridge/Cargo.toml",
      "--target",
      STDIO_BRIDGE_TARGET,
      "--target-dir",
      path.join(root, "rust/stdio-bridge/target"),
    ],
    { cwd: root, stdio: "inherit" },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw stdioBridgeFailure(
      "cargo_build_failed",
      `cargo build exited ${result.status}`,
    );
  }
  const bytes = await readFile(path.join(directory, STDIO_BRIDGE_BINARY));
  const after = await computeStdioBridgeBuildFingerprint(root);
  if (before.fingerprint !== after.fingerprint) {
    throw stdioBridgeFailure(
      "build_inputs_changed",
      "Stdio bridge inputs changed during compilation; rebuild.",
      {
        before: before.fingerprint,
        after: after.fingerprint,
      },
    );
  }
  const record = {
    schema: "stdio-bridge-build.v1",
    target: STDIO_BRIDGE_TARGET,
    platform: "win32-x64",
    buildFingerprint: before.fingerprint,
    sourceHead,
    binary: {
      name: STDIO_BRIDGE_BINARY,
      sha256: stdioBridgeSha256(bytes),
      bytes: bytes.length,
    },
  };
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  return packageStdioBridge({ root });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  resolveStdioBridgeTarget();
  console.log(JSON.stringify(await buildStdioBridge(), null, 2));
}
