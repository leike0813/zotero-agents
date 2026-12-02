import { joinPath } from "../utils/path";
import type { PortableItemRef } from "../workflows/types";
import { sha256PrefixedHex } from "../utils/sha256";
import { appendRuntimeLog } from "./runtimeLogManager";
import {
  normalizeRuntimeOutputFilename,
  reserveRuntimeTemporaryDirectory,
  writeRuntimeBytes,
  removeRuntimePath,
  acquireRuntimeTemporaryOwnership,
} from "./runtimePersistence";
import {
  digestRuntimeFileSource,
  inspectRuntimeFileSource,
  RuntimeFileTransferError,
  verifyRuntimeFileSource,
  type RuntimeFileTransferSource,
} from "./runtimeFileTransfer";

const DEFAULT_FILE_TTL_MS = 30 * 60 * 1000;
const WORKFLOW_ARTIFACT_TTL_MS = 2 * 60 * 60 * 1000;

export type HostBridgeFileSourceKind =
  | "zotero-attachment"
  | "workflow-artifact"
  | "bridge-export"
  | "bridge-upload"
  | "authorized-acquisition";

export type HostBridgeFileOwner = {
  acquisitionOwner?: string;
  acquisitionSession?: string;
  capability?: string;
  workflowId?: string;
  runId?: string;
  requestId?: string;
  itemKey?: string;
  libraryId?: number;
};

export type HostBridgeFileDescriptor = {
  fileId: string;
  sourceKind: HostBridgeFileSourceKind;
  displayName: string;
  contentType: string;
  size?: number;
  sha256?: string;
  createdAt: string;
  expiresAt: string;
  owner?: HostBridgeFileOwner;
};

type HostBridgeFileHandle = HostBridgeFileDescriptor & {
  executionOwner?: string;
  localPath: string;
  ownedDirectory?: string;
};

type HostBridgeUploadedFileLease = {
  leaseId: string;
  fileIds: string[];
  releaseTemporaryOwnership: () => void;
};

export type HostBridgeFileDownloadManifest = {
  supported: true;
  endpoint: "GET /bridge/v2/files/{fileId}";
  urlTemplate: "{endpoint}/files/{fileId}";
  auth: "bearer";
  supportsRemoteClients: true;
  arbitraryPathAllowed: false;
  approvalRequired: false;
};

export type HostBridgeRegisteredFileArgs = {
  localPath: string;
  sourceKind: HostBridgeFileSourceKind;
  displayName?: string;
  contentType?: string;
  size?: number;
  sha256?: string;
  ttlMs?: number;
  owner?: HostBridgeFileOwner;
};

export type HostBridgeUploadedFileArgs = {
  bytes: Uint8Array;
  displayName?: string;
  contentType?: string;
  ttlMs?: number;
  owner?: HostBridgeFileOwner;
};

export type HostBridgeResolvedFileDownload = {
  descriptor: HostBridgeFileDescriptor;
  source: RuntimeFileTransferSource;
};

export class HostBridgeFileRegistryError extends Error {
  readonly code:
    | "invalid_file_id"
    | "file_not_found"
    | "file_handle_expired"
    | "file_handle_leased"
    | "file_download_forbidden"
    | "file_unavailable";

  readonly details?: Record<string, unknown>;

  constructor(
    code: HostBridgeFileRegistryError["code"],
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "HostBridgeFileRegistryError";
    this.code = code;
    this.details = details;
  }
}

const handles = new Map<string, HostBridgeFileHandle>();
const uploadedLeases = new Map<string, HostBridgeUploadedFileLease>();
const leaseByFileId = new Map<string, string>();
const acquisitionCleanup = new Map<
  string,
  {
    owner: string;
    session: string;
    path: string;
    requested: boolean;
    cleaning?: Promise<void>;
  }
>();
let sequence = 0;

function nowIso() {
  return new Date().toISOString();
}

