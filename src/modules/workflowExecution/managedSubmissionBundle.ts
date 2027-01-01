import { getParentPath, isAbsolutePathLike } from "../../platform/path";
import { getBaseName, joinPath } from "../../utils/path";
import { sha256PrefixedHex } from "../../utils/sha256";
import {
  normalizeWorkflowArchiveEntryName,
  WORKFLOW_ARCHIVE_LIMITS as limits,
} from "../../workflows/archive";
import { ZipBundleReader } from "../../workflows/zipBundleReader";
import {
  digestRuntimeFileSource,
  inspectRuntimeFileSource,
  reserveRuntimeTransferSpace,
} from "../runtimeFileTransfer";
import {
  copyRuntimeFile,
  createRuntimeTemporarySiblingDirectory,
  ensureRuntimeDirectoryStrict,
  getRuntimePersistencePaths,
  listRuntimeChildrenStrict,
  readRuntimeTextFileStrict,
  removeRuntimePathStrict,
  runtimePathExists,
  statRuntimePathStrict,
  writeRuntimeTextFileStrict,
} from "../runtimePersistence";

export async function digestWorkflowJson(value: unknown) {
  const json = JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : item,
  );
  const hash = await sha256PrefixedHex(new TextEncoder().encode(json));
  if (!hash)
    throw Object.assign(new Error("Workflow content identity unavailable"), {
      code: "unavailable",
    });
  return hash;
}

function submissionRoot() {
  return joinPath(
    getRuntimePersistencePaths().runtimeRoot,
    "workflow-agent-submissions",
  );
}

function invalid(message: string) {
  return Object.assign(new Error(message), { code: "invalid_bundle" });
}

const reservationName = /^\.zs-([a-z0-9]+)-[a-z0-9]+$/;
const processStartedAt = Date.now();
export const FAILED_SUBMISSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export async function cleanupUnclaimedWorkflowBundles(
  now: number,
  claimedPaths: ReadonlySet<string>,
) {
  const root = submissionRoot();
  if (!(await runtimePathExists(root))) return;
  // A caller can still be staging a bundle created in this plugin lifetime.
  const cutoff = Math.min(
    processStartedAt - 1,
    now - FAILED_SUBMISSION_RETENTION_MS,
  );
  for (const owner of await listRuntimeChildrenStrict(root)) {
    const match = reservationName.exec(getBaseName(owner));
    if (!match || parseInt(match[1], 36) > cutoff) continue;
    const path = joinPath(owner, "bundle");
    if (!claimedPaths.has(path)) await disposeWorkflowSubmissionBundle(path);
  }
}

async function checkAncestors(path: string) {
  if (path.split(/[\\/]/).some((part) => part === ".." || part === "."))
    throw invalid("Expected a normalized submission path");
  for (let current = path; current; ) {
    if ((await statRuntimePathStrict(current)).isSymlink)
      throw invalid("Submission paths cannot follow symbolic links");
    const parent = getParentPath(current);
    if (parent === current) break;
    current = parent;
  }
}

export async function disposeWorkflowSubmissionBundle(path: string) {
  const owner = getParentPath(path);
  if (
    getBaseName(path) !== "bundle" ||
    !reservationName.test(getBaseName(owner)) ||
    getParentPath(owner) !== submissionRoot() ||
    path !== joinPath(owner, "bundle")
  )
    throw invalid("Expected a managed workflow bundle");
  if (await runtimePathExists(owner)) {
    await checkAncestors(owner);
    await removeRuntimePathStrict(owner);
  }
}

