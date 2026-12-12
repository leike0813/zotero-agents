// Content-aware layout and pagination engine for 16:9 Topic Synthesis slides.
// Enforces presentation-grade typography floors on a 1920x1080 stage: never
// shrinks body or heading text to cram overloaded content. Instead, measures
// CJK/Latin mixed visual width, distills concise 1-2 line headlines while
// keeping complete text, performs weight-aware balanced pagination for large
// type capacities, and solves de-densified grid geometries without altering
// the Topic data protocol.

export type SlideTitleTier = "xl" | "lg";
export type CoverTitleTier = "xl" | "lg" | "md";
export type SlideDensity = "spacious" | "normal";
export type HeaderSlotPlacement = "inline" | "kicker";
export type AdaptiveGridMode = "single" | "row" | "grid" | "stack";

export type HeaderLayoutPlan = {
  tier: SlideTitleTier;
  isCjk: boolean;
  slotPlacement: HeaderSlotPlacement;
};

export type DistilledHeadline = {
  headline: string;
  lead: string;
};

export type AdaptiveGridPlan = {
  columns: number;
  rows: number;
  mode: AdaptiveGridMode;
  density: SlideDensity;
};

export type ClaimLayoutPlan = {
  mode: "single" | "split";
  splitColumns: string;
  density: SlideDensity;
  visibleEvidenceLimit: number;
};

export type BalancedPaginateOptions = {
  maxPerPage: number;
  maxPageWeight: number;
  firstPageMaxItems?: number;
  firstPageMaxWeight?: number;
};

const CJK_CHAR_RE = /[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const WIDE_LATIN_RE = /[A-ZMW@#%&]/;

export function isCjkText(value: string): boolean {
  return CJK_CHAR_RE.test(value);
}

/**
 * Estimates visual horizontal width in Latin-lowercase-character units.
 * CJK/full-width glyphs occupy roughly 1.85x a Latin lowercase character.
 */
export function visualWidth(value: string): number {
  const clean = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return 0;
  let units = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (CJK_CHAR_RE.test(ch)) {
      units += 1.85;
    } else if (ch === " ") {
      units += 0.45;
    } else if (WIDE_LATIN_RE.test(ch)) {
      units += 1.15;
    } else {
      units += 1;
    }
  }
  return units;
}

/**
 * Trims text to fit within `maxUnits` without splitting mid-word in Latin text.
 */
export function trimToVisualWidth(value: string, maxUnits: number): string {
  const clean = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || visualWidth(clean) <= maxUnits) return clean;
  const budget = Math.max(8, maxUnits - 2);
  let units = 0;
  let cutIndex = 0;
  let lastWordBoundary = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const w = CJK_CHAR_RE.test(ch)
      ? 1.85
      : ch === " "
        ? 0.45
        : WIDE_LATIN_RE.test(ch)
          ? 1.15
          : 1;
    if (units + w > budget) break;
    units += w;
    cutIndex = i + 1;
    if (
      ch === " " ||
      ch === "，" ||
      ch === "、" ||
      ch === "；" ||
      ch === "," ||
      ch === ";" ||
      ch === "：" ||
      ch === ":" ||
      ch === "。"
    ) {
      lastWordBoundary = i;
    }
  }
  let candidate = clean.slice(0, cutIndex);
  if (
    lastWordBoundary >= Math.floor(cutIndex * 0.55) &&
    cutIndex < clean.length &&
    !/[\s\u3000-\u30ff\u3400-\u9fff]/.test(clean[cutIndex])
  ) {
    candidate = clean.slice(0, lastWordBoundary);
  }
  candidate = candidate.replace(/[\s,，;；:：、\-—]+$/, "").trim();
  return candidate ? `${candidate}…` : `${clean.slice(0, cutIndex).trim()}…`;
}

const SENTENCE_BREAK_RE = /(?<=[。！？!?])|(?<=\.)\s+(?=[A-Z0-9\u4e00-\u9fff])/;
const CLAUSE_BREAK_RE = /(?<=[；;：:])\s*|(?<=[，,])\s*|(?:\s+[—–-]{1,2}\s+)/;

/**
 * Splits an extreme single paragraph (e.g., 500+ CJK chars) into balanced
 * natural-sentence chunks so it can flow across slides at >= 24px without
 * shrinking fonts or discarding content.
 */
