/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { equalBySignature } from "../../shared/regionEquality";

// SkillRunner connection audit surface of the dashboard page:
// responsive Governor KPI grid, 3-group horizontal distribution bars,
// component-local event filtering (backend / event type / keyword + reset),
// anti-squeeze 8-column events table, and an on-demand metadata-only JSON
// event detail inspector.
//
// The surface is read-only. Toolbar "Copy JSON" reports through `onCopyJson`;
// per-row event filtering and metadata inspection stay strictly local inside
// this component without host round-trips or mutating Governor state.

export type SkillrunnerAuditWireCountRow = {
  backendId?: unknown;
  lane?: unknown;
  count?: unknown;
};

export type SkillrunnerAuditWireEvent = {
  id?: unknown;
  ts?: unknown;
  type?: unknown;
  backendId?: unknown;
  lane?: unknown;
  requestId?: unknown;
  operation?: unknown;
  durationMs?: unknown;
  reason?: unknown;
  errorName?: unknown;
};

export type SkillrunnerAuditWireSummary = {
  activeTotal?: unknown;
  queuedTotal?: unknown;
  streamTotal?: unknown;
  timeoutCount?: unknown;
  lateSettlementCount?: unknown;
  physicalDebtTotal?: unknown;
  degradedBackendCount?: unknown;
  skippedReachabilityCount?: unknown;
  skippedBackgroundCount?: unknown;
  skippedHistoryCount?: unknown;
  activeByBackend?: unknown;
  queuedByBackend?: unknown;
  activeByLane?: unknown;
  queuedByLane?: unknown;
  physicalDebtByBackend?: unknown;
};

export type SkillrunnerAuditWireGovernor = {
  summary?: SkillrunnerAuditWireSummary | null;
  events?: unknown;
  active?: unknown;
  queued?: unknown;
};

export type SkillrunnerAuditConnectionView = {
  generatedAt?: unknown;
  governor?: SkillrunnerAuditWireGovernor | null;
};

export type DashboardSkillrunnerAuditMetric = {
  label: string;
  value: string;
};

export type DashboardSkillrunnerAuditBarRow = {
  key: string;
  count: number;
};

export type DashboardSkillrunnerAuditBarsSection = {
  title: string;
  rows: DashboardSkillrunnerAuditBarRow[];
};

export type DashboardSkillrunnerAuditEventRow = {
  id: string;
  timestampText: string;
  typeText: string;
  // Full badge class list ("status <token> is-<tone>") resolved by the panel
  // model via dashboardStatusBadgeClass.
  typeClass: string;
  backendId: string;
  lane: string;
  requestId: string;
  operation: string;
  durationText: string;
  reason: string;
};

export type DashboardSkillrunnerAuditSelection = {
  // False when the snapshot has no skillRunnerConnectionAuditView or no
  // governor inside it; the region then renders only the empty placeholder.
  available: boolean;
  emptyText: string;
  pageTitle: string;
  copyLabel: string;
  metrics: DashboardSkillrunnerAuditMetric[];
  bars: DashboardSkillrunnerAuditBarsSection[];
  eventsTitle: string;
  eventsEmptyText: string;
  eventsColumns: string[];
  eventsRows: DashboardSkillrunnerAuditEventRow[];
  filterBackendLabel?: string;
  filterEventLabel?: string;
  filterSearchPlaceholder?: string;
  filterResetLabel?: string;
  filterEmptyText?: string;
  detailTitle?: string;
  detailCopyLabel?: string;
  detailCopiedLabel?: string;
  detailCloseLabel?: string;
};

type SkillrunnerAuditRegionProps = {
  selection: DashboardSkillrunnerAuditSelection;
  onCopyJson: () => void;
};

function copyAuditMetadataToClipboard(text: string): Promise<void> {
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
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
    return Promise.resolve();
  } finally {
    textarea.remove();
  }
}

