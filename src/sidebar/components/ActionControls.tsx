/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { useLayoutEffect, useRef } from "preact/hooks";

import { safeText, stableRegionSignature } from "./regionEquality";
import { AcpModelPicker, type AcpModelPickerOption } from "./AcpModelPicker";
import { PopoverMenu, navigatePopoverItems } from "./PopoverMenu";

// Preact ports of the imperative action controls in
// src/sidebar/assistantPanelRenderer.js (renderActionButton,
// renderActionSwitch, renderExecutionDisplayMode). Classes, attributes, and
// emitted payloads are part of the CSS/wire contract and are preserved.

export type PanelActionRecord = Record<string, unknown> & {
  kind?: unknown;
  action?: unknown;
  label?: unknown;
  payload?: unknown;
};

export type PanelActionHandler = (action: unknown, payload: unknown) => void;

function PanelActionButton(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const { action, onAction } = props;
  const busy = action.busy === true;
  return (
    <button
      type="button"
      class={
        "asst-button-compact assistant-panel-action assistant-panel-action-" +
        safeText(action.action || "unknown")
      }
      disabled={busy || action.enabled === false || action.disabled === true}
      aria-haspopup={action.action === "new-conversation" ? "menu" : undefined}
      aria-label={safeText(action.label || action.action || "Action")}
      aria-busy={busy ? "true" : undefined}
      data-assistant-action-align={
        safeText(action.align) === "end" ? "end" : null
      }
      data-assistant-action-tone={action.tone ? safeText(action.tone) : null}
      onClick={() => onAction(action.action, action.payload || {})}
    >
      {busy ? (
        <span class="assistant-panel-action-spinner" aria-hidden="true" />
      ) : null}
      {safeText(action.label || action.action || "Action")}
    </button>
  );
}

function PanelActionSwitch(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const { action, onAction } = props;
  const checked = action.checked === true || action.value === true;
  const labelText =
    safeText(action.stateLabel) ||
    safeText(action.label) ||
    safeText(action.action) ||
    "Switch";
  const baseLabel =
    safeText(action.baseLabel) || safeText(action.label) || labelText;
  // The pending/busy markers mirror the imperative original exactly: set
  // synchronously on the clicked button, dropped on the next action change.
  // They are intentionally not part of the vnode, so Preact never diffs them.
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const actionSignature = stableRegionSignature(action);
  useLayoutEffect(() => {
    buttonRef.current?.removeAttribute("data-assistant-switch-pending");
    buttonRef.current?.removeAttribute("aria-busy");
  }, [actionSignature]);
  return (
    <button
      ref={buttonRef}
      type="button"
      class={
        "assistant-panel-switch-action assistant-panel-action assistant-panel-action-" +
        safeText(action.action || "unknown")
      }
      disabled={action.enabled === false || action.disabled === true}
      role="switch"
      aria-checked={checked ? "true" : "false"}
      aria-label={labelText}
      title={labelText}
      data-assistant-switch-state={checked ? "on" : "off"}
      data-assistant-switch-fallback="label"
      data-assistant-switch-label={baseLabel}
      data-assistant-action-align={
        safeText(action.align) === "end" ? "end" : null
      }
      onClick={(event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.setAttribute("data-assistant-switch-pending", "true");
        button.setAttribute("aria-busy", "true");
        onAction(action.action, action.payload || { enabled: !checked });
      }}
    >
      <span class="assistant-panel-switch-label">{labelText}</span>
      <span class="assistant-panel-switch-track" aria-hidden="true">
        <span class="assistant-panel-switch-thumb" />
      </span>
    </button>
  );
}

const DISPLAY_MODE_VALUES = ["live", "boundary", "silent"];

