/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useEffect, useState } from "preact/hooks";

import { equalBySignature } from "../../shared/regionEquality";
import type { SynthesisWorkbenchMessageKey } from "../../shared/synthesisWorkbenchWireContract";
import {
  SynthesisPagination,
  type SynthesisPaginationDirection,
} from "./SynthesisPagination";
import {
  EMPTY_TOPIC_GRAPH_SELECTION,
  TopicGraphPanel,
  type SynthesisWorkbenchTopicGraphSelection,
} from "./TopicGraphPanel";
import {
  topicSourceMaterialsLabel,
  topicSourceMaterialsTone,
  topicToneFor,
  type SynthesisWorkbenchTopicsText,
  type TopicArtifactRowView,
} from "./topicsRegionData";
import {
  HostCommandButton,
  TopicWorkflowButton,
  TopicsActionGroup,
  TopicsBadge,
  TopicsEmptyState,
  type SynthesisWorkbenchTopicsActionSender,
} from "./topicsControls";
import {
  useWindowedGridRows,
  useWindowedRows,
  WindowedGridSpacer,
  WindowedTableSpacer,
} from "./windowedRows";

// Topics surface (artifacts tab) of the synthesis workbench page: search/sort
// toolbar, graph/list/grid view switch, Create Topic / Purge Deleted host
// commands, the topic relationship graph (TopicGraphPanel), and the deleted
// artifacts note. Action names and payloads mirror the legacy implementation
// (src/synthesisWorkbenchApp.ts renderTopics :3248-3400):
//   setFilters        { artifacts: { search } | { sort } | { viewMode } }
//   setTopicGraphView { mode } | { search } | { selectedTopicId, mode }
//   hostCommand       runSynthesizeTopic / purgeDeletedTopicArtifacts /
//                     openTopicArtifact / submitTopicSynthesisUpdate /
//                     deleteTopicArtifact / acceptTopicGraphRelation /
//                     rejectTopicGraphRelation / applyTopicGraphReviewAction
//
// The selection is the region equality input and contains only this region's
// user-visible content; it excludes snapshot.generatedAt, action status
// (owned by the chrome region), and every non-artifacts/topicGraph section.

export type SynthesisWorkbenchTopicsSelection = {
  search: string;
  sort: "title" | "paper_count" | "updated_at";
  viewMode: "graph" | "list" | "grid";
  hasAnyTopics: boolean;
  rows: TopicArtifactRowView[];
  deletedCount: number;
  pendingOperationKeys: string[];
  libraryId?: number;
  loading?: boolean;
  incomplete?: boolean;
  // Projected only while the graph view is active; null in list/grid mode so
  // topic-graph changes do not invalidate the region memo.
  graph: SynthesisWorkbenchTopicGraphSelection | null;
};

type TopicsRegionProps = {
  selection: SynthesisWorkbenchTopicsSelection;
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
};

const SORT_LABEL_KEYS: Record<
  SynthesisWorkbenchTopicsSelection["sort"],
  SynthesisWorkbenchMessageKey
> = {
  title: "synthesis-column-title",
  paper_count: "synthesis-column-papers",
  updated_at: "synthesis-column-updated",
};

const SORT_OPTIONS: ReadonlyArray<SynthesisWorkbenchTopicsSelection["sort"]> = [
  "title",
  "paper_count",
  "updated_at",
];

const VIEW_MODES: ReadonlyArray<{
  mode: SynthesisWorkbenchTopicsSelection["viewMode"];
  labelKey: SynthesisWorkbenchMessageKey;
  iconClass: string;
}> = [
  {
    mode: "graph",
    labelKey: "synthesis-view-graph",
    iconClass: "zs-icon-hub",
  },
  {
    mode: "list",
    labelKey: "synthesis-view-list",
    iconClass: "zs-icon-format-list-bulleted",
  },
  {
    mode: "grid",
    labelKey: "synthesis-view-grid",
    iconClass: "zs-icon-dashboard",
  },
];