function serializeAuditEventMetadata(
  row: DashboardSkillrunnerAuditEventRow,
): string {
  return JSON.stringify(
    {
      id: row.id,
      timestamp: row.timestampText,
      event: row.typeText,
      backendId: row.backendId || null,
      lane: row.lane || null,
      requestId: row.requestId || null,
      operation: row.operation || null,
      duration: row.durationText,
      reason: row.reason || null,
    },
    null,
    2,
  );
}

function auditMetricToneClass(index: number, rawValue: string): string {
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num <= 0) return "";
  if (index === 0 || index === 2) return " tone-running";
  if (index === 3 || index === 5 || index === 6) return " tone-failed";
  if (index === 1 || index === 4 || index === 7) return " tone-warn";
  return "";
}

function AuditMetricCard(props: {
  metric: DashboardSkillrunnerAuditMetric;
  index: number;
}) {
  const { metric, index } = props;
  return (
    <div
      class={`audit-metric${auditMetricToneClass(index, metric.value)}`}
    >
      <span class="audit-metric-label" title={metric.label}>
        {metric.label}
      </span>
      <strong class="audit-metric-value">{metric.value}</strong>
    </div>
  );
}

function AuditBarsSectionView(props: {
  section: DashboardSkillrunnerAuditBarsSection;
  sectionIndex: number;
}) {
  const { section, sectionIndex } = props;
  const rows = section.rows;
  const max = rows.reduce((value, row) => Math.max(value, row.count), 1);
  return (
    <section class="audit-bar-card audit-bars-section">
      <h3 class="audit-bar-title section-title">{section.title}</h3>
      <div class="audit-bars">
        {rows.length === 0 ? (
          <div class="empty">-</div>
        ) : (
          rows.map((row, index) => {
            const fillTone =
              sectionIndex === 2
                ? " tone-danger"
                : row.key.endsWith(" queued")
                  ? " tone-warn"
                  : "";
            return (
              <div class="audit-bar-row" key={`${row.key}:${index}`}>
                <span class="audit-bar-label mono" title={row.key}>
                  {row.key}
                </span>
                <span class="audit-bar-track">
                  <span
                    class={`audit-bar-fill${fillTone}`}
                    style={{
                      width: `${Math.max(4, Math.round((row.count / max) * 100))}%`,
                    }}
                  />
                </span>
                <span class="audit-bar-count">{String(row.count)}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function AuditEventTableRow(props: {
  row: DashboardSkillrunnerAuditEventRow;
  selected: boolean;
  onSelect: () => void;
}) {
  const { row, selected, onSelect } = props;
  return (
    <tr
      class={selected ? "clickable selected" : "clickable"}
      data-audit-event-id={row.id}
      onClick={onSelect}
    >
      <td class="cell-nowrap mono">{row.timestampText}</td>
      <td class="cell-nowrap">
        <span class={row.typeClass}>{row.typeText}</span>
      </td>
      <td class="mono">{row.backendId || "-"}</td>
      <td class="mono">{row.lane || "-"}</td>
      <td class="mono">{row.requestId || "-"}</td>
      <td class="mono">{row.operation || "-"}</td>
      <td class="center-cell">{row.durationText}</td>
      <td title={row.reason || undefined}>{row.reason || "-"}</td>
    </tr>
  );
}

function AuditEventDetailPane(props: {
  row: DashboardSkillrunnerAuditEventRow;
  title: string;
  copyLabel: string;
  copiedLabel: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const { row, title, copyLabel, copiedLabel, closeLabel, onClose } = props;
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    },
    [],
  );
  const metadataJson = useMemo(() => serializeAuditEventMetadata(row), [row]);
  const handleCopy = () => {
    void copyAuditMetadataToClipboard(metadataJson).then(
      () => {
        setCopied(true);
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
        }
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setCopied(false);
        }, 900);
      },
      () => undefined,
    );
  };
  return (
    <aside class="audit-detail-pane" data-role="audit-event-detail">
      <div class="dash-pane-head is-surface logs-detail-header">
        <h3>{title}</h3>
        <div class="logs-detail-actions">
          <button
            type="button"
            class="btn sm"
            data-role="audit-event-detail-copy"
            onClick={handleCopy}
          >
            {copied ? copiedLabel : copyLabel}
          </button>
          <button
            type="button"
            class="btn sm ghost clear"
            data-role="audit-event-detail-close"
            onClick={onClose}
          >
            {closeLabel}
          </button>
        </div>
      </div>
      <div class="logs-detail-content">
        <pre class="dash-code-block log-view mono payload-view">
          {metadataJson}
        </pre>
      </div>
    </aside>
  );
}

function AuditEventsTable(props: {
  selection: DashboardSkillrunnerAuditSelection;
}) {
  const { selection } = props;
  const [backendFilter, setBackendFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [keyword, setKeyword] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("");

  const backendOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: string[] = [];
    for (const row of selection.eventsRows) {
      if (row.backendId && !seen.has(row.backendId)) {
        seen.add(row.backendId);
        options.push(row.backendId);
      }
    }
    return options;
  }, [selection.eventsRows]);

  const typeOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: string[] = [];
    for (const row of selection.eventsRows) {
      if (row.typeText && !seen.has(row.typeText)) {
        seen.add(row.typeText);
        options.push(row.typeText);
      }
    }
    return options;
  }, [selection.eventsRows]);

  if (selection.eventsRows.length === 0) {
    return (
      <section class="dash-section audit-events-section">
        <div class="dash-section-head">
          <h3 class="section-title">{selection.eventsTitle}</h3>
        </div>
        <div class="dash-table-frame">
          <div class="empty">{selection.eventsEmptyText}</div>
        </div>
      </section>
    );
  }

  const needle = keyword.trim().toLowerCase();
  const hasFilters = Boolean(backendFilter || typeFilter || needle);
  const visibleRows = hasFilters
    ? selection.eventsRows.filter((row) => {
        if (backendFilter && row.backendId !== backendFilter) return false;
        if (typeFilter && row.typeText !== typeFilter) return false;
        if (!needle) return true;
        return (
          row.backendId.toLowerCase().includes(needle) ||
          row.typeText.toLowerCase().includes(needle) ||
          row.lane.toLowerCase().includes(needle) ||
          row.requestId.toLowerCase().includes(needle) ||
          row.operation.toLowerCase().includes(needle) ||
          row.reason.toLowerCase().includes(needle)
        );
      })
    : selection.eventsRows;

  const selectedEvent = selectedEventId
    ? selection.eventsRows.find(
        (row, index) => (row.id || String(index)) === selectedEventId,
      ) || null
    : null;

  const filterBackendLabel = selection.filterBackendLabel || "All backends";
  const filterEventLabel = selection.filterEventLabel || "All events";
  const filterSearchPlaceholder =
    selection.filterSearchPlaceholder ||
    "Filter by request, operation, reason...";
  const filterResetLabel = selection.filterResetLabel || "Reset";
  const filterEmptyText = selection.filterEmptyText || "No matching events.";

  return (
    <section class="dash-section audit-events-section">
      <div class="dash-section-head audit-events-header">
        <h3 class="section-title">
          {selection.eventsTitle}
          <span class="dash-badge">{visibleRows.length}</span>
        </h3>
        <div class="dash-toolbar-group audit-filter-bar">
          <select
            class="dash-select audit-filter-select"
            data-role="audit-filter-backend"
            aria-label={filterBackendLabel}
            value={backendFilter}
            onChange={(event) =>
              setBackendFilter((event.currentTarget as HTMLSelectElement).value)
            }
          >
            <option value="">{filterBackendLabel}</option>
            {backendOptions.map((backendId) => (
              <option key={backendId} value={backendId}>
                {backendId}
              </option>
            ))}
          </select>
          <select
            class="dash-select audit-filter-select"
            data-role="audit-filter-event"
            aria-label={filterEventLabel}
            value={typeFilter}
            onChange={(event) =>
              setTypeFilter((event.currentTarget as HTMLSelectElement).value)
            }
          >
            <option value="">{filterEventLabel}</option>
            {typeOptions.map((typeText) => (
              <option key={typeText} value={typeText}>
                {typeText}
              </option>
            ))}
          </select>
          <input
            type="search"
            class="dash-input audit-filter-search"
            data-role="audit-filter-search"
            value={keyword}
            placeholder={filterSearchPlaceholder}
            aria-label={filterSearchPlaceholder}
            onInput={(event) =>
              setKeyword((event.currentTarget as HTMLInputElement).value)
            }
          />
          {hasFilters ? (
            <button
              type="button"
              class="btn sm ghost"
              data-role="audit-filter-reset"
              onClick={() => {
                setBackendFilter("");
                setTypeFilter("");
                setKeyword("");
              }}
            >
              {filterResetLabel}
            </button>
          ) : null}
        </div>
      </div>
      <div class={`audit-split-view${selectedEvent ? " has-detail" : ""}`}>
        <div class="dash-table-frame panel audit-events-panel">
          {visibleRows.length === 0 ? (
            <div class="empty">{filterEmptyText}</div>
          ) : (
            <div class="table-wrap logs-table-wrap">
              <table class="logs-table audit-events-table">
                <thead>
                  <tr>
                    {selection.eventsColumns.map((column, index) => (
                      <th key={`${column}:${index}`}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row, index) => {
                    const rowKey = row.id || String(index);
                    return (
                      <AuditEventTableRow
                        key={rowKey}
                        row={row}
                        selected={selectedEventId === rowKey}
                        onSelect={() =>
                          setSelectedEventId((current) =>
                            current === rowKey ? "" : rowKey,
                          )
                        }
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {selectedEvent ? (
          <AuditEventDetailPane
            row={selectedEvent}
            title={selection.detailTitle || "Event Metadata"}
            copyLabel={selection.detailCopyLabel || "Copy Event JSON"}
            copiedLabel={selection.detailCopiedLabel || "Copied"}
            closeLabel={selection.detailCloseLabel || "Close"}
            onClose={() => setSelectedEventId("")}
          />
        ) : null}
      </div>
    </section>
  );
}

export const SkillrunnerAuditRegion = memo(
  function SkillrunnerAuditRegion(props: SkillrunnerAuditRegionProps) {
    const { selection, onCopyJson } = props;
    if (!selection.available) {
      return (
        <div
          class="dashboard-skillrunner-audit"
          data-region-content="dashboard-skillrunner-audit"
        >
          <div class="empty">{selection.emptyText}</div>
        </div>
      );
    }
    return (
      <div
        class="dashboard-skillrunner-audit"
        data-region-content="dashboard-skillrunner-audit"
      >
        <div class="dash-view-header toolbar">
          <div class="dash-view-header-left">
            <h2 class="page-title">{selection.pageTitle}</h2>
            <span class="dash-badge warn">DEBUG</span>
          </div>
          <div class="dash-view-header-actions toolbar-actions">
            <button
              type="button"
              class="btn primary"
              onClick={() => onCopyJson()}
            >
              {selection.copyLabel}
            </button>
          </div>
        </div>
        <div class="zs-scroll-region dash-panel-scroll">
          <div class="audit-metrics audit-kpi-grid">
            {selection.metrics.map((metric, index) => (
              <AuditMetricCard
                key={metric.label}
                metric={metric}
                index={index}
              />
            ))}
          </div>
          <div class="audit-grid audit-bars-grid">
            {selection.bars.map((section, index) => (
              <AuditBarsSectionView
                key={section.title}
                section={section}
                sectionIndex={index}
              />
            ))}
          </div>
          <AuditEventsTable selection={selection} />
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.onCopyJson === next.onCopyJson &&
    equalBySignature(prev.selection, next.selection),
);