async function inspectSubmissionTree(
  source: string,
  resultJsonPath: string,
  target?: string,
) {
  const files = new Map<
    string,
    Awaited<ReturnType<typeof digestRuntimeFileSource>>
  >();
  const seen = new Set<string>();
  const entries: Array<{ name: string; child: string; size: number }> = [];
  let total = 0;
  async function visit(relative: string) {
    if (target) await ensureRuntimeDirectoryStrict(joinPath(target, relative));
    for (const child of await listRuntimeChildrenStrict(
      joinPath(source, relative),
    )) {
      const name = [relative, getBaseName(child)].filter(Boolean).join("/");
      if (
        normalizeWorkflowArchiveEntryName(name) !== name ||
        child !== joinPath(source, name)
      )
        throw invalid("Invalid submission entry path");
      const key = name.toLowerCase();
      if (seen.has(key) || seen.size >= limits.entries)
        throw invalid("Conflicting or excessive submission entries");
      seen.add(key);
      const stat = await statRuntimePathStrict(child);
      if (stat.isSymlink)
        throw invalid("Submission entries cannot be symbolic links");
      if (stat.isDir) {
        await visit(name);
        continue;
      }
      if (
        stat.size > limits.entryBytes ||
        stat.size + total > limits.totalBytes
      )
        throw invalid("Submission exceeds the archive byte budget");
      total += stat.size;
      entries.push({ name, child, size: stat.size });
    }
  }
  await visit("");
  const reservation = target
    ? await reserveRuntimeTransferSpace(target, total + 65536 * (seen.size + 1))
    : undefined;
  try {
    for (const { name, child, size } of entries) {
      const copy = target ? joinPath(target, name) : child;
      if (target)
        await copyRuntimeFile({ sourcePath: child, targetPath: copy });
      const digest = await digestRuntimeFileSource(
        await inspectRuntimeFileSource(copy),
      );
      if (digest.bytesRead !== size)
        throw invalid("Submission changed during transfer");
      await reservation?.consumed(size);
      files.set(name, digest);
    }
  } finally {
    reservation?.release();
  }
  const path = target ?? source;
  const namespace = resultJsonPath.split("/")[1];
  const manifestPath = "bundle/" + namespace + "/manifest.json";
  for (const required of [manifestPath, resultJsonPath])
    if (!files.has(required))
      throw invalid("Submission is missing " + required);
  const manifest = JSON.parse(
    await readRuntimeTextFileStrict(joinPath(path, manifestPath)),
  );
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
    throw invalid("Expected a workflow bundle manifest");
  if (manifest.files !== undefined) {
    if (!Array.isArray(manifest.files))
      throw invalid("Expected a manifest file list");
    const declared = new Set<string>();
    for (const entry of manifest.files) {
      const actual = files.get(entry?.path);
      if (
        !actual ||
        declared.has(entry.path) ||
        actual.bytesRead !== entry.size ||
        actual.sha256 !== "sha256:" + entry.sha256
      )
        throw invalid("Manifest file integrity mismatch");
      declared.add(entry.path);
    }
  }
  const result = JSON.parse(
    await readRuntimeTextFileStrict(joinPath(path, resultJsonPath)),
  );
  files.delete(manifestPath);
  files.delete(resultJsonPath);
  const artifacts = [...files.keys()]
    .sort()
    .map((name) => [name, files.get(name)!.sha256]);
  return digestWorkflowJson([resultJsonPath, result, artifacts]);
}

export async function verifyWorkflowSubmissionBundle(
  path: string,
  resultJsonPath: string,
  expected: string,
) {
  await checkAncestors(path);
  if ((await inspectSubmissionTree(path, resultJsonPath)) !== expected)
    throw invalid("Accepted workflow result changed in storage");
}

export type WorkflowArtifactWorkspace = {
  root: string;
  artifacts: string[];
  manifestCopies?: ReadonlyMap<string, string>;
};

async function copyWorkspaceArtifacts(
  workspace: WorkflowArtifactWorkspace,
  path: string,
  resultJsonPath: string,
  total: number,
) {
  const artifacts = new Set(workspace.artifacts);
  if (
    !isAbsolutePathLike(workspace.root) ||
    artifacts.size + 2 > limits.entries
  )
    throw invalid("Invalid artifact workspace");
  const names = new Set([resultJsonPath.toLowerCase()]);
  for (const relative of artifacts) {
    const key = relative.toLowerCase();
    if (
      normalizeWorkflowArchiveEntryName(relative) !== relative ||
      relative.includes(":") ||
      /^bundle(\/|$)/.test(key) ||
      relative.split("/").some((part) => /[. ]$/.test(part)) ||
      names.has(key)
    )
      throw invalid("Invalid artifact path");
    names.add(key);
    const source = joinPath(workspace.root, relative);
    await checkAncestors(source);
    const file = await statRuntimePathStrict(source);
    const copy = workspace.manifestCopies?.get(relative);
    const size =
      copy === undefined
        ? file.size
        : new TextEncoder().encode(copy).byteLength;
    total += size;
    if (
      file.isDir ||
      file.size > limits.entryBytes ||
      size > limits.entryBytes ||
      total > limits.totalBytes
    )
      throw invalid("Artifact exceeds submission limits");
    const space = await reserveRuntimeTransferSpace(path, size + 65536);
    try {
      const targetPath = joinPath(path, relative);
      if (copy === undefined)
        await copyRuntimeFile({ sourcePath: source, targetPath });
      else await writeRuntimeTextFileStrict(targetPath, copy);
      await space.consumed(size);
    } finally {
      space.release();
    }
  }
}

