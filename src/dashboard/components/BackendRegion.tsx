/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import { memo } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { equalBySignature } from "../../shared/regionEquality";
import type {
  DashboardActionHandler,
  DashboardHostActionName,
} from "../../shared/dashboardWireContract";

// Backend surface of the dashboard page: full-bleed view header with health
// status dot, type badge, endpoint, and Runs/Management segmented toggle;
// full-height Generic HTTP split view (tasks + bound logs + payload inspector);
// and searchable ACP/SkillRunner runs workspace with on-demand run detail pane.

export type DashboardBackendKind = "generic" | "skillrunner" | "acp";

export type DashboardBackendTaskRow = {
  id: string;
  taskName: string;
  workflowLabel: string;
  engine: string;
  statusText: string;
  statusClass: string;
  requestId: string;
  runKey: string;
  queueId: string;
  requestKind: string;
  terminal: boolean;
  updatedAtText: string;
};

export type DashboardBackendLogRow = {
  id: string;
  timeText: string;
  levelText: string;
  levelBadgeClass: string;
  stage: string;
  scope: string;
  message: string;
  requestId: string;
  jobId: string;
};

export type DashboardBackendTaskTableSelection = {
  panelClassName: string;
  columns: string[];
  emptyText: string;
  selectedId: string;
  rows: DashboardBackendTaskRow[];
};

export type DashboardBackendLogsSelection = {
  title: string;
  boundTaskText: string;
  boundRequestIdText: string;
  boundJobIdText: string;
  emptyText: string;
  columns: string[];
  rows: DashboardBackendLogRow[];
  selectedLogEntryId: string;
  detailTitle: string;
  detailText: string;
};

export type DashboardBackendSelection = {
  present: boolean;
  emptyText: string;
  kind: DashboardBackendKind;
  backendId: string;
  backendType: string;
  endpoint?: string;
  health?: "online" | "degraded" | "offline";
  activeCount?: number;
  title: string;
  subview: "runs" | "management";
  managementUiUrl: string;
  scrollKey: string;
  labels: {
    openDiagnostics: string;
    viewTask: string;
    openRun: string;
    cancelRun: string;
    cancelQueued: string;
    closeManagement: string;
    openManagementExternal: string;
    refreshModelCache: string;
    openManagement: string;
    managementLoadFailed: string;
    managementLoading: string;
    searchRunsPlaceholder?: string;
    runDetailsTitle?: string;
    copyRequestId?: string;
    copied?: string;
    close?: string;
    runsTab?: string;
    managementTab?: string;
    colStatus?: string;
    colWorkflow?: string;
    colEngine?: string;
    colRequestId?: string;
    colUpdatedAt?: string;
    summaryTotal?: string;
    summaryRunning?: string;
    summarySucceeded?: string;
    summaryFailed?: string;
  };
  selectedLogTaskId: string;
  taskTable: DashboardBackendTaskTableSelection;
  logs: DashboardBackendLogsSelection | null;
};

export type DashboardBackendAction = Extract<
  DashboardHostActionName,
  | "open-log-diagnostics"
  | "select-log-task"
  | "select-log-entry"
  | "open-run"
  | "cancel-run"
  | "cancel-queued-workflow-unit"
  | "show-runs"
  | "open-management"
  | "open-management-external"
  | "refresh-model-cache"
  | "mount-management-host"
  | "open-acp-skill-runs"
>;

export type BackendRegionProps = {
  selection: DashboardBackendSelection;
  onAction: DashboardActionHandler<DashboardBackendAction>;
  onTaskTableScroll?: (scrollKey: string, scrollTop: number) => void;
  taskScrollTop?: number;
};

export function isDashboardTaskTerminal(
  state: unknown,
  semantics: { terminal?: boolean } | null | undefined,
): boolean {
  if (semantics && typeof semantics.terminal === "boolean") {
    return semantics.terminal;
  }
  const normalized = String(state || "")
    .trim()
    .toLowerCase();
  return (
    normalized === "succeeded" ||
    normalized === "failed" ||
    normalized === "canceled"
  );
}

function copyTextFallback(text: string): Promise<void> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    return navigator.clipboard.writeText(text);
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
    return Promise.resolve();
  } finally {
    textarea.remove();
  }
}

