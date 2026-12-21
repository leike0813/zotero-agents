import { createStoreZipBytes, crc32 } from "../modules/zipStore";
import {
  assertRuntimePathBudget,
  appendRuntimeBytes,
  readRuntimeByteRanges,
  copyRuntimeFile,
  createRuntimeTemporarySiblingDirectory,
  ensureRuntimeDirectory,
  moveRuntimePath,
  readRuntimeBytes,
  removeRuntimePath,
  reserveRuntimeTemporaryDirectory,
  runtimeTemporaryFilename,
  setRuntimeFilePermissions,
  statRuntimePathStrict,
  toRuntimeNativeFsPath,
  writeRuntimeBytes,
  type RuntimeTemporaryDirectory,
} from "../modules/runtimePersistence";
import { getParentPath } from "../platform/path";
import { joinPath, normalizeNativeLocalPath } from "../utils/path";
import { resolveRuntimeZotero } from "../utils/runtimeBridge";
import { sha256Hex } from "../utils/sha256";
import {
  digestRuntimeFileSource,
  inspectRuntimeFileSource,
  reserveRuntimeTransferSpace,
} from "../modules/runtimeFileTransfer";
import {
  assertWorkflowCallNotCanceled,
  createWorkflowHostError,
  reportWorkflowCallProgress,
} from "./workflowHostErrorContract";
import type { WorkflowCallControl } from "./types";

export type WorkflowArchiveEntryDto = {
  name: string;
  content:
    | { kind: "file"; sourcePath: string }
    | { kind: "text"; text: string }
    | { kind: "bytes"; bytes: Uint8Array | ArrayBuffer };
};

export type WorkflowArchiveFileIntegrityDto = {
  sizeBytes: number;
  sha256: string;
};

export type WorkflowArchiveMeasureResultDto = {
  files: Record<string, WorkflowArchiveFileIntegrityDto>;
  totalEntries: number;
  totalBytes: number;
};

export type WorkflowExtractedArchive = Readonly<{
  rootPath: string;
  entries: string[];
  resolvePath(entryName: string): string;
  readText(entryName: string): Promise<string>;
  readBytes(entryName: string): Promise<Uint8Array>;
  measureEntries(
    entryNames: string[],
  ): Promise<WorkflowArchiveMeasureResultDto>;
}>;

export type WorkflowArchiveApi = {
  measureEntries: (
    input: { entries: WorkflowArchiveEntryDto[] },
    control?: WorkflowCallControl,
  ) => Promise<WorkflowArchiveMeasureResultDto>;
  writeZipAtomic: (
    input: { targetPath: string; entries: WorkflowArchiveEntryDto[] },
    control?: WorkflowCallControl,
  ) => Promise<WorkflowArchiveMeasureResultDto & { targetPath: string }>;
  withExtractedZip: <T>(
    input: { sourcePath: string; limits?: WorkflowArchiveExtractionLimits },
    control: WorkflowCallControl,
    callback: (archive: WorkflowExtractedArchive) => Promise<T> | T,
  ) => Promise<T>;
};

export type WorkflowArchiveExtractionLimits = Readonly<{
  entryBytes?: number;
  totalBytes?: number;
  depth?: number;
}>;

type ValidatedArchiveEntry = {
  name: string;
  content: WorkflowArchiveEntryDto["content"];
};

type RuntimeZipWriter = {
  open: (file: unknown, flags: number) => void;
  addEntryFile: (
    name: string,
    compression: number,
    file: unknown,
    queue: boolean,
  ) => void;
  close: () => void;
  processQueue: (
    observer: {
      onStartRequest(request: unknown): void;
      onStopRequest(
        request: unknown,
        statusOrContext: unknown,
        status?: number,
      ): void;
    },
    context: null,
  ) => void;
};

type RuntimeZipReader = {
  open: (file: unknown) => void;
  getEntry: (name: string) => { realSize?: unknown } | null;
  findEntries: (pattern: string | null) => {
    hasMore: () => boolean;
    getNext: () => unknown;
  };
  extract: (name: string, file: unknown) => void;
  close: () => void;
};

type RuntimeZipWriterInterface = {
  COMPRESSION_DEFAULT: number;
};

type RuntimeXpcFactory<T> = {
  createInstance: (interfaceId: unknown) => T;
};

type RuntimeZoteroFileApi = {
  pathToFile: (path: string) => unknown;
};

const archiveExpandedBytes = 16 * 1024 ** 3;
export const WORKFLOW_ARCHIVE_LIMITS = Object.freeze({
  entries: 20_000,
  entryBytes: 2 * 1024 * 1024 * 1024,
  totalBytes: archiveExpandedBytes,
  containerBytes: archiveExpandedBytes + 256 * 1024 ** 2,
  entryNameLength: 1024,
  depth: 64,
});

type ResolvedExtractionLimits = {
  entries: number;
  entryNameLength: number;
  entryBytes: number;
  totalBytes: number;
  depth: number;
};

// Callers may only tighten the fixed archive defaults; a supplied bound is
// clamped to the default so extraction can never be widened through this seam.
function resolveExtractionLimits(
  limits?: WorkflowArchiveExtractionLimits,
): ResolvedExtractionLimits {
  const bound = (value: number | undefined, cap: number, field: string) => {
    if (value === undefined) return cap;
    if (!Number.isSafeInteger(value) || value <= 0)
      throw invalidRequest(
        "invalid_value",
        "Archive extraction limit is invalid",
        field,
      );
    return Math.min(value, cap);
  };
  return {
    entries: WORKFLOW_ARCHIVE_LIMITS.entries,
    entryNameLength: WORKFLOW_ARCHIVE_LIMITS.entryNameLength,
    entryBytes: bound(
      limits?.entryBytes,
      WORKFLOW_ARCHIVE_LIMITS.entryBytes,
      "limits.entryBytes",
    ),
    totalBytes: bound(
      limits?.totalBytes,
      WORKFLOW_ARCHIVE_LIMITS.totalBytes,
      "limits.totalBytes",
    ),
    depth: bound(limits?.depth, WORKFLOW_ARCHIVE_LIMITS.depth, "limits.depth"),
  };
}

function invalidRequest(
  reason:
    | "missing_field"
    | "invalid_type"
    | "invalid_value"
    | "invalid_combination"
    | "invalid_format"
    | "duplicate_value"
    | "unsafe_path",
  message: string,
  field?: string,
) {
  return createWorkflowHostError("invalid_request", message, {
    reason,
    ...(field ? { field } : {}),
  });
}

function resourceLimited(
  resource: "entries" | "bytes" | "depth" | "path_length",
  limit: number,
  observed?: number,
) {
  return createWorkflowHostError(
    "resource_limited",
    "Workflow archive operation exceeds a fixed limit",
    {
      resource,
      limit,
      ...(typeof observed === "number" ? { observed } : {}),
    },
  );
}

