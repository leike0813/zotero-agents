/** @jsxRuntime automatic */
/** @jsxImportSource preact */
// Shared presentation primitives for the Zotero Agent settings window.
//
// Every visible string resolves through a host label key with an explicit
// English fallback, so a missing translation degrades to readable text instead
// of leaking a key. Nothing here owns domain state: Choice is a controlled
// menu, Field is a controlled input, Modal owns only its focus trap.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ZoteroAgentSettingsLabels } from "../../shared/zoteroAgentSettingsWireContract";
import { resolvePiProviderIcon } from "../../shared/piProviderIcons";
import type { ComponentChildren } from "preact";

export type SettingsLabels = ZoteroAgentSettingsLabels;

// A page bundle may only import same-directory paths and src/shared, so the
// label resolution a page needs lives here rather than in another directory. A
// host label wins; an unresolved key or an empty value falls back to readable
// text instead of leaking the key into the interface.
const UNRESOLVED_LABEL_KEY = /^task-dashboard-[a-z0-9-]+$/i;

export function text(
  labels: SettingsLabels | null | undefined,
  key: string,
  fallback: string,
): string {
  const resolved = String((labels && labels[key]) || "").trim();
  if (resolved && !UNRESOLVED_LABEL_KEY.test(resolved)) return resolved;
  return fallback;
}

