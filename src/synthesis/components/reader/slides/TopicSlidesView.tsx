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

const SLIDE_WIDTH = 1920;
const SLIDE_HEIGHT = 1080;

const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function isCjkText(value: string): boolean {
  return CJK_PATTERN.test(value);
}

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
  if (row.title && row.title.length <= 30) return row.title;
  if (row.title) {
    const colonIdx = row.title.indexOf(":");
    if (colonIdx > 2 && colonIdx <= 28) {
      return row.title.slice(0, colonIdx);
    }
    return `${row.title.slice(0, 26).trim()}…`;
  }
  return row.code || row.refKey || row.id;
}

function SlideTag(props: { text: string; tone?: string }) {
  const label = props.text.trim();
  if (!label) return null;
  return <span class={`ts-tag ${props.tone || ""}`.trim()}>{label}</span>;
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
  const max = props.maxVisible ?? 4;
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
          <span>{paperPillLabel(row)}</span>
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
  badge?: { text: string; tone?: string };
  compact?: boolean;
  rightSlot?: ComponentChildren;
}) {
  const cjk = isCjkText(props.title);
  return (
    <header class="ts-head">
      <div class="ts-head-main">
        <div class="ts-kicker-row">
          <span class="ts-kicker">{props.kicker}</span>
          {props.badge?.text ? (
            <SlideTag text={props.badge.text} tone={props.badge.tone} />
          ) : null}
        </div>
        <h2
          class={`ts-title ${props.compact ? "ts-title-sm" : ""} ${cjk ? "ts-cjk" : ""}`.trim()}
        >
          {props.title}
        </h2>
      </div>
      {props.rightSlot ? (
        <div class="ts-head-slot">{props.rightSlot}</div>
      ) : null}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Slide body renderers (1920x1080 fixed canvas)
// ---------------------------------------------------------------------------

function CoverSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "cover" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onStart: () => void;
  onOpenDigest: (row: ReaderEvidenceRow) => void;
}) {
  const { slide, detail, t } = props;
  const titleCjk = isCjkText(slide.title);
  return (
    <div class="ts-cover-grid">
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
        <h1 class={`ts-cover-title ${titleCjk ? "ts-cjk" : ""}`.trim()}>
          {slide.title}
        </h1>
        {slide.definition ? (
          <p class="ts-cover-def ts-clamp-4">{slide.definition}</p>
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

      {slide.spineItems.length ? (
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
}) {
  const { slide, t } = props;
  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-key-takeaways")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-key-takeaways")
        }
        title={slide.title}
        compact
      />
      <div class="ts-body">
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
            <p class="ts-clamp-6">{slide.summaryNote}</p>
          </div>
        ) : null}
        {slide.takeaways.length ? (
          <div class="ts-takeaway-grid">
            {slide.takeaways.map((text, idx) => (
              <div key={idx} class="ts-takeaway-card">
                <div class="ts-takeaway-idx">
                  {padTwo(slide.pageIndex * 4 + idx + 1)}
                </div>
                <p class="ts-takeaway-text ts-clamp-4">{text}</p>
              </div>
            ))}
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
}) {
  const { slide, detail, t } = props;
  const [axisIndex, setAxisIndex] = useState(0);
  const activeAxis = slide.axes[axisIndex] || slide.axes[0];
  const visibleNodes = activeAxis
    ? activeAxis.nodes.slice(
        slide.pageIndex * slide.pageSize,
        (slide.pageIndex + 1) * slide.pageSize,
      )
    : [];
  const effectiveNodes = visibleNodes.length
    ? visibleNodes
    : activeAxis?.nodes.slice(0, slide.pageSize) || [];
  const colCount = Math.max(1, Math.min(4, effectiveNodes.length));

  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-taxonomy")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-taxonomy")
        }
        title={slide.summaryText || detail.title}
        compact
        rightSlot={
          slide.axes.length > 1 ? (
            <div class="ts-slide-switch" role="tablist">
              {slide.axes.map((axis, idx) => (
                <button
                  key={axis.axisType || idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === axisIndex ? "true" : "false"}
                  class={`ts-slide-switch-btn ${idx === axisIndex ? "is-active" : ""}`.trim()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setAxisIndex(idx);
                  }}
                >
                  {taxonomyAxisLabel(t, axis.axisType)}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <div class="ts-body">
        <div
          class="ts-tax-lanes"
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
        >
          {effectiveNodes.map((node, idx) => (
            <article key={node.title || idx} class="ts-tax-col">
              <div class="ts-tax-col-top">
                <span class="ts-tax-col-num">
                  {padTwo(slide.pageIndex * slide.pageSize + idx + 1)}
                </span>
                {node.maturity ? (
                  <SlideTag
                    text={maybeLocalizedValue(t, node.maturity)}
                    tone={toneFor(node.maturity)}
                  />
                ) : null}
              </div>
              <h3 class="ts-tax-col-title ts-clamp-2">{node.title}</h3>
              <div class="ts-tax-kv">
                {node.problem ? (
                  <div>
                    <div class="ts-tax-kv-label">
                      {t("synthesis-detail-problem")}
                    </div>
                    <p class="ts-tax-kv-text ts-clamp-3">{node.problem}</p>
                  </div>
                ) : null}
                {node.mechanism ? (
                  <div>
                    <div class="ts-tax-kv-label">
                      {t("synthesis-detail-mechanism")}
                    </div>
                    <p class="ts-tax-kv-text ts-clamp-3">{node.mechanism}</p>
                  </div>
                ) : node.description ? (
                  <p class="ts-tax-kv-text ts-clamp-4">{node.description}</p>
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
                    maxVisible={2}
                    t={t}
                    onOpenDigest={props.onOpenDigest}
                    onOpenEvidence={props.onOpenEvidence}
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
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
}) {
  const { slide, detail, t } = props;
  const phaseCols = Math.max(1, Math.min(5, slide.phases.length));
  return (
    <>
      <SlideHeader
        kicker={t("synthesis-slides-evolution-roadmap")}
        title={slide.summaryText || slide.title}
        compact
      />
      <div class="ts-body">
        <div
          class={`ts-tl-layout ${slide.yearBars.length ? "" : "ts-tl-layout-nochart"}`.trim()}
        >
          <div
            class="ts-tl-phases"
            style={{
              gridTemplateColumns: `repeat(${phaseCols}, minmax(0, 1fr))`,
            }}
          >
            {slide.phases.map((phase, idx) => (
              <article key={idx} class="ts-tl-phase-card">
                <div class="ts-tl-phase-yr">{phase.yearRange}</div>
                <h3 class="ts-tl-phase-name ts-clamp-2">{phase.name}</h3>
                {phase.description ? (
                  <p class="ts-tl-phase-desc ts-clamp-4">{phase.description}</p>
                ) : null}
                {phase.sourceRefs.length ? (
                  <div class="ts-tl-phase-chips">
                    <PaperPills
                      detail={detail}
                      refs={phase.sourceRefs}
                      maxVisible={2}
                      t={t}
                      onOpenDigest={props.onOpenDigest}
                      onOpenEvidence={props.onOpenEvidence}
                    />
                  </div>
                ) : null}
              </article>
            ))}
          </div>

          {slide.yearBars.length ? (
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
}) {
  const { slide, detail, t } = props;
  const { claim } = slide;
  const rows = resolveSlideEvidenceRows(detail, claim.sourceRefs);
  const scopeText = [claim.scope, claim.applicability]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <SlideHeader
        kicker={`${t("synthesis-topic-tab-claims")} ${claim.id || padTwo(slide.claimIndex + 1)} · ${slide.claimIndex + 1}/${slide.claimTotal}`}
        title={claim.text}
        badge={
          claim.strength
            ? {
                text: maybeLocalizedValue(t, claim.strength),
                tone: toneFor(claim.strength),
              }
            : undefined
        }
        compact
      />
      <div class="ts-body">
        {slide.variant === "pillars" && rows.length >= 6 ? (
          <div class="ts-claim-pillars-layout">
            {claim.rationale ? (
              <p class="ts-claim-lead ts-clamp-3">{claim.rationale}</p>
            ) : null}
            <div class="ts-claim-grid-cards">
              {rows.slice(0, 6).map((row) => (
                <button
                  key={row.id || row.index}
                  type="button"
                  class="ts-domain-card"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenDigest(row);
                  }}
                >
                  <div class="ts-domain-card-top">
                    <span class="ts-tag blue">{row.code}</span>
                    {row.yearText ? (
                      <span class="ts-mono ts-muted">{row.yearText}</span>
                    ) : null}
                  </div>
                  <div class="ts-domain-card-title ts-clamp-2">{row.title}</div>
                  {row.summary ? (
                    <p class="ts-domain-card-desc ts-clamp-2">{row.summary}</p>
                  ) : null}
                </button>
              ))}
            </div>
            <div class="ts-claim-bottom-bar">
              {claim.limitations ? (
                <div class="ts-caveat-strip ts-caveat-inline">
                  <span class="ts-caveat-lbl">
                    {t("synthesis-detail-limitations")}
                  </span>
                  <span class="ts-caveat-txt ts-clamp-2">
                    {claim.limitations}
                  </span>
                </div>
              ) : scopeText ? (
                <div class="ts-scope-strip">
                  <span class="ts-scope-lbl">
                    {t("synthesis-slides-scope-applicability")}
                  </span>
                  <span class="ts-scope-txt ts-clamp-2">{scopeText}</span>
                </div>
              ) : null}
              {rows.length > 6 ? (
                <button
                  type="button"
                  class="ts-paper-pill ts-paper-pill-more"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenEvidence();
                  }}
                >
                  {t("synthesis-slides-more-papers", {
                    count: rows.length - 6,
                  })}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div class="ts-claim-split">
            <div class="ts-claim-left">
              {claim.rationale ? (
                <p class="ts-claim-analysis ts-clamp-7">{claim.rationale}</p>
              ) : null}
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

            <div class="ts-claim-right">
              <div class="ts-claim-right-head">
                <span class="ts-kicker">
                  {t("synthesis-slides-supporting-evidence")}
                </span>
                <span class="ts-mono ts-muted">
                  {t("synthesis-topic-paper-count", { count: rows.length })}
                </span>
              </div>
              {rows.length <= 2 ? (
                <div class="ts-anchor-stack">
                  {rows.map((row) => (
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
                          <span class="ts-mono ts-muted">{row.yearText}</span>
                        ) : null}
                      </div>
                      <div class="ts-anchor-title ts-clamp-2">{row.title}</div>
                      {row.summary ? (
                        <p class="ts-anchor-desc ts-clamp-4">{row.summary}</p>
                      ) : null}
                      <div class="ts-anchor-foot">
                        <span>
                          {t("synthesis-action-open-digest-artifact")}
                        </span>
                        <span aria-hidden="true">→</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div class="ts-ev-stack">
                  {rows.slice(0, 5).map((row) => (
                    <button
                      key={row.id || row.index}
                      type="button"
                      class="ts-ev-row"
                      onClick={(event) => {
                        event.stopPropagation();
                        props.onOpenDigest(row);
                      }}
                    >
                      <span class="ts-ev-yr">{row.yearText || row.code}</span>
                      <span class="ts-ev-name ts-clamp-1">{row.title}</span>
                      <span class="ts-ev-desc ts-clamp-2">
                        {row.summary || row.status || row.refKey}
                      </span>
                    </button>
                  ))}
                  {rows.length > 5 ? (
                    <button
                      type="button"
                      class="ts-paper-pill ts-paper-pill-more"
                      onClick={(event) => {
                        event.stopPropagation();
                        props.onOpenEvidence();
                      }}
                    >
                      {t("synthesis-slides-more-papers", {
                        count: rows.length - 5,
                      })}
                    </button>
                  ) : null}
                </div>
              )}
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
}) {
  const { slide, detail, t } = props;
  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-improvement-dimensions")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-improvement-dimensions")
        }
        title={slide.summaryText || slide.title}
        compact
      />
      <div class="ts-body">
        <div class="ts-quad-grid">
          {slide.dimensions.map((dimension, idx) => (
            <article key={dimension.title || idx} class="ts-quad-card">
              <div class="ts-quad-head">
                <h3 class="ts-quad-title ts-clamp-2">{dimension.title}</h3>
                <span class="ts-quad-num">
                  {padTwo(slide.startIndex + idx + 1)}
                </span>
              </div>
              {dimension.analysis ? (
                <p class="ts-quad-desc ts-clamp-4">{dimension.analysis}</p>
              ) : null}
              {dimension.trajectory ? (
                <p class="ts-quad-traj ts-clamp-2">{dimension.trajectory}</p>
              ) : null}
              {dimension.sourceRefs.length ? (
                <div class="ts-quad-foot">
                  <PaperPills
                    detail={detail}
                    refs={dimension.sourceRefs}
                    maxVisible={3}
                    t={t}
                    onOpenDigest={props.onOpenDigest}
                    onOpenEvidence={props.onOpenEvidence}
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </>
  );
}

function MatrixSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "matrix" }>;
  t: ReaderText;
}) {
  const { slide, t } = props;
  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-compare")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-compare")
        }
        title={slide.table.title}
        compact
      />
      <div class="ts-body">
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
                    <td key={cellIndex}>{cell}</td>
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
}) {
  const { slide, detail, t } = props;
  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-debates")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-debates")
        }
        title={slide.title}
        compact
      />
      <div class="ts-body">
        <div class="ts-debate-stack">
          {slide.debates.map((debate, idx) => (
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
                <div class="ts-tax-kv-label">
                  {t("synthesis-slides-current-judgment")}
                </div>
                <p class="ts-debate-a-text ts-clamp-3">{debate.text}</p>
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
          ))}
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
}) {
  const { slide, detail, t } = props;
  return (
    <>
      <SlideHeader
        kicker={
          slide.totalPages > 1
            ? `${t("synthesis-topic-tab-future-directions")} · ${slide.pageIndex + 1}/${slide.totalPages}`
            : t("synthesis-topic-tab-future-directions")
        }
        title={slide.title}
        compact
      />
      <div class="ts-body">
        <div class="ts-future-grid">
          {slide.directions.map((dir, idx) => (
            <article key={dir.title || idx} class="ts-bridge-card">
              <div class="ts-bridge-top">
                <h3 class="ts-bridge-title ts-clamp-1">{dir.title}</h3>
                {dir.directionType ? (
                  <SlideTag
                    text={maybeLocalizedValue(t, dir.directionType)}
                    tone="blue"
                  />
                ) : null}
              </div>
              <div class="ts-bridge-flow">
                <div class="ts-bridge-box">
                  <span class="ts-bridge-box-lbl">
                    {t("synthesis-current-limitation")}
                  </span>
                  <p class="ts-bridge-box-txt ts-clamp-3">
                    {dir.limitation || dir.rationale || "-"}
                  </p>
                </div>
                <div class="ts-bridge-mid" aria-hidden="true">
                  →
                </div>
                <div class="ts-bridge-box ts-target">
                  <span class="ts-bridge-box-lbl">
                    {t("synthesis-future-direction")}
                  </span>
                  <p class="ts-bridge-box-txt ts-clamp-3">
                    {dir.future || dir.title}
                  </p>
                </div>
              </div>
              {dir.sourceRefs.length ? (
                <PaperPills
                  detail={detail}
                  refs={dir.sourceRefs}
                  maxVisible={3}
                  t={t}
                  onOpenDigest={props.onOpenDigest}
                  onOpenEvidence={props.onOpenEvidence}
                />
              ) : null}
            </article>
          ))}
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
}) {
  const { slide, detail, t } = props;
  const recommendedIdx = Math.max(
    0,
    slide.strategies.findIndex((s) => s.recommended),
  );
  const [strategyIdx, setStrategyIdx] = useState(recommendedIdx);
  const active = slide.strategies[strategyIdx] || slide.strategies[0];
  const steps = active?.sectionPlan.slice(0, 6) || [];
  const stepCols = steps.length <= 3 ? Math.max(1, steps.length) : 3;

  return (
    <>
      <SlideHeader
        kicker={t("synthesis-review-blueprint")}
        title={active?.title || slide.title}
        badge={
          active?.recommended
            ? { text: t("synthesis-recommended"), tone: "green" }
            : undefined
        }
        compact
        rightSlot={
          slide.strategies.length > 1 ? (
            <div class="ts-slide-switch" role="tablist">
              {slide.strategies.map((strategy, idx) => (
                <button
                  key={strategy.id || idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === strategyIdx ? "true" : "false"}
                  class={`ts-slide-switch-btn ${idx === strategyIdx ? "is-active" : ""}`.trim()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setStrategyIdx(idx);
                  }}
                >
                  {strategy.title ||
                    t("synthesis-writing-strategy", { count: idx + 1 })}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <div class="ts-body">
        <div class="ts-outline-layout">
          {active?.thesis || slide.importance ? (
            <div class="ts-thesis-banner">
              <div class="ts-thesis-main ts-clamp-3">
                {active?.thesis || slide.importance}
              </div>
              {active?.thesis && slide.importance ? (
                <div class="ts-thesis-why ts-clamp-3">{slide.importance}</div>
              ) : active?.writing ? (
                <div class="ts-thesis-why ts-clamp-3">{active.writing}</div>
              ) : null}
            </div>
          ) : null}

          {steps.length ? (
            <div
              class="ts-plan-steps"
              style={{
                gridTemplateColumns: `repeat(${stepCols}, minmax(0, 1fr))`,
              }}
            >
              {steps.map((step, idx) => (
                <div key={idx} class="ts-plan-step-card">
                  <span class="ts-plan-step-num">{padTwo(idx + 1)}</span>
                  <div class="ts-plan-step-title ts-clamp-3">{step}</div>
                </div>
              ))}
            </div>
          ) : null}

          {active &&
          (active.bestFor || active.risks || active.sourceRefs.length) ? (
            <div class="ts-outline-foot-strip">
              <div>
                <div class="ts-outline-meta-lbl ts-tax-pro">
                  {t("synthesis-best-for")}
                </div>
                <p class="ts-outline-meta-txt ts-clamp-2">
                  {active.bestFor || "-"}
                </p>
              </div>
              <div>
                <div class="ts-outline-meta-lbl ts-tax-con">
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
                  maxVisible={3}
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

function CoverageSlideBody(props: {
  slide: Extract<CompiledTopicSlide, { kind: "coverage" }>;
  detail: TopicDetailProjection;
  t: ReaderText;
  onOpenOverlay: (overlay: SlidesOverlayKind) => void;
}) {
  const { slide, detail, t } = props;
  return (
    <>
      <SlideHeader
        kicker={t("synthesis-topic-tab-coverage")}
        title={slide.title}
        badge={
          slide.verdict
            ? {
                text: maybeLocalizedValue(t, slide.verdict),
                tone: toneFor(slide.verdict),
              }
            : undefined
        }
        compact
      />
      <div class="ts-body">
        <div class="ts-close-grid">
          <div class="ts-close-left">
            {slide.reason || slide.externalContextSummary ? (
              <div class="ts-verdict-box">
                {slide.reason ? (
                  <p class="ts-verdict-reason ts-clamp-4">{slide.reason}</p>
                ) : null}
                {slide.externalContextSummary ? (
                  <div class="ts-verdict-ext">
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
                {slide.caveats.slice(0, 3).map((caveat, idx) => (
                  <div key={idx} class="ts-caveat-item ts-clamp-2">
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
            ) : null}
          </div>

          <div class="ts-close-right">
            {slide.directions.length ? (
              <div class="ts-roadmap-list">
                <div class="ts-kicker">
                  {t("synthesis-suggested-collection-directions")}
                </div>
                {slide.directions.slice(0, 3).map((direction, idx) => (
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
                      <p class="ts-roadmap-desc ts-clamp-2">{direction.body}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}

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
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Overlays & drawers (outside the 1920x1080 canvas)
// ---------------------------------------------------------------------------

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
  const [copied, setCopied] = useState(false);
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

  useEffect(() => () => closeConceptBubble(), []);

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
    if (!detail.report.body || typeof navigator === "undefined") return;
    void navigator.clipboard?.writeText(detail.report.body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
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
              {copied
                ? t("synthesis-action-copied")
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
                  : slide.title}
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
  const [scale, setScale] = useState(0.5);
  const viewportRef = useRef<HTMLDivElement | null>(null);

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
    }
  }, [detail.topicId]);

  // Responsive 16:9 stage scaling
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateScale = () => {
      const rect = viewport.getBoundingClientRect();
      const padX = 40;
      const padY = 28;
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
        if (event.key === "Escape" && overlay) {
          event.preventDefault();
          setOverlay(null);
        }
        return;
      }
      if (document.querySelector(".paper-digest-modal")) return;

      if (event.key === "Escape") {
        if (overlay) {
          event.preventDefault();
          setOverlay(null);
        }
        return;
      }
      if (overlay) return;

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
  }, [overlay, totalSlides, detail.report.body, hasCandidates]);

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
                  class={`topic-slide ${isNavy ? "ts-navy" : "ts-frame"} ${isActive ? "is-active" : ""}`.trim()}
                  data-slide-id={slide.id}
                  data-slide-kind={slide.kind}
                  aria-hidden={isActive ? "false" : "true"}
                >
                  {slide.kind === "cover" ? (
                    <CoverSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onStart={() => goTo(1)}
                      onOpenDigest={onOpenDigest}
                    />
                  ) : slide.kind === "metrics" ? (
                    <MetricsSlideBody slide={slide} t={t} />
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
                    />
                  ) : slide.kind === "timeline" ? (
                    <TimelineSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : slide.kind === "claim" ? (
                    <ClaimSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : slide.kind === "improvements" ? (
                    <ImprovementsSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : slide.kind === "matrix" ? (
                    <MatrixSlideBody slide={slide} t={t} />
                  ) : slide.kind === "debates" ? (
                    <DebatesSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : slide.kind === "future" ? (
                    <FutureSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : slide.kind === "outline" ? (
                    <OutlineSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenDigest={onOpenDigest}
                      onOpenEvidence={() => setOverlay("evidence")}
                    />
                  ) : (
                    <CoverageSlideBody
                      slide={slide}
                      detail={detail}
                      t={t}
                      onOpenOverlay={setOverlay}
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
    </div>
  );
}
