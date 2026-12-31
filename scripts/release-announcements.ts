import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import semver from "semver";
import {
  ANNOUNCEMENT_ACTIONS,
  type AnnouncementAsset,
} from "../src/shared/releaseAnnouncement";

export const RELEASE_ANNOUNCEMENTS_DEFINE = "__RELEASE_ANNOUNCEMENTS__";

const ANNOUNCEMENTS_DIR = "release-announcements";
const ASSETS_DIR = "addon/content/release-announcements";
const ACTIONS = new Set<string>(ANNOUNCEMENT_ACTIONS);
const ROOT_FIELDS = new Set(["actions", "image", "locales"]);
const LOCALE_FIELDS = new Set([
  "title",
  "intro",
  "highlights",
  "notice",
  "imageAlt",
]);
const HIGHLIGHT_FIELDS = new Set(["title", "body"]);
const IMAGE_FILE = /^[^/\\\0#?%:]+\.(?:png|webp)$/;
const MIGRATION_PLACEHOLDERS = ["{dashboard}", "{migrations}"] as const;

function invalid(id: string, field: string, problem: string): never {
  throw new Error(
    `Invalid release announcement "${id}" (${field}): ${problem}`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function own(value: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function text(id: string, field: string, value: unknown) {
  if (typeof value !== "string" || value.trim().length === 0) {
    invalid(id, field, "must be a non-empty string");
  }
  return value;
}

function checkFields(
  id: string,
  prefix: string,
  value: Record<string, unknown>,
  allowed: Set<string>,
) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      invalid(
        id,
        prefix ? `${prefix}.${key}` : key,
        "is not a supported field",
      );
    }
  }
}

async function validateImage(id: string, value: unknown, assetsDir: string) {
  if (typeof value !== "string" || !IMAGE_FILE.test(value)) {
    invalid(
      id,
      "image",
      `must be a single .png or .webp filename under ${ASSETS_DIR}`,
    );
  }
  let info;
  try {
    info = await stat(path.join(assetsDir, value));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      invalid(
        id,
        "image",
        `asset ${JSON.stringify(value)} does not exist under ${ASSETS_DIR}`,
      );
    }
    throw error;
  }
  if (!info.isFile()) {
    invalid(id, "image", `asset ${JSON.stringify(value)} must be a file`);
  }
}

function validateLocale(
  id: string,
  locale: string,
  value: unknown,
  requiresMigrationNotice: boolean,
  requiresImageAlt: boolean,
) {
  const field = `locales.${locale}`;
  if (!isRecord(value)) invalid(id, field, "must be an object");
  checkFields(id, field, value, LOCALE_FIELDS);
  text(id, `${field}.title`, value.title);
  text(id, `${field}.intro`, value.intro);
  if (!Array.isArray(value.highlights) || value.highlights.length === 0) {
    invalid(id, `${field}.highlights`, "must contain at least one highlight");
  }
  value.highlights.forEach((highlight, index) => {
    const highlightField = `${field}.highlights[${index}]`;
    if (typeof highlight === "string") {
      text(id, highlightField, highlight);
      return;
    }
    if (!isRecord(highlight)) {
      invalid(
        id,
        highlightField,
        "must be a non-empty string or a { title, body } object",
      );
    }
    checkFields(id, highlightField, highlight, HIGHLIGHT_FIELDS);
    text(id, `${highlightField}.title`, highlight.title);
    text(id, `${highlightField}.body`, highlight.body);
  });
  const notice = own(value, "notice")
    ? text(id, `${field}.notice`, value.notice)
    : undefined;
  if (requiresMigrationNotice) {
    if (!notice) {
      invalid(id, `${field}.notice`, "is required for migration actions");
    }
    for (const placeholder of MIGRATION_PLACEHOLDERS) {
      if (!notice.includes(placeholder)) {
        invalid(
          id,
          `${field}.notice`,
          `must contain the ${placeholder} placeholder`,
        );
      }
    }
  }
  const imageAlt = own(value, "imageAlt")
    ? text(id, `${field}.imageAlt`, value.imageAlt)
    : undefined;
  if (requiresImageAlt && !imageAlt) {
    invalid(id, `${field}.imageAlt`, "is required when image is set");
  }
}

async function validateAnnouncement(
  id: string,
  value: unknown,
  localeNames: readonly string[],
  assetsDir: string,
): Promise<AnnouncementAsset> {
  if (!isRecord(value)) invalid(id, "root", "must be a JSON object");
  checkFields(id, "", value, ROOT_FIELDS);
  if (own(value, "actions")) {
    const actions = value.actions;
    if (
      !Array.isArray(actions) ||
      actions.some(
        (action) => typeof action !== "string" || !ACTIONS.has(action),
      )
    ) {
      invalid(
        id,
        "actions",
        `must contain only ${ANNOUNCEMENT_ACTIONS.join(", ")}`,
      );
    }
  }
  const hasImage = own(value, "image");
  if (hasImage) await validateImage(id, value.image, assetsDir);
  const locales = value.locales;
  if (!isRecord(locales)) invalid(id, "locales", "must be an object");
  const expectedLocales = new Set(localeNames);
  for (const locale of Object.keys(locales)) {
    if (!expectedLocales.has(locale)) {
      invalid(id, `locales.${locale}`, "is not a directory under addon/locale");
    }
  }
  const requiresMigrationNotice =
    Array.isArray(value.actions) && value.actions.includes("migration");
  for (const locale of localeNames) {
    if (!own(locales, locale)) invalid(id, `locales.${locale}`, "is missing");
    validateLocale(
      id,
      locale,
      locales[locale],
      requiresMigrationNotice,
      hasImage,
    );
  }
  return value as AnnouncementAsset;
}

export async function loadReleaseAnnouncements(
  root = process.cwd(),
): Promise<Record<string, AnnouncementAsset>> {
  const projectRoot = path.resolve(root);
  const localeNames = (
    await readdir(path.join(projectRoot, "addon/locale"), {
      withFileTypes: true,
    })
  )
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  if (localeNames.length === 0) {
    throw new Error("No locale directories found under addon/locale");
  }

  const announcementsDir = path.join(projectRoot, ANNOUNCEMENTS_DIR);
  const assetsDir = path.join(projectRoot, ASSETS_DIR);
  const files = (await readdir(announcementsDir, { withFileTypes: true }))
    .filter((entry) => entry.name.endsWith(".json"))
    .sort((left, right) =>
      left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
    );
  for (const entry of files) {
    const id = entry.name.slice(0, -5);
    if (
      id !== "welcome" &&
      (semver.valid(id) !== id || semver.prerelease(id) !== null)
    ) {
      throw new Error(
        `Invalid release announcement filename "${entry.name}": IDs must be "welcome" or an exact x.y.z version`,
      );
    }
  }
  if (!files.some((entry) => entry.name === "welcome.json")) {
    throw new Error(
      `Missing required release announcement ${ANNOUNCEMENTS_DIR}/welcome.json`,
    );
  }

  const announcements: Record<string, AnnouncementAsset> = {};
  for (const entry of files) {
    const id = entry.name.slice(0, -5);
    if (!entry.isFile()) {
      invalid(id, "file", "must be a regular JSON file");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(
        await readFile(path.join(announcementsDir, entry.name), "utf8"),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Invalid JSON in release announcement ${entry.name}: ${reason}`,
      );
    }
    announcements[id] = await validateAnnouncement(
      id,
      parsed,
      localeNames,
      assetsDir,
    );
  }
  return announcements;
}
