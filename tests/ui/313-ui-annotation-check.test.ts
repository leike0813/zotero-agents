import { strict as assert } from "node:assert";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  checkGeneratedPages,
  checkState,
  MAX_PAGE_BYTES,
} from "../../scripts/ui-annotation/check";
import {
  emptyWorkspaceState,
  writeWorkspaceState,
  type AnnotationSurfaceState,
  type AnnotationWorkspaceState,
} from "../../scripts/ui-annotation/state";

const UUID_A = "3f2a9c1d-4b6e-5a7f-8c9d-0e1f2a3b4c5d";
const UUID_B = "9a8b7c6d-5e4f-5a3b-8c2d-1e0f9a8b7c6d";

function sourceEntry(
  anchor: string,
  location: { file: string; line: number; column: number } | null,
) {
  return {
    anchor,
    precision: location ? ("exact" as const) : ("structural" as const),
    location,
    fallbackAnchor: null,
    structuralPath: anchor,
    textSample: "",
  };
}

function surfaceState(
  overrides: Partial<AnnotationSurfaceState> = {},
): AnnotationSurfaceState {
  return {
    surface: "workspace",
    page: "pages/workspace/index.html",
    generatedAt: "2026-01-01T00:00:00.000Z",
    identities: { "main:0": UUID_A },
    sourceMap: {
      "main:0": sourceEntry("main:0", {
        file: "src/workspaceApp.ts",
        line: 3,
        column: 4,
      }),
    },
    warnings: [],
    stats: { anchors: 1, adopted: 1, minted: 0 },
    bytes: 100,
    ...overrides,
  };
}

function stateWith(surface: AnnotationSurfaceState): AnnotationWorkspaceState {
  const state = emptyWorkspaceState("ns");
  state.surfaces.workspace = surface;
  return state;
}

describe("annotation output check", () => {
  it("reports a missing workspace state", () => {
    const problems = checkState(null);
    assert.equal(problems.length, 1);
    assert.equal(problems[0].code, "state-missing");
  });

  it("accepts a consistent surface", () => {
    assert.deepEqual(checkState(stateWith(surfaceState())), []);
  });

  it("reports duplicate identities, missing source entries and orphans", () => {
    const problems = checkState(
      stateWith(
        surfaceState({
          identities: { "main:0": UUID_A, "main:1": UUID_A, "main:2": UUID_B },
          sourceMap: {
            "main:0": sourceEntry("main:0", {
              file: "src/workspaceApp.ts",
              line: 3,
              column: 4,
            }),
            "main:9": sourceEntry("main:9", {
              file: "src/workspaceApp.ts",
              line: 9,
              column: 1,
            }),
          },
        }),
      ),
    );
    const codes = problems.map((problem) => problem.code).sort();
    assert.deepEqual(codes, [
      "anchor-missing-source-map",
      "duplicate-identity",
      "orphan-source-map",
    ]);
  });

  it("reports a surface whose anchors resolve to no source location", () => {
    const problems = checkState(
      stateWith(
        surfaceState({
          sourceMap: { "main:0": sourceEntry("main:0", null) },
        }),
      ),
    );
    assert.deepEqual(
      problems.map((problem) => problem.code),
      ["no-source-locations"],
    );
  });

  it("accepts a surface whose anchors only resolve to the fallback file", () => {
    const problems = checkState(
      stateWith(
        surfaceState({
          sourceMap: { "main:0": sourceEntry("main:0", null) },
          fallbackSource: "src/workspaceApp.ts",
        }),
      ),
    );
    assert.deepEqual(problems, []);
  });

  it("validates generated pages on disk", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-check-"));
    const pageDir = path.join(root, "pages", "workspace");
    await mkdir(pageDir, { recursive: true });
    await writeFile(
      path.join(pageDir, "index.html"),
      '<html><body><script src="./assets/fixtures.js"></script><script src="./assets/annotation-host.js"></script></body></html>',
      "utf8",
    );
    await writeWorkspaceState(stateWith(surfaceState()), root);
    const report = await checkGeneratedPages(root);
    assert.equal(report.ok, true);
    assert.deepEqual(report.problems, []);
    assert.equal(report.surfaces.length, 1);
    assert.equal(report.surfaces[0].exact, 1);
  });

  it("reports missing pages, oversized pages and missing host scripts", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-check-"));
    const pageDir = path.join(root, "pages", "workspace");
    await mkdir(pageDir, { recursive: true });
    await writeFile(
      path.join(pageDir, "index.html"),
      "<html><body>" + "x".repeat(MAX_PAGE_BYTES) + "</body></html>",
      "utf8",
    );
    await writeWorkspaceState(
      stateWith(
        surfaceState({
          page: "pages/workspace/index.html",
        }),
      ),
      root,
    );
    const report = await checkGeneratedPages(root);
    const codes = report.problems.map((problem) => problem.code).sort();
    assert.deepEqual(codes, [
      "host-script-missing",
      "host-script-missing",
      "page-too-large",
    ]);
    assert.equal(report.ok, false);

    const missingRoot = await mkdtemp(
      path.join(os.tmpdir(), "zs-annotation-check-"),
    );
    await writeWorkspaceState(stateWith(surfaceState()), missingRoot);
    const missing = await checkGeneratedPages(missingRoot);
    assert.deepEqual(
      missing.problems.map((problem) => problem.code),
      ["page-missing"],
    );
  });
});
