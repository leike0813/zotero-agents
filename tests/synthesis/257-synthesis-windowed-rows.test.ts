import { assert } from "chai";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import {
  SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES,
  formatSynthesisWorkbenchMessage,
} from "../../src/shared/synthesisWorkbenchI18nContract";
import type {
  SynthesisWorkbenchRegistryReferenceRow,
  SynthesisWorkbenchRegistryRow,
  SynthesisWorkbenchSnapshot,
} from "../../src/shared/synthesisWorkbenchWireContract";
import {
  useWindowedRows,
  WindowedGridSpacer,
} from "../../src/synthesis/components/windowedRows";
import {
  TopicsRegion,
  type SynthesisWorkbenchTopicsSelection,
} from "../../src/synthesis/components/TopicsRegion";
import type {
  SynthesisWorkbenchTopicsText,
  TopicArtifactRowView,
} from "../../src/synthesis/components/topicsRegionData";
import { projectRegistrySelection } from "../../src/synthesis/registryProjection";
import {
  RegistryIndexTable,
  RegistryReferencedOnlyTable,
} from "../../src/synthesis/components/registry/RegistryTables";
import { RegistryRegion } from "../../src/synthesis/components/registry/RegistryRegion";
import type { SynthesisRegistryText } from "../../src/synthesis/components/registry/registryTypes";
import {
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
} from "../helpers/sidebarDomEnv";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

type ProbeRow = { id: string };

function WindowProbe(props: { rows: ProbeRow[]; active?: boolean }) {
  const windowed = useWindowedRows(props.rows, {
    getKey: (row) => row.id,
    resetKey: props.rows.map((row) => row.id).join("|"),
    estimatedRowHeight: 40,
    overscanPx: 80,
    active: props.active,
  });
  const children = [
    h(WindowedGridSpacer, { height: windowed.topSpacerHeight }),
    ...windowed.visibleRows.flatMap(({ item, key }, index) => [
      h(
        "div",
        {
          key,
          "data-windowed-row-key": key,
          ref: (node: HTMLElement | null) => windowed.measureRow(key, node),
        },
        h("button", { type: "button" }, item.id),
      ),
      windowed.middleSpacerAfter === index
        ? h(WindowedGridSpacer, {
            key: `${key}-middle`,
            height: windowed.middleSpacerHeight,
          })
        : null,
    ]),
    h(WindowedGridSpacer, { height: windowed.bottomSpacerHeight }),
  ];
  return h(
    "div",
    {
      class: "window-probe",
      ref: windowed.scrollRef,
      onScroll: windowed.onScroll,
      onFocusIn: windowed.onFocusIn,
    },
    children,
  );
}

function makeTopicRow(index: number): TopicArtifactRowView {
  return {
    id: `topic-${index}`,
    title: `Topic ${index}`,
    definition: `Definition ${index}`,
    summary: "",
    markdownPreview: "",
    paperCount: index,
    sourceMaterialsStatus: "complete",
    sourceMaterialsPercent: 100,
    freshness: "fresh",
    updatedAt: "2026-09-01",
    candidateCount: 0,
    updateAvailable: true,
  };
}

function makeTopicsSelection(
  rows: TopicArtifactRowView[],
): SynthesisWorkbenchTopicsSelection {
  return {
    search: "",
    sort: "title",
    viewMode: "list",
    hasAnyTopics: rows.length > 0,
    rows,
    deletedCount: 0,
    pendingOperationKeys: [],
    graph: null,
  };
}

const registryText: SynthesisRegistryText = (key, args = {}) =>
  formatSynthesisWorkbenchMessage(
    SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES[key],
    args,
  );

function makeRegistryRow(index: number): SynthesisWorkbenchRegistryRow {
  return {
    libraryId: 1,
    itemKey: `ITEM${index}`,
    paper_ref: `1:REG${index}`,
    title: `Registry ${index}`,
    year: "2026",
    artifactCoverage: "partial",
    missing_artifacts: [],
    index_scope: "library",
    reference_count: 0,
    unbound_reference_count: 0,
    references: [],
  };
}

