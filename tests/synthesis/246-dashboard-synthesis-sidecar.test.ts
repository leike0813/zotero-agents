import { assert } from "chai";
import { h, render } from "preact";

import {
  captureRegionSubtrees,
  assertRegionSubtreesPreserved,
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
} from "../helpers/sidebarDomEnv";
import {
  filterSynthesisSidecarTracesByScope,
  filterSynthesisSidecarTraces,
  narrowSynthesisSidecarStatus,
  narrowSynthesisSidecarTraceSnapshot,
  rankSynthesisSidecarTraces,
  reconcileSynthesisSidecarTraceRows,
  resolveSynthesisSidecarVisibleTraces,
  SynthesisSidecarRegion,
  synthesisSidecarEventDepths,
  synthesisSidecarOperationOptions,
  synthesisSidecarTraceDetailSignature,
  synthesisSidecarTraceOutcome,
  synthesisSidecarTraceRootOperation,
  synthesisSidecarTraceRowSignature,
  type DashboardSynthesisSidecarSelection,
  type DashboardSynthesisSidecarTraceRow,
  type DashboardSynthesisSidecarTraceView,
  type SynthesisSidecarRegionProps,
} from "../../src/dashboard/components/SynthesisSidecarRegion";

function makeTrace(
  traceId: string,
  overrides: Partial<DashboardSynthesisSidecarTraceView> = {},
): DashboardSynthesisSidecarTraceView {
  return {
    traceId,
    active: false,
    startedAtMs: 1000,
    updatedAtMs: 2000,
    droppedCount: 0,
    events: [
      {
        spanId: `${traceId}-root`,
        parentSpanId: "",
        attempt: 0,
        phase: "run-started",
        boundary: "runtime",
        outcome: "succeeded",
        code: "",
        operation: `op-${traceId}`,
        capability: "library.search",
        factsJson: "",
      },
    ],
    ...overrides,
  };
}

function makeRow(
  traceId: string,
  overrides: Partial<DashboardSynthesisSidecarTraceRow> = {},
): DashboardSynthesisSidecarTraceRow {
  return {
    traceId,
    outcome: "succeeded",
    outcomeBadgeClass: "status succeeded is-success",
    shortTraceId: traceId.slice(0, 12),
    operation: `op-${traceId}`,
    startedText: "2026-09-04 10:00:00",
    spanCountText: "2",
    droppedText: "0",
    selected: false,
    signature: JSON.stringify({ outcome: "succeeded", traceId }),
    ...overrides,
  };
}

