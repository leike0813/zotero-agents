/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useLayoutEffect, useRef } from "preact/hooks";

import { ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS } from "../../shared/assistantWireContract";

import { resolveAcpHarnessIcon } from "../../shared/acpHarnessIcons";
import {
  equalBySignature,
  safeText,
  stableRegionSignature,
} from "./regionEquality";
import {
  PanelAction,
  SelectControl,
  emitSelectorChange,
  optionLabel,
  optionValue,
  type PanelActionHandler,
  type PanelActionRecord,
} from "./ActionControls";
import type { LabelOfFn } from "./HintRegion";
import { PopoverMenu, navigatePopoverItems } from "./PopoverMenu";

// Dual-state Preact BannerRegion.
//
// Renders both the compact collapsed single-row presentation and the structured
// 3-line expanded presentation inside the banner mount so
// assistantRegionCollapse.ts can toggle visibility via `.is-region-collapsed`
// on the container without re-rendering Preact or altering DOM subtree identity.
//
// - Collapsed (default): single non-wrapping row with direct icon action
//   buttons, compact status chip, and (in ACP Chat) independent icon-only
//   Backend picker + flexible Session picker.
// - Expanded: 3 non-wrapping rows — (1) full context pickers / task header,
//   (2) labeled action buttons with state-aware Connect/Disconnect and
//   right-aligned Auto-approve switch, (3) status badge + service indicators.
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

function isActionDisabled(action: PanelActionRecord): boolean {
  return (
    action.busy === true || action.enabled === false || action.disabled === true
  );
}

function HarnessIcon(props: {
  backendId: string;
  label?: string;
  size?: number;
}) {
  const size = props.size || 18;
  const descriptor = resolveAcpHarnessIcon(props.backendId, {
    label: props.label,
  });
  const sizeStyle = { "--assistant-harness-size": `${size}px` } as Record<
    string,
    string
  >;
  if (descriptor.kind === "asset") {
    return (
      <span
        class="assistant-harness-icon-wrap"
        data-harness-icon-kind="asset"
        data-harness-preset={descriptor.presetId}
        style={sizeStyle}
        aria-hidden="true"
      >
        <img
          class={
            "assistant-harness-icon-img" +
            (descriptor.monoDark ? " is-mono-dark" : "")
          }
          src={descriptor.src}
          alt=""
          width={size}
          height={size}
        />
      </span>
    );
  }
  return (
    <span
      class="assistant-harness-icon-letter"
      data-harness-icon-kind="letter"
      data-harness-palette={String(descriptor.paletteIndex)}
      style={sizeStyle}
      aria-hidden="true"
    >
      {descriptor.letter}
    </span>
  );
}

function BannerStatusBadge(props: {
  status: string;
  label: string;
  tone: string;
  title?: string;
}) {
  if (!props.status) return null;
  return (
    <span
      class={
        "assistant-panel-banner-status " +
        "assistant-workspace-drawer-task-main-status is-" +
        (props.tone || "muted")
      }
      data-assistant-banner-status={props.status}
      title={props.title || props.label}
    >
      <span
        class={"asst-led " + indicatorLedClass(props.tone)}
        aria-hidden="true"
      />
      <span>{props.label}</span>
    </span>
  );
}

