import { assert } from "chai";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import {
  createZoteroHostPreparedFiles,
  createZoteroHostPreparedFileStager,
  WorkflowStoredAttachmentInputError,
} from "../../src/modules/zoteroHost/zoteroHostPreparedFiles";
import {
  configureMutationAuthorityRuntimeForTests,
  executeReservedMutation,
  MutationAuthorityAdmissionError,
  resetMutationAuthorityRuntimeForTests,
} from "../../src/modules/zoteroHostMutationAuthority";
import { createWorkflowHostApi } from "../../src/workflows/hostApi";
import type {
  MutationRequestByOperation,
  WorkflowAttachmentCreateRequestDto,
  WorkflowFileRef,
} from "../../src/workflows/types";
import { normalizeAttachmentFilename } from "../../src/platform/path";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertRuntimePathBudget } from "../../src/modules/runtimePersistence";
import { createRuntimeBoundZoteroHostPreparedFiles } from "../../src/modules/zoteroHost/zoteroHostPreparedFiles";
import { createCanonicalStoredAttachmentSource } from "../../src/workflows/workflowHostOwners";

function storedAttachmentCreateInput(
  operationId: string,
  title = "Original",
): MutationRequestByOperation["attachments.create"] {
  return {
    operation: "attachments.create",
    operationId,
    placement: { kind: "top_level", libraryId: 1 },
    metadata: { title },
    source: {
      kind: "stored_file",
      content: {
        schema: "zotero-agents.attachment-content.v1",
        identity: "sha256:content-a",
        main: {
          relativePath: "paper.pdf",
          sizeBytes: 17,
          sha256: "sha256:main-a",
        },
        companions: [],
      },
    },
  };
}

function storedAttachmentCreateRequest(
  operationId: string,
  source: WorkflowFileRef,
  title = "Original",
): WorkflowAttachmentCreateRequestDto {
  return {
    operationId,
    placement: { kind: "top_level" as const, libraryId: 1 },
    metadata: { title },
    source: {
      kind: "stored_file",
      main: { source },
    },
  };
}