function resolveXpcFactory<T>(contractId: string) {
  const runtime = globalThis as {
    Components?: {
      classes?: Record<string, RuntimeXpcFactory<T> | undefined>;
    };
    Cc?: Record<string, RuntimeXpcFactory<T> | undefined>;
  };
  return (
    runtime.Components?.classes?.[contractId] ||
    runtime.Cc?.[contractId] ||
    null
  );
}

function resolveXpcInterface<T>(name: string) {
  const runtime = globalThis as {
    Components?: { interfaces?: Record<string, T | undefined> };
    Ci?: Record<string, T | undefined>;
  };
  return runtime.Components?.interfaces?.[name] || runtime.Ci?.[name] || null;
}

function resolveRuntimeZoteroFileApi() {
  const zotero = resolveRuntimeZotero() as
    | { File?: Partial<RuntimeZoteroFileApi> }
    | undefined;
  return typeof zotero?.File?.pathToFile === "function"
    ? (zotero.File as RuntimeZoteroFileApi)
    : null;
}

function resolveGeckoArchiveWriterRuntime() {
  const factory = resolveXpcFactory<RuntimeZipWriter>(
    "@mozilla.org/zipwriter;1",
  );
  const interfaceId =
    resolveXpcInterface<RuntimeZipWriterInterface>("nsIZipWriter");
  const file = resolveRuntimeZoteroFileApi();
  return factory && interfaceId && file ? { factory, interfaceId, file } : null;
}

function resolveGeckoArchiveReaderRuntime() {
  const factory = resolveXpcFactory<RuntimeZipReader>(
    "@mozilla.org/libjar/zip-reader;1",
  );
  const interfaceId = resolveXpcInterface<unknown>("nsIZipReader");
  const file = resolveRuntimeZoteroFileApi();
  return factory && interfaceId && file ? { factory, interfaceId, file } : null;
}

function asBytes(value: Uint8Array | ArrayBuffer | ArrayBufferView | string) {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return new Uint8Array();
}

function entryBytes(content: ValidatedArchiveEntry["content"]) {
  return content.kind === "text"
    ? asBytes(content.text)
    : content.kind === "bytes"
      ? asBytes(content.bytes)
      : null;
}

export function normalizeWorkflowArchiveEntryName(
  rawName: unknown,
  maxDepth: number = WORKFLOW_ARCHIVE_LIMITS.depth,
) {
  const source = String(rawName || "")
    .replace(/\\/g, "/")
    .trim();
  if (
    !source ||
    source.startsWith("/") ||
    /^[A-Za-z]:\//.test(source) ||
    source.includes("\0")
  ) {
    throw invalidRequest(
      "unsafe_path",
      "Workflow archive entry path is unsafe",
      "name",
    );
  }
  if (source.length > WORKFLOW_ARCHIVE_LIMITS.entryNameLength) {
    throw resourceLimited(
      "path_length",
      WORKFLOW_ARCHIVE_LIMITS.entryNameLength,
      source.length,
    );
  }
  const parts = source.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) {
    throw invalidRequest(
      "unsafe_path",
      "Workflow archive entry path is unsafe",
      "name",
    );
  }
  if (parts.length > maxDepth) {
    throw resourceLimited("depth", maxDepth, parts.length);
  }
  return parts.join("/");
}

type ArchivePathTracker = {
  explicit: Set<string>;
  files: Set<string>;
  directories: Set<string>;
};

function createArchivePathTracker(): ArchivePathTracker {
  return {
    explicit: new Set<string>(),
    files: new Set<string>(),
    directories: new Set<string>(),
  };
}

function trackUniqueEntryName(
  tracker: ArchivePathTracker,
  name: string,
  kind: "file" | "directory",
) {
  const portableName = name.toLocaleLowerCase("en-US");
  if (tracker.explicit.has(portableName)) {
    throw invalidRequest(
      "duplicate_value",
      "Workflow archive contains a duplicate entry path",
      "name",
    );
  }
  if (
    (kind === "file" && tracker.directories.has(portableName)) ||
    (kind === "directory" && tracker.files.has(portableName))
  ) {
    throw invalidRequest(
      "unsafe_path",
      "Workflow archive contains a file and directory alias conflict",
      "name",
    );
  }
  const parts = portableName.split("/");
  for (let index = 1; index < parts.length; index += 1) {
    const ancestor = parts.slice(0, index).join("/");
    if (tracker.files.has(ancestor)) {
      throw invalidRequest(
        "unsafe_path",
        "Workflow archive contains a file and directory alias conflict",
        "name",
      );
    }
    tracker.directories.add(ancestor);
  }
  tracker.explicit.add(portableName);
  if (kind === "file") {
    tracker.files.add(portableName);
  } else {
    tracker.directories.add(portableName);
  }
}

function validateEntries(entries: WorkflowArchiveEntryDto[]) {
  if (!Array.isArray(entries)) {
    throw invalidRequest(
      "invalid_type",
      "Workflow archive entries must be an array",
      "entries",
    );
  }
  if (entries.length > WORKFLOW_ARCHIVE_LIMITS.entries) {
    throw resourceLimited(
      "entries",
      WORKFLOW_ARCHIVE_LIMITS.entries,
      entries.length,
    );
  }
  const pathTracker = createArchivePathTracker();
  return entries.map((entry): ValidatedArchiveEntry => {
    const name = normalizeWorkflowArchiveEntryName(entry?.name);
    trackUniqueEntryName(pathTracker, name, "file");
    const content = entry?.content;
    if (
      !content ||
      (content.kind === "file" && typeof content.sourcePath !== "string") ||
      (content.kind === "text" && typeof content.text !== "string") ||
      (content.kind === "bytes" && typeof content.bytes === "undefined") ||
      (content.kind !== "file" &&
        content.kind !== "text" &&
        content.kind !== "bytes")
    ) {
      throw invalidRequest(
        "invalid_combination",
        "Workflow archive entry requires exactly one content variant",
        "content",
      );
    }
    return { name, content };
  });
}

async function removePath(targetPath: string) {
  await removeRuntimePath(targetPath);
}

async function hashBytes(bytes: Uint8Array) {
  const digest = await sha256Hex(bytes);
  if (!digest) {
    throw createWorkflowHostError(
      "unavailable",
      "SHA-256 is unavailable in the current runtime",
      { reason: "capability" },
    );
  }
  return digest;
}

async function measureLocalFile(path: string) {
  const source = await inspectRuntimeFileSource(normalizeNativeLocalPath(path));
  const digest = await digestRuntimeFileSource(source);
  return {
    sizeBytes: source.size,
    sha256: digest.sha256.replace(/^sha256:/, ""),
  };
}

function addMeasuredFile(
  measurement: WorkflowArchiveMeasureResultDto,
  name: string,
  integrity: WorkflowArchiveFileIntegrityDto,
) {
  if (integrity.sizeBytes > WORKFLOW_ARCHIVE_LIMITS.entryBytes) {
    throw resourceLimited("bytes", WORKFLOW_ARCHIVE_LIMITS.entryBytes);
  }
  const totalBytes = measurement.totalBytes + integrity.sizeBytes;
  if (totalBytes > WORKFLOW_ARCHIVE_LIMITS.totalBytes) {
    throw resourceLimited("bytes", WORKFLOW_ARCHIVE_LIMITS.totalBytes);
  }
  measurement.files[name] = integrity;
  measurement.totalEntries += 1;
  measurement.totalBytes = totalBytes;
}

