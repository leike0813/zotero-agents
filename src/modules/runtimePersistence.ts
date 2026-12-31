import { joinPath, normalizeNativeLocalPath } from "../utils/path";
import {
  getParentPath,
  isNonNativeAbsolutePath,
  isWindowsAbsolutePath,
  normalizeAttachmentFilename,
  normalizeWindowsFilesystemPath,
  toExtendedWindowsFilesystemPath,
} from "../platform/path";
import { detectRuntimePlatform } from "../platform/runtimePlatform";
import {
  RuntimeFileIoError,
  readRuntimeFileRangesWithWorker,
} from "./runtimeFileRangeReader";
import {
  RUNTIME_TREE_POLICIES,
  rebaseRuntimeTreeManifest,
  scanRuntimeTreeWithIo,
  type RuntimeTreeManifest,
  type RuntimeTreeScanPolicy,
} from "./runtimeTreeManifest";

export {
  RUNTIME_TREE_POLICIES,
  type RuntimeTreeEntry,
  type RuntimeTreeManifest,
  type RuntimeTreeScanPolicy,
} from "./runtimeTreeManifest";

export const ACP_SKILL_CACHE_DIR = "acp-shared-skill-catalog";
export const ACP_SKILL_CACHE_INDEX = "zotero-skill-catalog.json";

type DynamicImport = (specifier: string) => Promise<any>;

const dynamicImport: DynamicImport = new Function(
  "specifier",
  "return import(specifier)",
) as DynamicImport;

export type RuntimePersistencePaths = {
  root: string;
  runtimeRoot: string;
  dataDir: string;
  piOwnersDir: string;
  synthesisDataRoot: string;
  stateDir: string;
  /** Workflow/plugin runtime database for task rows, ACP/SkillRunner ledgers, and product metadata. */
  stateDbPath: string;
  /** Synthesis repository database for synt_* sidecar/runtime state. */
  synthesisDbPath: string;
  logsDir: string;
  runtimeLogPath: string;
  acpChatRoot: string;
  acpChatWorkspaceDir: string;
  acpChatConversationsDir: string;
  /** Legacy ACP Chat private storage path. New writes use acpChatConversationsDir. */
  legacyAcpChatWorkspacesDir: string;
  acpSkillRunsDir: string;
  workflowProductsDir: string;
  cacheDir: string;
  tmpDir: string;
  sidecarRuntimeRoot: string;
  sidecarRuntimeCurrentDir: string;
  legacyDir: string;
};

export type SynthesisSidecarRuntimePaths = {
  root: string;
  currentDir: string;
  profilesDir: string;
  legacyVersionsDir: string;
  legacyActivePointerPath: string;
  legacyPreviousPointerPath: string;
};

export type SynthesisSidecarLifecyclePaths = {
  profileRoot: string;
  sessionsDir: string;
  sessionRoot: string;
  configPath: string;
  discoveryPath: string;
};

export type ManagedPathDiagnosticCode =
  | "managed_path_invalid"
  | "managed_path_reserved_name"
  | "managed_path_segment_too_long"
  | "managed_relative_path_too_long"
  | "managed_path_case_collision"
  | "managed_absolute_path_long";

export type ManagedPathDiagnostic = {
  code: ManagedPathDiagnosticCode;
  severity: "warning" | "error";
  message: string;
  path_kind?: "managed_relative_path" | "managed_absolute_path";
  relativePath?: string;
  segment?: string;
  limit?: number;
  actual?: number;
  details?: Record<string, unknown>;
};

export type ManagedPathPolicyOptions = {
  pathKind?: "managed_relative_path" | "managed_absolute_path";
  maxSegmentLength?: number;
  maxRelativePathLength?: number;
  absolutePathWarningLength?: number;
  allowedSegmentPattern?: RegExp;
};

export type ManagedRelativePathValidationResult = {
  ok: boolean;
  normalizedPath: string;
  diagnostics: ManagedPathDiagnostic[];
};

export class ManagedPathPolicyError extends Error {
  readonly diagnostics: ManagedPathDiagnostic[];

  readonly code: ManagedPathDiagnosticCode;

  constructor(message: string, diagnostics: ManagedPathDiagnostic[]) {
    super(message);
    this.name = "ManagedPathPolicyError";
    this.diagnostics = diagnostics;
    this.code = diagnostics[0]?.code || "managed_path_invalid";
  }
}

export const MANAGED_PATH_MAX_SEGMENT_LENGTH = 96;
export const MANAGED_RELATIVE_PATH_MAX_LENGTH = 220;
export const MANAGED_TRANSACTION_ID_MAX_LENGTH = 64;

export type RuntimePathPolicy = "native" | "interop";

export class RuntimePathBudgetError extends Error {
  readonly code = "resource_limited";
  constructor(
    readonly details: {
      resource: "path_length" | "path_component_length";
      limit: number;
      observed: number;
      unit: "utf16" | "utf8";
      policy?: RuntimePathPolicy;
      operation?: string;
      pathRole?: "source" | "target" | "staging" | "backup";
    },
  ) {
    super(
      `Filesystem path budget exceeded: ${details.resource} ${details.observed} ${details.unit}, limit ${details.limit}`,
    );
    this.name = "RuntimePathBudgetError";
  }
}

const RUNTIME_PATH_LIMITS = Object.freeze({
  windowsFile: 259,
  windowsDirectory: 247,
  windowsNative: 32767,
  linux: 4095,
  otherPosix: 1023,
  component: 255,
});

function runtimeAbsolutePath(pathRaw: string) {
  const path = normalizeNativeLocalPath(pathRaw);
  if (path.includes("\0") || /^\\(?:\?\?|\\\.)/.test(path))
    throw new TypeError("Invalid filesystem path namespace");
  const absolute = /^(?:[A-Za-z]:[\\/]|[/\\])/.test(path)
    ? path
    : joinPath(getRuntimeCwd(), path);
  return isWindowsAbsolutePath(absolute)
    ? normalizeWindowsFilesystemPath(absolute)
    : absolute;
}

export function assertRuntimePathBudget(
  pathRaw: string,
  kind: "file" | "directory" = "file",
  policy: RuntimePathPolicy = "interop",
): void {
  const absolute = runtimeAbsolutePath(pathRaw);
  const windows =
    isWindowsAbsolutePath(absolute) || detectRuntimePlatform() === "win32";
  const encoder = new TextEncoder();
  const check = (
    observed: number,
    limit: number,
    resource: "path_length" | "path_component_length",
    unit: "utf16" | "utf8",
  ) => {
    if (observed > limit)
      throw new RuntimePathBudgetError({
        resource,
        limit,
        observed,
        unit,
        policy,
      });
  };
  if (!/^(?:[A-Za-z]:[\\/]|[/\\])/.test(absolute)) {
    throw new Error(
      "An absolute filesystem path is required for a safe path budget",
    );
  }
  if (windows && policy === "native") {
    const native = isWindowsAbsolutePath(absolute)
      ? toExtendedWindowsFilesystemPath(absolute)
      : absolute;
    check(
      native.length + 1,
      RUNTIME_PATH_LIMITS.windowsNative,
      "path_length",
      "utf16",
    );
  } else if (windows) {
    check(
      absolute.length,
      kind === "directory"
        ? RUNTIME_PATH_LIMITS.windowsDirectory
        : RUNTIME_PATH_LIMITS.windowsFile,
      "path_length",
      "utf16",
    );
    if (kind === "file") {
      check(
        getParentPath(absolute).length,
        RUNTIME_PATH_LIMITS.windowsDirectory,
        "path_length",
        "utf16",
      );
    }
  } else {
    check(
      encoder.encode(absolute).byteLength,
      detectRuntimePlatform() === "linux"
        ? RUNTIME_PATH_LIMITS.linux
        : RUNTIME_PATH_LIMITS.otherPosix,
      "path_length",
      "utf8",
    );
  }
  for (const segment of absolute.replace(/\\/g, "/").split("/")) {
    if (!segment || /^[A-Za-z]:$/.test(segment)) continue;
    if (windows)
      check(
        segment.length,
        RUNTIME_PATH_LIMITS.component,
        "path_component_length",
        "utf16",
      );
    else
      check(
        encoder.encode(segment).byteLength,
        RUNTIME_PATH_LIMITS.component,
        "path_component_length",
        "utf8",
      );
  }
}

export function toRuntimeNativeFsPath(pathRaw: string): string {
  const path = runtimeAbsolutePath(pathRaw);
  assertNativeRuntimeFsPath(path, "access native runtime path");
  if (detectRuntimePlatform() !== "win32" || !isWindowsAbsolutePath(path))
    return path;
  const runtime = globalThis as {
    PathUtils?: { toExtendedWindowsPath?: (path: string) => string };
    process?: { platform?: string };
  };
  const convert = runtime.PathUtils?.toExtendedWindowsPath;
  if (typeof convert === "function")
    return convert.call(
      runtime.PathUtils,
      normalizeWindowsFilesystemPath(path),
    );
  if (
    runtime.process?.platform === "win32" &&
    path.length > RUNTIME_PATH_LIMITS.windowsDirectory
  )
    return toExtendedWindowsFilesystemPath(path);
  assertRuntimePathBudget(path);
  return path;
}

export function normalizeRuntimeOutputFilename(
  directory: string,
  name: string,
): string {
  assertRuntimePathBudget(directory, "directory");
  const prefix = runtimeAbsolutePath(joinPath(directory, "_")).slice(0, -1);
  const windows =
    isWindowsAbsolutePath(prefix) || detectRuntimePlatform() === "win32";
  const encoder = new TextEncoder();
  const available = windows
    ? RUNTIME_PATH_LIMITS.windowsFile - prefix.length
    : (detectRuntimePlatform() === "linux"
        ? RUNTIME_PATH_LIMITS.linux
        : RUNTIME_PATH_LIMITS.otherPosix) - encoder.encode(prefix).byteLength;
  let filename: string;
  try {
    filename = normalizeAttachmentFilename(name, Math.min(180, available));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new RuntimePathBudgetError({
      resource: "path_length",
      limit: Math.max(0, available),
      observed: encoder.encode(normalizeAttachmentFilename(name)).byteLength,
      unit: "utf8",
    });
  }
  assertRuntimePathBudget(joinPath(directory, filename));
  return filename;
}

export async function ensureRuntimeDirectoryExclusive(
  pathRaw: string,
): Promise<void> {
  const path = normalizeNativeLocalPath(pathRaw);
  assertRuntimePathBudget(path, "directory", "native");
  assertNativeRuntimeFsPath(path, "reserve runtime directory");
  const runtime = globalThis as {
    IOUtils?: {
      makeDirectory?: (path: string, options: unknown) => Promise<void>;
    };
    OS?: {
      File?: { makeDir?: (path: string, options: unknown) => Promise<void> };
    };
    Zotero?: {
      File?: {
        pathToFile?: (path: string) => {
          create(type: number, permissions: number): void;
        };
      };
    };
    Components?: { interfaces?: { nsIFile?: { DIRECTORY_TYPE?: number } } };
  };
  try {
    if (runtime.IOUtils?.makeDirectory) {
      await runtime.IOUtils.makeDirectory(toRuntimeNativeFsPath(path), {
        createAncestors: false,
        ignoreExisting: false,
      });
    } else if (runtime.OS?.File?.makeDir) {
      await runtime.OS.File.makeDir(toRuntimeNativeFsPath(path), {
        ignoreExisting: false,
      });
    } else {
      const fs = await tryNodeFs();
      if (fs) {
        assertNodeRuntimeFsPath(path, "reserve runtime directory");
        await fs.mkdir(path);
      } else {
        const file = runtime.Zotero?.File?.pathToFile?.(
          toRuntimeNativeFsPath(path),
        );
        if (!file)
          throw new Error("No exclusive directory creation API is available");
        file.create(
          runtime.Components?.interfaces?.nsIFile?.DIRECTORY_TYPE ?? 1,
          0o700,
        );
      }
    }
  } catch (error) {
    if (await runtimePathExists(path)) {
      throw Object.assign(new Error("Runtime directory is already reserved"), {
        code: "conflict",
        details: { reason: "ambiguous_state" },
      });
    }
    throw error;
  }
}

