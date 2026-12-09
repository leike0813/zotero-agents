import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openRunResultBundleReader } from "../../src/modules/workflowExecution/bundleIO";
import { withRuntimeTemporaryCleanup } from "../../src/modules/runtimePersistence";
import { listRuntimeLogs } from "../../src/modules/runtimeLogManager";
import { createStoreZipBytes } from "../../src/modules/zipStore";

async function mkTempRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "zs-run-result-bundle-"));
}

async function assertPathMissing(filePath: string) {
  try {
    await fs.access(filePath);
    assert.fail(`expected path to be missing: ${filePath}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

async function pathExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    return false;
  }
}

function comparablePath(filePath: string) {
  const ordinary = filePath.replace(/^\\\\\?\\/, "");
  return process.platform === "win32" ? ordinary.toLowerCase() : ordinary;
}

function installFailingRemoval(
  failingPath: string,
  failure: (recursive: boolean) => unknown = () =>
    new Error("Injected cleanup failure"),
) {
  const runtime = globalThis as {
    IOUtils?: Record<string, unknown>;
  };
  const previous = Object.getOwnPropertyDescriptor(runtime, "IOUtils");
  Object.defineProperty(runtime, "IOUtils", {
    configurable: true,
    writable: true,
    value: {
      ...((previous?.value as Record<string, unknown> | undefined) || {}),
      exists: async (candidate: string) => pathExists(candidate),
      remove: async (
        candidate: string,
        options?: { recursive?: boolean; ignoreAbsent?: boolean },
      ) => {
        if (comparablePath(candidate) === comparablePath(failingPath)) {
          throw await failure(options?.recursive === true);
        }
        await fs.rm(candidate, {
          recursive: options?.recursive === true,
          force: options?.ignoreAbsent === true,
        });
      },
    },
  });
  return () => {
    if (previous) Object.defineProperty(runtime, "IOUtils", previous);
    else Reflect.deleteProperty(runtime, "IOUtils");
  };
}

function assertCleanupDiagnostic(requestId: string) {
  assert.isAtLeast(listRuntimeLogs({ requestId, levels: ["warn"] }).length, 1);
}

describe("workflow run result bundle reader", function () {
  it("keeps long request identities out of temporary paths and disposes extracted bytes", async function () {
    const handle = await openRunResultBundleReader({
      result: {
        bundleBytes: createStoreZipBytes([
          { name: "result.txt", bytes: new TextEncoder().encode("result") },
        ]),
      },
      requestId: "request-".repeat(80),
    });
    let extracted = "";
    try {
      assert.equal(await handle.bundleReader.readText("result.txt"), "result");
      extracted = (await handle.bundleReader.getExtractedDir?.()) || "";
      assert.isNotEmpty(extracted);
    } finally {
      await handle.dispose();
    }
    await assertPathMissing(handle.bundlePath);
    await assertPathMissing(extracted);
  });

  it("opens bundle bytes as a temp zip and dispose removes the file", async function () {
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([1, 2, 3]) },
      requestId: "request-zip",
    });

    try {
      assert.isNotEmpty(handle.bundlePath);
      await fs.access(handle.bundlePath);
      assert.isOk(handle.bundleReader);
    } finally {
      await handle.dispose();
    }
    await assertPathMissing(handle.bundlePath);
    await assertPathMissing(path.dirname(handle.bundlePath));
  });

  it("opens a bundle directory without writing a temp file", async function () {
    const root = await mkTempRoot();
    try {
      const handle = await openRunResultBundleReader({
        result: { bundleDir: root },
        requestId: "request-dir",
      });

      assert.equal(handle.bundlePath, "");
      assert.equal(await handle.bundleReader.getExtractedDir?.(), root);
      await handle.dispose();
      await fs.access(root);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("opens an unavailable reader when no bundle source exists", async function () {
    const handle = await openRunResultBundleReader({
      result: {},
      requestId: "request-missing",
    });

    assert.equal(handle.bundlePath, "");
    try {
      await handle.bundleReader.readText("missing/entry.txt");
      assert.fail("expected unavailable reader to reject entry reads");
    } catch (error) {
      assert.include(
        error instanceof Error ? error.message : String(error),
        "does not provide bundle content",
      );
    }
    await handle.dispose();
  });

  it("dispose is idempotent for temp zip handles", async function () {
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([4, 5, 6]) },
      requestId: "request-idempotent",
    });
    const bundlePath = handle.bundlePath;

    await handle.dispose();
    await handle.dispose();
    await assertPathMissing(bundlePath);
  });

  it("non-empty bytes win over a bundle directory; empty bytes do not", async function () {
    const root = await mkTempRoot();
    try {
      const bytesHandle = await openRunResultBundleReader({
        result: {
          bundleBytes: new Uint8Array([7, 8, 9]),
          bundleDir: root,
        },
        requestId: "request-bytes-first",
      });
      assert.isNotEmpty(bytesHandle.bundlePath);
      await fs.access(bytesHandle.bundlePath);
      await bytesHandle.dispose();
      await assertPathMissing(bytesHandle.bundlePath);

      const dirHandle = await openRunResultBundleReader({
        result: {
          bundleBytes: new Uint8Array(0),
          bundleDir: root,
        },
        requestId: "request-empty-bytes",
      });
      assert.equal(dirHandle.bundlePath, "");
      assert.equal(await dirHandle.bundleReader.getExtractedDir?.(), root);
      await dirHandle.dispose();
      await fs.access(root);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("retains unexpected staging entries after removing only the held bundle file", async function () {
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([10, 11, 12]) },
      requestId: "request-staging-residual",
    });
    const stagingRoot = path.dirname(handle.bundlePath);
    const residualPath = path.join(stagingRoot, "residual.txt");
    try {
      await fs.writeFile(residualPath, "residual", "utf8");
      await handle.dispose();
      await assertPathMissing(handle.bundlePath);
      assert.equal(await fs.readFile(residualPath, "utf8"), "residual");
      await withRuntimeTemporaryCleanup(async () => undefined);
      assert.isEmpty(
        listRuntimeLogs({ requestId: "request-staging-residual" }),
      );
    } finally {
      await handle.dispose().catch(() => undefined);
      await fs.rm(stagingRoot, { recursive: true, force: true });
    }
  });

  it("retains a fallback ownership marker and releases the staging lease", async function () {
    const previousRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = [
      "C:\\runtime",
      "r".repeat(90),
      "s".repeat(90),
      "t".repeat(40),
    ].join("\\");
    let handle:
      | Awaited<ReturnType<typeof openRunResultBundleReader>>
      | undefined;
    let stagingRoot = "";
    try {
      handle = await openRunResultBundleReader({
        result: { bundleBytes: new Uint8Array([13, 14, 15]) },
        requestId: "request-staging-owner-marker",
      });
      stagingRoot = path.dirname(handle.bundlePath);
      const ownerPath = path.join(stagingRoot, ".owner.json");
      await fs.access(ownerPath);
      await handle.dispose();
      await assertPathMissing(handle.bundlePath);
      assert.isTrue(await pathExists(ownerPath));
      await withRuntimeTemporaryCleanup(async () => undefined);
      assert.isEmpty(
        listRuntimeLogs({ requestId: "request-staging-owner-marker" }),
      );
    } finally {
      await handle?.dispose().catch(() => undefined);
      if (stagingRoot) {
        await fs.rm(stagingRoot, { recursive: true, force: true });
      }
      if (previousRoot === undefined) {
        delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      } else {
        process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRoot;
      }
    }
  });

  it("keeps a staging directory that becomes nonempty during Gecko removal", async function () {
    const requestId = "request-staging-gecko-not-empty";
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([16, 17, 18]) },
      requestId,
    });
    const stagingRoot = path.dirname(handle.bundlePath);
    const residualPath = path.join(stagingRoot, "late-child.txt");
    const restore = installFailingRemoval(stagingRoot, async (recursive) => {
      assert.isFalse(recursive);
      await fs.writeFile(residualPath, "keep");
      return new DOMException(
        "Could not remove fixture: the directory is not empty (NS_ERROR_FILE_DIR_NOT_EMPTY)",
        "OperationError",
      );
    });
    try {
      await handle.dispose();
      await assertPathMissing(handle.bundlePath);
      assert.equal(await fs.readFile(residualPath, "utf8"), "keep");
      await withRuntimeTemporaryCleanup(async () => undefined);
      assert.isEmpty(listRuntimeLogs({ requestId }));
    } finally {
      restore();
      await handle.dispose();
      await fs.rm(stagingRoot, { recursive: true, force: true });
    }
  });

  it("records a staging-root removal failure without rejecting and releases ownership", async function () {
    this.timeout(20_000);
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([16, 17, 18]) },
      requestId: "request-staging-remove-failure",
    });
    const stagingRoot = path.dirname(handle.bundlePath);
    const restore = installFailingRemoval(stagingRoot);
    try {
      await handle.dispose();
      await assertPathMissing(handle.bundlePath);
      assert.isTrue(await pathExists(stagingRoot));
      await withRuntimeTemporaryCleanup(async () => undefined);
      assertCleanupDiagnostic("request-staging-remove-failure");
    } finally {
      restore();
      await handle.dispose().catch(() => undefined);
      await fs.rm(stagingRoot, { recursive: true, force: true });
    }
  });

  it("does not replace an original workflow failure with a staging cleanup failure", async function () {
    this.timeout(20_000);
    const handle = await openRunResultBundleReader({
      result: { bundleBytes: new Uint8Array([19, 20, 21]) },
      requestId: "request-original-error",
    });
    const stagingRoot = path.dirname(handle.bundlePath);
    const originalError = Object.assign(
      new Error("original workflow failure"),
      {
        code: "workflow_original_failure",
      },
    );
    const restore = installFailingRemoval(stagingRoot);
    let caught: unknown;
    try {
      try {
        throw originalError;
      } finally {
        await handle.dispose();
      }
    } catch (error) {
      caught = error;
    } finally {
      restore();
      await handle.dispose().catch(() => undefined);
      await fs.rm(stagingRoot, { recursive: true, force: true });
    }
    assert.strictEqual(caught, originalError);
    assertCleanupDiagnostic("request-original-error");
  });

  it("keeps recursive extraction cleanup semantics and releases its lease on failure", async function () {
    this.timeout(20_000);
    const handle = await openRunResultBundleReader({
      result: {
        bundleBytes: createStoreZipBytes([
          { name: "result.txt", bytes: new TextEncoder().encode("result") },
        ]),
      },
      requestId: "request-extraction-cleanup-failure",
    });
    const extractedRoot = await handle.bundleReader.getExtractedDir?.();
    assert.isNotEmpty(extractedRoot);
    const restore = extractedRoot
      ? installFailingRemoval(extractedRoot)
      : () => undefined;
    try {
      await handle.dispose();
      assert.isTrue(await pathExists(extractedRoot!));
      await withRuntimeTemporaryCleanup(async () => undefined);
      assertCleanupDiagnostic("request-extraction-cleanup-failure");
    } finally {
      restore();
      await handle.dispose().catch(() => undefined);
      if (extractedRoot) {
        await fs.rm(extractedRoot, { recursive: true, force: true });
      }
    }
  });
});