async function measureValidatedEntries(
  entries: ValidatedArchiveEntry[],
  control?: WorkflowCallControl,
): Promise<WorkflowArchiveMeasureResultDto> {
  const measurement: WorkflowArchiveMeasureResultDto = {
    files: {},
    totalEntries: 0,
    totalBytes: 0,
  };
  reportWorkflowCallProgress(control, {
    phase: "measure",
    completed: 0,
    total: entries.length,
    unit: "items",
  });
  for (const entry of entries) {
    assertWorkflowCallNotCanceled(control);
    if (entry.content.kind === "file") {
      addMeasuredFile(
        measurement,
        entry.name,
        await measureLocalFile(entry.content.sourcePath),
      );
    } else {
      const bytes = entryBytes(entry.content)!;
      addMeasuredFile(measurement, entry.name, {
        sizeBytes: bytes.length,
        sha256: await hashBytes(bytes),
      });
    }
    reportWorkflowCallProgress(control, {
      phase: "measure",
      completed: measurement.totalEntries,
      total: entries.length,
      unit: "items",
    });
  }
  return measurement;
}

async function readLocalBytes(path: string) {
  return new Uint8Array(await readRuntimeBytes(normalizeNativeLocalPath(path)));
}

async function writeLocalBytes(path: string, bytes: Uint8Array) {
  await writeRuntimeBytes(path, bytes, { overwrite: true });
}

async function ensureDirectory(path: string) {
  await ensureRuntimeDirectory(path);
}

function dirname(entryPath: string) {
  const index = entryPath.lastIndexOf("/");
  return index < 0 ? "" : entryPath.slice(0, index);
}

async function moveLocalPath(sourcePath: string, targetPath: string) {
  await moveRuntimePath({ sourcePath, targetPath, overwrite: true });
}

function toArchiveBudgetError(error: unknown) {
  const budget = error as {
    code?: unknown;
    details?: { limit?: unknown; observed?: unknown };
  } | null;
  if (
    budget?.code !== "resource_limited" ||
    typeof budget.details?.limit !== "number" ||
    typeof budget.details?.observed !== "number"
  ) {
    return error;
  }
  // The Host contract exposes a single path resource without unit metadata.
  return resourceLimited(
    "path_length",
    budget.details.limit,
    budget.details.observed,
  );
}

function assertArchivePathBudget(
  path: string,
  kind: "file" | "directory",
  policy: "native" | "interop" = "interop",
) {
  try {
    assertRuntimePathBudget(path, kind, policy);
  } catch (error) {
    throw toArchiveBudgetError(error);
  }
}

type ArchiveTemporaryDirectoryRequest = {
  category: string;
  rootPath?: string;
  relativePaths?: Array<{ path: string; kind?: "file" | "directory" }>;
  transferBytes?: number;
};

async function reserveArchiveTemporaryDirectory(
  args: ArchiveTemporaryDirectoryRequest,
): Promise<RuntimeTemporaryDirectory> {
  try {
    return await reserveRuntimeTemporaryDirectory(args);
  } catch (error) {
    throw toArchiveBudgetError(error);
  }
}

async function reserveArchiveTemporarySiblingDirectory(targetPath: string) {
  try {
    return await createRuntimeTemporarySiblingDirectory(targetPath);
  } catch (error) {
    throw toArchiveBudgetError(error);
  }
}

function assertArchiveTargetBudget(targetPath: string) {
  assertArchivePathBudget(targetPath, "file", "native");
  const parent = getParentPath(targetPath);
  if (parent) assertArchivePathBudget(parent, "directory", "native");
}

