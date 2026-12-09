import { strict as assert } from "node:assert";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  setDebugModeOverrideForTests,
  setSkillRunnerConnectionAuditSourceOverrideForTests,
} from "../../src/modules/debugMode";
import { createDashboardReadonlyModel } from "../../src/modules/harness/dashboardReadonlyModel";
import {
  installReadonlyZoteroPrefs,
  parseZoteroPrefs,
} from "../../src/modules/harness/prefsReadonly";

type DatabaseSync = {
  exec(sql: string): void;
  close(): void;
};

async function createDatabase(filePath: string) {
  const sqlite = await import("node:sqlite");
  return new sqlite.DatabaseSync(filePath) as DatabaseSync;
}

async function withDashboardModel(
  run: (
    model: Awaited<ReturnType<typeof createDashboardReadonlyModel>>,
  ) => Promise<void>,
  backends: Array<Record<string, unknown>> = [],
  builtinWorkflowsDir = "",
) {
  const dir = await mkdtemp(path.join(tmpdir(), "zs-dashboard-harness-"));
  const dbPath = path.join(dir, "zotero-agents.db");
  const db = await createDatabase(dbPath);
  db.exec(`
    CREATE TABLE plugin_task_rows (
      domain TEXT NOT NULL,
      scope TEXT NOT NULL,
      task_id TEXT NOT NULL,
      request_id TEXT NOT NULL DEFAULT '',
      backend_id TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL,
      PRIMARY KEY (domain, scope, task_id)
    );
    CREATE TABLE plugin_literature_artifact_migration_runs (
      run_id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      migration_id TEXT NOT NULL,
      definition_version TEXT NOT NULL,
      library_id TEXT NOT NULL,
      state TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      processed_count INTEGER NOT NULL DEFAULT 0,
      remaining_count INTEGER NOT NULL DEFAULT 0,
      set_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      terminal_at TEXT NOT NULL DEFAULT '',
      diagnostics_json TEXT NOT NULL DEFAULT '[]'
    );
    INSERT INTO plugin_literature_artifact_migration_runs VALUES (
      'run-new',
      'scan-new',
      'literature-artifacts',
      '1',
      '1',
      'completed_with_attention',
      'review_required',
      3,
      0,
      2,
      '2026-01-02T00:00:00.000Z',
      '2026-01-03T00:00:00.000Z',
      '2026-01-03T00:01:00.000Z',
      '["review item"]'
    );
    INSERT INTO plugin_task_rows VALUES (
      'workflow-products', 'products', 'feedback-a', '', '', 'succeeded', '',
      '{"productId":"feedback-a","kind":"skill_run_feedback","metadata":{"skillId":"skill-a"},"assets":[]}'
    );
    INSERT INTO plugin_task_rows VALUES (
      'workflow-products', 'products', 'feedback-b', '', '', 'succeeded', '',
      '{"productId":"feedback-b","kind":"skill_run_feedback","metadata":{"skillId":"skill-a"},"assets":[]}'
    );
    INSERT INTO plugin_task_rows VALUES (
      'workflow-products', 'products', 'feedback-c', '', '', 'succeeded', '',
      '{"productId":"feedback-c","kind":"skill_run_feedback","metadata":{"skillId":"skill-b"},"assets":[]}'
    );
    INSERT INTO plugin_task_rows VALUES (
      'acp', 'tasks', 'task-a', 'request-a', 'acp-backend', 'failed',
      '2026-01-03T00:00:00.000Z', '{"taskName":"Task A"}'
    );
  `);
  db.close();

  const originalPrefs = (globalThis as any).Zotero?.Prefs;
  const values = parseZoteroPrefs(`
    user_pref("extensions.zotero.zotero-skills.backendsConfigJson", ${JSON.stringify(JSON.stringify({ backends }))});
  `);
  installReadonlyZoteroPrefs({
    values,
    get(key: string) {
      return values[key];
    },
  });
  const model = await createDashboardReadonlyModel(dbPath, {
    workflowsDir: "",
    builtinWorkflowsDir,
  });
  const databaseMtimeBefore = (await stat(dbPath)).mtimeMs;
  try {
    await run(model);
    assert.equal((await stat(dbPath)).mtimeMs, databaseMtimeBefore);
  } finally {
    model.close();
    (globalThis as any).Zotero.Prefs = originalPrefs;
    setDebugModeOverrideForTests();
    setSkillRunnerConnectionAuditSourceOverrideForTests();
    await rm(dir, { recursive: true, force: true });
  }
}

