/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

import { equalBySignature } from "../../shared/regionEquality";
import type {
  DashboardActionHandler,
  DashboardHostActionName,
} from "../../shared/dashboardWireContract";

// Home surface of the dashboard page: full-bleed sticky view header, top-pinned
// 5-cell hairline KPI strip, searchable & collapsible workflow quick-launch
// grid with descriptions and labeled actions, and active-task table with status
// pills, backend filter, search, and row actions.

export type DashboardHomeBubble = {
  workflowId: string;
  title: string;
  description: string;
  officialBadgeText: string;
  coreBadgeText: string;
  runLabel: string;
  runTitle: string;
  runAriaLabel: string;
  runDisabled: boolean;
  docLabel: string;
  docTitle: string;
  docAriaLabel: string;
  settingsLabel: string;
  settingsTitle: string;
  settingsAriaLabel: string;
  settingsDisabled: boolean;
};

export type DashboardHomeSummaryCardKey =
  | "total"
  | "running"
  | "succeeded"
  | "failed"
  | "canceled";

export type DashboardHomeSummaryCard = {
  key: DashboardHomeSummaryCardKey;
  label: string;
  value: string;
};

export type DashboardHomeRunningRow = {
  taskId: string;
  taskName: string;
  workflowLabel: string;
  backendLabel: string;
  state: string;
  statusText: string;
  statusClass: string;
  updatedAtText: string;
  backendId: string;
  backendType: string;
  runKey: string;
  requestId: string;
  requestKind: string;
};

export type DashboardHomeDocView = {
  workflowId: string;
  title: string;
  html: string;
  markdown: string;
  baseFileUri: string;
  missingReadme: boolean;
  missingReadmeText: string;
  backLabel: string;
};

export type DashboardHomeSelection = {
  kind: "summary" | "doc";
  pageTitle: string;
  generatedAtText: string;
  bubblesTitle: string;
  workflowSearchPlaceholder: string;
  workflowSearchEmptyText: string;
  workflowCollapseLabel: string;
  workflowExpandLabel: string;
  bubbles: DashboardHomeBubble[];
  summaryTitle: string;
  cards: DashboardHomeSummaryCard[];
  runningTitle: string;
  runningEmptyText: string;
  runningColumns: string[];
  runningRows: DashboardHomeRunningRow[];
  openRunLabel: string;
  openLogsLabel?: string;
  filterAllStatusLabel: string;
  filterWaitingLabel: string;
  filterAllBackendsLabel: string;
  filterPlaceholder: string;
  filterResetLabel: string;
  filterEmptyText: string;
  doc: DashboardHomeDocView | null;
};

type DashboardHomeAction = Extract<
  DashboardHostActionName,
  | "run-home-workflow"
  | "open-home-workflow-doc"
  | "open-home-workflow-settings"
  | "open-running-task"
  | "open-log-diagnostics"
  | "close-home-workflow-doc"
>;

type HomeRegionProps = {
  selection: DashboardHomeSelection;
  onAction: DashboardActionHandler<DashboardHomeAction>;
  onHomeWorkflowDocScroll?: (workflowId: string, scrollTop: number) => void;
  homeWorkflowDocScrollTop?: number;
};

type DashboardMarkdownRenderer = {
  renderInto?: (
    target: HTMLElement,
    markdown: string,
    options: Record<string, unknown>,
  ) => void;
};

function dashboardMarkdownRenderer(): DashboardMarkdownRenderer | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window as typeof window & {
      ZoteroSkillsMarkdownRenderer?: DashboardMarkdownRenderer;
    }
  ).ZoteroSkillsMarkdownRenderer;
}

const TERMINAL_STATES = new Set(["succeeded", "failed", "canceled"]);
const WAITING_STATES = new Set([
  "waiting-user",
  "waiting_user",
  "waiting-auth",
  "waiting_auth",
  "permission-required",
  "auth-required",
]);

type HomeStatusFilterValue = "" | DashboardHomeSummaryCardKey | "waiting";

function matchesHomeStatusFilter(
  row: DashboardHomeRunningRow,
  statusFilter: HomeStatusFilterValue,
): boolean {
  if (!statusFilter || statusFilter === "total") return true;
  const state = String(row.state || "")
    .trim()
    .toLowerCase();
  if (statusFilter === "waiting") {
    return WAITING_STATES.has(state);
  }
  if (statusFilter === "running") {
    return !TERMINAL_STATES.has(state);
  }
  if (statusFilter === "succeeded") {
    return (
      state === "succeeded" || state === "success" || state === "completed"
    );
  }
  if (statusFilter === "failed") {
    return (
      state === "failed" ||
      state === "error" ||
      state === "errored" ||
      state === "failed-retriable"
    );
  }
  return state === statusFilter;
}

