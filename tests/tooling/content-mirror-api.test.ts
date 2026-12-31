import { strict as assert } from "node:assert";
import { createContentMirrorApi } from "../../scripts/content-package/content-mirror-api";

const repo = "owner/test",
  tag = "sample",
  secret = "private-token";
const original = globalThis.fetch;
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const bytes = new Uint8Array([1, 2, 3]);

describe("content mirror API", function () {
  afterEach(() => {
    globalThis.fetch = original;
  });
  for (const id of ["gitee", "gitcode"] as const) {
    const missing = () => (id === "gitee" ? json(null) : json({}, 404));
    const api = createContentMirrorApi(id, repo, secret);
    it(`creates and reuses the correct ${id} release even with an ambiguous title`, async () => {
      const creations: Record<string, string>[] = [];
      globalThis.fetch = async (url, init) => {
        const { pathname } = new URL(String(url));
        assert.equal(init?.redirect, "manual");
        assert(!String(url).includes(secret));
        assert.equal(
          new Headers(init?.headers).get("Authorization"),
          (id === "gitee" ? "token " : "Bearer ") + secret,
        );
        if (pathname.endsWith("/tags/" + tag))
          return creations.length ? json(creations[0]) : missing();
        if (pathname.endsWith("/releases")) {
          if (init?.method === "GET")
            return json([{ name: tag, tag_name: "different" }]);
          creations.push(JSON.parse(String(init?.body)));
          return json({}, 201);
        }
        return json({ default_branch: "main" });
      };
      await api.ensureRelease(tag);
      await api.ensureRelease(tag);
      assert.equal(creations.length, 1);
      assert.equal(creations[0].target_commitish, "main");
      assert.equal(creations[0].tag_name, tag);
      assert(creations[0].body);
    });

    it(`creates and conditionally updates a single ${id} feed without overwriting concurrent changes`, async () => {
      let branch = false,
        content = "";
      const writes: string[] = [];
      globalThis.fetch = async (url, init) => {
        const { pathname, searchParams } = new URL(String(url));
        if (pathname.endsWith("/branches/content-feed"))
          return branch ? json({ name: "content-feed" }) : missing();
        if (pathname.endsWith("/branches")) {
          const body = JSON.parse(String(init?.body));
          assert.equal(body.refs, "main");
          assert.equal(body.branch_name, "content-feed");
          branch = true;
          return json({}, 201);
        }
        if (!pathname.includes("/contents/"))
          return json({ default_branch: "main" });
        assert(pathname.endsWith("/stable/feed.json"));
        if (init?.method === "GET") {
          assert.equal(searchParams.get("ref"), "content-feed");
          if (!content) return id === "gitee" ? json([]) : missing();
          return json({ sha: "current", encoding: "base64", content });
        }
        const body = JSON.parse(String(init?.body));
        assert.equal(body.branch, "content-feed");
        assert.equal(body.sha, content ? "current" : undefined);
        content = body.content;
        writes.push(init!.method!);
        return json({});
      };
      await api.writeFeed("stable", "first");
      await assert.rejects(api.writeFeed("stable", "race"));
      await assert.rejects(api.writeFeed("stable", "race", "stale"));
      assert.equal((await api.readFeed("stable"))?.content, "first");
      await api.writeFeed("stable", "second", "current");
      assert.equal((await api.readFeed("stable"))?.content, "second");
      assert.deepEqual(writes, ["POST", "PUT"]);
    });
    it(`rejects missing credentials, redirects and sensitive ${id} error responses`, async () => {
      const unsigned = createContentMirrorApi(id, repo, "");
      let calls = 0;
      globalThis.fetch = async () => {
        calls++;
        return json({ secret }, calls === 1 ? 302 : 403);
      };
      await assert.rejects(unsigned.ensureRelease(tag));
      assert.equal(calls, 0);
      for (const status of [302, 403]) {
        await assert.rejects(
          api.ensureRelease(tag),
          (e: Error) =>
            e.message.includes(String(status)) && !e.message.includes(secret),
        );
      }
    });
  }
  it("uploads only missing Gitee attachments as multipart files", async () => {
    const uploads: File[] = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("/tags/"))
        return json({ id: 42, tag_name: tag });
      if (init?.method === "GET") return json([{ name: "old.zip" }]);
      uploads.push((init?.body as FormData).get("file") as File);
      return json({}, 201);
    };
    const api = createContentMirrorApi("gitee", repo, secret);
    for (const name of ["old.zip", "new.zip"])
      await api.putAsset(tag, name, bytes);
    assert.deepEqual(
      uploads.map((f) => f.name),
      ["new.zip"],
    );
    assert.deepEqual(new Uint8Array(await uploads[0].arrayBuffer()), bytes);
  });
  it("limits GitCode signed uploads to the trusted endpoint and never forwards the API token", async () => {
    const api = createContentMirrorApi("gitcode", repo, secret);
    let host = "untrusted.invalid",
      status = 302;
    const puts: RequestInit[] = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("/tags/"))
        return json({ tag_name: tag, assets: [{ name: "old.zip" }] });
      if (String(url).includes("/upload_url"))
        return json({
          url: "https://" + host + "/file?sig=sensitive",
          headers: {
            "Content-Type": "application/zip",
            "x-obs-acl": "private",
          },
        });
      puts.push(init!);
      return json({}, status);
    };
    await api.putAsset(tag, "old.zip", bytes);
    const upload = () => api.putAsset(tag, "new.zip", bytes);
    await assert.rejects(
      upload(),
      (e: Error) => !e.message.includes("sensitive"),
    );
    assert.equal(puts.length, 0);
    host = "file.gitcode.com";
    await assert.rejects(
      upload(),
      (e: Error) => !e.message.includes("sensitive"),
    );
    status = 200;
    await upload();
    assert.equal(puts.length, 2);
    for (const put of puts) {
      assert.equal(put.redirect, "manual");
      assert.equal(put.method, "PUT");
      assert.deepEqual(put.body, bytes);
      const headers = new Headers(put.headers);
      assert(!headers.has("authorization"));
      assert.equal(headers.get("Content-Type"), "application/zip");
      assert.equal(headers.get("x-obs-acl"), "private");
    }
  });
});