function tabKeys(
  snapshot: Awaited<
    ReturnType<
      Awaited<ReturnType<typeof createDashboardReadonlyModel>>["snapshot"]
    >
  >,
) {
  return (snapshot.tabs as Array<{ key: string }>).map((tab) => tab.key);
}

describe("Dashboard readonly harness model", function () {
  this.timeout(30000);

  it("gates production diagnostics tabs and keeps migrations read-only", async function () {
    await withDashboardModel(async (model) => {
      setDebugModeOverrideForTests(false);
      const disabled = await model.handleAction("ready");
      assert.deepEqual(tabKeys(disabled), [
        "home",
        "workflow-options",
        "products",
        "runtime-logs",
        "migrations",
      ]);
      const blockedTab = await model.handleAction("select-tab", {
        tabKey: "acp-trace-replay",
      });
      assert.equal(blockedTab.selectedTabKey, "home");

      setDebugModeOverrideForTests(true);
      const traceEnabled = await model.handleAction("select-tab", {
        tabKey: "acp-trace-recorder",
      });
      assert.ok(tabKeys(traceEnabled).includes("acp-trace-replay"));
      assert.equal(traceEnabled.selectedTabKey, "acp-trace-replay");

      const auditHidden = await model.handleAction("select-tab", {
        tabKey: "skillrunner-connection-audit",
      });
      assert.equal(auditHidden.selectedTabKey, "home");
      setSkillRunnerConnectionAuditSourceOverrideForTests(true);
      const auditEnabled = await model.handleAction("select-tab", {
        tabKey: "skillrunner-connection-audit",
      });
      assert.equal(auditEnabled.selectedTabKey, "skillrunner-connection-audit");
      assert.ok(tabKeys(auditEnabled).includes("skillrunner-connection-audit"));
      assert.equal(auditEnabled.skillRunnerConnectionAuditView, undefined);

      const replayAlias = await model.handleAction("select-tab", {
        tabKey: "acp-replay-profiler",
      });
      assert.equal(replayAlias.selectedTabKey, "acp-trace-replay");
      assert.equal(replayAlias.acpTraceRecorderView, undefined);
      const replayView = replayAlias.acpReplayProfilerView as any;
      assert.equal(replayView.state, "idle");
      assert.equal(replayView.records.length, 0);
      assert.equal(replayView.tracePath, "");

      const migrations = await model.handleAction("select-tab", {
        tabKey: "migrations",
      });
      const migrationView = migrations.literatureArtifactMigrationView as any;
      assert.equal(migrationView.history.length, 1);
      assert.equal(migrationView.history[0].runId, "run-new");
      assert.equal(migrationView.history[0].libraryId, 1);
      assert.equal(migrationView.history[0].state, "completed_with_attention");
      assert.equal(migrationView.activeRun, null);
      assert.equal(migrationView.candidatePage.items.length, 0);
      assert.ok(
        (migrations.surfaceSignatures as any).selectedSurface.length > 0,
      );
    });
  });

  it("tracks blocked actions without treating local UI state as host writes", async function () {
    await withDashboardModel(async (model) => {
      assert.equal(model.getLastBlockedAction(), undefined);
      const selected = await model.handleAction("select-tab", {
        tabKey: "runtime-logs",
      });
      assert.equal(selected.selectedTabKey, "runtime-logs");
      assert.equal(model.getLastBlockedAction(), undefined);
      await model.handleAction("runtime-logs-set-filters", {
        filters: { workflowId: "workflow-a" },
      });
      assert.equal(model.getLastBlockedAction(), undefined);

      await model.handleAction("literature-migration-select-run", {
        runId: "run-new",
      });
      await model.handleAction("literature-migration-set-selection", {
        scanOperationId: "scan-new",
        candidateId: "candidate-a",
        selected: true,
      });
      await model.handleAction("literature-migration-set-filter-selection", {
        scanOperationId: "scan-new",
        selected: false,
      });
      await model.handleAction("literature-migration-set-candidate-query", {
        search: "paper",
        classification: "review_required",
      });
      await model.handleAction("literature-migration-list-receipts", {
        runId: "run-new",
      });
      await model.handleAction("literature-migration-list-issue-items", {
        scanOperationId: "scan-new",
        candidateId: "candidate-a",
        issueId: "issue-a",
        page: 1,
      });
      await model.handleAction("acp-replay-profiler-set-draft", {
        phase: "phase-a",
        cadence: "logical",
      });
      assert.equal(model.getLastBlockedAction(), undefined);

      const first = await model.handleAction("literature-migration-apply", {
        runId: "run-new",
      });
      const blocked = model.getLastBlockedAction();
      assert.ok(blocked);
      assert.equal(blocked.action, "literature-migration-apply");
      assert.equal(blocked.id, "mock-1");
      const surface = first.surfaceSignatures as any;
      assert.ok(surface.selectedSurface.length > 0);

      const runtimeLogs = await model.handleAction("select-tab", {
        tabKey: "runtime-logs",
      });
      assert.equal(model.getLastBlockedAction(), blocked);
      assert.equal((runtimeLogs.runtimeLogsView as any).logs.length, 1);

      await model.handleAction("acp-trace-recorder-save", {});
      assert.equal(model.getLastBlockedAction()?.id, "mock-2");
      await model.handleAction("literature-migration-resolve-issue", {});
      assert.equal(model.getLastBlockedAction()?.id, "mock-3");
      assert.notEqual(
        model.getLastBlockedAction()?.id,
        (runtimeLogs.runtimeLogsView as any).logs[0].id,
      );
    });
  });

  it("updates locale on request and keeps it for later actions", async function () {
    await withDashboardModel(async (model) => {
      const initial = await model.handleAction("ready");
      assert.equal((initial.tabs as any[])[0].label, "Dashboard Home");
      const localized = await model.handleAction(
        "select-tab",
        { tabKey: "migrations" },
        "zh-CN",
      );
      assert.equal((localized.tabs as any[])[0].label, "Dashboard 首页");
      assert.equal(
        (localized.labels as any).literatureMigrationPageTitle,
        "文献数据迁移",
      );
      assert.equal(
        (localized.literatureArtifactMigrationView as any).history.length,
        1,
      );
      const inherited = await model.handleAction("select-tab", {
        tabKey: "migrations",
      });
      assert.equal((inherited.tabs as any[])[0].label, "Dashboard 首页");
      assert.equal(
        (inherited.labels as any).literatureMigrationHistory,
        "迁移历史",
      );
    });
  });

  it("projects local product and runtime log selections into snapshots", async function () {
    await withDashboardModel(async (model) => {
      await model.handleAction("select-feedback-skill-filter", {
        skillId: "skill-a",
      });
      const feedback = await model.handleAction(
        "toggle-all-feedback-products-selected",
        { selected: true },
      );
      assert.deepEqual(
        (feedback.productStorageView as any).selectedFeedbackProductIds.sort(),
        ["feedback-a", "feedback-b"],
      );

      await model.handleAction("select-tab", { tabKey: "runtime-logs" });
      const logs = await model.handleAction("runtime-logs-select-entries", {
        entryIds: ["entry-a", "", 4, "entry-b"],
      });
      assert.deepEqual((logs.runtimeLogsView as any).selectedEntryIds, [
        "entry-a",
        "entry-b",
      ]);
      await model.handleAction("runtime-logs-toggle-diagnostic", {
        enabled: false,
      });
      assert.equal(
        model.getLastBlockedAction()?.action,
        "runtime-logs-toggle-diagnostic",
      );
    });
  });

  it("selects a task log view locally without issuing a host action", async function () {
    await withDashboardModel(
      async (model) => {
        const snapshot = await model.handleAction("view-logs", {
          backendId: "acp-backend",
          taskId: "task-a",
        });
        assert.equal(snapshot.selectedTabKey, "backend:acp-backend");
        assert.equal((snapshot.backendView as any).selectedLogTaskId, "task-a");
        assert.deepEqual(model.getLastBlockedAction(), undefined);
      },
      [{ id: "acp-backend", type: "acp", displayName: "ACP Backend" }],
    );
  });

  it("projects the selected workflow settings workflow", async function () {
    await withDashboardModel(
      async (model) => {
        const snapshot = await model.handleAction(
          "select-workflow-settings-workflow",
          { workflowId: "topic-planner" },
        );
        assert.equal(snapshot.selectedTabKey, "workflow-options");
        assert.equal(
          (snapshot.workflowOptionsView as any).selectedWorkflowId,
          "topic-planner",
        );
      },
      [],
      path.join(process.cwd(), "workflows_builtin", "synthesis-layer"),
    );
  });
});