function kpiDotClass(key: DashboardHomeSummaryCardKey): string {
  if (key === "running") return "running";
  if (key === "succeeded") return "succeeded";
  if (key === "failed") return "failed";
  return "";
}

function kpiToneClass(key: DashboardHomeSummaryCardKey): string {
  if (key === "running") return "tone-running";
  if (key === "succeeded") return "tone-succeeded";
  if (key === "failed") return "tone-failed";
  if (key === "canceled") return "tone-muted";
  return "";
}

function WorkflowBubble(props: {
  bubble: DashboardHomeBubble;
  onAction: HomeRegionProps["onAction"];
}) {
  const { bubble, onAction } = props;
  const workflowId = bubble.workflowId || "";
  return (
    <article class="workflow-bubble">
      <div class="workflow-bubble-top">
        <div class="workflow-bubble-title">
          <span class="workflow-bubble-title-text" title={bubble.title}>
            {bubble.title}
          </span>
          {bubble.officialBadgeText || bubble.coreBadgeText ? (
            <div class="workflow-bubble-badges">
              {bubble.officialBadgeText ? (
                <span class="workflow-bubble-official-badge">
                  {bubble.officialBadgeText}
                </span>
              ) : null}
              {bubble.coreBadgeText ? (
                <span class="workflow-bubble-core-badge">
                  {bubble.coreBadgeText}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {bubble.description ? (
          <p class="workflow-bubble-desc" title={bubble.description}>
            {bubble.description}
          </p>
        ) : null}
      </div>
      <div class="workflow-bubble-actions">
        <div class="workflow-bubble-secondary-actions">
          <button
            type="button"
            class="btn ghost xs workflow-bubble-btn"
            title={bubble.docTitle}
            aria-label={bubble.docAriaLabel}
            onClick={() => onAction("open-home-workflow-doc", { workflowId })}
          >
            <span
              class="zs-icon zs-icon-sm workflow-bubble-icon workflow-bubble-icon-doc zs-icon-description"
              aria-hidden="true"
            />
            <span>{bubble.docLabel}</span>
          </button>
          <button
            type="button"
            class="btn ghost xs workflow-bubble-btn"
            title={bubble.settingsTitle}
            aria-label={bubble.settingsAriaLabel}
            disabled={bubble.settingsDisabled}
            onClick={() => {
              if (bubble.settingsDisabled) return;
              onAction("open-home-workflow-settings", { workflowId });
            }}
          >
            <span
              class="zs-icon zs-icon-sm workflow-bubble-icon workflow-bubble-icon-settings zs-icon-settings"
              aria-hidden="true"
            />
            <span>{bubble.settingsLabel}</span>
          </button>
        </div>
        <button
          type="button"
          class="btn primary xs workflow-bubble-btn workflow-bubble-run-btn"
          title={bubble.runTitle}
          aria-label={bubble.runAriaLabel}
          disabled={bubble.runDisabled}
          onClick={() => {
            if (bubble.runDisabled) return;
            onAction("run-home-workflow", { workflowId });
          }}
        >
          <span
            class="zs-icon zs-icon-sm workflow-bubble-icon workflow-bubble-icon-run zs-icon-play-arrow"
            aria-hidden="true"
          />
          <span>{bubble.runLabel}</span>
        </button>
      </div>
    </article>
  );
}

function RunningTaskTable(props: {
  selection: DashboardHomeSelection;
  rows: DashboardHomeRunningRow[];
  hasActiveFilter: boolean;
  onResetFilters: () => void;
  onAction: HomeRegionProps["onAction"];
}) {
  const { selection, rows, hasActiveFilter, onResetFilters, onAction } = props;
  if (selection.runningRows.length === 0) {
    return (
      <div class="panel dash-table-frame">
        <div class="empty dash-empty-state">
          <div class="dash-empty-title">{selection.runningEmptyText}</div>
        </div>
      </div>
    );
  }
  if (rows.length === 0 && hasActiveFilter) {
    return (
      <div class="panel dash-table-frame">
        <div class="empty dash-empty-state">
          <div class="dash-empty-title">{selection.filterEmptyText}</div>
          <button type="button" class="btn sm" onClick={onResetFilters}>
            {selection.filterResetLabel}
          </button>
        </div>
      </div>
    );
  }
  const openTaskPayload = (row: DashboardHomeRunningRow) => ({
    taskId: row.taskId,
    backendId: row.backendId,
    backendType: row.backendType,
    runKey: row.runKey,
    requestId: row.requestId,
    requestKind: row.requestKind,
  });

  return (
    <div class="panel dash-table-frame home-running-panel">
      <div class="table-wrap home-running-table-wrap">
        <table>
          <thead>
            <tr>
              {selection.runningColumns.map((column, index) => (
                <th
                  key={`${column}:${index}`}
                  class={
                    index === selection.runningColumns.length - 1
                      ? "right-cell"
                      : undefined
                  }
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.taskId}
                class="clickable"
                onClick={() =>
                  onAction("open-running-task", openTaskPayload(row))
                }
              >
                <td class="cell-truncate" title={row.taskName || undefined}>
                  <div class="cell-primary">{row.taskName || "-"}</div>
                  {row.requestId ? (
                    <div class="cell-sub mono">{row.requestId}</div>
                  ) : null}
                </td>
                <td
                  class="cell-truncate"
                  title={row.workflowLabel || undefined}
                >
                  {row.workflowLabel || "-"}
                </td>
                <td class="cell-truncate" title={row.backendLabel || undefined}>
                  <span class="cell-nowrap">{row.backendLabel || "-"}</span>
                </td>
                <td class="center-cell">
                  <span class={row.statusClass}>{row.statusText}</span>
                </td>
                <td class="center-cell cell-nowrap mono">
                  {row.updatedAtText}
                </td>
                <td class="actions-cell">
                  <div class="row-actions">
                    <button
                      type="button"
                      class="btn ghost xs"
                      onClick={(event) => {
                        event.stopPropagation();
                        onAction("open-running-task", openTaskPayload(row));
                      }}
                    >
                      {selection.openRunLabel}
                    </button>
                    {selection.openLogsLabel && row.backendId && row.taskId ? (
                      <button
                        type="button"
                        class="btn ghost xs"
                        data-role="home-task-open-logs"
                        onClick={(event) => {
                          event.stopPropagation();
                          onAction("open-log-diagnostics", {
                            backendId: row.backendId,
                            taskId: row.taskId,
                          });
                        }}
                      >
                        {selection.openLogsLabel}
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HomeDocViewSection(props: {
  doc: DashboardHomeDocView;
  bubble: DashboardHomeBubble | undefined;
  onAction: HomeRegionProps["onAction"];
  onScroll?: HomeRegionProps["onHomeWorkflowDocScroll"];
  scrollTop: number;
}) {
  const { doc, bubble, onAction, onScroll, scrollTop } = props;
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = contentRef.current;
    if (!target) return;
    target.textContent = "";
    const renderInto = dashboardMarkdownRenderer()?.renderInto;
    if (typeof renderInto === "function") {
      renderInto(target, doc.markdown || "", {
        profile: "document",
        baseFileUri: doc.baseFileUri || "",
        headingIdPrefix: "workflow-doc-heading",
      });
    } else {
      target.innerHTML = doc.html || "";
    }
    target.scrollTop = scrollTop;
  }, [
    doc.workflowId,
    doc.markdown,
    doc.baseFileUri,
    doc.html,
    doc.missingReadme,
  ]);
  return (
    <section class="workflow-doc-section">
      <header class="workflow-doc-header">
        <button
          type="button"
          class="zs-back-link"
          onClick={() => onAction("close-home-workflow-doc", {})}
        >
          <span
            class="zs-icon zs-icon-sm zs-icon-arrow-back"
            aria-hidden="true"
          />
          <span>{doc.backLabel}</span>
        </button>
        <div class="workflow-doc-header-left">
          <h2 class="page-title">{doc.title}</h2>
          <span class="dash-badge mono">{doc.workflowId}</span>
        </div>
        {bubble ? (
          <div class="dash-view-actions">
            <button
              type="button"
              class="btn sm"
              disabled={bubble.settingsDisabled}
              onClick={() =>
                onAction("open-home-workflow-settings", {
                  workflowId: doc.workflowId,
                })
              }
            >
              {bubble.settingsLabel}
            </button>
            <button
              type="button"
              class="btn primary sm"
              disabled={bubble.runDisabled}
              title={bubble.runTitle}
              onClick={() =>
                onAction("run-home-workflow", { workflowId: doc.workflowId })
              }
            >
              {bubble.runLabel}
            </button>
          </div>
        ) : null}
      </header>
      <div class="workflow-doc-panel">
        {doc.missingReadme ? (
          <div
            key="missing"
            class="workflow-doc-content markdown-body"
            data-workflow-id={doc.workflowId}
          >
            <div class="empty">{doc.missingReadmeText}</div>
          </div>
        ) : (
          <div
            key="markdown"
            class="workflow-doc-content markdown-body"
            data-workflow-id={doc.workflowId}
            ref={contentRef}
            onScroll={(event) =>
              onScroll?.(
                doc.workflowId,
                (event.currentTarget as HTMLElement).scrollTop,
              )
            }
          />
        )}
      </div>
    </section>
  );
}

export const HomeRegion = memo(
  function HomeRegion(props: HomeRegionProps) {
    const { selection, onAction } = props;
    const [workflowQuery, setWorkflowQuery] = useState("");
    const [workflowsCollapsed, setWorkflowsCollapsed] = useState(false);
    const [taskQuery, setTaskQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<HomeStatusFilterValue>("");
    const [backendFilter, setBackendFilter] = useState("");

    if (selection.kind === "doc" && selection.doc) {
      const matchedBubble = selection.bubbles.find(
        (entry) => entry.workflowId === selection.doc!.workflowId,
      );
      return (
        <div class="dashboard-home" data-region-content="dashboard-home">
          <HomeDocViewSection
            doc={selection.doc}
            bubble={matchedBubble}
            onAction={onAction}
            onScroll={props.onHomeWorkflowDocScroll}
            scrollTop={props.homeWorkflowDocScrollTop || 0}
          />
        </div>
      );
    }

    const wfNeedle = workflowQuery.trim().toLowerCase();
    const visibleBubbles = wfNeedle
      ? selection.bubbles.filter(
          (bubble) =>
            bubble.title.toLowerCase().includes(wfNeedle) ||
            bubble.workflowId.toLowerCase().includes(wfNeedle) ||
            bubble.description.toLowerCase().includes(wfNeedle),
        )
      : selection.bubbles;

    const backendOptions = Array.from(
      new Map(
        selection.runningRows
          .filter((row) => row.backendId || row.backendLabel)
          .map((row) => [
            row.backendId || row.backendLabel,
            row.backendLabel || row.backendId,
          ]),
      ).entries(),
    );

    const needle = taskQuery.trim().toLowerCase();
    const hasActiveFilter = Boolean(needle || statusFilter || backendFilter);
    const filteredRows = hasActiveFilter
      ? selection.runningRows.filter((row) => {
          if (!matchesHomeStatusFilter(row, statusFilter)) return false;
          if (
            backendFilter &&
            (row.backendId || row.backendLabel) !== backendFilter
          ) {
            return false;
          }
          if (!needle) return true;
          return (
            row.taskName.toLowerCase().includes(needle) ||
            row.workflowLabel.toLowerCase().includes(needle) ||
            row.backendLabel.toLowerCase().includes(needle) ||
            row.requestId.toLowerCase().includes(needle) ||
            row.statusText.toLowerCase().includes(needle)
          );
        })
      : selection.runningRows;

    const resetTaskFilters = () => {
      setTaskQuery("");
      setStatusFilter("");
      setBackendFilter("");
    };

    const handleCardClick = (key: DashboardHomeSummaryCardKey) => {
      if (key === "total") {
        setStatusFilter("");
        return;
      }
      setStatusFilter((prev) => (prev === key ? "" : key));
    };

    const cardLabelByKey = new Map(
      selection.cards.map((card) => [card.key, card.label]),
    );
    const statusPills: Array<{ id: HomeStatusFilterValue; label: string }> = [
      { id: "", label: selection.filterAllStatusLabel },
      { id: "running", label: cardLabelByKey.get("running") || "Running" },
      { id: "waiting", label: selection.filterWaitingLabel },
      {
        id: "succeeded",
        label: cardLabelByKey.get("succeeded") || "Succeeded",
      },
      { id: "failed", label: cardLabelByKey.get("failed") || "Failed" },
      { id: "canceled", label: cardLabelByKey.get("canceled") || "Canceled" },
    ];

    return (
      <div class="dashboard-home" data-region-content="dashboard-home">
        <header class="dash-view-header">
          <div class="dash-view-title-group">
            <h2 class="page-title">{selection.pageTitle}</h2>
            {selection.generatedAtText ? (
              <span class="dash-view-sub mono">
                {selection.generatedAtText}
              </span>
            ) : null}
          </div>
        </header>

        <div class="zs-scroll-region dash-panel-scroll">
          {/* 1. Top-pinned 5-cell hairline KPI strip */}
          <section aria-label={selection.summaryTitle}>
            <div class="cards dash-kpi-strip">
              {selection.cards.map((card) => {
                const isActive =
                  card.key === "total"
                    ? statusFilter === ""
                    : statusFilter === card.key;
                const dot = kpiDotClass(card.key);
                return (
                  <button
                    type="button"
                    key={card.key}
                    class={`card dash-kpi-cell card-filter-btn card--${card.key} ${kpiToneClass(card.key)}${
                      isActive && statusFilter !== "" ? " is-filter-active" : ""
                    }`}
                    data-summary-card={card.key}
                    aria-pressed={isActive ? "true" : "false"}
                    onClick={() => handleCardClick(card.key)}
                  >
                    <span class="card-label dash-kpi-label">
                      {dot ? (
                        <span class={`status-dot ${dot}`} aria-hidden="true" />
                      ) : null}
                      <span>{card.label}</span>
                    </span>
                    <span class="card-value dash-kpi-value">{card.value}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Workflow quick-launch grid (searchable + collapsible) */}
          {selection.bubbles.length > 0 ? (
            <section class="dash-section workflow-bubbles-section">
              <div class="dash-section-head">
                <div class="dash-toolbar-group">
                  <h3 class="section-title">{selection.bubblesTitle}</h3>
                  <span class="count-pill">
                    {String(visibleBubbles.length)}
                  </span>
                </div>
                <div class="dash-toolbar-group">
                  <input
                    type="search"
                    class="dash-input dash-input-sm"
                    data-role="home-workflow-search"
                    value={workflowQuery}
                    placeholder={selection.workflowSearchPlaceholder}
                    aria-label={selection.workflowSearchPlaceholder}
                    onInput={(event) =>
                      setWorkflowQuery(
                        (event.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                  <button
                    type="button"
                    class="btn ghost sm"
                    data-role="home-workflows-toggle"
                    aria-expanded={workflowsCollapsed ? "false" : "true"}
                    onClick={() => setWorkflowsCollapsed((prev) => !prev)}
                  >
                    {workflowsCollapsed
                      ? selection.workflowExpandLabel
                      : selection.workflowCollapseLabel}
                  </button>
                </div>
              </div>
              {!workflowsCollapsed ? (
                visibleBubbles.length > 0 ? (
                  <div class="workflow-bubbles-wrap">
                    {visibleBubbles.map((bubble) => (
                      <WorkflowBubble
                        key={bubble.workflowId}
                        bubble={bubble}
                        onAction={onAction}
                      />
                    ))}
                  </div>
                ) : (
                  <div class="panel dash-table-frame">
                    <div class="empty">{selection.workflowSearchEmptyText}</div>
                  </div>
                )
              ) : null}
            </section>
          ) : null}

          {/* 3. Running / active tasks table with pills + backend filter + search */}
          <section class="dash-section">
            <div class="dash-section-head">
              <div class="dash-toolbar-group">
                <h3 class="section-title">{selection.runningTitle}</h3>
                <span class="count-pill">{String(filteredRows.length)}</span>
              </div>
            </div>

            {selection.runningRows.length > 0 || hasActiveFilter ? (
              <div class="dash-toolbar-row">
                <div class="dash-toolbar-group">
                  {statusPills.map((pill) => (
                    <button
                      type="button"
                      key={pill.id || "all"}
                      class="dash-filter-pill"
                      data-home-status-pill={pill.id || "all"}
                      aria-pressed={statusFilter === pill.id ? "true" : "false"}
                      onClick={() => setStatusFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                <div class="dash-toolbar-group">
                  {backendOptions.length > 1 ? (
                    <select
                      class="dash-select dash-select-sm"
                      data-role="home-backend-filter"
                      aria-label={selection.filterAllBackendsLabel}
                      value={backendFilter}
                      onChange={(event) =>
                        setBackendFilter(
                          (event.currentTarget as HTMLSelectElement).value,
                        )
                      }
                    >
                      <option value="">
                        {selection.filterAllBackendsLabel}
                      </option>
                      {backendOptions.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <input
                    type="search"
                    class="dash-input dash-input-sm home-running-search"
                    data-role="home-running-search"
                    value={taskQuery}
                    placeholder={selection.filterPlaceholder}
                    aria-label={selection.filterPlaceholder}
                    onInput={(event) =>
                      setTaskQuery(
                        (event.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                  {hasActiveFilter ? (
                    <button
                      type="button"
                      class="btn ghost sm"
                      data-role="home-running-filter-reset"
                      onClick={resetTaskFilters}
                    >
                      {selection.filterResetLabel}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <RunningTaskTable
              selection={selection}
              rows={filteredRows}
              hasActiveFilter={hasActiveFilter}
              onResetFilters={resetTaskFilters}
              onAction={onAction}
            />
          </section>
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.onAction === next.onAction &&
    equalBySignature(prev.selection, next.selection),
);