type RegionBodyProps = {
  rows: TopicArtifactRowView[];
  hasAnyTopics: boolean;
  pendingOperationKeys: string[];
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
};

function topicsEmptyStateProps(
  hasAnyTopics: boolean,
  t: SynthesisWorkbenchTopicsText,
) {
  return {
    title: hasAnyTopics
      ? t("synthesis-empty-no-topic-matches")
      : t("synthesis-empty-no-topics"),
    message: hasAnyTopics
      ? t("synthesis-empty-no-topic-matches-message")
      : t("synthesis-empty-no-topics-message"),
  };
}

function CreateTopicButton(props: {
  primary?: boolean;
  pendingOperationKeys: string[];
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
}) {
  return (
    <HostCommandButton
      label={props.t("synthesis-action-create-topic")}
      command="runSynthesizeTopic"
      variant={props.primary ? "primary" : undefined}
      pendingOperationKeys={props.pendingOperationKeys}
      t={props.t}
      onAction={props.onAction}
    />
  );
}

function TopicDiscoveryBadge(props: {
  count: number;
  t: SynthesisWorkbenchTopicsText;
}) {
  const count = props.count;
  if (count > 0) {
    return (
      <span
        class={`badge ${count < 5 ? "orange" : "danger"} topic-discovery-badge`}
      >
        {props.t(
          count === 1
            ? "synthesis-discovery-candidate"
            : "synthesis-discovery-candidates",
          { count },
        )}
      </span>
    );
  }
  return (
    <span class="badge ok topic-discovery-badge">
      {props.t("synthesis-discovery-none")}
    </span>
  );
}

function TopicCard(props: {
  row: TopicArtifactRowView;
  t: SynthesisWorkbenchTopicsText;
  onAction: SynthesisWorkbenchTopicsActionSender;
  pendingOperationKeys: string[];
}) {
  const { row, t, onAction } = props;
  const definition = row.definition.trim();
  const title = row.title || row.id || t("synthesis-topic-untitled");
  return (
    <article class="topic-card syn-card">
      <button
        type="button"
        class="topic-card-body"
        disabled={!!row.lifecycle}
        onClick={() =>
          !row.lifecycle &&
          onAction("hostCommand", {
            command: "openTopicArtifact",
            args: { topicId: row.id },
          })
        }
      >
        <div class="topic-card-head">
          <strong title={title}>{title}</strong>
          {!row.lifecycle ? (
            <TopicsBadge
              value={row.freshness}
              tone={topicToneFor(row.freshness)}
              t={t}
            />
          ) : null}
          {row.lifecycle ? (
            <span class="badge warn">
              {t(
                row.lifecycle === "stale"
                  ? "synthesis-topic-planning-stale"
                  : "synthesis-topic-planned",
              )}
            </span>
          ) : null}
        </div>
        <p class="topic-card-summary" title={definition || undefined}>
          {definition || t("synthesis-topic-no-definition")}
        </p>
        {!row.lifecycle ? (
          <div class="topic-meter-row">
            <div class="topic-meter">
              <span style={{ width: `${row.sourceMaterialsPercent}%` }} />
            </div>
            <span class="topic-meter-pct">{`${row.sourceMaterialsPercent}%`}</span>
          </div>
        ) : null}
        <div class="topic-card-meta">
          {!row.lifecycle ? (
            <>
              <span>
                {t("synthesis-topic-paper-count", { count: row.paperCount })}
              </span>
              <span>{topicSourceMaterialsLabel(row, t)}</span>
              <TopicDiscoveryBadge count={row.candidateCount} t={t} />
            </>
          ) : (
            <span>—</span>
          )}
          <span>{row.updatedAt || t("synthesis-topic-not-updated")}</span>
        </div>
      </button>
      <div class="topic-card-actions">
        <TopicWorkflowButton
          topicId={row.id}
          lifecycle={row.lifecycle}
          createAvailable={row.createAvailable}
          updateAvailable={row.updateAvailable}
          iconOnly
          pendingOperationKeys={props.pendingOperationKeys}
          t={t}
          onAction={onAction}
        />
      </div>
    </article>
  );
}

