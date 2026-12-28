import { config } from "../../package.json";
import { getString, getStringOrFallback } from "../utils/locale";
import type {
  AnnouncementAction,
  AnnouncementPage,
} from "./releaseAnnouncementContent";
import {
  RELEASE_REPOSITORY_URL,
  resolveAnnouncementStar,
} from "./releaseAnnouncementStar";

type PageAction = Exclude<AnnouncementAction, "migration">;
const PAGE_ACTION_LABELS: Record<
  PageAction,
  { key: string; fallback: string }
> = {
  content: {
    key: "release-announcement-action-content",
    fallback: "Open plugin settings",
  },
  settings: {
    key: "release-announcement-action-settings",
    fallback: "Configure AI models",
  },
  workspace: {
    key: "release-announcement-action-workspace",
    fallback: "Open chat sidebar",
  },
  help: {
    key: "release-announcement-action-help",
    fallback: "View help guide",
  },
};

const SVG_NS = "http://www.w3.org/2000/svg";
const GITHUB_MARK_PATH =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

function formatRepositoryDisplay(url: string) {
  return url.replace(/^https?:\/\/github\.com\//i, "");
}

function createGithubIcon(doc: Document) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "zs-release-announcement-repo-icon");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", GITHUB_MARK_PATH);
  svg.append(path);
  return svg;
}

