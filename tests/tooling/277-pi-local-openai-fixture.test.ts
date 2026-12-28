import { assert } from "chai";
import { normalizeContext } from "@earendil-works/pi-ai";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { createPiProviderSource } from "../../src/modules/piProviderExecution";
import type { PiCompactionSummary } from "../../src/modules/piTurnPreparation";
import type { PiModelSelectionSnapshot } from "../../src/shared/piProviderContract";
import {
  literatureDigestBundlePath,
  startMockSkillRunnerServer,
} from "../mock-skillrunner/server";
import type { MockSkillRunnerServer } from "../mock-skillrunner/server";

const bundlePath = literatureDigestBundlePath(process.cwd());

function readStreamText(stream: ReadableStream<Uint8Array>) {
  return new Response(stream).text();
}

function fixtureUser(content: string | Array<{ type: "text"; text: string }>) {
  return { role: "user" as const, content, timestamp: 0 };
}

function completionBodies(server: MockSkillRunnerServer) {
  return server.getTraffic().flatMap((record) => {
    if (
      record.method !== "POST" ||
      record.url.split("?")[0] !== "/v1/chat/completions" ||
      record.body.kind !== "json"
    )
      return [];
    const body = record.body.value;
    return body && typeof body === "object" && !Array.isArray(body)
      ? [body as Record<string, unknown>]
      : [];
  });
}

async function complete(
  provider: ReturnType<typeof createPiProviderSource>,
  context: Parameters<typeof normalizeContext>[0],
  invocation: number,
  stopReason: "stop" | "toolUse" = "stop",
) {
  const stream = await provider.source({
    sessionId: "c20-fixture-session",
    turnId: "c20-fixture-turn",
    invocationId: `c20-fixture-turn:invocation:${invocation}`,
    model: provider.model,
    context: normalizeContext(context),
    signal: new AbortController().signal,
  });
  const result = await stream.result();
  assert.equal(result.stopReason, stopReason, result.errorMessage);
  assert.isTrue(provider.usageKnown(result));
  assert.equal(provider.usageCompleteness(result), "complete");
  assert.deepInclude(result.usage, { input: 12, output: 4, totalTokens: 16 });
  return result;
}

function textPart(part: AssistantMessage["content"][number]) {
  return part.type === "text" ? part.text : "";
}

