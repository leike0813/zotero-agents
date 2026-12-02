import { joinPath } from "../utils/path";
import { recordLeakProbeTempArtifactForTests } from "../modules/testLeakProbeTempArtifacts";
import { executeOneShotSubprocess } from "../platform/subprocess";
import {
  ensureRuntimeDirectoryStrict,
  readRuntimeTextFileStrict,
  reserveRuntimeTemporaryDirectory,
  toRuntimeNativeFsPath,
  type RuntimeTemporaryDirectory,
} from "../modules/runtimePersistence";
import { normalizeNativeLocalPath } from "../utils/path";
import {
  inspectOpenGeckoWorkflowZip,
  inspectWorkflowZip,
  verifyExtractedWorkflowFile,
  withCompatibleWorkflowZipSource,
} from "./archive";
import { reserveRuntimeTransferSpace } from "../modules/runtimeFileTransfer";

function hasZoteroZipRuntime() {
  const runtime = globalThis as {
    Cc?: Record<string, { createInstance: (iface: unknown) => any }>;
    Ci?: Record<string, unknown> & {
      nsIZipReader?: unknown;
      nsIConverterInputStream?: { DEFAULT_REPLACEMENT_CHARACTER: number };
    };
    Zotero?: { File?: { pathToFile: (targetPath: string) => unknown } };
  };
  return (
    !!runtime.Cc &&
    !!runtime.Ci?.nsIZipReader &&
    typeof runtime.Zotero?.File?.pathToFile === "function"
  );
}

function safeZipEntrySegments(entryPath: string) {
  const normalized = String(entryPath || "").replace(/\\/g, "/");
  if (
    !normalized ||
    normalized.startsWith("/") ||
    /^[A-Za-z]:\//.test(normalized)
  ) {
    throw new Error(`Unsafe zip entry path: ${entryPath}`);
  }
  const segments = normalized.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error(`Unsafe zip entry path: ${entryPath}`);
  }
  return segments;
}

function extractionRelativePaths(entryNames: string[]) {
  return entryNames.map((entryName) => ({
    path: safeZipEntrySegments(entryName).join("/"),
    kind: entryName.endsWith("/") ? ("directory" as const) : ("file" as const),
  }));
}

function absoluteOrdinaryPath(pathRaw: string) {
  const path = normalizeNativeLocalPath(pathRaw);
  if (/^(?:[A-Za-z]:[\\/]|[\\/])/.test(path)) return path;
  const cwd = (
    globalThis as { process?: { cwd?: () => string } }
  ).process?.cwd?.();
  if (!cwd)
    throw new Error(
      "A runtime working directory is required to extract a bundle",
    );
  return joinPath(cwd, path);
}

export class ZipBundleReader {
  private extractedDirPromise: Promise<string> | null = null;
  private extractedDirScope: RuntimeTemporaryDirectory | null = null;
  private extractionSpace: Awaited<
    ReturnType<typeof reserveRuntimeTransferSpace>
  > | null = null;
  private disposed = false;
  private disposePromise: Promise<void> | null = null;

  private async cleanupExtraction(scope: RuntimeTemporaryDirectory) {
    try {
      await scope.cleanup();
    } finally {
      this.extractionSpace?.release();
      this.extractionSpace = null;
      scope.release();
    }
  }

  constructor(private readonly bundlePath: string) {}

  private async reserveExtractionDirectory(
    entryNames: string[],
    expandedBytes: number,
  ) {
    const scope = await reserveRuntimeTemporaryDirectory({
      category: "workflow-bundle-extract",
      relativePaths: extractionRelativePaths(entryNames),
    });
    try {
      scope.path = absoluteOrdinaryPath(scope.path);
      const reservation = await reserveRuntimeTransferSpace(
        scope.path,
        expandedBytes + 65536 * (entryNames.length + 1),
      );
      if (this.disposed) {
        reservation.release();
        throw new Error("Zip bundle reader is disposed");
      }
      this.extractionSpace = reservation;
      return scope;
    } catch (error) {
      await this.cleanupExtraction(scope).catch(() => undefined);
      throw error;
    }
  }