async function withZipTemporarySibling<T>(
  targetPath: string,
  work: (temporaryPath: string) => Promise<T>,
): Promise<T> {
  // The reservation creates the target parent directory and a short sibling.
  const directory = await reserveArchiveTemporarySiblingDirectory(targetPath);
  const temporaryPath = joinPath(directory, "data.zip");
  let operationFailed = false;
  let operationError: unknown;
  let result: T | undefined;
  try {
    assertArchivePathBudget(temporaryPath, "file", "native");
    result = await work(temporaryPath);
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  let cleanupFailed = false;
  let cleanupError: unknown;
  try {
    await removePath(directory);
  } catch (error) {
    cleanupFailed = true;
    cleanupError = error;
  }
  if (operationFailed) throw operationError;
  if (cleanupFailed) throw cleanupError;
  return result as T;
}

async function withArchiveTemporaryDirectory<T>(
  args: ArchiveTemporaryDirectoryRequest,
  work: (
    temporaryDirectory: string,
    transfer?: Awaited<ReturnType<typeof reserveRuntimeTransferSpace>>,
  ) => Promise<T>,
): Promise<T> {
  const directory = await reserveArchiveTemporaryDirectory(args);
  let transfer:
    | Awaited<ReturnType<typeof reserveRuntimeTransferSpace>>
    | undefined;
  let operationFailed = false;
  let operationError: unknown;
  let result: T | undefined;
  try {
    if (args.transferBytes !== undefined) {
      transfer = await reserveRuntimeTransferSpace(
        directory.path,
        args.transferBytes,
      );
    }
    result = await work(directory.path, transfer);
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  let cleanupFailed = false;
  let cleanupError: unknown;
  try {
    transfer?.release();
    await directory.cleanup();
  } catch (error) {
    cleanupFailed = true;
    cleanupError = error;
  }
  if (operationFailed) throw operationError;
  if (cleanupFailed) throw cleanupError;
  return result as T;
}

function canUseInteropPath(path: string, kind: "file" | "directory" = "file") {
  try {
    assertRuntimePathBudget(path, kind, "interop");
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "resource_limited"
    ) {
      return false;
    }
    throw error;
  }
}

export async function withCompatibleWorkflowZipSource<T>(
  sourcePath: string,
  control: WorkflowCallControl | undefined,
  work: (compatiblePath: string) => Promise<T>,
): Promise<T> {
  const source = normalizeNativeLocalPath(sourcePath);
  if (canUseInteropPath(source)) return work(source);
  return withArchiveTemporaryDirectory(
    {
      category: "workflow-zip-source",
      relativePaths: [{ path: "source.zip" }],
    },
    async (directory) => {
      const compatiblePath = joinPath(directory, "source.zip");
      assertWorkflowCallNotCanceled(control);
      await copyRuntimeFile({ sourcePath: source, targetPath: compatiblePath });
      return work(compatiblePath);
    },
  );
}

async function writeStoredZipAtomic(
  targetPath: string,
  entries: ValidatedArchiveEntry[],
  measurement: WorkflowArchiveMeasureResultDto,
  control?: WorkflowCallControl,
) {
  const payloads: Array<{ name: string; bytes: Uint8Array }> = [];
  const files: Record<string, WorkflowArchiveFileIntegrityDto> = {};
  reportWorkflowCallProgress(control, {
    phase: "archive",
    completed: 0,
    total: entries.length,
    unit: "items",
  });
  for (const entry of entries) {
    assertWorkflowCallNotCanceled(control);
    const bytes =
      entry.content.kind === "file"
        ? await readLocalBytes(entry.content.sourcePath)
        : entryBytes(entry.content)!;
    payloads.push({ name: entry.name, bytes });
    files[entry.name] = {
      sizeBytes: bytes.length,
      sha256: await hashBytes(bytes),
    };
    reportWorkflowCallProgress(control, {
      phase: "archive",
      completed: payloads.length,
      total: entries.length,
      unit: "items",
    });
  }
  return withZipTemporarySibling(targetPath, async (temporary) => {
    await writeLocalBytes(temporary, createStoreZipBytes(payloads));
    assertWrittenMatchesMeasured(measurement, files);
    assertWorkflowCallNotCanceled(control);
    await moveLocalPath(temporary, targetPath);
    return { files };
  });
}

async function processZipQueue(
  writer: RuntimeZipWriter,
  control?: WorkflowCallControl,
) {
  await new Promise<void>((resolve, reject) => {
    writer.processQueue(
      {
        onStartRequest() {},
        onStopRequest(_request, statusOrContext, legacyStatus) {
          const status = legacyStatus ?? statusOrContext;
          if (typeof status === "number" && status >>> 31 === 0) resolve();
          else
            reject(
              createWorkflowHostError(
                "execution_failed",
                "Native archive write failed",
                { phase: "write", recovery: "none" },
              ),
            );
        },
      },
      null,
    );
  });
  assertWorkflowCallNotCanceled(control);
}

async function writeZipInGecko(
  targetPath: string,
  entries: ValidatedArchiveEntry[],
  runtime: NonNullable<ReturnType<typeof resolveGeckoArchiveWriterRuntime>>,
  measurement: WorkflowArchiveMeasureResultDto,
  control?: WorkflowCallControl,
) {
  const normalizedSources = entries.map((entry) =>
    entry.content.kind === "file"
      ? normalizeNativeLocalPath(entry.content.sourcePath)
      : "",
  );
  const temporaryNames = entries.map((entry, index) => {
    const needsMaterialization = entry.content.kind !== "file";
    const needsCompatibilityCopy =
      entry.content.kind === "file" &&
      !canUseInteropPath(normalizedSources[index]);
    return needsMaterialization || needsCompatibilityCopy
      ? runtimeTemporaryFilename(entry.name, index + 1)
      : "";
  });
  return withArchiveTemporaryDirectory(
    {
      category: "workflow-archive-write",
      rootPath: getParentPath(targetPath) || undefined,
      relativePaths: [
        { path: "data.zip" },
        ...temporaryNames
          .filter(Boolean)
          .map((path) => ({ path, kind: "file" as const })),
      ],
    },
    async (compatibilityRoot) => {
      const inputPaths = normalizedSources.slice();
      const files: Record<string, WorkflowArchiveFileIntegrityDto> = {};
      const writer = runtime.factory.createInstance(runtime.interfaceId);
      let closed = false;
      try {
        for (let index = 0; index < entries.length; index += 1) {
          assertWorkflowCallNotCanceled(control);
          const temporaryName = temporaryNames[index];
          if (!temporaryName) continue;
          const targetPath = joinPath(compatibilityRoot, temporaryName);
          const entry = entries[index];
          if (entry.content.kind === "file") {
            await copyRuntimeFile({
              sourcePath: normalizedSources[index],
              targetPath,
            });
          } else {
            await writeLocalBytes(targetPath, entryBytes(entry.content)!);
          }
          inputPaths[index] = targetPath;
        }

        const temporaryZip = joinPath(compatibilityRoot, "data.zip");
        writer.open(
          runtime.file.pathToFile(toRuntimeNativeFsPath(temporaryZip)),
          0x04 | 0x08 | 0x20,
        );
        reportWorkflowCallProgress(control, {
          phase: "archive",
          completed: 0,
          total: entries.length,
          unit: "items",
        });
        for (let index = 0; index < entries.length; index += 1) {
          assertWorkflowCallNotCanceled(control);
          const entry = entries[index];
          const sourcePath = inputPaths[index];
          writer.addEntryFile(
            entry.name,
            runtime.interfaceId.COMPRESSION_DEFAULT,
            runtime.file.pathToFile(toRuntimeNativeFsPath(sourcePath)),
            true,
          );
          await processZipQueue(writer, control);
          files[entry.name] = await measureLocalFile(
            entry.content.kind === "file"
              ? normalizedSources[index]
              : sourcePath,
          );
          reportWorkflowCallProgress(control, {
            phase: "archive",
            completed: index + 1,
            total: entries.length,
            unit: "items",
          });
        }
        writer.close();
        closed = true;
        assertWrittenMatchesMeasured(measurement, files);
        assertWorkflowCallNotCanceled(control);
        await withZipTemporarySibling(targetPath, async (temporary) => {
          await copyRuntimeFile({
            sourcePath: temporaryZip,
            targetPath: temporary,
          });
          assertWorkflowCallNotCanceled(control);
          await moveLocalPath(temporary, targetPath);
        });
        return { files };
      } catch (error) {
        try {
          if (!closed) writer.close();
        } catch {
          // The writer may not have opened successfully.
        }
        throw error;
      }
    },
  );
}

function assertWrittenMatchesMeasured(
  measurement: WorkflowArchiveMeasureResultDto,
  files: Record<string, WorkflowArchiveFileIntegrityDto>,
) {
  const names = Object.keys(files);
  const totalBytes = Object.values(files).reduce(
    (sum, entry) => sum + entry.sizeBytes,
    0,
  );
  const changed =
    names.length !== measurement.totalEntries ||
    totalBytes !== measurement.totalBytes ||
    names.some((name) => {
      const expected = measurement.files[name];
      const actual = files[name];
      return (
        !expected ||
        expected.sizeBytes !== actual.sizeBytes ||
        expected.sha256 !== actual.sha256
      );
    });
  if (changed) {
    throw createWorkflowHostError(
      "conflict",
      "Archive sources changed during atomic write",
      { reason: "concurrent_modification" },
    );
  }
}

export type WorkflowZipEntry = {
  crc: number;
  name: string;
  directory: boolean;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  dataOffset: number;
};

export type WorkflowZipInspection = {
  sourcePath: string;
  entries: WorkflowZipEntry[];
  files: string[];
  relativePaths: Array<{ path: string; kind: "file" | "directory" }>;
  totalUncompressedBytes: number;
};

const ZIP_EOCD_MIN_BYTES = 22;
const ZIP_MAX_COMMENT_BYTES = 65_535;
const ZIP64_LOCATOR_BYTES = 20;
const ZIP64_RECORD_MIN_BYTES = 56;
const ZIP_CENTRAL_HEADER_BYTES = 46;
const ZIP_LOCAL_HEADER_BYTES = 30;
const ZIP64_EXTRA_HEADER_BYTES = 4;

function readU16(bytes: Uint8Array, offset: number) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readU64(bytes: Uint8Array, offset: number, label: string) {
  if (offset + 8 > bytes.length) {
    throw invalidRequest("invalid_format", `Truncated ZIP ${label}`);
  }
  const low = BigInt(readU32(bytes, offset));
  const high = BigInt(readU32(bytes, offset + 4));
  const value = (high << 32n) | low;
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw resourceLimited("bytes", Number.MAX_SAFE_INTEGER);
  }
  return Number(value);
}

