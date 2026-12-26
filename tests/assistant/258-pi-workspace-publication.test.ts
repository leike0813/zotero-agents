import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assert } from "chai";

import { createPiConversationCoordinator } from "../../src/modules/piConversation";
import {
  beginAssistantReplySubmission,
  linkAssistantReplySubmissionTranscript,
} from "../../src/modules/assistant/workspace/assistantWorkspaceReplySubmission";
import { createPiSkillRunCoordinator } from "../../src/modules/piSkillRun";
import {
  createPiConversationWorkspaceOwner,
  createPiConversationWorkspaceSurfaceAdapter,
} from "../../src/modules/piConversationWorkspaceSurface";
import {
  createPiSkillRunsWorkspaceOwner,
  createPiSkillRunsWorkspaceSurfaceAdapter,
  PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
  resetPiSkillRunActionNoticesForTests,
  setPiSkillRunActionNotice,
} from "../../src/modules/piSkillRunWorkspaceSurface";
import { mapWorkspaceChangeKindsToPublicationKinds } from "../../src/modules/assistant/workspace/assistantWorkspaceSurfaceSkeleton";
import type { ProviderExecuteArgs } from "../../src/providers/types";
import {
  ASSISTANT_WORKSPACE_ACTION_REGISTRY,
  assertAssistantWorkspacePublication,
  type AssistantWorkspacePublication,
  type AssistantWorkspaceOwner,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import { readAssistantWorkspaceServiceStatus } from "../../src/modules/assistant/workspace/assistantWorkspacePublicationHost";
import { AssistantWorkspacePublicationCoordinator } from "../../src/modules/assistant/publication/assistantWorkspacePublicationCoordinator";
import { AssistantWorkspacePublicationRuntime } from "../../src/modules/assistant/publication/assistantWorkspacePublicationRuntime";
import { parseAssistantWorkspaceTranscriptPageRequest } from "../../src/modules/assistant/publication/assistantWorkspaceTranscriptPublication";
import { assistantWorkspaceTestPublication } from "../helpers/assistantWorkspacePublicationHarness";
import { installPluginStateNodeSqliteAdapter } from "../helpers/pluginStateNodeSqliteAdapter";
import { resetPluginStateStoreForTests } from "../../src/modules/pluginStateStore";
import { createPiTextProviderSource } from "../../src/modules/piRuntime";
import {
  ASSISTANT_WORKSPACE_LANE_ORDER,
  ASSISTANT_WORKSPACE_LANE_REGISTRY,
  ASSISTANT_WORKSPACE_SOURCE_REGISTRY,
  DEFAULT_ASSISTANT_WORKSPACE_LANE_ID,
  DEFAULT_ASSISTANT_WORKSPACE_SOURCE_ID,
  listNavigableAssistantWorkspaceLaneSources,
  type AssistantWorkspaceSourceId,
} from "../../src/shared/assistantWorkspaceSourceRegistry";
import type { PiModelSelectionSnapshot } from "../../src/shared/piProviderContract";
import { getPref, setPref } from "../../src/utils/prefs";
import { savePiModelFixture } from "../helpers/piModelConfigurationFixture";
import { appendPiOwnerFact } from "../../src/modules/piOwnerPersistence";
import { piOwnerPaths } from "../../src/modules/piTranscriptStore";
import { presentPiFailure } from "../../src/modules/piFailurePresentation";

const SOURCE_IDS: AssistantWorkspaceSourceId[] = [
  "pi-conversations",
  "acp-chat",
  "pi-skill-runs",
  "acp-skills",
  "skillrunner",
];

// Every non-navigation, non-transcript region the Pi surface can read. Each
// returned payload is wrapped in the real envelope shell and pushed through
// the strict publication assertion (the tests184 pattern); the adapter's
// readOwnerRegions is the production shape the coordinator publishes against.
const REGION_KINDS = [
  "owner-control",
  "message-counts",
  "plan",
  "permission",
  "composer",
  "owner-presentation",
  "owner-details",
] as const;

const MODEL: PiModelSelectionSnapshot = {
  configurationId: "deterministic",
  configurationLabel: "Deterministic",
  provider: "test",
  modelId: "test-model",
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

function publicationError(
  owner: AssistantWorkspaceOwner,
  kind: (typeof REGION_KINDS)[number] | "owner-navigation" | "service-status",
  payload: unknown,
): string | null {
  try {
    assertAssistantWorkspacePublication(
      assistantWorkspaceTestPublication({
        owner,
        kind: kind as never,
        payload: payload as never,
      }),
    );
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe("Pi Conversation workspace publication", function () {
  this.timeout(30_000);

  let root: string;
  let prior: string | undefined;

  beforeEach(async function () {
    root = await fs.mkdtemp(
      path.join(os.tmpdir(), "pi-workspace-publication-"),
    );
    prior = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    resetPluginStateStoreForTests();
    installPluginStateNodeSqliteAdapter();
  });

  afterEach(async function () {
    resetPluginStateStoreForTests();
    if (prior === undefined) delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = prior;
    await fs.rm(root, { recursive: true, force: true });
  });

  function createCoordinator(streamedText = "Answer") {
    return createPiConversationCoordinator({
      root,
      resolveModel: async () => MODEL,
      execution: () =>
        createPiTextProviderSource({ steps: [{ text: streamedText }] }),
      definitions: async () => [],
    });
  }

  it("publishes the two-lane five-source registry with action parity", function () {
    assert.deepEqual(ASSISTANT_WORKSPACE_LANE_ORDER, [
      "conversations",
      "skill-runs",
    ]);
    assert.deepEqual(
      Object.keys(ASSISTANT_WORKSPACE_SOURCE_REGISTRY).sort(),
      [...SOURCE_IDS].sort(),
    );
    assert.equal(DEFAULT_ASSISTANT_WORKSPACE_LANE_ID, "conversations");
    assert.equal(DEFAULT_ASSISTANT_WORKSPACE_SOURCE_ID, "pi-conversations");
    assert.equal(
      ASSISTANT_WORKSPACE_LANE_REGISTRY.conversations.defaultSourceId,
      "pi-conversations",
    );
    assert.equal(
      ASSISTANT_WORKSPACE_LANE_REGISTRY["skill-runs"].defaultSourceId,
      "skillrunner",
    );
    assert.deepEqual(listNavigableAssistantWorkspaceLaneSources("skill-runs"), [
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ]);

    const actionIds = Object.keys(
      ASSISTANT_WORKSPACE_ACTION_REGISTRY,
    ) as (keyof typeof ASSISTANT_WORKSPACE_ACTION_REGISTRY)[];
    for (const sourceId of SOURCE_IDS) {
      const descriptor = ASSISTANT_WORKSPACE_SOURCE_REGISTRY[sourceId];
      assert.equal(descriptor.id, sourceId);
      assert.include(
        ASSISTANT_WORKSPACE_LANE_REGISTRY[descriptor.lane].sourceIds,
        sourceId,
      );
      assert.isAbove(descriptor.label.length, 0, sourceId + " label");
      const expected = actionIds
        .filter((actionId) =>
          (
            ASSISTANT_WORKSPACE_ACTION_REGISTRY[actionId]
              .sources as readonly string[]
          ).includes(sourceId),
        )
        .sort();
      assert.deepEqual(
        [...descriptor.actions].sort(),
        expected,
        sourceId + " registration must match the action registry",
      );
    }
  });

  it("accepts the Pi canonical owner and publishes every ready region", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);

    const navigation = await adapter.readOwnerNavigation();
    assert.equal(navigation.selectedOwner?.conversationId, id);
    assert.lengthOf(navigation.entries, 1);
    assert.equal(navigation.entries[0].owner.conversationId, id);
    assert.equal(publicationError(owner, "owner-navigation", navigation), null);
    const control = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.deepEqual(control["owner-control"]!.permissionPolicy, {
      autoApprove: false,
      canSetAutoApprove: true,
    });
    coordinator.setAutoApprovePermissions(id, true);
    const enabled = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.isTrue(enabled["owner-control"]!.permissionPolicy.autoApprove);

    assert.deepEqual(
      parseAssistantWorkspaceTranscriptPageRequest({
        owner,
        request: { cursor: null, limit: 50 },
      }),
      { owner, request: { cursor: null, limit: 50 } },
    );

    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: REGION_KINDS,
    });
    const failures = REGION_KINDS.map((kind) => {
      const payload = regions[kind];
      if (!payload) return kind + ": missing region payload";
      return publicationError(owner, kind, payload);
    }).filter((value): value is string => value !== null);
    assert.deepEqual(failures, []);
    assert.include(regions["owner-details"]!.actions, "rename-conversation");
    // C18: the scoped diagnostic export belongs to the selected owner and is
    // offered in every lifecycle state, archived conversations included.
    assert.include(regions["owner-details"]!.actions, "export-diagnostics");

    await coordinator.dispose();
  });

  it("publishes Pi capacity warnings only above the validated threshold", function () {
    const owner = createPiConversationWorkspaceOwner("capacity-publication");
    const warning = readAssistantWorkspaceServiceStatus({
      activeCount: 7,
      capacity: 12,
      warning: true,
    });
    assert.deepEqual(warning.items.at(-1), {
      serviceId: "pi-runtime-capacity",
      label: "Pi concurrency",
      status: "warning",
      available: false,
      message: "7 / 12 active",
    });
    assert.equal(
      publicationError(owner, "service-status", { items: [] }),
      null,
    );
    assert.equal(
      publicationError(owner, "service-status", {
        items: warning.items,
      }),
      null,
    );
    const cleared = readAssistantWorkspaceServiceStatus({
      activeCount: 6,
      capacity: 12,
      warning: false,
    });
    assert.notInclude(
      cleared.items.map((entry) => entry.serviceId),
      "pi-runtime-capacity",
    );
    const defaultStatus = readAssistantWorkspaceServiceStatus();
    assert.notInclude(
      defaultStatus.items.map((entry) => entry.serviceId),
      "pi-runtime-capacity",
    );
  });

  it("offers an evidence check in the existing details region for a held owner", async function () {
    const coordinator = createCoordinator();
    await coordinator.create();
    const conversationId = coordinator.selectedId!;
    await appendPiOwnerFact(
      { kind: "conversation", ownerId: conversationId },
      {
        kind: "tool_call_started",
        turnId: "interrupted",
        payload: { callId: "unknown" },
      },
      root,
    );
    await coordinator.checkRecovery(conversationId);
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    const owner = createPiConversationWorkspaceOwner(conversationId);
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-details", "composer"],
    });
    assert.include(regions["owner-details"]!.actions, "check-owner-recovery");
    assert.notInclude(
      regions["owner-details"]!.actions,
      "continue-owner-recovery",
    );
    assert.equal(regions.composer!.reply.status, "disabled");
    assert.equal(
      publicationError(owner, "owner-details", regions["owner-details"]),
      null,
    );
    await coordinator.dispose();
  });

  it("publishes owner-scoped optional composer resources", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const file = path.join(root, "note.txt");
    await fs.writeFile(file, "hello");
    await coordinator.addFiles(id, [{ path: file, displayName: "note.txt" }]);

    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["composer"],
    });
    const composer = regions.composer!;
    assert.lengthOf(composer.resources ?? [], 1);
    assert.equal(composer.resources![0].label, "note.txt");
    assert.equal(composer.resources![0].status, "ready");
    assert.equal(publicationError(owner, "composer", composer), null);
    coordinator.setComposerError(id, "pi_resource_add_failed");
    const failed = await adapter.readOwnerRegions({
      owner,
      kinds: ["composer"],
    });
    assert.equal(failed.composer?.errors?.[0].code, "pi_resource_add_failed");
    assert.lengthOf(failed.composer?.resources ?? [], 1);

    await coordinator.dispose();
  });

  it("offers diagnostics on a failed conversation", async function () {
    const coordinator = createCoordinator();
    await coordinator.create();
    const owner = createPiConversationWorkspaceOwner(coordinator.selectedId!);
    const read = coordinator.readModel.bind(coordinator);
    coordinator.readModel = async (id) => ({
      ...(await read(id)),
      status: "failed" as const,
      failure: "runtime_capability_missing",
    });
    const regions = await createPiConversationWorkspaceSurfaceAdapter(
      coordinator,
    ).readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    assert.include(regions["owner-details"]!.actions, "open-diagnostics");
    assert.include(
      regions["owner-presentation"]!.notice!.text,
      "performance.now",
    );
    assert.isNull(
      publicationError(owner, "owner-details", regions["owner-details"]),
    );
    await coordinator.dispose();
  });

  it("presents safe failure evidence in the summary and details", async function () {
    const coordinator = createCoordinator();
    await coordinator.create();
    const owner = createPiConversationWorkspaceOwner(coordinator.selectedId!);
    const read = coordinator.readModel.bind(coordinator);
    const evidence = {
      stage: "http",
      httpStatus: 400,
      cause: "unsupported_parameter",
      parameter: "reasoning_effort",
    } as const;
    coordinator.readModel = async (id) => ({
      ...(await read(id)),
      status: "failed" as const,
      failure: "provider_http_error",
      failureId: "failure-conversation-1",
      failureEvidence: evidence,
      httpFailure: "HTTP 401 · private-provider-detail",
    });
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    const expected = presentPiFailure(
      "provider_http_error",
      evidence,
      "HTTP 401 · private-provider-detail",
    );
    assert.deepEqual(regions["owner-presentation"]!.notice, {
      tone: "danger",
      text: expected.summary,
    });
    assert.notInclude(
      regions["owner-presentation"]!.notice!.text,
      "provider_http_error",
    );
    assert.notInclude(
      regions["owner-presentation"]!.notice!.text,
      "private-provider-detail",
    );
    const details = regions["owner-details"]!;
    assert.equal(Reflect.get(details, "failureId"), "failure-conversation-1");
    const items = details.sections.flatMap((section) => section.items);
    assert.equal(
      items.find((item) => item.fieldId === "run-error")?.value,
      expected.summary,
    );
    const technical = items.find((item) => item.fieldId === "diagnostics");
    assert.isOk(
      technical,
      "technical failure details reuse the diagnostics entry",
    );
    assert.equal(technical!.format, "code");
    assert.equal(technical!.value, expected.technicalDetails.join("\n"));
    assert.include(technical!.value, "provider_http_error");
    assert.include(technical!.value, "400");
    assert.notInclude(JSON.stringify(regions), "private-provider-detail");
    assert.equal(publicationError(owner, "owner-details", details), null);
    await coordinator.dispose();
  });

  it("keeps a legacy failure without evidence readable and private detail excluded", async function () {
    const coordinator = createCoordinator();
    await coordinator.create();
    const owner = createPiConversationWorkspaceOwner(coordinator.selectedId!);
    const read = coordinator.readModel.bind(coordinator);
    coordinator.readModel = async (id) => ({
      ...(await read(id)),
      status: "failed" as const,
      failure: "provider_http_error",
      httpFailure: "HTTP 503 · private-legacy-body",
    });
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    const expected = presentPiFailure(
      "provider_http_error",
      undefined,
      "HTTP 503 · private-legacy-body",
    );
    assert.equal(regions["owner-presentation"]!.notice?.text, expected.summary);
    const details = regions["owner-details"]!;
    assert.isUndefined(Reflect.get(details, "failureId"));
    const items = details.sections.flatMap((section) => section.items);
    assert.equal(
      items.find((item) => item.fieldId === "run-error")?.value,
      expected.summary,
    );
    assert.equal(
      items.find((item) => item.fieldId === "diagnostics")?.value,
      expected.technicalDetails.join("\n"),
    );
    assert.notInclude(JSON.stringify(regions), "private-legacy-body");
    assert.equal(publicationError(owner, "owner-details", details), null);
    await coordinator.dispose();
  });

  it("offers only the selected model's supported reasoning levels", async function () {
    const priorConfig = getPref("piProviderConfigurationJson");
    setPref("piProviderConfigurationJson", "");
    savePiModelFixture(
      {
        id: "deterministic",
        label: "Fixture",
        provider: "openai",
        modelId: "gpt-mapped",
        authVariant: "api-key",
        credentialRef: "key",
        enabled: true,
      },
      {
        models: [
          {
            provider: "openai",
            id: "gpt-mapped",
            name: "Mapped",
            api: "openai-responses",
            baseUrl: "https://api.openai.com/v1",
            contextWindow: 32000,
            maxTokens: 2048,
            input: ["text"],
            supportsTools: true,
            reasoning: ["off", "low", "high"],
            thinkingLevelMap: { low: null },
            source: "bundled" as const,
          },
        ],
      },
    );
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    try {
      await coordinator.create();
      const regions = await adapter.readOwnerRegions({
        owner: createPiConversationWorkspaceOwner(coordinator.selectedId!),
        kinds: ["composer"],
      });
      const reasoning = regions.composer!.runtimeOptions.reasoningEffort;
      assert.deepEqual(
        reasoning.options.map((option) => option.optionId),
        ["off", "high"],
      );
      assert.equal(reasoning.selectedOptionId, "off");
      assert.isTrue(reasoning.enabled);
    } finally {
      await coordinator.dispose();
      setPref("piProviderConfigurationJson", priorConfig as string);
    }
  });

  it("maps live transcript deltas and reads the canonical page first", async function () {
    const coordinator = createCoordinator("Streamed answer");
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const changes: Parameters<typeof adapter.mapChange>[0][] = [];
    coordinator.subscribe((change) => changes.push(change));

    beginAssistantReplySubmission(owner, "first");
    const sent = await coordinator.send(
      id,
      "First question",
      undefined,
      undefined,
      (itemId) =>
        linkAssistantReplySubmissionTranscript(owner, itemId, "first"),
    );
    assert.equal((await sent.result).status, "completed");
    const navigation = await adapter.readOwnerNavigation();
    assert.equal(navigation.entries[0].messageCount, 2);
    assert.isTrue(navigation.entries[0].canArchive);

    const transcriptChanges = changes.filter((change) =>
      change.kinds.includes("transcript"),
    );
    assert.isAbove(transcriptChanges.length, 0, "expected transcript changes");
    const mapped = adapter.mapChange(
      transcriptChanges[transcriptChanges.length - 1],
    );
    assert.include(mapped.publicationKinds, "transcript");
    assert.equal(mapped.transcript?.visibility, "live");
    assert.isAbove(mapped.transcript?.events.length ?? 0, 0);

    const region = await adapter.readTranscriptPage({
      owner,
      request: { cursor: null, limit: 50 },
    });
    assert.equal(region.status, "ready");
    assert.isOk(region.page);
    const control = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.include(control["owner-control"]!.replySubmission, {
      actionId: "first",
      phase: "accepted",
      transcriptItemId: region.page!.items.find((item) => item.role === "user")!
        .itemId,
    });
    const texts = region
      .page!.items.map((item) => item.text)
      .filter((text): text is string => typeof text === "string");
    assert.includeMembers(texts, ["First question", "Streamed answer"]);

    await coordinator.dispose();
  });

  it("hides empty tool-call assistant messages, orders thoughts before answers, and rebuilds legacy indexes", async function () {
    const coordinator = createPiConversationCoordinator({
      root,
      resolveModel: async () => MODEL,
      definitions: async () => [
        {
          capabilityId: "fixture.probe",
          name: "probe",
          description: "Probe fixture",
          schema: { type: "object", additionalProperties: false },
          minimumEffects: ["bounded-read"],
          maxResultBytes: 1024,
          classify: () => ({
            effects: ["bounded-read"],
            authorizationKeys: [],
            resourceKeys: [],
            cost: 1,
          }),
          execute: async () => ({
            status: "completed" as const,
            effectCertainty: "not_applicable" as const,
            value: { ok: true },
          }),
        },
      ],
      execution: () =>
        createPiTextProviderSource({
          steps: [
            {
              thinking: "Need to inspect state first.",
              toolCalls: [{ callId: "call-1", name: "probe", arguments: {} }],
            },
            {
              thinking: "Ready to answer.",
              text: "Final answer.",
            },
          ],
        }),
    });
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);

    const emittedAssistantUpserts: { itemId: string; text: string }[] = [];
    coordinator.subscribe((change) => {
      for (const { mutation } of change.transcriptEvents || []) {
        if (
          mutation.op === "upsert_item" &&
          mutation.item.itemKind === "message" &&
          mutation.item.role === "assistant"
        ) {
          emittedAssistantUpserts.push({
            itemId: mutation.item.itemId,
            text: mutation.item.text,
          });
        }
      }
    });

    const sent = await coordinator.send(id, "Inspect please");
    assert.equal((await sent.result).status, "completed");

    const page = (
      await adapter.readTranscriptPage({
        owner,
        request: { cursor: null, limit: 50 },
      })
    ).page!;
    assert.deepEqual(
      page.items.map((item) =>
        item.itemKind === "message"
          ? `${item.itemKind}:${item.role}:${item.text}`
          : `${item.itemKind}:${item.itemKind === "thought" ? item.text : item.toolName}`,
      ),
      [
        "message:user:Inspect please",
        "thought:Need to inspect state first.",
        "tool-call:probe",
        "thought:Ready to answer.",
        "message:assistant:Final answer.",
      ],
    );
    assert.isAbove(emittedAssistantUpserts.length, 0);
    assert.isTrue(
      emittedAssistantUpserts.every((entry) => entry.text.trim().length > 0),
      "must never emit empty assistant messages live",
    );
    assert.equal(
      new Set(emittedAssistantUpserts.map((entry) => entry.itemId)).size,
      1,
      "only the single non-empty final assistant message identity is emitted live",
    );

    // Simulate a pre-upgrade index.jsonl that lacks the version marker and had
    // marked the empty tool-call assistant message visible=1.
    const indexPath = piOwnerPaths(
      { kind: "conversation", ownerId: id },
      root,
    ).index;
    const currentLines = (await fs.readFile(indexPath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const legacyLines = currentLines.map((row) => {
      const next = { ...row };
      delete next.v;
      if (next.kind === "message") next.visible = 1;
      return JSON.stringify(next);
    });
    await fs.writeFile(indexPath, legacyLines.join("\n") + "\n", "utf8");

    const rebuilt = (
      await adapter.readTranscriptPage({
        owner,
        request: { cursor: null, limit: 50 },
      })
    ).page!;
    assert.deepEqual(
      rebuilt.items.map((item) => item.itemKind),
      ["message", "thought", "tool-call", "thought", "message"],
    );

    await coordinator.dispose();
  });

  it("retries a Pi rebase overtaken by a new event and keeps the byte-limited tail", function () {
    const owner = createPiConversationWorkspaceOwner("race");
    const posted: AssistantWorkspacePublication[] = [];
    let rebases = 0;
    const coordinator = new AssistantWorkspacePublicationCoordinator({
      scopeKey: "race",
      getActiveOwner: () => owner,
      post: (publication) => !!posted.push(publication),
      onTranscriptRebaseRequired: () => {
        rebases++;
      },
    });
    const item = (itemId: string) => ({
      itemId,
      itemKind: "message" as const,
      role: "assistant" as const,
      text: itemId,
      createdAt: "2026-12-23T00:00:00Z",
      updatedAt: null,
      status: "complete" as const,
      revision: null,
    });
    const snapshot = (seq: number, ids: string[]) =>
      coordinator.publishTranscriptSnapshot({
        owner,
        cause: "rebase",
        region: {
          owner,
          status: "ready",
          error: null,
          transcriptRevision: 0,
          page: {
            pageKey: owner.ownerKey + "\ntail:80",
            startCursor: 70,
            limit: 80,
            previousCursor: 40,
            nextCursor: null,
            totalVisibleItemCount: 70 + ids.length,
            sourceEventSeq: seq,
            items: ids.map(item),
          },
        },
      });
    const insert = (id: string, seq: number) =>
      coordinator.publishTranscriptMutations({
        owner,
        sourceEventSeq: seq,
        visibility: "live",
        events: [
          {
            boundary: "hard-boundary",
            cardinality: "insert",
            mutation: { op: "upsert_item", item: item(id) },
          },
        ],
      });
    const ack = (gap = false) =>
      coordinator.acknowledge({
        publicationId: posted.at(-1)!.publicationId,
        stage: "render-complete",
        outcome: gap ? "rejected" : "accepted",
        ...(gap ? { reason: "gap" as const } : {}),
      });
    const tail = Array.from({ length: 30 }, (_, index) => String(index));
    snapshot(0, tail);
    ack();
    insert("A", 1);
    ack(true);
    insert("B", 2);
    snapshot(1, [...tail, "A"]);
    assert.equal(rebases, 2);
    assert.lengthOf(posted, 2);
    snapshot(2, [...tail, "A", "B"]);
    ack();
    // A second read started earlier may finish after the successful retry.
    snapshot(1, [...tail, "A"]);
    assert.lengthOf(posted, 3);
    assert.equal(rebases, 2);
    insert("C", 3);
    assert.nestedInclude(posted.at(-1)!, {
      "payload.page.startCursor": 70,
      "payload.page.previousCursor": 40,
      "payload.page.totalVisibleItemCount": 103,
      "payload.mutations[0].item.itemId": "C",
    });
    for (let seq = 4; seq <= 51; seq++) {
      ack();
      insert("new-" + seq, seq);
    }
    assert.nestedInclude(posted.at(-1)!, {
      "payload.page.startCursor": 71,
      "payload.page.previousCursor": 70,
    });
  });

  for (const mode of ["live", "boundary", "silent"] as const)
    it(`keeps the ${mode} projection consistent through a mid-stream page read`, async function () {
      const prior = getPref("assistantExecutionDisplayMode");
      let resume!: () => void;
      const paused = new Promise<void>((resolve) => {
        resume = resolve;
      });
      let started!: () => void;
      const streaming = new Promise<void>((resolve) => {
        started = resolve;
      });
      const coordinator = createPiConversationCoordinator({
        root,
        resolveModel: async () => MODEL,
        definitions: async () => [],
        modelSource: () =>
          async function* () {
            yield "first";
            if (mode !== "live") started();
            await paused;
            yield " second";
          },
      });
      await coordinator.create();
      const id = coordinator.selectedId!;
      const owner = createPiConversationWorkspaceOwner(id);
      const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
      const events: string[] = [];
      coordinator.subscribe((change) => {
        for (const { mutation } of change.transcriptEvents || []) {
          events.push(mutation.op);
          if (
            mutation.op === "upsert_item" &&
            mutation.item.itemKind === "message" &&
            mutation.item.status === "streaming"
          )
            started();
        }
      });
      try {
        setPref("assistantExecutionDisplayMode", mode);
        const sent = await coordinator.send(id, "Question");
        await Promise.race([streaming, sent.result]);
        const read = async () =>
          (await adapter.readTranscriptPage({ owner, request: { limit: 1 } }))
            .page!;
        const live = await read();
        resume();
        await sent.result;
        const done = await read();
        if (mode === "live") {
          assert.equal(live.items[0].status, "streaming");
          assert.equal(live.items[0].text, "first");
          assert.equal(live.totalVisibleItemCount, 2);
          assert.equal(live.startCursor, 1);
          assert.equal(live.items[0].itemId, done.items[0].itemId);
          assert.includeMembers(events, ["append_text", "patch_item"]);
        } else {
          assert.equal(live.totalVisibleItemCount, 1);
          assert.equal(live.items[0].text, "Question");
          assert.deepEqual(events, ["upsert_item", "upsert_item"]);
        }
        assert.equal(done.items[0].status, "complete");
        assert.equal(done.items[0].text, "first second");
      } finally {
        resume();
        setPref("assistantExecutionDisplayMode", prior);
        await coordinator.dispose();
      }
    });

  it("archives into the archived list and restores the same owner identity", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);

    await coordinator.archive(id);
    const archived = await adapter.readOwnerNavigation();
    assert.lengthOf(archived.entries, 0);
    assert.lengthOf(archived.archivedEntries ?? [], 1);
    const entry = archived.archivedEntries![0];
    assert.equal(entry.owner.conversationId, id);
    assert.equal(entry.lifecycle, "archived");
    assert.isTrue(entry.canRestore);
    assert.isTrue(entry.canDelete);
    assert.equal(publicationError(owner, "owner-navigation", archived), null);

    await coordinator.restore(id);
    const restored = await adapter.readOwnerNavigation();
    assert.lengthOf(restored.entries, 1);
    assert.equal(restored.entries[0].owner.conversationId, id);

    await coordinator.dispose();
  });

  it("publishes selected-owner loading before readPage resolves, then the ready page", async function () {
    const coordinator = createCoordinator("Owner-first answer");
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const sent = await coordinator.send(id, "Owner-first question");
    assert.equal((await sent.result).status, "completed");

    const mutable = coordinator as unknown as {
      readPage: (
        conversationId: string,
        request?: { cursor?: number | null; limit?: number },
      ) => Promise<unknown>;
    };
    const originalReadPage = mutable.readPage;
    let releasePage!: () => void;
    const pageGate = new Promise<void>((resolve) => {
      releasePage = resolve;
    });
    let pageReads = 0;
    mutable.readPage = async (conversationId, request) => {
      pageReads += 1;
      await pageGate;
      return originalReadPage(conversationId, request);
    };

    const posts: AssistantWorkspacePublication[] = [];
    const publicationCoordinator = new AssistantWorkspacePublicationCoordinator(
      {
        scopeKey: "pi-owner-first",
        getActiveOwner: () => owner,
        post: (publication) => {
          posts.push(publication);
          if (
            publication.publicationKind === "transcript" &&
            (publication.payload as { status?: string }).status === "loading"
          ) {
            queueMicrotask(() => {
              publicationCoordinator.acknowledge({
                publicationId: publication.publicationId,
                stage: "render-complete",
                outcome: "accepted",
                reason: null,
                failure: null,
              });
            });
          }
          return true;
        },
      },
    );
    const runtime = new AssistantWorkspacePublicationRuntime({
      coordinator: publicationCoordinator,
      activity: () => "matching-target",
    });

    const initialization = runtime.initialize({
      adapter,
      context: {},
      cause: "activation",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Owner-first: the selected owner's loading transcript is out before any
    // canonical page read resolves, and no ready page has been published.
    const loadingPosts = posts.filter(
      (publication) => publication.publicationKind === "transcript",
    );
    assert.isAbove(pageReads, 0, "readPage must be entered");
    assert.lengthOf(loadingPosts, 1);
    assert.equal(loadingPosts[0].owner?.ownerKey, owner.ownerKey);
    const loading = loadingPosts[0].payload as {
      status: string;
      page: unknown;
    };
    assert.equal(loading.status, "loading");
    assert.isNull(loading.page);

    releasePage();
    await initialization;

    // Page-first: the released canonical read publishes the ready page.
    const transcripts = posts.filter(
      (publication) => publication.publicationKind === "transcript",
    );
    assert.lengthOf(transcripts, 2);
    const ready = transcripts[1].payload as {
      status: string;
      page: { items: Array<{ text?: string }> } | null;
    };
    assert.equal(ready.status, "ready");
    assert.isOk(ready.page);
    const texts = ready
      .page!.items.map((item) => item.text)
      .filter((text): text is string => typeof text === "string");
    assert.includeMembers(texts, [
      "Owner-first question",
      "Owner-first answer",
    ]);

    await coordinator.dispose();
  });

  it("publishes conversation banner facts and identity details", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const model = await coordinator.readModel(id);
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    const presentation = regions["owner-presentation"]!;
    assert.isNotEmpty(presentation.subtitle);
    const pills = new Map(
      presentation.metadata.map((item) => [item.fieldId, item.value]),
    );
    assert.equal(pills.get("runtime"), "Zotero Agent");
    assert.equal(pills.get("model"), MODEL.modelId);
    const workspace = pills.get("workspace") || "";
    assert.isNotEmpty(workspace);
    assert.isAtMost(workspace.length, 40);
    assert.notInclude(workspace, root);

    const details = regions["owner-details"]!;
    const fields = new Map(
      details.sections
        .flatMap((section) => section.items)
        .map((item) => [item.fieldId, item.value]),
    );
    assert.equal(fields.get("title"), details.title);
    assert.equal(fields.get("title"), presentation.title);
    assert.equal(fields.get("runtime"), "Zotero Agent");
    assert.equal(fields.get("model"), MODEL.modelId);
    assert.equal(fields.get("status"), model.status);
    assert.equal(fields.get("updated"), model.updatedAt);
    assert.equal(
      publicationError(owner, "owner-presentation", presentation),
      null,
    );
    assert.equal(publicationError(owner, "owner-details", details), null);

    await coordinator.dispose();
  });

  it("keeps partially reported input and output tokens visibly incomplete", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const model = await coordinator.readModel(id);
    const mutable = coordinator as unknown as {
      readModel: (conversationId: string) => Promise<unknown>;
    };
    const purpose = (over: Record<string, unknown> = {}) => ({
      measurement: {},
      unreported: {},
      invocations: 0,
      completeness: "unknown",
      visibleTotalTokens: 0,
      unknownTotalInvocations: 0,
      ...over,
    });
    const readUsage = async (usage: Record<string, unknown>) => {
      mutable.readModel = async () => ({
        ...model,
        usage: {
          main: 0,
          title: 0,
          compaction: 0,
          input: 0,
          output: 0,
          cost: 0,
          titleCost: 0,
          compactionCost: 0,
          costUnknown: 0,
          purposeTotals: {
            main: purpose(),
            title: purpose(),
            compaction: purpose(),
          },
          ...usage,
        },
      });
      const regions = await adapter.readOwnerRegions({
        owner,
        kinds: ["owner-details"],
      });
      return new Map(
        regions["owner-details"]!.sections.flatMap(
          (section) => section.items,
        ).map((item) => [item.fieldId, item.value]),
      );
    };

    const partial = await readUsage({
      cost: 0.0012,
      titleCost: 0.0001,
      compactionCost: 0.0003,
      purposeTotals: {
        main: purpose({
          measurement: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
          unreported: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 1,
          },
          invocations: 2,
          completeness: "partial",
          visibleTotalTokens: 120,
          unknownTotalInvocations: 1,
        }),
        title: purpose({
          measurement: { inputTokens: 3, outputTokens: 1, totalTokens: 4 },
          invocations: 1,
          completeness: "complete",
          visibleTotalTokens: 4,
        }),
        compaction: purpose({
          unreported: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 1,
          },
          invocations: 1,
          unknownTotalInvocations: 1,
        }),
      },
    });
    assert.equal(partial.get("input-tokens"), "103 + ?");
    assert.equal(partial.get("output-tokens"), "21 + ?");
    assert.equal(partial.get("cost"), "$0.0016");

    const unknown = await readUsage({
      cost: 0.0012,
      costUnknown: 1,
      purposeTotals: {
        main: purpose({
          unreported: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 1,
          },
          invocations: 1,
          unknownTotalInvocations: 1,
        }),
        title: purpose(),
        compaction: purpose(),
      },
    });
    assert.equal(unknown.get("input-tokens"), "?");
    assert.equal(unknown.get("output-tokens"), "?");
    assert.equal(unknown.get("cost"), "$0.0012 + ?");

    await coordinator.dispose();
  });

  it("projects main and title usage independently", async function () {
    const coordinator = createCoordinator();
    const adapter = createPiConversationWorkspaceSurfaceAdapter(coordinator);
    await coordinator.create();
    const id = coordinator.selectedId!;
    const owner = createPiConversationWorkspaceOwner(id);
    const model = await coordinator.readModel(id);
    const mutable = coordinator as unknown as {
      readModel: (conversationId: string) => Promise<unknown>;
    };
    mutable.readModel = async () => ({
      ...model,
      usage: {
        main: 100,
        title: 20,
        compaction: 5,
        input: 0,
        output: 0,
        cost: 0,
        titleCost: 0,
        compactionCost: 0,
        costUnknown: 0,
        purposeTotals: {
          main: {
            // A trusted legacy API-key scalar remains visible beside a newer
            // invocation whose exact measurement omitted totalTokens.
            measurement: { inputTokens: 4 },
            unreported: { totalTokens: 1 },
            invocations: 2,
            completeness: "partial",
            visibleTotalTokens: 1000,
            unknownTotalInvocations: 1,
          },
          title: {
            measurement: { totalTokens: 0 },
            unreported: {},
            invocations: 1,
            completeness: "complete",
            visibleTotalTokens: 0,
            unknownTotalInvocations: 0,
          },
          compaction: {
            measurement: {},
            unreported: { totalTokens: 1 },
            invocations: 1,
            completeness: "unknown",
            visibleTotalTokens: 0,
            unknownTotalInvocations: 1,
          },
        },
      },
    });

    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    assert.isNull(regions["owner-presentation"]?.usage);
    const usage = regions["owner-details"]!.sections.find(
      (section) => section.sectionId === "usage",
    )!;
    const byField = new Map(
      usage.items.map((item) => [item.fieldId, item.value]),
    );
    assert.include(byField.get("usage-main") || "", "1000");
    assert.include(byField.get("usage-main") || "", "?");
    assert.equal(byField.get("usage-title"), "0");
    assert.equal(byField.get("usage-compaction"), "?");

    await coordinator.dispose();
  });
});

