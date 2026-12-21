import { strict as assert } from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  buildPullReport,
  extractCommentIdentity,
  pullComments,
  renderPullMarkdown,
  resolveComment,
} from "../../scripts/ui-annotation/pull";
import {
  createOdClient,
  type OdComment,
  type OdResult,
} from "../../scripts/ui-annotation/od";
import type { AnnotationWorkspaceState } from "../../scripts/ui-annotation/state";

const DASHBOARD_UUID = "11111111-1111-4111-8111-111111111111";
const STRUCTURAL_UUID = "22222222-2222-4222-8222-222222222222";
const UNKNOWN_UUID = "33333333-3333-4333-9333-333333333333";
const NO_SOURCE_UUID = "44444444-4444-4444-8444-444444444444";
const SHELL_UUID = "55555555-5555-4555-8555-555555555555";
const SHELL_FALLBACK = "addon/content/sidebar/assistant-workspace.html";

function createState(): AnnotationWorkspaceState {
  return {
    version: 1,
    namespace: "9f2c1a54-6d3b-4c8e-9a17-5b0d7e4f2a61",
    updatedAt: "2026-01-01T00:00:00.000Z",
    surfaces: {
      dashboard: {
        surface: "dashboard",
        page: "pages/dashboard/index.html",
        generatedAt: "2026-01-01T00:00:00.000Z",
        identities: {
          "section:1": DASHBOARD_UUID,
          "section:2": STRUCTURAL_UUID,
          "section:3": NO_SOURCE_UUID,
        },
        sourceMap: {
          "section:1": {
            anchor: "section:1",
            precision: "exact",
            location: { file: "src/dashboard/app.ts", line: 12, column: 4 },
            fallbackAnchor: null,
            structuralPath: "section:1",
            textSample: "Current library",
          },
          "section:2": {
            anchor: "section:2",
            precision: "structural",
            location: null,
            fallbackAnchor: null,
            structuralPath: "section:2",
            textSample: "Structural only",
          },
        },
        warnings: [],
        stats: { anchors: 3, minted: 3, adopted: 0, reused: 0 },
        bytes: 2048,
      },
      "assistant-shell": {
        surface: "assistant-shell",
        page: "pages/assistant-shell/index.html",
        generatedAt: "2026-01-01T00:00:00.000Z",
        identities: { "div:0": SHELL_UUID },
        sourceMap: {
          "div:0": {
            anchor: "div:0",
            precision: "structural",
            location: null,
            fallbackAnchor: null,
            structuralPath: "div:0",
            textSample: "Assistant",
          },
        },
        fallbackSource: SHELL_FALLBACK,
        warnings: [],
        stats: { anchors: 1, minted: 1, adopted: 0 },
        bytes: 1024,
      },
    },
    od: { projectId: "proj-1", conversationId: "conv-1" },
  };
}

function makeComment(fields: Partial<OdComment>): OdComment {
  return fields as OdComment;
}

function fakeClient(
  result: OdResult<{ comments?: OdComment[] }>,
): ReturnType<typeof createOdClient> {
  return {
    commentPull: async () => result,
  } as unknown as ReturnType<typeof createOdClient>;
}

async function writeState(
  root: string,
  state: AnnotationWorkspaceState,
): Promise<void> {
  await writeFile(
    path.join(root, "state.json"),
    JSON.stringify(state, null, 2),
    "utf8",
  );
}

