import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  flushRuntimeLogsPersistence,
  listRuntimeLogs,
} from "../../src/modules/runtimeLogManager";
import { assert } from "chai";
import { getCurrentSystemPrompt, getCurrentTools } from "@earendil-works/pi-ai";
import { writePiSkill } from "./piSkillFixture";
import { readOwnerAudit } from "./piOwnerAuditRead";
import { createPiConversationCoordinator } from "../../src/modules/piConversation";
import { createPiRuntimeLifecycle } from "../../src/modules/piRuntimeLifecycle";
import {
  appendPiConversationFact,
  inspectPiOwner,
} from "../../src/modules/piOwnerPersistence";
import { piOwnerPaths } from "../../src/modules/piTranscriptStore";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import { installPluginStateNodeSqliteAdapter } from "../helpers/pluginStateNodeSqliteAdapter";
import type { PiModelSelectionSnapshot } from "../../src/shared/piProviderContract";
import {
  PiModelStreamFailure,
  createPiTextProviderSource,
} from "../../src/modules/piRuntime";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import {
  createPiConversationWorkspaceSurfaceAdapter,
  createPiConversationWorkspaceOwner,
} from "../../src/modules/piConversationWorkspaceSurface";
import {
  resetDefaultSynthesisClientForTests,
  setDefaultSynthesisClientCompositionFactoryForTests,
} from "../../src/modules/synthesisClient/defaultClient";
import type { SynthesisClient } from "../../packages/synthesis-contracts/src/index";

const model: PiModelSelectionSnapshot = {
  configurationId: "deterministic",
  configurationLabel: "Deterministic",
  provider: "test",
  modelId: "test",
  authVariant: "none",
  api: "openai-completions",
  baseUrl: "https://example.test",
  reasoning: "off",
  catalogRevision: "test",
  adapterVersion: "0.84.4",
  runtimeVersion: "0.84.4",
  requiresLocalNetwork: false,
  policy: {
    contextWindow: 32000,
    maxTokens: 2048,
    input: ["text"],
    supportsTools: true,
  },
};

