/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { useMemo } from "preact/hooks";

import { literatureScoreToStars } from "../../../shared/literatureScore";
import {
  fillRegistryTemplate,
  isRegistryOperationPending,
  registryHasArtifact,
  registryReferenceDisplayId,
  registryReferenceDisplayIndex,
  registryReferencePrimaryTitle,
  registryReferencedEntries,
  registryStatusTone,
  registryToneFor,
  type SynthesisRegistryActionSender,
  type SynthesisRegistryReferenceView,
  type SynthesisRegistryRowView,
  type SynthesisRegistrySelection,
  type SynthesisRegistryText,
} from "./registryTypes";
import {
  RegistryActionButton,
  RegistryBadge,
  RegistryEmptyState,
} from "./controls";
import { useWindowedRows, WindowedTableSpacer } from "../windowedRows";

// Index tables of the registry surface: the library/all scope parent table
// with expandable reference rows, and the referenced-only flat table. Both
// use the shared measured window because row counts are unbounded.
// Ported from src/synthesisWorkbenchApp.ts :7684-8236.

const REGISTRY_ARTIFACT_BADGES = [
  ["digest", "icon_artifact_digest.svg"],
  ["references", "icon_artifact_references.svg"],
  ["citation_analysis", "icon_artifact_citation_analysis.svg"],
  ["literature_score", "icon_artifact_literature_score.svg"],
] as const;

function artifactTitleFor(
  selection: SynthesisRegistrySelection,
  artifact: (typeof REGISTRY_ARTIFACT_BADGES)[number][0],
): string {
  const strings = selection.strings;
  switch (artifact) {
    case "digest":
      return strings.artifactDigestTitle;
    case "references":
      return strings.artifactReferencesTitle;
    case "citation_analysis":
      return strings.artifactCitationAnalysisTitle;
    default:
      return strings.artifactLiteratureScoreTitle;
  }
}

function RegistryArtifacts(props: {
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  row: SynthesisRegistryRowView;
}) {
  const { selection, t, row } = props;
  return (
    <div class="registry-artifact-badges">
      {REGISTRY_ARTIFACT_BADGES.map(([artifact, icon]) => {
        const available = registryHasArtifact(row, artifact);
        const title = `${artifactTitleFor(selection, artifact)}: ${
          available
            ? selection.strings.availableLabel
            : t("synthesis-status-missing")
        }`;
        return (
          <span
            key={artifact}
            class={`registry-artifact-icon-shell ${
              available ? "available" : "missing"
            }`}
            title={title}
            aria-label={title}
          >
            <img
              class="registry-artifact-icon"
              src={`../icons/${icon}`}
              alt=""
              aria-hidden="true"
            />
          </span>
        );
      })}
    </div>
  );
}

function RegistryRating(props: {
  t: SynthesisRegistryText;
  row: SynthesisRegistryRowView;
}) {
  const { t, row } = props;
  const score = row.ratingScore;
  const missing =
    typeof score !== "number" ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100;
  const rating = missing ? null : literatureScoreToStars(score as number);
  const label = missing
    ? t("synthesis-rating-unavailable")
    : t("synthesis-rating-value", {
        score,
        stars: rating?.rating || 0,
      });
  const fills = missing ? [1, 1, 1, 1, 1] : rating!.fills;
  const starPath =
    "M7 1.5 8.7 5.1 12.7 5.6 9.8 8.4 10.5 12.4 7 10.5 3.5 12.4 4.2 8.4 1.3 5.6 5.3 5.1Z";
  return (
    <span
      class={`registry-rating ${missing ? "is-missing" : ""}`}
      title={label}
      aria-label={label}
    >
      {fills.map((fill, index) => (
        <svg
          key={index}
          class="registry-rating-star"
          viewBox="0 0 14 14"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d={starPath}
            fill={missing ? "currentColor" : "none"}
            stroke="currentColor"
            stroke-width="1"
            stroke-linejoin="round"
          />
          {!missing && fill > 0 ? (
            <path
              d={starPath}
              fill="currentColor"
              style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }}
            />
          ) : null}
        </svg>
      ))}
    </span>
  );
}

function RegistryHeader(props: {
  label: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <th class={props.className || ""}>
      <span class="registry-column-header-label">{props.label}</span>
      {props.subtitle ? (
        <span class="registry-column-header-subtitle">{props.subtitle}</span>
      ) : null}
    </th>
  );
}

