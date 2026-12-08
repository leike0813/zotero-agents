import { getString } from "../utils/locale";
import type { FluentMessageId } from "../../typings/i10n";

type AnnouncementContent = {
  id: string;
  title: FluentMessageId;
  intro: FluentMessageId;
  highlights: readonly FluentMessageId[];
  migration?: FluentMessageId;
};

export const currentReleaseAnnouncement: AnnouncementContent = {
  id: "0.9.0",
  title: "release-announcement-090-title",
  intro: "release-announcement-090-intro",
  highlights: [
    "release-announcement-090-synthesis",
    "release-announcement-090-frontend",
    "release-announcement-090-search",
    "release-announcement-090-literature-score",
  ],
  migration: "release-announcement-090-migration",
};

export function localizeReleaseAnnouncement(content: AnnouncementContent) {
  return {
    title: getString(content.title),
    intro: getString(content.intro),
    highlights: content.highlights.map((key) => getString(key)),
    migration: content.migration
      ? getString(content.migration, {
          args: {
            dashboard: getString("workspace-shell-view-dashboard"),
            migrations: getString("task-dashboard-tab-migrations"),
          },
        })
      : undefined,
  };
}
