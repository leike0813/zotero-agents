// Narrowed wire projections, layout computation, and review-queue assembly
// for the Topics surface (topics/artifacts) of the synthesis workbench page.
//
// The wire view's host slots are `unknown` page-side; the narrowers here
// describe only the fields this surface reads and are consumed by the panel
// model when it projects a snapshot into the region selection. Pure helpers
// own mixed topic rows, graph layout, review queues, localized enum text and
// owner-scoped host-command operation keys.

import { safeText } from "../../shared/regionEquality";
import { SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES } from "../../shared/synthesisWorkbenchI18nContract";
import type {
  SynthesisWorkbenchMessageKey,
  SynthesisWorkbenchSnapshot,
  SynthesisWorkbenchTopicArtifactRow,
} from "../../shared/synthesisWorkbenchWireContract";
import { filterSynthesisTopicRows } from "../../shared/synthesisTopicRows";

export type SynthesisWorkbenchTopicsText = (
  key: SynthesisWorkbenchMessageKey,
  vars?: Record<string, unknown>,
) => string;

// ---------------------------------------------------------------------------
// Generic narrowing primitives
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function nonNegativeInt(value: unknown): number {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function clampPercent(value: unknown): number {
  const number = Number(value || 0);
  return Number.isFinite(number)
    ? Math.max(0, Math.min(100, Math.floor(number)))
    : 0;
}

function firstTextOf(
  row: Record<string, unknown> | undefined,
  keys: string[],
): string {
  if (!row) return "";
  for (const key of keys) {
    const value = safeText(row[key]);
    if (value) return value;
  }
  return "";
}

// ---------------------------------------------------------------------------
// Artifact rows (list/grid views)
// ---------------------------------------------------------------------------

export type TopicArtifactRowView = {
  id: string;
  title: string;
  definition: string;
  summary: string;
  markdownPreview: string;
  paperCount: number;
  sourceMaterialsStatus: "complete" | "partial" | "missing";
  sourceMaterialsPercent: number;
  freshness: string;
  updatedAt: string;
  candidateCount: number;
  updateAvailable: boolean;
  lifecycle?: "planned" | "stale";
  createAvailable?: boolean;
};

export function projectTopicRows(snapshot: SynthesisWorkbenchSnapshot) {
  const artifacts = snapshot.artifacts;
  const rows: Array<
    Partial<SynthesisWorkbenchTopicArtifactRow> & {
      id: string;
      title: string;
      lifecycle?: "planned" | "stale";
      createAvailable?: boolean;
    }
  > = [...(artifacts?.rows || [])];
  const ids = new Set(rows.map((row) => row.id));
  for (const node of snapshot.topicGraph?.nodes || []) {
    if (
      node.node_type !== "placeholder" ||
      node.definition_status === "deleted" ||
      ids.has(node.topic_id)
    )
      continue;
    const { lifecycle, createAvailable } = narrowTopicGraphNode(node)!;
    // Presentation only: placeholder metrics have no artifact meaning.
    rows.push({
      id: node.topic_id,
      title: node.title,
      definition: node.definition,
      updated_at: node.updated_at,
      paper_count: 0,
      lifecycle,
      createAvailable,
    });
    ids.add(node.topic_id);
  }
  const filtered = filterSynthesisTopicRows(rows, artifacts.filters).flatMap(
    (row) => {
      const narrowed = narrowTopicArtifactRow(row);
      return narrowed
        ? [
            {
              ...narrowed,
              lifecycle: row.lifecycle,
              createAvailable: row.createAvailable,
            },
          ]
        : [];
    },
  );
  return { rows: filtered, hasAnyTopics: rows.length > 0 };
}

export function narrowTopicArtifactRow(
  value: unknown,
): TopicArtifactRowView | null {
  if (!isRecord(value)) return null;
  const status = safeText(value.source_materials_status);
  const intent = isRecord(value.updateIntent) ? value.updateIntent : null;
  return {
    id: safeText(value.id),
    title: safeText(value.title),
    definition: safeText(value.definition),
    summary: safeText(value.summary),
    markdownPreview: safeText(value.markdown_preview),
    paperCount: nonNegativeInt(value.paper_count),
    sourceMaterialsStatus:
      status === "complete" || status === "partial" || status === "missing"
        ? status
        : "missing",
    sourceMaterialsPercent: clampPercent(value.source_materials_percent),
    freshness: safeText(value.freshness),
    updatedAt: safeText(value.updated_at),
    candidateCount: nonNegativeInt(value.candidate_count),
    updateAvailable: !intent?.blocked,
  };
}

export function narrowTopicArtifactRows(
  value: unknown,
): TopicArtifactRowView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const row = narrowTopicArtifactRow(entry);
    return row ? [row] : [];
  });
}