describe("Pi Conversation integration", function () {
  let root: string;
  let prior: string | undefined;
  beforeEach(async function () {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-conversation-"));
    prior = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    resetPluginStateStoreForTests();
    installPluginStateNodeSqliteAdapter();
  });
  afterEach(async function () {
    await flushRuntimeLogsPersistence();
    resetPluginStateStoreForTests();
    if (prior === undefined) delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = prior;
    await fs.rm(root, { recursive: true, force: true });
  });

  it("admits durable turns and reconstructs the next invocation from canonical history", async function () {
    const contexts: string[][] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      modelSource: () =>
        async function* (input) {
          contexts.push(input.messages.map((message) => message.text));
          const owner = await inspectPiOwner(
            { kind: "conversation", ownerId: coordinator.selectedId! },
            root,
          );
          assert.isTrue(
            owner.entries.some((entry) => entry.kind === "turn_started"),
          );
          yield "Answer";
        },
      definitions: async () => [],
    });
    const created = await coordinator.create();
    assert.equal(created.status, "created");
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "First")).result).status,
      "completed",
    );
    assert.equal(
      (await (await coordinator.send(id, "Second")).result).status,
      "completed",
    );
    assert.includeMembers(contexts[1], ["First", "Answer", "Second"]);
    const restored = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
    });
    assert.equal((await restored.list())[0].conversationId, id);
    assert.equal((await restored.readModel(id)).status, "idle");
    await coordinator.archive(id);
    assert.lengthOf(await coordinator.list(), 0);
    await coordinator.restore(id);
    assert.equal((await coordinator.list())[0].conversationId, id);
    await coordinator.dispose();
    await restored.dispose();
  });

  it("activates native Skills once and restores instructions without granting a replacement", async function () {
    this.timeout(60000);
    const description = "目录原文".repeat(150);
    await writePiSkill(root, "z-empty", "Other");
    await writePiSkill(root, "a-demo", "ORIGINAL BODY", description);
    const prompts: string[] = [];
    const history: string[] = [];
    const create = (first: boolean) =>
      createPiConversationCoordinator({
        root,
        skillRoots: { cwd: root },
        resolveModel: async () => model,
        execution: () => {
          const read = {
            name: "read",
            arguments: { path: "skill://a-demo/assets/guide.txt" },
          };
          const skill = { name: "skill", arguments: { name: "a-demo" } };
          const source = createPiTextProviderSource({
            steps: [
              ...(first
                ? [
                    {
                      toolCalls: [
                        { ...skill, callId: "activate" },
                        { ...skill, callId: "duplicate" },
                        { ...read, callId: "early" },
                        {
                          name: "skill",
                          arguments: { name: "unknown" },
                          callId: "unknown",
                        },
                        {
                          name: "skill",
                          arguments: { name: "a-demo", path: root },
                          callId: "invalid",
                        },
                      ],
                    },
                    {
                      toolCalls: [
                        { ...skill, callId: "again" },
                        { ...read, callId: "allowed" },
                      ],
                    },
                  ]
                : [{ toolCalls: [{ ...read, callId: "changed" }] }]),
              { text: "Done" },
            ],
          });
          return {
            ...source,
            source(input) {
              prompts.push(
                getCurrentSystemPrompt(input.context.messages) ?? "",
              );
              history.push(JSON.stringify(input.context.messages));
              return source.source(input);
            },
          };
        },
      });
    const owner = create(true);
    await owner.create();
    const id = owner.selectedId!;
    const result = await (await owner.send(id, "activate")).result;
    assert.equal(result.status, "completed", JSON.stringify(result));
    assert.include(prompts[0], description);
    assert.isBelow(prompts[0].indexOf("a-demo"), prompts[0].indexOf("z-empty"));
    for (const hidden of [root, "WRONG RUNNER DESCRIPTION", "ORIGINAL BODY"])
      assert.notInclude(prompts[0], hidden);
    assert.notInclude(history[1], "package guide");
    for (const reason of [
      "pi_skill_not_active",
      "pi_skill_unavailable",
      "invalid_request",
    ])
      assert.include(history[1], reason);
    assert.equal(history[1].split("ORIGINAL BODY").length, 2);
    assert.include(history[2], "package guide");
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    assert.lengthOf(
      entries.filter((e) => e.kind === "skill_activation"),
      1,
    );
    await owner.dispose();
    const compacted = createPiConversationCoordinator({
      root,
      skillRoots: { cwd: root },
      resolveModel: async () => model,
      modelSource: () =>
        async function* (input) {
          if (input.systemPrompt.includes("Summarize")) {
            const { inputDigest, coveredEntryIds, retainedEntryIds } =
              JSON.parse(input.messages[0].text);
            yield JSON.stringify({
              schemaVersion: 1,
              inputDigest,
              coveredEntryIds,
              retainedEntryIds,
              goals: ["Condensed"],
              decisions: [],
              constraints: [],
              unfinishedWork: [],
              artifactRefs: [],
              effectReceiptRefs: [],
              unresolved: [],
              facts: [],
            });
          } else {
            prompts.push(input.systemPrompt);
            history.push(JSON.stringify(input.messages));
            yield "answer";
          }
        },
    });
    await compacted.list();
    for (const turn of ["before", "between", "after"]) {
      if (turn !== "before") await compacted.compact(id);
      assert.equal(
        (await (await compacted.send(id, turn)).result).status,
        "completed",
      );
    }
    assert.include(history.at(-1)!, "Condensed");
    assert.notInclude(history.at(-1)!, "package guide");
    await compacted.dispose();
    await writePiSkill(root, "a-demo", "REPLACEMENT BODY");
    const restored = create(false);
    await restored.list();
    const next = await (await restored.send(id, "again")).result;
    assert.equal(next.status, "completed", JSON.stringify(next));
    assert.include(history.at(-1)!, "pi_skill_changed");
    for (const p of prompts.slice(1)) {
      assert.equal(p.split("ORIGINAL BODY").length, 2);
      assert.notInclude(p, "REPLACEMENT BODY");
    }
    await restored.dispose();
  });

  it("keeps distinct active packages through a permission continuation and blocks dispatch after a window reduction", async function () {
    this.timeout(60000);
    for (const name of ["first", "second"])
      await writePiSkill(root, name, "SAME INSTRUCTIONS");
    const prompts: string[] = [];
    let window = model.policy.contextWindow;
    let resumed = false;
    const coordinator = createPiConversationCoordinator({
      root,
      skillRoots: { cwd: root },
      resolveModel: async () => ({
        ...model,
        policy: { ...model.policy, contextWindow: window },
      }),
      execution: () => {
        const source = createPiTextProviderSource({
          steps: resumed
            ? [{ text: "Done" }]
            : [
                {
                  toolCalls: ["first", "second"].map((name) => ({
                    callId: name,
                    name: "skill",
                    arguments: { name },
                  })),
                },
                {
                  toolCalls: [
                    {
                      callId: "write-after",
                      name: "write",
                      arguments: { path: "probe.txt", content: "ok" },
                    },
                  ],
                },
              ],
        });
        return {
          ...source,
          source(input) {
            prompts.push(getCurrentSystemPrompt(input.context.messages) ?? "");
            return source.source(input);
          },
        };
      },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "load both")).result).status,
      "waiting_permission",
    );
    resumed = true;
    const next = await coordinator.permission(id, "write-after", "approve");
    assert.equal((await next?.result)?.status, "completed");
    for (const prompt of prompts.slice(1)) {
      assert.equal(prompt.split("SAME INSTRUCTIONS").length, 3);
      assert.isBelow(
        prompt.indexOf("skill://first/"),
        prompt.indexOf("skill://second/"),
      );
    }
    window = 512;
    const count = prompts.length;
    const attempt = await coordinator.send(id, "small window");
    assert.equal((await attempt.result).status, "failed");
    assert.equal(prompts.length, count);
    assert.equal(
      (await coordinator.readModel(id)).failure,
      "context_budget_exceeded",
    );
    await coordinator.dispose();
  });

  it("offers the broker and the independent Synthesis catalog on the default catalog", async function () {
    const toolNames: string[][] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => {
        const execution = createPiTextProviderSource({
          steps: [{ text: "Done" }],
        });
        return {
          ...execution,
          source: (input) => {
            toolNames.push(
              getCurrentTools(input.context.messages).map((tool) => tool.name),
            );
            return execution.source(input);
          },
        };
      },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "hello")).result;
    assert.equal(result.status, "completed", JSON.stringify(result));
    // The broker read plus a representative read, export and maintenance tool
    // from the independent catalog; the two preserved search names must come
    // from the independent catalog now that the native resolver is not supplied.
    assert.includeMembers(toolNames.at(-1)!, [
      "zotero_library_search_items",
      "zotero_synthesis_search_evidence",
      "zotero_topics_search",
      "zotero_topics_list",
      "zotero_paper_artifacts_export_filtered",
      "zotero_citation_graph_update",
    ]);
    await coordinator.dispose();
  });

  it("rejects oversized batches, runs at most four workers and cancels the queue", async function () {
    let started = 0;
    let open!: () => void;
    const full = new Promise<void>((resolve) => {
      open = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const batch = (length: number) => ({
      toolCalls: [
        {
          name: "subagent",
          callId: "batch" + length,
          arguments: {
            tasks: Array.from({ length }, (_, i) => ({
              id: length === 2 ? "duplicate" : "task" + i,
              prompt: "batch" + length,
              tools: [],
            })),
          },
        },
      ],
    });
    let parent = true;
    const prompts: string[] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      lifecycle: createPiRuntimeLifecycle({ capacity: 8 }),
      resolveModel: async () => model,
      execution: () => {
        if (parent) {
          parent = false;
          return createPiTextProviderSource({
            steps: [batch(17), batch(2), batch(16), { text: "done" }],
          });
        }
        const child = createPiTextProviderSource({ steps: [{ text: "done" }] });
        return {
          ...child,
          source: async (input) => {
            prompts.push(JSON.stringify(input.context.messages));
            if (++started === 4) open();
            await gate;
            return child.source(input);
          },
        };
      },
    });
    try {
      await coordinator.create();
      const id = coordinator.selectedId!;
      const turn = await coordinator.send(id, "dispatch");
      await Promise.race([full, turn.result]);
      coordinator.cancel(id);
      release();
      assert.equal((await turn.result).status, "canceled");
      assert.lengthOf(prompts, 4);
      for (const prompt of prompts) assert.include(prompt, "batch16");
    } finally {
      release();
      await coordinator.dispose();
    }
  });

  it("delegates isolated tasks and merges their ordered results and usage once", async function () {
    const children: string[][] = [];
    const usage = {
      input: 3,
      output: 2,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 5,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    };
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => {
        const source = createPiTextProviderSource({
          steps: [
            {
              toolCalls: [
                {
                  callId: "batch",
                  name: "subagent",
                  arguments: {
                    tasks: [
                      { id: "one", prompt: "first" },
                      { id: "two", prompt: "second", tools: [] },
                    ],
                  },
                },
              ],
            },
            { text: "combined" },
          ],
        });
        return {
          ...source,
          source: (input) => {
            const user = input.context.messages.find((m) => m.role === "user");
            const prompt = JSON.stringify(user?.content);
            if (prompt.includes("private parent")) return source.source(input);
            children.push(
              getCurrentTools(input.context.messages).map((t) => t.name),
            );
            return createPiTextProviderSource({
              steps: [{ text: prompt.includes("first") ? "A" : "B", usage }],
            }).source(input);
          },
        };
      },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    try {
      const result = await (
        await coordinator.send(id, "private parent")
      ).result;
      assert.equal(result.status, "completed", JSON.stringify(result));
      assert.lengthOf(children, 2);
      assert.isTrue(children.some((names) => names.length === 0));
      assert.include(children.flat(), "read");
      assert.isEmpty(
        children
          .flat()
          .filter((name) =>
            [
              "subagent",
              "write",
              "bash",
              "powershell",
              "zotero_item_create",
            ].includes(name),
          ),
      );
      const { entries } = await inspectPiOwner(
        { kind: "conversation", ownerId: id },
        root,
      );
      const results = entries.filter((e) => e.kind === "tool_result");
      assert.lengthOf(results, 1);
      const batch = JSON.parse((results[0].payload as { text: string }).text);
      assert.deepEqual(
        batch.value.tasks.map((t: { text: string }) => t.text),
        ["A", "B"],
      );
      assert.equal(
        (await coordinator.readModel(id)).usage.purposeTotals.main.totalTokens,
        10,
      );
    } finally {
      await coordinator.dispose();
    }
  });

  it("checks each delegated Zotero mutation against that task's library grant", async function () {
    const writes: number[] = [];
    let invocation = 0;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [
        {
          name: "mutate",
          capabilityId: "test.mutate",
          delegation: "zotero",
          description: "Mutate a single library",
          schema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: ["id"],
          },
          minimumEffects: ["zotero-mutation"],
          maxResultBytes: 1024,
          classify: (value) => ({
            effects: ["zotero-mutation"],
            authorizationKeys: [],
            resourceKeys: ["library:" + (value as { id: number }).id],
            cost: 1,
          }),
          execute: async (value) => {
            writes.push((value as { id: number }).id);
            return {
              status: "completed",
              effectCertainty: "confirmed_complete",
            };
          },
        },
      ],
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              toolCalls:
                invocation++ === 0
                  ? [
                      {
                        callId: "batch",
                        name: "subagent",
                        arguments: {
                          tasks: [1, 2].map((id) => ({
                            id: "worker" + id,
                            mode: "write",
                            prompt: "apply changes",
                            scope: { libraryIds: [id] },
                          })),
                        },
                      },
                    ]
                  : [1, 2].map((id) => ({
                      name: "mutate",
                      callId: "change" + id,
                      arguments: { id },
                    })),
            },
            { text: "done" },
          ],
        }),
    });
    try {
      await coordinator.create();
      const id = coordinator.selectedId!;
      coordinator.setAutoApprovePermissions(id, true);
      assert.equal(
        (await (await coordinator.send(id, "mutate")).result).status,
        "completed",
      );
      assert.sameMembers(writes, [1, 2]);
    } finally {
      await coordinator.dispose();
    }
  });

  for (const auto of [false, true]) {
    it(`scopes subagent writes to the approved batch (auto=${auto})`, async function () {
      let sent = false;
      const coordinator = createPiConversationCoordinator({
        root,
        resolveModel: async () => model,
        execution: () => {
          const parent = createPiTextProviderSource({
            steps: [{ text: "done" }],
          });
          const child = createPiTextProviderSource({
            steps: [
              {
                toolCalls: ["review.txt", "outside.txt"].map((path, index) => ({
                  name: "write",
                  callId: "write" + index,
                  arguments: { path, content: "review" },
                })),
              },
              { text: "reviewed" },
            ],
          });
          return {
            ...parent,
            source: (input) => {
              if (
                !getCurrentTools(input.context.messages).some(
                  (t) => t.name === "subagent",
                )
              )
                return child.source(input);
              if (sent) return parent.source(input);
              sent = true;
              return createPiTextProviderSource({
                steps: [
                  {
                    toolCalls: [
                      {
                        name: "subagent",
                        callId: "delegate",
                        arguments: {
                          tasks: [
                            {
                              id: "review",
                              mode: "write",
                              prompt: "write a review",
                              scope: { paths: ["review.txt"] },
                              tools: ["write"],
                            },
                          ],
                        },
                      },
                    ],
                  },
                ],
              }).source(input);
            },
          };
        },
      });
      await coordinator.create();
      const id = coordinator.selectedId!;
      const owner = { kind: "conversation" as const, ownerId: id };
      const workspace = path.join(piOwnerPaths(owner, root).dir, "workspace");
      try {
        coordinator.setAutoApprovePermissions(id, auto);
        let result = await (await coordinator.send(id, "review")).result;
        if (!auto) {
          assert.equal(
            result.status,
            "waiting_permission",
            JSON.stringify(result),
          );
          assert.notInclude(await fs.readdir(workspace), "review.txt");
          assert.deepInclude(
            (await coordinator.readModel(id)).pending[0].admissionFacts,
            { model: "test" },
          );
          result = await (await coordinator.permission(
            id,
            "delegate",
            "approve",
          ))!.result;
        }
        assert.equal(result.status, "completed", JSON.stringify(result));
        assert.equal(
          await fs.readFile(path.join(workspace, "review.txt"), "utf8"),
          "review",
        );
        assert.notInclude(await fs.readdir(workspace), "outside.txt");
        const { entries } = await inspectPiOwner(owner, root);
        assert.lengthOf(
          entries.filter((e) => e.kind === "permission_pending"),
          auto ? 0 : 1,
        );
        assert.lengthOf(
          entries.filter((e) => e.kind === "tool_result"),
          1,
        );
      } finally {
        await coordinator.dispose();
      }
    });
  }

  it("auto-approves only the enabled conversation's authorized effects", async function () {
    let writes = 0;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              text: "Write",
              toolCalls: [
                { callId: "auto-write", name: "write_auto", arguments: {} },
              ],
            },
            { text: "Done" },
          ],
        }),
      definitions: async () => [
        {
          capabilityId: "test.auto-write",
          name: "write_auto",
          description: "Write after auto approval",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["workspace-mutation"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["workspace-mutation"],
            authorizationKeys: ["workspace:auto"],
            resourceKeys: ["workspace:auto"],
            cost: 1,
          }),
          execute: async () => {
            writes++;
            return {
              status: "completed",
              effectCertainty: "confirmed_complete",
            };
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.isFalse((await coordinator.readModel(id)).autoApprove);
    coordinator.setAutoApprovePermissions(id, true);
    assert.isTrue((await coordinator.readModel(id)).autoApprove);
    assert.equal(
      (await (await coordinator.send(id, "Write")).result).status,
      "completed",
    );
    assert.equal(writes, 1);
    coordinator.setAutoApprovePermissions(id, false);
    assert.isFalse((await coordinator.readModel(id)).autoApprove);
    await coordinator.dispose();
  });

  it("records durable maintenance acceptance from the independent catalog under the original turn", async function () {
    const operation = {
      schema: "synthesis.maintenance_operation.v1" as const,
      operation_id: "operation-1",
      status: "pending" as const,
    };
    let submitted = 0;
    setDefaultSynthesisClientCompositionFactoryForTests(() => ({
      client: {
        graph: {
          startUpdate: async () => {
            submitted += 1;
            return operation;
          },
        },
      } as unknown as SynthesisClient,
      invalidate() {},
      async dispose() {},
    }));
    try {
      let executions = 0;
      const coordinator = createPiConversationCoordinator({
        root,
        resolveModel: async () => model,
        execution: () =>
          createPiTextProviderSource({
            steps:
              executions++ === 0
                ? [
                    {
                      text: "Submitting",
                      toolCalls: [
                        {
                          callId: "maintenance-1",
                          name: "zotero_citation_graph_update",
                          arguments: {},
                        },
                      ],
                    },
                  ]
                : [{ text: "Done" }],
          }),
      });
      await coordinator.create();
      const id = coordinator.selectedId!;
      assert.equal(
        (await (await coordinator.send(id, "Update the graph")).result).status,
        "waiting_permission",
      );
      assert.equal(submitted, 0, "no effect before approval");
      const sourceTurnId = (await coordinator.readModel(id)).pending[0].binding
        .sourceTurnId;
      const continued = await coordinator.permission(
        id,
        "maintenance-1",
        "approve",
      );
      assert.exists(continued);
      assert.equal((await continued!.result).status, "completed");
      assert.equal(submitted, 1);
      const entries = (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries;
      const evidence = entries.filter(
        (entry) => entry.kind === "synthesis_maintenance_operation",
      );
      assert.lengthOf(evidence, 1);
      assert.deepEqual(evidence[0].payload, {
        callId: "maintenance-1",
        operation,
      });
      assert.equal(
        evidence[0].turnId,
        sourceTurnId,
        "acceptance is correlated with the originating turn",
      );
      await coordinator.dispose();
    } finally {
      setDefaultSynthesisClientCompositionFactoryForTests(null);
      await resetDefaultSynthesisClientForTests();
    }
  });

  it("retains captured resources before admission and clears them after pure-attachment send", async function () {
    const file = path.join(root, "input.bin");
    await fs.writeFile(file, "immutable");
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      modelSource: () =>
        async function* () {
          yield "What would you like to do?";
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await coordinator.addFiles(id, [{ path: file, displayName: "input.bin" }]);
    await coordinator.addFiles(id, [{ path: file, displayName: "input.bin" }]);
    assert.lengthOf((await coordinator.readModel(id)).resources, 1);
    const result = await (await coordinator.send(id, "")).result;
    assert.equal(result.status, "completed", JSON.stringify(result));
    assert.lengthOf((await coordinator.readModel(id)).resources, 0);
    const log = JSON.stringify(
      (await inspectPiOwner({ kind: "conversation", ownerId: id }, root))
        .entries,
    );
    assert.notInclude(log, file);
    assert.include(log, "input.bin");
    await coordinator.archive(id);
    await coordinator.delete(id);
    assert.lengthOf(await coordinator.list({ archived: true }), 0);
    await coordinator.dispose();
  });

  it("commits one canonical failure identity before its terminal and audit facts", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      modelSource: () =>
        // eslint-disable-next-line require-yield -- deliberate failure before any output
        async function* () {
          throw new Error("private-provider-canary");
        },
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "First")).result;
    assert.equal(result.status, "failed");

    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    const failures = entries.filter(
      (entry) => entry.kind === "failure_observed",
    );
    // Exactly one observation, and the terminal that propagates it reuses the
    // same identity rather than describing the cause a second time.
    assert.lengthOf(failures, 1);
    const failureId = (failures[0].payload as { failureId: string }).failureId;
    assert.isString(failureId);
    const logs = listRuntimeLogs({
      conversationId: id,
      failureId,
      levels: ["error"],
    });
    assert.lengthOf(logs, 1);
    assert.notInclude(JSON.stringify(logs), "private-provider-canary");
    if (result.status === "failed")
      assert.equal(result.failure.failureId, failureId);
    const terminal = entries.find((entry) => entry.kind === "turn_terminal");
    assert.equal(
      (terminal?.payload as { failureId?: string }).failureId,
      failureId,
    );
    // Canonical-first: the observation is committed before the terminal that
    // references it.
    assert.isBelow(failures[0].seq, terminal!.seq);
    // A failure core carries identity and classification, never the cause text.
    const serialized = JSON.stringify(failures[0].payload);
    assert.notInclude(serialized, "private-provider-canary");
    assert.notProperty(failures[0].payload as object, "message");
    await coordinator.dispose();
  });

  it("links safe failure evidence to the final failure identity live and after reopening", async function () {
    const evidence = {
      stage: "http",
      httpStatus: 400,
      cause: "unsupported_parameter",
      parameter: "reasoning_effort",
      providerErrorType: "invalid_request_error",
      providerErrorCode: "unsupported_parameter",
      requestId: "req_0123456789abcdef",
    };
    let fail = true;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => {
        const execution = createPiTextProviderSource({
          steps: [{ text: "Done" }],
        });
        return {
          model: execution.model,
          source: (input) => {
            if (fail)
              throw new PiModelStreamFailure(
                "provider_http_error",
                undefined,
                evidence,
              );
            return execution.source(input);
          },
        };
      },
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "First")).result;
    assert.equal(result.status, "failed");
    const view = await coordinator.readModel(id);
    assert.equal(view.failure, "provider_http_error");
    assert.isString(view.failureId);
    assert.equal(view.failureEvidence?.stage, "http");
    assert.equal(view.failureEvidence?.httpStatus, 400);
    assert.equal(view.failureEvidence?.cause, "unsupported_parameter");
    assert.equal(view.failureEvidence?.parameter, "reasoning_effort");
    assert.equal(
      view.failureEvidence?.providerErrorType,
      "invalid_request_error",
    );
    assert.equal(
      view.failureEvidence?.providerErrorCode,
      "unsupported_parameter",
    );
    assert.equal(view.failureEvidence?.requestId, "req_0123456789abcdef");
    assert.isUndefined(view.httpFailure);
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    const observed = entries.find((entry) => entry.kind === "failure_observed");
    assert.deepEqual(
      (observed?.payload as { evidence?: unknown }).evidence,
      view.failureEvidence,
    );
    const terminal = entries
      .filter((entry) => entry.kind === "turn_terminal")
      .at(-1)!;
    assert.equal(
      (terminal.payload as { failureId?: string }).failureId,
      view.failureId,
    );
    assert.equal(
      (terminal.payload as { failure?: string }).failure,
      view.failure,
    );
    assert.deepEqual(
      (terminal.payload as { failureEvidence?: unknown }).failureEvidence,
      view.failureEvidence,
    );
    assert.notProperty(terminal.payload as object, "httpFailure");

    const restored = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
    });
    const historical = await restored.readModel(id);
    assert.equal(historical.status, "failed");
    assert.equal(historical.failure, view.failure);
    assert.equal(historical.failureId, view.failureId);
    assert.deepEqual(historical.failureEvidence, view.failureEvidence);
    assert.isUndefined(historical.httpFailure);

    fail = false;
    assert.equal(
      (await (await coordinator.send(id, "Second")).result).status,
      "completed",
    );
    const after = await coordinator.readModel(id);
    assert.isUndefined(after.failure);
    assert.isUndefined(after.failureId);
    assert.isUndefined(after.failureEvidence);
    await coordinator.dispose();
    await restored.dispose();
  });

  it("keeps reading legacy httpFailure notices without writing them on new records", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => {
        const execution = createPiTextProviderSource({
          steps: [{ text: "Done" }],
        });
        return {
          model: execution.model,
          source: () => {
            throw new Error("private-legacy-failure");
          },
        };
      },
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await (
      await coordinator.send(id, "First")
    ).result;
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    const terminal = entries
      .filter((entry) => entry.kind === "turn_terminal")
      .at(-1)!;
    assert.notProperty(terminal.payload as object, "httpFailure");
    await appendPiConversationFact(
      { kind: "conversation", ownerId: id },
      {
        kind: "turn_terminal",
        payload: {
          turnId: terminal.turnId || "legacy-turn",
          status: "failed",
          failure: "provider_http_error",
          httpFailure: "HTTP 503 · upstream unavailable",
        },
        ...(terminal.turnId ? { turnId: terminal.turnId } : {}),
      },
      root,
    );
    const restored = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
    });
    const view = await restored.readModel(id);
    assert.equal(view.status, "failed");
    assert.equal(view.failure, "provider_http_error");
    assert.equal(view.httpFailure, "HTTP 503 · upstream unavailable");
    await coordinator.dispose();
    await restored.dispose();
  });

  it("keeps the failure observation out of the next model context", async function () {
    const contexts: string[][] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      modelSource: () =>
        async function* (input) {
          contexts.push(input.messages.map((message) => message.text));
          if (contexts.length === 1) throw new Error("private-failure");
          yield "Recovered";
        },
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "First")).result).status,
      "failed",
    );
    assert.equal(
      (await (await coordinator.send(id, "Second")).result).status,
      "completed",
    );
    // The durable failure fact exists, yet the rebuilt context carries only the
    // semantic messages a model should see.
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    assert.isTrue(entries.some((entry) => entry.kind === "failure_observed"));
    assert.notInclude(JSON.stringify(contexts.at(-1)), "failureId");
    assert.includeMembers(contexts.at(-1)!, ["First", "Second"]);
    await coordinator.dispose();
  });

  for (const terminal of ["incomplete", "failed", "disconnected"] as const)
    it(`retains ${terminal} streamed text as visible incomplete history without reusing it`, async function () {
      const contexts: string[][] = [];
      const coordinator = createPiConversationCoordinator({
        root,
        resolveModel: async () => model,
        execution: () => {
          const base = createPiTextProviderSource({
            steps: [{ text: "unfinished answer" }],
          });
          return {
            model: base.model,
            source: async (request) => {
              contexts.push(
                request.context.messages.map((message) =>
                  typeof message.content === "string"
                    ? message.content
                    : message.content
                        .map((part) => (part.type === "text" ? part.text : ""))
                        .join(""),
                ),
              );
              if (contexts.length > 1) {
                const recovered = createPiTextProviderSource({
                  steps: [{ text: "Recovered" }],
                });
                return recovered.source(request);
              }
              const stream = createAssistantMessageEventStream();
              if (terminal !== "disconnected")
                request.onProviderTerminal?.(
                  terminal === "incomplete"
                    ? { status: "incomplete", reason: "max_output_tokens" }
                    : { status: "failed", code: "provider_response_failed" },
                );
              for await (const event of await base.source(request))
                if (event.type === "done")
                  stream.push({
                    type: "error",
                    reason: "error",
                    error: {
                      ...event.message,
                      stopReason: "error",
                      errorMessage: "provider_stream_error",
                    },
                  });
                else stream.push(event);
              return stream;
            },
          };
        },
        definitions: async () => [],
      });
      await coordinator.create();
      const id = coordinator.selectedId!;

      const cardinalities: string[] = [];
      coordinator.subscribe((change) => {
        for (const event of change.transcriptEvents || [])
          cardinalities.push(event.cardinality);
      });
      assert.equal(
        (await (await coordinator.send(id, "First")).result).status,
        "failed",
      );
      const entries = (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries;
      assert.deepEqual(cardinalities, ["insert", "insert", "retain", "insert"]);
      const incomplete = entries.find(
        (entry) =>
          entry.kind === "message" &&
          (entry.payload as { status?: string }).status ===
            "incomplete-visible",
      );
      assert.equal(
        (incomplete?.payload as { text?: string } | undefined)?.text,
        "unfinished answer",
      );

      assert.equal(
        (await (await coordinator.send(id, "Second")).result).status,
        "completed",
      );
      assert.includeMembers(contexts.at(-1)!, ["First", "Second"]);
      assert.notInclude(contexts.at(-1)!, "unfinished answer");
      await coordinator.dispose();
    });

  it("requires recovery instead of a fictional terminal when the failure fact cannot commit", async function () {
    const response = createPiTextProviderSource({ steps: [{ text: "nope" }] });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => ({
        ...response,
        source: async (input) => {
          // Corrupt the canonical log from inside the turn, so the failure
          // observation that follows cannot be appended.
          const paths = piOwnerPaths(
            { kind: "conversation", ownerId: coordinator.selectedId! },
            root,
          );
          await fs.appendFile(paths.log, "invalid-json\n");
          throw new Error("private-failure");
        },
      }),
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "First")).result;
    // A failure whose canonical observation could not be committed is an
    // integrity gap, not a settled failure: the owner must require recovery
    // rather than publish a terminal describing a fact that does not exist.
    assert.equal(result.status, "failed");
    assert.equal((await coordinator.readModel(id)).status, "recovery_required");
    // The failure observation never reached the log, so nothing may claim a
    // failureId for it; the owner simply requires recovery.
    const inspection = await inspectPiOwner(
      { kind: "conversation", ownerId: id },
      root,
    );
    assert.notEqual(inspection.status, "valid");
    await coordinator.dispose();
  });

  it("keeps an uncertain tool failure as one observation without inventing a turn cause", async function () {
    const response = createPiTextProviderSource({
      steps: [
        {
          text: "Read",
          toolCalls: [{ callId: "read", name: "fixture_read", arguments: {} }],
        },
      ],
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => response,
      definitions: async () => [
        {
          capabilityId: "fixture.read",
          name: "fixture_read",
          description: "Read",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            throw new Error("private-tool-cause");
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "Read something")).result;
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    const failures = entries.filter(
      (entry) => entry.kind === "failure_observed",
    );
    const gatewayFailures = failures.filter(
      (entry) =>
        (entry.payload as { origin?: string }).origin === "pi_tool_gateway",
    );
    assert.lengthOf(gatewayFailures, 1);
    assert.lengthOf(failures, 1);
    assert.equal(
      (gatewayFailures[0].payload as { effectCertainty: string })
        .effectCertainty,
      "unknown",
    );
    assert.equal(
      (gatewayFailures[0].payload as { evidence?: { stage?: string } }).evidence
        ?.stage,
      "tool",
    );
    const turnTerminal = entries
      .filter((entry) => entry.kind === "turn_terminal")
      .at(-1);
    assert.equal(result.status, "state_unknown");
    assert.notProperty(turnTerminal!.payload as object, "failureId");
    await coordinator.dispose();
  });

  it("keeps resources and admits no prompt when a local provider is not authorized", async function () {
    const file = path.join(root, "local.txt");
    await fs.writeFile(file, "resource");
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => ({
        ...model,
        baseUrl: "http://127.0.0.1:1234",
        requiresLocalNetwork: true,
      }),
      execution: () =>
        createPiTextProviderSource({ steps: [{ text: "Answer" }] }),
      definitions: async () => [],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await coordinator.addFiles(id, [{ path: file }]);
    try {
      await coordinator.send(id, "Prompt");
      assert.fail("local provider was admitted");
    } catch (error) {
      assert.include(String(error), "local_network");
    }
    assert.lengthOf((await coordinator.readModel(id)).resources, 1);
    assert.lengthOf(
      (await inspectPiOwner({ kind: "conversation", ownerId: id }, root))
        .entries,
      0,
    );
    await coordinator.dispose();
  });

  it("interrupts preflight without admitting or clearing the owner's draft", async function () {
    let hold = false;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => {
        if (hold) await gate;
        return model;
      },
      definitions: async () => [],
      execution: () =>
        createPiTextProviderSource({ steps: [{ text: "Answer" }] }),
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    hold = true;
    const send = coordinator.send(id, "Keep this draft").catch(() => null);
    coordinator.cancel(id);
    release();
    await send;
    assert.lengthOf(
      (await inspectPiOwner({ kind: "conversation", ownerId: id }, root))
        .entries,
      0,
    );
    const restored = await coordinator.readModel(id);
    assert.equal(restored.status, "idle");
    assert.equal(restored.sendAdmissionRevision, 0);
    const admitted = await coordinator.send(id, "Send now");
    assert.equal((await admitted.result).status, "completed");
    assert.equal((await coordinator.readModel(id)).sendAdmissionRevision, 1);
    await coordinator.dispose();
  });

  it("anchors a new turn to the last actual selection when the default moves", async function () {
    let current: PiModelSelectionSnapshot = model;
    const resolved: string[] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      // Mirrors the production resolver: an explicit owner selection wins over
      // whatever the global default currently is.
      resolveModel: async (ownerSelection) => {
        resolved.push(ownerSelection?.modelId ?? current.modelId);
        return ownerSelection
          ? {
              ...current,
              modelId: ownerSelection.modelId!,
              selectionId: "selection-anchored",
            }
          : current;
      },
      definitions: async () => [],
      modelSource: () =>
        async function* () {
          yield "Answer";
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "First")).result).status,
      "completed",
    );
    // The default moves while the owner is saved and no explicit change exists.
    current = {
      ...model,
      modelId: "other-default",
      catalogRevision: "catalog-2",
    };
    await (
      await coordinator.send(id, "Second")
    ).result;
    assert.notInclude(resolved, "other-default");
    assert.equal(resolved.at(-1), "test");
    const selections = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries
      .filter((entry) => entry.kind === "turn_started")
      .map((entry) => (entry.payload as { model?: { modelId: string } }).model);
    assert.deepEqual(
      selections.map((item) => item?.modelId),
      ["test", "test"],
    );
    await coordinator.dispose();
  });

  it("compacts settled history and uses the committed summary in the next invocation", async function () {
    const contexts: string[][] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      modelSource: () =>
        async function* (input) {
          if (input.systemPrompt.includes("Summarize")) {
            const request = JSON.parse(input.messages[0].text);
            yield JSON.stringify({
              schemaVersion: 1,
              inputDigest: request.inputDigest,
              coveredEntryIds: request.coveredEntryIds,
              retainedEntryIds: request.retainedEntryIds,
              goals: ["Condensed history"],
              decisions: [],
              constraints: [],
              unfinishedWork: [],
              artifactRefs: [],
              effectReceiptRefs: [],
              unresolved: [],
              facts: [],
            });
          } else {
            contexts.push(input.messages.map((message) => message.text));
            yield "Answer";
          }
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await (
      await coordinator.send(id, "First")
    ).result;
    await (
      await coordinator.send(id, "Second")
    ).result;
    const compacted: string[] = [];
    coordinator.subscribe((change) => {
      for (const { mutation } of change.transcriptEvents || []) {
        if (mutation.op === "upsert_item")
          compacted.push(mutation.item.itemKind);
      }
    });
    await coordinator.compact(id);
    assert.deepEqual(compacted, ["status"]);
    assert.isTrue(
      (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries.some((entry) => entry.kind === "compaction"),
    );
    assert.equal(
      (await (await coordinator.send(id, "Third")).result).status,
      "completed",
    );
    assert.isTrue(
      contexts.at(-1)!.some((text) => text.includes("Condensed history")),
    );
    await coordinator.dispose();
  });

  it("records the real structured terminal of a compaction instead of estimating tokens", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      modelSource: () =>
        async function* () {
          yield "Answer";
        },
      compactionExecution: () => {
        const base = createPiTextProviderSource({ steps: [{ text: "" }] });
        const execution = {
          model: base.model,
          source: async (request) => {
            assert.isTrue(
              await request.onProviderRetry!({
                terminal: {
                  status: "failed",
                  httpStatus: 503,
                  code: "provider_unavailable",
                },
                usage: {
                  input: 80,
                  output: 0,
                  cacheRead: 0,
                  cacheWrite: 0,
                  totalTokens: 80,
                  cost: {
                    input: 0,
                    output: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                    total: 0,
                  },
                },
                usageCompleteness: "partial",
                usageMeasurement: { inputTokens: 80 },
              }),
            );
            const payload = JSON.parse(
              (request.context.messages.at(-1) as { content: string }).content,
            ) as Record<string, unknown>;
            const summary = JSON.stringify({
              schemaVersion: 1,
              inputDigest: payload.inputDigest,
              coveredEntryIds: payload.coveredEntryIds,
              retainedEntryIds: payload.retainedEntryIds,
              goals: ["Condensed history"],
              decisions: [],
              constraints: [],
              unfinishedWork: [],
              artifactRefs: [],
              effectReceiptRefs: [],
              unresolved: [],
              facts: [],
            });
            const message = {
              role: "assistant" as const,
              content: [{ type: "text" as const, text: summary }],
              api: model.api,
              provider: model.provider,
              model: model.modelId,
              stopReason: "stop" as const,
              timestamp: 0,
            };
            const stream = createAssistantMessageEventStream();
            stream.push({
              type: "start",
              partial: { ...message, stopReason: "pending" as const },
            });
            stream.push({
              type: "text_delta",
              contentIndex: 0,
              delta: summary,
              partial: { ...message, stopReason: "pending" as const },
            });
            stream.push({
              type: "done",
              reason: "stop",
              message: {
                ...message,
                usage: {
                  input: 800,
                  output: 120,
                  cacheRead: 0,
                  cacheWrite: 0,
                  totalTokens: 920,
                  cost: {
                    input: 0,
                    output: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                    total: 0,
                  },
                },
              },
            });
            return stream;
          },
        };
        execution.source.usageKnown = () => true;
        execution.source.usageMeasurement = (message) => ({
          inputTokens: message.usage.input,
          outputTokens: message.usage.output,
          totalTokens: message.usage.totalTokens,
        });
        return execution;
      },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await (
      await coordinator.send(id, "First")
    ).result;
    await coordinator.compact(id);
    const usageFacts = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries.filter((entry) => entry.kind === "compaction_usage");
    assert.lengthOf(usageFacts, 2, "each physical invocation is persisted");
    const payloads = usageFacts.map(
      (usageFact) =>
        usageFact.payload as {
          purpose: string;
          invocationId: string;
          selectionRef: string;
          usage: Record<string, unknown>;
        },
    );
    assert.notEqual(payloads[0].invocationId, payloads[1].invocationId);
    assert.equal(
      payloads[0].usage.measurement &&
        (payloads[0].usage.measurement as Record<string, number>).inputTokens,
      80,
    );
    assert.equal(payloads[0].usage.completeness, "partial");
    assert.equal(payloads[1].purpose, "compaction");
    assert.equal(payloads[1].usage.input, 800);
    assert.equal(payloads[1].usage.totalTokens, 920);
    assert.isTrue(payloads[1].usage.usageKnown);
    const usage = (await coordinator.readModel(id)).usage.purposeTotals
      .compaction;
    assert.equal(usage.totalTokens, 1000, "the failed attempt is counted once");
    assert.equal(usage.measurement.inputTokens, 880);
    assert.equal(usage.unreported.outputTokens, 1);
    const selection = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries.find((entry) => entry.entryId === payloads[1].selectionRef);
    assert.equal(selection?.kind, "model_selection");
    assert.notInclude(JSON.stringify(selection?.payload), "baseUrl");
    await coordinator.dispose();
  });

  it("reports a failed compaction while preserving the original history", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      modelSource: () =>
        async function* (input) {
          yield input.systemPrompt.includes("Summarize")
            ? "invalid summary"
            : "Answer";
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await (
      await coordinator.send(id, "First")
    ).result;
    let failed = false;
    try {
      await coordinator.compact(id);
    } catch {
      failed = true;
    }
    assert.isTrue(failed);
    const view = await coordinator.readModel(id);
    assert.equal(view.status, "failed");
    assert.equal(view.failure, "compaction_failed");
    assert.isFalse(
      (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries.some((entry) => entry.kind === "compaction"),
    );
    await coordinator.dispose();
  });

  it("interrupts manual compaction without replacing the selected history", async function () {
    let begin!: () => void;
    const entered = new Promise<void>((resolve) => {
      begin = resolve;
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      modelSource: () =>
        async function* (input) {
          if (input.systemPrompt.includes("Summarize")) {
            begin();
            await new Promise<void>((resolve) =>
              input.signal.addEventListener("abort", () => resolve(), {
                once: true,
              }),
            );
            yield "Late summary";
          } else yield "Answer";
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    await (
      await coordinator.send(id, "First")
    ).result;
    const compacted = coordinator.compact(id).catch(() => {});
    await entered;
    coordinator.cancel(id);
    await Promise.race([
      compacted,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("compaction did not stop")), 500),
      ),
    ]);
    assert.equal((await coordinator.readModel(id)).status, "idle");
    assert.isFalse(
      (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries.some((entry) => entry.kind === "compaction"),
    );
    await coordinator.dispose();
  });

  it("revalidates its selection on a permission continuation instead of reusing the frozen model", async function () {
    let catalogRevision = "catalog-1";
    const resolved: string[] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async (ownerSelection) => {
        resolved.push(catalogRevision);
        return {
          ...model,
          catalogRevision,
          selectionId: `selection-${catalogRevision}`,
        };
      },
      definitions: async () => [
        {
          capabilityId: "test.write",
          name: "write_fact",
          description: "Apply a controlled effect",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["external-mutation"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["external-mutation"],
            authorizationKeys: [],
            resourceKeys: ["external"],
            cost: 1,
          }),
          execute: async () => ({
            status: "completed",
            effectCertainty: "confirmed_complete",
            value: { ok: true },
          }),
        },
      ],
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              text: "Working",
              toolCalls: [
                { callId: "write-1", name: "write_fact", arguments: {} },
              ],
            },
            { text: "Finished" },
          ],
        }),
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "First")).result).status,
      "waiting_permission",
    );
    // The owner is waiting on a permission decision. The directory moves while
    // it waits, exactly as it would across a restart.
    catalogRevision = "catalog-2";
    const held = await coordinator.readModel(id);
    const call = held.pending[0];
    assert.isOk(call, "the owner is holding a tool call");
    const continued = await coordinator.permission(
      id,
      call!.call.callId,
      "approve",
    );
    assert.isOk(continued);
    await continued!.result;
    const ownerEntries = async () =>
      (await inspectPiOwner({ kind: "conversation", ownerId: id }, root))
        .entries;
    // The continuation is the same turn. Its boundary re-states no selection:
    // the turn keeps the model it froze instead of re-resolving one.
    const continuedBoundaries = (await ownerEntries()).filter(
      (entry) => entry.kind === "turn_started",
    );
    assert.lengthOf(continuedBoundaries, 2);
    assert.isUndefined(
      (continuedBoundaries[1].payload as { model?: unknown }).model,
    );
    await (
      await coordinator.send(id, "Second")
    ).result;
    const started = (await ownerEntries())
      .filter((entry) => entry.kind === "turn_started")
      .map(
        (entry) =>
          (entry.payload as { model?: { catalogRevision: string } }).model,
      );
    assert.deepEqual(
      started.map((item) => item?.catalogRevision),
      ["catalog-1", undefined, "catalog-2"],
    );
    // The new turn revalidated current metadata; it never replayed the model
    // the previous turn froze in memory.
    assert.deepEqual([...new Set(resolved)], ["catalog-1", "catalog-2"]);
    await coordinator.dispose();
  });

  it("routes an entire tool batch through the Gateway and prepares the continuation", async function () {
    let effects = 0;
    let release!: () => void;
    const bothStarted = new Promise<void>((resolve) => {
      release = resolve;
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              text: "Reading",
              toolCalls: [
                { callId: "read-1", name: "read_fact", arguments: {} },
                { callId: "read-2", name: "read_fact", arguments: {} },
              ],
            },
            { text: "Finished" },
          ],
        }),
      definitions: async () => [
        {
          capabilityId: "test.read",
          name: "read_fact",
          description: "Read a deterministic fact",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            if (++effects === 2) release();
            await bothStarted;
            return {
              status: "completed",
              effectCertainty: "not_applicable",
              value: { answer: 42 },
            };
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "Read fact")).result).status,
      "completed",
    );
    assert.equal(effects, 2);
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    assert.equal(
      entries.filter((entry) => entry.kind === "turn_preparation").length,
      2,
    );
    assert.equal(
      entries.filter((entry) => entry.kind === "tool_result").length,
      2,
    );
    assert.equal(
      entries.filter((entry) => entry.kind === "tool_call_receipt").length,
      2,
    );
    await coordinator.dispose();
  });

  it("permanently revokes original navigation when Conversation selection changes away and back", async function () {
    let effects = 0;
    let original = "";
    let other = "";
    const sourceWindow = {} as _ZoteroTypes.MainWindow;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => {
        const execution = createPiTextProviderSource({
          steps: [
            {
              toolCalls: [
                { callId: "navigate", name: "navigate", arguments: {} },
              ],
            },
            { text: "Done" },
          ],
        });
        return {
          ...execution,
          source: (input) => {
            void coordinator.select(other);
            void coordinator.select(original);
            return execution.source(input);
          },
        };
      },
      definitions: async () => [
        {
          capabilityId: "test.navigate",
          name: "navigate",
          description: "Navigate",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["host-control"],
          requiresForegroundConversation: true,
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["host-control"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            effects++;
            return {
              status: "completed",
              effectCertainty: "confirmed_complete",
            };
          },
        },
      ],
    });
    await coordinator.create();
    original = coordinator.selectedId!;
    await coordinator.create();
    other = coordinator.selectedId!;
    await coordinator.select(original);
    await (
      await coordinator.send(original, "Navigate", undefined, {
        resolveAndValidate: () => sourceWindow,
      })
    ).result;
    assert.equal(effects, 0);
    const history = await inspectPiOwner(
      { kind: "conversation", ownerId: original },
      root,
    );
    const result = history.entries.find((entry) => entry.kind === "tool_result")
      ?.payload as { text: string };
    assert.equal(JSON.parse(result.text).failure.code, "policy_denied");
    await coordinator.dispose();
  });

  for (const validAtContinuation of [true, false]) {
    it(`suspends a permission batch and resumes only the reviewed call in a new turn (source ${validAtContinuation})`, async function () {
      let writes = 0;
      let executions = 0;
      let sourceValid = true;
      let navigations = 0;
      const sourceWindow = {} as _ZoteroTypes.MainWindow;
      const coordinator = createPiConversationCoordinator({
        root,
        resolveModel: async () => model,
        execution: () => {
          const iteration = executions++;
          const execution = createPiTextProviderSource({
            steps:
              iteration === 0
                ? [
                    {
                      text: "Need permission",
                      toolCalls: [
                        {
                          callId: "write-1",
                          name: "write_fact",
                          arguments: {},
                        },
                      ],
                    },
                  ]
                : iteration === 2 || (iteration === 1 && !sourceValid)
                  ? [{ text: "No navigation" }]
                  : [
                      {
                        text: "Navigate",
                        toolCalls: [
                          { callId: "nav-1", name: "navigate", arguments: {} },
                        ],
                      },
                      { text: "Done" },
                    ],
          });
          return {
            ...execution,
            source: (input) => {
              if (iteration === 2 || (iteration === 1 && !sourceValid))
                assert.notInclude(
                  getCurrentTools(input.context.messages).map(
                    (tool) => tool.name,
                  ),
                  "navigate",
                  "model only sees the effective catalog",
                );
              return execution.source(input);
            },
          };
        },
        definitions: async () => [
          {
            capabilityId: "test.navigate",
            name: "navigate",
            description: "Navigate",
            schema: { type: "object", additionalProperties: false },
            minimumEffects: ["host-control"],
            requiresForegroundConversation: true,
            maxResultBytes: 1024,
            classify: () => ({
              effects: ["host-control"],
              authorizationKeys: [],
              resourceKeys: [],
              cost: 1,
            }),
            execute: async () => {
              navigations++;
              return {
                status: "completed",
                effectCertainty: "confirmed_complete",
              };
            },
          },
          {
            capabilityId: "test.write",
            name: "write_fact",
            description: "Write a deterministic fact",
            schema: { type: "object", additionalProperties: false },
            minimumEffects: ["workspace-mutation"],
            maxResultBytes: 1024,
            classify: () => ({
              effects: ["workspace-mutation"],
              authorizationKeys: ["workspace:fixture"],
              resourceKeys: ["workspace:fixture"],
              cost: 1,
            }),
            execute: async () => {
              writes++;
              return {
                status: "completed",
                effectCertainty: "confirmed_complete",
                value: { changed: true },
              };
            },
          },
        ],
      });
      await coordinator.create();
      const id = coordinator.selectedId!;
      assert.equal(
        (
          await (
            await coordinator.send(id, "Write fact", undefined, {
              resolveAndValidate: () => (sourceValid ? sourceWindow : null),
            })
          ).result
        ).status,
        "waiting_permission",
      );
      assert.equal(writes, 0);
      assert.equal(
        (await coordinator.readModel(id)).status,
        "waiting_permission",
      );
      sourceValid = validAtContinuation;
      let resumed = await coordinator.permission(id, "write-1", "approve");
      if (!validAtContinuation) {
        assert.isUndefined(resumed);
        assert.equal(
          (await coordinator.readModel(id)).status,
          "waiting_permission",
        );
        assert.equal(
          executions,
          1,
          "a changed catalog renews review without model reissue",
        );
        resumed = await coordinator.permission(id, "write-1", "approve");
      }
      assert.exists(resumed);
      assert.equal((await resumed!.result).status, "completed");
      assert.equal(writes, 1);
      assert.equal(
        navigations,
        validAtContinuation ? 1 : 0,
        "original authority survives a permission continuation",
      );
      sourceValid = false;
      assert.equal(
        (
          await (
            await coordinator.send(id, "Later", undefined, {
              resolveAndValidate: () => (sourceValid ? sourceWindow : null),
            })
          ).result
        ).status,
        "completed",
      );
      assert.equal(
        navigations,
        validAtContinuation ? 1 : 0,
        "later turns cannot reuse previous authority",
      );
      const laterWindow = {} as _ZoteroTypes.MainWindow;
      assert.equal(
        (
          await (
            await coordinator.send(id, "New source", undefined, {
              resolveAndValidate: () => laterWindow,
            })
          ).result
        ).status,
        "completed",
      );
      assert.equal(
        navigations,
        validAtContinuation ? 2 : 1,
        "new prompt receives its own source authority",
      );
      const entries = (
        await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
      ).entries;
      const resumedTurnId = entries
        .filter((entry) => entry.kind === "turn_terminal")
        .at(-1)!.turnId;
      assert.isTrue(
        entries.some(
          (entry) =>
            entry.kind === "turn_started" && entry.turnId === resumedTurnId,
        ),
        "permission continuation has durable turn admission",
      );
      await coordinator.dispose();
    });
  }

  it("keeps a changed domain plan actionable without model reissue", async function () {
    let revision = 1;
    let writes = 0;
    let invocations = 0;
    const sources: string[] = [];
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () =>
        createPiTextProviderSource({
          steps:
            invocations++ === 0
              ? [
                  {
                    text: "Review write",
                    toolCalls: [
                      {
                        callId: "domain-write",
                        name: "write_domain",
                        arguments: {},
                      },
                    ],
                  },
                ]
              : [{ text: "Done" }],
        }),
      definitions: async () => [
        {
          capabilityId: "test.domain-write",
          name: "write_domain",
          description: "Write with current domain facts",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["zotero-mutation"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["zotero-mutation"],
            authorizationKeys: [],
            resourceKeys: ["library:1"],
            cost: 1,
          }),
          execute: async () => {
            throw new Error("preflight required");
          },
          preflight: async (_args, context) => {
            sources.push(context.sourceTurnId);
            return {
              status: "prepared",
              domainPlanDigest: `sha256:${String(revision).repeat(64)}`,
              admissionFacts: { plan: { revision } },
              dispose: async () => {},
              execute: async () => {
                writes++;
                return {
                  status: "completed",
                  effectCertainty: "confirmed_complete",
                  value: { changed: true },
                };
              },
            };
          },
        },
      ],
    });
    await coordinator.create();
    const ownerId = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(ownerId, "Write")).result).status,
      "waiting_permission",
    );
    const original = (await coordinator.readModel(ownerId)).pending[0];
    revision++;
    assert.isUndefined(
      await coordinator.permission(ownerId, "domain-write", "approve"),
    );
    const renewed = await coordinator.readModel(ownerId);
    assert.equal(renewed.status, "waiting_permission");
    assert.lengthOf(renewed.pending, 1);
    assert.deepEqual(renewed.pending[0].admissionFacts, {
      plan: { revision: 2 },
    });
    assert.equal(
      renewed.pending[0].binding.sourceTurnId,
      original.binding.sourceTurnId,
    );
    const surface = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    const regions = await surface.readOwnerRegions({
      owner: createPiConversationWorkspaceOwner(ownerId),
      kinds: ["permission"],
    });
    assert.include(JSON.stringify(regions), '\\"revision\\":2');
    assert.equal(writes, 0);
    assert.equal(invocations, 1);
    const continued = await coordinator.permission(
      ownerId,
      "domain-write",
      "approve",
    );
    assert.equal((await continued!.result).status, "completed");
    assert.equal(writes, 1);
    assert.equal(new Set(sources).size, 1);
    await coordinator.dispose();
  });

  it("halts after an unknown tool effect without another invocation or replay", async function () {
    let calls = 0;
    let effects = 0;
    const built = createPiTextProviderSource({
      steps: [
        {
          toolCalls: [
            { callId: "unknown-1", name: "read_fact", arguments: {} },
          ],
        },
        { text: "Must not run" },
      ],
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => ({
        model: built.model,
        source: async (request) => {
          calls++;
          return built.source(request);
        },
      }),
      definitions: async () => [
        {
          capabilityId: "test.read",
          name: "read_fact",
          description: "Read a fact",
          schema: { type: "object" },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            effects++;
            return {
              status: "failed",
              effectCertainty: "unknown",
              code: "effect_unknown",
            };
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "Read fact")).result;
    assert.equal(result.status, "state_unknown");
    assert.equal((await coordinator.readModel(id)).status, "recovery_required");
    assert.equal(calls, 1);
    assert.equal(effects, 1);
    const restored = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
    });
    assert.equal((await restored.readModel(id)).status, "recovery_required");
    await coordinator.dispose();
    await restored.dispose();
  });

  it("stops before tool effects when an assistant fact cannot be committed", async function () {
    let effects = 0;
    const response = createPiTextProviderSource({
      steps: [
        {
          text: "Read",
          toolCalls: [{ callId: "read", name: "fixture_read", arguments: {} }],
        },
      ],
    });
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () => ({
        ...response,
        source: async (input) => {
          const paths = piOwnerPaths(
            { kind: "conversation", ownerId: coordinator.selectedId! },
            root,
          );
          await fs.appendFile(paths.log, "invalid-json\n");
          return response.source(input);
        },
      }),
      definitions: async () => [
        {
          capabilityId: "fixture.read",
          name: "fixture_read",
          description: "Read",
          schema: { type: "object" },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            effects++;
            return {
              status: "completed",
              effectCertainty: "not_applicable",
              value: {},
            };
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const result = await (await coordinator.send(id, "First")).result;
    assert.equal(result.status, "failed");
    assert.equal(effects, 0);
    assert.equal((await coordinator.readModel(id)).status, "recovery_required");
    await coordinator.dispose();
  });

  it("preserves settled tool results when a running tool batch is interrupted", async function () {
    let enter!: () => void;
    let release!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let invocation = 0;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      execution: () =>
        createPiTextProviderSource({
          steps:
            invocation++ === 0
              ? [
                  {
                    text: "Read",
                    toolCalls: [
                      { callId: "read", name: "fixture_read", arguments: {} },
                    ],
                  },
                ]
              : [{ text: "Next answer" }],
        }),
      definitions: async () => [
        {
          capabilityId: "fixture.read",
          name: "fixture_read",
          description: "Read",
          schema: { type: "object" },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => {
            enter();
            await gate;
            return { status: "canceled", effectCertainty: "confirmed_none" };
          },
        },
      ],
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const first = await coordinator.send(id, "First");
    await entered;
    coordinator.cancel(id);
    release();
    assert.equal((await first.result).status, "canceled");
    const cancellationAudit = await readOwnerAudit(root, {
      kind: "conversation",
      ownerId: id,
    });
    assert.lengthOf(
      cancellationAudit.filter(
        (entry) => entry.operation === "execution.canceled",
      ),
      1,
    );
    const history = await inspectPiOwner(
      { kind: "conversation", ownerId: id },
      root,
    );
    assert.isTrue(
      history.entries.some((entry) => entry.kind === "tool_result"),
    );
    assert.equal(
      (await (await coordinator.send(id, "Next")).result).status,
      "completed",
    );
    await coordinator.dispose();
  });

  it("interrupts without admitting another prompt and permits a new settled turn", async function () {
    let release!: () => void;
    let entered!: () => void;
    const begun = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let calls = 0;
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      modelSource: () =>
        async function* (input) {
          calls++;
          if (calls === 1) {
            yield "Partial";
            await new Promise<void>((resolve) => {
              release = resolve;
              input.signal.addEventListener("abort", resolve, { once: true });
            });
            yield "Late";
          } else yield "Next";
        },
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    const unsubscribePartial = coordinator.subscribe((change) => {
      if (
        change.transcriptEvents?.some(
          (event) =>
            event.mutation.op === "upsert_item" &&
            event.mutation.item.text === "Partial",
        )
      )
        entered();
    });
    const first = await coordinator.send(id, "First");
    await begun;
    unsubscribePartial();
    try {
      await coordinator.send(id, "Queued");
      assert.fail("busy owner accepted another prompt");
    } catch (error) {
      assert.include(String(error), "replyable");
    }
    coordinator.cancel(id);
    release();
    assert.equal((await first.result).status, "canceled");
    assert.equal(
      (await (await coordinator.send(id, "Second")).result).status,
      "completed",
    );
    const entries = (
      await inspectPiOwner({ kind: "conversation", ownerId: id }, root)
    ).entries;
    assert.equal(
      entries.filter(
        (entry) =>
          entry.kind === "message" && (entry.payload as any).role === "user",
      ).length,
      2,
    );
    assert.notInclude(JSON.stringify(entries), "Late");
    assert.isTrue(
      entries.some(
        (entry) =>
          entry.kind === "message" &&
          (entry.payload as any).status === "incomplete-visible" &&
          (entry.payload as any).text === "Partial",
      ),
    );
    await coordinator.dispose();
  });

  it("shows an unknown owner cost instead of a free total and keeps the usage rows", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => model,
      definitions: async () => [],
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              text: "Answer",
              usage: {
                input: 900,
                output: 100,
                cacheRead: 0,
                cacheWrite: 0,
                totalTokens: 1000,
                cost: {
                  input: 0,
                  output: 0,
                  cacheRead: 0,
                  cacheWrite: 0,
                  total: 0,
                },
              },
            },
          ],
        }),
    });
    await coordinator.create();
    const id = coordinator.selectedId!;
    assert.equal(
      (await (await coordinator.send(id, "First")).result).status,
      "completed",
    );
    const surface = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    const regions = await surface.readOwnerRegions({
      owner: createPiConversationWorkspaceOwner(id),
      kinds: ["owner-presentation", "owner-details"],
    });
    const presentation = regions["owner-presentation"] as {
      usage: { used: number; costText: string | null };
    };
    const details = regions["owner-details"] as {
      sections: { items: { fieldId: string; value: string }[] }[];
    };
    // No price applies to this selection, so the owner is never shown a total
    // that silently reads as free.
    assert.isNull(presentation.usage.costText);
    assert.equal(presentation.usage.used, 1000);
    const usageItems =
      details.sections.find((section) =>
        section.items.some((item) => item.fieldId === "usage-main"),
      )?.items ?? [];
    assert.includeMembers(
      usageItems.map((item) => item.fieldId),
      ["usage-main", "usage-title", "usage-compaction"],
    );
    assert.equal(
      usageItems.find((item) => item.fieldId === "cost")?.value,
      "?",
    );
    await coordinator.dispose();
  });
});
