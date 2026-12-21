import { strict as assert } from "node:assert";

import {
  containsSensitiveText,
  sanitizeFixtureValue,
  sanitizeSurfaceFixture,
} from "../../scripts/ui-annotation/sanitize";

function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => shapeOf(entry));
  }
  if (value !== null && typeof value === "object") {
    const shape: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      shape[key] = shapeOf(entry);
    }
    return shape;
  }
  return typeof value;
}

function collectLeaves(
  value: unknown,
  path: string,
  leaves: Array<[string, unknown]>,
) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      collectLeaves(entry, `${path}[${index}]`, leaves),
    );
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      collectLeaves(entry, `${path}.${key}`, leaves);
    }
    return;
  }
  leaves.push([path, value]);
}

function collectStrings(value: unknown, strings: string[]) {
  if (typeof value === "string") {
    strings.push(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectStrings(entry, strings));
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const entry of Object.values(value)) {
      collectStrings(entry, strings);
    }
  }
}

function countChangedLeaves(before: unknown, after: unknown): number {
  const beforeLeaves: Array<[string, unknown]> = [];
  const afterLeaves: Array<[string, unknown]> = [];
  collectLeaves(before, "$", beforeLeaves);
  collectLeaves(after, "$", afterLeaves);
  assert.equal(beforeLeaves.length, afterLeaves.length);
  let changed = 0;
  for (let index = 0; index < beforeLeaves.length; index += 1) {
    assert.equal(beforeLeaves[index][0], afterLeaves[index][0]);
    if (beforeLeaves[index][1] !== afterLeaves[index][1]) {
      changed += 1;
    }
  }
  return changed;
}

const REPORT_RULE_NAMES = [
  "key-text",
  "value-path",
  "value-email",
  "value-url",
  "value-token",
  "value-long",
  "timestamp",
  "epoch",
  "identifier",
];