// ---------------------------------------------------------------------------
// Topic graph nodes / edges / inspector
// ---------------------------------------------------------------------------

export type TopicGraphMode = "hierarchy" | "neighborhood" | "unplaced";

export type TopicGraphNodeView = {
  topicId: string;
  title: string;
  paperCount: number;
  nodeType: string;
  isTop: boolean;
  relationStatuses: string[];
  lifecycle?: "planned" | "stale";
  createAvailable?: boolean;
  updateAvailable?: boolean;
};

export function narrowTopicGraphNode(
  value: unknown,
): TopicGraphNodeView | null {
  if (!isRecord(value)) return null;
  const planning = isRecord(value.planning) ? value.planning : undefined;
  const lifecycle =
    value.node_type === "placeholder"
      ? value.definition_status === "stale" || planning?.lifecycle === "stale"
        ? "stale"
        : "planned"
      : undefined;
  return {
    topicId: safeText(value.topic_id),
    lifecycle,
    createAvailable:
      lifecycle === "planned" &&
      planning?.lifecycle === "planned" &&
      value.definition_status !== "deleted",
    title: safeText(value.title),
    paperCount: nonNegativeInt(value.paper_count),
    nodeType: safeText(value.node_type),
    isTop: Boolean(value.is_root) || value.level === "top",
    relationStatuses: Array.isArray(value.relation_statuses)
      ? value.relation_statuses.map((entry) => safeText(entry)).filter(Boolean)
      : [],
  };
}

export function narrowTopicGraphNodes(value: unknown): TopicGraphNodeView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const node = narrowTopicGraphNode(entry);
    return node ? [node] : [];
  });
}

export type TopicGraphEdgeView = {
  sourceTopicId: string;
  targetTopicId: string;
  relation: string;
  status: string;
};

export function narrowTopicGraphEdge(
  value: unknown,
): TopicGraphEdgeView | null {
  if (!isRecord(value)) return null;
  return {
    sourceTopicId: safeText(value.source_topic_id),
    targetTopicId: safeText(value.target_topic_id),
    relation: safeText(value.relation) || "related_to",
    status: safeText(value.status) || "suggested",
  };
}

export function narrowTopicGraphEdges(value: unknown): TopicGraphEdgeView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const edge = narrowTopicGraphEdge(entry);
    return edge ? [edge] : [];
  });
}

export type TopicGraphInspectorTopicView = TopicGraphNodeView & {
  definition: string;
  lastSynthesisAt: string;
};

export type TopicGraphInspectorView = {
  topic: TopicGraphInspectorTopicView | null;
  parents: TopicGraphNodeView[];
  children: TopicGraphNodeView[];
  related: Array<{
    node: TopicGraphNodeView;
    relation: string;
    status: string;
  }>;
  suggestedCount: number;
};

export function narrowTopicGraphInspector(
  value: unknown,
): TopicGraphInspectorView | null {
  if (!isRecord(value)) return null;
  const topicNode = narrowTopicGraphNode(value.topic);
  return {
    topic: topicNode
      ? {
          ...topicNode,
          definition: firstTextOf(value.topic as Record<string, unknown>, [
            "definition",
            "short_definition",
            "summary",
          ]),
          lastSynthesisAt: isRecord(value.topic)
            ? safeText(value.topic.last_synthesis_at)
            : "",
        }
      : null,
    parents: narrowTopicGraphNodes(value.parents),
    children: narrowTopicGraphNodes(value.children),
    related: (Array.isArray(value.related) ? value.related : []).flatMap(
      (entry) => {
        if (!isRecord(entry)) return [];
        const node = narrowTopicGraphNode(entry.node);
        if (!node) return [];
        return [
          {
            node,
            relation: safeText(entry.relation),
            status: safeText(entry.status),
          },
        ];
      },
    ),
    suggestedCount: nonNegativeInt(value.suggestedCount),
  };
}

// ---------------------------------------------------------------------------
// Topic relation review queue (inspector review panel)
// ---------------------------------------------------------------------------

export type TopicGraphSuggestedRelationView = {
  edgeId: string;
  sourceTopicId: string;
  targetTopicId: string;
  relation: string;
  status: string;
  confidence?: unknown;
  evidence?: unknown;
  provenance?: unknown;
};

export function narrowTopicGraphSuggestedRelations(
  value: unknown,
): TopicGraphSuggestedRelationView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    return [
      {
        edgeId: safeText(entry.edge_id),
        sourceTopicId: safeText(entry.source_topic_id),
        targetTopicId: safeText(entry.target_topic_id),
        relation: safeText(entry.relation),
        status: safeText(entry.status) || "suggested",
        confidence: entry.confidence,
        evidence: entry.evidence_refs,
        provenance: entry.provenance,
      },
    ];
  });
}

