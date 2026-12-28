import { assert } from "chai";
import { createNodeSqliteAdapter } from "../helpers/pluginStateNodeSqliteAdapter";
import {
  createPiOwnerRegistryTable,
  ensurePiOwnerRegistrySchema,
  ensurePiConversationMetadataSchema,
} from "../../src/modules/pluginStateStore/piOwnerTable";
import { normalizeDashboardTabKey } from "../../src/modules/taskDashboardSnapshot";

describe("Built-in Agent operations audit", () => {
  it("uses the Skill outcome failure even when its model turn completed", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const createdAt = new Date().toISOString();
      const ref = { kind: "skill_run" as const, ownerId: "unsubmitted" };
      const code = "skill_result_not_submitted";
      const entries = [
        {
          kind: "turn_terminal",
          payload: { status: "completed" },
          turnId: "turn",
        },
        {
          kind: "failure_observed",
          payload: { code, failureId: "missing" },
          turnId: "turn",
        },
        {
          kind: "skill_run_outcome",
          payload: { failureId: "missing", result: { status: "failed" } },
        },
      ].map((entry, i) => ({
        ...entry,
        seq: i + 1,
        entryId: String(i),
        createdAt,
      }));
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: ref.ownerId,
        updatedAt: createdAt,
        entryCount: 3,
        lastSequence: 3,
        skillRun: {
          taskName: "test",
          skillId: "test",
          status: "failed",
          archived: false,
          counts: { user: 0, assistant: 0, tool: 0, thought: 0 },
        },
      });
      store.indexPiOperations(ref, entries);
      const view = store.queryPiOperations({ section: "runs", page: 1 });
      assert.include(view.rows[0], { code, failureId: "missing" });
    } finally {
      db.close?.();
    }
  });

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
  it("binds a failed run to its final failure across retries and auxiliary events", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const ref = { kind: "skill_run" as const, ownerId: "run-final" };
      const createdAt = new Date().toISOString();
      const entries = [
        { kind: "turn_started", payload: {} },
        {
          kind: "failure_observed",
          payload: {
            failureId: "tool-failure",
            code: "execution_failed",
            evidence: { stage: "tool", toolName: "zotero_search" },
          },
        },
        {
          kind: "model_invocation_started",
          payload: { invocationId: "turn:invocation:0" },
        },
        {
          kind: "model_invocation_terminal",
          payload: { invocationId: "turn:invocation:0", stopReason: "error" },
        },
        {
          kind: "failure_observed",
          payload: {
            failureId: "final-failure",
            code: "provider_http_error",
            evidence: {
              stage: "http",
              httpStatus: 400,
              cause: "unsupported_parameter",
              parameter: "reasoning_effort",
            },
          },
        },
        {
          kind: "turn_terminal",
          payload: {
            status: "failed",
            failureId: "final-failure",
            httpFailure: "HTTP 400 · invalid_request_error",
          },
        },
        { kind: "title_usage", payload: { failure: "title_failed" } },
      ].map((event, i) => ({
        ...event,
        seq: i + 1,
        entryId: String(i),
        createdAt,
        turnId: "turn-final",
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
          status: "failed",
          archived: false,
          counts: { user: 0, assistant: 0, tool: 0, thought: 0 },
        },
      });
      store.indexPiOperations(ref, entries);
      const view = store.queryPiOperations({ section: "runs", page: 1 });
      assert.include(view.rows[0], {
        status: "failed",
        failureId: "final-failure",
        code: "provider_http_error",
        stage: "http",
        httpStatus: 400,
      });
      assert.include(view.rows[0]?.evidence ?? {}, {
        stage: "http",
        httpStatus: 400,
        cause: "unsupported_parameter",
        parameter: "reasoning_effort",
      });
      const failureRow = store.queryPiOperations({
        section: "failures",
        page: 1,
        search: "provider_http_error",
      }).rows[0];
      assert.include(failureRow?.evidence ?? {}, {
        cause: "unsupported_parameter",
        parameter: "reasoning_effort",
      });
      assert.equal(
        store.queryPiOperations({
          section: "runs",
          page: 1,
          detail: "final-failure",
        }).detail?.failureId,
        "final-failure",
      );
      assert.isUndefined(
        store.queryPiOperations({
          section: "runs",
          page: 1,
          detail: "tool-failure",
        }).detail,
      );
    } finally {
      db.close?.();
    }
  });
  it("does not turn a completed run into a failure because title generation failed", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const ref = { kind: "skill_run" as const, ownerId: "run-done" };
      const createdAt = new Date().toISOString();
      const entries = [
        { kind: "turn_started", payload: {} },
        { kind: "turn_terminal", payload: { status: "completed" } },
        { kind: "title_usage", payload: { failure: "title_failed" } },
      ].map((event, i) => ({
        ...event,
        seq: i + 1,
        entryId: String(i),
        createdAt,
        turnId: "turn-done",
      }));
      store.upsertPiOwnerRegistry({
        ownerKind: ref.kind,
        ownerId: ref.ownerId,
        updatedAt: createdAt,
        entryCount: entries.length,
        lastSequence: entries.length,
        skillRun: {
          taskName: "done",
          skillId: "test",
          status: "completed",
          archived: false,
          counts: { user: 0, assistant: 0, tool: 0, thought: 0 },
        },
      });
      store.indexPiOperations(ref, entries);
      const run = store.queryPiOperations({
        section: "runs",
        page: 1,
        ownerId: ref.ownerId,
      });
      assert.equal(run.rows[0]?.status, "completed");
      assert.isUndefined(run.rows[0]?.code);
      assert.isUndefined(run.rows[0]?.failureId);
      const failures = store.queryPiOperations({
        section: "failures",
        page: 1,
        search: "title_failed",
      });
      assert.equal(failures.total, 1);
      assert.isUndefined(failures.rows[0]?.failureId);
    } finally {
      db.close?.();
    }
  });
  it("adds a nullable safe evidence column to an existing operations table without rewriting history", () => {
    const db = createNodeSqliteAdapter();
    try {
      db.run(`CREATE TABLE pi_operations (
        kind TEXT NOT NULL, owner TEXT NOT NULL, seq INTEGER NOT NULL,
        stamp TEXT NOT NULL, event TEXT NOT NULL, failure TEXT, code TEXT,
        stage TEXT, model TEXT, provider TEXT, turn TEXT, invocation TEXT,
        exception TEXT, http INTEGER, tokens INTEGER, elapsed INTEGER,
        PRIMARY KEY(kind,owner,seq))`);
      db.run(
        `INSERT INTO pi_operations VALUES
         ('skill_run','legacy',1,'2026-01-01T00:00:00.000Z','failure_observed','old-id','provider_http_error','http','m','p','t','i','TypeError',429,10,5)`,
      );
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      store.upsertPiOwnerRegistry({
        ownerKind: "skill_run",
        ownerId: "legacy",
        updatedAt: "2026-01-01T00:00:00.000Z",
        entryCount: 1,
        lastSequence: 1,
        skillRun: {
          taskName: "legacy",
          skillId: "test",
          status: "failed",
          archived: false,
          counts: { user: 0, assistant: 0, tool: 0, thought: 0 },
        },
      });
      const view = store.queryPiOperations({
        section: "failures",
        page: 1,
        ownerId: "legacy",
      });
      assert.equal(view.rows[0]?.code, "provider_http_error");
      assert.equal(view.rows[0]?.httpStatus, 429);
      assert.isUndefined(view.rows[0]?.evidence);
      assert.include(
        db
          .all("PRAGMA table_info(pi_operations)")
          .map((row) => String(row.name)),
        "evidence",
      );
    } finally {
      db.close?.();
    }
  });
  it("uses legacy HTTP evidence only for model failures", () => {
    const db = createNodeSqliteAdapter();
    try {
      ensurePiOwnerRegistrySchema(db);
      ensurePiConversationMetadataSchema(db);
      const store = createPiOwnerRegistryTable(() => db);
      const createdAt = new Date().toISOString();
      const add = (
        ownerId: string,
        failureId: string,
        code: string,
        stage: string,
      ) => {
        const entries = [
          {
            kind: "failure_observed",
            payload: { failureId, code, evidence: { stage } },
          },
          {
            kind: "turn_terminal",
            payload: {
              status: "state_unknown",
              failureId,
              failure: code,
              httpFailure: "HTTP 503 · private",
            },
          },
        ].map((event, i) => ({
          ...event,
          seq: i + 1,
          entryId: ownerId + i,
          createdAt,
          turnId: "turn-" + ownerId,
        }));
        store.upsertPiOwnerRegistry({
          ownerKind: "skill_run",
          ownerId,
          updatedAt: createdAt,
          entryCount: entries.length,
          lastSequence: entries.length,
          skillRun: {
            taskName: ownerId,
            skillId: "test",
            status: "recovery_required",
            archived: false,
            counts: { user: 0, assistant: 0, tool: 0, thought: 0 },
          },
        });
        store.indexPiOperations({ kind: "skill_run", ownerId }, entries);
      };
      add("tool", "tool-id", "execution_failed", "tool");
      add("model", "model-id", "provider_http_error", "http");
      const tool = store.queryPiOperations({
        section: "runs",
        page: 1,
        ownerId: "tool",
      }).rows[0];
      const model = store.queryPiOperations({
        section: "runs",
        page: 1,
        ownerId: "model",
      }).rows[0];
      assert.isUndefined(tool?.httpStatus);
      assert.equal(model?.httpStatus, 503);
      assert.equal(
        store.queryPiOperations({ section: "runs", page: 1 }).failedToday,
        2,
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
