// Pure dynamic slide compiler for TopicDetailProjection.
// Consumes the existing structured Topic protocol with zero schema changes and
// splits arbitrary topics into fixed-frame 16:9 presentation slides sized for
// large-font readability (titles >= 42px, body >= 22px, chrome >= 17px).
// Uses content-aware visual weights, headline/lead distillation, balanced
// pagination without orphan trailing slides, and zero data truncation.

import {
  evidenceForRef,
  type ReaderClaim,
  type ReaderCoverageCard,
  type ReaderDebate,
  type ReaderEvidenceRow,
  type ReaderFutureDirection,
  type ReaderImprovementDimension,
  type ReaderOutlineStrategy,
  type ReaderTaxonomyAxis,
  type ReaderTaxonomyNode,
  type ReaderTimelineEvent,
  type TopicDetailProjection,
} from "../narrowing";
import {
  abbreviateNavLabel,
  balancedPaginate,
  distillHeadlineAndLead,
  solveClaimLayout,
  splitLongParagraphBySentences,
  visualWidth,
  type ClaimLayoutPlan,
} from "./slideLayoutEngine";

export type TopicSlideKind =
  | "cover"
  | "metrics"
  | "divider"
  | "taxonomy"
  | "timeline"
  | "claim"
  | "improvements"
  | "matrix"
  | "debates"
  | "future"
  | "outline"
  | "coverage";

export type TopicSlideSpineItem = {
  yearText: string;
  title: string;
  subtitle: string;
  paperRef?: string;
};

export type TopicSlideKpiItem = {
  labelKey:
    | "synthesis-stat-papers"
    | "synthesis-stat-time-span"
    | "synthesis-stat-routes"
    | "synthesis-coverage-verdict";
  value: string;
  emphasis?: boolean;
};

export type TopicSlideTimelinePhase = {
  yearRange: string;
  name: string;
  description: string;
  sourceRefs: string[];
};

export type TopicSlideTimelineVariant = "combined" | "phases" | "chart";

export type TopicSlideYearBar = {
  label: string;
  count: number;
  isPeak: boolean;
};

export type TopicSlideMatrixTable = {
  title: string;
  description: string;
  headers: string[];
  rows: Array<{ cells: string[]; highlight?: boolean }>;
};

export type TopicSlideDividerJump = {
  slideId: string;
  label: string;
};

export type TopicSlideTaxonomyAxisPage = {
  axisType: string;
  rationale: string;
  nodes: ReaderTaxonomyNode[];
  startIndex: number;
  totalAxisNodes: number;
};

export type TopicSlideOutlineStrategyPage = {
  strategy: ReaderOutlineStrategy;
  steps: string[];
  startIndex: number;
  totalSteps: number;
  showBanner: boolean;
  showFooterMeta: boolean;
};

export type TopicSlideCoverageVariant =
  | "combined"
  | "diagnosis"
  | "caveats"
  | "roadmap";

type CompiledTopicSlideBase = {
  id: string;
  kind: TopicSlideKind;
  title: string;
  lead?: string;
  navTitle: string;
  sourceRefs: string[];
  partKey?: "landscape" | "synthesis";
};

export type CompiledTopicSlide =
  | (CompiledTopicSlideBase & {
      kind: "cover";
      researchArea: string;
      definition: string;
      scopeSummary: string;
      paperCount: number;
      timeSpan: string;
      coverageVerdict: string;
      language: string;
      spineItems: TopicSlideSpineItem[];
    })
  | (CompiledTopicSlideBase & {
      kind: "metrics";
      kpis: TopicSlideKpiItem[];
      takeaways: string[];
      summaryNote: string;
      startIndex: number;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "divider";
      partNumber: "I" | "II";
      partKey: "landscape" | "synthesis";
      subtitle: string;
      jumps: TopicSlideDividerJump[];
    })
  | (CompiledTopicSlideBase & {
      kind: "taxonomy";
      summaryText: string;
      axes: TopicSlideTaxonomyAxisPage[];
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "timeline";
      variant: TopicSlideTimelineVariant;
      summaryText: string;
      phases: TopicSlideTimelinePhase[];
      yearBars: TopicSlideYearBar[];
      maxBarCount: number;
      timeSpan: string;
      totalDatedPapers: number;
      peakYearLabel: string;
      startIndex: number;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "claim";
      claim: ReaderClaim;
      fullStatement: string;
      claimIndex: number;
      claimTotal: number;
      layout: ClaimLayoutPlan;
    })
  | (CompiledTopicSlideBase & {
      kind: "improvements";
      summaryText: string;
      dimensions: ReaderImprovementDimension[];
      startIndex: number;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "matrix";
      table: TopicSlideMatrixTable;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "debates";
      debates: ReaderDebate[];
      startIndex: number;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "future";
      directions: ReaderFutureDirection[];
      startIndex: number;
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "outline";
      importance: string;
      strategies: TopicSlideOutlineStrategyPage[];
      pageIndex: number;
      totalPages: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "coverage";
      variant: TopicSlideCoverageVariant;
      verdict: string;
      reason: string;
      showReasonInBody: boolean;
      externalContextSummary: string;
      caveats: ReaderCoverageCard[];
      caveatStartIndex: number;
      directions: ReaderCoverageCard[];
      directionStartIndex: number;
      hasReport: boolean;
      candidateCount: number;
      showClosingActions: boolean;
      pageIndex: number;
      totalPages: number;
    });

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = String(raw || "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function formatScopeValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => formatScopeValue(entry))
      .filter(Boolean)
      .slice(0, 3)
      .join(" · ");
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, entry]) => {
        const text = formatScopeValue(entry);
        return text ? `${key.replace(/_/g, " ")}: ${text}` : "";
      })
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ");
  }
  return "";
}

function computeTimeSpan(detail: TopicDetailProjection): string {
  if (detail.coverage.statTimeSpan) return detail.coverage.statTimeSpan;
  const years = detail.evidence
    .map((row) => row.year)
    .filter(
      (year): year is number =>
        typeof year === "number" && Number.isFinite(year),
    )
    .sort((a, b) => a - b);
  if (!years.length) return "-";
  return years[0] === years[years.length - 1]
    ? String(years[0])
    : `${years[0]}–${years[years.length - 1]}`;
}

