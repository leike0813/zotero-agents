import { assert } from "chai";
import { createNodeSqliteAdapter } from "../helpers/pluginStateNodeSqliteAdapter";
import {
  createPiOwnerRegistryTable,
  ensurePiOwnerRegistrySchema,
  ensurePiConversationMetadataSchema,
} from "../../src/modules/pluginStateStore/piOwnerTable";
import { normalizeDashboardTabKey } from "../../src/modules/taskDashboardSnapshot";

describe("Built-in Agent operations audit", () => {
  it("identifies an uncertain shell launch without treating it as settled", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const ref = { kind: "skill_run" as const, ownerId: "run" };
      const createdAt = new Date().toISOString();
      const code = "pi_shell_start_unknown";
      const entries = [
        { kind: "failure_observed", payload: { failureId: "f", code } },
        { kind: "tool_result", payload: { status: "failed" } },
        { kind: "skill_run_status", payload: { status: "recovery_required" } },
        { kind: "turn_terminal", payload: { status: "state_unknown" } },
      ].map((event, i) => ({
        ...event,
        seq: i + 1,
        entryId: String(i),
        createdAt,
        turnId: "turn",
      }));
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: ref.ownerId,
        updatedAt: createdAt,
        entryCount: entries.length,
        lastSequence: entries.length,
        skillRun: {
          taskName: "test",
          skillId: "test",
          status: "recovery_required",
          archived: false,
          counts: { user: 0, assistant: 0, tool: 1, thought: 0 },
        },
      });
      store.indexPiOperations(ref, entries);
      const view = store.queryPiOperations({ section: "runs", page: 1 });
      assert.include(view.rows[0], { status: "unknown", code, failureId: "f" });
      assert.equal(view.failedToday, 1);
      store.indexPiOperations(ref, [
        {
          ...entries[0],
          seq: 5,
          entryId: "5",
          kind: "tool_call_started",
          payload: {},
        },
        { ...entries[3], seq: 6, entryId: "6" },
      ]);
      const later = store.queryPiOperations({ section: "runs", page: 1 });
      assert.isUndefined(later.rows[0].code);
    } finally {
      db.close?.();
    }
  });

  it("keeps a past turn's failure and its own timeline after a later success", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const ref = { kind: "conversation" as const, ownerId: "history" };
      const createdAt = new Date().toISOString();
      const events = [
        "turn_started",
        "failure_observed",
        "turn_terminal",
        ...Array(61).fill("model_invocation_started"),
      ];
      const entries = events.map((kind, i) => ({
        seq: i + 1,
        entryId: "e" + i,
        createdAt,
        turnId: i < 3 ? "first" : "second",
        kind,
        payload:
          kind === "failure_observed"
            ? { failureId: "problem", code: "model_failed" }
            : {},
      }));
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: ref.ownerId,
        updatedAt: createdAt,
        entryCount: 64,
        lastSequence: 64,
      });
      assert.exists(store.pendingPiOperations(""));
      store.indexPiOperations(ref, entries.slice(0, 20));
      assert.equal(store.pendingPiOperations("")?.progress, 20);
      store.indexPiOperations(ref, entries.slice(20));
      assert.isNull(store.pendingPiOperations(""));
      const result = store.queryPiOperations({
        section: "failures",
        page: 1,
        detail: "problem",
        ownerId: ref.ownerId,
      });
      assert.equal(result.detail?.turnId, "first");
      store.indexPiOperations(ref, [
        {
          seq: 65,
          entryId: "title",
          createdAt,
          kind: "title_usage",
          payload: { failure: "title_failed" },
        },
      ]);
      const title = store.queryPiOperations({
        section: "failures",
        page: 1,
        search: "title_failed",
      });
      assert.equal(title.total, 1);
      assert.isUndefined(title.rows[0].failureId);
      assert.deepEqual(
        store.piOperationTimeline(result.detail!).map((e) => e.operation),
        ["turn_terminal", "failure_observed", "turn_started"],
      );
    } finally {
      db.close?.();
    }
  });
  it("distinguishes successful requests and missing usage with the Gecko empty null binding", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => ({
        ...db,
        run(sql, params) {
          db.run(
            sql,
            params &&
              Object.fromEntries(
                Object.entries(params).map(([k, v]) => [k, v ?? ""]),
              ),
          );
        },
      }));
      const createdAt = new Date().toISOString();
      const ref = { kind: "conversation" as const, ownerId: "a" };
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: "a",
        updatedAt: createdAt,
        entryCount: 2,
        lastSequence: 2,
      });
      store.indexPiOperations(ref, [
        {
          seq: 1,
          createdAt,
          entryId: "one",
          kind: "turn_started",
          payload: { model: { modelId: "fixture" } },
        },
        {
          seq: 2,
          createdAt,
          entryId: "two",
          kind: "turn_terminal",
          payload: { status: "completed" },
        },
      ]);
      const view = store.queryPiOperations({ section: "runs", page: 1 });
      assert.equal(view.failedToday, 0);
      assert.equal(view.rows[0].model, "fixture");
      assert.isUndefined(view.tokensToday);
      assert.equal(
        store.queryPiOperations({ section: "failures", page: 1 }).total,
        0,
      );
    } finally {
      db.close?.();
    }
  });
  it("is a regular system surface", () => {
    assert.equal(
      normalizeDashboardTabKey({
        requestedTabKey: "pi-operations",
        backends: [],
        debugModeEnabled: false,
      }),
      "pi-operations",
    );
  });
  it("keeps independent historical failures, redacts private fields and drops deleted owners", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const ref = { kind: "conversation" as const, ownerId: "owner" };
      const createdAt = new Date().toISOString();
      const entries = Array.from({ length: 52 }, (_, i) => ({
        entryId: "entry-" + i,
        seq: i + 1,
        kind: "failure_observed",
        createdAt,
        payload: {
          failureId: "f-" + i,
          code: "model_failed",
          message: "secret-body",
          evidence: {
            stage: "provider",
            exceptionType: "TypeError",
            stack: "secret-body",
          },
        },
      }));
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: ref.ownerId,
        updatedAt: createdAt,
        entryCount: 52,
        lastSequence: 52,
      });
      store.indexPiOperations(ref, entries);
      store.indexPiOperations(ref, entries);
      const query = { section: "failures" as const, page: 2 };
      const result = store.queryPiOperations(query);
      assert.equal(result.total, 52);
      assert.lengthOf(result.rows, 2);
      assert.notInclude(JSON.stringify(result), "secret-body");
      assert.equal(result.rows[0].exceptionType, "TypeError");
      assert.equal(
        store.queryPiOperations({ ...query, page: 1, search: "model_failed" })
          .total,
        52,
      );
      store.deletePiOwnerRegistry(ref.kind, ref.ownerId);
      assert.equal(store.queryPiOperations(query).total, 0);
    } finally {
      db.close?.();
    }
  });
});