function makeRegistryReference(
  index: number,
): SynthesisWorkbenchRegistryReferenceRow {
  return {
    reference_instance_id: `REF${index}`,
    title: `Reference ${index}`,
    year: "2026",
    binding_status: "unbound",
  } as SynthesisWorkbenchRegistryReferenceRow;
}

function makeRegistryRowWithReferences(
  index: number,
  count: number,
): SynthesisWorkbenchRegistryRow {
  return {
    ...makeRegistryRow(index),
    reference_count: count,
    references: Array.from({ length: count }, (_, offset) =>
      makeRegistryReference(offset),
    ),
  };
}

function registryIndexVNode(
  rows: SynthesisWorkbenchRegistryRow[],
  expandedRowKeys: ReadonlySet<string>,
) {
  return h(RegistryIndexTable, {
    selection: makeRegistrySelection(rows),
    t: registryText,
    expandedRowKeys,
    onToggleRow: () => undefined,
    onAction: () => undefined,
  });
}

function mountRegistryIndex(
  rows: SynthesisWorkbenchRegistryRow[],
  expandedRowKeys: ReadonlySet<string>,
) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  render(registryIndexVNode(rows, expandedRowKeys), root);
  const viewport = root.querySelector<HTMLElement>(".registry-table-wrap")!;
  Object.defineProperty(viewport, "clientHeight", {
    configurable: true,
    value: 240,
  });
  return { root, viewport };
}

function renderedRegistryKeys(viewport: HTMLElement): string[] {
  return Array.from(
    viewport.querySelectorAll<HTMLElement>("tbody tr[data-windowed-row-key]"),
  ).map((node) => node.dataset.windowedRowKey || "");
}

async function scrollRegistry(viewport: HTMLElement, top: number) {
  viewport.scrollTop = top;
  viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
  await flush();
}

function makeRegistrySelection(rows: SynthesisWorkbenchRegistryRow[]) {
  // The projection only reads actions and registry from the wire snapshot;
  // keeping this fixture to that slice avoids duplicating unrelated snapshot
  // sections while still exercising the production projection and narrowing.
  const snapshot = {
    actions: { inFlight: [], warnings: [] },
    registry: {
      filters: {
        activeIndexTool: "none" as const,
        search: "",
        scope: "library" as const,
        artifactCoverage: "all" as const,
        bindingStatus: "all" as const,
        canonicalSearch: "",
        canonicalBinding: "all" as const,
        canonicalGraph: "all" as const,
        canonicalRedirects: "all" as const,
        canonicalProposals: "all" as const,
        canonicalDuplicates: "all" as const,
        reviewDrawerOpen: false,
        reviewDrawerIndex: 0,
        expandedSourceRefs: [],
      },
      rows,
      visibleRows: rows,
      cleanupProposals: [],
      matchProposals: [],
      matchTargetCandidates: [],
      canonicalRows: [],
      visibleCanonicalRows: [],
      canonicalDiagnostics: [],
      cacheStatus: {
        cache_key: "reference-sidecar:library",
        status: "ready" as const,
        diagnostics: [],
        allowedActions: [],
      },
    },
  } as unknown as SynthesisWorkbenchSnapshot;
  return projectRegistrySelection(snapshot, [], registryText);
}

const MAX_WINDOWED_ROWS = 32;