let runtimeTemporarySequence = 0;

export async function createRuntimeTemporarySiblingDirectory(
  targetPath: string,
): Promise<string> {
  assertRuntimePathBudget(targetPath, "file", "native");
  const parent = getParentPath(targetPath) || ".";
  assertRuntimePathBudget(parent, "directory", "native");
  for (let attempt = 0; attempt < 8; attempt++) {
    runtimeTemporarySequence = (runtimeTemporarySequence + 1) >>> 0;
    const directory = joinPath(
      parent,
      `.zs-${Date.now().toString(36)}-${runtimeTemporarySequence.toString(36)}`,
    );
    assertRuntimePathBudget(directory, "directory", "native");
    await ensureRuntimeDirectoryStrict(parent);
    try {
      await ensureRuntimeDirectoryExclusive(directory);
      return directory;
    } catch (error) {
      if (
        !(
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "conflict"
        )
      )
        throw error;
    }
  }
  throw new Error("Cannot reserve a unique runtime directory");
}

const DEFAULT_MANAGED_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const WINDOWS_RESERVED_BASENAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

const INTERNAL_APP_DIR_NAME = "zotero-agents";
const LEGACY_APP_DIR_NAME = "zotero-skills";
const SQLITE_FILE_NAME = "zotero-agents.db";
const SYNTHESIS_SQLITE_FILE_NAME = "synthesis.db";
const LEGACY_SQLITE_FILE_NAME = "zotero-skills.db";
const RUNTIME_LOG_FILE_NAME = "runtime-logs.json";
const PLUGIN_PREFS_PREFIX = "extensions.zotero.zotero-skills";
export const RUNTIME_APPEND_CHUNK_CODE_UNITS = 256 * 1024;
export const RUNTIME_TEXT_SCAN_CHUNK_BYTES = 256 * 1024;

const runtimeAppendQueues = new Map<string, Promise<void>>();

let temporaryOwners = 0;
let temporaryCleanupActive = false;

function temporaryInUseError() {
  return Object.assign(
    new Error(
      "Temporary files are in use; retry after attachment work finishes",
    ),
    {
      code: "runtime_temporary_in_use",
    },
  );
}

export function acquireRuntimeTemporaryOwnership(): () => void {
  if (temporaryCleanupActive) throw temporaryInUseError();
  temporaryOwners += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    temporaryOwners -= 1;
  };
}

export async function withRuntimeTemporaryCleanup<T>(
  work: () => Promise<T>,
): Promise<T> {
  if (temporaryOwners || temporaryCleanupActive) throw temporaryInUseError();
  temporaryCleanupActive = true;
  try {
    return await work();
  } finally {
    temporaryCleanupActive = false;
  }
}

export function runtimeTemporaryFilename(
  name: string,
  ordinal: number,
): string {
  if (!Number.isSafeInteger(ordinal) || ordinal < 1)
    throw new TypeError("A positive temporary file ordinal is required");
  const extension = /\.([A-Za-z0-9]{1,16})$/.exec(name)?.[1] || "bin";
  return `f${ordinal.toString(36)}.${extension}`;
}

export type RuntimeTemporaryDirectory = {
  path: string;
  cleanup(): Promise<void>;
  cleanupEmpty(): Promise<void>;
  release(): void;
};

function runtimeCompatibilityTemporaryParents(): string[] {
  return Array.from(
    new Set(
      [
        resolveRuntimeTemporaryDirectory(),
        readEnv("TEMP"),
        readEnv("TMP"),
        readEnv("TMPDIR"),
      ]
        .filter(Boolean)
        .map((root) => joinPath(root, ".zs-t")),
    ),
  );
}

function runtimeTemporaryOwner(root = getRuntimePersistencePaths().root) {
  const absolute = runtimeAbsolutePath(root);
  return isWindowsAbsolutePath(absolute) ? absolute.toLowerCase() : absolute;
}

export async function getRuntimeTemporaryRoots(
  root?: string,
): Promise<string[]> {
  const roots = [getRuntimePersistencePaths(root).tmpDir];
  const owner = runtimeTemporaryOwner(root);
  for (const parent of runtimeCompatibilityTemporaryParents()) {
    const children = await listRuntimeChildren(parent);
    for (const directory of children) {
      const stat = await statRuntimePathInternal(directory, true, false);
      if (!stat.isDir || stat.isSymlink) continue;
      const markerPath = joinPath(directory, ".owner.json");
      const markerStat = await statRuntimePathInternal(
        markerPath,
        false,
        false,
      );
      if (
        !markerStat.exists ||
        markerStat.isDir ||
        markerStat.isSymlink ||
        markerStat.size > 256 * 1024
      )
        continue;
      const marker = await readRuntimeTextFile(markerPath);
      try {
        const value = JSON.parse(marker);
        if (
          value.schema === "runtime-compatibility-temp.v1" &&
          value.owner === owner
        )
          roots.push(directory);
      } catch {
        /* Unowned directories are not admitted to cleanup. */
      }
    }
  }
  return roots;
}

export async function reserveRuntimeTemporaryDirectory(args: {
  category: string;
  rootPath?: string;
  relativePaths?: Array<{ path: string; kind?: "file" | "directory" }>;
  policy?: RuntimePathPolicy;
}): Promise<RuntimeTemporaryDirectory> {
  const policy = args.policy || "interop";
  const relativePaths = args.relativePaths || [];
  for (const entry of relativePaths) {
    const parts = entry.path.replace(/\\/g, "/").split("/");
    if (
      !entry.path ||
      /^(?:[A-Za-z]:|[/\\])/.test(entry.path) ||
      parts.some((part) => !part || part === "." || part === "..")
    )
      throw new TypeError(
        "Temporary destinations must be relative child paths",
      );
  }
  const category = assertManagedRelativePath(args.category);
  const preferred =
    args.rootPath || joinPath(getRuntimePersistencePaths().tmpDir, category);
  const release = acquireRuntimeTemporaryOwnership();
  try {
    const parents = [
      preferred,
      ...(policy === "interop" ? runtimeCompatibilityTemporaryParents() : []),
    ];
    let lastBudgetError: RuntimePathBudgetError | undefined;
    for (const parent of Array.from(new Set(parents))) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const token = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
        const directory = joinPath(parent, token);
        try {
          assertRuntimePathBudget(directory, "directory", policy);
          assertRuntimePathBudget(
            joinPath(directory, "f".repeat(48)),
            "file",
            policy,
          );
          for (const entry of relativePaths)
            assertRuntimePathBudget(
              joinPath(directory, entry.path),
              entry.kind || "file",
              policy,
            );
        } catch (error) {
          if (!(error instanceof RuntimePathBudgetError)) throw error;
          lastBudgetError = error;
          break;
        }
        await ensureRuntimeDirectoryStrict(parent);
        try {
          await ensureRuntimeDirectoryExclusive(directory);
        } catch (error) {
          if ((error as { code?: string }).code === "conflict") continue;
          throw error;
        }
        const fallback = parent !== preferred;
        try {
          if (fallback)
            await writeRuntimeTextFileStrict(
              joinPath(directory, ".owner.json"),
              JSON.stringify({
                schema: "runtime-compatibility-temp.v1",
                owner: runtimeTemporaryOwner(),
              }),
            );
        } catch (error) {
          await removeRuntimePath(directory).catch(() => false);
          throw error;
        }
        let cleaned = false;
        return {
          path: directory,
          release,
          async cleanup() {
            if (cleaned) return;
            if (await runtimePathExistsStrict(directory)) {
              if (!(await removeRuntimePath(directory)))
                throw new Error("Temporary directory cleanup did not complete");
            }
            cleaned = true;
            release();
          },
          async cleanupEmpty() {
            try {
              if (!(await runtimePathExistsStrict(directory))) return;
              if ((await listRuntimeChildrenStrict(directory)).length) return;
              cleaned = await removeRuntimePathWithoutRecursion(
                directory,
                "directory",
              );
            } finally {
              release();
            }
          },
        };
      }
    }
    if (lastBudgetError) throw lastBudgetError;
    throw Object.assign(
      new Error("Cannot reserve a unique runtime temporary directory"),
      {
        code: "conflict",
        details: { reason: "ambiguous_state" },
      },
    );
  } catch (error) {
    release();
    throw error;
  }
}

function normalizeString(value: unknown) {
  const text = String(value || "").trim();
  return /^\\\\\?\\(?:[A-Za-z]:\\|UNC\\)/i.test(text)
    ? normalizeWindowsFilesystemPath(text)
    : text;
}

function normalizeSlashes(path: string) {
  return normalizeString(path).replace(/\\/g, "/");
}

function isAbsolutePathLike(path: string) {
  return (
    /^(?:[A-Za-z]:)?\//.test(path) ||
    /^[A-Za-z]:\//.test(path) ||
    /^[A-Za-z]:/.test(path) ||
    /^[A-Za-z]:$/.test(path) ||
    /^\/\//.test(path)
  );
}

function assertNativeRuntimeFsPath(
  path: string,
  operation: string,
  platform?: string,
  pathRole?: "source" | "target" | "staging" | "backup",
) {
  try {
    assertRuntimePathBudget(path, "file", "native");
  } catch (error) {
    if (error instanceof RuntimePathBudgetError) {
      error.details.operation = operation;
      error.details.pathRole = pathRole;
    }
    throw error;
  }
  if (!isNonNativeAbsolutePath(path, platform)) {
    return;
  }
  throw new Error(
    `Refusing to ${operation} non-native absolute path on this platform: ${path}`,
  );
}

function assertNodeRuntimeFsPath(path: string, operation: string) {
  const nodePlatform = normalizeString(
    (globalThis as { process?: { platform?: unknown } }).process?.platform,
  ).toLowerCase();
  if (
    nodePlatform === "win32" ||
    nodePlatform === "darwin" ||
    nodePlatform === "linux"
  ) {
    assertNativeRuntimeFsPath(path, operation, nodePlatform);
    return;
  }
  assertNativeRuntimeFsPath(path, operation);
}

function createManagedPathDiagnostic(args: ManagedPathDiagnostic) {
  return args;
}

function reservedBaseName(segment: string) {
  const baseNamePart = segment.split(".")[0]?.toUpperCase() || "";
  return WINDOWS_RESERVED_BASENAMES.has(baseNamePart);
}