export async function stageWorkflowSubmissionBundle(
  sourcePath:
    | string
    | { inlineJson: string; workspace?: WorkflowArtifactWorkspace }
    | { jsonFile: string },
  resultJsonPath: string,
) {
  if (
    (typeof sourcePath === "string" && !isAbsolutePathLike(sourcePath)) ||
    normalizeWorkflowArchiveEntryName(resultJsonPath) !== resultJsonPath
  )
    throw invalid("Invalid submission location");
  if (
    typeof sourcePath !== "string" &&
    "inlineJson" in sourcePath &&
    new TextEncoder().encode(sourcePath.inlineJson).byteLength > 768 * 1024
  )
    throw Object.assign(new Error("Inline result exceeds 768 KiB"), {
      code: "request_body_too_large",
    });
  await ensureRuntimeDirectoryStrict(submissionRoot());
  await checkAncestors(submissionRoot());
  const owner = await createRuntimeTemporarySiblingDirectory(
    joinPath(submissionRoot(), "payload"),
  );
  const path = joinPath(owner, "bundle");
  const dispose = () => disposeWorkflowSubmissionBundle(path);
  try {
    if (typeof sourcePath !== "string") {
      const namespace = resultJsonPath.split("/")[1];
      const resultPath = joinPath(path, resultJsonPath);
      if ("jsonFile" in sourcePath) {
        const stat = await statRuntimePathStrict(sourcePath.jsonFile);
        if (stat.size > limits.entryBytes)
          throw invalid("Result exceeds the entry budget");
        const reservation = await reserveRuntimeTransferSpace(
          owner,
          stat.size + 6 * 65536,
        );
        try {
          await copyRuntimeFile({
            sourcePath: sourcePath.jsonFile,
            targetPath: resultPath,
          });
          await reservation.consumed(stat.size);
        } finally {
          reservation.release();
        }
      } else {
        await writeRuntimeTextFileStrict(resultPath, sourcePath.inlineJson);
        if (sourcePath.workspace)
          await copyWorkspaceArtifacts(
            sourcePath.workspace,
            path,
            resultJsonPath,
            new TextEncoder().encode(sourcePath.inlineJson).byteLength,
          );
      }
      await writeRuntimeTextFileStrict(
        joinPath(path, "bundle", namespace, "manifest.json"),
        JSON.stringify({ namespace }),
      );
      return {
        path,
        identity: await inspectSubmissionTree(path, resultJsonPath),
        dispose,
      };
    }
    await checkAncestors(sourcePath);
    const stat = await statRuntimePathStrict(sourcePath);
    const zip = stat.isDir ? undefined : new ZipBundleReader(sourcePath);
    if (zip && stat.size > limits.containerBytes)
      throw invalid("Submission container exceeds the archive byte budget");
    try {
      const source = zip ? await zip.getExtractedDir() : sourcePath;
      for (let current = owner; current; ) {
        if (joinPath(current).toLowerCase() === joinPath(source).toLowerCase())
          throw invalid("Submission source contains the managed destination");
        const parent = getParentPath(current);
        if (parent === current) break;
        current = parent;
      }
      return {
        path,
        identity: await inspectSubmissionTree(source, resultJsonPath, path),
        dispose,
      };
    } finally {
      await zip?.dispose();
    }
  } catch (error) {
    await dispose();
    if (
      ["unavailable", "insufficient_space", "transfer_busy"].includes(
        (error as { code?: string })?.code || "",
      )
    )
      throw error;
    throw invalid(error instanceof Error ? error.message : String(error));
  }
}