function RegistryColgroup(props: { columns: string[] }) {
  return (
    <colgroup>
      {props.columns.map((column) => (
        <col key={column} class={`registry-col-${column}`} />
      ))}
    </colgroup>
  );
}

function RegistryReferenceSummary(props: { row: SynthesisRegistryRowView }) {
  const safeTotal = Math.max(0, Math.floor(props.row.referenceCount));
  const safeUnbound = Math.max(0, Math.floor(props.row.unboundReferenceCount));
  return (
    <span class="registry-reference-count">{`${safeTotal}/${safeUnbound}`}</span>
  );
}

function RegistryRowActions(props: {
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  row: SynthesisRegistryRowView;
  onAction: SynthesisRegistryActionSender;
}) {
  const { selection, t, row, onAction } = props;
  if (!row.libraryId || !row.itemKey) {
    return <span>-</span>;
  }
  const analyzeArgs = {
    libraryId: row.libraryId,
    itemKey: row.itemKey,
    workflowId: "literature-analysis",
  };
  const regulateArgs = {
    libraryId: row.libraryId,
    itemKey: row.itemKey,
    workflowId: "tag-regulator",
  };
  return (
    <div class="registry-row-actions">
      <RegistryActionButton
        t={t}
        label={t("synthesis-action-analyze")}
        disabled={row.artifactCoverage === "complete"}
        pending={isRegistryOperationPending(
          selection,
          "runRegistryItemWorkflow",
          analyzeArgs,
        )}
        pendingCommand="runRegistryItemWorkflow"
        onClick={() =>
          onAction("hostCommand", {
            command: "runRegistryItemWorkflow",
            args: analyzeArgs,
          })
        }
      />
      <RegistryActionButton
        t={t}
        label={t("synthesis-action-regulate-tags")}
        disabled={row.needsTagRegulation !== true}
        pending={isRegistryOperationPending(
          selection,
          "runRegistryItemWorkflow",
          regulateArgs,
        )}
        pendingCommand="runRegistryItemWorkflow"
        onClick={() =>
          onAction("hostCommand", {
            command: "runRegistryItemWorkflow",
            args: regulateArgs,
          })
        }
      />
    </div>
  );
}

function RegistryTitleCell(props: {
  selection: SynthesisRegistrySelection;
  row: SynthesisRegistryRowView;
  expanded: boolean;
  onToggle: (row: SynthesisRegistryRowView) => void;
}) {
  const { selection, row, expanded } = props;
  const referenceCount = Math.max(
    row.references.length,
    Math.floor(row.referenceCount || 0),
  );
  const title = (
    <span class="registry-reference-parent-title" title={row.title}>
      {row.title}
    </span>
  );
  if (referenceCount <= 0 || row.indexScope === "referenced") {
    return title;
  }
  const loading = expanded && !row.references.length;
  return (
    <div class="registry-reference-title-cell">
      <button
        type="button"
        class="registry-reference-disclosure"
        aria-expanded={expanded ? "true" : "false"}
        aria-label={
          expanded
            ? selection.strings.collapseReferencesLabel
            : selection.strings.expandReferencesLabel
        }
        onClick={(event) => {
          event.stopPropagation();
          props.onToggle(row);
        }}
      >
        {expanded ? "-" : "+"}
      </button>
      {title}
      <span class="registry-reference-muted">
        {loading
          ? selection.strings.loadingReferencesLabel
          : fillRegistryTemplate(selection.strings.referenceCountTemplate, {
              count: referenceCount,
            })}
      </span>
      {loading ? <span class="button-spinner" aria-hidden="true" /> : null}
    </div>
  );
}

function ReferenceTitleCell(props: {
  t: SynthesisRegistryText;
  reference: SynthesisRegistryReferenceView;
}) {
  const { t, reference } = props;
  const index = registryReferenceDisplayIndex(reference);
  const title = registryReferencePrimaryTitle(
    reference,
    t("synthesis-reference-untitled"),
  );
  return (
    <div class="registry-reference-title-cell is-child">
      <span class="registry-reference-child-marker" />
      <span class="registry-reference-primary" title={title}>
        {title}
      </span>
      {index ? <span class="registry-reference-muted">{index}</span> : null}
    </div>
  );
}

function ReferenceStatusCell(props: {
  t: SynthesisRegistryText;
  reference: SynthesisRegistryReferenceView;
}) {
  const status = props.reference.bindingStatus || "unbound";
  return (
    <span class="tag-row">
      <RegistryBadge
        t={props.t}
        text={status}
        tone={registryStatusTone(status)}
      />
    </span>
  );
}

