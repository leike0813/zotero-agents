import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  STDIO_BRIDGE_BINARY,
  STDIO_BRIDGE_OUTPUT,
  stdioBridgeFailure,
  readVerifiedStdioBridgeBuild,
} from "./stdio-bridge-build.mjs";

export async function checkStdioBridgeFreshness({ root = process.cwd() } = {}) {
  try {
    const directory = path.resolve(root, STDIO_BRIDGE_OUTPUT);
    const { record } = await readVerifiedStdioBridgeBuild(root, directory);
    const sidecarPath = path.join(directory, `${STDIO_BRIDGE_BINARY}.sha256`);
    let sidecar;
    try {
      sidecar = await readFile(sidecarPath, "utf8");
    } catch (error) {
      throw stdioBridgeFailure(
        "native_sidecar_unreadable",
        "Stdio bridge checksum is unavailable.",
        { sidecarPath, cause: error.message },
      );
    }
    const match = sidecar.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match || match[2] !== STDIO_BRIDGE_BINARY) {
      throw stdioBridgeFailure(
        "native_sidecar_invalid",
        "Invalid stdio bridge checksum sidecar.",
        { sidecarPath },
      );
    }
    if (match[1].toLowerCase() !== record.binary.sha256) {
      throw stdioBridgeFailure(
        "native_checksum_mismatch",
        "Stdio bridge checksum does not match its build record.",
      );
    }
    return { ok: true, ...record };
  } catch (error) {
    return {
      ok: false,
      code: error.details ? error.code : "stdio_bridge_freshness_check_failed",
      message: error.message,
      details: error.details || {},
    };
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = await checkStdioBridgeFreshness();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) process.exitCode = 1;
}
