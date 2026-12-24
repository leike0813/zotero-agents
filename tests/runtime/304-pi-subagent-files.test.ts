import { assert } from "chai";
import { mkdir, mkdtemp, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPiTrustedNativeExecution } from "../../src/modules/piTrustedNativeExecution";
import { preparePiSubagentFiles } from "../../src/modules/piSubagentFiles";

async function expectFailure(work: () => Promise<unknown>, pattern: RegExp) {
  let failure: unknown;
  try {
    await work();
  } catch (error) {
    failure = error;
  }
  assert.isDefined(failure, `expected a rejection matching ${pattern}`);
  assert.match(String(failure), pattern);
}

describe("Pi subagent files", function () {
  it("previews normalized workspace paths without creating directories", async function () {
    const root = await mkdtemp(join(tmpdir(), "pi-subagent-preview-"));
    try {
      const native = await createPiTrustedNativeExecution({
        workspaceRoot: root,
        ownerRoot: join(root, ".owner"),
        mode: "restricted",
      });
      const preview = await preparePiSubagentFiles(
        native,
        { paths: ["allowed.txt", "future/", ".\\existing"], temporary: true },
        "preview",
      );
      assert.deepEqual(preview.paths, ["allowed.txt", "future", "existing"]);
      assert.isEmpty(preview.definitions);
      await preview.cleanup();
      const readOnly = await preparePiSubagentFiles(
        native,
        { paths: [], temporary: false },
        "execute",
      );
      assert.notInclude(
        readOnly.definitions.map((tool) => tool.name),
        "write",
      );
      assert.notInclude(
        readOnly.definitions.map((tool) => tool.name),
        "edit",
      );
      await readOnly.cleanup();
      const temporaryOnly = await preparePiSubagentFiles(
        native,
        { paths: [], temporary: true },
        "execute",
      );
      assert.include(
        temporaryOnly.definitions.map((tool) => tool.name),
        "write",
      );
      assert.include(
        temporaryOnly.definitions.map((tool) => tool.name),
        "edit",
      );
      await temporaryOnly.cleanup();
      await expectFailure(
        () =>
          preparePiSubagentFiles(
            native,
            { paths: ["..\\escape"], temporary: false },
            "preview",
          ),
        /pi_path_invalid/,
      );
      await expectFailure(
        () =>
          preparePiSubagentFiles(
            native,
            { paths: [".owner/secret"], temporary: false },
            "preview",
          ),
        /pi_path_invalid/,
      );
      await expectFailure(
        () =>
          preparePiSubagentFiles(
            native,
            { paths: ["runtime-audit/x"], temporary: false },
            "preview",
          ),
        /pi_path_invalid/,
      );
      await expectFailure(
        () =>
          preparePiSubagentFiles(
            native,
            { paths: [".git/config"], temporary: false },
            "preview",
          ),
        /pi_path_invalid/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("limits writes, revalidates links, and exposes temporary files only as tmp:/ paths", async function () {
    this.timeout(30000);
    const root = await mkdtemp(join(tmpdir(), "pi-subagent-execute-"));
    const outside = await mkdtemp(join(tmpdir(), "pi-subagent-outside-"));
    const linkType = process.platform === "win32" ? "junction" : "dir";
    let prepared:
      | Awaited<ReturnType<typeof preparePiSubagentFiles>>
      | undefined;
    try {
      await mkdir(join(root, "out"));
      await writeFile(join(root, "allowed.txt"), "seed\n");
      await writeFile(join(root, "private.txt"), "hidden\n");
      await symlink(outside, join(root, "out", "link"), linkType);
      const native = await createPiTrustedNativeExecution({
        workspaceRoot: root,
        ownerRoot: join(root, ".owner"),
        mode: "restricted",
      });
      prepared = await preparePiSubagentFiles(
        native,
        { paths: ["allowed.txt", "out"], temporary: true },
        "execute",
      );
      assert.sameMembers(
        prepared.definitions.map((tool) => tool.name),
        ["read", "ls", "grep", "find", "write", "edit"],
      );
      const tool = (name: string) =>
        prepared!.definitions.find((definition) => definition.name === name)!;
      const call = async (name: string, args: Record<string, unknown>) => {
        const definition = tool(name);
        const claims = await definition.classify(args as never);
        return definition.execute(args as never, {
          signal: new AbortController().signal,
          onUpdate: () => undefined,
        });
      };
      const writeClaims = await tool("write").classify({
        path: "allowed.txt",
        content: "x",
      });
      assert.include(writeClaims.authorizationKeys, native.outputResourceKey);
      const parentRead = await call("read", { path: "private.txt" });
      await expectFailure(
        () => call("read", { path: "skill://parent/assets/guide.txt" }),
        /pi_path_invalid/,
      );
      assert.deepInclude(parentRead.value as object, { text: "hidden" });
      assert.equal(
        (await call("write", { path: "allowed.txt", content: "changed" }))
          .status,
        "completed",
      );
      assert.equal(
        (
          await call("edit", {
            path: "allowed.txt",
            edits: [{ oldText: "changed", newText: "edited" }],
          })
        ).status,
        "completed",
      );
      assert.equal(
        (
          await call("write", {
            path: "out/nested/result.txt",
            content: "nested",
          })
        ).status,
        "completed",
      );
      assert.equal(
        (await call("write", { path: "outside.txt", content: "bad" })).status,
        "failed",
      );
      await expectFailure(
        () => call("write", { path: "out/link/escape.txt", content: "bad" }),
        /pi_path_(invalid|link_unverified)/,
      );
      assert.equal(
        (await call("write", { path: "tmp:/notes/a.txt", content: "scratch" }))
          .status,
        "completed",
      );
      const temporaryRead = await call("read", { path: "tmp:/notes/a.txt" });
      assert.deepInclude(temporaryRead.value as object, { text: "scratch" });
      const listed = await call("ls", { path: "tmp:/notes" });
      assert.deepEqual((listed.value as { entries: string[] }).entries, [
        "tmp:/notes/a.txt",
      ]);
      const found = await call("find", {
        path: "tmp:/",
        pattern: "**/*.txt",
      });
      assert.deepEqual((found.value as { paths: string[] }).paths, [
        "tmp:/notes/a.txt",
      ]);
      const matched = await call("grep", { path: "tmp:/", pattern: "scratch" });
      assert.deepInclude((matched.value as { matches: object[] }).matches[0], {
        path: "tmp:/notes/a.txt",
      });
      const serialized = JSON.stringify([listed, found, matched]);
      assert.notMatch(serialized.replace(/tmp:\//g, ""), /[A-Za-z]:[\\/]/);
      assert.notInclude(serialized, root);
      await prepared.cleanup();
      await prepared.cleanup();
      await expectFailure(
        () => call("read", { path: "tmp:/notes/a.txt" }),
        /pi_path_invalid/,
      );
    } finally {
      await prepared?.cleanup().catch(() => undefined);
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
