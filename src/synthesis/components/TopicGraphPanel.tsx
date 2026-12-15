/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";

import type { SynthesisWorkbenchMessageKey } from "../../shared/synthesisWorkbenchWireContract";
import {
  compactReviewValue,
  computeTopicGraphScene,
  hasStructuredContent,
  localizedEnumText,
  topicToneFor,
  wrapReviewIndex,
  type SynthesisWorkbenchTopicsText,
  type TopicGraphEdgeView,
  type TopicGraphInspectorView,
  type TopicGraphMode,
  type TopicGraphNodeView,
  type TopicRelationReviewEntry,
} from "./topicsRegionData";
import {
  HostCommandButton,
  TopicMetric,
  TopicWorkflowButton,
  TopicsActionGroup,
  TopicsBadge,
  TopicsEmptyState,
  type SynthesisWorkbenchTopicsActionSender,
} from "./topicsControls";

// Topic relationship graph of the Topics surface: mode toolbar, SVG canvas
// with positioned node cards (declarative; no Sigma island — the legacy
// canvas is plain SVG + absolutely positioned buttons), the topic inspector
// aside, and the inline topic-relation review panel with its local
// index/collapse state.

export type SynthesisWorkbenchTopicGraphSelection = {
  mode: TopicGraphMode;
  search: string;
  hasAnyTopics: boolean;
  nodes: TopicGraphNodeView[];
  edges: TopicGraphEdgeView[];
  inspector: TopicGraphInspectorView | null;
  reviewQueue: TopicRelationReviewEntry[];
};

export const EMPTY_TOPIC_GRAPH_SELECTION: SynthesisWorkbenchTopicGraphSelection =
  {
    mode: "hierarchy",
    search: "",
    hasAnyTopics: false,
    nodes: [],
    edges: [],
    inspector: null,
    reviewQueue: [],
  };

const GRAPH_MODES: ReadonlyArray<TopicGraphMode> = [
  "hierarchy",
  "neighborhood",
  "unplaced",
];

const GRAPH_MODE_LABEL_KEYS: Record<
  TopicGraphMode,
  SynthesisWorkbenchMessageKey
> = {
  hierarchy: "synthesis-mode-hierarchy",
  neighborhood: "synthesis-mode-neighborhood",
  unplaced: "synthesis-mode-unplaced",
};

const GRAPH_LEGEND: ReadonlyArray<
  readonly [string, SynthesisWorkbenchMessageKey]
> = [
  ["broader_than", "synthesis-topic-graph-legend-hierarchy"],
  ["related_to", "synthesis-topic-graph-legend-related"],
  ["overlaps_with", "synthesis-topic-graph-legend-overlap"],
  ["contrasts_with", "synthesis-topic-graph-legend-contrast"],
];

type GraphProps = {
  partial?: boolean;
  graph: SynthesisWorkbenchTopicGraphSelection;
  pendingOperationKeys: string[];
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
};

export function TopicGraphPanel(props: GraphProps) {
  const { graph, t, onAction } = props;
  return (
    <div class="topic-graph-layout">
      <section class="topic-graph-board">
        <div class="topic-graph-bar">
          <div class="filters topic-graph-controls">
            <div
              class="syn-seg-control topic-graph-mode-switcher"
              role="group"
              aria-label={t("synthesis-view-graph")}
            >
              {GRAPH_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  class={graph.mode === mode ? "active" : ""}
                  aria-pressed={graph.mode === mode ? "true" : "false"}
                  onClick={() => onAction("setTopicGraphView", { mode })}
                >
                  {t(GRAPH_MODE_LABEL_KEYS[mode])}
                </button>
              ))}
            </div>
            <input
              type="search"
              placeholder={t("synthesis-search-topics")}
              value={graph.search}
              onInput={(event) =>
                onAction("setTopicGraphView", {
                  search: (event.target as HTMLInputElement).value,
                })
              }
            />
          </div>
          <div class="topic-graph-summary">
            {!props.partial && (
              <>
                <span class="badge ok">
                  {t("synthesis-topic-count", { count: graph.nodes.length })}
                </span>
                <span class="badge warn">
                  {t("synthesis-relation-count", { count: graph.edges.length })}
                </span>
              </>
            )}
            <span class="badge">{t(GRAPH_MODE_LABEL_KEYS[graph.mode])}</span>
          </div>
        </div>
        {graph.nodes.length ? (
          <TopicGraphCanvas graph={graph} t={t} onAction={onAction} />
        ) : props.partial ? null : (
          <div class="topic-graph-canvas is-empty">
            <TopicsEmptyState
              tone="info"
              title={
                graph.hasAnyTopics
                  ? t("synthesis-empty-no-graph-topics")
                  : t("synthesis-empty-no-graph-data")
              }
              message={
                graph.hasAnyTopics
                  ? t("synthesis-empty-no-graph-topics-message")
                  : t("synthesis-empty-no-graph-data-message")
              }
            />
          </div>
        )}
      </section>
      <TopicInspector
        graph={graph}
        pendingOperationKeys={props.pendingOperationKeys}
        t={t}
        onAction={onAction}
      />
    </div>
  );
}