function RegistryIdCell({ id }: { id: string }) {
  return (
    <td class="registry-id-cell" title={id}>
      {id}
    </td>
  );
}

function RegistryReferenceRow(props: {
  t: SynthesisRegistryText;
  reference: SynthesisRegistryReferenceView;
  windowKey?: string;
  rowRef?: (node: HTMLTableRowElement | null) => void;
}) {
  const { t, reference } = props;
  return (
    <tr
      class="registry-reference-row"
      data-windowed-row-key={props.windowKey}
      ref={props.rowRef}
    >
      <td>
        <ReferenceTitleCell t={t} reference={reference} />
      </td>
      <td class="registry-center-cell">{reference.year || "-"}</td>
      <td>-</td>
      <td class="registry-artifacts-cell">-</td>
      <td class="registry-rating-cell">-</td>
      <td class="registry-center-cell">
        <ReferenceStatusCell t={t} reference={reference} />
      </td>
      <td class="registry-references-cell" />
      <RegistryIdCell id={registryReferenceDisplayId(reference)} />
      <td class="registry-actions-cell">-</td>
    </tr>
  );
}

function RegistryParentRow(props: {
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  row: SynthesisRegistryRowView;
  expanded: boolean;
  onToggle: (row: SynthesisRegistryRowView) => void;
  onAction: SynthesisRegistryActionSender;
  windowKey?: string;
  rowRef?: (node: HTMLTableRowElement | null) => void;
}) {
  const { selection, t, row, expanded } = props;
  return (
    <tr
      class="registry-parent-row"
      data-windowed-row-key={props.windowKey}
      ref={props.rowRef}
    >
      <td>
        <RegistryTitleCell
          selection={selection}
          row={row}
          expanded={expanded}
          onToggle={props.onToggle}
        />
      </td>
      <td class="registry-center-cell">{row.year || "-"}</td>
      <td class="registry-center-cell">
        <RegistryBadge
          t={t}
          text={row.artifactCoverage}
          tone={registryToneFor(row.artifactCoverage)}
        />
      </td>
      <td class="registry-artifacts-cell">
        <RegistryArtifacts selection={selection} t={t} row={row} />
      </td>
      <td class="registry-rating-cell">
        <RegistryRating t={t} row={row} />
      </td>
      <td class="registry-center-cell">
        <RegistryBadge t={t} text={row.indexScope || "library"} tone="ok" />
      </td>
      <td class="registry-references-cell">
        <RegistryReferenceSummary row={row} />
      </td>
      <RegistryIdCell id={row.displayId} />
      <td class="registry-actions-cell">
        <RegistryRowActions
          selection={selection}
          t={t}
          row={row}
          onAction={props.onAction}
        />
      </td>
    </tr>
  );
}

function registryRefreshAction(props: {
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  onAction: SynthesisRegistryActionSender;
}) {
  return (
    <RegistryActionButton
      t={props.t}
      label={props.t("synthesis-action-refresh")}
      pending={isRegistryOperationPending(
        props.selection,
        "refreshReferenceSidecarNow",
      )}
      pendingCommand="refreshReferenceSidecarNow"
      onClick={() =>
        props.onAction("hostCommand", {
          command: "refreshReferenceSidecarNow",
        })
      }
    />
  );
}

/** Legacy renderRegistryTable: parent rows plus expanded reference rows. */
type RegistryIndexEntry =
  | { key: string; kind: "parent"; row: SynthesisRegistryRowView }
  | {
      key: string;
      kind: "reference";
      row: SynthesisRegistryRowView;
      reference: SynthesisRegistryReferenceView;
    };

