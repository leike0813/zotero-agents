import { isCommentUuid } from "../../src/modules/harness/annotation/identityDerivation";
import type { SourcePrecision } from "../../src/modules/harness/annotation/sourceMap";
import { createOdClient, type OdComment, type OdResult } from "./od";
import { OUTPUT_ROOT } from "./paths";
import { readWorkspaceState, surfaceIdFromPagePath } from "./state";
import type { AnnotationSurfaceState, AnnotationWorkspaceState } from "./state";
import type { AnnotationSurfaceId } from "./surfaces";

export type PullItemResolution = "resolved" | "needs_reanchor" | "unresolved";

export type PullItem = {
  commentId: string;
  status: string;
  /** Generated page path the comment belongs to, when known. */
  pagePath: string;
  surface: AnnotationSurfaceId | null;
  /** Comment identity extracted from elementId / selector. */
  identity: string | null;
  anchor: string | null;
  source: { file: string; line: number; column: number } | null;
  /** Owning file of a surface whose anchor has no source location. */
  sourceFile: string | null;
  precision: SourcePrecision | null;
  /** Comment body assembled from the available text-ish fields. */
  text: string;
  resolution: PullItemResolution;
  /** Stable machine-readable reason codes; empty when cleanly resolved. */
  reasons: string[];
};

export type PullReport = {
  projectId: string;
  conversationId: string;
  pulledAt: string;
  items: PullItem[];
  summary: {
    total: number;
    resolved: number;
    needsReanchor: number;
    unresolved: number;
  };
};

/** Attribute selector Open Design writes for an annotated element. */
const COMMENT_SELECTOR_PATTERN =
  /data-od-comment-id\s*=\s*["']?([0-9a-fA-F-]{36})["']?/;

/** Element id prefix Open Design uses for an annotated element. */
const ELEMENT_ID_PATTERN = /^cmt:(.*)$/;

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const text = trimmedText(value);
    if (text) {
      return text;
    }
  }
  return "";
}

