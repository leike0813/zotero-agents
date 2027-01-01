import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openRunResultBundleReader } from "../../src/modules/workflowExecution/bundleIO";
import { validateSkillRunSubmission } from "../../src/modules/skillRunFinalizer";
import {
  cleanupUnclaimedWorkflowBundles,
  disposeWorkflowSubmissionBundle,
  stageWorkflowSubmissionBundle,
} from "../../src/modules/workflowExecution/managedSubmissionBundle";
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

async function writeWorkflowSubmissionBundle(
  root: string,
  result: unknown,
  manifest: unknown = { namespace: "workflow-test", version: 1 },
) {
  const namespace = "workflow-test";
  const resultPath = path.join(root, "result", namespace, "result.json");
  const manifestPath = path.join(root, "bundle", namespace, "manifest.json");
  await fs.mkdir(path.dirname(resultPath), { recursive: true });
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(
    resultPath,
    typeof result === "string" ? result : JSON.stringify(result),
    "utf8",
  );
  await fs.writeFile(manifestPath, JSON.stringify(manifest), "utf8");
  return `result/${namespace}/result.json`;
}

async function expectRejected(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error;
  }
  assert.fail("expected operation to reject");
}

function mutateZipTimestamps(bytes: Uint8Array) {
  const output = bytes.slice();
  const view = new DataView(
    output.buffer,
    output.byteOffset,
    output.byteLength,
  );
  let cursor = 0;
  while (cursor + 4 <= output.byteLength) {
    if (
      view.getUint32(cursor, true) === 0x04034b50 &&
      cursor + 14 <= output.byteLength
    ) {
      view.setUint16(cursor + 10, 0x1234, true);
      view.setUint16(cursor + 12, 0x5678, true);
    } else if (
      view.getUint32(cursor, true) === 0x02014b50 &&
      cursor + 16 <= output.byteLength
    ) {
      view.setUint16(cursor + 12, 0x1234, true);
      view.setUint16(cursor + 14, 0x5678, true);
    }
    cursor += 1;
  }
  return output;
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

describe("managed workflow submission bundle", function () {
  let previousRuntimeRoot: string | undefined;
  let runtimeRoot: string;

  beforeEach(async function () {
    previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    runtimeRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-managed-submission-runtime-"),
    );
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = runtimeRoot;
  });

  afterEach(async function () {
    if (previousRuntimeRoot === undefined) {
      delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    } else {
      process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
    }
    await fs.rm(runtimeRoot, { recursive: true, force: true });
  });

  for (const skill of [
    "export-research-bundle",
    "manuscript-literature-framing",
  ])
    it(`stages a portable ${skill} manifest without rewriting its source`, async function () {
      const root = runtimeRoot;
      const name = `result/${skill}-artifacts.json`;
      const selection = "result/research-selection.json";
      const payload =
        skill === "export-research-bundle"
          ? {
              kind: "research_bundle_selection",
              title: "A",
              article_type: "review",
              topic_count: 1,
              core_paper_count: 1,
              related_paper_count: 1,
              selection_manifest_path: selection,
              artifact_manifest_path: name,
            }
          : {
              kind: "writing.manuscript_literature_framing",
              title: "A",
              language: "en",
              artifact_manifest_path: name,
            };
      const outputSchema = JSON.parse(
        await fs.readFile(
          `skills_builtin/${skill}/assets/output.schema.json`,
          "utf8",
        ),
      );
      await fs.mkdir(path.join(root, "result"));
      const manifest = path.join(root, name);
      const file = path.join(root, selection);
      await fs.writeFile(file, "{}");
      const validate = async (value: string) => {
        await fs.writeFile(manifest, JSON.stringify({ entry: value }));
        return validateSkillRunSubmission({
          workspaceDir: root,
          outputSchema,
          payload,
          allowAbsolutePaths: false,
          resolveArtifactFile: async (relative) => {
            assert.isFalse(path.isAbsolute(relative));
            const absolute = path.join(root, relative);
            await fs.access(absolute);
            return absolute;
          },
        });
      };
      for (const bad of [
        root + "-other/secret",
        root + "/../secret",
        "result/missing.json",
      ])
        assert.isFalse((await validate(bad)).ok);
      const checked = await validate(file);
      assert.isTrue(checked.ok, checked.errors.join(", "));
      const staged = await stageWorkflowSubmissionBundle(
        {
          inlineJson: JSON.stringify(payload),
          workspace: {
            root,
            artifacts: checked.artifactRefs,
            manifestCopies: checked.manifestCopies,
          },
        },
        "result/pi/result.json",
      );
      try {
        assert.deepEqual(
          JSON.parse(await fs.readFile(path.join(staged.path, name), "utf8")),
          { entry: selection },
        );
        assert.equal(
          await fs.readFile(path.join(staged.path, selection), "utf8"),
          "{}",
        );
        assert.equal(
          await fs.readFile(manifest, "utf8"),
          JSON.stringify({ entry: file }),
        );
      } finally {
        await staged.dispose();
      }
    });

  it("copies only declared Pi artifacts and protects the result envelope", async function () {
    const source = await mkTempRoot();
    const resultPath = "result/pi/result.json";
    const stage = (artifacts: string[]) =>
      stageWorkflowSubmissionBundle(
        {
          inlineJson: JSON.stringify({ answer: 42 }),
          workspace: { root: source, artifacts },
        },
        resultPath,
      );
    try {
      await fs.mkdir(path.join(source, "artifacts"));
      await fs.writeFile(path.join(source, "artifacts/report.md"), "report");
      await fs.writeFile(path.join(source, "private.txt"), "private");
      await fs.mkdir(path.join(source, "result/pi"), { recursive: true });
      await fs.writeFile(path.join(source, resultPath), "overwrite");
      await fs.writeFile(path.join(source, "result/pi/digest.md"), "digest");
      const staged = await stage([
        "artifacts/report.md",
        "result/pi/digest.md",
      ]);
      try {
        assert.equal(
          await fs.readFile(
            path.join(staged.path, "result/pi/digest.md"),
            "utf8",
          ),
          "digest",
        );
        assert.equal(
          await fs.readFile(
            path.join(staged.path, "artifacts/report.md"),
            "utf8",
          ),
          "report",
        );
        await assertPathMissing(path.join(staged.path, "private.txt"));
      } finally {
        await staged.dispose();
      }
      for (const unsafe of [
        "../private.txt",
        resultPath,
        "bundle/pi/manifest.json",
      ])
        await expectRejected(() => stage([unsafe]));
    } finally {
      await fs.rm(source, { recursive: true, force: true });
    }
  });

  it("takes directory custody before the source disappears and disposes only its owned root", async function () {
    const source = await mkTempRoot();
    try {
      const resultJsonPath = await writeWorkflowSubmissionBundle(source, {
        status: "ok",
        values: [3, 2, 1],
      });
      const staged = await stageWorkflowSubmissionBundle(
        source,
        resultJsonPath,
      );
      const stagedRoot = path.dirname(staged.path);
      try {
        await fs.rm(source, { recursive: true, force: true });
        assert.deepEqual(
          JSON.parse(
            await fs.readFile(
              path.join(staged.path, ...resultJsonPath.split("/")),
              "utf8",
            ),
          ),
          { status: "ok", values: [3, 2, 1] },
        );
        assert.deepEqual(
          JSON.parse(
            await fs.readFile(
              path.join(staged.path, "bundle/workflow-test/manifest.json"),
              "utf8",
            ),
          ),
          { namespace: "workflow-test", version: 1 },
        );
      } finally {
        await staged.dispose();
      }
      await assertPathMissing(stagedRoot);
      await staged.dispose();
      await assertPathMissing(stagedRoot);
    } finally {
      await fs.rm(source, { recursive: true, force: true });
    }
  });

  it("cleans abandoned reservations while protecting claimed and current submissions", async function () {
    const current = await stageWorkflowSubmissionBundle(
      { inlineJson: "{}" },
      "result/unit/result.json",
    );
    const root = path.dirname(path.dirname(current.path));
    const claimed = path.join(root, ".zs-1-1", "bundle");
    const abandoned = path.join(root, ".zs-2-2", "bundle");
    for (const dir of [claimed, abandoned])
      await fs.mkdir(dir, { recursive: true });
    await cleanupUnclaimedWorkflowBundles(Date.now(), new Set([claimed]));
    assert.isTrue(await pathExists(current.path));
    assert.isTrue(await pathExists(claimed));
    await assertPathMissing(path.dirname(abandoned));
  });

  it("derives one identity from canonical result JSON and stable relative file content", async function () {
    const firstRoot = await mkTempRoot();
    const secondRoot = await mkTempRoot();
    try {
      const firstResultPath = await writeWorkflowSubmissionBundle(
        firstRoot,
        '{"status":"ok","details":{"count":2,"nested":{"b":true,"a":false}}}',
        { version: 1, namespace: "workflow-test" },
      );
      const secondResultPath = await writeWorkflowSubmissionBundle(
        secondRoot,
        ' { "details": { "nested": { "a": false, "b": true }, "count": 2 }, "status": "ok" } ',
        { namespace: "workflow-test", version: 1 },
      );

      const first = await stageWorkflowSubmissionBundle(
        firstRoot,
        firstResultPath,
      );
      const second = await stageWorkflowSubmissionBundle(
        secondRoot,
        secondResultPath,
      );
      try {
        assert.equal(first.identity, second.identity);
        await fs.writeFile(
          path.join(secondRoot, "report.md"),
          "Different result material",
        );
        const changed = await stageWorkflowSubmissionBundle(
          secondRoot,
          secondResultPath,
        );
        try {
          assert.notEqual(changed.identity, first.identity);
        } finally {
          await changed.dispose();
        }
        await writeWorkflowSubmissionBundle(
          secondRoot,
          {},
          {
            files: [{ path: "report.md", size: 0, sha256: "0".repeat(64) }],
          },
        );
        const invalid = await expectRejected(() =>
          stageWorkflowSubmissionBundle(secondRoot, secondResultPath),
        );
        assert.propertyVal(invalid, "code", "invalid_bundle");
      } finally {
        await first.dispose();
        await second.dispose();
      }
    } finally {
      await fs.rm(firstRoot, { recursive: true, force: true });
      await fs.rm(secondRoot, { recursive: true, force: true });
    }
  });

  it("preserves identity across directory and repacked ZIP delivery", async function () {
    const resultPath = await writeWorkflowSubmissionBundle(runtimeRoot, {
      value: 3,
    });
    const manifestPath = "bundle/workflow-test/manifest.json";
    const source = await mkTempRoot();
    try {
      await writeWorkflowSubmissionBundle(source, { value: 3 });
      const entries = await Promise.all(
        [resultPath, manifestPath].map(async (name) => ({
          name,
          bytes: await fs.readFile(path.join(runtimeRoot, name)),
        })),
      );
      const zip = path.join(runtimeRoot, "submitted.zip");
      await fs.writeFile(
        zip,
        mutateZipTimestamps(createStoreZipBytes(entries)),
      );
      const directory = await stageWorkflowSubmissionBundle(source, resultPath);
      const archive = await stageWorkflowSubmissionBundle(zip, resultPath);
      try {
        assert.equal(archive.identity, directory.identity);
      } finally {
        await archive.dispose();
        await directory.dispose();
      }
      await expectRejected(() => disposeWorkflowSubmissionBundle(source));
      assert.isTrue(await pathExists(source));
    } finally {
      await fs.rm(source, { recursive: true, force: true });
    }
  });
});
