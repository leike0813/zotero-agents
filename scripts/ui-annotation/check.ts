import { readFile } from "node:fs/promises";
import path from "node:path";

import { OUTPUT_ROOT } from "./paths";
import { readWorkspaceState, type AnnotationWorkspaceState } from "./state";

/** Open Design refuses preview documents larger than this. */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;

export type CheckProblem = { surface: string; code: string; message: string };

export type CheckSurfaceSummary = {
  surface: string;
  page: string;
  bytes: number;
  anchors: number;
  exact: number;
  nearestAncestor: number;
  structural: number;
};

export type CheckReport = {
  ok: boolean;
  problems: CheckProblem[];
  surfaces: CheckSurfaceSummary[];
};

/**
 * Consistency checks that need only the workspace state.
 *
 * These are the invariants comment read-back depends on: one identity per
 * anchor, one anchor per source entry, and at least one real source location
 * per surface unless the surface declares the file that owns it.
 */
export function checkState(
  state: AnnotationWorkspaceState | null,
): CheckProblem[] {
  if (!state) {
    return [
      {
        surface: "*",
        code: "state-missing",
        message: "No annotation workspace state; run generate first.",
      },
    ];
  }

  const problems: CheckProblem[] = [];
  for (const [surfaceId, surface] of Object.entries(state.surfaces)) {
    const seen = new Map<string, string>();
    for (const [anchor, uuid] of Object.entries(surface.identities)) {
      const owner = seen.get(uuid);
      if (owner) {
        problems.push({
          surface: surfaceId,
          code: "duplicate-identity",
          message:
            "Identity " +
            uuid +
            " is used by both " +
            owner +
            " and " +
            anchor +
            ".",
        });
        continue;
      }
      seen.set(uuid, anchor);
      if (!surface.sourceMap[anchor]) {
        problems.push({
          surface: surfaceId,
          code: "anchor-missing-source-map",
          message: "Anchor " + anchor + " has no source map entry.",
        });
      }
    }
    for (const anchor of Object.keys(surface.sourceMap)) {
      if (!surface.identities[anchor]) {
        problems.push({
          surface: surfaceId,
          code: "orphan-source-map",
          message: "Source map entry " + anchor + " has no identity.",
        });
      }
    }
    const located = Object.values(surface.sourceMap).filter(
      (entry) => entry.location !== null,
    );
    if (
      Object.keys(surface.identities).length > 0 &&
      located.length === 0 &&
      !surface.fallbackSource
    ) {
      problems.push({
        surface: surfaceId,
        code: "no-source-locations",
        message: "No anchor resolves to an authoring source location.",
      });
    }
  }
  return problems;
}

function summarize(
  surfaceId: string,
  page: string,
  bytes: number,
  state: AnnotationWorkspaceState,
): CheckSurfaceSummary {
  const surface = state.surfaces[surfaceId];
  const entries = Object.values(surface?.sourceMap ?? {});
  return {
    surface: surfaceId,
    page,
    bytes,
    anchors: Object.keys(surface?.identities ?? {}).length,
    exact: entries.filter((entry) => entry.precision === "exact").length,
    nearestAncestor: entries.filter(
      (entry) => entry.precision === "nearest-ancestor",
    ).length,
    structural: entries.filter((entry) => entry.precision === "structural")
      .length,
  };
}

export async function checkGeneratedPages(
  root: string = OUTPUT_ROOT,
): Promise<CheckReport> {
  const state = await readWorkspaceState(root);
  const problems = checkState(state);
  const surfaces: CheckSurfaceSummary[] = [];

  if (state) {
    for (const [surfaceId, surface] of Object.entries(state.surfaces)) {
      let html = "";
      try {
        html = await readFile(path.join(root, surface.page), "utf8");
      } catch {
        problems.push({
          surface: surfaceId,
          code: "page-missing",
          message: "Generated page " + surface.page + " is not on disk.",
        });
        surfaces.push(summarize(surfaceId, surface.page, 0, state));
        continue;
      }
      const bytes = Buffer.byteLength(html, "utf8");
      if (bytes > MAX_PAGE_BYTES) {
        problems.push({
          surface: surfaceId,
          code: "page-too-large",
          message:
            "Page is " +
            bytes +
            " bytes; Open Design refuses documents over " +
            MAX_PAGE_BYTES +
            ".",
        });
      }
      for (const marker of [
        "assets/fixtures.js",
        "assets/annotation-host.js",
      ]) {
        if (!html.includes(marker)) {
          problems.push({
            surface: surfaceId,
            code: "host-script-missing",
            message: "Page does not load " + marker + ".",
          });
        }
      }
      surfaces.push(summarize(surfaceId, surface.page, bytes, state));
    }
  }

  return { ok: problems.length === 0, problems, surfaces };
}
