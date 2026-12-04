import { strict as assert } from "node:assert";
import { stat } from "node:fs/promises";
import path from "node:path";

import {
  buildSurfaceFixture,
  type RecordedFrameEvent,
} from "../../scripts/ui-annotation/fixtureBuilder";
import { REPO_ROOT } from "../../scripts/ui-annotation/paths";
import {
  ANNOTATION_SURFACES,
  annotationSurfaceIds,
  getAnnotationSurface,
} from "../../scripts/ui-annotation/surfaces";
import { actionSignature } from "../../src/modules/harness/annotation/fixtureTypes";

describe("annotation surface registry", () => {
  it("covers every harness surface exactly once", () => {
    assert.deepEqual(annotationSurfaceIds(), [
      "dashboard",
      "synthesis",
      "assistant-shell",
      "assistant-acp-chat",
      "assistant-acp-skills",
      "assistant-skillrunner",
      "workspace",
    ]);
    assert.equal(new Set(annotationSurfaceIds()).size, 7);
    for (const surface of ANNOTATION_SURFACES) {
      assert.ok(surface.sourceHtml.endsWith(".html"));
      assert.ok(surface.bundleAsset.length > 0);
      assert.ok(surface.targetFrameSuffix.length > 0);
    }
  });

  it("resolves surfaces by id and rejects unknown ids", () => {
    assert.equal(getAnnotationSurface("dashboard")?.bundleAsset, "app.js");
    assert.equal(getAnnotationSurface("nope"), undefined);
  });

  it("declares an existing fallback source file for shell surfaces", async () => {
    const withFallback = ANNOTATION_SURFACES.filter(
      (surface) => surface.fallbackSource,
    );
    assert.deepEqual(withFallback.map((surface) => surface.id).sort(), [
      "assistant-shell",
      "workspace",
    ]);
    for (const surface of withFallback) {
      const target = path.join(REPO_ROOT, surface.fallbackSource ?? "");
      assert.ok((await stat(target)).isFile(), target);
    }
  });

  it("points assistant child panels at the shared child bundle", () => {
    for (const id of [
      "assistant-acp-chat",
      "assistant-acp-skills",
      "assistant-skillrunner",
    ] as const) {
      const surface = getAnnotationSurface(id)!;
      assert.equal(surface.bundleEntry, "src/sidebar/acpChildApp.js");
      assert.deepEqual(surface.bridges, [
        { key: "__zsAssistantWorkspaceAcpBridge", method: "sendAction" },
      ]);
    }
  });
});

describe("annotation fixture builder", () => {
  it("splits initial delivery from per-action responses", () => {
    const events: RecordedFrameEvent[] = [
      { dir: "out", id: 1, kind: "message", name: "ready", payload: null },
      { dir: "in", message: { type: "dashboard:init", payload: {} } },
      { dir: "in", message: { type: "dashboard:snapshot", payload: { a: 1 } } },
      {
        dir: "out",
        id: 2,
        kind: "message",
        name: "dashboard:action",
        payload: { tab: "workflows" },
      },
      { dir: "in", message: { type: "dashboard:snapshot", payload: { a: 2 } } },
    ];
    const { fixture, warnings } = buildSurfaceFixture(events, {
      surface: "dashboard",
      locale: "en-US",
    });
    assert.deepEqual(warnings, []);
    assert.deepEqual(fixture.initial, []);
    assert.deepEqual(
      fixture.responses[actionSignature("message", "ready", null)],
      {
        messages: [
          { type: "dashboard:init", payload: {} },
          { type: "dashboard:snapshot", payload: { a: 1 } },
        ],
      },
    );
    assert.deepEqual(
      fixture.responses[
        actionSignature("message", "dashboard:action", { tab: "workflows" })
      ],
      { messages: [{ type: "dashboard:snapshot", payload: { a: 2 } }] },
    );
  });

  it("keeps inbound messages that arrive before any action as initial", () => {
    const { fixture } = buildSurfaceFixture(
      [{ dir: "in", message: { type: "assistant-workspace:init" } }],
      { surface: "assistant-shell", locale: "en-US" },
    );
    assert.deepEqual(fixture.initial, [{ type: "assistant-workspace:init" }]);
    assert.deepEqual(fixture.responses, {});
  });

  it("attaches bridge results and skips malformed inbound messages", () => {
    const events: RecordedFrameEvent[] = [
      {
        dir: "out",
        id: 7,
        kind: "bridge",
        name: "select-tab",
        payload: { tab: "x" },
      },
      { dir: "in", message: { type: "workspace:snapshot", payload: {} } },
      { dir: "result", ref: 7, value: { ok: true } },
    ];
    const { fixture } = buildSurfaceFixture(events, {
      surface: "workspace",
      locale: "en-US",
    });
    assert.deepEqual(
      fixture.responses[actionSignature("bridge", "select-tab", { tab: "x" })],
      {
        result: { ok: true },
        messages: [{ type: "workspace:snapshot", payload: {} }],
      },
    );
  });

  it("keeps the first recording and warns when a signature repeats", () => {
    const events: RecordedFrameEvent[] = [
      { dir: "out", id: 1, kind: "message", name: "ready", payload: null },
      { dir: "in", message: { type: "a", payload: 1 } },
      { dir: "out", id: 2, kind: "message", name: "ready", payload: null },
      { dir: "in", message: { type: "a", payload: 2 } },
    ];
    const { fixture, warnings } = buildSurfaceFixture(events, {
      surface: "dashboard",
      locale: "en-US",
    });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /ambiguous/);
    assert.equal(fixture.ambiguous?.length, 1);
    assert.deepEqual(
      fixture.responses[actionSignature("message", "ready", null)],
      { messages: [{ type: "a", payload: 1 }] },
    );
  });

  it("ignores inbound entries without a string type", () => {
    const { fixture } = buildSurfaceFixture(
      [
        { dir: "out", id: 1, kind: "message", name: "ready", payload: null },
        { dir: "in", message: { type: 42 } as never },
      ],
      { surface: "dashboard", locale: "en-US" },
    );
    assert.deepEqual(
      fixture.responses[actionSignature("message", "ready", null)],
      { messages: [] },
    );
  });
});