type TaskTableRowBase = { id: string };

type TaskTableProps<Row extends TaskTableRowBase> = {
  panelClassName?: string;
  tableWrapClassName?: string;
  tableClassName?: string;
  flush?: boolean;
  scrollKey?: string;
  initialScrollTop?: number;
  columns: string[];
  rows: Row[];
  emptyText: string;
  selectedId?: string;
  onRowClick?: (row: Row) => void;
  rowClassName?: (row: Row) => string;
  renderRowCells: (row: Row) => ComponentChildren;
  onScroll?: (scrollKey: string, scrollTop: number) => void;
};

function TaskTable<Row extends TaskTableRowBase>(props: TaskTableProps<Row>) {
  const scrollKey = String(props.scrollKey || "").trim();
  const wrapRef = useRef<HTMLDivElement>(null);
  const latestScrollTop = useRef(props.initialScrollTop || 0);
  latestScrollTop.current = props.initialScrollTop || 0;
  useLayoutEffect(() => {
    if (!scrollKey) return;
    const node = wrapRef.current;
    if (node && latestScrollTop.current > 0) {
      node.scrollTop = latestScrollTop.current;
    }
  }, [scrollKey]);

  const panelClass = [
    props.flush ? "backend-task-panel" : "panel backend-task-panel",
    props.panelClassName || "",
  ]
    .filter(Boolean)
    .join(" ");
  if (props.rows.length === 0) {
    return (
      <div class={panelClass}>
        <div class="empty dash-empty-state">{props.emptyText}</div>
      </div>
    );
  }
  const wrapClass = ["table-wrap", props.tableWrapClassName || ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div class={panelClass}>
      <div
        key={scrollKey}
        ref={wrapRef}
        class={wrapClass}
        onScroll={
          scrollKey && props.onScroll
            ? (event) =>
                props.onScroll!(
                  scrollKey,
                  (event.currentTarget as HTMLDivElement).scrollTop || 0,
                )
            : undefined
        }
      >
        <table class={props.tableClassName || undefined}>
          <thead>
            <tr>
              {props.columns.map((column, index) => (
                <th key={index}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row) => {
              const trClass = [
                props.selectedId && props.selectedId === row.id
                  ? "selected"
                  : "",
                props.onRowClick ? "clickable" : "",
                props.rowClassName ? props.rowClassName(row) : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr
                  key={row.id}
                  class={trClass || undefined}
                  onClick={
                    props.onRowClick ? () => props.onRowClick!(row) : undefined
                  }
                >
                  {props.renderRowCells(row)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusBadge(props: { statusClass: string; statusText: string }) {
  return <span class={props.statusClass}>{props.statusText}</span>;
}

function CancelQueuedButton(props: {
  label: string;
  queueId: string;
  onAction: BackendRegionProps["onAction"];
}) {
  const { label, queueId, onAction } = props;
  return (
    <button
      type="button"
      class="btn xs danger icon-btn"
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onAction("cancel-queued-workflow-unit", { queueId });
      }}
    >
      <span class="zs-icon zs-icon-sm zs-icon-close" aria-hidden="true" />
    </button>
  );
}

function GenericTaskRowCells(props: {
  selection: DashboardBackendSelection;
  row: DashboardBackendTaskRow;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, row, onAction } = props;
  const backendId = selection.backendId;
  const showRunActions =
    selection.backendType.trim() === "acp" &&
    row.requestKind.trim() === "skillrunner.job.v1" &&
    !!row.requestId;
  return (
    <>
      <td class="cell-truncate" title={row.taskName || undefined}>
        <div class="cell-primary">{row.taskName}</div>
        {row.requestId ? (
          <div class="cell-sub mono">{row.requestId}</div>
        ) : null}
      </td>
      <td class="cell-truncate" title={row.workflowLabel || undefined}>
        {row.workflowLabel}
      </td>
      <td class="center-cell">
        <StatusBadge
          statusClass={row.statusClass}
          statusText={row.statusText}
        />
      </td>
      <td class="mono cell-nowrap">{row.requestId || "-"}</td>
      <td class="center-cell cell-nowrap mono">{row.updatedAtText}</td>
      <td class="actions-cell">
        <div class="actions-wrap">
          <button
            type="button"
            class="btn ghost xs"
            onClick={(event) => {
              event.stopPropagation();
              onAction("select-log-task", { backendId, taskId: row.id });
            }}
          >
            {selection.labels.viewTask}
          </button>
          {showRunActions ? (
            <>
              <button
                type="button"
                class="btn ghost xs"
                onClick={(event) => {
                  event.stopPropagation();
                  onAction("open-run", { backendId, requestId: row.requestId });
                }}
              >
                {selection.labels.openRun}
              </button>
              <button
                type="button"
                class="btn xs danger"
                disabled={row.terminal}
                onClick={(event) => {
                  event.stopPropagation();
                  onAction("cancel-run", {
                    backendId,
                    requestId: row.requestId,
                  });
                }}
              >
                {selection.labels.cancelRun}
              </button>
            </>
          ) : null}
        </div>
      </td>
    </>
  );
}

function SkillRunnerTaskRowCells(props: {
  selection: DashboardBackendSelection;
  row: DashboardBackendTaskRow;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, row, onAction } = props;
  const backendId = selection.backendId;
  const hasActions = !!(row.queueId || row.runKey || row.requestId);
  return (
    <>
      <td class="cell-truncate" title={row.taskName || undefined}>
        <div class="cell-primary">{row.taskName}</div>
        {row.requestId ? (
          <div class="cell-sub mono">{row.requestId}</div>
        ) : null}
      </td>
      <td class="cell-truncate" title={row.workflowLabel || undefined}>
        {row.workflowLabel}
      </td>
      <td class="mono cell-nowrap">{row.engine || "-"}</td>
      <td class="center-cell">
        <StatusBadge
          statusClass={row.statusClass}
          statusText={row.statusText}
        />
      </td>
      <td class="mono cell-nowrap">{row.requestId || "-"}</td>
      <td class="center-cell cell-nowrap mono">{row.updatedAtText}</td>
      <td class="actions-cell">
        <div class="actions-wrap">
          {row.queueId ? (
            <CancelQueuedButton
              label={selection.labels.cancelQueued}
              queueId={row.queueId}
              onAction={onAction}
            />
          ) : row.runKey ? (
            <button
              type="button"
              class="btn ghost xs"
              onClick={(event) => {
                event.stopPropagation();
                onAction("open-run", { backendId, runKey: row.runKey });
              }}
            >
              {selection.labels.openRun}
            </button>
          ) : null}
          {row.requestId ? (
            <button
              type="button"
              class="btn xs danger"
              disabled={row.terminal}
              onClick={(event) => {
                event.stopPropagation();
                onAction("cancel-run", { backendId, requestId: row.requestId });
              }}
            >
              {selection.labels.cancelRun}
            </button>
          ) : null}
          {hasActions ? null : "-"}
        </div>
      </td>
    </>
  );
}

function AcpTaskRowCells(props: {
  selection: DashboardBackendSelection;
  row: DashboardBackendTaskRow;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, row, onAction } = props;
  const backendId = selection.backendId;
  return (
    <>
      <td class="cell-truncate" title={row.taskName || undefined}>
        <div class="cell-primary">{row.taskName}</div>
        {row.requestId ? (
          <div class="cell-sub mono">{row.requestId}</div>
        ) : null}
      </td>
      <td class="cell-truncate" title={row.workflowLabel || undefined}>
        {row.workflowLabel}
      </td>
      <td class="mono cell-nowrap">{row.engine || "ACP"}</td>
      <td class="center-cell">
        <StatusBadge
          statusClass={row.statusClass}
          statusText={row.statusText}
        />
      </td>
      <td class="mono cell-nowrap">{row.requestId || "-"}</td>
      <td class="center-cell cell-nowrap mono">{row.updatedAtText}</td>
      <td class="actions-cell">
        <div class="actions-wrap">
          {row.queueId ? (
            <CancelQueuedButton
              label={selection.labels.cancelQueued}
              queueId={row.queueId}
              onAction={onAction}
            />
          ) : row.requestId ? (
            <>
              <button
                type="button"
                class="btn ghost xs"
                onClick={(event) => {
                  event.stopPropagation();
                  onAction("open-run", { backendId, requestId: row.requestId });
                }}
              >
                {selection.labels.openRun}
              </button>
              <button
                type="button"
                class="btn xs danger"
                disabled={row.terminal}
                onClick={(event) => {
                  event.stopPropagation();
                  onAction("cancel-run", {
                    backendId,
                    requestId: row.requestId,
                  });
                }}
              >
                {selection.labels.cancelRun}
              </button>
            </>
          ) : (
            "-"
          )}
        </div>
      </td>
    </>
  );
}

function LogRowCells(props: { row: DashboardBackendLogRow }) {
  const { row } = props;
  return (
    <>
      <td class="cell-nowrap mono">{row.timeText}</td>
      <td class="cell-nowrap">
        <span class={row.levelBadgeClass}>{row.levelText}</span>
      </td>
      <td class="cell-nowrap mono">{row.stage || "-"}</td>
      <td class="cell-nowrap">{row.scope || "-"}</td>
      <td class="cell-truncate" title={row.message || undefined}>
        {row.message || "-"}
      </td>
      <td class="mono cell-nowrap">{row.requestId || "-"}</td>
      <td class="mono cell-nowrap">{row.jobId || "-"}</td>
    </>
  );
}

function BackendGenericLogsPane(props: {
  selection: DashboardBackendSelection;
  logs: DashboardBackendLogsSelection;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, logs, onAction } = props;
  const backendId = selection.backendId;
  const hasDetail = Boolean(logs.selectedLogEntryId || logs.rows.length > 0);
  return (
    <section class="http-pane">
      <div class="dash-pane-head is-surface">
        <div class="dash-toolbar-group">
          <span>{logs.title}</span>
          <span class="dash-badge mono">{logs.boundTaskText}</span>
          <span class="dash-badge mono">{logs.boundRequestIdText}</span>
          <span class="dash-badge mono">{logs.boundJobIdText}</span>
        </div>
        <span class="mono">{String(logs.rows.length)}</span>
      </div>
      <div class={`http-logs-workspace${hasDetail ? " has-detail" : ""}`}>
        <TaskTable
          flush
          tableClassName="logs-table"
          columns={logs.columns}
          rows={logs.rows}
          emptyText={logs.emptyText}
          selectedId={logs.selectedLogEntryId}
          onRowClick={(row) =>
            onAction("select-log-entry", { backendId, logEntryId: row.id })
          }
          renderRowCells={(row) => <LogRowCells row={row} />}
        />
        {hasDetail ? (
          <aside class="logs-detail-pane visible">
            <div class="logs-detail-header">
              <h3>{logs.detailTitle}</h3>
            </div>
            <div class="logs-detail-content">
              <pre class="log-view mono">{logs.detailText}</pre>
            </div>
          </aside>
        ) : null}
      </div>
    </section>
  );
}

function SkillRunnerManagementSubview(props: {
  selection: DashboardBackendSelection;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, onAction } = props;
  const backendId = selection.backendId;
  const managementUiUrl = selection.managementUiUrl;
  useEffect(() => {
    if (!managementUiUrl) return;
    const timer = setTimeout(() => {
      onAction("mount-management-host", { backendId, managementUiUrl });
    }, 0);
    return () => clearTimeout(timer);
  }, [backendId, managementUiUrl, onAction]);
  return (
    <section class="management-host-panel">
      {managementUiUrl ? (
        <div
          class="management-host-mount"
          data-zs-role="skillrunner-management-dashboard-host"
          data-backend-id={backendId}
          data-management-ui-url={managementUiUrl}
        >
          <div class="management-host-loading">
            {selection.labels.managementLoading}
          </div>
        </div>
      ) : (
        <div class="error-banner">{selection.labels.managementLoadFailed}</div>
      )}
    </section>
  );
}

function BackendToolbar(props: {
  selection: DashboardBackendSelection;
  onAction: BackendRegionProps["onAction"];
}) {
  const { selection, onAction } = props;
  const backendId = selection.backendId;
  const health = selection.health || "online";
  return (
    <header class="dash-view-header">
      <div class="dash-view-title-group">
        <span class={`status-dot ${health}`} aria-hidden="true" />
        <h2 class="page-title">{selection.title}</h2>
        {selection.backendType ? (
          <span class="dash-badge mono">{selection.backendType}</span>
        ) : null}
        {selection.endpoint ? (
          <span class="dash-view-sub mono" title={selection.endpoint}>
            {selection.endpoint}
          </span>
        ) : null}
      </div>
      <div class="dash-view-actions">
        {selection.kind === "skillrunner" ? (
          <>
            <div class="dash-seg-control" role="tablist">
              <button
                type="button"
                class={`dash-seg-btn${selection.subview === "runs" ? " active" : ""}`}
                role="tab"
                aria-selected={selection.subview === "runs" ? "true" : "false"}
                onClick={() => onAction("show-runs", { backendId })}
              >
                {selection.labels.runsTab || selection.labels.closeManagement}
              </button>
              <button
                type="button"
                class={`dash-seg-btn${selection.subview === "management" ? " active" : ""}`}
                role="tab"
                aria-selected={
                  selection.subview === "management" ? "true" : "false"
                }
                onClick={() => onAction("open-management", { backendId })}
              >
                {selection.labels.managementTab ||
                  selection.labels.openManagement}
              </button>
            </div>
            {selection.subview === "management" ? (
              <button
                type="button"
                class="btn primary sm"
                onClick={() =>
                  onAction("open-management-external", { backendId })
                }
              >
                {selection.labels.openManagementExternal}
              </button>
            ) : (
              <button
                type="button"
                class="btn sm"
                onClick={() => onAction("refresh-model-cache", { backendId })}
              >
                {selection.labels.refreshModelCache}
              </button>
            )}
          </>
        ) : selection.kind === "acp" ? (
          <button
            type="button"
            class="btn primary sm"
            onClick={() => onAction("open-acp-skill-runs", {})}
          >
            {selection.labels.openRun}
          </button>
        ) : (
          <button
            type="button"
            class="btn primary sm"
            disabled={!selection.selectedLogTaskId}
            onClick={() =>
              onAction("open-log-diagnostics", {
                backendId,
                taskId: selection.selectedLogTaskId || "",
              })
            }
          >
            {selection.labels.openDiagnostics}
          </button>
        )}
      </div>
    </header>
  );
}

export const BackendRegion = memo(
  function BackendRegion(props: BackendRegionProps) {
    const { selection, onAction, onTaskTableScroll, taskScrollTop } = props;
    const [runSearch, setRunSearch] = useState("");
    const [selectedRunId, setSelectedRunId] = useState("");
    const [copiedRequestId, setCopiedRequestId] = useState(false);

    const prevBackendIdRef = useRef(selection.backendId);
    useEffect(() => {
      if (prevBackendIdRef.current !== selection.backendId) {
        prevBackendIdRef.current = selection.backendId;
        setSelectedRunId("");
        setRunSearch("");
      }
    }, [selection.backendId]);

    if (!selection.present) {
      return (
        <div class="dashboard-backend" data-region-content="dashboard-backend">
          <div class="zs-scroll-region dash-panel-scroll">
            <div class="empty dash-empty-state">{selection.emptyText}</div>
          </div>
        </div>
      );
    }

    const backendId = selection.backendId;
    const showManagement =
      selection.kind === "skillrunner" && selection.subview === "management";

    const needle = runSearch.trim().toLowerCase();
    const visibleRows = needle
      ? selection.taskTable.rows.filter(
          (row) =>
            row.taskName.toLowerCase().includes(needle) ||
            row.workflowLabel.toLowerCase().includes(needle) ||
            row.requestId.toLowerCase().includes(needle) ||
            row.engine.toLowerCase().includes(needle),
        )
      : selection.taskTable.rows;

    const selectedRun =
      selection.kind !== "generic" && selectedRunId
        ? visibleRows.find((row) => row.id === selectedRunId) || null
        : null;

    const searchPlaceholder = selection.labels.searchRunsPlaceholder ?? "";

    const taskTable = (
      <TaskTable
        flush={selection.kind === "generic"}
        panelClassName={selection.taskTable.panelClassName || undefined}
        tableWrapClassName="backend-task-table-wrap"
        scrollKey={selection.scrollKey}
        initialScrollTop={taskScrollTop}
        columns={selection.taskTable.columns}
        rows={visibleRows}
        emptyText={selection.taskTable.emptyText}
        selectedId={
          selection.kind === "generic"
            ? selection.taskTable.selectedId
            : selectedRun?.id || ""
        }
        onRowClick={
          selection.kind === "generic"
            ? (row) =>
                onAction("select-log-task", { backendId, taskId: row.id })
            : (row) =>
                setSelectedRunId((prev) => (prev === row.id ? "" : row.id))
        }
        rowClassName={
          selection.kind === "generic"
            ? undefined
            : (row) => (row.queueId ? "host-queued-workflow-row" : "")
        }
        renderRowCells={(row) =>
          selection.kind === "skillrunner" ? (
            <SkillRunnerTaskRowCells
              selection={selection}
              row={row}
              onAction={onAction}
            />
          ) : selection.kind === "acp" ? (
            <AcpTaskRowCells
              selection={selection}
              row={row}
              onAction={onAction}
            />
          ) : (
            <GenericTaskRowCells
              selection={selection}
              row={row}
              onAction={onAction}
            />
          )
        }
        onScroll={onTaskTableScroll}
      />
    );

    return (
      <div class="dashboard-backend" data-region-content="dashboard-backend">
        <BackendToolbar selection={selection} onAction={onAction} />
        {showManagement ? (
          <SkillRunnerManagementSubview
            selection={selection}
            onAction={onAction}
          />
        ) : selection.kind === "generic" ? (
          <div class="http-split">
            <section class="http-pane">
              <div class="dash-pane-head is-surface">
                <div class="dash-toolbar-group">
                  <span>{selection.title}</span>
                  <span class="count-pill">{String(visibleRows.length)}</span>
                </div>
                <input
                  type="search"
                  class="dash-input dash-input-sm"
                  data-role="backend-run-search"
                  value={runSearch}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  onInput={(event) =>
                    setRunSearch(
                      (event.currentTarget as HTMLInputElement).value,
                    )
                  }
                />
              </div>
              {taskTable}
            </section>
            {selection.logs ? (
              <BackendGenericLogsPane
                selection={selection}
                logs={selection.logs}
                onAction={onAction}
              />
            ) : null}
          </div>
        ) : (
          <div class={`backend-workspace${selectedRun ? " has-detail" : ""}`}>
            <div class="backend-runs-pane">
              {(() => {
                const allRows = selection.taskTable.rows;
                const activeRowsCount =
                  typeof selection.activeCount === "number"
                    ? selection.activeCount
                    : allRows.filter((row) => !row.terminal).length;
                const succeededCount = allRows.filter((row) =>
                  row.statusClass.includes("succeeded"),
                ).length;
                const failedCount = allRows.filter((row) =>
                  row.statusClass.includes("failed"),
                ).length;
                return (
                  <div class="backend-kpi-strip" data-role="backend-kpi-strip">
                    <div class="backend-kpi-cell">
                      <span class="backend-kpi-label">
                        {selection.labels.summaryTotal ?? ""}
                      </span>
                      <span class="backend-kpi-value mono">
                        {String(allRows.length)}
                      </span>
                    </div>
                    <div class="backend-kpi-cell tone-running">
                      <span class="backend-kpi-label">
                        <span class="status-dot running" aria-hidden="true" />
                        <span>{selection.labels.summaryRunning ?? ""}</span>
                      </span>
                      <span class="backend-kpi-value mono">
                        {String(activeRowsCount)}
                      </span>
                    </div>
                    <div class="backend-kpi-cell tone-succeeded">
                      <span class="backend-kpi-label">
                        <span class="status-dot succeeded" aria-hidden="true" />
                        <span>{selection.labels.summarySucceeded ?? ""}</span>
                      </span>
                      <span class="backend-kpi-value mono">
                        {String(succeededCount)}
                      </span>
                    </div>
                    <div class="backend-kpi-cell tone-failed">
                      <span class="backend-kpi-label">
                        <span class="status-dot failed" aria-hidden="true" />
                        <span>{selection.labels.summaryFailed ?? ""}</span>
                      </span>
                      <span class="backend-kpi-value mono">
                        {String(failedCount)}
                      </span>
                    </div>
                  </div>
                );
              })()}
              <div class="dash-toolbar-row">
                <div class="dash-toolbar-group">
                  <span class="dash-badge mono">
                    {String(visibleRows.length)}
                  </span>
                  {typeof selection.activeCount === "number" &&
                  selection.activeCount > 0 ? (
                    <span class="dash-badge accent mono">
                      {[
                        selection.labels.summaryRunning ?? "",
                        String(selection.activeCount),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    </span>
                  ) : null}
                </div>
                <input
                  type="search"
                  class="dash-input dash-input-sm"
                  data-role="backend-run-search"
                  value={runSearch}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  onInput={(event) =>
                    setRunSearch(
                      (event.currentTarget as HTMLInputElement).value,
                    )
                  }
                />
              </div>
              {taskTable}
            </div>
            {selectedRun ? (
              <aside
                class="logs-detail-pane visible"
                data-role="backend-run-detail"
              >
                <div class="logs-detail-header">
                  <h3>{selection.labels.runDetailsTitle ?? ""}</h3>
                  <button
                    type="button"
                    class="dash-icon-btn"
                    aria-label={selection.labels.close ?? ""}
                    onClick={() => setSelectedRunId("")}
                  >
                    <span
                      class="zs-icon zs-icon-sm zs-icon-close"
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div class="logs-detail-content">
                  <strong class="backend-detail-title">
                    {selectedRun.taskName}
                  </strong>
                  <div class="dash-kv-grid">
                    <span class="dash-kv-k">
                      {selection.labels.colStatus ?? ""}
                    </span>
                    <span class="dash-kv-v">
                      <StatusBadge
                        statusClass={selectedRun.statusClass}
                        statusText={selectedRun.statusText}
                      />
                    </span>
                    <span class="dash-kv-k">
                      {selection.labels.colWorkflow ?? ""}
                    </span>
                    <span class="dash-kv-v">{selectedRun.workflowLabel}</span>
                    <span class="dash-kv-k">
                      {selection.labels.colEngine ?? ""}
                    </span>
                    <span class="dash-kv-v mono">
                      {selectedRun.engine ||
                        (selection.kind === "acp" ? "ACP" : "-")}
                    </span>
                    <span class="dash-kv-k">
                      {selection.labels.colRequestId ?? ""}
                    </span>
                    <span class="dash-kv-v mono">
                      {selectedRun.requestId || "-"}
                    </span>
                    <span class="dash-kv-k">
                      {selection.labels.colUpdatedAt ?? ""}
                    </span>
                    <span class="dash-kv-v mono">
                      {selectedRun.updatedAtText}
                    </span>
                  </div>
                  <div class="dash-toolbar-group">
                    {selectedRun.requestId ? (
                      <button
                        type="button"
                        class="btn sm"
                        onClick={() => {
                          copyTextFallback(selectedRun.requestId).then(() => {
                            setCopiedRequestId(true);
                            setTimeout(() => setCopiedRequestId(false), 1200);
                          });
                        }}
                      >
                        {copiedRequestId
                          ? (selection.labels.copied ?? "")
                          : (selection.labels.copyRequestId ?? "")}
                      </button>
                    ) : null}
                    {selectedRun.id ? (
                      <button
                        type="button"
                        class="btn sm"
                        onClick={() =>
                          onAction("open-log-diagnostics", {
                            backendId,
                            taskId: selectedRun.id,
                          })
                        }
                      >
                        {selection.labels.openDiagnostics}
                      </button>
                    ) : null}
                    {selection.kind === "acp" && selectedRun.requestId ? (
                      <button
                        type="button"
                        class="btn primary sm"
                        onClick={() =>
                          onAction("open-run", {
                            backendId,
                            requestId: selectedRun.requestId,
                          })
                        }
                      >
                        {selection.labels.openRun}
                      </button>
                    ) : selection.kind === "skillrunner" &&
                      selectedRun.runKey ? (
                      <button
                        type="button"
                        class="btn primary sm"
                        onClick={() =>
                          onAction("open-run", {
                            backendId,
                            runKey: selectedRun.runKey,
                          })
                        }
                      >
                        {selection.labels.openRun}
                      </button>
                    ) : null}
                  </div>
                </div>
              </aside>
            ) : null}
          </div>
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.onAction === next.onAction &&
    prev.onTaskTableScroll === next.onTaskTableScroll &&
    equalBySignature(prev.selection, next.selection),
);
