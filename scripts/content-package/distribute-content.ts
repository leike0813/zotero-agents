import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import {
  contentFeedUrl,
  contentAssetUrl,
  type ContentMirrorId,
} from "../../src/shared/contentPackageSources";
import { resolvePublishedContentAssets } from "../sync-gitee-publication";
import type { ContentFeedDocument as Feed } from "./check-content-package-release";
import type { createContentMirrorApi } from "./content-mirror-api";

export type MirrorTarget = {
  id: ContentMirrorId;
  api: ReturnType<typeof createContentMirrorApi>;
};
type Input = {
  feed: Feed;
  previous?: Feed;
  bytes: Uint8Array;
  checksum: Uint8Array;
};
type Options = {
  repo?: string;
  inputs: Input[];
  targets: MirrorTarget[];
  run: number;
  request?: (url: string) => Promise<Response>;
  wait?: (ms: number) => Promise<void>;
};

function verifyPair(feed: Feed, bytes: Uint8Array, checksum: Uint8Array) {
  const { artifact } = feed.packages[0];
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (artifact.size !== bytes.length || artifact.sha256 !== "sha256:" + digest)
    throw new Error("asset conflict");
  const name = artifact.path.split("/").at(-1);
  if (new TextDecoder().decode(checksum) !== `${artifact.sha256}  ${name}\n`)
    throw new Error("checksum conflict");
}

function sequence(feed?: Feed) {
  const n = feed?.publication_sequence ?? 0;
  if (!Number.isSafeInteger(n) || n < 0 || n >= Number.MAX_SAFE_INTEGER)
    throw new Error("invalid publication sequence");
  return n;
}

export async function prepareDistribution({
  repo,
  inputs,
  targets,
  run,
  request = (url) =>
    fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) }),
  wait = delay,
}: Options) {
  if (!Number.isSafeInteger(run) || run < 1)
    throw new Error("invalid publication run");
  const failures: string[] = [];
  const ready: { target: MirrorTarget; feed: Feed }[] = [];
  async function read(url: string) {
    const response = await request(url);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return new Uint8Array(await response.arrayBuffer());
  }
  async function verifyPublic(feed: Feed, url: string) {
    verifyPair(feed, await read(url), await read(url + ".sha256"));
  }
  // Check every shared input before the first write to a mirror.
  for (const { feed, previous, bytes, checksum } of inputs) {
    const entry = feed.packages[0];
    const file = entry.artifact.path.split("/").at(-1)!;
    const { channels } = resolvePublishedContentAssets(
      [file, file + ".sha256"],
      entry.version,
    );
    if (
      channels[0] !== feed.channel ||
      entry.channel !== feed.channel ||
      feed.packages.length !== 1 ||
      entry.artifact.url !==
        contentAssetUrl(
          "github",
          "official-workflows-v" + entry.version,
          file,
          repo,
        )
    )
      throw new Error("unexpected source identity");
    if (previous) {
      sequence(previous);
      if (
        previous.channel !== feed.channel ||
        (previous.publication_run ?? 0) > run ||
        (previous.publication_run === run &&
          (previous.revision !== feed.revision ||
            previous.packages[0].artifact.sha256 !== entry.artifact.sha256))
      )
        throw new Error("stale publication");
    }
    verifyPair(feed, bytes, checksum);
    await verifyPublic(feed, entry.artifact.url);
  }
  function failed(
    target: MirrorTarget,
    feed: Feed,
    stage: string,
    error: unknown,
  ) {
    const reason = error instanceof Error ? error.message : "unknown";
    const safe =
      /^(HTTP \d{3}|asset conflict|checksum conflict|stale mirror|cache timeout)$/.test(
        reason,
      )
        ? reason
        : (reason.match(/HTTP \d{3}$/)?.[0] ??
          (reason.endsWith("token is missing or invalid")
            ? "missing credential"
            : "request failed"));
    failures.push([target.id, feed.channel, stage, safe].join("/"));
  }
  const feeds: Feed[] = [];
  for (const { feed, previous, bytes, checksum } of inputs) {
    const next = structuredClone(feed);
    const { artifact, version } = next.packages[0];
    const tag = "official-workflows-v" + version;
    const file = artifact.path.split("/").at(-1)!;
    artifact.mirrors = [];
    for (const target of targets) {
      const url = contentAssetUrl(target.id, tag, file, repo);
      try {
        await target.api.ensureRelease(tag);
        await target.api.putAsset(tag, file, bytes);
        await target.api.putAsset(tag, file + ".sha256", checksum);
        await verifyPublic(feed, url);
        artifact.mirrors.push(url);
        ready.push({ target, feed: next });
      } catch (error) {
        failed(target, feed, "assets", error);
      }
    }
    next.publication_run = run;
    next.publication_sequence = sequence(previous);
    if (!isDeepStrictEqual(next, previous)) next.publication_sequence++;
    feeds.push(next);
  }
  return {
    feeds,
    async publishMirrors() {
      for (const { target, feed } of ready) {
        let stage = "feed";
        try {
          const old = await target.api.readFeed(feed.channel);
          const current: Feed | undefined = old
            ? JSON.parse(old.content)
            : undefined;
          if (!isDeepStrictEqual(current, feed)) {
            if (
              current &&
              (current.channel !== feed.channel ||
                sequence(current) >= sequence(feed))
            )
              throw new Error("stale mirror");
            await target.api.writeFeed(
              feed.channel,
              JSON.stringify(feed, null, 2) + "\n",
              old?.sha,
            );
          }
          stage = "public";
          const url = contentFeedUrl(target.id, feed.channel, repo);
          // Gitee caches the public branch for 60 seconds, even with a query suffix.
          let visible = false;
          for (const ms of [0, 5000, 15000, 45000]) {
            if (ms) await wait(ms);
            const observed = await request(url);
            if (!observed.ok && observed.status !== 404)
              throw new Error("HTTP " + observed.status);
            if (observed.ok && isDeepStrictEqual(await observed.json(), feed)) {
              visible = true;
              break;
            }
          }
          if (!visible) throw new Error("cache timeout");
          console.log(
            "[content-package]",
            target.id,
            feed.channel,
            feed.publication_sequence,
            "verified",
          );
        } catch (error) {
          failed(target, feed, stage, error);
        }
      }
      if (failures.length)
        throw new Error("incomplete publication: " + failures.join(", "));
    },
  };
}