describe("UI annotation pull", function () {
  describe("extractCommentIdentity", function () {
    it("reads the identity from a cmt-prefixed element id", function () {
      assert.equal(
        extractCommentIdentity(
          makeComment({ id: "c1", elementId: `cmt:${DASHBOARD_UUID}` }),
        ),
        DASHBOARD_UUID,
      );
    });

    it("reads the identity from a bare uuid element id", function () {
      assert.equal(
        extractCommentIdentity(
          makeComment({ id: "c1", elementId: DASHBOARD_UUID }),
        ),
        DASHBOARD_UUID,
      );
    });

    it("reads the identity from the attribute selector", function () {
      assert.equal(
        extractCommentIdentity(
          makeComment({
            id: "c1",
            selector: `[data-od-comment-id="${DASHBOARD_UUID}"]`,
          }),
        ),
        DASHBOARD_UUID,
      );
    });

    it("rejects values that are not comment uuids", function () {
      assert.equal(
        extractCommentIdentity(
          makeComment({ id: "c1", elementId: "cmt:not-a-uuid" }),
        ),
        null,
      );
      assert.equal(
        extractCommentIdentity(makeComment({ id: "c1", elementId: "cmt:" })),
        null,
      );
      assert.equal(
        extractCommentIdentity(
          makeComment({ id: "c1", selector: "#main .row" }),
        ),
        null,
      );
      assert.equal(extractCommentIdentity(makeComment({ id: "c1" })), null);
    });

    it("falls back to the selector when the element id carries no uuid", function () {
      assert.equal(
        extractCommentIdentity(
          makeComment({
            id: "c1",
            elementId: "cmt:broken",
            selector: `[data-od-comment-id="${DASHBOARD_UUID}"]`,
          }),
        ),
        DASHBOARD_UUID,
      );
    });
  });

  describe("resolveComment", function () {
    it("resolves a comment to its authoring source", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-1",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          status: "open",
          note: "Fix the counter",
        }),
        createState(),
      );

      assert.equal(item.resolution, "resolved");
      assert.equal(item.commentId, "comment-1");
      assert.equal(item.status, "open");
      assert.equal(item.pagePath, "pages/dashboard/index.html");
      assert.equal(item.surface, "dashboard");
      assert.equal(item.identity, DASHBOARD_UUID);
      assert.equal(item.anchor, "section:1");
      assert.deepEqual(item.source, {
        file: "src/dashboard/app.ts",
        line: 12,
        column: 4,
      });
      assert.equal(item.precision, "exact");
      assert.equal(item.text, "Fix the counter");
      assert.deepEqual(item.reasons, []);
    });

    it("marks a comment whose identity left the state as needing a reanchor", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-2",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${UNKNOWN_UUID}`,
        }),
        createState(),
      );

      assert.equal(item.resolution, "needs_reanchor");
      assert.ok(item.reasons.includes("identity-not-in-state"));
      assert.equal(item.source, null);
      assert.equal(item.anchor, null);
    });

    it("marks a comment whose anchor lost its source mapping", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-3",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${NO_SOURCE_UUID}`,
        }),
        createState(),
      );

      assert.equal(item.resolution, "needs_reanchor");
      assert.equal(item.anchor, "section:3");
      assert.ok(item.reasons.includes("anchor-missing-source-map"));
      assert.equal(item.source, null);
    });

    it("marks a comment that only has a structural path", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-4",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${STRUCTURAL_UUID}`,
        }),
        createState(),
      );

      assert.equal(item.resolution, "needs_reanchor");
      assert.equal(item.anchor, "section:2");
      assert.ok(item.reasons.includes("source-unresolved"));
      assert.equal(item.source, null);
      assert.equal(item.precision, "structural");
    });

    it("resolves a structural comment to the surface fallback source file", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-10",
          filePath: "pages/assistant-shell/index.html",
          elementId: `cmt:${SHELL_UUID}`,
          note: "Move the tab strip",
        }),
        createState(),
      );

      assert.equal(item.resolution, "resolved");
      assert.equal(item.anchor, "div:0");
      assert.equal(item.source, null);
      assert.equal(item.sourceFile, SHELL_FALLBACK);
      assert.equal(item.precision, "structural");
      assert.deepEqual(item.reasons, ["source-file-only"]);
    });

    it("marks comments that are not on a generated annotation page", function () {
      const item = resolveComment(
        makeComment({ id: "comment-5", filePath: "docs/readme.md" }),
        createState(),
      );

      assert.equal(item.resolution, "unresolved");
      assert.equal(item.surface, null);
      assert.ok(item.reasons.includes("page-not-an-annotation-page"));
    });

    it("marks comments on a surface that was never generated", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-6",
          filePath: "pages/synthesis/index.html",
        }),
        createState(),
      );

      assert.equal(item.resolution, "unresolved");
      assert.equal(item.surface, "synthesis");
      assert.ok(item.reasons.includes("surface-not-generated"));
    });

    it("marks comments without an element identity", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-7",
          filePath: "pages/dashboard/index.html",
          text: "A file level note",
        }),
        createState(),
      );

      assert.equal(item.resolution, "unresolved");
      assert.ok(item.reasons.includes("no-element-identity"));
      assert.equal(item.identity, null);
    });

    it("flags text drift without changing the resolution", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-8",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          htmlHint: "A completely different heading",
        }),
        createState(),
      );

      assert.equal(item.resolution, "resolved");
      assert.ok(item.reasons.includes("text-drift"));
    });

    it("does not flag drift when the hint still contains the page text", function () {
      const item = resolveComment(
        makeComment({
          id: "comment-9",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          htmlHint: "current   LIBRARY",
        }),
        createState(),
      );

      assert.equal(item.resolution, "resolved");
      assert.deepEqual(item.reasons, []);
    });

    it("falls back to the comment identity when the comment id is missing", function () {
      const item = resolveComment(
        makeComment({
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
        }),
        createState(),
      );

      assert.equal(item.commentId, DASHBOARD_UUID);
      assert.ok(item.reasons.includes("missing-comment-id"));
    });

    it("prefers note over text over label for the comment body", function () {
      const withNote = resolveComment(
        makeComment({
          id: "c",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          note: "note body",
          text: "text body",
          label: "label body",
        }),
        createState(),
      );
      const withText = resolveComment(
        makeComment({
          id: "c",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          text: "text body",
          label: "label body",
        }),
        createState(),
      );
      const withLabel = resolveComment(
        makeComment({
          id: "c",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          label: "label body",
        }),
        createState(),
      );

      assert.equal(withNote.text, "note body");
      assert.equal(withText.text, "text body");
      assert.equal(withLabel.text, "label body");
    });

    it("records an unknown status when the comment has none", function () {
      const item = resolveComment(
        makeComment({
          id: "c",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
        }),
        createState(),
      );

      assert.equal(item.status, "unknown");
    });
  });

  describe("buildPullReport", function () {
    it("sorts items by comment id and counts the resolutions", function () {
      const report = buildPullReport(
        [
          makeComment({
            id: "comment-3",
            filePath: "pages/dashboard/index.html",
            elementId: `cmt:${DASHBOARD_UUID}`,
          }),
          makeComment({ id: "comment-1", filePath: "docs/readme.md" }),
          makeComment({
            id: "comment-2",
            filePath: "pages/dashboard/index.html",
            elementId: `cmt:${UNKNOWN_UUID}`,
          }),
        ],
        createState(),
        {
          projectId: "proj-1",
          conversationId: "conv-1",
          pulledAt: "2026-01-02T03:04:05.000Z",
        },
      );

      assert.deepEqual(
        report.items.map((item) => item.commentId),
        ["comment-1", "comment-2", "comment-3"],
      );
      assert.equal(report.projectId, "proj-1");
      assert.equal(report.conversationId, "conv-1");
      assert.equal(report.pulledAt, "2026-01-02T03:04:05.000Z");
      assert.equal(report.summary.total, 3);
      assert.equal(report.summary.resolved, 1);
      assert.equal(report.summary.needsReanchor, 1);
      assert.equal(report.summary.unresolved, 1);
    });
  });

  describe("renderPullMarkdown", function () {
    const report = buildPullReport(
      [
        makeComment({
          id: "comment-3",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${DASHBOARD_UUID}`,
          note: "Fix the counter",
        }),
        makeComment({
          id: "comment-2",
          filePath: "pages/dashboard/index.html",
          elementId: `cmt:${UNKNOWN_UUID}`,
          note: "Move the button",
        }),
        makeComment({
          id: "comment-1",
          filePath: "docs/readme.md",
          note: "General note",
        }),
      ],
      createState(),
      {
        projectId: "proj-1",
        conversationId: "conv-1",
        pulledAt: "2026-01-02T03:04:05.000Z",
      },
    );

    it("renders the same markdown for the same report", function () {
      assert.equal(renderPullMarkdown(report), renderPullMarkdown(report));
    });

    it("summarises the report and lists every comment", function () {
      const markdown = renderPullMarkdown(report);

      assert.ok(markdown.includes("total: 3"));
      assert.ok(markdown.includes("resolved: 1"));
      assert.ok(markdown.includes("needs_reanchor: 1"));
      assert.ok(markdown.includes("unresolved: 1"));
      assert.ok(markdown.includes("## dashboard"));
      assert.ok(markdown.includes("## unknown"));
      assert.ok(markdown.includes("src/dashboard/app.ts:12:4"));
      assert.ok(markdown.includes("exact"));
      assert.ok(markdown.includes("Fix the counter"));
      assert.ok(markdown.includes("identity-not-in-state"));
      assert.ok(markdown.includes("page-not-an-annotation-page"));
    });

    it("renders the fallback source file of a structural comment", function () {
      const markdown = renderPullMarkdown(
        buildPullReport(
          [
            makeComment({
              id: "comment-10",
              filePath: "pages/assistant-shell/index.html",
              elementId: `cmt:${SHELL_UUID}`,
              note: "Move the tab strip",
            }),
          ],
          createState(),
          {
            projectId: "proj-1",
            conversationId: "conv-1",
            pulledAt: "2026-01-02T03:04:05.000Z",
          },
        ),
      );

      assert.ok(markdown.includes(SHELL_FALLBACK));
      assert.ok(markdown.includes("source-file-only"));
    });
  });

  describe("pullComments", function () {
    it("fails when the workspace state is missing", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-pull-"));
      try {
        const result = await pullComments({
          root,
          client: fakeClient({ ok: true, data: { comments: [] } }),
        });

        assert.equal(result.ok, false);
        assert.equal(result.ok ? null : result.failure.code, "state-missing");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("fails when the state does not link an Open Design conversation", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-pull-"));
      try {
        const state = createState();
        delete state.od;
        await writeState(root, state);

        const result = await pullComments({
          root,
          client: fakeClient({ ok: true, data: { comments: [] } }),
        });

        assert.equal(result.ok, false);
        assert.equal(result.ok ? null : result.failure.code, "od-link-missing");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("passes a client failure through unchanged", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-pull-"));
      try {
        await writeState(root, createState());
        const failure = {
          code: "daemon-not-running",
          message: "daemon offline",
          exitCode: 64,
        };

        const result = await pullComments({
          root,
          client: fakeClient({ ok: false, failure }),
        });

        assert.equal(result.ok, false);
        assert.deepEqual(result.ok ? null : result.failure, failure);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("pulls comments and resolves them against the state", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-pull-"));
      try {
        await writeState(root, createState());
        const calls: string[][] = [];
        const client = {
          commentPull: async (projectId: string, conversationId: string) => {
            calls.push([projectId, conversationId]);
            return {
              ok: true,
              data: {
                comments: [
                  {
                    id: "comment-1",
                    filePath: "pages/dashboard/index.html",
                    elementId: `cmt:${DASHBOARD_UUID}`,
                    note: "Fix the counter",
                  },
                ],
              },
            };
          },
        } as unknown as ReturnType<typeof createOdClient>;

        const result = await pullComments({
          root,
          client,
          now: () => new Date("2026-02-03T04:05:06.000Z"),
        });

        assert.equal(result.ok, true);
        const report = result.ok ? result.data : null;
        assert.equal(report?.projectId, "proj-1");
        assert.equal(report?.conversationId, "conv-1");
        assert.equal(report?.pulledAt, "2026-02-03T04:05:06.000Z");
        assert.equal(report?.summary.total, 1);
        assert.equal(report?.summary.resolved, 1);
        assert.equal(report?.items[0].source?.file, "src/dashboard/app.ts");
        assert.deepEqual(calls, [["proj-1", "conv-1"]]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("prefers explicit project and conversation ids", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-annotation-pull-"));
      try {
        await writeState(root, createState());
        const calls: string[][] = [];
        const client = {
          commentPull: async (projectId: string, conversationId: string) => {
            calls.push([projectId, conversationId]);
            return { ok: true, data: { comments: [] } };
          },
        } as unknown as ReturnType<typeof createOdClient>;

        const result = await pullComments({
          root,
          client,
          projectId: "proj-2",
          conversationId: "conv-2",
        });

        assert.equal(result.ok, true);
        assert.deepEqual(calls, [["proj-2", "conv-2"]]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });
});