describe("ui annotation fixture sanitizer", function () {
  it("preserves the JSON shape of a mixed fixture", function () {
    const fixture = {
      surface: "dashboard",
      tab: "home",
      locale: "zh-CN",
      status: "running",
      count: 3,
      ratio: 0.5,
      enabled: true,
      missing: null,
      title: "A Personal Paper Title",
      items: [
        { id: "item-1", label: "Row One", visible: true },
        { id: "item-2", label: "Row Two", visible: false },
      ],
      nested: { note: "private note", depth: 2 },
    };

    const { value } = sanitizeFixtureValue(fixture);

    assert.deepEqual(shapeOf(value), shapeOf(fixture));
    assert.deepEqual(Object.keys(value), Object.keys(fixture));
    assert.equal(value.items.length, fixture.items.length);
    assert.equal(value.missing, null);
    assert.equal(value.count, 3);
    assert.equal(value.ratio, 0.5);
    assert.equal(value.enabled, true);
    assert.equal(value.items[0].visible, true);
    assert.equal(value.items[1].visible, false);
    assert.equal(value.nested.depth, 2);
  });

  it("redacts key-based text while keeping allowlisted enums and structural keys", function () {
    const fixture = {
      title: "A Personal Paper Title",
      name: "Personal Name",
      author: "Jane Doe",
      creator: "Doe, Jane",
      abstract: "Personal abstract",
      note: "Personal note body",
      email: "jane@example.com",
      url: "https://example.com/paper",
      path: "C:\\Users\\Jane\\docs",
      apiKey: "api-key-value",
      summary: "Shared Title",
      comment: "Shared Title",
      label: "dashboard",
      status: "running",
      type: "journalArticle",
      tab: "acp-chat",
      locale: "zh-CN",
    };

    const { value, report } = sanitizeFixtureValue(fixture);

    assert.match(value.title, /^text:\d+$/);
    assert.match(value.name, /^text:\d+$/);
    assert.match(value.author, /^text:\d+$/);
    assert.match(value.creator, /^text:\d+$/);
    assert.match(value.abstract, /^text:\d+$/);
    assert.match(value.note, /^text:\d+$/);
    assert.match(value.email, /^text:\d+$/);
    assert.match(value.url, /^text:\d+$/);
    assert.match(value.path, /^text:\d+$/);
    assert.match(value.apiKey, /^text:\d+$/);
    assert.equal(value.summary, value.comment);
    assert.equal(value.label, "dashboard");
    assert.equal(value.status, "running");
    assert.equal(value.type, "journalArticle");
    assert.equal(value.tab, "acp-chat");
    assert.equal(value.locale, "zh-CN");
    assert.equal(report.replaced["key-text"], 12);
  });

  it("redacts value-based personal data in every string", function () {
    const fixture = {
      windows: "C:\\Users\\Jane\\Library",
      posix: "/Users/jane/Library",
      contact: "jane@example.com",
      query: "https://example.com/search?q=secret",
      credential: "https://user:pass@localhost/api",
      fileRef: "file:///Documents/notes/note.md",
      jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.s1gn4tur3",
      secretToken: `aB3${"x".repeat(40)}9Z`,
      essay: "x".repeat(161),
    };

    const { value, report } = sanitizeFixtureValue(fixture);

    for (const entry of Object.values(value)) {
      assert.match(entry as string, /^text:\d+$/);
    }
    assert.equal(report.replaced["value-path"], 2);
    assert.equal(report.replaced["value-email"], 1);
    assert.equal(report.replaced["value-url"], 3);
    assert.equal(report.replaced["value-token"], 2);
    assert.equal(report.replaced["value-long"], 1);
    assert.equal(
      countChangedLeaves(fixture, value),
      Object.values(report.replaced).reduce((total, count) => total + count, 0),
    );
  });

  it("redacts a credential URL that also matches the email pattern", function () {
    const { value, report } = sanitizeFixtureValue({
      credential: "https://user:pass@example.com/api",
    });

    assert.match(value.credential, /^text:\d+$/);
    assert.equal(containsSensitiveText(value.credential), false);
    assert.equal(report.replaced["value-email"], 1);
  });

  it("normalizes ISO timestamps and epoch milliseconds", function () {
    const fixture = {
      createdAt: "2024-05-01T10:00:00.000Z",
      updatedAt: "2024-05-02T11:30:00Z",
      sameInstant: "2024-05-01T10:00:00.000Z",
      firstMs: 1714557600000,
      sameMs: 1714557600000,
      secondMs: 1714557601000,
    };

    const { value, report } = sanitizeFixtureValue(fixture);

    assert.equal(value.createdAt, "2026-01-01T00:00:01.000Z");
    assert.equal(value.updatedAt, "2026-01-01T00:00:02.000Z");
    assert.equal(value.sameInstant, value.createdAt);
    assert.match(
      value.createdAt,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    assert.equal(typeof value.firstMs, "number");
    assert.ok(value.firstMs >= 1767225600000);
    assert.equal(value.sameMs, value.firstMs);
    assert.notEqual(value.secondMs, value.firstMs);
    assert.equal(value.secondMs - value.firstMs, 1000);
    assert.equal(report.replaced["timestamp"], 3);
    assert.equal(report.replaced["epoch"], 3);
  });

  it("normalizes identifiers while preserving equality relationships", function () {
    const fixture = {
      id: "zotero-1",
      requestId: "request-a",
      taskId: "request-a",
      scopeKey: "scope-a",
      publicationId: "publication-a",
      conversationId: "conversation-a",
      backendId: "backend-a",
      workflowId: "workflow-a",
      itemId: "item-a",
      collectionId: "collection-a",
      tagId: "tag-a",
      topicId: "topic-a",
      sourceId: "source-a",
      fileId: "file-a",
      uid: "uid-a",
      uuid: "uuid-a",
      guid: "guid-a",
      runKey: "run-a",
      productId: "product-a",
      assetId: "asset-a",
      user_id: "user-a",
    };

    const { value, report } = sanitizeFixtureValue(fixture);

    for (const entry of Object.values(value)) {
      assert.match(entry as string, /^id-\d+$/);
    }
    assert.equal(value.requestId, value.taskId);
    const identifiers = new Set(Object.values(value));
    assert.equal(identifiers.size, Object.keys(fixture).length - 1);
    assert.equal(report.replaced["identifier"], Object.keys(fixture).length);
  });

  it("is deterministic across repeated calls", function () {
    const fixture = {
      title: "Personal Title",
      requestId: "request-a",
      createdAt: "2024-05-01T10:00:00.000Z",
      firstMs: 1714557600000,
      contact: "jane@example.com",
      items: [{ id: "item-1", label: "Row" }],
    };

    const first = sanitizeFixtureValue(fixture);
    const second = sanitizeFixtureValue(fixture);

    assert.deepEqual(first.value, second.value);
    assert.deepEqual(first.report, second.report);
    assert.equal(JSON.stringify(first.value), JSON.stringify(second.value));
  });

  it("reports replacements with the exact rule names", function () {
    const fixture = {
      title: "Personal Title",
      contact: "jane@example.com",
      createdAt: "2024-05-01T10:00:00.000Z",
      firstMs: 1714557600000,
      requestId: "request-a",
    };

    const { value, report } = sanitizeFixtureValue(fixture);

    for (const ruleName of Object.keys(report.replaced)) {
      assert.ok(
        REPORT_RULE_NAMES.includes(ruleName),
        `unexpected report rule: ${ruleName}`,
      );
    }
    assert.equal(report.replaced["key-text"], 1);
    assert.equal(report.replaced["value-email"], 1);
    assert.equal(report.replaced["timestamp"], 1);
    assert.equal(report.replaced["epoch"], 1);
    assert.equal(report.replaced["identifier"], 1);
    const total = Object.values(report.replaced).reduce(
      (sum, count) => sum + count,
      0,
    );
    assert.equal(total, countChangedLeaves(fixture, value));
  });

  it("reports nothing for a fixture without personal data", function () {
    const { value, report } = sanitizeSurfaceFixture({
      surface: "dashboard",
      status: "running",
      count: 2,
    });

    assert.deepEqual(value, {
      surface: "dashboard",
      status: "running",
      count: 2,
    });
    assert.deepEqual(report.replaced, {});
  });

  it("detects sensitive text only before sanitization", function () {
    const fixture = {
      title: "Personal Title",
      contact: "jane@example.com",
      windows: "C:\\Users\\Jane\\Library",
      posix: "/Users/jane/Library",
      query: "https://example.com/search?q=secret",
      credential: "https://user:pass@localhost/api",
      fileRef: "file:///Documents/notes/note.md",
      jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.s1gn4tur3",
      secretToken: `aB3${"x".repeat(40)}9Z`,
      essay: "x".repeat(161),
      createdAt: "2024-05-01T10:00:00.000Z",
      requestId: "request-a",
      status: "running",
    };

    const { value } = sanitizeFixtureValue(fixture);
    const sanitizedStrings: string[] = [];
    collectStrings(value, sanitizedStrings);
    assert.ok(sanitizedStrings.length > 0);
    for (const text of sanitizedStrings) {
      assert.equal(containsSensitiveText(text), false, text);
    }

    assert.equal(containsSensitiveText("C:\\Users\\Jane\\Library"), true);
    assert.equal(containsSensitiveText("/Users/jane/Library"), true);
    assert.equal(containsSensitiveText("jane@example.com"), true);
    assert.equal(
      containsSensitiveText("https://example.com/search?q=secret"),
      true,
    );
    assert.equal(
      containsSensitiveText("https://user:pass@localhost/api"),
      true,
    );
    assert.equal(
      containsSensitiveText("file:///Documents/notes/note.md"),
      true,
    );
    assert.equal(
      containsSensitiveText("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.s1gn4tur3"),
      true,
    );
    assert.equal(containsSensitiveText(`aB3${"x".repeat(40)}9Z`), true);
    assert.equal(containsSensitiveText("x".repeat(161)), true);
    assert.equal(containsSensitiveText("Personal Title"), false);
    assert.equal(containsSensitiveText("text:1"), false);
    assert.equal(containsSensitiveText("id-1"), false);
  });
});