export function splitLongParagraphBySentences(
  rawText: string,
  maxChunkUnits = 1100,
): string[] {
  const clean = String(rawText || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return [];
  if (visualWidth(clean) <= maxChunkUnits) return [clean];

  const sentences = clean
    .split(SENTENCE_BREAK_RE)
    .map((part) => part.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    const clauses = clean
      .split(CLAUSE_BREAK_RE)
      .map((part) => part.trim())
      .filter(Boolean);
    if (clauses.length <= 1) return [clean];
    const groups = balancedPaginate(clauses, (c) => visualWidth(c) + 4, {
      maxPerPage: clauses.length,
      maxPageWeight: maxChunkUnits,
    });
    const joiner = isCjkText(clean) ? "，" : ", ";
    return groups.map((group) => group.join(joiner)).filter(Boolean);
  }

  const groups = balancedPaginate(sentences, (s) => visualWidth(s) + 6, {
    maxPerPage: sentences.length,
    maxPageWeight: maxChunkUnits,
  });
  const joiner = isCjkText(clean) ? "" : " ";
  return groups.map((group) => group.join(joiner).trim()).filter(Boolean);
}

/**
 * Distills a paragraph-length summary or long claim into a punchy 1-2 line
 * presentation headline (for 42-48px display type) while preserving the full
 * original text in `lead` so zero information is discarded.
 * Short texts that already fit a headline return an empty `lead` to avoid
 * redundant duplication.
 */
export function distillHeadlineAndLead(
  rawText: string,
  fallbackHeadline: string,
  maxHeadlineUnits = 64,
): DistilledHeadline {
  const clean = String(rawText || "")
    .replace(/\s+/g, " ")
    .trim();
  const fallback =
    String(fallbackHeadline || "")
      .replace(/\s+/g, " ")
      .trim() || "Overview";
  if (!clean) return { headline: fallback, lead: "" };

  if (visualWidth(clean) <= maxHeadlineUnits) {
    return { headline: clean, lead: "" };
  }

  // 1. Try taking the first complete sentence.
  const sentences = clean
    .split(SENTENCE_BREAK_RE)
    .map((part) => part.trim())
    .filter(Boolean);
  if (sentences.length > 1) {
    const first = sentences[0].replace(/[。.;；:：]+$/, "").trim();
    const firstW = visualWidth(first);
    if (firstW >= 14 && firstW <= maxHeadlineUnits) {
      return { headline: first, lead: clean };
    }
  }

  // 2. Otherwise accumulate natural clauses up to budget.
  const sourceSentence = sentences[0] || clean;
  const clauses = sourceSentence
    .split(CLAUSE_BREAK_RE)
    .map((part) => part.trim())
    .filter(Boolean);
  if (clauses.length > 1) {
    let acc = "";
    for (const clause of clauses) {
      const next = acc
        ? `${acc}${isCjkText(acc) ? "，" : ", "}${clause}`
        : clause;
      const nextClean = next.replace(/[。.;；:：,，]+$/, "").trim();
      if (visualWidth(nextClean) <= maxHeadlineUnits) {
        acc = nextClean;
      } else {
        break;
      }
    }
    if (acc && visualWidth(acc) >= 16) {
      return { headline: acc, lead: clean };
    }
  }

  // 3. Fallback: clean visual-width trim.
  return {
    headline: trimToVisualWidth(sourceSentence, maxHeadlineUnits),
    lead: clean,
  };
}

/**
 * Concise label for divider jump buttons and thumbnail overview cards.
 */
export function abbreviateNavLabel(value: string, maxUnits = 42): string {
  const clean = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  if (visualWidth(clean) <= maxUnits) return clean;
  const distilled = distillHeadlineAndLead(clean, clean, maxUnits);
  return trimToVisualWidth(distilled.headline, maxUnits);
}

/**
 * Solves header typography tier with ONLY two presentation-grade sizes:
 * `xl` (48px) and `lg` (42px). Never drops into small web heading sizes.
 * Moves right-hand switchers into the kicker bar whenever keeping them inline
 * would squeeze the large headline.
 */
export function solveHeaderLayout(
  title: string,
  options?: {
    hasRightSlot?: boolean;
    rightSlotUnits?: number;
    hasLead?: boolean;
  },
): HeaderLayoutPlan {
  const units = visualWidth(title);
  const cjk = isCjkText(title);
  const hasRightSlot = Boolean(options?.hasRightSlot);
  const rightSlotUnits = options?.rightSlotUnits ?? 0;

  // Relocate switchers to the kicker row whenever title + tabs would crowd.
  const slotPlacement: HeaderSlotPlacement =
    hasRightSlot && (units > 34 || rightSlotUnits > 22) ? "kicker" : "inline";

  const effectiveUnits =
    hasRightSlot && slotPlacement === "inline" ? units * 1.35 : units;

  let tier: SlideTitleTier = effectiveUnits <= 54 ? "xl" : "lg";

  // Keep combined header block balanced when a lead strip sits beneath it.
  if (options?.hasLead && effectiveUnits > 38) {
    tier = "lg";
  }

  return { tier, isCjk: cjk, slotPlacement };
}

/**
 * Solves cover title tier with hard floor >= 54px (`xl` 74px, `lg` 64px, `md` 54px).
 */
export function solveCoverTitleTier(
  title: string,
  hasSpine: boolean,
): CoverTitleTier {
  const units = visualWidth(title);
  const adjusted = hasSpine ? units : units * 0.78;
  if (adjusted <= 24) return "xl";
  if (adjusted <= 46) return "lg";
  return "md";
}

export function solveDensity(
  weight: number,
  spaciousThreshold: number,
): SlideDensity {
  return weight <= spaciousThreshold ? "spacious" : "normal";
}

/**
 * Dynamic-programming balanced pagination.
 * Finds the minimum number of pages that satisfies item-count and visual-weight
 * budgets, then picks the most balanced partition that avoids single-item
 * trailing orphan pages whenever a balanced split exists.
 */
export function balancedPaginate<T>(
  items: T[],
  weightOf: (item: T) => number,
  options: BalancedPaginateOptions,
): T[][] {
  const n = items.length;
  if (n === 0) return [];
  if (n === 1) return [[items[0]]];

  const weights = items.map((item) => Math.max(1, weightOf(item)));
  const prefix: number[] = [0];
  for (let i = 0; i < n; i++) {
    prefix.push(prefix[i] + weights[i]);
  }
  const rangeWeight = (start: number, end: number) =>
    prefix[end] - prefix[start];

  const maxPerPage = Math.max(1, options.maxPerPage);
  const maxPageWeight = Math.max(1, options.maxPageWeight);
  const firstMaxItems = Math.max(
    1,
    options.firstPageMaxItems ?? options.maxPerPage,
  );
  const firstMaxWeight = Math.max(
    1,
    options.firstPageMaxWeight ?? options.maxPageWeight,
  );

  const canPack = (
    start: number,
    end: number,
    isFirstPage: boolean,
  ): boolean => {
    const count = end - start;
    const limitItems = isFirstPage ? firstMaxItems : maxPerPage;
    if (count < 1 || count > limitItems) return false;
    if (count === 1) return true; // A single heavy item always gets its own page.
    const limitWeight = isFirstPage ? firstMaxWeight : maxPageWeight;
    return rangeWeight(start, end) <= limitWeight;
  };

  // Step 1: compute minimum feasible number of pages via DP.
  const minPages = new Array<number>(n + 1).fill(Infinity);
  minPages[0] = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(minPages[i])) continue;
    const isFirst = i === 0;
    const limit = isFirst ? firstMaxItems : maxPerPage;
    for (let j = i + 1; j <= Math.min(n, i + limit); j++) {
      if (canPack(i, j, isFirst)) {
        if (minPages[i] + 1 < minPages[j]) {
          minPages[j] = minPages[i] + 1;
        }
      }
    }
  }

  const pageCount = minPages[n];
  if (!Number.isFinite(pageCount) || pageCount <= 1) {
    return [items.slice()];
  }

  // Step 2: among all valid partitions of exact length `pageCount`, minimize
  // count variance, weight variance, and trailing single-item orphan penalty.
  const targetCount = n / pageCount;
  const targetWeight = prefix[n] / pageCount;

  const dpCost: number[][] = Array.from({ length: pageCount + 1 }, () =>
    new Array<number>(n + 1).fill(Infinity),
  );
  const dpPrev: number[][] = Array.from({ length: pageCount + 1 }, () =>
    new Array<number>(n + 1).fill(-1),
  );
  dpCost[0][0] = 0;

  for (let p = 1; p <= pageCount; p++) {
    const isFirst = p === 1;
    const isLast = p === pageCount;
    const limit = isFirst ? firstMaxItems : maxPerPage;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(dpCost[p - 1][i])) continue;
      for (let j = i + 1; j <= Math.min(n, i + limit); j++) {
        if (!canPack(i, j, isFirst)) continue;
        const count = j - i;
        const w = rangeWeight(i, j);
        const countDiff = count - targetCount;
        const weightDiff = (w - targetWeight) / Math.max(40, targetWeight);
        // Penalize a lonely 1-item trailing page when total >= 3 and maxPerPage >= 3
        // (or when a balanced split without a 1-item tail exists).
        const orphanPenalty = isLast && count === 1 && n >= 3 ? 40 : 0;
        const frontBias =
          isFirst && options.firstPageMaxItems === undefined
            ? -count * 0.02
            : 0;
        const stepCost =
          countDiff * countDiff * 12 +
          weightDiff * weightDiff * 6 +
          orphanPenalty +
          frontBias;
        const total = dpCost[p - 1][i] + stepCost;
        if (total < dpCost[p][j]) {
          dpCost[p][j] = total;
          dpPrev[p][j] = i;
        }
      }
    }
  }

  const slices: T[][] = [];
  let cursor = n;
  for (let p = pageCount; p >= 1; p--) {
    const start = dpPrev[p][cursor];
    if (start < 0) {
      return [items.slice()];
    }
    slices.unshift(items.slice(start, cursor));
    cursor = start;
  }
  return slices;
}

