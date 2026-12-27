import { assert } from "chai";
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPiTextProviderSource } from "../../src/modules/piRuntime";
import { createPiRuntimeLifecycle } from "../../src/modules/piRuntimeLifecycle";
import { freezePiOwnerGateway } from "../../src/modules/piSubagent";
import { createPiTrustedNativeExecution } from "../../src/modules/piTrustedNativeExecution";
import { preparePiSubagentFiles } from "../../src/modules/piSubagentFiles";
import { getRuntimePersistencePaths } from "../../src/modules/runtimePersistence";
import type { PiModelSelectionSnapshot } from "../../src/shared/piProviderContract";

const model: PiModelSelectionSnapshot = {
  configurationId: "test",
  configurationLabel: "Test",
  provider: "test",
  modelId: "test",
  authVariant: "none",
  api: "openai-completions",
  baseUrl: "https://example.test",
  reasoning: "off",
  catalogRevision: "test",
  adapterVersion: "0.84.4",
  runtimeVersion: "0.84.4",
  requiresLocalNetwork: false,
  policy: {
    contextWindow: 32000,
    maxTokens: 2048,
    input: ["text"],
    supportsTools: true,
  },
};

async function listFiles(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) => {
        const path = join(root, entry.name);
        return entry.isDirectory() ? listFiles(path) : Promise.resolve([path]);
      }),
    );
    return nested.flat();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function waitFor(
  check: () => boolean | Promise<boolean>,
  message: string,
  timeoutMs = 5000,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(message);
}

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

  it("releases concurrent child slots and private temporary files after cancellation", async function () {
    this.timeout(15000);
    const root = await mkdtemp(join(tmpdir(), "pi-subagent-cancel-"));
    const priorRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    const lifecycle = createPiRuntimeLifecycle();
    const owner = { kind: "skill_run" as const, ownerId: "cancel-batch" };
    const cancellation = new AbortController();
    const lease = await lifecycle.acquire({
      owner,
      turnId: "cancel-batch",
      lane: "background",
      signal: cancellation.signal,
    });
    let released = false;
    let releaseChildren!: () => void;
    const childrenReleased = new Promise<void>((resolve) => {
      releaseChildren = resolve;
    });
    let blocked = 0;
    let scratchIndex = 0;
    try {
      const workspace = await createPiTrustedNativeExecution({
        workspaceRoot: root,
        ownerRoot: join(root, ".owner"),
        mode: "restricted",
      });
      const script = createPiTextProviderSource({ steps: [] });
      const gateway = await freezePiOwnerGateway({
        owner,
        turnId: "cancel-batch",
        signal: cancellation.signal,
        deadline: lease.deadline,
        definitions: workspace.definitions,
        runtimeCapability: {
          identity: "subagent-cancel-test",
          availableCapabilityIds: workspace.definitions.map(
            (definition) => definition.capabilityId,
          ),
        },
        policy: {
          mode: "interactive",
          systemAllowedEffects: [
            "bounded-read",
            "external-egress",
            "workspace-mutation",
          ],
          authorizedEffects: [
            "bounded-read",
            "external-egress",
            "workspace-mutation",
          ],
          authorizedKeys: [workspace.outputResourceKey],
          maxConcurrent: 4,
        },
        hooks: {
          recordStarted: async () => undefined,
          recordReceipt: async () => undefined,
          recordPermission: async () => undefined,
        },
        trackPhysical: (settlement) => lease.trackPhysical(settlement),
        subagent: {
          model,
          lease,
          workspace: async () => workspace,
          record: async () => undefined,
          usage: () => {},
          execution: () => ({
            model: script.model,
            source: async (request) => {
              const invocation = Number(
                request.invocationId.slice(
                  request.invocationId.lastIndexOf(":") + 1,
                ),
              );
              if (invocation === 0) {
                const index = ++scratchIndex;
                return createPiTextProviderSource({
                  steps: [
                    {
                      toolCalls: [
                        {
                          name: "write",
                          callId: `scratch-${index}`,
                          arguments: {
                            path: `tmp:/notes/task-${index}.txt`,
                            content: `task-${index}`,
                          },
                        },
                      ],
                    },
                  ],
                }).source(request);
              }
              blocked++;
              await childrenReleased;
              return createPiTextProviderSource({
                steps: [{ text: "done" }],
              }).source(request);
            },
          }),
        },
      });
      const execution = gateway.executeBatch([
        {
          name: "subagent",
          callId: "cancel-batch",
          arguments: {
            tasks: Array.from({ length: 5 }, (_, index) => ({
              id: `worker-${index + 1}`,
              mode: "write",
              prompt: `write scratch ${index + 1}`,
              scope: { temporary: true },
              tools: ["write"],
            })),
          },
        },
      ]);
      await waitFor(
        () => blocked === 4,
        "four child tasks did not reach the blocked provider invocation",
      );
      const temporaryRoot = join(
        getRuntimePersistencePaths(root).tmpDir,
        "pi-subagent-files",
      );
      assert.equal(lifecycle.activeCount, 4);
      assert.lengthOf(await listFiles(temporaryRoot), 4);

      cancellation.abort();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const outcome = await Promise.race([
        execution,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("logical cancellation waited on cleanup")),
            2000,
          );
        }),
      ]).finally(() => clearTimeout(timer));
      const call = outcome.results[0];
      assert.notEqual(call.status, "failed");
      if (call.status === "completed") {
        const tasks = (call.value as { tasks: Array<{ status: string }> })
          .tasks;
        assert.lengthOf(tasks, 5);
        assert.isTrue(tasks.every((task) => task.status === "canceled"));
      } else {
        assert.include(["canceled", "state_unknown"], call.status);
      }

      lease.release();
      released = true;
      assert.equal(lifecycle.activeCount, 4);
      assert.lengthOf(await listFiles(temporaryRoot), 4);

      releaseChildren();
      await waitFor(
        () => lifecycle.activeCount === 0,
        "physical child and parent slots were not released",
      );
      await waitFor(
        async () => (await listFiles(temporaryRoot)).length === 0,
        "private temporary files were not removed after physical settlement",
      );
    } finally {
      cancellation.abort();
      releaseChildren();
      if (!released) lease.release();
      lifecycle.closeAdmission();
      await waitFor(
        () => lifecycle.activeCount === 0,
        "test cleanup left physical holds",
        3000,
      ).catch(() => undefined);
      if (priorRoot === undefined)
        delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = priorRoot;
      await rm(root, { recursive: true, force: true });
    }
  });
});