function readZip64Extra(
  bytes: Uint8Array,
  offset: number,
  length: number,
  needsUncompressed: boolean,
  needsCompressed: boolean,
  needsOffset: boolean,
) {
  const end = offset + length;
  if (length < ZIP64_EXTRA_HEADER_BYTES || end > bytes.length) {
    throw invalidRequest("invalid_format", "Truncated ZIP64 extra field");
  }
  let cursor = offset;
  while (cursor + ZIP64_EXTRA_HEADER_BYTES <= end) {
    const id = readU16(bytes, cursor);
    const size = readU16(bytes, cursor + 2);
    cursor += ZIP64_EXTRA_HEADER_BYTES;
    if (cursor + size > end) {
      throw invalidRequest("invalid_format", "Truncated ZIP extra field");
    }
    if (id !== 0x0001) {
      cursor += size;
      continue;
    }
    let valueCursor = cursor;
    const values: {
      uncompressedSize?: number;
      compressedSize?: number;
      localOffset?: number;
    } = {};
    if (needsUncompressed) {
      values.uncompressedSize = readU64(
        bytes,
        valueCursor,
        "uncompressed size",
      );
      valueCursor += 8;
    }
    if (needsCompressed) {
      values.compressedSize = readU64(bytes, valueCursor, "compressed size");
      valueCursor += 8;
    }
    if (needsOffset) {
      values.localOffset = readU64(bytes, valueCursor, "local header offset");
      valueCursor += 8;
    }
    if (valueCursor > cursor + size) {
      throw invalidRequest("invalid_format", "Truncated ZIP64 extra field");
    }
    return values;
  }
  throw invalidRequest("invalid_format", "ZIP64 extra field is missing");
}

function readZipCentralEntry(
  bytes: Uint8Array,
  offset: number,
  sourceSize: number,
) {
  if (offset + ZIP_CENTRAL_HEADER_BYTES > bytes.length) {
    throw invalidRequest("invalid_format", "Truncated ZIP central directory");
  }
  if (readU32(bytes, offset) !== 0x02014b50) {
    throw invalidRequest("invalid_format", "Invalid ZIP central directory");
  }
  const flags = readU16(bytes, offset + 8);
  const method = readU16(bytes, offset + 10);
  const compressed32 = readU32(bytes, offset + 20);
  const uncompressed32 = readU32(bytes, offset + 24);
  const nameLength = readU16(bytes, offset + 28);
  const extraLength = readU16(bytes, offset + 30);
  const commentLength = readU16(bytes, offset + 32);
  const localOffset32 = readU32(bytes, offset + 42);
  const nameStart = offset + ZIP_CENTRAL_HEADER_BYTES;
  const extraStart = nameStart + nameLength;
  const entryEnd = extraStart + extraLength + commentLength;
  if (entryEnd > bytes.length) {
    throw invalidRequest("invalid_format", "Truncated ZIP entry name");
  }
  const needsUncompressed = uncompressed32 === 0xffffffff;
  const needsCompressed = compressed32 === 0xffffffff;
  const needsOffset = localOffset32 === 0xffffffff;
  const zip64 =
    needsUncompressed || needsCompressed || needsOffset
      ? readZip64Extra(
          bytes,
          extraStart,
          extraLength,
          needsUncompressed,
          needsCompressed,
          needsOffset,
        )
      : {};
  const compressedSize = zip64.compressedSize ?? compressed32;
  const uncompressedSize = zip64.uncompressedSize ?? uncompressed32;
  const localOffset = zip64.localOffset ?? localOffset32;
  if (
    !Number.isSafeInteger(compressedSize) ||
    !Number.isSafeInteger(uncompressedSize) ||
    !Number.isSafeInteger(localOffset) ||
    compressedSize < 0 ||
    uncompressedSize < 0 ||
    localOffset < 0 ||
    localOffset >= sourceSize
  ) {
    throw invalidRequest("invalid_format", "ZIP entry metadata is invalid");
  }
  return {
    flags,
    method,
    compressedSize,
    uncompressedSize,
    localOffset,
    nameLength,
    rawName: bytes.subarray(nameStart, extraStart),
    nextOffset: entryEnd,
  };
}

async function readZipRange(
  sourcePath: string,
  offset: number,
  length: number,
) {
  if (length <= 0) return new Uint8Array();
  const [bytes] = await readRuntimeByteRanges(sourcePath, [{ offset, length }]);
  if (!bytes || bytes.byteLength !== length) {
    throw invalidRequest(
      "invalid_format",
      "ZIP metadata changed while it was being inspected",
    );
  }
  return bytes;
}

async function readZipTail(sourcePath: string, sourceSize: number) {
  const tailLength = Math.min(
    sourceSize,
    ZIP_EOCD_MIN_BYTES + ZIP_MAX_COMMENT_BYTES,
  );
  const tailOffset = sourceSize - tailLength;
  const tail = await readZipRange(sourcePath, tailOffset, tailLength);
  let eocd = -1;
  for (
    let offset = tail.length - ZIP_EOCD_MIN_BYTES;
    offset >= 0;
    offset -= 1
  ) {
    if (
      readU32(tail, offset) === 0x06054b50 &&
      offset + ZIP_EOCD_MIN_BYTES + readU16(tail, offset + 20) === tail.length
    ) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) {
    throw invalidRequest(
      "invalid_format",
      "ZIP end-of-central-directory is missing",
    );
  }
  return { tailOffset, tail, eocd };
}

