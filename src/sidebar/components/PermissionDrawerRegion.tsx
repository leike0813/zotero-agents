/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { AssistantElicitationForm } from "../../shared/assistantInteractionContract";

import { equalBySignature, safeText } from "./regionEquality";
import { PanelAction, type PanelActionHandler } from "./ActionControls";
import { ElicitationForm, resolveElicitation } from "./ElicitationForm";
import type { LabelOfFn } from "./HintRegion";

// Preact port of the imperative renderPermissionRequestDrawer region
// (src/sidebar/assistantPanelRenderer.js). The overlay element itself is
// created by the seam as a direct child of the panel root (matching the old
// renderer); this component owns its visibility class and sheet content.

export type PermissionDrawerSelection = {
  open: boolean;
  request: Record<string, unknown> | null;
  elicitation?: {
    ownerKey: string;
    form: AssistantElicitationForm;
    pending: boolean;
    failed: boolean;
  } | null;
  permissionAvailable?: boolean;
  labels: { close: string; title: string };
};

export const PermissionDrawerRegion = memo(
  function PermissionDrawerRegion(props: {
    container: HTMLElement;
    selection: PermissionDrawerSelection;
    onAction: PanelActionHandler;
    labelOf: LabelOfFn;
  }) {
    const { container, selection, onAction, labelOf } = props;
    const permissionOpen = selection.open === true && !!selection.request;
    const elicitation = selection.elicitation;
    const formVisible = !!elicitation && !permissionOpen;
    const formSheet = useRef<HTMLElement>(null);
    const formId = elicitation?.form.id;
    useLayoutEffect(() => {
      const open = permissionOpen || formVisible;
      container.classList.toggle("hidden", !open);
      if (!open) return;
      container.onclick = (event) => {
        if (event.target !== container) {
          event.stopPropagation();
          return;
        }
        if (permissionOpen) onAction("close-permission-request", {});
        else if (formId) resolveElicitation(onAction, formId, "cancel");
      };
      return () => {
        container.onclick = null;
      };
    }, [container, permissionOpen, formVisible, formId, onAction]);
    useLayoutEffect(() => {
      if (formVisible) formSheet.current?.focus();
    }, [formVisible, formId, elicitation?.ownerKey]);
    return (
      <>
        {elicitation ? (
          <aside
            key={JSON.stringify([elicitation.ownerKey, formId])}
            ref={formSheet}
            class="assistant-panel-permission-drawer-panel"
            hidden={!formVisible}
            style={{
              display: formVisible ? undefined : "none",
              overflow: "auto",
              overflowWrap: "anywhere",
            }}
            role="dialog"
            aria-label={
              elicitation.form.title ||
              labelOf("elicitation.review", "Review form")
            }
            aria-busy={elicitation.pending || undefined}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              resolveElicitation(onAction, elicitation.form.id, "cancel");
            }}
          >
            <div class="assistant-panel-permission-drawer-header">
              <div>
                {elicitation.form.title ? (
                  <strong>{elicitation.form.title}</strong>
                ) : null}
                <div>{elicitation.form.agent}</div>
              </div>
              {selection.permissionAvailable ? (
                <button
                  type="button"
                  class="asst-button-compact"
                  onClick={() => onAction("open-permission-request", {})}
                >
                  {labelOf(
                    "elicitation.viewPermission",
                    "View permission request",
                  )}
                </button>
              ) : null}
            </div>
            <ElicitationForm
              form={elicitation.form}
              pending={elicitation.pending}
              failed={elicitation.failed}
              onAction={onAction}
              labelOf={labelOf}
            />
          </aside>
        ) : null}
        {permissionOpen && selection.request ? (
          <PermissionRequestSheet
            request={selection.request}
            onAction={onAction}
            labelOf={labelOf}
          />
        ) : null}
      </>
    );
  },
  (prev, next) =>
    prev.container === next.container &&
    equalBySignature(prev.selection, next.selection),
);

function PermissionRequestSheet({
  request,
  onAction,
  labelOf,
}: {
  request: Record<string, unknown>;
  onAction: PanelActionHandler;
  labelOf: LabelOfFn;
}) {
  const review =
    request.review && typeof request.review === "object"
      ? (request.review as Record<string, unknown>)
      : {};
  const meta = [
    safeText(request.approvalKind)
      ? labelOf("permission.source", "Source") +
        ": " +
        (safeText(request.approvalKind) === "zotero-write"
          ? labelOf("permission.sourceZotero", "Zotero")
          : labelOf("permission.sourceAcp", "ACP backend"))
      : "",
    safeText(review.requestedAt)
      ? labelOf("permission.requestedAt", "Requested") +
        ": " +
        safeText(review.requestedAt)
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const command =
    safeText(review.command) ||
    safeText(review.preview) ||
    safeText(request.summary) ||
    safeText(request.toolTitle) ||
    labelOf("permission.title", "Permission request");
  const actions = Array.isArray(request.actions)
    ? (request.actions as Array<Record<string, unknown>>)
    : [];
  return (
    <aside class="assistant-panel-permission-drawer-panel">
      <div class="assistant-panel-permission-drawer-header">
        <div class="assistant-panel-permission-drawer-title-stack">
          <strong>
            {safeText(request.toolTitle) ||
              labelOf("permission.title", "Permission request")}
          </strong>
          <div class="assistant-panel-permission-drawer-subtitle">
            {safeText(request.summary) ||
              labelOf(
                "permission.reviewHint",
                "Review this request before choosing.",
              )}
          </div>
        </div>
        <button
          type="button"
          class="asst-button-compact"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAction("close-permission-request", {});
          }}
        >
          {labelOf("actions.close", "Close")}
        </button>
      </div>
      {meta ? (
        <div class="assistant-panel-permission-drawer-meta">{meta}</div>
      ) : null}
      <pre class="assistant-panel-permission-drawer-command">{command}</pre>
      {actions.length > 0 ? (
        <div class="assistant-panel-permission-drawer-actions">
          {actions.map((action, index) => (
            <PanelAction
              action={action}
              onAction={onAction}
              key={safeText(action.action) || index}
            />
          ))}
        </div>
      ) : null}
    </aside>
  );
}