function buildSpineItems(detail: TopicDetailProjection): TopicSlideSpineItem[] {
  // Cap at 4 milestone nodes so every cover spine item breathes at 22px/18px.
  const maxNodes = 4;
  if (detail.timeline.events.length) {
    const sorted = [...detail.timeline.events].sort((a, b) => a.year - b.year);
    const step =
      sorted.length <= maxNodes
        ? 1
        : Math.max(1, Math.floor((sorted.length - 1) / (maxNodes - 1)));
    const picked: ReaderTimelineEvent[] = [];
    for (let i = 0; i < sorted.length && picked.length < maxNodes; i += step) {
      picked.push(sorted[i]);
    }
    if (
      sorted.length > maxNodes &&
      picked[picked.length - 1] !== sorted[sorted.length - 1]
    ) {
      picked[picked.length - 1] = sorted[sorted.length - 1];
    }
    return picked.map((event) => ({
      yearText: String(event.year),
      title: event.title,
      subtitle: event.phase || event.historicalRole || event.description,
      paperRef: event.sourceRefs[0],
    }));
  }
  const dated = detail.evidence
    .filter((row) => typeof row.year === "number" && Number.isFinite(row.year))
    .sort((a, b) => (a.year || 0) - (b.year || 0));
  const pool = dated.length ? dated : detail.evidence;
  return pool.slice(0, maxNodes).map((row) => ({
    yearText: row.yearText || row.code,
    title: row.title,
    subtitle: row.summary || row.status || row.refKey,
    paperRef: row.id || row.refKey,
  }));
}

/**
 * Builds ALL timeline phases without hard-slicing; pagination is handled
 * downstream by `balancedPaginate` so long timelines never lose later phases.
 */
function buildTimelinePhases(
  detail: TopicDetailProjection,
): TopicSlideTimelinePhase[] {
  const events = [...detail.timeline.events].sort((a, b) => a.year - b.year);
  if (events.length) {
    const hasExplicitPhase = events.some((event) => Boolean(event.phase));
    if (hasExplicitPhase) {
      const grouped = new Map<
        string,
        { years: number[]; events: ReaderTimelineEvent[]; refs: string[] }
      >();
      for (const event of events) {
        const key = event.phase || String(event.year);
        const bucket = grouped.get(key) || { years: [], events: [], refs: [] };
        bucket.years.push(event.year);
        bucket.events.push(event);
        bucket.refs.push(...event.sourceRefs);
        grouped.set(key, bucket);
      }
      return Array.from(grouped.entries()).map(([name, bucket]) => {
        const minY = Math.min(...bucket.years);
        const maxY = Math.max(...bucket.years);
        const lead = bucket.events[0];
        return {
          yearRange: minY === maxY ? String(minY) : `${minY}–${maxY}`,
          name,
          description:
            bucket.events.length > 1
              ? bucket.events
                  .slice(0, 3)
                  .map((entry) => entry.title)
                  .join(" · ")
              : lead.description || lead.title,
          sourceRefs: dedupeStrings(bucket.refs),
        };
      });
    }

    return events.map((event) => ({
      yearRange: String(event.year),
      name: event.title,
      description: event.description || event.historicalRole || "",
      sourceRefs: dedupeStrings(event.sourceRefs),
    }));
  }

  const dated = detail.evidence
    .filter((row) => typeof row.year === "number" && Number.isFinite(row.year))
    .sort((a, b) => (a.year || 0) - (b.year || 0));
  if (!dated.length) return [];
  const buckets = balancedPaginate(
    dated,
    (row) => visualWidth(row.title) + 20,
    {
      maxPerPage: Math.max(1, Math.ceil(dated.length / 4)),
      maxPageWeight: 800,
    },
  );
  return buckets.map((group) => {
    const years = group.map((row) => row.year!);
    const minY = Math.min(...years);
    const maxY = Math.max(...years);
    return {
      yearRange: minY === maxY ? String(minY) : `${minY}–${maxY}`,
      name: group[0].title,
      description: group[0].summary || "",
      sourceRefs: dedupeStrings(group.map((row) => row.id || row.refKey)),
    };
  });
}

function buildYearBars(evidence: ReaderEvidenceRow[]): {
  bars: TopicSlideYearBar[];
  maxCount: number;
  totalDatedPapers: number;
  peakYearLabel: string;
} {
  const counts = new Map<number, number>();
  let totalDatedPapers = 0;
  for (const row of evidence) {
    if (typeof row.year === "number" && Number.isFinite(row.year)) {
      counts.set(row.year, (counts.get(row.year) || 0) + 1);
      totalDatedPapers += 1;
    }
  }
  const years = Array.from(counts.keys()).sort((a, b) => a - b);
  if (years.length < 2) {
    return { bars: [], maxCount: 1, totalDatedPapers, peakYearLabel: "-" };
  }

  const minY = years[0];
  const maxY = years[years.length - 1];
  const span = maxY - minY + 1;
  const rawBars: Array<{ label: string; count: number }> = [];

  if (span <= 10) {
    for (let y = minY; y <= maxY; y++) {
      rawBars.push({ label: String(y), count: counts.get(y) || 0 });
    }
  } else if (years.length <= 10) {
    for (const y of years) {
      rawBars.push({ label: String(y), count: counts.get(y) || 0 });
    }
  } else {
    const bucketSize = Math.ceil(span / 9);
    for (let start = minY; start <= maxY; start += bucketSize) {
      const end = Math.min(maxY, start + bucketSize - 1);
      let total = 0;
      for (let y = start; y <= end; y++) {
        total += counts.get(y) || 0;
      }
      rawBars.push({
        label:
          start === end ? String(start) : `${start}–${String(end).slice(-2)}`,
        count: total,
      });
    }
  }

  const maxCount = Math.max(1, ...rawBars.map((bar) => bar.count));
  const peakBar = rawBars.find((bar) => bar.count === maxCount);
  return {
    bars: rawBars.map((bar) => ({
      ...bar,
      isPeak: bar.count > 0 && bar.count === maxCount,
    })),
    maxCount,
    totalDatedPapers,
    peakYearLabel: peakBar ? `${peakBar.label} (${peakBar.count})` : "-",
  };
}