export function formatText(
  labels: SettingsLabels | null | undefined,
  key: string,
  fallback: string,
  vars: Record<string, string | number | undefined>,
): string {
  const template = text(labels, key, fallback);
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export function ProviderIcon(props: {
  kind: string;
  provider?: string;
  label?: string;
  size?: number;
}) {
  const descriptor = resolvePiProviderIcon({
    kind: props.kind,
    provider: props.provider,
    label: props.label,
  });
  const boxSize = props.size ?? 26;
  const imgSize = Math.round(boxSize * 0.62);
  const style = {
    "--zs-provider-icon-box": `${boxSize}px`,
    "--zs-provider-icon-img-size": `${imgSize}px`,
  } as Record<string, string>;
  if (descriptor.kind === "asset") {
    return (
      <span
        class="zs-provider-icon-wrap"
        data-provider-icon-kind="asset"
        data-provider-brand={descriptor.brandId}
        style={style}
        aria-hidden="true"
      >
        <img
          class={
            "zs-provider-icon-img" +
            (descriptor.monoDark ? " is-mono-dark" : "")
          }
          src={descriptor.src}
          alt=""
          width={imgSize}
          height={imgSize}
        />
      </span>
    );
  }
  return (
    <span
      class="zs-provider-icon-letter"
      data-provider-icon-kind="letter"
      data-provider-palette={String(descriptor.paletteIndex)}
      style={style}
      aria-hidden="true"
    >
      {descriptor.letter}
    </span>
  );
}

export type Tone = "muted" | "info" | "success" | "warning" | "danger";

export function Button(props: {
  labels: SettingsLabels | null | undefined;
  children: ComponentChildren;
  onClick?: () => void;
  primary?: boolean;
  danger?: boolean;
  small?: boolean;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      class={[
        "zs-button",
        props.primary ? "is-primary" : "",
        props.danger ? "is-danger" : "",
        props.small ? "is-small" : "",
        props.className || "",
      ]
        .filter(Boolean)
        .join(" ")}
      disabled={props.disabled}
      title={props.title}
      aria-label={props.ariaLabel}
      data-testid={props.testId}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

export function Badge(props: { tone?: Tone; children: ComponentChildren }) {
  return (
    <span class={"zs-badge zs-badge--" + (props.tone || "muted")}>
      {props.children}
    </span>
  );
}

export function Banner(props: {
  tone?: Tone;
  children: ComponentChildren;
  testId?: string;
}) {
  const role =
    props.tone === "warning" || props.tone === "danger" ? "alert" : "status";
  return (
    <div
      class={"zs-banner zs-banner--" + (props.tone || "info")}
      role={role}
      data-testid={props.testId}
    >
      {props.children}
    </div>
  );
}

export function Switch(props: {
  checked: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (checked: boolean) => void;
  children?: ComponentChildren;
  testId?: string;
}) {
  return (
    <label class="zs-switch">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        aria-label={props.ariaLabel}
        data-testid={props.testId}
        onChange={(event) =>
          props.onChange((event.currentTarget as HTMLInputElement).checked)
        }
      />
      {props.children}
    </label>
  );
}

export type ChoiceOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

// A controlled menu with mouse and keyboard parity. A Zotero dialog cannot
// raise a native select popup, and a provider or model choice has to show one
// unavailable entry together with its reason, so this is a listbox rather than
// a native control. The menu stays inside the .zs-choice subtree (preserving
// DOM queries) while positioning via fixed viewport coordinates so it escapes
// overflow containers and flips/clamps within the window bounds.
export function Choice(props: {
  label: string;
  value: string;
  options: readonly ChoiceOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  labels?: SettingsLabels | null;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [filter, setFilter] = useState("");
  const [placement, setPlacement] = useState<"bottom" | "top">("bottom");
  const [menuStyle, setMenuStyle] = useState<Record<string, string>>({});
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected =
    props.options.find((option) => option.value === props.value) ??
    props.options[0];
  const showSearch = props.searchable ?? props.options.length > 12;
  const query = showSearch ? filter.trim().toLowerCase() : "";
  const visibleOptions = query
    ? props.options.filter(
        (option) =>
          option.label.toLowerCase().includes(query) ||
          option.value.toLowerCase().includes(query) ||
          (option.description || "").toLowerCase().includes(query),
      )
    : props.options;

  useEffect(() => {
    // A deferred effect can run after the page's document is gone; there is no
    // menu left to close in that case.
    if (!open || typeof document === "undefined") return;
    const close = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close, true);
    return () => document.removeEventListener("mousedown", close, true);
  }, [open]);

  // Compute viewport-clamped fixed coordinates on open, filter change, resize,
  // and ancestor scroll so menus never overflow the window or get clipped.
  useLayoutEffect(() => {
    if (!open || typeof window === "undefined") return;
    const updatePosition = (closeIfOutOfView: boolean) => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const viewportW = window.innerWidth || 1120;
      const viewportH = window.innerHeight || 760;
      const hasBox = rect.width > 0 || rect.height > 0;
      if (
        closeIfOutOfView &&
        hasBox &&
        (rect.bottom < 0 ||
          rect.top > viewportH ||
          rect.right < 0 ||
          rect.left > viewportW)
      ) {
        setOpen(false);
        return;
      }
      const margin = 8;
      const gap = 4;
      const spaceBelow = Math.max(0, viewportH - rect.bottom - margin - gap);
      const spaceAbove = Math.max(0, rect.top - margin - gap);
      const openUp = hasBox && spaceBelow < 180 && spaceAbove > spaceBelow;
      const availableH = hasBox ? (openUp ? spaceAbove : spaceBelow) : 240;
      const maxHeight = Math.max(96, Math.min(260, availableH || 240));
      const maxWidth = Math.max(140, viewportW - margin * 2);
      const measuredW = menuRef.current?.getBoundingClientRect().width || 0;
      const desiredW = Math.min(Math.max(rect.width, measuredW, 120), maxWidth);
      const left = hasBox
        ? Math.max(margin, Math.min(rect.left, viewportW - desiredW - margin))
        : margin;
      setPlacement(openUp ? "top" : "bottom");
      setMenuStyle({
        position: "fixed",
        left: `${Math.round(left)}px`,
        ...(openUp
          ? {
              top: "auto",
              bottom: `${Math.round(Math.max(margin, viewportH - rect.top + gap))}px`,
            }
          : {
              top: `${Math.round(Math.min(viewportH - margin - 48, rect.bottom + gap))}px`,
              bottom: "auto",
            }),
        minWidth: `${Math.round(Math.min(Math.max(rect.width, 120), maxWidth))}px`,
        maxWidth: `${Math.round(maxWidth)}px`,
        maxHeight: `${Math.round(maxHeight)}px`,
      });
    };
    updatePosition(false);
    const onResize = () => updatePosition(false);
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      updatePosition(true);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, visibleOptions.length]);

  // Opening always starts on the current value, so a keyboard user lands on
  // what is selected rather than on the first row.
  useLayoutEffect(() => {
    if (!open || typeof document === "undefined") {
      setFilter("");
      return;
    }
    const index = props.options.findIndex(
      (option) => option.value === selected?.value,
    );
    setActiveIndex(index < 0 ? 0 : index);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || typeof document === "undefined") return;
    if (document.activeElement === searchRef.current) return;
    optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  const enabledIndexes = visibleOptions
    .map((option, index) => (option.disabled ? -1 : index))
    .filter((index) => index >= 0);

  const move = (delta: number) => {
    if (!enabledIndexes.length) return;
    const position = enabledIndexes.indexOf(activeIndex);
    const next =
      position < 0
        ? enabledIndexes[0]
        : enabledIndexes[
            (position + delta + enabledIndexes.length) % enabledIndexes.length
          ];
    setActiveIndex(next);
  };

  const choose = (option: ChoiceOption) => {
    if (option.disabled) return;
    setOpen(false);
    triggerRef.current?.focus();
    props.onChange(option.value);
  };

  return (
    <div class="zs-choice" ref={rootRef} data-testid={props.testId}>
      <button
        ref={triggerRef}
        type="button"
        class="zs-button zs-choice-trigger"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) {
              setOpen(true);
              return;
            }
            move(event.key === "ArrowDown" ? 1 : -1);
          }
        }}
      >
        <span>{selected?.label || props.placeholder || ""}</span>
        <span class="zs-choice-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          class={"zs-choice-menu is-" + placement}
          data-placement={placement}
          style={menuStyle}
          role="listbox"
          aria-label={props.label}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              triggerRef.current?.focus();
              return;
            }
            if (event.target === searchRef.current) {
              if (event.key === "ArrowDown" && enabledIndexes.length) {
                event.preventDefault();
                const first = enabledIndexes[0];
                setActiveIndex(first);
                optionRefs.current[first]?.focus();
              } else if (event.key === "Enter" && enabledIndexes.length) {
                event.preventDefault();
                const option = visibleOptions[enabledIndexes[0]];
                if (option) choose(option);
              }
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              move(1);
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              move(-1);
              return;
            }
            if (event.key === "Home") {
              event.preventDefault();
              setActiveIndex(enabledIndexes[0] ?? 0);
              return;
            }
            if (event.key === "End") {
              event.preventDefault();
              setActiveIndex(enabledIndexes[enabledIndexes.length - 1] ?? 0);
              return;
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              const option = visibleOptions[activeIndex];
              if (option) choose(option);
            }
          }}
        >
          {showSearch && (
            <div class="zs-choice-search-wrap">
              <input
                ref={searchRef}
                type="text"
                class="zs-choice-search"
                value={filter}
                placeholder={
                  props.searchPlaceholder ||
                  text(props.labels, "choiceFilterPlaceholder", "Filter...")
                }
                aria-label={
                  props.searchPlaceholder ||
                  text(props.labels, "choiceFilterAria", "Filter options")
                }
                data-testid={(props.testId || "choice") + "-search"}
                onInput={(event) => {
                  setFilter((event.currentTarget as HTMLInputElement).value);
                  setActiveIndex(0);
                }}
              />
            </div>
          )}
          <div class="zs-choice-options">
            {visibleOptions.map((option, index) => (
              <button
                key={option.value}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                aria-selected={option.value === props.value}
                aria-disabled={option.disabled ? "true" : undefined}
                tabIndex={index === activeIndex ? 0 : -1}
                disabled={option.disabled}
                title={option.description}
                data-testid={
                  (props.testId || "choice") + "-option-" + option.value
                }
                onMouseEnter={() => !option.disabled && setActiveIndex(index)}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.description && (
                  <small class="muted">{option.description}</small>
                )}
              </button>
            ))}
            {visibleOptions.length === 0 && (
              <div class="zs-choice-empty muted">
                {text(props.labels, "choiceNoMatch", "No match")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Field(props: {
  label: string;
  value: string;
  onInput: (value: string) => void;
  onCommit?: (value: string) => void;
  type?: string;
  min?: string | number;
  step?: string | number;
  placeholder?: string;
  help?: string;
  ariaLabel?: string;
  testId?: string;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  return (
    <label class="zs-field">
      <span>{props.label}</span>
      <input
        type={props.type || "text"}
        min={props.min}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        readOnly={props.readOnly}
        placeholder={props.placeholder}
        aria-label={props.ariaLabel || props.label}
        autocomplete="off"
        data-testid={props.testId}
        onInput={(event) =>
          props.onInput((event.currentTarget as HTMLInputElement).value)
        }
        onBlur={(event) =>
          props.onCommit?.((event.currentTarget as HTMLInputElement).value)
        }
      />
      {props.help && <small>{props.help}</small>}
    </label>
  );
}

export function TextArea(props: {
  label: string;
  value: string;
  onInput: (value: string) => void;
  rows?: number;
  readOnly?: boolean;
  help?: string;
  testId?: string;
}) {
  return (
    <label class="zs-field">
      <span>{props.label}</span>
      <textarea
        class="zs-code"
        rows={props.rows || 10}
        value={props.value}
        readOnly={props.readOnly}
        spellcheck={false}
        aria-label={props.label}
        data-testid={props.testId}
        onInput={(event) =>
          props.onInput((event.currentTarget as HTMLTextAreaElement).value)
        }
      />
      {props.help && <small>{props.help}</small>}
    </label>
  );
}

export function Header(props: {
  title: string;
  description?: string;
  action?: ComponentChildren;
}) {
  return (
    <header class="zs-page-header">
      <div class="zs-row zs-spread">
        <h2>{props.title}</h2>
        {props.action}
      </div>
      {props.description && <p>{props.description}</p>}
    </header>
  );
}

export function Modal(props: {
  title: string;
  children: ComponentChildren;
  footer?: ComponentChildren;
  wide?: boolean;
  testId?: string;
}) {
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // The trap addresses the open modal by class, not by test id, so a caller
    // can name its own test hook without changing focus behavior.
    const selector = ".zs-modal";
    const first = document
      .querySelector(selector)
      ?.querySelector<HTMLElement>(
        "button:not(:disabled), input:not(:disabled), textarea:not(:disabled)",
      );
    first?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          selector +
            " button:not(:disabled)," +
            selector +
            " input:not(:disabled)," +
            selector +
            " textarea:not(:disabled)",
        ),
      );
      if (!nodes.length) return;
      const firstNode = nodes[0] as HTMLElement | undefined;
      const lastNode = nodes[nodes.length - 1] as HTMLElement | undefined;
      if (event.shiftKey && firstNode && document.activeElement === firstNode) {
        event.preventDefault();
        lastNode?.focus();
      } else if (
        !event.shiftKey &&
        lastNode &&
        document.activeElement === lastNode
      ) {
        event.preventDefault();
        firstNode?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      previous?.focus?.();
    };
  }, []);
  return (
    <div class="zs-modal-overlay">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        data-testid={props.testId || "settings-modal"}
        class={"zs-modal" + (props.wide ? " is-wide" : "")}
      >
        <header class="zs-modal-header">
          <h3>{props.title}</h3>
        </header>
        <div class="zs-modal-body">{props.children}</div>
        {props.footer && (
          <footer class="zs-modal-footer">{props.footer}</footer>
        )}
      </section>
    </div>
  );
}
