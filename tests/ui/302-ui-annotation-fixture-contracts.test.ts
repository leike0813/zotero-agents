import { strict as assert } from "node:assert";

import {
  actionSignature,
  stableStringify,
} from "../../src/modules/harness/annotation/fixtureTypes";

describe("annotation fixture contracts", () => {
  it("keeps action signatures stable across object key order", () => {
    const left = actionSignature("message", "dashboard:action", {
      tab: "workflows",
      nested: { b: 2, a: 1 },
    });
    const right = actionSignature("message", "dashboard:action", {
      nested: { a: 1, b: 2 },
      tab: "workflows",
    });
    assert.equal(left, right);
  });

  it("separates action kinds and names", () => {
    assert.notEqual(
      actionSignature("message", "ready", null),
      actionSignature("bridge", "ready", null),
    );
    assert.notEqual(
      actionSignature("bridge", "select-tab", { tab: "a" }),
      actionSignature("bridge", "select-tab", { tab: "b" }),
    );
  });

  it("treats undefined payloads as null and preserves array order", () => {
    assert.equal(
      actionSignature("message", "ready", undefined),
      actionSignature("message", "ready", null),
    );
    assert.notEqual(stableStringify([1, 2]), stableStringify([2, 1]));
  });

  it("rejects cyclic payloads instead of hanging", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    assert.throws(() => stableStringify(cyclic), /cyclic/);
  });
});
