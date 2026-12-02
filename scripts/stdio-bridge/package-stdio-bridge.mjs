import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  STDIO_BRIDGE_BINARY,
  STDIO_BRIDGE_RECORD,
  STDIO_BRIDGE_OUTPUT,
  STDIO_BRIDGE_LOCAL_OUTPUT,
  stdioBridgeFailure,
  readVerifiedStdioBridgeBuild,
  resolveStdioBridgeTarget,
} from "./stdio-bridge-build.mjs";
import { checkStdioBridgeFreshness } from "./check-stdio-bridge-freshness.mjs";

export async function packageStdioBridge({ root = process.cwd() } = {}) {
  const { record, bytes } = await readVerifiedStdioBridgeBuild(
    root,
    path.join(root, STDIO_BRIDGE_LOCAL_OUTPUT),
  );
  const directory = path.join(root, STDIO_BRIDGE_OUTPUT);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, STDIO_BRIDGE_BINARY), bytes);
  await writeFile(
    path.join(directory, `${STDIO_BRIDGE_BINARY}.sha256`),
    `${record.binary.sha256}  ${STDIO_BRIDGE_BINARY}\n`,
  );
  await writeFile(
    path.join(directory, STDIO_BRIDGE_RECORD),
    `${JSON.stringify(record, null, 2)}\n`,
  );
  const result = await checkStdioBridgeFreshness({ root });
  if (!result.ok)
    throw stdioBridgeFailure(result.code, result.message, result.details);
  return result;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  resolveStdioBridgeTarget();
  console.log(JSON.stringify(await packageStdioBridge(), null, 2));
}