export type TopicGraphRelationReviewItemView = {
  reviewId: string;
  sourceTopicId: string;
  targetTopicId: string;
  targetTitle: string;
  relation: string;
  status: string;
  reason: string;
  confidence?: unknown;
  evidence?: unknown;
  provenance?: unknown;
};

export function narrowTopicGraphRelationReviewItems(
  value: unknown,
): TopicGraphRelationReviewItemView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    return [
      {
        reviewId: safeText(entry.review_id),
        sourceTopicId: safeText(entry.source_topic_id),
        targetTopicId: safeText(entry.target_topic_id),
        targetTitle: safeText(entry.target_title),
        relation: safeText(entry.relation) || safeText(entry.proposal_type),
        status: safeText(entry.status) || "open",
        reason: safeText(entry.reason),
        confidence: entry.confidence,
        evidence: entry.evidence_refs || entry.evidence,
        provenance: entry.provenance,
      },
    ];
  });
}

export type TopicRelationReviewEntry = {
  key: string;
  kind: "suggestion" | "review";
  edgeId?: string;
  reviewId?: string;
  sourceTitle: string;
  targetTitle: string;
  relation: string;
  status: string;
  confidence?: unknown;
  evidence?: unknown;
  provenance?: unknown;
  body: string;
};

/**
 * Legacy renderTopicGraphReviewPanel queue assembly: suggested relations
 * first, then relation review items, both minus entries the controller has
 * optimistically resolved. Title resolution walks all topic-graph nodes, then
 * falls back to the raw topic id; the component applies the final localized
 * "Source topic"/"Target topic" fallback for empty titles.
 *
 * The area only reviews work that is still open: resolved edges
 * (`confirmed`/`rejected`) and closed reviews (`approved`/`rejected`) are
 * terminal and leave the queue.
 */
export function buildTopicRelationReviewQueue(args: {
  suggestions: TopicGraphSuggestedRelationView[];
  relationReviews: TopicGraphRelationReviewItemView[];
  nodes: TopicGraphNodeView[];
  isResolved: (kind: "topic-edge" | "topic-review", id: string) => boolean;
}): TopicRelationReviewEntry[] {
  const nodesById = new Map(args.nodes.map((node) => [node.topicId, node]));
  const closedReviewTuples = new Set(
    args.relationReviews
      .filter(
        (item) => item.status === "approved" || item.status === "rejected",
      )
      .map(
        (item) =>
          `${item.sourceTopicId}\n${item.targetTopicId}\n${item.relation}`,
      ),
  );
  const suggestions = args.suggestions
    .filter(
      (relation) =>
        relation.status === "suggested" &&
        !closedReviewTuples.has(
          `${relation.sourceTopicId}\n${relation.targetTopicId}\n${relation.relation}`,
        ) &&
        !args.isResolved("topic-edge", relation.edgeId),
    )
    .map(
      (relation): TopicRelationReviewEntry => ({
        key: `suggestion:${relation.edgeId}`,
        kind: "suggestion",
        edgeId: relation.edgeId,
        sourceTitle:
          nodesById.get(relation.sourceTopicId)?.title ||
          relation.sourceTopicId,
        targetTitle:
          nodesById.get(relation.targetTopicId)?.title ||
          relation.targetTopicId,
        relation: relation.relation,
        status: relation.status,
        confidence: relation.confidence,
        evidence: relation.evidence,
        provenance: relation.provenance,
        body: "",
      }),
    );
  const reviews = args.relationReviews
    .filter(
      (item) =>
        item.status === "open" &&
        !args.isResolved("topic-review", item.reviewId),
    )
    .map(
      (item): TopicRelationReviewEntry => ({
        key: `review:${item.reviewId}`,
        kind: "review",
        reviewId: item.reviewId,
        sourceTitle:
          nodesById.get(item.sourceTopicId)?.title || item.sourceTopicId,
        targetTitle:
          item.targetTitle ||
          nodesById.get(item.targetTopicId)?.title ||
          item.targetTopicId,
        relation: item.relation,
        status: item.status,
        confidence: item.confidence,
        evidence: item.evidence,
        provenance: item.provenance,
        body: item.reason,
      }),
    );
  return [...suggestions, ...reviews];
}

export function wrapReviewIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

// ---------------------------------------------------------------------------
// Topic graph layout (pixel-space, collision-free, border-anchored routing)
// ---------------------------------------------------------------------------

export const TOPIC_GRAPH_NODE_WIDTH = 188;
export const TOPIC_GRAPH_NODE_HEIGHT = 82;
const TOPIC_GRAPH_GAP_X = 48;
const TOPIC_GRAPH_GAP_Y = 76;
const TOPIC_GRAPH_UNPLACED_GAP_Y = 44;
const TOPIC_GRAPH_WING_GAP_Y = 28;
const TOPIC_GRAPH_PAD_X = 64;
const TOPIC_GRAPH_PAD_Y = 56;
const TOPIC_GRAPH_COL_STEP = TOPIC_GRAPH_NODE_WIDTH + TOPIC_GRAPH_GAP_X;
const TOPIC_GRAPH_ROW_STEP = TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_GAP_Y;

