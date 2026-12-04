import { strict as assert } from "node:assert";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  emptyWorkspaceState,
  harvestIdentities,
  mergeSurfaceStates,
  readWorkspaceState,
  surfaceIdFromPagePath,
  writeWorkspaceState,
  type AnnotationSurfaceState,
} from "../../scripts/ui-annotation/state";

const VALID_UUID = "3f2a9c1d-4b6e-5a7f-8c9d-0e1f2a3b4c5d";
const OTHER_UUID = "9a8b7c6d-5e4f-5a3b-8c2d-1e0f9a8b7c6d";

function surfaceState(surface: string): AnnotationSurfaceState {
  return {
    surface: surface as AnnotationSurfaceState["surface"],
    page: "pages/" + surface + "/index.html",
    generatedAt: "2026-01-01T00:00:00.000Z",
    identities: { "main:0": VALID_UUID },
    sourceMap: {},
    warnings: [],
    stats: { anchors: 1, adopted: 1, minted: 0 },
    bytes: 10,
  };
}

describe("annotation workspace state", () => {
  it("harvests identities from a previously generated page", () => {
    const html = [
      "<!doctype html><html><body>",
      '<div data-zs-anchor="main:0" data-od-comment-id="' +
        VALID_UUID +
        '"></div>',
      '<div data-zs-anchor="main:1" data-od-comment-id="not-a-uuid"></div>',
      '<div data-zs-anchor="main:2"></div>',
      '<div data-zs-anchor="main:3" data-od-comment-id="' +
        OTHER_UUID +
        '"></div>',
      '<div data-zs-anchor="main:3" data-od-comment-id="' +
        VALID_UUID +
        '"></div>',
      "</body></html>",
    ].join("");
    assert.deepEqual(harvestIdentities(html), {
      "main:0": VALID_UUID,
      "main:3": OTHER_UUID,
    });
  });

  it("maps project-relative page paths back to surfaces", () => {
    assert.equal(
      surfaceIdFromPagePath("pages/dashboard/index.html"),
      "dashboard",
    );
    assert.equal(
      surfaceIdFromPagePath("./pages/assistant-shell/index.html"),
      "assistant-shell",
    );
    assert.equal(
      surfaceIdFromPagePath("pages\\synthesis\\index.html"),
      "synthesis",
    );
    assert.equal(surfaceIdFromPagePath("index.html"), null);
    assert.equal(surfaceIdFromPagePath("pages/dashboard/other.html"), null);
    assert.equal(surfaceIdFromPagePath(""), null);
  });

  it("round-trips the workspace state", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-state-"));
    const state = emptyWorkspaceState("ns");
    state.surfaces.dashboard = surfaceState("dashboard");
    state.od = { projectId: "p1", conversationId: "c1" };
    await writeWorkspaceState(state, root);
    const read = await readWorkspaceState(root);
    assert.ok(read);
    assert.equal(read.namespace, "ns");
    assert.equal(read.surfaces.dashboard.identities["main:0"], VALID_UUID);
    assert.deepEqual(read.od, { projectId: "p1", conversationId: "c1" });
  });

  it("treats missing, unparsable and foreign state files as never generated", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-state-"));
    assert.equal(await readWorkspaceState(root), null);
    await writeFile(path.join(root, "state.json"), "{not json", "utf8");
    assert.equal(await readWorkspaceState(root), null);
    await writeFile(
      path.join(root, "state.json"),
      JSON.stringify({ version: 999, surfaces: {} }),
      "utf8",
    );
    assert.equal(await readWorkspaceState(root), null);
  });

  it("keeps previous entries for surfaces that did not regenerate", () => {
    const previous = { dashboard: surfaceState("dashboard") };
    const next = { synthesis: surfaceState("synthesis") };
    const merged = mergeSurfaceStates(previous, next);
    assert.deepEqual(Object.keys(merged).sort(), ["dashboard", "synthesis"]);
    assert.equal(merged.dashboard.identities["main:0"], VALID_UUID);
  });
});