describe("Pi Skill Run workspace publication", function () {
  this.timeout(30_000);

  let root: string;
  let prior: string | undefined;

  beforeEach(async function () {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-skill-run-surface-"));
    prior = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    resetPluginStateStoreForTests();
    installPluginStateNodeSqliteAdapter();
  });

  afterEach(async function () {
    resetPluginStateStoreForTests();
    if (prior === undefined) delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    else process.env.ZOTERO_SKILLS_RUNTIME_ROOT = prior;
    await fs.rm(root, { recursive: true, force: true });
  });

  const request = (): ProviderExecuteArgs => ({
    requestKind: "skillrunner.job.v1",
    request: { kind: "skillrunner.job.v1", skill_id: "deterministic" },
    backend: {
      id: "builtin-pi",
      type: "builtin-pi",
      baseUrl: "local://builtin-pi",
    },
    orchestrationContext: { workflowId: "test-workflow", jobId: "test-job" },
  });

  it("keeps all visible Skill Run facts and message states across snapshots", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("fixture");
      },
    });
    const { requestId } = await coordinator.execute(request());
    const ref = { kind: "skill_run" as const, ownerId: requestId };
    const facts = [
      { kind: "message", payload: { role: "user", text: "prompt" } },
      { kind: "compaction", payload: {} },
      { kind: "thought", payload: { text: "reasoning" } },
      {
        kind: "tool_result",
        payload: {
          name: "tool",
          callId: "call",
          status: "completed",
          text: "x".repeat(15000),
        },
      },
      {
        kind: "message",
        payload: {
          role: "assistant",
          status: "incomplete-visible",
          text: "partial",
        },
      },
      { kind: "turn_terminal", payload: { status: "failed" } },
    ];
    for (const fact of facts) await appendPiOwnerFact(ref, fact, root);
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const owner = createPiSkillRunsWorkspaceOwner(requestId);
    const read = async () =>
      (await adapter.readTranscriptPage({ owner })).page!;
    const page = await read();
    assert.equal(page.items.length, page.totalVisibleItemCount);
    assert.deepEqual(
      page.items.map((item) => item.itemKind),
      ["message", "status", "thought", "tool-call", "message", "status"],
    );
    assert.equal(page.items[3].resultSummary.length, 12000);
    assert.equal(page.items[4].status, "error");
    const fallback = adapter.mapChange({ requestId, kinds: ["transcript"] });
    assert.isUndefined(fallback.transcript);
    const priorMode = getPref("assistantExecutionDisplayMode");
    try {
      setPref("assistantExecutionDisplayMode", "silent");
      const silent = await read();
      assert.equal(silent.totalVisibleItemCount, 3);
      assert.deepEqual(
        silent.items.map((item) => item.itemKind),
        ["message", "message", "status"],
      );
    } finally {
      setPref("assistantExecutionDisplayMode", priorMode);
    }
  });

  it("presents safe failure evidence across navigation, details and transcript", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const result = await coordinator.execute(request());
    await coordinator.select(result.requestId);
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const model = await coordinator.readModel(result.requestId);
    const evidence = {
      stage: "http",
      httpStatus: 400,
      cause: "unsupported_parameter",
      parameter: "reasoning_effort",
    } as const;
    const legacyHttp = "HTTP 401 · private-provider-detail";
    (
      coordinator as unknown as {
        readModel: (requestId: string) => Promise<unknown>;
      }
    ).readModel = async () => ({
      ...model,
      status: "failed",
      failure: "provider_http_error",
      failureId: "failure-run-1",
      failureEvidence: evidence,
      httpFailure: legacyHttp,
      outcome: undefined,
      applyReceipt: undefined,
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const expected = presentPiFailure(
      "provider_http_error",
      evidence,
      legacyHttp,
    );
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-control", "owner-presentation", "owner-details"],
    });
    assert.equal(regions["owner-control"]!.hint.kind, "error");
    assert.equal(regions["owner-control"]!.hint.message, expected.summary);
    assert.deepEqual(regions["owner-presentation"]!.notice, {
      tone: "danger",
      text: expected.summary,
    });
    const details = regions["owner-details"]!;
    assert.equal(Reflect.get(details, "failureId"), "failure-run-1");
    const items = details.sections.flatMap((section) => section.items);
    assert.equal(
      items.find((item) => item.fieldId === "run-error")?.value,
      expected.summary,
    );
    const technical = items.find((item) => item.fieldId === "diagnostics");
    assert.isOk(
      technical,
      "technical failure details reuse the diagnostics entry",
    );
    assert.equal(technical!.format, "code");
    assert.equal(technical!.value, expected.technicalDetails.join("\n"));
    assert.include(technical!.value, "provider_http_error");
    assert.include(technical!.value, "400");
    assert.notInclude(JSON.stringify(regions), "private-provider-detail");
    assert.isNull(publicationError(owner, "owner-details", details));
    assert.isNull(
      publicationError(
        owner,
        "owner-presentation",
        regions["owner-presentation"],
      ),
    );

    const ref = { kind: "skill_run" as const, ownerId: result.requestId };
    await appendPiOwnerFact(
      ref,
      {
        kind: "turn_terminal",
        payload: {
          turnId: "turn-evidence",
          status: "failed",
          failure: "provider_http_error",
          failureEvidence: evidence,
          failureId: "failure-run-1",
          httpFailure: legacyHttp,
        },
      },
      root,
    );
    await appendPiOwnerFact(
      ref,
      {
        kind: "turn_terminal",
        payload: {
          turnId: "turn-legacy",
          status: "failed",
          failure: "provider_http_error",
          httpFailure: "HTTP 503 · private-legacy-body",
        },
      },
      root,
    );
    await appendPiOwnerFact(
      ref,
      {
        kind: "turn_terminal",
        payload: {
          turnId: "turn-legacy-no-code",
          status: "failed",
          httpFailure: "HTTP 503 · private-legacy-body",
        },
      },
      root,
    );
    await appendPiOwnerFact(
      ref,
      {
        kind: "turn_terminal",
        payload: {
          turnId: "turn-owner-evidence-no-code",
          status: "failed",
          failureEvidence: evidence,
          httpFailure: legacyHttp,
        },
      },
      root,
    );
    await appendPiOwnerFact(
      ref,
      {
        kind: "turn_terminal",
        payload: { turnId: "turn-legacy-unknown", status: "failed" },
      },
      root,
    );
    const page = (
      await adapter.readTranscriptPage({
        owner,
        request: { cursor: null, limit: 50 },
      })
    ).page!;
    const statuses = page.items.filter((item) => item.itemKind === "status");
    const expectedLegacy = presentPiFailure(
      "provider_http_error",
      undefined,
      "HTTP 503 · private-legacy-body",
    );
    const expectedNoCode = presentPiFailure(
      "",
      undefined,
      "HTTP 503 · private-legacy-body",
    );
    const expectedEvidenceNoCode = presentPiFailure("", evidence, legacyHttp);
    const expectedUnknown = presentPiFailure("");
    assert.deepEqual(
      statuses.map((item) => item.text),
      [
        expected.summary,
        expectedLegacy.summary,
        expectedNoCode.summary,
        expectedEvidenceNoCode.summary,
        expectedUnknown.summary,
      ],
    );
    assert.notEqual(
      expectedUnknown.summary,
      presentPiFailure("model_failed").summary,
    );
    assert.isTrue(statuses.every((item) => item.label === "Failed"));
    const serialized = JSON.stringify(statuses);
    assert.notInclude(serialized, "private-provider-detail");
    assert.notInclude(serialized, "private-legacy-body");
    assert.notInclude(serialized, "provider_http_error");
    await coordinator.dispose();
  });

  it("publishes navigation, every region and a page-first transcript", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    assert.equal(result.status, "failed");
    await coordinator.select(result.requestId);
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    assert.deepEqual(adapter.selectedOwner(), owner);

    const navigation = await adapter.readOwnerNavigation();
    assert.equal(navigation.selectedOwner?.requestId, result.requestId);
    assert.lengthOf(navigation.entries, 1);
    assert.equal(navigation.entries[0].owner.requestId, result.requestId);
    assert.isFalse(navigation.canCreateOwner);
    assert.isTrue(navigation.entries[0].canArchive);
    assert.equal(navigation.entries[0].attention, null);
    assert.equal(publicationError(owner, "owner-navigation", navigation), null);

    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: REGION_KINDS,
    });
    const failures = REGION_KINDS.map((kind) => {
      const payload = regions[kind];
      if (!payload) return kind + ": missing region payload";
      return publicationError(owner, kind, payload);
    }).filter((value): value is string => value !== null);
    assert.deepEqual(failures, []);
    assert.deepEqual(regions["owner-details"]!.actions, [
      "copy-id",
      "open-diagnostics",
      "export-diagnostics",
    ]);
    const metadata = new Map(
      regions["owner-presentation"]!.metadata.map((entry) => [
        entry.fieldId,
        entry.value,
      ]),
    );
    assert.equal(metadata.get("runtime"), "Zotero Agent");
    assert.sameMembers(
      [...metadata.keys()].filter((key) => key !== "workspace"),
      ["runtime"],
    );
    assert.equal(regions["owner-presentation"]!.subtitle, "deterministic");
    assert.deepEqual(regions["owner-control"]!.permissionPolicy, {
      autoApprove: false,
      canSetAutoApprove: false,
    });
    const details = new Map(
      regions["owner-details"]!.sections.flatMap(
        (section) => section.items,
      ).map((entry) => [entry.fieldId, entry.value]),
    );
    assert.equal(details.get("input-tokens"), "?");
    assert.equal(details.get("output-tokens"), "?");
    assert.equal(details.get("cost"), "?");
    // Execution mode is immutable after admission, so no mode selector ships.
    assert.deepEqual(regions.composer!.runtimeOptions.mode, {
      enabled: false,
      selectedOptionId: null,
      options: [],
    });
    assert.isNull(regions.composer!.interactionBatch ?? null);

    const region = await adapter.readTranscriptPage({
      owner,
      request: { cursor: null, limit: 50 },
    });
    assert.equal(region.status, "ready");
    assert.equal(region.owner.ownerKey, result.requestId);

    await coordinator.archive(result.requestId);
    assert.lengthOf((await adapter.readOwnerNavigation()).entries, 0);
  });

  it("falls back to the remaining owner after the selected run is archived", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const first = await coordinator.execute(request());
    const second = await coordinator.execute(request());
    await coordinator.select(first.requestId);
    await coordinator.archive(first.requestId);

    const navigation = await adapter.readOwnerNavigation();
    assert.equal(navigation.selectedOwner?.requestId, second.requestId);
    assert.deepEqual(
      adapter.selectedOwner(),
      createPiSkillRunsWorkspaceOwner(second.requestId),
    );
  });

  it("selects an existing owner when a new process starts without a selection", async function () {
    const admitting = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const admitted = await admitting.execute(request());
    await admitting.dispose();

    const restored = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(restored);
    const navigation = await adapter.readOwnerNavigation();
    assert.equal(navigation.selectedOwner?.requestId, admitted.requestId);
    assert.deepEqual(
      adapter.selectedOwner(),
      createPiSkillRunsWorkspaceOwner(admitted.requestId),
    );
  });

  it("reports a local action error as surface notice, never as run outcome", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    await coordinator.select(result.requestId);
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const model = await coordinator.readModel(result.requestId);
    (
      coordinator as unknown as {
        readModel: (requestId: string) => Promise<unknown>;
      }
    ).readModel = async () => ({
      ...model,
      prepared: {},
      model: { authVariant: "chatgpt" },
      status: "suspended",
      failure: undefined,
      httpFailure: undefined,
      outcome: undefined,
      applyReceipt: undefined,
    });

    const read = async () => {
      const regions = await adapter.readOwnerRegions({
        owner,
        kinds: ["owner-presentation", "owner-details"],
      });
      return regions;
    };

    const before = await read();
    assert.include(
      before["owner-details"]!.actions,
      "enable-pi-skill-run-restart",
    );
    const statusBefore = before["owner-details"]!.sections.flatMap(
      (section) => section.items,
    ).find((item) => item.fieldId === "status")?.value;

    setPiSkillRunActionNotice(owner.requestId, "diagnostic_export_failed");
    const afterNotice = await read();
    // A local action error becomes visible as a warning notice, and stays out
    // of the run's own error field and status.
    assert.deepEqual(afterNotice["owner-presentation"]?.notice, {
      tone: "warning",
      text: "diagnostic_export_failed",
    });
    const afterItems = afterNotice["owner-details"]!.sections.flatMap(
      (section) => section.items,
    );
    assert.isUndefined(
      afterItems.find((item) => item.fieldId === "run-error"),
      "an action error is never a run error",
    );
    assert.equal(
      afterItems.find((item) => item.fieldId === "status")?.value,
      statusBefore,
      "an action error never changes run status",
    );

    setPiSkillRunActionNotice(owner.requestId, null);
    const cleared = await read();
    assert.notDeepEqual(cleared["owner-presentation"]?.notice, {
      tone: "warning",
      text: "diagnostic_export_failed",
    });
    resetPiSkillRunActionNoticesForTests();
    await coordinator.dispose();
  });

  it("shows reported zero and partial usage without presenting unknown as zero", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const result = await coordinator.execute(request());
    assert.equal(result.status, "failed");
    await coordinator.select(result.requestId);
    const original = await coordinator.readModel(result.requestId);
    (
      coordinator as unknown as {
        readModel: (requestId: string) => Promise<unknown>;
      }
    ).readModel = async () => ({
      ...original,
      usage: {
        ...original.usage,
        purposeTotals: {
          main: {
            measurement: { totalTokens: 600 },
            unreported: { totalTokens: 1 },
            invocations: 2,
            completeness: "partial",
            visibleTotalTokens: 600,
            unknownTotalInvocations: 1,
          },
          compaction: {
            measurement: { totalTokens: 0 },
            unreported: {},
            invocations: 1,
            completeness: "complete",
            visibleTotalTokens: 0,
            unknownTotalInvocations: 0,
          },
          title: {
            measurement: {},
            unreported: {},
            invocations: 0,
            completeness: "unknown",
            visibleTotalTokens: 0,
            unknownTotalInvocations: 0,
          },
        },
      },
    });
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const regions = await createPiSkillRunsWorkspaceSurfaceAdapter(
      coordinator,
    ).readOwnerRegions({
      owner,
      kinds: ["owner-presentation", "owner-details"],
    });
    assert.isNull(regions["owner-presentation"]?.usage);
    const usageItems = regions["owner-details"]!.sections.find(
      (section) => section.sectionId === "usage",
    )!.items;
    const byField = new Map(
      usageItems.map((item) => [item.fieldId, item.value]),
    );
    assert.include(byField.get("usage-main") || "", "600");
    assert.include(byField.get("usage-main") || "", "?");
    assert.equal(byField.get("usage-compaction"), "0");
    await coordinator.dispose();
  });

  it("maps change kinds so a draft-only update repaints the composer alone", function () {
    assert.deepEqual(
      mapWorkspaceChangeKindsToPublicationKinds(
        PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
        ["resources"],
      ),
      ["composer"],
    );
    assert.deepEqual(
      mapWorkspaceChangeKindsToPublicationKinds(
        PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
        ["transcript"],
      ),
      ["transcript"],
    );
    assert.notIncludeMembers(
      mapWorkspaceChangeKindsToPublicationKinds(
        PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
        ["navigation", "control", "presentation", "details"],
      ),
      ["transcript", "message-counts", "permission"],
    );
  });

  it("projects historical run completion and write-back states", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const result = await coordinator.execute(request());
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const model = await coordinator.readModel(result.requestId);
    const base = (await coordinator.list())[0];
    const mutable = coordinator as unknown as {
      list: () => Promise<unknown[]>;
      readModel: (requestId: string) => Promise<unknown>;
    };
    const cases = [
      ["succeeded", "failed"],
      ["succeeded", "pending"],
      ["succeeded", "claimed"],
      ["succeeded", "succeeded"],
      ["succeeded", "skipped"],
      ["failed", null],
    ] as const;
    for (const [status, applyState] of cases) {
      const receipt = applyState === "pending" ? undefined : applyState;
      const pending = applyState === "pending" || applyState === "claimed";
      const failed = status === "failed" || applyState === "failed";
      const expectedStatus = failed ? "failed" : pending ? "applying" : status;
      const hint = failed ? "error" : pending ? "notice" : "completed";
      const providerError =
        status === "failed" ? "provider_execution_failed" : null;
      const receiptCode =
        applyState === "failed" ? "workflow_apply_failed" : null;
      const applyError =
        applyState === "failed" ? "private-apply-error-body" : undefined;
      mutable.list = async () => [{ ...base, status, applyState, applyError }];
      mutable.readModel = async () => ({
        ...model,
        prepared: {},
        model: { authVariant: "chatgpt" },
        status,
        failure: undefined,
        httpFailure: status === "failed" ? "HTTP 500" : undefined,
        outcome:
          status === "failed"
            ? {
                status,
                requestId: result.requestId,
                fetchType: "result",
                error: providerError,
              }
            : undefined,
        applyReceipt: receipt
          ? { status: receipt, code: receiptCode ?? undefined }
          : undefined,
      });
      const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
      const reopened = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
      const entry = (await adapter.readOwnerNavigation()).entries[0];
      const regions = await reopened.readOwnerRegions({
        owner,
        kinds: ["owner-control", "owner-presentation", "owner-details"],
      });
      const control = regions["owner-control"]!;
      assert.deepEqual(
        [
          entry.status,
          entry.applyState,
          control.status,
          control.hint.kind,
          control.execution,
        ],
        [
          expectedStatus,
          pending ? "running" : applyState,
          expectedStatus,
          hint,
          { canCancel: false, canInterrupt: false },
        ],
      );
      const expected =
        status === "failed"
          ? presentPiFailure(providerError!, undefined, "HTTP 500")
          : applyState === "failed"
            ? presentPiFailure("writeback_failed")
            : null;
      if (expected) {
        if (applyState === "failed") {
          assert.equal(entry.description, expected.summary);
          assert.notInclude(
            entry.description || "",
            "private-apply-error-body",
          );
        }
        assert.include(regions["owner-details"]!.actions, "open-diagnostics");
        assert.equal(control.hint.message, expected.summary);
        assert.deepEqual(regions["owner-presentation"]?.notice, {
          tone: "danger",
          text: expected.summary,
        });
        const technical = regions["owner-details"]!.sections.flatMap(
          (section) => section.items,
        ).find((item) => item.fieldId === "diagnostics");
        assert.isOk(technical);
        assert.equal(technical!.format, "code");
        if (status === "failed") {
          assert.notInclude(control.hint.message, providerError!);
          assert.include(technical!.value, providerError!);
          assert.include(technical!.value, "500");
        } else {
          assert.notInclude(control.hint.message, "workflow_apply_failed");
          assert.notInclude(control.hint.message, "private-apply-error-body");
          assert.include(technical!.value, "writeback_failed");
          assert.include(technical!.value, "workflow_apply_failed");
          assert.notInclude(technical!.value, "private-apply-error-body");
        }
        assert.notInclude(JSON.stringify(regions), "private-apply-error-body");
      }
      const details = new Map(
        regions["owner-details"]!.sections.flatMap(
          (section) => section.items,
        ).map((item) => [item.fieldId, item.value]),
      );
      assert.equal(details.get("status"), status);
      assert.notInclude(
        regions["owner-details"]!.actions,
        "enable-pi-skill-run-restart",
      );
      if (expected) {
        assert.equal(details.get("run-error"), expected.summary);
      }
      if (applyState === "failed") {
        assert.equal(details.get("stop-reason"), "workflow_apply_failed");
      }
      if (receipt) assert.equal(details.get("apply-result"), receipt);
    }
    await coordinator.dispose();
  });

  it("keeps arbitrary writeback error text out of summaries and technical details", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const result = await coordinator.execute(request());
    await coordinator.select(result.requestId);
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const model = await coordinator.readModel(result.requestId);
    (
      coordinator as unknown as {
        readModel: (requestId: string) => Promise<unknown>;
      }
    ).readModel = async () => ({
      ...model,
      status: "succeeded",
      failure: undefined,
      failureId: undefined,
      failureEvidence: undefined,
      applyError: "private-apply-error-body",
      outcome: undefined,
      applyReceipt: {
        status: "failed",
        code: "private receipt code with spaces",
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const expected = presentPiFailure("writeback_failed");
    const regions = await adapter.readOwnerRegions({
      owner,
      kinds: ["owner-control", "owner-presentation", "owner-details"],
    });
    assert.equal(regions["owner-control"]!.hint.kind, "error");
    assert.equal(regions["owner-control"]!.hint.message, expected.summary);
    assert.deepEqual(regions["owner-presentation"]?.notice, {
      tone: "danger",
      text: expected.summary,
    });
    const details = regions["owner-details"]!;
    const items = details.sections.flatMap((section) => section.items);
    assert.equal(
      items.find((item) => item.fieldId === "run-error")?.value,
      expected.summary,
    );
    const technical = items.find((item) => item.fieldId === "diagnostics");
    assert.isOk(technical);
    assert.include(technical!.value, "writeback_failed");
    assert.isUndefined(
      items.find((item) => item.fieldId === "stop-reason"),
      "unsafe receipt text is not shown as a structured stop reason",
    );
    const serialized = JSON.stringify(regions);
    assert.notInclude(serialized, "private-apply-error-body");
    assert.notInclude(serialized, "private receipt code with spaces");
    assert.isNull(publicationError(owner, "owner-details", details));
    await coordinator.dispose();
  });

  it("maps select and terminal callbacks into owner-first publications", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const changes: Parameters<typeof adapter.mapChange>[0][] = [];
    coordinator.subscribe((change) => changes.push(change));
    const result = await coordinator.execute(request());

    await coordinator.select(result.requestId);
    const selected = changes.find((change) =>
      change.kinds.includes("navigation"),
    )!;
    const selectedMapping = adapter.mapChange(selected);
    assert.isTrue(selectedMapping.targetsActiveOwner);
    assert.include(selectedMapping.publicationKinds, "owner-navigation");

    await coordinator.archive(result.requestId);
    const archived = changes[changes.length - 1];
    const archivedMapping = adapter.mapChange(archived);
    assert.include(archivedMapping.publicationKinds, "owner-navigation");
    assert.equal(adapter.selectedOwner(), null);
  });

  it("publishes the interaction only through the versioned composer batch", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const original = await coordinator.readModel(result.requestId);
    const question = (over: Record<string, unknown> = {}) => ({
      questionId: "q1",
      toolCallId: "call-1",
      callIndex: 0,
      questionIndex: 0,
      kind: "text",
      prompt: "Which library?",
      header: null,
      hint: null,
      required: true,
      options: [],
      files: [],
      ...over,
    });
    const batchOf = (questions: ReturnType<typeof question>[]) => ({
      schema: "zotero-agents.user-interaction-batch.v1",
      batchId: "batch-1",
      ownerKey: result.requestId,
      turnId: "turn-1",
      assistantMessageId: "message-1",
      status: "collecting",
      revision: 0,
      calls: [
        {
          toolCallId: "call-1",
          callIndex: 0,
          questionIds: questions.map((entry) => entry.questionId),
        },
      ],
      questions,
      draftAnswers: {},
    });
    const mutable = coordinator as unknown as {
      readModel: (requestId: string) => Promise<unknown>;
    };
    const readWithBatch = async (batch: unknown) => {
      mutable.readModel = async () => ({
        ...original,
        status: "waiting_user",
        interactionBatch: batch,
      });
      const regions = await adapter.readOwnerRegions({
        owner,
        kinds: ["owner-control", "composer"],
      });
      return {
        interaction: regions["owner-control"]!.interaction,
        composerBatch: regions.composer!.interactionBatch ?? null,
      };
    };

    // The versioned batch is the single source of truth: no shape (single
    // question, several questions, multi-select) is downgraded into the
    // singular legacy DTO, so the Reply region is the only presenter.
    const single = await readWithBatch(batchOf([question()]));
    assert.isNull(single.interaction);
    assert.isNotNull(single.composerBatch);

    const multi = await readWithBatch(
      batchOf([
        question(),
        question({ questionId: "q2", questionIndex: 1, kind: "confirm" }),
      ]),
    );
    assert.isNull(multi.interaction);
    assert.isNotNull(multi.composerBatch);

    const multiSelect = await readWithBatch(
      batchOf([
        question({
          kind: "multi_select",
          options: [
            { optionId: "o1", label: "A", value: "a", description: null },
            { optionId: "o2", label: "B", value: "b", description: null },
          ],
        }),
      ]),
    );
    assert.isNull(multiSelect.interaction);
    assert.isNotNull(multiSelect.composerBatch);
  });

  it("keeps model controls available while waiting or suspended, never running", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    const original = await coordinator.readModel(result.requestId);
    const mutable = coordinator as unknown as {
      readModel: (requestId: string) => Promise<unknown>;
    };
    const composerFor = async (status: string) => {
      mutable.readModel = async () => ({ ...original, status });
      const regions = await adapter.readOwnerRegions({
        owner,
        kinds: ["composer"],
      });
      return regions.composer!;
    };
    const priorConfig = getPref("piProviderConfigurationJson");
    setPref("piProviderConfigurationJson", "");
    savePiModelFixture({
      id: "surface-fixture",
      label: "Fixture",
      provider: "openai",
      modelId: "gpt-4.1",
      authVariant: "api-key",
      credentialRef: "key",
      enabled: true,
    });
    try {
      // Execution mode is immutable, so the mode selector never enables.
      const running = await composerFor("running");
      assert.isFalse(running.runtimeOptions.mode.enabled);
      assert.isFalse(running.runtimeOptions.model.enabled);
      assert.equal(running.reply.status, "busy");

      const suspended = await composerFor("suspended");
      assert.isTrue(suspended.runtimeOptions.model.enabled);
      assert.equal(suspended.reply.status, "enabled");

      const waiting = await composerFor("waiting_user");
      assert.isTrue(waiting.runtimeOptions.model.enabled);
      // A waiting run is answered through the interaction batch, not the composer.
      assert.equal(waiting.reply.status, "disabled");

      const terminal = await composerFor("succeeded");
      assert.isFalse(terminal.runtimeOptions.model.enabled);
      assert.equal(terminal.reply.status, "disabled");
    } finally {
      setPref("piProviderConfigurationJson", priorConfig as string);
    }
  });

  it("offers only the selected model's supported reasoning levels", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    const original = await coordinator.readModel(result.requestId);
    const mutable = coordinator as unknown as {
      readModel: (requestId: string) => Promise<unknown>;
    };
    mutable.readModel = async () => ({
      ...original,
      status: "suspended",
      model: { ...MODEL, configurationId: "surface-fixture" },
    });
    const priorConfig = getPref("piProviderConfigurationJson");
    setPref("piProviderConfigurationJson", "");
    savePiModelFixture(
      {
        id: "surface-fixture",
        label: "Fixture",
        provider: "openai",
        modelId: "gpt-mapped",
        authVariant: "api-key",
        credentialRef: "key",
        enabled: true,
      },
      {
        models: [
          {
            provider: "openai",
            id: "gpt-mapped",
            name: "Mapped",
            api: "openai-responses",
            baseUrl: "https://api.openai.com/v1",
            contextWindow: 32000,
            maxTokens: 2048,
            input: ["text"],
            supportsTools: true,
            reasoning: ["off", "low", "high"],
            thinkingLevelMap: { low: null },
            source: "bundled" as const,
          },
        ],
      },
    );
    try {
      const regions = await adapter.readOwnerRegions({
        owner: createPiSkillRunsWorkspaceOwner(result.requestId),
        kinds: ["composer"],
      });
      const reasoning = regions.composer!.runtimeOptions.reasoningEffort;
      assert.deepEqual(
        reasoning.options.map((option) => option.optionId),
        ["off", "high"],
      );
      assert.equal(reasoning.selectedOptionId, "off");
      assert.isTrue(reasoning.enabled);
    } finally {
      setPref("piProviderConfigurationJson", priorConfig as string);
    }
  });

  it("publishes owner-switch loading before the new run's page and regions resolve", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      prepare: async () => {
        throw new Error("preparation failed");
      },
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    await coordinator.execute(request());
    const second = await coordinator.execute(request());
    await coordinator.select(second.requestId);
    const owner = createPiSkillRunsWorkspaceOwner(second.requestId);

    const mutable = coordinator as unknown as {
      readPage: (
        requestId: string,
        request?: { cursor?: number | null; limit?: number },
      ) => Promise<unknown>;
      readModel: (requestId: string) => Promise<unknown>;
    };
    const originalReadPage = mutable.readPage;
    const originalReadModel = mutable.readModel;
    let releaseReads!: () => void;
    const readsGate = new Promise<void>((resolve) => {
      releaseReads = resolve;
    });
    let pageReads = 0;
    mutable.readPage = async (requestId, request) => {
      pageReads += 1;
      await readsGate;
      return originalReadPage(requestId, request);
    };
    mutable.readModel = async (requestId) => {
      await readsGate;
      return originalReadModel(requestId);
    };

    const posts: AssistantWorkspacePublication[] = [];
    const publicationCoordinator = new AssistantWorkspacePublicationCoordinator(
      {
        scopeKey: "pi-skill-run-owner-first",
        getActiveOwner: () => owner,
        post: (publication) => {
          posts.push(publication);
          if (
            publication.publicationKind === "transcript" &&
            (publication.payload as { status?: string }).status === "loading"
          ) {
            queueMicrotask(() => {
              publicationCoordinator.acknowledge({
                publicationId: publication.publicationId,
                stage: "render-complete",
                outcome: "accepted",
                reason: null,
                failure: null,
              });
            });
          }
          return true;
        },
      },
    );
    const runtime = new AssistantWorkspacePublicationRuntime({
      coordinator: publicationCoordinator,
      activity: () => "matching-target",
    });

    const initialization = runtime.initialize({
      adapter,
      context: undefined,
      cause: "owner-switch",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Owner-first: the switched owner's loading transcript is published before
    // any canonical page read or read model resolves a ready state.
    const loadingPosts = posts.filter(
      (publication) => publication.publicationKind === "transcript",
    );
    assert.isAbove(pageReads, 0, "the canonical page read must be entered");
    assert.lengthOf(loadingPosts, 1);
    assert.equal(loadingPosts[0].owner?.ownerKey, owner.ownerKey);
    assert.equal(
      (loadingPosts[0].payload as { status: string }).status,
      "loading",
    );

    releaseReads();
    await initialization;
    const transcripts = posts.filter(
      (publication) => publication.publicationKind === "transcript",
    );
    assert.lengthOf(transcripts, 2);
    assert.equal(
      (transcripts[1].payload as { status: string }).status,
      "ready",
    );
  });

  it("toggles and persists per-run auto-approve for non-terminal Pi Skill Runs", async function () {
    const coordinator = createPiSkillRunCoordinator({
      root,
      resolveModel: async () => MODEL,
      prepare: async () => ({
        prompt: "run",
        tools: [],
        provenance: { snapshotDigest: "sha256:snap", files: [] },
      }),
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const adapter = createPiSkillRunsWorkspaceSurfaceAdapter(coordinator);
    const result = await coordinator.execute(request());
    const owner = createPiSkillRunsWorkspaceOwner(result.requestId);
    // Re-open the same owner in a non-terminal state via canonical status fact
    // to verify non-terminal toggle, persistence across reload, and publication.
    await appendPiOwnerFact(
      { kind: "skill_run", ownerId: result.requestId },
      { kind: "skill_run_status", payload: { status: "suspended" } },
      root,
    );
    const reloaded = createPiSkillRunCoordinator({
      root,
      resolveModel: async () => MODEL,
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const reloadedAdapter = createPiSkillRunsWorkspaceSurfaceAdapter(reloaded);
    const initial = await reloadedAdapter.readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.deepEqual(initial["owner-control"]!.permissionPolicy, {
      autoApprove: false,
      canSetAutoApprove: true,
    });

    await reloaded.setAutoApprovePermissions(result.requestId, true);
    const enabled = await reloadedAdapter.readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.deepEqual(enabled["owner-control"]!.permissionPolicy, {
      autoApprove: true,
      canSetAutoApprove: true,
    });

    const restarted = createPiSkillRunCoordinator({
      root,
      resolveModel: async () => MODEL,
      execution: () => {
        throw new Error("must not dispatch");
      },
    });
    const persisted = await createPiSkillRunsWorkspaceSurfaceAdapter(
      restarted,
    ).readOwnerRegions({
      owner,
      kinds: ["owner-control"],
    });
    assert.deepEqual(persisted["owner-control"]!.permissionPolicy, {
      autoApprove: true,
      canSetAutoApprove: true,
    });

    await coordinator.dispose();
    await reloaded.dispose();
    await restarted.dispose();
  });
});