export type TopicGraphLayoutEntry = {
  node: TopicGraphNodeView;
  x: number;
  y: number;
  width: number;
  height: number;
  role: string;
};

export type TopicGraphRoutedEdge = {
  edge: TopicGraphEdgeView;
  path: string;
  labelX: number;
  labelY: number;
};

export type TopicGraphSceneLayout = {
  entries: TopicGraphLayoutEntry[];
  edges: TopicGraphRoutedEdge[];
  width: number;
  height: number;
};

function topicGraphNodeRole(
  node: TopicGraphNodeView,
  fallback: string,
): string {
  if (node.isTop) return "root";
  if (node.relationStatuses.includes("suggested")) return "suggested";
  if (node.relationStatuses.includes("confirmed")) return "linked";
  return fallback;
}

function splitRows<T>(items: T[], maxPerRow: number): T[][] {
  if (items.length === 0) return [];
  const cap = Math.max(1, maxPerRow);
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cap) {
    rows.push(items.slice(i, i + cap));
  }
  return rows;
}

function normalizeSceneEntries(
  rawEntries: Array<{
    node: TopicGraphNodeView;
    x: number;
    y: number;
    role: string;
  }>,
): { entries: TopicGraphLayoutEntry[]; width: number; height: number } {
  if (rawEntries.length === 0) {
    return { entries: [], width: 640, height: 360 };
  }
  const halfW = TOPIC_GRAPH_NODE_WIDTH / 2;
  const halfH = TOPIC_GRAPH_NODE_HEIGHT / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const entry of rawEntries) {
    minX = Math.min(minX, entry.x - halfW);
    maxX = Math.max(maxX, entry.x + halfW);
    minY = Math.min(minY, entry.y - halfH);
    maxY = Math.max(maxY, entry.y + halfH);
  }
  const contentW = maxX - minX;
  const contentH = maxY - minY;
  const width = Math.max(640, Math.ceil(contentW + TOPIC_GRAPH_PAD_X * 2));
  const height = Math.max(360, Math.ceil(contentH + TOPIC_GRAPH_PAD_Y * 2));
  const offsetX = (width - contentW) / 2 - minX;
  const offsetY = (height - contentH) / 2 - minY;
  return {
    width,
    height,
    entries: rawEntries.map((entry) => ({
      node: entry.node,
      x: Math.round((entry.x + offsetX) * 10) / 10,
      y: Math.round((entry.y + offsetY) * 10) / 10,
      width: TOPIC_GRAPH_NODE_WIDTH,
      height: TOPIC_GRAPH_NODE_HEIGHT,
      role: entry.role,
    })),
  };
}

function routeTopicGraphEdge(
  edge: TopicGraphEdgeView,
  source: TopicGraphLayoutEntry,
  target: TopicGraphLayoutEntry,
): TopicGraphRoutedEdge {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const halfW = source.width / 2;
  const halfH = source.height / 2;
  const arrowGap = edge.relation === "broader_than" ? 6 : 2;

  if (Math.abs(dy) >= Math.abs(dx) * 0.45) {
    const dirY = dy >= 0 ? 1 : -1;
    const x1 = source.x;
    const y1 = source.y + dirY * (halfH + 2);
    const x2 = target.x;
    const y2 = target.y - dirY * (halfH + arrowGap);
    const span = Math.max(32, Math.abs(y2 - y1) * 0.48);
    const c1y = y1 + dirY * span;
    const c2y = y2 - dirY * span;
    return {
      edge,
      path: `M${x1},${y1} C${x1},${c1y} ${x2},${c2y} ${x2},${y2}`,
      labelX: (x1 + x2) / 2,
      labelY: (y1 + y2) / 2,
    };
  }

  const sameRow = Math.abs(dy) < 12;
  const farHorizontal = Math.abs(dx) > TOPIC_GRAPH_COL_STEP * 1.15;
  if (sameRow && farHorizontal) {
    const x1 = source.x;
    const y1 = source.y - halfH - 2;
    const x2 = target.x;
    const y2 = target.y - halfH - arrowGap;
    const arcLift = Math.min(34, 18 + Math.abs(dx) * 0.03);
    const ctrlY = Math.min(y1, y2) - arcLift;
    return {
      edge,
      path: `M${x1},${y1} C${x1},${ctrlY} ${x2},${ctrlY} ${x2},${y2}`,
      labelX: (x1 + x2) / 2,
      labelY: ctrlY + 12,
    };
  }

  const dirX = dx >= 0 ? 1 : -1;
  const x1 = source.x + dirX * (halfW + 2);
  const y1 = source.y;
  const x2 = target.x - dirX * (halfW + arrowGap);
  const y2 = target.y;
  const span = Math.max(28, Math.abs(x2 - x1) * 0.45);
  const c1x = x1 + dirX * span;
  const c2x = x2 - dirX * span;
  return {
    edge,
    path: `M${x1},${y1} C${c1x},${y1} ${c2x},${y2} ${x2},${y2}`,
    labelX: (x1 + x2) / 2,
    labelY: (y1 + y2) / 2,
  };
}

