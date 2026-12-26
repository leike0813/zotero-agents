import { assert } from "chai";

import {
  captureRegionSubtrees,
  assertRegionSubtreesPreserved,
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
} from "../helpers/sidebarDomEnv";
import {
  bootstrapDashboardApp,
  createDashboardController,
} from "../../src/dashboard/dashboardApp";
import { createDashboardChromeRenderer } from "../../src/dashboard/dashboardChromeRenderer";
import { projectDashboardPanel } from "../../src/dashboard/dashboardPanelModel";
import { createDashboardFrameOwner } from "../../src/modules/dashboard/dashboardFrame";
import { createTaskDashboardRuntime } from "../../src/modules/dashboard/dashboardRuntime";
import {
  configureLiteratureArtifactMigrationHost,
  getLiteratureArtifactMigrationService,
  resetLiteratureArtifactMigrationRuntimeForTests,
} from "../../src/modules/literatureArtifactMigration";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import {
  appendRuntimeLog,
  resetRuntimeLogHydrationForTests,
} from "../../src/modules/runtimeLogManager";
import {
  createDashboardRuntimeHarness,
  flushDashboardRuntime,
} from "../helpers/dashboardHostHarness";
import type {
  DashboardPageSnapshot,
  DashboardUiState,
} from "../../src/dashboard/dashboardTypes";

const MAIN_REGION_MOUNTS = [
  "home",
  "products",
  "workflow-options",
  "runtime-logs",
  "pi-operations",
  "synthesis-sidecar",
  "skillrunner-audit",
  "acp-trace-replay",
  "backend",
] as const;

const TAB_KEYS = [
  "home",
  "products",
  "workflow-options",
  "runtime-logs",
  "pi-operations",
  "synthesis-sidecar",
  "skillrunner-connection-audit",
  "acp-trace-replay",
  "backend:b1",
] as const;

const MOUNT_BY_TAB_KEY: Record<string, string> = {
  home: "home",
  products: "products",
  "workflow-options": "workflow-options",
  "runtime-logs": "runtime-logs",
  "pi-operations": "pi-operations",
  "synthesis-sidecar": "synthesis-sidecar",
  "skillrunner-connection-audit": "skillrunner-audit",
  "acp-trace-replay": "acp-trace-replay",
  "backend:b1": "backend",
};

function makeSnapshot(
  overrides: Partial<DashboardPageSnapshot> = {},
): DashboardPageSnapshot {
  return {
    generatedAt: "2026-09-05T00:00:00.000Z",
    title: "Tasks",
    labels: {
      tabHome: "Home",
      noHistory: "No runs yet",
      runtimeLogsClearConfirm: "",
      homeWorkflowTitle: "Workflows",
      homeWorkflowBuiltinBadge: "Built-in",
      homeWorkflowCoreBadge: "Core",
      homeWorkflowRunButton: "Run",
      homeWorkflowDocButton: "Description",
      homeWorkflowSettingsButton: "Settings",
      homeSummaryTitle: "Summary",
      summaryTotal: "Total",
      summaryRunning: "Running",
      summarySucceeded: "Succeeded",
      summaryFailed: "Failed",
      summaryCanceled: "Canceled",
      runningTitle: "Running tasks",
      noRunning: "Nothing running",
      colTask: "Task",
      colWorkflow: "Workflow",
      colBackend: "Backend",
      colStatus: "Status",
      colUpdatedAt: "Updated",
    },
    selectedTabKey: "home",
    tabs: [
      { key: "home", label: "Home", group: "system" },
      { key: "products", label: "Products", group: "system" },
      { key: "workflow-options", label: "Options", group: "system" },
      { key: "runtime-logs", label: "Logs", group: "system" },
      { key: "pi-operations", label: "Agent", group: "system" },
      { key: "synthesis-sidecar", label: "Sidecar", group: "system" },
      { key: "skillrunner-connection-audit", label: "Audit", group: "system" },
      { key: "acp-trace-replay", label: "Replay", group: "system" },
      { key: "backend:b1", label: "B1", group: "backend" },
    ],
    summary: { total: 1, running: 1, succeeded: 0, failed: 0, canceled: 0 },
    runningRows: [],
    homeWorkflows: [],
    productStorageView: { section: "products", products: [] },
    workflowOptionsView: {
      workflows: [],
      selectedWorkflowId: "",
      saveState: "idle",
    },
    piOperationsView: {
      query: { section: "runs", page: 1 },
      rows: [],
      timeline: [],
      total: 0,
      running: 0,
      waiting: 0,
      failedToday: 0,
      incomplete: false,
      diagnosticMode: false,
    },
    runtimeLogsView: {
      filters: {},
      diagnosticMode: false,
      totalEntries: 0,
      budget: {
        maxEntries: 1000,
        maxBytes: 1024,
        estimatedBytes: 0,
        droppedEntries: 0,
        droppedByReason: { entry_limit: 0, byte_budget: 0, expired: 0 },
        retentionMode: "fifo",
        maxImportantEntries: 100,
        importantEntryCount: 0,
      },
      logs: [],
      selectedEntryIds: [],
      filterOptions: { backends: [], workflows: [] },
    },
    synthesisSidecarView: {
      traceSnapshot: {
        eventCount: 1,
        traces: [
          {
            traceId: "trace-1",
            active: false,
            startedAtMs: 1000,
            updatedAtMs: 2000,
            droppedCount: 0,
            events: [
              {
                spanId: "trace-1-root",
                parentSpanId: "",
                attempt: 0,
                phase: "run-started",
                boundary: "runtime",
                outcome: "succeeded",
                code: "",
                operation: "op-trace-1",
                capability: "library.search",
                factsJson: "",
              },
            ],
          },
        ],
      },
    },
    skillRunnerConnectionAuditView: {
      generatedAt: "2026-09-05T00:00:00.000Z",
      governor: { status: "idle" },
    },
    backendView: {
      backendId: "b1",
      backendType: "custom",
      backendBaseUrl: "http://localhost:9000",
      title: "B1",
      rows: [],
      emptyRowsText: "No runs",
      logRows: [],
    },
    ...overrides,
  };
}

