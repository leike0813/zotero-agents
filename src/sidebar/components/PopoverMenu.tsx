/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useCallback, useLayoutEffect, useRef, useState } from "preact/hooks";

// Shared pure-DOM portal popover primitive for Assistant Workspace chrome.
//
// Design constraints:
// - Firefox / Gecko 115 ESR baseline (Zotero 7) & Gecko 140 (Zotero 9/10):
//   uses `createPortal(..., document.body)` + `position: fixed` viewport
//   clamping rather than HTML Popover API or CSS Anchor Positioning.
// - Zotero single-threaded host event loop: mounts zero portal DOM and binds
//   zero global listeners while closed; coalesces resize/scroll repositioning
//   into at most one RAF; detaches all listeners and releases active-popover
//   ownership immediately on close, disablement, owner change, or unmount.
// - Region isolation: open state stays strictly component-local and never
//   enters panel DTOs or sibling region signatures.

let activePopoverCloser: (() => void) | null = null;

export function claimActivePopover(closeFn: () => void): void {
  if (activePopoverCloser && activePopoverCloser !== closeFn) {
    const previous = activePopoverCloser;
    activePopoverCloser = null;
    previous();
  }
  activePopoverCloser = closeFn;
}

export function releaseActivePopover(closeFn: () => void): void {
  if (activePopoverCloser === closeFn) {
    activePopoverCloser = null;
  }
}

export type PopoverPreferredPlacement = "auto" | "above" | "below";
export type PopoverAlign = "start" | "end";

export type PopoverPlacement = {
  top?: number;
  bottom?: number;
  left: number;
  maxHeight: number;
  maxWidth: number;
  opensAbove: boolean;
};

export function computePopoverPlacement(input: {
  anchorRect: Pick<DOMRect, "top" | "bottom" | "left" | "right" | "width">;
  viewportWidth: number;
  viewportHeight: number;
  preferredPlacement?: PopoverPreferredPlacement;
  align?: PopoverAlign;
  maxWidth?: number;
  maxHeight?: number;
  popupWidthHint?: number;
}): PopoverPlacement {
  const margin = 8;
  const gap = 4;
  const viewportWidth = Math.max(0, Number(input.viewportWidth) || 0);
  const viewportHeight = Math.max(0, Number(input.viewportHeight) || 0);
  const maxWidth = Math.max(
    0,
    Math.min(
      Number(input.maxWidth) || 320,
      Math.max(0, viewportWidth - margin * 2),
    ),
  );
  const maxHeight = Math.max(
    0,
    Math.min(
      Number(input.maxHeight) || 360,
      Math.max(0, viewportHeight - margin * 2),
    ),
  );
  const spaceAbove = Math.max(0, input.anchorRect.top - margin - gap);
  const spaceBelow = Math.max(
    0,
    viewportHeight - input.anchorRect.bottom - margin - gap,
  );
  const preferred = input.preferredPlacement || "auto";
  let opensAbove = false;
  if (preferred === "above") {
    opensAbove =
      spaceAbove >= Math.min(120, maxHeight) || spaceAbove >= spaceBelow;
  } else if (preferred === "below") {
    opensAbove = !(
      spaceBelow >= Math.min(120, maxHeight) || spaceBelow >= spaceAbove
    );
  } else {
    opensAbove = spaceBelow < maxHeight && spaceAbove > spaceBelow;
  }
  const availableHeight = Math.max(
    0,
    Math.min(maxHeight, opensAbove ? spaceAbove : spaceBelow),
  );
  const widthHint =
    typeof input.popupWidthHint === "number" && input.popupWidthHint > 0
      ? input.popupWidthHint
      : Math.max(input.anchorRect.width || 0, 200);
  const effectiveWidth = Math.min(maxWidth, widthHint);
  const align = input.align || "start";
  const idealLeft =
    align === "end"
      ? input.anchorRect.right - effectiveWidth
      : input.anchorRect.left;
  const maxLeft = Math.max(margin, viewportWidth - effectiveWidth - margin);
  const left = Math.max(margin, Math.min(idealLeft, maxLeft));

  if (opensAbove) {
    return {
      bottom: Math.max(margin, viewportHeight - input.anchorRect.top + gap),
      left,
      maxHeight: availableHeight,
      maxWidth,
      opensAbove: true,
    };
  }
  return {
    top: Math.max(margin, input.anchorRect.bottom + gap),
    left,
    maxHeight: availableHeight,
    maxWidth,
    opensAbove: false,
  };
}