export function validateManagedRelativePath(
  value: unknown,
  options: ManagedPathPolicyOptions = {},
): ManagedRelativePathValidationResult {
  const maxSegmentLength =
    options.maxSegmentLength || MANAGED_PATH_MAX_SEGMENT_LENGTH;
  const maxRelativePathLength =
    options.maxRelativePathLength || MANAGED_RELATIVE_PATH_MAX_LENGTH;
  const allowedSegmentPattern =
    options.allowedSegmentPattern || DEFAULT_MANAGED_SEGMENT_PATTERN;
  const input = normalizeSlashes(String(value ?? ""));
  const diagnostics: ManagedPathDiagnostic[] = [];

  if (!input) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_path_invalid",
        severity: "error",
        message: "Managed relative path must be non-empty.",
        path_kind: "managed_relative_path",
      }),
    );
    return { ok: false, normalizedPath: "", diagnostics };
  }
  if (isAbsolutePathLike(input)) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_path_invalid",
        severity: "error",
        message: "Managed relative path must not be absolute.",
        path_kind: "managed_relative_path",
        relativePath: input,
      }),
    );
  }

  const rawParts = input.split("/");
  const parts = rawParts.filter(Boolean);
  const normalizedPath = parts.join("/");
  if (
    parts.length === 0 ||
    rawParts.some((part, index) => part === "" && index > 0)
  ) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_path_invalid",
        severity: "error",
        message: "Managed relative path contains empty segments.",
        path_kind: "managed_relative_path",
        relativePath: input,
      }),
    );
  }
  if (parts.some((part) => part === "." || part === "..")) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_path_invalid",
        severity: "error",
        message: "Managed relative path must not traverse directories.",
        path_kind: "managed_relative_path",
        relativePath: normalizedPath,
      }),
    );
  }
  if (normalizedPath.length > maxRelativePathLength) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_relative_path_too_long",
        severity: "error",
        message: "Managed relative path exceeds the configured budget.",
        path_kind: "managed_relative_path",
        relativePath: normalizedPath,
        limit: maxRelativePathLength,
        actual: normalizedPath.length,
      }),
    );
  }

  for (const segment of parts) {
    if (segment.length > maxSegmentLength) {
      diagnostics.push(
        createManagedPathDiagnostic({
          code: "managed_path_segment_too_long",
          severity: "error",
          message: "Managed path segment exceeds the configured budget.",
          path_kind: "managed_relative_path",
          relativePath: normalizedPath,
          segment,
          limit: maxSegmentLength,
          actual: segment.length,
        }),
      );
    }
    if (reservedBaseName(segment)) {
      diagnostics.push(
        createManagedPathDiagnostic({
          code: "managed_path_reserved_name",
          severity: "error",
          message: "Managed path segment uses a reserved device name.",
          path_kind: "managed_relative_path",
          relativePath: normalizedPath,
          segment,
        }),
      );
    }
    if (/[. ]$/.test(segment)) {
      diagnostics.push(
        createManagedPathDiagnostic({
          code: "managed_path_invalid",
          severity: "error",
          message: "Managed path segment must not end with a dot or space.",
          path_kind: "managed_relative_path",
          relativePath: normalizedPath,
          segment,
        }),
      );
    }
    if (!allowedSegmentPattern.test(segment)) {
      diagnostics.push(
        createManagedPathDiagnostic({
          code: "managed_path_invalid",
          severity: "error",
          message: "Managed path segment contains unsupported characters.",
          path_kind: "managed_relative_path",
          relativePath: normalizedPath,
          segment,
        }),
      );
    }
  }

  return {
    ok: !diagnostics.some((entry) => entry.severity === "error"),
    normalizedPath,
    diagnostics,
  };
}

export function assertManagedRelativePath(
  value: unknown,
  options: ManagedPathPolicyOptions = {},
) {
  const result = validateManagedRelativePath(value, options);
  if (!result.ok) {
    throw new ManagedPathPolicyError(
      result.diagnostics[0]?.message || "Managed relative path is invalid.",
      result.diagnostics,
    );
  }
  return result.normalizedPath;
}

export function validateManagedRelativePathSet(
  values: unknown[],
  options: ManagedPathPolicyOptions = {},
) {
  const diagnostics: ManagedPathDiagnostic[] = [];
  const normalizedPaths: string[] = [];
  const byDirectoryAndName = new Map<string, string>();
  for (const value of values) {
    const result = validateManagedRelativePath(value, options);
    diagnostics.push(...result.diagnostics);
    if (!result.normalizedPath) {
      continue;
    }
    normalizedPaths.push(result.normalizedPath);
    const index = result.normalizedPath.lastIndexOf("/");
    const directory = index >= 0 ? result.normalizedPath.slice(0, index) : "";
    const name =
      index >= 0
        ? result.normalizedPath.slice(index + 1)
        : result.normalizedPath;
    const key = `${directory.toLowerCase()}/${name.toLowerCase()}`;
    const existing = byDirectoryAndName.get(key);
    if (existing && existing !== result.normalizedPath) {
      diagnostics.push(
        createManagedPathDiagnostic({
          code: "managed_path_case_collision",
          severity: "error",
          message: "Managed paths collide on case-insensitive filesystems.",
          path_kind: "managed_relative_path",
          relativePath: result.normalizedPath,
          details: { existing },
        }),
      );
    } else {
      byDirectoryAndName.set(key, result.normalizedPath);
    }
  }
  return {
    ok: !diagnostics.some((entry) => entry.severity === "error"),
    normalizedPaths,
    diagnostics,
  };
}

export function validateManagedAbsolutePath(
  value: unknown,
  options: ManagedPathPolicyOptions = {},
) {
  const input = normalizeString(value);
  const platform = getPlatform();
  const warningLength =
    options.absolutePathWarningLength || (platform === "win32" ? 240 : 900);
  const diagnostics: ManagedPathDiagnostic[] = [];
  if (input && input.length > warningLength) {
    diagnostics.push(
      createManagedPathDiagnostic({
        code: "managed_absolute_path_long",
        severity: "warning",
        message: "Managed absolute path is longer than the platform guidance.",
        path_kind: "managed_absolute_path",
        limit: warningLength,
        actual: input.length,
      }),
    );
  }
  return {
    ok: true,
    normalizedPath: input,
    diagnostics,
  };
}

function baseName(pathRaw: string) {
  const normalized = normalizeSlashes(pathRaw).replace(/\/+$/g, "");
  const index = normalized.lastIndexOf("/");
  return index >= 0 ? normalized.slice(index + 1) : normalized;
}

function getRuntimeCwd() {
  const runtime = globalThis as { process?: { cwd?: () => string } };
  return normalizeString(runtime.process?.cwd?.()) || ".";
}

function readEnv(key: string) {
  const runtime = globalThis as {
    process?: { env?: Record<string, string | undefined> };
    Services?: { env?: { get?: (name: string) => string } };
  };
  const fromProcess = normalizeString(runtime.process?.env?.[key]);
  if (fromProcess) {
    return fromProcess;
  }
  try {
    const fromServices = normalizeString(runtime.Services?.env?.get?.(key));
    if (fromServices) {
      return fromServices;
    }
  } catch {
    return "";
  }
  return "";
}

function readPluginPref(key: string) {
  const runtime = globalThis as {
    Zotero?: { Prefs?: { get?: (name: string, global?: boolean) => unknown } };
  };
  try {
    return normalizeString(
      runtime.Zotero?.Prefs?.get?.(`${PLUGIN_PREFS_PREFIX}.${key}`, true),
    );
  } catch {
    return "";
  }
}

function getPlatform() {
  const runtime = globalThis as {
    process?: { platform?: string };
    Services?: { appinfo?: { OS?: string } };
  };
  const nodePlatform = normalizeString(runtime.process?.platform).toLowerCase();
  if (nodePlatform) {
    return nodePlatform;
  }
  const os = normalizeString(runtime.Services?.appinfo?.OS).toLowerCase();
  if (os.includes("win")) {
    return "win32";
  }
  if (os.includes("darwin") || os.includes("mac")) {
    return "darwin";
  }
  return os || "";
}

function resolvePlatformDataRoot() {
  const override = readEnv("ZOTERO_SKILLS_RUNTIME_ROOT");
  if (override) {
    return override;
  }
  const prefOverride = readPluginPref("runtimeRoot");
  if (prefOverride) {
    return prefOverride;
  }

  const zoteroDataDir = normalizeString(
    (globalThis as { Zotero?: { DataDirectory?: { dir?: string } } }).Zotero
      ?.DataDirectory?.dir,
  );
  if (zoteroDataDir) {
    return joinPath(zoteroDataDir, INTERNAL_APP_DIR_NAME);
  }

  const tempRoot =
    readEnv("TMPDIR") || readEnv("TEMP") || readEnv("TMP") || readEnv("Temp");
  if (tempRoot) {
    return joinPath(tempRoot, INTERNAL_APP_DIR_NAME);
  }

  return joinPath(getRuntimeCwd(), ".zotero-agents");
}

export function resolveRuntimePersistenceRoot() {
  return resolvePlatformDataRoot();
}

export function resolveRuntimeTemporaryDirectory() {
  const runtime = globalThis as {
    PathUtils?: { tempDir?: unknown };
    Zotero?: { getTempDirectory?: () => { path?: unknown } | null };
  };
  const pathUtilsTempDir = normalizeString(runtime.PathUtils?.tempDir);
  if (pathUtilsTempDir) {
    return normalizeRuntimeFsPath(pathUtilsTempDir);
  }
  try {
    const zoteroTempDir = normalizeString(
      runtime.Zotero?.getTempDirectory?.()?.path,
    );
    if (zoteroTempDir) {
      return normalizeRuntimeFsPath(zoteroTempDir);
    }
  } catch {
    // Fall through to environment and managed runtime candidates.
  }
  const environmentTempDir =
    readEnv("TMPDIR") || readEnv("TEMP") || readEnv("TMP") || readEnv("Temp");
  return normalizeRuntimeFsPath(
    environmentTempDir || getRuntimePersistencePaths().tmpDir,
  );
}

export function getSynthesisSidecarRuntimePaths(
  runtimeRootRaw: string,
): SynthesisSidecarRuntimePaths {
  const runtimeRoot = normalizeString(runtimeRootRaw);
  if (!runtimeRoot) {
    throw new Error("Synthesis sidecar runtime root is missing");
  }
  const root = joinPath(runtimeRoot, "synthesis", "service-runtime");
  return {
    root,
    currentDir: joinPath(root, "current"),
    profilesDir: joinPath(root, "profiles"),
    legacyVersionsDir: joinPath(root, "versions"),
    legacyActivePointerPath: joinPath(root, "active.json"),
    legacyPreviousPointerPath: joinPath(root, "previous.json"),
  };
}

function assertLifecycleId(valueRaw: string, label: string) {
  const value = normalizeString(valueRaw);
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
    throw new Error(`Synthesis sidecar ${label} is invalid`);
  }
  return value;
}

export function getSynthesisSidecarLifecyclePaths(args: {
  runtimeRoot: string;
  profileId: string;
  supervisorInstanceId: string;
}): SynthesisSidecarLifecyclePaths {
  const runtime = getSynthesisSidecarRuntimePaths(args.runtimeRoot);
  const profileId = assertLifecycleId(args.profileId, "profile id");
  const supervisorInstanceId = assertLifecycleId(
    args.supervisorInstanceId,
    "supervisor instance id",
  );
  const profileRoot = joinPath(runtime.profilesDir, profileId);
  const sessionsDir = joinPath(profileRoot, "sessions");
  const sessionRoot = joinPath(sessionsDir, supervisorInstanceId);
  return {
    profileRoot,
    sessionsDir,
    sessionRoot,
    configPath: joinPath(sessionRoot, "config.json"),
    discoveryPath: joinPath(sessionRoot, "discovery.json"),
  };
}

export function getRuntimePersistencePaths(
  rootRaw?: string,
): RuntimePersistencePaths {
  const root = normalizeString(rootRaw) || resolveRuntimePersistenceRoot();
  const runtimeRoot = joinPath(root, "runtime");
  const dataDir = joinPath(root, "data");
  const stateDir = joinPath(root, "state");
  const logsDir = joinPath(runtimeRoot, "logs");
  const acpChatRoot = joinPath(runtimeRoot, "acp", "chat");
  const sidecarRuntime = getSynthesisSidecarRuntimePaths(runtimeRoot);
  return {
    root,
    runtimeRoot,
    dataDir,
    piOwnersDir: joinPath(dataDir, "pi", "owners"),
    synthesisDataRoot: joinPath(dataDir, "synthesis"),
    stateDir,
    stateDbPath: joinPath(stateDir, SQLITE_FILE_NAME),
    synthesisDbPath: joinPath(stateDir, SYNTHESIS_SQLITE_FILE_NAME),
    logsDir,
    runtimeLogPath: joinPath(logsDir, RUNTIME_LOG_FILE_NAME),
    acpChatRoot,
    acpChatWorkspaceDir: joinPath(acpChatRoot, "workspace"),
    acpChatConversationsDir: joinPath(acpChatRoot, "conversations"),
    legacyAcpChatWorkspacesDir: joinPath(acpChatRoot, "workspaces"),
    acpSkillRunsDir: joinPath(runtimeRoot, "acp", "skill-runs"),
    workflowProductsDir: joinPath(runtimeRoot, "workflow-products"),
    cacheDir: joinPath(runtimeRoot, "cache"),
    tmpDir: joinPath(runtimeRoot, "tmp"),
    sidecarRuntimeRoot: sidecarRuntime.root,
    sidecarRuntimeCurrentDir: sidecarRuntime.currentDir,
    legacyDir: joinPath(root, "legacy"),
  };
}

