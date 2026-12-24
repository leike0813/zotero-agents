/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

import { equalBySignature, safeText } from "./regionEquality";
import {
  PanelAction,
  type PanelActionHandler,
  type PanelActionRecord,
} from "./ActionControls";
import type { LabelOfFn } from "./HintRegion";
import { copyTextToClipboard } from "./clipboard";

// Redesigned Details drawer region.
//
// Organizes inspection metadata into three calm tiers inside a single
// scrollable body (eliminating nested per-section scroll boxes):
// 1. Minimal title header (title + optional monospace subtitle + icon close)
// 2. Dedicated quick-action strip (Copy ID, Copy Diagnostics, Open Workspace,
//    Manage Backends)
// 3. Single scrollable body with collapsible `<details>` cards (respecting
//    `collapsed`, `defaultCollapsed`, and `collapsible`) and format-aware
//    field layouts (`text` compact 2-col scalar / stacked long, `path` mono
//    row with copy, `code`/`json` bounded scrollable block with copy).
//
// Field copy buttons use one delegated click handler on the drawer container
// so zero per-row closures are allocated across renders.

export type DetailsDrawerSelection = {
  title: string;
  subtitle?: string;
  details: unknown[];
  loading: boolean;
  actions: Array<Record<string, unknown>>;
  labels: {
    close: string;
    empty: string;
    noEntries: string;
    title: string;
    copy?: string;
    copied?: string;
    copyFailed?: string;
  };
};

const DETAILS_ACTION_ICONS: Record<string, string> = {
  "copy-request-id": "zs-icon-content-copy",
  "copy-diagnostics": "zs-icon-content-copy",
  "open-workspace": "zs-icon-product-folder-open",
  "open-backend-manager": "zs-icon-settings",
};

type CopyButtonElement = HTMLButtonElement & {
  __assistantDetailsCopyTimer?: ReturnType<typeof setTimeout> | null;
};

type DetailsContainerElement = HTMLElement & {
  __assistantDetailsCopyLabels?: {
    copy: string;
    copied: string;
    copyFailed: string;
  };
};

function setDetailsCopyButtonState(
  button: CopyButtonElement,
  state: "idle" | "copied" | "failed",
  labels: { copy: string; copied: string; copyFailed: string },
) {
  if (button.__assistantDetailsCopyTimer) {
    clearTimeout(button.__assistantDetailsCopyTimer);
    button.__assistantDetailsCopyTimer = null;
  }
  button.setAttribute("data-assistant-copy-state", state);
  const labelNode = button.querySelector(".assistant-details-copy-label");
  if (state === "copied") {
    if (labelNode) labelNode.textContent = labels.copied;
    button.title = labels.copied;
    button.setAttribute("aria-label", labels.copied);
  } else if (state === "failed") {
    if (labelNode) labelNode.textContent = labels.copyFailed;
    button.title = labels.copyFailed;
    button.setAttribute("aria-label", labels.copyFailed);
  } else {
    if (labelNode) labelNode.textContent = labels.copy;
    button.title = labels.copy;
    button.setAttribute("aria-label", labels.copy);
  }
  if (state !== "idle") {
    button.__assistantDetailsCopyTimer = setTimeout(() => {
      setDetailsCopyButtonState(button, "idle", labels);
    }, 1400);
  }
}