  private async ensureExtractedDirInZotero() {
    if (this.extractedDirPromise) {
      return this.extractedDirPromise;
    }
    if (this.disposed) throw new Error("Zip bundle reader is disposed");
    const runtime = globalThis as unknown as {
      Cc: Record<string, { createInstance: (iface: unknown) => any }>;
      Ci: Record<string, unknown> & {
        nsIZipReader: unknown;
      };
      Zotero: { File: { pathToFile: (targetPath: string) => unknown } };
    };
    this.extractedDirPromise = withCompatibleWorkflowZipSource(
      this.bundlePath,
      undefined,
      async (sourcePath) => {
        const zipReader = runtime.Cc[
          "@mozilla.org/libjar/zip-reader;1"
        ].createInstance(runtime.Ci.nsIZipReader);
        let scope: RuntimeTemporaryDirectory | null = null;
        try {
          zipReader.open(
            runtime.Zotero.File.pathToFile(toRuntimeNativeFsPath(sourcePath)),
          );
          const inspection = await inspectOpenGeckoWorkflowZip(zipReader);
          const entryNames = inspection.relativePaths.map((entry) =>
            entry.kind === "directory" ? entry.path + "/" : entry.path,
          );
          scope = await this.reserveExtractionDirectory(
            entryNames,
            inspection.totalUncompressedBytes,
          );
          const extractedDir = scope.path;
          recordLeakProbeTempArtifactForTests({
            kind: "zip-extracted-dir",
            path: extractedDir,
          });
          for (const entry of inspection.entries) {
            const entryName = entry.directory ? entry.name + "/" : entry.name;
            const segments = safeZipEntrySegments(entryName);
            const targetPath = joinPath(extractedDir, ...segments);
            if (entryName.endsWith("/")) {
              await ensureRuntimeDirectoryStrict(targetPath);
              continue;
            }
            const parentSegments = segments.slice(0, -1);
            if (parentSegments.length > 0) {
              await ensureRuntimeDirectoryStrict(
                joinPath(extractedDir, ...parentSegments),
              );
            }
            await zipReader.extract(
              entryName,
              runtime.Zotero.File.pathToFile(toRuntimeNativeFsPath(targetPath)),
            );
            const size = await verifyExtractedWorkflowFile(
              targetPath,
              entry.uncompressedSize,
            );
            await this.extractionSpace?.consumed(size);
          }
          this.extractedDirScope = scope;
          scope = null;
          return extractedDir;
        } catch (error) {
          if (scope) await this.cleanupExtraction(scope).catch(() => undefined);
          throw error;
        } finally {
          zipReader.close();
        }
      },
    );
    return this.extractedDirPromise;
  }

  private async ensureExtractedDirInNode() {
    if (!this.extractedDirPromise) {
      if (this.disposed) throw new Error("Zip bundle reader is disposed");
      this.extractedDirPromise = withCompatibleWorkflowZipSource(
        this.bundlePath,
        undefined,
        async (sourcePath) => {
          let scope: RuntimeTemporaryDirectory | null = null;
          try {
            const inspection = await inspectWorkflowZip(sourcePath);
            const entries = inspection.relativePaths.map((entry) =>
              entry.kind === "directory" ? entry.path + "/" : entry.path,
            );
            scope = await this.reserveExtractionDirectory(
              entries,
              inspection.totalUncompressedBytes,
            );
            const tmpDir = scope.path;
            recordLeakProbeTempArtifactForTests({
              kind: "zip-extracted-dir",
              path: tmpDir,
            });
            const processObj = globalThis as {
              process?: { platform?: string };
            };
            const request =
              processObj.process?.platform === "win32"
                ? {
                    command: "powershell",
                    args: [
                      "-NoProfile",
                      "-NonInteractive",
                      "-Command",
                      [
                        "$ErrorActionPreference = 'Stop'",
                        "Add-Type -AssemblyName System.IO.Compression.FileSystem",
                        `[System.IO.Compression.ZipFile]::ExtractToDirectory('${absoluteOrdinaryPath(sourcePath).replace(/'/g, "''")}', '${tmpDir.replace(/'/g, "''")}')`,
                      ].join("; "),
                    ],
                    hidden: true,
                  }
                : {
                    command: "unzip",
                    args: [
                      "-q",
                      absoluteOrdinaryPath(sourcePath),
                      "-d",
                      tmpDir,
                    ],
                  };
            const result = await executeOneShotSubprocess(request);
            if (result.outcome !== "exited" || result.exitCode !== 0) {
              throw new Error(
                `Failed to extract workflow bundle: ${result.stderr || result.outcome}`,
              );
            }
            for (const entry of inspection.entries) {
              if (entry.directory) continue;
              const target = joinPath(tmpDir, ...entry.name.split("/"));
              const size = await verifyExtractedWorkflowFile(
                target,
                entry.uncompressedSize,
              );
              await this.extractionSpace?.consumed(size);
            }
            this.extractedDirScope = scope;
            scope = null;
            return tmpDir;
          } catch (error) {
            if (scope)
              await this.cleanupExtraction(scope).catch(() => undefined);
            throw error;
          }
        },
      );
    }
    return this.extractedDirPromise;
  }

  async getExtractedDir() {
    if (this.disposed) throw new Error("Zip bundle reader is disposed");
    if (hasZoteroZipRuntime()) {
      return this.ensureExtractedDirInZotero();
    }
    return this.ensureExtractedDirInNode();
  }

  async readText(entryPath: string) {
    const extractedDir = await this.getExtractedDir();
    const targetPath = joinPath(
      extractedDir,
      ...safeZipEntrySegments(entryPath),
    );
    return readRuntimeTextFileStrict(targetPath);
  }

  dispose(): Promise<void> {
    if (!this.disposePromise) {
      this.disposePromise = (async () => {
        this.disposed = true;
        if (this.extractedDirPromise) {
          await this.extractedDirPromise.catch(() => undefined);
        }
        const scope = this.extractedDirScope;
        this.extractedDirScope = null;
        if (scope) await this.cleanupExtraction(scope);
      })();
    }
    return this.disposePromise;
  }
}
