/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";

import { equalBySignature, safeText } from "./regionEquality";
import {
  PanelAction,
  SelectControl,
  optionLabel,
  optionValue,
  type PanelActionHandler,
} from "./ActionControls";
import type { LabelOfFn } from "./HintRegion";
import { PopoverMenu } from "./PopoverMenu";

// Compact Preact BannerRegion.
//
// Keeps a single slim primary strip containing:
// - Left: compact context identity/switcher pill (opening a lazy portal popover
//   for backend/session selectors and metadata when present).
// - Right: inline `+` new-conversation action (when available) and a compact
//   status & lifecycle popover trigger (opening resident service/connection LEDs
//   and capability-gated Connect/Disconnect/Authenticate/Auto-approve/Cancel
//   actions).
// - Conditional second line: warning/danger/info notice only when present.
//
// The equality boundary remains strictly { context, lifecycle }.

export type StatusToneFn = (status: unknown) => string;

function indicatorLedClass(toneValue: unknown): string {
  const tone = safeText(toneValue);
  if (tone === "success") return "is-success";
  if (tone === "warning") return "is-warning";
  if (tone === "error" || tone === "danger") return "is-error";
  if (tone === "accent" || tone === "running") return "is-running";
  return "is-muted";
}

function BannerStatusBadge(props: {
  context: Record<string, unknown>;
  lifecycle: Record<string, unknown>;
  statusTone: StatusToneFn;
}) {
  const { context, lifecycle, statusTone } = props;
  const status = safeText(
    context.mainStatus || context.status || lifecycle.executionState,
  );
  if (!status) return null;
  const label =
    safeText(context.mainStatusLabel || context.statusLabel || status) ||
    status;
  const tone =
    safeText(context.mainStatusTone || context.statusTone) ||
    statusTone(status);
  return (
    <span
      class={
        "assistant-panel-banner-status " +
        "assistant-workspace-drawer-task-main-status is-" +
        (tone || "muted")
      }
      data-assistant-banner-status={status}
    >
      {label}
    </span>
  );
}

function BannerIndicator(props: { entry: Record<string, unknown> }) {
  const source = props.entry;
  const title = safeText(
    source.title || source.tooltip || source.value || source.label,
  );
  const extraValue = safeText(source.extraValue);
  const progressPercent = Number(source.progressPercent);
  const clamped = Math.max(0, Math.min(100, progressPercent));
  return (
    <span
      class="assistant-panel-indicator"
      data-assistant-indicator-id={safeText(source.id)}
      data-assistant-indicator-tone={safeText(source.tone || "muted")}
      data-assistant-indicator-value-visible={
        source.valueVisible === true ? "true" : null
      }
      title={title || undefined}
      aria-label={title || undefined}
    >
      <span class={"asst-led " + indicatorLedClass(source.tone)} />
      <span class="assistant-panel-indicator-label">
        {safeText(source.label || source.id)}
      </span>
      <strong class="assistant-panel-indicator-value">
        {safeText(source.value) || "-"}
      </strong>
      {extraValue ? (
        <span class="assistant-panel-indicator-extra">{extraValue}</span>
      ) : null}
      {Number.isFinite(progressPercent) ? (
        <span
          class="assistant-panel-indicator-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clamped}
        >
          <span
            class="assistant-panel-indicator-progress-fill"
            style={{ width: String(clamped) + "%" }}
          />
        </span>
      ) : null}
    </span>
  );
}

function selectedOptionSummary(
  selectors: Array<Record<string, unknown>>,
): string {
  const parts: string[] = [];
  for (const selector of selectors) {
    const val = safeText(selector.value);
    if (!val) continue;
    const options = Array.isArray(selector.options) ? selector.options : [];
    const matched = options.find((entry) => optionValue(entry) === val);
    const label = matched ? optionLabel(matched) : val;
    if (label) parts.push(label);
  }
  return parts.join(" · ");
}

