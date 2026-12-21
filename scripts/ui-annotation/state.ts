import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { JSDOM } from "jsdom";

import type { ResolvedSource } from "../../src/modules/harness/annotation/sourceMap";
import { isCommentUuid } from "../../src/modules/harness/annotation/identityDerivation";
import { IDENTITY_NAMESPACE, OUTPUT_ROOT } from "./paths";
import type { AnnotationSurfaceId } from "./surfaces";

export const STATE_VERSION = 1;

export type AnnotationSurfaceStats = {
  anchors: number;
  /** Identities carried over from the previously generated page. */
  adopted: number;
  /** Identities derived fresh for anchors the previous page did not carry. */
  minted: number;
};

export type AnnotationSurfaceState = {
  surface: AnnotationSurfaceId;
  /** Page path relative to the output root, for example pages/dashboard/index.html. */
  page: string;
  generatedAt: string;
  /** Structural anchor -> Open Design comment identity. */
  identities: Record<string, string>;
  /** Structural anchor -> resolved authoring source. */
  sourceMap: Record<string, ResolvedSource>;
  /** File that owns the surface when no anchor resolves to a location. */
  fallbackSource?: string;
  warnings: string[];
  stats: AnnotationSurfaceStats;
  /** Size of the generated page document in bytes. */
  bytes: number;
};

export type AnnotationOdLink = {
  projectId?: string;
  conversationId?: string;
  name?: string;
  baseDir?: string;
};

export type AnnotationWorkspaceState = {
  version: number;
  namespace: string;
  updatedAt: string;
  surfaces: Record<string, AnnotationSurfaceState>;
  od?: AnnotationOdLink;
};

export function emptyWorkspaceState(
  namespace: string = IDENTITY_NAMESPACE,
): AnnotationWorkspaceState {
  return {
    version: STATE_VERSION,
    namespace,
    updatedAt: new Date(0).toISOString(),
    surfaces: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the workspace state. A missing or unreadable state file yields null so
 * callers can treat the workspace as never generated instead of failing.
 */
export async function readWorkspaceState(
  root: string = OUTPUT_ROOT,
): Promise<AnnotationWorkspaceState | null> {
  let raw: string;
  try {
    raw = await readFile(path.join(root, "state.json"), "utf8");
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== STATE_VERSION) {
    return null;
  }
  const surfaces = isRecord(parsed.surfaces) ? parsed.surfaces : {};
  return {
    version: STATE_VERSION,
    namespace:
      typeof parsed.namespace === "string" && parsed.namespace
        ? parsed.namespace
        : IDENTITY_NAMESPACE,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    surfaces: surfaces as Record<string, AnnotationSurfaceState>,
    ...(isRecord(parsed.od) ? { od: parsed.od as AnnotationOdLink } : {}),
  };
}

/** Writes the state file through a temporary sibling so a crash keeps the old file. */
export async function writeWorkspaceState(
  state: AnnotationWorkspaceState,
  root: string = OUTPUT_ROOT,
): Promise<void> {
  await mkdir(root, { recursive: true });
  const target = path.join(root, "state.json");
  const temporary = target + ".tmp-" + process.pid;
  await writeFile(temporary, JSON.stringify(state, null, 2) + "\n", "utf8");
  await rename(temporary, target);
}

/**
 * Adopts identities from a previously generated page.
 *
 * Open Design writes data-od-comment-id into the page when comments are
 * prepared, so the previous page is the only place those identities exist.
 * Anchors without a valid identity are ignored; the first anchor wins when an
 * identity appears twice.
 */
export function harvestIdentities(html: string): Record<string, string> {
  const dom = new JSDOM(html);
  const adopted: Record<string, string> = {};
  for (const element of Array.from(
    dom.window.document.querySelectorAll("[data-zs-anchor]"),
  )) {
    const anchor = element.getAttribute("data-zs-anchor");
    const uuid = element.getAttribute("data-od-comment-id");
    if (!anchor || !isCommentUuid(uuid) || adopted[anchor]) {
      continue;
    }
    adopted[anchor] = uuid;
  }
  return adopted;
}

/** Keeps the previous entry for surfaces that failed to regenerate. */
export function mergeSurfaceStates(
  previous: Record<string, AnnotationSurfaceState>,
  next: Record<string, AnnotationSurfaceState>,
): Record<string, AnnotationSurfaceState> {
  return { ...previous, ...next };
}

/**
 * Maps a project-relative page path back to its surface id.
 * Returns null for paths that are not generated annotation pages.
 */
export function surfaceIdFromPagePath(
  pagePath: string,
): AnnotationSurfaceId | null {
  const normalized = pagePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const match = /(?:^|\/)pages\/([^/]+)\/index\.html$/.exec(normalized);
  return match ? (match[1] as AnnotationSurfaceId) : null;
}
