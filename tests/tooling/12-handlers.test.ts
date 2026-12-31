import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  nativeMutations,
  recoverStoredAttachmentReplacements,
} from "../../src/modules/zoteroHost/zoteroHostNativeMutations";
import { brokerMutationPrimitives } from "../../src/modules/zoteroHost/zoteroHostBrokerPrimitives";
import { createZoteroHostCapabilityBroker } from "../../src/modules/zoteroHostCapabilityBroker";
import type { ResolvedPreparedStoredAttachment } from "../../src/modules/zoteroHost/zoteroHostPreparedFiles";
import { sha256Hex } from "../../src/utils/sha256";
import {
  getRuntimePersistencePaths,
  setRuntimeFileModificationTime,
  withRuntimeTemporaryCleanup,
} from "../../src/modules/runtimePersistence";

function resolvedPrepared(args: {
  stagingDirectory: string;
  mainPath: string;
  mainFilename?: string;
  companions?: Array<{ relativePath: string; path: string }>;
  defaultMetadata?: { title?: string; contentType?: string };
  cleanup: () => Promise<void>;
  complete?: () => void;
}): ResolvedPreparedStoredAttachment {
  return {
    snapshot: {
      identity: "prepared",
      main: {
        relativePath: args.mainFilename || "main.pdf",
        sizeBytes: 4,
        sha256: "a".repeat(64),
      },
      companions: [],
    },
    stagingDirectory: args.stagingDirectory,
    mainPath: args.mainPath,
    companionPaths: args.companions || [],
    ...(args.defaultMetadata ? { defaultMetadata: args.defaultMetadata } : {}),
    cleanup: args.cleanup,
    complete: args.complete || (() => {}),
  };
}

