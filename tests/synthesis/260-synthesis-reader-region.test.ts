import { assert } from "chai";
import { h, render } from "preact";

import {
  captureRegionSubtrees,
  assertRegionSubtreesPreserved,
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
} from "../helpers/sidebarDomEnv";
import { createSynthesisWorkbenchText } from "../../src/synthesis/synthesisWorkbenchPanelModel";
import {
  ReaderRegion,
  type ReaderSlidesHostProps,
} from "../../src/synthesis/components/reader/ReaderRegion";
import { TopicSlidesView } from "../../src/synthesis/components/reader/slides/TopicSlidesView";
import { compileTopicSlides } from "../../src/synthesis/components/reader/slides/topicSlidesCompiler";
import { mountStandaloneTopicSlides } from "../../src/synthesis/standaloneTopicSlidesApp";
import {
  EMPTY_READER_CONCEPTS,
  narrowArtifactReader,
  narrowDigestResult,
  narrowReaderConcepts,
  narrowTopicDetail,
  type ReaderRegionSelection,
} from "../../src/synthesis/components/reader/narrowing";

const t = createSynthesisWorkbenchText({
  locale: "en-US",
  messages: {} as never,
});

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const DETAIL_WIRE = {
  topicId: "topic-1",
  title: "Detection Survey",
  language: "en",
  paper_count: 2,
  topic: { definition: "A survey of detection methods." },
  summary: {
    summary: "Summary paragraph.",
    key_takeaways: ["Takeaway one", "Takeaway two"],
  },
  coverage: {
    coverage_verdict: "ready",
    external_context_summary: "External context paragraph.",
  },
  claims: [
    {
      id: "C1",
      text: "Claim one",
      strength: "strong",
      analysis: "Because reasons.",
      source_paper_refs: ["1:ABC"],
    },
  ],
  source_papers: [
    {
      paper_ref: "1:ABC",
      item_key: "ABC",
      title: "Paper Alpha",
      short_id: "P1",
      year: 2020,
      summary: "Alpha summary",
      digest_ref: { note_key: "NOTE1" },
    },
    {
      paper_ref: "1:DEF",
      item_key: "DEF",
      title: "Paper Beta",
      short_id: "P2",
      year: 2022,
    },
  ],
  discovery: {
    candidate_count: 1,
    candidates: [
      {
        hint_id: "hint:open",
        topic_id: "topic-child",
        literature_item_id: "1:CANDIDATE",
        status: "open",
        updated_at: "2026-09-18T00:00:00Z",
        title: "Candidate paper",
        score: 0.91,
        method: "semantic",
        reasons: ["shared method"],
      },
    ],
    rejected_candidates: [
      {
        hint_id: "hint:rejected",
        topic_id: "topic-child",
        literature_item_id: "1:FALLBACK",
        status: "rejected",
        updated_at: "2026-09-18T00:00:00Z",
      },
    ],
  },
  timeline_events: [
    { year: 2021, event: "Milestone one", source_paper_refs: ["1:ABC"] },
  ],
  synthesis_report: {
    title: "Detection Survey",
    body: "# Detection Survey\n\nReport body text.",
  },
};

function makeSelection(
  overrides: Partial<ReaderRegionSelection> = {},
): ReaderRegionSelection {
  return {
    kind: "topicDetail",
    standalone: false,
    locale: "en-US",
    topicId: "topic-1",
    previousTab: "artifacts",
    detail: narrowTopicDetail(DETAIL_WIRE, 1),
    concepts: EMPTY_READER_CONCEPTS,
    updateIntentAvailable: true,
    pendingCommands: [],
    ...overrides,
  };
}

function renderRegion(selection: ReaderRegionSelection) {
  const dispatched: Array<{
    action: string;
    payload: Record<string, unknown>;
  }> = [];
  const root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);
  const props = {
    selection,
    t,
    onAction: (action: string, payload?: Record<string, unknown>) => {
      dispatched.push({ action, payload: payload || {} });
    },
  };
  render(h(ReaderRegion, props), root);
  return { root, dispatched, props };
}

