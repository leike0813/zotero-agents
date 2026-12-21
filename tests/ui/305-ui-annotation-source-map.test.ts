import { strict as assert } from "node:assert";
import { JSDOM } from "jsdom";

import {
  buildSourceMap,
  parseSourceAttribute,
  resolveElementSource,
} from "../../src/modules/harness/annotation/sourceMap";
import {
  formatSourceAttribute,
  jsxDEV,
  relativizeSourcePath,
  setAnnotationSourceRoot,
} from "../../src/modules/harness/annotation/jsxSourceRuntime";

function createDocument(bodyHtml: string) {
  const dom = new JSDOM(`<!doctype html><html><body>${bodyHtml}</body></html>`);
  const document = dom.window.document;
  return { document, root: document.body };
}

describe("annotation source map", () => {
  it("parses source attributes including windows paths", () => {
    assert.deepEqual(parseSourceAttribute("src/sidebar/a.js:12:34"), {
      file: "src/sidebar/a.js",
      line: 12,
      column: 34,
    });
    assert.deepEqual(parseSourceAttribute("D:\\repo\\src\\a.ts:1:2"), {
      file: "D:\\repo\\src\\a.ts",
      line: 1,
      column: 2,
    });
    assert.equal(parseSourceAttribute("src/a.js"), null);
    assert.equal(parseSourceAttribute(null), null);
  });

  it("resolves exact, nearest-ancestor and structural precision", () => {
    const { document, root } = createDocument(
      '<section data-zs-src="src/a.ts:10:4" data-zs-anchor="section:1"><p data-zs-anchor="section:1/p:1">Hello world</p><span data-zs-anchor="section:1/span:1">x</span></section>',
    );
    const paragraph = document.querySelector("p")!;
    const span = document.querySelector("span")!;
    const exact = resolveElementSource(paragraph, root);
    assert.equal(exact.precision, "nearest-ancestor");
    assert.deepEqual(exact.location, { file: "src/a.ts", line: 10, column: 4 });
    assert.equal(exact.fallbackAnchor, "section:1");
    assert.equal(exact.textSample, "Hello world");

    const structural = resolveElementSource(span, root);
    assert.equal(structural.precision, "nearest-ancestor");

    const detached = document.createElement("div");
    detached.setAttribute("data-zs-anchor", "div:1");
    root.append(detached);
    const fallback = resolveElementSource(detached, root);
    assert.equal(fallback.precision, "structural");
    assert.equal(fallback.location, null);
  });

  it("marks elements that carry their own source attribute as exact", () => {
    const { document, root } = createDocument(
      '<div data-zs-src="src/b.ts:3:9" data-zs-anchor="div:1"></div>',
    );
    const resolved = resolveElementSource(document.querySelector("div")!, root);
    assert.equal(resolved.precision, "exact");
    assert.deepEqual(resolved.location, {
      file: "src/b.ts",
      line: 3,
      column: 9,
    });
  });

  it("builds a map keyed by anchor", () => {
    const { root } = createDocument(
      '<div data-zs-anchor="div:1" data-zs-src="src/c.ts:1:1"></div><p data-zs-anchor="p:1">t</p>',
    );
    const map = buildSourceMap(root);
    assert.deepEqual(Object.keys(map).sort(), ["div:1", "p:1"]);
    assert.equal(map["div:1"].precision, "exact");
  });
});

describe("annotation jsx source runtime", () => {
  it("relativizes source paths against the configured root", () => {
    setAnnotationSourceRoot("D:\\Workspace\\Code\\zotero-agents");
    assert.equal(
      relativizeSourcePath("D:\\Workspace\\Code\\zotero-agents\\src\\a.ts"),
      "src/a.ts",
    );
    assert.equal(
      formatSourceAttribute(
        "D:\\Workspace\\Code\\zotero-agents\\src\\a.ts",
        4,
        8,
      ),
      "src/a.ts:4:8",
    );
    setAnnotationSourceRoot("");
    assert.equal(relativizeSourcePath("/x/y/src/a.ts"), "src/a.ts");
    assert.equal(
      relativizeSourcePath("/x/y/packages/p/src/a.ts"),
      "packages/p/src/a.ts",
    );
  });

  it("injects source attributes on host elements only", () => {
    setAnnotationSourceRoot("/repo");
    const host = jsxDEV(
      "div",
      { class: "a" },
      null,
      false,
      { fileName: "/repo/src/a.ts", lineNumber: 2, columnNumber: 3 },
      undefined,
    );
    assert.equal(host.props["data-zs-src"], "src/a.ts:2:3");

    const already = jsxDEV(
      "div",
      { "data-zs-src": "kept" },
      null,
      false,
      { fileName: "/repo/src/a.ts", lineNumber: 2, columnNumber: 3 },
      undefined,
    );
    assert.equal(already.props["data-zs-src"], "kept");

    const component = jsxDEV(
      function Component() {
        return null;
      },
      {},
      null,
      false,
      { fileName: "/repo/src/a.ts", lineNumber: 2, columnNumber: 3 },
      undefined,
    );
    assert.equal("data-zs-src" in component.props, false);

    const noSource = jsxDEV(
      "div",
      { class: "b" },
      null,
      false,
      undefined,
      undefined,
    );
    assert.equal("data-zs-src" in noSource.props, false);
  });
});