export function openReleaseAnnouncementDialog(args: {
  pages: AnnouncementPage[];
  debug: boolean;
  onShown(id: string): void;
  onClosed(): void;
  onMigration(): void;
  onAction(action: AnnouncementAction): void;
  onReadAll(): void;
}) {
  const rootId = "zs-release-announcement-root";
  const pages = args.pages.slice();
  const dialog = new ztoolkit.Dialog(1, 1).addCell(0, 0, {
    tag: "main",
    namespace: "html",
    id: rootId,
  });
  let closed = false;
  let controller: AbortController | undefined;
  let pageIndex = 0;
  let hasMigrationPreview = false;
  let article: HTMLElement | undefined;
  let previousButton: HTMLButtonElement | undefined;
  let nextButton: HTMLButtonElement | undefined;
  let doneButton: HTMLButtonElement | undefined;
  let readAllButton: HTMLButtonElement | undefined;
  let migrationStatus: HTMLParagraphElement | undefined;
  let migrationButton: HTMLButtonElement | undefined;
  let removeKeydown: (() => void) | undefined;
  const readPages = new Set<number>();
  const navItems: Array<{
    button: HTMLButtonElement;
    dot: HTMLSpanElement;
    label: string;
    index: number;
  }> = [];

  function finishClosed() {
    if (closed) return;
    closed = true;
    removeKeydown?.();
    removeKeydown = undefined;
    controller?.abort();
    controller = undefined;
    args.onClosed();
  }

  function close() {
    if (closed) return;
    try {
      dialog.window?.close();
    } finally {
      finishClosed();
    }
  }

  function applyMigrationPreview() {
    if (!migrationButton || !migrationStatus) return;
    migrationStatus.hidden = !hasMigrationPreview;
    if (hasMigrationPreview) {
      migrationStatus.textContent = getString(
        "release-announcement-migration-found",
      );
      migrationButton.textContent = getString(
        "release-announcement-migration-preview",
      );
    } else {
      migrationButton.textContent = getString(
        "release-announcement-migration-open",
      );
    }
  }

  function syncNavigation() {
    const unreadLabel = getStringOrFallback(
      "release-announcement-unread",
      "Unread",
    );
    for (const item of navItems) {
      const active = item.index === pageIndex;
      const unread = !readPages.has(item.index);
      item.button.classList.toggle("is-active", active);
      if (active) {
        item.button.setAttribute("aria-current", "page");
      } else {
        item.button.removeAttribute("aria-current");
      }
      item.button.setAttribute(
        "aria-label",
        unread ? `${item.label} · ${unreadLabel}` : item.label,
      );
      item.dot.hidden = !unread;
    }
  }

  function updateFooter() {
    if (!previousButton || !nextButton || !doneButton || !readAllButton) return;
    const hasPages = pages.length > 0;
    const first = pageIndex <= 0;
    const last = pageIndex >= pages.length - 1;
    previousButton.hidden = !hasPages || first;
    nextButton.hidden = !hasPages || last;
    doneButton.hidden = !hasPages || !last;
    readAllButton.hidden =
      args.debug ||
      !hasPages ||
      pages.length <= 1 ||
      readPages.size >= pages.length;
  }

  function showPage(index: number) {
    if (closed || !article || index < 0 || index >= pages.length) return;
    if (index === pageIndex && readPages.has(index)) {
      syncNavigation();
      return;
    }
    pageIndex = index;
    readPages.add(index);
    renderPage();
    article.scrollTop = 0;
    syncNavigation();
    updateFooter();

    const doc = article.ownerDocument;
    const active = doc?.activeElement as HTMLElement | null;
    if (active === previousButton && previousButton?.hidden) {
      (nextButton && !nextButton.hidden ? nextButton : doneButton)?.focus();
    } else if (active === nextButton && nextButton?.hidden) {
      doneButton?.focus();
    } else if (
      !active ||
      active === doc?.body ||
      !active.isConnected ||
      active.hidden
    ) {
      article.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    }
    args.onShown(pages[index].id);
  }

  function renderPage() {
    if (!article) return;
    const doc = article.ownerDocument;
    const page = pages[pageIndex];
    migrationButton = undefined;
    migrationStatus = undefined;
    article.replaceChildren();
    if (!page) return;

    function append<K extends keyof HTMLElementTagNameMap>(
      parent: Element,
      tag: K,
      className?: string,
      text?: string,
    ) {
      const element = doc.createElement(tag);
      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;
      parent.append(element);
      return element;
    }

    article.dataset.pageId = page.id;
    const inner = append(article, "div", "zs-release-announcement-page-inner");
    const header = append(
      inner,
      "header",
      "zs-release-announcement-page-header",
    );
    const welcomeLabel = getStringOrFallback(
      "release-announcement-welcome",
      "Get started",
    );
    const kickerText = page.id === "welcome" ? welcomeLabel : `v${page.id}`;
    append(header, "p", "zs-release-announcement-kicker", kickerText);
    const heading = append(header, "h1", undefined, page.title);
    heading.id = "zs-release-announcement-title";
    heading.tabIndex = -1;
    append(header, "p", "zs-release-announcement-intro", page.intro);

    if (page.image) {
      const figure = append(inner, "figure", "zs-release-announcement-hero");
      const image = append(figure, "img");
      image.src = page.image;
      image.alt = page.imageAlt || "";
      image.decoding = "async";
      image.addEventListener("error", () => figure.remove());
    }

    if (page.highlights.length > 0) {
      const list = append(inner, "ol", "zs-release-announcement-highlights");
      page.highlights.forEach((highlight, index) => {
        const item = append(list, "li", "zs-release-announcement-highlight");
        const marker = append(
          item,
          "span",
          "zs-release-announcement-highlight-index",
          String(index + 1).padStart(2, "0"),
        );
        marker.setAttribute("aria-hidden", "true");
        const content = append(
          item,
          "div",
          "zs-release-announcement-highlight-content",
        );
        if (typeof highlight === "string") {
          append(
            content,
            "p",
            "zs-release-announcement-highlight-body",
            highlight,
          );
        } else {
          append(
            content,
            "h2",
            "zs-release-announcement-highlight-title",
            highlight.title,
          );
          append(
            content,
            "p",
            "zs-release-announcement-highlight-body",
            highlight.body,
          );
        }
      });
    }

    const pageActions = page.actions || [];
    const hasMigration = pageActions.includes("migration");
    let notice: HTMLElement | undefined;
    if (page.notice) {
      notice = append(inner, "section", "zs-release-announcement-notice");
      notice.setAttribute("role", "note");
      append(notice, "p", undefined, page.notice);
    }
    if (hasMigration) {
      migrationStatus = append(
        notice ?? inner,
        "p",
        "zs-release-announcement-migration-status",
      );
      migrationStatus.dataset.role = "migration-status";
      migrationStatus.setAttribute("role", "status");
      migrationStatus.hidden = true;
    }

    if (pageActions.length > 0) {
      const actions = append(inner, "div", "zs-release-announcement-actions");
      for (const action of pageActions) {
        if (action === "migration") {
          const migration = append(
            actions,
            "button",
            "zs-release-announcement-button zs-release-announcement-button--primary",
            getString("release-announcement-migration-open"),
          );
          migration.type = "button";
          migration.id = "zs-release-announcement-migration-open";
          migration.dataset.role = "migration";
          migration.dataset.action = "migration";
          migrationButton = migration;
          migration.addEventListener("click", () => {
            args.onMigration();
            close();
          });
          continue;
        }
        const definition = PAGE_ACTION_LABELS[action as PageAction];
        if (!definition) continue;
        const actionButton = append(
          actions,
          "button",
          "zs-release-announcement-button zs-release-announcement-button--secondary",
          getStringOrFallback(definition.key, definition.fallback),
        );
        actionButton.type = "button";
        actionButton.dataset.action = action;
        actionButton.addEventListener("click", () => {
          args.onAction(action);
        });
      }
    }
    applyMigrationPreview();
  }

  function mount() {
    const win = dialog.window;
    const doc = win?.document;
    const root = doc?.getElementById(rootId);
    if (!win || !doc || !root || closed) {
      close();
      return;
    }
    root.className = "zs-release-announcement";
    root.classList.toggle("is-single-page", pages.length <= 1);
    root.replaceChildren();
    const sheet = doc.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = `chrome://${config.addonRef}/content/shared/release-announcement.css`;
    doc.head?.append(sheet);

    const nav = doc.createElement("nav");
    nav.className = "zs-release-announcement-nav";
    nav.setAttribute(
      "aria-label",
      getStringOrFallback("release-announcement-nav-label", "Release history"),
    );
    nav.hidden = pages.length <= 1;
    root.append(nav);

    const brand = doc.createElement("div");
    brand.className = "zs-release-announcement-brand";
    const brandIcon = doc.createElement("img");
    brandIcon.className = "zs-release-announcement-brand-icon";
    brandIcon.src = `chrome://${config.addonRef}/content/icons/favicon.png`;
    brandIcon.alt = "";
    brandIcon.setAttribute("aria-hidden", "true");
    brandIcon.addEventListener("error", () => brandIcon.remove());
    const brandName = doc.createElement("span");
    brandName.className = "zs-release-announcement-brand-name";
    brandName.textContent = config.addonName;
    brand.append(brandIcon, brandName);
    nav.append(brand);

    const navList = doc.createElement("div");
    navList.className = "zs-release-announcement-nav-list";
    nav.append(navList);

    const welcomeIndex = pages.findIndex((page) => page.id === "welcome");
    const welcomeLabel = getStringOrFallback(
      "release-announcement-welcome",
      "Get started",
    );
    const navOrder: Array<{ page: AnnouncementPage; index: number }> = [];
    if (welcomeIndex >= 0) {
      navOrder.push({ page: pages[welcomeIndex], index: welcomeIndex });
    }
    for (let index = pages.length - 1; index >= 0; index -= 1) {
      if (index !== welcomeIndex) {
        navOrder.push({ page: pages[index], index });
      }
    }
    for (const entry of navOrder) {
      const navButton = doc.createElement("button");
      navButton.type = "button";
      navButton.className =
        entry.page.id === "welcome"
          ? "zs-release-announcement-nav-item"
          : "zs-release-announcement-nav-item is-version";
      navButton.dataset.pageId = entry.page.id;
      const label = entry.page.id === "welcome" ? welcomeLabel : entry.page.id;
      const labelSpan = doc.createElement("span");
      labelSpan.className = "zs-release-announcement-nav-label";
      labelSpan.textContent = label;
      const dot = doc.createElement("span");
      dot.className = "zs-release-announcement-unread-dot";
      dot.dataset.role = "unread-dot";
      dot.setAttribute("aria-hidden", "true");
      navButton.append(labelSpan, dot);
      navButton.addEventListener("click", () => showPage(entry.index));
      navList.append(navButton);
      navItems.push({
        button: navButton,
        dot,
        label,
        index: entry.index,
      });
    }

    article = doc.createElement("article");
    article.className = "zs-release-announcement-page";
    article.tabIndex = -1;
    root.append(article);

    const footer = doc.createElement("footer");
    footer.className = "zs-release-announcement-footer";
    root.append(footer);
    const starArea = doc.createElement("div");
    starArea.className = "zs-release-announcement-footer-star";
    const invite = doc.createElement("p");
    invite.className = "zs-release-announcement-star-invite";
    invite.textContent = getString("release-announcement-star-invite");
    const repoRow = doc.createElement("div");
    repoRow.className = "zs-release-announcement-repo-row";
    const repoLink = doc.createElement("a");
    const repoPath = formatRepositoryDisplay(RELEASE_REPOSITORY_URL);
    repoLink.className = "zs-release-announcement-repo-link";
    repoLink.href = RELEASE_REPOSITORY_URL;
    repoLink.title = RELEASE_REPOSITORY_URL;
    repoLink.setAttribute("aria-label", `GitHub ${repoPath}`);
    const repoLabel = doc.createElement("span");
    repoLabel.className = "zs-release-announcement-repo-label";
    repoLabel.textContent = repoPath;
    repoLink.append(createGithubIcon(doc), repoLabel);
    repoLink.addEventListener("click", (event) => {
      event.preventDefault();
      Zotero.launchURL(RELEASE_REPOSITORY_URL);
    });
    const starStatus = doc.createElement("span");
    starStatus.className = "zs-release-announcement-star-status";
    starStatus.setAttribute("role", "status");
    repoRow.append(repoLink, starStatus);
    starArea.append(invite, repoRow);

    const footerActions = doc.createElement("div");
    footerActions.className = "zs-release-announcement-footer-actions";
    function footerButton(
      role: string,
      label: string,
      variant: "primary" | "secondary" | "ghost",
    ) {
      const element = doc.createElement("button");
      element.type = "button";
      element.className = `zs-release-announcement-button zs-release-announcement-button--${variant}`;
      element.dataset.role = role;
      element.textContent = label;
      footerActions.append(element);
      return element;
    }
    readAllButton = footerButton(
      "read-all",
      getStringOrFallback(
        "release-announcement-mark-all-read",
        "Mark all as read",
      ),
      "ghost",
    );
    previousButton = footerButton(
      "previous",
      getStringOrFallback("release-announcement-previous", "Previous"),
      "secondary",
    );
    nextButton = footerButton(
      "next",
      getStringOrFallback("release-announcement-next", "Next"),
      "primary",
    );
    doneButton = footerButton(
      "done",
      getStringOrFallback("release-announcement-done", "Done"),
      "primary",
    );
    readAllButton.addEventListener("click", () => {
      if (args.debug || pages.length <= 1 || readPages.size >= pages.length) {
        return;
      }
      for (let index = 0; index < pages.length; index += 1) {
        readPages.add(index);
      }
      syncNavigation();
      updateFooter();
      args.onReadAll();
      close();
    });
    previousButton.addEventListener("click", () => showPage(pageIndex - 1));
    nextButton.addEventListener("click", () => showPage(pageIndex + 1));
    doneButton.addEventListener("click", close);
    footer.append(starArea, footerActions);

    const onKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft" && pageIndex > 0) {
        event.preventDefault();
        showPage(pageIndex - 1);
      } else if (event.key === "ArrowRight" && pageIndex < pages.length - 1) {
        event.preventDefault();
        showPage(pageIndex + 1);
      }
    };
    win.addEventListener("keydown", onKeydown);
    removeKeydown = () => win.removeEventListener("keydown", onKeydown);

    updateFooter();
    if (pages.length > 0) {
      pageIndex = 0;
      showPage(0);
    } else {
      article.focus({ preventScroll: true });
    }

    void resolveAnnouncementStar().then((star) => {
      if (!star || closed) return;
      const starButton = doc.createElement("button");
      starButton.type = "button";
      starButton.className =
        "zs-release-announcement-button zs-release-announcement-button--ghost zs-release-announcement-star-action";
      starButton.dataset.role = "star";
      starButton.textContent = getString("release-announcement-star-action");
      repoRow.insertBefore(starButton, starStatus);
      starButton.addEventListener("click", async () => {
        if (starButton.disabled || closed) return;
        starButton.disabled = true;
        starStatus.textContent = getString("release-announcement-star-pending");
        controller = new (win as Window & typeof globalThis).AbortController();
        const ok = await star(controller.signal);
        if (closed) return;
        starStatus.textContent = getString(
          ok
            ? "release-announcement-star-success"
            : "release-announcement-star-failed",
        );
        starButton.disabled = ok;
      });
    });
  }

  dialog
    .setDialogData({
      loadCallback: () => {
        try {
          mount();
        } catch (error) {
          close();
          console.warn("[release-announcement] render failed", error);
        }
      },
      unloadCallback: finishClosed,
    })
    .open(pages[0]?.title || "Zotero Agents", {
      centerscreen: true,
      resizable: true,
      fitContent: false,
      width: 780,
      height: 680,
    });

  return {
    close,
    showMigrationPreview: () => {
      if (closed) return;
      hasMigrationPreview = true;
      applyMigrationPreview();
    },
    focus: () => {
      if (closed) return;
      const win = dialog.window;
      if (!win || win.closed) return;
      win.focus();
    },
  };
}
