import { strict as assert } from "node:assert";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  generateAnnotationPages,
  type AnnotationInspector,
} from "../../scripts/ui-annotation/generate";

const VALID_UUID = "3f2a9c1d-4b6e-5a7f-8c9d-0e1f2a3b4c5d";

function fixture(surface: string) {
  return {
    surface,
    defaultLocale: "en-US",
    locales: {
      "en-US": { surface, locale: "en-US", initial: [], responses: {} },
    },
  };
}

async function createWorkspace(surfaces: string[]) {
  const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-generate-"));
  const fixtureRoot = path.join(root, "fixtures");
  await mkdir(fixtureRoot, { recursive: true });
  for (const surface of surfaces) {
    await writeFile(
      path.join(fixtureRoot, surface + ".json"),
      JSON.stringify(fixture(surface)),
      "utf8",
    );
  }
  return { root, fixtureRoot };
}

function createInspector(fail?: (pagePath: string) => boolean) {
  const inspected: string[] = [];
  const inspector: AnnotationInspector = {
    async inspect(pagePath: string) {
      inspected.push(pagePath);
      if (fail?.(pagePath)) {
        throw new Error("inspect failed");
      }
      return {
        identities: { "main:0": VALID_UUID },
        sourceMap: {
          "main:0": {
            anchor: "main:0",
            precision: "exact",
            location: { file: "src/workspaceApp.ts", line: 1, column: 1 },
            fallbackAnchor: null,
            structuralPath: "main:0",
            textSample: "",
          },
        },
        consoleErrors: [],
      };
    },
    async close() {
      return undefined;
    },
  };
  return { inspector, inspected };
}

const fixedNow = () => new Date("2026-02-03T04:05:06.000Z");