function buildTaxonomyAxes(
  detail: TopicDetailProjection,
): ReaderTaxonomyAxis[] {
  if (detail.taxonomy.axes.length) {
    return detail.taxonomy.axes.filter((axis) => axis.nodes.length > 0);
  }
  if (detail.taxonomy.nodes.length) {
    return [
      {
        axisType: detail.taxonomy.fallbackAxis || "research_route",
        rationale: detail.taxonomy.fallbackRationale || "",
        nodes: detail.taxonomy.nodes,
      },
    ];
  }
  return [];
}

function taxonomyNodeWeight(node: ReaderTaxonomyNode): number {
  return (
    visualWidth(node.title) * 1.15 +
    visualWidth(node.problem) +
    visualWidth(node.mechanism || node.description) +
    visualWidth(node.strengths[0] || "") * 0.85 +
    visualWidth(node.limitations[0] || "") * 0.85 +
    55
  );
}

function coverageCardWeight(card: ReaderCoverageCard): number {
  return visualWidth(card.title) * 1.15 + visualWidth(card.body) + 48;
}

function buildMatrixTables(
  detail: TopicDetailProjection,
): TopicSlideMatrixTable[] {
  const tables: TopicSlideMatrixTable[] = [];
  const rows = detail.compare.matrixRows;
  if (!rows.length) return tables;

  const methodRows = rows.filter((row) => row.methods.length > 0);
  if (methodRows.length) {
    for (const row of methodRows) {
      const hasAp = row.methods.some((m) => m.ap && m.ap !== "-");
      const hasFps = row.methods.some((m) => m.fps && m.fps !== "-");
      const hasEpochs = row.methods.some((m) => m.epochs && m.epochs !== "-");
      const hasBackbone = row.methods.some(
        (m) => m.backbone && m.backbone !== "-",
      );
      const columns: Array<{
        key: "method" | "ap" | "fps" | "epochs" | "backbone";
        header: string;
      }> = [{ key: "method", header: "Method" }];
      if (hasAp) columns.push({ key: "ap", header: "AP" });
      if (hasFps) columns.push({ key: "fps", header: "FPS" });
      if (hasEpochs) columns.push({ key: "epochs", header: "Epochs" });
      if (hasBackbone) columns.push({ key: "backbone", header: "Backbone" });

      // Cap at 5 generous rows per slide so table cells remain >= 22px.
      const chunks = balancedPaginate(row.methods, () => 100, {
        maxPerPage: 5,
        maxPageWeight: 500,
      });
      for (const chunk of chunks) {
        tables.push({
          title: row.name,
          description: row.description,
          headers: columns.map((col) => col.header),
          rows: chunk.map((method, idx) => ({
            cells: columns.map((col) => method[col.key] || "-"),
            highlight: idx === chunk.length - 1 && chunk.length > 2,
          })),
        });
      }
    }
    return tables;
  }

  const comparisonRows = rows.filter((row) => row.comparisons.length > 0);
  if (comparisonRows.length) {
    const routes = dedupeStrings(
      comparisonRows.flatMap((row) => row.comparisons.map((c) => c.route)),
    ).slice(0, 4);
    if (routes.length) {
      const chunks = balancedPaginate(
        comparisonRows,
        (row) =>
          visualWidth(row.name) +
          row.comparisons.reduce(
            (sum, entry) => sum + visualWidth(entry.value) * 0.45,
            0,
          ) +
          45,
        { maxPerPage: 4, maxPageWeight: 520 },
      );
      for (const chunk of chunks) {
        tables.push({
          title: chunk[0].name,
          description: chunk[0].description,
          headers: ["Dimension", ...routes],
          rows: chunk.map((row) => {
            const byRoute = new Map(
              row.comparisons.map((entry) => [entry.route, entry.value]),
            );
            return {
              cells: [row.name, ...routes.map((r) => byRoute.get(r) || "-")],
            };
          }),
        });
      }
    }
  }
  return tables;
}

function collectNodeRefs(nodes: ReaderTaxonomyNode[]): string[] {
  return dedupeStrings(nodes.flatMap((node) => node.sourceRefs));
}