function layoutGridRows(
  rows: TopicGraphNodeView[][],
  startY: number,
  rowStep: number,
  roleFor: (node: TopicGraphNodeView, rowIndex: number) => string,
  place: (
    node: TopicGraphNodeView | undefined | null,
    x: number,
    y: number,
    role: string,
  ) => void,
): number {
  let lastY = startY;
  rows.forEach((row, rowIndex) => {
    const y = startY + rowIndex * rowStep;
    lastY = y;
    const totalW = (row.length - 1) * TOPIC_GRAPH_COL_STEP;
    row.forEach((node, colIndex) => {
      const x = -totalW / 2 + colIndex * TOPIC_GRAPH_COL_STEP;
      place(node, x, y, roleFor(node, rowIndex));
    });
  });
  return lastY;
}

export function computeTopicGraphScene(args: {
  mode: TopicGraphMode;
  nodes: TopicGraphNodeView[];
  edges: TopicGraphEdgeView[];
  inspector: TopicGraphInspectorView | null;
}): TopicGraphSceneLayout {
  const { nodes } = args;
  const byId = new Map(nodes.map((node) => [node.topicId, node]));
  const placed = new Map<
    string,
    { node: TopicGraphNodeView; x: number; y: number; role: string }
  >();
  const place = (
    node: TopicGraphNodeView | undefined | null,
    x: number,
    y: number,
    role: string,
  ) => {
    if (!node) return;
    const id = node.topicId;
    if (!id || placed.has(id)) return;
    placed.set(id, {
      node,
      x,
      y,
      role: topicGraphNodeRole(node, role),
    });
  };

  const finalize = (): TopicGraphSceneLayout => {
    const normalized = normalizeSceneEntries([...placed.values()]);
    const positions = new Map(
      normalized.entries.map((entry) => [entry.node.topicId, entry]),
    );
    const routedEdges: TopicGraphRoutedEdge[] = [];
    for (const edge of args.edges) {
      const source = positions.get(edge.sourceTopicId);
      const target = positions.get(edge.targetTopicId);
      if (!source || !target || source === target) continue;
      routedEdges.push(routeTopicGraphEdge(edge, source, target));
    }
    return {
      entries: normalized.entries,
      edges: routedEdges,
      width: normalized.width,
      height: normalized.height,
    };
  };

  const inspector = args.inspector;
  if (args.mode === "neighborhood" && inspector?.topic) {
    const centerNode = byId.get(inspector.topic.topicId);
    const parents = inspector.parents
      .map((node) => byId.get(node.topicId))
      .filter((node): node is TopicGraphNodeView => Boolean(node))
      .filter((node) => node.topicId !== centerNode?.topicId);
    const children = inspector.children
      .map((node) => byId.get(node.topicId))
      .filter((node): node is TopicGraphNodeView => Boolean(node))
      .filter((node) => node.topicId !== centerNode?.topicId);
    const reserved = new Set<string>([
      ...(centerNode ? [centerNode.topicId] : []),
      ...parents.map((n) => n.topicId),
      ...children.map((n) => n.topicId),
    ]);
    const related: TopicGraphNodeView[] = [];
    for (const entry of inspector.related) {
      const node = byId.get(entry.node.topicId);
      if (!node || reserved.has(node.topicId)) continue;
      reserved.add(node.topicId);
      related.push(node);
    }

    const wingStepY = TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_WING_GAP_Y;
    const leftWing = related.filter((_, idx) => idx % 2 === 0);
    const rightWing = related.filter((_, idx) => idx % 2 === 1);
    const maxWingRows = Math.max(leftWing.length, rightWing.length, 1);
    const wingHalfSpan = ((maxWingRows - 1) * wingStepY) / 2;
    const bandOffsetY = Math.max(
      TOPIC_GRAPH_ROW_STEP,
      wingHalfSpan + TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_GAP_Y * 0.75,
    );

    place(centerNode, 0, 0, "selected");

    const wingX = TOPIC_GRAPH_NODE_WIDTH + TOPIC_GRAPH_GAP_X * 1.45;
    const placeWing = (wing: TopicGraphNodeView[], side: -1 | 1) => {
      const span = (wing.length - 1) * wingStepY;
      wing.forEach((node, idx) => {
        place(node, side * wingX, -span / 2 + idx * wingStepY, "related");
      });
    };
    placeWing(leftWing, -1);
    placeWing(rightWing, 1);

    const parentRows = splitRows(parents, 5);
    parentRows.forEach((row, rIdx) => {
      const y =
        -bandOffsetY - (parentRows.length - 1 - rIdx) * TOPIC_GRAPH_ROW_STEP;
      const totalW = (row.length - 1) * TOPIC_GRAPH_COL_STEP;
      row.forEach((node, cIdx) => {
        place(node, -totalW / 2 + cIdx * TOPIC_GRAPH_COL_STEP, y, "parent");
      });
    });

    const childRows = splitRows(children, 5);
    let lowestY = bandOffsetY;
    if (childRows.length > 0) {
      lowestY = layoutGridRows(
        childRows,
        bandOffsetY,
        TOPIC_GRAPH_ROW_STEP,
        () => "child",
        place,
      );
    } else {
      lowestY = Math.max(0, wingHalfSpan);
    }

    const leftovers = nodes.filter((node) => !placed.has(node.topicId));
    if (leftovers.length > 0) {
      const leftoverRows = splitRows(leftovers, 5);
      layoutGridRows(
        leftoverRows,
        lowestY + TOPIC_GRAPH_ROW_STEP,
        TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_UNPLACED_GAP_Y,
        () => "related",
        place,
      );
    }
    return finalize();
  }

  if (args.mode === "unplaced") {
    const sorted = [...nodes].sort((a, b) => a.title.localeCompare(b.title));
    const maxCols =
      sorted.length > 16
        ? 5
        : Math.min(4, Math.max(1, Math.ceil(Math.sqrt(sorted.length))));
    const rows = splitRows(sorted, maxCols);
    layoutGridRows(
      rows,
      0,
      TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_UNPLACED_GAP_Y,
      () => "unplaced",
      place,
    );
    return finalize();
  }

  // Hierarchy mode: cycle-safe topological layering + barycenter ordering
  const broaderEdges = args.edges.filter(
    (edge) =>
      edge.relation === "broader_than" &&
      edge.sourceTopicId !== edge.targetTopicId &&
      byId.has(edge.sourceTopicId) &&
      byId.has(edge.targetTopicId),
  );

  if (broaderEdges.length === 0) {
    const sorted = [...nodes].sort((a, b) => a.title.localeCompare(b.title));
    const maxCols =
      sorted.length > 16
        ? 5
        : Math.min(4, Math.max(1, Math.ceil(Math.sqrt(sorted.length))));
    const rows = splitRows(sorted, maxCols);
    layoutGridRows(rows, 0, TOPIC_GRAPH_ROW_STEP, () => "root", place);
    return finalize();
  }

  const childrenOf = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  const hierarchicalIds = new Set<string>();
  for (const edge of broaderEdges) {
    hierarchicalIds.add(edge.sourceTopicId);
    hierarchicalIds.add(edge.targetTopicId);
    childrenOf.set(edge.sourceTopicId, [
      ...(childrenOf.get(edge.sourceTopicId) || []),
      edge.targetTopicId,
    ]);
    parentsOf.set(edge.targetTopicId, [
      ...(parentsOf.get(edge.targetTopicId) || []),
      edge.sourceTopicId,
    ]);
  }
  for (const id of hierarchicalIds) {
    inDegree.set(id, (parentsOf.get(id) || []).length);
  }

  // Cycle-safe topological depth assignment
  const depths = new Map<string, number>();
  const visited = new Set<string>();
  const ready = [...hierarchicalIds]
    .filter((id) => (inDegree.get(id) || 0) === 0)
    .sort((a, b) =>
      (byId.get(a)?.title || "").localeCompare(byId.get(b)?.title || ""),
    );
  for (const id of ready) depths.set(id, 0);

  while (visited.size < hierarchicalIds.size) {
    if (ready.length === 0) {
      // Break cycle deterministically: pick unvisited node with smallest title
      const remaining = [...hierarchicalIds]
        .filter((id) => !visited.has(id))
        .sort((a, b) =>
          (byId.get(a)?.title || "").localeCompare(byId.get(b)?.title || ""),
        );
      const next = remaining[0];
      if (!next) break;
      const parentDepths = (parentsOf.get(next) || [])
        .filter((pid) => visited.has(pid))
        .map((pid) => (depths.get(pid) ?? 0) + 1);
      depths.set(next, parentDepths.length ? Math.max(...parentDepths) : 0);
      ready.push(next);
    }
    const current = ready.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    const currentDepth = depths.get(current) ?? 0;
    for (const childId of childrenOf.get(current) || []) {
      if (visited.has(childId)) continue;
      depths.set(childId, Math.max(depths.get(childId) ?? 0, currentDepth + 1));
      const nextDeg = (inDegree.get(childId) || 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg <= 0) {
        ready.push(childId);
      }
    }
  }

  const maxDepth = Math.max(0, ...Array.from(depths.values()));
  const layers: TopicGraphNodeView[][] = Array.from(
    { length: maxDepth + 1 },
    () => [],
  );
  for (const id of hierarchicalIds) {
    const node = byId.get(id);
    if (!node) continue;
    layers[depths.get(id) ?? 0].push(node);
  }

  // Initial sort for root layer: most children first, then title
  layers[0].sort((a, b) => {
    const degDiff =
      (childrenOf.get(b.topicId)?.length || 0) -
      (childrenOf.get(a.topicId)?.length || 0);
    return degDiff !== 0 ? degDiff : a.title.localeCompare(b.title);
  });

  // Top-down barycenter pass
  const orderIndex = new Map<string, number>();
  const recordOrder = (layer: TopicGraphNodeView[]) => {
    layer.forEach((node, idx) => orderIndex.set(node.topicId, idx));
  };
  recordOrder(layers[0]);
  for (let d = 1; d < layers.length; d += 1) {
    layers[d].sort((a, b) => {
      const avg = (id: string) => {
        const ps = (parentsOf.get(id) || []).filter((p) => orderIndex.has(p));
        if (ps.length === 0) return Number.MAX_SAFE_INTEGER;
        return (
          ps.reduce((sum, p) => sum + (orderIndex.get(p) || 0), 0) / ps.length
        );
      };
      const diff = avg(a.topicId) - avg(b.topicId);
      return Math.abs(diff) > 0.001 ? diff : a.title.localeCompare(b.title);
    });
    recordOrder(layers[d]);
  }

  // Bottom-up barycenter refinement pass
  for (let d = layers.length - 2; d >= 0; d -= 1) {
    layers[d].sort((a, b) => {
      const avg = (id: string) => {
        const cs = (childrenOf.get(id) || []).filter((c) => orderIndex.has(c));
        if (cs.length === 0)
          return orderIndex.get(id) ?? Number.MAX_SAFE_INTEGER;
        return (
          cs.reduce((sum, c) => sum + (orderIndex.get(c) || 0), 0) / cs.length
        );
      };
      const diff = avg(a.topicId) - avg(b.topicId);
      return Math.abs(diff) > 0.001 ? diff : a.title.localeCompare(b.title);
    });
    recordOrder(layers[d]);
  }

  const lastTreeY = layoutGridRows(
    layers,
    0,
    TOPIC_GRAPH_ROW_STEP,
    (_node, depth) => (depth === 0 ? "root" : "child"),
    place,
  );

  // Isolated topics (no broader_than edges) placed neatly below the hierarchy
  const isolated = nodes
    .filter((node) => !placed.has(node.topicId))
    .sort((a, b) => a.title.localeCompare(b.title));
  if (isolated.length > 0) {
    const widestLayer = Math.max(3, ...layers.map((layer) => layer.length));
    const isolatedRows = splitRows(isolated, Math.min(5, widestLayer));
    layoutGridRows(
      isolatedRows,
      lastTreeY + TOPIC_GRAPH_ROW_STEP * 1.15,
      TOPIC_GRAPH_NODE_HEIGHT + TOPIC_GRAPH_UNPLACED_GAP_Y,
      () => "unplaced",
      place,
    );
  }

  return finalize();
}