function randomFragment() {
  const runtime = globalThis as {
    crypto?: { getRandomValues?: (bytes: Uint8Array) => Uint8Array };
  };
  const bytes = new Uint8Array(12);
  if (typeof runtime.crypto?.getRandomValues === "function") {
    runtime.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function createFileId() {
  sequence += 1;
  return `file-${Date.now().toString(36)}-${sequence.toString(36)}-${randomFragment()}`;
}

function sanitizeDisplayName(nameRaw: unknown) {
  const name = String(nameRaw || "")
    .split(/[\\/]/)
    .filter(Boolean)
    .pop()
    ?.split("")
    .filter((char) => char.charCodeAt(0) > 0x1f)
    .join("")
    .trim();
  return name || "download.bin";
}

function inferDisplayName(path: string) {
  return sanitizeDisplayName(path);
}

function inferContentType(contentType: unknown) {
  return String(contentType || "").trim() || "application/octet-stream";
}

function descriptorFromHandle(
  handle: HostBridgeFileHandle,
): HostBridgeFileDescriptor {
  const {
    localPath: _localPath,
    executionOwner: _executionOwner,
    ownedDirectory: _ownedDirectory,
    ...descriptor
  } = handle;
  if (handle.sourceKind === "authorized-acquisition") {
    const { owner: _owner, ...publicDescriptor } = descriptor;
    return publicDescriptor;
  }
  return { ...descriptor };
}

function isExpired(handle: HostBridgeFileHandle, now = Date.now()) {
  return new Date(handle.expiresAt).getTime() <= now;
}

async function cleanupUploadBytes(handle: HostBridgeFileHandle) {
  if (!handle.ownedDirectory) return;
  try {
    const removed = await removeRuntimePath(handle.ownedDirectory);
    if (!removed) throw new Error("Upload cleanup incomplete");
  } catch {
    appendRuntimeLog({
      level: "warn",
      scope: "system",
      component: "host-bridge",
      operation: "upload-cleanup",
      stage: "cleanup",
      message:
        "Upload cleanup did not complete; runtime temporary cleanup can retry",
    });
  }
}

async function discardHandle(handle: HostBridgeFileHandle) {
  handles.delete(handle.fileId);
  const cleanup = acquisitionCleanup.get(handle.fileId);
  if (cleanup) {
    cleanup.requested = true;
    await cleanAcquisitionFile(handle.fileId).catch(() => {});
  } else {
    await cleanupUploadBytes(handle);
  }
}

async function cleanupExpiredHandles() {
  const now = Date.now();
  for (const [fileId, handle] of handles.entries()) {
    if (isExpired(handle, now) && !leaseByFileId.has(fileId)) {
      await discardHandle(handle);
    }
  }
}

function validateFileId(fileIdRaw: unknown) {
  const fileId = String(fileIdRaw || "").trim();
  if (!/^file-[A-Za-z0-9-]+$/.test(fileId)) {
    throw new HostBridgeFileRegistryError(
      "invalid_file_id",
      "File id must be an opaque Host Bridge file handle",
      { fileId },
    );
  }
  return fileId;
}

export function getHostBridgeFileDownloadManifest(): HostBridgeFileDownloadManifest {
  return {
    supported: true,
    endpoint: "GET /bridge/v2/files/{fileId}",
    urlTemplate: "{endpoint}/files/{fileId}",
    auth: "bearer",
    supportsRemoteClients: true,
    arbitraryPathAllowed: false,
    approvalRequired: false,
  };
}

export async function registerHostBridgeFileHandle(
  args: HostBridgeRegisteredFileArgs,
): Promise<HostBridgeFileDescriptor> {
  if (
    args.sourceKind === "authorized-acquisition" &&
    (!args.owner?.acquisitionOwner ||
      !args.owner.acquisitionSession ||
      !Number.isSafeInteger(args.owner.libraryId) ||
      !args.owner.itemKey)
  ) {
    throw new HostBridgeFileRegistryError(
      "invalid_file_id",
      "Acquisition files require a task owner and session",
    );
  }
  await cleanupExpiredHandles();
  const localPath = String(args.localPath || "").trim();
  if (!localPath) {
    throw new Error("localPath is required to register a Host Bridge file");
  }
  const createdAt = nowIso();
  const ttlMs =
    typeof args.ttlMs === "number" && Number.isFinite(args.ttlMs)
      ? Math.max(1, Math.floor(args.ttlMs))
      : args.sourceKind === "workflow-artifact"
        ? WORKFLOW_ARTIFACT_TTL_MS
        : DEFAULT_FILE_TTL_MS;
  const inspected = await inspectRuntimeFileSource(localPath);
  const size =
    typeof args.size === "number" && Number.isFinite(args.size)
      ? Math.max(0, Math.floor(args.size))
      : inspected.size;
  let sha256 = args.sha256 ? String(args.sha256) : undefined;
  if (!sha256) {
    const digest = await digestRuntimeFileSource(inspected);
    if (digest.bytesRead !== inspected.size) {
      throw new HostBridgeFileRegistryError(
        "file_unavailable",
        "Registered file changed while its descriptor was created",
        {
          bytesExpected: inspected.size,
          bytesActual: digest.bytesRead,
        },
      );
    }
    sha256 = digest.sha256;
  }
  const handle: HostBridgeFileHandle = {
    fileId: createFileId(),
    sourceKind: args.sourceKind,
    displayName: sanitizeDisplayName(
      args.displayName || inferDisplayName(localPath),
    ),
    contentType: inferContentType(args.contentType),
    ...(typeof size === "number" ? { size } : {}),
    ...(sha256 ? { sha256 } : {}),
    createdAt,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    ...(args.owner ? { owner: { ...args.owner } } : {}),
    localPath,
  };
  handles.set(handle.fileId, handle);
  if (args.sourceKind === "authorized-acquisition") {
    acquisitionCleanup.set(handle.fileId, {
      owner: args.owner!.acquisitionOwner!,
      session: args.owner!.acquisitionSession!,
      path: localPath,
      requested: false,
    });
  }
  return descriptorFromHandle(handle);
}

export async function registerHostBridgeFileHandlesInOrder(
  files: readonly HostBridgeRegisteredFileArgs[],
): Promise<HostBridgeFileDescriptor[]> {
  const descriptors: HostBridgeFileDescriptor[] = [];
  for (const file of files) {
    descriptors.push(await registerHostBridgeFileHandle(file));
  }
  return descriptors;
}

export async function registerHostBridgeUploadedFile(
  args: HostBridgeUploadedFileArgs,
): Promise<HostBridgeFileDescriptor> {
  await cleanupExpiredHandles();
  const bytes = args.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength <= 0) {
    throw new HostBridgeFileRegistryError(
      "file_unavailable",
      "Uploaded file body is empty",
    );
  }
  const fileId = createFileId();
  const displayName = sanitizeDisplayName(args.displayName || "upload.bin");
  const reservation = await reserveRuntimeTemporaryDirectory({
    category: "host-bridge-uploads",
  });
  const ownedDirectory = reservation.path;
  const uploadPath = joinPath(
    ownedDirectory,
    normalizeRuntimeOutputFilename(ownedDirectory, displayName),
  );
  try {
    await writeRuntimeBytes(uploadPath, bytes, { overwrite: false });
    const createdAt = nowIso();
    const ttlMs =
      typeof args.ttlMs === "number" && Number.isFinite(args.ttlMs)
        ? Math.max(1, Math.floor(args.ttlMs))
        : DEFAULT_FILE_TTL_MS;
    const sha256 = await sha256PrefixedHex(bytes);
    const handle: HostBridgeFileHandle = {
      fileId,
      sourceKind: "bridge-upload",
      displayName,
      contentType: inferContentType(args.contentType),
      size: bytes.byteLength,
      ...(sha256 ? { sha256 } : {}),
      createdAt,
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      ...(args.owner ? { owner: { ...args.owner } } : {}),
      localPath: uploadPath,
      ownedDirectory,
    };
    handles.set(fileId, handle);
    return descriptorFromHandle(handle);
  } catch (error) {
    await reservation.cleanup().catch(() => false);
    throw error;
  } finally {
    reservation.release();
  }
}

export function registerHostBridgeWorkflowArtifactFile(
  args: Omit<HostBridgeRegisteredFileArgs, "sourceKind"> & {
    workflowId?: string;
    runId?: string;
    requestId?: string;
  },
) {
  return registerHostBridgeFileHandle({
    ...args,
    sourceKind: "workflow-artifact",
    owner: {
      ...(args.owner || {}),
      ...(args.workflowId ? { workflowId: args.workflowId } : {}),
      ...(args.runId ? { runId: args.runId } : {}),
      ...(args.requestId ? { requestId: args.requestId } : {}),
    },
  });
}

export function registerHostBridgeExportFile(
  args: Omit<HostBridgeRegisteredFileArgs, "sourceKind">,
) {
  return registerHostBridgeFileHandle({
    ...args,
    sourceKind: "bridge-export",
  });
}

export function getHostBridgeFileDescriptor(
  fileIdRaw: unknown,
): HostBridgeFileDescriptor {
  const fileId = validateFileId(fileIdRaw);
  const handle = handles.get(fileId);
  if (!handle) {
    throw new HostBridgeFileRegistryError(
      "file_not_found",
      "File handle was not found",
      { fileId },
    );
  }
  if (isExpired(handle) && !leaseByFileId.has(fileId)) {
    void discardHandle(handle).catch(() => {});
    throw new HostBridgeFileRegistryError(
      "file_handle_expired",
      "File handle has expired",
      { fileId },
    );
  }
  return descriptorFromHandle(handle);
}

export async function resolveHostBridgeFileDownload(
  fileIdRaw: unknown,
  getExecutionOwner?: () => Promise<string>,
  requireBoundOwner = false,
): Promise<HostBridgeResolvedFileDownload> {
  const handle = handles.get(validateFileId(fileIdRaw));
  const authorize = async () => {
    const owner = handle?.executionOwner;
    if (!requireBoundOwner && (!owner || !getExecutionOwner)) return;
    if (
      !owner ||
      (await getExecutionOwner?.().catch(() => undefined)) !== owner
    )
      throw new HostBridgeFileRegistryError(
        "file_download_forbidden",
        "File belongs to a different execution owner",
      );
  };
  await authorize();
  const file = await resolveRegisteredFile(fileIdRaw);
  await authorize();
  return file;
}

export function bindHostBridgeExportOwner(fileId: string, owner: string) {
  const handle = handles.get(validateFileId(fileId));
  if (
    !handle ||
    handle.sourceKind !== "bridge-export" ||
    (handle.executionOwner && handle.executionOwner !== owner)
  )
    throw new HostBridgeFileRegistryError(
      "file_download_forbidden",
      "Export unavailable for this execution owner",
    );
  handle.executionOwner = owner;
}

async function resolveRegisteredFile(
  fileIdRaw: unknown,
  acquisitionOwner?: string,
): Promise<HostBridgeResolvedFileDownload> {
  const fileId = validateFileId(fileIdRaw);
  const handle = handles.get(fileId);
  if (!handle) {
    throw new HostBridgeFileRegistryError(
      "file_not_found",
      "File handle was not found",
      { fileId },
    );
  }
  if (
    handle.sourceKind === "authorized-acquisition" &&
    (!acquisitionOwner || handle.owner?.acquisitionOwner !== acquisitionOwner)
  ) {
    throw new HostBridgeFileRegistryError(
      "file_download_forbidden",
      "Acquired files are available only for owned local attachment import",
    );
  }
  if (isExpired(handle) && !leaseByFileId.has(fileId)) {
    await discardHandle(handle);
    throw new HostBridgeFileRegistryError(
      "file_handle_expired",
      "File handle has expired",
      { fileId },
    );
  }
  try {
    const inspected = await inspectRuntimeFileSource(
      handle.localPath,
      handle.sha256,
    );
    const source: RuntimeFileTransferSource = {
      path: handle.localPath,
      size: typeof handle.size === "number" ? handle.size : inspected.size,
      ...(handle.sha256 ? { sha256: handle.sha256 } : {}),
    };
    await verifyRuntimeFileSource(source);
    return {
      descriptor: descriptorFromHandle(handle),
      source,
    };
  } catch (error) {
    if (error instanceof HostBridgeFileRegistryError) {
      throw error;
    }
    if (error instanceof RuntimeFileTransferError) {
      throw new HostBridgeFileRegistryError(
        "file_unavailable",
        "Registered file is no longer available",
        { fileId, ...error.details },
      );
    }
    throw new HostBridgeFileRegistryError(
      "file_unavailable",
      "Registered file is no longer available",
      {
        fileId,
        message: error instanceof Error ? error.message : String(error || ""),
      },
    );
  }
}

export async function resolveHostBridgeUploadedFile(
  fileIdRaw: unknown,
): Promise<HostBridgeResolvedFileDownload> {
  const resolved = await resolveHostBridgeFileDownload(fileIdRaw);
  if (resolved.descriptor.sourceKind !== "bridge-upload") {
    throw new HostBridgeFileRegistryError(
      "invalid_file_id",
      "File handle is not an uploaded Host Bridge file",
      { fileId: resolved.descriptor.fileId },
    );
  }
  return resolved;
}

export function markHostBridgeUploadedFileConsumed(fileIdRaw: unknown) {
  const fileId = validateFileId(fileIdRaw);
  const handle = handles.get(fileId);
  if (handle?.sourceKind === "bridge-upload" && !leaseByFileId.has(fileId)) {
    return discardHandle(handle);
  }
}

export async function acquireHostBridgeUploadedFileLease(
  fileIdsRaw: readonly string[],
  acquisitionOwner?: string,
  acquisitionParent?: PortableItemRef,
) {
  const fileIds = [...new Set(fileIdsRaw.map(validateFileId))];
  if (fileIds.length === 0) {
    throw new HostBridgeFileRegistryError(
      "invalid_file_id",
      "At least one uploaded file handle is required for a lease",
    );
  }
  for (const fileId of fileIds) {
    const existingLease = leaseByFileId.get(fileId);
    if (existingLease) {
      throw new HostBridgeFileRegistryError(
        "file_handle_leased",
        "Uploaded file handle is already leased by another workflow submission",
        { fileId },
      );
    }
    const handle = handles.get(fileId);
    if (!handle) {
      throw new HostBridgeFileRegistryError(
        "file_not_found",
        "File handle was not found",
        { fileId },
      );
    }
    if (
      handle.sourceKind !== "bridge-upload" &&
      !(
        handle.sourceKind === "authorized-acquisition" &&
        acquisitionOwner &&
        acquisitionParent &&
        handle.owner?.libraryId === acquisitionParent.libraryId &&
        handle.owner?.itemKey === acquisitionParent.key &&
        handle.owner?.acquisitionOwner === acquisitionOwner &&
        !acquisitionCleanup.get(fileId)?.requested
      )
    ) {
      throw new HostBridgeFileRegistryError(
        "invalid_file_id",
        "File handle is not an uploaded Host Bridge file",
        { fileId },
      );
    }
    if (isExpired(handle)) {
      await discardHandle(handle);
      throw new HostBridgeFileRegistryError(
        "file_handle_expired",
        "File handle has expired",
        { fileId },
      );
    }
  }
  const leaseId = `workflow-resource-lease-${Date.now().toString(36)}-${(++sequence).toString(36)}`;
  const releaseTemporaryOwnership = acquireRuntimeTemporaryOwnership();
  for (const fileId of fileIds) leaseByFileId.set(fileId, leaseId);
  try {
    const resolved = [];
    for (const fileId of fileIds) {
      resolved.push(await resolveRegisteredFile(fileId, acquisitionOwner));
    }
    const lease = { leaseId, fileIds, releaseTemporaryOwnership };
    uploadedLeases.set(leaseId, lease);
    return { leaseId, fileIds, resolved };
  } catch (error) {
    releaseTemporaryOwnership();
    for (const fileId of fileIds) {
      if (leaseByFileId.get(fileId) === leaseId) {
        leaseByFileId.delete(fileId);
        void cleanAcquisitionFile(fileId).catch(() => {});
      }
    }
    throw error;
  }
}

export async function releaseHostBridgeUploadedFileLease(
  leaseId: string,
  consume = true,
) {
  const lease = uploadedLeases.get(String(leaseId || ""));
  if (!lease) return;
  uploadedLeases.delete(lease.leaseId);
  try {
    for (const fileId of lease.fileIds) {
      leaseByFileId.delete(fileId);
      const handle = handles.get(fileId);
      if (handle && consume) await discardHandle(handle);
      else await cleanAcquisitionFile(fileId).catch(() => {});
    }
  } finally {
    lease.releaseTemporaryOwnership();
  }
}

async function cleanAcquisitionFile(fileId: string) {
  const cleanup = acquisitionCleanup.get(fileId);
  if (!cleanup?.requested || leaseByFileId.has(fileId)) return;
  cleanup.cleaning ??= (async () => {
    await removeRuntimePath(cleanup.path);
    handles.delete(fileId);
    acquisitionCleanup.delete(fileId);
  })().finally(() => {
    cleanup.cleaning = undefined;
  });
  return cleanup.cleaning;
}

export async function releaseHostBridgeAcquisitionFiles(
  owner: string,
  session: string,
) {
  const pending: Promise<void>[] = [];
  for (const [fileId, cleanup] of acquisitionCleanup) {
    if (cleanup.owner !== owner || cleanup.session !== session) continue;
    cleanup.requested = true;
    pending.push(cleanAcquisitionFile(fileId));
  }
  const results = await Promise.allSettled(pending);
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}

export function hasHostBridgeUploadedFileLease(fileIdRaw: unknown) {
  const fileId = validateFileId(fileIdRaw);
  return leaseByFileId.has(fileId);
}

export function resetHostBridgeFileRegistryForTests() {
  for (const lease of uploadedLeases.values())
    lease.releaseTemporaryOwnership();
  handles.clear();
  uploadedLeases.clear();
  leaseByFileId.clear();
  acquisitionCleanup.clear();
  sequence = 0;
}

export const hostBridgeFileRegistryInternalsForTests = {
  sanitizeDisplayName,
  validateFileId,
};
