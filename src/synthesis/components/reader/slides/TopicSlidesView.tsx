/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";

import { stableRegionSignature } from "../../../../shared/regionEquality";
import type { SynthesisWorkbenchMessageKey } from "../../../../shared/synthesisWorkbenchWireContract";
import {
  closeConceptBubble,
  projectReportConceptEntries,
  scheduleReaderConceptBubbleClose,
  showReaderConceptBubble,
} from "../conceptOverlay";
import { renderMarkdownIsland } from "../markdownIsland";
import {
  evidenceForRef,
  type ReaderConceptsProjection,
  type ReaderDiscoveryCandidate,
  type ReaderEvidenceRow,
  type TopicDetailProjection,
} from "../narrowing";
import {
  enumKeyPart,
  enumLabel,
  humanizeEnumValue,
  maybeLocalizedValue,
  toneFor,
  type ReaderText,
} from "../values";
import {
  distillHeadlineAndLead,
  isCjkText,
  solveCardGrid,
  solveCoverTitleTier,
  solveDensity,
  solveHeaderLayout,
  trimToVisualWidth,
  visualWidth,
  type SlideDensity,
} from "./slideLayoutEngine";
import {
  compileTopicSlides,
  resolveSlideEvidenceRows,
  type CompiledTopicSlide,
  type TopicSlideKind,
} from "./topicSlidesCompiler";

export type TopicSlidesViewProps = {
  detail: TopicDetailProjection;
  concepts: ReaderConceptsProjection;
  standalone: boolean;
  pendingCommands: string[];
  t: ReaderText;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
};

type SlidesOverlayKind =
  | "overview"
  | "evidence"
  | "report"
  | "candidates"
  | null;

type ExpandedTextPayload = {
  title: string;
  body: string;
};

const SLIDE_WIDTH = 1920;
const SLIDE_HEIGHT = 1080;

const TAXONOMY_AXIS_KEYS: Record<string, SynthesisWorkbenchMessageKey> = {
  "problem-formulation": "synthesis-taxonomy-axis-problem-formulation",
  "technical-mechanism": "synthesis-taxonomy-axis-technical-mechanism",
  "evidence-scope": "synthesis-taxonomy-axis-evidence-scope",
  "research-route": "synthesis-taxonomy-axis-research-route",
  "application-context": "synthesis-taxonomy-axis-application-context",
};

function taxonomyAxisLabel(t: ReaderText, axisType: string): string {
  const key = TAXONOMY_AXIS_KEYS[enumKeyPart(axisType)];
  return key ? t(key) : humanizeEnumValue(axisType) || axisType;
}

function slideKindLabel(t: ReaderText, kind: TopicSlideKind): string {
  switch (kind) {
    case "cover":
    case "metrics":
      return t("synthesis-topic-tab-overview");
    case "divider":
      return t("synthesis-outline");
    case "taxonomy":
      return t("synthesis-topic-tab-taxonomy");
    case "timeline":
      return t("synthesis-timeline");
    case "claim":
      return t("synthesis-topic-tab-claims");
    case "improvements":
      return t("synthesis-improvement-dimensions");
    case "matrix":
      return t("synthesis-topic-tab-compare");
    case "debates":
      return t("synthesis-debates");
    case "future":
      return t("synthesis-topic-tab-future-directions");
    case "outline":
      return t("synthesis-review-blueprint");
    case "coverage":
      return t("synthesis-topic-tab-coverage");
  }
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function paperPillLabel(row: ReaderEvidenceRow): string {
  if (row.title) {
    const colonIdx = row.title.indexOf(":");
    const base =
      colonIdx > 2 && visualWidth(row.title.slice(0, colonIdx)) <= 24
        ? row.title.slice(0, colonIdx)
        : row.title;
    return trimToVisualWidth(base, 24);
  }
  return row.code || row.refKey || row.id;
}

function averageWeight<T>(items: T[], weightOf: (item: T) => number): number {
  if (!items.length) return 0;
  let sum = 0;
  for (const item of items) sum += weightOf(item);
  return sum / items.length;
}

function SlideTag(props: { text: string; tone?: string }) {
  const label = props.text.trim();
  if (!label) return null;
  return (
    <span class={`ts-tag ${props.tone || ""}`.trim()} title={label}>
      {label}
    </span>
  );
}

function ExpandDetailButton(props: {
  title: string;
  body: string;
  t: ReaderText;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  return (
    <button
      type="button"
      class="ts-expand-link"
      onClick={(event) => {
        event.stopPropagation();
        props.onExpandText({ title: props.title, body: props.body });
      }}
    >
      {props.t("synthesis-action-open-details")}
    </button>
  );
}

function PaperPills(props: {
  detail: TopicDetailProjection;
  refs: string[];
  maxVisible?: number;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
}) {
  const rows = resolveSlideEvidenceRows(props.detail, props.refs);
  if (!rows.length) return null;
  const max = props.maxVisible ?? 3;
  const visible = rows.slice(0, max);
  const remaining = rows.length - visible.length;
  return (
    <div class="ts-chip-row">
      {visible.map((row) => (
        <button
          key={row.id || row.index}
          type="button"
          class="ts-paper-pill"
          title={row.title}
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenDigest(row);
          }}
        >
          <span class="ts-paper-pill-label">{paperPillLabel(row)}</span>
          {row.yearText ? (
            <span class="ts-paper-yr">{row.yearText}</span>
          ) : null}
        </button>
      ))}
      {remaining > 0 ? (
        <button
          type="button"
          class="ts-paper-pill ts-paper-pill-more"
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenEvidence();
          }}
        >
          {props.t("synthesis-slides-more-papers", { count: remaining })}
        </button>
      ) : null}
    </div>
  );
}

function SlideFooter(props: {
  topicTitle: string;
  index: number;
  total: number;
  kindLabel: string;
}) {
  return (
    <footer class="ts-footer">
      <span class="ts-footer-topic">{props.topicTitle}</span>
      <span class="ts-footer-right">
        <span class="ts-footer-kind">{props.kindLabel}</span>
        <span class="ts-footer-num">
          {padTwo(props.index + 1)} / {padTwo(props.total)}
        </span>
      </span>
    </footer>
  );
}

