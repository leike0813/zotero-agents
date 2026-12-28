export const ANNOUNCEMENT_ACTIONS = [
  "content",
  "settings",
  "workspace",
  "help",
  "migration",
] as const;
export type AnnouncementAction = (typeof ANNOUNCEMENT_ACTIONS)[number];
export type AnnouncementHighlight =
  | string
  | {
      title: string;
      body: string;
    };
export type AnnouncementAsset = {
  actions?: AnnouncementAction[];
  image?: string;
  locales: Record<
    string,
    {
      title: string;
      intro: string;
      highlights: AnnouncementHighlight[];
      notice?: string;
      imageAlt?: string;
    }
  >;
};
