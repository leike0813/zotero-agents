/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useState, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import {
  equalBySignature,
  stableRegionSignature,
} from "../../shared/regionEquality";
import type {
  DashboardPiOperationsView,
  PiOperationsRow,
  PiOperationsQuery,
  PiOperationsCommand,
  DashboardSnapshot,
  DashboardActionHandler,
} from "../../shared/dashboardWireContract";

type Props = {
  view: DashboardPiOperationsView;
  labels: DashboardSnapshot["labels"];
  onAction: DashboardActionHandler<"pi-operations">;
  formatTime: (value: unknown) => string;
};
const statuses: Record<string, string> = {
  running: "Running",
  waiting: "Waiting",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
  cancelling: "Cancelling",
  failed: "Failed",
  unknown: "Uncertain",
  claimed: "Claimed",
  succeeded: "Completed",
  skipped: "Skipped",
};
const tones: Record<string, string> = {
  running: "accent",
  waiting: "warning",
  paused: "warning",
  failed: "danger",
  completed: "success",
  succeeded: "success",
  error: "danger",
};
export const PiOperationsRegion = memo(
  function PiOperationsRegion({ view, labels, onAction, formatTime }: Props) {
    const t = (key: string) => labels["piOps" + key] || key;
    const { query: q, detail: d } = view;
    const send = (op: PiOperationsCommand["op"], item?: PiOperationsRow) =>
      onAction("pi-operations", { op, id: item?.id });
    const query = (next: PiOperationsQuery) =>
      onAction("pi-operations", { op: "query", query: next });
    const filter = (next: Partial<PiOperationsQuery>) =>
      query({ ...q, detail: undefined, page: 1, ...next });
    const [search, setSearch] = useState(q.search || "");
    const scroll = useRef<HTMLDivElement>(null);
    const lastScroll = useRef(0);
    useEffect(() => setSearch(q.search || ""), [q.search]);
    useLayoutEffect(() => {
      if (scroll.current) scroll.current.scrollTop = d ? 0 : lastScroll.current;
    }, [d?.id]);
    const kind = (r: PiOperationsRow) =>
      t(r.ownerKind === "conversation" ? "Conversation" : "Skill");
    const badge = (s: string) => (
      <span class={"zs-badge zs-badge--" + (tones[s] || "muted")}>
        {statuses[s] ? t(statuses[s]) : s}
      </span>
    );
    const actions = (r: PiOperationsRow) => (
      <div class="pi-ops-bar">
        <button class="btn sm" onClick={() => send("open", r)}>
          {t("Open")}
        </button>
        {r.canStop && (
          <button
            class="btn sm"
            onClick={() => {
              if (window.confirm(t("Confirm"))) send("stop", r);
            }}
          >
            {t(r.ownerKind === "conversation" ? "Cancel" : "Pause")}
          </button>
        )}
      </div>
    );
    const detail = (r: PiOperationsRow) => {
      lastScroll.current = scroll.current?.scrollTop || 0;
      query({ ...q, detail: r.id });
    };
    const pages = Math.max(1, Math.ceil(view.total / 50));
    const controls = (
      key: "status" | "kind" | "since",
      name: string,
      items: Record<string, string>,
    ) => (
      <select
        class="dash-select dash-select-sm"
        aria-label={t(name)}
        value={q[key] || ""}
        onChange={(e) => filter({ [key]: e.currentTarget.value || undefined })}
      >
        <option value="">
          {t(name)} · {t("All")}
        </option>
        {Object.entries(items).map(([k, v]) => (
          <option key={k} value={k}>
            {t(v)}
          </option>
        ))}
      </select>
    );
    const facts = d
      ? [
          [t("Time"), formatTime(d.updatedAt)],
          [t("Kind"), kind(d)],
          [t("Model"), d.model],
          [t("ProviderName"), d.provider],
          [t("Stage"), d.stage || d.operation],
          [t("Exception"), d.exceptionType],
          ["HTTP", d.httpStatus],
          [t("Code"), d.code],
          [
            t("Duration"),
            d.durationMs != null ? d.durationMs + " ms" : undefined,
          ],
          ["Tokens", d.usage],
          ["ID", d.ownerId],
          ["Turn ID", d.turnId],
          ["Invocation ID", d.invocationId],
          ["Failure ID", d.failureId],
        ]
      : [];
    return (
      <section class="pi-operations">
        <header class="dash-view-header">
          <div class="dash-view-title-group">
            {d && (
              <button
                class="zs-back-link"
                onClick={() => query({ ...q, detail: undefined })}
              >
                ‹ {t("Back")}
              </button>
            )}
            <h2 class="page-title">{d?.title || t("Tab")}</h2>
            {d && badge(d.status)}
          </div>
          <div class="pi-ops-bar">
            {d ? (
              <>
                <button class="btn sm" onClick={() => send("copy", d)}>
                  {t("Copy")}
                </button>
                <button class="btn sm" onClick={() => send("export", d)}>
                  {t("Export")}
                </button>
              </>
            ) : (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={view.diagnosticMode}
                    onChange={() => send("diagnostic")}
                  />{" "}
                  {t("Diagnostic")}
                </label>
                <button class="btn sm" onClick={() => send("settings")}>
                  {t("Settings")}
                </button>
              </>
            )}
            <button class="btn sm" onClick={() => send("refresh")}>
              {t("Refresh")}
            </button>
          </div>
        </header>
        {(view.error || view.incomplete) && (
          <div role="status" class="pi-ops-controls pi-ops-muted">
            {[view.error, view.incomplete ? t("Incomplete") : ""]
              .filter(Boolean)
              .join(" · ")}
          </div>
        )}
        {d ? (
          <div
            key="details"
            ref={scroll}
            class="zs-scroll-region dash-panel-scroll"
          >
            {d.reason && (
              <div class="pi-ops-callout">
                <strong>{d.reason}</strong>
                {d.suggestion && <p>{d.suggestion}</p>}
              </div>
            )}
            <div class="pi-ops-bar">
              {actions(d)}
              <button
                class="btn sm"
                onClick={() =>
                  query({
                    section: "audit",
                    page: 1,
                    ownerId: d.ownerId,
                    kind: d.ownerKind,
                  })
                }
              >
                {t("Audit")}
              </button>
              {d.applyState && (
                <>
                  {t("Write")} {badge(d.applyState)}
                </>
              )}
            </div>
            <dl class="pi-ops-meta">
              {facts
                .filter(([, v]) => v != null)
                .map(([k, v]) => (
                  <>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </>
                ))}
            </dl>
            {d.technicalDetails?.length ? (
              <details class="pi-ops-technical">
                <summary>{t("Details")}</summary>
                <ul>
                  {d.technicalDetails.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </details>
            ) : null}
            <h3>{t("Timeline")}</h3>
            <table>
              <tbody>
                {view.timeline.map((r) => (
                  <tr key={r.id}>
                    <td>{formatTime(r.updatedAt)}</td>
                    <td>{r.operation}</td>
                    <td>{r.reason || r.invocationId || r.stage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <div class="dash-kpi-strip cols-4">
              {(["Running", "Waiting", "Today"] as const).map((k, i) => (
                <button
                  key={k}
                  class="dash-kpi-cell"
                  onClick={() =>
                    query(
                      i === 2
                        ? { section: "failures", page: 1, since: "today" }
                        : {
                            section: "runs",
                            page: 1,
                            status: i ? "waiting" : "running",
                          },
                    )
                  }
                >
                  <span class="dash-kpi-label">{t(k)}</span>
                  <span class="dash-kpi-value">
                    {[view.running, view.waiting, view.failedToday][i]}
                  </span>
                </button>
              ))}
              <div class="dash-kpi-cell">
                <span class="dash-kpi-label">{t("Tokens")}</span>
                <span class="dash-kpi-value">
                  {view.tokensToday?.toLocaleString() ?? "—"}
                </span>
              </div>
            </div>
            <form
              class="pi-ops-bar pi-ops-controls"
              onSubmit={(e) => {
                e.preventDefault();
                filter({ search });
              }}
            >
              <div class="dash-seg-control">
                {(["runs", "failures", "audit"] as const).map((section, i) => (
                  <button
                    key={section}
                    type="button"
                    aria-pressed={q.section === section}
                    class={
                      q.section === section
                        ? "dash-seg-btn active"
                        : "dash-seg-btn"
                    }
                    onClick={() => query({ page: 1, section })}
                  >
                    {t(["Runs", "Failures", "Audit"][i])}
                  </button>
                ))}
              </div>
              <input
                class="dash-input dash-input-sm"
                type="search"
                aria-label={t("Search")}
                placeholder={t("Search")}
                value={search}
                onInput={(e) => {
                  setSearch(e.currentTarget.value);
                  if (!e.currentTarget.value) filter({ search: undefined });
                }}
              />
              {controls("kind", "Kind", {
                conversation: "Conversation",
                skill_run: "Skill",
              })}
              {q.section === "runs" &&
                controls(
                  "status",
                  "Status",
                  Object.fromEntries(Object.entries(statuses).slice(0, 8)),
                )}
              {controls("since", "Time", { today: "Day", week: "Week" })}
              <button
                type="button"
                class="btn ghost sm"
                onClick={() => {
                  setSearch("");
                  query({ page: 1, section: q.section });
                }}
              >
                {t("Clear")}
              </button>
            </form>
            <div
              key={JSON.stringify(q)}
              ref={scroll}
              class="zs-scroll-region pi-ops-list"
            >
              {view.rows.length ? (
                <table>
                  <thead>
                    <tr>
                      {[
                        "Name",
                        "Model",
                        "Status",
                        "Activity",
                        "Updated",
                        "Details",
                      ].map((k) => (
                        <th key={k}>{t(k)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <button class="pi-ops-link" onClick={() => detail(r)}>
                            {r.title}
                          </button>
                          <div class="pi-ops-muted">{kind(r)}</div>
                        </td>
                        <td>{r.model || "—"}</td>
                        <td>
                          {badge(r.status)}
                          {r.applyState && (
                            <div>
                              {t("Write")} {badge(r.applyState)}
                            </div>
                          )}
                        </td>
                        <td>
                          {r.reason || r.activity || r.operation || "—"}
                          {r.suggestion && (
                            <div class="pi-ops-muted">{r.suggestion}</div>
                          )}
                        </td>
                        <td>{formatTime(r.updatedAt)}</td>
                        <td>
                          {q.section === "runs" ? (
                            actions(r)
                          ) : (
                            <button class="btn sm" onClick={() => detail(r)}>
                              {t("Details")}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div class="zs-empty-state">{t("Empty")}</div>
              )}
            </div>
            <footer class="pi-ops-bar pi-ops-controls pi-ops-footer">
              <button
                class="btn sm"
                disabled={q.page <= 1}
                onClick={() => filter({ page: q.page - 1 })}
              >
                {t("Previous")}
              </button>
              <span>
                {q.page} / {pages}
              </span>
              <button
                class="btn sm"
                disabled={q.page >= pages}
                onClick={() => filter({ page: q.page + 1 })}
              >
                {t("Next")}
              </button>
            </footer>
          </>
        )}
      </section>
    );
  },
  (a, b) =>
    a.onAction === b.onAction &&
    equalBySignature(
      stableRegionSignature(a.view),
      stableRegionSignature(b.view),
    ) &&
    equalBySignature(
      stableRegionSignature(a.labels),
      stableRegionSignature(b.labels),
    ),
);