describe("synthesis reader region (src/synthesis/components/reader)", function () {
  beforeEach(function () {
    installSidebarDomGlobals(createSidebarDomEnvironment());
  });

  afterEach(function () {
    document.body.innerHTML = "";
    restoreSidebarDomGlobals();
  });

  it("narrows the topic detail wire payload defensively", function () {
    const detail = narrowTopicDetail(DETAIL_WIRE, 1)!;
    assert.equal(detail.topicId, "topic-1");
    assert.equal(detail.title, "Detection Survey");
    assert.equal(detail.paperCount, 2);
    assert.equal(detail.evidence.length, 2);
    assert.equal(detail.evidence[0].id, "1:ABC");
    assert.equal(detail.evidence[0].code, "P1");
    assert.equal(detail.evidence[0].year, 2020);
    // Ref-key variants cover raw, normalized and item-key forms.
    assert.includeMembers(detail.evidence[0].refKeys, ["1:ABC", "ABC"]);
    assert.deepEqual(detail.evidence[0].digestRefArg, { note_key: "NOTE1" });
    assert.equal(detail.claims[0].text, "Claim one");
    assert.equal(detail.report.body, "# Detection Survey\n\nReport body text.");
    assert.isUndefined(narrowTopicDetail(null, 1));
    assert.isUndefined(narrowTopicDetail("nope", 1));
  });

  it("renders topic detail: toolbar, 9 section tabs, overview content", function () {
    const { root } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll(".topic-detail-tabs button");
    assert.equal(tabs.length, 9, "9 section tabs in hosted mode");
    assert.ok(tabs[0].classList.contains("active"));
    assert.ok(root.querySelector(".topic-detail-toolbar"));
    assert.include(
      root.querySelector(".topic-detail-toolbar-meta")?.textContent,
      "2 papers",
    );
    const overview = root.querySelector(".topic-section");
    assert.include(overview?.textContent, "A survey of detection methods.");
    assert.include(overview?.textContent, "Takeaway one");
    // Evidence drawer starts closed; the timeline island mounted.
    const drawer = root.querySelector(".evidence-drawer");
    assert.ok(drawer);
    assert.notOk(drawer!.classList.contains("open"));
    assert.ok(
      root.querySelector(".topic-timeline"),
      "timeline island rendered",
    );
  });

  it("renders discovery candidates and dispatches reject and restore", async function () {
    const { root, dispatched } = renderRegion(makeSelection());
    root
      .querySelectorAll<HTMLButtonElement>(".topic-detail-tabs button")[7]
      .click();
    await flush();
    const rows = root.querySelectorAll(".topic-discovery-candidate");
    assert.equal(rows.length, 2);
    assert.include(rows[0].textContent, "Candidate paper");
    assert.include(rows[0].textContent, "shared method");
    assert.include(rows[1].textContent, "1:FALLBACK");
    const actions = root.querySelectorAll<HTMLButtonElement>(
      ".topic-discovery-candidate button",
    );
    actions[0].click();
    actions[1].click();
    assert.deepEqual(dispatched, [
      {
        action: "hostCommand",
        payload: {
          command: "rejectTopicDiscoveryHint",
          args: { hintId: "hint:open" },
        },
      },
      {
        action: "hostCommand",
        payload: {
          command: "restoreTopicDiscoveryHint",
          args: { hintId: "hint:rejected" },
        },
      },
    ]);
  });

  it("dispatches selectTab/hostCommand with the legacy payloads", function () {
    const { root, dispatched } = renderRegion(makeSelection());
    const back = root.querySelector<HTMLButtonElement>(
      ".topic-detail-toolbar > .zs-back-link",
    );
    assert.ok(back, "back entry is the first element of the toolbar");
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-toolbar-actions button",
    );
    back!.click();
    buttons[0].click();
    buttons[2].click();
    assert.deepEqual(dispatched, [
      { action: "selectTab", payload: { tab: "artifacts" } },
      {
        action: "hostCommand",
        payload: {
          command: "submitTopicSynthesisUpdate",
          args: { topicId: "topic-1" },
        },
      },
      {
        action: "hostCommand",
        payload: {
          command: "exportTopicDetailHtml",
          args: { topicId: "topic-1", title: "Detection Survey" },
        },
      },
    ]);
  });

  it("routes the citation subgraph macro page-locally", function () {
    const { root, dispatched } = renderRegion(makeSelection());
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-toolbar-actions button",
    );
    buttons[1].click();
    assert.deepEqual(dispatched, [
      { action: "openTopicCitationSubgraph", payload: { topicId: "topic-1" } },
    ]);
  });

  it("switches sections and opens the evidence drawer from a claim card", async function () {
    const { root } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[2].click();
    await flush();
    const claims = root.querySelector(".claims-list");
    assert.ok(claims, "claims section rendered");
    assert.include(claims!.textContent, "Claim one");
    const card = root.querySelector<HTMLButtonElement>(".mini-evidence-card");
    assert.ok(card);
    card!.click();
    await flush();
    const drawer = root.querySelector(".evidence-drawer");
    assert.ok(drawer!.classList.contains("open"), "drawer opened");
    assert.include(
      root.querySelector(".selected-evidence-card")?.textContent,
      "Paper Alpha",
    );
  });

  it("opens the digest modal and dispatches resolveTopicPaperDigest verbatim", async function () {
    const { root, dispatched } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[2].click();
    await flush();
    root.querySelector<HTMLButtonElement>(".mini-evidence-card")!.click();
    await flush();
    const openDigest = root.querySelector<HTMLButtonElement>(
      ".selected-evidence-card button.primary",
    );
    assert.ok(openDigest);
    openDigest!.click();
    await flush();
    assert.deepEqual(dispatched, [
      {
        action: "hostCommand",
        payload: {
          command: "resolveTopicPaperDigest",
          args: {
            topicId: "topic-1",
            paper_ref: "1:ABC",
            digest_ref: { note_key: "NOTE1" },
            include_representative_image: true,
          },
        },
      },
    ]);
    const modal = root.querySelector(".paper-digest-modal");
    assert.ok(modal, "modal open");
    assert.include(modal!.textContent, "Loading digest artifact...");
  });

  it("resolves the loading digest modal when the digest result arrives", async function () {
    const { root, props } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[2].click();
    await flush();
    root.querySelector<HTMLButtonElement>(".mini-evidence-card")!.click();
    await flush();
    root
      .querySelector<HTMLButtonElement>(
        ".selected-evidence-card button.primary",
      )!
      .click();
    await flush();

    const digestWire = {
      ok: true,
      status: "available",
      paper_ref: "1:ABC",
      digest_markdown: "Digest **body**.",
      recorded_hash: "a",
      current_hash: "a",
      source_changed: false,
      diagnostics: [],
    };
    render(
      h(ReaderRegion, {
        ...props,
        selection: {
          ...props.selection,
          digestResult: narrowDigestResult(digestWire),
        },
      }),
      root,
    );
    await flush();
    const modal = root.querySelector(".paper-digest-modal");
    assert.ok(modal);
    assert.notInclude(modal!.textContent, "Loading digest artifact");
    assert.include(modal!.textContent, "Digest", "digest markdown rendered");
    // No vendor markdown-it in jsdom: the fallback pre renders the raw text.
    assert.ok(modal!.querySelector(".markdown-fallback"));
  });

  it("renders the report section island and copy/export actions", async function () {
    const { root, dispatched } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[8].click();
    await flush();
    const section = root.querySelector(".topic-report-section");
    assert.ok(section);
    // The duplicate leading report heading is stripped before rendering.
    const fallback = section!.querySelector(".markdown-fallback");
    assert.ok(fallback);
    assert.equal(
      fallback!.textContent,
      "Report body text.",
      "duplicate report heading stripped",
    );
    const exportButton = section!.querySelectorAll<HTMLButtonElement>(
      ".topic-report-actions button",
    )[1];
    exportButton.click();
    assert.deepEqual(dispatched, [
      {
        action: "hostCommand",
        payload: {
          command: "exportTopicSynthesisReport",
          args: { topicId: "topic-1" },
        },
      },
    ]);
  });

  it("keeps the first-open report island mounted across toolbar updates", async function () {
    const runtimeWindow = window as typeof window & {
      ZoteroSkillsMarkdownRenderer?: {
        renderInto: (container: HTMLElement) => HTMLElement;
        buildOutline: () => HTMLElement;
      };
    };
    runtimeWindow.ZoteroSkillsMarkdownRenderer = {
      renderInto(container) {
        const heading = document.createElement("h2");
        heading.textContent = "Findings";
        const paragraph = document.createElement("p");
        paragraph.textContent = "Report body text.";
        container.append(heading, paragraph);
        return container;
      },
      buildOutline() {
        const outline = document.createElement("nav");
        outline.className = "topic-report-outline";
        return outline;
      },
    };

    try {
      const { root, props } = renderRegion(makeSelection());
      root
        .querySelectorAll<HTMLButtonElement>(".topic-detail-tabs button")[8]
        .click();
      await flush();
      const frame = root.querySelector(".topic-report-reader-frame")!;
      const outlineSlot = frame.querySelector(".topic-report-outline-slot")!;
      const outline = frame.querySelector(".topic-report-outline")!;
      const scroll = frame.querySelector(".topic-report-scroll-body")!;
      const body = scroll.firstElementChild!;
      assert.ok(outlineSlot, "outline has a declarative owner");
      assert.ok(outline, "outline rendered on first open");
      assert.ok(body, "report body rendered on first open");

      render(
        h(ReaderRegion, {
          ...props,
          selection: makeSelection({
            pendingCommands: ["exportTopicSynthesisReport"],
          }),
        }),
        root,
      );
      await flush();

      assert.strictEqual(
        root.querySelector(".topic-report-reader-frame"),
        frame,
      );
      assert.strictEqual(
        frame.querySelector(".topic-report-outline-slot"),
        outlineSlot,
      );
      assert.strictEqual(frame.querySelector(".topic-report-outline"), outline);
      assert.strictEqual(
        frame.querySelector(".topic-report-scroll-body"),
        scroll,
      );
      assert.strictEqual(scroll.firstElementChild, body);
    } finally {
      delete runtimeWindow.ZoteroSkillsMarkdownRenderer;
    }
  });

  it("renders the artifact reader and dispatches closeArtifactReader", function () {
    const artifact = narrowArtifactReader({
      topicId: "topic-9",
      title: "Raw artifact",
      markdown: "# Raw\n\nartifact body",
      updated_at: "2026-09-01T00:00:00.000Z",
      hash: "abc123",
    });
    const { root, dispatched } = renderRegion(
      makeSelection({
        kind: "artifact",
        topicId: "topic-9",
        detail: undefined,
        artifact,
      }),
    );
    const panel = root.querySelector(".reader-panel");
    assert.ok(panel);
    assert.include(panel!.textContent, "Raw artifact");
    assert.include(panel!.textContent, "abc123");
    assert.ok(panel!.querySelector(".markdown-fallback"));
    const back = root.querySelector<HTMLButtonElement>(
      ".reader-header .zs-back-link",
    );
    back!.click();
    assert.deepEqual(dispatched, [
      { action: "closeArtifactReader", payload: {} },
    ]);
  });

  it("standalone shape adds the citation graph tab and disables host actions", async function () {
    const { root, dispatched } = renderRegion(
      makeSelection({ standalone: true }),
    );
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    assert.equal(tabs.length, 10, "citation graph tab appended");
    tabs[7].click();
    await flush();
    assert.ok(
      root.querySelectorAll<HTMLButtonElement>(
        ".topic-discovery-candidate button",
      )[0].disabled,
      "discovery action disabled in standalone export",
    );
    const exportHtml = root.querySelector<HTMLButtonElement>(
      ".topic-detail-export-button",
    );
    assert.ok(
      exportHtml,
      "standalone keeps an explicit disabled export action",
    );
    assert.ok(exportHtml.disabled, "export disabled in standalone export");
    // Standalone digest resolves locally without a host command.
    const withDigests = makeSelection({
      standalone: true,
      standaloneDigests: {
        NOTE1: narrowDigestResult({
          ok: true,
          status: "available",
          digest_markdown: "Standalone digest.",
        })!,
      },
    });
    const standalone = renderRegion(withDigests);
    const sTabs = standalone.root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    sTabs[2].click();
    await flush();
    standalone.root
      .querySelector<HTMLButtonElement>(".mini-evidence-card")!
      .click();
    await flush();
    standalone.root
      .querySelector<HTMLButtonElement>(
        ".selected-evidence-card button.primary",
      )!
      .click();
    await flush();
    assert.deepEqual(
      standalone.dispatched,
      [],
      "no host command in standalone",
    );
    assert.include(
      standalone.root.querySelector(".paper-digest-modal")?.textContent,
      "Standalone digest.",
    );
  });

  it("keeps the region subtree identity on equal-content re-render", async function () {
    const { root, props } = renderRegion(makeSelection());
    // Open a section + drawer so local state participates in the subtree.
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[2].click();
    await flush();
    const regions = { reader: root };
    const captured = captureRegionSubtrees(regions);

    render(
      h(ReaderRegion, {
        ...props,
        selection: makeSelection(),
      }),
      root,
    );
    await flush();
    assertRegionSubtreesPreserved(regions, captured);
  });

  it("rebuilds only the markdown island when the report body changes", async function () {
    const { root, props } = renderRegion(makeSelection());
    const tabs = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-tabs button",
    );
    tabs[8].click();
    await flush();
    const before = root.querySelector(".markdown-fallback");
    assert.ok(before);
    const regions = {
      toolbar: root.querySelector(".topic-detail-toolbar")!,
      tabs: root.querySelector(".topic-detail-tabs")!,
    };
    const captured = captureRegionSubtrees(regions);

    render(
      h(ReaderRegion, {
        ...props,
        selection: makeSelection({
          detail: narrowTopicDetail(
            {
              ...DETAIL_WIRE,
              synthesis_report: {
                title: "Detection Survey",
                body: "# Detection Survey\n\nUpdated report body.",
              },
            },
            1,
          ),
        }),
      }),
      root,
    );
    await flush();
    const after = root.querySelector(".markdown-fallback");
    assert.ok(after);
    assert.notStrictEqual(after, before, "island rebuilt on content change");
    assert.equal(after!.textContent, "Updated report body.");
    assertRegionSubtreesPreserved(regions, captured);
  });

  it("narrows reader concepts and digest results defensively", function () {
    const concepts = narrowReaderConcepts({
      filters: { overlayEnabled: true },
      overlayEntries: [{ concept_id: "c1", alias: "Transformer" }],
      senses: [
        {
          sense_id: "s1",
          concept_id: "c1",
          label: "Transformer",
          source_topic_ids: ["topic-1"],
        },
      ],
      rows: [{ concept_id: "c1", label: "Transformer" }],
    });
    assert.isTrue(concepts.overlayEnabled);
    assert.equal(concepts.senses[0].conceptId, "c1");
    assert.isUndefined(narrowDigestResult({ ok: "not-a-result-but-record" }));
    const digest = narrowDigestResult({
      ok: true,
      status: "available",
      digest_markdown: "x",
      representative_image: {
        status: "available",
        data_url: "data:image/png;base64,AAAA",
        width: 10,
        height: 20,
      },
    });
    assert.ok(digest?.representativeImage);
    assert.equal(digest?.representativeImage?.width, 10);
  });

  it("compiles structured topic detail into dynamic slides and skips absent sections", function () {
    const detail = narrowTopicDetail(
      {
        ...DETAIL_WIRE,
        claims: [
          {
            id: "C1",
            text: "First claim headline",
            strength: "strong",
            analysis: "First analysis.",
            scope: "COCO",
            limitations: "Slow convergence",
            source_paper_refs: ["1:ABC"],
          },
          {
            id: "C2",
            text: "Second claim headline",
            confidence: "medium",
            analysis: "Second analysis.",
            source_paper_refs: ["1:DEF"],
          },
        ],
        timeline_events: [
          {
            year: 2020,
            event: "Origin milestone",
            phase: "Foundation",
            historical_role: "paradigm_shift",
            source_paper_refs: ["1:ABC"],
          },
        ],
      },
      1,
    )!;
    assert.equal(detail.claims[0].scope, "COCO");
    assert.equal(detail.claims[0].limitations, "Slow convergence");
    assert.equal(detail.timeline.events[0].phase, "Foundation");
    assert.equal(detail.timeline.events[0].historicalRole, "paradigm_shift");

    const slides = compileTopicSlides(detail);
    const kinds = slides.map((slide) => slide.kind);
    assert.equal(kinds[0], "cover");
    assert.include(kinds, "metrics");
    assert.include(kinds, "timeline");
    assert.equal(
      slides.filter((slide) => slide.kind === "claim").length,
      2,
      "each claim gets its own dedicated slide",
    );
    assert.notInclude(kinds, "taxonomy", "absent taxonomy section skipped");
    assert.notInclude(kinds, "debates", "absent debates section skipped");
    assert.notInclude(kinds, "future", "absent future directions skipped");
    assert.include(kinds, "coverage");
  });

  it("supports hosted Reading/Slides mode switching and isolates standalone HTML export from slides", async function () {
    const dispatched: Array<{
      action: string;
      payload: Record<string, unknown>;
    }> = [];
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const renderSlidesView = (slidesProps: ReaderSlidesHostProps) =>
      h(TopicSlidesView, slidesProps);
    render(
      h(ReaderRegion, {
        selection: makeSelection(),
        t,
        onAction: (action, payload) =>
          dispatched.push({ action, payload: payload || {} }),
        renderSlidesView,
      }),
      root,
    );

    // Defaults to reading mode with mode switch and Export Slides button visible.
    assert.ok(root.querySelector(".topic-detail-tabs"));
    assert.notOk(root.querySelector("[data-topic-slides]"));
    const modeButtons = root.querySelectorAll<HTMLButtonElement>(
      ".topic-detail-mode-switch button",
    );
    assert.equal(modeButtons.length, 2);
    const exportSlidesBtn = root.querySelector<HTMLButtonElement>(
      ".topic-detail-export-slides-button",
    );
    assert.ok(exportSlidesBtn, "Export Slides button present in hosted mode");
    exportSlidesBtn!.click();
    assert.deepEqual(dispatched, [
      {
        action: "hostCommand",
        payload: {
          command: "exportTopicSlidesHtml",
          args: { topicId: "topic-1", title: "Detection Survey" },
        },
      },
    ]);

    // Switch into slides mode and advance a slide.
    modeButtons[1].click();
    await flush();
    assert.notOk(root.querySelector(".topic-detail-tabs"));
    assert.ok(root.querySelector("[data-topic-slides]"));
    const counter = root.querySelector("[data-slides-counter]");
    assert.include(counter?.textContent, "01 /");
    root.querySelector<HTMLButtonElement>(".ts-slide-btn-primary")!.click();
    await flush();
    assert.include(
      root.querySelector("[data-slides-counter]")?.textContent,
      "02 /",
    );

    // Standalone HTML export must never expose slide controls or slide mode.
    const standalone = renderRegion(makeSelection({ standalone: true }));
    assert.notOk(standalone.root.querySelector(".topic-detail-mode-switch"));
    assert.notOk(
      standalone.root.querySelector(".topic-detail-export-slides-button"),
    );
    assert.notOk(standalone.root.querySelector("[data-topic-slides]"));
  });

  it("mounts standalone topic slides without reading-mode tabs and opens local digests", async function () {
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const dispose = mountStandaloneTopicSlides(root, {
      version: 1,
      libraryId: 1,
      topicDetail: DETAIL_WIRE as never,
      digestsByKey: {
        NOTE1: {
          ok: true,
          status: "available",
          digest_markdown: "Standalone slide digest.",
        },
      },
    });
    try {
      assert.ok(root.querySelector("[data-topic-slides]"));
      assert.notOk(
        root.querySelector(".topic-detail-tabs"),
        "standalone slides export excludes reading-mode tabs",
      );
      assert.notOk(
        root.querySelector(".topic-timeline"),
        "standalone slides export excludes reading-mode timeline island",
      );
      // Clicking the cover milestone spine node opens the local DigestModal.
      const spineBtn = root.querySelector<HTMLButtonElement>(".ts-spine-node");
      assert.ok(spineBtn);
      spineBtn!.click();
      await flush();
      assert.include(
        root.querySelector(".paper-digest-modal")?.textContent,
        "Standalone slide digest.",
      );
    } finally {
      dispose();
    }
  });
});