function DetailsActionButton(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
  copyLabels: { copy: string; copied: string; copyFailed: string };
}) {
  const { action, onAction, copyLabels } = props;
  const name = safeText(action.action || "unknown");
  const isCopyAction =
    name === "copy-request-id" || name === "copy-diagnostics";
  const iconClass = DETAILS_ACTION_ICONS[name];
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );
  if (!iconClass || safeText(action.kind)) {
    return <PanelAction action={action} onAction={onAction} />;
  }
  const busy = action.busy === true;
  const baseLabel = safeText(action.label || action.action || "Action");
  const label =
    isCopyAction && copyState === "copied"
      ? copyLabels.copied
      : isCopyAction && copyState === "failed"
        ? copyLabels.copyFailed
        : baseLabel;
  const scheduleReset = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setCopyState("idle");
    }, 1400);
  };
  return (
    <button
      type="button"
      class={
        "asst-button-compact assistant-panel-action assistant-details-quick-action assistant-panel-action-" +
        name
      }
      disabled={busy || action.enabled === false || action.disabled === true}
      aria-busy={busy ? "true" : undefined}
      aria-label={isCopyAction ? label : undefined}
      title={isCopyAction ? label : undefined}
      data-assistant-copy-state={isCopyAction ? copyState : undefined}
      data-assistant-action-tone={action.tone ? safeText(action.tone) : null}
      onClick={(event) => {
        if (!isCopyAction) {
          onAction(action.action, action.payload || {});
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        try {
          const result: unknown = onAction(action.action, action.payload || {});
          if (
            result &&
            typeof (result as PromiseLike<unknown>).then === "function"
          ) {
            setCopyState("copied");
            scheduleReset();
            void Promise.resolve(result).catch(() => {
              setCopyState("failed");
              scheduleReset();
            });
          } else {
            setCopyState("copied");
            scheduleReset();
          }
        } catch {
          setCopyState("failed");
          scheduleReset();
        }
      }}
    >
      {busy ? (
        <span class="assistant-panel-action-spinner" aria-hidden="true" />
      ) : (
        <span class={"zs-icon zs-icon-sm " + iconClass} aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}

function DetailsEntry(props: {
  entry: Record<string, unknown>;
  copyLabel: string;
}) {
  const { entry, copyLabel } = props;
  const kind = safeText(entry.kind || "text") || "text";
  const label = safeText(entry.label || entry.key || "Detail");
  const value = safeText(entry.value || entry.text || entry.message);
  const isCodeLike = kind === "code" || kind === "json";
  const isPath = kind === "path";
  const isMultilineOrLong =
    !isCodeLike && !isPath && (value.includes("\n") || value.length > 72);
  const rowClass =
    "assistant-panel-details-row" +
    (isCodeLike
      ? " is-code-block"
      : isPath
        ? " is-path"
        : isMultilineOrLong
          ? " is-stacked"
          : " is-scalar");

  if (isCodeLike) {
    return (
      <div class={rowClass} data-assistant-details-entry-kind={kind}>
        <div class="assistant-panel-details-row-header">
          <div class="assistant-panel-details-label">{label}</div>
          {value ? (
            <button
              type="button"
              class="assistant-details-copy-button"
              data-assistant-details-copy="true"
              data-assistant-copy-state="idle"
              aria-label={copyLabel}
              title={copyLabel}
            >
              <span
                class="zs-icon zs-icon-sm zs-icon-content-copy"
                aria-hidden="true"
              />
              <span class="assistant-details-copy-label">{copyLabel}</span>
            </button>
          ) : null}
        </div>
        <pre class="asst-code-surface assistant-panel-details-value">
          {value || "-"}
        </pre>
      </div>
    );
  }

  if (isPath) {
    return (
      <div class={rowClass} data-assistant-details-entry-kind="path">
        <div class="assistant-panel-details-row-header">
          <div class="assistant-panel-details-label">{label}</div>
          {value ? (
            <button
              type="button"
              class="assistant-details-copy-button"
              data-assistant-details-copy="true"
              data-assistant-copy-state="idle"
              aria-label={copyLabel}
              title={copyLabel}
            >
              <span
                class="zs-icon zs-icon-sm zs-icon-content-copy"
                aria-hidden="true"
              />
              <span class="assistant-details-copy-label">{copyLabel}</span>
            </button>
          ) : null}
        </div>
        <div class="assistant-panel-details-value assistant-panel-details-path">
          {value || "-"}
        </div>
      </div>
    );
  }

  return (
    <div class={rowClass} data-assistant-details-entry-kind={kind}>
      <div class="assistant-panel-details-label">{label}</div>
      <div class="assistant-panel-details-value">{value || "-"}</div>
    </div>
  );
}

function DetailsSection(props: {
  section: Record<string, unknown>;
  labels: DetailsDrawerSelection["labels"];
}) {
  const { section, labels } = props;
  const collapsed =
    section.defaultCollapsed === true || section.collapsed === true;
  const collapsible = section.collapsible === true || collapsed;
  const entries = Array.isArray(section.entries)
    ? (section.entries as Array<Record<string, unknown>>)
    : [];
  const copyLabel = safeText(labels.copy) || "Copy";
  const subtitle = safeText(section.summary);
  const header = (
    <div class="assistant-panel-details-section-heading">
      <span class="assistant-panel-details-section-title">
        {safeText(section.title) || "Details"}
      </span>
      {subtitle ? (
        <span class="assistant-panel-details-section-subtitle">{subtitle}</span>
      ) : collapsible && entries.length > 0 ? (
        <span class="assistant-panel-details-section-count">
          {entries.length}
        </span>
      ) : null}
    </div>
  );
  const body = (
    <div class="assistant-panel-details-section-body">
      {entries.length === 0 ? (
        <div class="assistant-panel-details-empty">{labels.noEntries}</div>
      ) : (
        entries.map((entry, index) => (
          <DetailsEntry
            entry={entry || {}}
            copyLabel={copyLabel}
            key={safeText(entry?.id) || index}
          />
        ))
      )}
    </div>
  );
  if (collapsible) {
    return (
      <details
        class="assistant-panel-details-section is-collapsible"
        data-assistant-details-kind={safeText(section.kind || "metadata")}
        data-assistant-details-tone={
          section.tone ? safeText(section.tone) : null
        }
        open={!collapsed}
      >
        <summary class="assistant-panel-details-section-summary">
          {header}
        </summary>
        {body}
      </details>
    );
  }
  return (
    <section
      class="assistant-panel-details-section"
      data-assistant-details-kind={safeText(section.kind || "metadata")}
      data-assistant-details-tone={section.tone ? safeText(section.tone) : null}
    >
      <div class="assistant-panel-details-section-summary">{header}</div>
      {body}
    </section>
  );
}

export const DetailsDrawerRegion = memo(
  function DetailsDrawerRegion(props: {
    container: HTMLElement;
    selection: DetailsDrawerSelection;
    onAction: PanelActionHandler;
    labelOf: LabelOfFn;
  }) {
    const { container, selection, onAction, labelOf } = props;
    const copyLabels = {
      copy: safeText(selection.labels?.copy) || "Copy",
      copied: safeText(selection.labels?.copied) || "Copied",
      copyFailed: safeText(selection.labels?.copyFailed) || "Copy failed",
    };
    (container as DetailsContainerElement).__assistantDetailsCopyLabels =
      copyLabels;

    useLayoutEffect(() => {
      container.onclick = (event) => {
        const panel = container.querySelector(":scope > .asst-drawer-panel");
        const target = event && (event.target as Element | null);
        if (target && typeof target.closest === "function") {
          const copyButton = target.closest<CopyButtonElement>(
            '[data-assistant-details-copy="true"]',
          );
          if (copyButton && container.contains(copyButton)) {
            event.preventDefault();
            event.stopPropagation();
            const row = copyButton.closest(".assistant-panel-details-row");
            const valueNode = row?.querySelector(
              ".assistant-panel-details-value",
            );
            const rawText = String(valueNode?.textContent || "");
            const currentLabels = (container as DetailsContainerElement)
              .__assistantDetailsCopyLabels || {
              copy: "Copy",
              copied: "Copied",
              copyFailed: "Copy failed",
            };
            copyTextToClipboard(rawText).then(
              () => {
                setDetailsCopyButtonState(copyButton, "copied", currentLabels);
              },
              () => {
                setDetailsCopyButtonState(copyButton, "failed", currentLabels);
              },
            );
            return;
          }
        }
        if (panel && target && panel.contains(target)) {
          if (typeof event.stopPropagation === "function") {
            event.stopPropagation();
          }
          return;
        }
        onAction("close-details-drawer", {});
      };
    }, [container]);

    const actions = Array.isArray(selection.actions) ? selection.actions : [];
    const details = Array.isArray(selection.details) ? selection.details : [];
    const closeLabel = labelOf("actions.close", "Close");
    const subtitle = safeText(selection.subtitle);

    return (
      <>
        <div class="assistant-panel-details-header">
          <div class="assistant-panel-details-heading">
            <strong>
              {selection.title || labelOf("details.title", "Details")}
            </strong>
            {subtitle ? (
              <div class="assistant-panel-details-subtitle" title={subtitle}>
                {subtitle}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            class="asst-button-compact assistant-drawer-close-button"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onAction("close-details-drawer", {});
            }}
          >
            <span class="zs-icon zs-icon-sm zs-icon-close" aria-hidden="true" />
          </button>
        </div>
        {actions.length > 0 ? (
          <div class="assistant-panel-details-actions">
            {actions.map((action, index) => (
              <DetailsActionButton
                action={action}
                onAction={onAction}
                copyLabels={copyLabels}
                key={safeText(action.action) || index}
              />
            ))}
          </div>
        ) : null}
        <div class="assistant-panel-details-list">
          {details.length === 0 ? (
            <div class="assistant-panel-details-empty">
              {selection.loading === true
                ? labelOf("details.loading", "Loading details...")
                : selection.labels.empty}
            </div>
          ) : null}
          {details.map((section, index) => {
            if (typeof section === "string") {
              return (
                <pre
                  class="asst-code-surface assistant-panel-details-entry"
                  key={index}
                >
                  {section}
                </pre>
              );
            }
            if (!section || typeof section !== "object") return null;
            return (
              <DetailsSection
                section={section as Record<string, unknown>}
                labels={selection.labels}
                key={safeText((section as Record<string, unknown>).id) || index}
              />
            );
          })}
        </div>
      </>
    );
  },
  (prev, next) =>
    prev.container === next.container &&
    equalBySignature(prev.selection, next.selection),
);