export function RegistryIndexTable(props: {
  active?: boolean;
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  expandedRowKeys: ReadonlySet<string>;
  onToggleRow: (row: SynthesisRegistryRowView) => void;
  onAction: SynthesisRegistryActionSender;
}) {
  const { selection, t, expandedRowKeys, onToggleRow, onAction } = props;
  const rows = selection.visibleRows;
  // Parent rows and their expanded children form one flat measured sequence, so
  // a scrolled window can land inside an expanded block without dropping the
  // children. Rows only reset on a real scope/filter change: appended batches,
  // expansion and measurement keep their stable keys and in-row offsets.
  const entries = useMemo(() => {
    const list: RegistryIndexEntry[] = [];
    for (const row of rows) {
      list.push({ key: row.key, kind: "parent", row });
      if (
        !row.key ||
        !expandedRowKeys.has(row.key) ||
        row.indexScope === "referenced"
      ) {
        continue;
      }
      row.references.forEach((reference, index) => {
        list.push({
          key: `${row.key}#ref-${reference.referenceInstanceId || index}`,
          kind: "reference",
          row,
          reference,
        });
      });
    }
    return list;
  }, [rows, expandedRowKeys]);
  const resetKey = [
    selection.window?.number,
    selection.filters.scope,
    selection.filters.search,
    selection.filters.artifactCoverage,
  ].join("|");
  const windowed = useWindowedRows(entries, {
    active: props.active,
    getKey: (entry) => entry.key,
    resetKey,
    estimatedRowHeight: 72,
    overscanPx: 520,
  });
  const pageLoading = selection.window?.status === "loading";
  if (!rows.length && !pageLoading) {
    return (
      <div
        class="table-wrap registry-table-wrap syn-table-frame"
        data-synthesis-scroll-key="registry.table"
      >
        <RegistryEmptyState
          title={
            selection.rows.length
              ? selection.strings.indexEmptyFilteredTitle
              : selection.strings.indexEmptyTitle
          }
          message={
            selection.rows.length
              ? selection.strings.indexEmptyFilteredMessage
              : selection.strings.indexEmptyMessage
          }
          tone={selection.rows.length ? "default" : "info"}
          action={registryRefreshAction({ selection, t, onAction })}
        />
      </div>
    );
  }
  return (
    <div
      class="table-wrap registry-table-wrap syn-table-frame"
      data-synthesis-scroll-key="registry.table"
      ref={windowed.scrollRef}
      onScroll={(event) => windowed.onScroll(event)}
      onFocusIn={(event) => windowed.onFocusIn(event)}
    >
      <table class="registry-table registry-index-table syn-table">
        <RegistryColgroup
          columns={[
            "title",
            "year",
            "coverage",
            "artifacts",
            "rating",
            "status",
            "references",
            "id",
            "actions",
          ]}
        />
        <thead>
          <tr>
            <RegistryHeader label={t("synthesis-column-title")} />
            <RegistryHeader label={t("synthesis-column-year")} />
            <RegistryHeader label={t("synthesis-filter-coverage")} />
            <RegistryHeader
              label={t("synthesis-column-artifacts")}
              className="registry-artifacts-header"
            />
            <RegistryHeader
              label={t("synthesis-column-rating")}
              className="registry-rating-header"
            />
            <RegistryHeader label={t("synthesis-column-status")} />
            <RegistryHeader
              label={t("synthesis-topic-tab-references")}
              subtitle={selection.strings.referencesSubtitle}
              className="registry-references-header"
            />
            <RegistryHeader label={selection.strings.idColumnLabel} />
            <RegistryHeader
              label={t("synthesis-column-actions")}
              className="registry-actions-header"
            />
          </tr>
        </thead>
        <tbody>
          <WindowedTableSpacer height={windowed.topSpacerHeight} colSpan={9} />
          {windowed.visibleRows.map(({ item: entry, key }, visibleIndex) => [
            entry.kind === "parent" ? (
              <RegistryParentRow
                key={key}
                selection={selection}
                t={t}
                row={entry.row}
                expanded={
                  !!entry.row.key &&
                  expandedRowKeys.has(entry.row.key) &&
                  entry.row.indexScope !== "referenced"
                }
                onToggle={onToggleRow}
                onAction={onAction}
                windowKey={key}
                rowRef={(node) => windowed.measureRow(key, node)}
              />
            ) : (
              <RegistryReferenceRow
                key={key}
                t={t}
                reference={entry.reference}
                windowKey={key}
                rowRef={(node) => windowed.measureRow(key, node)}
              />
            ),
            windowed.middleSpacerAfter === visibleIndex ? (
              <WindowedTableSpacer
                key={`${key}-middle-spacer`}
                height={windowed.middleSpacerHeight}
                colSpan={9}
              />
            ) : null,
          ])}
          <WindowedTableSpacer
            height={windowed.bottomSpacerHeight}
            colSpan={9}
          />
          {pageLoading ? (
            <tr
              class="registry-page-loading"
              aria-label={t("synthesis-surface-refreshing-label")}
            >
              <td colSpan={9}>
                <span class="button-spinner" aria-hidden="true" />
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function ReferencedSourceCell(props: { source: SynthesisRegistryRowView }) {
  return (
    <div class="registry-reference-title-cell">
      <span class="registry-reference-primary" title={props.source.title}>
        {props.source.title}
      </span>
      <span class="registry-reference-muted">{props.source.displayId}</span>
    </div>
  );
}

/** Legacy renderReferencedOnlyTable (scope === "referenced"). */
export function RegistryReferencedOnlyTable(props: {
  active?: boolean;
  selection: SynthesisRegistrySelection;
  t: SynthesisRegistryText;
  onAction: SynthesisRegistryActionSender;
}) {
  const { selection, t, onAction } = props;
  const entries = useMemo(
    () => registryReferencedEntries(selection),
    [selection],
  );
  const resetKey = [
    selection.window?.number,
    selection.filters.search,
    selection.filters.bindingStatus,
  ].join("|");
  const windowed = useWindowedRows(entries, {
    active: props.active,
    getKey: ({ reference }) => reference.referenceInstanceId,
    resetKey,
    estimatedRowHeight: 56,
    overscanPx: 520,
  });
  const pageLoading = selection.window?.status === "loading";
  if (!entries.length && !pageLoading) {
    return (
      <div
        class="table-wrap registry-table-wrap syn-table-frame"
        data-synthesis-scroll-key="registry.table"
      >
        <RegistryEmptyState
          title={
            selection.rows.length
              ? selection.strings.referencedEmptyFilteredTitle
              : selection.strings.referencedEmptyTitle
          }
          message={
            selection.rows.length
              ? selection.strings.referencedEmptyFilteredMessage
              : selection.strings.referencedEmptyMessage
          }
          tone={selection.rows.length ? "default" : "info"}
          action={registryRefreshAction({ selection, t, onAction })}
        />
      </div>
    );
  }
  return (
    <div
      class="table-wrap registry-table-wrap syn-table-frame"
      data-synthesis-scroll-key="registry.table"
      ref={windowed.scrollRef}
      onScroll={(event) => windowed.onScroll(event)}
      onFocusIn={(event) => windowed.onFocusIn(event)}
    >
      <table class="registry-table syn-table">
        <RegistryColgroup
          columns={[
            "reference",
            "source",
            "year",
            "binding",
            "target",
            "id",
            "actions",
          ]}
        />
        <thead>
          <tr>
            <RegistryHeader label={t("synthesis-column-reference")} />
            <RegistryHeader label={t("synthesis-column-source")} />
            <RegistryHeader label={t("synthesis-column-year")} />
            <RegistryHeader label={t("synthesis-filter-binding")} />
            <RegistryHeader label={t("synthesis-column-target")} />
            <RegistryHeader label={selection.strings.idColumnLabel} />
            <RegistryHeader
              label={t("synthesis-column-actions")}
              className="registry-actions-header"
            />
          </tr>
        </thead>
        <tbody>
          <WindowedTableSpacer height={windowed.topSpacerHeight} colSpan={7} />
          {windowed.visibleRows.map(
            ({ item: { source, reference }, index, key }, visibleIndex) => [
              <tr
                key={key || reference.referenceInstanceId || `ref-${index}`}
                class="registry-reference-row"
                data-windowed-row-key={key}
                ref={(node) => windowed.measureRow(key, node)}
              >
                <td class="registry-reference-main-cell">
                  <ReferenceTitleCell t={t} reference={reference} />
                </td>
                <td class="registry-reference-source-cell">
                  <ReferencedSourceCell source={source} />
                </td>
                <td class="registry-center-cell">{reference.year || "-"}</td>
                <td class="registry-center-cell">
                  <ReferenceStatusCell t={t} reference={reference} />
                </td>
                <td
                  class="registry-reference-target-cell"
                  title={reference.targetTitle || reference.targetPaperRef}
                >
                  {reference.targetTitle || reference.targetPaperRef || "-"}
                </td>
                <RegistryIdCell id={registryReferenceDisplayId(reference)} />
                <td class="registry-actions-cell">-</td>
              </tr>,
              windowed.middleSpacerAfter === visibleIndex ? (
                <WindowedTableSpacer
                  key={`${key}-middle-spacer`}
                  height={windowed.middleSpacerHeight}
                  colSpan={7}
                />
              ) : null,
            ],
          )}
          <WindowedTableSpacer
            height={windowed.bottomSpacerHeight}
            colSpan={7}
          />
          {pageLoading ? (
            <tr
              class="registry-page-loading"
              aria-label={t("synthesis-surface-refreshing-label")}
            >
              <td colSpan={7}>
                <span class="button-spinner" aria-hidden="true" />
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