export function resolveLegacyZoteroPluginDataRoot() {
  const runtime = globalThis as {
    Zotero?: { DataDirectory?: { dir?: string } };
    process?: { cwd?: () => string };
  };
  const dataDir = normalizeString(runtime.Zotero?.DataDirectory?.dir);
  if (dataDir) {
    return dataDir;
  }
  return joinPath(getRuntimeCwd(), ".zotero-skills-runtime");
}

export function getLegacyPluginStateDatabasePath() {
  return joinPath(
    resolveLegacyZoteroPluginDataRoot(),
    LEGACY_APP_DIR_NAME,
    "state",
    LEGACY_SQLITE_FILE_NAME,
  );
}

export function getLegacyRuntimeRootPath() {
  const dataRoot = resolveLegacyZoteroPluginDataRoot();
  return joinPath(dataRoot, LEGACY_APP_DIR_NAME);
}

export function getLegacyAcpRootPath() {
  const dataRoot = resolveLegacyZoteroPluginDataRoot();
  const normalizedRoot = normalizeSlashes(dataRoot);
  if (
    normalizedRoot.endsWith("/.zotero-skills-runtime") ||
    normalizedRoot.endsWith(".zotero-skills-runtime")
  ) {
    return joinPath(dataRoot, "acp");
  }
  return joinPath(dataRoot, "zotero-skills", "acp");
}

export function getLegacyAcpSkillRunnerRootPath() {
  return joinPath(getRuntimeCwd(), ".zotero-skills-runtime", "acp-skillrunner");
}

async function tryNodeFs() {
  const runtime = globalThis as { process?: unknown };
  if (!runtime.process) {
    return null;
  }
  try {
    return await dynamicImport("fs/promises");
  } catch {
    return null;
  }
}

/** Rejects unresolved links instead of allowing a lexical workspace check to authorize another file. */
export async function resolveRuntimePathIdentity(args: {
  root: string;
  path: string;
  allowMissing?: boolean;
}): Promise<{ path: string; exists: boolean; canonicalKey: string }> {
  const root = normalizeNativeLocalPath(args.root);
  const input = normalizeNativeLocalPath(args.path);
  if (
    !root ||
    !input ||
    !isAbsolutePathLike(root) ||
    isNonNativeAbsolutePath(root)
  )
    throw new Error("pi_path_invalid");
  const normalizedRoot = root.replace(/[\\/]+$/, "");
  const rootForComparison = normalizedRoot.replace(/\\/g, "/");
  const inputForComparison = input.replace(/\\/g, "/");
  const windows = detectRuntimePlatform() === "win32";
  const comparedRoot = windows
    ? rootForComparison.toLowerCase()
    : rootForComparison;
  const comparedInput = windows
    ? inputForComparison.toLowerCase()
    : inputForComparison;
  const absolute = /^(?:[A-Za-z]:)?\//.test(inputForComparison);
  const relative = absolute
    ? comparedInput.startsWith(`${comparedRoot}/`)
      ? inputForComparison.slice(rootForComparison.length + 1)
      : comparedInput === comparedRoot
        ? ""
        : null
    : inputForComparison;
  if (
    relative === null ||
    (relative && relative.split("/").some((s) => s === ".." || s === "." || !s))
  )
    throw new Error("pi_path_outside_workspace");
  const parts = relative ? relative.split("/") : [];
  const fs = await tryNodeFs();
  if (fs?.realpath && fs?.lstat) {
    const canonicalRoot = await fs.realpath(normalizedRoot);
    let path = canonicalRoot;
    let exists = true;
    for (const part of parts) {
      path = joinPath(path, part);
      if (!exists) continue;
      try {
        const info = await fs.lstat(path);
        if (info.isSymbolicLink()) throw new Error("pi_path_link_unverified");
      } catch (error) {
        if ((error as { code?: string }).code !== "ENOENT") throw error;
        exists = false;
      }
    }
    if (!exists && !args.allowMissing) throw new Error("pi_path_missing");
    return {
      path,
      exists,
      canonicalKey:
        windows || detectRuntimePlatform() === "darwin"
          ? path.toLowerCase()
          : path,
    };
  }
  const runtime = globalThis as {
    ChromeUtils?: { importESModule?: (url: string) => { ctypes?: any } };
    Components?: {
      classes?: Record<string, { createInstance: (iface: unknown) => any }>;
      interfaces?: { nsIFile?: unknown };
    };
  };
  const file = runtime.Components?.classes?.[
    "@mozilla.org/file/local;1"
  ]?.createInstance(runtime.Components.interfaces?.nsIFile);
  if (!file?.initWithPath || !file?.normalize || !file?.append)
    throw new Error("pi_path_inspection_unavailable");
  file.initWithPath(normalizedRoot);
  file.normalize();
  if (!file.exists() || !file.isDirectory()) throw new Error("pi_path_missing");
  let windowsLibrary:
    | {
        close: () => void;
        declare: (...args: unknown[]) => (path: string) => unknown;
      }
    | undefined;
  let windowsAttributes:
    | ((path: string) => { attributes: number; error: number })
    | undefined;
  if (windows) {
    try {
      const ctypes = runtime.ChromeUtils?.importESModule?.(
        "resource://gre/modules/ctypes.sys.mjs",
      ).ctypes;
      windowsLibrary = ctypes.open("kernel32.dll");
      const getAttributes = windowsLibrary!.declare(
        "GetFileAttributesW",
        ctypes.winapi_abi,
        ctypes.uint32_t,
        ctypes.jschar.ptr,
      );
      windowsAttributes = (path) => ({
        attributes: Number(getAttributes(path)),
        error: Number(ctypes.winLastError),
      });
    } catch {
      windowsLibrary?.close();
      throw new Error("pi_path_inspection_unavailable");
    }
  }
  function rejectLink(candidate: any) {
    if (windows) {
      let result: { attributes: number; error: number };
      try {
        result = windowsAttributes!(candidate.path);
      } catch {
        throw new Error("pi_path_inspection_unavailable");
      }
      if (result.attributes === 0xffffffff) {
        if (result.error === 2 || result.error === 3) return false;
        throw new Error("pi_path_inspection_unavailable");
      }
      if (!Number.isInteger(result.attributes))
        throw new Error("pi_path_inspection_unavailable");
      // GetFileAttributesW exposes reparse points that nsIFile.isSymlink misses.
      if (result.attributes & 0x400) throw new Error("pi_path_link_unverified");
      return true;
    } else {
      try {
        if (candidate.isSymlink()) throw new Error("pi_path_link_unverified");
      } catch (error) {
        if (String(error).includes("pi_path_link_unverified")) throw error;
        try {
          if (!candidate.exists()) return false;
        } catch {
          /* Existing paths still need a link proof. */
        }
        throw new Error("pi_path_inspection_unavailable");
      }
      try {
        return candidate.exists();
      } catch {
        throw new Error("pi_path_inspection_unavailable");
      }
    }
  }
  try {
    if (windows) {
      let ancestor = file;
      while (ancestor) {
        if (!rejectLink(ancestor))
          throw new Error("pi_path_inspection_unavailable");
        const parent = ancestor.parent;
        if (!parent || parent.path === ancestor.path) break;
        ancestor = parent;
      }
    } else rejectLink(file);
    let exists = true;
    for (const part of parts) {
      file.append(part);
      if (!exists) continue;
      exists = rejectLink(file);
    }
    if (!exists && !args.allowMissing) throw new Error("pi_path_missing");
    const path = file.path as string;
    return {
      path,
      exists,
      canonicalKey:
        windows || detectRuntimePlatform() === "darwin"
          ? path.toLowerCase()
          : path,
    };
  } finally {
    windowsLibrary?.close();
  }
}

function normalizeRuntimeFsPath(pathRaw: string) {
  return normalizeNativeLocalPath(normalizeString(pathRaw));
}