export const BannerRegion = memo(
  function BannerRegion(props: {
    context: Record<string, unknown> | null;
    lifecycle: Record<string, unknown> | null;
    onAction: PanelActionHandler;
    statusTone: StatusToneFn;
    labelOf?: LabelOfFn;
  }) {
    const context = props.context || {};
    const lifecycle = props.lifecycle || {};
    const labelOf: LabelOfFn =
      props.labelOf || ((_path: string, fallback: string) => fallback);
    const ownerKey = safeText(context.id);
    const title = safeText(context.title) || "Assistant";
    const subtitle = safeText(context.subtitle);
    const metadata = Array.isArray(context.metadata) ? context.metadata : [];
    const notice =
      context.notice && typeof context.notice === "object"
        ? (context.notice as Record<string, unknown>)
        : null;
    const status = safeText(
      context.mainStatus || context.status || lifecycle.executionState,
    );
    const statusToneValue =
      safeText(context.mainStatusTone || context.statusTone) ||
      (status ? props.statusTone(status) : "muted");
    const indicators = Array.isArray(context.indicators)
      ? (context.indicators as Array<Record<string, unknown>>)
      : [];
    const selectors = Array.isArray(context.selectors)
      ? (context.selectors as Array<Record<string, unknown>>)
      : [];
    const actions = Array.isArray(context.actions)
      ? (context.actions as Array<Record<string, unknown>>)
      : [];

    const newConversationAction =
      actions.find(
        (action) => safeText(action.action) === "new-conversation",
      ) || null;
    const popoverActions = actions.filter(
      (action) => safeText(action.action) !== "new-conversation",
    );
    const hasContextPopover = selectors.length > 0 || metadata.length > 0;
    const hasStatusPopover =
      Boolean(status) || indicators.length > 0 || popoverActions.length > 0;
    const selectorSummary = selectedOptionSummary(selectors);
    const contextAriaLabel =
      labelOf("actions.contextMenu", "Switch context") +
      (selectorSummary ? `: ${selectorSummary}` : `: ${title}`);
    const statusMenuLabel = labelOf("actions.statusMenu", "Status & actions");
    const needsAttention =
      statusToneValue === "warning" ||
      statusToneValue === "error" ||
      popoverActions.some(
        (action) =>
          safeText(action.action) === "authenticate" &&
          action.enabled !== false &&
          action.disabled !== true,
      );

    const identityNodes = (
      <span class="assistant-panel-banner-main">
        <span class="assistant-panel-banner-title">{title}</span>
        {selectorSummary ? (
          <span class="assistant-panel-banner-selection">
            {selectorSummary}
          </span>
        ) : null}
        {subtitle ? (
          <span class="assistant-panel-banner-subtitle">{subtitle}</span>
        ) : null}
      </span>
    );

    return (
      <>
        <div class="assistant-panel-banner-bar">
          {hasContextPopover ? (
            <PopoverMenu
              triggerClass="assistant-banner-context-trigger"
              triggerLabel={contextAriaLabel}
              triggerTitle={selectorSummary || subtitle || title}
              triggerDataAttrs={{
                "data-assistant-banner-popover": "context",
              }}
              triggerContent={
                <>
                  {identityNodes}
                  <span
                    class="assistant-banner-trigger-chevron"
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </>
              }
              popupClass="assistant-banner-popover assistant-banner-context-popover"
              popupLabel={labelOf("actions.contextMenu", "Switch context")}
              role="dialog"
              ownerKey={ownerKey}
              preferredPlacement="below"
              align="start"
              maxWidth={340}
            >
              <div class="assistant-popover-section-stack">
                {selectors.length > 0 ? (
                  <div class="assistant-panel-context-selectors">
                    {selectors.map((selector, index) => (
                      <SelectControl
                        selector={selector}
                        onAction={props.onAction}
                        key={safeText(selector.id) || index}
                      />
                    ))}
                  </div>
                ) : null}
                {metadata.length > 0 ? (
                  <div class="assistant-panel-banner-meta">
                    {metadata.map((item, index) => {
                      const record =
                        item && typeof item === "object"
                          ? (item as Record<string, unknown>)
                          : {};
                      return (
                        <span
                          class="asst-meta-pill assistant-panel-meta-pill"
                          key={safeText(record.key || record.label) || index}
                        >
                          <strong>
                            {safeText(record.label) || safeText(record.key)}
                          </strong>
                          <span>{safeText(record.value) || "-"}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </PopoverMenu>
          ) : (
            <div class="assistant-banner-context-static">{identityNodes}</div>
          )}

          <div class="assistant-panel-banner-controls">
            {newConversationAction ? (
              <div class="assistant-panel-context-inline-actions">
                <PanelAction
                  action={newConversationAction}
                  onAction={props.onAction}
                />
              </div>
            ) : null}
            {hasStatusPopover ? (
              <PopoverMenu
                triggerClass={
                  "assistant-banner-status-trigger" +
                  (needsAttention ? " is-attention" : "")
                }
                triggerLabel={statusMenuLabel}
                triggerTitle={statusMenuLabel}
                triggerDataAttrs={{
                  "data-assistant-banner-popover": "status",
                  "data-assistant-status-attention": needsAttention
                    ? "true"
                    : null,
                }}
                triggerContent={
                  <>
                    <BannerStatusBadge
                      context={context}
                      lifecycle={lifecycle}
                      statusTone={props.statusTone}
                    />
                    {indicators.length > 0 ? (
                      <span
                        class="assistant-banner-inline-leds"
                        aria-hidden="true"
                      >
                        {indicators.map((entry, index) => (
                          <span
                            key={safeText(entry.id) || index}
                            class={
                              "asst-led assistant-banner-inline-led " +
                              indicatorLedClass(entry.tone)
                            }
                            data-assistant-indicator-summary={safeText(
                              entry.id,
                            )}
                          />
                        ))}
                      </span>
                    ) : null}
                    <span
                      class="assistant-banner-trigger-chevron"
                      aria-hidden="true"
                    >
                      ▾
                    </span>
                  </>
                }
                popupClass="assistant-banner-popover assistant-banner-status-popover"
                popupLabel={statusMenuLabel}
                role="dialog"
                ownerKey={ownerKey}
                preferredPlacement="below"
                align="end"
                maxWidth={320}
              >
                <div class="assistant-popover-section-stack">
                  {status || indicators.length > 0 ? (
                    <div class="assistant-panel-banner-status-row">
                      <BannerStatusBadge
                        context={context}
                        lifecycle={lifecycle}
                        statusTone={props.statusTone}
                      />
                      {indicators.length > 0 ? (
                        <div class="assistant-panel-indicators">
                          {indicators.map((entry, index) => (
                            <BannerIndicator
                              entry={entry}
                              key={safeText(entry.id) || index}
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {popoverActions.length > 0 ? (
                    <div class="assistant-panel-context-actions">
                      {popoverActions.map((action, index) => (
                        <PanelAction
                          action={action}
                          onAction={props.onAction}
                          key={safeText(action.action) || index}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              </PopoverMenu>
            ) : null}
          </div>
        </div>
        {notice && safeText(notice.text) ? (
          <div
            class={
              "assistant-panel-banner-notice is-" +
              safeText(notice.tone || "info")
            }
          >
            {safeText(notice.text)}
          </div>
        ) : null}
      </>
    );
  },
  (prev, next) =>
    equalBySignature(
      { context: prev.context, lifecycle: prev.lifecycle },
      { context: next.context, lifecycle: next.lifecycle },
    ),
);