export function navigatePopoverItems(
  popup: HTMLElement | null,
  selector: string,
  event: KeyboardEvent,
): boolean {
  if (!popup) return false;
  const key = event.key;
  if (
    key !== "ArrowDown" &&
    key !== "ArrowUp" &&
    key !== "Home" &&
    key !== "End"
  ) {
    return false;
  }
  const items = (
    Array.from(popup.querySelectorAll(selector)) as HTMLElement[]
  ).filter((node) => !(node as HTMLButtonElement).disabled);
  if (items.length === 0) return false;
  event.preventDefault();
  const active = document.activeElement as HTMLElement | null;
  const currentIndex = active ? items.indexOf(active) : -1;
  let nextIndex = 0;
  if (key === "Home") {
    nextIndex = 0;
  } else if (key === "End") {
    nextIndex = items.length - 1;
  } else if (key === "ArrowDown") {
    nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
  } else {
    nextIndex =
      currentIndex <= 0 ? items.length - 1 : (currentIndex - 1) % items.length;
  }
  items[nextIndex]?.focus();
  return true;
}

export type PopoverRenderApi = {
  close: (restoreFocus?: boolean) => void;
  popupRef: { current: HTMLDivElement | null };
};

export function PopoverMenu(props: {
  triggerClass?: string;
  triggerLabel: string;
  triggerTitle?: string;
  triggerContent: ComponentChildren;
  triggerDataAttrs?: Record<string, string | null | undefined>;
  popupClass?: string;
  popupLabel?: string;
  role?: "dialog" | "menu" | "listbox";
  disabled?: boolean;
  ownerKey?: string;
  preferredPlacement?: PopoverPreferredPlacement;
  align?: PopoverAlign;
  maxWidth?: number;
  maxHeight?: number;
  initialFocusSelector?: string;
  onOpenChange?: (open: boolean) => void;
  children: ComponentChildren | ((api: PopoverRenderApi) => ComponentChildren);
}) {
  const {
    triggerClass,
    triggerLabel,
    triggerTitle,
    triggerContent,
    triggerDataAttrs,
    popupClass,
    popupLabel,
    role = "dialog",
    disabled = false,
    ownerKey,
    preferredPlacement = "auto",
    align = "start",
    maxWidth = 320,
    maxHeight = 360,
    initialFocusSelector,
    onOpenChange,
    children,
  } = props;

  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<PopoverPlacement>({
    top: 8,
    left: 8,
    maxHeight: 320,
    maxWidth: 320,
    opensAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const previousOwnerKeyRef = useRef(ownerKey);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const close = useCallback((restoreFocus = false) => {
    setOpen((current) => {
      if (current) onOpenChangeRef.current?.(false);
      return false;
    });
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const closeWithoutFocusRef = useRef<() => void>(() => {});
  closeWithoutFocusRef.current = () => close(false);
  const stableCloseWithoutFocus = useCallback(() => {
    closeWithoutFocusRef.current();
  }, []);

  const updatePlacement = useCallback(() => {
    const anchor = triggerRef.current;
    if (!anchor || typeof window === "undefined") return;
    const measuredWidth = popupRef.current?.offsetWidth || 0;
    setPlacement(
      computePopoverPlacement({
        anchorRect: anchor.getBoundingClientRect(),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredPlacement,
        align,
        maxWidth,
        maxHeight,
        popupWidthHint: measuredWidth > 0 ? measuredWidth : undefined,
      }),
    );
  }, [preferredPlacement, align, maxWidth, maxHeight]);

  useLayoutEffect(() => {
    if (!open) {
      releaseActivePopover(stableCloseWithoutFocus);
      return;
    }
    claimActivePopover(stableCloseWithoutFocus);
    updatePlacement();

    if (initialFocusSelector) {
      const target =
        popupRef.current?.querySelector<HTMLElement>(initialFocusSelector);
      target?.focus();
    }

    let rafHandle: number | null = null;
    let rafUsesTimeout = false;

    const cancelScheduledPlacement = () => {
      if (rafHandle === null) return;
      if (rafUsesTimeout) {
        clearTimeout(rafHandle);
      } else if (typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafHandle);
      }
      rafHandle = null;
    };

    const schedulePlacement = () => {
      if (rafHandle !== null) return;
      if (typeof window.requestAnimationFrame === "function") {
        rafUsesTimeout = false;
        rafHandle = window.requestAnimationFrame(() => {
          rafHandle = null;
          updatePlacement();
        });
      } else {
        rafUsesTimeout = true;
        rafHandle = setTimeout(() => {
          rafHandle = null;
          updatePlacement();
        }, 0) as unknown as number;
      }
    };

    const isNestedPortalTarget = (target: Node | null): boolean => {
      if (!target || typeof (target as Element).closest !== "function") {
        return false;
      }
      return Boolean(
        (target as Element).closest(".assistant-model-picker-popup"),
      );
    };

    const onPointerDown = (event: Event) => {
      const target = event.target as Node | null;
      if (
        target &&
        !popupRef.current?.contains(target) &&
        !triggerRef.current?.contains(target) &&
        !isNestedPortalTarget(target)
      ) {
        close(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };

    const onFocusIn = (event: Event) => {
      const target = event.target as Node | null;
      if (
        target &&
        !popupRef.current?.contains(target) &&
        !triggerRef.current?.contains(target) &&
        !isNestedPortalTarget(target)
      ) {
        close(false);
      }
    };

    const onScroll = (event: Event) => {
      if (popupRef.current?.contains(event.target as Node)) return;
      schedulePlacement();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("resize", schedulePlacement);
    window.addEventListener("scroll", onScroll, true);

    return () => {
      cancelScheduledPlacement();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("resize", schedulePlacement);
      window.removeEventListener("scroll", onScroll, true);
      releaseActivePopover(stableCloseWithoutFocus);
    };
  }, [
    open,
    close,
    stableCloseWithoutFocus,
    updatePlacement,
    initialFocusSelector,
  ]);

  useLayoutEffect(() => {
    if (previousOwnerKeyRef.current !== ownerKey) {
      previousOwnerKeyRef.current = ownerKey;
      close(false);
    }
  }, [ownerKey, close]);

  useLayoutEffect(() => {
    if (disabled && open) {
      close(false);
    }
  }, [disabled, open, close]);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((current) => {
      const next = !current;
      onOpenChangeRef.current?.(next);
      return next;
    });
  };

  const popupStyle: Record<string, string> = {
    left: `${placement.left}px`,
    maxHeight: `${placement.maxHeight}px`,
    maxWidth: `${placement.maxWidth}px`,
  };
  if (placement.opensAbove && typeof placement.bottom === "number") {
    popupStyle.bottom = `${placement.bottom}px`;
  } else if (typeof placement.top === "number") {
    popupStyle.top = `${placement.top}px`;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        class={
          "assistant-popover-trigger" + (triggerClass ? " " + triggerClass : "")
        }
        aria-label={triggerLabel}
        title={triggerTitle !== undefined ? triggerTitle : triggerLabel}
        disabled={disabled}
        aria-haspopup={role}
        aria-expanded={open ? "true" : "false"}
        onClick={toggleOpen}
        {...(triggerDataAttrs || {})}
      >
        {triggerContent}
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popupRef}
              class={
                "assistant-popover-popup" + (popupClass ? " " + popupClass : "")
              }
              role={role}
              aria-label={popupLabel || triggerLabel}
              data-popover-placement={placement.opensAbove ? "above" : "below"}
              style={popupStyle}
            >
              {typeof children === "function"
                ? children({ close, popupRef })
                : children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
