import { assert } from "chai";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium, type Browser, type Page } from "playwright";

const root = process.cwd();
const shellHtmlPath = "addon/content/sidebar/assistant-workspace.html";

async function productionShellMarkup() {
  const html = await readFile(shellHtmlPath, "utf8");
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<link\b[^>]*>/gi, "");
}

async function mountShell(page: Page, shellBundle: string) {
  await page.setContent(await productionShellMarkup(), {
    waitUntil: "domcontentloaded",
  });
  // tsx compiles this file with esbuild's keepNames helper, so functions
  // handed to page.evaluate() are wrapped in __name() at runtime.
  await page.addScriptTag({
    content:
      "globalThis.__name = globalThis.__name || function (fn) { return fn; };",
  });
  await page.addStyleTag({
    path: path.join(root, "addon/content/shared/theme.css"),
  });
  await page.addStyleTag({
    path: path.join(root, "addon/content/sidebar/assistant-workspace.css"),
  });
  await page.evaluate(() => {
    (window as Record<string, unknown>).__zsAssistantWorkspaceBridge = {
      postMessage: () => ({ ok: true }),
    };
  });
  await page.addScriptTag({ content: shellBundle });
  await page.evaluate(() => {
    document.dispatchEvent(new Event("DOMContentLoaded"));
  });
  await page.waitForSelector("#assistant-lane-conversations");
}

