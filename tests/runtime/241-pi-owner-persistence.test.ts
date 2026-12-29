import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assert } from "chai";
import { piOwnerPersistenceSharedTests } from "./piOwnerPersistenceShared";
import {
  appendPiOwnerEntry,
  createPiOwner,
  inspectPiOwner,
  repairPiOwnerTornTail,
  readPiOwnerPage,
  rebuildPiOwnerProjections,
} from "../../src/modules/piOwnerPersistence";
import {
  admitPiConversationTurn,
  appendPiConversationFact,
  cleanupPiConversation,
  createPiConversationOwner,
  createPiConversationPreparationAdapter,
  getPiConversationMetadata,
  getPiConversationReadFacts,
  markPiConversationDeleting,
  readPiConversationPage,
  readPiConversationTranscriptSnapshot,
  updatePiConversationMetadata,
} from "../../src/modules/piOwnerPersistence";
import { piOwnerPaths } from "../../src/modules/piTranscriptStore";
import type {
  PiCompactionSummary,
  TurnPreparationRecord,
} from "../../src/modules/piTurnPreparation";
import {
  getRuntimePersistencePaths,
  removeRuntimePath,
  runtimePathExists,
} from "../../src/modules/runtimePersistence";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import { getPiOwnerRegistry } from "../../src/modules/pluginStateStore";
import { configurePluginStateTestAdapterFactory } from "../../src/modules/pluginStateStore/core";
import {
  createNodeSqliteAdapter,
  installPluginStateNodeSqliteAdapter,
} from "../helpers/pluginStateNodeSqliteAdapter";
import { readOwnerAudit } from "./piOwnerAuditRead";

async function rejectsWith(promise: Promise<unknown>, pattern: RegExp) {
  try {
    await promise;
  } catch (error) {
    assert.match(String(error), pattern);
    return;
  }
  assert.fail(`expected rejection matching ${pattern}`);
}

const SAFE_SELECTION = {
  selectionId: "selection-safe-ref",
  bindingRevision: 3,
  configurationId: "config-1",
  provider: "openai",
  modelId: "gpt-fixture",
  api: "openai-responses",
  reasoning: "high",
  authVariant: "api-key",
  catalogRevision: "catalog-7",
  adapterVersion: "adapter-1",
  runtimeVersion: "runtime-1",
  policy: {
    contextWindow: 128000,
    maxTokens: 16000,
    input: ["text", "image"],
    supportsTools: true,
  },
};

