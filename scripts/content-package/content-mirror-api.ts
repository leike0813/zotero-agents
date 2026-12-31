import type { ContentMirrorId } from "../../src/shared/contentPackageSources";

type JsonObject = Record<string, unknown>;
type Options = { allowNotFound?: boolean; timeoutMs?: number };
type Init = {
  method: string;
  headers?: Record<string, string>;
  body?: BodyInit;
};

const CONTENT_BRANCH = "content-feed";
const PAGE_SIZE = 100;
const MAX_PAGES = 100;
const TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 180_000;
const JSON_HEADERS = { "Content-Type": "application/json" };
const GET: Init = { method: "GET" };

const MIRRORS: Record<
  ContentMirrorId,
  { label: string; apiBase: string; auth(token: string): string }
> = {
  gitee: {
    label: "Gitee",
    apiBase: "https://gitee.com/api/v5",
    auth: (token) => `token ${token}`,
  },
  gitcode: {
    label: "GitCode",
    apiBase: "https://api.gitcode.com/api/v5",
    auth: (token) => `Bearer ${token}`,
  },
};

const jsonRequest = (method: string, body: JsonObject): Init => ({
  method,
  headers: JSON_HEADERS,
  body: JSON.stringify(body),
});

const isObject = (value: unknown): value is JsonObject =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function hasControl(value: string) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function assertTag(tag: string, label: string) {
  if (typeof tag !== "string" || !tag.trim() || hasControl(tag)) {
    throw new Error(`${label} release tag is invalid`);
  }
}

function assertAssetName(name: string, label: string) {
  const invalid =
    typeof name !== "string" ||
    !name ||
    name === "." ||
    name === ".." ||
    name.includes("/") ||
    name.includes("\\") ||
    hasControl(name);
  if (invalid) throw new Error(`${label} asset name is invalid`);
}

function assertChannel(channel: string, label: string) {
  if (
    typeof channel !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(channel)
  ) {
    throw new Error(`${label} channel is invalid`);
  }
}

function encodeRepository(repo: string, label: string) {
  const parts = repo.split("/");
  const invalid =
    parts.length !== 2 ||
    parts.some(
      (part) =>
        !/^[A-Za-z0-9._-]+$/.test(part) || part === "." || part === "..",
    );
  if (invalid) {
    throw new Error(`${label} repository must be in owner/repo form`);
  }
  return parts.map(encodeURIComponent).join("/");
}

function signedUploadUrl(value: unknown, label: string) {
  let url: URL | null = null;
  try {
    if (typeof value === "string") url = new URL(value);
  } catch {
    url = null;
  }
  if (
    !url ||
    url.protocol !== "https:" ||
    url.hostname !== "file.gitcode.com" ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error(`${label} signed upload URL is not allowed`);
  }
  return url;
}

function uploadHeaders(value: unknown, label: string) {
  if (!isObject(value)) {
    throw new Error(`${label} signed upload response is invalid`);
  }
  const headers: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    const invalid =
      !key ||
      typeof raw !== "string" ||
      key.includes("\r") ||
      key.includes("\n") ||
      raw.includes("\r") ||
      raw.includes("\n");
    if (invalid) {
      throw new Error(`${label} signed upload response is invalid`);
    }
    const lower = key.toLowerCase();
    if (lower === "authorization" || lower === "cookie") continue;
    if (lower === "content-type" && !raw.trim()) continue;
    headers[key] = raw;
  }
  if (
    !Object.keys(headers).some((key) => key.toLowerCase() === "content-type")
  ) {
    headers["Content-Type"] = "application/octet-stream";
  }
  return headers;
}

