import { assert } from "chai";
import { createReleaseAnnouncement } from "../../src/modules/releaseAnnouncement";
import {
  selectAnnouncementIds,
  initialAnnouncementVersion,
  localizeReleaseAnnouncement,
} from "../../src/modules/releaseAnnouncementContent";
import {
  createLiteratureMigrationOnboardingCoordinator,
  type LiteratureMigrationOnboardingMarker,
} from "../../src/modules/literatureMigrationOnboarding";

describe("release announcement at startup", function () {
  const saved = new Set<string>();
  beforeEach(() => saved.clear());

  it("distinguishes upgrade events and cold legacy profiles from new installs", () => {
    assert.equal(initialAnnouncementVersion("0.10.0", true, false), "legacy");
    assert.equal(initialAnnouncementVersion("0.10.0", false, true), "legacy");
    assert.equal(initialAnnouncementVersion("0.10.0", false, false), "0.10.0");
  });

  it("selects only applicable pages across first run, upgrades, rollback and preview", () => {
    const ids = ["0.10.0", "welcome", "0.9.0", "0.11.0"];
    const select = (
      firstVersion: string,
      seen: string[] = [],
      version = "0.10.0",
      debug = false,
    ) => selectAnnouncementIds({ ids, firstVersion, seen, version, debug });
    assert.deepEqual(select("legacy"), ["0.9.0", "0.10.0"]);
    assert.deepEqual(select("legacy", ["0.9.0"]), ["0.10.0"]);
    assert.deepEqual(select("0.10.0"), ["welcome", "0.10.0"]);
    assert.deepEqual(select("0.10.0", ["welcome"]), ["0.10.0"]);
    const read = ["welcome", "0.10.0"];
    assert.deepEqual(select("0.10.0", read, "0.10.1"), []);
    assert.deepEqual(select("0.10.0", read, "0.9.0"), []);
    assert.deepEqual(select("0.10.0", read, "0.11.0"), ["0.11.0"]);
    assert.deepEqual(select("0.10.0", read, "0.10.0", true), [
      "welcome",
      "0.9.0",
      "0.10.0",
      "0.11.0",
    ]);
  });

  it("resolves regional locales and falls back to English offline", () => {
    const copy = { title: "title", intro: "intro", highlights: ["item"] };
    const asset = {
      locales: {
        "en-US": copy,
        "zh-CN": { ...copy, title: "简体" },
        "zh-TW": { ...copy, title: "繁體" },
        de: { ...copy, title: "Titel" },
      },
    };
    for (const [locale, expected] of [
      ["zh-Hant-HK", "繁體"],
      ["zh", "简体"],
      ["de-AT", "Titel"],
      ["nl", "title"],
    ]) {
      assert.equal(
        localizeReleaseAnnouncement("welcome", asset, locale).title,
        expected,
      );
    }
  });

  function launch(id: string, debug = false) {
    let callbacks:
      | {
          onShown(id: string): void;
          onReadAll(): void;
          onClosed(): void;
          onMigration(): void;
        }
      | undefined;
    let previews = 0;
    let visits = 0;
    const announcement = createReleaseAnnouncement({
      ids: [id, "extra"].filter((value) => debug || !saved.has(value)),
      hasMigration: id === "0.9",
      debug,
      markSeen: (values) => values.forEach((value) => saved.add(value)),
      openMigration: () => visits++,
      openDialog: (events) => {
        assert.isUndefined(callbacks, "one window per startup");
        callbacks = events;
        return {
          focus: () => {},
          close: events.onClosed,
          showMigrationPreview: () => previews++,
        };
      },
    });
    announcement.start();
    announcement.start();
    return {
      announcement,
      callbacks,
      previews: () => previews,
      visits: () => visits,
    };
  }

  it("shows new content once per profile, and once per startup in debug mode", function () {
    const first = launch("0.9");
    assert.isEmpty(saved);
    first.callbacks!.onShown("0.9");
    assert.deepEqual([...saved], ["0.9"]);
    first.callbacks!.onReadAll();
    first.callbacks!.onClosed();
    assert.isUndefined(launch("0.9").callbacks);
    const preview = launch("1.0", true);
    preview.callbacks!.onShown("1.0");
    preview.callbacks!.onReadAll();
    assert.isFalse(saved.has("1.0"));
    assert.exists(launch("0.9", true).callbacks);
    const next = launch("1.0");
    next.callbacks!.onShown("1.0");
    assert.isUndefined(launch("0.9").callbacks);
  });

  it("retries content that never reached the screen", function () {
    launch("0.9").callbacks!.onClosed();
    assert.exists(launch("0.9").callbacks);
  });

  it("keeps the standalone reminder available without a migration page", async () => {
    const { announcement, callbacks } = launch("1.0");
    callbacks!.onShown("1.0");
    assert.isFalse(await announcement.offerMigration(() => assert.fail()));
    callbacks!.onClosed();
  });

  it("opens the issued preview when the scan finishes while the window is loading", async function () {
    const { announcement, callbacks, previews, visits } = launch("0.9");
    const choices: string[] = [];
    const reminder = announcement.offerMigration((choice) =>
      choices.push(choice),
    );
    callbacks!.onShown("0.9");
    await Promise.resolve();
    assert.equal(previews(), 1);
    callbacks!.onMigration();
    callbacks!.onClosed();
    assert.isTrue(await reminder);
    assert.deepEqual(choices, ["open"]);
    assert.equal(visits(), 0);
  });

  it("postpones a visible preview, and leaves later scan results to the migration dialog", async function () {
    const { announcement, callbacks } = launch("0.9");
    callbacks!.onShown("0.9");
    const choices: string[] = [];
    const reminder = announcement.offerMigration((choice) =>
      choices.push(choice),
    );
    await Promise.resolve();
    callbacks!.onClosed();
    assert.isTrue(await reminder);
    assert.deepEqual(choices, ["later"]);
    assert.isFalse(await announcement.offerMigration(() => assert.fail()));
  });
});