/**
 * Solves de-densified grid geometry for large-font presentation cards.
 * Never produces 4-column skinny strips, 2x2 8-box grids, or 3-row step grids.
 */
export function solveCardGrid(
  count: number,
  avgWeight: number,
  variant: "cards" | "lanes" | "bridges" | "steps" | "list",
): AdaptiveGridPlan {
  const safeCount = Math.max(1, count);

  if (variant === "lanes") {
    if (safeCount === 1) {
      return { columns: 1, rows: 1, mode: "single", density: "spacious" };
    }
    if (safeCount === 2) {
      return {
        columns: 2,
        rows: 1,
        mode: "row",
        density: solveDensity(avgWeight, 175),
      };
    }
    return {
      columns: Math.min(3, safeCount),
      rows: 1,
      mode: "row",
      density: "normal",
    };
  }

  if (variant === "bridges") {
    // Full-width horizontal limitation -> future rows (1 or 2 per slide).
    return {
      columns: 1,
      rows: safeCount,
      mode: safeCount === 1 ? "single" : "stack",
      density: safeCount === 1 ? "spacious" : solveDensity(avgWeight, 185),
    };
  }

  if (variant === "steps") {
    // Max 2 rows (1-3 in 1 row; 4 in 2x2; 5-6 in 3x2).
    let columns = safeCount;
    if (safeCount === 4) columns = 2;
    else if (safeCount >= 5) columns = 3;
    const rows = Math.ceil(safeCount / columns);
    return {
      columns,
      rows,
      mode: rows === 1 ? "row" : "grid",
      density: rows === 1 && avgWeight <= 65 ? "spacious" : "normal",
    };
  }

  if (variant === "list") {
    // Full-width stacked debate rows (1 or 2 per slide).
    return {
      columns: 1,
      rows: safeCount,
      mode: safeCount === 1 ? "single" : "stack",
      density: safeCount === 1 ? "spacious" : solveDensity(avgWeight, 180),
    };
  }

  // Default "cards" (takeaways, improvements, caveats, roadmap): 1-3 columns, 1 row.
  if (safeCount === 1) {
    return { columns: 1, rows: 1, mode: "single", density: "spacious" };
  }
  if (safeCount === 2) {
    return {
      columns: 2,
      rows: 1,
      mode: "row",
      density: solveDensity(avgWeight, 180),
    };
  }
  return {
    columns: Math.min(3, safeCount),
    rows: 1,
    mode: "row",
    density: "normal",
  };
}