export function createContentMirrorApi(
  id: ContentMirrorId,
  repo: string,
  token: string,
) {
  const mirror = MIRRORS[id];
  if (!mirror) throw new Error("Unsupported content mirror");
  const { label, apiBase } = mirror;
  const repoPath = encodeRepository(repo, label);
  const repoUrl = `/repos/${repoPath}`;
  const authToken = typeof token === "string" ? token.trim() : "";

  async function send(
    action: string,
    url: string,
    init: Init,
    options: Options = {},
  ) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      });
    } catch {
      throw new Error(`${label} ${action} failed`);
    }
    if (response.status >= 300 && response.status < 400) {
      throw new Error(
        `${label} ${action} refused redirect (HTTP ${response.status})`,
      );
    }
    if (options.allowNotFound && response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`${label} ${action} failed with HTTP ${response.status}`);
    }
    return response;
  }

  async function api(
    action: string,
    endpoint: string,
    init: Init,
    options: Options = {},
  ) {
    if (!authToken || authToken.includes("\r") || authToken.includes("\n")) {
      throw new Error(`${label} token is missing or invalid`);
    }
    return send(
      action,
      apiBase + endpoint,
      {
        ...init,
        headers: {
          Accept: "application/json",
          Authorization: mirror.auth(authToken),
          ...init.headers,
        },
      },
      options,
    );
  }

  async function readJson(response: Response | null, action: string) {
    if (!response) throw new Error(`${label} ${action} failed`);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new Error(`${label} ${action} returned invalid JSON`);
    }
  }

  async function readObject(response: Response | null, action: string) {
    const data = await readJson(response, action);
    if (!isObject(data)) {
      throw new Error(`${label} ${action} returned invalid data`);
    }
    return data;
  }

  async function getDefaultBranch() {
    const data = await readObject(
      await api("repository lookup", repoUrl, GET),
      "repository lookup",
    );
    if (typeof data.default_branch !== "string" || !data.default_branch) {
      throw new Error(`${label} repository has no default branch`);
    }
    return data.default_branch;
  }

  async function findRelease(tag: string): Promise<JsonObject | null> {
    const direct = await api(
      "release lookup",
      `${repoUrl}/releases/tags/${encodeURIComponent(tag)}`,
      GET,
      { allowNotFound: true },
    );
    if (direct) {
      const payload = await readJson(direct, "release lookup");
      if (payload !== null) {
        if (!isObject(payload)) {
          throw new Error(`${label} release lookup returned invalid data`);
        }
        return payload;
      }
    }
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await api(
        "release listing",
        `${repoUrl}/releases?page=${page}&per_page=${PAGE_SIZE}`,
        GET,
      );
      const releases = await readJson(response, "release listing");
      if (!Array.isArray(releases)) {
        throw new Error(`${label} release listing returned invalid data`);
      }
      const match = releases.find(
        (entry) =>
          isObject(entry) && (entry.tag_name === tag || entry.tagName === tag),
      );
      if (match) return match as JsonObject;
      if (releases.length < PAGE_SIZE) break;
    }
    return null;
  }

  async function ensureRelease(tag: string) {
    assertTag(tag, label);
    if (await findRelease(tag)) return;
    const branch = await getDefaultBranch();
    const body: JsonObject = {
      tag_name: tag,
      name: tag,
      body: `Content package mirror for ${tag}`,
      target_commitish: branch,
      ...(id === "gitee" ? { prerelease: true } : { release_status: "pre" }),
    };
    try {
      await api(
        "release creation",
        `${repoUrl}/releases`,
        jsonRequest("POST", body),
      );
    } catch (error) {
      if (await findRelease(tag).catch(() => null)) return;
      throw error;
    }
  }

  async function giteeAttachments(releaseId: string | number) {
    const items: JsonObject[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await api(
        "attachment listing",
        `${repoUrl}/releases/${encodeURIComponent(String(releaseId))}/attach_files?page=${page}&per_page=${PAGE_SIZE}`,
        GET,
        { allowNotFound: true },
      );
      if (!response) break;
      const entries = await readJson(response, "attachment listing");
      if (!Array.isArray(entries)) {
        throw new Error(`${label} attachment listing returned invalid data`);
      }
      items.push(...entries.filter(isObject));
      if (entries.length < PAGE_SIZE) break;
    }
    return items;
  }

  async function putAsset(tag: string, name: string, bytes: Uint8Array) {
    assertTag(tag, label);
    assertAssetName(name, label);
    if (!(bytes instanceof Uint8Array)) {
      throw new Error(`${label} asset bytes are invalid`);
    }
    const release = await findRelease(tag);
    if (!release) throw new Error(`${label} release was not found`);
    if (id === "gitee") {
      const releaseId = release.id ?? release.release_id;
      if (typeof releaseId !== "string" && typeof releaseId !== "number") {
        throw new Error(`${label} release has no id`);
      }
      const attachments = await giteeAttachments(releaseId);
      if (
        attachments.some((item) => item.name === name || item.filename === name)
      ) {
        return;
      }
      const form = new FormData();
      form.append(
        "file",
        new Blob([new Uint8Array(bytes)], {
          type: "application/octet-stream",
        }),
        name,
      );
      await api(
        "asset upload",
        `${repoUrl}/releases/${encodeURIComponent(String(releaseId))}/attach_files`,
        { method: "POST", body: form },
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      );
      return;
    }
    const assets = Array.isArray(release.assets) ? release.assets : [];
    if (
      assets.some(
        (asset) =>
          isObject(asset) && (asset.name === name || asset.filename === name),
      )
    ) {
      return;
    }
    const data = await readObject(
      await api(
        "signed upload request",
        `${repoUrl}/releases/${encodeURIComponent(tag)}/upload_url?file_name=${encodeURIComponent(name)}`,
        GET,
      ),
      "signed upload request",
    );
    const url = signedUploadUrl(data.url, label);
    const headers = uploadHeaders(data.headers, label);
    await send(
      "asset upload",
      url.toString(),
      { method: "PUT", headers, body: new Uint8Array(bytes) },
      { timeoutMs: UPLOAD_TIMEOUT_MS },
    );
  }

  async function readFeed(
    channel: string,
  ): Promise<{ sha: string; content: string } | null> {
    assertChannel(channel, label);
    const response = await api(
      "feed read",
      `${repoUrl}/contents/${encodeURIComponent(channel)}/feed.json?ref=${CONTENT_BRANCH}`,
      GET,
      { allowNotFound: true },
    );
    if (!response) return null;
    const payload = await readJson(response, "feed read");
    if (payload === null || (Array.isArray(payload) && payload.length === 0)) {
      return null;
    }
    if (!isObject(payload)) {
      throw new Error(`${label} feed read returned invalid data`);
    }
    if (
      typeof payload.sha !== "string" ||
      !payload.sha ||
      typeof payload.content !== "string" ||
      payload.encoding !== "base64"
    ) {
      throw new Error(`${label} feed read returned invalid data`);
    }
    return {
      sha: payload.sha,
      content: Buffer.from(payload.content, "base64").toString("utf8"),
    };
  }

  const branchExists = async () => {
    const response = await api(
      "branch lookup",
      `${repoUrl}/branches/${CONTENT_BRANCH}`,
      GET,
      { allowNotFound: true },
    );
    if (!response) return false;
    const payload = await readJson(response, "branch lookup");
    if (payload === null) return false;
    if (!isObject(payload)) {
      throw new Error(`${label} branch lookup returned invalid data`);
    }
    return true;
  };

  async function createFeedBranch() {
    const branch = await getDefaultBranch();
    try {
      await api(
        "branch creation",
        `${repoUrl}/branches`,
        jsonRequest("POST", {
          refs: branch,
          branch_name: CONTENT_BRANCH,
        }),
      );
    } catch (error) {
      if (await branchExists().catch(() => false)) return;
      throw error;
    }
  }

  async function writeFeed(
    channel: string,
    content: string,
    previousSha?: string,
  ) {
    assertChannel(channel, label);
    if (typeof content !== "string") {
      throw new Error(`${label} feed content is invalid`);
    }
    if (
      previousSha !== undefined &&
      (typeof previousSha !== "string" || !previousSha.trim())
    ) {
      throw new Error(`${label} previous blob sha is invalid`);
    }
    if (!(await branchExists())) {
      if (previousSha !== undefined) {
        throw new Error(`${label} feed branch does not exist for this sha`);
      }
      await createFeedBranch();
    }
    const current = await readFeed(channel);
    const endpoint = `${repoUrl}/contents/${encodeURIComponent(channel)}/feed.json`;
    const encoded = Buffer.from(content, "utf8").toString("base64");
    const message = `Update ${channel} content feed`;
    if (current) {
      if (previousSha === undefined || current.sha !== previousSha) {
        throw new Error(
          `${label} ${channel} feed changed; refusing to overwrite`,
        );
      }
      await api(
        "feed update",
        endpoint,
        jsonRequest("PUT", {
          content: encoded,
          message,
          branch: CONTENT_BRANCH,
          sha: previousSha,
        }),
      );
      return;
    }
    if (previousSha !== undefined) {
      throw new Error(`${label} ${channel} feed does not exist for this sha`);
    }
    await api(
      "feed creation",
      endpoint,
      jsonRequest("POST", {
        content: encoded,
        message,
        branch: CONTENT_BRANCH,
      }),
    );
  }

  return { ensureRelease, putAsset, readFeed, writeFeed };
}
