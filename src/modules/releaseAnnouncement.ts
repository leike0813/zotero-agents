type DialogEvents = {
  onShown(id: string): void;
  onReadAll(): void;
  onClosed(): void;
  onMigration(): void;
};

type AnnouncementWindow = {
  focus(): void;
  close(): void;
  showMigrationPreview(): void;
};

export function createReleaseAnnouncement(options: {
  ids: string[];
  hasMigration: boolean;
  debug: boolean;
  markSeen(ids: string[]): void;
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
      if (!options.ids.length) {
        onClosed();
        return;
      }
      dialog = options.openDialog({
        onShown: (id) => {
          finishLoading(true);
          if (!options.debug) options.markSeen([id]);
        },
        onReadAll: () => {
          if (!options.debug) options.markSeen(options.ids);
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
    if (!options.hasMigration || !(await loaded) || !dialog) return false;
    dialog.showMigrationPreview();
    chooseMigration = choose;
    await closed;
    return true;
  }

  return {
    start,
    closed,
    offerMigration,
    close: () => dialog?.close(),
    focus: () => {
      dialog?.focus();
      return !!dialog;
    },
  };
}