/**
 * Solves claim slide layout with large readable typography:
 * either single-column (no linked papers) or balanced two-column split with
 * at most 2-3 large representative evidence cards on the right.
 */
export function solveClaimLayout(params: {
  fullStatement?: string;
  rationale: string;
  scopeText: string;
  limitations: string;
  evidenceCount: number;
}): ClaimLayoutPlan {
  const leftWeight =
    visualWidth(params.fullStatement || "") * 1.15 +
    visualWidth(params.rationale) +
    visualWidth(params.scopeText) * 0.85 +
    visualWidth(params.limitations) * 0.85;
  const { evidenceCount } = params;

  if (evidenceCount === 0) {
    return {
      mode: "single",
      splitColumns: "1fr",
      density: solveDensity(leftWeight, 280),
      visibleEvidenceLimit: 0,
    };
  }

  let splitColumns = "1.08fr 0.92fr";
  let visibleEvidenceLimit = Math.min(3, evidenceCount);

  if (leftWeight >= 420) {
    splitColumns = "1.28fr 0.72fr";
    visibleEvidenceLimit = Math.min(2, evidenceCount);
  } else if (leftWeight >= 280 && evidenceCount <= 2) {
    splitColumns = "1.22fr 0.78fr";
    visibleEvidenceLimit = evidenceCount;
  } else if (leftWeight <= 160 && evidenceCount >= 3) {
    splitColumns = "0.94fr 1.06fr";
    visibleEvidenceLimit = 3;
  }

  return {
    mode: "split",
    splitColumns,
    density: solveDensity(leftWeight, 240),
    visibleEvidenceLimit,
  };
}