export function computeTopicGraphLayout(args: {
  mode: TopicGraphMode;
  nodes: TopicGraphNodeView[];
  edges: TopicGraphEdgeView[];
  inspector: TopicGraphInspectorView | null;
}): TopicGraphLayoutEntry[] {
  return computeTopicGraphScene(args).entries;
}

// ---------------------------------------------------------------------------
// Enum localization (legacy maybeLocalizedValue) and badge tones
// ---------------------------------------------------------------------------

const CONTROLLED_ENUM_DOMAINS = [
  "status",
  "kind",
  "reason",
  "relation",
  "action",
  "confidence",
  "coverage",
  "coverage-caveat",
  "freshness",
  "binding-status",
  "priority",
  "graph-node-kind",
  "graph-edge-role",
  "graph-layout",
  "tag-status",
  "tag-density",
  "concept-type",
  "review-tab",
  "sync-status",
  "scope",
] as const;

function enumKeyPart(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[_\s/]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function messageKeyOrUndefined(candidate: string) {
  const key = candidate as SynthesisWorkbenchMessageKey;
  return key in SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES ? key : undefined;
}

/**
 * Resolve a raw wire enum token to a localized label: status keys, relation
 * keys, then the controlled enum domains; falls back to the raw token.
 */
export function localizedEnumText(
  value: unknown,
  t: SynthesisWorkbenchTopicsText,
): string {
  const text = safeText(value);
  if (!text) return "";
  const normalized = text.replace(/_/g, "-").toLowerCase();
  const statusKey = messageKeyOrUndefined(`synthesis-status-${normalized}`);
  if (statusKey) return t(statusKey);
  const relationKey = messageKeyOrUndefined(`synthesis-relation-${normalized}`);
  if (relationKey) return t(relationKey);
  const keyPart = enumKeyPart(text);
  if (keyPart) {
    for (const domain of CONTROLLED_ENUM_DOMAINS) {
      const enumKey = messageKeyOrUndefined(
        `synthesis-enum-${domain}-${keyPart}`,
      );
      if (enumKey) return t(enumKey);
    }
  }
  return text;
}

/** Legacy toneFor: everything not ok/danger collapses to "warn". */
export function topicToneFor(value: unknown): string {
  if (value === "ready" || value === "fresh" || value === "complete") {
    return "ok";
  }
  if (value === "missing" || value === "failed") {
    return "danger";
  }
  return "warn";
}

export function topicSourceMaterialsLabel(
  row: TopicArtifactRowView,
  t: SynthesisWorkbenchTopicsText,
): string {
  if (row.sourceMaterialsStatus === "complete") {
    return t("synthesis-source-materials-ready");
  }
  if (row.sourceMaterialsStatus === "missing") {
    return t("synthesis-source-materials-missing");
  }
  return t("synthesis-source-materials-percent-ready", {
    percent: row.sourceMaterialsPercent,
  });
}

export function topicSourceMaterialsTone(row: TopicArtifactRowView): string {
  if (
    row.sourceMaterialsStatus === "complete" &&
    row.sourceMaterialsPercent >= 100
  ) {
    return "ok";
  }
  if (row.sourceMaterialsPercent >= 50) {
    return "warn";
  }
  return "danger";
}

// ---------------------------------------------------------------------------
// Review metadata compaction (legacy renderReviewMetadata/compactReviewValue)
// ---------------------------------------------------------------------------

function objectEntriesNonEmpty(value: Record<string, unknown>): boolean {
  return Object.entries(value).some(([, entry]) => {
    if (Array.isArray(entry)) return entry.length > 0;
    if (isRecord(entry)) return Object.keys(entry).length > 0;
    return !!safeText(entry);
  });
}

export function hasStructuredContent(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return objectEntriesNonEmpty(value);
  return !!safeText(value);
}

export function compactReviewValue(
  value: unknown,
  t: SynthesisWorkbenchTopicsText,
): string {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (isRecord(entry)) {
          return (
            firstTextOf(entry, ["label", "title", "tag", "id", "code"]) ||
            JSON.stringify(entry)
          );
        }
        return localizedEnumText(entry, t) || safeText(entry);
      })
      .filter(Boolean)
      .slice(0, 4)
      .join(", ");
  }
  if (isRecord(value)) {
    return (
      firstTextOf(value, ["message", "summary", "label", "title", "code"]) ||
      JSON.stringify(value)
    );
  }
  return safeText(value ?? "-");
}

