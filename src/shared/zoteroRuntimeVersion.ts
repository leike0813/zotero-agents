const SUPPORTED_ZOTERO_MAJORS = [7, 9, 10, 11] as const;
export type SupportedZoteroMajor =
  | (typeof SUPPORTED_ZOTERO_MAJORS)[number]
  | "unknown";

export function parseSupportedZoteroMajor(
  version: unknown,
): SupportedZoteroMajor {
  const match = /^(\d+)(?:\.|$)/.exec(String(version || "").trim());
  if (!match) {
    return "unknown";
  }
  const major = Number(match[1]);
  return SUPPORTED_ZOTERO_MAJORS.find((value) => value === major) ?? "unknown";
}