function makeSelection(
  overrides: Partial<DashboardSynthesisSidecarSelection> = {},
): DashboardSynthesisSidecarSelection {
  return {
    kind: "traces",
    pageTitle: "Synthesis Sidecar",
    emptyText: "No sidecar traces in this debug session.",
    summaryCards: [
      { label: "Traces", value: "2" },
      { label: "Events", value: "5" },
      { label: "Active", value: "1" },
      { label: "Dropped", value: "0" },
    ],
    filterLabel: "Trace / operation / capability",
    filterPlaceholder: "Filter traces",
    filterValue: "",
    filterOutcomeLabel: "Outcome",
    outcomeOptions: [
      { value: "started", label: "Started" },
      { value: "failed", label: "Failed" },
      { value: "succeeded", label: "Succeeded" },
    ],
    activeOutcomes: ["started", "failed", "succeeded"],
    showAllTraces: false,
    showAllLabel: "Show all",
    filterOperationLabel: "Operation",
    operationOptions: [
      {
        value: "op-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        label: "op-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
      {
        value: "op-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        label: "op-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
    ],
    selectedOperations: [
      "op-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "op-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    ],
    filterAllLabel: "All",
    resultCountText: "Showing 2 of 2",
    status: null,
    statusLabel: "Sidecar status",
    statusBadgeClass: "",
    statusRecoveryLabel: "Recovery",
    statusReasonLabel: "Reason",
    columns: ["Outcome", "Trace", "Operation", "Started", "Spans", "Dropped"],
    rows: [
      makeRow("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", {
        outcome: "started",
        outcomeBadgeClass: "status started is-accent",
        selected: true,
      }),
      makeRow("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", {
        outcome: "failed",
        outcomeBadgeClass: "status failed is-error",
      }),
    ],
    detailTitle: "Causal trace",
    detailEmptySubtitle: "No trace selected",
    copyLabel: "Copy trace",
    copiedLabel: "Copied",
    copyFailedLabel: "Copy failed",
    copyToastMessage: "Trace copied",
    detail: {
      traceId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      signature: "3000:2:0",
      subtitle: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa · 2 spans · 0 dropped",
      copyJson: '{\n  "traceId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"\n}',
      spanRows: [
        {
          spanId: "span-root",
          phasePaddingLeft: "8px",
          phase: "run-started",
          boundary: "runtime",
          attemptText: "0",
          outcome: "started",
          outcomeBadgeClass: "status started is-accent",
          code: "-",
          factsText: "-",
        },
        {
          spanId: "span-child",
          phasePaddingLeft: "22px",
          phase: "run-terminal",
          boundary: "compute",
          attemptText: "1",
          outcome: "succeeded",
          outcomeBadgeClass: "status succeeded is-success",
          code: "ok",
          factsText: '{"operation":"op-a"}',
        },
      ],
    },
    ...overrides,
  };
}

type RenderedRegion = {
  container: HTMLElement;
  actions: Array<{ action: string; payload: Record<string, unknown> }>;
  copyCalls: Array<{
    text: string;
    successToast: string;
    failureToast: string;
  }>;
  props: SynthesisSidecarRegionProps;
};

function renderRegion(
  selection: DashboardSynthesisSidecarSelection,
  options: {
    container?: HTMLElement;
    onCopyText?: SynthesisSidecarRegionProps["onCopyText"];
    rendered?: RenderedRegion;
  } = {},
): RenderedRegion {
  const container = options.container || document.createElement("div");
  if (!container.parentNode) document.body.appendChild(container);
  const rendered: RenderedRegion = options.rendered || {
    container,
    actions: [],
    copyCalls: [],
    props: undefined as unknown as SynthesisSidecarRegionProps,
  };
  const props: SynthesisSidecarRegionProps = {
    selection,
    onAction: (action, payload) => {
      rendered.actions.push({ action, payload });
    },
    onCopyText:
      options.onCopyText ||
      ((text, successToast, failureToast) => {
        rendered.copyCalls.push({ text, successToast, failureToast });
        return Promise.resolve();
      }),
  };
  rendered.props = props;
  render(h(SynthesisSidecarRegion, props), container);
  return rendered;
}

describe("dashboard synthesis sidecar region", function () {
  beforeEach(function () {
    installSidebarDomGlobals(createSidebarDomEnvironment());
  });

  afterEach(function () {
    restoreSidebarDomGlobals();
  });

  it("renders the legacy empty state when no trace snapshot is available", function () {
    const { container } = renderRegion(
      makeSelection({ kind: "empty", rows: [], detail: null }),
    );
    assert.equal(
      container.querySelector(".page-title")?.textContent,
      "Synthesis Sidecar",
    );
    assert.equal(
      container.querySelector(".empty-state")?.textContent,
      "No sidecar traces in this debug session.",
    );
    assert.isNull(container.querySelector(".synthesis-sidecar-events"));
  });

  it("renders summary cards, the filter input, trace rows and the span tree", function () {
    const { container } = renderRegion(makeSelection());

    const cards = container.querySelectorAll(
      ".synthesis-sidecar-summary .card",
    );
    assert.equal(cards.length, 4);
    assert.equal(cards[0].querySelector(".card-label")?.textContent, "Traces");
    assert.equal(cards[0].querySelector(".card-value")?.textContent, "2");

    const input = container.querySelector<HTMLInputElement>(
      '.synthesis-sidecar-toolbar input[type="search"]',
    );
    assert.ok(input);
    assert.equal(input!.placeholder, "Filter traces");
    assert.equal(input!.value, "");

    const headers = container.querySelectorAll(
      ".synthesis-sidecar-events thead th",
    );
    assert.deepEqual(
      Array.from(headers).map((th) => th.textContent),
      ["Outcome", "Trace", "Operation", "Started", "Spans", "Dropped"],
    );
    const wrap = container.querySelector(".synthesis-sidecar-events");
    assert.isNull(wrap?.getAttribute("data-dashboard-scroll-key"));

    const rows = container.querySelectorAll<HTMLTableRowElement>(
      ".synthesis-sidecar-events tbody tr",
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0].dataset.traceId, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    assert.ok(rows[0].dataset.traceSignature);
    assert.ok(rows[0].classList.contains("synthesis-trace-row"));
    assert.ok(rows[0].classList.contains("selected"));
    assert.equal(
      rows[0].querySelector("td .status")?.getAttribute("class"),
      "status started is-accent",
    );
    assert.equal(rows[0].children[1].textContent, "aaaaaaaaaaaa");

    const detail = container.querySelector<HTMLElement>(
      ".synthesis-sidecar-detail",
    );
    assert.ok(detail);
    assert.equal(detail!.dataset.traceId, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    assert.equal(detail!.dataset.traceSignature, "3000:2:0");
    assert.equal(
      detail!.querySelector(".dash-pane-head .cell-sub")?.textContent,
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa · 2 spans · 0 dropped",
    );
    const spanRows = detail!.querySelectorAll<HTMLElement>(
      ".synthesis-sidecar-span-table [data-span-id]",
    );
    assert.equal(spanRows.length, 2);
    assert.equal(spanRows[0].dataset.spanId, "span-root");
    const phaseCell =
      spanRows[1].querySelector<HTMLElement>(".span-phase-cell");
    assert.equal(phaseCell?.style.paddingLeft, "22px");
    assert.equal(
      spanRows[1].querySelector(".status")?.textContent,
      "succeeded",
    );
    assert.equal(
      spanRows[1].querySelector(".synthesis-sidecar-facts-pre")?.textContent,
      '{"operation":"op-a"}',
    );
    assert.isNull(
      spanRows[0].querySelector(".synthesis-sidecar-facts-details"),
      "spans without facts remain compact without empty disclosure blocks",
    );
  });

  it("emits the legacy UI intents through onAction", async function () {
    const { container, actions } = renderRegion(makeSelection());

    const rows = container.querySelectorAll<HTMLElement>(
      ".synthesis-sidecar-events tbody tr",
    );
    rows[1].click();
    assert.deepEqual(actions, [
      {
        action: "synthesis-sidecar-select-trace",
        payload: { traceId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
      },
    ]);

    const input = container.querySelector<HTMLInputElement>(
      '.synthesis-sidecar-toolbar input[type="search"]',
    )!;
    input.value = "op-b";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    // The filter intent is debounced; typing must not dispatch per keystroke.
    assert.equal(actions.length, 1);
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.deepEqual(actions[1], {
      action: "synthesis-sidecar-set-trace-filter",
      payload: { filter: "op-b" },
    });
  });

  it("copies the selected trace JSON and swaps the button label", async function () {
    const selection = makeSelection();
    const { container, copyCalls } = renderRegion(selection);
    const button = container.querySelector<HTMLButtonElement>(
      ".synthesis-sidecar-detail .dash-pane-head .btn",
    )!;
    assert.equal(button.textContent, "Copy trace");
    button.click();
    assert.equal(copyCalls.length, 1);
    assert.equal(copyCalls[0].text, selection.detail!.copyJson);
    assert.equal(copyCalls[0].successToast, "Trace copied");
    assert.equal(copyCalls[0].failureToast, "Copy failed");
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(button.textContent, "Copied");
  });

  it("swaps the button label to the failure text when copying fails", async function () {
    const { container } = renderRegion(makeSelection(), {
      onCopyText: () => Promise.reject(new Error("denied")),
    });
    const button = container.querySelector<HTMLButtonElement>(
      ".synthesis-sidecar-detail .dash-pane-head .btn",
    )!;
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(button.textContent, "Copy failed");
  });

  it("keeps region subtree identity when an equal selection re-renders", function () {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const rendered = renderRegion(makeSelection(), { container });
    const regions = { region: container };
    const captured = captureRegionSubtrees(regions);

    // Same visible content, fresh object graph: nothing is rebuilt.
    render(
      h(SynthesisSidecarRegion, {
        ...rendered.props,
        selection: makeSelection(),
      }),
      container,
    );
    assertRegionSubtreesPreserved(regions, captured);
  });

  it("reconciles island rows by data-trace-id without rebuilding unchanged rows", function () {
    const idA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const idB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const idC = "cccccccccccccccccccccccccccccccc";
    const idD = "dddddddddddddddddddddddddddddddd";
    const container = document.createElement("div");
    document.body.appendChild(container);
    const rendered = renderRegion(
      makeSelection({
        rows: [makeRow(idA, { selected: true }), makeRow(idB), makeRow(idC)],
      }),
      { container },
    );

    const wrap = container.querySelector<HTMLElement>(
      ".synthesis-sidecar-events",
    )!;
    wrap.scrollTop = 42;

    const rowById = () => {
      const map = new Map<string, HTMLTableRowElement>();
      container
        .querySelectorAll<HTMLTableRowElement>(
          ".synthesis-sidecar-events tbody tr[data-trace-id]",
        )
        .forEach((row) => map.set(row.dataset.traceId || "", row));
      return map;
    };
    const before = rowById();
    const beforeACells = Array.from(before.get(idA)!.children);

    const changedSignatureA = JSON.stringify({ outcome: "failed", id: idA });
    render(
      h(SynthesisSidecarRegion, {
        ...rendered.props,
        selection: makeSelection({
          rows: [
            makeRow(idB, { selected: true }),
            makeRow(idA, {
              outcome: "failed",
              outcomeBadgeClass: "status failed is-error",
              signature: changedSignatureA,
            }),
            makeRow(idD),
          ],
        }),
      }),
      container,
    );

    const after = rowById();
    assert.deepEqual(Array.from(after.keys()), [idB, idA, idD]);

    // Unchanged signature: same <tr> element and same cell children.
    assert.strictEqual(after.get(idB), before.get(idB));
    const beforeBCells = Array.from(before.get(idB)!.children);
    Array.from(after.get(idB)!.children).forEach((cell, index) => {
      assert.strictEqual(cell, beforeBCells[index]);
    });
    assert.ok(after.get(idB)!.classList.contains("selected"));

    // Changed signature: same <tr> element, cells replaced in place.
    assert.strictEqual(after.get(idA), before.get(idA));
    assert.equal(after.get(idA)!.dataset.traceSignature, changedSignatureA);
    Array.from(after.get(idA)!.children).forEach((cell, index) => {
      assert.notStrictEqual(cell, beforeACells[index]);
    });
    assert.equal(
      after.get(idA)!.querySelector(".status")?.getAttribute("class"),
      "status failed is-error",
    );
    assert.isNotOk(after.get(idA)!.classList.contains("selected"));

    // Removed and added rows.
    assert.isUndefined(after.get(idC));
    assert.ok(after.get(idD));

    // Wrap scroll position survives reconciliation.
    assert.equal(wrap.scrollTop, 42);
  });

  it("narrows the unknown wire slot defensively", function () {
    assert.isNull(narrowSynthesisSidecarTraceSnapshot(null));
    assert.isNull(narrowSynthesisSidecarTraceSnapshot({}));
    assert.isNull(narrowSynthesisSidecarTraceSnapshot({ traces: "nope" }));

    const narrowed = narrowSynthesisSidecarTraceSnapshot({
      schema: "synthesis-sidecar-trace-snapshot.v2",
      eventCount: 2,
      traces: [
        {
          traceId: "t1",
          active: true,
          startedAtMs: 10,
          updatedAtMs: 20,
          droppedCount: 1,
          events: [
            {
              spanId: "s1",
              attempt: 2,
              phase: "run-started",
              boundary: "runtime",
              outcome: "started",
              identities: { operation: "op", capability: "cap" },
              metrics: { durationMs: 5 },
              facts: { reason: "ok" },
            },
          ],
        },
        "garbage",
      ],
    });
    assert.ok(narrowed);
    assert.equal(narrowed!.eventCount, 2);
    assert.equal(narrowed!.traces.length, 1);
    const trace = narrowed!.traces[0];
    assert.equal(trace.traceId, "t1");
    assert.isTrue(trace.active);
    assert.equal(trace.events.length, 1);
    assert.equal(trace.events[0].operation, "op");
    assert.equal(trace.events[0].attempt, 2);
    assert.equal(
      trace.events[0].factsJson,
      '{"operation":"op","capability":"cap","durationMs":5,"reason":"ok"}',
    );
  });

  it("ranks traces by priority then recency and filters by search text", function () {
    const succeeded = makeTrace("t-ok", { updatedAtMs: 300 });
    const succeededOlder = makeTrace("t-ok-older", { updatedAtMs: 100 });
    const failed = makeTrace("t-bad", {
      updatedAtMs: 50,
      events: [{ ...makeTrace("t-bad").events[0], outcome: "failed" }],
    });
    const active = makeTrace("t-live", { active: true, updatedAtMs: 10 });
    const ranked = rankSynthesisSidecarTraces(
      [succeededOlder, failed, succeeded, active],
      "",
    );
    assert.deepEqual(
      ranked.map((trace) => trace.traceId),
      ["t-live", "t-bad", "t-ok", "t-ok-older"],
    );

    const filtered = rankSynthesisSidecarTraces(
      [succeeded, failed],
      "op-t-bad",
    );
    assert.deepEqual(
      filtered.map((trace) => trace.traceId),
      ["t-bad"],
    );
  });

  it("resolves the effective selection with the legacy fallback order", function () {
    const traces = [
      makeTrace("t1", { updatedAtMs: 100 }),
      makeTrace("t2", { updatedAtMs: 200 }),
    ];
    const ranked = rankSynthesisSidecarTraces(traces, "");

    const pinned = resolveSynthesisSidecarVisibleTraces({
      traces,
      ranked,
      selectedTraceId: "t1",
    });
    assert.equal(pinned.selected?.traceId, "t1");

    const fallback = resolveSynthesisSidecarVisibleTraces({
      traces,
      ranked,
      selectedTraceId: "",
    });
    assert.equal(fallback.selected?.traceId, "t2");

    // A pinned trace filtered out of the ranking is appended to the window.
    const filteredOut = resolveSynthesisSidecarVisibleTraces({
      traces,
      ranked: rankSynthesisSidecarTraces(traces, "op-t2"),
      selectedTraceId: "t1",
    });
    assert.equal(filteredOut.selected?.traceId, "t1");
    assert.deepEqual(
      filteredOut.visible.map((trace) => trace.traceId),
      ["t2", "t1"],
    );

    // With no pinned id and an empty ranking, the most recent trace wins.
    const noMatch = resolveSynthesisSidecarVisibleTraces({
      traces,
      ranked: rankSynthesisSidecarTraces(traces, "no-such-needle"),
      selectedTraceId: "",
    });
    assert.equal(noMatch.selected?.traceId, "t2");
    assert.deepEqual(
      noMatch.visible.map((trace) => trace.traceId),
      ["t2"],
    );
  });

  it("computes outcome, operation, signatures and span depth from the outer terminal", function () {
    const trace = makeTrace("t1", {
      updatedAtMs: 42,
      droppedCount: 3,
      events: [
        {
          spanId: "root",
          parentSpanId: "",
          attempt: 0,
          phase: "run-started",
          boundary: "runtime",
          outcome: "succeeded",
          code: "",
          operation: "",
          capability: "cap-root",
          factsJson: "",
        },
        {
          spanId: "child",
          parentSpanId: "root",
          attempt: 1,
          phase: "run-terminal",
          boundary: "compute",
          outcome: "failed",
          code: "boom",
          operation: "op-child",
          capability: "",
          factsJson: "",
        },
        {
          spanId: "cycle-a",
          parentSpanId: "cycle-b",
          attempt: 0,
          phase: "x",
          boundary: "y",
          outcome: "succeeded",
          code: "",
          operation: "",
          capability: "",
          factsJson: "",
        },
        {
          spanId: "cycle-b",
          parentSpanId: "cycle-a",
          attempt: 0,
          phase: "x",
          boundary: "y",
          outcome: "succeeded",
          code: "",
          operation: "",
          capability: "",
          factsJson: "",
        },
      ],
    });
    assert.equal(
      synthesisSidecarTraceOutcome(trace),
      "succeeded",
      "the outer terminal decides the outcome, not a child failure",
    );
    assert.equal(synthesisSidecarTraceRootOperation(trace), "cap-root");
    assert.equal(
      synthesisSidecarTraceRowSignature(trace, "succeeded", "cap-root"),
      JSON.stringify({
        outcome: "succeeded",
        operation: "cap-root",
        updatedAtMs: 42,
        count: 4,
        dropped: 3,
      }),
    );
    assert.equal(synthesisSidecarTraceDetailSignature(trace), "42:4:3");
    assert.deepEqual(synthesisSidecarEventDepths(trace.events), [0, 1, 2, 2]);
  });

  it("counts timeouts as failures and keeps recovered child events", function () {
    const base = makeTrace("t1").events[0];
    const timedOut = makeTrace("t-timeout", {
      events: [{ ...base, outcome: "timed-out", code: "worker_timeout" }],
    });
    assert.equal(synthesisSidecarTraceOutcome(timedOut), "failed");

    const recovered = makeTrace("t-recovered", {
      events: [
        { ...base, spanId: "root", outcome: "succeeded" },
        {
          ...base,
          spanId: "child-failed",
          parentSpanId: "root",
          outcome: "failed",
          code: "worker_failed",
        },
        {
          ...base,
          spanId: "child-retried",
          parentSpanId: "root",
          outcome: "succeeded",
        },
      ],
    });
    assert.equal(
      synthesisSidecarTraceOutcome(recovered),
      "succeeded",
      "a recovered child failure does not fail the trace",
    );
    assert.equal(
      recovered.events.length,
      3,
      "the recovered child events stay in the trace",
    );
  });

  it("hides routine successes from the simplified view until show-all is on", function () {
    const root = (traceId: string) => makeTrace(traceId).events[0];
    const poll = makeTrace("t-poll", {
      events: [
        {
          ...root("t-poll"),
          boundary: "operation",
          phase: "terminal",
          operation: "client.getPublicMaintenanceOperation",
          capability: "client.getPublicMaintenanceOperation",
        },
      ],
    });
    const orphanRead = makeTrace("t-orphan", {
      events: [
        {
          ...root("t-orphan"),
          boundary: "reverse-host",
          phase: "call-completed",
          operation: "native:library.items.list_page:1:1",
          capability: "library.items.list_page",
        },
      ],
    });
    const inFlightPoll = makeTrace("t-poll-live", {
      active: true,
      updatedAtMs: 10,
      events: [
        {
          ...root("t-poll-live"),
          boundary: "operation",
          phase: "start",
          outcome: "started",
          operation: "client.getRetrievalState",
          capability: "client.getRetrievalState",
        },
      ],
    });
    const foregroundSearch = makeTrace("t-search", {
      updatedAtMs: 20,
      events: [
        {
          ...root("t-search"),
          boundary: "operation",
          phase: "terminal",
          operation: "client.searchTopics",
          capability: "client.searchTopics",
        },
      ],
    });
    const failure = makeTrace("t-bad", {
      events: [{ ...root("t-bad"), outcome: "failed" }],
    });
    const traces = [poll, orphanRead, inFlightPoll, foregroundSearch, failure];

    assert.deepEqual(
      filterSynthesisSidecarTracesByScope(traces, { showAll: false }).map(
        (trace) => trace.traceId,
      ),
      ["t-search", "t-bad"],
      "foreground search and failures stay; polls and internal reads are routine",
    );
    assert.deepEqual(
      filterSynthesisSidecarTracesByScope(traces, { showAll: true }).map(
        (trace) => trace.traceId,
      ),
      ["t-poll", "t-orphan", "t-poll-live", "t-search", "t-bad"],
      "show-all reveals the routine successes and the in-flight poll",
    );
  });

  it("lets a durable maintenance failure override an accepted successful root", function () {
    const root = makeTrace("t-maintenance").events[0];
    const trace = makeTrace("t-maintenance", {
      events: [
        {
          ...root,
          boundary: "operation",
          phase: "terminal",
          outcome: "succeeded",
          operation: "client.getPublicMaintenanceOperation",
          capability: "client.getPublicMaintenanceOperation",
        },
        {
          ...root,
          spanId: "maintenance-child",
          parentSpanId: root.spanId,
          boundary: "operation",
          phase: "maintenance-terminal",
          outcome: "timed-out",
          operation: "maintenance:layout:1",
          capability: "client.recomputeCitationGraphLayout",
        },
      ],
    });

    assert.equal(
      synthesisSidecarTraceOutcome(trace),
      "failed",
      "the durable maintenance terminal decides the failure",
    );
    assert.deepEqual(
      filterSynthesisSidecarTracesByScope([trace], { showAll: false }).map(
        (item) => item.traceId,
      ),
      ["t-maintenance"],
      "a durable maintenance failure stays visible under a routine root",
    );
  });

  it("keeps the pinned routine trace visible in the simplified view", function () {
    const root = (traceId: string) => makeTrace(traceId).events[0];
    const routine = makeTrace("t-routine", {
      events: [
        {
          ...root("t-routine"),
          boundary: "operation",
          phase: "terminal",
          operation: "client.getPublicMaintenanceOperation",
          capability: "client.getPublicMaintenanceOperation",
        },
      ],
    });
    const failure = makeTrace("t-bad", {
      events: [{ ...root("t-bad"), outcome: "failed" }],
    });
    const traces = [routine, failure];
    const scoped = filterSynthesisSidecarTracesByScope(
      rankSynthesisSidecarTraces(traces, ""),
      { showAll: false },
    );
    const resolved = resolveSynthesisSidecarVisibleTraces({
      traces,
      ranked: scoped,
      selectedTraceId: routine.traceId,
    });
    assert.equal(resolved.selected?.traceId, routine.traceId);
    assert.deepEqual(
      resolved.visible.map((trace) => trace.traceId),
      ["t-bad", "t-routine"],
      "the pinned routine trace stays in the visible window",
    );
  });

  it("keeps chrome polls and notifier bookkeeping routine", function () {
    const routineNames = [
      "client.getSynthesisWorkbenchChromeInput",
      "client.consumeRelatedItemsSyncEcho",
      "client.invalidateRetrievalSources",
    ];
    const traces = routineNames.map((name, index) => {
      const traceId = `t-${index}`;
      return makeTrace(traceId, {
        events: [
          {
            ...makeTrace(traceId).events[0],
            boundary: "operation",
            phase: "terminal",
            operation: name,
            capability: name,
          },
        ],
      });
    });
    assert.deepEqual(
      filterSynthesisSidecarTracesByScope(traces, { showAll: false }),
      [],
      "chrome polls and notifier bookkeeping stay behind show-all",
    );
  });

  it("reconcileSynthesisSidecarTraceRows removes rows missing from the next render", function () {
    const tbody = document.createElement("tbody");
    const selected: string[] = [];
    reconcileSynthesisSidecarTraceRows(
      tbody,
      [makeRow("t1"), makeRow("t2")],
      (traceId) => selected.push(traceId),
    );
    assert.equal(tbody.querySelectorAll("tr").length, 2);
    const rowT1 = tbody.querySelector<HTMLTableRowElement>(
      'tr[data-trace-id="t1"]',
    )!;
    rowT1.click();
    assert.deepEqual(selected, ["t1"]);

    reconcileSynthesisSidecarTraceRows(tbody, [makeRow("t2")], (traceId) =>
      selected.push(traceId),
    );
    assert.equal(tbody.querySelectorAll("tr").length, 1);
    assert.isNull(tbody.querySelector('tr[data-trace-id="t1"]'));
    // The retained row keeps its original click listener.
    const rowT2 = tbody.querySelector<HTMLTableRowElement>(
      'tr[data-trace-id="t2"]',
    )!;
    rowT2.click();
    assert.deepEqual(selected, ["t1", "t2"]);
  });

  it("renders the toolbar with outcome pills, the operation multi-select and the result count", function () {
    const { container } = renderRegion(makeSelection());
    const toolbar = container.querySelector(
      ".logs-toolbar.synthesis-sidecar-toolbar",
    );
    assert.ok(toolbar, "the filter input lives in a fixed toolbar strip");
    assert.ok(toolbar!.querySelector('input[type="search"]'));

    const outcomePills = toolbar!.querySelectorAll<HTMLButtonElement>(
      ".synthesis-sidecar-outcome-filter .dash-filter-pill",
    );
    assert.equal(outcomePills.length, 3);
    outcomePills.forEach((pill) =>
      assert.equal(pill.getAttribute("aria-pressed"), "true"),
    );

    const multiSelect = toolbar!.querySelector(".custom-multi-select");
    assert.ok(multiSelect, "operation multi-select renders");
    assert.equal(
      multiSelect!.querySelector(".custom-select-trigger")?.textContent,
      "All",
      "every option selected renders the all placeholder",
    );

    assert.equal(
      toolbar!.querySelector(".synthesis-sidecar-result-count")?.textContent,
      "Showing 2 of 2",
    );
  });

  it("emits outcome and operation filter intents through onAction", async function () {
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const setChecked = (element: Element, checked: boolean) => {
      (element as HTMLInputElement).checked = checked;
      element.dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const { container, actions } = renderRegion(makeSelection());

    const outcomePills = container.querySelectorAll<HTMLButtonElement>(
      ".synthesis-sidecar-outcome-filter .dash-filter-pill",
    );
    outcomePills[2].click(); // toggle Succeeded off
    assert.deepEqual(actions, [
      {
        action: "synthesis-sidecar-set-outcome-filter",
        payload: { outcomes: ["started", "failed"] },
      },
    ]);

    // Multi-select apply-on-close: edits while open stay local; closing
    // applies the draft. A full selection collapses to the empty set (all).
    const multiSelect = container.querySelector(".custom-multi-select")!;
    const trigger = multiSelect.querySelector(
      ".custom-select-trigger",
    ) as HTMLElement;
    trigger.click();
    await flush();
    const optionBoxes = multiSelect.querySelectorAll(
      ".custom-multi-select-option input[type='checkbox']",
    );
    setChecked(optionBoxes[1], false);
    await flush();
    assert.equal(actions.length, 1, "no patch while the menu is open");
    trigger.click();
    await flush();
    assert.deepEqual(actions[1], {
      action: "synthesis-sidecar-set-operation-filter",
      payload: { operations: ["op-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"] },
    });
  });

  it("renders the show-all toggle and emits the scope intent", function () {
    const setChecked = (element: Element, checked: boolean) => {
      (element as HTMLInputElement).checked = checked;
      element.dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    const { container, actions } = renderRegion(makeSelection());
    const toggle = container.querySelector<HTMLInputElement>(
      ".synthesis-sidecar-view-filter input[type='checkbox']",
    );
    assert.ok(toggle, "the show-all toggle renders in the toolbar");
    assert.isFalse(toggle!.checked, "the simplified view is the default");
    setChecked(toggle!, true);
    assert.deepEqual(actions, [
      {
        action: "synthesis-sidecar-set-show-all",
        payload: { showAll: true },
      },
    ]);
  });

  it("reverts the copy button label after the feedback window", async function () {
    const { container } = renderRegion(makeSelection());
    const button = container.querySelector<HTMLButtonElement>(
      ".synthesis-sidecar-detail .dash-pane-head .btn",
    )!;
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(button.textContent, "Copied");
    await new Promise((resolve) => setTimeout(resolve, 980));
    assert.equal(button.textContent, "Copy trace");
  });

  it("reverts the copy failure label after the feedback window", async function () {
    const { container } = renderRegion(makeSelection(), {
      onCopyText: () => Promise.reject(new Error("denied")),
    });
    const button = container.querySelector<HTMLButtonElement>(
      ".synthesis-sidecar-detail .dash-pane-head .btn",
    )!;
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(button.textContent, "Copy failed");
    await new Promise((resolve) => setTimeout(resolve, 980));
    assert.equal(button.textContent, "Copy trace");
  });

  it("renders a prominent status banner while the lifecycle is not ready", function () {
    const { container } = renderRegion(
      makeSelection({
        status: {
          lifecycle: "unavailable",
          recoveryState: "manual-recovery-required",
          reasonCode: "bundle-incompatible",
          serviceVersion: "1.2.3",
          bundleId: "bundle-9",
          healthObservedAt: "2026-09-05T00:00:00.000Z",
        },
        statusBadgeClass: "status unavailable is-error",
      }),
    );
    const banner = container.querySelector(".synthesis-sidecar-status-banner");
    assert.ok(banner, "banner renders");
    assert.equal(
      banner!.querySelector(".synthesis-sidecar-status-banner-label")
        ?.textContent,
      "Sidecar status",
    );
    assert.equal(banner!.querySelector(".status")?.textContent, "unavailable");
    const items = Array.from(
      banner!.querySelectorAll(".synthesis-sidecar-status-banner-item"),
      (item) => item.textContent,
    );
    assert.deepEqual(items, [
      "Recovery: manual-recovery-required",
      "Reason: bundle-incompatible",
    ]);
  });

  it("renders no status banner when the supervisor is ready or status is absent", function () {
    const ready = renderRegion(
      makeSelection({
        status: {
          lifecycle: "ready",
          recoveryState: "none",
          reasonCode: "",
          serviceVersion: "1.2.3",
          bundleId: "bundle-9",
          healthObservedAt: "2026-09-05T00:00:00.000Z",
        },
      }),
    );
    assert.isNull(
      ready.container.querySelector(".synthesis-sidecar-status-banner"),
    );

    const absent = renderRegion(makeSelection({ status: null }));
    assert.isNull(
      absent.container.querySelector(".synthesis-sidecar-status-banner"),
    );
  });

  it("renders the status banner above the empty state when no traces are available", function () {
    const { container } = renderRegion(
      makeSelection({
        kind: "empty",
        rows: [],
        detail: null,
        status: {
          lifecycle: "starting",
          recoveryState: "scheduled",
          reasonCode: "",
          serviceVersion: "",
          bundleId: "",
          healthObservedAt: "",
        },
        statusBadgeClass: "status starting is-accent",
      }),
    );
    const banner = container.querySelector(".synthesis-sidecar-status-banner");
    assert.ok(banner, "banner renders in the empty state");
    assert.equal(banner!.querySelector(".status")?.textContent, "starting");
    const items = banner!.querySelectorAll(
      ".synthesis-sidecar-status-banner-item",
    );
    assert.equal(items.length, 1, "reason is omitted when absent");
    assert.equal(items[0].textContent, "Recovery: scheduled");
  });

  it("filters ranked traces by outcome set and operation set", function () {
    const active = makeTrace("t-live", { active: true, updatedAtMs: 10 });
    const failed = makeTrace("t-bad", {
      updatedAtMs: 50,
      events: [{ ...makeTrace("t-bad").events[0], outcome: "failed" }],
    });
    const succeeded = makeTrace("t-ok", { updatedAtMs: 300 });
    const traces = [active, failed, succeeded];

    assert.deepEqual(
      filterSynthesisSidecarTraces(traces, {
        outcomes: ["failed", "succeeded"],
        operations: [],
      }).map((trace) => trace.traceId),
      ["t-bad", "t-ok"],
      "the outcome set excludes unchecked outcomes",
    );
    assert.deepEqual(
      filterSynthesisSidecarTraces(traces, {
        outcomes: ["started", "failed", "succeeded"],
        operations: ["op-t-ok"],
      }).map((trace) => trace.traceId),
      ["t-ok"],
      "the operation set keeps only matching root operations",
    );
    assert.deepEqual(
      filterSynthesisSidecarTraces(traces, {
        outcomes: [],
        operations: [],
      }),
      [],
      "an empty outcome set hides every trace",
    );
    assert.deepEqual(
      filterSynthesisSidecarTraces(traces, {
        outcomes: ["started", "failed", "succeeded"],
        operations: [],
      }).map((trace) => trace.traceId),
      ["t-live", "t-bad", "t-ok"],
      "an empty operation set keeps all operations",
    );
  });

  it("derives operation options from the root operations in first-seen order", function () {
    const options = synthesisSidecarOperationOptions([
      makeTrace("t1"),
      makeTrace("t2"),
      makeTrace("t1-copy", {
        events: [
          {
            ...makeTrace("t1-copy").events[0],
            operation: "op-t1",
          },
        ],
      }),
    ]);
    assert.deepEqual(options, ["op-t1", "op-t2"]);
  });

  it("narrows the optional supervisor status defensively", function () {
    assert.isNull(narrowSynthesisSidecarStatus(null));
    assert.isNull(narrowSynthesisSidecarStatus({}));
    assert.isNull(narrowSynthesisSidecarStatus({ status: "ready" }));

    const narrowed = narrowSynthesisSidecarStatus({
      status: {
        lifecycle: "incompatible",
        recoveryState: "manual-recovery-required",
        reasonCode: "schema-mismatch",
        serviceVersion: "2.0.0",
        bundleId: "bundle-3",
        healthObservedAt: "2026-09-05T00:00:00.000Z",
      },
    });
    assert.deepEqual(narrowed, {
      lifecycle: "incompatible",
      recoveryState: "manual-recovery-required",
      reasonCode: "schema-mismatch",
      serviceVersion: "2.0.0",
      bundleId: "bundle-3",
      healthObservedAt: "2026-09-05T00:00:00.000Z",
    });

    const partial = narrowSynthesisSidecarStatus({ status: {} });
    assert.equal(partial!.lifecycle, "unknown");
    assert.equal(partial!.recoveryState, "none");
    assert.equal(partial!.reasonCode, "");
  });

  it("toggles per-span facts locally without rebuilding unchanged trace rows", function () {
    const rendered = renderRegion(makeSelection());
    const initialRow = rendered.container.querySelector(
      'tr[data-trace-id="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]',
    );
    const details = rendered.container.querySelector<HTMLDetailsElement>(
      '[data-span-id="span-child"] .synthesis-sidecar-facts-details',
    );
    assert.ok(details, "span with facts renders disclosure");
    assert.isFalse(details!.open);
    details!.open = true;
    assert.isTrue(details!.open);
    assert.equal(
      details!.querySelector(".synthesis-sidecar-facts-pre")?.textContent,
      '{"operation":"op-a"}',
    );
    assert.equal(rendered.actions.length, 0);
    assert.strictEqual(
      rendered.container.querySelector(
        'tr[data-trace-id="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]',
      ),
      initialRow,
      "unchanged trace row DOM identity is preserved",
    );
  });
});
