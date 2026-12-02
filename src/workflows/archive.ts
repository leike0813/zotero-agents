import { createStoreZipBytes } from "../modules/zipStore";
import {
  assertRuntimePathBudget,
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

export const WORKFLOW_ARCHIVE_LIMITS = Object.freeze({
  entries: 20_000,
  entryBytes: 2 * 1024 * 1024 * 1024,
  totalBytes: 16 * 1024 * 1024 * 1024,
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

function trackUniqueEntryName(
  seen: Set<string>,
  portableSeen: Set<string>,
  name: string,
) {
  const portableName = name.toLocaleLowerCase("en-US");
  if (seen.has(name) || portableSeen.has(portableName)) {
    throw invalidRequest(
      "duplicate_value",
      "Workflow archive contains a duplicate entry path",
      "name",
    );
  }
  seen.add(name);
  portableSeen.add(portableName);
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
  const seen = new Set<string>();
  const portableSeen = new Set<string>();
  return entries.map((entry): ValidatedArchiveEntry => {
    const name = normalizeWorkflowArchiveEntryName(entry?.name);
    trackUniqueEntryName(seen, portableSeen, name);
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
  work: (temporaryDirectory: string) => Promise<T>,
): Promise<T> {
  const directory = await reserveArchiveTemporaryDirectory(args);
  let operationFailed = false;
  let operationError: unknown;
  let result: T | undefined;
  try {
    result = await work(directory.path);
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  let cleanupFailed = false;
  let cleanupError: unknown;
  try {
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

type ParsedZipEntry = {
  name: string;
  directory: boolean;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  bytes: Uint8Array;
};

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

function parseZipEntries(
  bytes: Uint8Array,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
): ParsedZipEntry[] {
  let eocd = -1;
  for (
    let offset = bytes.length - 22;
    offset >= Math.max(0, bytes.length - 65557);
    offset -= 1
  ) {
    if (
      readU32(bytes, offset) === 0x06054b50 &&
      offset + 22 + readU16(bytes, offset + 20) === bytes.length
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
  const count = readU16(bytes, eocd + 10);
  if (count > limits.entries) {
    throw resourceLimited("entries", limits.entries, count);
  }
  let cursor = readU32(bytes, eocd + 16);
  const centralStart = cursor;
  if (
    readU16(bytes, eocd + 4) !== 0 ||
    readU16(bytes, eocd + 6) !== 0 ||
    readU16(bytes, eocd + 8) !== count ||
    centralStart + readU32(bytes, eocd + 12) !== eocd
  ) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory layout cannot be safely preflighted",
    );
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const seen = new Set<string>();
  const portableSeen = new Set<string>();
  const entries: ParsedZipEntry[] = [];
  let totalBytes = 0;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length) {
      throw invalidRequest("invalid_format", "Truncated ZIP central directory");
    }
    if (readU32(bytes, cursor) !== 0x02014b50) {
      throw invalidRequest("invalid_format", "Invalid ZIP central directory");
    }
    const method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    if (uncompressedSize > limits.entryBytes) {
      throw resourceLimited("bytes", limits.entryBytes);
    }
    totalBytes += uncompressedSize;
    if (totalBytes > limits.totalBytes) {
      throw resourceLimited("bytes", limits.totalBytes);
    }
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);
    const rawName = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    if (cursor + 46 + nameLength + extraLength + commentLength > bytes.length) {
      throw invalidRequest("invalid_format", "Truncated ZIP entry name");
    }
    if (
      !(readU16(bytes, cursor + 8) & 0x0800) &&
      rawName.some((byte) => byte >= 128)
    ) {
      throw createWorkflowHostError(
        "unsupported_operation",
        "ZIP filename encoding cannot be safely preflighted",
        { memberOrOperation: "archive.withExtractedZip" },
      );
    }
    const decodedName = decoder.decode(rawName);
    const directory = decodedName.endsWith("/");
    const portableName = directory ? decodedName.slice(0, -1) : decodedName;
    const name = normalizeWorkflowArchiveEntryName(
      portableName,
      limits.depth,
    );
    if (
      portableName !== name ||
      ((readU32(bytes, cursor + 38) >>> 16) & 0xf000) === 0xa000
    ) {
      throw invalidRequest(
        "unsafe_path",
        "ZIP member does not have a canonical file destination",
        "name",
      );
    }
    trackUniqueEntryName(seen, portableSeen, name);
    if (readU32(bytes, localOffset) !== 0x04034b50) {
      throw invalidRequest("invalid_format", "Invalid ZIP local entry");
    }
    const localNameLength = readU16(bytes, localOffset + 26);
    const localExtraLength = readU16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (
      dataEnd > centralStart ||
      localOffset + 30 > centralStart ||
      readU16(bytes, localOffset + 8) !== method ||
      ((readU16(bytes, localOffset + 6) ^ readU16(bytes, cursor + 8)) &
        0x0800) !==
        0
    ) {
      throw invalidRequest("invalid_format", "Truncated ZIP entry");
    }
    if (
      localNameLength !== rawName.length ||
      rawName.some((byte, index) => byte !== bytes[localOffset + 30 + index])
    ) {
      throw invalidRequest(
        "invalid_format",
        "ZIP local and central names differ",
      );
    }
    entries.push({
      name,
      directory,
      method,
      compressedSize,
      uncompressedSize,
      bytes: bytes.subarray(dataStart, dataEnd),
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  if (cursor !== eocd) {
    throw invalidRequest(
      "invalid_format",
      "ZIP directory size does not match its entries",
    );
  }
  return entries;
}

type ArchiveExtractionInspection = {
  files: string[];
  relativePaths: Array<{ path: string; kind: "file" | "directory" }>;
};

type StoredZipInspection = ArchiveExtractionInspection & {
  entries: ParsedZipEntry[];
};

export async function readWorkflowZipEntryNames(
  sourcePath: string,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
): Promise<string[]> {
  // ZIP parsing reads the whole source into memory, so reject an oversized
  // container before allocation. Parsed entry totals are bounded separately.
  const source = await statRuntimePathStrict(sourcePath);
  if (source.size > limits.totalBytes) {
    throw resourceLimited("bytes", limits.totalBytes, source.size);
  }
  return parseZipEntries(await readLocalBytes(sourcePath), limits).map(
    (entry) => entry.name + (entry.directory ? "/" : ""),
  );
}

async function inspectStoredZip(
  sourcePath: string,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
): Promise<StoredZipInspection> {
  const source = await statRuntimePathStrict(sourcePath);
  if (source.size > limits.totalBytes) {
    throw resourceLimited("bytes", limits.totalBytes, source.size);
  }
  const entries = parseZipEntries(await readLocalBytes(sourcePath), limits);
  for (const entry of entries) {
    if (entry.method !== 0 || entry.compressedSize !== entry.uncompressedSize) {
      throw createWorkflowHostError(
        "unsupported_operation",
        "Archive fallback supports stored ZIP entries only",
        { memberOrOperation: "archive.withExtractedZip" },
      );
    }
  }
  return {
    entries,
    files: entries
      .filter((entry) => !entry.directory)
      .map((entry) => entry.name),
    relativePaths: entries.map((entry) => ({
      path: entry.name,
      kind: entry.directory ? "directory" : "file",
    })),
  };
}

async function extractStoredZip(
  inspection: StoredZipInspection,
  rootPath: string,
  control?: WorkflowCallControl,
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
    await writeLocalBytes(target, entry.bytes);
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
    const files: string[] = [];
    const relativePaths: ArchiveExtractionInspection["relativePaths"] = [];
    const names = reader.findEntries(null);
    let enumerated = 0;
    while (names.hasMore()) {
      assertWorkflowCallNotCanceled(control);
      if (++enumerated > limits.entries)
        throw resourceLimited("entries", limits.entries, enumerated);
      const raw = names.getNext();
      const data =
        raw && typeof raw === "object" && "data" in raw
          ? (raw as { data?: unknown }).data
          : raw;
      const name = String(typeof raw === "string" ? raw : data || raw);
      if (!name) continue;
      if (name.length > limits.entryNameLength) {
        throw resourceLimited(
          "path_length",
          limits.entryNameLength,
          name.length,
        );
      }
      const directory = name.endsWith("/");
      const normalized = normalizeWorkflowArchiveEntryName(
        directory ? name.slice(0, -1) : name,
        limits.depth,
      );
      relativePaths.push({
        path: normalized,
        kind: directory ? "directory" : "file",
      });
      if (!directory) files.push(normalized);
    }
    const seen = new Set<string>();
    const portableSeen = new Set<string>();
    for (const entry of relativePaths)
      trackUniqueEntryName(seen, portableSeen, entry.path);
    let totalBytes = 0;
    for (const name of files) {
      assertWorkflowCallNotCanceled(control);
      const entryBytes = Number(reader.getEntry(name)?.realSize);
      if (!Number.isSafeInteger(entryBytes) || entryBytes < 0) {
        throw invalidRequest("invalid_format", "Archive entry size is invalid");
      }
      if (entryBytes > limits.entryBytes) {
        throw resourceLimited("bytes", limits.entryBytes, entryBytes);
      }
      totalBytes += entryBytes;
      if (totalBytes > limits.totalBytes) {
        throw resourceLimited("bytes", limits.totalBytes, totalBytes);
      }
    }
    return { files, relativePaths };
  } finally {
    reader.close();
  }
}

async function extractInGecko(
  sourcePath: string,
  rootPath: string,
  fileNames: string[],
  runtime: NonNullable<ReturnType<typeof resolveGeckoArchiveReaderRuntime>>,
  control?: WorkflowCallControl,
  limits: ResolvedExtractionLimits = resolveExtractionLimits(),
) {
  const reader = runtime.factory.createInstance(runtime.interfaceId);
  reader.open(runtime.file.pathToFile(toRuntimeNativeFsPath(sourcePath)));
  try {
    let totalBytes = 0;
    for (const name of fileNames) {
      assertWorkflowCallNotCanceled(control);
      const target = joinPath(rootPath, ...name.split("/"));
      const parent = dirname(target.replace(/\\/g, "/"));
      if (parent) await ensureDirectory(parent);
      reader.extract(
        name,
        runtime.file.pathToFile(toRuntimeNativeFsPath(target)),
      );
      assertWorkflowCallNotCanceled(control);
      // Archive permissions must not make owned temporary copies undeletable on Windows.
      await setRuntimeFilePermissions(target, 0o600);
      const stat = await measureLocalFile(target);
      if (stat.sizeBytes > limits.entryBytes) {
        throw resourceLimited("bytes", limits.entryBytes, stat.sizeBytes);
      }
      totalBytes += stat.sizeBytes;
      if (totalBytes > limits.totalBytes) {
        throw resourceLimited("bytes", limits.totalBytes, totalBytes);
      }
    }
    return fileNames;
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
            : await inspectStoredZip(compatibleSourcePath, limits);
          return withArchiveTemporaryDirectory(
            {
              category: "workflow-archive-extract",
              relativePaths: inspection.relativePaths,
            },
            async (rootPath) => {
              assertWorkflowCallNotCanceled(control);
              const entries = geckoRuntime
                ? await extractInGecko(
                    compatibleSourcePath,
                    rootPath,
                    inspection.files,
                    geckoRuntime,
                    control,
                    limits,
                  )
                : await extractStoredZip(
                    inspection as StoredZipInspection,
                    rootPath,
                    control,
                  );
              if (entries.length > limits.entries) {
                throw resourceLimited("entries", limits.entries, entries.length);
              }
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
                     ...normalizeWorkflowArchiveEntryName(
                       entryName,
                       limits.depth,
                     ).split("/"),
                  );
                };
                const entrySet = new Set(entries);
                const measureEntries = async (entryNamesInput: string[]) => {
                  requireActive();
                  const entryNames = (entryNamesInput || []).map(
                     (entryName) =>
                       normalizeWorkflowArchiveEntryName(
                         entryName,
                         limits.depth,
                       ),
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