const MIN_GRAPH_ZOOM = 0.35;
const MAX_GRAPH_ZOOM = 1.8;

function clampZoom(scale: number): number {
  return Math.max(MIN_GRAPH_ZOOM, Math.min(MAX_GRAPH_ZOOM, scale));
}

function fitTransform(
  viewportW: number,
  viewportH: number,
  worldW: number,
  worldH: number,
): { x: number; y: number; scale: number } {
  const vw = viewportW > 80 ? viewportW : 960;
  const vh = viewportH > 80 ? viewportH : 520;
  const usableW = Math.max(120, vw - 32);
  const usableH = Math.max(120, vh - 56);
  const scale = clampZoom(Math.min(usableW / worldW, usableH / worldH, 1.0));
  const x = Math.round((vw - worldW * scale) / 2);
  const y = Math.round((vh - worldH * scale) / 2 - 12);
  return { x, y, scale };
}

function TopicGraphCanvas(props: {
  graph: SynthesisWorkbenchTopicGraphSelection;
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
}) {
  const { graph, t, onAction } = props;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 960, height: 520 });
  const [hoveredTopicId, setHoveredTopicId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const scene = useMemo(
    () =>
      computeTopicGraphScene({
        mode: graph.mode,
        nodes: graph.nodes,
        edges: graph.edges,
        inspector: graph.inspector,
      }),
    [graph.mode, graph.nodes, graph.edges, graph.inspector],
  );

  const [transform, setTransform] = useState(() =>
    fitTransform(960, 520, scene.width, scene.height),
  );

  const sceneIdentity = useMemo(
    () =>
      `${graph.mode}|${scene.width}x${scene.height}|${graph.nodes.map((n) => n.topicId).join(",")}`,
    [graph.mode, scene.width, scene.height, graph.nodes],
  );

  const resetToFit = useCallback(() => {
    const el = canvasRef.current;
    const vw = el && el.clientWidth > 80 ? el.clientWidth : viewport.width;
    const vh = el && el.clientHeight > 80 ? el.clientHeight : viewport.height;
    setTransform(fitTransform(vw, vh, scene.width, scene.height));
  }, [scene.width, scene.height, viewport.width, viewport.height]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 80 && el.clientHeight > 80) {
        setViewport({ width: el.clientWidth, height: el.clientHeight });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    resetToFit();
  }, [sceneIdentity, resetToFit]);

  const adjacentToHovered = useMemo(() => {
    if (!hoveredTopicId) return null;
    const set = new Set<string>([hoveredTopicId]);
    for (const edge of graph.edges) {
      if (edge.sourceTopicId === hoveredTopicId) set.add(edge.targetTopicId);
      if (edge.targetTopicId === hoveredTopicId) set.add(edge.sourceTopicId);
    }
    return set;
  }, [hoveredTopicId, graph.edges]);

  const zoomAt = useCallback(
    (nextScaleRaw: number, anchorX?: number, anchorY?: number) => {
      setTransform((prev) => {
        const nextScale = clampZoom(nextScaleRaw);
        const ax = anchorX ?? viewport.width / 2;
        const ay = anchorY ?? viewport.height / 2;
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: ax - (ax - prev.x) * ratio,
          y: ay - (ay - prev.y) * ratio,
        };
      });
    },
    [viewport.width, viewport.height],
  );

  const selectedTopicId = graph.inspector?.topic?.topicId;
  const zoomPercent = Math.round(transform.scale * 100);
  const visible = useMemo(() => {
    const { x, y, scale } = transform;
    const left = -x / scale;
    const right = (viewport.width - x) / scale;
    const top = -y / scale;
    const bottom = (viewport.height - y) / scale;
    const outside = new Map<string, number>();
    const entries = scene.entries.filter((entry) => {
      // Keep one card of overscan and any node holding keyboard focus.
      let side = 0;
      if (entry.x < left - entry.width) side |= 1;
      if (entry.x > right + entry.width) side |= 2;
      if (entry.y < top - entry.height) side |= 4;
      if (entry.y > bottom + entry.height) side |= 8;
      if (side) outside.set(entry.node.topicId, side);
      return (
        !side ||
        entry.node.topicId === hoveredTopicId ||
        entry.node.topicId === selectedTopicId
      );
    });
    // A link may cross the viewport even when both endpoints are outside.
    const edges = scene.edges.filter(
      ({ edge }) =>
        !(
          (outside.get(edge.sourceTopicId) || 0) &
          (outside.get(edge.targetTopicId) || 0)
        ),
    );
    return { entries, edges };
  }, [scene, transform, viewport, hoveredTopicId, selectedTopicId]);

  return (
    <div
      ref={canvasRef}
      class={`topic-graph-canvas mode-${graph.mode}${isPanning ? " is-panning" : ""}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const target = event.target as HTMLElement | null;
        if (
          target?.closest(
            "button, .topic-graph-zoom-controls, .topic-graph-legend",
          )
        ) {
          return;
        }
        panOriginRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: transform.x,
          originY: transform.y,
        };
        setIsPanning(true);
        try {
          (event.currentTarget as HTMLElement).setPointerCapture(
            event.pointerId,
          );
        } catch {
          // Ignore environments without pointer capture (e.g. happy-dom).
        }
      }}
      onPointerMove={(event) => {
        const origin = panOriginRef.current;
        if (!origin || origin.pointerId !== event.pointerId) return;
        const dx = event.clientX - origin.startX;
        const dy = event.clientY - origin.startY;
        setTransform((prev) => ({
          ...prev,
          x: origin.originX + dx,
          y: origin.originY + dy,
        }));
      }}
      onPointerUp={(event) => {
        if (panOriginRef.current?.pointerId === event.pointerId) {
          panOriginRef.current = null;
          setIsPanning(false);
        }
      }}
      onPointerCancel={() => {
        panOriginRef.current = null;
        setIsPanning(false);
      }}
      onWheel={(event) => {
        event.preventDefault();
        const rect = canvasRef.current?.getBoundingClientRect();
        const ax = rect ? event.clientX - rect.left : viewport.width / 2;
        const ay = rect ? event.clientY - rect.top : viewport.height / 2;
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        zoomAt(transform.scale * factor, ax, ay);
      }}
    >
      <div
        class="topic-graph-stage"
        style={{
          width: `${scene.width}px`,
          height: `${scene.height}px`,
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
        }}
      >
        <svg
          width={scene.width}
          height={scene.height}
          viewBox={`0 0 ${scene.width} ${scene.height}`}
          aria-hidden="true"
        >
          <defs>
            <marker
              id="topic-graph-arrow"
              markerWidth="10"
              markerHeight="8"
              refX="8.5"
              refY="4"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path d="M0,0.5 L9.5,4 L0,7.5 L2,4 Z" />
            </marker>
          </defs>
          {visible.edges.map((routed, index) => {
            const { edge } = routed;
            const isIncident =
              hoveredTopicId !== null &&
              (edge.sourceTopicId === hoveredTopicId ||
                edge.targetTopicId === hoveredTopicId);
            const highlightSuffix =
              hoveredTopicId === null
                ? ""
                : isIncident
                  ? " is-highlighted"
                  : " is-dimmed";
            return (
              <path
                key={`${edge.sourceTopicId}->${edge.targetTopicId}:${edge.relation}:${index}`}
                d={routed.path}
                class={`topic-graph-link relation-${edge.relation} status-${edge.status}${highlightSuffix}`}
                {...(edge.relation === "broader_than"
                  ? { "marker-end": "url(#topic-graph-arrow)" }
                  : {})}
              >
                <title>{`${edge.relation}: ${edge.sourceTopicId} -> ${edge.targetTopicId} (${edge.status})`}</title>
              </path>
            );
          })}
        </svg>
        {visible.entries.map((entry, index) => {
          const node = entry.node;
          const selected =
            !!selectedTopicId && node.topicId === selectedTopicId;
          const isRelated =
            adjacentToHovered !== null && adjacentToHovered.has(node.topicId);
          const isDimmed =
            adjacentToHovered !== null && !adjacentToHovered.has(node.topicId);
          return (
            <button
              key={node.topicId || index}
              type="button"
              class={[
                "topic-graph-node",
                selected ? "active" : "",
                `role-${entry.role}`,
                isRelated ? "is-related" : "",
                isDimmed ? "is-dimmed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{
                left: `${entry.x}px`,
                top: `${entry.y}px`,
                width: `${entry.width}px`,
                minHeight: `${entry.height}px`,
              }}
              onMouseEnter={() => setHoveredTopicId(node.topicId)}
              onMouseLeave={() =>
                setHoveredTopicId((prev) =>
                  prev === node.topicId ? null : prev,
                )
              }
              onFocus={() => setHoveredTopicId(node.topicId)}
              onBlur={() =>
                setHoveredTopicId((prev) =>
                  prev === node.topicId ? null : prev,
                )
              }
              onClick={() =>
                onAction("setTopicGraphView", {
                  selectedTopicId: node.topicId,
                  mode: graph.mode,
                })
              }
              onDblClick={() => {
                if (node.nodeType === "materialized") {
                  onAction("hostCommand", {
                    command: "openTopicArtifact",
                    args: { topicId: node.topicId },
                  });
                }
              }}
            >
              <span class="topic-node-title">{node.title}</span>
              <span class="topic-node-meta">
                {t("synthesis-topic-paper-count", { count: node.paperCount })}
              </span>
              <span class="tag-row">
                <TopicsBadge value={node.nodeType} t={t} />
                {node.isTop ? (
                  <TopicsBadge value="top" tone="ok" t={t} />
                ) : null}
                {node.relationStatuses.map((status) => (
                  <TopicsBadge
                    key={status}
                    value={status}
                    tone={topicToneFor(status)}
                    t={t}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div class="topic-graph-zoom-controls" role="group" aria-label="Zoom">
        <button
          type="button"
          class="topic-graph-zoom-btn"
          aria-label="Zoom out"
          onClick={() => zoomAt(transform.scale / 1.2)}
        >
          −
        </button>
        <button
          type="button"
          class="topic-graph-zoom-readout"
          aria-label="Reset zoom"
          onClick={resetToFit}
        >
          {`${zoomPercent}%`}
        </button>
        <button
          type="button"
          class="topic-graph-zoom-btn"
          aria-label="Zoom in"
          onClick={() => zoomAt(transform.scale * 1.2)}
        >
          +
        </button>
      </div>
      <div class="topic-graph-legend">
        {GRAPH_LEGEND.map(([relation, labelKey]) => (
          <span
            key={relation}
            class={`topic-graph-legend-item relation-${relation}`}
          >
            <span class="topic-graph-legend-line" />
            <span>{t(labelKey)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function TopicInspector(props: GraphProps) {
  const { graph, t, onAction } = props;
  const inspector = graph.inspector;
  const topic = inspector?.topic || null;
  return (
    <aside class="topic-inspector">
      <h3>{t("synthesis-topic-inspector")}</h3>
      {!topic || !inspector ? (
        <div class="empty">{t("synthesis-topic-no-selection")}</div>
      ) : (
        <>
          <h4>{topic.title}</h4>
          {topic.lifecycle ? (
            <span class="badge warn">
              {t(
                topic.lifecycle === "stale"
                  ? "synthesis-topic-planning-stale"
                  : "synthesis-topic-planned",
              )}
            </span>
          ) : null}
          {topic.definition ? (
            <p class="muted topic-definition">{topic.definition}</p>
          ) : null}
          <TopicsActionGroup>
            {topic.nodeType === "materialized" ? (
              <HostCommandButton
                label={t("synthesis-action-open-details")}
                command="openTopicArtifact"
                args={{ topicId: topic.topicId }}
                variant="primary"
                pendingOperationKeys={props.pendingOperationKeys}
                t={t}
                onAction={onAction}
              />
            ) : null}
            {graph.mode !== "neighborhood" ? (
              <button
                type="button"
                onClick={() =>
                  onAction("setTopicGraphView", {
                    selectedTopicId: topic.topicId,
                    mode: "neighborhood",
                  })
                }
              >
                {t("synthesis-mode-neighborhood")}
              </button>
            ) : null}
            <TopicWorkflowButton
              topicId={topic.topicId}
              lifecycle={
                topic.nodeType === "materialized"
                  ? undefined
                  : topic.lifecycle || "planned"
              }
              createAvailable={topic.createAvailable}
              updateAvailable={topic.updateAvailable}
              fullLabel
              pendingOperationKeys={props.pendingOperationKeys}
              t={t}
              onAction={onAction}
            />
          </TopicsActionGroup>
          <div class="metric-grid">
            <TopicMetric
              label={t("synthesis-column-papers")}
              value={topic.lifecycle ? "—" : topic.paperCount}
            />
            <TopicMetric
              label={t("synthesis-status-suggested")}
              value={inspector.suggestedCount}
            />
            <TopicMetric
              label={t("synthesis-topic-last-synthesis")}
              value={topic.lastSynthesisAt || "-"}
            />
          </div>
          <TopicRelationSection
            title={t("synthesis-topic-parents")}
            rows={inspector.parents}
            onAction={onAction}
          />
          <TopicRelationSection
            title={t("synthesis-topic-children")}
            rows={inspector.children}
            onAction={onAction}
          />
          <div class="relation-section">
            <h4>{t("synthesis-topic-graph-legend-related")}</h4>
            {inspector.related.length === 0 ? (
              <p class="muted">{"-"}</p>
            ) : (
              inspector.related.map((entry, index) => (
                <button
                  type="button"
                  class="relation-row relation-row-interactive"
                  key={entry.node.topicId || index}
                  onClick={() =>
                    onAction("setTopicGraphView", {
                      selectedTopicId: entry.node.topicId,
                      mode: graph.mode,
                    })
                  }
                >
                  <TopicsBadge
                    value={entry.relation}
                    className={`relation-${entry.relation}`}
                    t={t}
                  />
                  <span>{entry.node.title}</span>
                  <TopicsBadge
                    value={entry.status}
                    tone={topicToneFor(entry.status)}
                    t={t}
                  />
                </button>
              ))
            )}
          </div>
          {graph.reviewQueue.length > 0 ? (
            <TopicRelationReviewPanel
              queue={graph.reviewQueue}
              pendingOperationKeys={props.pendingOperationKeys}
              t={t}
              onAction={onAction}
            />
          ) : null}
        </>
      )}
    </aside>
  );
}

function TopicRelationSection(props: {
  title: string;
  rows: TopicGraphNodeView[];
  onAction: SynthesisWorkbenchTopicsActionSender;
}) {
  return (
    <div class="relation-section">
      <h4>{props.title}</h4>
      {props.rows.length === 0 ? (
        <p class="muted">{"-"}</p>
      ) : (
        props.rows.map((row, index) => (
          <button
            key={row.topicId || index}
            type="button"
            class="link-button"
            onClick={() =>
              props.onAction("setTopicGraphView", {
                selectedTopicId: row.topicId,
                mode: "neighborhood",
              })
            }
          >
            {row.title}
          </button>
        ))
      )}
    </div>
  );
}

// Field labels for the review metadata rows. status/confidence/evidence have
// message keys; provenance has none in the i18n SSOT yet, so the wire field
// token is rendered as-is (legacy rendered the same lowercase label).
const PROVENANCE_FIELD_LABEL = "provenance";

function TopicRelationReviewPanel(props: {
  queue: TopicRelationReviewEntry[];
  pendingOperationKeys: string[];
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
}) {
  const { queue, t, onAction } = props;
  const [rawIndex, setRawIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const total = queue.length;
  const index = wrapReviewIndex(rawIndex, total);
  const selected = queue[index];
  const metadataRows: Array<[string, unknown]> = (
    [
      [t("synthesis-column-status"), selected.status],
      [t("synthesis-column-confidence"), selected.confidence],
      [t("synthesis-column-evidence"), selected.evidence],
      [PROVENANCE_FIELD_LABEL, selected.provenance],
    ] as Array<[string, unknown]>
  ).filter(([, value]) => hasStructuredContent(value));
  const body =
    selected.kind === "review"
      ? selected.body || t("synthesis-topic-relation-review-body")
      : "";
  return (
    <section
      class={`review-panel review-panel-enter topic-review-panel inline-review-panel${collapsed ? " is-collapsed" : ""}`}
    >
      <div class="review-drawer-header inline-review-header">
        <strong>{t("synthesis-topic-relation-review")}</strong>
        <span class="muted">{`${index + 1} / ${total}`}</span>
        <div class="review-drawer-controls">
          <button
            type="button"
            class="zs-icon-btn"
            aria-label="↑"
            disabled={total <= 1}
            onClick={() => setRawIndex(wrapReviewIndex(index - 1, total))}
          >
            <span
              class="zs-icon zs-icon-sm zs-icon-arrow-up"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            class="zs-icon-btn"
            aria-label="↓"
            disabled={total <= 1}
            onClick={() => setRawIndex(wrapReviewIndex(index + 1, total))}
          >
            <span
              class="zs-icon zs-icon-sm zs-icon-arrow-down"
              aria-hidden="true"
            />
          </button>
          <button type="button" onClick={() => setCollapsed(!collapsed)}>
            {collapsed
              ? t("synthesis-action-expand")
              : t("synthesis-action-collapse")}
          </button>
        </div>
      </div>
      {collapsed ? null : (
        <article class="review-card topic-relation-review-card">
          <div class="topic-relation-review-block">
            <div class="topic-relation-review-node">
              <strong>
                {selected.sourceTitle || t("synthesis-topic-source-topic")}
              </strong>
            </div>
            <div class="topic-relation-review-arrow" aria-hidden="true">
              <span class="topic-relation-review-arrow-icon" />
            </div>
            <div
              class={`topic-relation-review-relation relation-${selected.relation}`}
            >
              <strong>{localizedEnumText(selected.relation, t) || "-"}</strong>
            </div>
            <div class="topic-relation-review-arrow" aria-hidden="true">
              <span class="topic-relation-review-arrow-icon" />
            </div>
            <div class="topic-relation-review-node">
              <strong>
                {selected.targetTitle || t("synthesis-topic-target-topic")}
              </strong>
            </div>
          </div>
          {body ? <p class="review-card-body">{body}</p> : null}
          {metadataRows.length > 0 ? (
            <div class="review-card-details review-card-metadata">
              {metadataRows.map(([label, value]) => (
                <div class="detail-row" key={label}>
                  <span class="muted">{label}</span>
                  <strong>{compactReviewValue(value, t)}</strong>
                </div>
              ))}
            </div>
          ) : null}
          <TopicsActionGroup>
            {selected.kind === "suggestion" ? (
              <>
                <HostCommandButton
                  label={t("synthesis-action-accept")}
                  command="acceptTopicGraphRelation"
                  args={{ edgeId: selected.edgeId }}
                  variant="primary"
                  pendingOperationKeys={props.pendingOperationKeys}
                  t={t}
                  onAction={onAction}
                />
                <HostCommandButton
                  label={t("synthesis-action-reject")}
                  command="rejectTopicGraphRelation"
                  args={{ edgeId: selected.edgeId }}
                  variant="danger"
                  pendingOperationKeys={props.pendingOperationKeys}
                  t={t}
                  onAction={onAction}
                />
              </>
            ) : (
              <>
                <HostCommandButton
                  label={t("synthesis-action-approve")}
                  command="applyTopicGraphReviewAction"
                  args={{
                    reviewId: selected.reviewId,
                    action: "approve_suggested",
                  }}
                  variant="primary"
                  pendingOperationKeys={props.pendingOperationKeys}
                  t={t}
                  onAction={onAction}
                />
                <HostCommandButton
                  label={t("synthesis-action-reject")}
                  command="applyTopicGraphReviewAction"
                  args={{ reviewId: selected.reviewId, action: "reject" }}
                  variant="danger"
                  pendingOperationKeys={props.pendingOperationKeys}
                  t={t}
                  onAction={onAction}
                />
              </>
            )}
          </TopicsActionGroup>
        </article>
      )}
    </section>
  );
}