describe("synthesis measured row window", function () {
  it("cancels queued frame work while hidden and restores the same scroll viewport", async function () {
    const runtime = globalThis as any;
    const previousRequest = runtime.requestAnimationFrame;
    const previousCancel = runtime.cancelAnimationFrame;
    let queued: (() => void) | undefined;
    const canceled: number[] = [];
    runtime.requestAnimationFrame = (callback: () => void) => {
      queued = callback;
      return 123;
    };
    runtime.cancelAnimationFrame = (id: number) => canceled.push(id);
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = Array.from({ length: 300 }, (_, index) => ({
      id: `row-${index}`,
    }));
    try {
      render(h(WindowProbe, { rows, active: true }), root);
      const viewport = root.querySelector<HTMLElement>(".window-probe")!;
      viewport.scrollTop = 5000;
      viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
      render(h(WindowProbe, { rows, active: false }), root);
      assert.deepEqual(canceled, [123]);
      queued?.();
      await flush();
      render(h(WindowProbe, { rows, active: true }), root);
      await flush();
      assert.isTrue(root.querySelector(".window-probe") === viewport);
      assert.equal(viewport.scrollTop, 5000);
      assert.ok(viewport.querySelector('[data-windowed-row-key="row-125"]'));
    } finally {
      render(null, root);
      runtime.requestAnimationFrame = previousRequest;
      runtime.cancelAnimationFrame = previousCancel;
    }
  });

  beforeEach(function () {
    installSidebarDomGlobals(createSidebarDomEnvironment());
  });

  afterEach(function () {
    document.body.innerHTML = "";
    restoreSidebarDomGlobals();
  });

  it("keeps distant scroll bounded while retaining a focused row", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = Array.from({ length: 240 }, (_, index) => ({
      id: `row-${index}`,
    }));
    render(h(WindowProbe, { rows }), root);
    const viewport = root.querySelector<HTMLElement>(".window-probe")!;
    Object.defineProperty(viewport, "clientHeight", {
      configurable: true,
      value: 240,
    });
    const initialCount = viewport.querySelectorAll(
      "[data-windowed-row-key]",
    ).length;
    assert.isAtMost(initialCount, MAX_WINDOWED_ROWS);
    const firstRow = viewport.querySelector<HTMLElement>(
      '[data-windowed-row-key="row-0"] button',
    )!;
    firstRow.focus();
    firstRow.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
    viewport.scrollTop = 9000;
    viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
    await flush();
    const renderedRows = viewport.querySelectorAll("[data-windowed-row-key]");
    assert.isAtMost(renderedRows.length, MAX_WINDOWED_ROWS);
    assert.ok(
      viewport.querySelector('[data-windowed-row-key="row-0"]'),
      "focused row is retained",
    );
    assert.ok(
      viewport.querySelector(".synthesis-window-spacer"),
      "a spacer preserves the remote range",
    );
  });

  it("offers Index workflows only for eligible library items", function () {
    const root = document.createElement("div");
    const rows = [
      makeRegistryRow(0),
      {
        ...makeRegistryRowWithReferences(1, 1),
        artifactCoverage: "complete" as const,
        needsTagRegulation: true,
      },
    ];
    const actions: unknown[] = [];
    render(
      h(RegistryIndexTable, {
        selection: makeRegistrySelection(rows),
        t: registryText,
        expandedRowKeys: new Set([rows[1].paper_ref]),
        onToggleRow: () => undefined,
        onAction: (action, payload) => actions.push({ action, payload }),
      }),
      root,
    );
    const workflows = ["literature-analysis", "tag-regulator"];
    for (const [index, workflowId] of workflows.entries()) {
      const row = rows[index];
      const parent = root.querySelector(
        `[data-windowed-row-key="${row.paper_ref}"]`,
      )!;
      const cell = parent.querySelector(".registry-actions-cell")!;
      assert.lengthOf(cell.querySelectorAll("button"), 2);
      assert.lengthOf(cell.querySelectorAll("button:disabled"), 1);
      cell.querySelector<HTMLButtonElement>("button:enabled")!.click();
      assert.deepEqual(actions[index], {
        action: "hostCommand",
        payload: {
          command: "runRegistryItemWorkflow",
          args: { libraryId: 1, itemKey: row.itemKey, workflowId },
        },
      });
      assert.ok(parent.querySelector(`[title="${row.title}"]`));
    }
    assert.isNull(root.querySelector(".registry-reference-row button"));
    render(null, root);
  });

  it("keeps whole half empty and missing ratings accessible in the Index", function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = [80, 65, 0, undefined].map((ratingScore, index) => ({
      ...makeRegistryRow(index),
      ratingScore,
    }));
    render(registryIndexVNode(rows, new Set()), root);
    const ratings = Array.from(
      root.querySelectorAll<HTMLElement>(".registry-rating"),
    );
    assert.equal(ratings.length, 4);
    assert.match(ratings[1].getAttribute("aria-label") || "", /65/);
    assert.isTrue(ratings[3].classList.contains("is-missing"));
    render(null, root);
  });

  it("windows the Topics list and emits an upper spacer after scrolling", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = Array.from({ length: 220 }, (_, index) => makeTopicRow(index));
    const t: SynthesisWorkbenchTopicsText = (key) => String(key);
    render(
      h(TopicsRegion, {
        selection: makeTopicsSelection(rows),
        t,
        onAction: () => undefined,
      }),
      root,
    );
    const viewport = root.querySelector<HTMLElement>(".table-wrap")!;
    Object.defineProperty(viewport, "clientHeight", {
      configurable: true,
      value: 240,
    });
    viewport.scrollTop = 9000;
    viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
    await flush();
    const renderedRows = viewport.querySelectorAll(
      "tbody tr:not(.synthesis-window-spacer)",
    );
    assert.isAtMost(renderedRows.length, MAX_WINDOWED_ROWS);
    assert.ok(viewport.querySelector("tbody tr.synthesis-window-spacer"));
  });

  it("windows a real Registry table and retains the focused row after remote scroll", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = Array.from({ length: 800 }, (_, index) =>
      makeRegistryRow(index),
    );
    render(
      h(RegistryIndexTable, {
        selection: makeRegistrySelection(rows),
        t: registryText,
        expandedRowKeys: new Set(),
        onToggleRow: () => undefined,
        onAction: () => undefined,
      }),
      root,
    );
    const viewport = root.querySelector<HTMLElement>(".registry-table-wrap")!;
    Object.defineProperty(viewport, "clientHeight", {
      configurable: true,
      value: 240,
    });
    const initialRows = viewport.querySelectorAll(
      "tbody tr[data-windowed-row-key]",
    );
    assert.isAtMost(initialRows.length, MAX_WINDOWED_ROWS);
    const focusedRow = initialRows[0] as HTMLElement;
    const focusedButton =
      focusedRow.querySelector<HTMLButtonElement>("button")!;
    focusedButton.focus();
    focusedButton.dispatchEvent(
      new window.FocusEvent("focusin", { bubbles: true }),
    );

    viewport.scrollTop = 9000;
    viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
    await flush();

    const renderedRows = viewport.querySelectorAll(
      "tbody tr[data-windowed-row-key]",
    );
    assert.isAtMost(renderedRows.length, MAX_WINDOWED_ROWS);
    assert.ok(
      viewport.querySelector(
        `[data-windowed-row-key="${rows[120].paper_ref}"]`,
      ),
      "the remote Registry window is mounted",
    );
    assert.ok(
      viewport.querySelector(`[data-windowed-row-key="${rows[0].paper_ref}"]`),
      "the focused Registry row is retained",
    );
    assert.strictEqual(
      document.activeElement,
      focusedButton,
      "focus stays on the retained Registry row",
    );
    assert.ok(
      viewport.querySelector("tbody tr.synthesis-window-spacer"),
      "a spacer preserves the remote Registry range",
    );
  });

  it("renders grid cards in visual-row windows", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rows = Array.from({ length: 120 }, (_, index) => makeTopicRow(index));
    const t: SynthesisWorkbenchTopicsText = (key) => String(key);
    render(
      h(TopicsRegion, {
        selection: { ...makeTopicsSelection(rows), viewMode: "grid" },
        t,
        onAction: () => undefined,
      }),
      root,
    );
    const viewport = root.querySelector<HTMLElement>(".topic-grid")!;
    Object.defineProperty(viewport, "clientWidth", {
      configurable: true,
      value: 720,
    });
    Object.defineProperty(viewport, "clientHeight", {
      configurable: true,
      value: 240,
    });
    viewport.scrollTop = 6000;
    viewport.dispatchEvent(new window.Event("scroll", { bubbles: true }));
    await flush();
    const visualRows = viewport.querySelectorAll(".topic-grid-window-row");
    assert.isAtMost(visualRows.length, 8);
    visualRows.forEach((row) =>
      assert.isAtMost(row.querySelectorAll(".topic-card").length, 3),
    );
  });

  it("keeps expanded reference children inside one bounded keyed window", async function () {
    const rows = Array.from({ length: 60 }, (_, index) =>
      index === 0
        ? makeRegistryRowWithReferences(index, 60)
        : makeRegistryRow(index),
    );
    const { viewport } = mountRegistryIndex(rows, new Set([rows[0].paper_ref]));
    const firstKey = renderedRegistryKeys(viewport)[0];
    await scrollRegistry(viewport, 1000);

    const keys = renderedRegistryKeys(viewport);
    assert.isAtMost(keys.length, MAX_WINDOWED_ROWS);
    assert.strictEqual(new Set(keys).size, keys.length, "row keys stay unique");
    const childKeys = keys.filter((key) => key.includes("#ref-"));
    assert.isAbove(childKeys.length, 0);
    assert.isBelow(childKeys.length, 60);
    childKeys.forEach((key) =>
      assert.match(
        key,
        /^1:REG0#ref-/,
        "only expanded children join the window",
      ),
    );
    assert.notStrictEqual(
      keys[0],
      firstKey,
      "the first visible row key changes once the window scrolls",
    );
    viewport
      .querySelectorAll<HTMLElement>("tbody tr[data-windowed-row-key]")
      .forEach((node) =>
        assert.strictEqual(
          node.querySelectorAll("td").length,
          9,
          "every row keeps 9 columns",
        ),
      );
  });

  it("preserves the visible window when a later batch is appended", async function () {
    const rows = Array.from({ length: 120 }, (_, index) =>
      makeRegistryRow(index),
    );
    const { root, viewport } = mountRegistryIndex(rows, new Set());
    await scrollRegistry(viewport, 5000);
    const before = renderedRegistryKeys(viewport);
    assert.isNotEmpty(before);

    render(
      registryIndexVNode([...rows, makeRegistryRow(120)], new Set()),
      root,
    );
    await flush();

    assert.strictEqual(
      viewport.scrollTop,
      5000,
      "appending rows does not reset the scroll offset",
    );
    assert.deepEqual(
      renderedRegistryKeys(viewport),
      before,
      "the same rows stay mounted after append",
    );
  });

  it("anchors the visible row across an expanded block collapse", async function () {
    const rows = Array.from({ length: 40 }, (_, index) =>
      index === 0
        ? makeRegistryRowWithReferences(index, 30)
        : makeRegistryRow(index),
    );
    const expanded = new Set([rows[0].paper_ref]);
    const { root, viewport } = mountRegistryIndex(rows, expanded);

    // The visible anchor is a child of the collapsing block, so the offset
    // falls back to the surviving parent and is bounded to its own height.
    await scrollRegistry(viewport, 1000);
    assert.isNotEmpty(
      renderedRegistryKeys(viewport).filter((key) => key.includes("#ref-")),
    );
    render(registryIndexVNode(rows, new Set()), root);
    await flush();
    assert.strictEqual(
      viewport.scrollTop,
      72,
      "the collapsed parent bounds the carried anchor offset",
    );
    assert.ok(viewport.querySelector('[data-windowed-row-key="1:REG0"]'));

    // A surviving anchor keeps its in-row offset while the block above it
    // (30 children * 72px) collapses away.
    render(registryIndexVNode(rows, expanded), root);
    await flush();
    await scrollRegistry(viewport, 4000);
    const anchorKey = renderedRegistryKeys(viewport).find((key) =>
      /^1:REG\d+$/.test(key),
    )!;
    render(registryIndexVNode(rows, new Set()), root);
    await flush();
    assert.strictEqual(viewport.scrollTop, 4000 - 30 * 72);
    assert.ok(viewport.querySelector(`[data-windowed-row-key="${anchorKey}"]`));
  });

  it("requests host hydration only for unloaded non-empty reference rows", async function () {
    const rows = [
      { ...makeRegistryRow(0), reference_count: 3 },
      makeRegistryRow(1),
      makeRegistryRowWithReferences(2, 2),
    ];
    const actions: Array<{
      action: string;
      payload: {
        registry?: { expandedSourceRefs?: unknown };
        direction?: string;
      };
    }> = [];
    const root = document.createElement("div");
    document.body.appendChild(root);
    render(
      h(RegistryRegion, {
        selection: makeRegistrySelection(rows),
        t: registryText,
        onAction: (action, payload) => actions.push({ action, payload }),
        reviewHandlers: {
          onQueueReferenceDecision: () => undefined,
          onCancelReferenceDecision: () => undefined,
          onApplyPendingReferenceDecisions: () => undefined,
          onClearPendingReferenceDecisions: () => undefined,
          onOpenManualTargetPicker: () => undefined,
        },
      }),
      root,
    );

    assert.ok(
      root.querySelector(
        '[data-windowed-row-key="1:REG0"] .registry-reference-disclosure',
      ),
      "an unloaded non-empty row exposes a disclosure",
    );
    assert.isNull(
      root.querySelector(
        '[data-windowed-row-key="1:REG1"] .registry-reference-disclosure',
      ),
      "an empty referenceCount row exposes no disclosure and requests nothing",
    );

    root
      .querySelector<HTMLButtonElement>(
        '[data-windowed-row-key="1:REG0"] .registry-reference-disclosure',
      )!
      .click();
    await flush();
    assert.strictEqual(actions.length, 1);
    assert.deepEqual(actions[0].payload.registry?.expandedSourceRefs, [
      "1:REG0",
    ]);

    root
      .querySelector<HTMLButtonElement>(
        '[data-windowed-row-key="1:REG2"] .registry-reference-disclosure',
      )!
      .click();
    await flush();
    assert.strictEqual(
      actions.length,
      1,
      "already-loaded embedded references are not re-requested",
    );
    assert.strictEqual(
      root.querySelectorAll(".registry-reference-row").length,
      2,
    );
  });

  it("retains an immediate expansion through detail arrival and resets it on page change", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const selection = makeRegistrySelection([
      { ...makeRegistryRow(0), reference_count: 2 },
    ]);
    selection.window = {
      number: 1,
      offset: 0,
      total: 101,
      hasPrevious: false,
      hasNext: true,
      status: "ready",
      queryStatus: "ready",
    };
    const onAction = () => undefined;
    const reviewHandlers = {
      onQueueReferenceDecision: () => undefined,
      onCancelReferenceDecision: () => undefined,
      onApplyPendingReferenceDecisions: () => undefined,
      onClearPendingReferenceDecisions: () => undefined,
      onOpenManualTargetPicker: () => undefined,
    };
    const draw = (value: typeof selection) =>
      render(
        h(RegistryRegion, {
          selection: value,
          t: registryText,
          onAction,
          reviewHandlers,
        }),
        root,
      );
    const hydrated = {
      ...makeRegistrySelection([makeRegistryRowWithReferences(0, 2)]),
      window: selection.window,
    };
    let disclosure: HTMLButtonElement;
    try {
      await act(async () => {
        draw(selection);
        disclosure = root.querySelector<HTMLButtonElement>(
          ".registry-reference-disclosure",
        )!;
        disclosure.click();
        await flush();
        draw(hydrated);
      });
      assert.strictEqual(
        root.querySelector(".registry-reference-disclosure"),
        disclosure!,
      );
      assert.equal(disclosure!.getAttribute("aria-expanded"), "true");
      assert.lengthOf(root.querySelectorAll(".registry-reference-row"), 2);

      await act(() =>
        draw({
          ...hydrated,
          window: { ...hydrated.window, number: 2, offset: 100 },
        }),
      );
      assert.equal(disclosure!.getAttribute("aria-expanded"), "false");
      assert.lengthOf(root.querySelectorAll(".registry-reference-row"), 0);
    } finally {
      render(null, root);
    }
  });

  it("pages the Index from a fixed footer and retains the table during loading", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const selection = makeRegistrySelection(
      Array.from({ length: 60 }, (_, index) => makeRegistryRow(index)),
    );
    selection.window = {
      number: 1,
      offset: 0,
      total: 274,
      hasPrevious: false,
      hasNext: true,
      status: "ready",
      queryStatus: "ready",
    };
    const actions: unknown[] = [];
    const onAction = (action: string, payload: unknown) =>
      actions.push({ action, payload });
    const reviewHandlers = {
      onQueueReferenceDecision: () => undefined,
      onCancelReferenceDecision: () => undefined,
      onApplyPendingReferenceDecisions: () => undefined,
      onClearPendingReferenceDecisions: () => undefined,
      onOpenManualTargetPicker: () => undefined,
    };
    const draw = (value: typeof selection) =>
      render(
        h(RegistryRegion, {
          selection: value,
          t: registryText,
          onAction,
          reviewHandlers,
        }),
        root,
      );
    draw(selection);
    const table = root.querySelector(".registry-table-wrap");
    const footer = root.querySelector<HTMLElement>(
      ".registry-index-pagination",
    )!;
    const next = footer.querySelector<HTMLButtonElement>(
      '[data-index-direction="next"]',
    )!;
    assert.ok(footer);
    assert.strictEqual(footer.parentElement, root.querySelector(".panel"));
    assert.isNull(root.querySelector(".panel-toolbar [data-index-direction]"));
    assert.isFalse(next.disabled);
    assert.include(footer.textContent, "3");
    next.click();
    assert.deepEqual(actions, [
      { action: "navigateIndexWindow", payload: { direction: "next" } },
    ]);

    const page = footer.querySelector<HTMLInputElement>("[data-index-page]")!;
    page.value = "99";
    page.dispatchEvent(new window.Event("input", { bubbles: true }));
    page.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    assert.strictEqual(
      page.value,
      "3",
      "out-of-range pages clamp to the last page",
    );
    assert.deepEqual(actions[1], {
      action: "navigateIndexWindow",
      payload: { page: 3 },
    });
    page.dispatchEvent(new window.FocusEvent("blur"));
    assert.strictEqual(
      actions.length,
      2,
      "Enter followed by blur commits once",
    );
    page.value = "invalid";
    page.dispatchEvent(new window.Event("input", { bubbles: true }));
    page.focus();
    page.blur();
    assert.strictEqual(
      page.value,
      "1",
      "invalid input restores the current page",
    );
    assert.strictEqual(actions.length, 2, "invalid pages are not submitted");

    draw({
      ...selection,
      window: { ...selection.window, queryStatus: "loading" },
    });
    assert.isFalse(next.disabled, "a ready page may advance while counting");
    assert.isTrue(
      footer.querySelector<HTMLButtonElement>('[data-index-direction="last"]')!
        .disabled,
    );
    assert.isTrue(
      footer.querySelector<HTMLInputElement>("[data-index-page]")!.disabled,
      "page jumps stay disabled until the matching range is known",
    );
    assert.ok(footer.querySelector(".button-spinner"));
    assert.isNull(
      footer.querySelector(".registry-index-page-control .button-spinner"),
      "counting must not replace the total-page field",
    );
    assert.include(
      footer.querySelector(".registry-index-page-control")!.textContent,
      "3",
      "a known total remains visible while counting",
    );
    assert.isNull(root.querySelector(".registry-page-loading"));

    draw({
      ...selection,
      window: {
        ...selection.window,
        status: "loading",
        queryStatus: "ready",
      },
    });
    assert.isTrue(next.disabled);
    assert.strictEqual(root.querySelector(".registry-table-wrap"), table);
    const bodySpinner = root.querySelector<HTMLElement>(
      ".registry-page-loading",
    )!;
    const lastSpacer = Array.from(
      root.querySelectorAll("tbody .synthesis-window-spacer"),
    ).at(-1)!;
    const tbodyChildren = Array.from(bodySpinner.parentElement!.children);
    assert.isAbove(
      tbodyChildren.indexOf(bodySpinner),
      tbodyChildren.indexOf(lastSpacer),
      "page loading appears after the virtual bottom spacer",
    );

    const emptySelection = { ...selection, rows: [], visibleRows: [] };
    draw({
      ...emptySelection,
      window: {
        ...selection.window,
        total: 0,
        hasNext: false,
        hasPrevious: false,
        status: "ready",
        queryStatus: "ready",
      },
    });
    assert.strictEqual(
      footer.querySelector<HTMLInputElement>("[data-index-page]")!.value,
      "0",
    );
    assert.strictEqual(root.querySelector(".registry-table-wrap"), table);
    footer
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((button) =>
        assert.isTrue(button.disabled, "empty results disable all navigation"),
      );
  });

  it("debounces Index search and publishes only the completed IME value", async function () {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const selection = makeRegistrySelection([makeRegistryRow(0)]);
    const actions: Array<{ action: string; payload: unknown }> = [];
    render(
      h(RegistryRegion, {
        selection,
        t: registryText,
        onAction: (action, payload) => actions.push({ action, payload }),
        reviewHandlers: {
          onQueueReferenceDecision: () => undefined,
          onCancelReferenceDecision: () => undefined,
          onApplyPendingReferenceDecisions: () => undefined,
          onClearPendingReferenceDecisions: () => undefined,
          onOpenManualTargetPicker: () => undefined,
        },
      }),
      root,
    );
    const search = root.querySelector<HTMLInputElement>(
      ".panel-toolbar input",
    )!;
    search.focus();
    search.dispatchEvent(
      new window.CompositionEvent("compositionstart", { bubbles: true }),
    );
    search.value = "北";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 320));
    assert.isEmpty(actions, "intermediate IME text is not sent");
    search.value = "北京";
    search.dispatchEvent(
      new window.CompositionEvent("compositionend", { bubbles: true }),
    );
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 320));
    assert.deepEqual(actions, [
      {
        action: "setFilters",
        payload: { registry: { search: "北京" } },
      },
    ]);
  });

  it("trusts native referenced rows for paged windows without filtering children again", function () {
    const row = makeRegistryRowWithReferences(0, 1);
    const selection = makeRegistrySelection([row]);
    selection.filters.scope = "referenced";
    selection.filters.search = "no local match";
    selection.filters.bindingStatus = "accepted";
    selection.window = {
      number: 1,
      offset: 0,
      total: 1,
      hasPrevious: false,
      hasNext: false,
      status: "ready",
      queryStatus: "ready",
    };
    const root = document.createElement("div");
    document.body.appendChild(root);
    render(
      h(RegistryReferencedOnlyTable, {
        selection,
        t: registryText,
        onAction: () => undefined,
      }),
      root,
    );
    assert.strictEqual(
      root.querySelectorAll(".registry-reference-row").length,
      1,
      "paged native detail rows are already filtered by the host",
    );
  });
});