export async function inspectWorkflowZip(
  sourcePath: string,
  storedOnly = false,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
  control?: WorkflowCallControl,
): Promise<WorkflowZipInspection> {
  const source = await inspectRuntimeFileSource(sourcePath);
  if (!Number.isSafeInteger(source.size) || source.size < 0) {
    throw invalidRequest("invalid_format", "ZIP source size is invalid");
  }
  if (source.size > WORKFLOW_ARCHIVE_LIMITS.containerBytes)
    throw resourceLimited(
      "bytes",
      WORKFLOW_ARCHIVE_LIMITS.containerBytes,
      source.size,
    );
  if (source.size < ZIP_EOCD_MIN_BYTES) {
    throw invalidRequest(
      "invalid_format",
      "ZIP end-of-central-directory is missing",
    );
  }
  const { tailOffset, tail, eocd } = await readZipTail(sourcePath, source.size);
  const eocdAbsolute = tailOffset + eocd;
  let directoryEnd = eocdAbsolute;
  const count32 = readU16(tail, eocd + 10);
  let count = count32;
  let centralSize = readU32(tail, eocd + 12);
  let centralStart = readU32(tail, eocd + 16);
  if (
    readU16(tail, eocd + 4) !== 0 ||
    readU16(tail, eocd + 6) !== 0 ||
    readU16(tail, eocd + 8) !== count32
  ) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory layout cannot be safely preflighted",
    );
  }
  if (
    count32 === 0xffff ||
    centralSize === 0xffffffff ||
    centralStart === 0xffffffff
  ) {
    const locatorOffset = eocdAbsolute - ZIP64_LOCATOR_BYTES;
    if (locatorOffset < 0) {
      throw invalidRequest("invalid_format", "ZIP64 locator is missing");
    }
    const locator = await readZipRange(
      sourcePath,
      locatorOffset,
      ZIP64_LOCATOR_BYTES,
    );
    if (readU32(locator, 0) !== 0x07064b50 || readU32(locator, 4) !== 0) {
      throw invalidRequest("invalid_format", "ZIP64 locator is invalid");
    }
    const recordDisk = readU32(locator, 16);
    const recordOffset = readU64(locator, 8, "ZIP64 record offset");
    directoryEnd = recordOffset;
    if (
      recordDisk !== 1 ||
      recordOffset + ZIP64_RECORD_MIN_BYTES > locatorOffset
    ) {
      throw invalidRequest("invalid_format", "ZIP64 record is invalid");
    }
    const record = await readZipRange(
      sourcePath,
      recordOffset,
      ZIP64_RECORD_MIN_BYTES,
    );
    if (readU32(record, 0) !== 0x06064b50) {
      throw invalidRequest("invalid_format", "ZIP64 record is invalid");
    }
    const recordSize = readU64(record, 4, "ZIP64 record size");
    if (recordSize < 44 || recordOffset + 12 + recordSize > locatorOffset) {
      throw invalidRequest("invalid_format", "ZIP64 record is invalid");
    }
    if (readU32(record, 16) !== 0 || readU32(record, 20) !== 0) {
      throw invalidRequest("invalid_format", "ZIP64 record is invalid");
    }
    count = readU64(record, 32, "ZIP64 entry count");
    if (count !== readU64(record, 24, "ZIP64 disk entry count"))
      throw invalidRequest(
        "invalid_format",
        "Split ZIP archives are unsupported",
      );
    centralSize = readU64(record, 40, "ZIP64 directory size");
    centralStart = readU64(record, 48, "ZIP64 directory offset");
  }
  if (count > limits.entries) {
    throw resourceLimited("entries", limits.entries, count);
  }
  const centralEnd = centralStart + centralSize;
  if (
    !Number.isSafeInteger(centralStart) ||
    !Number.isSafeInteger(centralSize) ||
    !Number.isSafeInteger(centralEnd) ||
    centralStart < 0 ||
    centralSize < 0 ||
    centralEnd !== directoryEnd
  ) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory layout cannot be safely preflighted",
    );
  }
  if (count === 0 && centralSize !== 0) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory size does not match its entries",
    );
  }
  const entries: WorkflowZipEntry[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pathTracker = createArchivePathTracker();
  let cursor = centralStart;
  let totalBytes = 0;
  for (let index = 0; index < count; index += 1) {
    assertWorkflowCallNotCanceled(control);
    if (cursor + ZIP_CENTRAL_HEADER_BYTES > centralEnd) {
      throw invalidRequest("invalid_format", "Truncated ZIP central directory");
    }
    const header = await readZipRange(
      sourcePath,
      cursor,
      ZIP_CENTRAL_HEADER_BYTES,
    );
    const nameLength = readU16(header, 28);
    const extraLength = readU16(header, 30);
    const commentLength = readU16(header, 32);
    const variableLength = nameLength + extraLength + commentLength;
    if (cursor + ZIP_CENTRAL_HEADER_BYTES + variableLength > centralEnd)
      throw invalidRequest("invalid_format", "Truncated ZIP central entry");
    const entry = readZipCentralEntry(
      concatInspectionBytes(
        header,
        await readZipRange(
          sourcePath,
          cursor + ZIP_CENTRAL_HEADER_BYTES,
          variableLength,
        ),
      ),
      0,
      source.size,
    );
    if (!(entry.flags & 0x0800) && entry.rawName.some((byte) => byte >= 128)) {
      throw createWorkflowHostError(
        "unsupported_operation",
        "ZIP filename encoding cannot be safely preflighted",
        { memberOrOperation: "archive.withExtractedZip" },
      );
    }
    const decodedName = decoder.decode(entry.rawName);
    const directory = decodedName.endsWith("/");
    const portableName = directory ? decodedName.slice(0, -1) : decodedName;
    const name = normalizeWorkflowArchiveEntryName(portableName, limits.depth);
    const mode = readU32(header, 38) >>> 16;
    const fileType = mode & 0xf000;
    if (
      portableName !== name ||
      (fileType !== 0 && fileType !== (directory ? 0x4000 : 0x8000)) ||
      entry.flags & 1
    ) {
      throw invalidRequest(
        "unsafe_path",
        "ZIP member does not have a canonical file destination",
        "name",
      );
    }
    trackUniqueEntryName(pathTracker, name, directory ? "directory" : "file");
    if (
      storedOnly &&
      (entry.method !== 0 || entry.compressedSize !== entry.uncompressedSize)
    ) {
      throw createWorkflowHostError(
        "unsupported_operation",
        "Archive fallback supports stored ZIP entries only",
        { memberOrOperation: "archive.withExtractedZip" },
      );
    }
    if (entry.uncompressedSize > limits.entryBytes) {
      throw resourceLimited("bytes", limits.entryBytes);
    }
    totalBytes += entry.uncompressedSize;
    if (totalBytes > limits.totalBytes) {
      throw resourceLimited("bytes", limits.totalBytes);
    }
    const localHeader = await readZipRange(
      sourcePath,
      entry.localOffset,
      ZIP_LOCAL_HEADER_BYTES,
    );
    if (readU32(localHeader, 0) !== 0x04034b50) {
      throw invalidRequest("invalid_format", "Invalid ZIP local entry");
    }
    const localNameLength = readU16(localHeader, 26);
    const localExtraLength = readU16(localHeader, 28);
    if (
      readU16(localHeader, 8) !== entry.method ||
      ((readU16(localHeader, 6) ^ entry.flags) & 0x0800) !== 0 ||
      localNameLength !== entry.rawName.length
    ) {
      throw invalidRequest("invalid_format", "Truncated ZIP entry");
    }
    const localName = await readZipRange(
      sourcePath,
      entry.localOffset + ZIP_LOCAL_HEADER_BYTES,
      localNameLength,
    );
    if (localName.some((byte, offset) => byte !== entry.rawName[offset])) {
      throw invalidRequest(
        "invalid_format",
        "ZIP local and central names differ",
      );
    }
    const dataOffset =
      entry.localOffset +
      ZIP_LOCAL_HEADER_BYTES +
      localNameLength +
      localExtraLength;
    const dataEnd = dataOffset + entry.compressedSize;
    if (
      !Number.isSafeInteger(dataOffset) ||
      !Number.isSafeInteger(dataEnd) ||
      dataEnd > centralStart
    ) {
      throw invalidRequest("invalid_format", "Truncated ZIP entry");
    }
    entries.push({
      crc: readU32(header, 16),
      name,
      directory,
      method: entry.method,
      compressedSize: entry.compressedSize,
      uncompressedSize: entry.uncompressedSize,
      dataOffset,
    });
    cursor += entry.nextOffset;
  }
  if (cursor !== centralEnd) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory size does not match its entries",
    );
  }
  return {
    sourcePath,
    entries,
    totalUncompressedBytes: totalBytes,
    files: entries.filter((e) => !e.directory).map((e) => e.name),
    relativePaths: entries.map((e) => ({
      path: e.name,
      kind: e.directory ? "directory" : "file",
    })),
  };
}

