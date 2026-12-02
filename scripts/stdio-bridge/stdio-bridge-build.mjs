import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export const STDIO_BRIDGE_TARGET = "x86_64-pc-windows-msvc";
export const STDIO_BRIDGE_PLATFORM = "win32-x64";
export const STDIO_BRIDGE_BINARY = "zotero-stdio-bridge.exe";
export const STDIO_BRIDGE_RECORD = "zotero-stdio-bridge.build.json";
export const STDIO_BRIDGE_OUTPUT = `addon/bin/${STDIO_BRIDGE_PLATFORM}`;
export const STDIO_BRIDGE_LOCAL_OUTPUT = `rust/stdio-bridge/target/${STDIO_BRIDGE_TARGET}/release`;

export function stdioBridgeFailure(code, message, details = {}) {
  return Object.assign(new Error(message), { code, details });
}

export function resolveStdioBridgeTarget(argv = process.argv.slice(2)) {
  const target = (
    process.env.ZOTERO_STDIO_BRIDGE_TARGET ||
    argv.find((arg) => arg.startsWith("--target="))?.slice(9) ||
    STDIO_BRIDGE_TARGET
  ).trim();
  if (target !== STDIO_BRIDGE_TARGET) {
    throw stdioBridgeFailure(
      "target_unsupported",
      `Unsupported stdio bridge target: ${target}`,
    );
  }
  return target;
}

export function stdioBridgeSha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function computeStdioBridgeBuildFingerprint(root) {
  const files = [
    "rust/stdio-bridge/Cargo.toml",
    "rust/stdio-bridge/Cargo.lock",
    "scripts/stdio-bridge/stdio-bridge-build.mjs",
    "scripts/stdio-bridge/build-stdio-bridge.mjs",
    "scripts/stdio-bridge/package-stdio-bridge.mjs",
    "scripts/stdio-bridge/check-stdio-bridge-freshness.mjs",
  ];
  async function collect(relative) {
    for (const entry of await readdir(path.join(root, relative), {
      withFileTypes: true,
    })) {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) await collect(child);
      else if (entry.isFile()) files.push(child);
      else
        throw stdioBridgeFailure(
          "build_input_unsupported",
          `Unsupported build input: ${child}`,
        );
    }
  }
  await collect("rust/stdio-bridge/src");
  for (const prefix of ["", "rust/", "rust/stdio-bridge/"]) {
    for (const name of [
      ".cargo/config",
      ".cargo/config.toml",
      "rust-toolchain",
      "rust-toolchain.toml",
    ]) {
      const relative = `${prefix}${name}`;
      try {
        await readFile(path.join(root, relative));
        files.push(relative);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  const buildScript = "rust/stdio-bridge/build.rs";
  try {
    await readFile(path.join(root, buildScript));
    files.push(buildScript);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const orderedFiles = [...new Set(files)].sort();
  const hash = createHash("sha256").update(`${STDIO_BRIDGE_TARGET}\n`);
  for (const file of orderedFiles) {
    const bytes = await readFile(path.join(root, file));
    const content = bytes.toString("utf8").replace(/\r\n/g, "\n");
    hash.update(`${file}\0${stdioBridgeSha256(content)}\n`);
  }
  return { fingerprint: hash.digest("hex"), files: orderedFiles };
}

export async function readVerifiedStdioBridgeBuild(root, directory) {
  const recordPath = path.join(directory, STDIO_BRIDGE_RECORD);
  let record;
  try {
    record = JSON.parse(await readFile(recordPath, "utf8"));
  } catch (error) {
    throw stdioBridgeFailure(
      error.code === "ENOENT"
        ? "build_record_missing"
        : "build_record_unreadable",
      "Stdio bridge build evidence is unavailable; run npm run prebuild:stdio-bridge on Windows.",
      { recordPath, cause: error.message },
    );
  }
  const hex = (value, length) =>
    typeof value === "string" &&
    new RegExp(`^[a-f0-9]{${length}}$`).test(value);
  if (
    record?.schema !== "stdio-bridge-build.v1" ||
    record.target !== STDIO_BRIDGE_TARGET ||
    record.platform !== STDIO_BRIDGE_PLATFORM ||
    !hex(record.buildFingerprint, 64) ||
    !hex(record.sourceHead, 40) ||
    record.binary?.name !== STDIO_BRIDGE_BINARY ||
    !hex(record.binary.sha256, 64) ||
    !Number.isSafeInteger(record.binary.bytes) ||
    record.binary.bytes <= 0
  ) {
    throw stdioBridgeFailure(
      "build_record_invalid",
      "Invalid stdio bridge build record.",
      { recordPath },
    );
  }
  const current = await computeStdioBridgeBuildFingerprint(root);
  if (record.buildFingerprint !== current.fingerprint) {
    throw stdioBridgeFailure(
      "build_fingerprint_mismatch",
      "Stdio bridge build inputs have changed; rebuild on Windows.",
      {
        recordedFingerprint: record.buildFingerprint,
        currentFingerprint: current.fingerprint,
      },
    );
  }
  let bytes;
  try {
    bytes = await readFile(path.join(directory, STDIO_BRIDGE_BINARY));
  } catch (error) {
    throw stdioBridgeFailure(
      "native_binary_unreadable",
      "Stdio bridge executable is unavailable.",
      { cause: error.message },
    );
  }
  if (
    bytes.length !== record.binary.bytes ||
    stdioBridgeSha256(bytes) !== record.binary.sha256
  ) {
    throw stdioBridgeFailure(
      "binary_identity_mismatch",
      "Stdio bridge executable does not match its build record.",
    );
  }
  return { record, bytes };
}