describe("Workflow Stored Attachment Preparation", function () {
  it("prepares a long native source and companions through short compatible staging", async function () {
    const previous = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-prepared-long-"));
    const directory = path.join(
      root,
      "a".repeat(90),
      "b".repeat(90),
      "c".repeat(60),
    );
    await fs.mkdir(directory, { recursive: true });
    const source = path.join(directory, "paper.md");
    const image = path.join(directory, "image.png");
    await fs.writeFile(source, "![image](assets/image.png)");
    await fs.writeFile(image, "image bytes");
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = directory;
    const owner = createRuntimeBoundZoteroHostPreparedFiles();
    try {
      const prepared = await owner.prepareStoredAttachment({
        path: source,
        companionFiles: [
          { sourcePath: image, relativePath: "assets/image.png" },
        ],
      });
      const resolved = await owner.resolveStoredAttachment(prepared);
      assertRuntimePathBudget(resolved.mainPath);
      assert.equal(
        await fs.readFile(resolved.mainPath, "utf8"),
        "![image](assets/image.png)",
      );
      assert.equal(resolved.companionPaths[0].relativePath, "assets/image.png");
      assert.equal(
        await fs.readFile(resolved.companionPaths[0].path, "utf8"),
        "image bytes",
      );
      await resolved.cleanup();
    } finally {
      await owner.dispose();
      if (previous === undefined) delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previous;
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  beforeEach(function () {
    resetPluginStateStoreForTests();
    resetMutationAuthorityRuntimeForTests();
  });

  afterEach(function () {
    resetPluginStateStoreForTests();
    resetMutationAuthorityRuntimeForTests();
  });

  it("keeps staged paths private while revalidating an immutable source snapshot", async function () {
    const files = new Map<string, Uint8Array>([
      ["/stage/main.pdf", new TextEncoder().encode("main")],
      ["/stage/assets/data.bin", new TextEncoder().encode("data")],
    ]);
    let cleaned = 0;
    const preparedFiles = createZoteroHostPreparedFiles({
      async stageStoredAttachmentSources() {
        return {
          stagingDirectory: "/stage",
          mainFilename: "main.pdf",
          stagedMainPath: "/stage/main.pdf",
          entries: [
            {
              relativePath: "assets/data.bin",
              stagedPath: "/stage/assets/data.bin",
            },
          ],
          async cleanup() {
            cleaned += 1;
          },
        };
      },
      async readBytes(path) {
        const bytes = files.get(path);
        if (!bytes) throw new Error("missing staged file");
        return bytes;
      },
    });

    const defaultMetadata = {
      title: "Upload title",
      contentType: "application/pdf",
    };
    const prepared = await preparedFiles.prepareStoredAttachment({
      path: "/source/main.pdf",
      defaultMetadata,
    });
    assert.isTrue(Object.isFrozen(prepared.snapshot));
    assert.equal(prepared.snapshot.main.relativePath, "main.pdf");
    assert.equal(prepared.snapshot.main.sizeBytes, 4);
    assert.match(prepared.snapshot.main.sha256, /^[a-f0-9]{64}$/);
    assert.notProperty(prepared.snapshot.main, "path");
    const canonical = createCanonicalStoredAttachmentSource(
      {
        main: {
          source: { kind: "local_path", path: "/source/main.pdf" },
        },
      },
      prepared.snapshot,
    );
    assert.match(canonical.content.main.sha256, /^sha256:[a-f0-9]{64}$/);
    assert.match(
      canonical.content.companions[0].sha256,
      /^sha256:[a-f0-9]{64}$/,
    );

    const resolved = await preparedFiles.resolveStoredAttachment(prepared);
    assert.equal(resolved.mainPath, "/stage/main.pdf");
    assert.deepEqual(resolved.defaultMetadata, defaultMetadata);
    assert.isTrue(Object.isFrozen(resolved.defaultMetadata));
    assert.notProperty(prepared.snapshot, "defaultMetadata");
    files.set("/stage/main.pdf", new TextEncoder().encode("changed"));
    try {
      await preparedFiles.resolveStoredAttachment(prepared);
      assert.fail("expected source revalidation to fail");
    } catch (error) {
      assert.match(String(error), /source changed/);
    }
    await resolved.cleanup();
    assert.equal(cleaned, 1);
  });

  it("retries staged residue after a failed cleanup instead of dropping it", async function () {
    let attempts = 0;
    const preparedFiles = createZoteroHostPreparedFiles({
      async stageStoredAttachmentSources() {
        return {
          stagingDirectory: "/stage",
          mainFilename: "main.pdf",
          stagedMainPath: "/stage/main.pdf",
          entries: [],
          async cleanup() {
            attempts += 1;
            if (attempts === 1) throw new Error("staging cleanup failed");
          },
        };
      },
      async readBytes() {
        return new TextEncoder().encode("main");
      },
    });
    const prepared = await preparedFiles.prepareStoredAttachment({
      path: "/source/main.pdf",
    });
    try {
      await preparedFiles.dispose();
      assert.fail("expected the first cleanup to fail");
    } catch (error) {
      assert.match(String(error), /staging cleanup failed/);
    }
    assert.equal(attempts, 1);
    // Dispose is irreversible for the capability even when cleanup failed, but
    // every dispose call still retries the residue it could not release.
    try {
      await preparedFiles.resolveStoredAttachment(prepared);
      assert.fail("expected a disposed scope to reject prepared files");
    } catch (error) {
      assert.match(String(error), /disposed/);
    }
    await preparedFiles.dispose();
    assert.equal(attempts, 2);
    await preparedFiles.dispose();
    assert.equal(attempts, 2);
    try {
      await preparedFiles.resolveStoredAttachment(prepared);
      assert.fail("expected the released scope to reject prepared files");
    } catch (error) {
      assert.match(String(error), /disposed/);
    }
  });

  it("validates all sources before exposing staged files", async function () {
    const events: string[] = [];
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "/managed/tmp/attachment-import",
      async validateSource(path) {
        events.push("validate:" + path);
      },
      async ensureDirectory() {},
      async copyFile(sourcePath, targetPath) {
        events.push("copy:" + sourcePath + "->" + targetPath);
      },
      async removePath() {},
    });

    const staged = await stage({
      path: "/source/main.pdf",
      companionFiles: [
        {
          sourcePath: "/source/assets/image.png",
          relativePath: "assets/image.png",
        },
      ],
    });
    assert.deepEqual(events.slice(0, 2), [
      "validate:/source/main.pdf",
      "validate:/source/assets/image.png",
    ]);
    assert.match(staged.stagedMainPath, /^\/managed\/tmp\/attachment-import\//);
    assert.deepEqual(
      staged.entries.map((entry) => entry.relativePath),
      ["assets/image.png"],
    );
    assert.isTrue(
      events.slice(2).every((entry) => entry.includes("/managed/tmp/")),
    );
  });

  it("fits a generated attachment name to the complete Windows staging path", async function () {
    const copied: string[] = [];
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => `C:\\${"s".repeat(180)}`,
      async ensureDirectory() {},
      async copyFile(_source, target) {
        assert.isAtMost(target.length, 259);
        copied.push(target);
      },
      async removePath() {},
    });
    const result = await stage({
      path: "/source/paper.pdf",
      targetFilename: `${"文献".repeat(40)}.pdf`,
      defaultMetadata: { title: "Complete human-readable title" },
    });
    assert.match(result.mainFilename, /\.pdf$/);
    assert.isAtMost(result.stagedMainPath.length, 259);
    assert.deepEqual(copied, [result.stagedMainPath]);
  });

  it("rejects a companion path budget before creating or copying any staged content", async function () {
    const effects: string[] = [];
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "C:\\managed",
      async ensureDirectory() {
        effects.push("mkdir");
      },
      async copyFile() {
        effects.push("copy");
      },
      async removePath() {
        effects.push("remove");
      },
    });
    let failure: unknown;
    try {
      await stage({
        path: "/source/main.pdf",
        companionFiles: [
          {
            sourcePath: "/source/image.png",
            relativePath: `${"a".repeat(140)}/${"b".repeat(140)}.png`,
          },
        ],
      });
    } catch (error) {
      failure = error;
    }
    assert.propertyVal(failure, "code", "resource_limited");
    assert.deepEqual(effects, []);
  });

  it("does not clean a staging directory whose exclusive reservation failed", async function () {
    let cleaned = false;
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "/managed",
      async ensureDirectory(_path, exclusive) {
        if (exclusive)
          throw Object.assign(new Error("reserved"), { code: "conflict" });
      },
      async copyFile() {},
      async removePath() {
        cleaned = true;
      },
    });
    let failure: unknown;
    try {
      await stage({ path: "/source/main.pdf" });
    } catch (error) {
      failure = error;
    }
    assert.propertyVal(failure, "code", "conflict");
    assert.isFalse(cleaned);
  });

  it("rejects unsafe or colliding companion targets before staging", async function () {
    let copied = false;
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "/managed/tmp/attachment-import",
      async ensureDirectory() {},
      async copyFile() {
        copied = true;
      },
      async removePath() {},
    });
    for (const companionFiles of [
      [{ sourcePath: "/source/data.bin", relativePath: "../data.bin" }],
      [{ sourcePath: "/source/hidden.bin", relativePath: ".files/data.bin" }],
      [
        {
          sourcePath: "/source/hidden.bin",
          relativePath: "assets/.cache/data.bin",
        },
      ],
      [{ sourcePath: "/source/reserved.bin", relativePath: "assets/LPT³.txt" }],
      [
        { sourcePath: "/source/A.bin", relativePath: "assets/Data.bin" },
        { sourcePath: "/source/B.bin", relativePath: "assets/data.bin" },
      ],
    ]) {
      try {
        await stage({ path: "/source/main.pdf", companionFiles });
        assert.fail("expected invalid companion targets");
      } catch (error) {
        assert.instanceOf(error, WorkflowStoredAttachmentInputError);
      }
    }
    assert.isFalse(copied);
  });

  it("cleans staging after a source copy failure", async function () {
    let cleaned = false;
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "/managed/tmp/attachment-import",
      async ensureDirectory() {},
      async copyFile() {
        throw new Error("source is unreadable");
      },
      async removePath() {
        cleaned = true;
      },
    });
    try {
      await stage({ path: "/source/main.pdf" });
      assert.fail("expected staging to fail");
    } catch (error) {
      assert.include(String(error), "source is unreadable");
    }
    assert.isTrue(cleaned);
  });

  it("normalizes portable attachment filenames within the UTF-8 byte limit", function () {
    assert.equal(
      normalizeAttachmentFilename("AiFed: adaptive.pdf"),
      "AiFed_ adaptive.pdf",
    );
    assert.equal(normalizeAttachmentFilename("CON.txt"), "_CON.txt");
    assert.equal(normalizeAttachmentFilename("COM¹.pdf"), "_COM¹.pdf");
    assert.equal(
      normalizeAttachmentFilename(".hidden.论文.pdf"),
      "_hidden.论文.pdf",
    );
    assert.equal(normalizeAttachmentFilename("trailing. "), "trailing");
    assert.equal(
      normalizeAttachmentFilename("论文".repeat(100) + ".pdf").endsWith(".pdf"),
      true,
    );
    assert.isAtMost(
      new TextEncoder().encode(
        normalizeAttachmentFilename("论文".repeat(100) + ".pdf"),
      ).byteLength,
      180,
    );
    for (const longName of [
      "paper." + "e".repeat(21),
      "a ".repeat(100) + ".",
    ]) {
      const normalized = normalizeAttachmentFilename(longName);
      assert.isAtMost(new TextEncoder().encode(normalized).byteLength, 180);
      assert.notMatch(normalized, /[. ]$/);
    }
    for (const [name, budget] of [
      ["CONSOLE.pdf", 7],
      ["COM1long.pdf", 8],
      ["论文".repeat(40) + ".pdf", 14],
    ] as const) {
      const normalized = normalizeAttachmentFilename(name, budget);
      assert.notMatch(
        normalized,
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i,
      );
      assert.isAtMost(new TextEncoder().encode(normalized).byteLength, budget);
      assert.isTrue(normalized.endsWith(".pdf"));
    }
  });

  it("rejects symlink sources and overlapping file or directory targets before staging", async function () {
    let copied = false;
    const stage = createZoteroHostPreparedFileStager({
      getStagingRoot: () => "/managed/tmp/attachment-import",
      async validateSource(path) {
        return path.endsWith("link.bin")
          ? { sizeBytes: 1, isSymlink: true }
          : { sizeBytes: 1 };
      },
      async ensureDirectory() {},
      async copyFile() {
        copied = true;
      },
      async removePath() {},
    });
    for (const request of [
      {
        path: "/source/main.pdf",
        companionFiles: [
          { sourcePath: "/source/link.bin", relativePath: "assets/link.bin" },
        ],
      },
      {
        path: "/source/main.pdf",
        companionFiles: [
          {
            sourcePath: "/source/data.bin",
            relativePath: "main.pdf/nested.bin",
          },
        ],
      },
      {
        path: "/source/main.pdf",
        companionFiles: [
          { sourcePath: "/source/data.bin", relativePath: "Assets/data.bin" },
          { sourcePath: "/source/other.bin", relativePath: "assets/Data.bin" },
        ],
      },
    ]) {
      try {
        await stage(request);
        assert.fail("expected unsafe attachment sources or targets");
      } catch (error) {
        assert.instanceOf(error, WorkflowStoredAttachmentInputError);
      }
    }
    assert.isFalse(copied);
  });

  it("waits for a running stored-file operation without acquiring its source", async function () {
    const ownerId = "workflow-stored-running";
    const operationId = "stored-file-running";
    const semanticInput = storedAttachmentCreateInput(operationId);
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const enteredEffect = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const active = executeReservedMutation({
      scope: { ownerId },
      operationId,
      operation: "attachments.create",
      semanticInput,
      execute: async () => {
        entered();
        await gate;
        return {
          outcome: "unchanged" as const,
          result: {
            attachment: {
              ref: { libraryId: 1, key: "ABC12345" },
              title: "Existing",
            },
          },
          changes: [],
        };
      },
    });
    await enteredEffect;

    const hostApi = createWorkflowHostApi({ ownerId });
    let settled = false;
    const replay = hostApi.attachments
      .create(
        storedAttachmentCreateRequest(operationId, {
          kind: "local_path",
          path: "/must-not-read.pdf",
        }),
      )
      .then((result) => {
        settled = true;
        return result;
      });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.isFalse(settled);

    release();
    await active;
    const result = await replay;
    assert.equal(result.outcome, "unchanged");
    if (result.outcome === "unchanged") {
      assert.equal(result.result.attachment.title, "Existing");
    }
  });

  it("replays settled stored-file operations before local or resource acquisition", async function () {
    const ownerId = "workflow-stored-settled";
    const operationId = "stored-file-settled";
    const semanticInput = storedAttachmentCreateInput(operationId);
    await executeReservedMutation({
      scope: { ownerId },
      operationId,
      operation: "attachments.create",
      semanticInput,
      execute: async () => ({
        outcome: "unchanged" as const,
        result: {
          attachment: {
            ref: { libraryId: 1, key: "ABC12345" },
            title: "Existing",
          },
        },
        changes: [],
      }),
    });

    const hostApi = createWorkflowHostApi({ ownerId });
    for (const source of [
      { kind: "local_path" as const, path: "/must-not-read.pdf" },
      {
        kind: "resource" as const,
        resourceRef: {
          kind: "workflow_resource" as const,
          id: "must-not-read",
        },
      },
    ]) {
      const result = await hostApi.attachments.create(
        storedAttachmentCreateRequest(operationId, source),
      );
      assert.equal(result.outcome, "unchanged");
    }
  });

  it("returns a tombstone result and rejects changed non-resource semantics before reading the source", async function () {
    const day = 24 * 60 * 60 * 1000;
    let now = 0;
    configureMutationAuthorityRuntimeForTests({ now: () => now });
    const ownerId = "workflow-stored-tombstone";
    const operationId = "stored-file-tombstone";
    const semanticInput = storedAttachmentCreateInput(operationId);
    await executeReservedMutation({
      scope: { ownerId },
      operationId,
      operation: "attachments.create",
      semanticInput,
      execute: async () => ({
        outcome: "unchanged" as const,
        result: {
          attachment: {
            ref: { libraryId: 1, key: "ABC12345" },
            title: "Existing",
          },
        },
        changes: [],
      }),
    });
    now = 30 * day + 1;

    const hostApi = createWorkflowHostApi({ ownerId });
    const tombstone = await hostApi.attachments.create(
      storedAttachmentCreateRequest(operationId, {
        kind: "local_path",
        path: "/must-not-read.pdf",
      }),
    );
    assert.equal(tombstone.outcome, "failed");
    if (tombstone.outcome === "failed") {
      assert.equal(tombstone.attempt.error.code, "unavailable");
    }

    try {
      await hostApi.attachments.create(
        storedAttachmentCreateRequest(
          operationId,
          { kind: "local_path", path: "/must-not-read.pdf" },
          "Changed",
        ),
      );
      assert.fail("expected idempotency conflict");
    } catch (error) {
      assert.instanceOf(error, MutationAuthorityAdmissionError);
      if (error instanceof MutationAuthorityAdmissionError) {
        assert.equal(error.code, "conflict");
        assert.equal(error.details.reason, "idempotency_conflict");
      }
    }
  });
});