async function withTemporaryDirectory<T>(work: (root: string) => Promise<T>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "zotero-native-"));
  const previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
  process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
  try {
    return await work(root);
  } finally {
    if (previousRuntimeRoot === undefined) {
      delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    } else {
      process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
    }
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function pathExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function singleFileSetDigest(name: string, content: string) {
  const fileDigest = await sha256Hex(new TextEncoder().encode(content));
  return sha256Hex(
    new TextEncoder().encode(JSON.stringify([[name, fileDigest]])),
  );
}

function installZoteroMock(
  attachments: Record<string, unknown>,
  http?: Record<string, unknown>,
) {
  const runtime = globalThis as { Zotero?: unknown };
  const original = Object.getOwnPropertyDescriptor(runtime, "Zotero");
  Object.defineProperty(runtime, "Zotero", {
    configurable: true,
    writable: true,
    value: {
      File: { pathToFile: (filePath: string) => ({ path: filePath }) },
      Attachments: {
        getStorageDirectoryByLibraryAndKey: (
          _libraryId: number,
          key: string,
        ) => ({
          path: path.join(getRuntimePersistencePaths().root, "storage", key),
        }),
        ...attachments,
      },
      HTTP: http,
    },
  });
  return () => {
    if (original) {
      Object.defineProperty(runtime, "Zotero", original);
    } else {
      delete runtime.Zotero;
    }
  };
}

describe("Zotero host native attachment mutations", function () {
  it("creates a linked URL in the requested top-level library", async function () {
    const calls: Array<Record<string, unknown>> = [];
    const restore = installZoteroMock({
      linkFromURL: async (input: Record<string, unknown>) => {
        calls.push(input);
        return {};
      },
    });
    try {
      await brokerMutationPrimitives.attachment.createFromUrl({
        parent: null,
        libraryID: 42,
        url: "https://example.org/paper",
      });
      assert.lengthOf(calls, 1);
      assert.equal(calls[0].libraryID, 42);
      assert.notProperty(calls[0], "parentItemID");
    } finally {
      restore();
    }
  });

  it("downloads stored URLs into managed staging without importFromURL", async function () {
    const downloads: Array<{
      url: string;
      path: string;
      options: unknown;
    }> = [];
    let importedFromUrl = 0;
    const restore = installZoteroMock(
      {
        importFromURL: async () => {
          importedFromUrl += 1;
          throw new Error("importFromURL must not be used");
        },
      },
      {
        download: async (url: string, filePath: string, options: unknown) => {
          let cleaned = false;
          try {
            await withRuntimeTemporaryCleanup(async () => {
              cleaned = true;
            });
          } catch (error) {
            assert.equal(
              (error as { code?: string }).code,
              "runtime_temporary_in_use",
            );
          }
          assert.isFalse(cleaned);
          downloads.push({ url, path: filePath, options });
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, "downloaded");
        },
      },
    );
    try {
      const downloaded =
        await nativeMutations.attachments.downloadStoredUrlToManagedStaging({
          url: "https://example.org/article.html",
          referrer: "https://example.org/landing",
          fallbackFilename: "download.html",
        });
      assert.lengthOf(downloads, 1);
      assert.equal(downloads[0].url, "https://example.org/article.html");
      assert.include(downloads[0].path, "stored-url-download");
      assert.deepInclude(downloads[0].options as object, {
        headers: { Referer: "https://example.org/landing" },
      });
      assert.equal(importedFromUrl, 0);
      assert.isTrue(await pathExists(downloaded.path));
      await downloaded.cleanup();
      assert.isFalse(await pathExists(path.dirname(downloaded.path)));
    } finally {
      restore();
    }
  });

  it("uses the explicitly returned URL attachment without inspecting parent membership", async function () {
    let membershipReads = 0;
    let unrelatedErases = 0;
    const returnedAttachment = {} as Zotero.Item;
    const unrelatedAttachment = {
      async eraseTx() {
        unrelatedErases += 1;
      },
    };
    const restore = installZoteroMock({
      linkFromURL: async () => returnedAttachment,
    });
    const parent = {
      id: 17,
      getAttachments() {
        membershipReads += 1;
        throw new Error("parent membership must not be inspected");
      },
      unrelatedAttachment,
    } as unknown as Zotero.Item;
    try {
      const attachment =
        await nativeMutations.attachments.createLinkedUrlAttachment({
          parent,
          libraryId: 1,
          url: "https://example.org/landing",
          admit: (work) => Promise.resolve(work()),
        });
      assert.strictEqual(attachment, returnedAttachment);
      assert.equal(membershipReads, 0);
      assert.equal(unrelatedErases, 0);
    } finally {
      restore();
    }
  });

  it("imports generic stored URLs through managed download while preserving HTML metadata", async function () {
    const runtime = Zotero as unknown as {
      HTTP: {
        download: (
          url: string,
          filePath: string,
          options?: unknown,
        ) => Promise<unknown>;
      };
      Attachments: { importFromURL?: () => Promise<unknown> };
    };
    const originalDownload = runtime.HTTP.download;
    const originalImportFromUrl = runtime.Attachments.importFromURL;
    let downloads = 0;
    let importFromUrlCalls = 0;
    runtime.HTTP.download = async (...args) => {
      downloads += 1;
      return originalDownload(...args);
    };
    runtime.Attachments.importFromURL = async () => {
      importFromUrlCalls += 1;
      throw new Error("importFromURL must not be used");
    };
    try {
      const result = await createZoteroHostCapabilityBroker().mutations.execute(
        {
          operation: "attachments.create",
          operationId: `stored-url-html-${Date.now()}`,
          placement: { kind: "top_level", libraryId: 1 },
          source: {
            kind: "stored_url",
            url: "https://example.org/article.html",
          },
          metadata: {
            title: "Article HTML",
            contentType: "text/html",
            charset: "utf-8",
          },
        },
        { ownerId: "stored-url-native-path" },
      );
      assert.strictEqual(result.outcome, "committed");
      assert.equal(downloads, 1);
      assert.equal(importFromUrlCalls, 0);
      if (result.outcome !== "committed") {
        assert.fail("expected stored URL import to commit");
      }
      assert.equal(result.result.attachment.contentType, "text/html");
      assert.equal(
        result.result.attachment.url,
        "https://example.org/article.html",
      );
    } finally {
      runtime.HTTP.download = originalDownload;
      runtime.Attachments.importFromURL = originalImportFromUrl;
    }
  });

  it("does not persist a new item when setting its fields fails", async function () {
    const original = Object.getOwnPropertyDescriptor(globalThis, "Zotero");
    let persisted = false;
    Object.defineProperty(globalThis, "Zotero", {
      configurable: true,
      value: {
        Item: class {
          setField() {
            throw new TypeError("Invalid field");
          }
          async saveTx() {
            persisted = true;
          }
        },
      },
    });
    try {
      const failure = await brokerMutationPrimitives.item
        .create({
          itemType: "journalArticle",
          libraryID: 1,
          fields: { title: "Example" },
        })
        .then(
          () => null,
          (error: unknown) => error,
        );
      assert.instanceOf(failure, TypeError);
      assert.isFalse(persisted);
    } finally {
      if (original) Object.defineProperty(globalThis, "Zotero", original);
      else Reflect.deleteProperty(globalThis, "Zotero");
    }
  });

  it("erases an attachment through the Broker admission callback", async function () {
    const events: string[] = [];
    const attachment = {
      async eraseTx() {
        events.push("erase");
      },
    } as unknown as Zotero.Item;

    await nativeMutations.attachments.eraseAttachment({
      attachment,
      admit: async (work) => {
        events.push("admit");
        return work();
      },
    });

    assert.deepEqual(events, ["admit", "erase"]);
  });

  it("compares stored content to a canonical manifest through one read admission", async function () {
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const mainPath = path.join(storage, "paper.md");
      const companionPath = path.join(storage, "assets", "figure.png");
      await fs.mkdir(path.dirname(companionPath), { recursive: true });
      await fs.writeFile(mainPath, "paper");
      await fs.writeFile(companionPath, "figure");
      const main = new TextEncoder().encode("paper");
      const companion = new TextEncoder().encode("figure");
      const mainSha256 = await sha256Hex(main);
      const companionSha256 = await sha256Hex(companion);
      assert.isString(mainSha256);
      assert.isString(companionSha256);
      const phases: string[] = [];
      const attachment = {
        attachmentLinkMode: 0,
        async getFilePathAsync() {
          return mainPath;
        },
      } as unknown as Zotero.Item;
      const matches =
        await nativeMutations.attachments.matchesStoredContentManifest({
          attachment,
          content: {
            schema: "zotero-agents.attachment-content.v1",
            identity: "content-identity",
            main: {
              relativePath: "paper.md",
              sizeBytes: main.byteLength,
              sha256: `sha256:${mainSha256}`,
            },
            companions: [
              {
                relativePath: "assets/figure.png",
                sizeBytes: companion.byteLength,
                sha256: `sha256:${companionSha256}`,
              },
            ],
          },
          admit: async (work, phase) => {
            phases.push(phase || "effect");
            return work();
          },
        });

      assert.isTrue(matches);
      assert.deepEqual(phases, ["read"]);

      const changed =
        await nativeMutations.attachments.matchesStoredContentManifest({
          attachment,
          content: {
            schema: "zotero-agents.attachment-content.v1",
            identity: "content-identity",
            main: {
              relativePath: "paper.md",
              sizeBytes: main.byteLength + 1,
              sha256: `sha256:${mainSha256}`,
            },
            companions: [],
          },
          admit: async (work) => work(),
        });
      assert.isFalse(changed);
    });
  });

  it("uses prepared upload metadata as import defaults unless explicit metadata overrides it", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const storage = path.join(root, "storage");
      await fs.mkdir(stage);
      await fs.mkdir(storage);
      const calls: Array<Record<string, unknown>> = [];
      const attachment = {
        async getFilePathAsync() {
          return path.join(storage, "safe-name.pdf");
        },
        setField() {},
        async saveTx() {},
        async eraseTx() {},
      } as unknown as Zotero.Item;
      const restore = installZoteroMock({
        async importFromFile(request: Record<string, unknown>) {
          calls.push(request);
          return attachment;
        },
      });
      try {
        for (const metadata of [
          undefined,
          {
            title: "Chosen title",
            contentType: "application/x-pdf",
          },
        ] as const) {
          await nativeMutations.attachments.importStoredAttachment({
            prepared: resolvedPrepared({
              stagingDirectory: stage,
              mainPath: path.join(stage, "safe-name.pdf"),
              mainFilename: "safe-name.pdf",
              defaultMetadata: {
                title: "Original: title.pdf",
                contentType: "application/pdf",
              },
              cleanup: async () => {},
            }),
            parent: null,
            libraryId: 1,
            ...(metadata ? { metadata } : {}),
            admit: (work) => Promise.resolve(work()),
          });
        }
      } finally {
        restore();
      }
      assert.equal(calls[0].title, "Original: title.pdf");
      assert.equal(calls[0].contentType, "application/pdf");
      assert.equal(calls[1].title, "Chosen title");
      assert.equal(calls[1].contentType, "application/x-pdf");
      assert.deepEqual(
        calls.map((call) => call.file),
        [
          { path: path.join(stage, "safe-name.pdf") },
          { path: path.join(stage, "safe-name.pdf") },
        ],
      );
    });
  });

  for (const [label, destination] of [
    ["root", `C:\\${"segment\\".repeat(32)}AAAAAAAA`],
    ["native fulltext cache", `C:\\${"s".repeat(234)}`],
  ] as const) {
    it(`rejects an unsafe ${label} import destination before creating an attachment`, async function () {
      let imports = 0;
      let cleaned = 0;
      const restore = installZoteroMock({
        getStorageDirectoryByLibraryAndKey: () => ({
          path: destination,
        }),
        importFromFile: async () => {
          imports++;
          throw new Error("native import must not run");
        },
      });
      try {
        let failure: unknown;
        try {
          await nativeMutations.attachments.importStoredAttachment({
            prepared: resolvedPrepared({
              stagingDirectory: "/stage",
              mainPath: "/stage/main.pdf",
              cleanup: async () => {
                cleaned++;
              },
            }),
            parent: null,
            libraryId: 1,
            admit: (work) => Promise.resolve(work()),
          });
        } catch (error) {
          failure = error;
        }
        assert.propertyVal(failure, "code", "resource_limited");
        assert.equal(imports, 0);
        assert.equal(cleaned, 1);
      } finally {
        restore();
      }
    });
  }

  for (const reason of ["path budget", "different drive"]) {
    it(`rejects replacement before native effects: ${reason}`, async function () {
      const drive = getRuntimePersistencePaths()
        .tmpDir.toUpperCase()
        .startsWith("D:")
        ? "E:"
        : "D:";
      const storage =
        reason === "path budget"
          ? `C:\\${"s".repeat(220)}`
          : `${drive}\\storage\\KEY`;
      let effects = 0;
      let cleaned = 0;
      let failure: unknown;
      try {
        await nativeMutations.attachments.replaceStoredAttachment({
          operationId: "preflight-replacement",
          attachment: {
            attachmentLinkMode: 0,
            getFilePathAsync: async () => `${storage}\\old.pdf`,
          } as unknown as Zotero.Item,
          prepared: resolvedPrepared({
            stagingDirectory: "/stage",
            mainPath: "/stage/new.pdf",
            mainFilename: `${"n".repeat(80)}.pdf`,
            cleanup: async () => {
              cleaned++;
            },
          }),
          admit: async (work, phase) => {
            if (phase === "effect") effects++;
            return work();
          },
        });
      } catch (error) {
        failure = error;
      }
      if (reason === "path budget")
        assert.propertyVal(failure, "code", "resource_limited");
      assert.equal(nativeMutations.attachmentFailureStatus(failure), "failed");
      assert.equal(effects, 0);
      assert.equal(cleaned, 1);
    });
  }

  it("imports into the requested library and removes the new attachment when a companion copy fails", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const storage = path.join(root, "storage", "KEY");
      await fs.mkdir(stage, { recursive: true });
      await fs.mkdir(storage, { recursive: true });
      const mainPath = path.join(stage, "main.pdf");
      await fs.writeFile(mainPath, "main");
      let erased = 0;
      const calls: Array<Record<string, unknown>> = [];
      const restoreZotero = installZoteroMock({
        async importFromFile(input: Record<string, unknown>) {
          calls.push(input);
          return {
            async getFilePathAsync() {
              return path.join(storage, "main.pdf");
            },
            setField() {},
            async saveTx() {},
            async eraseTx() {
              erased += 1;
            },
          };
        },
      });
      try {
        await nativeMutations.attachments.importStoredAttachment({
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath,
            companions: [
              {
                relativePath: "assets/missing.bin",
                path: path.join(stage, "missing.bin"),
              },
            ],
            cleanup: () => fs.rm(stage, { recursive: true, force: true }),
          }),
          parent: null,
          libraryId: 42,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected companion copy failure");
      } catch (error) {
        assert.equal(nativeMutations.attachmentFailureStatus(error), "failed");
      } finally {
        restoreZotero();
      }

      assert.lengthOf(calls, 1);
      assert.equal(calls[0].libraryID, 42);
      assert.equal(erased, 1);
      assert.isFalse(await pathExists(stage));
    });
  });

  it("classifies a dispatched import without a returned attachment as unknown", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const mainPath = path.join(stage, "main.pdf");
      await fs.mkdir(stage, { recursive: true });
      await fs.writeFile(mainPath, "main");
      let importCalls = 0;
      let cleanupCalls = 0;
      let parentAttachmentReads = 0;
      const restoreZotero = installZoteroMock({
        async importFromFile() {
          importCalls += 1;
          throw new Error("Zotero import transaction rejected");
        },
      });
      const parent = {
        id: 17,
        getAttachments() {
          parentAttachmentReads += 1;
          throw new Error("parent attachments must not be inspected");
        },
      } as unknown as Zotero.Item;

      try {
        await nativeMutations.attachments.importStoredAttachment({
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath,
            cleanup: async () => {
              cleanupCalls += 1;
              await fs.rm(stage, { recursive: true, force: true });
            },
          }),
          parent,
          libraryId: 42,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected import rejection");
      } catch (error) {
        assert.equal(nativeMutations.attachmentFailureStatus(error), "unknown");
      } finally {
        restoreZotero();
      }

      assert.equal(importCalls, 1);
      assert.equal(parentAttachmentReads, 0);
      assert.equal(cleanupCalls, 1);
      assert.isFalse(await pathExists(stage));
    });
  });

  it("keeps an import failure before dispatch classified as failed", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const mainPath = path.join(stage, "main.pdf");
      await fs.mkdir(stage, { recursive: true });
      await fs.writeFile(mainPath, "main");
      let cleanupCalls = 0;
      const restoreZotero = installZoteroMock({});
      try {
        await nativeMutations.attachments.importStoredAttachment({
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath,
            cleanup: async () => {
              cleanupCalls += 1;
              await fs.rm(stage, { recursive: true, force: true });
            },
          }),
          parent: null,
          libraryId: 42,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected unavailable native import");
      } catch (error) {
        assert.equal(nativeMutations.attachmentFailureStatus(error), "failed");
      } finally {
        restoreZotero();
      }
      assert.equal(cleanupCalls, 1);
      assert.isFalse(await pathExists(stage));
    });
  });

  it("runs the import refresh callback in the effect admission slice", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const storage = path.join(root, "storage", "KEY");
      const mainPath = path.join(stage, "main.pdf");
      await fs.mkdir(stage, { recursive: true });
      await fs.mkdir(storage, { recursive: true });
      await fs.writeFile(mainPath, "main");
      const phases: Array<"read" | "effect" | undefined> = [];
      let activePhase: "read" | "effect" | undefined;
      let refreshPhase: "read" | "effect" | undefined;
      const restoreZotero = installZoteroMock({
        async importFromFile() {
          return {
            async getFilePathAsync() {
              return path.join(storage, "main.pdf");
            },
            setField() {},
            async saveTx() {},
            async eraseTx() {},
          };
        },
      });
      try {
        await nativeMutations.attachments.importStoredAttachment({
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath,
            cleanup: () => fs.rm(stage, { recursive: true, force: true }),
          }),
          parent: null,
          libraryId: 42,
          admit: async (work, phase) => {
            phases.push(phase);
            activePhase = phase;
            try {
              return await work();
            } finally {
              activePhase = undefined;
            }
          },
          afterImport: () => {
            refreshPhase = activePhase;
          },
        });
      } finally {
        restoreZotero();
      }

      assert.equal(refreshPhase, "effect");
      assert.deepEqual(phases, ["effect", "read", "effect"]);
    });
  });

  it("does not repeat prepared cleanup after an import cleanup failure", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      const storage = path.join(root, "storage", "KEY");
      const mainPath = path.join(stage, "main.pdf");
      await fs.mkdir(stage, { recursive: true });
      await fs.mkdir(storage, { recursive: true });
      await fs.writeFile(mainPath, "main");
      let cleanupCalls = 0;
      let erased = 0;
      const restoreZotero = installZoteroMock({
        async importFromFile() {
          return {
            async getFilePathAsync() {
              return path.join(storage, "main.pdf");
            },
            setField() {},
            async saveTx() {},
            async eraseTx() {
              erased += 1;
            },
          };
        },
      });
      try {
        await nativeMutations.attachments.importStoredAttachment({
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath,
            cleanup: async () => {
              cleanupCalls += 1;
              throw new Error("staging cleanup failed");
            },
          }),
          parent: null,
          libraryId: 42,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected staging cleanup failure");
      } catch (error) {
        assert.match(String(error), /staging cleanup failed/);
        assert.equal(
          nativeMutations.attachmentFailureStatus(error),
          "repair_required",
        );
      } finally {
        restoreZotero();
      }

      assert.equal(cleanupCalls, 1);
      assert.equal(erased, 1);
    });
  });

  it("rejects linked-file replacement before moving staged content", async function () {
    await withTemporaryDirectory(async (root) => {
      const stage = path.join(root, "stage");
      await fs.mkdir(stage);
      let cleaned = 0;
      try {
        await nativeMutations.attachments.replaceStoredAttachment({
          operationId: "linked-file-replacement",
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath: path.join(stage, "new.pdf"),
            cleanup: async () => {
              cleaned += 1;
            },
          }),
          attachment: {
            attachmentLinkMode: 2,
            async getFilePathAsync() {
              return path.join(root, "linked.pdf");
            },
          } as unknown as Zotero.Item,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected linked attachment rejection");
      } catch (error) {
        assert.equal(nativeMutations.attachmentFailureStatus(error), "failed");
      }
      assert.equal(cleaned, 1);
      assert.isTrue(await fs.stat(stage).then(() => true));
    });
  });

  it("updates the stored filename after an atomic replacement", async function () {
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const stage = path.join(root, "stage");
      await fs.mkdir(storage);
      await fs.mkdir(stage);
      await fs.writeFile(path.join(storage, "old.pdf"), "old");
      await fs.writeFile(path.join(stage, "new.pdf"), "new");
      let completed = 0;
      let attachmentPath = "storage:old.pdf";
      const attachment = {
        attachmentLinkMode: 0,
        attachmentContentType: "application/pdf",
        attachmentSyncState: "in_sync",
        attachmentSyncedHash: "remote-hash",
        attachmentSyncedModificationTime: 1_800_000_000_000,
        parentItemID: 17,
        get attachmentFilename() {
          return attachmentPath.replace(/^storage:/, "");
        },
        set attachmentFilename(value: string) {
          attachmentPath = `storage:${value}`;
        },
        setFilePath() {
          throw new Error("setFilePath is not a production stored-file API");
        },
        async getFilePathAsync() {
          return path.join(storage, "old.pdf");
        },
        async saveTx() {},
      } as unknown as Zotero.Item & {
        attachmentFilename: string;
        attachmentContentType: string;
        parentItemID: number;
      };

      await nativeMutations.attachments.replaceStoredAttachment({
        operationId: "atomic-replacement",
        prepared: resolvedPrepared({
          stagingDirectory: stage,
          mainPath: path.join(stage, "new.pdf"),
          mainFilename: "new.pdf",
          cleanup: () => fs.rm(stage, { recursive: true, force: true }),
          complete: () => {
            completed += 1;
          },
        }),
        attachment,
        admit: (work) => Promise.resolve(work()),
      });

      assert.equal(attachment.attachmentFilename, "new.pdf");
      assert.equal(attachmentPath, "storage:new.pdf");
      assert.equal(attachment.attachmentContentType, "application/pdf");
      assert.equal(attachment.attachmentSyncState, "to_upload");
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(
        attachment.attachmentSyncedModificationTime,
        1_800_000_000_000,
      );
      const replacementMtime = (await fs.stat(path.join(storage, "new.pdf")))
        .mtimeMs;
      assert.notEqual(Math.floor(replacementMtime / 1000), 1_800_000_000);
      assert.notEqual(
        Math.abs(Math.floor(replacementMtime / 1000) - 1_800_000_000),
        3600,
      );
      assert.equal(attachment.parentItemID, 17);
      assert.equal(
        await fs.readFile(path.join(storage, "new.pdf"), "utf8"),
        "new",
      );
      assert.equal(completed, 1);
      assert.isFalse(await pathExists(stage));
    });
  });

  it("keeps file time and sync state when the complete stored set is unchanged", async function () {
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const stage = path.join(root, "stage");
      await fs.mkdir(storage);
      await fs.mkdir(stage);
      const content = "same";
      await fs.writeFile(path.join(storage, "main.pdf"), content);
      await fs.writeFile(path.join(stage, "main.pdf"), content);
      const oldMtime = 1_800_000_000_000;
      await setRuntimeFileModificationTime(
        path.join(storage, "main.pdf"),
        oldMtime,
      );
      const attachment = {
        attachmentLinkMode: 0,
        attachmentFilename: "main.pdf",
        attachmentContentType: "application/pdf",
        attachmentSyncState: "in_sync",
        attachmentSyncedHash: "remote-hash",
        attachmentSyncedModificationTime: oldMtime,
        async getFilePathAsync() {
          return path.join(storage, "main.pdf");
        },
        async saveTx() {
          assert.fail("unchanged replacement must not save metadata");
        },
      } as unknown as Zotero.Item & {
        attachmentSyncState: string;
        attachmentSyncedHash: string;
        attachmentSyncedModificationTime: number;
      };

      await nativeMutations.attachments.replaceStoredAttachment({
        operationId: "unchanged-replacement",
        prepared: resolvedPrepared({
          stagingDirectory: stage,
          mainPath: path.join(stage, "main.pdf"),
          mainFilename: "main.pdf",
          cleanup: () => fs.rm(stage, { recursive: true, force: true }),
        }),
        attachment,
        admit: (work) => Promise.resolve(work()),
      });

      assert.equal(attachment.attachmentSyncState, "in_sync");
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(attachment.attachmentSyncedModificationTime, oldMtime);
      assert.equal(
        (await fs.stat(path.join(storage, "main.pdf"))).mtimeMs,
        oldMtime,
      );
    });
  });

  it("queues a companion-only replacement and changes the main file time", async function () {
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const stage = path.join(root, "stage");
      await fs.mkdir(path.join(storage, "images"), { recursive: true });
      await fs.mkdir(path.join(stage, "images"), { recursive: true });
      await fs.writeFile(path.join(storage, "main.md"), "same markdown");
      await fs.writeFile(
        path.join(storage, "images", "figure.png"),
        "old image",
      );
      await fs.writeFile(path.join(stage, "main.md"), "same markdown");
      await fs.writeFile(path.join(stage, "images", "figure.png"), "new image");
      const oldMtime = 1_800_000_000_000;
      await setRuntimeFileModificationTime(
        path.join(storage, "main.md"),
        oldMtime,
      );
      const attachment = {
        libraryID: 1,
        key: "COMPANION",
        attachmentLinkMode: 0,
        attachmentFilename: "main.md",
        attachmentContentType: "text/markdown",
        attachmentSyncState: "in_sync",
        attachmentSyncedHash: "remote-hash",
        attachmentSyncedModificationTime: oldMtime,
        async getFilePathAsync() {
          return path.join(storage, "main.md");
        },
        async saveTx() {},
      } as unknown as Zotero.Item & {
        attachmentSyncState: string;
        attachmentSyncedHash: string;
        attachmentSyncedModificationTime: number;
      };

      const prepare = () =>
        resolvedPrepared({
          stagingDirectory: stage,
          mainPath: path.join(stage, "main.md"),
          mainFilename: "main.md",
          companions: [
            {
              relativePath: "images/figure.png",
              path: path.join(stage, "images", "figure.png"),
            },
          ],
          cleanup: () => fs.rm(stage, { recursive: true, force: true }),
        });
      await nativeMutations.attachments.replaceStoredAttachment({
        operationId: "companion-only-replacement",
        prepared: prepare(),
        attachment,
        admit: (work) => Promise.resolve(work()),
      });

      assert.equal(attachment.attachmentSyncState, "to_upload");
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(attachment.attachmentSyncedModificationTime, oldMtime);
      const newMtime = (await fs.stat(path.join(storage, "main.md"))).mtimeMs;
      assert.notEqual(Math.floor(newMtime / 1000), oldMtime / 1000);
      assert.notEqual(
        Math.abs(Math.floor(newMtime / 1000) - oldMtime / 1000),
        3600,
      );
      assert.equal(
        await fs.readFile(path.join(storage, "images", "figure.png"), "utf8"),
        "new image",
      );
      await fs.mkdir(path.join(stage, "images"), { recursive: true });
      await fs.writeFile(path.join(stage, "main.md"), "same markdown");
      await fs.writeFile(
        path.join(stage, "images", "figure.png"),
        "third image",
      );
      const originalNow = Date.now;
      Date.now = () => newMtime;
      try {
        await nativeMutations.attachments.replaceStoredAttachment({
          operationId: "companion-quick-rerun",
          prepared: prepare(),
          attachment,
          admit: (work) => Promise.resolve(work()),
        });
      } finally {
        Date.now = originalNow;
      }
      assert.notEqual(
        Math.floor(
          (await fs.stat(path.join(storage, "main.md"))).mtimeMs / 1000,
        ),
        Math.floor(newMtime / 1000),
      );
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(
        await fs.readFile(path.join(storage, "images", "figure.png"), "utf8"),
        "third image",
      );
    });
  });

  it("restores files and persisted attachment metadata when replacement save fails", async function () {
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const stage = path.join(root, "stage");
      await fs.mkdir(storage);
      await fs.mkdir(stage);
      await fs.writeFile(path.join(storage, "old.pdf"), "old");
      await fs.writeFile(path.join(stage, "new.pdf"), "new");
      let saves = 0;
      const attachment = {
        attachmentLinkMode: 1,
        attachmentFilename: "old.pdf",
        attachmentContentType: "application/pdf",
        attachmentSyncState: "in_sync",
        attachmentSyncedHash: "remote-hash",
        attachmentSyncedModificationTime: 1_800_000_000_000,
        async getFilePathAsync() {
          return path.join(storage, "old.pdf");
        },
        async saveTx() {
          saves += 1;
          if (saves === 1) throw new Error("metadata save failed");
        },
      } as unknown as Zotero.Item & {
        attachmentFilename: string;
        attachmentContentType: string;
      };
      let completed = 0;

      try {
        await nativeMutations.attachments.replaceStoredAttachment({
          operationId: "failed-replacement",
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath: path.join(stage, "new.pdf"),
            mainFilename: "new.pdf",
            cleanup: () => fs.rm(stage, { recursive: true, force: true }),
            complete: () => {
              completed += 1;
            },
          }),
          attachment,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected replacement failure");
      } catch (error) {
        assert.equal(nativeMutations.attachmentFailureStatus(error), "failed");
      }

      assert.equal(attachment.attachmentFilename, "old.pdf");
      assert.equal(attachment.attachmentContentType, "application/pdf");
      assert.equal(attachment.attachmentSyncState, "in_sync");
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(
        attachment.attachmentSyncedModificationTime,
        1_800_000_000_000,
      );
      assert.equal(saves, 2);
      assert.equal(completed, 0);
      assert.equal(
        await fs.readFile(path.join(storage, "old.pdf"), "utf8"),
        "old",
      );
      assert.isFalse(await pathExists(stage));
    });
  });

  it("preserves backup cleanup errors for Broker repair classification", async function () {
    this.timeout(10_000);
    await withTemporaryDirectory(async (root) => {
      const storage = path.join(root, "storage");
      const stage = path.join(
        getRuntimePersistencePaths().tmpDir,
        "workflow-attachment-import",
        "cleanup-failure",
      );
      await fs.mkdir(storage);
      await fs.mkdir(stage, { recursive: true });
      await fs.writeFile(path.join(storage, "old.pdf"), "old");
      await fs.writeFile(path.join(stage, "new.pdf"), "new");
      const attachment = {
        libraryID: 1,
        key: "AAAA",
        attachmentLinkMode: 0,
        attachmentFilename: "old.pdf",
        attachmentContentType: "application/pdf",
        attachmentSyncState: "in_sync",
        attachmentSyncedHash: "remote-hash",
        attachmentSyncedModificationTime: 1_800_000_000_000,
        async getFilePathAsync() {
          return path.join(storage, "old.pdf");
        },
        async saveTx() {},
      } as unknown as Zotero.Item & {
        attachmentFilename: string;
        attachmentContentType: string;
      };
      const runtime = globalThis as {
        IOUtils?: {
          exists?: (path: string) => Promise<boolean>;
          remove?: (path: string, options?: unknown) => Promise<void>;
        };
      };
      const originalIOUtils = runtime.IOUtils;
      let movedOldStorageRoot: string | undefined;
      runtime.IOUtils = {
        async exists(candidate) {
          try {
            await fs.access(candidate);
            return true;
          } catch {
            return false;
          }
        },
        async move(source, target) {
          if (await pathExists(path.join(source, "old.pdf"))) {
            movedOldStorageRoot = target;
          }
          await fs.rename(source, target);
        },
        async remove(candidate: string) {
          if (
            movedOldStorageRoot &&
            (candidate === movedOldStorageRoot ||
              candidate.startsWith(`${movedOldStorageRoot}${path.sep}`))
          ) {
            throw new Error("backup cleanup failed");
          }
          await fs.rm(candidate, { recursive: true, force: true });
        },
      };
      try {
        await nativeMutations.attachments.replaceStoredAttachment({
          operationId: "cleanup-failed-replacement",
          prepared: resolvedPrepared({
            stagingDirectory: stage,
            mainPath: path.join(stage, "new.pdf"),
            mainFilename: "new.pdf",
            cleanup: () => fs.rm(stage, { recursive: true, force: true }),
          }),
          attachment,
          admit: (work) => Promise.resolve(work()),
        });
        assert.fail("expected backup cleanup failure");
      } catch (error) {
        assert.equal(
          nativeMutations.attachmentFailureStatus(error),
          "repair_required",
        );
        const cleanupErrors = (error as { cleanupErrors?: unknown[] })
          .cleanupErrors;
        assert.isArray(cleanupErrors);
        assert.isTrue(cleanupErrors!.some((entry) => entry instanceof Error));
        assert.notEqual(cleanupErrors![0], error);
      } finally {
        runtime.IOUtils = originalIOUtils;
      }
      attachment.attachmentSyncState = "in_sync";
      const previousZotero = Object.getOwnPropertyDescriptor(
        globalThis,
        "Zotero",
      );
      Object.defineProperty(globalThis, "Zotero", {
        configurable: true,
        value: { Items: { getByLibraryAndKey: () => attachment } },
      });
      try {
        await recoverStoredAttachmentReplacements();
      } finally {
        if (previousZotero) {
          Object.defineProperty(globalThis, "Zotero", previousZotero);
        } else {
          delete (globalThis as { Zotero?: unknown }).Zotero;
        }
      }
      assert.equal(
        await fs.readFile(path.join(storage, "new.pdf"), "utf8"),
        "new",
      );
      assert.equal(attachment.attachmentSyncState, "to_upload");
      assert.equal(attachment.attachmentSyncedHash, "remote-hash");
      assert.equal(
        attachment.attachmentSyncedModificationTime,
        1_800_000_000_000,
      );
      assert.isFalse(
        (await fs.readdir(root, { recursive: true })).some((entry) =>
          String(entry).includes(".replace-backup-"),
        ),
      );
    });
  });

  it("restores an interrupted stored replacement before Host admission", async function () {
    await withTemporaryDirectory(async () => {
      const persistence = getRuntimePersistencePaths();
      const stagingRoot = path.join(
        persistence.tmpDir,
        "workflow-attachment-import",
        "replacement",
      );
      const storageRoot = path.join(persistence.root, "zotero-storage", "AAAA");
      const backupRoot = `${storageRoot}.replace-backup-test`;
      const journalRoot = path.join(
        persistence.stateDir,
        "stored-attachment-replacements",
      );
      const journalPath = path.join(journalRoot, "replacement.json");
      await fs.mkdir(stagingRoot, { recursive: true });
      await fs.mkdir(backupRoot, { recursive: true });
      await fs.mkdir(journalRoot, { recursive: true });
      await fs.writeFile(path.join(stagingRoot, "new.pdf"), "new");
      await fs.writeFile(path.join(backupRoot, "old.pdf"), "old");
      await fs.writeFile(
        journalPath,
        JSON.stringify({
          schema: "zotero-agents.stored-attachment-replacement.v1",
          operationId: "replacement",
          libraryId: 1,
          attachmentKey: "AAAA",
          storageRoot,
          backupRoot,
          stagingRoot,
          oldFilename: "old.pdf",
          oldContentType: "application/pdf",
          newFilename: "new.pdf",
          newContentType: "application/pdf",
          oldDigest: await singleFileSetDigest("old.pdf", "old"),
          newDigest: await singleFileSetDigest("new.pdf", "new"),
          phase: "old_backed_up",
        }),
      );
      const runtime = globalThis as { Zotero?: unknown };
      let attachmentFilename = "unexpected.pdf";
      const zoteroDescriptor = Object.getOwnPropertyDescriptor(
        runtime,
        "Zotero",
      );
      Object.defineProperty(runtime, "Zotero", {
        configurable: true,
        value: {
          Items: {
            getByLibraryAndKey: () => ({
              attachmentFilename,
              attachmentContentType: "application/pdf",
            }),
          },
        },
      });
      try {
        try {
          await recoverStoredAttachmentReplacements();
          assert.fail("expected ambiguous replacement rejection");
        } catch (error) {
          assert.match(String(error), /repair_required/);
        }
        assert.isTrue(await pathExists(stagingRoot));
        assert.isTrue(await pathExists(backupRoot));
        assert.isTrue(await pathExists(journalPath));
        attachmentFilename = "old.pdf";
        await recoverStoredAttachmentReplacements();
      } finally {
        if (zoteroDescriptor) {
          Object.defineProperty(runtime, "Zotero", zoteroDescriptor);
        } else {
          delete runtime.Zotero;
        }
      }

      assert.equal(
        await fs.readFile(path.join(storageRoot, "old.pdf"), "utf8"),
        "old",
      );
      assert.isFalse(await pathExists(stagingRoot));
      assert.isFalse(await pathExists(backupRoot));
      assert.isFalse(await pathExists(journalPath));
    });
  });
});
