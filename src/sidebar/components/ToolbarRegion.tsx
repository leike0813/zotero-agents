/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";

import { equalBySignature, safeText } from "./regionEquality";
import {
  PanelAction,
  type PanelActionHandler,
  type PanelActionRecord,
} from "./ActionControls";
import { PopoverMenu } from "./PopoverMenu";

// Compact Preact toolbar region.
//
// Keeps primary navigation/inspection buttons (`Sessions`/`Runs` at the far
// left, followed by `Details` and any generic start/end actions) inline in a
// single slim strip while grouping secondary display preferences (conversation
// view `Plain`/`Bubble` and execution display `Live`/`By message`/`Silent`)
// inside an on-demand pure-DOM portal popover on the right.
//
// The equality boundary stays strictly the toolbar action list only.

const TOOLBAR_ACTION_ICONS: Record<string, string> = {
  "open-context-drawer": "zs-icon-format-list-bulleted",
  "open-details-drawer": "zs-icon-description",
  "open-backend-manager": "zs-icon-settings",
};

function isDisplayMenuAction(action: PanelActionRecord): boolean {
  const kind = safeText(action && action.kind);
  return kind === "display-mode" || kind === "view-mode";
}

function activeOptionLabel(
  action: PanelActionRecord | null,
  fallbackValue: string,
): string {
  if (!action) return "";
  const selected = safeText(action.value) || fallbackValue;
  const options = Array.isArray(action.options)
    ? (action.options as Array<Record<string, unknown>>)
    : [];
  const matched = options.find((entry) => safeText(entry?.value) === selected);
  return safeText(matched?.label) || selected;
}

function ToolbarPrimaryButton(props: {
  action: PanelActionRecord;
  onAction: PanelActionHandler;
}) {
  const { action, onAction } = props;
  const name = safeText(action.action || "unknown");
  const iconClass = TOOLBAR_ACTION_ICONS[name];
  if (!iconClass || safeText(action.kind)) {
    return <PanelAction action={action} onAction={onAction} />;
  }
  const busy = action.busy === true;
  const label = safeText(action.label || action.action || "Action");
  return (
    <button
      type="button"
      class={
        "asst-button-compact assistant-panel-action assistant-toolbar-icon-action assistant-panel-action-" +
        name
      }
      disabled={busy || action.enabled === false || action.disabled === true}
      aria-busy={busy ? "true" : undefined}
      aria-label={label}
      title={label}
      data-assistant-action-align={
        safeText(action.align) === "end" ? "end" : null
      }
      data-assistant-action-tone={action.tone ? safeText(action.tone) : null}
      onClick={() => onAction(action.action, action.payload || {})}
    >
      {busy ? (
        <span class="assistant-panel-action-spinner" aria-hidden="true" />
      ) : (
        <span class={"zs-icon zs-icon-sm " + iconClass} aria-hidden="true" />
      )}
      <span class="assistant-toolbar-action-label">{label}</span>
    </button>
  );
}

export const ToolbarRegion = memo(
  function ToolbarRegion(props: {
    actions: unknown;
    onAction: PanelActionHandler;
  }) {
    const actions = (
      Array.isArray(props.actions) ? props.actions : []
    ) as PanelActionRecord[];

    const viewModeAction =
      actions.find(
        (action) => safeText(action && action.kind) === "view-mode",
      ) || null;
    const displayModeAction =
      actions.find(
        (action) => safeText(action && action.kind) === "display-mode",
      ) || null;
    const hasDisplayPopover = Boolean(viewModeAction || displayModeAction);

    const inlineActions = actions.filter(
      (action) => !isDisplayMenuAction(action),
    );
    const startActions = inlineActions.filter(
      (action) => safeText(action && action.align) !== "end",
    );
    const endActions = inlineActions.filter(
      (action) => safeText(action && action.align) === "end",
    );

    const displayTriggerLabel =
      safeText(displayModeAction?.label) ||
      safeText(viewModeAction?.label) ||
      "Display mode";
    const viewCurrentValue = activeOptionLabel(viewModeAction, "plain");
    const executionCurrentValue = activeOptionLabel(displayModeAction, "live");
    const displayCurrentValue = [viewCurrentValue, executionCurrentValue]
      .filter(Boolean)
      .join(" · ");

    return (
      <>
        {startActions.length > 0 && (
          <div class="assistant-panel-toolbar-group assistant-panel-toolbar-group-start">
            {startActions.map((action, index) => (
              <ToolbarPrimaryButton
                key={safeText(action && action.action) || index}
                action={action}
                onAction={props.onAction}
              />
            ))}
          </div>
        )}
        {(endActions.length > 0 || hasDisplayPopover) && (
          <div class="assistant-panel-toolbar-group assistant-panel-toolbar-group-end">
            {endActions.map((action, index) => (
              <ToolbarPrimaryButton
                key={safeText(action && action.action) || index}
                action={action}
                onAction={props.onAction}
              />
            ))}
            {hasDisplayPopover ? (
              <PopoverMenu
                triggerClass="asst-button-compact assistant-toolbar-icon-action assistant-toolbar-display-trigger"
                triggerLabel={
                  displayCurrentValue
                    ? `${displayTriggerLabel}: ${displayCurrentValue}`
                    : displayTriggerLabel
                }
                triggerTitle={
                  displayCurrentValue
                    ? `${displayTriggerLabel}: ${displayCurrentValue}`
                    : displayTriggerLabel
                }
                triggerDataAttrs={{
                  "data-assistant-toolbar-popover": "display",
                }}
                triggerContent={
                  <>
                    <span
                      class="zs-icon zs-icon-sm zs-icon-tune"
                      aria-hidden="true"
                    />
                    {displayCurrentValue ? (
                      <span class="assistant-toolbar-action-label">
                        {displayCurrentValue}
                      </span>
                    ) : null}
                  </>
                }
                popupClass="assistant-toolbar-popover-menu"
                popupLabel={displayTriggerLabel}
                role="dialog"
                preferredPlacement="below"
                align="end"
                maxWidth={296}
              >
                {() => (
                  <div class="assistant-popover-section-stack">
                    {viewModeAction ? (
                      <div class="assistant-popover-section">
                        <div class="assistant-popover-section-title">
                          {safeText(viewModeAction.label) ||
                            "Conversation view"}
                        </div>
                        <PanelAction
                          action={viewModeAction}
                          onAction={props.onAction}
                        />
                      </div>
                    ) : null}
                    {displayModeAction ? (
                      <div class="assistant-popover-section">
                        <div class="assistant-popover-section-title">
                          {safeText(displayModeAction.label) || "Display mode"}
                        </div>
                        <PanelAction
                          action={displayModeAction}
                          onAction={props.onAction}
                        />
                      </div>
                    ) : null}
                  </div>
                )}
              </PopoverMenu>
            ) : null}
          </div>
        )}
      </>
    );
  },
  (prev, next) => equalBySignature(prev.actions, next.actions),
);