export async function runtimePathExists(pathRaw: string) {
  const path = normalizeString(pathRaw);
  if (!path) {
    return false;
  }
  const runtime = globalThis as {
    IOUtils?: { exists?: (path: string) => Promise<boolean> };
    OS?: { File?: { exists?: (path: string) => Promise<boolean> } };
  };
  if (typeof runtime.IOUtils?.exists === "function") {
    try {
      return await runtime.IOUtils.exists(toRuntimeNativeFsPath(path));
    } catch {
      return false;
    }
  }
  if (typeof runtime.OS?.File?.exists === "function") {
    try {
      return await runtime.OS.File.exists(toRuntimeNativeFsPath(path));
    } catch {
      return false;
    }
  }
  if (isNonNativeAbsolutePath(path)) {
    return false;
  }
  const fs = await tryNodeFs();
  if (fs) {
    try {
      await fs.access(path);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function ensureRuntimeDirectoryInternal(
  pathRaw: string,
  surfaceErrors: boolean,
) {
  const path = normalizeRuntimeFsPath(pathRaw);
  if (!path) {
    if (surfaceErrors) {
      throw new Error("runtime directory path is missing");
    }
    return;
  }
  assertNativeRuntimeFsPath(path, "create runtime directory");
  assertRuntimePathBudget(path, "directory", "native");
  const runtime = globalThis as {
    IOUtils?: {
      makeDirectory?: (path: string, options?: unknown) => Promise<void>;
    };
    Zotero?: {
      File?: {
        pathToFile?: (path: string) => {
          parent?: any;
          exists?: () => boolean;
          create?: (type: number, permissions: number) => void;
        };
      };
    };
    Components?: { interfaces?: { nsIFile?: { DIRECTORY_TYPE?: number } } };
  };
  if (typeof runtime.IOUtils?.makeDirectory === "function") {
    try {
      await runtime.IOUtils.makeDirectory(toRuntimeNativeFsPath(path), {
        createAncestors: true,
        ignoreExisting: true,
      });
      const stat = await statRuntimePath(path);
      if (stat.exists && stat.isDir) {
        return;
      }
    } catch {
      // fall through to other runtimes
    }
  }
  const file = runtime.Zotero?.File?.pathToFile?.(toRuntimeNativeFsPath(path));
  if (file) {
    const ensureOne = (entry: any): boolean => {
      if (!entry) {
        return false;
      }
      if (typeof entry.exists === "function" && entry.exists()) {
        return true;
      }
      if (typeof entry.create !== "function" || !ensureOne(entry.parent)) {
        return false;
      }
      const directoryType =
        runtime.Components?.interfaces?.nsIFile?.DIRECTORY_TYPE ?? 1;
      entry.create(directoryType, 0o755);
      return true;
    };
    if (ensureOne(file)) return;
  }
  const nodeFs = await tryNodeFs();
  if (nodeFs) {
    assertNodeRuntimeFsPath(path, "create runtime directory");
    await nodeFs.mkdir(path, { recursive: true });
    return;
  }
  if (surfaceErrors) {
    throw new Error("No runtime directory creation API is available");
  }
}

export function ensureRuntimeDirectory(pathRaw: string) {
  return ensureRuntimeDirectoryInternal(pathRaw, false);
}

export function ensureRuntimeDirectoryStrict(pathRaw: string) {
  return ensureRuntimeDirectoryInternal(pathRaw, true);
}

export async function copyRuntimeFileIfMissing(args: {
  sourcePath: string;
  targetPath: string;
}) {
  const sourcePath = normalizeString(args.sourcePath);
  const targetPath = normalizeString(args.targetPath);
  assertNativeRuntimeFsPath(sourcePath, "copy", undefined, "source");
  assertNativeRuntimeFsPath(targetPath, "copy", undefined, "target");
  if (!sourcePath || !targetPath || sourcePath === targetPath) {
    return false;
  }
  if (
    !(await runtimePathExists(sourcePath)) ||
    (await runtimePathExists(targetPath))
  ) {
    return false;
  }
  await copyRuntimeFile({ sourcePath, targetPath });
  return true;
}

export async function copyRuntimeFile(args: {
  sourcePath: string;
  targetPath: string;
}) {
  const sourcePath = normalizeString(args.sourcePath);
  const targetPath = normalizeString(args.targetPath);
  if (!sourcePath || !targetPath) {
    throw new Error("sourcePath and targetPath are required to copy a file");
  }
  assertNativeRuntimeFsPath(sourcePath, "copy", undefined, "source");
  assertNativeRuntimeFsPath(targetPath, "copy", undefined, "target");
  if (sourcePath === targetPath) {
    return false;
  }
  if (!(await runtimePathExists(sourcePath))) {
    throw new Error(`source file does not exist: ${sourcePath}`);
  }
  await ensureRuntimeDirectory(parentPath(targetPath));
  const runtime = globalThis as {
    IOUtils?: {
      copy?: (source: string, target: string) => Promise<void>;
      read?: (path: string) => Promise<Uint8Array>;
      write?: (path: string, data: Uint8Array) => Promise<unknown>;
    };
    OS?: {
      File?: {
        copy?: (source: string, target: string) => Promise<void>;
        read?: (path: string, options?: unknown) => Promise<Uint8Array>;
        writeAtomic?: (
          path: string,
          data: Uint8Array,
          options?: unknown,
        ) => Promise<void>;
      };
    };
  };
  if (typeof runtime.IOUtils?.copy === "function") {
    await runtime.IOUtils.copy(
      toRuntimeNativeFsPath(sourcePath),
      toRuntimeNativeFsPath(targetPath),
    );
    return true;
  }
  if (typeof runtime.OS?.File?.copy === "function") {
    await runtime.OS.File.copy(
      toRuntimeNativeFsPath(sourcePath),
      toRuntimeNativeFsPath(targetPath),
    );
    return true;
  }
  const fs = await tryNodeFs();
  if (fs) {
    await fs.copyFile(sourcePath, targetPath);
    return true;
  }
  throw new Error("No binary file copy API is available");
}

function toUint8Array(value: Uint8Array | ArrayBuffer) {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

export async function readRuntimeBytes(pathRaw: string) {
  const path = normalizeString(pathRaw);
  if (!path || !(await runtimePathExists(path))) {
    throw new Error("binary file path does not exist");
  }
  const runtime = globalThis as {
    IOUtils?: { read?: (path: string) => Promise<Uint8Array> };
    OS?: { File?: { read?: (path: string) => Promise<Uint8Array> } };
  };
  if (typeof runtime.IOUtils?.read === "function") {
    return runtime.IOUtils.read(toRuntimeNativeFsPath(path));
  }
  if (typeof runtime.OS?.File?.read === "function") {
    return runtime.OS.File.read(toRuntimeNativeFsPath(path));
  }
  assertNativeRuntimeFsPath(path, "read binary runtime file");
  const fs = await tryNodeFs();
  if (fs?.readFile) {
    return new Uint8Array(await fs.readFile(path));
  }
  throw new Error("No binary file read API is available");
}

export type RuntimeWriteBytesOptions = {
  overwrite?: boolean;
};

export async function appendRuntimeBytes(path: string, chunk: Uint8Array) {
  assertNativeRuntimeFsPath(path, "append binary runtime file");
  const runtime = globalThis as {
    IOUtils?: {
      write?: (
        path: string,
        bytes: Uint8Array,
        options: { mode: string },
      ) => Promise<unknown>;
    };
  };
  if (runtime.IOUtils?.write) {
    await runtime.IOUtils.write(toRuntimeNativeFsPath(path), chunk, {
      mode: "appendOrCreate",
    });
    return;
  }
  const fs = await tryNodeFs();
  if (!fs) throw new Error("No asynchronous binary append API is available");
  await fs.writeFile(path, chunk, { flag: "a", mode: 0o600 });
}

export async function writeRuntimeBytes(
  pathRaw: string,
  bytes: Uint8Array | ArrayBuffer,
  options: RuntimeWriteBytesOptions = {},
) {
  const path = normalizeString(pathRaw);
  if (!path) {
    throw new Error("binary file path is missing");
  }
  assertNativeRuntimeFsPath(path, "write binary runtime file");
  const data = toUint8Array(bytes);
  await ensureRuntimeDirectory(parentPath(path));
  const runtime = globalThis as {
    IOUtils?: {
      write?: (
        path: string,
        data: Uint8Array,
        options?: unknown,
      ) => Promise<unknown>;
    };
    OS?: {
      File?: {
        writeAtomic?: (
          path: string,
          data: Uint8Array,
          options?: unknown,
        ) => Promise<void>;
      };
    };
  };
  if (typeof runtime.IOUtils?.write === "function") {
    await runtime.IOUtils.write(toRuntimeNativeFsPath(path), data, {
      mode: options.overwrite ? "overwrite" : "create",
    });
    return;
  }
  if (typeof runtime.OS?.File?.writeAtomic === "function") {
    const temporaryDirectory =
      await createRuntimeTemporarySiblingDirectory(path);
    try {
      await runtime.OS.File.writeAtomic(toRuntimeNativeFsPath(path), data, {
        tmpPath: toRuntimeNativeFsPath(joinPath(temporaryDirectory, "data")),
      });
    } finally {
      await removeRuntimePath(temporaryDirectory).catch(() => false);
    }
    return;
  }
  const fs = await tryNodeFs();
  if (fs?.writeFile) {
    if (options.overwrite) {
      await fs.writeFile(path, data);
    } else {
      await fs.writeFile(path, data, { flag: "wx" });
    }
    return;
  }
  throw new Error("No binary file write API is available");
}

function assertRuntimeMoveInspectionBudget(entries: number, depth: number) {
  if (entries > 100_000 || depth > 64) {
    throw Object.assign(
      new Error("Directory move exceeds the path inspection budget"),
      {
        code: "resource_limited",
        details:
          entries > 100_000
            ? { resource: "entries", limit: 100_000, observed: entries }
            : { resource: "depth", limit: 64, observed: depth },
      },
    );
  }
}

export function isRuntimePathMissingError(error: unknown) {
  return (
    error !== null &&
    typeof error === "object" &&
    (("code" in error &&
      (error.code === "ENOENT" || error.code === "NS_ERROR_FILE_NOT_FOUND")) ||
      ("name" in error && error.name === "NotFoundError"))
  );
}

async function runtimePathExistsStrict(path: string) {
  try {
    return (await statRuntimePathInternal(path, true, false)).exists;
  } catch (error) {
    if (isRuntimePathMissingError(error)) return false;
    throw error;
  }
}

export function assertRuntimeRenameVolume(source: string, target: string) {
  const volume = (path: string) =>
    runtimeAbsolutePath(path)
      .replace(/\\/g, "/")
      .match(/^(?:[a-z]:|\/\/[^/]+\/[^/]+)/i)?.[0]
      .toLowerCase();
  if (volume(source) !== volume(target)) {
    throw new Error("Atomic rename requires a single filesystem volume");
  }
}

async function assertRuntimeMoveDestinationBudget(
  source: string,
  target: string,
) {
  const pending = [{ source, target, depth: 0 }];
  let entries = 0;
  while (pending.length) {
    const current = pending.pop()!;
    const stat = await statRuntimePathInternal(current.source, true, false);
    assertRuntimePathBudget(
      current.target,
      stat.isDir ? "directory" : "file",
      "native",
    );
    entries++;
    assertRuntimeMoveInspectionBudget(entries, current.depth);
    if (stat.isDir && !stat.isSymlink) {
      for (const child of await listRuntimeChildrenStrict(current.source)) {
        pending.push({
          source: child,
          target: joinPath(current.target, baseName(child)),
          depth: current.depth + 1,
        });
      }
    }
  }
}

export async function moveRuntimePath(args: {
  sourcePath: string;
  targetPath: string;
  overwrite?: boolean;
}) {
  const sourcePath = normalizeString(args.sourcePath);
  const targetPath = normalizeString(args.targetPath);
  if (!sourcePath || !targetPath) {
    throw new Error("runtime move source and target paths are required");
  }
  assertNativeRuntimeFsPath(sourcePath, "move", undefined, "source");
  assertNativeRuntimeFsPath(targetPath, "move", undefined, "target");
  await assertRuntimeMoveDestinationBudget(sourcePath, targetPath);
  await ensureRuntimeDirectory(parentPath(targetPath));
  const runtime = globalThis as {
    IOUtils?: {
      move?: (
        sourcePath: string,
        targetPath: string,
        options?: { noOverwrite?: boolean },
      ) => Promise<void>;
    };
    OS?: {
      File?: {
        move?: (
          sourcePath: string,
          targetPath: string,
          options?: { noOverwrite?: boolean },
        ) => Promise<void>;
      };
    };
  };
  const options = { noOverwrite: args.overwrite !== true };
  if (typeof runtime.IOUtils?.move === "function") {
    await runtime.IOUtils.move(
      toRuntimeNativeFsPath(sourcePath),
      toRuntimeNativeFsPath(targetPath),
      options,
    );
    return;
  }
  if (typeof runtime.OS?.File?.move === "function") {
    await runtime.OS.File.move(
      toRuntimeNativeFsPath(sourcePath),
      toRuntimeNativeFsPath(targetPath),
      options,
    );
    return;
  }
  const fs = await tryNodeFs();
  if (typeof fs?.rename === "function") {
    if (!args.overwrite && (await runtimePathExists(targetPath))) {
      throw new Error("runtime move target already exists");
    }
    await fs.rename(sourcePath, targetPath);
    return;
  }
  throw new Error("No runtime file move API is available");
}

export async function setRuntimeFilePermissions(pathRaw: string, mode: number) {
  const path = normalizeString(pathRaw);
  if (!path) {
    return false;
  }
  // Windows has no POSIX modes, but Gecko's nsIFile maps any-write to the
  // read-only attribute, so the mode still expresses "writable or not" there.
  // Callers must not read a mode back as an access-control list.
  assertNativeRuntimeFsPath(path, "chmod runtime file");
  const runtime = globalThis as {
    Zotero?: {
      File?: {
        pathToFile?: (path: string) => { permissions?: number };
      };
    };
    Components?: {
      classes?: Record<
        string,
        {
          createInstance?: (iface?: unknown) => {
            initWithPath?: (path: string) => void;
            permissions?: number;
          };
        }
      >;
      interfaces?: { nsIFile?: unknown };
    };
  };
  const zoteroFile = runtime.Zotero?.File?.pathToFile?.(
    toRuntimeNativeFsPath(path),
  );
  if (zoteroFile && "permissions" in zoteroFile) {
    zoteroFile.permissions = mode;
    return true;
  }
  const fileFactory =
    runtime.Components?.classes?.["@mozilla.org/file/local;1"];
  const file = fileFactory?.createInstance?.(
    runtime.Components?.interfaces?.nsIFile,
  );
  if (file && typeof file.initWithPath === "function") {
    file.initWithPath(toRuntimeNativeFsPath(path));
    file.permissions = mode;
    return true;
  }
  const fs = await tryNodeFs();
  if (fs?.chmod) {
    await fs.chmod(path, mode);
    return true;
  }
  return false;
}

export async function setRuntimeExecutablePermissions(
  pathRaw: string,
  mode = 0o755,
) {
  return setRuntimeFilePermissions(pathRaw, mode);
}

export async function getRuntimeFilePermissions(pathRaw: string) {
  const path = normalizeString(pathRaw);
  if (!path) {
    return null;
  }
  assertNativeRuntimeFsPath(path, "read runtime file permissions");
  const runtime = globalThis as {
    Zotero?: {
      File?: {
        pathToFile?: (path: string) => {
          exists?: () => boolean;
          permissions?: number;
        };
      };
    };
  };
  const file = runtime.Zotero?.File?.pathToFile?.(toRuntimeNativeFsPath(path));
  if (
    file &&
    (typeof file.exists !== "function" || file.exists()) &&
    typeof file.permissions === "number"
  ) {
    return file.permissions & 0o777;
  }
  const fs = await tryNodeFs();
  if (fs?.stat) {
    try {
      const stat = await fs.stat(path);
      return Number(stat.mode) & 0o777;
    } catch {
      return null;
    }
  }
  return null;
}

function parentPath(pathRaw: string) {
  return getParentPath(normalizeString(pathRaw)) || ".";
}

async function readRuntimeTextFileInternal(
  pathRaw: string,
  surfaceErrors: boolean,
) {
  const path = normalizeString(pathRaw);
  if (!path) {
    if (surfaceErrors) {
      throw new Error("text file path does not exist");
    }
    return "";
  }
  if (!surfaceErrors && !(await runtimePathExists(path))) {
    return "";
  }
  const runtime = globalThis as {
    IOUtils?: { readUTF8?: (path: string) => Promise<string> };
    OS?: {
      File?: {
        read?: (path: string, options?: unknown) => Promise<Uint8Array>;
      };
    };
    TextDecoder?: new (encoding?: string) => {
      decode: (input: Uint8Array) => string;
    };
  };
  if (typeof runtime.IOUtils?.readUTF8 === "function") {
    return runtime.IOUtils.readUTF8(toRuntimeNativeFsPath(path));
  }
  if (typeof runtime.OS?.File?.read === "function") {
    const bytes = await runtime.OS.File.read(toRuntimeNativeFsPath(path));
    const Decoder = runtime.TextDecoder || TextDecoder;
    return new Decoder("utf-8").decode(bytes);
  }
  assertNativeRuntimeFsPath(path, "read text runtime file");
  const fs = await tryNodeFs();
  if (fs) {
    return fs.readFile(path, "utf8");
  }
  if (surfaceErrors) {
    throw new Error("No text file read API is available");
  }
  return "";
}

export function readRuntimeTextFile(pathRaw: string) {
  return readRuntimeTextFileInternal(pathRaw, false);
}

export function readRuntimeTextFileStrict(pathRaw: string) {
  return readRuntimeTextFileInternal(pathRaw, true);
}

export async function readRuntimeTextRange(
  pathRaw: string,
  offsetRaw: number,
  lengthRaw: number,
) {
  const [value] = await readRuntimeTextRanges(pathRaw, [
    { offset: offsetRaw, length: lengthRaw },
  ]);
  return value || "";
}

export async function readRuntimeTextRanges(
  pathRaw: string,
  rangesRaw: Array<{ offset: number; length: number }>,
) {
  const decoder = new TextDecoder("utf-8");
  return (await readRuntimeByteRanges(pathRaw, rangesRaw)).map((bytes) =>
    decoder.decode(bytes),
  );
}

export async function readRuntimeByteRanges(
  pathRaw: string,
  rangesRaw: Array<{ offset: number; length: number }>,
) {
  const path = normalizeString(pathRaw);
  const ranges = rangesRaw.map((range) => ({
    offset: Math.max(0, Math.floor(Number(range?.offset || 0) || 0)),
    length: Math.max(0, Math.floor(Number(range?.length || 0) || 0)),
  }));
  if (!path || ranges.length <= 0 || !(await runtimePathExists(path))) {
    return ranges.map(() => new Uint8Array());
  }
  assertNativeRuntimeFsPath(path, "read text runtime file range");
  const fs = await tryNodeFs();
  if (fs?.open) {
    const handle = await fs.open(path, "r");
    try {
      const output: Uint8Array[] = [];
      for (const range of ranges) {
        if (range.length <= 0) {
          output.push(new Uint8Array());
          continue;
        }
        const buffer = new Uint8Array(range.length);
        const result = await handle.read(buffer, 0, range.length, range.offset);
        output.push(buffer.subarray(0, result.bytesRead));
      }
      return output;
    } finally {
      await handle.close().catch(() => undefined);
    }
  }
  return readRuntimeFileRangesWithWorker(toRuntimeNativeFsPath(path), ranges);
}

export type RuntimeUtf8Line = {
  text: string;
  offset: number;
  length: number;
};

export type RuntimeUtf8LineScanResult = {
  startOffset: number;
  endOffset: number;
  bytesRead: number;
  readCalls: number;
  maxReadBytes: number;
};

function combineByteFragments(fragments: Uint8Array[], length: number) {
  if (fragments.length === 1) {
    return fragments[0];
  }
  const output = new Uint8Array(length);
  let cursor = 0;
  for (const fragment of fragments) {
    output.set(fragment, cursor);
    cursor += fragment.length;
  }
  return output;
}

export async function scanRuntimeUtf8Lines(args: {
  path: string;
  offset?: number;
  length?: number;
  onLine: (line: RuntimeUtf8Line) => void | Promise<void>;
}): Promise<RuntimeUtf8LineScanResult> {
  const path = normalizeString(args.path);
  const startOffset = Math.max(0, Math.floor(Number(args.offset || 0) || 0));
  const stat = path ? await statRuntimePath(path) : null;
  if (!path || !stat?.exists || stat.isDir || startOffset >= stat.size) {
    return {
      startOffset,
      endOffset: Math.min(startOffset, stat?.size || startOffset),
      bytesRead: 0,
      readCalls: 0,
      maxReadBytes: 0,
    };
  }
  assertNativeRuntimeFsPath(path, "scan runtime UTF-8 lines");
  const requestedLength =
    typeof args.length === "number" && Number.isFinite(args.length)
      ? Math.max(0, Math.floor(args.length))
      : stat.size - startOffset;
  const endOffset = Math.min(stat.size, startOffset + requestedLength);
  const decoder = new TextDecoder("utf-8");
  const fragments: Uint8Array[] = [];
  let fragmentBytes = 0;
  let lineOffset = startOffset;
  let cursor = startOffset;
  let readCalls = 0;
  let maxReadBytes = 0;
  const fs = await tryNodeFs();
  const handle = fs?.open ? await fs.open(path, "r") : null;
  const runtime = globalThis as {
    IOUtils?: {
      read?: (
        path: string,
        options: { offset: number; maxBytes: number },
      ) => Promise<Uint8Array>;
    };
  };
  if (!handle && typeof runtime.IOUtils?.read !== "function") {
    throw new RuntimeFileIoError({
      code: "runtime_async_file_io_unavailable",
      operation: "range-read",
      message: "No asynchronous byte scanner is available",
    });
  }
  try {
    while (cursor < endOffset) {
      const requestedBytes = Math.min(
        RUNTIME_TEXT_SCAN_CHUNK_BYTES,
        endOffset - cursor,
      );
      let chunk: Uint8Array;
      if (handle) {
        const buffer = new Uint8Array(requestedBytes);
        const result = await handle.read(buffer, 0, requestedBytes, cursor);
        chunk = buffer.subarray(0, result.bytesRead);
      } else {
        chunk = await runtime.IOUtils!.read!(toRuntimeNativeFsPath(path), {
          offset: cursor,
          maxBytes: requestedBytes,
        });
      }
      readCalls += 1;
      maxReadBytes = Math.max(maxReadBytes, chunk.length);
      if (chunk.length <= 0) {
        break;
      }
      let segmentStart = 0;
      for (let index = 0; index < chunk.length; index += 1) {
        if (chunk[index] !== 0x0a) {
          continue;
        }
        const segment = chunk.subarray(segmentStart, index + 1);
        fragments.push(segment);
        fragmentBytes += segment.length;
        const lineBytes = combineByteFragments(fragments, fragmentBytes);
        await args.onLine({
          text: decoder.decode(lineBytes),
          offset: lineOffset,
          length: fragmentBytes,
        });
        lineOffset += fragmentBytes;
        fragments.length = 0;
        fragmentBytes = 0;
        segmentStart = index + 1;
      }
      if (segmentStart < chunk.length) {
        const remainder = chunk.subarray(segmentStart);
        fragments.push(remainder);
        fragmentBytes += remainder.length;
      }
      cursor += chunk.length;
      if (chunk.length < requestedBytes) {
        break;
      }
    }
    if (fragmentBytes > 0) {
      const lineBytes = combineByteFragments(fragments, fragmentBytes);
      await args.onLine({
        text: decoder.decode(lineBytes),
        offset: lineOffset,
        length: fragmentBytes,
      });
    }
  } finally {
    await handle?.close().catch(() => undefined);
  }
  return {
    startOffset,
    endOffset: cursor,
    bytesRead: Math.max(0, cursor - startOffset),
    readCalls,
    maxReadBytes,
  };
}

async function writeRuntimeTextFileInternal(
  pathRaw: string,
  content: string,
  surfaceErrors: boolean,
) {
  const path = normalizeString(pathRaw);
  if (!path) {
    if (surfaceErrors) {
      throw new Error("text file path is missing");
    }
    return;
  }
  assertNativeRuntimeFsPath(path, "write text runtime file");
  await ensureRuntimeDirectoryInternal(parentPath(path), surfaceErrors);
  const runtime = globalThis as {
    IOUtils?: {
      writeUTF8?: (path: string, content: string) => Promise<unknown>;
    };
    OS?: {
      File?: {
        writeAtomic?: (
          path: string,
          data: Uint8Array,
          options?: unknown,
        ) => Promise<void>;
      };
    };
    TextEncoder?: new () => { encode: (input: string) => Uint8Array };
  };
  if (typeof runtime.IOUtils?.writeUTF8 === "function") {
    await runtime.IOUtils.writeUTF8(toRuntimeNativeFsPath(path), content);
    return;
  }
  if (typeof runtime.OS?.File?.writeAtomic === "function") {
    const Encoder = runtime.TextEncoder || TextEncoder;
    const temporaryDirectory =
      await createRuntimeTemporarySiblingDirectory(path);
    try {
      await runtime.OS.File.writeAtomic(
        toRuntimeNativeFsPath(path),
        new Encoder().encode(content),
        {
          tmpPath: toRuntimeNativeFsPath(joinPath(temporaryDirectory, "data")),
        },
      );
    } finally {
      await removeRuntimePath(temporaryDirectory).catch(() => false);
    }
    return;
  }
  const fs = await tryNodeFs();
  if (fs) {
    await fs.writeFile(path, content, "utf8");
    return;
  }
  if (surfaceErrors) {
    throw new Error("No text file write API is available");
  }
}

export function writeRuntimeTextFile(pathRaw: string, content: string) {
  return writeRuntimeTextFileInternal(pathRaw, content, false);
}

export function writeRuntimeTextFileStrict(pathRaw: string, content: string) {
  return writeRuntimeTextFileInternal(pathRaw, content, true);
}

async function replaceRuntimeTextFileAtomicallyFromString(
  pathRaw: string,
  content: string,
  ownerOnly = false,
) {
  const path = normalizeString(pathRaw);
  if (!path) {
    throw new Error("atomic text target path is missing");
  }
  assertNativeRuntimeFsPath(path, "atomically replace runtime text file");
  const temporaryDirectory = await createRuntimeTemporarySiblingDirectory(path);
  const tempPath = joinPath(temporaryDirectory, "data");
  const Encoder =
    (globalThis as { TextEncoder?: typeof TextEncoder }).TextEncoder ||
    TextEncoder;
  const requireOwnerPermissions = ownerOnly && getPlatform() !== "win32";
  try {
    if (
      requireOwnerPermissions &&
      !(await setRuntimeFilePermissions(temporaryDirectory, 0o700))
    ) {
      throw new Error("sidecar_private_file_permissions_unavailable");
    }
    await writeRuntimeBytes(tempPath, new Encoder().encode(content));
    if (
      requireOwnerPermissions &&
      !(await setRuntimeFilePermissions(tempPath, 0o600))
    ) {
      throw new Error("sidecar_private_file_permissions_unavailable");
    }
    await moveRuntimePath({
      sourcePath: tempPath,
      targetPath: path,
      overwrite: true,
    });
  } finally {
    await removeRuntimePath(temporaryDirectory).catch(() => false);
  }
}

export async function replacePrivateRuntimeTextFileAtomically(
  pathRaw: string,
  content: string,
) {
  await replaceRuntimeTextFileAtomicallyFromString(pathRaw, content, true);
}

export async function appendRuntimeTextFile(pathRaw: string, content: string) {
  const path = normalizeString(pathRaw);
  if (!path || !content) {
    return;
  }
  assertNativeRuntimeFsPath(path, "append text runtime file");
  const previous = runtimeAppendQueues.get(path) || Promise.resolve();
  const append = previous
    .catch(() => undefined)
    .then(async () => {
      await ensureRuntimeDirectory(parentPath(path));
      const fs = await tryNodeFs();
      if (fs?.appendFile) {
        await fs.appendFile(path, content, "utf8");
        return;
      }
      const runtime = globalThis as {
        IOUtils?: {
          writeUTF8?: (
            path: string,
            content: string,
            options: { mode: "appendOrCreate" },
          ) => Promise<unknown>;
        };
      };
      if (typeof runtime.IOUtils?.writeUTF8 !== "function") {
        throw new RuntimeFileIoError({
          code: "runtime_async_file_io_unavailable",
          operation: "append",
          message: "No asynchronous runtime text append API is available",
        });
      }
      let offset = 0;
      while (offset < content.length) {
        let end = Math.min(
          content.length,
          offset + RUNTIME_APPEND_CHUNK_CODE_UNITS,
        );
        if (
          end < content.length &&
          end > offset &&
          content.charCodeAt(end - 1) >= 0xd800 &&
          content.charCodeAt(end - 1) <= 0xdbff &&
          content.charCodeAt(end) >= 0xdc00 &&
          content.charCodeAt(end) <= 0xdfff
        ) {
          end -= 1;
        }
        await runtime.IOUtils.writeUTF8(
          toRuntimeNativeFsPath(path),
          content.slice(offset, end),
          {
            mode: "appendOrCreate",
          },
        );
        offset = end;
      }
    });
  runtimeAppendQueues.set(path, append);
  try {
    await append;
  } finally {
    if (runtimeAppendQueues.get(path) === append) {
      runtimeAppendQueues.delete(path);
    }
  }
}

export function replaceRuntimeTextFileAtomically(
  pathRaw: string,
  content: string,
): Promise<void>;
export function replaceRuntimeTextFileAtomically(args: {
  targetPath: string;
  fragments: Iterable<string>;
}): Promise<void>;
export async function replaceRuntimeTextFileAtomically(
  pathOrArgs:
    | string
    | {
        targetPath: string;
        fragments: Iterable<string>;
      },
  content?: string,
) {
  if (typeof pathOrArgs === "string") {
    return replaceRuntimeTextFileAtomicallyFromString(
      pathOrArgs,
      content || "",
    );
  }
  const args = pathOrArgs;
  const targetPath = normalizeString(args.targetPath);
  if (!targetPath) {
    throw new Error("atomic text replacement target path is missing");
  }
  assertNativeRuntimeFsPath(targetPath, "replace runtime text file");
  const directory = await createRuntimeTemporarySiblingDirectory(targetPath);
  const tempPath = joinPath(directory, "data");
  try {
    let buffered = "";
    const flushBounded = async (flushAll: boolean) => {
      while (
        buffered.length > RUNTIME_APPEND_CHUNK_CODE_UNITS ||
        (flushAll && buffered.length > 0)
      ) {
        let end = flushAll
          ? Math.min(buffered.length, RUNTIME_APPEND_CHUNK_CODE_UNITS)
          : RUNTIME_APPEND_CHUNK_CODE_UNITS;
        if (
          end < buffered.length &&
          end > 0 &&
          buffered.charCodeAt(end - 1) >= 0xd800 &&
          buffered.charCodeAt(end - 1) <= 0xdbff &&
          buffered.charCodeAt(end) >= 0xdc00 &&
          buffered.charCodeAt(end) <= 0xdfff
        ) {
          end -= 1;
        }
        await appendRuntimeTextFile(tempPath, buffered.slice(0, end));
        buffered = buffered.slice(end);
      }
    };
    for (const fragment of args.fragments) {
      if (!fragment) {
        continue;
      }
      buffered += fragment;
      await flushBounded(false);
    }
    await flushBounded(true);
    await moveRuntimePath({
      sourcePath: tempPath,
      targetPath,
      overwrite: true,
    });
  } finally {
    await removeRuntimePath(directory).catch(() => false);
  }
}

type RuntimePathStat = {
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  isSymlink?: boolean;
  size: number;
  lastModified?: number;
};

export const RUNTIME_PATH_INSPECTION_UNAVAILABLE_CODE =
  "runtime_path_inspection_unavailable" as const;

function createRuntimePathInspectionUnavailableError(message: string) {
  const error = new Error(message) as Error & { code?: string };
  error.code = RUNTIME_PATH_INSPECTION_UNAVAILABLE_CODE;
  return error;
}

export function isRuntimePathInspectionUnavailableError(error: unknown) {
  return (
    !!error &&
    typeof error === "object" &&
    (error as { code?: unknown }).code ===
      RUNTIME_PATH_INSPECTION_UNAVAILABLE_CODE
  );
}

async function statRuntimePathInternal(
  pathRaw: string,
  surfaceErrors: boolean,
  followSymlinks = true,
): Promise<RuntimePathStat> {
  const path = normalizeString(pathRaw);
  if (!path) {
    return { exists: false, isDir: false, isFile: false, size: 0 };
  }
  const runtime = globalThis as {
    IOUtils?: {
      stat?: (
        path: string,
        options?: { followSymlinks: boolean },
      ) => Promise<{
        type?: string;
        size?: number;
        lastModified?: number;
        lastModifiedTime?: number;
      }>;
    };
  };
  if (typeof runtime.IOUtils?.stat === "function") {
    try {
      const link = await runtime.IOUtils.stat(toRuntimeNativeFsPath(path), {
        followSymlinks: false,
      });
      const isSymlink = link.type === "symlink";
      const stat =
        isSymlink && followSymlinks
          ? await runtime.IOUtils.stat(toRuntimeNativeFsPath(path))
          : link;
      return {
        exists: true,
        isSymlink,
        isDir: String(stat.type || "").toLowerCase() === "directory",
        isFile: String(stat.type || "").toLowerCase() === "regular",
        size: Math.max(0, Number(stat.size || 0) || 0),
        lastModified:
          Math.max(
            0,
            Number(stat.lastModified || stat.lastModifiedTime || 0) || 0,
          ) || undefined,
      };
    } catch (error) {
      if (surfaceErrors) throw error;
      return { exists: false, isDir: false, isFile: false, size: 0 };
    }
  }
  if (isNonNativeAbsolutePath(path)) {
    if (surfaceErrors) {
      throw createRuntimePathInspectionUnavailableError(
        "Runtime path cannot be inspected on this platform",
      );
    }
    return { exists: false, isDir: false, isFile: false, size: 0 };
  }
  const fs = await tryNodeFs();
  if (fs) {
    try {
      const link = await fs.lstat(path);
      const isSymlink = link.isSymbolicLink();
      const stat = isSymlink && followSymlinks ? await fs.stat(path) : link;
      return {
        exists: true,
        isSymlink,
        isDir:
          typeof stat.isDirectory === "function" ? stat.isDirectory() : false,
        isFile: typeof stat.isFile === "function" ? stat.isFile() : false,
        size: Math.max(0, Number(stat.size || 0) || 0),
        lastModified: Math.max(0, Number(stat.mtimeMs || 0) || 0) || undefined,
      };
    } catch (error) {
      if (surfaceErrors) throw error;
      return { exists: false, isDir: false, isFile: false, size: 0 };
    }
  }
  if (surfaceErrors) {
    throw createRuntimePathInspectionUnavailableError(
      "No runtime path stat API is available",
    );
  }
  return {
    exists: await runtimePathExists(path),
    isDir: false,
    isFile: false,
    size: 0,
  };
}

export function statRuntimePath(pathRaw: string): Promise<RuntimePathStat> {
  return statRuntimePathInternal(pathRaw, false);
}

export function statRuntimePathStrict(
  pathRaw: string,
  { followSymlinks = true } = {},
): Promise<RuntimePathStat> {
  return statRuntimePathInternal(pathRaw, true, followSymlinks);
}

export async function setRuntimeFileModificationTime(
  path: string,
  modifiedAtMs: number,
): Promise<void> {
  assertNativeRuntimeFsPath(path, "set file modification time");
  if (!path || !Number.isFinite(modifiedAtMs) || modifiedAtMs < 0) {
    throw new Error("Invalid file modification time request");
  }
  const runtime = globalThis as {
    IOUtils?: {
      setModificationTime?: (path: string, time: number) => Promise<unknown>;
    };
    OS?: {
      File?: {
        setDates?: (
          path: string,
          access: null,
          modified: Date,
        ) => Promise<void>;
      };
    };
  };
  if (runtime.IOUtils?.setModificationTime) {
    await runtime.IOUtils.setModificationTime(
      toRuntimeNativeFsPath(path),
      modifiedAtMs,
    );
    return;
  }
  if (runtime.OS?.File?.setDates) {
    await runtime.OS.File.setDates(
      toRuntimeNativeFsPath(path),
      null,
      new Date(modifiedAtMs),
    );
    return;
  }
  const fs = await tryNodeFs();
  if (!fs) throw new Error("No runtime file timestamp API is available");
  const stat = await fs.stat(path);
  await fs.utimes(path, stat.atime, new Date(modifiedAtMs));
}

async function listRuntimeChildrenInternal(
  pathRaw: string,
  surfaceErrors: boolean,
) {
  const path = normalizeString(pathRaw);
  const runtime = globalThis as {
    IOUtils?: { getChildren?: (path: string) => Promise<string[]> };
  };
  if (typeof runtime.IOUtils?.getChildren === "function") {
    try {
      const children = await runtime.IOUtils.getChildren(
        toRuntimeNativeFsPath(path),
      );
      return children.map((child) =>
        isWindowsAbsolutePath(child)
          ? normalizeWindowsFilesystemPath(child)
          : child,
      );
    } catch (error) {
      if (surfaceErrors) throw error;
      return [] as string[];
    }
  }
  const fs = await tryNodeFs();
  if (fs) {
    try {
      const names = await fs.readdir(path);
      return names.map((name: string) => joinPath(path, name));
    } catch (error) {
      if (surfaceErrors) throw error;
      return [] as string[];
    }
  }
  if (surfaceErrors) {
    throw new Error("No runtime directory listing API is available");
  }
  return [] as string[];
}

export function listRuntimeChildren(pathRaw: string) {
  return listRuntimeChildrenInternal(pathRaw, false);
}

export function listRuntimeChildrenStrict(pathRaw: string) {
  return listRuntimeChildrenInternal(pathRaw, true);
}

export async function listRuntimeChildDirectories(pathRaw: string) {
  const children = await listRuntimeChildren(pathRaw);
  const directories: string[] = [];
  for (const child of children) {
    if ((await statRuntimePath(child)).isDir) {
      directories.push(child);
    }
  }
  return directories.sort((left, right) => left.localeCompare(right));
}

export async function scanRuntimeTree(
  rootRaw: string,
  policy: RuntimeTreeScanPolicy = RUNTIME_TREE_POLICIES.general,
) {
  const startedAt = Date.now();
  const manifest = await scanRuntimeTreeWithIo({
    root: normalizeString(rootRaw),
    policy,
    io: {
      stat: async (path) => {
        const skill = policy.name === "skill";
        const stat = await statRuntimePathInternal(path, true, !skill);
        if (skill && stat.isSymlink) throw new Error("pi_path_link_unverified");
        return stat;
      },
      list: (path) => listRuntimeChildrenInternal(path, true),
    },
  });
  if (manifest.warnings.length) {
    const { appendRuntimeLog } = await import("./runtimeLogManager");
    appendRuntimeLog({
      level: "warn",
      scope: "system",
      stage: "observation-budget-exceeded",
      message: "runtime tree exceeded its observation budget",
      details: {
        policy: policy.name,
        entries: manifest.entries.length,
        files: manifest.fileCount,
        directories: manifest.directoryCount,
        bytes: manifest.totalBytes,
        maxDepth: manifest.maxDepth,
        durationMs: Math.max(0, Date.now() - startedAt),
        dimensions: manifest.warnings.map((warning) => warning.code),
      },
    });
  }
  return manifest;
}

export async function collectRuntimeFiles(rootRaw: string) {
  const manifest = await scanRuntimeTree(
    rootRaw,
    RUNTIME_TREE_POLICIES.general,
  );
  return manifest.entries
    .filter((entry) => entry.kind === "file")
    .map((entry) => entry.absolutePath);
}

export function runtimeRelativePath(rootRaw: string, targetRaw: string) {
  const root = normalizeSlashes(rootRaw).replace(/\/+$/g, "");
  const target = normalizeSlashes(targetRaw);
  const prefix = `${root}/`;
  return target.startsWith(prefix) ? target.slice(prefix.length) : target;
}

// Windows refuses to unlink a runtime path while the process that owns it still
// holds a handle, and a generation cleanup always races the death of that
// process, so every removal retries for a bounded window. POSIX unlinks such
// paths immediately, which is why the window is short and why a removal that
// still fails once it elapses stays a failure.
const RUNTIME_PATH_REMOVAL_RETRY_WINDOW_MS = 5_000;
const RUNTIME_PATH_REMOVAL_RETRY_DELAY_MS = 50;

export async function removeRuntimePath(pathRaw: string) {
  const path = normalizeString(pathRaw);
  if (!path) {
    return false;
  }
  const runtime = globalThis as {
    IOUtils?: {
      exists?: (path: string) => Promise<boolean>;
      remove?: (path: string, options?: unknown) => Promise<void>;
    };
    OS?: {
      File?: { removeDir?: (path: string, options?: unknown) => Promise<void> };
    };
  };
  let attempt: (() => Promise<void>) | null = null;
  let retriedZipMapping = false;
  const removeWithIo = async (target: string): Promise<void> => {
    const options = {
      recursive: true,
      ignoreAbsent: true,
      retryReadonly: true,
    };
    try {
      await runtime.IOUtils!.remove!(toRuntimeNativeFsPath(target), options);
    } catch (error) {
      // Gecko's readonly retry applies only to the removed path, not children.
      if (getPlatform() !== "win32") throw error;
      if (!(await statRuntimePathStrict(target)).isDir) {
        // Gecko ZIP enumerators can retain the file mapping after reader.close().
        if (
          !retriedZipMapping &&
          /\.zip$/i.test(target) &&
          typeof Components !== "undefined"
        ) {
          retriedZipMapping = true;
          Components.utils?.forceGC?.();
        }
        throw error;
      }
      await resolveRuntimePathIdentity({ root: target, path: target });
      for (const child of await listRuntimeChildrenStrict(target)) {
        await removeWithIo(child);
      }
      await runtime.IOUtils!.remove!(toRuntimeNativeFsPath(target), options);
    }
  };
  if (
    typeof runtime.IOUtils?.remove === "function" &&
    typeof runtime.IOUtils.exists === "function" &&
    (await runtime.IOUtils.exists(toRuntimeNativeFsPath(path)).catch(
      () => false,
    ))
  ) {
    attempt = () => removeWithIo(path);
  } else {
    const fs = await tryNodeFs();
    if (fs) {
      try {
        await fs.access(path);
      } catch {
        return false;
      }
      attempt = () => fs.rm(path, { force: true, recursive: true });
    } else if (typeof runtime.IOUtils?.remove === "function") {
      if (
        typeof runtime.IOUtils.exists === "function" &&
        !(await runtime.IOUtils.exists(toRuntimeNativeFsPath(path)).catch(
          () => false,
        ))
      ) {
        return false;
      }
      attempt = () => removeWithIo(path);
    } else if (typeof runtime.OS?.File?.removeDir === "function") {
      attempt = () =>
        runtime.OS!.File!.removeDir!(toRuntimeNativeFsPath(path), {
          ignoreAbsent: true,
        });
    }
  }
  if (!attempt) {
    return false;
  }
  const deadline = Date.now() + RUNTIME_PATH_REMOVAL_RETRY_WINDOW_MS;
  for (;;) {
    try {
      await attempt();
      return true;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw error;
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, RUNTIME_PATH_REMOVAL_RETRY_DELAY_MS);
      });
    }
  }
}

export async function removeRuntimeFile(path: string) {
  try {
    const stat = await statRuntimePathInternal(path, true, false);
    if (!stat.exists || stat.isDir || stat.isSymlink) return;
    await removeRuntimePathWithoutRecursion(path, "file");
  } catch (error) {
    if (!isRuntimePathMissingError(error)) throw error;
  }
}

function isRuntimeDirectoryNotEmptyError(error: unknown) {
  if (error === null || typeof error !== "object") return false;
  return (
    ("code" in error &&
      (error.code === "ENOTEMPTY" ||
        error.code === "EEXIST" ||
        error.code === "NS_ERROR_FILE_DIR_NOT_EMPTY")) ||
    ("name" in error &&
      error.name === "OperationError" &&
      "message" in error &&
      typeof error.message === "string" &&
      error.message.endsWith("(NS_ERROR_FILE_DIR_NOT_EMPTY)"))
  );
}

async function removeRuntimePathWithoutRecursion(
  path: string,
  kind: "file" | "directory",
) {
  assertNativeRuntimeFsPath(path, "remove runtime path");
  const runtime = globalThis as {
    IOUtils?: {
      remove?: (path: string, options?: unknown) => Promise<void>;
    };
    OS?: {
      File?: {
        remove?: (path: string, options?: unknown) => Promise<void>;
        removeEmptyDir?: (path: string, options?: unknown) => Promise<void>;
      };
    };
  };
  const nativePath = toRuntimeNativeFsPath(path);
  try {
    if (typeof runtime.IOUtils?.remove === "function") {
      await runtime.IOUtils.remove(nativePath, {
        recursive: false,
        ignoreAbsent: true,
      });
    } else {
      const fs = await tryNodeFs();
      if (fs) {
        if (kind === "file") await fs.unlink(path);
        else await fs.rmdir(path);
      } else {
        const owner = runtime.OS?.File;
        const remove = kind === "file" ? owner?.remove : owner?.removeEmptyDir;
        if (!remove) throw new Error("Runtime path removal is unavailable");
        await remove.call(owner, nativePath, { ignoreAbsent: true });
      }
    }
  } catch (error) {
    if (isRuntimePathMissingError(error)) return true;
    if (kind === "directory" && isRuntimeDirectoryNotEmptyError(error)) {
      return false;
    }
    throw error;
  }
  return true;
}

export async function removeRuntimePathStrict(pathRaw: string) {
  const path = normalizeString(pathRaw);
  if (!path || !(await runtimePathExists(path))) {
    throw new Error("runtime path does not exist");
  }
  const removed = await removeRuntimePath(path);
  if (!removed) {
    throw new Error("runtime path removal is unavailable");
  }
}

let runtimeTreeCopyTail: Promise<void> = Promise.resolve();

async function withRuntimeTreeCopySlot<T>(operation: () => Promise<T>) {
  const previous = runtimeTreeCopyTail;
  let release!: () => void;
  runtimeTreeCopyTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
  }
}