function BannerIndicator(props: { entry: Record<string, unknown> }) {
  const source = props.entry;
  const id = safeText(source.id);
  const title = safeText(
    source.title || source.tooltip || source.value || source.label,
  );
  const extraValue = safeText(source.extraValue);
  const progressPercent = Number(source.progressPercent);
  const clamped = Math.max(0, Math.min(100, progressPercent));
  const valueText = safeText(source.value) || "-";
  return (
    <span
      class="assistant-panel-indicator"
      data-assistant-indicator-id={id}
      data-assistant-indicator-tone={safeText(source.tone || "muted")}
      data-assistant-indicator-value-visible={
        source.valueVisible === true ? "true" : null
      }
      title={title || undefined}
      aria-label={title || undefined}
    >
      <span
        class={"asst-led " + indicatorLedClass(source.tone)}
        aria-hidden="true"
      />
      <span class="assistant-panel-indicator-label">
        {safeText(source.label || source.id)}
      </span>
      <strong class="assistant-panel-indicator-value">{valueText}</strong>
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

function BannerBackendPicker(props: {
  selector: Record<string, unknown>;
  compact: boolean;
  ownerKey: string;
  onAction: PanelActionHandler;
}) {
  const { selector, compact, ownerKey, onAction } = props;
  const entries = Array.isArray(selector.options) ? selector.options : [];
  const selectValue = safeText(selector.value);
  const selectorLabel = safeText(selector.label) || "Backend";
  const matched = entries.find((entry) => optionValue(entry) === selectValue);
  const currentLabel = matched
    ? optionLabel(matched) || selectValue || "-"
    : selectValue || "-";
  const disabled = selector.disabled === true;
  const triggerTitle =
    currentLabel && currentLabel !== "-"
      ? `${selectorLabel}: ${currentLabel}`
      : selectorLabel;

  return (
    <PopoverMenu
      triggerClass={
        compact
          ? "assistant-banner-backend-compact"
          : "assistant-banner-picker-trigger assistant-banner-picker-backend"
      }
      triggerLabel={triggerTitle}
      triggerTitle={triggerTitle}
      triggerDataAttrs={{
        "data-assistant-banner-popover": "backend",
        "data-assistant-selector-id": "backend",
        "data-assistant-selected-value": selectValue || "",
      }}
      triggerContent={
        compact ? (
          <>
            <HarnessIcon
              backendId={selectValue}
              label={currentLabel}
              size={18}
            />
            <span class="assistant-banner-trigger-chevron" aria-hidden="true">
              ▾
            </span>
          </>
        ) : (
          <>
            <HarnessIcon
              backendId={selectValue}
              label={currentLabel}
              size={16}
            />
            <span class="assistant-banner-picker-value">{currentLabel}</span>
            <span class="assistant-banner-trigger-chevron" aria-hidden="true">
              ▾
            </span>
          </>
        )
      }
      popupClass="assistant-banner-popover assistant-banner-picker-popup assistant-banner-backend-popup"
      popupLabel={selectorLabel}
      role="listbox"
      disabled={disabled}
      ownerKey={ownerKey}
      preferredPlacement="below"
      align="start"
      maxWidth={300}
      maxHeight={320}
      initialFocusSelector='button[data-option-selected="true"], button[data-option-value]'
    >
      {({ close, popupRef }) => (
        <div class="assistant-banner-picker-list">
          {entries.length === 0 ? (
            <div class="assistant-composer-picker-empty">{currentLabel}</div>
          ) : (
            entries.map((entry, index) => {
              const value = optionValue(entry);
              const label = optionLabel(entry) || value || "-";
              const selected = value === selectValue;
              return (
                <button
                  key={value || index}
                  type="button"
                  role="option"
                  class="assistant-banner-picker-option"
                  aria-selected={selected ? "true" : "false"}
                  data-option-value={value}
                  data-option-selected={selected ? "true" : null}
                  onClick={() => {
                    emitSelectorChange(selector, entries, value, onAction);
                    close(true);
                  }}
                  onKeyDown={(event) => {
                    navigatePopoverItems(
                      popupRef.current,
                      "button[data-option-value]",
                      event as unknown as KeyboardEvent,
                    );
                  }}
                >
                  <HarnessIcon backendId={value} label={label} size={18} />
                  <span class="assistant-banner-picker-option-label">
                    {label}
                  </span>
                  {selected ? (
                    <span
                      class="zs-icon zs-icon-sm zs-icon-check assistant-banner-picker-check"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </PopoverMenu>
  );
}

function BannerSessionPicker(props: {
  selector: Record<string, unknown>;
  compact: boolean;
  ownerKey: string;
  fallbackTitle: string;
  onAction: PanelActionHandler;
}) {
  const { selector, compact, ownerKey, fallbackTitle, onAction } = props;
  const entries = Array.isArray(selector.options) ? selector.options : [];
  const selectValue = safeText(selector.value);
  const selectorLabel = safeText(selector.label) || "Session";
  const matched = entries.find((entry) => optionValue(entry) === selectValue);
  const currentLabel = matched
    ? optionLabel(matched) || fallbackTitle || selectValue || "-"
    : fallbackTitle || selectValue || "-";
  const disabled = selector.disabled === true;
  const triggerTitle =
    currentLabel && currentLabel !== "-"
      ? `${selectorLabel}: ${currentLabel}`
      : selectorLabel;

  return (
    <PopoverMenu
      triggerClass={
        compact
          ? "assistant-banner-session-compact"
          : "assistant-banner-picker-trigger assistant-banner-picker-session"
      }
      triggerLabel={triggerTitle}
      triggerTitle={triggerTitle}
      triggerDataAttrs={{
        "data-assistant-banner-popover": "session",
        "data-assistant-selector-id": "owner",
        "data-assistant-selected-value": selectValue || "",
      }}
      triggerContent={
        compact ? (
          <>
            <span class="assistant-banner-session-title">{currentLabel}</span>
            <span class="assistant-banner-trigger-chevron" aria-hidden="true">
              ▾
            </span>
          </>
        ) : (
          <>
            <span class="assistant-banner-picker-tag">{selectorLabel}</span>
            <span class="assistant-banner-picker-value">{currentLabel}</span>
            <span class="assistant-banner-trigger-chevron" aria-hidden="true">
              ▾
            </span>
          </>
        )
      }
      popupClass="assistant-banner-popover assistant-banner-picker-popup assistant-banner-session-popup"
      popupLabel={selectorLabel}
      role="listbox"
      disabled={disabled}
      ownerKey={ownerKey}
      preferredPlacement="below"
      align="start"
      maxWidth={320}
      maxHeight={320}
      initialFocusSelector='button[data-option-selected="true"], button[data-option-value]'
    >
      {({ close, popupRef }) => (
        <div class="assistant-banner-picker-list">
          {entries.length === 0 ? (
            <div class="assistant-composer-picker-empty">{currentLabel}</div>
          ) : (
            entries.map((entry, index) => {
              const value = optionValue(entry);
              const label = optionLabel(entry) || "-";
              const selected = value === selectValue;
              const sentinel =
                entry &&
                typeof entry === "object" &&
                (entry as Record<string, unknown>).sentinel
                  ? safeText((entry as Record<string, unknown>).sentinel)
                  : null;
              return (
                <button
                  key={value || index}
                  type="button"
                  role="option"
                  class={
                    "assistant-banner-picker-option" +
                    (sentinel ? " is-sentinel" : "")
                  }
                  aria-selected={selected ? "true" : "false"}
                  data-option-value={value}
                  data-option-selected={selected ? "true" : null}
                  data-assistant-sentinel={sentinel}
                  onClick={() => {
                    emitSelectorChange(selector, entries, value, onAction);
                    close(true);
                  }}
                  onKeyDown={(event) => {
                    navigatePopoverItems(
                      popupRef.current,
                      "button[data-option-value]",
                      event as unknown as KeyboardEvent,
                    );
                  }}
                >
                  <span class="assistant-banner-picker-option-label">
                    {label}
                  </span>
                  {selected ? (
                    <span
                      class="zs-icon zs-icon-sm zs-icon-check assistant-banner-picker-check"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </PopoverMenu>
  );
}

function BannerAutoApproveSwitch(props: {
  action: PanelActionRecord;
  compact: boolean;
  onAction: PanelActionHandler;
}) {
  const { action, compact, onAction } = props;
  const checked = action.checked === true || action.value === true;
  const stateLabel =
    safeText(action.stateLabel) ||
    safeText(action.label) ||
    safeText(action.action) ||
    "Auto-approve";
  const baseLabel =
    safeText(action.baseLabel) || safeText(action.label) || stateLabel;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const actionSignature = stableRegionSignature(action);
  useLayoutEffect(() => {
    buttonRef.current?.removeAttribute("data-assistant-switch-pending");
    buttonRef.current?.removeAttribute("aria-busy");
  }, [actionSignature]);
  const actionName = safeText(action.action || "unknown");
  const disabled = action.enabled === false || action.disabled === true;

  const handleClick = (event: MouseEvent) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.setAttribute("data-assistant-switch-pending", "true");
    button.setAttribute("aria-busy", "true");
    onAction(action.action, action.payload || { enabled: !checked });
  };

  if (compact) {
    return (
      <button
        ref={buttonRef}
        type="button"
        class={
          "assistant-banner-compact-icon-btn assistant-panel-switch-action assistant-panel-action assistant-panel-action-" +
          actionName +
          (checked ? " is-auto-on" : " is-auto-off")
        }
        disabled={disabled}
        role="switch"
        aria-checked={checked ? "true" : "false"}
        aria-label={stateLabel}
        title={stateLabel}
        data-assistant-switch-state={checked ? "on" : "off"}
        data-assistant-switch-label={baseLabel}
        onClick={handleClick}
      >
        <span
          class={
            "zs-icon zs-icon-sm " +
            (checked ? "zs-icon-verified-user" : "zs-icon-shield")
          }
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      class={
        "assistant-panel-switch-action assistant-banner-switch-action assistant-panel-action assistant-panel-action-" +
        actionName
      }
      disabled={disabled}
      role="switch"
      aria-checked={checked ? "true" : "false"}
      aria-label={stateLabel}
      title={stateLabel}
      data-assistant-switch-state={checked ? "on" : "off"}
      data-assistant-switch-fallback="label"
      data-assistant-switch-label={baseLabel}
      onClick={handleClick}
    >
      <span class="assistant-panel-switch-label assistant-banner-switch-label">
        {baseLabel}
      </span>
      <span class="assistant-panel-switch-track" aria-hidden="true">
        <span class="assistant-panel-switch-thumb" />
      </span>
    </button>
  );
}

function BannerActionButton(props: {
  action: PanelActionRecord;
  iconClass: string;
  variantClass?: string;
  compact: boolean;
  busy?: boolean;
  onAction: PanelActionHandler;
}) {
  const { action, iconClass, variantClass = "", compact, onAction } = props;
  const actionName = safeText(action.action || "unknown");
  const label = safeText(action.label || action.action || "Action");
  const busy = props.busy === true || action.busy === true;
  const disabled = busy || isActionDisabled(action);
  const baseClass = compact
    ? "assistant-banner-compact-icon-btn"
    : "asst-button-compact assistant-banner-action-btn";

  return (
    <button
      type="button"
      class={
        `${baseClass} assistant-panel-action assistant-panel-action-${actionName}` +
        (variantClass ? ` ${variantClass}` : "")
      }
      disabled={disabled}
      aria-haspopup={action.opensMenu === true ? "menu" : undefined}
      aria-busy={busy ? "true" : undefined}
      aria-label={label}
      title={label}
      data-assistant-action-tone={action.tone ? safeText(action.tone) : null}
      onClick={() => onAction(action.action, action.payload || {})}
    >
      {busy ? (
        <span class="assistant-panel-action-spinner" aria-hidden="true" />
      ) : (
        <span class={"zs-icon zs-icon-sm " + iconClass} aria-hidden="true" />
      )}
      {compact ? null : (
        <span class="assistant-banner-action-label">{label}</span>
      )}
    </button>
  );
}

function summarizeStatusTooltip(
  statusLabelText: string,
  indicators: Array<Record<string, unknown>>,
): string {
  const parts: string[] = [];
  if (statusLabelText) parts.push(statusLabelText);
  for (const entry of indicators) {
    const label = safeText(entry.label || entry.id);
    const val = safeText(entry.value);
    const extra = safeText(entry.extraValue);
    if (label && val) {
      parts.push(extra ? `${label}: ${val} (${extra})` : `${label}: ${val}`);
    } else if (safeText(entry.title)) {
      parts.push(safeText(entry.title));
    }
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
    const statusLabelText =
      safeText(context.mainStatusLabel || context.statusLabel || status) ||
      status;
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
      ? (context.actions as PanelActionRecord[])
      : [];

    const newConversationAction =
      actions.find((a) => safeText(a.action) === "new-conversation") || null;
    const newConversationOpensMenu = newConversationAction?.opensMenu === true;

    // Actions that open the shell conversation menu must emit an unowned
    // open-conversation-menu control envelope; direct creation actions flow
    // straight through with their canonical payload.
    const onAction: PanelActionHandler = (name, payload) =>
      props.onAction(
        name === "new-conversation" && newConversationOpensMenu
          ? ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.OPEN_CONVERSATION_MENU
          : name,
        name === "new-conversation" && newConversationOpensMenu ? {} : payload,
      );

    const backendSelector =
      selectors.find((s) => safeText(s.id) === "backend") || null;
    const ownerSelector =
      selectors.find((s) => safeText(s.id) === "owner") || null;
    const hasSessionPicker = Boolean(ownerSelector);
    const hasBackendPicker = Boolean(backendSelector && ownerSelector);
    const otherSelectors = hasSessionPicker
      ? selectors.filter((s) => {
          const id = safeText(s.id);
          return id !== "backend" && id !== "owner";
        })
      : selectors;

    const connectAction =
      actions.find((a) => {
        const name = safeText(a.action);
        return name === "connect" || name === "connect-run";
      }) || null;
    const disconnectAction =
      actions.find((a) => {
        const name = safeText(a.action);
        return name === "disconnect" || name === "disconnect-run";
      }) || null;
    const rawAuthenticateAction =
      actions.find((a) => safeText(a.action) === "authenticate") || null;
    const authenticateAction =
      rawAuthenticateAction &&
      rawAuthenticateAction.enabled !== false &&
      rawAuthenticateAction.disabled !== true
        ? rawAuthenticateAction
        : null;
    const switchAction =
      actions.find((a) => safeText(a.kind) === "switch") || null;
    const cancelRunAction =
      actions.find((a) => safeText(a.action) === "cancel-run") || null;

    const handledActions = new Set<PanelActionRecord>(
      [
        newConversationAction,
        connectAction,
        disconnectAction,
        rawAuthenticateAction,
        switchAction,
        cancelRunAction,
      ].filter(Boolean) as PanelActionRecord[],
    );
    const otherActions = actions.filter((a) => !handledActions.has(a));

    const connectionState = safeText(lifecycle.connectionState);
    const disconnectEnabled = Boolean(
      disconnectAction &&
      disconnectAction.enabled !== false &&
      disconnectAction.disabled !== true,
    );
    const useDisconnect = Boolean(
      disconnectAction &&
      (disconnectEnabled ||
        connectionState === "connected" ||
        connectionState === "disconnecting"),
    );
    const connectionAction = useDisconnect
      ? disconnectAction
      : connectAction || disconnectAction || null;
    const connectionBusy = Boolean(
      connectionAction &&
      (connectionAction.busy === true ||
        connectionState === "connecting" ||
        connectionState === "disconnecting"),
    );

    const hasInlineActions = Boolean(
      newConversationAction ||
      connectionAction ||
      authenticateAction ||
      cancelRunAction ||
      switchAction ||
      otherActions.length > 0,
    );

    // In ACP Chat, the main status badge already represents connection state,
    // so omit the redundant acp-connection indicator from expanded Row 3.
    const expandedIndicators = hasBackendPicker
      ? indicators.filter((entry) => safeText(entry.id) !== "acp-connection")
      : indicators;
    const hasStatusRow = Boolean(status) || expandedIndicators.length > 0;
    const statusTooltip = summarizeStatusTooltip(statusLabelText, indicators);

    const triggerBannerExpand = (event: MouseEvent) => {
      const target = event.currentTarget as HTMLElement | null;
      const banner = target?.closest(".asst-banner");
      const toggle = banner?.querySelector<HTMLButtonElement>(
        ':scope > .assistant-region-collapse-toggle[data-collapse-region="banner"]',
      );
      if (toggle && !toggle.disabled) {
        toggle.click();
      }
    };

    const noticeText = notice ? safeText(notice.text) : "";

    return (
      <>
        {/* Collapsed View: Compact Single Row with Direct Icon Controls */}
        <div
          class="assistant-banner-collapsed-view"
          data-banner-view="collapsed"
        >
          {hasSessionPicker ? (
            <>
              {hasBackendPicker ? (
                <BannerBackendPicker
                  selector={backendSelector!}
                  compact={true}
                  ownerKey={ownerKey}
                  onAction={onAction}
                />
              ) : null}
              <BannerSessionPicker
                selector={ownerSelector!}
                compact={true}
                ownerKey={ownerKey}
                fallbackTitle={subtitle || title}
                onAction={onAction}
              />
            </>
          ) : (
            <div
              class="assistant-banner-task-compact"
              title={subtitle ? `${title} · ${subtitle}` : title}
            >
              <span class="assistant-panel-banner-title">{title}</span>
              {subtitle ? (
                <span class="assistant-panel-banner-subtitle">{subtitle}</span>
              ) : null}
            </div>
          )}

          <div class="assistant-banner-compact-controls">
            {status ? (
              <button
                type="button"
                class={
                  "assistant-banner-compact-status is-" +
                  (statusToneValue || "muted")
                }
                data-assistant-banner-status={status}
                title={statusTooltip || statusLabelText}
                aria-label={statusTooltip || statusLabelText}
                onClick={triggerBannerExpand}
              >
                <span
                  class={"asst-led " + indicatorLedClass(statusToneValue)}
                  aria-hidden="true"
                />
                <span class="assistant-banner-compact-status-text">
                  {statusLabelText}
                </span>
              </button>
            ) : null}
            {status && hasInlineActions ? (
              <span
                class="assistant-banner-compact-divider"
                aria-hidden="true"
              />
            ) : null}
            {newConversationAction ? (
              <BannerActionButton
                action={newConversationAction}
                iconClass="zs-icon-add"
                compact={true}
                onAction={onAction}
              />
            ) : null}
            {connectionAction ? (
              <BannerActionButton
                action={connectionAction}
                iconClass={useDisconnect ? "zs-icon-link-off" : "zs-icon-link"}
                variantClass={useDisconnect ? "is-disconnect" : "is-connect"}
                compact={true}
                busy={connectionBusy}
                onAction={onAction}
              />
            ) : null}
            {authenticateAction ? (
              <BannerActionButton
                action={authenticateAction}
                iconClass="zs-icon-key"
                variantClass="is-auth-needed"
                compact={true}
                onAction={onAction}
              />
            ) : null}
            {cancelRunAction ? (
              <BannerActionButton
                action={cancelRunAction}
                iconClass="zs-icon-cancel"
                variantClass="is-danger"
                compact={true}
                onAction={onAction}
              />
            ) : null}
            {otherActions.map((action, index) => (
              <PanelAction
                key={safeText(action.action) || index}
                action={action}
                onAction={onAction}
              />
            ))}
            {switchAction ? (
              <BannerAutoApproveSwitch
                action={switchAction}
                compact={true}
                onAction={onAction}
              />
            ) : null}
          </div>
        </div>

        {/* Expanded View: Structured 3-Line Layout with Labels (Zero Wrapping) */}
        <div class="assistant-banner-expanded-view" data-banner-view="expanded">
          {/* Row 1: Context Pickers or Task Header */}
          <div
            class={
              "assistant-banner-expanded-context" +
              (hasSessionPicker ? " is-chat" : "")
            }
          >
            {hasSessionPicker ? (
              <div
                class={
                  "assistant-banner-expanded-selectors" +
                  (hasBackendPicker ? "" : " is-single")
                }
              >
                {hasBackendPicker ? (
                  <BannerBackendPicker
                    selector={backendSelector!}
                    compact={false}
                    ownerKey={ownerKey}
                    onAction={onAction}
                  />
                ) : null}
                <BannerSessionPicker
                  selector={ownerSelector!}
                  compact={false}
                  ownerKey={ownerKey}
                  fallbackTitle={subtitle || title}
                  onAction={onAction}
                />
              </div>
            ) : (
              <div class="assistant-banner-expanded-task-header">
                <div class="assistant-banner-expanded-task-title-row">
                  <span class="assistant-panel-banner-title">{title}</span>
                  {subtitle ? (
                    <span class="assistant-panel-banner-subtitle">
                      {subtitle}
                    </span>
                  ) : null}
                </div>
                {metadata.length > 0 ? (
                  <div class="assistant-panel-banner-meta">
                    {metadata.map((item, index) => {
                      const record =
                        item && typeof item === "object"
                          ? (item as Record<string, unknown>)
                          : {};
                      const label =
                        safeText(record.label) || safeText(record.key);
                      const value = safeText(record.value) || "-";
                      return (
                        <span
                          class="asst-meta-pill assistant-panel-meta-pill"
                          key={safeText(record.key || record.label) || index}
                          title={label ? `${label}: ${value}` : value}
                        >
                          <strong>{label}</strong>
                          <span>{value}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : null}
                {otherSelectors.length > 0 ? (
                  <div class="assistant-panel-context-selectors">
                    {otherSelectors.map((selector, index) => (
                      <SelectControl
                        selector={selector}
                        onAction={onAction}
                        ownerKey={ownerKey}
                        key={safeText(selector.id) || index}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Row 2: Labeled Session/Task Controls (Strictly Single Row) */}
          {hasInlineActions ? (
            <div class="assistant-banner-expanded-actions">
              {newConversationAction ? (
                <BannerActionButton
                  action={newConversationAction}
                  iconClass="zs-icon-add"
                  variantClass="is-primary"
                  compact={false}
                  onAction={onAction}
                />
              ) : null}
              {connectionAction ? (
                <BannerActionButton
                  action={connectionAction}
                  iconClass={
                    useDisconnect ? "zs-icon-link-off" : "zs-icon-link"
                  }
                  variantClass={useDisconnect ? "is-disconnect" : "is-connect"}
                  compact={false}
                  busy={connectionBusy}
                  onAction={onAction}
                />
              ) : null}
              {authenticateAction ? (
                <BannerActionButton
                  action={authenticateAction}
                  iconClass="zs-icon-key"
                  variantClass="is-warning"
                  compact={false}
                  onAction={onAction}
                />
              ) : null}
              {cancelRunAction ? (
                <BannerActionButton
                  action={cancelRunAction}
                  iconClass="zs-icon-cancel"
                  variantClass="is-danger"
                  compact={false}
                  onAction={onAction}
                />
              ) : null}
              {otherActions.map((action, index) => (
                <PanelAction
                  key={safeText(action.action) || index}
                  action={action}
                  onAction={onAction}
                />
              ))}
              {switchAction ? (
                <BannerAutoApproveSwitch
                  action={switchAction}
                  compact={false}
                  onAction={onAction}
                />
              ) : null}
            </div>
          ) : null}

          {/* Row 3: Status Badge & Service Indicators (Strictly Single Row) */}
          {hasStatusRow ? (
            <div class="assistant-banner-expanded-status">
              <BannerStatusBadge
                status={status}
                label={statusLabelText}
                tone={statusToneValue}
                title={statusTooltip || statusLabelText}
              />
              {expandedIndicators.length > 0 ? (
                <div class="assistant-panel-indicators">
                  {expandedIndicators.map((entry, index) => (
                    <BannerIndicator
                      entry={entry}
                      key={safeText(entry.id) || index}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Conditional Notice Row */}
        {noticeText ? (
          <div
            class={
              "assistant-panel-banner-notice is-" +
              safeText(notice?.tone || "info")
            }
            title={noticeText}
          >
            {noticeText}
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