describe("Pi owner persistence in Node", function () {
  let root: string;
  let prior: string | undefined;
  beforeEach(async function () {
    prior = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-owners-"));
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    resetPluginStateStoreForTests();
  });
  afterEach(async function () {
    resetPluginStateStoreForTests();
    installPluginStateNodeSqliteAdapter();
    if (prior === undefined) delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = prior;
    await removeRuntimePath(root);
  });

  piOwnerPersistenceSharedTests(() => root);

  it("repairs a corrupt derived index during the next canonical append", async function () {
    installPluginStateNodeSqliteAdapter();
    const owner = { kind: "conversation" as const, ownerId: "index-append" };
    await createPiConversationOwner({ conversationId: owner.ownerId }, root);
    await appendPiConversationFact(
      owner,
      {
        entryId: "first",
        kind: "message",
        payload: { role: "assistant", text: "first" },
      },
      root,
    );
    await fs.writeFile(piOwnerPaths(owner, root).index, "invalid index\n");
    await appendPiConversationFact(
      owner,
      {
        entryId: "second",
        kind: "message",
        payload: { role: "assistant", text: "second" },
      },
      root,
    );
    const page = await readPiConversationPage(owner, {}, root);
    assert.deepEqual(
      page.entries.map((entry) => entry.entryId),
      ["first", "second"],
    );
  });

  it("reports a torn tail, repairs only on request, and rebuilds projections", async function () {
    const owner = { kind: "conversation" as const, ownerId: "tail" };
    await createPiOwner(owner, root);
    await appendPiOwnerEntry(
      owner,
      { entryId: "e1", kind: "message", payload: { text: "ok" } },
      root,
    );
    const log = path.join(
      getRuntimePersistencePaths(root).piOwnersDir,
      "conversation",
      "tail",
      "transcript.jsonl",
    );
    await fs.appendFile(log, '{"seq":2');
    assert.equal((await inspectPiOwner(owner, root)).status, "torn_tail");
    await repairPiOwnerTornTail(owner, root);
    assert.equal((await inspectPiOwner(owner, root)).status, "valid");
    await rebuildPiOwnerProjections(owner, root);
    assert.equal((await readPiOwnerPage(owner, {}, root)).entries.length, 2);
  });

  it("records a repair terminal only after the transcript is valid again", async function () {
    const owner = { kind: "conversation" as const, ownerId: "repair-audit" };
    await createPiOwner(owner, root);
    await appendPiOwnerEntry(
      owner,
      { entryId: "e1", kind: "message", payload: { text: "ok" } },
      root,
    );
    const log = path.join(
      getRuntimePersistencePaths(root).piOwnersDir,
      "conversation",
      "repair-audit",
      "transcript.jsonl",
    );
    await fs.appendFile(log, '{"seq":2');
    assert.equal((await inspectPiOwner(owner, root)).status, "torn_tail");
    await repairPiOwnerTornTail(owner, root);
    const audit = await readOwnerAudit(root, owner);
    const repairs = audit.filter(
      (entry) => entry.operation === "persistence.repair_terminal",
    );
    // Exactly one terminal, recorded by the module that owns the repair.
    assert.lengthOf(repairs, 1);
    assert.equal(repairs[0].details.status, "valid");
    assert.equal(repairs[0].details.reason, "torn_tail_repaired");
    assert.isAbove(repairs[0].details.bytes, 0);
  });

  it("refuses committed corruption", async function () {
    const owner = { kind: "skill_run" as const, ownerId: "corrupt" };
    await createPiOwner(owner, root);
    const log = path.join(
      getRuntimePersistencePaths(root).piOwnersDir,
      "skill_run",
      "corrupt",
      "transcript.jsonl",
    );
    await fs.appendFile(log, "{bad}\n");
    assert.equal((await inspectPiOwner(owner, root)).status, "corrupt");
    try {
      await repairPiOwnerTornTail(owner, root);
      assert.fail("committed corruption was truncated");
    } catch (error) {
      assert.match(String(error), /corrupt/);
    }
    try {
      await appendPiOwnerEntry(
        owner,
        { entryId: "e1", kind: "message", payload: {} },
        root,
      );
      assert.fail("corrupt history accepted");
    } catch (error) {
      assert.match(String(error), /corrupt/);
    }
  });

  it("treats a committed missing parent as corruption", async function () {
    const owner = { kind: "skill_run" as const, ownerId: "missing-parent" };
    await createPiOwner(owner, root);
    const log = path.join(
      getRuntimePersistencePaths(root).piOwnersDir,
      "skill_run",
      "missing-parent",
      "transcript.jsonl",
    );
    await fs.appendFile(
      log,
      `${JSON.stringify({
        seq: 1,
        entryId: "e1",
        parentEntryId: "absent",
        kind: "message",
        payload: {},
        createdAt: new Date().toISOString(),
      })}\n`,
    );
    assert.equal((await inspectPiOwner(owner, root)).status, "corrupt");
  });

  it("keeps the committed entry when the index projection fails", async function () {
    const owner = { kind: "conversation" as const, ownerId: "pending-index" };
    await createPiOwner(owner, root);
    const dir = path.join(
      getRuntimePersistencePaths(root).piOwnersDir,
      "conversation",
      "pending-index",
    );
    await fs.rm(path.join(dir, "index.jsonl"));
    await fs.mkdir(path.join(dir, "index.jsonl"));
    const input = {
      entryId: "e1",
      kind: "message",
      payload: { text: "committed" },
    };
    const first = await appendPiOwnerEntry(owner, input, root);
    assert.equal(first.projection, "pending");
    assert.equal(first.sequence, 1);
    assert.equal((await inspectPiOwner(owner, root)).entries.length, 1);
    await fs.rmdir(path.join(dir, "index.jsonl"));
    const retry = await appendPiOwnerEntry(owner, input, root);
    assert.equal(retry.projection, "ready");
    assert.equal(retry.sequence, 1);
    await fs.rm(path.join(dir, "index.jsonl"));
    assert.equal((await readPiOwnerPage(owner, {}, root)).entries.length, 1);
    assert.isTrue((await fs.stat(path.join(dir, "index.jsonl"))).isFile());
  });

  it("refuses a turn whose selection metadata this project does not understand", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "unsafe-metadata" },
      root,
    );
    await rejectsWith(
      admitPiConversationTurn(
        created.ref,
        {
          turnId: "turn-1",
          expectedBasis: { revision: 0, activeLeaf: null },
          entries: [
            {
              entryId: "u1",
              kind: "message",
              payload: { role: "user", text: "hello" },
            },
          ],
          frozen: {
            model: {
              ...SAFE_SELECTION,
              metadata: {
                // A declared value carrying an undeclared nested object could
                // smuggle an endpoint or a secret-bearing path past the
                // canonical boundary.
                inputLimits: {
                  maxRequestBytes: "not-a-number",
                  secret: "https://user:token@example.test",
                },
              },
            },
          },
        },
        root,
      ),
      /pi_conversation_frozen_model_invalid/,
    );
  });

  it("keeps an unpriced legacy invocation unknown instead of free", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "legacy-usage" },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "message",
        payload: {
          role: "assistant",
          text: "hi",
          // The SDK always reported a zero cost block; that is not a price.
          usage: {
            input: 100,
            output: 20,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 120,
            cost: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              total: 0,
            },
          },
        },
      },
      root,
    );
    const facts = getPiConversationReadFacts("legacy-usage")!;
    assert.equal(facts.usageTotals.totalTokens, 120);
    assert.equal(facts.usageTotals.cost, 0);
    assert.equal(facts.usageTotals.costUnknown, 1);
  });

  it("prices a settled invocation and keeps each purpose separate", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "priced-usage" },
      root,
    );
    const usage = (estimate: number, tokens: number) => ({
      input: tokens,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: tokens,
      costEstimate: estimate,
      costState: "estimated",
      usageKnown: true,
      cost: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        total: 0,
      },
    });
    await appendPiConversationFact(
      created.ref,
      {
        kind: "message",
        payload: {
          role: "assistant",
          text: "answer",
          invocationId: "inv-main-1",
          usage: usage(0.25, 1000),
        },
      },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "model_invocation_terminal",
        payload: {
          invocationId: "failed-invocation",
          stopReason: "error",
          purpose: "main",
          usage: usage(0.5, 2000),
        },
      },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "compaction_usage",
        payload: {
          purpose: "compaction",
          invocationId: "inv-compact-1",
          usage: usage(0.75, 3000),
        },
      },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "title_usage",
        payload: {
          purpose: "title",
          invocationId: "inv-title-1",
          provider: "openai",
          modelId: "gpt-fixture",
          inputTokens: 200,
          outputTokens: 10,
          totalTokens: 210,
          costEstimate: 0.05,
          costState: "estimated",
          usageKnown: true,
        },
      },
      root,
    );
    const facts = getPiConversationReadFacts("priced-usage")!;
    assert.equal(facts.usageTotals.cost, 0.75);
    assert.equal(facts.usageTotals.compactionCost, 0.75);
    assert.equal(facts.usageTotals.titleCost, 0.05);
    assert.equal(facts.usageTotals.totalTokens, 3000);
    assert.equal(facts.usageTotals.compactionTokens, 3000);
    assert.equal(facts.usageTotals.titleTokens, 210);
    assert.equal(facts.usageTotals.costUnknown, 0);
  });

  it("deduplicates a repeated invocation identity and survives a rebuild", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "invocation-dedup" },
      root,
    );
    const usage = {
      input: 400,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 400,
      costEstimate: 0.4,
      costState: "estimated",
      usageKnown: true,
      cost: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        total: 0,
      },
    };
    for (const entryId of ["m1", "m2"]) {
      await appendPiConversationFact(
        created.ref,
        {
          entryId,
          kind: "message",
          payload: {
            role: "assistant",
            text: "same invocation",
            invocationId: "inv-duplicated",
            usage,
          },
        },
        root,
      );
    }
    const projected = getPiConversationReadFacts("invocation-dedup")!;
    assert.equal(projected.usageTotals.totalTokens, 400);
    assert.equal(projected.usageTotals.cost, 0.4);
    await rebuildPiOwnerProjections(created.ref, root);
    const rebuilt = getPiConversationReadFacts("invocation-dedup")!;
    assert.equal(rebuilt.usageTotals.totalTokens, 400);
    assert.equal(rebuilt.usageTotals.cost, 0.4);
    assert.equal(rebuilt.usageTotals.costUnknown, 0);
  });

  it("preserves field-level usage presence through canonical read and rebuild", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "usage-presence" },
      root,
    );
    const append = async (
      entryId: string,
      kind: string,
      payload: Record<string, unknown>,
    ) =>
      appendPiConversationFact(created.ref, { entryId, kind, payload }, root);
    const measured = {
      input: 0,
      output: 12,
      totalTokens: 12,
      usageKnown: true,
      completeness: "partial",
      measurement: { inputTokens: 0, outputTokens: 12, totalTokens: 12 },
    };
    await append("main-legacy", "message", {
      role: "assistant",
      invocationId: "main-legacy",
      usage: {
        input: 5,
        output: 0,
        totalTokens: 5,
        usageKnown: true,
      },
    });
    for (const entryId of ["main-a", "main-b"])
      await append(entryId, "message", {
        role: "assistant",
        invocationId: "main-measured",
        usage: measured,
      });
    for (const entryId of ["title-zero-a", "title-zero-b"])
      await append(entryId, "title_usage", {
        invocationId: "title-zero",
        usageKnown: true,
        completeness: "partial",
        measurement: { outputTokens: 0 },
        outputTokens: 0,
        costEstimate: 0,
        costState: "free",
      });
    for (const entryId of ["compaction-unknown-a", "compaction-unknown-b"])
      await append(entryId, "compaction_usage", {
        invocationId: "compaction-unknown",
        usageKnown: false,
        completeness: "unknown",
        input: 0,
        output: 0,
        totalTokens: 0,
      });

    const assertPresence = (
      facts: ReturnType<typeof getPiConversationReadFacts>,
    ) => {
      const usage = facts?.usage as {
        measurement?: Record<string, number>;
        completeness?: string;
        purposeTotals?: Record<string, any>;
      } | null;
      assert.deepEqual(usage?.measurement, measured.measurement);
      assert.equal(usage?.completeness, "partial");
      const totals = usage?.purposeTotals;
      assert.deepEqual(totals?.main.measurement, {
        inputTokens: 0,
        outputTokens: 12,
        totalTokens: 12,
      });
      assert.equal(totals?.main.unreported.inputTokens, 1);
      assert.equal(totals?.main.unreported.cachedTokens, 2);
      assert.equal(totals?.main.invocations, 2);
      assert.equal(totals?.main.completeness, "partial");
      assert.equal(totals?.main.visibleTotalTokens, 17);
      assert.equal(totals?.main.unknownTotalInvocations, 0);
      assert.deepEqual(totals?.title.measurement, { outputTokens: 0 });
      assert.equal(totals?.title.completeness, "partial");
      assert.equal(totals?.title.invocations, 1);
      assert.equal(totals?.title.visibleTotalTokens, 0);
      assert.equal(totals?.title.unknownTotalInvocations, 1);
      assert.deepEqual(totals?.compaction.measurement, {});
      assert.equal(totals?.compaction.completeness, "unknown");
      assert.equal(totals?.compaction.invocations, 1);
    };
    assertPresence(getPiConversationReadFacts("usage-presence"));
    await rebuildPiOwnerProjections(created.ref, root);
    assertPresence(getPiConversationReadFacts("usage-presence"));
  });

  it("keeps canonical complete usage complete when optional cache fields are absent", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "usage-optional-cache-fields" },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        entryId: "title-complete",
        kind: "title_usage",
        payload: {
          invocationId: "title-complete",
          usageKnown: true,
          completeness: "complete",
          measurement: {
            inputTokens: 10,
            outputTokens: 3,
            totalTokens: 13,
          },
        },
      },
      root,
    );

    const assertCompleteWithOptionalFieldsUnreported = () => {
      const totals = getPiConversationReadFacts("usage-optional-cache-fields")
        ?.usage?.purposeTotals as Record<string, any>;
      assert.equal(totals?.title.completeness, "complete");
      assert.deepEqual(totals?.title.measurement, {
        inputTokens: 10,
        outputTokens: 3,
        totalTokens: 13,
      });
      assert.equal(totals?.title.unreported.cachedTokens, 1);
      assert.equal(totals?.title.unreported.cacheWriteTokens, 1);
    };
    assertCompleteWithOptionalFieldsUnreported();
    await rebuildPiOwnerProjections(created.ref, root);
    assertCompleteWithOptionalFieldsUnreported();
  });

  it("keeps a mixed owner incomplete rather than reporting a smaller complete total", async function () {
    installPluginStateNodeSqliteAdapter();
    const created = await createPiConversationOwner(
      { conversationId: "mixed-usage" },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "message",
        payload: {
          role: "assistant",
          text: "priced",
          invocationId: "inv-priced",
          usage: {
            input: 1000,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 1000,
            costEstimate: 0.3,
            costState: "estimated",
            usageKnown: true,
            cost: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              total: 0,
            },
          },
        },
      },
      root,
    );
    await appendPiConversationFact(
      created.ref,
      {
        kind: "compaction_usage",
        payload: {
          purpose: "compaction",
          invocationId: "inv-unpriced",
          usage: {
            input: 500,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 500,
            costEstimate: null,
            costState: "unknown",
            usageKnown: true,
            cost: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              total: 0,
            },
          },
        },
      },
      root,
    );
    const facts = getPiConversationReadFacts("mixed-usage")!;
    assert.equal(facts.usageTotals.cost, 0.3);
    assert.equal(facts.usageTotals.costUnknown, 1);
  });

  it("isolates audit index failures and recovers an interrupted projection commit", async function () {
    const db = createNodeSqliteAdapter();
    let fault: "index" | "commit" | undefined;
    configurePluginStateTestAdapterFactory(() => ({
      ...db,
      run(sql, params) {
        db.run(sql, params);
        if (
          fault === "index" &&
          sql.includes("INSERT OR REPLACE INTO pi_operations")
        )
          throw new Error("injected_index_failure");
      },
      transaction(fn) {
        return db.transaction(() => {
          const value = fn();
          if (fault === "commit") throw new Error("injected_commit_failure");
          return value;
        });
      },
    }));
    const owners = ["first", "middle", "last"].map((ownerId) => ({
      kind: "skill_run" as const,
      ownerId,
    }));
    const append = (owner: (typeof owners)[number], entryId: string) =>
      appendPiOwnerEntry(
        owner,
        { entryId, kind: "message", payload: { text: "saved" } },
        root,
      );
    const progress = (owner: (typeof owners)[number]) => [
      getPiOwnerRegistry(owner.kind, owner.ownerId)?.lastSequence,
      db.get("SELECT MAX(seq) AS n FROM pi_operations WHERE owner=@id", {
        id: owner.ownerId,
      })?.n,
    ];
    for (const owner of owners) {
      await createPiOwner(owner, root);
      await append(owner, "start");
      fault = owner === owners[1] ? "index" : undefined;
      assert.equal((await append(owner, "next")).projection, "ready");
      fault = undefined;
    }
    assert.deepEqual(owners.map(progress), [
      [2, 2],
      [2, 1],
      [2, 2],
    ]);
    const middle = owners[1];
    await rebuildPiOwnerProjections(middle, root);
    assert.deepEqual(progress(middle), [2, 2]);
    fault = "commit";
    assert.equal((await append(middle, "end")).projection, "pending");
    fault = undefined;
    assert.deepEqual(progress(middle), [2, 2]);
    assert.lengthOf((await inspectPiOwner(middle, root)).entries, 3);
    await rebuildPiOwnerProjections(middle, root);
    assert.deepEqual(progress(middle), [3, 3]);
  });

  it("rebuilds a failed SQLite projection from canonical JSONL", async function () {
    resetPluginStateStoreForTests();
    configurePluginStateTestAdapterFactory(() => {
      const adapter = createNodeSqliteAdapter();
      return {
        ...adapter,
        run(sql, params) {
          if (sql.includes("INSERT INTO pi_owner_registry"))
            throw new Error("injected_registry_failure");
          adapter.run(sql, params);
        },
      };
    });
    const owner = { kind: "skill_run" as const, ownerId: "pending-registry" };
    assert.equal((await createPiOwner(owner, root)).projection, "pending");
    assert.equal(
      (
        await appendPiOwnerEntry(
          owner,
          { entryId: "s1", kind: "message", payload: { text: "saved" } },
          root,
        )
      ).projection,
      "pending",
    );
    assert.equal((await inspectPiOwner(owner, root)).entries.length, 1);
    resetPluginStateStoreForTests();
    installPluginStateNodeSqliteAdapter();
    const rebuilt = await rebuildPiOwnerProjections(owner, root);
    assert.equal(rebuilt.entryCount, 1);
    assert.equal(getPiOwnerRegistry(owner.kind, owner.ownerId)?.entryCount, 1);
  });

  it("retains cleanup_pending when Conversation cleanup fails and finishes on retry", async function () {
    let failReceipts = true;
    resetPluginStateStoreForTests();
    configurePluginStateTestAdapterFactory(() => {
      const adapter = createNodeSqliteAdapter();
      return {
        ...adapter,
        run(sql, params) {
          if (
            failReceipts &&
            sql.includes("INSERT INTO pi_conversation_cleanup_receipts")
          )
            throw new Error("injected_receipt_failure");
          adapter.run(sql, params);
        },
      };
    });
    const created = await createPiConversationOwner(
      { conversationId: "cleanup-pending" },
      root,
    );
    updatePiConversationMetadata("cleanup-pending", { lifecycle: "archived" });
    markPiConversationDeleting("cleanup-pending");
    const pending = await cleanupPiConversation(created.ref, root);
    assert.equal(pending.status, "cleanup_pending");
    assert.equal(
      getPiConversationMetadata("cleanup-pending")?.lifecycle,
      "cleanup_pending",
    );
    assert.throws(
      () =>
        updatePiConversationMetadata("cleanup-pending", {
          lifecycle: "active",
        }),
      /pi_conversation_lifecycle_invalid/,
    );
    await rejectsWith(
      admitPiConversationTurn(
        created.ref,
        {
          turnId: "turn-1",
          expectedBasis: { revision: 0, activeLeaf: null },
          entries: [
            {
              entryId: "u1",
              kind: "message",
              payload: { role: "user", text: "blocked" },
            },
          ],
        },
        root,
      ),
      /pi_conversation_lifecycle_frozen/,
    );
    assert.isFalse(
      await runtimePathExists(piOwnerPaths(created.ref, root).dir),
    );
    failReceipts = false;
    const done = await cleanupPiConversation(created.ref, root);
    assert.equal(done.status, "deleted");
    assert.isNull(getPiConversationMetadata("cleanup-pending"));
  });

  it("records preparation facts and commits compaction under basis CAS", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "prep-cas" },
      root,
    );
    const adapter = createPiConversationPreparationAdapter(created.ref, root);
    const summary: PiCompactionSummary = {
      schemaVersion: 1,
      inputDigest: "digest",
      coveredEntryIds: [],
      retainedEntryIds: [],
      goals: ["goal"],
      decisions: [],
      constraints: [],
      unfinishedWork: [],
      artifactRefs: [],
      effectReceiptRefs: [],
      unresolved: [],
      facts: [],
    };
    const record = {
      schema: "zotero-agents.pi-turn-preparation.v1",
      kind: "model",
      owner: created.ref,
      turnId: "turn-1",
      invocationId: "invocation-1",
      runtimeGeneration: "generation-1",
    } as unknown as TurnPreparationRecord;
    await rejectsWith(
      adapter.record(record, { revision: 3, activeLeaf: null }),
      /pi_conversation_basis_mismatch/,
    );
    const basis = await adapter.record(record, {
      revision: 0,
      activeLeaf: null,
    });
    // A preparation record is durable but not model-visible, so the basis it
    // reports is unchanged; C06 accepts an equal revision with an equal leaf.
    assert.equal(basis.revision, 0);
    assert.equal(basis.activeLeaf, null);
    const staleCommit = await adapter.commitCompaction({
      owner: created.ref,
      turnId: "turn-1",
      expectedRevision: 5,
      expectedLeaf: basis.activeLeaf,
      summary,
    });
    assert.equal(staleCommit.status, "stale");
    const committed = await adapter.commitCompaction({
      owner: created.ref,
      turnId: "turn-1",
      expectedRevision: basis.revision,
      expectedLeaf: basis.activeLeaf,
      summary,
    });
    assert.equal(committed.status, "committed");
    if (committed.status === "committed") {
      assert.isAbove(committed.transcript.revision, basis.revision);
      assert.equal(committed.transcript.revision, 1);
      assert.isNotNull(committed.transcript.activeLeaf);
      await appendPiConversationFact(
        created.ref,
        {
          kind: "skill_activation",
          payload: {
            id: "fixture",
            source: "test",
            checksum: "fixture",
            callId: "load",
            text: "pinned instructions",
          },
        },
        root,
      );
      const raced = await adapter.commitCompaction({
        owner: created.ref,
        turnId: "turn-1",
        expectedRevision: committed.transcript.revision,
        expectedLeaf: committed.transcript.activeLeaf,
        summary,
      });
      assert.equal(raced.status, "stale");
    }
  });

  it("runs projection SQL on a host that binds distinct named parameters only", async function () {
    resetPluginStateStoreForTests();
    configurePluginStateTestAdapterFactory(() => {
      const adapter = createNodeSqliteAdapter();
      // The real Zotero adapter binds one value per distinct named parameter
      // and stores a bound null as an empty string.
      const assertBindable = (sql: string) => {
        const seen = new Set<string>();
        for (const raw of sql.match(/[@:$]([A-Za-z_][A-Za-z0-9_]*)/g) || []) {
          if (seen.has(raw))
            throw new Error(`duplicate named parameter ${raw}`);
          seen.add(raw);
        }
      };
      const bind = (params?: Record<string, unknown>) => {
        if (!params) return undefined;
        const bound: Record<string, string | number | null> = {};
        for (const [key, value] of Object.entries(params))
          bound[key] =
            value === null || value === undefined
              ? ""
              : (value as string | number);
        return bound;
      };
      return {
        ...adapter,
        run(sql, params) {
          assertBindable(sql);
          adapter.run(sql, bind(params));
        },
        all(sql, params) {
          assertBindable(sql);
          return adapter.all(sql, bind(params));
        },
        get(sql, params) {
          assertBindable(sql);
          return adapter.get(sql, bind(params));
        },
      };
    });
    const created = await createPiConversationOwner(
      { conversationId: "host-bind" },
      root,
    );
    assert.equal(created.metadata.lifecycle, "active");
    await appendPiConversationFact(
      created.ref,
      { kind: "message", payload: { role: "user", text: "hi" } },
      root,
    );
    const facts = getPiConversationReadFacts("host-bind");
    assert.equal(facts?.counts.user, 1);
    assert.isNull(facts?.latestTurnId);
    assert.isNull(facts?.usage);
    const snapshot = await readPiConversationTranscriptSnapshot(
      created.ref,
      root,
    );
    const tail = (await inspectPiOwner(created.ref, root)).entries.at(
      -1,
    )?.entryId;
    assert.equal(snapshot.activeLeaf, tail);
  });

  it("stores the canonical safe selection once at the turn boundary", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "selection-evidence" },
      root,
    );
    const admitted = await admitPiConversationTurn(
      created.ref,
      {
        turnId: "turn-1",
        expectedBasis: { revision: 0, activeLeaf: null },
        entries: [
          {
            entryId: "u1",
            kind: "message",
            payload: { role: "user", text: "hello" },
          },
        ],
        frozen: {
          model: {
            selectionId: "selection-safe-ref",
            bindingRevision: 3,
            configurationId: "config-1",
            provider: "openai",
            modelId: "gpt-fixture",
            api: "openai-responses",
            reasoning: "high",
            authVariant: "api-key",
            catalogRevision: "catalog-7",
            adapterVersion: "adapter-1",
            runtimeVersion: "runtime-1",
            policy: {
              contextWindow: 128000,
              maxTokens: 16000,
              input: ["text", "image"],
              supportsTools: true,
            },
            metadata: {
              availability: "available",
              knowledge: { context: "known", output: "known" },
              thinkingLevelMap: { high: "high", max: null },
              cost: {
                input: 3,
                output: 15,
                cacheRead: 0.3,
                cacheWrite: 3.75,
              },
              inputLimits: { maxRequestBytes: 2000000 },
              compat: { openai: true },
              provenance: {
                source: "official",
                revision: "sha256-abc",
                schemaVersion: 1,
              },
            },
          },
        },
      },
      root,
    );
    const started = admitted.entries.find(
      (entry) => entry.kind === "turn_started",
    );
    assert.isOk(started);
    const frozen = (started!.payload as { model?: Record<string, unknown> })
      .model!;
    assert.equal(frozen.selectionId, "selection-safe-ref");
    assert.equal(frozen.bindingRevision, 3);
    assert.equal(frozen.modelId, "gpt-fixture");
    assert.deepEqual((frozen.metadata as { provenance: unknown }).provenance, {
      source: "official",
      revision: "sha256-abc",
      schemaVersion: 1,
    });
    // The declared per-million price is kept verbatim, so a later estimate
    // uses the turn's own rate rather than whatever the directory publishes.
    assert.deepEqual((frozen.metadata as { cost: unknown }).cost, {
      input: 3,
      output: 15,
      cacheRead: 0.3,
      cacheWrite: 3.75,
    });
    // The binding owns the endpoint and the credential; the canonical record
    // is safe by itself and is written exactly once per turn.
    const serialized = JSON.stringify(started!.payload);
    assert.notInclude(serialized, "baseUrl");
    assert.notInclude(serialized, "credentialRef");
    assert.lengthOf(
      (await inspectPiOwner(created.ref, root)).entries.filter(
        (entry) => entry.kind === "turn_started",
      ),
      1,
    );
  });

  it("retains one receipt identity when it is published again after later facts", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "receipt-dedup" },
      root,
    );
    const receipt = {
      entryId: "domain-receipt",
      turnId: "original",
      kind: "zotero_mutation_receipt",
      payload: { receiptId: "r1" },
    };
    await appendPiConversationFact(created.ref, receipt, root);
    await appendPiConversationFact(
      created.ref,
      { kind: "tool_result", payload: { status: "completed" } },
      root,
    );
    await appendPiConversationFact(created.ref, receipt, root);
    assert.lengthOf(
      (await inspectPiOwner(created.ref, root)).entries.filter(
        (entry) => entry.entryId === receipt.entryId,
      ),
      1,
    );
    await rejectsWith(
      appendPiConversationFact(
        created.ref,
        { ...receipt, payload: { receiptId: "r2" } },
        root,
      ),
      /pi_entry_conflict/,
    );
  });

  it("allows only a title preparation record on an archived Conversation", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "archived-title" },
      root,
    );
    const adapter = createPiConversationPreparationAdapter(created.ref, root);
    const record = {
      schema: "zotero-agents.pi-turn-preparation.v1",
      kind: "model",
      owner: created.ref,
      turnId: "title-1",
      invocationId: "title-invocation",
      runtimeGeneration: "title-1",
    } as unknown as TurnPreparationRecord;
    updatePiConversationMetadata("archived-title", { lifecycle: "archived" });
    await rejectsWith(
      adapter.record(record, { revision: 0, activeLeaf: null }),
      /pi_conversation_lifecycle_frozen/,
    );
    const titleBasis = await adapter.record(
      { ...record, purpose: "title" } as unknown as TurnPreparationRecord,
      { revision: 0, activeLeaf: null },
    );
    assert.equal(titleBasis.revision, 0);
    const archivedCompaction = await adapter.commitCompaction({
      owner: created.ref,
      turnId: "title-1",
      expectedRevision: titleBasis.revision,
      expectedLeaf: titleBasis.activeLeaf,
      summary: {
        schemaVersion: 1,
        inputDigest: "digest",
        coveredEntryIds: [],
        retainedEntryIds: [],
        goals: ["goal"],
        decisions: [],
        constraints: [],
        unfinishedWork: [],
        artifactRefs: [],
        effectReceiptRefs: [],
        unresolved: [],
        facts: [],
      },
    });
    assert.equal(archivedCompaction.status, "stale");
  });

  it("pages Conversation history tail-first from the visible index", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "paging" },
      root,
    );
    for (let index = 0; index < 5; index += 1) {
      await appendPiConversationFact(
        created.ref,
        { kind: "message", payload: { role: "user", text: `m${index}` } },
        root,
      );
    }
    const page = await readPiConversationPage(created.ref, { limit: 2 }, root);
    assert.equal(page.totalVisible, 5);
    assert.equal(page.cursor, 3);
    assert.deepEqual(
      page.entries.map((entry) => (entry.payload as { text: string }).text),
      ["m3", "m4"],
    );
    assert.isNull(page.nextCursor);
    const earlier = await readPiConversationPage(
      created.ref,
      { cursor: 0, limit: 2 },
      root,
    );
    assert.equal(earlier.nextCursor, 2);
  });

  it("selects the newest visible suffix within the page byte budget", async function () {
    const created = await createPiConversationOwner(
      { conversationId: "paging-bytes" },
      root,
    );
    const largeText = "x".repeat(900 * 1024);
    for (let index = 1; index <= 10; index += 1) {
      await appendPiConversationFact(
        created.ref,
        {
          entryId: `e${index}`,
          kind: "message",
          payload: { role: "user", text: `${index}${largeText}` },
        },
        root,
      );
    }

    const tail = await readPiConversationPage(created.ref, {}, root);
    assert.equal(tail.cursor, 6);
    assert.deepEqual(
      tail.entries.map((entry) => entry.entryId),
      ["e7", "e8", "e9", "e10"],
    );
    assert.isNull(tail.nextCursor);
    const previous = await readPiConversationPage(
      created.ref,
      { cursor: tail.previousCursor! },
      root,
    );
    assert.equal(previous.nextCursor, tail.cursor);
    assert.equal(previous.previousCursor, 0);

    const forward = await readPiConversationPage(
      created.ref,
      { cursor: 0 },
      root,
    );
    assert.equal(forward.cursor, 0);
    assert.deepEqual(
      forward.entries.map((entry) => entry.entryId),
      ["e1", "e2", "e3", "e4"],
    );
    assert.equal(forward.nextCursor, 4);
  });

  it("fails closed on a corrupted lifecycle row instead of throwing a type error", async function () {
    let captured: ReturnType<typeof createNodeSqliteAdapter> | undefined;
    resetPluginStateStoreForTests();
    configurePluginStateTestAdapterFactory(() => {
      const adapter = createNodeSqliteAdapter();
      captured = adapter;
      return adapter;
    });
    await createPiConversationOwner(
      { conversationId: "corrupt-lifecycle" },
      root,
    );
    captured!.run(
      "UPDATE pi_conversation_metadata SET lifecycle=@lifecycle WHERE conversation_id=@id",
      { lifecycle: "bogus", id: "corrupt-lifecycle" },
    );
    try {
      updatePiConversationMetadata("corrupt-lifecycle", {
        lifecycle: "archived",
      });
      assert.fail("a corrupted lifecycle accepted a transition");
    } catch (error) {
      assert.match(String(error), /pi_conversation_lifecycle_invalid/);
    }
    assert.equal(
      updatePiConversationMetadata("corrupt-lifecycle", { title: "kept" })
        .title,
      "kept",
    );
  });

  it("refuses to create over an owner in irreversible deletion", async function () {
    await createPiConversationOwner({ conversationId: "irreversible" }, root);
    updatePiConversationMetadata("irreversible", { lifecycle: "archived" });
    markPiConversationDeleting("irreversible");
    await rejectsWith(
      createPiConversationOwner({ conversationId: "irreversible" }, root),
      /pi_conversation_owner_unavailable/,
    );
    updatePiConversationMetadata("irreversible", {
      lifecycle: "cleanup_pending",
    });
    await rejectsWith(
      createPiConversationOwner({ conversationId: "irreversible" }, root),
      /pi_conversation_owner_unavailable/,
    );
  });
});
