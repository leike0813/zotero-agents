import { assert } from "chai";
import {
  appendPiWorkspaceText,
  appendPiSubagentProgressToPage,
  commitPiWorkspaceItems,
  updatePiSubagentProgress,
  type PiTranscriptState,
} from "../../src/modules/piWorkspaceTranscript";
import { setAssistantExecutionDisplayMode } from "../../src/modules/assistant/publication/assistantExecutionDisplayPolicy";

describe("Pi subagent transcript progress", function () {
  before(function () {
    if (typeof Zotero === "undefined")
      (globalThis as any).Zotero = {
        Prefs: { get: () => undefined, set: () => undefined },
      };
  });
  function projectResult(text: string, status = "completed") {
    setAssistantExecutionDisplayMode("live");
    const committed = commitPiWorkspaceItems({ revision: 0 }, [
      {
        entryId: "result",
        kind: "tool_result",
        createdAt: "2026-12-23T00:00:00.000Z",
        turnId: "turn",
        payload: { callId: "call-1", name: "read", status, text },
      } as any,
    ]);
    return (committed?.transcriptEvents[0].mutation as any).item;
  }

  const call = {
    callId: "call-1",
    name: "read",
    effectCertainty: "not_applicable",
  };
  it("shows the tool output without gateway metadata and keeps the call identity", function () {
    for (const [value, expected] of [
      [
        { text: "first\nsecond", truncated: false, nextOffset: null },
        "first\nsecond",
      ],
      [{ content: "body" }, "body"],
      [false, "false"],
      [null, null],
    ] as const) {
      const item = projectResult(
        JSON.stringify({ ...call, status: "completed", value }),
      );
      assert.equal(item.toolCallId, call.callId);
      assert.strictEqual(item.resultSummary, expected);
    }
  });

  it("keeps failure diagnostics, plain errors and structured business fields", function () {
    const failure = {
      code: "read_failed",
      details: { message: "File missing" },
    };
    const item = projectResult(
      JSON.stringify({ ...call, status: "failed", failure }),
      "failed",
    );
    assert.include(item.resultSummary, failure.code);
    assert.include(item.resultSummary, failure.details.message);
    assert.notInclude(item.resultSummary, call.callId);
    assert.equal(
      projectResult("File missing", "failed").resultSummary,
      "File missing",
    );
    const value = {
      name: "report",
      text: "partial",
      truncated: true,
      nextOffset: 10,
    };
    const result = projectResult(
      JSON.stringify({ ...call, status: "completed", value }),
    );
    assert.deepEqual(JSON.parse(result.resultSummary), value);
  });

  it("updates by turn and call identity and ignores malformed batches", function () {
    setAssistantExecutionDisplayMode("live");
    const state: PiTranscriptState = { revision: 0 };
    const update = {
      tasks: [
        {
          id: "task",
          status: "running",
          mode: "readonly",
          model: "m",
          elapsedMs: 12,
        },
      ],
    };
    const first = updatePiSubagentProgress(state, "call", update, "turn-a");
    assert.equal(first?.sourceEventSeq, 1);
    assert.equal(first?.transcriptEvents[0].cardinality, "insert");
    assert.equal(
      updatePiSubagentProgress(state, "call", update, "turn-b")?.sourceEventSeq,
      2,
    );
    assert.equal(
      updatePiSubagentProgress(state, "call", { tasks: [] }, "turn-a"),
      undefined,
    );
    assert.equal(
      updatePiSubagentProgress(state, "", update, "turn-a"),
      undefined,
    );
    const same = updatePiSubagentProgress(
      state,
      "call",
      { tasks: [{ ...update.tasks[0], status: "completed" }] },
      "turn-a",
    );
    assert.equal(same?.transcriptEvents[0].cardinality, "retain");
    assert.equal(
      (same?.transcriptEvents[0].mutation as any).item.itemId,
      (first?.transcriptEvents[0].mutation as any).item.itemId,
    );
    assert.equal(
      updatePiSubagentProgress(state, "call", update, "turn-a"),
      undefined,
    );
  });

  it("filters live progress in silent mode", function () {
    setAssistantExecutionDisplayMode("silent");
    assert.isUndefined(
      updatePiSubagentProgress(
        { revision: 0 },
        "call",
        { tasks: [{ id: "x", status: "running" }] },
        "turn",
      ),
    );
    setAssistantExecutionDisplayMode("live");
  });

  it("merges the terminal tool result into the active identity and clears its cache", function () {
    setAssistantExecutionDisplayMode("live");
    const state: PiTranscriptState = { revision: 0 };
    const active = updatePiSubagentProgress(
      state,
      "call",
      {
        tasks: [
          {
            id: "x",
            status: "failed",
            mode: "write",
            model: "m",
            elapsedMs: 8,
            code: "oops",
          },
        ],
      },
      "turn",
    );
    const committed = commitPiWorkspaceItems(state, [
      {
        entryId: "stored-result",
        kind: "tool_result",
        createdAt: "2026-12-23T00:00:00.000Z",
        turnId: "turn",
        payload: {
          callId: "call",
          name: "subagent",
          status: "failed",
          text: JSON.stringify({
            failure: {
              details: {
                tasks: [
                  {
                    id: "x",
                    status: "failed",
                    mode: "write",
                    model: "m",
                    elapsedMs: 8,
                    code: "oops",
                  },
                ],
              },
            },
          }),
        },
      } as any,
    ]);
    const item = (committed?.transcriptEvents[0].mutation as any).item;
    assert.equal(committed?.transcriptEvents[0].cardinality, "retain");
    assert.equal(
      item.itemId,
      (active?.transcriptEvents[0].mutation as any).item.itemId,
    );
    assert.equal(item.progressTasks[0].code, "oops");
    assert.equal(state.subagentProgress?.size, 0);
  });

  it("retains ordinary streaming messages before the first delegation", function () {
    setAssistantExecutionDisplayMode("live");
    const state: PiTranscriptState = { revision: 0 };
    appendPiWorkspaceText(state, "message", "streaming");
    const page = { items: [], cursor: 0, previousCursor: null, total: 0 };
    assert.deepInclude(
      appendPiSubagentProgressToPage(page, state, null, 2).items[0],
      { itemId: "message" },
    );
    assert.equal(appendPiSubagentProgressToPage(page, state, 0, 2).total, 1);
  });

  it("adds active progress only to the latest page and respects its limit", function () {
    setAssistantExecutionDisplayMode("live");
    const state: PiTranscriptState = { revision: 0 };
    updatePiSubagentProgress(
      state,
      "call",
      {
        tasks: [
          {
            id: "x",
            status: "running",
            mode: "readonly",
            model: "m",
            elapsedMs: 1,
          },
        ],
      },
      "turn",
    );
    const page = {
      items: [{ itemId: "old-a" }, { itemId: "old-b" }],
      cursor: 8,
      previousCursor: 6,
      total: 10,
    };
    assert.strictEqual(appendPiSubagentProgressToPage(page, state, 0, 2), page);
    const latest = appendPiSubagentProgressToPage(page, state, null, 2);
    assert.deepEqual(
      latest.items.map((item) => item.itemId),
      ["old-b", "pi-subagent:turn\ncall"],
    );
    assert.equal(latest.cursor, 9);
    assert.equal(latest.previousCursor, 8);
    assert.equal(latest.total, 11);
  });
});
