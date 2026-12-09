import { config } from "../../package.json";
import { getString } from "../utils/locale";
import {
  RELEASE_REPOSITORY_URL,
  resolveAnnouncementStar,
} from "./releaseAnnouncementStar";

export function openReleaseAnnouncementDialog(args: {
  title: string;
  intro: string;
  highlights: readonly string[];
  migration?: string;
  onMigration(): void;
  onShown(): void;
  onClosed(): void;
}) {
  const rootId = "zs-release-announcement-root";
  const dialog = new ztoolkit.Dialog(1, 1).addCell(0, 0, {
    tag: "main",
    namespace: "html",
    id: rootId,
  });
  let closed = false;
  let controller: AbortController | undefined;
  let hasPreview = false;
  let migrationButton: HTMLButtonElement | undefined;
  let found: HTMLElement | undefined;

  function updatePreview() {
    if (!found || !migrationButton || !hasPreview) return;
    found.hidden = false;
    found.textContent = getString("release-announcement-migration-found");
    migrationButton.textContent = getString(
      "release-announcement-migration-preview",
    );
  }
  function close() {
    if (!closed) dialog.window?.close();
  }
  function onClosed() {
    if (closed) return;
    closed = true;
    controller?.abort();
    args.onClosed();
  }

  function mount() {
    const win = dialog.window;
    const doc = win?.document;
    const root = doc?.getElementById(rootId);
    if (!win || !doc || !root || closed) {
      close();
      return;
    }
    const sheet = doc.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = `chrome://${config.addonRef}/content/shared/release-announcement.css`;
    doc.head?.append(sheet);
    function append<K extends keyof HTMLElementTagNameMap>(
      parent: Element,
      tag: K,
      text?: string,
    ) {
      const element = parent.ownerDocument!.createElement(tag);
      if (text) element.textContent = text;
      parent.append(element);
      return element;
    }
    append(root, "h1", args.title);
    append(root, "p", args.intro);
    const list = append(root, "ul");
    for (const highlight of args.highlights) append(list, "li", highlight);
    if (args.migration) {
      const section = append(root, "section");
      append(section, "p", args.migration);
      found = append(section, "p");
      found.hidden = true;
      found.setAttribute("role", "status");
      migrationButton = append(
        section,
        "button",
        getString("release-announcement-migration-open"),
      );
      migrationButton.id = "zs-release-announcement-migration-open";
      migrationButton.onclick = () => {
        args.onMigration();
        close();
      };
      updatePreview();
    }
    const footer = append(root, "footer");
    append(footer, "p", getString("release-announcement-star-invite"));
    const status = append(footer, "div");
    status.setAttribute("role", "status");
    const link = append(footer, "a", RELEASE_REPOSITORY_URL);
    link.href = RELEASE_REPOSITORY_URL;
    link.onclick = (event) => {
      event.preventDefault();
      Zotero.launchURL(RELEASE_REPOSITORY_URL);
    };
    const actions = append(root, "div");
    actions.className = "actions";
    const done = append(actions, "button", getString("task-dashboard-close"));
    done.onclick = close;
    win.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape") {
        event.preventDefault();
        close();
      }
    });
    args.onShown();
    void resolveAnnouncementStar().then((star) => {
      if (!star || closed) return;
      const button = append(
        actions,
        "button",
        getString("release-announcement-star-action"),
      );
      actions.insertBefore(button, done);
      button.onclick = async () => {
        if (button.disabled || closed) return;
        button.disabled = true;
        status.textContent = getString("release-announcement-star-pending");
        controller = new (win as Window & typeof globalThis).AbortController();
        const ok = await star(controller.signal);
        if (closed) return;
        status.textContent = getString(
          ok
            ? "release-announcement-star-success"
            : "release-announcement-star-failed",
        );
        button.disabled = ok;
      };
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
      unloadCallback: onClosed,
    })
    .open(args.title, {
      centerscreen: true,
      resizable: true,
      fitContent: false,
      width: 650,
      height: 600,
    });
  return {
    close,
    showMigrationPreview: () => {
      hasPreview = true;
      updatePreview();
    },
  };
}