function SlideHeader(props: {
  kicker: string;
  title: string;
  lead?: string;
  badge?: { text: string; tone?: string };
  rightSlot?: ComponentChildren;
  rightSlotUnits?: number;
  t?: ReaderText;
  onExpandText?: (payload: ExpandedTextPayload) => void;
}) {
  const leadText = (props.lead || "").trim();
  const plan = solveHeaderLayout(props.title, {
    hasRightSlot: Boolean(props.rightSlot),
    rightSlotUnits: props.rightSlotUnits,
    hasLead: Boolean(leadText),
  });
  const canExpandLead = Boolean(
    leadText && props.t && props.onExpandText && visualWidth(leadText) > 220,
  );

  return (
    <header
      class={`ts-head ${plan.slotPlacement === "kicker" ? "ts-head--stacked-slot" : ""} ${leadText ? "ts-head--has-lead" : ""}`.trim()}
    >
      <div class="ts-head-top-bar">
        <div class="ts-kicker-row">
          <span class="ts-kicker">{props.kicker}</span>
          {props.badge?.text ? (
            <SlideTag text={props.badge.text} tone={props.badge.tone} />
          ) : null}
        </div>
        {props.rightSlot && plan.slotPlacement === "kicker" ? (
          <div class="ts-head-slot ts-head-slot--kicker">{props.rightSlot}</div>
        ) : null}
      </div>
      <div class="ts-head-title-row">
        <h2
          class={`ts-title ts-title--${plan.tier} ${plan.isCjk ? "ts-cjk" : ""}`.trim()}
          data-title-tier={plan.tier}
        >
          {props.title}
        </h2>
        {props.rightSlot && plan.slotPlacement === "inline" ? (
          <div class="ts-head-slot ts-head-slot--inline">{props.rightSlot}</div>
        ) : null}
      </div>
      {leadText ? (
        <div class="ts-lead-row">
          <p
            class={`ts-lead ${isCjkText(leadText) ? "ts-cjk-body" : ""}`.trim()}
          >
            {leadText}
          </p>
          {canExpandLead && props.t && props.onExpandText ? (
            <ExpandDetailButton
              title={props.title}
              body={leadText}
              t={props.t}
              onExpandText={props.onExpandText}
            />
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Slide body renderers (1920x1080 fixed canvas, presentation-grade typography)
// ---------------------------------------------------------------------------

function CoverSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "cover" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onStart: () => void;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const hasSpine = slide.spineItems.length > 0;
  const titleCjk = isCjkText(slide.title);
  const coverTier = solveCoverTitleTier(slide.title, hasSpine);
  const defWeight = visualWidth(slide.definition);
  const defDensity = solveDensity(defWeight, 180);
  const defExceedsClamp = defWeight > (hasSpine ? 340 : 480);

  return (
    <div
      class={`ts-cover-grid ${hasSpine ? "" : "ts-cover-grid--single"}`.trim()}
      data-density={defDensity}
    >
      <div class="ts-cover-accent-strip" aria-hidden="true" />
      <div class="ts-cover-left">
        <div class="ts-kicker-row">
          <span class="ts-cover-area">
            {slide.researchArea || t("synthesis-topic-tab-overview")}
          </span>
          <SlideTag text={slide.language || "auto"} tone="blue" />
          {slide.coverageVerdict ? (
            <SlideTag
              text={maybeLocalizedValue(t, slide.coverageVerdict)}
              tone={toneFor(slide.coverageVerdict)}
            />
          ) : null}
        </div>
        <h1
          class={`ts-cover-title ts-cover-title--${coverTier} ${titleCjk ? "ts-cjk" : ""}`.trim()}
          data-title-tier={coverTier}
        >
          {slide.title}
        </h1>
        {slide.definition ? (
          <div class="ts-cover-def-wrap">
            <p
              class={`ts-cover-def ${isCjkText(slide.definition) ? "ts-cjk-body" : ""}`.trim()}
            >
              {slide.definition}
            </p>
            {defExceedsClamp ? (
              <ExpandDetailButton
                title={slide.title}
                body={slide.definition}
                t={t}
                onExpandText={props.onExpandText}
              />
            ) : null}
          </div>
        ) : null}
        <div class="ts-cover-meta-bar">
          <div class="ts-cover-meta-item">
            <span class="ts-lbl">{t("synthesis-stat-papers")}</span>
            <span class="ts-val">{String(slide.paperCount)}</span>
          </div>
          <div class="ts-cover-meta-item">
            <span class="ts-lbl">{t("synthesis-stat-time-span")}</span>
            <span class="ts-val">{slide.timeSpan}</span>
          </div>
          <div class="ts-cover-meta-item">
            <span class="ts-lbl">{t("synthesis-topic-tab-claims")}</span>
            <span class="ts-val">{String(detail.claims.length)}</span>
          </div>
        </div>
        <div class="ts-cover-cta-row">
          <button
            type="button"
            class="ts-slide-btn ts-slide-btn-primary"
            onClick={(event) => {
              event.stopPropagation();
              props.onStart();
            }}
          >
            <span>{t("synthesis-slides-start")}</span>
            <span aria-hidden="true">→</span>
          </button>
          <span class="ts-cover-hint">
            {t("synthesis-slides-shortcuts-hint")}
          </span>
        </div>
      </div>

      {hasSpine ? (
        <aside class="ts-cover-spine-panel">
          <div class="ts-cover-spine-head">
            <span>{t("synthesis-slides-evolution-roadmap")}</span>
            <span class="ts-mono">{slide.timeSpan}</span>
          </div>
          <div class="ts-spine-list">
            {slide.spineItems.map((item, idx) => {
              const row = item.paperRef
                ? evidenceForRef(detail.evidence, item.paperRef)
                : undefined;
              return (
                <button
                  key={idx}
                  type="button"
                  class="ts-spine-node"
                  disabled={!row}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (row) props.onOpenDigest(row);
                  }}
                >
                  <div class="ts-spine-node-main">
                    <div class="ts-spine-node-title ts-clamp-1">
                      {item.title}
                    </div>
                    {item.subtitle ? (
                      <div class="ts-spine-node-sub ts-clamp-1">
                        {item.subtitle}
                      </div>
                    ) : null}
                  </div>
                  <span class="ts-spine-node-yr">{item.yearText}</span>
                </button>
              );
            })}
          </div>
          {slide.scopeSummary ? (
            <p class="ts-cover-scope-note ts-clamp-2">{slide.scopeSummary}</p>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}

function MetricsSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "metrics" }>;
  t: ReaderText;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, t } = props;
  const avgTakeawayWeight = averageWeight(slide.takeaways, visualWidth);
  const grid = solveCardGrid(
    slide.takeaways.length,
    avgTakeawayWeight,
    "cards",
  );
  const clampLimit =
    slide.kpis.length > 0
      ? grid.columns >= 3
        ? "ts-clamp-7"
        : "ts-clamp-8"
      : "ts-clamp-10";

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-key-takeaways")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-key-takeaways")
        }
        title={slide.title}
      />
      <div class="ts-body" data-density={grid.density}>
        {slide.kpis.length ? (
          <div class="ts-kpi-strip">
            {slide.kpis.map((kpi, idx) => (
              <div
                key={idx}
                class={`ts-kpi-card ${kpi.emphasis ? "ts-emphasis" : ""}`.trim()}
              >
                <div class="ts-kpi-num">
                  {kpi.labelKey === "synthesis-coverage-verdict"
                    ? maybeLocalizedValue(t, kpi.value) || kpi.value
                    : kpi.value}
                </div>
                <div class="ts-kpi-lbl">{t(kpi.labelKey)}</div>
              </div>
            ))}
          </div>
        ) : null}
        {slide.summaryNote && !slide.takeaways.length ? (
          <div class="ts-summary-box">
            <p
              class={`ts-summary-text ${isCjkText(slide.summaryNote) ? "ts-cjk-body" : ""}`.trim()}
            >
              {slide.summaryNote}
            </p>
          </div>
        ) : null}
        {slide.takeaways.length ? (
          <div
            class={`ts-takeaway-grid ts-grid-mode--${grid.mode}`.trim()}
            style={{
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {slide.takeaways.map((text, idx) => {
              const showExpand =
                visualWidth(text) > (grid.columns >= 3 ? 320 : 540);
              return (
                <div key={idx} class="ts-takeaway-card">
                  <div class="ts-takeaway-idx">
                    {padTwo(slide.startIndex + idx + 1)}
                  </div>
                  <div class="ts-takeaway-body">
                    <p
                      class={`ts-takeaway-text ${clampLimit} ${isCjkText(text) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {text}
                    </p>
                    {showExpand ? (
                      <ExpandDetailButton
                        title={`${t("synthesis-key-takeaways")} ${padTwo(slide.startIndex + idx + 1)}`}
                        body={text}
                        t={t}
                        onExpandText={props.onExpandText}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
}

function DividerSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "divider" }>;
  t: ReaderText;
  onJumpToSlide: (slideId: string) => void;
}) {
  const { slide, t } = props;
  const heading =
    slide.partKey === "landscape"
      ? t("synthesis-slides-part-landscape")
      : t("synthesis-slides-part-synthesis");
  const cjk = isCjkText(heading);
  return (
    <div class="ts-divider-wrap">
      <div class="ts-divider-part">{`PART ${slide.partNumber}`}</div>
      <div class="ts-divider-rule" aria-hidden="true" />
      <h2 class={`ts-divider-title ${cjk ? "ts-cjk" : ""}`.trim()}>
        {heading}
      </h2>
      {slide.subtitle ? (
        <p class="ts-divider-sub ts-clamp-2">{slide.subtitle}</p>
      ) : null}
      {slide.jumps.length ? (
        <div class="ts-divider-items">
          {slide.jumps.map((jump) => (
            <button
              key={jump.slideId}
              type="button"
              class="ts-divider-pill"
              onClick={(event) => {
                event.stopPropagation();
                props.onJumpToSlide(jump.slideId);
              }}
            >
              <span class="ts-clamp-1">{jump.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function TaxonomySlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "taxonomy" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
  onLayoutChange: () => void;
}) {
  const { slide, detail, t } = props;
  const [axisIndex, setAxisIndex] = useState(0);
  const safeAxisIdx = Math.min(axisIndex, Math.max(0, slide.axes.length - 1));
  const activeAxis = slide.axes[safeAxisIdx] || slide.axes[0];
  const nodes = activeAxis?.nodes || [];
  const startIndex = activeAxis?.startIndex || 0;

  const avgNodeWeight = averageWeight(
    nodes,
    (node) =>
      visualWidth(node.title) +
      visualWidth(node.problem) +
      visualWidth(node.mechanism || node.description) +
      visualWidth(node.strengths[0] || "") * 0.7 +
      visualWidth(node.limitations[0] || "") * 0.7,
  );
  const grid = solveCardGrid(nodes.length, avgNodeWeight, "lanes");
  const axisLabels = slide.axes.map((axis) =>
    taxonomyAxisLabel(t, axis.axisType),
  );
  const switcherUnits = axisLabels.reduce(
    (sum, label) => sum + visualWidth(label) + 4,
    0,
  );

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-taxonomy")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-taxonomy")
        }
        title={slide.title}
        lead={slide.lead}
        t={t}
        onExpandText={props.onExpandText}
        rightSlotUnits={switcherUnits}
        rightSlot={
          slide.axes.length > 1 ? (
            <div class="ts-slide-switch" role="tablist">
              {slide.axes.map((axis, idx) => (
                <button
                  key={axis.axisType || idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeAxisIdx ? "true" : "false"}
                  class={`ts-slide-switch-btn ${idx === safeAxisIdx ? "is-active" : ""}`.trim()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setAxisIndex(idx);
                    props.onLayoutChange();
                  }}
                >
                  {axisLabels[idx]}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <div class="ts-body" data-density={grid.density}>
        {nodes.length === 1 ? (
          (() => {
            const node = nodes[0];
            const fullDetail = [
              node.problem
                ? `${t("synthesis-detail-problem")}: ${node.problem}`
                : "",
              node.mechanism
                ? `${t("synthesis-detail-mechanism")}: ${node.mechanism}`
                : node.description || "",
              node.strengths.length
                ? `${t("synthesis-detail-strengths")}: ${node.strengths.join("; ")}`
                : "",
              node.limitations.length
                ? `${t("synthesis-detail-limitations")}: ${node.limitations.join("; ")}`
                : "",
            ]
              .filter(Boolean)
              .join("\n\n");
            const showExpand = visualWidth(fullDetail) > 760;
            return (
              <article class="ts-tax-single-card">
                <div class="ts-tax-single-head">
                  <div class="ts-tax-single-title-group">
                    <span class="ts-tax-col-num">{padTwo(startIndex + 1)}</span>
                    <h3 class="ts-tax-single-title ts-clamp-2">{node.title}</h3>
                  </div>
                  <div class="ts-kicker-row">
                    {node.maturity ? (
                      <SlideTag
                        text={maybeLocalizedValue(t, node.maturity)}
                        tone={toneFor(node.maturity)}
                      />
                    ) : null}
                    {showExpand ? (
                      <ExpandDetailButton
                        title={node.title}
                        body={fullDetail}
                        t={t}
                        onExpandText={props.onExpandText}
                      />
                    ) : null}
                  </div>
                </div>
                <div class="ts-tax-single-body">
                  <div class="ts-tax-single-left">
                    {node.problem ? (
                      <div class="ts-tax-kv-block">
                        <div class="ts-tax-kv-label">
                          {t("synthesis-detail-problem")}
                        </div>
                        <p
                          class={`ts-tax-kv-text ts-clamp-5 ${isCjkText(node.problem) ? "ts-cjk-body" : ""}`.trim()}
                        >
                          {node.problem}
                        </p>
                      </div>
                    ) : null}
                    {node.mechanism ? (
                      <div class="ts-tax-kv-block">
                        <div class="ts-tax-kv-label">
                          {t("synthesis-detail-mechanism")}
                        </div>
                        <p
                          class={`ts-tax-kv-text ts-clamp-6 ${isCjkText(node.mechanism) ? "ts-cjk-body" : ""}`.trim()}
                        >
                          {node.mechanism}
                        </p>
                      </div>
                    ) : node.description ? (
                      <p
                        class={`ts-tax-kv-text ts-clamp-7 ${isCjkText(node.description) ? "ts-cjk-body" : ""}`.trim()}
                      >
                        {node.description}
                      </p>
                    ) : null}
                  </div>
                  <div class="ts-tax-single-right">
                    {node.strengths.length || node.limitations.length ? (
                      <div class="ts-tax-single-tradeoff">
                        {node.strengths.slice(0, 2).map((item, sIdx) => (
                          <div
                            key={`pro-${sIdx}`}
                            class={`ts-tax-pro ts-clamp-3 ${isCjkText(item) ? "ts-cjk-body" : ""}`.trim()}
                          >
                            {`+ ${item}`}
                          </div>
                        ))}
                        {node.limitations.slice(0, 2).map((item, lIdx) => (
                          <div
                            key={`con-${lIdx}`}
                            class={`ts-tax-con ts-clamp-3 ${isCjkText(item) ? "ts-cjk-body" : ""}`.trim()}
                          >
                            {`− ${item}`}
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {node.sourceRefs.length ? (
                      <div class="ts-tax-papers">
                        <PaperPills
                          detail={detail}
                          refs={node.sourceRefs}
                          maxVisible={5}
                          t={t}
                          onOpenDigest={props.onOpenDigest}
                          onOpenEvidence={props.onOpenEvidence}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })()
        ) : (
          <div
            class={`ts-tax-lanes ts-tax-lanes--${grid.mode}`.trim()}
            style={{
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {nodes.map((node, idx) => {
              const bodyText = node.mechanism || node.description;
              const combinedW =
                visualWidth(node.problem) +
                visualWidth(bodyText) +
                visualWidth(node.strengths[0] || "") +
                visualWidth(node.limitations[0] || "");
              const fullDetail = [
                node.problem
                  ? `${t("synthesis-detail-problem")}: ${node.problem}`
                  : "",
                bodyText
                  ? `${t("synthesis-detail-mechanism")}: ${bodyText}`
                  : "",
                node.strengths.length
                  ? `${t("synthesis-detail-strengths")}: ${node.strengths.join("; ")}`
                  : "",
                node.limitations.length
                  ? `${t("synthesis-detail-limitations")}: ${node.limitations.join("; ")}`
                  : "",
              ]
                .filter(Boolean)
                .join("\n\n");
              const showExpand = combinedW > (grid.columns === 2 ? 420 : 280);
              return (
                <article key={node.title || idx} class="ts-tax-col">
                  <div class="ts-tax-col-top">
                    <span class="ts-tax-col-num">
                      {padTwo(startIndex + idx + 1)}
                    </span>
                    <div class="ts-tax-col-badges">
                      {node.maturity ? (
                        <SlideTag
                          text={maybeLocalizedValue(t, node.maturity)}
                          tone={toneFor(node.maturity)}
                        />
                      ) : null}
                      {showExpand ? (
                        <ExpandDetailButton
                          title={node.title}
                          body={fullDetail}
                          t={t}
                          onExpandText={props.onExpandText}
                        />
                      ) : null}
                    </div>
                  </div>
                  <h3 class="ts-tax-col-title ts-clamp-2">{node.title}</h3>
                  <div class="ts-tax-kv">
                    {node.problem ? (
                      <div>
                        <div class="ts-tax-kv-label">
                          {t("synthesis-detail-problem")}
                        </div>
                        <p
                          class={`ts-tax-kv-text ts-clamp-3 ${isCjkText(node.problem) ? "ts-cjk-body" : ""}`.trim()}
                        >
                          {node.problem}
                        </p>
                      </div>
                    ) : null}
                    {node.mechanism ? (
                      <div>
                        <div class="ts-tax-kv-label">
                          {t("synthesis-detail-mechanism")}
                        </div>
                        <p
                          class={`ts-tax-kv-text ts-clamp-4 ${isCjkText(node.mechanism) ? "ts-cjk-body" : ""}`.trim()}
                        >
                          {node.mechanism}
                        </p>
                      </div>
                    ) : node.description ? (
                      <p
                        class={`ts-tax-kv-text ts-clamp-4 ${isCjkText(node.description) ? "ts-cjk-body" : ""}`.trim()}
                      >
                        {node.description}
                      </p>
                    ) : null}
                  </div>
                  {node.strengths.length || node.limitations.length ? (
                    <div class="ts-tax-tradeoff">
                      {node.strengths[0] ? (
                        <div class="ts-tax-pro ts-clamp-2">{`+ ${node.strengths[0]}`}</div>
                      ) : null}
                      {node.limitations[0] ? (
                        <div class="ts-tax-con ts-clamp-2">{`− ${node.limitations[0]}`}</div>
                      ) : null}
                    </div>
                  ) : null}
                  {node.sourceRefs.length ? (
                    <div class="ts-tax-papers">
                      <PaperPills
                        detail={detail}
                        refs={node.sourceRefs}
                        maxVisible={grid.columns <= 2 ? 3 : 2}
                        t={t}
                        onOpenDigest={props.onOpenDigest}
                        onOpenEvidence={props.onOpenEvidence}
                      />
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

function TimelineSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "timeline" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const phaseCols = Math.max(1, Math.min(4, slide.phases.length));
  const avgPhaseWeight = averageWeight(
    slide.phases,
    (p) => visualWidth(p.name) + visualWidth(p.description),
  );
  const density: SlideDensity = solveDensity(avgPhaseWeight, 150);

  if (slide.variant === "chart") {
    return (
      <>
        <SlideHeader
          kicker={
            slide.totalPages > 1
              ? `${t("synthesis-slides-yearly-distribution")} · ${slide.pageIndex + 1}/${slide.totalPages}`
              : t("synthesis-slides-yearly-distribution")
          }
          title={slide.title}
          lead={slide.lead}
          t={t}
          onExpandText={props.onExpandText}
        />
        <div class="ts-body" data-density="spacious">
          <div class="ts-chart-page-layout">
            <div class="ts-chart-summary-strip">
              <div class="ts-chart-stat">
                <span class="ts-chart-stat-lbl">
                  {t("synthesis-stat-time-span")}
                </span>
                <span class="ts-chart-stat-val">{slide.timeSpan}</span>
              </div>
              <div class="ts-chart-stat">
                <span class="ts-chart-stat-lbl">
                  {t("synthesis-stat-papers")}
                </span>
                <span class="ts-chart-stat-val">
                  {String(slide.totalDatedPapers || detail.evidence.length)}
                </span>
              </div>
              <div class="ts-chart-stat">
                <span class="ts-chart-stat-lbl">
                  {t("synthesis-slides-yearly-distribution")}
                </span>
                <span class="ts-chart-stat-val">{slide.peakYearLabel}</span>
              </div>
            </div>
            <div class="ts-chart-panel ts-chart-panel--full">
              <div class="ts-chart-head">
                <strong>{t("synthesis-slides-yearly-distribution")}</strong>
                <span class="ts-mono">
                  {t("synthesis-topic-paper-count", {
                    count: detail.evidence.length,
                  })}
                </span>
              </div>
              <div
                class="ts-vbar-chart ts-vbar-chart--full"
                style={{
                  gridTemplateColumns: `repeat(${slide.yearBars.length}, minmax(0, 1fr))`,
                }}
              >
                {slide.yearBars.map((bar) => (
                  <div key={bar.label} class="ts-vbar-col">
                    <span
                      class={`ts-vbar-val ${bar.count === 0 ? "is-zero" : ""}`.trim()}
                    >
                      {bar.count}
                    </span>
                    <div class="ts-vbar-track ts-vbar-track--full">
                      <div
                        class={`ts-vbar-fill ${bar.isPeak ? "is-peak" : ""}`.trim()}
                        style={{
                          height: `${Math.round((bar.count / slide.maxBarCount) * 100)}%`,
                        }}
                      />
                    </div>
                    <span class="ts-vbar-lbl">{bar.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  const hasChart = slide.variant === "combined" && slide.yearBars.length >= 2;

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-slides-evolution-roadmap")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-slides-evolution-roadmap")
        }
        title={slide.title}
        lead={slide.lead}
        t={t}
        onExpandText={props.onExpandText}
      />
      <div class="ts-body" data-density={density}>
        <div
          class={`ts-tl-layout ${hasChart ? "" : "ts-tl-layout-nochart"}`.trim()}
        >
          {slide.phases.length ? (
            <div
              class={`ts-tl-phases ${phaseCols === 1 ? "ts-tl-phases--single" : ""}`.trim()}
              style={{
                gridTemplateColumns: `repeat(${phaseCols}, minmax(0, 1fr))`,
              }}
            >
              {slide.phases.map((phase, idx) => (
                <article key={idx} class="ts-tl-phase-card">
                  <div class="ts-tl-phase-yr">{phase.yearRange}</div>
                  <h3 class="ts-tl-phase-name ts-clamp-2">{phase.name}</h3>
                  {phase.description ? (
                    <p
                      class={`ts-tl-phase-desc ${hasChart ? "ts-clamp-4" : "ts-clamp-7"} ${isCjkText(phase.description) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {phase.description}
                    </p>
                  ) : null}
                  {phase.sourceRefs.length ? (
                    <div class="ts-tl-phase-chips">
                      <PaperPills
                        detail={detail}
                        refs={phase.sourceRefs}
                        maxVisible={phaseCols <= 2 ? 3 : 2}
                        t={t}
                        onOpenDigest={props.onOpenDigest}
                        onOpenEvidence={props.onOpenEvidence}
                      />
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : null}

          {hasChart ? (
            <div class="ts-chart-panel">
              <div class="ts-chart-head">
                <strong>{t("synthesis-slides-yearly-distribution")}</strong>
                <span class="ts-mono">
                  {t("synthesis-topic-paper-count", {
                    count: detail.evidence.length,
                  })}
                </span>
              </div>
              <div
                class="ts-vbar-chart"
                style={{
                  gridTemplateColumns: `repeat(${slide.yearBars.length}, minmax(0, 1fr))`,
                }}
              >
                {slide.yearBars.map((bar) => (
                  <div key={bar.label} class="ts-vbar-col">
                    <span
                      class={`ts-vbar-val ${bar.count === 0 ? "is-zero" : ""}`.trim()}
                    >
                      {bar.count}
                    </span>
                    <div class="ts-vbar-track">
                      <div
                        class={`ts-vbar-fill ${bar.isPeak ? "is-peak" : ""}`.trim()}
                        style={{
                          height: `${Math.round((bar.count / slide.maxBarCount) * 100)}%`,
                        }}
                      />
                    </div>
                    <span class="ts-vbar-lbl">{bar.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function ClaimSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "claim" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const { claim, layout, fullStatement } = slide;
  const rows = resolveSlideEvidenceRows(detail, claim.sourceRefs);
  const scopeText = [claim.scope, claim.applicability]
    .filter(Boolean)
    .join(" · ");
  const visibleLimit = Math.max(1, Math.min(3, layout.visibleEvidenceLimit));
  const fullClaimDetail = [
    claim.text,
    claim.rationale,
    scopeText
      ? `${t("synthesis-slides-scope-applicability")}: ${scopeText}`
      : "",
    claim.limitations
      ? `${t("synthesis-detail-limitations")}: ${claim.limitations}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const showExpandClaim =
    visualWidth(claim.rationale) > (fullStatement ? 240 : 380) ||
    visualWidth(claim.limitations || "") > 180 ||
    visualWidth(scopeText) > 180;

  return (
    <>
      <SlideHeader
        kicker={`${t("synthesis-topic-tab-claims")} ${claim.id || padTwo(slide.claimIndex + 1)} · ${slide.claimIndex + 1}/${slide.claimTotal}`}
        title={slide.title}
        badge={
          claim.strength
            ? {
                text: maybeLocalizedValue(t, claim.strength),
                tone: toneFor(claim.strength),
              }
            : undefined
        }
      />
      <div class="ts-body" data-density={layout.density}>
        {layout.mode === "single" || rows.length === 0 ? (
          <div class="ts-claim-single">
            {fullStatement ? (
              <div class="ts-claim-statement-box">
                <p
                  class={`ts-claim-statement ${isCjkText(fullStatement) ? "ts-cjk-body" : ""}`.trim()}
                >
                  {fullStatement}
                </p>
              </div>
            ) : null}
            {claim.rationale ? (
              <p
                class={`ts-claim-analysis ts-clamp-7 ${isCjkText(claim.rationale) ? "ts-cjk-body" : ""}`.trim()}
              >
                {claim.rationale}
              </p>
            ) : null}
            {showExpandClaim ? (
              <div class="ts-inline-actions">
                <ExpandDetailButton
                  title={slide.title}
                  body={fullClaimDetail}
                  t={t}
                  onExpandText={props.onExpandText}
                />
              </div>
            ) : null}
            <div class="ts-claim-meta-row">
              {scopeText ? (
                <div class="ts-scope-strip">
                  <div class="ts-scope-lbl">
                    {t("synthesis-slides-scope-applicability")}
                  </div>
                  <div class="ts-scope-txt ts-clamp-3">{scopeText}</div>
                </div>
              ) : null}
              {claim.limitations ? (
                <div class="ts-caveat-strip">
                  <div class="ts-caveat-lbl">
                    {t("synthesis-detail-limitations")}
                  </div>
                  <div class="ts-caveat-txt ts-clamp-3">
                    {claim.limitations}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div
            class="ts-claim-split"
            style={{ gridTemplateColumns: layout.splitColumns }}
          >
            <div class="ts-claim-left">
              {fullStatement ? (
                <div class="ts-claim-statement-box">
                  <p
                    class={`ts-claim-statement ts-clamp-3 ${isCjkText(fullStatement) ? "ts-cjk-body" : ""}`.trim()}
                  >
                    {fullStatement}
                  </p>
                </div>
              ) : null}
              {claim.rationale ? (
                <p
                  class={`ts-claim-analysis ${fullStatement ? "ts-clamp-4" : "ts-clamp-6"} ${isCjkText(claim.rationale) ? "ts-cjk-body" : ""}`.trim()}
                >
                  {claim.rationale}
                </p>
              ) : null}
              {showExpandClaim ? (
                <div class="ts-inline-actions">
                  <ExpandDetailButton
                    title={slide.title}
                    body={fullClaimDetail}
                    t={t}
                    onExpandText={props.onExpandText}
                  />
                </div>
              ) : null}
              <div class="ts-claim-left-meta">
                {scopeText ? (
                  <div class="ts-scope-strip">
                    <div class="ts-scope-lbl">
                      {t("synthesis-slides-scope-applicability")}
                    </div>
                    <div class="ts-scope-txt ts-clamp-2">{scopeText}</div>
                  </div>
                ) : null}
                {claim.limitations ? (
                  <div class="ts-caveat-strip">
                    <div class="ts-caveat-lbl">
                      {t("synthesis-detail-limitations")}
                    </div>
                    <div class="ts-caveat-txt ts-clamp-2">
                      {claim.limitations}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <div class="ts-claim-right">
              <div class="ts-claim-right-head">
                <span class="ts-kicker">
                  {t("synthesis-slides-supporting-evidence")}
                </span>
                <span class="ts-mono ts-claim-count">
                  {t("synthesis-topic-paper-count", { count: rows.length })}
                </span>
              </div>
              <div
                class={`ts-anchor-stack ${visibleLimit >= 3 ? "ts-anchor-stack--three" : ""}`.trim()}
              >
                {rows.slice(0, visibleLimit).map((row) => (
                  <button
                    key={row.id || row.index}
                    type="button"
                    class="ts-anchor-card"
                    onClick={(event) => {
                      event.stopPropagation();
                      props.onOpenDigest(row);
                    }}
                  >
                    <div class="ts-domain-card-top">
                      <span class="ts-tag blue">{row.code}</span>
                      {row.yearText ? (
                        <span class="ts-mono ts-card-year">{row.yearText}</span>
                      ) : null}
                    </div>
                    <div class="ts-anchor-title ts-clamp-2">{row.title}</div>
                    {row.summary ? (
                      <p
                        class={`ts-anchor-desc ${visibleLimit >= 3 ? "ts-clamp-2" : "ts-clamp-3"}`.trim()}
                      >
                        {row.summary}
                      </p>
                    ) : null}
                  </button>
                ))}
              </div>
              {rows.length > visibleLimit ? (
                <button
                  type="button"
                  class="ts-ev-all-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenEvidence();
                  }}
                >
                  <span>
                    {t("synthesis-slides-current-slide-papers", {
                      count: rows.length,
                    })}
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ImprovementsSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "improvements" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const avgWeight = averageWeight(
    slide.dimensions,
    (dim) =>
      visualWidth(dim.title) +
      visualWidth(dim.analysis) +
      visualWidth(dim.trajectory) * 0.7,
  );
  const grid = solveCardGrid(slide.dimensions.length, avgWeight, "cards");

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-improvement-dimensions")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-improvement-dimensions")
        }
        title={slide.title}
        lead={slide.lead}
        t={t}
        onExpandText={props.onExpandText}
      />
      <div class="ts-body" data-density={grid.density}>
        <div
          class={`ts-quad-grid ts-grid-mode--${grid.mode}`.trim()}
          style={{
            gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
          }}
        >
          {slide.dimensions.map((dimension, idx) => {
            const fullDetail = [dimension.analysis, dimension.trajectory]
              .filter(Boolean)
              .join("\n\n");
            const showExpand =
              visualWidth(dimension.analysis) >
              (grid.columns === 1 ? 650 : grid.columns === 2 ? 360 : 240);
            return (
              <article key={dimension.title || idx} class="ts-quad-card">
                <div class="ts-quad-head">
                  <h3 class="ts-quad-title ts-clamp-2">{dimension.title}</h3>
                  <span class="ts-quad-num">
                    {padTwo(slide.startIndex + idx + 1)}
                  </span>
                </div>
                {dimension.analysis ? (
                  <p
                    class={`ts-quad-desc ${grid.columns === 1 ? "ts-clamp-9" : grid.columns === 2 ? "ts-clamp-7" : "ts-clamp-6"} ${isCjkText(dimension.analysis) ? "ts-cjk-body" : ""}`.trim()}
                  >
                    {dimension.analysis}
                  </p>
                ) : null}
                {dimension.trajectory ? (
                  <p
                    class={`ts-quad-traj ts-clamp-2 ${isCjkText(dimension.trajectory) ? "ts-cjk-body" : ""}`.trim()}
                  >
                    {dimension.trajectory}
                  </p>
                ) : null}
                {showExpand ? (
                  <div class="ts-inline-actions">
                    <ExpandDetailButton
                      title={dimension.title}
                      body={fullDetail}
                      t={t}
                      onExpandText={props.onExpandText}
                    />
                  </div>
                ) : null}
                {dimension.sourceRefs.length ? (
                  <div class="ts-quad-foot">
                    <PaperPills
                      detail={detail}
                      refs={dimension.sourceRefs}
                      maxVisible={grid.columns <= 2 ? 3 : 2}
                      t={t}
                      onOpenDigest={props.onOpenDigest}
                      onOpenEvidence={props.onOpenEvidence}
                    />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}

function MatrixSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "matrix" }>;
  t: ReaderText;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, t } = props;
  const density: SlideDensity =
    slide.table.rows.length <= 3 ? "spacious" : "normal";

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-compare")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-compare")
        }
        title={slide.title}
        lead={slide.lead}
        t={t}
        onExpandText={props.onExpandText}
      />
      <div class="ts-body" data-density={density}>
        <div class="ts-table-wrap">
          <table class="ts-table">
            <thead>
              <tr>
                {slide.table.headers.map((header, idx) => (
                  <th key={idx}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slide.table.rows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  class={row.highlight ? "ts-row-inflection" : ""}
                >
                  {row.cells.map((cell, cellIndex) => (
                    <td key={cellIndex}>
                      <div class="ts-clamp-2">{cell}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {slide.table.description ? (
          <p class="ts-table-footnote ts-clamp-2">{slide.table.description}</p>
        ) : null}
      </div>
    </>
  );
}

function DebatesSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "debates" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const avgWeight = averageWeight(
    slide.debates,
    (debate) => visualWidth(debate.title) + visualWidth(debate.text),
  );
  const grid = solveCardGrid(slide.debates.length, avgWeight, "list");

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-debates")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-debates")
        }
        title={slide.title}
      />
      <div class="ts-body" data-density={grid.density}>
        <div
          class={`ts-debate-stack ts-debate-stack--${grid.mode}`.trim()}
          style={{
            gridTemplateRows: `repeat(${Math.max(1, slide.debates.length)}, minmax(0, 1fr))`,
          }}
        >
          {slide.debates.map((debate, idx) => {
            const showExpand =
              visualWidth(debate.text) >
              (slide.debates.length === 1 ? 650 : 320);
            return (
              <article key={debate.title || idx} class="ts-debate-row">
                <div class="ts-debate-q">
                  <div class="ts-kicker-row">
                    <span class="ts-quad-num">
                      {`D${padTwo(slide.startIndex + idx + 1)}`}
                    </span>
                    {debate.type ? (
                      <SlideTag
                        text={maybeLocalizedValue(t, debate.type)}
                        tone="purple"
                      />
                    ) : null}
                  </div>
                  <h3 class="ts-debate-q-title ts-clamp-3">{debate.title}</h3>
                </div>
                <div class="ts-debate-arrow" aria-hidden="true">
                  →
                </div>
                <div class="ts-debate-a">
                  <div class="ts-debate-a-head">
                    <span class="ts-tax-kv-label">
                      {t("synthesis-slides-current-judgment")}
                    </span>
                    {showExpand ? (
                      <ExpandDetailButton
                        title={debate.title}
                        body={debate.text}
                        t={t}
                        onExpandText={props.onExpandText}
                      />
                    ) : null}
                  </div>
                  <p
                    class={`ts-debate-a-text ${slide.debates.length === 1 ? "ts-clamp-9" : "ts-clamp-4"} ${isCjkText(debate.text) ? "ts-cjk-body" : ""}`.trim()}
                  >
                    {debate.text}
                  </p>
                  {debate.sourceRefs.length ? (
                    <PaperPills
                      detail={detail}
                      refs={debate.sourceRefs}
                      maxVisible={3}
                      t={t}
                      onOpenDigest={props.onOpenDigest}
                      onOpenEvidence={props.onOpenEvidence}
                    />
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}

function FutureSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "future" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;
  const avgWeight = averageWeight(
    slide.directions,
    (dir) =>
      visualWidth(dir.title) +
      visualWidth(dir.limitation || dir.rationale) +
      visualWidth(dir.future),
  );
  const grid = solveCardGrid(slide.directions.length, avgWeight, "bridges");

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-future-directions")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-future-directions")
        }
        title={slide.title}
      />
      <div class="ts-body" data-density={grid.density}>
        <div
          class={`ts-future-grid ts-future-grid--${grid.mode}`.trim()}
          style={{
            gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
          }}
        >
          {slide.directions.map((dir, idx) => {
            const leftText = dir.limitation || dir.rationale || "-";
            const rightText = dir.future || dir.title;
            const limit = slide.directions.length === 1 ? 520 : 220;
            const showExpand =
              visualWidth(leftText) > limit || visualWidth(rightText) > limit;
            const fullDetail = [
              `${t("synthesis-current-limitation")}: ${leftText}`,
              `${t("synthesis-future-direction")}: ${rightText}`,
              dir.rationale && dir.limitation
                ? `${t("synthesis-rationale")}: ${dir.rationale}`
                : "",
            ]
              .filter(Boolean)
              .join("\n\n");
            return (
              <article key={dir.title || idx} class="ts-bridge-card">
                <div class="ts-bridge-top">
                  <h3 class="ts-bridge-title ts-clamp-2">{dir.title}</h3>
                  <div class="ts-kicker-row">
                    {dir.directionType ? (
                      <SlideTag
                        text={maybeLocalizedValue(t, dir.directionType)}
                        tone="blue"
                      />
                    ) : null}
                    {showExpand ? (
                      <ExpandDetailButton
                        title={dir.title}
                        body={fullDetail}
                        t={t}
                        onExpandText={props.onExpandText}
                      />
                    ) : null}
                  </div>
                </div>
                <div class="ts-bridge-flow">
                  <div class="ts-bridge-box">
                    <span class="ts-bridge-box-lbl">
                      {t("synthesis-current-limitation")}
                    </span>
                    <p
                      class={`ts-bridge-box-txt ${slide.directions.length === 1 ? "ts-clamp-8" : "ts-clamp-3"} ${isCjkText(leftText) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {leftText}
                    </p>
                  </div>
                  <div class="ts-bridge-mid" aria-hidden="true">
                    →
                  </div>
                  <div class="ts-bridge-box ts-target">
                    <span class="ts-bridge-box-lbl">
                      {t("synthesis-future-direction")}
                    </span>
                    <p
                      class={`ts-bridge-box-txt ${slide.directions.length === 1 ? "ts-clamp-8" : "ts-clamp-3"} ${isCjkText(rightText) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {rightText}
                    </p>
                  </div>
                </div>
                {dir.sourceRefs.length ? (
                  <PaperPills
                    detail={detail}
                    refs={dir.sourceRefs}
                    maxVisible={4}
                    t={t}
                    onOpenDigest={props.onOpenDigest}
                    onOpenEvidence={props.onOpenEvidence}
                  />
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}

function OutlineSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "outline" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onOpenEvidence: () => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
  onLayoutChange: () => void;
}) {
  const { slide, detail, t } = props;
  const recommendedIdx = Math.max(
    0,
    slide.strategies.findIndex((entry) => entry.strategy.recommended),
  );
  const [strategyIdx, setStrategyIdx] = useState(recommendedIdx);
  const safeIdx = Math.min(
    strategyIdx,
    Math.max(0, slide.strategies.length - 1),
  );
  const activePage = slide.strategies[safeIdx] || slide.strategies[0];
  const active = activePage?.strategy;
  const steps = activePage?.steps || [];
  const startIndex = activePage?.startIndex || 0;
  const avgStepWeight = averageWeight(steps, visualWidth);
  const stepGrid = solveCardGrid(steps.length, avgStepWeight, "steps");

  const strategyLabels = slide.strategies.map(
    (entry, idx) =>
      entry.strategy.title ||
      t("synthesis-writing-strategy", { count: idx + 1 }),
  );
  const switcherUnits = strategyLabels.reduce(
    (sum, label) => sum + visualWidth(label) + 4,
    0,
  );
  const activeRawTitle = active?.title || slide.title;
  const activeHeading =
    visualWidth(activeRawTitle) > 90
      ? distillHeadlineAndLead(activeRawTitle, slide.title, 62).headline
      : activeRawTitle;

  const showBanner = Boolean(
    (activePage ? activePage.showBanner : true) &&
    (active?.thesis || slide.importance),
  );
  const showFooterMeta = Boolean(
    activePage?.showFooterMeta &&
    active &&
    (active.bestFor || active.risks || active.sourceRefs.length),
  );

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-review-blueprint")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-review-blueprint")
        }
        title={activeHeading}
        badge={
          active?.recommended
            ? { text: t("synthesis-recommended"), tone: "green" }
            : undefined
        }
        rightSlotUnits={switcherUnits}
        rightSlot={
          slide.strategies.length > 1 ? (
            <div class="ts-slide-switch" role="tablist">
              {slide.strategies.map((entry, idx) => (
                <button
                  key={entry.strategy.id || idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIdx ? "true" : "false"}
                  class={`ts-slide-switch-btn ${idx === safeIdx ? "is-active" : ""}`.trim()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setStrategyIdx(idx);
                    props.onLayoutChange();
                  }}
                >
                  {strategyLabels[idx]}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <div class="ts-body" data-density={stepGrid.density}>
        <div class="ts-outline-layout">
          {showBanner ? (
            <div
              class={`ts-thesis-banner ${!(active?.thesis && (slide.importance || active?.writing)) ? "ts-thesis-banner--single" : ""}`.trim()}
            >
              <div class="ts-thesis-main ts-clamp-2">
                {active?.thesis || slide.importance}
              </div>
              {active?.thesis && slide.importance ? (
                <div class="ts-thesis-why ts-clamp-2">{slide.importance}</div>
              ) : active?.thesis && active?.writing ? (
                <div class="ts-thesis-why ts-clamp-2">{active.writing}</div>
              ) : null}
            </div>
          ) : null}

          {steps.length ? (
            <div
              class={`ts-plan-steps ts-plan-steps--rows-${stepGrid.rows}`.trim()}
              style={{
                gridTemplateColumns: `repeat(${stepGrid.columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${stepGrid.rows}, minmax(0, 1fr))`,
              }}
            >
              {steps.map((step, idx) => (
                <div key={idx} class="ts-plan-step-card">
                  <span class="ts-plan-step-num">
                    {padTwo(startIndex + idx + 1)}
                  </span>
                  <div
                    class={`ts-plan-step-title ${stepGrid.rows === 1 ? "ts-clamp-5" : "ts-clamp-3"}`.trim()}
                  >
                    {step}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {showFooterMeta && active ? (
            <div class="ts-outline-foot-strip">
              <div>
                <div class="ts-outline-meta-lbl is-pro">
                  {t("synthesis-best-for")}
                </div>
                <p class="ts-outline-meta-txt ts-clamp-2">
                  {active.bestFor || "-"}
                </p>
              </div>
              <div>
                <div class="ts-outline-meta-lbl is-con">
                  {t("synthesis-risks")}
                </div>
                <p class="ts-outline-meta-txt ts-clamp-2">
                  {active.risks || "-"}
                </p>
              </div>
              <div>
                <PaperPills
                  detail={detail}
                  refs={active.sourceRefs}
                  maxVisible={2}
                  t={t}
                  onOpenDigest={props.onOpenDigest}
                  onOpenEvidence={props.onOpenEvidence}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function CoverageClosingActions(props: {
  slide: Extract<CompiledTopicSlide, { kind: "coverage" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenOverlay: (overlay: SlidesOverlayKind) => void;
}) {
  const { slide, detail, t } = props;
  return (
    <div class="ts-closing-actions">
      {slide.hasReport ? (
        <button
          type="button"
          class="ts-closing-btn ts-primary"
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenOverlay("report");
          }}
        >
          {t("synthesis-slides-report")}
        </button>
      ) : null}
      {detail.discovery.candidates.length +
        detail.discovery.rejectedCandidates.length >
      0 ? (
        <button
          type="button"
          class="ts-closing-btn"
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenOverlay("candidates");
          }}
        >
          {t("synthesis-slides-candidates", {
            count: slide.candidateCount,
          })}
        </button>
      ) : null}
      <button
        type="button"
        class="ts-closing-btn"
        onClick={(event) => {
          event.stopPropagation();
          props.onOpenOverlay("evidence");
        }}
      >
        {t("synthesis-slides-all-papers", {
          count: detail.evidence.length,
        })}
      </button>
    </div>
  );
}

function CoverageSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "coverage" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenOverlay: (overlay: SlidesOverlayKind) => void;
  onExpandText: (payload: ExpandedTextPayload) => void;
}) {
  const { slide, detail, t } = props;

  const baseKicker =
    slide.variant === "caveats"
      ? t("synthesis-coverage-caveats")
      : slide.variant === "roadmap"
        ? t("synthesis-suggested-collection-directions")
        : t("synthesis-topic-tab-coverage");
  const kicker =
    slide.totalPages > 1
      ? `${baseKicker} · ${slide.pageIndex + 1}/${slide.totalPages}`
      : baseKicker;

  const badge =
    slide.verdict &&
    (slide.variant === "combined" || slide.variant === "diagnosis")
      ? {
          text: maybeLocalizedValue(t, slide.verdict),
          tone: toneFor(slide.verdict),
        }
      : undefined;

  if (slide.variant === "caveats") {
    const avgCav = averageWeight(
      slide.caveats,
      (c) => visualWidth(c.title) + visualWidth(c.body),
    );
    const grid = solveCardGrid(slide.caveats.length, avgCav, "cards");
    return (
      <>
        <SlideHeader kicker={kicker} title={slide.title} />
        <div class="ts-body" data-density={grid.density}>
          <div class="ts-cov-stack-page">
            <div
              class="ts-cov-card-grid"
              style={{
                gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
              }}
            >
              {slide.caveats.map((caveat, idx) => {
                const label = enumLabel(
                  t,
                  "coverage-caveat",
                  caveat.title || caveat.type,
                );
                const showExpand =
                  visualWidth(caveat.body) > (grid.columns <= 2 ? 420 : 280);
                return (
                  <article key={idx} class="ts-caveat-card">
                    <div class="ts-roadmap-top">
                      <span class="ts-caveat-lbl">{label}</span>
                      <span class="ts-quad-num">
                        {padTwo(slide.caveatStartIndex + idx + 1)}
                      </span>
                    </div>
                    {caveat.body ? (
                      <p
                        class={`ts-caveat-card-body ts-clamp-8 ${isCjkText(caveat.body) ? "ts-cjk-body" : ""}`.trim()}
                      >
                        {caveat.body}
                      </p>
                    ) : null}
                    {showExpand ? (
                      <div class="ts-inline-actions">
                        <ExpandDetailButton
                          title={label}
                          body={caveat.body}
                          t={t}
                          onExpandText={props.onExpandText}
                        />
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
            {slide.showClosingActions ? (
              <CoverageClosingActions
                slide={slide}
                detail={detail}
                t={t}
                onOpenOverlay={props.onOpenOverlay}
              />
            ) : null}
          </div>
        </div>
      </>
    );
  }

  if (slide.variant === "roadmap") {
    const avgDir = averageWeight(
      slide.directions,
      (d) => visualWidth(d.title) + visualWidth(d.body),
    );
    const grid = solveCardGrid(slide.directions.length, avgDir, "cards");
    return (
      <>
        <SlideHeader kicker={kicker} title={slide.title} />
        <div class="ts-body" data-density={grid.density}>
          <div class="ts-cov-stack-page">
            <div
              class="ts-cov-card-grid"
              style={{
                gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
              }}
            >
              {slide.directions.map((direction, idx) => {
                const showExpand =
                  visualWidth(direction.body) > (grid.columns <= 2 ? 400 : 260);
                return (
                  <article
                    key={idx}
                    class="ts-roadmap-card ts-roadmap-card--grid"
                  >
                    <div class="ts-roadmap-top">
                      <span class="ts-quad-num">
                        {padTwo(slide.directionStartIndex + idx + 1)}
                      </span>
                      {direction.priority ? (
                        <SlideTag
                          text={enumLabel(t, "priority", direction.priority)}
                          tone={toneFor(direction.priority)}
                        />
                      ) : null}
                    </div>
                    <h3 class="ts-roadmap-title ts-clamp-2">
                      {direction.title}
                    </h3>
                    {direction.body ? (
                      <p
                        class={`ts-roadmap-desc ts-clamp-7 ${isCjkText(direction.body) ? "ts-cjk-body" : ""}`.trim()}
                      >
                        {direction.body}
                      </p>
                    ) : null}
                    {showExpand ? (
                      <div class="ts-inline-actions">
                        <ExpandDetailButton
                          title={direction.title}
                          body={direction.body}
                          t={t}
                          onExpandText={props.onExpandText}
                        />
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
            {slide.showClosingActions ? (
              <CoverageClosingActions
                slide={slide}
                detail={detail}
                t={t}
                onOpenOverlay={props.onOpenOverlay}
              />
            ) : null}
          </div>
        </div>
      </>
    );
  }

  if (slide.variant === "diagnosis") {
    const hasCaveats = slide.caveats.length > 0;
    const summaryWeight =
      visualWidth(slide.showReasonInBody ? slide.reason : "") +
      visualWidth(slide.externalContextSummary);
    const density = solveDensity(summaryWeight, 360);
    const fullDiag = [
      slide.showReasonInBody ? slide.reason : "",
      slide.externalContextSummary
        ? `${t("synthesis-external-literature-context")}: ${slide.externalContextSummary}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const showExpandDiag = summaryWeight > (hasCaveats ? 480 : 950);

    return (
      <>
        <SlideHeader kicker={kicker} title={slide.title} badge={badge} />
        <div class="ts-body" data-density={density}>
          <div
            class={`ts-close-grid ${hasCaveats ? "" : "ts-close-grid--single"}`.trim()}
          >
            <div class="ts-close-left">
              {(slide.showReasonInBody && slide.reason) ||
              slide.externalContextSummary ? (
                <div class="ts-verdict-box ts-verdict-box--grow">
                  {slide.showReasonInBody && slide.reason ? (
                    <p
                      class={`ts-verdict-reason ${hasCaveats ? "ts-clamp-6" : "ts-clamp-10"} ${isCjkText(slide.reason) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {slide.reason}
                    </p>
                  ) : null}
                  {slide.externalContextSummary ? (
                    <div
                      class={`ts-verdict-ext ${slide.showReasonInBody && slide.reason ? "" : "ts-verdict-ext--solo"}`.trim()}
                    >
                      <div class="ts-tax-kv-label">
                        {t("synthesis-external-literature-context")}
                      </div>
                      <p
                        class={`${hasCaveats ? "ts-clamp-5" : "ts-clamp-8"} ${isCjkText(slide.externalContextSummary) ? "ts-cjk-body" : ""}`.trim()}
                      >
                        {slide.externalContextSummary}
                      </p>
                    </div>
                  ) : null}
                  {showExpandDiag ? (
                    <div class="ts-inline-actions">
                      <ExpandDetailButton
                        title={slide.title}
                        body={fullDiag}
                        t={t}
                        onExpandText={props.onExpandText}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {!hasCaveats && slide.showClosingActions ? (
                <CoverageClosingActions
                  slide={slide}
                  detail={detail}
                  t={t}
                  onOpenOverlay={props.onOpenOverlay}
                />
              ) : null}
            </div>

            {hasCaveats ? (
              <div class="ts-close-right">
                <div class="ts-caveat-list-box">
                  <div class="ts-caveat-lbl">
                    {t("synthesis-coverage-caveats")}
                  </div>
                  <div class="ts-caveat-items">
                    {slide.caveats.map((caveat, idx) => (
                      <div key={idx} class="ts-caveat-item ts-clamp-4">
                        <strong>
                          {enumLabel(
                            t,
                            "coverage-caveat",
                            caveat.title || caveat.type,
                          )}
                        </strong>
                        {caveat.body ? ` — ${caveat.body}` : ""}
                      </div>
                    ))}
                  </div>
                </div>
                {slide.showClosingActions ? (
                  <CoverageClosingActions
                    slide={slide}
                    detail={detail}
                    t={t}
                    onOpenOverlay={props.onOpenOverlay}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  // Combined compact coverage slide (fits on one page cleanly at >= 22px)
  const hasLeftContent = Boolean(
    (slide.showReasonInBody && slide.reason) ||
    slide.externalContextSummary ||
    slide.caveats.length,
  );
  return (
    <>
      <SlideHeader kicker={kicker} title={slide.title} badge={badge} />
      <div class="ts-body">
        <div
          class={`ts-close-grid ${hasLeftContent ? "" : "ts-close-grid--single"}`.trim()}
        >
          {hasLeftContent ? (
            <div class="ts-close-left">
              {(slide.showReasonInBody && slide.reason) ||
              slide.externalContextSummary ? (
                <div class="ts-verdict-box">
                  {slide.showReasonInBody && slide.reason ? (
                    <p
                      class={`ts-verdict-reason ts-clamp-4 ${isCjkText(slide.reason) ? "ts-cjk-body" : ""}`.trim()}
                    >
                      {slide.reason}
                    </p>
                  ) : null}
                  {slide.externalContextSummary ? (
                    <div
                      class={`ts-verdict-ext ${slide.showReasonInBody && slide.reason ? "" : "ts-verdict-ext--solo"}`.trim()}
                    >
                      <div class="ts-tax-kv-label">
                        {t("synthesis-external-literature-context")}
                      </div>
                      <p class="ts-clamp-3">{slide.externalContextSummary}</p>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {slide.caveats.length ? (
                <div class="ts-caveat-list-box">
                  <div class="ts-caveat-lbl">
                    {t("synthesis-coverage-caveats")}
                  </div>
                  <div class="ts-caveat-items">
                    {slide.caveats.map((caveat, idx) => (
                      <div key={idx} class="ts-caveat-item ts-clamp-3">
                        <strong>
                          {enumLabel(
                            t,
                            "coverage-caveat",
                            caveat.title || caveat.type,
                          )}
                        </strong>
                        {caveat.body ? ` — ${caveat.body}` : ""}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div class="ts-close-right">
            {slide.directions.length ? (
              <div class="ts-roadmap-list">
                <div class="ts-kicker">
                  {t("synthesis-suggested-collection-directions")}
                </div>
                {slide.directions.map((direction, idx) => (
                  <article key={idx} class="ts-roadmap-card">
                    <div class="ts-roadmap-top">
                      <span class="ts-roadmap-title ts-clamp-1">
                        {direction.title}
                      </span>
                      {direction.priority ? (
                        <SlideTag
                          text={enumLabel(t, "priority", direction.priority)}
                          tone={toneFor(direction.priority)}
                        />
                      ) : null}
                    </div>
                    {direction.body ? (
                      <p class="ts-roadmap-desc ts-clamp-3">{direction.body}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}

            {slide.showClosingActions ? (
              <CoverageClosingActions
                slide={slide}
                detail={detail}
                t={t}
                onOpenOverlay={props.onOpenOverlay}
              />
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Overlays & drawers (outside the 1920x1080 canvas)
// ---------------------------------------------------------------------------

function SlidesExpandedTextModal(props: {
  payload: ExpandedTextPayload;
  t: ReaderText;
  onClose: () => void;
}) {
  return (
    <div
      class="ts-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={props.payload.title}
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section class="ts-modal-card ts-modal-text">
        <header class="ts-modal-head">
          <strong>{props.payload.title}</strong>
          <button type="button" class="ts-chrome-btn" onClick={props.onClose}>
            {props.t("synthesis-action-close")}
          </button>
        </header>
        <div class="ts-expanded-text-body">
          {props.payload.body.split(/\n\n+/).map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>
      </section>
    </div>
  );
}

function SlidesReportOverlay(props: {
  detail: TopicDetailProjection;
  concepts: ReaderConceptsProjection;
  standalone: boolean;
  t: ReaderText;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onClose: () => void;
}) {
  const { detail, concepts, t, standalone } = props;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportEntries = useMemo(
    () => projectReportConceptEntries(concepts, detail.topicId),
    [concepts, detail.topicId],
  );
  const signature = stableRegionSignature([
    detail.report.body,
    detail.report.title,
    detail.title,
    concepts,
    detail.evidence.map((row) => row.digestCandidates),
  ]);
  const hooksRef = useRef({
    t,
    concepts,
    evidence: detail.evidence,
    onOpenDigest: props.onOpenDigest,
    reportTitle: detail.report.title || detail.title,
  });
  hooksRef.current = {
    t,
    concepts,
    evidence: detail.evidence,
    onOpenDigest: props.onOpenDigest,
    reportTitle: detail.report.title || detail.title,
  };

  useEffect(
    () => () => {
      closeConceptBubble();
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const container = hostRef.current;
    if (!container || !detail.report.body) return;
    container.textContent = "";
    const island = renderMarkdownIsland(detail.report.body, {
      variant: "report",
      t: hooksRef.current.t,
      concepts: hooksRef.current.concepts,
      digestRows: hooksRef.current.evidence,
      onOpenDigest: hooksRef.current.onOpenDigest,
      reportTitle: hooksRef.current.reportTitle,
    });
    if (island.outline) {
      const aside = document.createElement("aside");
      aside.className = "ts-report-outline-slot";
      aside.appendChild(island.outline);
      container.appendChild(aside);
    }
    const bodyWrap = document.createElement("div");
    bodyWrap.className = "ts-report-scroll";
    bodyWrap.appendChild(island.body);
    container.appendChild(bodyWrap);
  }, [signature, detail.report.body]);

  const handleCopy = () => {
    if (!detail.report.body) return;
    const setFeedback = (state: "copied" | "failed") => {
      setCopyState(state);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState("idle");
      }, 1800);
    };
    const writeText =
      typeof navigator !== "undefined"
        ? navigator.clipboard?.writeText?.bind(navigator.clipboard)
        : undefined;
    if (!writeText) {
      setFeedback("failed");
      return;
    }
    void writeText(detail.report.body)
      .then(() => setFeedback("copied"))
      .catch(() => setFeedback("failed"));
  };

  return (
    <div
      class="ts-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("synthesis-slides-report")}
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section class="ts-modal-card ts-modal-wide">
        <header class="ts-modal-head">
          <strong>{detail.report.title || t("synthesis-report-title")}</strong>
          <div class="ts-modal-actions">
            <button type="button" class="ts-chrome-btn" onClick={handleCopy}>
              {copyState === "copied"
                ? t("synthesis-action-copied")
                : copyState === "failed"
                  ? t("synthesis-action-copy-failed")
                  : t("synthesis-action-copy-markdown")}
            </button>
            {!standalone ? (
              <button
                type="button"
                class="ts-chrome-btn"
                onClick={() =>
                  props.onAction("hostCommand", {
                    command: "exportTopicSynthesisReport",
                    args: { topicId: detail.topicId },
                  })
                }
              >
                {t("synthesis-action-export")}
              </button>
            ) : null}
            <button type="button" class="ts-chrome-btn" onClick={props.onClose}>
              {t("synthesis-action-close")}
            </button>
          </div>
        </header>
        {reportEntries.length ? (
          <div class="ts-report-concepts-bar">
            <span class="ts-kicker">{t("synthesis-topic-concepts")}</span>
            <div class="ts-chip-row">
              {reportEntries.map((entry) => (
                <button
                  key={entry.conceptId}
                  type="button"
                  class="ts-concept-chip"
                  onMouseEnter={(event) =>
                    showReaderConceptBubble(
                      event.currentTarget as HTMLElement,
                      entry.preview,
                      t,
                    )
                  }
                  onFocus={(event) =>
                    showReaderConceptBubble(
                      event.currentTarget as HTMLElement,
                      entry.preview,
                      t,
                    )
                  }
                  onMouseLeave={() => scheduleReaderConceptBubbleClose()}
                  onBlur={() => scheduleReaderConceptBubbleClose()}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div class="ts-report-body-host" ref={hostRef} />
      </section>
    </div>
  );
}

function SlidesEvidenceDrawer(props: {
  detail: TopicDetailProjection;
  slideRefs: string[];
  t: ReaderText;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
  onClose: () => void;
}) {
  const { detail, slideRefs, t } = props;
  const slideRows = useMemo(
    () => resolveSlideEvidenceRows(detail, slideRefs),
    [detail, slideRefs],
  );
  const [scope, setScope] = useState<"slide" | "all">(
    slideRows.length ? "slide" : "all",
  );
  const [query, setQuery] = useState("");

  useEffect(() => {
    setScope(slideRows.length ? "slide" : "all");
  }, [slideRows.length, slideRefs.join(",")]);

  const baseRows =
    scope === "slide" && slideRows.length ? slideRows : detail.evidence;
  const trimmed = query.trim().toLowerCase();
  const visibleRows = trimmed
    ? baseRows.filter((row) =>
        `${row.title} ${row.code} ${row.yearText} ${row.summary} ${row.refKey}`
          .toLowerCase()
          .includes(trimmed),
      )
    : baseRows;

  return (
    <div
      class="ts-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("synthesis-evidence-explorer")}
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <aside class="ts-drawer-panel">
        <header class="ts-drawer-head">
          <strong>{t("synthesis-evidence-explorer")}</strong>
          <button type="button" class="ts-chrome-btn" onClick={props.onClose}>
            {t("synthesis-action-close")}
          </button>
        </header>
        <div class="ts-drawer-controls">
          <div class="ts-drawer-tabs" role="tablist">
            {slideRows.length ? (
              <button
                type="button"
                role="tab"
                aria-selected={scope === "slide" ? "true" : "false"}
                class={`ts-drawer-tab ${scope === "slide" ? "is-active" : ""}`.trim()}
                onClick={() => setScope("slide")}
              >
                {t("synthesis-slides-current-slide-papers", {
                  count: slideRows.length,
                })}
              </button>
            ) : null}
            <button
              type="button"
              role="tab"
              aria-selected={
                scope === "all" || !slideRows.length ? "true" : "false"
              }
              class={`ts-drawer-tab ${scope === "all" || !slideRows.length ? "is-active" : ""}`.trim()}
              onClick={() => setScope("all")}
            >
              {t("synthesis-slides-all-papers", {
                count: detail.evidence.length,
              })}
            </button>
          </div>
          <input
            type="search"
            class="ts-drawer-search"
            value={query}
            placeholder={t("synthesis-search-references")}
            onInput={(event) =>
              setQuery((event.currentTarget as HTMLInputElement).value)
            }
          />
        </div>
        <div class="ts-drawer-list">
          {visibleRows.length ? (
            visibleRows.map((row) => (
              <button
                key={row.id || row.index}
                type="button"
                class="ts-drawer-paper-card"
                onClick={() => props.onOpenDigest(row)}
              >
                <div class="ts-drawer-paper-top">
                  <span class="ts-tag blue">{row.code}</span>
                  {row.yearText ? (
                    <span class="ts-mono ts-muted">{row.yearText}</span>
                  ) : null}
                </div>
                <div class="ts-drawer-paper-title">{row.title}</div>
                {row.summary ? (
                  <p class="ts-drawer-paper-summary ts-clamp-3">
                    {row.summary}
                  </p>
                ) : null}
              </button>
            ))
          ) : (
            <div class="ts-drawer-empty">
              {t("synthesis-empty-matching-references")}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function SlidesCandidatesDrawer(props: {
  detail: TopicDetailProjection;
  standalone: boolean;
  pendingCommands: string[];
  t: ReaderText;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const { detail, standalone, pendingCommands, t } = props;
  const renderCandidate = (candidate: ReaderDiscoveryCandidate) => {
    const command =
      candidate.status === "open"
        ? "rejectTopicDiscoveryHint"
        : "restoreTopicDiscoveryHint";
    const pending = pendingCommands.includes(command);
    return (
      <div key={candidate.hintId} class="ts-candidate-card">
        <div class="ts-candidate-main">
          <strong>{candidate.title || candidate.literatureItemId}</strong>
          <div class="ts-chip-row">
            {candidate.method ? (
              <SlideTag text={candidate.method} tone="blue" />
            ) : null}
            {candidate.score !== undefined ? (
              <SlideTag
                text={`${Math.round(candidate.score * 100)}%`}
                tone="green"
              />
            ) : null}
          </div>
          {candidate.reasons.length ? (
            <p class="ts-drawer-paper-summary">
              {candidate.reasons.join(" · ")}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          class="ts-chrome-btn"
          disabled={standalone || pending}
          onClick={() =>
            props.onAction("hostCommand", {
              command,
              args: { hintId: candidate.hintId },
            })
          }
        >
          {t(
            candidate.status === "open"
              ? "synthesis-action-reject"
              : "synthesis-action-restore",
          )}
        </button>
      </div>
    );
  };

  return (
    <div
      class="ts-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("synthesis-column-discovery")}
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <aside class="ts-drawer-panel">
        <header class="ts-drawer-head">
          <strong>
            {t("synthesis-discovery-candidates", {
              count: detail.discovery.candidateCount,
            })}
          </strong>
          <button type="button" class="ts-chrome-btn" onClick={props.onClose}>
            {t("synthesis-action-close")}
          </button>
        </header>
        <div class="ts-drawer-list">
          {detail.discovery.candidates.map(renderCandidate)}
          {detail.discovery.rejectedCandidates.length ? (
            <>
              <div class="ts-drawer-section-lbl">
                {t("synthesis-status-rejected")}
              </div>
              {detail.discovery.rejectedCandidates.map(renderCandidate)}
            </>
          ) : null}
          {!detail.discovery.candidates.length &&
          !detail.discovery.rejectedCandidates.length ? (
            <div class="ts-drawer-empty">{t("synthesis-discovery-none")}</div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function SlidesOverviewModal(props: {
  slides: CompiledTopicSlide[];
  activeIndex: number;
  t: ReaderText;
  onSelect: (index: number) => void;
  onClose: () => void;
}) {
  const { slides, activeIndex, t } = props;
  return (
    <div
      class="ts-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("synthesis-slides-overview")}
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section class="ts-modal-card ts-modal-overview">
        <header class="ts-modal-head">
          <strong>{t("synthesis-slides-overview")}</strong>
          <button type="button" class="ts-chrome-btn" onClick={props.onClose}>
            {t("synthesis-action-close")}
          </button>
        </header>
        <div class="ts-overview-grid">
          {slides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              class={`ts-thumb-card ${idx === activeIndex ? "is-active" : ""} ${slide.kind === "divider" ? "is-navy" : ""}`.trim()}
              onClick={() => {
                props.onSelect(idx);
                props.onClose();
              }}
            >
              <div class="ts-thumb-top">
                <span class="ts-mono">{padTwo(idx + 1)}</span>
                <span class="ts-thumb-kind">
                  {slideKindLabel(t, slide.kind)}
                </span>
              </div>
              <div class="ts-thumb-title ts-clamp-3">
                {slide.kind === "divider"
                  ? slide.partKey === "landscape"
                    ? t("synthesis-slides-part-landscape")
                    : t("synthesis-slides-part-synthesis")
                  : slide.navTitle || slide.title}
              </div>
              {slide.sourceRefs.length ? (
                <div class="ts-thumb-meta">
                  {t("synthesis-topic-paper-count", {
                    count: slide.sourceRefs.length,
                  })}
                </div>
              ) : null}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main interactive 16:9 presentation component
// ---------------------------------------------------------------------------

export function TopicSlidesView(props: TopicSlidesViewProps) {
  const {
    detail,
    concepts,
    standalone,
    pendingCommands,
    t,
    onAction,
    onOpenDigest,
  } = props;
  const slides = useMemo(() => compileTopicSlides(detail), [detail]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [overlay, setOverlay] = useState<SlidesOverlayKind>(null);
  const [expandedText, setExpandedText] = useState<ExpandedTextPayload | null>(
    null,
  );
  const [scale, setScale] = useState(0.5);
  const [overflowTier, setOverflowTier] = useState<0 | 1 | 2>(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const activeSlideRef = useRef<HTMLElement | null>(null);

  const safeIndex = Math.min(activeIndex, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIndex] || slides[0];
  const totalSlides = slides.length;
  const hasCandidates =
    detail.discovery.candidates.length +
      detail.discovery.rejectedCandidates.length >
    0;

  // Reset slide index only when switching to a different topic
  const prevTopicIdRef = useRef(detail.topicId);
  useEffect(() => {
    if (prevTopicIdRef.current !== detail.topicId) {
      prevTopicIdRef.current = detail.topicId;
      setActiveIndex(0);
      setOverlay(null);
      setExpandedText(null);
      setOverflowTier(0);
    }
  }, [detail.topicId]);

  // Reset runtime spacing guard whenever the active slide or its tab state changes
  useEffect(() => {
    setOverflowTier(0);
  }, [safeIndex, currentSlide?.id, layoutRevision]);

  // Runtime geometric spacing guard: NEVER shrinks font sizes; only trims
  // frame padding/gaps slightly if a specific font metric causes tight vertical fit.
  useLayoutEffect(() => {
    const slideEl = activeSlideRef.current;
    if (!slideEl || overflowTier >= 2) return;
    const bodyEl =
      slideEl.querySelector<HTMLElement>(".ts-body") ||
      slideEl.querySelector<HTMLElement>(".ts-cover-grid");
    if (!bodyEl || bodyEl.clientHeight <= 0) return;

    const footerEl = slideEl.querySelector<HTMLElement>(".ts-footer");
    const bodyOverflow = bodyEl.scrollHeight > bodyEl.clientHeight + 3;
    const slideOverflow = slideEl.scrollHeight > slideEl.clientHeight + 3;
    let cardOverflow = false;
    const cards = slideEl.querySelectorAll<HTMLElement>(
      ".ts-tax-col, .ts-tax-single-card, .ts-quad-card, .ts-bridge-card, .ts-debate-row, .ts-tl-phase-card, .ts-verdict-box, .ts-caveat-list-box",
    );
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      if (card.clientHeight > 0 && card.scrollHeight > card.clientHeight + 4) {
        cardOverflow = true;
        break;
      }
    }
    let overlapsFooter = false;
    if (footerEl) {
      const bodyRect = bodyEl.getBoundingClientRect();
      const footerRect = footerEl.getBoundingClientRect();
      if (bodyRect.height > 0 && footerRect.height > 0) {
        overlapsFooter = bodyRect.bottom > footerRect.top - 2;
      }
    }

    if (bodyOverflow || slideOverflow || cardOverflow || overlapsFooter) {
      setOverflowTier((prev) => (prev < 2 ? ((prev + 1) as 0 | 1 | 2) : prev));
    }
  }, [safeIndex, currentSlide?.id, overflowTier, layoutRevision, scale]);

  // Responsive 16:9 stage scaling with tight outer bezel so canvas fills Zotero tab
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateScale = () => {
      const rect = viewport.getBoundingClientRect();
      const padX = 20;
      const padY = 12;
      const availW = Math.max(320, rect.width - padX);
      const availH = Math.max(180, rect.height - padY);
      const next = Math.min(availW / SLIDE_WIDTH, availH / SLIDE_HEIGHT);
      if (Number.isFinite(next) && next > 0) {
        setScale(next);
      }
    };
    updateScale();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(updateScale);
      observer.observe(viewport);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("resize", updateScale);
    }
    return () => {
      observer?.disconnect();
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", updateScale);
      }
    };
  }, []);

  const goTo = (nextIndex: number) => {
    setActiveIndex(Math.max(0, Math.min(totalSlides - 1, nextIndex)));
  };
  const goNext = () => goTo(safeIndex + 1);
  const goPrev = () => goTo(safeIndex - 1);
  const jumpToSlideId = (slideId: string) => {
    const idx = slides.findIndex((slide) => slide.id === slideId);
    if (idx >= 0) goTo(idx);
  };
  const bumpLayoutRevision = () => setLayoutRevision((n) => n + 1);

  // Keyboard navigation
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        if (event.key === "Escape" && (overlay || expandedText)) {
          event.preventDefault();
          setOverlay(null);
          setExpandedText(null);
        }
        return;
      }
      if (document.querySelector(".paper-digest-modal")) return;

      if (event.key === "Escape") {
        if (expandedText) {
          event.preventDefault();
          setExpandedText(null);
          return;
        }
        if (overlay) {
          event.preventDefault();
          setOverlay(null);
        }
        return;
      }
      if (overlay || expandedText) return;

      switch (event.key) {
        case "ArrowRight":
        case "PageDown":
        case " ":
          event.preventDefault();
          setActiveIndex((prev) => Math.min(totalSlides - 1, prev + 1));
          break;
        case "ArrowLeft":
        case "PageUp":
          event.preventDefault();
          setActiveIndex((prev) => Math.max(0, prev - 1));
          break;
        case "Home":
          event.preventDefault();
          setActiveIndex(0);
          break;
        case "End":
          event.preventDefault();
          setActiveIndex(Math.max(0, totalSlides - 1));
          break;
        case "g":
        case "G":
          event.preventDefault();
          setOverlay((current) => (current === "overview" ? null : "overview"));
          break;
        case "e":
        case "E":
          event.preventDefault();
          setOverlay((current) => (current === "evidence" ? null : "evidence"));
          break;
        case "m":
        case "M":
          if (detail.report.body) {
            event.preventDefault();
            setOverlay((current) => (current === "report" ? null : "report"));
          }
          break;
        case "d":
        case "D":
          if (hasCandidates) {
            event.preventDefault();
            setOverlay((current) =>
              current === "candidates" ? null : "candidates",
            );
          }
          break;
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [overlay, expandedText, totalSlides, detail.report.body, hasCandidates]);

  const currentSlideEvidenceCount = currentSlide
    ? resolveSlideEvidenceRows(detail, currentSlide.sourceRefs).length
    : 0;
  const progressPct =
    totalSlides > 1 ? Math.round(((safeIndex + 1) / totalSlides) * 100) : 100;

  const handleStageClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea, [role='tab']")) {
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!rect.width) return;
    const relX = (event.clientX - rect.left) / rect.width;
    if (relX < 0.22) {
      goPrev();
    } else if (relX > 0.78) {
      goNext();
    }
  };

  const overflowAttr =
    overflowTier === 2 ? "ultra" : overflowTier === 1 ? "tight" : undefined;

  return (
    <div
      class={`topic-slides-root ${standalone ? "is-standalone" : ""}`.trim()}
      data-topic-slides=""
    >
      <div class="ts-progress" aria-hidden="true">
        <div class="ts-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <header class="ts-topbar">
        <div class="ts-topbar-left">
          <div class="ts-nav-group">
            <button
              type="button"
              class="ts-chrome-btn ts-nav-arrow"
              disabled={safeIndex <= 0}
              aria-label={t("synthesis-slides-prev")}
              title={t("synthesis-slides-prev")}
              onClick={goPrev}
            >
              ‹
            </button>
            <span class="ts-counter" data-slides-counter="">
              {`${padTwo(safeIndex + 1)} / ${padTwo(totalSlides)}`}
            </span>
            <button
              type="button"
              class="ts-chrome-btn ts-nav-arrow"
              disabled={safeIndex >= totalSlides - 1}
              aria-label={t("synthesis-slides-next")}
              title={t("synthesis-slides-next")}
              onClick={goNext}
            >
              ›
            </button>
          </div>
          {currentSlide ? (
            <span class="ts-topbar-label ts-clamp-1">
              {slideKindLabel(t, currentSlide.kind)}
            </span>
          ) : null}
        </div>

        <div class="ts-topbar-right">
          <button
            type="button"
            class={`ts-chrome-btn ${overlay === "overview" ? "is-active" : ""}`.trim()}
            onClick={() =>
              setOverlay((cur) => (cur === "overview" ? null : "overview"))
            }
          >
            {t("synthesis-slides-overview")}
          </button>
          <button
            type="button"
            class={`ts-chrome-btn ${overlay === "evidence" ? "is-active" : ""}`.trim()}
            onClick={() =>
              setOverlay((cur) => (cur === "evidence" ? null : "evidence"))
            }
          >
            {t("synthesis-slides-evidence", {
              count: currentSlideEvidenceCount || detail.evidence.length,
            })}
          </button>
          {detail.report.body ? (
            <button
              type="button"
              class={`ts-chrome-btn ${overlay === "report" ? "is-active" : ""}`.trim()}
              onClick={() =>
                setOverlay((cur) => (cur === "report" ? null : "report"))
              }
            >
              {t("synthesis-slides-report")}
            </button>
          ) : null}
          {hasCandidates ? (
            <button
              type="button"
              class={`ts-chrome-btn ${overlay === "candidates" ? "is-active" : ""}`.trim()}
              onClick={() =>
                setOverlay((cur) =>
                  cur === "candidates" ? null : "candidates",
                )
              }
            >
              {t("synthesis-slides-candidates", {
                count:
                  detail.discovery.candidateCount ||
                  detail.discovery.candidates.length,
              })}
            </button>
          ) : null}
          {standalone ? (
            <button
              type="button"
              class="ts-chrome-btn"
              onClick={() => {
                if (typeof window !== "undefined") window.print();
              }}
            >
              {t("synthesis-slides-print-pdf")}
            </button>
          ) : null}
        </div>
      </header>

      <div class="ts-viewport" ref={viewportRef} onClick={handleStageClick}>
        <div
          class="ts-stage-sizer"
          style={{
            width: `${Math.round(SLIDE_WIDTH * scale)}px`,
            height: `${Math.round(SLIDE_HEIGHT * scale)}px`,
          }}
        >
          <div class="ts-stage" style={{ transform: `scale(${scale})` }}>
            {slides.map((slide, idx) => {
              const isActive = idx === safeIndex;
              const isNavy = slide.kind === "divider";
              return (
                <section
                  key={slide.id}
                  ref={isActive ? activeSlideRef : undefined}
                  class={`topic-slide ${isNavy ? "ts-navy" : "ts-frame"} ${isActive ? "is-active" : ""}`.trim()}
                  data-slide-id={slide.id}
                  data-slide-kind={slide.kind}
                  data-overflow-fit={isActive ? overflowAttr : undefined}
                  aria-hidden={isActive ? "false" : "true"}
                >
                  {slide.kind === "cover" ? (
                    <CoverSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onStart={() => goTo(1)}
                      onOpenDigest={onOpenDigest}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "metrics" ? (
                    <MetricsSlideBody
                      slide={slide}
                      t={t}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "divider" ? (
                    <DividerSlideBody
                      slide={slide}
                      t={t}
                      onJumpToSlide={jumpToSlideId}
                    />
                  ) : slide.kind === "taxonomy" ? (
                    <TaxonomySlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                      onLayoutChange={bumpLayoutRevision}
                    />
                  ) : slide.kind === "timeline" ? (
                    <TimelineSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "claim" ? (
                    <ClaimSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "improvements" ? (
                    <ImprovementsSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "matrix" ? (
                    <MatrixSlideBody
                      slide={slide}
                      t={t}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "debates" ? (
                    <DebatesSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "future" ? (
                    <FutureSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                    />
                  ) : slide.kind === "outline" ? (
                    <OutlineSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                      onExpandText={setExpandedText}
                      onLayoutChange={bumpLayoutRevision}
                    />
                  ) : (
                    <CoverageSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenOverlay={setOverlay}
                      onExpandText={setExpandedText}
                    />
                  )}
                  <SlideFooter
                    topicTitle={detail.title || detail.topicId}
                    index={idx}
                    total={totalSlides}
                    kindLabel={slideKindLabel(t, slide.kind)}
                  />
                </section>
              );
            })}
          </div>
        </div>
      </div>

      {overlay === "overview" ? (
        <SlidesOverviewModal
          slides={slides}
          activeIndex={safeIndex}
          t={t}
          onSelect={goTo}
          onClose={() => setOverlay(null)}
        />
      ) : null}

      {overlay === "evidence" ? (
        <SlidesEvidenceDrawer
          detail={detail}
          slideRefs={currentSlide?.sourceRefs || []}
          t={t}
          onOpenDigest={onOpenDigest}
          onClose={() => setOverlay(null)}
        />
      ) : null}

      {overlay === "report" && detail.report.body ? (
        <SlidesReportOverlay
          detail={detail}
          concepts={concepts}
          standalone={standalone}
          t={t}
          onAction={onAction}
          onOpenDigest={onOpenDigest}
          onClose={() => setOverlay(null)}
        />
      ) : null}

      {overlay === "candidates" ? (
        <SlidesCandidatesDrawer
          detail={detail}
          standalone={standalone}
          pendingCommands={pendingCommands}
          t={t}
          onAction={onAction}
          onClose={() => setOverlay(null)}
        />
      ) : null}

      {expandedText ? (
        <SlidesExpandedTextModal
          payload={expandedText}
          t={t}
          onClose={() => setExpandedText(null)}
        />
      ) : null}
    </div>
  );
}