// ---------------------------------------------------------------------------
// Host command operation keys (pending/busy button state)
// ---------------------------------------------------------------------------

function keyPart(value: unknown, fallback = "all"): string {
  return safeText(value).replace(/\s+/g, "_") || fallback;
}

/**
 * Legacy operationKey restricted to the host commands this surface issues;
 * used to match buttons against the pending operation key list in the
 * selection (localPendingActions keys + snapshot.actions.inFlight keys).
 */
export function topicsHostCommandOperationKey(
  command: string,
  args?: Record<string, unknown>,
): string {
  switch (command) {
    case "acceptTopicGraphRelation":
    case "rejectTopicGraphRelation":
      return `decideTopicGraphRelation:${keyPart(args?.edgeId)}`;
    case "applyTopicGraphReviewAction":
      return `applyTopicGraphReviewAction:${keyPart(args?.reviewId)}`;
    case "submitTopicSynthesisUpdate":
      return `${command}:${keyPart(args?.topicId)}:${keyPart(args?.language, "auto")}`;
    case "runSynthesizeTopic":
      return args?.plannedTopicId
        ? `${command}:${keyPart(args.plannedTopicId)}`
        : command;
    case "openTopicArtifact":
    case "deleteTopicArtifact":
      return `${command}:${keyPart(args?.topicId)}`;
    default:
      return command;
  }
}

/** Legacy operationLabel: message key for the command, if one exists. */
export function topicHostCommandLabelKey(
  command: string,
): SynthesisWorkbenchMessageKey | undefined {
  return messageKeyOrUndefined(`synthesis-operation-${command}`);
}