function TopicsGrid(props: RegionBodyProps) {
  const { rows, hasAnyTopics, t } = props;
  const windowed = useWindowedGridRows(rows, {
    getKey: (row) => row.id,
    resetKey: rows.map((row) => row.id).join("|"),
    estimatedRowHeight: 220,
    overscanPx: 520,
  });
  if (rows.length === 0) {
    return (
      <div class="topic-grid panel-grid">
        <TopicsEmptyState
          tone="info"
          {...topicsEmptyStateProps(hasAnyTopics, t)}
          action={
            <CreateTopicButton
              pendingOperationKeys={props.pendingOperationKeys}
              t={t}
              onAction={props.onAction}
            />
          }
        />
      </div>
    );
  }
  return (
    <div
      class="topic-grid panel-grid"
      ref={windowed.containerRef}
      onScroll={(event) => windowed.onScroll(event)}
      onFocusIn={(event) => windowed.onFocusIn(event)}
      style={{ display: "block" }}
    >
      <WindowedGridSpacer height={windowed.topSpacerHeight} />
      {windowed.visibleRows.map(({ item: visualRow, key }, index) => [
        <div
          key={key}
          class="topic-grid-window-row"
          data-windowed-row-key={key}
          ref={(node) => windowed.measureRow(key, node)}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${windowed.columnCount}, minmax(0, 1fr))`,
            gap: "12px",
            paddingBottom: "12px",
          }}
        >
          {visualRow.map((row, rowIndex) => (
            <TopicCard
              key={row.id || rowIndex}
              row={row}
              t={t}
              onAction={props.onAction}
              pendingOperationKeys={props.pendingOperationKeys}
            />
          ))}
        </div>,
        windowed.middleSpacerAfter === index ? (
          <WindowedGridSpacer
            key={`${key}-middle-spacer`}
            height={windowed.middleSpacerHeight}
          />
        ) : null,
      ])}
      <WindowedGridSpacer height={windowed.bottomSpacerHeight} />
    </div>
  );
}

const LIST_HEADERS: ReadonlyArray<{
  labelKey: SynthesisWorkbenchMessageKey;
  className: string;
}> = [
  { labelKey: "synthesis-column-title", className: "topics-list-title-cell" },
  {
    labelKey: "synthesis-column-definition",
    className: "topics-list-definition-column",
  },
  { labelKey: "synthesis-column-papers", className: "topics-list-center-cell" },
  {
    labelKey: "synthesis-column-source-materials",
    className: "topics-list-center-cell",
  },
  {
    labelKey: "synthesis-column-freshness",
    className: "topics-list-center-cell",
  },
  {
    labelKey: "synthesis-column-discovery",
    className: "topics-list-center-cell",
  },
  {
    labelKey: "synthesis-column-updated",
    className: "topics-list-center-cell",
  },
  {
    labelKey: "synthesis-column-action",
    className: "topics-list-actions-cell",
  },
];

function TopicsTable(props: RegionBodyProps) {
  const { rows, hasAnyTopics, t, onAction } = props;
  const windowed = useWindowedRows(rows, {
    getKey: (row) => row.id,
    resetKey: rows.map((row) => row.id).join("|"),
    estimatedRowHeight: 72,
    overscanPx: 480,
  });
  if (rows.length === 0) {
    return (
      <TopicsEmptyState
        tone={hasAnyTopics ? "default" : "info"}
        {...topicsEmptyStateProps(hasAnyTopics, t)}
        action={
          <CreateTopicButton
            primary
            pendingOperationKeys={props.pendingOperationKeys}
            t={t}
            onAction={onAction}
          />
        }
      />
    );
  }
  return (
    <div
      class="table-wrap topics-table-wrap syn-table-frame zs-scroll-region"
      ref={windowed.scrollRef}
      onScroll={(event) => windowed.onScroll(event)}
      onFocusIn={(event) => windowed.onFocusIn(event)}
    >
      <table class="syn-table topics-list-table">
        <thead>
          <tr>
            {LIST_HEADERS.map((header) => (
              <th key={header.labelKey} class={header.className || undefined}>
                {t(header.labelKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowedTableSpacer
            height={windowed.topSpacerHeight}
            colSpan={LIST_HEADERS.length}
          />
          {windowed.visibleRows.map(
            ({ item: row, index, key }, visibleIndex) => [
              <tr
                key={key || row.id || index}
                data-windowed-row-key={key}
                ref={(node) => windowed.measureRow(key, node)}
              >
                <td class="topics-list-title-cell">
                  <span
                    class="topics-list-title-text"
                    title={row.title || row.id || undefined}
                  >
                    {row.title || row.id || "-"}
                  </span>
                </td>
                <td class="topics-list-definition-column">
                  <span
                    class="topics-list-definition-cell"
                    title={row.definition || undefined}
                  >
                    {row.definition || "-"}
                  </span>
                </td>
                <td class="topics-list-center-cell syn-cell-meta">
                  {row.lifecycle ? "—" : row.paperCount}
                </td>
                <td class="topics-list-center-cell syn-cell-meta">
                  {row.lifecycle ? (
                    "—"
                  ) : (
                    <span class={`badge ${topicSourceMaterialsTone(row)}`}>
                      {topicSourceMaterialsLabel(row, t)}
                    </span>
                  )}
                </td>
                <td class="topics-list-center-cell syn-cell-meta">
                  {row.lifecycle ? (
                    <span class="badge warn">
                      {t(
                        row.lifecycle === "stale"
                          ? "synthesis-topic-planning-stale"
                          : "synthesis-topic-planned",
                      )}
                    </span>
                  ) : (
                    <TopicsBadge
                      value={row.freshness}
                      tone={topicToneFor(row.freshness)}
                      t={t}
                    />
                  )}
                </td>
                <td class="topics-list-center-cell syn-cell-meta">
                  {row.lifecycle ? (
                    "—"
                  ) : (
                    <TopicDiscoveryBadge count={row.candidateCount} t={t} />
                  )}
                </td>
                <td class="topics-list-center-cell syn-cell-meta">
                  {row.updatedAt || "-"}
                </td>
                <td class="topics-list-actions-cell syn-cell-actions">
                  <TopicsActionGroup>
                    {!row.lifecycle ? (
                      <HostCommandButton
                        label={t("synthesis-action-open")}
                        command="openTopicArtifact"
                        args={{ topicId: row.id }}
                        pendingOperationKeys={props.pendingOperationKeys}
                        t={t}
                        onAction={onAction}
                      />
                    ) : null}
                    <TopicWorkflowButton
                      topicId={row.id}
                      lifecycle={row.lifecycle}
                      createAvailable={row.createAvailable}
                      updateAvailable={row.updateAvailable}
                      pendingOperationKeys={props.pendingOperationKeys}
                      t={t}
                      onAction={onAction}
                    />
                    {!row.lifecycle ? (
                      <HostCommandButton
                        label={t("synthesis-action-delete")}
                        command="deleteTopicArtifact"
                        args={{ topicId: row.id }}
                        variant="danger"
                        pendingOperationKeys={props.pendingOperationKeys}
                        t={t}
                        onAction={onAction}
                      />
                    ) : null}
                  </TopicsActionGroup>
                </td>
              </tr>,
              windowed.middleSpacerAfter === visibleIndex ? (
                <WindowedTableSpacer
                  key={`${key}-middle-spacer`}
                  height={windowed.middleSpacerHeight}
                  colSpan={LIST_HEADERS.length}
                />
              ) : null,
            ],
          )}
          <WindowedTableSpacer
            height={windowed.bottomSpacerHeight}
            colSpan={LIST_HEADERS.length}
          />
        </tbody>
      </table>
    </div>
  );
}

const FRESHNESS_FILTER_OPTIONS: ReadonlyArray<{
  value: "all" | "fresh" | "stale" | "dirty";
  labelKey: SynthesisWorkbenchMessageKey;
}> = [
  { value: "all", labelKey: "synthesis-filter-all" },
  { value: "fresh", labelKey: "synthesis-status-fresh" },
  { value: "stale", labelKey: "synthesis-status-stale" },
  { value: "dirty", labelKey: "synthesis-status-dirty" },
];

function matchesTopicFreshness(
  row: TopicArtifactRowView,
  filter: "all" | "fresh" | "stale" | "dirty",
): boolean {
  if (filter === "all") return true;
  const f = (row.freshness || "").trim().toLowerCase();
  if (filter === "fresh") {
    return (
      !row.lifecycle && (f === "fresh" || f === "ready" || f === "complete")
    );
  }
  if (filter === "stale") {
    return row.lifecycle === "stale" || f === "stale";
  }
  if (filter === "dirty") {
    return f === "dirty" || f === "needs_refresh" || f === "missing";
  }
  return true;
}

const TOPICS_PAGE_SIZE = 50;

export const TopicsRegion = memo(
  function TopicsRegion(props: TopicsRegionProps) {
    const { selection, t, onAction } = props;
    const [freshnessFilter, setFreshnessFilter] = useState<
      "all" | "fresh" | "stale" | "dirty"
    >("all");
    const pageContext = JSON.stringify([
      selection.libraryId ?? null,
      selection.search,
      selection.sort,
      freshnessFilter,
    ]);
    const [pageState, setPageState] = useState(() => ({
      page: 1,
      context: pageContext,
    }));
    const filteredRows =
      freshnessFilter === "all"
        ? selection.rows
        : selection.rows.filter((row) =>
            matchesTopicFreshness(row, freshnessFilter),
          );
    const availablePages = Math.ceil(filteredRows.length / TOPICS_PAGE_SIZE);
    const partial = selection.loading === true || selection.incomplete === true;
    const totalPages = partial ? null : availablePages;
    const requestedPage =
      pageState.context === pageContext ? pageState.page : 1;
    const displayedPage =
      availablePages === 0
        ? 0
        : Math.min(Math.max(1, requestedPage), availablePages);
    useEffect(() => {
      if (
        pageState.context !== pageContext ||
        pageState.page !== displayedPage
      ) {
        setPageState({ page: displayedPage, context: pageContext });
      }
    }, [displayedPage, pageContext, pageState.context, pageState.page]);

    const pageRows =
      displayedPage === 0
        ? []
        : filteredRows.slice(
            (displayedPage - 1) * TOPICS_PAGE_SIZE,
            displayedPage * TOPICS_PAGE_SIZE,
          );
    const navigateToPage = (target: number) => {
      if (availablePages === 0) return;
      const nextPage = Math.min(Math.max(1, target), availablePages);
      if (nextPage === displayedPage) return;
      setPageState({ page: nextPage, context: pageContext });
    };
    const navigateDirection = (direction: SynthesisPaginationDirection) => {
      if (direction === "first") {
        navigateToPage(1);
      } else if (direction === "previous") {
        navigateToPage(displayedPage - 1);
      } else {
        navigateToPage(displayedPage + 1);
      }
    };
    const bodyProps: RegionBodyProps = {
      rows: pageRows,
      hasAnyTopics: selection.hasAnyTopics,
      pendingOperationKeys: selection.pendingOperationKeys,
      t,
      onAction,
    };
    return (
      <div
        class="panel topics-panel zs-fill-col"
        data-region-content="synthesis-topics"
      >
        <div class="panel-header panel-toolbar zs-panel-header topics-panel-header">
          <div class="filters topics-filter-bar">
            <input
              type="search"
              data-synthesis-control-key="registry.search"
              placeholder={t("synthesis-search")}
              value={selection.search}
              onInput={(event) =>
                onAction("setFilters", {
                  artifacts: {
                    search: (event.target as HTMLInputElement).value,
                  },
                })
              }
            />
            {selection.viewMode !== "graph" ? (
              <div
                class="topics-freshness-pills"
                role="group"
                aria-label={t("synthesis-column-freshness")}
              >
                {FRESHNESS_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    class={`zs-filter-pill${freshnessFilter === opt.value ? " active" : ""}`}
                    data-topic-freshness={opt.value}
                    aria-pressed={
                      freshnessFilter === opt.value ? "true" : "false"
                    }
                    onClick={() => setFreshnessFilter(opt.value)}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            ) : null}
            <select
              value={selection.sort}
              onChange={(event) =>
                onAction("setFilters", {
                  artifacts: {
                    sort: (event.target as HTMLSelectElement).value,
                  },
                })
              }
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(SORT_LABEL_KEYS[option])}
                </option>
              ))}
            </select>
          </div>
          <div class="zs-panel-header-actions topics-header-actions">
            <div
              class="syn-seg-control topics-view-switcher"
              role="group"
              aria-label={t("synthesis-tab-topics")}
            >
              {VIEW_MODES.map((view) => (
                <button
                  key={view.mode}
                  type="button"
                  class={selection.viewMode === view.mode ? "active" : ""}
                  aria-pressed={
                    selection.viewMode === view.mode ? "true" : "false"
                  }
                  onClick={() =>
                    onAction("setFilters", {
                      artifacts: { viewMode: view.mode },
                    })
                  }
                >
                  <span
                    class={`zs-icon zs-icon-sm ${view.iconClass}`}
                    aria-hidden="true"
                  />
                  {t(view.labelKey)}
                </button>
              ))}
            </div>
            <CreateTopicButton
              primary
              pendingOperationKeys={selection.pendingOperationKeys}
              t={t}
              onAction={onAction}
            />
            <HostCommandButton
              label={t("synthesis-action-purge-deleted")}
              command="purgeDeletedTopicArtifacts"
              pendingOperationKeys={selection.pendingOperationKeys}
              t={t}
              onAction={onAction}
            />
          </div>
        </div>
        {partial ? (
          <div
            class="registry-index-count-status topics-sync-state"
            role="status"
          >
            {selection.loading ? (
              <>
                <span class="button-spinner" aria-hidden="true" />
                <span>{t("synthesis-explorer-loading")}</span>
              </>
            ) : null}
            {selection.incomplete ? (
              <button
                type="button"
                data-synthesis-action="refresh"
                onClick={() => onAction("refresh", {})}
              >
                {t("synthesis-action-retry")}
              </button>
            ) : null}
          </div>
        ) : null}
        {selection.viewMode === "graph" ? (
          <TopicGraphPanel
            graph={selection.graph || EMPTY_TOPIC_GRAPH_SELECTION}
            partial={partial}
            pendingOperationKeys={selection.pendingOperationKeys}
            t={t}
            onAction={onAction}
          />
        ) : partial && !pageRows.length ? null : selection.viewMode ===
          "grid" ? (
          <TopicsGrid {...bodyProps} />
        ) : (
          <TopicsTable {...bodyProps} />
        )}
        {selection.viewMode !== "graph" ? (
          <SynthesisPagination
            className="registry-index-pagination topics-pagination"
            ariaLabel={t("synthesis-tab-topics")}
            count={
              partial ? null : (
                <span class="topics-pagination-count">
                  {t("synthesis-topic-count", { count: filteredRows.length })}
                </span>
              )
            }
            dataWindow={displayedPage}
            page={displayedPage}
            totalPages={totalPages}
            hasPrevious={displayedPage > 1}
            hasNext={displayedPage < availablePages}
            onNavigateDirection={navigateDirection}
            onNavigatePage={navigateToPage}
            t={t}
          />
        ) : null}
        {selection.deletedCount > 0 ? (
          <p class="muted topics-deleted-notice">
            {t("synthesis-deleted-artifacts-waiting", {
              count: selection.deletedCount,
            })}
          </p>
        ) : null}
      </div>
    );
  },
  (prev, next) =>
    prev.t === next.t &&
    prev.onAction === next.onAction &&
    equalBySignature(prev.selection, next.selection),
);
