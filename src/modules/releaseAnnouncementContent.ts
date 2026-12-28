import semver from "semver";
import { config } from "../../package.json";
import { getString } from "../utils/locale";
import {
  canonicalizeLocale,
  resolveRuntimeLocale,
} from "../utils/localizationGovernance";

import type {
  AnnouncementAsset as Asset,
  AnnouncementAction,
} from "../shared/releaseAnnouncement";
export type { AnnouncementAction };
type Copy = Asset["locales"][string];
export type AnnouncementPage = Copy & {
  id: string;
  image?: string;
  actions: AnnouncementAction[];
};
declare const __RELEASE_ANNOUNCEMENTS__: Record<string, Asset>;
export const announcementAssets =
  typeof __RELEASE_ANNOUNCEMENTS__ === "undefined"
    ? {}
    : __RELEASE_ANNOUNCEMENTS__;

export function initialAnnouncementVersion(
  version: string,
  upgraded: boolean,
  existingProfile: boolean,
) {
  return upgraded || existingProfile ? "legacy" : version;
}

export function selectAnnouncementIds(args: {
  ids: string[];
  version: string;
  firstVersion: string;
  seen: string[];
  debug: boolean;
}) {
  const { version, firstVersion, seen, debug } = args;
  const releases = args.ids
    .filter((id) => id !== "welcome")
    .sort(semver.compare);
  if (debug) return ["welcome", ...releases];
  if (!semver.valid(version)) return [];
  const first = semver.valid(firstVersion);
  // A new installation skips older releases even if the welcome window never opened.
  const floor = first && releases.filter((id) => semver.lte(id, first)).at(-1);
  const eligible = releases.filter(
    (id) => semver.lte(id, version) && (!floor || semver.gte(id, floor)),
  );
  if (first) eligible.unshift("welcome");
  return eligible.filter((id) => !seen.includes(id));
}

export function localizeReleaseAnnouncement(
  id: string,
  asset: Asset,
  locale = resolveRuntimeLocale(),
): AnnouncementPage {
  const tag = canonicalizeLocale(locale);
  const language = tag.split("-")[0];
  const key =
    language === "zh"
      ? /Hant|TW|HK|MO/.test(tag)
        ? "zh-TW"
        : "zh-CN"
      : Object.keys(asset.locales).find((k) => k.split("-")[0] === language);
  const copy =
    asset.locales[tag] ??
    asset.locales[key ?? "en-US"] ??
    asset.locales["en-US"];
  return {
    ...copy,
    id,
    actions: asset.actions ?? [],
    image:
      asset.image &&
      `chrome://${config.addonRef}/content/release-announcements/${asset.image}`,
    notice: asset.actions?.includes("migration")
      ? copy.notice
          ?.replaceAll(
            "{dashboard}",
            getString("workspace-shell-view-dashboard"),
          )
          .replaceAll(
            "{migrations}",
            getString("task-dashboard-tab-migrations"),
          )
      : copy.notice,
  };
}
