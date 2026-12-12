import { assert } from "chai";
import { reserveRuntimeTemporaryDirectory } from "../../../../src/modules/runtimePersistence";
import { joinPath } from "../../../../src/utils/path";
import { createWorkflowArchiveApi } from "../../../../src/workflows/archive";

function getRealZoteroRuntime() {
  const runtime = globalThis as {
    Zotero?: { __parity?: { runtime?: string } };
  };
  return runtime.Zotero && runtime.Zotero.__parity?.runtime !== "node-mock"
    ? runtime
    : null;
}

describe("workflow archive Zotero runtime", function () {
  it("round-trips ZIP through the Zotero runtime", async function () {
    const runtime = getRealZoteroRuntime();
    if (!runtime) {
      this.skip();
    }
    const fixture = await reserveRuntimeTemporaryDirectory({
      category: "workflow-archive-test",
      relativePaths: [{ path: "archive.zip" }],
    });
    const targetPath = joinPath(fixture.path, "archive.zip");
    const archive = createWorkflowArchiveApi();
    let primaryFailure: { error: unknown } | undefined;
    try {
      const written = await archive.writeZipAtomic({
        targetPath,
        entries: [
          {
            name: "manifest.json",
            content: { kind: "text", text: '{"runtime":"zotero"}' },
          },
          {
            name: "payload.bin",
            content: { kind: "bytes", bytes: new Uint8Array([7, 8, 9]) },
          },
        ],
      });
      assert.match(written.files["manifest.json"].sha256, /^[a-f0-9]{64}$/);
      await archive.withExtractedZip(
        { sourcePath: targetPath },
        {},
        async (extracted) => {
          assert.equal(
            await extracted.readText("manifest.json"),
            '{"runtime":"zotero"}',
          );
          assert.deepEqual(
            Array.from(await extracted.readBytes("payload.bin")),
            [7, 8, 9],
          );
          const remeasured = await extracted.measureEntries(["payload.bin"]);
          assert.deepEqual(
            remeasured.files["payload.bin"],
            written.files["payload.bin"],
          );
        },
      );
    } catch (error) {
      primaryFailure = { error };
    }
    try {
      // Gecko's ZIP entry enumerator can keep the Windows mapping until GC.
      if (Zotero.isWin) Components.utils.forceGC();
      await fixture.cleanup();
    } catch (cleanupError) {
      if (!primaryFailure) throw cleanupError;
      throw new AggregateError(
        [primaryFailure.error, cleanupError],
        `${String(primaryFailure.error)} (fixture cleanup: ${String(cleanupError)})`,
        { cause: primaryFailure.error },
      );
    } finally {
      fixture.release();
    }
    if (primaryFailure) throw primaryFailure.error;
  });
});