function normalizeForComparison(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function containsEither(left: string, right: string): boolean {
  return left.includes(right) || right.includes(left);
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

/**
 * Pure: extract the comment identity from an OD comment, or null.
 *
 * The identity comes from the annotated element id first and from the
 * attribute selector second; anything that is not a comment uuid is ignored.
 */
export function extractCommentIdentity(comment: OdComment): string | null {
  const elementId = trimmedText(comment.elementId);
  const prefixed = ELEMENT_ID_PATTERN.exec(elementId);
  if (prefixed) {
    const candidate = prefixed[1].trim();
    if (isCommentUuid(candidate)) {
      return candidate;
    }
  } else if (isCommentUuid(elementId)) {
    return elementId;
  }

  const selector = trimmedText(comment.selector);
  const match = COMMENT_SELECTOR_PATTERN.exec(selector);
  if (match && isCommentUuid(match[1])) {
    return match[1];
  }
  return null;
}

/** Pure: find the structural anchor that carries the given identity. */
function findAnchorForIdentity(
  surface: AnnotationSurfaceState,
  identity: string,
): string | null {
  const identities = surface.identities ?? {};
  for (const [anchor, value] of Object.entries(identities)) {
    if (value === identity) {
      return anchor;
    }
  }
  return null;
}

/**
 * Pure: does the page text still match the text the comment was made on?
 *
 * The hint is compared against the source text in both directions, so a hint
 * that merely wraps the page text does not count as drift.
 */
function hasTextDrift(textSample: string, comment: OdComment): boolean {
  const sample = normalizeForComparison(textSample ?? "");
  if (!sample) {
    return false;
  }
  for (const hint of [comment.htmlHint, comment.label]) {
    const normalized = normalizeForComparison(trimmedText(hint));
    if (!normalized) {
      continue;
    }
    if (!containsEither(sample, normalized)) {
      return true;
    }
  }
  return false;
}

/**
 * Pure: resolve one comment against the workspace state.
 *
 * The first failing lookup decides the resolution; additional reasons only
 * describe defects that do not change it.
 */
export function resolveComment(
  comment: OdComment,
  state: AnnotationWorkspaceState,
): PullItem {
  const pagePath = trimmedText(comment.filePath);
  const surface = pagePath ? surfaceIdFromPagePath(pagePath) : null;
  const identity = extractCommentIdentity(comment);
  const status = trimmedText(comment.status) || "unknown";
  const text = firstText(comment.note, comment.text, comment.label);
  const commentId = trimmedText(comment.id);

  let anchor: string | null = null;
  let source: PullItem["source"] = null;
  let sourceFile: string | null = null;
  let precision: SourcePrecision | null = null;
  let resolution: PullItemResolution = "unresolved";
  let resolutionReason = "";
  let textDrift = false;

  const surfaceState = surface ? state.surfaces[surface] : undefined;

  if (!surface) {
    resolutionReason = "page-not-an-annotation-page";
  } else if (!surfaceState) {
    resolutionReason = "surface-not-generated";
  } else if (!identity) {
    resolutionReason = "no-element-identity";
  } else {
    anchor = findAnchorForIdentity(surfaceState, identity);
    if (!anchor) {
      resolution = "needs_reanchor";
      resolutionReason = "identity-not-in-state";
    } else {
      const resolved = surfaceState.sourceMap?.[anchor];
      if (!resolved) {
        resolution = "needs_reanchor";
        resolutionReason = "anchor-missing-source-map";
      } else {
        precision = resolved.precision;
        source = resolved.location ?? null;
        if (resolved.location) {
          resolution = "resolved";
        } else if (surfaceState.fallbackSource) {
          // The surface declares the file that owns it, so the comment is
          // actionable at file level even without a line.
          resolution = "resolved";
          resolutionReason = "source-file-only";
          sourceFile = surfaceState.fallbackSource;
        } else {
          resolution = "needs_reanchor";
          resolutionReason = "source-unresolved";
        }
        textDrift = hasTextDrift(resolved.textSample, comment);
      }
    }
  }

  const reasons: string[] = [];
  if (resolutionReason) {
    reasons.push(resolutionReason);
  }
  if (!commentId) {
    reasons.push("missing-comment-id");
  }
  if (textDrift) {
    reasons.push("text-drift");
  }

  return {
    commentId: commentId || identity || "",
    status,
    pagePath,
    surface,
    identity,
    anchor,
    source,
    sourceFile,
    precision,
    text,
    resolution,
    reasons,
  };
}

/** Pure: build the full report from pulled comments. */
export function buildPullReport(
  comments: OdComment[],
  state: AnnotationWorkspaceState,
  meta: { projectId: string; conversationId: string; pulledAt: string },
): PullReport {
  const items = comments.map((comment) => resolveComment(comment, state));
  items.sort((left, right) => compareText(left.commentId, right.commentId));

  let resolved = 0;
  let needsReanchor = 0;
  let unresolved = 0;
  for (const item of items) {
    if (item.resolution === "resolved") {
      resolved += 1;
    } else if (item.resolution === "needs_reanchor") {
      needsReanchor += 1;
    } else {
      unresolved += 1;
    }
  }

  return {
    projectId: meta.projectId,
    conversationId: meta.conversationId,
    pulledAt: meta.pulledAt,
    items,
    summary: {
      total: items.length,
      resolved,
      needsReanchor,
      unresolved,
    },
  };
}

function describeSource(item: PullItem): string {
  if (item.source) {
    return `${item.source.file}:${item.source.line}:${item.source.column}`;
  }
  if (item.sourceFile) {
    return `${item.sourceFile} (file only)`;
  }
  if (item.reasons.length) {
    return `unavailable (${item.reasons.join(", ")})`;
  }
  return "unavailable";
}

/** Pure: render the report as a Markdown work list grouped by surface. */
export function renderPullMarkdown(report: PullReport): string {
  const lines: string[] = [];
  lines.push("# UI annotation work list");
  lines.push("");
  lines.push(
    `- total: ${report.summary.total} | resolved: ${report.summary.resolved} | needs_reanchor: ${report.summary.needsReanchor} | unresolved: ${report.summary.unresolved}`,
  );

  const groups = new Map<string, PullItem[]>();
  for (const item of report.items) {
    const key = item.surface ?? "unknown";
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  for (const key of [...groups.keys()].sort(compareText)) {
    lines.push("");
    lines.push(`## ${key}`);
    lines.push("");
    for (const item of groups.get(key) ?? []) {
      lines.push(`- ${item.commentId || "(no id)"}`);
      if (item.anchor) {
        lines.push(`  - anchor: ${item.anchor}`);
      }
      lines.push(`  - source: ${describeSource(item)}`);
      lines.push(`  - precision: ${item.precision ?? "unavailable"}`);
      if (item.text) {
        lines.push(`  - text: ${item.text.replace(/\s+/g, " ").trim()}`);
      }
      if (item.reasons.length) {
        lines.push(`  - reasons: ${item.reasons.join(", ")}`);
      }
    }
  }

  return lines.join("\n") + "\n";
}

/**
 * IO: read state, pull comments through the OD client, build the report.
 *
 * Read-only: comment states are never changed and nothing is written.
 */
export async function pullComments(options?: {
  projectId?: string;
  conversationId?: string;
  root?: string;
  client?: ReturnType<typeof createOdClient>;
  now?: () => Date;
}): Promise<OdResult<PullReport>> {
  const state = await readWorkspaceState(options?.root ?? OUTPUT_ROOT);
  if (!state) {
    return {
      ok: false,
      failure: {
        code: "state-missing",
        message:
          "The annotation workspace state is missing; generate the annotation pages first.",
        exitCode: 0,
      },
    };
  }

  const projectId = options?.projectId ?? state.od?.projectId ?? "";
  const conversationId =
    options?.conversationId ?? state.od?.conversationId ?? "";
  if (!projectId || !conversationId) {
    return {
      ok: false,
      failure: {
        code: "od-link-missing",
        message:
          "The annotation workspace state does not link an Open Design project and conversation.",
        exitCode: 0,
      },
    };
  }

  const client = options?.client ?? createOdClient();
  const pulled = await client.commentPull(projectId, conversationId);
  if (!pulled.ok) {
    return pulled;
  }

  const now = options?.now ?? (() => new Date());
  return {
    ok: true,
    data: buildPullReport(pulled.data.comments ?? [], state, {
      projectId,
      conversationId,
      pulledAt: now().toISOString(),
    }),
  };
}