export function resolveSlideEvidenceRows(
  detail: TopicDetailProjection,
  refs: string[],
): ReaderEvidenceRow[] {
  const seen = new Set<string>();
  const rows: ReaderEvidenceRow[] = [];
  for (const ref of refs) {
    const match = evidenceForRef(detail.evidence, ref);
    if (!match) continue;
    const key = match.id || `${match.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(match);
  }
  return rows;
}

function buildDividerJumps(
  sectionSlides: CompiledTopicSlide[],
): TopicSlideDividerJump[] {
  const seenKinds = new Set<string>();
  const picked: CompiledTopicSlide[] = [];
  for (const slide of sectionSlides) {
    if (picked.length >= 6) break;
    if (slide.kind !== "claim" && seenKinds.has(slide.kind)) continue;
    seenKinds.add(slide.kind);
    picked.push(slide);
  }
  return picked.map((slide) => ({
    slideId: slide.id,
    label: slide.navTitle,
  }));
}

export function compileTopicSlides(
  detail: TopicDetailProjection,
): CompiledTopicSlide[] {
  const slides: CompiledTopicSlide[] = [];
  const topicTitle = detail.title || detail.topicId || "Topic Synthesis";
  const contentTopicHeading =
    visualWidth(topicTitle) > 94
      ? distillHeadlineAndLead(topicTitle, topicTitle, 64).headline
      : topicTitle;
  const timeSpan = computeTimeSpan(detail);
  const paperCount = detail.paperCount || detail.evidence.length;
  const taxonomyAxes = buildTaxonomyAxes(detail);
  const primaryRouteCount =
    detail.coverage.statRoutes ||
    String(
      taxonomyAxes[0]?.nodes.length ||
        detail.claims.length ||
        detail.compare.improvementDimensions.length ||
        "-",
    );

  // 1. Cover slide (always present; verbatim topic title at >= 54px)
  const spineItems = buildSpineItems(detail);
  const boundary = detail.overview.scopeBoundary;
  const includeText = formatScopeValue(boundary?.include);
  const excludeText = formatScopeValue(boundary?.exclude);
  const scopeSummary = [includeText, excludeText].filter(Boolean).join(" / ");
  slides.push({
    id: "slide-cover",
    kind: "cover",
    title: topicTitle,
    navTitle: abbreviateNavLabel(topicTitle, 40),
    researchArea: boundary?.researchArea || "",
    definition: detail.overview.summaryBlocks[0] || "",
    scopeSummary,
    paperCount,
    timeSpan,
    coverageVerdict:
      detail.coverage.statVerdict || detail.coverageVerdict || "",
    language: detail.language || "auto",
    spineItems,
    sourceRefs: dedupeStrings(
      spineItems.map((item) => item.paperRef || "").filter(Boolean),
    ),
  });

  // 2. Executive Metrics & Key Takeaways (large-font budget: 2-3 items/slide)
  const takeaways = detail.overview.takeaways;
  const secondarySummary = detail.overview.summaryBlocks.slice(1).join(" ");
  if (takeaways.length || secondarySummary) {
    const kpis: TopicSlideKpiItem[] = [
      {
        labelKey: "synthesis-stat-papers",
        value: detail.coverage.statPapers || String(paperCount),
        emphasis: true,
      },
      {
        labelKey: "synthesis-stat-time-span",
        value: timeSpan,
      },
      {
        labelKey: "synthesis-stat-routes",
        value: primaryRouteCount,
      },
      {
        labelKey: "synthesis-coverage-verdict",
        value: detail.coverage.statVerdict || detail.coverageVerdict || "-",
      },
    ];

    if (takeaways.length) {
      const avgTakeawayW =
        takeaways.reduce((s, item) => s + visualWidth(item), 0) /
        takeaways.length;
      const takeawayChunks = balancedPaginate(
        takeaways,
        (item) => visualWidth(item) + 42,
        {
          maxPerPage: avgTakeawayW <= 145 ? 3 : 2,
          maxPageWeight: 580,
          firstPageMaxItems:
            takeaways.length <= 3 && avgTakeawayW <= 125 ? 3 : 2,
          firstPageMaxWeight: 460,
        },
      );
      let offset = 0;
      takeawayChunks.forEach((chunk, idx) => {
        slides.push({
          id: idx === 0 ? "slide-metrics" : `slide-metrics-${idx + 1}`,
          kind: "metrics",
          title: contentTopicHeading,
          navTitle: abbreviateNavLabel(contentTopicHeading, 38),
          kpis: idx === 0 ? kpis : [],
          takeaways: chunk,
          summaryNote: "",
          startIndex: offset,
          pageIndex: idx,
          totalPages: takeawayChunks.length,
          sourceRefs: [],
        });
        offset += chunk.length;
      });
    } else {
      const summaryChunks = splitLongParagraphBySentences(
        secondarySummary,
        820,
      );
      summaryChunks.forEach((chunkText, idx) => {
        slides.push({
          id: idx === 0 ? "slide-metrics" : `slide-metrics-${idx + 1}`,
          kind: "metrics",
          title: contentTopicHeading,
          navTitle: abbreviateNavLabel(contentTopicHeading, 38),
          kpis: idx === 0 ? kpis : [],
          takeaways: [],
          summaryNote: chunkText,
          startIndex: 0,
          pageIndex: idx,
          totalPages: summaryChunks.length,
          sourceRefs: [],
        });
      });
    }
  }

  // Landscape slides (Taxonomy + Timeline)
  const landscapeSlides: CompiledTopicSlide[] = [];
  if (taxonomyAxes.length) {
    const fallbackTitle =
      taxonomyAxes[0]?.nodes
        .map((node) => node.title)
        .slice(0, 3)
        .join(" · ") || contentTopicHeading;
    const taxHeader = distillHeadlineAndLead(
      detail.taxonomy.summaryText,
      fallbackTitle,
      62,
    );

    // Pre-balance each axis's nodes for 22-30px typography:
    // default 2 branches/slide; single heavy branch gets a dedicated 2-col
    // showcase slide; 3 columns only when every node is concise.
    const perAxisChunks = taxonomyAxes.map((axis) => {
      const weights = axis.nodes.map(taxonomyNodeWeight);
      const maxNodeW = Math.max(0, ...weights);
      const avgNodeW =
        weights.reduce((sum, w) => sum + w, 0) / Math.max(1, weights.length);
      const allowThree = maxNodeW <= 205 && avgNodeW <= 175;
      const chunks = balancedPaginate(axis.nodes, taxonomyNodeWeight, {
        maxPerPage: allowThree ? 3 : 2,
        maxPageWeight: allowThree ? 520 : 540,
      });
      const starts: number[] = [];
      let acc = 0;
      for (const chunk of chunks) {
        starts.push(acc);
        acc += chunk.length;
      }
      return { axis, chunks, starts };
    });

    const totalPages = Math.max(
      1,
      ...perAxisChunks.map((entry) => entry.chunks.length),
    );
    for (let page = 0; page < totalPages; page++) {
      const pageAxes: TopicSlideTaxonomyAxisPage[] = [];
      for (const entry of perAxisChunks) {
        const nodes = entry.chunks[page];
        if (!nodes || !nodes.length) continue;
        pageAxes.push({
          axisType: entry.axis.axisType,
          rationale: entry.axis.rationale,
          nodes,
          startIndex: entry.starts[page] || 0,
          totalAxisNodes: entry.axis.nodes.length,
        });
      }
      if (!pageAxes.length) continue;
      const pageNodes = pageAxes.flatMap((axis) => axis.nodes);
      landscapeSlides.push({
        id: page === 0 ? "slide-taxonomy" : `slide-taxonomy-${page + 1}`,
        kind: "taxonomy",
        partKey: "landscape",
        title: taxHeader.headline,
        lead: page === 0 ? taxHeader.lead : "",
        navTitle: abbreviateNavLabel(taxHeader.headline, 38),
        summaryText: detail.taxonomy.summaryText,
        axes: pageAxes,
        pageIndex: page,
        totalPages,
        sourceRefs: collectNodeRefs(pageNodes),
      });
    }
  }

  const timelinePhases = buildTimelinePhases(detail);
  const {
    bars: yearBars,
    maxCount: maxBarCount,
    totalDatedPapers,
    peakYearLabel,
  } = buildYearBars(detail.evidence);
  if (timelinePhases.length || yearBars.length >= 2) {
    const tlFallback =
      timeSpan !== "-"
        ? `${timeSpan} · ${contentTopicHeading}`
        : contentTopicHeading;
    const tlHeader = distillHeadlineAndLead(
      detail.timeline.summaryText,
      tlFallback,
      62,
    );
    const hasChart = yearBars.length >= 2;
    const phaseWeights = timelinePhases.map(
      (phase) => visualWidth(phase.name) + visualWidth(phase.description) + 42,
    );
    const totalPhaseW = phaseWeights.reduce((sum, w) => sum + w, 0);
    const maxPhaseW = Math.max(0, ...phaseWeights);

    if (timelinePhases.length === 0 && hasChart) {
      landscapeSlides.push({
        id: "slide-timeline",
        kind: "timeline",
        variant: "chart",
        partKey: "landscape",
        title: tlHeader.headline,
        lead: tlHeader.lead,
        navTitle: abbreviateNavLabel(tlHeader.headline, 38),
        summaryText: detail.timeline.summaryText,
        phases: [],
        yearBars,
        maxBarCount,
        timeSpan,
        totalDatedPapers,
        peakYearLabel,
        startIndex: 0,
        pageIndex: 0,
        totalPages: 1,
        sourceRefs: [],
      });
    } else if (
      timelinePhases.length <= 3 &&
      totalPhaseW <= 420 &&
      maxPhaseW <= 165 &&
      hasChart
    ) {
      landscapeSlides.push({
        id: "slide-timeline",
        kind: "timeline",
        variant: "combined",
        partKey: "landscape",
        title: tlHeader.headline,
        lead: tlHeader.lead,
        navTitle: abbreviateNavLabel(tlHeader.headline, 38),
        summaryText: detail.timeline.summaryText,
        phases: timelinePhases,
        yearBars,
        maxBarCount,
        timeSpan,
        totalDatedPapers,
        peakYearLabel,
        startIndex: 0,
        pageIndex: 0,
        totalPages: 1,
        sourceRefs: dedupeStrings(
          timelinePhases.flatMap((phase) => phase.sourceRefs),
        ),
      });
    } else {
      // Split phases into spacious full-height slides (3-4 short or 2-3 rich),
      // and give the annual distribution chart its own crisp data-viz slide.
      const phaseChunks = balancedPaginate(
        timelinePhases,
        (phase) =>
          visualWidth(phase.name) + visualWidth(phase.description) + 42,
        {
          maxPerPage: maxPhaseW <= 155 ? 4 : 3,
          maxPageWeight: 540,
        },
      );
      const totalTlPages = phaseChunks.length + (hasChart ? 1 : 0);
      let phaseOffset = 0;
      phaseChunks.forEach((phases, pageIndex) => {
        landscapeSlides.push({
          id:
            pageIndex === 0
              ? "slide-timeline"
              : `slide-timeline-${pageIndex + 1}`,
          kind: "timeline",
          variant: "phases",
          partKey: "landscape",
          title: tlHeader.headline,
          lead: pageIndex === 0 ? tlHeader.lead : "",
          navTitle: abbreviateNavLabel(tlHeader.headline, 38),
          summaryText: detail.timeline.summaryText,
          phases,
          yearBars: [],
          maxBarCount,
          timeSpan,
          totalDatedPapers,
          peakYearLabel,
          startIndex: phaseOffset,
          pageIndex,
          totalPages: totalTlPages,
          sourceRefs: dedupeStrings(
            phases.flatMap((phase) => phase.sourceRefs),
          ),
        });
        phaseOffset += phases.length;
      });
      if (hasChart) {
        landscapeSlides.push({
          id: `slide-timeline-chart`,
          kind: "timeline",
          variant: "chart",
          partKey: "landscape",
          title: tlHeader.headline,
          lead: "",
          navTitle: abbreviateNavLabel(tlHeader.headline, 38),
          summaryText: detail.timeline.summaryText,
          phases: [],
          yearBars,
          maxBarCount,
          timeSpan,
          totalDatedPapers,
          peakYearLabel,
          startIndex: phaseOffset,
          pageIndex: phaseChunks.length,
          totalPages: totalTlPages,
          sourceRefs: dedupeStrings(
            detail.evidence.map((row) => row.id || row.refKey),
          ),
        });
      }
    }
  }

  // Synthesis slides (Claims + Compare + Future + Outline)
  const synthesisSlides: CompiledTopicSlide[] = [];
  detail.claims.forEach((claim, index) => {
    const resolvedCount = resolveSlideEvidenceRows(
      detail,
      claim.sourceRefs,
    ).length;
    const scopeText = [claim.scope, claim.applicability]
      .filter(Boolean)
      .join(" · ");
    const rawClaimTitle = claim.text || claim.id || `Claim ${index + 1}`;
    // Keep slide header at 42-48px (1-2 lines). If the raw claim statement is
    // longer than ~2 lines, distill a punchy headline and promote the complete
    // verbatim statement into the 26px focus callout in the body.
    const needsDistill = visualWidth(rawClaimTitle) > 96;
    const distilledClaim = needsDistill
      ? distillHeadlineAndLead(rawClaimTitle, rawClaimTitle, 64)
      : { headline: rawClaimTitle, lead: "" };
    const fullStatement = needsDistill ? rawClaimTitle : "";

    synthesisSlides.push({
      id: `slide-claim-${index + 1}`,
      kind: "claim",
      partKey: "synthesis",
      title: distilledClaim.headline,
      navTitle: abbreviateNavLabel(distilledClaim.headline, 38),
      claim,
      fullStatement,
      claimIndex: index,
      claimTotal: detail.claims.length,
      layout: solveClaimLayout({
        fullStatement,
        rationale: claim.rationale,
        scopeText,
        limitations: claim.limitations || "",
        evidenceCount: resolvedCount,
      }),
      sourceRefs: dedupeStrings(claim.sourceRefs),
    });
  });

  if (detail.compare.improvementDimensions.length) {
    const impFallback = detail.compare.improvementDimensions
      .map((d) => d.title)
      .slice(0, 2)
      .join(" · ");
    const impHeader = distillHeadlineAndLead(
      detail.compare.improvementSummary,
      impFallback || contentTopicHeading,
      62,
    );
    const dimWeights = detail.compare.improvementDimensions.map(
      (dim) =>
        visualWidth(dim.title) * 1.1 +
        visualWidth(dim.analysis) +
        visualWidth(dim.trajectory) * 0.85 +
        50,
    );
    const maxDimW = Math.max(0, ...dimWeights);
    const avgDimW =
      dimWeights.reduce((sum, w) => sum + w, 0) /
      Math.max(1, dimWeights.length);
    const allowThree = maxDimW <= 205 && avgDimW <= 175;
    const dimChunks = balancedPaginate(
      detail.compare.improvementDimensions,
      (dim) =>
        visualWidth(dim.title) * 1.1 +
        visualWidth(dim.analysis) +
        visualWidth(dim.trajectory) * 0.85 +
        50,
      {
        maxPerPage: allowThree ? 3 : 2,
        maxPageWeight: 560,
      },
    );
    let dimOffset = 0;
    dimChunks.forEach((dimensions, pageIndex) => {
      synthesisSlides.push({
        id:
          pageIndex === 0
            ? "slide-improvements"
            : `slide-improvements-${pageIndex + 1}`,
        kind: "improvements",
        partKey: "synthesis",
        title: impHeader.headline,
        lead: pageIndex === 0 ? impHeader.lead : "",
        navTitle: abbreviateNavLabel(impHeader.headline, 38),
        summaryText: detail.compare.improvementSummary,
        dimensions,
        startIndex: dimOffset,
        pageIndex,
        totalPages: dimChunks.length,
        sourceRefs: dedupeStrings(
          dimensions.flatMap((dimension) => dimension.sourceRefs),
        ),
      });
      dimOffset += dimensions.length;
    });
  }

  const matrixTables = buildMatrixTables(detail);
  matrixTables.forEach((table, pageIndex) => {
    const matHeader = distillHeadlineAndLead(
      table.title,
      contentTopicHeading,
      66,
    );
    synthesisSlides.push({
      id: pageIndex === 0 ? "slide-matrix" : `slide-matrix-${pageIndex + 1}`,
      kind: "matrix",
      partKey: "synthesis",
      title: matHeader.headline,
      lead: matHeader.lead,
      navTitle: abbreviateNavLabel(matHeader.headline, 38),
      table,
      pageIndex,
      totalPages: matrixTables.length,
      sourceRefs: [],
    });
  });

  if (detail.compare.debates.length) {
    // 2 full-width horizontal debate rows per slide (1 when ultra-long).
    const debateChunks = balancedPaginate(
      detail.compare.debates,
      (debate) =>
        visualWidth(debate.title) * 1.15 + visualWidth(debate.text) + 55,
      { maxPerPage: 2, maxPageWeight: 540 },
    );
    let debateOffset = 0;
    debateChunks.forEach((debates, pageIndex) => {
      const rawTitle = debates[0]?.title || contentTopicHeading;
      const distilled = distillHeadlineAndLead(
        rawTitle,
        contentTopicHeading,
        64,
      );
      synthesisSlides.push({
        id:
          pageIndex === 0 ? "slide-debates" : `slide-debates-${pageIndex + 1}`,
        kind: "debates",
        partKey: "synthesis",
        title: distilled.headline,
        navTitle: abbreviateNavLabel(distilled.headline, 38),
        debates,
        startIndex: debateOffset,
        pageIndex,
        totalPages: debateChunks.length,
        sourceRefs: dedupeStrings(debates.flatMap((d) => d.sourceRefs)),
      });
      debateOffset += debates.length;
    });
  }

  if (detail.futureDirections.length) {
    // 2 full-width horizontal limitation -> future rows per slide (1 when ultra-long).
    const futureChunks = balancedPaginate(
      detail.futureDirections,
      (dir) =>
        visualWidth(dir.title) +
        visualWidth(dir.limitation || dir.rationale) +
        visualWidth(dir.future) +
        55,
      { maxPerPage: 2, maxPageWeight: 540 },
    );
    let futureOffset = 0;
    futureChunks.forEach((directions, pageIndex) => {
      const rawTitle = directions[0]?.title || contentTopicHeading;
      const distilled = distillHeadlineAndLead(
        rawTitle,
        contentTopicHeading,
        64,
      );
      synthesisSlides.push({
        id: pageIndex === 0 ? "slide-future" : `slide-future-${pageIndex + 1}`,
        kind: "future",
        partKey: "synthesis",
        title: distilled.headline,
        navTitle: abbreviateNavLabel(distilled.headline, 38),
        directions,
        startIndex: futureOffset,
        pageIndex,
        totalPages: futureChunks.length,
        sourceRefs: dedupeStrings(directions.flatMap((d) => d.sourceRefs)),
      });
      futureOffset += directions.length;
    });
  }

  if (
    detail.overview.outlineStrategies.length ||
    detail.overview.outlineImportance
  ) {
    const strategies = detail.overview.outlineStrategies;
    const recommended = strategies.find((s) => s.recommended) || strategies[0];
    const rawOutlineTitle = recommended?.title || contentTopicHeading;
    const outlineHeader = distillHeadlineAndLead(
      rawOutlineTitle,
      contentTopicHeading,
      64,
    );

    if (strategies.length) {
      // Paginate each strategy's section plan so no slide ever exceeds 2 rows
      // of large-font step cards (max 4-6 steps per page).
      const perStrategyPages = strategies.map((strategy) => {
        const plan = strategy.sectionPlan || [];
        if (!plan.length) {
          return {
            strategy,
            pages: [
              {
                strategy,
                steps: [],
                startIndex: 0,
                totalSteps: 0,
                showBanner: true,
                showFooterMeta: true,
              } as TopicSlideOutlineStrategyPage,
            ],
          };
        }
        const maxStepW = Math.max(0, ...plan.map((s) => visualWidth(s)));
        const avgStepW =
          plan.reduce((sum, s) => sum + visualWidth(s), 0) / plan.length;
        const allowSix = maxStepW <= 72 && avgStepW <= 56;
        const stepChunks = balancedPaginate(
          plan,
          (step) => visualWidth(step) + 28,
          {
            maxPerPage: allowSix ? 6 : 4,
            maxPageWeight: allowSix ? 460 : 420,
            firstPageMaxItems: allowSix ? 6 : 4,
            firstPageMaxWeight: allowSix ? 400 : 360,
          },
        );
        let offset = 0;
        const pages: TopicSlideOutlineStrategyPage[] = stepChunks.map(
          (steps, idx) => {
            const entry: TopicSlideOutlineStrategyPage = {
              strategy,
              steps,
              startIndex: offset,
              totalSteps: plan.length,
              showBanner: idx === 0,
              showFooterMeta: idx === stepChunks.length - 1,
            };
            offset += steps.length;
            return entry;
          },
        );
        return { strategy, pages };
      });

      const totalOutlinePages = Math.max(
        1,
        ...perStrategyPages.map((entry) => entry.pages.length),
      );

      for (let page = 0; page < totalOutlinePages; page++) {
        const pageStrategies: TopicSlideOutlineStrategyPage[] = [];
        for (const entry of perStrategyPages) {
          const slice = entry.pages[page];
          if (slice) pageStrategies.push(slice);
        }
        if (!pageStrategies.length) continue;
        synthesisSlides.push({
          id: page === 0 ? "slide-outline" : `slide-outline-${page + 1}`,
          kind: "outline",
          partKey: "synthesis",
          title: outlineHeader.headline,
          navTitle: abbreviateNavLabel(outlineHeader.headline, 38),
          importance: page === 0 ? detail.overview.outlineImportance : "",
          strategies: pageStrategies,
          pageIndex: page,
          totalPages: totalOutlinePages,
          sourceRefs: dedupeStrings(
            pageStrategies.flatMap((s) => s.strategy.sourceRefs),
          ),
        });
      }
    } else {
      synthesisSlides.push({
        id: "slide-outline",
        kind: "outline",
        partKey: "synthesis",
        title: outlineHeader.headline,
        navTitle: abbreviateNavLabel(outlineHeader.headline, 38),
        importance: detail.overview.outlineImportance,
        strategies: [],
        pageIndex: 0,
        totalPages: 1,
        sourceRefs: [],
      });
    }
  }

  // Section dividers when there is enough narrative density
  const useDividers = landscapeSlides.length > 0 && synthesisSlides.length >= 2;
  if (useDividers) {
    const divSub = distillHeadlineAndLead(
      detail.taxonomy.summaryText || detail.timeline.summaryText || topicTitle,
      topicTitle,
      110,
    ).headline;
    slides.push({
      id: "slide-divider-landscape",
      kind: "divider",
      partNumber: "I",
      partKey: "landscape",
      title: "Part I",
      navTitle: "Part I",
      subtitle: divSub,
      jumps: buildDividerJumps(landscapeSlides),
      sourceRefs: dedupeStrings(landscapeSlides.flatMap((s) => s.sourceRefs)),
    });
  }
  slides.push(...landscapeSlides);

  if (useDividers) {
    const divSub = distillHeadlineAndLead(
      detail.claims[0]?.text || detail.compare.improvementSummary || topicTitle,
      topicTitle,
      110,
    ).headline;
    slides.push({
      id: "slide-divider-synthesis",
      kind: "divider",
      partNumber: "II",
      partKey: "synthesis",
      title: "Part II",
      navTitle: "Part II",
      subtitle: divSub,
      jumps: buildDividerJumps(synthesisSlides),
      sourceRefs: dedupeStrings(synthesisSlides.flatMap((s) => s.sourceRefs)),
    });
  }
  slides.push(...synthesisSlides);

  // Closing Coverage & Collection Roadmap slides (zero caveats/directions dropped)
  const hasCoverage = Boolean(
    detail.coverage.verdict ||
    detail.coverage.reason ||
    detail.coverage.caveats.length ||
    detail.coverage.directions.length ||
    detail.coverage.externalContextSummary ||
    detail.report.body ||
    detail.discovery.candidates.length ||
    detail.discovery.rejectedCandidates.length,
  );
  if (hasCoverage) {
    const allRefs = dedupeStrings(
      detail.evidence.map((row) => row.id || row.refKey),
    );
    const verdict = detail.coverage.verdict || detail.coverageVerdict;
    const reason = detail.coverage.reason;
    const externalContextSummary = detail.coverage.externalContextSummary;
    const caveats = detail.coverage.caveats;
    const directions = detail.coverage.directions;
    const hasReport = Boolean(detail.report.body);
    const candidateCount =
      detail.discovery.candidateCount || detail.discovery.candidates.length;

    const covHeader = distillHeadlineAndLead(reason, contentTopicHeading, 62);
    // Avoid duplicating a short coverage reason verbatim in both title and body.
    const showReasonInBody = Boolean(reason && covHeader.lead);

    const summaryWeight =
      visualWidth(showReasonInBody ? reason : "") +
      visualWidth(externalContextSummary);
    const fitsCombined =
      caveats.length <= 2 && directions.length <= 2 && summaryWeight <= 260;

    if (fitsCombined) {
      slides.push({
        id: "slide-coverage",
        kind: "coverage",
        variant: "combined",
        title: covHeader.headline,
        navTitle: abbreviateNavLabel(covHeader.headline, 38),
        verdict,
        reason,
        showReasonInBody,
        externalContextSummary,
        caveats,
        caveatStartIndex: 0,
        directions,
        directionStartIndex: 0,
        hasReport,
        candidateCount,
        showClosingActions: true,
        pageIndex: 0,
        totalPages: 1,
        sourceRefs: allRefs,
      });
    } else {
      const caveatWeights = caveats.map(coverageCardWeight);
      const maxCavW = Math.max(0, ...caveatWeights);
      const avgCavW =
        caveatWeights.reduce((s, w) => s + w, 0) / Math.max(1, caveats.length);
      const allowThreeCav = maxCavW <= 185 && avgCavW <= 155;
      const caveatPages = caveats.length
        ? balancedPaginate(caveats, coverageCardWeight, {
            maxPerPage: allowThreeCav ? 3 : 2,
            maxPageWeight: 540,
          })
        : [];

      const dirWeights = directions.map(coverageCardWeight);
      const maxDirW = Math.max(0, ...dirWeights);
      const avgDirW =
        dirWeights.reduce((s, w) => s + w, 0) / Math.max(1, directions.length);
      const allowThreeDir = maxDirW <= 185 && avgDirW <= 155;
      const directionPages = directions.length
        ? balancedPaginate(directions, coverageCardWeight, {
            maxPerPage: allowThreeDir ? 3 : 2,
            maxPageWeight: 540,
          })
        : [];

      const coverageSlides: Array<
        Extract<CompiledTopicSlide, { kind: "coverage" }>
      > = [];

      // Split extreme 550+ CJK char coverage reasons across diagnosis slides
      // so body text stays >= 24px without truncation or font shrinking.
      const reasonChunks =
        showReasonInBody && reason
          ? splitLongParagraphBySentences(reason, 900)
          : [""];
      const extChunks = externalContextSummary
        ? splitLongParagraphBySentences(externalContextSummary, 850)
        : [];

      const canPairCaveatsOnDiag =
        reasonChunks.length === 1 &&
        extChunks.length <= 1 &&
        summaryWeight <= 300 &&
        caveatPages.length === 1 &&
        caveatPages[0].length <= 2;

      reasonChunks.forEach((reasonPart, rIdx) => {
        const isLastReason = rIdx === reasonChunks.length - 1;
        const attachExt =
          isLastReason &&
          extChunks.length === 1 &&
          visualWidth(reasonPart) + visualWidth(extChunks[0]) <= 1050;
        coverageSlides.push({
          id: rIdx === 0 ? "slide-coverage" : `slide-coverage-diag-${rIdx + 1}`,
          kind: "coverage",
          variant: "diagnosis",
          title: covHeader.headline,
          navTitle: abbreviateNavLabel(covHeader.headline, 38),
          verdict,
          reason: reasonPart,
          showReasonInBody: Boolean(reasonPart),
          externalContextSummary: attachExt ? extChunks[0] : "",
          caveats: rIdx === 0 && canPairCaveatsOnDiag ? caveatPages[0] : [],
          caveatStartIndex: 0,
          directions: [],
          directionStartIndex: 0,
          hasReport,
          candidateCount,
          showClosingActions: false,
          pageIndex: coverageSlides.length,
          totalPages: 1,
          sourceRefs: allRefs,
        });
        if (isLastReason && !attachExt && extChunks.length > 0) {
          extChunks.forEach((extPart, eIdx) => {
            coverageSlides.push({
              id: `slide-coverage-ext-${eIdx + 1}`,
              kind: "coverage",
              variant: "diagnosis",
              title: covHeader.headline,
              navTitle: abbreviateNavLabel(covHeader.headline, 38),
              verdict,
              reason: "",
              showReasonInBody: false,
              externalContextSummary: extPart,
              caveats: [],
              caveatStartIndex: 0,
              directions: [],
              directionStartIndex: 0,
              hasReport,
              candidateCount,
              showClosingActions: false,
              pageIndex: coverageSlides.length,
              totalPages: 1,
              sourceRefs: allRefs,
            });
          });
        }
      });

      // Caveats slides (unless already cleanly paired on diagnosis slide)
      const startCaveatBatch = canPairCaveatsOnDiag ? 1 : 0;
      let caveatOffset = canPairCaveatsOnDiag ? caveatPages[0].length : 0;
      for (let i = startCaveatBatch; i < caveatPages.length; i++) {
        coverageSlides.push({
          id:
            i === 0 && !canPairCaveatsOnDiag
              ? "slide-coverage-caveats"
              : `slide-coverage-caveats-${i + 1}`,
          kind: "coverage",
          variant: "caveats",
          title: covHeader.headline,
          navTitle: abbreviateNavLabel(covHeader.headline, 38),
          verdict,
          reason: "",
          showReasonInBody: false,
          externalContextSummary: "",
          caveats: caveatPages[i],
          caveatStartIndex: caveatOffset,
          directions: [],
          directionStartIndex: 0,
          hasReport,
          candidateCount,
          showClosingActions: false,
          pageIndex: coverageSlides.length,
          totalPages: 1,
          sourceRefs: allRefs,
        });
        caveatOffset += caveatPages[i].length;
      }

      // Suggested collection direction roadmap slides
      let dirOffset = 0;
      directionPages.forEach((dirChunk, idx) => {
        const dirHeadline = distillHeadlineAndLead(
          dirChunk[0]?.title || contentTopicHeading,
          contentTopicHeading,
          62,
        ).headline;
        coverageSlides.push({
          id:
            idx === 0
              ? "slide-coverage-roadmap"
              : `slide-coverage-roadmap-${idx + 1}`,
          kind: "coverage",
          variant: "roadmap",
          title: dirHeadline,
          navTitle: abbreviateNavLabel(dirHeadline, 38),
          verdict,
          reason: "",
          showReasonInBody: false,
          externalContextSummary: "",
          caveats: [],
          caveatStartIndex: 0,
          directions: dirChunk,
          directionStartIndex: dirOffset,
          hasReport,
          candidateCount,
          showClosingActions: false,
          pageIndex: coverageSlides.length,
          totalPages: 1,
          sourceRefs: allRefs,
        });
        dirOffset += dirChunk.length;
      });

      const totalCovPages = coverageSlides.length;
      coverageSlides.forEach((slide, idx) => {
        slide.pageIndex = idx;
        slide.totalPages = totalCovPages;
        slide.showClosingActions = idx === totalCovPages - 1;
      });
      slides.push(...coverageSlides);
    }
  }

  return slides;
}