describe("Assistant Workspace production layout", function () {
  this.timeout(30_000);

  let browser: Browser;
  let shellBundle: string;

  before(async function () {
    const result = await build({
      entryPoints: [path.join(root, "src/sidebar/assistantWorkspaceShell.js")],
      bundle: true,
      write: false,
      format: "iife",
      jsx: "automatic",
      jsxImportSource: "preact",
      platform: "browser",
      target: "firefox115",
      keepNames: true,
    });
    shellBundle = result.outputFiles[0].text;
    browser = await chromium.launch();
  });

  after(async function () {
    await browser?.close();
  });

  it("keeps the five child frames and mounts Pi Skill Runs on its own page", async function () {
    const page = await browser.newPage({
      viewport: { width: 460, height: 720 },
    });
    try {
      await mountShell(page, shellBundle);
      const frames = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll<HTMLIFrameElement>(
            "iframe.assistant-frame",
          ),
        ).map((frame) => ({
          id: frame.id,
          source: frame.getAttribute("src"),
        })),
      );
      assert.deepEqual(frames.map((frame) => frame.id).sort(), [
        "assistant-frame-acp-chat",
        "assistant-frame-acp-skills",
        "assistant-frame-pi-conversations",
        "assistant-frame-pi-skill-runs",
        "assistant-frame-skillrunner",
      ]);
      const piSkillRuns = frames.find(
        (frame) => frame.id === "assistant-frame-pi-skill-runs",
      );
      assert.ok(piSkillRuns);

      const child = await browser.newPage({
        viewport: { width: 460, height: 720 },
      });
      try {
        await child.goto(
          pathToFileURL(
            path.join(root, "addon/content/sidebar/pi-skill-runs.html"),
          ).href,
        );
        const childSource = await child.evaluate(() =>
          document.body.getAttribute("data-source"),
        );
        assert.equal(childSource, "pi-skill-runs");
        assert.equal(
          (await child.evaluate(
            () => document.querySelectorAll("main [data-role]").length,
          )) > 0,
          true,
        );
      } finally {
        await child.close();
      }
    } finally {
      await page.close();
    }
  });

  for (const width of [460, 360]) {
    for (const theme of ["light", "dark"] as const) {
      it(`keeps two navigation rows without vertical overflow at ${width}px in ${theme} mode`, async function () {
        const page = await browser.newPage({
          viewport: { width, height: 720 },
        });
        try {
          await mountShell(page, shellBundle);
          await page.evaluate((nextTheme) => {
            document.documentElement.dataset.zsTheme = nextTheme;
          }, theme);
          await page.locator("#assistant-lane-skill-runs").click();
          await page.waitForSelector("#assistant-tab-pi-skill-runs");

          const geometry = await page.evaluate(() => {
            const element = (selector: string) => {
              const match = document.querySelector<HTMLElement>(selector);
              if (!match) throw new Error(`missing ${selector}`);
              return match;
            };
            const rect = (node: Element) => node.getBoundingClientRect();
            const lanes = element("#assistant-workspace-lanes");
            const sources = element("#assistant-workspace-sources");
            const close = element("#assistant-workspace-close");
            const shell = element("main.assistant-workspace-shell");
            const laneButtons = Array.from(
              lanes.querySelectorAll<HTMLElement>("[data-lane]"),
            );
            const sourceButtons = Array.from(
              sources.querySelectorAll<HTMLElement>("[data-tab]"),
            );
            const counts = sourceButtons.map(
              (button) =>
                button.querySelector(".assistant-nav-count")?.textContent,
            );
            return {
              laneRect: rect(lanes),
              sourceRect: rect(sources),
              closeRect: rect(close),
              shellClientHeight: shell.clientHeight,
              shellScrollHeight: shell.scrollHeight,
              sourceClientHeight: sources.clientHeight,
              sourceScrollHeight: sources.scrollHeight,
              sourceScrollWidth: sources.scrollWidth,
              sourceClientWidth: sources.clientWidth,
              laneWidths: laneButtons.map((button) => rect(button).width),
              sourceRects: sourceButtons.map((button) => rect(button)),
              counts,
            };
          });

          assert.equal(geometry.laneWidths.length, 2);
          assert.isAtMost(
            Math.abs(geometry.laneWidths[0] - geometry.laneWidths[1]),
            1,
          );
          assert.isAtLeast(
            geometry.sourceRect.top,
            geometry.laneRect.bottom - 1,
            "sources must sit below the lane row",
          );
          assert.isBelow(
            geometry.closeRect.top,
            geometry.sourceRect.top,
            "close must stay in the first row",
          );
          assert.isAtLeast(
            geometry.closeRect.left,
            geometry.laneRect.right - 1,
            "close must sit to the right of the lane switcher",
          );
          assert.isAtMost(
            geometry.sourceScrollHeight,
            geometry.sourceClientHeight + 1,
          );
          assert.isAtMost(
            geometry.shellScrollHeight,
            geometry.shellClientHeight + 1,
          );
          if (width === 360) {
            assert.isAtLeast(
              geometry.sourceScrollWidth,
              geometry.sourceClientWidth,
            );
          }
          for (const source of geometry.sourceRects) {
            assert.isAtLeast(source.top, geometry.sourceRect.top - 1);
            assert.isAtMost(source.bottom, geometry.sourceRect.bottom + 1);
          }
          assert.isAtMost(
            Math.max(...geometry.sourceRects.map((rect) => rect.top)) -
              Math.min(...geometry.sourceRects.map((rect) => rect.top)),
            1,
            "source entries must remain on one horizontal row",
          );
          assert.lengthOf(geometry.counts, 3);
          assert.notInclude(geometry.counts, undefined);

          await page
            .locator("main.assistant-workspace-shell")
            .click({ position: { x: 2, y: 2 } });
          await page.keyboard.press("Tab");
          const focusOutline = await page.evaluate(() => {
            const active = document.activeElement as HTMLElement;
            const style = getComputedStyle(active);
            return {
              id: active.id,
              focusVisible: active.matches(":focus-visible"),
              outlineStyle: style.outlineStyle,
              outlineWidth: style.outlineWidth,
            };
          });
          assert.include(focusOutline.id, "assistant-");
          assert.isTrue(focusOutline.focusVisible);
          assert.notEqual(focusOutline.outlineStyle, "none");
          assert.notEqual(focusOutline.outlineWidth, "0px");
        } finally {
          await page.close();
        }
      });
    }
  }

  for (const width of [360, 320]) {
    it(`keeps expanded banner labels on a single line at ${width}px`, async function () {
      const page = await browser.newPage({
        viewport: { width, height: 720 },
      });
      try {
        await page.setContent(
          `<!doctype html>
          <html>
            <body>
              <div class="asst-panel-shell">
                <section class="asst-banner" id="skill-banner">
                  <div class="assistant-banner-expanded-view" data-banner-view="expanded">
                    <div class="assistant-banner-expanded-context">
                      <div class="assistant-banner-expanded-task-header">
                        <div class="assistant-banner-expanded-task-title-row">
                          <span class="assistant-panel-banner-title">Literature Deep Reading Task</span>
                          <span class="assistant-panel-banner-subtitle">literature-deep-reading · req-123456</span>
                        </div>
                        <div class="assistant-panel-banner-meta">
                          <span class="asst-meta-pill assistant-panel-meta-pill">
                            <strong>运行环境</strong>
                            <span>Zotero Agent</span>
                          </span>
                          <span class="asst-meta-pill assistant-panel-meta-pill">
                            <strong>工作目录</strong>
                            <span>C:/Users/example/Documents/Zotero/very-long-workspace-directory-name-for-testing</span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div class="assistant-banner-expanded-status">
                      <span class="assistant-panel-banner-status">运行中</span>
                      <div class="assistant-panel-indicators">
                        <span class="assistant-panel-indicator" data-assistant-indicator-value-visible="true">
                          <span class="asst-led is-success"></span>
                          <span class="assistant-panel-indicator-label">运行环境</span>
                          <strong class="assistant-panel-indicator-value">就绪</strong>
                        </span>
                        <span class="assistant-panel-indicator" data-assistant-indicator-value-visible="true">
                          <span class="asst-led is-warning"></span>
                          <span class="assistant-panel-indicator-label">并发状态</span>
                          <strong class="assistant-panel-indicator-value">Zotero 响应可能会变慢请耐心等待</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
                <section class="asst-banner" id="chat-banner">
                  <div class="assistant-banner-expanded-view" data-banner-view="expanded">
                    <div class="assistant-banner-expanded-context is-chat">
                      <div class="assistant-banner-expanded-selectors is-single">
                        <button type="button" class="assistant-banner-picker-trigger assistant-banner-picker-session">
                          <span class="assistant-banner-picker-tag">会话</span>
                          <span class="assistant-banner-picker-value">关于文献综述与研究方法的长对话标题</span>
                          <span class="assistant-banner-trigger-chevron">▾</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </body>
          </html>`,
          { waitUntil: "domcontentloaded" },
        );
        await page.addScriptTag({
          content:
            "globalThis.__name = globalThis.__name || function (fn) { return fn; };",
        });
        await page.addStyleTag({
          path: path.join(root, "addon/content/shared/theme.css"),
        });
        await page.addStyleTag({
          path: path.join(
            root,
            "addon/content/shared/assistant/assistant-panel-shared.css",
          ),
        });
        const metrics = await page.evaluate(() => {
          const singleLine = (el: HTMLElement) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rects = Array.from(range.getClientRects()).filter(
              (rect) => rect.width > 0 && rect.height > 0,
            );
            const tops = new Set(rects.map((rect) => Math.round(rect.top)));
            return {
              text: el.textContent?.trim() || "",
              lineCount: tops.size,
              height: Math.round(el.getBoundingClientRect().height),
            };
          };
          const metaLabels = Array.from(
            document.querySelectorAll<HTMLElement>(
              "#skill-banner .assistant-panel-meta-pill > strong",
            ),
          ).map(singleLine);
          const indicatorLabels = Array.from(
            document.querySelectorAll<HTMLElement>(
              "#skill-banner .assistant-panel-indicator-label",
            ),
          ).map(singleLine);
          const selectorWrap = document.querySelector<HTMLElement>(
            "#chat-banner .assistant-banner-expanded-selectors.is-single",
          )!;
          const selectorBtn = selectorWrap.querySelector<HTMLElement>(
            ".assistant-banner-picker-session",
          )!;
          const metaRow = document.querySelector<HTMLElement>(
            "#skill-banner .assistant-panel-banner-meta",
          )!;
          return {
            metaLabels,
            indicatorLabels,
            metaOverflowX: metaRow.scrollWidth - metaRow.clientWidth,
            selectorWidthDelta: Math.abs(
              selectorWrap.getBoundingClientRect().width -
                selectorBtn.getBoundingClientRect().width,
            ),
          };
        });
        for (const label of [
          ...metrics.metaLabels,
          ...metrics.indicatorLabels,
        ]) {
          assert.equal(
            label.lineCount,
            1,
            `label "${label.text}" wrapped to ${label.lineCount} lines`,
          );
        }
        assert.isAtMost(metrics.metaOverflowX, 1);
        assert.isAtMost(metrics.selectorWidthDelta, 1);
      } finally {
        await page.close();
      }
    });
  }
});
