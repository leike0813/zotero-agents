export type ContentMirrorId = "gitee" | "gitcode";
export const enabledContentMirrors: readonly ContentMirrorId[] = [];
export const contentRepository = "leike0813/zotero-agents-workflows";

// Last verified legacy feeds, before per-channel publication sequences.
export const contentFeedBaseline: Record<
  "stable" | "beta" | "dev",
  { sequence: number; sha256: string }
> = {
  stable: {
    sequence: 0,
    sha256:
      "sha256:1ac06bdf1862eb10861a7791db76f5ed77fb0a09b2c1bb05c1fec9f7667dd6c4",
  },
  beta: {
    sequence: 0,
    sha256:
      "sha256:0b5de65b8a84b37517449cfc4cced860f7e0b07dabd17607eafbc9b3220b66e8",
  },
  dev: {
    sequence: 0,
    sha256:
      "sha256:35103993df6eaf578fa13b3048a3b998d41623b97f395642b477c5057a28e7d6",
  },
};
type Source = "github" | ContentMirrorId;

export function contentFeedUrl(
  source: Source,
  channel: string,
  repo = contentRepository,
) {
  const file = channel + "/feed.json";
  switch (source) {
    case "github":
      return `https://raw.githubusercontent.com/${repo}/content-feed/${file}`;
    case "gitee":
      return `https://gitee.com/${repo}/raw/content-feed/${file}`;
    case "gitcode":
      return `https://api.gitcode.com/api/v5/repos/${repo}/raw/${file}?ref=content-feed`;
  }
}

export function contentAssetUrl(
  source: Source,
  tag: string,
  file: string,
  repo = contentRepository,
) {
  return `https://${source}.com/${repo}/releases/download/${tag}/${file}`;
}