describe("Deterministic local OpenAI-compatible Pi fixture", function () {
  this.timeout(10_000);

  async function withServer<T>(
    run: (baseUrl: string, server: MockSkillRunnerServer) => Promise<T>,
  ) {
    const server = await startMockSkillRunnerServer({ bundlePath });
    try {
      return await run(server.baseUrl, server);
    } finally {
      await server.close();
    }
  }

  function fixtureProvider(baseUrl: string) {
    const selection: PiModelSelectionSnapshot = {
      connectionId: "system-e2e",
      connectionLabel: "System E2E",
      configurationId: "system-e2e-local",
      provider: "fixture-provider",
      modelId: "system-e2e-local",
      authVariant: "none",
      api: "openai-completions",
      baseUrl: `${baseUrl}/v1`,
      reasoning: "off",
      catalogRevision: "fixture",
      adapterVersion: "1.0.0",
      runtimeVersion: "1.0.0",
      requiresLocalNetwork: false,
      policy: {
        contextWindow: 8192,
        maxTokens: 512,
        input: ["text"],
        supportsTools: true,
      },
    };
    return createPiProviderSource(selection, { fetch: globalThis.fetch });
  }

  it("streams an OpenAI completion chunk sequence end to end", async function () {
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "system-e2e-local",
          stream: true,
          messages: [{ role: "user", content: "hello" }],
        }),
      });
      assert.equal(response.status, 200);
      assert.match(
        String(response.headers.get("content-type")),
        /event-stream/,
      );
      const text = await readStreamText(response.body!);
      assert.include(text, "chat.completion.chunk");
      assert.include(text, "streaming reply");
      assert.include(text, "data: [DONE]");
      assert.notInclude(text, '"usage"');
    });
  });

  it("streams installed Pi requests for main, title, tools, and compaction", async function () {
    await withServer(async (baseUrl, server) => {
      const provider = fixtureProvider(baseUrl);
      const titleInput = JSON.stringify({
        text: "Summarize the retained fixture result.",
        resources: [],
      });
      const ledger = {
        schemaVersion: 1,
        inputDigest: "sha256:covered-transcript",
        coveredEntryIds: ["entry-user"],
        retainedEntryIds: [],
        messages: [
          {
            role: "user",
            text: "Keep the cited result.",
            entryIds: ["entry-user"],
          },
        ],
      };
      let invocation = 0;
      const invoke = (
        context: Parameters<typeof normalizeContext>[0],
        stopReason: "stop" | "toolUse" = "stop",
      ) => complete(provider, context, invocation++, stopReason);

      const main = await invoke({
        systemPrompt: "Reply briefly.",
        messages: [fixtureUser("main string")],
      });
      assert.include(main.content.map(textPart).join(""), "streaming reply");

      const title = await invoke({
        systemPrompt: "Return a title.",
        messages: [fixtureUser([{ type: "text", text: titleInput }])],
      });
      assert.isNotEmpty(title.content.map(textPart).join("").trim());

      const tool = {
        name: "submit_skill_result",
        description: "Submit the synthetic result.",
        parameters: {
          type: "object",
          properties: { protocolVersion: { type: "number" } },
          required: ["protocolVersion"],
        },
      };
      const toolContext = {
        messages: [fixtureUser("[system-e2e:tool:submit_skill_result]")],
        tools: [tool],
      };
      const initial = await invoke(toolContext, "toolUse");
      const call = initial.content.find((part) => part.type === "toolCall");
      if (call?.type !== "toolCall") assert.fail("missing fixture tool call");
      assert.equal(call.name, tool.name);
      const continuation = await invoke({
        ...toolContext,
        messages: [
          ...toolContext.messages,
          initial,
          {
            role: "toolResult",
            toolCallId: call.id,
            toolName: tool.name,
            content: [{ type: "text", text: "ok" }],
            isError: false,
            timestamp: 2,
          },
        ],
      });
      assert.include(
        continuation.content.map(textPart).join(""),
        "acknowledged",
      );

      const compaction = await invoke({
        systemPrompt: "Summarize the covered conversation as schema v1 JSON.",
        messages: [fixtureUser(JSON.stringify(ledger))],
      });
      const summary = JSON.parse(
        compaction.content.map(textPart).join(""),
      ) as PiCompactionSummary;
      assert.deepEqual(summary, {
        schemaVersion: ledger.schemaVersion,
        inputDigest: ledger.inputDigest,
        coveredEntryIds: ledger.coveredEntryIds,
        retainedEntryIds: ledger.retainedEntryIds,
        goals: ["Keep the cited result."],
        decisions: [],
        constraints: [],
        unfinishedWork: [],
        artifactRefs: [],
        effectReceiptRefs: [],
        unresolved: [],
        facts: [
          {
            text: "Covered 1 transcript entries.",
            sourceRefs: ledger.coveredEntryIds,
          },
        ],
      });

      const bodies = completionBodies(server);
      assert.lengthOf(bodies, 5);
      for (const body of bodies) {
        assert.equal(body.stream, true);
        assert.deepEqual(body.stream_options, { include_usage: true });
      }
      const messagesAt = (index: number) => {
        const messages = bodies[index]?.messages;
        assert.isArray(messages);
        return messages as Array<Record<string, unknown>>;
      };
      assert.equal(messagesAt(0).at(-1)?.content, "main string");
      assert.deepEqual(messagesAt(1).at(-1)?.content, [
        { type: "text", text: titleInput },
      ]);
    });
  });

  it("emits a tool call and then acknowledges its result", async function () {
    await withServer(async (baseUrl) => {
      const request = (messages: unknown[]) =>
        fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ model: "system-e2e-local", messages }),
        }).then((response) => readStreamText(response.body!));
      const first = await request([
        { role: "user", content: "[system-e2e:tool:submit_skill_result]" },
      ]);
      assert.include(first, "tool_calls");
      assert.include(first, "submit_skill_result");
      // The Auto Skill Run seal requires a protocol-valid payload, not `{}`.
      assert.include(first, "protocolVersion");
      const second = await request([
        { role: "user", content: "[system-e2e:tool:submit_skill_result]" },
        { role: "tool", content: "ok" },
      ]);
      assert.include(second, "tool result acknowledged");
    });
  });

  it("serves the bounded PI-04 permission, interaction, and seal sequence", async function () {
    await withServer(async (baseUrl) => {
      const request = (messages: Array<Record<string, unknown>>) =>
        fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: "system-e2e-local",
            messages: [
              { role: "user", content: "[system-e2e:pi04-sequence:v1:1:PI04]" },
              ...messages,
            ],
          }),
        }).then((response) => readStreamText(response.body!));
      assert.include(await request([]), "zotero_custom_note_write");
      const permissionResult = [
        {
          role: "assistant",
          tool_calls: [
            {
              id: "note-call",
              type: "function",
              function: { name: "zotero_custom_note_write" },
            },
          ],
        },
        { role: "tool", tool_call_id: "note-call", content: "ok" },
      ];
      assert.include(await request(permissionResult), "ask_user");
      const answers = [
        ...permissionResult,
        {
          role: "assistant",
          tool_calls: [
            {
              id: "ask-call",
              type: "function",
              function: { name: "ask_user" },
            },
          ],
        },
        { role: "tool", tool_call_id: "ask-call", content: "answer" },
      ];
      const inProgress = await request([...answers]);
      assert.include(inProgress, '"finish_reason":"stop"');
      const seal = await request([
        ...answers,
        { role: "user", content: "Continue PI-04" },
      ]);
      assert.include(seal, "submit_skill_result");
      assert.include(seal, "protocolVersion");
    });
  });

  for (const shell of ["bash", "powershell"]) {
    it(`emits schema-valid ${shell} arguments for the restart probe`, async function () {
      await withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            messages: [{ role: "user", content: `[system-e2e:tool:${shell}]` }],
          }),
        });
        const chunks = (await response.text())
          .split("\n")
          .filter((line) => line.startsWith("data: {"))
          .map((line) => JSON.parse(line.slice(6)));
        const call = chunks.flatMap(
          (chunk) => chunk.choices[0].delta.tool_calls || [],
        )[0];
        assert.equal(call.function.name, shell);
        const args = JSON.parse(call.function.arguments);
        assert.hasAllKeys(args, ["command"]);
        assert.isNotEmpty(args.command);
      });
    });
  }

  it("paces capacity-marked responses, including tool calls", async function () {
    await withServer(async (baseUrl) => {
      const timed = async (content: string) => {
        const started = Date.now();
        const response = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: "system-e2e-local",
            messages: [{ role: "user", content }],
          }),
        });
        const text = await readStreamText(response.body!);
        return { elapsed: Date.now() - started, text };
      };
      const plain = await timed("plain reply");
      assert.isBelow(plain.elapsed, 800, "plain replies stay unpaced");
      const paced = await timed("[system-e2e:capacity] paced reply");
      assert.isAtLeast(paced.elapsed, 950, "capacity prompts are paced");
      const pacedTool = await timed(
        "[system-e2e:capacity] [system-e2e:tool:submit_skill_result]",
      );
      assert.isAtLeast(pacedTool.elapsed, 950);
      assert.include(pacedTool.text, "tool_calls");
      assert.include(pacedTool.text, "protocolVersion");
    });
  });

  it("serves a model list without disturbing the SkillRunner job route", async function () {
    await withServer(async (baseUrl) => {
      const models = await fetch(`${baseUrl}/v1/models`).then((response) =>
        response.json(),
      );
      assert.deepEqual((models as unknown as { data: unknown }).data, [
        { id: "system-e2e-local", object: "model" },
      ]);
      // The pre-existing job route must stay reachable and keep its validation.
      const job = await fetch(`${baseUrl}/v1/jobs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(job.status, 400);
    });
  });
});
