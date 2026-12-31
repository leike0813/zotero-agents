import { strict as assert } from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  loadReleaseAnnouncements,
  RELEASE_ANNOUNCEMENTS_DEFINE,
} from "../../scripts/release-announcements";

describe("release announcements build content", function () {
  let root: string;
  const copy = { title: "Release", intro: "Overview", highlights: ["One"] };
  const page = { locales: { "en-US": copy } };
  function write(id: string, value: unknown) {
    return fs.writeFile(
      path.join(root, "release-announcements", id + ".json"),
      JSON.stringify(value),
    );
  }
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-announcements-"));
    await fs.mkdir(path.join(root, "addon/locale/en-US"), { recursive: true });
    await fs.mkdir(path.join(root, "release-announcements"));
    const images = path.join(root, "addon/content/release-announcements");
    await fs.mkdir(images, { recursive: true });
    await fs.writeFile(path.join(images, "hero.webp"), "fixture");
    await fs.writeFile(path.join(images, "cover#hero.webp"), "fixture");
    await write("welcome", page);
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("collects an added release with a local illustration, structured highlights, and migration action", async () => {
    const release = {
      image: "hero.webp",
      actions: ["migration"],
      locales: {
        "en-US": {
          ...copy,
          highlights: [
            "Plain summary",
            { title: "Structured heading", body: "Detailed explanation" },
          ],
          imageAlt: "Artwork",
          notice: "{dashboard} → {migrations}",
        },
      },
    };
    await write("1.2.3", release);
    assert.deepEqual(await loadReleaseAnnouncements(root), {
      welcome: page,
      "1.2.3": release,
    });
  });

  it("requires a welcome page", async () => {
    await fs.rename(
      path.join(root, "release-announcements/welcome.json"),
      path.join(root, "release-announcements/1.0.0.json"),
    );
    await assert.rejects(loadReleaseAnnouncements(root), /welcome/);
  });
  for (const id of ["v0.9.0", "0.9", "0.09.0", "0.9.0-beta"]) {
    it("rejects noncanonical ID " + id, async () => {
      await write(id, page);
      await assert.rejects(loadReleaseAnnouncements(root), /filename/);
    });
  }

  for (const [name, changes] of Object.entries({
    "missing locale": { locales: {} },
    "unrecognized locale": { locales: { ...page.locales, unknown: copy } },
    "unknown action": { actions: ["run"] },
    "non-array actions": { actions: "help" },
    "nested image": { image: "folder/hero.webp" },
    "image traversal": { image: "../hero.webp" },
    "URL fragment": {
      image: "cover#hero.webp",
      locales: { "en-US": { ...copy, imageAlt: "Cover" } },
    },
    "unsupported image": { image: "image.svg" },
    "missing image": { image: "absent.png" },
    "missing image description": { image: "hero.webp" },
    "missing migration notice": { actions: ["migration"] },
  })) {
    it("rejects " + name, async () => {
      await write("1.0.0", { ...page, ...changes });
      await assert.rejects(loadReleaseAnnouncements(root), /1\.0\.0/);
    });
  }

  for (const [name, changes] of Object.entries({
    "blank title": { title: " " },
    "missing intro": { intro: undefined },
    "empty list": { highlights: [] },
    "blank highlight": { highlights: [" "] },
    "blank structured highlight title": {
      highlights: [{ title: " ", body: "Detail" }],
    },
    "blank structured highlight body": {
      highlights: [{ title: "Heading", body: " " }],
    },
    "unknown structured highlight field": {
      highlights: [{ title: "Heading", body: "Detail", extra: "x" }],
    },
    "invalid notice": { notice: 42 },
    "unknown field": { body: "text" },
    "blank image description": { imageAlt: " " },
    "missing dashboard label": { notice: "{migrations}" },
    "missing migrations label": { notice: "{dashboard}" },
  })) {
    it("identifies the affected language for " + name, async () => {
      await write("1.0.0", {
        actions: ["migration"],
        locales: {
          "en-US": {
            ...copy,
            notice: "{dashboard} → {migrations}",
            ...changes,
          },
        },
      });
      await assert.rejects(loadReleaseAnnouncements(root), /en-US/);
    });
  }
});

describe("packaged announcements", function () {
  it("embeds the actual catalog in the plugin only", async () => {
    const { default: config } = await import("../../zotero-plugin.config");
    const main = {
      entryPoints: ["src/index.ts"],
      define: { EXISTING: "true" } as Record<string, string>,
    };
    const other = { entryPoints: ["src/workspaceApp.ts"], define: {} };
    const init = config.build?.hooks?.["build:init"];
    assert.equal(typeof init, "function");
    if (typeof init !== "function") return;
    await init({ build: { esbuildOptions: [other, main] } } as Parameters<
      typeof init
    >[0]);
    assert.equal(main.define.EXISTING, "true");
    assert.deepEqual(other.define, {});
    assert.deepEqual(
      JSON.parse(main.define[RELEASE_ANNOUNCEMENTS_DEFINE]),
      await loadReleaseAnnouncements(),
    );
  });
});