describe("annotation page generation", () => {
  it("generates a standalone page with injected scripts, assets and state", async () => {
    const { root, fixtureRoot } = await createWorkspace([
      "workspace",
      "dashboard",
      "synthesis",
    ]);
    const { inspector, inspected } = createInspector();
    const outcome = await generateAnnotationPages({
      surfaces: ["workspace"],
      root,
      fixtureRoot,
      openInspector: async () => inspector,
      now: fixedNow,
    });

    assert.equal(outcome.aborted, undefined);
    assert.equal(outcome.results.length, 1);
    assert.equal(outcome.results[0].ok, true);
    assert.equal(outcome.results[0].page, "pages/workspace/index.html");
    assert.deepEqual(inspected, ["pages/workspace/index.html"]);

    const html = await readFile(
      path.join(root, "pages", "workspace", "index.html"),
      "utf8",
    );
    const order = [
      "assets/fixtures.js",
      "assets/page-config.js",
      "assets/annotation-host.js",
      "assets/app.bundle.js",
    ].map((entry) => html.indexOf(entry));
    for (const index of order) {
      assert.ok(index >= 0);
    }
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );

    const bundle = await readFile(
      path.join(root, "pages", "workspace", "assets", "app.bundle.js"),
      "utf8",
    );
    assert.ok(bundle.length > 1000);
    await readFile(
      path.join(root, "pages", "workspace", "assets", "shared__theme.js"),
      "utf8",
    );

    const pageConfig = await readFile(
      path.join(root, "pages", "workspace", "assets", "page-config.js"),
      "utf8",
    );
    assert.match(pageConfig, /zs-annotation-embedded=1/);
    assert.match(pageConfig, /"dashboard-mount"/);
    assert.match(pageConfig, /__ZS_ANNOTATION_FIXTURES__/);

    const state = JSON.parse(
      await readFile(path.join(root, "state.json"), "utf8"),
    ) as { surfaces: Record<string, { identities: Record<string, string> }> };
    assert.equal(state.surfaces.workspace.identities["main:0"], VALID_UUID);
    assert.equal(outcome.state?.surfaces.workspace.stats.anchors, 1);
  });

  it("keeps generating when a referenced non-script asset is missing", async () => {
    const { root, fixtureRoot } = await createWorkspace(["dashboard"]);
    const { inspector } = createInspector();
    const outcome = await generateAnnotationPages({
      surfaces: ["dashboard"],
      root,
      fixtureRoot,
      openInspector: async () => inspector,
      now: fixedNow,
    });
    assert.equal(outcome.results[0].ok, true);
    assert.equal(outcome.results[0].error, undefined);
    await readFile(
      path.join(root, "pages", "dashboard", "assets", "app.js"),
      "utf8",
    );
  });

  it("adopts identities from the previously generated page", async () => {
    const { root, fixtureRoot } = await createWorkspace([
      "workspace",
      "dashboard",
      "synthesis",
    ]);
    const pageDir = path.join(root, "pages", "workspace");
    await mkdir(pageDir, { recursive: true });
    await writeFile(
      path.join(pageDir, "index.html"),
      '<!doctype html><html><body><div data-zs-anchor="main:0" data-od-comment-id="' +
        VALID_UUID +
        '"></div></body></html>',
      "utf8",
    );
    const { inspector } = createInspector();
    await generateAnnotationPages({
      surfaces: ["workspace"],
      root,
      fixtureRoot,
      openInspector: async () => inspector,
      now: fixedNow,
    });
    const pageConfig = await readFile(
      path.join(pageDir, "assets", "page-config.js"),
      "utf8",
    );
    assert.match(pageConfig, new RegExp(VALID_UUID));
  });

  it("isolates a surface without a fixture and keeps generating the rest", async () => {
    const { root, fixtureRoot } = await createWorkspace([
      "workspace",
      "dashboard",
      "synthesis",
    ]);
    const { inspector } = createInspector();
    const outcome = await generateAnnotationPages({
      surfaces: ["workspace", "assistant-shell"],
      root,
      fixtureRoot,
      openInspector: async () => inspector,
      now: fixedNow,
    });
    const bySurface = new Map(
      outcome.results.map((result) => [result.surface, result]),
    );
    assert.equal(bySurface.get("workspace")?.ok, true);
    assert.equal(bySurface.get("assistant-shell")?.ok, false);
    assert.equal(
      bySurface.get("assistant-shell")?.error?.code,
      "fixture-missing",
    );
    assert.equal(outcome.state?.surfaces["assistant-shell"], undefined);
    await readFile(path.join(root, "pages", "workspace", "index.html"), "utf8");
    await assert.rejects(
      readFile(
        path.join(root, "pages", "assistant-shell", "index.html"),
        "utf8",
      ),
    );
  });

  it("restores the previous page when inspection fails", async () => {
    const { root, fixtureRoot } = await createWorkspace([
      "workspace",
      "dashboard",
      "synthesis",
    ]);
    const pageDir = path.join(root, "pages", "workspace");
    await mkdir(pageDir, { recursive: true });
    const previous = "<!doctype html><html><body>previous</body></html>";
    await writeFile(path.join(pageDir, "index.html"), previous, "utf8");
    const { inspector } = createInspector(() => true);
    const outcome = await generateAnnotationPages({
      surfaces: ["workspace"],
      root,
      fixtureRoot,
      openInspector: async () => inspector,
      now: fixedNow,
    });
    assert.equal(outcome.results[0].ok, false);
    assert.equal(outcome.results[0].error?.code, "generate-failed");
    assert.equal(
      await readFile(path.join(pageDir, "index.html"), "utf8"),
      previous,
    );
    assert.equal(outcome.state?.surfaces.workspace, undefined);
  });

  it("aborts without writing anything when the inspector cannot start", async () => {
    const { root, fixtureRoot } = await createWorkspace(["workspace"]);
    const outcome = await generateAnnotationPages({
      surfaces: ["workspace"],
      root,
      fixtureRoot,
      openInspector: async () => {
        throw new Error("chromium missing");
      },
      now: fixedNow,
    });
    assert.equal(outcome.aborted?.code, "browser-unavailable");
    assert.deepEqual(outcome.results, []);
    await assert.rejects(readFile(path.join(root, "state.json"), "utf8"));
    await assert.rejects(
      readFile(path.join(root, "pages", "workspace", "index.html"), "utf8"),
    );
  });
});
