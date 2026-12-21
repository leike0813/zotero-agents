type DialogEvents = {
  onShown(): void;
  onClosed(): void;
  onMigration(): void;
};

type AnnouncementWindow = {
  close(): void;
  showMigrationPreview(): void;
};

export function createReleaseAnnouncement(options: {
  id: string;
  debug: boolean;
  hasSeen(id: string): boolean;
  markSeen(id: string): void;
  openDialog(events: DialogEvents): AnnouncementWindow;
  openMigration(): void;
}) {
  let started = false;
  let dialog: AnnouncementWindow | undefined;
  let chooseMigration: ((choice: "open" | "later") => void) | undefined;
  let finishLoading!: (shown: boolean) => void;
  let finishClosing!: () => void;
  const loaded = new Promise<boolean>((resolve) => (finishLoading = resolve));
  const closed = new Promise<void>((resolve) => (finishClosing = resolve));

  function onClosed() {
    dialog = undefined;
    finishLoading(false);
    finishClosing();
    chooseMigration?.("later");
    chooseMigration = undefined;
  }

  function start() {
    if (started) return;
    started = true;
    try {
      if (!options.debug && options.hasSeen(options.id)) {
        onClosed();
        return;
      }
      dialog = options.openDialog({
        onShown: () => {
          finishLoading(true);
          if (!options.debug) options.markSeen(options.id);
        },
        onClosed,
        onMigration: () => {
          if (chooseMigration) {
            chooseMigration("open");
            chooseMigration = undefined;
          } else {
            options.openMigration();
          }
        },
      });
    } catch (error) {
      onClosed();
      throw error;
    }
  }

  async function offerMigration(choose: (choice: "open" | "later") => void) {
    if (!(await loaded) || !dialog) return false;
    dialog.showMigrationPreview();
    chooseMigration = choose;
    await closed;
    return true;
  }

  return { start, closed, offerMigration, close: () => dialog?.close() };
}
