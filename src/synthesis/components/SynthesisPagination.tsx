/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";

import type { SynthesisWorkbenchMessageKey } from "../../shared/synthesisWorkbenchWireContract";

export type SynthesisPaginationDirection = "first" | "previous" | "next";

type SynthesisPaginationText = (
  key: SynthesisWorkbenchMessageKey,
  vars?: Record<string, unknown>,
) => string;

type SynthesisPaginationProps = {
  ariaLabel: string;
  className?: string;
  count?: ComponentChildren;
  dataWindow?: number;
  hasNext: boolean;
  hasPrevious: boolean;
  jumpDisabled?: boolean;
  onNavigatePage: (page: number) => void;
  onNavigateDirection: (direction: SynthesisPaginationDirection) => void;
  page: number;
  t: SynthesisPaginationText;
  totalPages: number | null;
  trailing?: ComponentChildren;
};

export function SynthesisPagination(props: SynthesisPaginationProps) {
  const { page, t, totalPages } = props;
  const lastPageCommit = useRef<string | null>(null);
  const pageKnown = totalPages !== null && totalPages > 0;
  const jumpDisabled = props.jumpDisabled || !pageKnown;
  const atLastPage = totalPages !== null && page >= totalPages;
  const lastDisabled = jumpDisabled || atLastPage;

  const commitPage = (input: HTMLInputElement) => {
    const raw = input.value.trim();
    if (raw === lastPageCommit.current) return;
    const parsed = Number(raw);
    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      totalPages === null ||
      totalPages === 0
    ) {
      input.value = String(page);
      lastPageCommit.current = input.value;
      return;
    }
    const nextPage = Math.min(parsed, totalPages);
    input.value = String(nextPage);
    lastPageCommit.current = input.value;
    if (nextPage !== page) props.onNavigatePage(nextPage);
  };

  return (
    <nav
      class={props.className || "registry-index-pagination"}
      aria-label={props.ariaLabel}
      data-index-window={props.dataWindow}
    >
      {props.count}
      {(["first", "previous"] as const).map((direction) => (
        <button
          type="button"
          class="secondary zs-icon-btn"
          data-index-direction={direction}
          aria-label={t(
            direction === "first"
              ? "synthesis-index-first-page"
              : "synthesis-index-previous-window",
          )}
          title={t(
            direction === "first"
              ? "synthesis-index-first-page"
              : "synthesis-index-previous-window",
          )}
          disabled={totalPages === 0 || !props.hasPrevious}
          onClick={() => props.onNavigateDirection(direction)}
        >
          <span
            class={`zs-icon zs-icon-${direction === "first" ? "first-page" : "chevron-left"}`}
            aria-hidden="true"
          />
        </button>
      ))}
      <label class="registry-index-page-control">
        <input
          type="number"
          inputMode="numeric"
          aria-label={t("synthesis-index-page-number")}
          min="1"
          max={totalPages || undefined}
          value={page}
          disabled={jumpDisabled}
          data-index-page
          onInput={() => {
            lastPageCommit.current = null;
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            commitPage(event.currentTarget);
            event.currentTarget.blur();
          }}
          onBlur={(event) => commitPage(event.currentTarget)}
        />
        <span aria-hidden="true">/</span>
        <span>{totalPages ?? "—"}</span>
      </label>
      {(["next", "last"] as const).map((direction) => (
        <button
          type="button"
          class="secondary zs-icon-btn"
          data-index-direction={direction}
          aria-label={t(
            direction === "last"
              ? "synthesis-index-last-page"
              : "synthesis-index-next-window",
          )}
          title={t(
            direction === "last"
              ? "synthesis-index-last-page"
              : "synthesis-index-next-window",
          )}
          disabled={
            direction === "next"
              ? totalPages === 0 || !props.hasNext
              : lastDisabled
          }
          onClick={() =>
            direction === "last"
              ? props.onNavigatePage(totalPages!)
              : props.onNavigateDirection(direction)
          }
        >
          <span
            class={`zs-icon zs-icon-${direction === "last" ? "last-page" : "chevron-right"}`}
            aria-hidden="true"
          />
        </button>
      ))}
      {props.trailing}
    </nav>
  );
}