export async function copyRuntimeTree(args: {
  manifest: RuntimeTreeManifest;
  targetDir: string;
}) {
  const targetDir = normalizeRuntimeFsPath(args.targetDir);
  if (!targetDir) return args.manifest;
  if (args.manifest.issues.length) {
    throw new Error("Cannot copy an incomplete runtime tree manifest");
  }
  assertRuntimeMoveInspectionBudget(
    args.manifest.entries.length + 1,
    args.manifest.maxDepth,
  );
  assertRuntimePathBudget(targetDir, "directory", "native");
  for (const entry of args.manifest.entries) {
    assertRuntimePathBudget(
      joinPath(targetDir, entry.relativePath),
      entry.kind,
      "native",
    );
  }
  return withRuntimeTreeCopySlot(async () => {
    const operationDirectory =
      await createRuntimeTemporarySiblingDirectory(targetDir);
    const stagingDir = joinPath(operationDirectory, "new");
    const backupDir = joinPath(operationDirectory, "old");
    let targetBackedUp = false;
    let promoted = false;
    let backupMayExist = false;
    try {
      assertRuntimePathBudget(stagingDir, "directory", "native");
      for (const entry of args.manifest.entries) {
        assertRuntimePathBudget(
          joinPath(stagingDir, entry.relativePath),
          entry.kind,
          "native",
        );
      }
      const hadTarget = await runtimePathExistsStrict(targetDir);
      if (hadTarget) {
        await assertRuntimeMoveDestinationBudget(targetDir, backupDir);
      }
      await ensureRuntimeDirectoryStrict(stagingDir);
      for (const entry of args.manifest.entries) {
        const targetPath = joinPath(stagingDir, entry.relativePath);
        if (entry.kind === "directory") {
          await ensureRuntimeDirectory(targetPath);
        } else {
          await copyRuntimeFile({
            sourcePath: entry.absolutePath,
            targetPath,
          });
        }
      }
      await assertRuntimeMoveDestinationBudget(stagingDir, targetDir);
      if (hadTarget) {
        backupMayExist = true;
        await moveRuntimePath({
          sourcePath: targetDir,
          targetPath: backupDir,
        });
        targetBackedUp = true;
      }
      await moveRuntimePath({
        sourcePath: stagingDir,
        targetPath: targetDir,
      });
      promoted = true;
      if (targetBackedUp) {
        if (await removeRuntimePath(backupDir).catch(() => false)) {
          backupMayExist = false;
        }
      }
      return rebaseRuntimeTreeManifest(args.manifest, targetDir);
    } catch (error) {
      await removeRuntimePath(stagingDir).catch(() => undefined);
      try {
        if (
          targetBackedUp &&
          !promoted &&
          !(await runtimePathExistsStrict(targetDir))
        ) {
          await moveRuntimePath({
            sourcePath: backupDir,
            targetPath: targetDir,
          });
          backupMayExist = false;
        }
      } catch (recoveryError) {
        throw new AggregateError(
          [error, recoveryError],
          "Runtime tree recovery is required",
          { cause: error },
        );
      }
      throw error;
    } finally {
      if (!backupMayExist) {
        await removeRuntimePath(operationDirectory).catch(() => false);
      }
    }
  });
}

export async function copyRuntimeDirectory(args: {
  sourceDir: string;
  targetDir: string;
}) {
  const sourceDir = normalizeRuntimeFsPath(args.sourceDir);
  const targetDir = normalizeRuntimeFsPath(args.targetDir);
  if (!sourceDir || !targetDir) {
    return;
  }
  const manifest = await scanRuntimeTree(
    sourceDir,
    RUNTIME_TREE_POLICIES.general,
  );
  return copyRuntimeTree({ manifest, targetDir });
}