function ExecutionDisplayModeAction(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const { action, onAction } = props;
  const values = (Array.isArray(action.options) ? action.options : []).filter(
    (entry) =>
      entry &&
      DISPLAY_MODE_VALUES.includes(
        safeText((entry as Record<string, unknown>).value),
      ),
  ) as Array<Record<string, unknown>>;
  const selected = safeText(action.value) || "live";
  const select = (value: unknown) => {
    if (value && value !== selected) {
      onAction(action.action, { mode: value });
    }
  };
  return (
    <div
      class="assistant-panel-display-mode assistant-panel-action"
      role="radiogroup"
      aria-label={safeText(action.label) || "Display mode"}
      data-assistant-action-align={
        safeText(action.align) === "end" ? "end" : null
      }
    >
      {values.map((entry, index) => {
        const value = safeText(entry.value);
        const label = safeText(entry.label) || value;
        return (
          <button
            key={value || index}
            type="button"
            class="assistant-panel-display-mode-option"
            role="radio"
            data-execution-display-mode={value}
            aria-checked={value === selected ? "true" : "false"}
            aria-label={label}
            title={label}
            tabIndex={value === selected ? 0 : -1}
            onClick={() => select(value)}
            onKeyDown={(event) => {
              const key = safeText(event.key);
              let nextIndex = index;
              if (["ArrowRight", "ArrowDown"].includes(key)) {
                nextIndex = (index + 1) % values.length;
              } else if (["ArrowLeft", "ArrowUp"].includes(key)) {
                nextIndex = (index + values.length - 1) % values.length;
              } else if (key === "Home") {
                nextIndex = 0;
              } else if (key === "End") {
                nextIndex = values.length - 1;
              } else {
                return;
              }
              event.preventDefault();
              select(safeText(values[nextIndex] && values[nextIndex].value));
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

const VIEW_MODE_VALUES = ["plain", "bubble"];
const VIEW_MODE_ICONS: Record<string, string> = {
  plain: "zs-icon-subject",
  bubble: "zs-icon-forum",
};

function ChatViewModeAction(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const { action, onAction } = props;
  const values = (Array.isArray(action.options) ? action.options : []).filter(
    (entry) =>
      entry &&
      VIEW_MODE_VALUES.includes(
        safeText((entry as Record<string, unknown>).value),
      ),
  ) as Array<Record<string, unknown>>;
  const selected = safeText(action.value) === "bubble" ? "bubble" : "plain";
  const select = (value: unknown) => {
    if (value && value !== selected) {
      onAction(action.action || "set-chat-display-mode", { mode: value });
    }
  };
  return (
    <div
      class="assistant-panel-display-mode assistant-panel-view-mode assistant-panel-action"
      role="radiogroup"
      aria-label={safeText(action.label) || "Conversation view"}
      data-assistant-action-align={
        safeText(action.align) === "end" ? "end" : null
      }
    >
      {values.map((entry, index) => {
        const value = safeText(entry.value);
        const label = safeText(entry.label) || value;
        const iconClass = VIEW_MODE_ICONS[value] || "zs-icon-subject";
        return (
          <button
            key={value || index}
            type="button"
            class="assistant-panel-display-mode-option assistant-panel-view-mode-option"
            role="radio"
            data-assistant-view-mode={value}
            aria-checked={value === selected ? "true" : "false"}
            aria-label={label}
            title={label}
            tabIndex={value === selected ? 0 : -1}
            onClick={() => select(value)}
            onKeyDown={(event) => {
              const key = safeText(event.key);
              let nextIndex = index;
              if (["ArrowRight", "ArrowDown"].includes(key)) {
                nextIndex = (index + 1) % values.length;
              } else if (["ArrowLeft", "ArrowUp"].includes(key)) {
                nextIndex = (index + values.length - 1) % values.length;
              } else if (key === "Home") {
                nextIndex = 0;
              } else if (key === "End") {
                nextIndex = values.length - 1;
              } else {
                return;
              }
              event.preventDefault();
              select(safeText(values[nextIndex] && values[nextIndex].value));
            }}
          >
            <span
              class={"zs-icon zs-icon-sm " + iconClass}
              aria-hidden="true"
            />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PanelAction(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const kind = safeText(props.action && props.action.kind);
  if (kind === "view-mode") {
    return (
      <ChatViewModeAction action={props.action} onAction={props.onAction} />
    );
  }
  if (kind === "display-mode") {
    return (
      <ExecutionDisplayModeAction
        action={props.action}
        onAction={props.onAction}
      />
    );
  }
  if (kind === "switch") {
    return (
      <PanelActionSwitch action={props.action} onAction={props.onAction} />
    );
  }
  return <PanelActionButton action={props.action} onAction={props.onAction} />;
}

// renderSelectControl port: label+select pair whose change emits the
// selector payload (selectorId/value/option plus the optional payloadKey).
export function optionValue(option: unknown): string {
  if (option === null || option === undefined) return "";
  if (typeof option !== "object") return safeText(option);
  const record = option as Record<string, unknown>;
  return safeText(record.value || record.id || record.key);
}

export function optionLabel(option: unknown): string {
  if (option === null || option === undefined) return "";
  if (typeof option !== "object") return safeText(option);
  const record = option as Record<string, unknown>;
  return safeText(
    record.label || record.name || record.title || record.value || record.id,
  );
}

export function emitSelectorChange(
  selector: Record<string, unknown>,
  entries: unknown[],
  value: string,
  onAction: PanelActionHandler,
) {
  const selected = entries.find((entry) => optionValue(entry) === value);
  const payload: Record<string, unknown> = {
    ...(selector.payload && typeof selector.payload === "object"
      ? (selector.payload as Record<string, unknown>)
      : {}),
    selectorId: selector.id,
    value,
    option: selected || null,
  };
  const payloadKey = safeText(selector.payloadKey);
  if (payloadKey) payload[payloadKey] = value;
  onAction(selector.action || "select-context", payload);
}

const COMPOSER_SELECTOR_ICONS: Record<string, string> = {
  mode: "zs-icon-tune",
  reasoning: "zs-icon-lightbulb",
};

export function SelectControl(props: {
  selector: Record<string, unknown>;
  onAction: PanelActionHandler;
  variant?: "default" | "composer";
  ownerKey?: string;
}) {
  const { selector, onAction, variant = "default" } = props;
  const entries = Array.isArray(selector.options) ? selector.options : [];
  const selectValue = safeText(selector.value);
  const selectorId = safeText(selector.id);
  const selectorLabel = safeText(selector.label || selector.id);
  const ownerKey = safeText(selector.ownerKey || props.ownerKey);
  if (selectorId === "model") {
    return (
      <AcpModelPicker
        options={entries as AcpModelPickerOption[]}
        value={selectValue}
        label={selectorLabel}
        ownerKey={ownerKey}
        disabled={selector.disabled === true}
        labels={(selector.labels || {}) as Record<string, string>}
        onSelect={(value) =>
          emitSelectorChange(selector, entries, value, onAction)
        }
        onAction={onAction as (action: string, payload: unknown) => void}
      />
    );
  }
  if (variant === "composer") {
    const matched = entries.find((entry) => optionValue(entry) === selectValue);
    const currentLabel = matched
      ? optionLabel(matched) || selectValue || "-"
      : selectValue || "-";
    const iconClass = COMPOSER_SELECTOR_ICONS[selectorId] || "zs-icon-tune";
    const isDisabled = selector.disabled === true;
    const triggerTitle =
      currentLabel && currentLabel !== "-"
        ? `${selectorLabel}: ${currentLabel}`
        : selectorLabel;
    return (
      <div
        class="assistant-panel-selector assistant-composer-picker"
        data-assistant-selector-id={selectorId}
        data-assistant-disabled={isDisabled ? "true" : null}
      >
        <span class="assistant-panel-selector-label">{selectorLabel}</span>
        <PopoverMenu
          triggerClass="assistant-panel-select assistant-composer-picker-trigger"
          triggerLabel={selectorLabel}
          triggerTitle={triggerTitle}
          triggerDataAttrs={{
            "data-assistant-composer-selector": selectorId,
            "data-assistant-selected-value": selectValue || "",
          }}
          triggerContent={
            <>
              <span
                class={
                  "zs-icon zs-icon-sm assistant-composer-control-icon " +
                  iconClass
                }
                aria-hidden="true"
              />
              <span class="assistant-composer-control-value">
                {currentLabel}
              </span>
              <span class="assistant-model-picker-chevron" aria-hidden="true">
                ▾
              </span>
            </>
          }
          popupClass="assistant-composer-picker-popup"
          popupLabel={selectorLabel}
          role="listbox"
          disabled={isDisabled}
          ownerKey={ownerKey}
          preferredPlacement="above"
          align="start"
          maxWidth={260}
          maxHeight={260}
          initialFocusSelector='button[data-option-selected="true"], button[data-option-value]'
        >
          {({ close, popupRef }) => (
            <div class="assistant-composer-picker-list">
              {!matched && selectValue ? (
                <div
                  class="assistant-composer-picker-unmatched"
                  aria-disabled="true"
                >
                  {selectValue}
                </div>
              ) : null}
              {entries.length === 0 ? (
                <div class="assistant-composer-picker-empty">
                  {currentLabel}
                </div>
              ) : (
                entries.map((entry, index) => {
                  const value = optionValue(entry);
                  const label = optionLabel(entry) || "-";
                  const description =
                    entry && typeof entry === "object"
                      ? safeText((entry as Record<string, unknown>).description)
                      : "";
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
                      class="assistant-composer-picker-option"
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
                      <span class="assistant-composer-picker-option-label">
                        {label}
                      </span>
                      {description ? (
                        <span class="assistant-composer-picker-option-description">
                          {description}
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </PopoverMenu>
      </div>
    );
  }
  return (
    <label
      class="assistant-panel-selector"
      data-assistant-selector-id={selectorId}
      data-assistant-disabled={selector.disabled === true ? "true" : null}
    >
      <span class="assistant-panel-selector-label">{selectorLabel}</span>
      <select
        class="assistant-panel-select"
        disabled={selector.disabled === true}
        value={selectValue}
        onChange={(event) => {
          const select = event.currentTarget;
          emitSelectorChange(selector, entries, select.value, onAction);
        }}
      >
        {entries.some((entry) => optionValue(entry) === selectValue) ? null : (
          // Without this placeholder the browser auto-selects the first
          // entry and the panel would imply an unadvertised selection.
          <option value="" disabled>
            {selectValue || "-"}
          </option>
        )}
        {entries.map((entry, index) => (
          <option
            key={optionValue(entry) || index}
            value={optionValue(entry)}
            data-assistant-sentinel={
              entry &&
              typeof entry === "object" &&
              (entry as Record<string, unknown>).sentinel
                ? safeText((entry as Record<string, unknown>).sentinel)
                : null
            }
          >
            {optionLabel(entry) || "-"}
          </option>
        ))}
      </select>
    </label>
  );
}
