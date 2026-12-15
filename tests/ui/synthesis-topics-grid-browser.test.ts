import { assert } from "chai";
import { build } from "esbuild";
import { chromium } from "playwright";

describe("Synthesis Topics grid scrolling", function () {
  it("can reach the final card on a full page before paging forward", async function () {
    this.timeout(15_000);
    const bundle = await build({
      stdin: {
        resolveDir: process.cwd(),
        contents: `
          import { h, render } from "preact";
          import { TopicsRegion } from "./src/synthesis/components/TopicsRegion";
          import { narrowTopicArtifactRows } from "./src/synthesis/components/topicsRegionData";
          const rows = narrowTopicArtifactRows(Array.from({ length: 51 }, (_, i) => ({
            id: String(i + 1), title: "Topic " + (i + 1),
          })));
          render(h(TopicsRegion, {
            selection: {
              rows, viewMode: "grid", search: "", sort: "title",
              hasAnyTopics: true, pendingOperationKeys: [], deletedCount: 0,
            },
            t: key => key, onAction: () => {},
          }), document.querySelector("main"));
        `,
      },
      bundle: true,
      write: false,
    });
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 900, height: 640 },
      });
      page.setDefaultTimeout(4_000);
      await page.setContent('<main style="height: 600px"></main>');
      for (const css of [
        "shared/theme",
        "shared/page-chrome",
        "synthesis/styles",
      ]) {
        await page.addStyleTag({ path: `addon/content/${css}.css` });
      }
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const grid = page.locator(".topic-grid");
      await grid.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      const last = grid.getByText("Topic 50", { exact: true });
      await last.click({ trial: true });
      await page.locator('[data-index-direction="next"]').click();
      assert.isTrue(
        await grid.getByText("Topic 51", { exact: true }).isVisible(),
      );
    } finally {
      await browser.close();
    }
  });
});