function idleUi(): DashboardUiState {
  return {
    selectedTabKey: "",
    synthesisSidecar: {
      traceFilter: "",
      selectedTraceId: "",
      outcomeFilter: ["started", "failed", "succeeded"],
      operationFilter: [],
      showAllTraces: false,
    },
    backendTaskScrollTopByTabKey: Object.create(null) as Record<string, number>,
    homeWorkflowDocScroll: { workflowId: "", scrollTop: 0 },
  };
}

describe("dashboard A2c integration (src/dashboard)", function () {
  beforeEach(function () {
    installSidebarDomGlobals(createSidebarDomEnvironment());
  });

  afterEach(function () {
    restoreSidebarDomGlobals();
  });

  function createWiredApp() {
    const sentActions: Array<{ action: string; payload: unknown }> = [];
    let renderCount = 0;
    const root = document.createElement("div");
    document.body.appendChild(root);
    const controller = createDashboardController({
      sendAction: (action, payload) => {
        sentActions.push({ action, payload: payload || {} });
      },
      renderPanel: (panel) => {
        renderCount += 1;
        renderer.renderPanel(panel);
      },
    });
    const renderer = createDashboardChromeRenderer({
      root,
      sendAction: (action, payload) => {
        sentActions.push({ action, payload: payload || {} });
      },
      dispatchAction: (action, payload) => controller.dispatch(action, payload),
      onUiChange: (patch) => controller.applyUiPatch(patch),
      onTaskTableScroll: (scrollKey, scrollTop) =>
        controller.recordBackendTaskScroll(scrollKey, scrollTop),
      taskTableScrollTop: (scrollKey) =>
        controller.backendTaskScrollTop(scrollKey),
      onHomeWorkflowDocScroll: (workflowId, scrollTop) =>
        controller.recordHomeWorkflowDocScroll(workflowId, scrollTop),
      homeWorkflowDocScrollTop: (workflowId) =>
        controller.homeWorkflowDocScrollTop(workflowId),
    });
    return {
      sentActions,
      root,
      controller,
      renderer,
      getRenderCount: () => renderCount,
    };
  }

  function mainMounts(root: HTMLElement) {
    const mounts: Record<string, Element> = {};
    for (const name of MAIN_REGION_MOUNTS) {
      const mount = root.querySelector(`[data-region-mount="${name}"]`);
      assert.ok(mount, `mount exists: ${name}`);
      mounts[name] = mount!;
    }
    return mounts;
  }

  it("opens a specific failure and keeps its identity when exporting", function () {
    const { root, controller, sentActions } = createWiredApp();
    const snapshot = makeSnapshot({ selectedTabKey: "pi-operations" });
    const record = {
      ownerKind: "conversation" as const,
      ownerId: "c",
      id: "conversation:c:7",
      status: "failed",
      updatedAt: snapshot.generatedAt,
      title: "Synthetic turn",
      code: "provider_rate_limited",
      reason: "Fixture reason",
      httpStatus: 429,
    };
    const view = snapshot.piOperationsView!;
    view.rows = [record];
    view.total = 1;
    view.query.section = "failures";
    controller.applySnapshot(snapshot);
    const link = root.querySelector<HTMLButtonElement>(".pi-ops-link")!;
    link.click();
    assert.deepInclude(sentActions.at(-1), {
      action: "pi-operations",
      payload: {
        op: "query",
        query: { section: "failures", page: 1, detail: record.id },
      },
    });
    controller.applySnapshot({
      ...snapshot,
      labels: { piOpsExport: "Export fixture" },
      piOperationsView: {
        ...view,
        detail: record,
        query: { ...view.query, detail: record.id },
      },
    });
    assert.include(root.textContent, record.reason);
    assert.include(root.textContent, "429");
    Array.from(root.querySelectorAll("button"))
      .find((b) => b.textContent === "Export fixture")!
      .click();
    assert.deepEqual(sentActions.at(-1), {
      action: "pi-operations",
      payload: { op: "export", id: record.id },
    });
  });

  it("shows localized failure reasons, suggestions and technical details", function () {
    const { root, controller } = createWiredApp();
    const snapshot = makeSnapshot({ selectedTabKey: "pi-operations" });
    const record = {
      ownerKind: "conversation" as const,
      ownerId: "c",
      id: "conversation:c:7",
      status: "failed",
      updatedAt: snapshot.generatedAt,
      title: "Synthetic turn",
      code: "provider_http_error",
      reason: "Calling model · HTTP 400 · reasoning_effort",
      suggestion: "Check the request parameters and model compatibility",
      technicalDetails: [
        "Error code · provider_http_error",
        "HTTP 400",
        "Service request ID · req_0123456789abcdef",
      ],
    };
    const view = snapshot.piOperationsView!;
    view.rows = [record];
    view.total = 1;
    view.query.section = "failures";
    controller.applySnapshot(snapshot);
    assert.include(root.textContent, record.reason);
    assert.include(root.textContent, record.suggestion);
    assert.notInclude(root.textContent, "req_0123456789abcdef");
    const search = root.querySelector('input[type="search"]');
    const list = root.querySelector<HTMLElement>(".pi-ops-list")!;
    list.scrollTop = 120;
    controller.applySnapshot({
      ...snapshot,
      piOperationsView: {
        ...view,
        rows: [{ ...record, reason: "New diagnostic" }],
      },
    });
    assert.include(root.textContent, "New diagnostic");
    assert.strictEqual(root.querySelector('input[type="search"]'), search);
    assert.strictEqual(root.querySelector(".pi-ops-list"), list);
    assert.equal(list.scrollTop, 120);
    controller.applySnapshot({
      ...snapshot,
      piOperationsView: {
        ...view,
        detail: record,
        query: { ...view.query, detail: record.id },
      },
    });
    assert.include(root.textContent, record.reason);
    assert.include(root.textContent, record.suggestion);
    assert.include(root.textContent, "Error code · provider_http_error");
    assert.include(root.textContent, "req_0123456789abcdef");
  });

  it("mounts each surface mutually exclusively under main as the selected tab changes", function () {
    const { root, renderer } = createWiredApp();
    const snapshot = makeSnapshot();
    for (const tabKey of TAB_KEYS) {
      const ui = idleUi();
      ui.selectedTabKey = tabKey;
      renderer.renderPanel(projectDashboardPanel(snapshot, ui));
      const mounts = mainMounts(root);
      const expectedMount = MOUNT_BY_TAB_KEY[tabKey];
      for (const [name, mount] of Object.entries(mounts)) {
        if (name === expectedMount) {
          assert.ok(
            mount.childNodes.length > 0,
            `selected tab ${tabKey} renders region ${name}`,
          );
        } else {
          assert.equal(
            mount.childNodes.length,
            0,
            `tab ${tabKey} leaves region ${name} empty`,
          );
        }
      }
    }
  });

  it("keeps every region subtree identity when an equal snapshot re-renders", function () {
    const { root, renderer } = createWiredApp();
    const ui = idleUi();
    ui.selectedTabKey = "synthesis-sidecar";
    renderer.renderPanel(projectDashboardPanel(makeSnapshot(), ui));
    const mounts = mainMounts(root);
    const captured = captureRegionSubtrees(mounts);
    renderer.renderPanel(projectDashboardPanel(makeSnapshot(), ui));
    assertRegionSubtreesPreserved(mounts, captured);
  });

  it("routes a tab click through optimistic UI state, host action and re-render", function () {
    const { root, controller, sentActions } = createWiredApp();
    controller.applySnapshot(makeSnapshot());
    const buttons = root.querySelectorAll<HTMLButtonElement>("button.tab-btn");
    const productsTab = Array.from(buttons).find(
      (button) => button.textContent === "Products",
    );
    assert.ok(productsTab, "products tab button exists");
    productsTab!.click();
    assert.equal(controller.state.ui.selectedTabKey, "products");
    assert.deepEqual(sentActions, [
      { action: "select-tab", payload: { tabKey: "products" } },
    ]);
    const productsMount = root.querySelector('[data-region-mount="products"]')!;
    assert.ok(productsMount.childNodes.length > 0);
    const homeMount = root.querySelector('[data-region-mount="home"]')!;
    assert.equal(homeMount.childNodes.length, 0);
  });

  it("renders the running-task columns and routes a row through its wire identity", function () {
    const { root, controller, sentActions } = createWiredApp();
    controller.applySnapshot(
      makeSnapshot({
        runningRows: [
          {
            id: "task-1",
            workflowId: "wf-1",
            workflowLabel: "Workflow One",
            backendId: "backend-1",
            backendType: "skillrunner",
            backendLabel: "Backend One (skillrunner)",
            taskName: "Task One",
            state: "running",
            stateSemantics: {
              normalized: "running",
              terminal: false,
              waiting: false,
            },
            stateLabel: "Running",
            runKey: "run-1",
            requestId: "request-1",
            requestKind: "skillrunner.job.v1",
            createdAt: "2026-09-05T00:00:00.000Z",
            updatedAt: "2026-09-05T00:00:01.000Z",
          },
        ],
      }),
    );

    assert.deepEqual(
      Array.from(root.querySelectorAll("thead th"), (cell) => cell.textContent),
      ["Task", "Workflow", "Backend", "Status", "Updated", "Actions"],
    );
    const row = root.querySelector<HTMLTableRowElement>("tbody tr.clickable");
    assert.ok(row, "running row exists");
    row!.click();
    assert.deepEqual(sentActions, [
      {
        action: "open-running-task",
        payload: {
          taskId: "task-1",
          backendId: "backend-1",
          backendType: "skillrunner",
          runKey: "run-1",
          requestId: "request-1",
          requestKind: "skillrunner.job.v1",
        },
      },
    ]);
  });

  it("renders workflow identity and routes its available actions", function () {
    const { root, controller, sentActions } = createWiredApp();
    controller.applySnapshot(
      makeSnapshot({
        homeWorkflows: [
          {
            workflowId: "wf-1",
            workflowLabel: "Workflow One",
            providerId: "provider-1",
            configurable: true,
            official: true,
            core: true,
            quickRunEnabled: true,
          },
        ],
      }),
    );

    assert.equal(
      root.querySelector(".workflow-bubble-title-text")?.textContent,
      "Workflow One",
    );
    assert.equal(
      root.querySelector(".workflow-bubble-official-badge")?.textContent,
      "Built-in",
    );
    assert.equal(
      root.querySelector(".workflow-bubble-core-badge")?.textContent,
      "Core",
    );
    for (const label of ["Run", "Description", "Settings"]) {
      const button = root.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      );
      assert.ok(button, `${label} action exists`);
      button!.click();
    }
    assert.deepEqual(sentActions, [
      { action: "run-home-workflow", payload: { workflowId: "wf-1" } },
      {
        action: "open-home-workflow-doc",
        payload: { workflowId: "wf-1" },
      },
      {
        action: "open-home-workflow-settings",
        payload: { workflowId: "wf-1" },
      },
    ]);
  });

  it("restores the latest workflow README scroll after close and reopen, but not for another workflow", function () {
    const { root, controller, sentActions, getRenderCount } = createWiredApp();
    const workflowDoc = (workflowId: string) => ({
      workflowId,
      workflowLabel: workflowId === "wf-1" ? "Workflow One" : "Workflow Two",
      html: `<p>${workflowId}</p>`,
      markdown: `# ${workflowId}`,
      baseFileUri: `file:///tmp/${workflowId}/README.md`,
      missingReadme: false,
    });

    controller.applySnapshot(
      makeSnapshot({ homeWorkflowDocView: workflowDoc("wf-1") }),
    );
    const firstContent = root.querySelector(
      ".workflow-doc-content",
    ) as HTMLElement;
    const renderCountBeforeScroll = getRenderCount();
    firstContent.scrollTop = 137;
    firstContent.dispatchEvent(new window.Event("scroll"));
    assert.equal(getRenderCount(), renderCountBeforeScroll);
    assert.deepEqual(sentActions, []);

    controller.applySnapshot(makeSnapshot({ homeWorkflowDocView: undefined }));
    controller.applySnapshot(
      makeSnapshot({ homeWorkflowDocView: workflowDoc("wf-1") }),
    );
    const reopenedContent = root.querySelector(
      ".workflow-doc-content",
    ) as HTMLElement;
    assert.equal(reopenedContent.scrollTop, 137);

    const docNodes = captureRegionSubtrees({ doc: reopenedContent });
    controller.applySnapshot(
      makeSnapshot({ homeWorkflowDocView: workflowDoc("wf-1") }),
    );
    assertRegionSubtreesPreserved(
      { doc: root.querySelector(".workflow-doc-content")! },
      docNodes,
    );

    controller.applySnapshot(
      makeSnapshot({ homeWorkflowDocView: workflowDoc("wf-2") }),
    );
    const changedOwnerContent = root.querySelector(
      ".workflow-doc-content",
    ) as HTMLElement;
    assert.equal(changedOwnerContent.scrollTop, 0);
  });

  it("keeps synthesis sidecar UI intents local to the controller", function () {
    const { controller, sentActions } = createWiredApp();
    controller.applySnapshot(
      makeSnapshot({ selectedTabKey: "synthesis-sidecar" }),
    );

    controller.dispatch("synthesis-sidecar-set-trace-filter", {
      filter: "op-",
    });
    assert.equal(sentActions.length, 0, "trace filter stays off the host wire");
    assert.equal(controller.state.ui.synthesisSidecar.traceFilter, "op-");

    controller.dispatch("synthesis-sidecar-select-trace", {
      traceId: "trace-1",
    });
    assert.equal(sentActions.length, 0, "trace selection stays local");
    assert.equal(
      controller.state.ui.synthesisSidecar.selectedTraceId,
      "trace-1",
    );

    controller.dispatch("synthesis-sidecar-set-outcome-filter", {
      outcomes: ["failed"],
    });
    assert.equal(sentActions.length, 0, "outcome filter stays local");
    assert.deepEqual(controller.state.ui.synthesisSidecar.outcomeFilter, [
      "failed",
    ]);

    controller.dispatch("synthesis-sidecar-set-operation-filter", {
      operations: ["op-trace-1"],
    });
    assert.equal(sentActions.length, 0, "operation filter stays local");
    assert.deepEqual(controller.state.ui.synthesisSidecar.operationFilter, [
      "op-trace-1",
    ]);

    controller.dispatch("synthesis-sidecar-set-show-all", {
      showAll: true,
    });
    assert.equal(sentActions.length, 0, "the show-all scope stays local");
    assert.isTrue(controller.state.ui.synthesisSidecar.showAllTraces);

    controller.dispatch("open-running-task", { taskId: "task-1" });
    assert.deepEqual(sentActions, [
      { action: "open-running-task", payload: { taskId: "task-1" } },
    ]);
  });

  it("writes back the effective selected trace without a host round-trip", function () {
    const { controller, root } = createWiredApp();
    controller.applySnapshot(
      makeSnapshot({ selectedTabKey: "synthesis-sidecar" }),
    );
    assert.equal(
      controller.state.ui.synthesisSidecar.selectedTraceId,
      "trace-1",
      "projection fallback selection syncs into UI state",
    );
    controller.dispatch("synthesis-sidecar-select-trace", { traceId: "gone" });
    assert.equal(
      controller.state.ui.synthesisSidecar.selectedTraceId,
      "trace-1",
      "unknown selection resolves back to the visible trace",
    );
    const detail = root.querySelector(
      '[data-region-mount="synthesis-sidecar"] [data-trace-id="trace-1"]',
    );
    assert.ok(detail, "detail pane renders the effective trace");
  });

  it("projects sidecar filters, result count and supervisor status", function () {
    const makeSidecarSnapshot = (
      overrides: Partial<DashboardPageSnapshot> = {},
    ) =>
      makeSnapshot({
        selectedTabKey: "synthesis-sidecar",
        synthesisSidecarView: {
          traceSnapshot: {
            eventCount: 2,
            traces: [
              {
                traceId: "trace-ok",
                active: false,
                startedAtMs: 1000,
                updatedAtMs: 2000,
                droppedCount: 0,
                events: [
                  {
                    spanId: "s-ok",
                    parentSpanId: "",
                    outcome: "succeeded",
                    identities: { operation: "op-alpha", capability: "cap" },
                  },
                ],
              },
              {
                traceId: "trace-bad",
                active: false,
                startedAtMs: 1000,
                updatedAtMs: 3000,
                droppedCount: 0,
                events: [
                  {
                    spanId: "s-bad",
                    parentSpanId: "",
                    outcome: "failed",
                    identities: { operation: "op-beta", capability: "cap" },
                  },
                ],
              },
            ],
          },
        },
        ...overrides,
      });
    const sidecarUi = (
      patch: Partial<DashboardUiState["synthesisSidecar"]>,
    ) => {
      const ui = idleUi();
      ui.selectedTabKey = "synthesis-sidecar";
      Object.assign(ui.synthesisSidecar, patch);
      return ui;
    };
    const sidecarOf = (
      snapshot: DashboardPageSnapshot,
      ui: DashboardUiState,
    ) => {
      const selection = projectDashboardPanel(snapshot, ui).views
        .synthesisSidecar;
      assert.ok(selection, "sidecar selection projects");
      return selection!;
    };

    // Default: both traces visible, all operations selected, count template
    // interpolates the no-args Fluent rendering ("{$visible}"/"{$total}").
    const base = sidecarOf(
      makeSidecarSnapshot({
        labels: {
          ...makeSnapshot().labels,
          synthesisSidecarResultCount: "Showing {$visible} of {$total}",
        },
      }),
      sidecarUi({}),
    );
    assert.equal(base.kind, "traces");
    assert.deepEqual(
      base.rows.map((row) => row.traceId),
      ["trace-bad", "trace-ok"],
      "failed ranks above succeeded",
    );
    assert.equal(base.resultCountText, "Showing 2 of 2");
    assert.deepEqual(
      base.operationOptions.map((option) => option.value),
      ["op-alpha", "op-beta"],
    );
    assert.deepEqual(base.selectedOperations, ["op-alpha", "op-beta"]);
    assert.deepEqual(base.activeOutcomes, ["started", "failed", "succeeded"]);

    // Outcome filter: only failed traces remain; ranking is untouched.
    const failedOnly = sidecarOf(
      makeSidecarSnapshot(),
      sidecarUi({ outcomeFilter: ["failed"] }),
    );
    assert.deepEqual(
      failedOnly.rows.map((row) => row.traceId),
      ["trace-bad"],
    );
    assert.equal(failedOnly.resultCountText, "Showing 1 of 2");

    // Operation filter: only the matching root operation remains.
    const alphaOnly = sidecarOf(
      makeSidecarSnapshot(),
      sidecarUi({ operationFilter: ["op-alpha"] }),
    );
    assert.deepEqual(
      alphaOnly.rows.map((row) => row.traceId),
      ["trace-ok"],
    );
    assert.deepEqual(alphaOnly.selectedOperations, ["op-alpha"]);

    // Ready supervisor: a plain status card in the summary, no banner state.
    const ready = sidecarOf(
      makeSidecarSnapshot({
        synthesisSidecarView: {
          ...makeSidecarSnapshot().synthesisSidecarView!,
          status: {
            lifecycle: "ready",
            recoveryState: "none",
            serviceVersion: "1.2.3",
          },
        } as DashboardPageSnapshot["synthesisSidecarView"],
      }),
      sidecarUi({}),
    );
    assert.equal(ready.status?.lifecycle, "ready");
    assert.equal(ready.summaryCards[0].label, "Sidecar status");
    assert.equal(ready.summaryCards[0].value, "ready · 1.2.3");

    // Non-ready supervisor: the selection carries the banner fields.
    const unavailable = sidecarOf(
      makeSidecarSnapshot({
        synthesisSidecarView: {
          ...makeSidecarSnapshot().synthesisSidecarView!,
          status: {
            lifecycle: "unavailable",
            recoveryState: "manual-recovery-required",
            reasonCode: "bundle-incompatible",
          },
        } as DashboardPageSnapshot["synthesisSidecarView"],
      }),
      sidecarUi({}),
    );
    assert.equal(unavailable.status?.lifecycle, "unavailable");
    assert.equal(unavailable.status?.recoveryState, "manual-recovery-required");
    assert.equal(unavailable.status?.reasonCode, "bundle-incompatible");
    assert.ok(unavailable.statusBadgeClass);
    assert.equal(
      unavailable.summaryCards[0].label,
      "Traces",
      "no status card while the lifecycle is not ready",
    );
  });

  it("disposes the bootstrap listener and ignores host snapshots after disposal", function () {
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);

    const dispose = bootstrapDashboardApp();
    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "dashboard:snapshot", payload: makeSnapshot() },
      }),
    );
    const homeMount = root.querySelector('[data-region-mount="home"]');
    assert.ok(homeMount?.firstChild, "bootstrap renders a host snapshot");

    dispose();
    assert.isNull(homeMount?.firstChild, "dispose clears rendered regions");

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "dashboard:snapshot", payload: makeSnapshot() },
      }),
    );
    assert.isNull(
      homeMount?.firstChild,
      "a late host snapshot does not render after disposal",
    );
    root.remove();
  });

  it("shows current runtime logs by default and keeps older correlated entries accessible", async function () {
    resetRuntimeLogHydrationForTests();
    const history = appendRuntimeLog({
      level: "error",
      scope: "system",
      requestId: "runtime-log-history-fixture",
      message: "Earlier session",
      ts: new Date(Date.now() - 86_400_000).toISOString(),
    });
    const current = appendRuntimeLog({
      level: "error",
      scope: "system",
      message: "This session",
    });
    const harness = createDashboardRuntimeHarness();
    const runtime = createTaskDashboardRuntime({
      root: harness.root,
      hostWindow: harness.hostWindow,
      initialTabKey: "runtime-logs",
    });
    const ids = () =>
      harness.frameWindow.posted
        .map(
          (message) => (message as { payload?: DashboardPageSnapshot }).payload,
        )
        .filter((snapshot) => snapshot?.runtimeLogsView)
        .at(-1)
        ?.runtimeLogsView?.logs.map((entry) => entry.id);
    try {
      await flushDashboardRuntime();
      assert.include(ids(), current?.id);
      assert.notInclude(ids(), history?.id);
      harness.dispatchAction("runtime-logs-set-filters", {
        filters: { timeRange: "history" },
      });
      await flushDashboardRuntime();
      assert.include(ids(), history?.id);
      harness.dispatchAction("runtime-logs-set-filters", {
        filters: {
          timeRange: "current",
          requestId: "runtime-log-history-fixture",
        },
      });
      await flushDashboardRuntime();
      assert.deepEqual(ids(), [history?.id]);
    } finally {
      runtime.cleanup();
      resetRuntimeLogHydrationForTests();
    }
  });

  it("opens exact initial and external migration run links without rescanning", async function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    let scanCalls = 0;
    configureLiteratureArtifactMigrationHost({
      scanLibrary: async () => {
        scanCalls += 1;
        return [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: `DEEP-LINK-${scanCalls}` },
            parentTitle: `Synthetic run ${scanCalls}`,
            references: [
              {
                title: `Synthetic run ${scanCalls}`,
                year: 2024,
                authors: ["Example"],
              },
            ],
          },
        ];
      },
      applySet: async () => ({ outcome: "applied" }),
    });
    const service = getLiteratureArtifactMigrationService();
    assert.ok(service, "migration service is configured");
    const firstRun = await service!.scan({ libraryId: 1 });
    const secondRun = await service!.scan({ libraryId: 1 });
    assert.isTrue(firstRun.ok && secondRun.ok);
    if (!firstRun.ok || !secondRun.ok) throw new Error("fixture scans failed");
    const scanCountAfterFixtures = scanCalls;
    let selectTab:
      | ((selection: { literatureMigrationRunId?: string }) => void)
      | undefined;
    const harness = createDashboardRuntimeHarness();
    const runtime = createTaskDashboardRuntime({
      root: harness.root,
      hostWindow: harness.hostWindow,
      initialLiteratureMigrationRunId: firstRun.runId,
      onSelectTabReady: (select) => {
        selectTab = select;
      },
    });
    try {
      await flushDashboardRuntime();
      const migrationViews = () =>
        harness.frameWindow.posted
          .map(
            (message) =>
              (
                message as {
                  payload?: {
                    literatureArtifactMigrationView?: {
                      activeRun?: { runId?: string } | null;
                      candidatePage?: { items?: Array<{ title: string }> };
                    };
                  };
                }
              ).payload?.literatureArtifactMigrationView,
          )
          .filter((view): view is NonNullable<typeof view> => Boolean(view));
      assert.equal(migrationViews().at(-1)?.activeRun?.runId, firstRun.runId);
      assert.equal(
        migrationViews().at(-1)?.candidatePage?.summary.unfilteredTotal,
        1,
      );

      assert.ok(
        selectTab,
        "external dashboard selection callback is registered",
      );
      selectTab!({ literatureMigrationRunId: secondRun.runId });
      await flushDashboardRuntime();
      assert.equal(migrationViews().at(-1)?.activeRun?.runId, secondRun.runId);
      assert.equal(
        migrationViews().at(-1)?.candidatePage?.summary.unfilteredTotal,
        1,
      );
      assert.equal(
        scanCalls,
        scanCountAfterFixtures,
        "deep-links observe existing runs without scanning the library",
      );
    } finally {
      runtime.cleanup();
      configureLiteratureArtifactMigrationHost(null);
      resetLiteratureArtifactMigrationRuntimeForTests();
      resetPluginStateStoreForTests();
    }
  });

  it("projects requested issue item pages and preserves identity on failures", async function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    configureLiteratureArtifactMigrationHost({
      scanLibrary: async () => [
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "DASHBOARD-ISSUE-PAGES" },
          parentTitle: "Duplicate references",
          references: Array.from({ length: 31 }, (_, index) => ({
            title: `Repeated ${index + 1}`,
            year: 2024,
            authors: [`Author ${index + 1}`],
            DOI: "10.1234/dashboard-shared",
          })),
        },
      ],
      applySet: async () => ({ outcome: "applied" }),
    });
    const service = getLiteratureArtifactMigrationService();
    assert.ok(service, "migration service is configured");
    const preview = await service!.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("fixture scan failed");
    const issue = preview.candidates[0]!.issues.find(
      (entry) => entry.reasonCode === "duplicate_reference",
    );
    assert.isOk(issue);

    const harness = createDashboardRuntimeHarness();
    const runtime = createTaskDashboardRuntime({
      root: harness.root,
      hostWindow: harness.hostWindow,
      initialLiteratureMigrationRunId: preview.runId,
    });
    const latestIssueItemsPage = () =>
      (
        harness.frameWindow.posted.at(-1) as {
          payload?: {
            literatureArtifactMigrationView?: {
              issueItemsPage?: Record<string, unknown>;
            };
          };
        }
      ).payload?.literatureArtifactMigrationView?.issueItemsPage;
    try {
      await flushDashboardRuntime();
      const query = {
        scanOperationId: preview.operationId,
        candidateId: preview.candidates[0]!.candidateId,
        issueId: issue!.issueId,
        page: 1,
      };
      harness.dispatchAction("literature-migration-list-issue-items", query);
      await flushDashboardRuntime();
      assert.deepInclude(latestIssueItemsPage(), {
        ...query,
        ok: true,
        pageSize: 25,
        pageCount: 2,
        total: 30,
      });
      assert.lengthOf((latestIssueItemsPage()?.items as unknown[]) || [], 5);
      assert.equal(
        ((latestIssueItemsPage()?.items as Array<{ label: string }>) || [])[0]
          ?.label,
        "Repeated 27",
      );

      const invalidQuery = {
        ...query,
        candidateId: "unknown-candidate",
        page: Number.POSITIVE_INFINITY,
      };
      harness.dispatchAction(
        "literature-migration-list-issue-items",
        invalidQuery,
      );
      await flushDashboardRuntime();
      assert.deepInclude(latestIssueItemsPage(), {
        ...invalidQuery,
        page: 0,
        ok: false,
        code: "unknown_candidate",
      });
      const mismatchedQuery = {
        ...query,
        scanOperationId: "other-scan",
        page: 3,
      };
      harness.dispatchAction(
        "literature-migration-list-issue-items",
        mismatchedQuery,
      );
      await flushDashboardRuntime();
      assert.deepInclude(latestIssueItemsPage(), {
        ...mismatchedQuery,
        ok: false,
        code: "fresh_scan_required",
      });
    } finally {
      runtime.cleanup();
      configureLiteratureArtifactMigrationHost(null);
      resetLiteratureArtifactMigrationRuntimeForTests();
      resetPluginStateStoreForTests();
    }
  });

  it("applies a searched batch decision to the full migration reason group", async function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    configureLiteratureArtifactMigrationHost({
      scanLibrary: async () => [
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "NEEDLE" },
          parentTitle: "Needle candidate",
          references: [
            { title: "Needle source", year: 2024, authors: ["Example"] },
          ],
          citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
        },
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "OTHER" },
          parentTitle: "Other candidate",
          references: [
            { title: "Other source", year: 2024, authors: ["Example"] },
          ],
          citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
        },
      ],
      applySet: async () => ({ outcome: "applied" }),
    });
    const service = getLiteratureArtifactMigrationService();
    assert.ok(service, "migration service is configured");
    const preview = await service!.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("fixture scan failed");

    const harness = createDashboardRuntimeHarness();
    const runtime = createTaskDashboardRuntime({
      root: harness.root,
      hostWindow: harness.hostWindow,
      initialLiteratureMigrationRunId: preview.runId,
    });
    try {
      await flushDashboardRuntime();
      harness.dispatchAction("literature-migration-set-candidate-query", {
        search: "Needle",
      });
      await flushDashboardRuntime();
      harness.dispatchAction("literature-migration-resolve-issues-bulk", {
        scanOperationId: preview.operationId,
        reasonCode: "unresolved_linkage",
        kind: "keep_unresolved",
      });
      await flushDashboardRuntime();

      const view = (
        harness.frameWindow.posted.at(-1) as {
          payload?: {
            literatureArtifactMigrationView?: {
              candidatePage?: {
                items?: unknown[];
                query?: { search?: string };
                summary?: { unfilteredTotal?: number };
              };
              decisionGroups?: Array<{
                reasonCode: string;
                totalCount: number;
                pendingCount: number;
                resolvedCount: number;
                selectedKind: string;
              }>;
            };
          };
        }
      ).payload?.literatureArtifactMigrationView;
      assert.equal(view?.candidatePage?.query?.search, "Needle");
      assert.lengthOf(
        view?.candidatePage?.items || [],
        1,
        "the view remains filtered",
      );
      assert.equal(view?.candidatePage?.summary?.unfilteredTotal, 2);
      assert.deepInclude(
        view?.decisionGroups?.find(
          (group) => group.reasonCode === "unresolved_linkage",
        ),
        {
          totalCount: 2,
          pendingCount: 0,
          resolvedCount: 2,
          selectedKind: "keep_unresolved",
        },
      );
    } finally {
      runtime.cleanup();
      configureLiteratureArtifactMigrationHost(null);
      resetLiteratureArtifactMigrationRuntimeForTests();
      resetPluginStateStoreForTests();
    }
  });

  it("asks for confirmation before applying a reviewed migration", async function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    let applyCalls = 0;
    configureLiteratureArtifactMigrationHost({
      scanLibrary: async () => [
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "CONFIRM" },
          parentTitle: "Reviewed candidate",
          references: [
            { title: "Reviewed source", year: 2024, authors: ["Example"] },
          ],
        },
      ],
      applySet: async () => {
        applyCalls += 1;
        return { outcome: "applied" };
      },
    });
    const service = getLiteratureArtifactMigrationService();
    assert.ok(service, "migration service is configured");
    const preview = await service!.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("fixture scan failed");

    const harness = createDashboardRuntimeHarness();
    const confirmations: string[] = [];
    (
      harness.hostWindow as Window & { confirm: (message: string) => boolean }
    ).confirm = (message) => {
      confirmations.push(message);
      return false;
    };
    const runtime = createTaskDashboardRuntime({
      root: harness.root,
      hostWindow: harness.hostWindow,
      initialLiteratureMigrationRunId: preview.runId,
    });
    try {
      await flushDashboardRuntime();
      harness.dispatchAction("literature-migration-apply", {
        scanOperationId: preview.operationId,
      });
      await flushDashboardRuntime();

      assert.lengthOf(confirmations, 1);
      assert.equal(
        applyCalls,
        0,
        "declining final confirmation has no write effect",
      );
    } finally {
      runtime.cleanup();
      configureLiteratureArtifactMigrationHost(null);
      resetLiteratureArtifactMigrationRuntimeForTests();
      resetPluginStateStoreForTests();
    }
  });

  it("notifies the dashboard page before removing its frame", function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const owner = createDashboardFrameOwner({
      selectedBackendId: () => "",
      selectedBackendSubview: () => "runs",
      findBackend: () => undefined,
      showRuns: () => {},
    });
    owner.mount(root, window, {
      onLoad: () => {},
      onAction: () => {},
    });
    const frame = root.querySelector(
      '[data-zs-role="task-dashboard-frame"]',
    ) as HTMLIFrameElement;
    let pageHiddenWhileConnected = false;
    frame.contentWindow?.addEventListener("pagehide", () => {
      pageHiddenWhileConnected = frame.isConnected;
    });

    owner.cleanup();

    assert.isTrue(pageHiddenWhileConnected);
    assert.isFalse(frame.isConnected);
  });
});
