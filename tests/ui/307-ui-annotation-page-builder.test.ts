import { strict as assert } from "node:assert";

import {
  rewriteCssUrls,
  rewriteSurfaceHtml,
} from "../../scripts/ui-annotation/pageBuilder";

const mapper = (url: string, kind: string) => {
  if (url.startsWith("data:") || url.startsWith("#")) return url;
  if (url === "./missing.js") return null;
  return `./assets/${url.replace(/^\.\//, "").replace(/\//g, "__")}`;
};

describe("annotation page builder", () => {
  it("rewrites assets and appends injected, vendor and bundle scripts in order", () => {
    const html = [
      "<!doctype html>",
      '<html lang="en"><head><meta charset="UTF-8" />',
      '<link rel="stylesheet" href="../shared/theme.css" />',
      '<link rel="stylesheet" href="./styles.css" />',
      '<script src="../shared/theme.js"></script>',
      "<script>window.__inline = 1;</script>",
      "</head><body>",
      '<div id="app"></div>',
      '<img src="./icons/a.svg" />',
      '<script src="./vendor/markdown-it.min.js"></script>',
      '<script src="./app.js"></script>',
      "</body></html>",
    ].join("");

    const result = rewriteSurfaceHtml({
      html,
      mapAsset: mapper,
      injectedScripts: [
        "./assets/fixtures.js",
        "./assets/page-config.js",
        "./assets/annotation-host.js",
      ],
      bundleAssetName: "app.js",
    });

    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.scripts, [
      "./assets/fixtures.js",
      "./assets/page-config.js",
      "./assets/annotation-host.js",
      "./assets/..__shared__theme.js",
      "./assets/vendor__markdown-it.min.js",
      "./assets/app.js",
    ]);
    assert.match(result.html, /<!DOCTYPE html>/i);
    assert.match(result.html, /href="\.\/assets\/\.\.__shared__theme\.css"/);
    assert.match(result.html, /src="\.\/assets\/icons__a\.svg"/);
    assert.match(result.html, /window\.__inline = 1;/);
    const bodyTail = result.html.slice(result.html.lastIndexOf("<script"));
    assert.match(bodyTail, /assets\/app\.js/);
  });

  it("drops assets the mapper refuses and warns about a missing bundle", () => {
    const result = rewriteSurfaceHtml({
      html: '<!doctype html><html><head><link rel="stylesheet" href="./missing.js" /></head><body><script src="./other.js"></script></body></html>',
      mapAsset: mapper,
      injectedScripts: ["./assets/annotation-host.js"],
      bundleAssetName: "app.js",
    });
    assert.equal(result.scripts.length, 2);
    assert.equal(result.scripts.at(-1), "./assets/other.js");
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /bundle/);
    assert.doesNotMatch(result.html, /missing\.js/);
  });

  it("applies frame rewrites and removes unmapped frames", () => {
    const result = rewriteSurfaceHtml({
      html: '<!doctype html><html><body><iframe src="./acp-chat.html"></iframe><iframe src="./gone.html"></iframe><script src="./app.js"></script></body></html>',
      mapAsset: (url) => (url === "./gone.html" ? null : url),
      injectedScripts: [],
      bundleAssetName: "app.js",
      frameRewrites: { "./acp-chat.html": "../assistant-acp-chat/index.html" },
    });
    assert.match(result.html, /src="\.\.\/assistant-acp-chat\/index\.html"/);
    assert.doesNotMatch(result.html, /gone\.html/);
  });

  it("rewrites css url references and reports unmapped ones", () => {
    const result = rewriteCssUrls(
      '@font-face{font-family:x;src:url(fonts/KaTeX_Main.woff2) format("woff2"),url(data:font/woff2;base64,AAA)} .a{background:url("./img/bg.png")} .b{background:url(#gradient)}',
      mapper,
    );
    assert.match(result.css, /url\(\.\/assets\/fonts__KaTeX_Main\.woff2\)/);
    assert.match(result.css, /url\(\.\/assets\/img__bg\.png\)/);
    assert.match(result.css, /url\(data:font\/woff2;base64,AAA\)/);
    assert.match(result.css, /url\(#gradient\)/);
    assert.deepEqual(result.unmapped, []);
  });

  it("reports css urls the mapper refuses", () => {
    const result = rewriteCssUrls(".a{background:url(./missing.js)}", mapper);
    assert.deepEqual(result.unmapped, ["./missing.js"]);
    assert.match(result.css, /missing\.js/);
  });
});
