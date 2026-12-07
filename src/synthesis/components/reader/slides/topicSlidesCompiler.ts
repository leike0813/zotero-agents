// Pure dynamic slide compiler for TopicDetailProjection.
// Consumes the existing structured Topic protocol with zero schema changes and
// splits arbitrary topics into fixed-frame 16:9 presentation slides, skipping
// absent sections and bounding card density per slide to prevent overflow.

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

type CompiledTopicSlideBase = {
  id: string;
  kind: TopicSlideKind;
  title: string;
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
      axes: ReaderTaxonomyAxis[];
      pageIndex: number;
      totalPages: number;
      pageSize: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "timeline";
      summaryText: string;
      phases: TopicSlideTimelinePhase[];
      yearBars: TopicSlideYearBar[];
      maxBarCount: number;
    })
  | (CompiledTopicSlideBase & {
      kind: "claim";
      claim: ReaderClaim;
      claimIndex: number;
      claimTotal: number;
      variant: "contrast" | "stack" | "pillars";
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
      strategies: ReaderOutlineStrategy[];
    })
  | (CompiledTopicSlideBase & {
      kind: "coverage";
      verdict: string;
      reason: string;
      externalContextSummary: string;
      caveats: ReaderCoverageCard[];
      directions: ReaderCoverageCard[];
      hasReport: boolean;
      candidateCount: number;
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

function chunkArray<T>(items: T[], size: number): T[][] {
  if (!items.length) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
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
  if (detail.timeline.events.length) {
    const sorted = [...detail.timeline.events].sort((a, b) => a.year - b.year);
    const step =
      sorted.length <= 5 ? 1 : Math.max(1, Math.floor((sorted.length - 1) / 4));
    const picked: ReaderTimelineEvent[] = [];
    for (let i = 0; i < sorted.length && picked.length < 5; i += step) {
      picked.push(sorted[i]);
    }
    if (
      sorted.length > 5 &&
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
  return pool.slice(0, 5).map((row) => ({
    yearText: row.yearText || row.code,
    title: row.title,
    subtitle: row.summary || row.status || row.refKey,
    paperRef: row.id || row.refKey,
  }));
}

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
      const entries = Array.from(grouped.entries()).slice(0, 5);
      return entries.map(([name, bucket]) => {
        const minY = Math.min(...bucket.years);
        const maxY = Math.max(...bucket.years);
        const lead = bucket.events[0];
        return {
          yearRange: minY === maxY ? String(minY) : `${minY}–${maxY}`,
          name,
          description:
            bucket.events.length > 1
              ? bucket.events
                  .slice(0, 2)
                  .map((entry) => entry.title)
                  .join(" · ")
              : lead.description || lead.title,
          sourceRefs: dedupeStrings(bucket.refs),
        };
      });
    }

    if (events.length <= 5) {
      return events.map((event) => ({
        yearRange: String(event.year),
        name: event.title,
        description: event.description || event.historicalRole || "",
        sourceRefs: dedupeStrings(event.sourceRefs),
      }));
    }

    const bucketCount = 5;
    const chunkSize = Math.ceil(events.length / bucketCount);
    return chunkArray(events, chunkSize)
      .slice(0, 5)
      .map((group) => {
        const minY = Math.min(...group.map((entry) => entry.year));
        const maxY = Math.max(...group.map((entry) => entry.year));
        return {
          yearRange: minY === maxY ? String(minY) : `${minY}–${maxY}`,
          name: group[0].title,
          description: group
            .slice(0, 2)
            .map((entry) => entry.description || entry.title)
            .join(" "),
          sourceRefs: dedupeStrings(group.flatMap((entry) => entry.sourceRefs)),
        };
      });
  }

  const dated = detail.evidence
    .filter((row) => typeof row.year === "number" && Number.isFinite(row.year))
    .sort((a, b) => (a.year || 0) - (b.year || 0));
  if (!dated.length) return [];
  const chunkSize = Math.max(1, Math.ceil(dated.length / 5));
  return chunkArray(dated, chunkSize)
    .slice(0, 5)
    .map((group) => {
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
} {
  const counts = new Map<number, number>();
  for (const row of evidence) {
    if (typeof row.year === "number" && Number.isFinite(row.year)) {
      counts.set(row.year, (counts.get(row.year) || 0) + 1);
    }
  }
  const years = Array.from(counts.keys()).sort((a, b) => a - b);
  if (!years.length) return { bars: [], maxCount: 1 };

  const minY = years[0];
  const maxY = years[years.length - 1];
  const span = maxY - minY + 1;
  const rawBars: Array<{ label: string; count: number }> = [];

  if (span <= 10) {
    for (let y = minY; y <= maxY; y++) {
      rawBars.push({ label: String(y), count: counts.get(y) || 0 });
    }
  } else if (years.length <= 12) {
    for (const y of years) {
      rawBars.push({ label: String(y), count: counts.get(y) || 0 });
    }
  } else {
    const bucketSize = Math.ceil(span / 10);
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
  return {
    bars: rawBars.map((bar) => ({
      ...bar,
      isPeak: bar.count > 0 && bar.count === maxCount,
    })),
    maxCount,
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

function buildMatrixTables(
  detail: TopicDetailProjection,
): TopicSlideMatrixTable[] {
  const tables: TopicSlideMatrixTable[] = [];
  const rows = detail.compare.matrixRows;
  if (!rows.length) return tables;

  // Case 1: Benchmark method tables (rows with methods[])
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

      for (const chunk of chunkArray(row.methods, 7)) {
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

  // Case 2: Route comparison matrix (rows with comparisons[])
  const comparisonRows = rows.filter((row) => row.comparisons.length > 0);
  if (comparisonRows.length) {
    const routes = dedupeStrings(
      comparisonRows.flatMap((row) => row.comparisons.map((c) => c.route)),
    ).slice(0, 5);
    if (routes.length) {
      for (const chunk of chunkArray(comparisonRows, 6)) {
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

function claimVariantFor(claim: ReaderClaim): "contrast" | "stack" | "pillars" {
  const count = claim.sourceRefs.length;
  if (count <= 2) return "contrast";
  if (count >= 6) return "pillars";
  return "stack";
}

function collectTaxonomyRefs(axes: ReaderTaxonomyAxis[]): string[] {
  return dedupeStrings(
    axes.flatMap((axis) => axis.nodes.flatMap((node) => node.sourceRefs)),
  );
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

export function compileTopicSlides(
  detail: TopicDetailProjection,
): CompiledTopicSlide[] {
  const slides: CompiledTopicSlide[] = [];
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

  // 1. Cover slide (always present)
  const spineItems = buildSpineItems(detail);
  const boundary = detail.overview.scopeBoundary;
  const includeText = formatScopeValue(boundary?.include);
  const excludeText = formatScopeValue(boundary?.exclude);
  const scopeSummary = [includeText, excludeText].filter(Boolean).join(" / ");
  slides.push({
    id: "slide-cover",
    kind: "cover",
    title: detail.title || detail.topicId || "Topic Synthesis",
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

  // 2. Executive Metrics & Key Takeaways
  const takeaways = detail.overview.takeaways;
  const secondarySummary = detail.overview.summaryBlocks.slice(1).join(" ");
  if (takeaways.length || secondarySummary) {
    const takeawayChunks = takeaways.length ? chunkArray(takeaways, 4) : [[]];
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
    takeawayChunks.forEach((chunk, idx) => {
      slides.push({
        id: idx === 0 ? "slide-metrics" : `slide-metrics-${idx + 1}`,
        kind: "metrics",
        title: detail.title || detail.topicId || "Overview",
        kpis: idx === 0 ? kpis : [],
        takeaways: chunk,
        summaryNote: idx === 0 ? secondarySummary : "",
        pageIndex: idx,
        totalPages: takeawayChunks.length,
        sourceRefs: [],
      });
    });
  }

  // Landscape slides (Taxonomy + Timeline)
  const landscapeSlides: CompiledTopicSlide[] = [];
  if (taxonomyAxes.length) {
    const maxNodes = Math.max(...taxonomyAxes.map((axis) => axis.nodes.length));
    const pageSize = 4;
    const totalPages = Math.max(1, Math.ceil(maxNodes / pageSize));
    for (let page = 0; page < totalPages; page++) {
      const pageNodes = taxonomyAxes.flatMap((axis) =>
        axis.nodes.slice(page * pageSize, (page + 1) * pageSize),
      );
      landscapeSlides.push({
        id: page === 0 ? "slide-taxonomy" : `slide-taxonomy-${page + 1}`,
        kind: "taxonomy",
        partKey: "landscape",
        title:
          detail.taxonomy.summaryText ||
          taxonomyAxes[0]?.nodes
            .map((node) => node.title)
            .slice(0, 3)
            .join(" · ") ||
          detail.title,
        summaryText: detail.taxonomy.summaryText,
        axes: taxonomyAxes,
        pageIndex: page,
        totalPages,
        pageSize,
        sourceRefs:
          totalPages === 1
            ? collectTaxonomyRefs(taxonomyAxes)
            : collectNodeRefs(pageNodes),
      });
    }
  }

  const timelinePhases = buildTimelinePhases(detail);
  const { bars: yearBars, maxCount: maxBarCount } = buildYearBars(
    detail.evidence,
  );
  if (timelinePhases.length || yearBars.length >= 2) {
    landscapeSlides.push({
      id: "slide-timeline",
      kind: "timeline",
      partKey: "landscape",
      title:
        detail.timeline.summaryText ||
        (timeSpan !== "-" ? `${timeSpan} · ${detail.title}` : detail.title),
      summaryText: detail.timeline.summaryText,
      phases: timelinePhases,
      yearBars,
      maxBarCount,
      sourceRefs: dedupeStrings(
        timelinePhases.flatMap((phase) => phase.sourceRefs),
      ),
    });
  }

  // Synthesis slides (Claims + Compare + Future + Outline)
  const synthesisSlides: CompiledTopicSlide[] = [];
  detail.claims.forEach((claim, index) => {
    synthesisSlides.push({
      id: `slide-claim-${index + 1}`,
      kind: "claim",
      partKey: "synthesis",
      title: claim.text || claim.id || `Claim ${index + 1}`,
      claim,
      claimIndex: index,
      claimTotal: detail.claims.length,
      variant: claimVariantFor(claim),
      sourceRefs: dedupeStrings(claim.sourceRefs),
    });
  });

  if (detail.compare.improvementDimensions.length) {
    const dimChunks = chunkArray(detail.compare.improvementDimensions, 4);
    dimChunks.forEach((dimensions, pageIndex) => {
      synthesisSlides.push({
        id:
          pageIndex === 0
            ? "slide-improvements"
            : `slide-improvements-${pageIndex + 1}`,
        kind: "improvements",
        partKey: "synthesis",
        title:
          detail.compare.improvementSummary ||
          dimensions
            .map((d) => d.title)
            .slice(0, 2)
            .join(" · "),
        summaryText: detail.compare.improvementSummary,
        dimensions,
        startIndex: pageIndex * 4,
        pageIndex,
        totalPages: dimChunks.length,
        sourceRefs: dedupeStrings(
          dimensions.flatMap((dimension) => dimension.sourceRefs),
        ),
      });
    });
  }

  const matrixTables = buildMatrixTables(detail);
  matrixTables.forEach((table, pageIndex) => {
    synthesisSlides.push({
      id: pageIndex === 0 ? "slide-matrix" : `slide-matrix-${pageIndex + 1}`,
      kind: "matrix",
      partKey: "synthesis",
      title: table.title,
      table,
      pageIndex,
      totalPages: matrixTables.length,
      sourceRefs: [],
    });
  });

  if (detail.compare.debates.length) {
    const debateChunks = chunkArray(detail.compare.debates, 3);
    debateChunks.forEach((debates, pageIndex) => {
      synthesisSlides.push({
        id:
          pageIndex === 0 ? "slide-debates" : `slide-debates-${pageIndex + 1}`,
        kind: "debates",
        partKey: "synthesis",
        title: debates[0]?.title || detail.title,
        debates,
        startIndex: pageIndex * 3,
        pageIndex,
        totalPages: debateChunks.length,
        sourceRefs: dedupeStrings(debates.flatMap((d) => d.sourceRefs)),
      });
    });
  }

  if (detail.futureDirections.length) {
    const futureChunks = chunkArray(detail.futureDirections, 4);
    futureChunks.forEach((directions, pageIndex) => {
      synthesisSlides.push({
        id: pageIndex === 0 ? "slide-future" : `slide-future-${pageIndex + 1}`,
        kind: "future",
        partKey: "synthesis",
        title: directions[0]?.title || detail.title,
        directions,
        startIndex: pageIndex * 4,
        pageIndex,
        totalPages: futureChunks.length,
        sourceRefs: dedupeStrings(directions.flatMap((d) => d.sourceRefs)),
      });
    });
  }

  if (
    detail.overview.outlineStrategies.length ||
    detail.overview.outlineImportance
  ) {
    const recommended =
      detail.overview.outlineStrategies.find((s) => s.recommended) ||
      detail.overview.outlineStrategies[0];
    synthesisSlides.push({
      id: "slide-outline",
      kind: "outline",
      partKey: "synthesis",
      title: recommended?.title || detail.title,
      importance: detail.overview.outlineImportance,
      strategies: detail.overview.outlineStrategies,
      sourceRefs: dedupeStrings(
        detail.overview.outlineStrategies.flatMap((s) => s.sourceRefs),
      ),
    });
  }

  // Insert section dividers only when there is enough narrative density
  const useDividers = landscapeSlides.length > 0 && synthesisSlides.length >= 2;
  if (useDividers) {
    slides.push({
      id: "slide-divider-landscape",
      kind: "divider",
      partNumber: "I",
      partKey: "landscape",
      title: "Part I",
      subtitle:
        detail.taxonomy.summaryText ||
        detail.timeline.summaryText ||
        detail.title,
      jumps: landscapeSlides.map((slide) => ({
        slideId: slide.id,
        label: slide.title,
      })),
      sourceRefs: dedupeStrings(landscapeSlides.flatMap((s) => s.sourceRefs)),
    });
  }
  slides.push(...landscapeSlides);

  if (useDividers) {
    slides.push({
      id: "slide-divider-synthesis",
      kind: "divider",
      partNumber: "II",
      partKey: "synthesis",
      title: "Part II",
      subtitle:
        detail.claims[0]?.text ||
        detail.compare.improvementSummary ||
        detail.title,
      jumps: synthesisSlides.slice(0, 6).map((slide) => ({
        slideId: slide.id,
        label: slide.title,
      })),
      sourceRefs: dedupeStrings(synthesisSlides.flatMap((s) => s.sourceRefs)),
    });
  }
  slides.push(...synthesisSlides);

  // Closing Coverage & Action slide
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
    slides.push({
      id: "slide-coverage",
      kind: "coverage",
      title: detail.coverage.reason || detail.title,
      verdict: detail.coverage.verdict || detail.coverageVerdict,
      reason: detail.coverage.reason,
      externalContextSummary: detail.coverage.externalContextSummary,
      caveats: detail.coverage.caveats,
      directions: detail.coverage.directions,
      hasReport: Boolean(detail.report.body),
      candidateCount:
        detail.discovery.candidateCount || detail.discovery.candidates.length,
      sourceRefs: dedupeStrings(
        detail.evidence.map((row) => row.id || row.refKey),
      ),
    });
  }

  return slides;
}
