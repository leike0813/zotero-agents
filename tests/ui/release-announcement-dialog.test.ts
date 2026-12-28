import { assert } from "chai";
import { JSDOM } from "jsdom";
import { openReleaseAnnouncementDialog } from "../../src/modules/releaseAnnouncementDialog";
import type { AnnouncementPage } from "../../src/modules/releaseAnnouncementContent";

type CallbackLog = {
  shown: string[];
  actions: string[];
  migrations: number;
  readAll: number;
  closed: number;
};

function makePage(
  id: string,
  patch: Partial<AnnouncementPage> = {},
): AnnouncementPage {
  return {
    id,
    title: `${id} title`,
    intro: `${id} intro`,
    highlights: [`${id} highlight`],
    actions: [],
    ...patch,
  };
}

function openDialog(pages: AnnouncementPage[], debug = false) {
  const dom = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
    { url: "http://localhost" },
  );
  const win = dom.window as unknown as Window & typeof globalThis;
  const doc = win.document;
  const opened: Array<{
    data: { loadCallback?: () => void; unloadCallback?: () => void };
    root: HTMLElement;
    title: string;
    options: Record<string, unknown>;
  }> = [];
  let windowCloseCount = 0;
  let focusCount = 0;
  class FakeDialog {
    window = win;
    data: (typeof opened)[number]["data"] = {};
    root: HTMLElement;

    constructor() {
      this.root = doc.createElement("main");
      this.root.id = "zs-release-announcement-root";
      doc.body.append(this.root);
    }

    addCell(_row: number, _column: number, props: { id?: string }) {
      if (props.id) this.root.id = props.id;
      return this;
    }

    setDialogData(data: (typeof opened)[number]["data"]) {
      this.data = data;
      return this;
    }

    open(title: string, options: Record<string, unknown>) {
      opened.push({
        data: this.data,
        root: this.root,
        title,
        options,
      });
      this.data.loadCallback?.();
      return this;
    }
  }

  const runtime = globalThis as Record<string, unknown>;
  const zotero = Zotero as unknown as { launchURL?: (url: string) => void };
  const previous = {
    addon: runtime.addon,
    ztoolkit: runtime.ztoolkit,
    launchURL: zotero.launchURL,
  };
  const launched: string[] = [];
  const calls: CallbackLog = {
    shown: [],
    actions: [],
    migrations: 0,
    readAll: 0,
    closed: 0,
  };
  runtime.addon = { data: { ztoolkit: {} } };
  runtime.ztoolkit = { Dialog: FakeDialog };
  zotero.launchURL = (url: string) => launched.push(url);
  win.close = () => {
    windowCloseCount += 1;
    opened.at(-1)?.data.unloadCallback?.();
  };
  win.focus = () => {
    focusCount += 1;
  };

  const handle = openReleaseAnnouncementDialog({
    pages,
    debug,
    onShown: (id) => calls.shown.push(id),
    onClosed: () => {
      calls.closed += 1;
    },
    onMigration: () => {
      calls.migrations += 1;
    },
    onAction: (action) => calls.actions.push(action),
    onReadAll: () => {
      calls.readAll += 1;
    },
  });

  return {
    calls,
    handle,
    launched,
    opened,
    root: opened[0]!.root,
    get windowCloseCount() {
      return windowCloseCount;
    },
    get focusCount() {
      return focusCount;
    },
    dispatchKey(key: string) {
      win.dispatchEvent(
        new win.KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    restore() {
      runtime.addon = previous.addon;
      runtime.ztoolkit = previous.ztoolkit;
      zotero.launchURL = previous.launchURL;
    },
  };
}

describe("release announcement dialog", function () {
  it("orders navigation newest-first while paging through pages in source order", function () {
    const pages = [
      makePage("welcome", {
        image:
          "chrome://zotero-skills/content/release-announcements/welcome.webp",
        imageAlt: "Welcome artwork",
        highlights: [
          { title: "Step heading", body: "Step detail" },
          "Plain highlight",
        ],
        actions: ["workspace", "content"],
      }),
      makePage("0.9.0"),
      makePage("0.10.0"),
    ];
    const harness = openDialog(pages);
    try {
      assert.lengthOf(harness.opened, 1);
      const { root } = harness;
      const nav = root.querySelector<HTMLElement>(
        ".zs-release-announcement-nav",
      )!;
      const navButtons = Array.from(
        nav.querySelectorAll<HTMLButtonElement>("button[data-page-id]"),
      );
      assert.deepEqual(
        navButtons.map((button) => button.dataset.pageId),
        ["welcome", "0.10.0", "0.9.0"],
      );
      assert.equal(nav.hidden, false);

      const article = root.querySelector<HTMLElement>("article")!;
      const footer = root.querySelector<HTMLElement>("footer")!;
      assert.exists(article);
      assert.exists(footer);
      assert.strictEqual(footer.parentElement, root);
      assert.isNull(article.querySelector("footer"));
      assert.equal(article.dataset.pageId, "welcome");
      assert.equal(root.querySelector("h1")?.textContent, "welcome title");
      assert.equal(
        article.querySelector<HTMLImageElement>("img")?.getAttribute("src"),
        pages[0]!.image,
      );
      assert.equal(
        article.querySelector<HTMLImageElement>("img")?.getAttribute("alt"),
        pages[0]!.imageAlt,
      );
      assert.equal(article.querySelector("h2")?.textContent, "Step heading");
      assert.lengthOf(article.querySelectorAll("ol > li"), 2);
      assert.deepEqual(harness.calls.shown, ["welcome"]);

      const unreadDot = (id: string) =>
        nav.querySelector<HTMLElement>(
          `button[data-page-id="${id}"] [data-role="unread-dot"]`,
        )!;
      assert.isTrue(unreadDot("welcome").hidden);
      assert.isFalse(unreadDot("0.9.0").hidden);
      assert.isFalse(unreadDot("0.10.0").hidden);

      const next =
        footer.querySelector<HTMLButtonElement>('[data-role="next"]')!;
      const done =
        footer.querySelector<HTMLButtonElement>('[data-role="done"]')!;
      assert.isFalse(next.hidden);
      assert.isTrue(done.hidden);
      next.click();
      assert.equal(article.dataset.pageId, "0.9.0");
      assert.equal(root.querySelector("h1")?.textContent, "0.9.0 title");
      assert.deepEqual(harness.calls.shown, ["welcome", "0.9.0"]);
      assert.isTrue(unreadDot("0.9.0").hidden);

      harness.dispatchKey("ArrowRight");
      assert.equal(article.dataset.pageId, "0.10.0");
      assert.isTrue(next.hidden);
      assert.isFalse(done.hidden);
      harness.dispatchKey("ArrowLeft");
      assert.equal(article.dataset.pageId, "0.9.0");
      assert.isTrue(next.hidden === false && done.hidden === true);

      navButtons[0]!.click();
      assert.equal(article.dataset.pageId, "welcome");
      const link = footer.querySelector<HTMLAnchorElement>("a")!;
      assert.include(link.getAttribute("href") || "", "github.com/");
      link.click();
      assert.deepEqual(harness.launched, [link.href]);

      article
        .querySelector<HTMLButtonElement>('[data-action="workspace"]')!
        .click();
      assert.deepEqual(harness.calls.actions, ["workspace"]);
      assert.equal(harness.calls.migrations, 0);
      assert.equal(harness.calls.closed, 0);
      assert.equal(article.dataset.pageId, "welcome");
      next.click();
      assert.equal(article.dataset.pageId, "0.9.0");
      harness.dispatchKey("ArrowRight");
      assert.equal(article.dataset.pageId, "0.10.0");
      done.click();
      assert.equal(harness.calls.closed, 1);
    } finally {
      harness.restore();
    }
  });

  it("keeps migration preview on the current page, updates the migration page, and routes it separately", function () {
    const pages = [
      makePage("welcome"),
      makePage("0.9.0", {
        notice: "Legacy data can be migrated.",
        actions: ["migration"],
      }),
    ];
    const harness = openDialog(pages);
    try {
      const { root } = harness;
      const article = root.querySelector<HTMLElement>("article")!;
      const next = root.querySelector<HTMLButtonElement>('[data-role="next"]')!;
      next.click();
      assert.equal(article.dataset.pageId, "0.9.0");
      const status = article.querySelector<HTMLElement>(
        '[data-role="migration-status"]',
      )!;
      const migrationButton = article.querySelector<HTMLButtonElement>(
        '[data-action="migration"]',
      )!;
      assert.isTrue(status.hidden);
      const originalLabel = migrationButton.textContent;

      root.querySelector<HTMLButtonElement>('[data-role="previous"]')!.click();
      assert.equal(article.dataset.pageId, "welcome");
      harness.handle.showMigrationPreview();
      assert.equal(article.dataset.pageId, "welcome");
      assert.equal(root.querySelector("h1")?.textContent, "welcome title");

      next.click();
      assert.equal(article.dataset.pageId, "0.9.0");
      const updatedStatus = article.querySelector<HTMLElement>(
        '[data-role="migration-status"]',
      )!;
      const updatedMigrationButton = article.querySelector<HTMLButtonElement>(
        '[data-action="migration"]',
      )!;
      assert.isFalse(updatedStatus.hidden);
      assert.notEqual(updatedMigrationButton.textContent, originalLabel);
      updatedMigrationButton.click();
      assert.equal(harness.calls.migrations, 1);
      assert.isEmpty(harness.calls.actions);
      assert.equal(harness.calls.closed, 1);
    } finally {
      harness.restore();
    }
  });

  it("hides navigation on a single page, hides read-all in debug mode, and supports focus and Escape", function () {
    for (const debug of [false, true]) {
      const harness = openDialog([makePage("welcome")], debug);
      try {
        const { root } = harness;
        const nav = root.querySelector<HTMLElement>(
          ".zs-release-announcement-nav",
        )!;
        const readAll = root.querySelector<HTMLButtonElement>(
          '[data-role="read-all"]',
        )!;
        assert.isTrue(nav.hidden);
        assert.isTrue(readAll.hidden);
        readAll.click();
        assert.equal(harness.calls.readAll, 0);
        assert.isTrue(
          root.querySelector<HTMLButtonElement>('[data-role="previous"]')!
            .hidden,
        );
        assert.isTrue(
          root.querySelector<HTMLButtonElement>('[data-role="next"]')!.hidden,
        );
        assert.isFalse(
          root.querySelector<HTMLButtonElement>('[data-role="done"]')!.hidden,
        );

        harness.handle.focus();
        assert.equal(harness.focusCount, 1);
        harness.dispatchKey("Escape");
        assert.equal(harness.calls.closed, 1);
        assert.equal(harness.windowCloseCount, 1);
        harness.handle.close();
        assert.equal(harness.calls.closed, 1);
        assert.equal(harness.windowCloseCount, 1);
        harness.handle.focus();
        assert.equal(harness.focusCount, 1);
      } finally {
        harness.restore();
      }
    }
  });

  it("marks all announcements read and closes outside debug mode", function () {
    const harness = openDialog([makePage("welcome"), makePage("0.9.0")]);
    try {
      const readAll = harness.root.querySelector<HTMLButtonElement>(
        '[data-role="read-all"]',
      )!;
      assert.isFalse(readAll.hidden);
      readAll.click();
      assert.equal(harness.calls.readAll, 1);
      assert.equal(harness.calls.closed, 1);
      assert.equal(harness.calls.actions.length + harness.calls.migrations, 0);
    } finally {
      harness.restore();
    }
  });

  it("hides read-all once every page has been viewed", function () {
    const harness = openDialog([makePage("welcome"), makePage("0.9.0")]);
    try {
      const readAll = harness.root.querySelector<HTMLButtonElement>(
        '[data-role="read-all"]',
      )!;
      assert.isFalse(readAll.hidden);
      harness.root
        .querySelector<HTMLButtonElement>('[data-role="next"]')!
        .click();
      assert.isTrue(readAll.hidden);
      harness.root
        .querySelector<HTMLButtonElement>('[data-role="previous"]')!
        .click();
      assert.isTrue(readAll.hidden);
      harness.root
        .querySelector<HTMLButtonElement>('[data-role="next"]')!
        .click();
      harness.root
        .querySelector<HTMLButtonElement>('[data-role="done"]')!
        .click();
      assert.equal(harness.calls.readAll, 0);
      assert.equal(harness.calls.closed, 1);
    } finally {
      harness.restore();
    }
  });
});