function concatInspectionBytes(first: Uint8Array, second: Uint8Array) {
  const output = new Uint8Array(first.byteLength + second.byteLength);
  output.set(first, 0);
  output.set(second, first.byteLength);
  return output;
}

export type ArchiveExtractionInspection = {
  files: string[];
  relativePaths: Array<{ path: string; kind: "file" | "directory" }>;
  totalUncompressedBytes: number;
  entries: Array<{
    name: string;
    directory: boolean;
    uncompressedSize: number;
  }>;
};

export type WorkflowGeckoZipReader = Pick<
  RuntimeZipReader,
  "getEntry" | "findEntries"
>;

export async function readWorkflowZipEntryNames(sourcePath: string) {
  const { entries } = await inspectWorkflowZip(sourcePath);
  return entries.map((entry) =>
    entry.directory ? entry.name + "/" : entry.name,
  );
}

async function extractStoredZip(
  inspection: WorkflowZipInspection,
  rootPath: string,
  control?: WorkflowCallControl,
  transfer?: Awaited<ReturnType<typeof reserveRuntimeTransferSpace>>,
) {
  for (const entry of inspection.entries) {
    assertWorkflowCallNotCanceled(control);
    const target = joinPath(rootPath, ...entry.name.split("/"));
    if (entry.directory) {
      await ensureDirectory(target);
      continue;
    }
    const parent = dirname(target.replace(/\\/g, "/"));
    if (parent) await ensureDirectory(parent);
    await writeLocalBytes(target, new Uint8Array());
    let checksum = 0;
    for (let offset = 0; offset < entry.uncompressedSize; offset += 65536) {
      assertWorkflowCallNotCanceled(control);
      const chunk = await readZipRange(
        inspection.sourcePath,
        entry.dataOffset + offset,
        Math.min(65536, entry.uncompressedSize - offset),
      );
      checksum = crc32(chunk, checksum);
      await appendRuntimeBytes(target, chunk);
      await transfer?.consumed(chunk.byteLength);
    }
    if (checksum !== entry.crc)
      throw invalidRequest(
        "invalid_format",
        "ZIP entry checksum differs from its directory",
      );
  }
  return inspection.files;
}

async function inspectGeckoZip(
  sourcePath: string,
  runtime: NonNullable<ReturnType<typeof resolveGeckoArchiveReaderRuntime>>,
  control?: WorkflowCallControl,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
): Promise<ArchiveExtractionInspection> {
  const reader = runtime.factory.createInstance(runtime.interfaceId);
  reader.open(runtime.file.pathToFile(toRuntimeNativeFsPath(sourcePath)));
  try {
    return await inspectOpenGeckoWorkflowZip(reader, control, limits);
  } finally {
    reader.close();
  }
}

export async function inspectOpenGeckoWorkflowZip(
  reader: WorkflowGeckoZipReader,
  control?: WorkflowCallControl,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
): Promise<ArchiveExtractionInspection> {
  const files: string[] = [];
  const relativePaths: ArchiveExtractionInspection["relativePaths"] = [];
  const entries: ArchiveExtractionInspection["entries"] = [];
  const names = reader.findEntries(null);
  const pathTracker = createArchivePathTracker();
  let totalBytes = 0;
  while (names.hasMore()) {
    assertWorkflowCallNotCanceled(control);
    const raw = names.getNext();
    const data =
      raw && typeof raw === "object" && "data" in raw
        ? (raw as { data?: unknown }).data
        : raw;
    const name = String(typeof raw === "string" ? raw : data || raw);
    if (!name) {
      throw invalidRequest("invalid_format", "ZIP entry name is empty");
    }
    if (name.length > limits.entryNameLength) {
      throw resourceLimited("path_length", limits.entryNameLength, name.length);
    }
    if (relativePaths.length >= limits.entries) {
      throw resourceLimited(
        "entries",
        limits.entries,
        relativePaths.length + 1,
      );
    }
    const directory = name.endsWith("/");
    const normalized = normalizeWorkflowArchiveEntryName(
      directory ? name.slice(0, -1) : name,
      limits.depth,
    );
    trackUniqueEntryName(
      pathTracker,
      normalized,
      directory ? "directory" : "file",
    );
    const metadata = reader.getEntry(name) as {
      realSize?: unknown;
      permissions?: unknown;
      mode?: unknown;
      unixMode?: unknown;
    } | null;
    const rawMode = Number(
      metadata?.permissions ?? metadata?.unixMode ?? metadata?.mode,
    );
    if (Number.isFinite(rawMode) && rawMode > 0) {
      const mode = rawMode > 0xffff ? rawMode >>> 16 : rawMode;
      const fileType = mode & 0xf000;
      if (
        fileType === 0xa000 ||
        (fileType !== 0 && fileType !== (directory ? 0x4000 : 0x8000))
      ) {
        throw invalidRequest(
          "unsafe_path",
          "ZIP member does not have a regular file or directory mode",
          "name",
        );
      }
    }
    let entryBytes = 0;
    if (!directory) {
      entryBytes = Number(metadata?.realSize);
      if (!Number.isSafeInteger(entryBytes) || entryBytes < 0) {
        throw invalidRequest("invalid_format", "Archive entry size is invalid");
      }
      if (entryBytes > limits.entryBytes) {
        throw resourceLimited("bytes", limits.entryBytes);
      }
      totalBytes += entryBytes;
      if (totalBytes > limits.totalBytes) {
        throw resourceLimited("bytes", limits.totalBytes);
      }
      files.push(normalized);
    }
    relativePaths.push({
      path: normalized,
      kind: directory ? "directory" : "file",
    });
    entries.push({ name: normalized, directory, uncompressedSize: entryBytes });
  }
  return { files, relativePaths, totalUncompressedBytes: totalBytes, entries };
}