describe("literature migration onboarding", function () {
  it("settles scan progress before showing the blocking reminder", async function () {
    const events: string[] = [];
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => null,
      setMarker: () => undefined,
      isBusy: () => false,
      subscribeToChanges: () => () => undefined,
      stopActiveScan: () => undefined,
      scan: async () => ({ ok: true, runId: "run", candidates: [{}] }),
      showProgress: () => ({
        update: () => undefined,
        close: () => events.push("progress-closed"),
      }),
      showReminder: () => {
        events.push("reminder-shown");
      },
      openMigration: () => undefined,
    });

    await coordinator.check();

    assert.deepEqual(events, ["progress-closed", "reminder-shown"]);
    coordinator.shutdown();
  });

  it("checks once for a version, records success, and opens the issued run", async function () {
    let marker: LiteratureMigrationOnboardingMarker | null = null;
    let scans = 0;
    const opened: string[] = [];
    const reminders: Array<(choice: "open" | "later") => void> = [];
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => marker,
      setMarker: (value) => {
        marker = value;
      },
      isBusy: () => false,
      subscribeToChanges: () => () => undefined,
      stopActiveScan: () => undefined,
      scan: async () => {
        scans += 1;
        return {
          ok: true,
          runId: "run-issued",
          candidates: [{ candidateId: "a" }],
        };
      },
      showProgress: () => ({ update: () => undefined, close: () => undefined }),
      showReminder: (args) => {
        reminders.push(args.choose);
      },
      openMigration: (runId) => {
        opened.push(runId);
      },
    });

    await coordinator.check();
    await coordinator.check();

    assert.equal(scans, 1);
    assert.deepEqual(marker, {
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
    });
    assert.lengthOf(reminders, 1);
    reminders[0]("open");
    assert.deepEqual(opened, ["run-issued"]);
    coordinator.shutdown();
  });

  it("keeps failed checks retryable and does not claim success", async function () {
    let marker: LiteratureMigrationOnboardingMarker | null = null;
    let scans = 0;
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => marker,
      setMarker: (value) => {
        marker = value;
      },
      isBusy: () => false,
      subscribeToChanges: () => () => undefined,
      stopActiveScan: () => undefined,
      scan: async () => {
        scans += 1;
        return scans === 1
          ? { ok: false, code: "scan_failed" }
          : { ok: true, runId: "run-retry", candidates: [] };
      },
      showProgress: () => ({ update: () => undefined, close: () => undefined }),
      showReminder: () => {
        throw new Error("empty scan must not remind");
      },
      openMigration: () => undefined,
    });

    await coordinator.check();
    assert.isNull(marker);
    await coordinator.check();
    assert.equal(scans, 2);
    assert.isNotNull(marker);
    coordinator.shutdown();
  });

  it("rechecks when the addon, migration definition, or personal library changes", async function () {
    const markers: LiteratureMigrationOnboardingMarker[] = [
      { addonVersion: "1.2.2", definitionVersion: 7, libraryId: 1 },
      { addonVersion: "1.2.3", definitionVersion: 6, libraryId: 1 },
      { addonVersion: "1.2.3", definitionVersion: 7, libraryId: 2 },
    ];
    for (const previousMarker of markers) {
      let scans = 0;
      const coordinator = createLiteratureMigrationOnboardingCoordinator({
        addonVersion: "1.2.3",
        definitionVersion: 7,
        libraryId: 1,
        getMarker: () => previousMarker,
        setMarker: () => undefined,
        isBusy: () => false,
        subscribeToChanges: () => () => undefined,
        stopActiveScan: () => undefined,
        scan: async () => {
          scans += 1;
          return { ok: true, runId: "run", candidates: [] };
        },
        showProgress: () => ({
          update: () => undefined,
          close: () => undefined,
        }),
        showReminder: () => undefined,
        openMigration: () => undefined,
      });

      await coordinator.check();

      assert.equal(scans, 1);
      coordinator.shutdown();
    }
  });

  it("waits for existing preview work and cancels without marking success on shutdown", async function () {
    let marker: LiteratureMigrationOnboardingMarker | null = null;
    let busy = true;
    let notifyChanged: (() => void) | undefined;
    let scans = 0;
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => marker,
      setMarker: (value) => {
        marker = value;
      },
      isBusy: () => busy,
      subscribeToChanges: (listener) => {
        notifyChanged = listener;
        return () => {
          notifyChanged = undefined;
        };
      },
      stopActiveScan: () => undefined,
      scan: async () => {
        scans += 1;
        return { ok: true, runId: "run", candidates: [] };
      },
      showProgress: () => ({ update: () => undefined, close: () => undefined }),
      showReminder: () => undefined,
      openMigration: () => undefined,
    });

    coordinator.schedule();
    await Promise.resolve();
    assert.equal(scans, 0);
    busy = false;
    notifyChanged?.();
    await coordinator.whenIdle();
    assert.equal(scans, 1);
    coordinator.shutdown();
    assert.isUndefined(notifyChanged);
  });

  it("does not stop another migration while startup is deferred for busy work", async function () {
    let stopRequests = 0;
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => null,
      setMarker: () => undefined,
      isBusy: () => true,
      subscribeToChanges: () => () => undefined,
      stopActiveScan: () => {
        stopRequests += 1;
      },
      scan: async () => ({ ok: true, runId: "run", candidates: [] }),
      showProgress: () => ({ update: () => undefined, close: () => undefined }),
      showReminder: () => undefined,
      openMigration: () => undefined,
    });

    coordinator.schedule();
    coordinator.shutdown();

    assert.equal(stopRequests, 0);
  });

  it("stops an in-flight scan and leaves its version marker unset on shutdown", async function () {
    let marker: LiteratureMigrationOnboardingMarker | null = null;
    let stopRequests = 0;
    let settleScan!: (result: {
      ok: true;
      runId: string;
      candidates: unknown[];
    }) => void;
    const coordinator = createLiteratureMigrationOnboardingCoordinator({
      addonVersion: "1.2.3",
      definitionVersion: 7,
      libraryId: 1,
      getMarker: () => marker,
      setMarker: (value) => {
        marker = value;
      },
      isBusy: () => false,
      subscribeToChanges: () => () => undefined,
      scan: () =>
        new Promise((resolve) => {
          settleScan = resolve;
        }),
      stopActiveScan: () => {
        stopRequests += 1;
      },
      showProgress: () => ({ update: () => undefined, close: () => undefined }),
      showReminder: () => undefined,
      openMigration: () => undefined,
    });

    const checking = coordinator.check();
    await Promise.resolve();
    coordinator.shutdown();
    settleScan({
      ok: true,
      runId: "stopped-run",
      candidates: [{ candidateId: "a" }],
    });
    await checking;

    assert.equal(stopRequests, 1);
    assert.isNull(marker);
  });
});