export async function verifyExtractedWorkflowFile(
  path: string,
  expectedBytes: number,
) {
  const stat = await statRuntimePathStrict(path, { followSymlinks: false });
  if (
    !stat.exists ||
    stat.isSymlink ||
    stat.isDir ||
    stat.size !== expectedBytes
  ) {
    throw invalidRequest(
      "invalid_format",
      "Extracted ZIP member differs from its file entry",
    );
  }
  // Archive permissions must not make owned temporary copies undeletable on Windows.
  await setRuntimeFilePermissions(path, 0o600);
  return stat.size;
}

async function extractInGecko(
  sourcePath: string,
  rootPath: string,
  inspection: ArchiveExtractionInspection,
  runtime: NonNullable<ReturnType<typeof resolveGeckoArchiveReaderRuntime>>,
  control?: WorkflowCallControl,
  transfer?: Awaited<ReturnType<typeof reserveRuntimeTransferSpace>>,
) {
  const reader = runtime.factory.createInstance(runtime.interfaceId);
  reader.open(runtime.file.pathToFile(toRuntimeNativeFsPath(sourcePath)));
  try {
    for (const entry of inspection.entries) {
      assertWorkflowCallNotCanceled(control);
      if (entry.directory) continue;
      const name = entry.name;
      const target = joinPath(rootPath, ...name.split("/"));
      const parent = dirname(target.replace(/\\/g, "/"));
      if (parent) await ensureDirectory(parent);
      await reader.extract(
        name,
        runtime.file.pathToFile(toRuntimeNativeFsPath(target)),
      );
      const size = await verifyExtractedWorkflowFile(
        target,
        entry.uncompressedSize,
      );
      await transfer?.consumed(size);
    }
    return inspection.files;
  } finally {
    reader.close();
  }
}

export function createWorkflowArchiveApi(): WorkflowArchiveApi {
  return {
    async measureEntries(input, control) {
      assertWorkflowCallNotCanceled(control);
      const entries = validateEntries(input?.entries || []);
      const measurement = await measureValidatedEntries(entries, control);
      assertWorkflowCallNotCanceled(control);
      return measurement;
    },
    async writeZipAtomic(input, control) {
      assertWorkflowCallNotCanceled(control);
      const targetPath = String(input?.targetPath || "").trim();
      if (!targetPath) {
        throw invalidRequest(
          "missing_field",
          "Archive target path is required",
          "targetPath",
        );
      }
      const entries = validateEntries(input?.entries || []);
      assertArchiveTargetBudget(targetPath);
      const geckoRuntime = resolveGeckoArchiveWriterRuntime();
      if (!geckoRuntime && !(globalThis as { process?: unknown }).process) {
        throw createWorkflowHostError(
          "unavailable",
          "Native archive writer is unavailable",
          { reason: "capability" },
        );
      }
      const measurement = await measureValidatedEntries(entries, control);
      const written = geckoRuntime
        ? writeZipInGecko(
            targetPath,
            entries,
            geckoRuntime,
            measurement,
            control,
          )
        : writeStoredZipAtomic(targetPath, entries, measurement, control);
      await written;
      return { ...measurement, targetPath };
    },
    async withExtractedZip<T>(
      input: { sourcePath: string; limits?: WorkflowArchiveExtractionLimits },
      control: WorkflowCallControl,
      callback: (archive: WorkflowExtractedArchive) => Promise<T> | T,
    ) {
      assertWorkflowCallNotCanceled(control);
      if (typeof callback !== "function") {
        throw invalidRequest(
          "missing_field",
          "Archive callback is required",
          "callback",
        );
      }
      const sourcePath = String(input?.sourcePath || "").trim();
      if (!sourcePath) {
        throw invalidRequest(
          "missing_field",
          "Archive source path is required",
          "sourcePath",
        );
      }
      const limits = resolveExtractionLimits(input?.limits);
      return withCompatibleWorkflowZipSource(
        sourcePath,
        control,
        async (compatibleSourcePath) => {
          const geckoRuntime = resolveGeckoArchiveReaderRuntime();
          const inspection = geckoRuntime
            ? await inspectGeckoZip(
                compatibleSourcePath,
                geckoRuntime,
                control,
                limits,
              )
            : await inspectWorkflowZip(
                compatibleSourcePath,
                true,
                limits,
                control,
              );
          return withArchiveTemporaryDirectory(
            {
              category: "workflow-archive-extract",
              relativePaths: inspection.relativePaths,
              transferBytes:
                inspection.totalUncompressedBytes +
                65536 * (inspection.relativePaths.length + 1),
            },
            async (rootPath, transfer) => {
              const entries = geckoRuntime
                ? await extractInGecko(
                    compatibleSourcePath,
                    rootPath,
                    inspection,
                    geckoRuntime,
                    control,
                    transfer,
                  )
                : await extractStoredZip(
                    inspection as WorkflowZipInspection,
                    rootPath,
                    control,
                    transfer,
                  );
              let active = true;
              try {
                const requireActive = () => {
                  if (!active) {
                    throw invalidRequest(
                      "invalid_value",
                      "Extracted archive scope has ended",
                    );
                  }
                };
                const resolvePath = (entryName: string) => {
                  requireActive();
                  return joinPath(
                    rootPath,
                    ...normalizeWorkflowArchiveEntryName(entryName).split("/"),
                  );
                };
                const entrySet = new Set(entries);
                const measureEntries = async (entryNamesInput: string[]) => {
                  requireActive();
                  const entryNames = (entryNamesInput || []).map((name) =>
                    normalizeWorkflowArchiveEntryName(name, limits.depth),
                  );
                  if (new Set(entryNames).size !== entryNames.length) {
                    throw invalidRequest(
                      "duplicate_value",
                      "Duplicate extracted archive measurement entry",
                    );
                  }
                  const measurement: WorkflowArchiveMeasureResultDto = {
                    files: {},
                    totalEntries: 0,
                    totalBytes: 0,
                  };
                  for (const entryName of entryNames) {
                    assertWorkflowCallNotCanceled(control);
                    if (!entrySet.has(entryName)) {
                      throw createWorkflowHostError(
                        "not_found",
                        "Extracted archive measurement entry is unavailable",
                        { kind: "archive_entry" },
                      );
                    }
                    addMeasuredFile(
                      measurement,
                      entryName,
                      await measureLocalFile(resolvePath(entryName)),
                    );
                  }
                  return measurement;
                };
                const scopedArchive: WorkflowExtractedArchive = {
                  get rootPath() {
                    requireActive();
                    return rootPath;
                  },
                  entries: [...entries],
                  resolvePath,
                  readText: async (entryName) => {
                    requireActive();
                    assertWorkflowCallNotCanceled(control);
                    return new TextDecoder("utf-8").decode(
                      await readLocalBytes(resolvePath(entryName)),
                    );
                  },
                  readBytes: async (entryName) => {
                    requireActive();
                    assertWorkflowCallNotCanceled(control);
                    return readLocalBytes(resolvePath(entryName));
                  },
                  measureEntries,
                };
                const result = await callback(scopedArchive);
                // The native extract and callback are not interruptible; a canceled
                // run must not publish a late success result.
                assertWorkflowCallNotCanceled(control);
                return result;
              } finally {
                active = false;
              }
            },
          );
        },
      );
    },
  };
}
