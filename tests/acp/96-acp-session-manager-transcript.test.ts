import {
  ACP_OPENCODE_BACKEND_ID,
  ACP_PROMPT_REQUEST_KIND,
  AcpAuthRequiredError,
  FakeAcpConnectionAdapter,
  PLUGIN_TASK_DOMAIN_ACP,
  acpChatTranscriptPageKey,
  archiveAcpConversation,
  assert,
  authenticateAcpConversation,
  buildAcpDiagnosticsBundle,
  buildAcpPromptTextForTests,
  cancelAcpConversationPrompt,
  config,
  configureNoAcpBackendForTests,
  configureZoteroMcpServerForTests,
  connectAcpConversation,
  createAcpChatWorkspaceOwner,
  createAcpBackendFromPreset,
  createBackendsPrefsDocument,
  deleteActiveAcpConversation,
  disconnectAcpConversation,
  fs,
  getAcpChatTranscriptMirrorDiagnosticsForTests,
  getAcpConversationSnapshot,
  getAcpConversationUiSnapshot,
  getAcpFrontendSnapshot,
  getPluginTaskRequestEntry,
  installAcpSessionManagerTestHooks,
  isPureAcpChatBackgroundChange,
  joinPath,
  listAcpChatSessions,
  loadAcpConversationState,
  os,
  path,
  prepareAcpChatPanelSnapshot,
  readAcpChatWorkspacePublication,
  resolveAcpChatWorkspacePublicationKinds,
  readActiveTranscriptItems,
  readAcpConversationTranscriptPage,
  readTranscriptItemsForConversation,
  reconnectAcpConversation,
  refreshAcpConversationBackends,
  resetAcpSessionManagerForTests,
  resetPluginStateStoreForTests,
  renameAcpConversation,
  resolveAcpChatRuntimePaths,
  resolveAcpConversationPermission,
  sendAcpConversationPrompt,
  setAcpConnectionAdapterFactoryForTests,
  setAcpConversationAutoApprovePermissions,
  setAcpConversationChatDisplayMode,
  setAcpConversationModel,
  setAcpConversationMode,
  setAcpConversationReasoningEffort,
  setActiveAcpBackend,
  setActiveAcpConversation,
  setAssistantStreamingRenderEnabled,
  setAssistantTranscriptPaginationVirtualizationEnabled,
  shouldPublishAcpChatWorkspaceChange,
  shutdownAcpSessionManager,
  startNewAcpConversation,
  subscribeAcpChatPanelSnapshots,
  subscribeAcpConversationSnapshots,
  subscribeAcpFrontendSnapshots,
  toggleAcpConversationStatusDetails,
  waitForAcpConversationSnapshot,
  waitForAcpConversationUiSnapshot,
  writeRegistrySkill,
  type AcpChatPanelSnapshotChange,
  type AcpConnectionAdapterFactoryArgs,
  type AcpPermissionOption,
  type AcpSessionConfigOption,
} from "../helpers/acpSessionManagerHarness";
import {
  enqueueAcpChatTranscriptEvent,
  readAcpChatTranscriptPage,
} from "../../src/modules/acp/chat/acpConversationTranscriptStore";
import { saveAcpConversationState } from "../../src/modules/acp/chat/acpConversationStore";
import { setAssistantExecutionDisplayMode } from "../../src/modules/assistant/publication/assistantExecutionDisplayPolicy";
import { materializeHostBridgePluginSkillBundle } from "../../src/modules/hostBridge/cli/hostBridgePluginSkillBundle";
import { getRuntimePersistencePaths } from "../../src/modules/runtimePersistence";

const ACP_CHAT_INJECTED_SKILL_BODIES = new Map([
  [
    "zotero-bridge-cli",
    "# User Zotero Bridge CLI\n\nUSER ZOTERO BRIDGE OVERRIDE",
  ],
  [
    "literature-search-ingest",
    "# User Literature Search Ingest\n\nUSER LSI OVERRIDE",
  ],
  [
    "literature-metadata-search",
    "# User Literature Metadata Search\n\nUSER LMS OVERRIDE",
  ],
  ["zotero-library-agent", "# User Zotero Library Agent"],
  ["zotero-library-curation", "# User Zotero Library Curation"],
  ["zotero-library-query", "# User Zotero Library Query"],
  ["zotero-literature-acquisition", "# User Zotero Literature Acquisition"],
  ["zotero-literature-analysis", "# User Zotero Literature Analysis"],
  ["zotero-research-synthesis", "# User Zotero Research Synthesis"],
]);

describe("acp session manager", function () {
  const harness = installAcpSessionManagerTestHooks();
  const useScriptedPrompt = (
    script: (
      adapter: FakeAcpConnectionAdapter,
      args: { sessionId: string; message: string },
    ) => Promise<{ stopReason: string }>,
  ) => {
    setAcpConnectionAdapterFactoryForTests(async (factoryArgs) => {
      const adapter = new FakeAcpConnectionAdapter();
      adapter.semanticTraceContext = factoryArgs.semanticTraceContext;
      adapter.prompt = async (args) => {
        adapter.prompts.push(args.message);
        return script(adapter, args);
      };
      harness.lastAdapter = adapter;
      harness.lastFactoryArgs = factoryArgs;
      harness.adapters.add(adapter);
      return adapter;
    });
  };

  it("initializes empty ACP Chat counters and promotes legacy counters at the next prompt", async function () {
    await startNewAcpConversation();
    const emptyPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    assert.equal((emptyPanel.messageCounts as any)?.completeness, "complete");
    assert.deepEqual((emptyPanel.messageCounts as any)?.current, {
      assistant: 0,
      thought: 0,
      tool: 0,
    });
    assert.deepEqual((emptyPanel.messageCounts as any)?.cumulative, {
      assistant: 0,
      thought: 0,
      tool: 0,
    });

    await sendAcpConversationPrompt({ message: "legacy count baseline" });
    const conversationId = getAcpConversationSnapshot().conversationId;
    const legacy = loadAcpConversationState(
      ACP_OPENCODE_BACKEND_ID,
      conversationId,
    ).snapshot;
    legacy.messageCounts = undefined;
    saveAcpConversationState(legacy);

    resetAcpSessionManagerForTests();
    await setActiveAcpConversation({
      backendId: ACP_OPENCODE_BACKEND_ID,
      conversationId,
    });
    assert.equal(getAcpConversationSnapshot().conversationId, conversationId);
    assert.equal(
      (getAcpConversationSnapshot().messageCounts as any)?.completeness,
      "unavailable",
    );
    await sendAcpConversationPrompt({ message: "first observed epoch" });
    const promoted = getAcpConversationSnapshot().messageCounts as any;
    assert.equal(promoted?.completeness, "complete");
    assert.deepEqual(promoted?.current, promoted?.cumulative);
    const promotedPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    assert.equal(
      (promotedPanel.messageCounts as any)?.completeness,
      "complete",
    );

    const persisted = loadAcpConversationState(
      ACP_OPENCODE_BACKEND_ID,
      conversationId,
    ).snapshot.messageCounts as any;
    assert.equal(persisted?.completeness, "complete");
    assert.deepEqual(persisted?.current, persisted?.cumulative);

    resetAcpSessionManagerForTests();
    await setActiveAcpConversation({
      backendId: ACP_OPENCODE_BACKEND_ID,
      conversationId,
    });
    const restored = getAcpConversationSnapshot().messageCounts as any;
    assert.equal(restored?.completeness, "complete");
    assert.deepEqual(restored?.cumulative, persisted?.cumulative);
  });

  it("persists only user and final assistant content for a silent prompt", async function () {
    setAssistantExecutionDisplayMode("silent");
    await sendAcpConversationPrompt({ message: "silent result" });

    const items = await readActiveTranscriptItems();
    assert.deepEqual(
      items.map((entry) => entry.kind),
      ["message", "message"],
    );
    assert.equal((items[1] as { text?: string }).text, "Echo: silent result");
    const panel = await prepareAcpChatPanelSnapshot({ target: "library" });
    assert.equal(panel.executionDisplayMode, "silent");
    assert.deepEqual((panel.messageCounts as any)?.current, {
      assistant: 1,
      thought: 1,
      tool: 1,
    });
    assert.isFalse((panel.messageCounts as any)?.active);
  });

  it("persists only the final silent assistant segment across semantic boundaries", async function () {
    useScriptedPrompt(async (adapter, args) => {
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "discarded" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: { sessionUpdate: "usage_update", used: 1, size: 10 },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: " continuation" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: { sessionUpdate: "tool_call", toolCallId: "tool-1" },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "kept" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: { sessionUpdate: "tool_call_update", toolCallId: "tool-1" },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: " final" },
        },
      });
      return { stopReason: "end_turn" };
    });
    setAssistantExecutionDisplayMode("silent");

    await sendAcpConversationPrompt({ message: "segmented silent result" });

    const assistant = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.deepEqual(
      assistant.map((entry) => entry.text),
      ["kept final"],
    );
    assert.equal(assistant[0]?.state, "complete");
  });

  it("preserves the silent assistant candidate on prompt error", async function () {
    useScriptedPrompt(async (adapter, args) => {
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "partial result" },
        },
      });
      throw new Error("scripted prompt failure");
    });
    setAssistantExecutionDisplayMode("silent");

    let thrown: unknown;
    try {
      await sendAcpConversationPrompt({ message: "failing silent result" });
    } catch (error) {
      thrown = error;
    }

    assert.instanceOf(thrown, Error);
    const assistant = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.deepEqual(
      assistant.map((entry) => entry.text),
      ["partial result"],
    );
    assert.equal(assistant[0]?.state, "error");
  });

  it("starts a fresh silent terminal segment after a live mode transition", async function () {
    let releasePrompt: (() => void) | undefined;
    let markPromptReady: (() => void) | undefined;
    const promptReady = new Promise<void>((resolve) => {
      markPromptReady = resolve;
    });
    useScriptedPrompt(async () => {
      await new Promise<void>((resolve) => {
        releasePrompt = resolve;
        markPromptReady?.();
      });
      return { stopReason: "end_turn" };
    });

    const prompt = sendAcpConversationPrompt({ message: "mode transition" });
    await promptReady;
    const prompting = await waitForAcpConversationSnapshot(
      (snapshot) => snapshot.busy,
    );
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: prompting.sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "visible before" },
      },
    });
    setAssistantExecutionDisplayMode("silent");
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: prompting.sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "silent after" },
      },
    });
    releasePrompt?.();
    await prompt;

    const assistant = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.deepEqual(
      assistant.map((entry) => entry.text),
      ["visible before", "silent after"],
    );
  });

  it("seals visible history and never backfills content across silent transitions", async function () {
    await connectAcpConversation();
    const sessionId = getAcpConversationSnapshot().sessionId;
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "visible before" },
      },
    });

    setAssistantExecutionDisplayMode("silent");
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "omitted" },
      },
    });
    setAssistantExecutionDisplayMode("live");
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "visible after" },
      },
    });

    const messages = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.deepEqual(
      messages.map((entry) => (entry as { text?: string }).text),
      ["visible before", "visible after"],
    );
    assert.equal((messages[0] as { state?: string }).state, "complete");
  });

  it("flushes only the requested conversation transcript owner", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-chat-owner-"));
    const first = path.join(root, "first");
    const second = path.join(root, "second");
    try {
      for (const [storageDir, itemId] of [
        [first, "first-item"],
        [second, "second-item"],
      ] as const) {
        enqueueAcpChatTranscriptEvent({
          conversationStorageDir: storageDir,
          op: "upsert_item",
          itemId,
          item: {
            id: itemId,
            kind: "message",
            role: "assistant",
            text: itemId,
            state: "complete",
            createdAt: new Date(0).toISOString(),
          },
        });
      }

      const firstPage = await readAcpChatTranscriptPage({
        conversationStorageDir: first,
      });
      assert.deepEqual(
        firstPage.items.map((item) => item.id),
        ["first-item"],
      );
      let secondExists = true;
      try {
        await fs.access(path.join(second, "transcript.jsonl"));
      } catch {
        secondExists = false;
      }
      assert.isFalse(secondExists);

      const secondPage = await readAcpChatTranscriptPage({
        conversationStorageDir: second,
      });
      assert.deepEqual(
        secondPage.items.map((item) => item.id),
        ["second-item"],
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("upserts tool calls by id and does not roll completed back to pending", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "completed",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "pending",
      },
    });

    const toolItems = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "tool_call" && entry.toolCallId === "tool-1",
    );
    assert.lengthOf(toolItems, 1);
    assert.deepInclude(toolItems[0], {
      title: "Inspect notes",
      state: "completed",
    });
  });

  it("keeps distinct tool call ids as separate transcript items", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "pending",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "completed",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-2",
        title: "Read metadata",
        kind: "read",
        status: "pending",
      },
    });

    const toolItems = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "tool_call",
    );
    assert.lengthOf(toolItems, 2);
    assert.sameMembers(
      toolItems.map((entry) => entry.toolCallId),
      ["tool-1", "tool-2"],
    );
    assert.deepInclude(
      toolItems.find((entry) => entry.toolCallId === "tool-1") || {},
      {
        state: "completed",
      },
    );
  });

  it("projects ACP tool display fields without deriving compatibility summary", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-normalized",
        name: "read_file",
        title: "Reading configuration",
        kind: "read",
        status: "pending",
        rawInput: {
          path: "config.json",
          limit: 20,
        },
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-normalized",
        status: "completed",
        content: [
          {
            type: "content",
            content: { type: "text", text: "Finished" },
          },
        ],
      },
    });

    const toolItem = (await readActiveTranscriptItems()).find(
      (entry) =>
        entry.kind === "tool_call" && entry.toolCallId === "tool-normalized",
    );
    assert.equal(toolItem?.toolName, "read_file");
    assert.equal(toolItem?.title, "Reading configuration");
    assert.equal(toolItem?.toolKind, "read");
    assert.equal(toolItem?.inputSummary, '{"path":"config.json","limit":20}');
    assert.equal(toolItem?.resultSummary, "Finished");
    assert.equal(toolItem?.summary, undefined);
    assert.equal(toolItem?.state, "completed");
  });

  it("starts a new assistant message when a tool region appears between chunks", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: "First assistant region.",
        },
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-boundary",
        title: "Inspect boundary",
        kind: "read",
        status: "pending",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: "Second assistant region.",
        },
      },
    });

    const assistantItems = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.lengthOf(assistantItems, 2);
    assert.deepEqual(
      assistantItems.map((entry) => entry.text),
      ["First assistant region.", "Second assistant region."],
    );
  });

  it("coalesces ACP Chat assistant message chunks across tool_call_update side-channels", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: "I'll read the batch file",
        },
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-side-channel",
        title: "Read",
        kind: "read",
        status: "completed",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-side-channel",
        title: "Read",
        kind: "read",
        status: "completed",
        output: "done",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: " first.",
        },
      },
    });

    const transcript = await readActiveTranscriptItems();
    const assistantItems = transcript.filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.lengthOf(assistantItems, 1);
    assert.equal(assistantItems[0].text, "I'll read the batch file first.");
    assert.isTrue(
      transcript.some(
        (entry) =>
          entry.kind === "tool_call" &&
          entry.toolCallId === "tool-side-channel",
      ),
    );
  });

  it("keeps streaming text out of snapshots while appending transcript chunks", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "First " },
      },
    });
    assert.lengthOf(getAcpConversationSnapshot().items, 0);
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "second" },
      },
    });

    const snapshot = getAcpConversationSnapshot();
    const assistantItems = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.lengthOf(snapshot.items, 0);
    assert.isAtLeast(snapshot.transcriptRevision, 2);
    assert.lengthOf(assistantItems, 1);
    assert.equal(assistantItems[0].text, "First second");
  });

  it("starts a new thought when assistant output appears between thought chunks", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_thought_chunk",
        content: {
          type: "text",
          text: "First thought region.",
        },
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: "Visible assistant output.",
        },
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_thought_chunk",
        content: {
          type: "text",
          text: "Second thought region.",
        },
      },
    });

    const thoughtItems = (await readActiveTranscriptItems()).filter(
      (entry) => entry.kind === "thought",
    );
    assert.lengthOf(thoughtItems, 2);
    assert.deepEqual(
      thoughtItems.map((entry) => entry.text),
      ["First thought region.", "Second thought region."],
    );
  });

  it("keeps same-id tool updates as one region without adding duplicates", async function () {
    await connectAcpConversation();

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "pending",
      },
    });
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-1",
        title: "Inspect notes",
        kind: "read",
        status: "completed",
      },
    });

    const snapshot = getAcpConversationSnapshot();
    const items = await readActiveTranscriptItems();
    const toolItems = items.filter((entry) => entry.kind === "tool_call");
    assert.lengthOf(toolItems, 1);
    assert.equal(items[items.length - 1]?.id, toolItems[0]?.id);
    assert.deepInclude(toolItems[0], {
      toolCallId: "tool-1",
      state: "completed",
    });
  });

  it("omits Zotero MCP guidance from default ACP prompts without leaking raw host context", function () {
    const promptText = buildAcpPromptTextForTests("Inspect Zotero", {
      target: "library",
      libraryId: "1",
      selectionEmpty: false,
      currentItem: {
        key: "ITEMKEY",
        title: "Private Item Title",
      },
    });

    assert.include(promptText, "Inspect Zotero");
    assert.notInclude(promptText, "[Zotero MCP tool usage]");
    assert.notInclude(promptText, 'MCP server named "zotero"');
    assert.notInclude(promptText, "get_current_view");
    assert.notInclude(promptText, "search_items");
    assert.notInclude(promptText, "zotero.get_current_view");
    assert.notInclude(promptText, "zotero.search_items");
    assert.notInclude(
      promptText,
      "Never write directly to Zotero's SQLite database",
    );
    assert.notInclude(promptText, "[Zotero host context]");
    assert.notInclude(promptText, "Private Item Title");
    assert.notInclude(promptText, '"selectionEmpty"');
  });

  it("keeps Zotero MCP guidance available for explicit compatibility prompts", function () {
    const promptText = buildAcpPromptTextForTests("Inspect Zotero", undefined, {
      mcpCompatibilityMode: "explicit_descriptor_injection",
    });

    assert.include(promptText, "[Zotero MCP tool usage]");
    assert.include(promptText, 'MCP server named "zotero"');
    assert.include(promptText, "get_current_view");
    assert.include(promptText, "search_items");
    assert.include(
      promptText,
      "Never write directly to Zotero's SQLite database",
    );
  });

  it("creates an ACP session on demand, merges streamed assistant chunks, and persists transcript state", async function () {
    this.timeout(30_000);
    const dataDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-data-"),
    );
    const userSkillRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-chat-skills-"),
    );
    const previousSkillDir = Zotero.Prefs.get(
      `${config.prefsPrefix}.skillDir`,
      true,
    );
    (
      Zotero as typeof Zotero & { DataDirectory?: { dir?: string } }
    ).DataDirectory = {
      dir: dataDirectory,
    };
    try {
      Zotero.Prefs.set(`${config.prefsPrefix}.skillDir`, userSkillRoot, true);
      const materialized = await materializeHostBridgePluginSkillBundle();
      assert.isTrue(materialized.ok);
      for (const [skillId, body] of ACP_CHAT_INJECTED_SKILL_BODIES) {
        await writeRegistrySkill({
          root: userSkillRoot,
          skillId,
          body,
        });
      }
      const chatWorkspaceDir = resolveAcpChatRuntimePaths(
        ACP_OPENCODE_BACKEND_ID,
      ).agentWorkspaceDir;
      for (const relativeRoot of [
        ".codex/skills",
        ".claude/skills",
        ".gemini/skills",
      ]) {
        const skillDir = path.join(
          chatWorkspaceDir,
          ...relativeRoot.split("/"),
          "zotero-bridge-cli",
        );
        await fs.mkdir(skillDir, { recursive: true });
        await fs.writeFile(
          path.join(skillDir, "SKILL.md"),
          relativeRoot === ".claude/skills"
            ? "# Zotero Bridge CLI\n\nHistorical Host Bridge 0.3.0 materialization"
            : `stale ${relativeRoot}`,
          "utf8",
        );
      }
      const legacyAgentsBridgeSkill = path.join(
        chatWorkspaceDir,
        ".agents",
        "skills",
        "zotero-bridge-cli",
      );
      await fs.mkdir(legacyAgentsBridgeSkill, { recursive: true });
      await fs.writeFile(
        path.join(legacyAgentsBridgeSkill, "SKILL.md"),
        "# Zotero Bridge CLI\n\nHistorical managed copy without a receipt",
        "utf8",
      );
      const customActiveAgentsSkill = path.join(
        chatWorkspaceDir,
        ".agents",
        "skills",
        "zotero-library-query",
      );
      await fs.mkdir(customActiveAgentsSkill, { recursive: true });
      await fs.writeFile(
        path.join(customActiveAgentsSkill, "SKILL.md"),
        "User-owned active-root skill",
        "utf8",
      );
      const customClaudeSkill = path.join(
        chatWorkspaceDir,
        ".claude",
        "skills",
        "custom-user-skill",
      );
      await fs.mkdir(customClaudeSkill, { recursive: true });
      await fs.writeFile(
        path.join(customClaudeSkill, "SKILL.md"),
        "User-authored skill",
        "utf8",
      );
      const customReservedClaudeSkill = path.join(
        chatWorkspaceDir,
        ".claude",
        "skills",
        "zotero-library-query",
      );
      await fs.mkdir(customReservedClaudeSkill, { recursive: true });
      await fs.mkdir(path.join(chatWorkspaceDir, ".opencode", "skills"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(customReservedClaudeSkill, "SKILL.md"),
        "User-owned reserved-name Skill",
        "utf8",
      );
      const injectionManifestPath = path.join(
        getRuntimePersistencePaths().acpChatRoot,
        "injected-skills-manifest.json",
      );
      await fs.mkdir(path.dirname(injectionManifestPath), { recursive: true });
      await fs.writeFile(
        injectionManifestPath,
        JSON.stringify({
          schema: "zotero-agents.acp-chat-injected-skills.v1",
          targets: [
            ".agents/skills",
            ".codex/skills",
            ".claude/skills",
            ".gemini/skills",
          ].map((relativeRoot) => ({
            relativeRoot,
            skillId: "zotero-bridge-cli",
          })),
        }),
        "utf8",
      );
      await fs.mkdir(chatWorkspaceDir, { recursive: true });
      await fs.writeFile(
        path.join(chatWorkspaceDir, "AGENTS.md"),
        "# User workspace notes\n\nKeep this user-authored instruction.",
        "utf8",
      );

      await sendAcpConversationPrompt({
        message: "Hello ACP",
        hostContext: {
          target: "library",
          selectionEmpty: true,
        },
      });

      const snapshot = getAcpConversationSnapshot();
      assert.equal(snapshot.backendId, ACP_OPENCODE_BACKEND_ID);
      assert.equal(snapshot.status, "connected");
      assert.equal(snapshot.commandLabel, "npx -y opencode-ai@latest acp");
      assert.equal(snapshot.commandLine, "npx -y opencode-ai@latest acp");
      assert.equal(snapshot.agentLabel, "OpenCode");
      assert.equal(snapshot.agentVersion, "1.2.3");
      const expectedStoragePaths = resolveAcpChatRuntimePaths(
        ACP_OPENCODE_BACKEND_ID,
        snapshot.conversationId,
      );
      assert.equal(
        snapshot.agentWorkspaceDir,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(
        snapshot.conversationStorageDir,
        expectedStoragePaths.conversationStorageDir,
      );
      assert.equal(snapshot.sessionCwd, expectedStoragePaths.agentWorkspaceDir);
      assert.equal(
        snapshot.workspaceDir,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(snapshot.lastLifecycleEvent, "prompt_finished");
      assert.equal(snapshot.sessionId, "session-1");
      assert.equal(snapshot.remoteSessionId, "session-1");
      assert.equal(snapshot.sessionTitle, "OpenCode session");
      assert.equal(snapshot.sessionUpdatedAt, "2026-04-22T01:23:45.000Z");
      assert.equal(snapshot.lastStopReason, "end_turn");
      assert.deepEqual(snapshot.currentMode, {
        id: "code",
        label: "Code",
        description: "Act directly",
      });
      assert.deepEqual(snapshot.currentModel, {
        id: "gpt-5.4",
        label: "GPT-5.4",
        description: "Default model",
      });
      assert.lengthOf(snapshot.availableCommands, 1);
      assert.deepEqual(snapshot.usage, {
        used: 1200,
        size: 8000,
      });
      const transcriptItems = await readActiveTranscriptItems();
      assert.isAtLeast(transcriptItems.length, 5);
      assert.deepInclude(
        transcriptItems.find(
          (entry) => entry.kind === "message" && entry.role === "user",
        ) || {},
        {
          role: "user",
          text: "Hello ACP",
        },
      );
      assert.deepInclude(
        transcriptItems.find((entry) => entry.kind === "thought") || {},
        {
          text: "Checking the workspace and planning the next step.",
        },
      );
      assert.deepInclude(
        transcriptItems.find((entry) => entry.kind === "tool_call") || {},
        {
          title: "Inspect notes",
          state: "completed",
        },
      );
      const plan = transcriptItems.find((entry) => entry.kind === "plan") as
        | { entries?: Array<{ status?: string }> }
        | undefined;
      assert.deepEqual(
        plan?.entries?.map((entry) => entry.status),
        ["completed", "skipped"],
      );
      assert.deepInclude(
        transcriptItems.find(
          (entry) => entry.kind === "message" && entry.role === "assistant",
        ) || {},
        {
          role: "assistant",
          text: "Echo: Hello ACP",
        },
      );
      assert.isAtLeast(snapshot.diagnostics.length, 4);
      assert.isOk(harness.lastAdapter);
      assert.isOk(harness.lastFactoryArgs);
      assert.equal(harness.lastAdapter?.initializeCalls, 1);
      assert.deepEqual(harness.lastAdapter?.sessionIds, ["session-1"]);
      assert.equal(harness.lastAdapter?.prompts.length, 1);
      assert.include(harness.lastAdapter?.prompts[0] || "", "Hello ACP");
      assert.include(
        harness.lastAdapter?.prompts[0] || "",
        "[Zotero Agents ACP Chat startup context]",
      );
      assert.include(
        harness.lastAdapter?.prompts[0] || "",
        "zotero-bridge-cli",
      );
      assert.include(harness.lastAdapter?.prompts[0] || "", "AGENTS.md");
      assert.notInclude(
        harness.lastAdapter?.prompts[0] || "",
        "[Zotero Host Bridge CLI]",
      );
      const expectedSkillRootSuffixes = [
        [".agents", "skills"],
        [".opencode", "skills"],
      ];
      for (const rootSuffix of expectedSkillRootSuffixes) {
        const root = joinPath(
          expectedStoragePaths.agentWorkspaceDir,
          ...rootSuffix,
        );
        const chatWrapperSkill = await fs.readFile(
          joinPath(root, "zotero-bridge-cli", "SKILL.md"),
          "utf8",
        );
        assert.include(chatWrapperSkill, "# Zotero Bridge CLI");
        assert.notInclude(chatWrapperSkill, "USER ZOTERO BRIDGE OVERRIDE");
        assert.notInclude(chatWrapperSkill, "OLD CLAUDE COPY");
        const literatureSearchIngestSkill = await fs.readFile(
          joinPath(root, "literature-search-ingest", "SKILL.md"),
          "utf8",
        );
        assert.include(literatureSearchIngestSkill, "USER LSI OVERRIDE");
        const literatureMetadataSearchSkill = await fs.readFile(
          joinPath(root, "literature-metadata-search", "SKILL.md"),
          "utf8",
        );
        assert.include(literatureMetadataSearchSkill, "USER LMS OVERRIDE");
      }
      assert.isFalse(
        await fs
          .stat(
            joinPath(
              expectedStoragePaths.agentWorkspaceDir,
              ".claude",
              "skills",
              "zotero-bridge-cli",
            ),
          )
          .then(
            () => true,
            () => false,
          ),
      );
      for (const relativeRoot of [
        ".codex/skills",
        ".claude/skills",
        ".gemini/skills",
      ]) {
        assert.isFalse(
          await fs
            .stat(
              path.join(
                chatWorkspaceDir,
                ...relativeRoot.split("/"),
                "zotero-bridge-cli",
              ),
            )
            .then(
              () => true,
              () => false,
            ),
          `${relativeRoot} stale managed copy should be pruned`,
        );
      }
      assert.equal(
        await fs.readFile(path.join(customClaudeSkill, "SKILL.md"), "utf8"),
        "User-authored skill",
      );
      assert.equal(
        await fs.readFile(
          path.join(customReservedClaudeSkill, "SKILL.md"),
          "utf8",
        ),
        "User-owned reserved-name Skill",
      );
      assert.equal(
        await fs.readFile(
          path.join(customActiveAgentsSkill, "SKILL.md"),
          "utf8",
        ),
        "User-owned active-root skill",
      );
      const chatWorkspaceInstructions = await fs.readFile(
        joinPath(expectedStoragePaths.agentWorkspaceDir, "AGENTS.md"),
        "utf8",
      );
      assert.include(
        chatWorkspaceInstructions,
        "<!-- zotero-agents:acp-chat-workspace:start -->",
      );
      assert.include(chatWorkspaceInstructions, "shared ACP Chat workspace");
      assert.include(chatWorkspaceInstructions, "outside this workspace");
      assert.include(
        chatWorkspaceInstructions,
        "Keep this user-authored instruction.",
      );
      const injectedSkillsManifest = JSON.parse(
        await fs.readFile(
          path.join(
            expectedStoragePaths.agentWorkspaceDir,
            "..",
            "injected-skills-manifest.json",
          ),
          "utf8",
        ),
      ) as {
        schema?: string;
        targets?: Array<{ relativeRoot?: string; skillId?: string }>;
      };
      assert.equal(
        injectedSkillsManifest.schema,
        "zotero-agents.acp-chat-injected-skills.v1",
      );
      assert.sameMembers(
        Array.from(
          new Set(
            (injectedSkillsManifest.targets || []).map(
              (entry) => entry.relativeRoot,
            ),
          ),
        ),
        [".agents/skills", ".opencode/skills"],
      );
      assert.isFalse(
        (injectedSkillsManifest.targets || []).some(
          (entry) =>
            entry.relativeRoot === ".agents/skills" &&
            entry.skillId === "zotero-library-query",
        ),
      );
      const injectedSkillsUnavailable = snapshot.diagnostics.find(
        (entry) => entry.kind === "acp_chat_injected_skills_unavailable",
      ) as
        | {
            raw?: {
              expectedTargetCount?: number;
              materializedTargetCount?: number;
              failedTargets?: Array<{
                relativeRoot?: string;
                skillId?: string;
              }>;
            };
          }
        | undefined;
      assert.isOk(injectedSkillsUnavailable);
      assert.equal(injectedSkillsUnavailable?.raw?.expectedTargetCount, 18);
      assert.equal(injectedSkillsUnavailable?.raw?.materializedTargetCount, 17);
      assert.lengthOf(injectedSkillsUnavailable?.raw?.failedTargets || [], 1);
      assert.isString(
        harness.lastFactoryArgs?.backend.env?.ZOTERO_BRIDGE_PROFILE,
      );
      assert.include(
        harness.lastFactoryArgs?.backend.env?.ZOTERO_BRIDGE_PROFILE || "",
        ".zotero-bridge",
      );
      assert.deepEqual(
        JSON.parse(
          harness.lastFactoryArgs?.backend.env?.ZOTERO_BRIDGE_SCOPE || "{}",
        ),
        {
          kind: "acp-chat",
          requestId: snapshot.conversationId,
          runId: snapshot.conversationId,
        },
      );
      assert.equal(
        harness.lastFactoryArgs?.agentWorkspaceDir,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(
        harness.lastFactoryArgs?.sessionCwd,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(
        harness.lastFactoryArgs?.workspaceDir,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(
        harness.lastFactoryArgs?.runtimeDir,
        expectedStoragePaths.runtimeDir,
      );

      const persisted = loadAcpConversationState(ACP_OPENCODE_BACKEND_ID);
      assert.equal(persisted.snapshot.sessionId, "");
      assert.equal(persisted.snapshot.remoteSessionId, "session-1");
      assert.equal(
        persisted.snapshot.commandLabel,
        "npx -y opencode-ai@latest acp",
      );
      assert.equal(
        persisted.snapshot.commandLine,
        "npx -y opencode-ai@latest acp",
      );
      assert.equal(persisted.snapshot.agentLabel, "OpenCode");
      assert.equal(persisted.snapshot.currentMode?.id, "code");
      assert.equal(persisted.snapshot.currentModel?.id, "gpt-5.4");
      assert.equal(persisted.snapshot.lastStopReason, "end_turn");
      assert.equal(
        persisted.snapshot.agentWorkspaceDir,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.equal(
        persisted.snapshot.conversationStorageDir,
        expectedStoragePaths.conversationStorageDir,
      );
      assert.equal(
        persisted.snapshot.sessionCwd,
        expectedStoragePaths.agentWorkspaceDir,
      );
      assert.isAtLeast(persisted.snapshot.transcriptItemCount, 5);
      const persistedItems = await readTranscriptItemsForConversation(
        snapshot.conversationId,
      );
      assert.equal(
        persistedItems.find(
          (entry) => entry.kind === "message" && entry.role === "assistant",
        )?.text,
        "Echo: Hello ACP",
      );
    } finally {
      await shutdownAcpSessionManager();
      if (typeof previousSkillDir === "undefined") {
        Zotero.Prefs.clear(`${config.prefsPrefix}.skillDir`, true);
      } else {
        Zotero.Prefs.set(
          `${config.prefsPrefix}.skillDir`,
          previousSkillDir,
          true,
        );
      }
      await fs.rm(dataDirectory, {
        recursive: true,
        force: true,
        maxRetries: 5,
      });
      await fs.rm(userSkillRoot, { recursive: true, force: true });
    }
  });

  it("does not report injected skills ready when the registry is incomplete", async function () {
    const dataDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-incomplete-skills-data-"),
    );
    const userSkillRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-incomplete-skills-"),
    );
    const previousSkillDir = Zotero.Prefs.get(
      `${config.prefsPrefix}.skillDir`,
      true,
    );
    (
      Zotero as typeof Zotero & { DataDirectory?: { dir?: string } }
    ).DataDirectory = {
      dir: dataDirectory,
    };

    try {
      Zotero.Prefs.set(`${config.prefsPrefix}.skillDir`, userSkillRoot, true);
      await writeRegistrySkill({
        root: userSkillRoot,
        skillId: "zotero-bridge-cli",
        body: "# User Zotero Bridge CLI",
      });

      await connectAcpConversation();

      const snapshot = getAcpConversationSnapshot();
      const unavailable = snapshot.diagnostics.find(
        (entry) => entry.kind === "acp_chat_injected_skills_unavailable",
      ) as
        | {
            raw?: {
              expectedTargetCount?: number;
              materializedTargetCount?: number;
              missingSkillIds?: string[];
              failedTargets?: unknown[];
            };
          }
        | undefined;
      assert.isOk(unavailable);
      assert.isUndefined(
        snapshot.diagnostics.find(
          (entry) => entry.kind === "acp_chat_injected_skills_ready",
        ),
      );
      assert.equal(unavailable?.raw?.expectedTargetCount, 18);
      assert.equal(unavailable?.raw?.materializedTargetCount, 0);
      assert.lengthOf(unavailable?.raw?.missingSkillIds || [], 9);
      assert.deepEqual(unavailable?.raw?.failedTargets, []);
      assert.isOk(harness.lastAdapter);
    } finally {
      await shutdownAcpSessionManager();
      if (typeof previousSkillDir === "undefined") {
        Zotero.Prefs.clear(`${config.prefsPrefix}.skillDir`, true);
      } else {
        Zotero.Prefs.set(
          `${config.prefsPrefix}.skillDir`,
          previousSkillDir,
          true,
        );
      }
      await fs.rm(dataDirectory, { recursive: true, force: true });
      await fs.rm(userSkillRoot, { recursive: true, force: true });
    }
  });

  it("does not report injected skills ready when one target copy fails", async function () {
    this.timeout(30_000);
    const dataDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-failed-skill-copy-data-"),
    );
    const userSkillRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-failed-skill-copy-"),
    );
    const previousSkillDir = Zotero.Prefs.get(
      `${config.prefsPrefix}.skillDir`,
      true,
    );
    const runtime = globalThis as typeof globalThis & {
      IOUtils?: Record<string, unknown>;
    };
    const previousIOUtils = runtime.IOUtils;
    (
      Zotero as typeof Zotero & { DataDirectory?: { dir?: string } }
    ).DataDirectory = {
      dir: dataDirectory,
    };

    try {
      Zotero.Prefs.set(`${config.prefsPrefix}.skillDir`, userSkillRoot, true);
      const materialized = await materializeHostBridgePluginSkillBundle();
      assert.isTrue(materialized.ok, JSON.stringify(materialized));
      for (const [skillId, body] of ACP_CHAT_INJECTED_SKILL_BODIES) {
        await writeRegistrySkill({
          root: userSkillRoot,
          skillId,
          body,
        });
      }
      runtime.IOUtils = {
        ...previousIOUtils,
        copy: async (sourcePath: string, targetPath: string) => {
          const portableSource = sourcePath.replace(/\\/g, "/");
          const portableTarget = targetPath.replace(/\\/g, "/");
          if (
            portableSource.endsWith("/zotero-research-synthesis/SKILL.md") &&
            portableTarget.includes("/.opencode/skills/")
          ) {
            throw new Error("simulated target copy failure");
          }
          await fs.copyFile(sourcePath, targetPath);
        },
      };

      await connectAcpConversation();

      const snapshot = getAcpConversationSnapshot();
      const unavailable = snapshot.diagnostics.find(
        (entry) => entry.kind === "acp_chat_injected_skills_unavailable",
      ) as
        | {
            raw?: {
              expectedTargetCount?: number;
              materializedTargetCount?: number;
              missingSkillIds?: string[];
              failedTargets?: Array<{
                relativeRoot?: string;
                skillId?: string;
              }>;
            };
          }
        | undefined;
      assert.isOk(unavailable);
      assert.isUndefined(
        snapshot.diagnostics.find(
          (entry) => entry.kind === "acp_chat_injected_skills_ready",
        ),
      );
      assert.equal(unavailable?.raw?.expectedTargetCount, 18);
      assert.equal(unavailable?.raw?.materializedTargetCount, 17);
      assert.deepEqual(unavailable?.raw?.missingSkillIds, []);
      assert.deepInclude(unavailable?.raw?.failedTargets?.[0] || {}, {
        relativeRoot: ".opencode/skills",
        skillId: "zotero-research-synthesis",
      });
      assert.lengthOf(unavailable?.raw?.failedTargets || [], 1);
      assert.isOk(harness.lastAdapter);
    } finally {
      runtime.IOUtils = previousIOUtils;
      await shutdownAcpSessionManager();
      if (typeof previousSkillDir === "undefined") {
        Zotero.Prefs.clear(`${config.prefsPrefix}.skillDir`, true);
      } else {
        Zotero.Prefs.set(
          `${config.prefsPrefix}.skillDir`,
          previousSkillDir,
          true,
        );
      }
      await fs.rm(dataDirectory, { recursive: true, force: true });
      await fs.rm(userSkillRoot, { recursive: true, force: true });
    }
  });

  it("refreshes only the managed ACP Chat AGENTS block and skips malformed markers", async function () {
    const dataDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-acp-agents-"),
    );
    (
      Zotero as typeof Zotero & { DataDirectory?: { dir?: string } }
    ).DataDirectory = {
      dir: dataDirectory,
    };
    try {
      const workspaceDir = resolveAcpChatRuntimePaths(
        ACP_OPENCODE_BACKEND_ID,
      ).agentWorkspaceDir;
      await fs.mkdir(workspaceDir, { recursive: true });
      const agentsPath = path.join(workspaceDir, "AGENTS.md");
      await fs.writeFile(
        agentsPath,
        [
          "<!-- zotero-agents:acp-chat-workspace:start -->",
          "OLD MANAGED POLICY",
          "<!-- zotero-agents:acp-chat-workspace:end -->",
          "",
          "Keep this user tail.",
        ].join("\n"),
        "utf8",
      );

      await connectAcpConversation();
      const refreshed = await fs.readFile(agentsPath, "utf8");
      assert.notInclude(refreshed, "OLD MANAGED POLICY");
      assert.include(refreshed, "shared ACP Chat workspace");
      assert.include(refreshed, "Keep this user tail.");

      await disconnectAcpConversation();
      const malformed = [
        "<!-- zotero-agents:acp-chat-workspace:start -->",
        "Do not overwrite this malformed file.",
      ].join("\n");
      await fs.writeFile(agentsPath, malformed, "utf8");
      await connectAcpConversation();

      assert.equal(await fs.readFile(agentsPath, "utf8"), malformed);
      assert.isOk(
        getAcpConversationSnapshot().diagnostics.find(
          (entry) =>
            entry.kind === "acp_chat_workspace_instructions_unavailable",
        ),
      );
      assert.equal(getAcpConversationSnapshot().status, "connected");
    } finally {
      await shutdownAcpSessionManager();
      await fs.rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it("prepends ACP Chat startup preamble only to the first conversation prompt", async function () {
    await sendAcpConversationPrompt({ message: "First startup prompt" });
    await sendAcpConversationPrompt({ message: "Second ordinary prompt" });

    assert.lengthOf(harness.lastAdapter?.prompts || [], 2);
    assert.include(
      harness.lastAdapter?.prompts[0] || "",
      "[Zotero Agents ACP Chat startup context]",
    );
    assert.include(harness.lastAdapter?.prompts[0] || "", "ACP Chat assistant");
    assert.include(harness.lastAdapter?.prompts[0] || "", "zotero-bridge-cli");
    assert.include(
      harness.lastAdapter?.prompts[0] || "",
      "First startup prompt",
    );
    assert.notInclude(
      harness.lastAdapter?.prompts[1] || "",
      "[Zotero Agents ACP Chat startup context]",
    );
    assert.include(
      harness.lastAdapter?.prompts[1] || "",
      "Second ordinary prompt",
    );
  });

  it("hydrates a cold selected ACP chat conversation into the foreground snapshot", async function () {
    await sendAcpConversationPrompt({
      message: "Cold hydrate chat transcript",
    });
    const previousConversationId = getAcpConversationSnapshot().conversationId;

    await startNewAcpConversation();
    assert.lengthOf(getAcpConversationUiSnapshot().items, 0);

    await setActiveAcpConversation({ conversationId: previousConversationId });
    const initial = getAcpConversationUiSnapshot();
    assert.equal(initial.conversationId, previousConversationId);

    const ready = await waitForAcpConversationUiSnapshot((snapshot) =>
      snapshot.items.some(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "user" &&
          entry.text === "Cold hydrate chat transcript",
      ),
    );
    assert.isTrue(
      ready.items.some(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "assistant" &&
          entry.text.length > 0,
      ),
    );
  });

  it("keeps the foreground transcript after disconnect and restores it without a cold loading gap", async function () {
    await sendAcpConversationPrompt({
      message: "Disconnect hydrate transcript",
    });
    const firstConversationId = getAcpConversationSnapshot().conversationId;

    await disconnectAcpConversation({ conversationId: firstConversationId });
    const disconnected = getAcpConversationUiSnapshot();
    assert.equal(disconnected.conversationId, firstConversationId);
    assert.equal(disconnected.status, "idle");
    assert.isNotEmpty(disconnected.remoteSessionId);
    const disconnectedControl = await readAcpChatWorkspacePublication({
      owner: createAcpChatWorkspaceOwner(
        getAcpFrontendSnapshot().activeBackendId,
        firstConversationId,
      ),
      publicationKind: "owner-control",
    });
    assert.isFalse(disconnectedControl?.connection.connected);
    assert.isTrue(disconnectedControl?.connection.canConnect);
    assert.isFalse(disconnectedControl?.connection.canDisconnect);
    assert.isTrue(
      disconnected.items.some(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "user" &&
          entry.text === "Disconnect hydrate transcript",
      ),
    );

    await startNewAcpConversation();
    await setActiveAcpConversation({ conversationId: firstConversationId });
    const ready = getAcpConversationUiSnapshot();
    assert.equal(ready.conversationId, firstConversationId);
    assert.isTrue(
      ready.items.some(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "user" &&
          entry.text === "Disconnect hydrate transcript",
      ),
    );
  });

  it("emits typed ACP chat text mutations while preserving the final transcript", async function () {
    setAcpConnectionAdapterFactoryForTests(async () => {
      harness.lastAdapter = new FakeAcpConnectionAdapter();
      harness.lastAdapter.streamingChunkCount = 100;
      return harness.lastAdapter;
    });
    let liveTextMutationCount = 0;
    const unsubscribe = subscribeAcpChatPanelSnapshots((change) => {
      liveTextMutationCount += (change.transcriptEvents || []).filter(
        (event) => event.boundary === "text-continuation",
      ).length;
    });

    await sendAcpConversationPrompt({
      message: "stream many chunks",
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    unsubscribe();

    const assistant = (await readActiveTranscriptItems()).find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.equal(assistant?.text.length, 100);
    assert.isAbove(liveTextMutationCount, 0);
    assert.equal(
      getAcpConversationUiSnapshot().items.find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text.length,
      100,
    );
    assert.equal(
      (await readActiveTranscriptItems()).find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text.length,
      100,
    );
  });

  it("publishes ACP chat first streaming chunks through the selected snapshot", async function () {
    setAcpConnectionAdapterFactoryForTests(async () => {
      harness.lastAdapter = new FakeAcpConnectionAdapter();
      harness.lastAdapter.streamingChunkCount = 2;
      return harness.lastAdapter;
    });
    await sendAcpConversationPrompt({
      message: "stream two chunks",
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const snapshotAssistant = getAcpConversationUiSnapshot().items.find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.equal(snapshotAssistant?.text, "01");
    assert.equal(
      (await readActiveTranscriptItems()).find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text,
      "01",
    );
    assert.lengthOf(getAcpConversationSnapshot().items, 0);
  });

  it("reads ACP chat transcript pages with stable scope metadata", async function () {
    await sendAcpConversationPrompt({
      message: "transcript page scope metadata",
    });

    const snapshot = getAcpConversationSnapshot();
    const page = await readAcpConversationTranscriptPage({
      backendId: snapshot.backendId,
      conversationId: snapshot.conversationId,
      limit: 2,
    });

    assert.equal(page.backendId, snapshot.backendId);
    assert.equal(page.conversationId, snapshot.conversationId);
    assert.equal(
      page.requestId,
      `${snapshot.backendId}\n${snapshot.conversationId}`,
    );
    assert.equal(page.limit, 2);
    assert.equal(page.eventSeq, snapshot.transcriptEventSeq);
    assert.equal(page.transcriptRevision, snapshot.transcriptRevision);
    assert.isAtLeast(page.total, page.items.length);
    assert.isAtLeast(page.items.length, 1);
  });

  it("reads explicit background ACP chat transcript pages without switching active conversation", async function () {
    await sendAcpConversationPrompt({
      message: "background transcript page",
    });
    const backgroundConversationId =
      getAcpConversationSnapshot().conversationId;

    await startNewAcpConversation();
    await sendAcpConversationPrompt({
      message: "active transcript page",
    });
    const activeSnapshot = getAcpConversationSnapshot();
    assert.notEqual(activeSnapshot.conversationId, backgroundConversationId);

    const page = await readAcpConversationTranscriptPage({
      backendId: ACP_OPENCODE_BACKEND_ID,
      conversationId: backgroundConversationId,
      limit: 200,
    });

    assert.equal(page.conversationId, backgroundConversationId);
    assert.equal(
      getAcpConversationSnapshot().conversationId,
      activeSnapshot.conversationId,
    );
    const pageText = page.items
      .map((entry) => ("text" in entry ? entry.text : ""))
      .join("\n");
    assert.include(pageText, "background transcript page");
    assert.notInclude(pageText, "active transcript page");
  });

  it("waits for target ACP chat transcript writes before reading a page", async function () {
    await connectAcpConversation();
    const snapshot = getAcpConversationSnapshot();
    assert.isNotEmpty(snapshot.sessionId);

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId: snapshot.sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: "target pending page flush",
        },
      },
    } as any);

    const page = await readAcpConversationTranscriptPage({
      backendId: snapshot.backendId,
      conversationId: snapshot.conversationId,
      limit: 200,
    });
    const assistant = page.items.find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.include(assistant?.text || "", "target pending page flush");
  });

  it("preserves ACP chat transcript page boundary metadata", async function () {
    await sendAcpConversationPrompt({
      message: "transcript page boundaries",
    });
    const snapshot = getAcpConversationSnapshot();
    const all = await readAcpConversationTranscriptPage({
      backendId: snapshot.backendId,
      conversationId: snapshot.conversationId,
      limit: 200,
    });
    assert.isAtLeast(all.total, 3);

    const tail = await readAcpConversationTranscriptPage({
      backendId: snapshot.backendId,
      conversationId: snapshot.conversationId,
      limit: 2,
    });
    assert.equal(tail.limit, 2);
    assert.equal(tail.total, all.total);
    assert.equal(tail.cursor, Math.max(0, all.total - 2));
    assert.isUndefined(tail.nextCursor);
    assert.equal(tail.prevCursor, Math.max(0, tail.cursor - 2));
    assert.lengthOf(tail.items, Math.min(2, all.total));

    const first = await readAcpConversationTranscriptPage({
      backendId: snapshot.backendId,
      conversationId: snapshot.conversationId,
      cursor: 0,
      limit: 2,
    });
    assert.equal(first.limit, 2);
    assert.equal(first.cursor, 0);
    assert.isUndefined(first.prevCursor);
    assert.equal(first.nextCursor, 2);
    assert.lengthOf(first.items, 2);
  });

  it("returns plan-only ACP chat structural UI snapshots without changing default full reads", async function () {
    await sendAcpConversationPrompt({
      message: "structural snapshot",
    });
    const full = await waitForAcpConversationUiSnapshot(
      (snapshot) =>
        snapshot.items.some((entry) => entry.kind === "plan") &&
        snapshot.items.some(
          (entry) => entry.kind === "message" && entry.role === "assistant",
        ) &&
        snapshot.items.some((entry) => entry.kind === "tool_call"),
    );

    const structural = getAcpConversationUiSnapshot(undefined, undefined, {
      itemMode: "structural",
    });
    assert.isAtLeast(full.items.length, 4);
    assert.isAtLeast(structural.items.length, 1);
    assert.deepEqual(
      structural.items.map((entry) => entry.kind),
      ["plan"],
    );
    assert.equal(structural.transcriptRevision, full.transcriptRevision);
    assert.equal(structural.transcriptItemCount, full.transcriptItemCount);
    assert.equal(structural.transcriptPreview, full.transcriptPreview);

    const frontend = getAcpFrontendSnapshot({ itemMode: "structural" });
    assert.deepEqual(
      frontend.activeSnapshot?.items.map((entry) => entry.kind),
      ["plan"],
    );

    const defaultFull = getAcpConversationUiSnapshot();
    assert.isOk(
      defaultFull.items.find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      ),
    );
    assert.isOk(defaultFull.items.find((entry) => entry.kind === "tool_call"));
  });

  it("keeps ACP chat structural reads plan-only after structural publish with a loaded mirror", async function () {
    await sendAcpConversationPrompt({
      message: "structural publish",
    });
    const full = await waitForAcpConversationUiSnapshot((snapshot) =>
      snapshot.items.some((entry) => entry.kind === "tool_call"),
    );
    assert.isOk(full.items.find((entry) => entry.kind === "message"));
    assert.isOk(full.items.find((entry) => entry.kind === "tool_call"));

    const sessionId = getAcpConversationSnapshot().sessionId;
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "plan",
        entries: [
          {
            content: "Keep this structural plan only",
            status: "in_progress",
          },
        ],
      },
    } as any);

    const structural = getAcpConversationUiSnapshot(undefined, undefined, {
      itemMode: "structural",
    });
    assert.isAtLeast(structural.items.length, 1);
    assert.isTrue(structural.items.every((entry) => entry.kind === "plan"));
    assert.include(
      structural.items
        .flatMap(
          (entry) =>
            (entry as { entries?: Array<{ content?: string }> }).entries || [],
        )
        .map((entry) => entry.content || "")
        .join("\n"),
      "structural plan",
    );
    assert.notOk(structural.items.find((entry) => entry.kind === "message"));
    assert.notOk(structural.items.find((entry) => entry.kind === "tool_call"));

    const frontend = getAcpFrontendSnapshot({ itemMode: "structural" });
    assert.isTrue(
      (frontend.activeSnapshot?.items || []).every(
        (entry) => entry.kind === "plan",
      ),
    );
  });

  it("prepares ACP chat panel read-model snapshots with structural items and a selected page", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await sendAcpConversationPrompt({
      message: "panel read-model selected page",
    });
    const active = getAcpConversationSnapshot();

    const panel = await prepareAcpChatPanelSnapshot({ target: "library" });

    assert.equal(panel.transcriptPaginationVirtualizationEnabled, true);
    assert.equal(panel.executionDisplayMode, "live");
    assert.equal(panel.backendAvailability, "selected");
    assert.equal(panel.conversationAvailability, "selected");
    assert.equal(panel.activeBackendId, active.backendId);
    assert.equal(panel.activeConversationId, active.conversationId);
    assert.isTrue(
      ((panel.items as Array<{ kind?: string }> | undefined) || []).every(
        (entry) => entry.kind === "plan",
      ),
    );
    const selectedPage = panel.transcriptRegion.page as
      | {
          pageKey: string;
          items: unknown[];
        }
      | undefined;
    assert.isOk(selectedPage);
    assert.equal(
      selectedPage?.pageKey,
      `${acpChatTranscriptPageKey(active.backendId, active.conversationId)}\ntail:80`,
    );
    assert.isAtLeast(selectedPage?.items.length || 0, 1);
  });

  it("keeps ACP chat panel chrome when selected page reads fail", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await sendAcpConversationPrompt({
      message: "panel read-model page failure",
    });
    const active = getAcpConversationSnapshot();

    const panel = await prepareAcpChatPanelSnapshot({
      target: "library",
      readTranscriptPage: async () => {
        throw new Error("synthetic page read failure");
      },
    });

    assert.equal(panel.activeBackendId, active.backendId);
    assert.equal(panel.activeConversationId, active.conversationId);
    assert.equal(panel.backendAvailability, "selected");
    assert.equal(panel.conversationAvailability, "selected");
    assert.equal(panel.transcriptPaginationVirtualizationEnabled, true);
    assert.equal(panel.transcriptRegion.status, "failed");
    assert.isNull(panel.transcriptRegion.page);
    assert.isAtLeast(
      ((panel.backendChatSessions as unknown[]) || []).length,
      1,
    );
  });

  it("prepares a disabled ACP chat panel snapshot when no ACP backend exists", async function () {
    configureNoAcpBackendForTests();
    resetAcpSessionManagerForTests();
    setAssistantTranscriptPaginationVirtualizationEnabled(true);

    let pageReadCount = 0;
    const panel = await prepareAcpChatPanelSnapshot({
      target: "library",
      readTranscriptPage: async () => {
        pageReadCount += 1;
        throw new Error("empty backend scope must not read a page");
      },
    });

    assert.equal(panel.backendAvailability, "none");
    assert.equal(panel.conversationAvailability, "none");
    assert.equal(panel.activeBackendId, "");
    assert.equal(panel.activeConversationId, "");
    assert.deepEqual(panel.backendOptions, []);
    assert.deepEqual(panel.chatSessions, []);
    assert.deepEqual(panel.backendChatSessions, []);
    assert.equal(panel.transcriptRegion.status, "idle");
    assert.isNull(panel.transcriptRegion.page);
    assert.equal(pageReadCount, 0);
  });

  it("does not read an ACP chat transcript page when no conversation is selected", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await refreshAcpConversationBackends();

    let pageReadCount = 0;
    const panel = await prepareAcpChatPanelSnapshot({
      target: "library",
      readTranscriptPage: async () => {
        pageReadCount += 1;
        throw new Error("empty conversation scope must not read a page");
      },
    });

    assert.equal(panel.backendAvailability, "selected");
    assert.equal(panel.conversationAvailability, "none");
    assert.equal(panel.activeBackendId, ACP_OPENCODE_BACKEND_ID);
    assert.equal(panel.activeConversationId, "");
    assert.equal(panel.conversationId, "");
    assert.equal(panel.transcriptRegion.status, "idle");
    assert.isNull(panel.transcriptRegion.page);
    assert.equal(pageReadCount, 0);
  });

  it("returns ACP chat selected pages from the store while the cold mirror is loading", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await sendAcpConversationPrompt({
      message: "Panel mirror loading source",
    });
    const firstConversationId = getAcpConversationSnapshot().conversationId;

    await disconnectAcpConversation({ conversationId: firstConversationId });
    await startNewAcpConversation();
    await setActiveAcpConversation({ conversationId: firstConversationId });

    let pageReadCount = 0;
    const panel = await prepareAcpChatPanelSnapshot({
      target: "library",
      readTranscriptPage: async (request) => {
        pageReadCount += 1;
        return readAcpConversationTranscriptPage(request);
      },
    });

    assert.equal(panel.activeConversationId, firstConversationId);
    assert.equal(panel.transcriptRegion.status, "ready");
    assert.isTrue(
      (
        (
          panel.transcriptRegion.page as
            | { items?: Array<{ itemKind?: string; text?: string }> }
            | undefined
        )?.items || []
      ).some(
        (item) =>
          item.itemKind === "message" &&
          String(item.text || "").includes("Panel mirror loading source"),
      ),
    );
    assert.equal(pageReadCount, 1);
  });

  it("selects ACP Chat cold conversations owner-first before page-first hydrate", async function () {
    resetAcpSessionManagerForTests();
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await sendAcpConversationPrompt({
      message: "ACP Chat owner-first cold transcript",
    });
    const coldConversationId = getAcpConversationSnapshot().conversationId;

    await disconnectAcpConversation({ conversationId: coldConversationId });
    for (let index = 0; index < 11; index += 1) {
      await startNewAcpConversation();
      await sendAcpConversationPrompt({
        message: `ACP Chat owner-first eviction filler ${index}`,
      });
      await disconnectAcpConversation({
        conversationId: getAcpConversationSnapshot().conversationId,
      });
    }
    await setActiveAcpConversation({ conversationId: coldConversationId });

    const selectedDiagnostics = getAcpChatTranscriptMirrorDiagnosticsForTests({
      conversationId: coldConversationId,
    });
    assert.equal(selectedDiagnostics.mirrorLoaded, false);
    assert.notEqual(selectedDiagnostics.hydrateState, "loading");
    assert.equal(selectedDiagnostics.hydrateInFlight, false);

    let pageReadCount = 0;
    const loadingPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
      transcriptReadMode: "loading-first",
      readTranscriptPage: async () => {
        pageReadCount += 1;
        throw new Error("loading-first must not read transcript pages");
      },
    });

    assert.equal(loadingPanel.activeConversationId, coldConversationId);
    assert.equal(loadingPanel.transcriptRegion.status, "loading");
    assert.isNull(loadingPanel.transcriptRegion.page);
    assert.equal(pageReadCount, 0);
    const afterLoadingDiagnostics =
      getAcpChatTranscriptMirrorDiagnosticsForTests({
        conversationId: coldConversationId,
      });
    assert.notEqual(afterLoadingDiagnostics.hydrateState, "loading");
    assert.equal(afterLoadingDiagnostics.hydrateInFlight, false);

    const pagePanel = await prepareAcpChatPanelSnapshot({
      target: "library",
      transcriptReadMode: "page-first",
      readTranscriptPage: async (request) => {
        pageReadCount += 1;
        return readAcpConversationTranscriptPage(request);
      },
    });

    assert.equal(pagePanel.activeConversationId, coldConversationId);
    assert.equal(pagePanel.transcriptRegion.status, "ready");
    assert.isTrue(
      (
        (
          pagePanel.transcriptRegion.page as
            | { items?: Array<{ itemKind?: string; text?: string }> }
            | undefined
        )?.items || []
      ).some(
        (item) =>
          item.itemKind === "message" &&
          String(item.text || "").includes("ACP Chat owner-first cold"),
      ),
    );
    assert.equal(pageReadCount, 1);
    const afterPageDiagnostics = getAcpChatTranscriptMirrorDiagnosticsForTests({
      conversationId: coldConversationId,
    });
    assert.isTrue(
      afterPageDiagnostics.mirrorLoaded ||
        afterPageDiagnostics.hydrateInFlight ||
        afterPageDiagnostics.hydrateState === "loading",
    );
  });

  it("keeps ACP Chat live transcript mirrors pinned while cold mirrors use a 10 slot LRU", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    await sendAcpConversationPrompt({
      message: "ACP Chat live mirror stays pinned",
    });
    const liveConversationId = getAcpConversationSnapshot().conversationId;

    const coldConversationIds: string[] = [];
    for (let index = 0; index < 11; index += 1) {
      await startNewAcpConversation();
      await sendAcpConversationPrompt({
        message: `ACP Chat cold mirror ${index}`,
      });
      const conversationId = getAcpConversationSnapshot().conversationId;
      coldConversationIds.push(conversationId);
      await disconnectAcpConversation({ conversationId });
    }

    assert.isTrue(
      getAcpChatTranscriptMirrorDiagnosticsForTests({
        conversationId: liveConversationId,
      }).mirrorLoaded,
    );
    assert.isFalse(
      getAcpChatTranscriptMirrorDiagnosticsForTests({
        conversationId: coldConversationIds[0],
      }).mirrorLoaded,
    );
    assert.isTrue(
      getAcpChatTranscriptMirrorDiagnosticsForTests({
        conversationId: coldConversationIds[10],
      }).mirrorLoaded,
    );
    assert.equal(
      getAcpChatTranscriptMirrorDiagnosticsForTests({
        conversationId: coldConversationIds[10],
      }).coldMirrorCacheSize,
      10,
    );
  });

  it("projects ACP chat selected pages through the streaming render policy", async function () {
    setAssistantTranscriptPaginationVirtualizationEnabled(true);
    setAssistantStreamingRenderEnabled(false);
    await reconnectAcpConversation();
    const sessionId = getAcpConversationSnapshot().sessionId;
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_thought_chunk",
        content: { type: "text", text: "visible thinking" },
      },
    } as any);
    const thoughtOnlyPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    const thoughtOnlyItems =
      (
        thoughtOnlyPanel.transcriptRegion.page as
          | {
              items?: Array<{
                itemKind?: string;
                text?: string;
              }>;
            }
          | undefined
      )?.items || [];
    assert.isUndefined(
      thoughtOnlyItems.find(
        (entry) =>
          entry.itemKind === "thought" && entry.text === "visible thinking",
      ),
    );

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "hidden partial" },
      },
    } as any);

    const canonical = await readActiveTranscriptItems();
    assert.isOk(
      canonical.find(
        (entry) =>
          entry.kind === "thought" &&
          entry.state === "complete" &&
          entry.text === "visible thinking",
      ),
    );
    assert.isOk(
      canonical.find(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "assistant" &&
          entry.state === "streaming" &&
          entry.text === "hidden partial",
      ),
    );

    const hiddenPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    const hiddenItems =
      (
        hiddenPanel.transcriptRegion.page as
          | {
              items?: Array<{
                itemKind?: string;
                role?: string;
                text?: string;
                toolCallId?: string;
              }>;
            }
          | undefined
      )?.items || [];
    assert.isUndefined(
      hiddenItems.find(
        (entry) =>
          entry.itemKind === "message" &&
          entry.role === "assistant" &&
          entry.text === "hidden partial",
      ),
    );
    assert.isOk(
      hiddenItems.find(
        (entry) =>
          entry.itemKind === "thought" && entry.text === "visible thinking",
      ) as unknown,
    );
    setAssistantStreamingRenderEnabled(true);
    const visiblePanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    const visibleItems =
      (
        visiblePanel.transcriptRegion.page as
          | {
              items?: Array<{
                itemKind?: string;
                role?: string;
                text?: string;
              }>;
            }
          | undefined
      )?.items || [];
    assert.isOk(
      visibleItems.find(
        (entry) =>
          entry.itemKind === "message" &&
          entry.role === "assistant" &&
          entry.text === "hidden partial",
      ),
    );

    setAssistantStreamingRenderEnabled(false);
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Read",
        status: "pending",
      },
    } as any);
    const boundaryPanel = await prepareAcpChatPanelSnapshot({
      target: "library",
    });
    const boundaryItems =
      (
        boundaryPanel.transcriptRegion.page as
          | {
              items?: Array<{
                itemKind?: string;
                role?: string;
                text?: string;
                toolCallId?: string;
              }>;
            }
          | undefined
      )?.items || [];
    assert.isOk(
      boundaryItems.find(
        (entry) =>
          entry.itemKind === "message" &&
          entry.role === "assistant" &&
          entry.text === "hidden partial",
      ),
    );
    assert.isOk(
      boundaryItems.find(
        (entry) =>
          entry.itemKind === "tool-call" && entry.toolCallId === "tool-1",
      ) as unknown,
    );
  });

  it("filters ACP chat panel appends through the streaming render preference", function () {
    const base = {
      activeTab: "acp-chat" as const,
      hasActiveTarget: true,
      transcriptPaginationVirtualizationEnabled: true,
      executionDisplayMode: "live" as const,
    };

    assert.isTrue(
      shouldPublishAcpChatWorkspaceChange(base, {
        active: true,
        kinds: ["status"],
      }),
    );
    assert.isTrue(
      shouldPublishAcpChatWorkspaceChange(base, {
        active: true,
        kinds: ["transcript-boundary"],
      }),
    );
    assert.isTrue(
      shouldPublishAcpChatWorkspaceChange(base, {
        active: true,
        kinds: ["transcript-append"],
      }),
    );
    assert.isFalse(
      shouldPublishAcpChatWorkspaceChange(
        {
          ...base,
          executionDisplayMode: "boundary" as const,
        },
        {
          active: true,
          kinds: ["transcript-append"],
        },
      ),
    );
    assert.isFalse(
      shouldPublishAcpChatWorkspaceChange(base, {
        active: false,
        kinds: ["transcript-append"],
      }),
    );
    assert.isTrue(
      isPureAcpChatBackgroundChange({
        active: false,
        kinds: ["transcript-append"],
      }),
    );
  });

  it("routes ACP chat changes to bounded owner-scoped publications", function () {
    const base = {
      activeTab: "acp-chat" as const,
      hasActiveTarget: true,
      transcriptPaginationVirtualizationEnabled: true,
      executionDisplayMode: "live" as const,
    };

    assert.deepEqual(
      resolveAcpChatWorkspacePublicationKinds(base, {
        backendId: "backend-a",
        conversationId: "conversation-a",
        active: true,
        kinds: ["message-counts"],
      }),
      ["message-counts"],
    );
    assert.deepEqual(
      resolveAcpChatWorkspacePublicationKinds(base, {
        backendId: "backend-a",
        conversationId: "conversation-a",
        active: true,
        kinds: ["transcript-append"],
      }),
      ["transcript"],
    );
    assert.deepEqual(
      resolveAcpChatWorkspacePublicationKinds(base, {
        backendId: "backend-a",
        conversationId: "conversation-a",
        active: true,
        kinds: ["status"],
      }),
      ["owner-control", "composer", "owner-navigation"],
    );
    assert.deepEqual(
      resolveAcpChatWorkspacePublicationKinds(base, {
        backendId: "backend-a",
        conversationId: "conversation-a",
        active: true,
        kinds: ["permission"],
      }),
      ["permission", "owner-control", "owner-navigation"],
    );
    for (const kind of [
      "transcript-append",
      "permission",
      "plan",
      "status",
      "composer",
    ] as const) {
      assert.deepEqual(
        resolveAcpChatWorkspacePublicationKinds(base, {
          backendId: "backend-a",
          conversationId: "conversation-a",
          active: false,
          kinds: [kind],
        }),
        [],
        `background ${kind} must stay owner-local`,
      );
    }
  });

  it("builds canonical count and baseline regions without transcript state", async function () {
    await startNewAcpConversation();
    const active = getAcpFrontendSnapshot({ itemMode: "structural" });
    const owner = createAcpChatWorkspaceOwner(
      active.activeBackendId,
      active.activeConversationId,
    );
    const counts = await readAcpChatWorkspacePublication({
      owner,
      publicationKind: "message-counts",
    });
    assert.hasAllKeys(counts, ["counts"]);
    assert.isObject(counts?.counts);
    assert.notProperty(counts, "selectedTranscriptPage");
    assert.notProperty(counts, "transcriptRevision");

    const baseline = await readAcpChatWorkspacePublication({
      owner,
      publicationKind: "owner-control",
    });
    for (const field of [
      "selectedTranscriptPage",
      "transcriptState",
      "transcriptRevision",
      "transcriptEventSeq",
      "transcriptItemCount",
      "counts",
      "items",
    ]) {
      assert.notProperty(baseline, field);
    }
    assert.hasAllKeys(baseline, [
      "status",
      "busy",
      "hint",
      "interaction",
      "connection",
      "execution",
      "authentication",
      "permissionPolicy",
      "badges",
      "replySubmission",
    ]);
    // ACP sources publish no host-projected banner badges.
    assert.isNull(baseline?.badges);
    assert.isNull(baseline?.interaction);
    assert.hasAllKeys(baseline?.connection, [
      "status",
      "sessionAvailable",
      "connected",
      "canConnect",
      "canDisconnect",
    ]);
    assert.hasAllKeys(baseline?.execution, ["canCancel", "canInterrupt"]);
    assert.hasAllKeys(baseline?.authentication, [
      "required",
      "canAuthenticate",
      "methodId",
    ]);
    assert.hasAllKeys(baseline?.permissionPolicy, [
      "autoApprove",
      "canSetAutoApprove",
    ]);
  });

  it("emits typed ACP chat panel snapshot changes from existing publish boundaries", async function () {
    const changes: AcpChatPanelSnapshotChange[] = [];
    const unsubscribe = subscribeAcpChatPanelSnapshots((change) => {
      changes.push(change);
    });

    await refreshAcpConversationBackends();
    await sendAcpConversationPrompt({
      message: "typed panel changes",
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    unsubscribe();

    const hasKind = (kind: AcpChatPanelSnapshotChange["kinds"][number]) =>
      changes.some((change) => (change.kinds || []).includes(kind));
    assert.isTrue(hasKind("backend"));
    assert.isTrue(hasKind("transcript-append"));
    assert.isTrue(hasKind("transcript-boundary"));
    assert.isTrue(hasKind("message-counts"));
    assert.isTrue(changes.some((change) => change.active === true));
    const transcriptEvents = changes.flatMap(
      (change) => change.transcriptEvents || [],
    );
    assert.isTrue(
      transcriptEvents.some((event) => event.boundary === "text-continuation"),
    );
    assert.isTrue(
      transcriptEvents.some((event) => event.boundary === "hard-boundary"),
    );
  });

  it("keeps terminal transcript semantics when a live composer change is pending", async function () {
    useScriptedPrompt(async (adapter, args) => {
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "**terminal markdown**" },
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 220));
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: { sessionUpdate: "usage_update", used: 1, size: 10 },
      });
      return { stopReason: "end_turn" };
    });
    setAssistantExecutionDisplayMode("live");
    const changes: AcpChatPanelSnapshotChange[] = [];
    const unsubscribe = subscribeAcpChatPanelSnapshots((change) => {
      changes.push(change);
    });

    try {
      await sendAcpConversationPrompt({ message: "terminal publication" });
    } finally {
      unsubscribe();
    }

    const assistant = (await readActiveTranscriptItems()).find(
      (item) => item.kind === "message" && item.role === "assistant",
    );
    assert.equal(assistant?.state, "complete");
    const terminalChange = changes.find(
      (change) =>
        change.kinds.includes("composer") &&
        change.kinds.includes("transcript-boundary") &&
        change.kinds.includes("status"),
    );
    assert.isOk(terminalChange);
    assert.isTrue(
      (terminalChange?.transcriptEvents || []).some(
        (event) =>
          event.boundary === "hard-boundary" &&
          event.mutation.op === "patch_item" &&
          event.mutation.patch.status === "complete",
      ),
    );
  });

  it("suppresses ACP chat text chunk UI notifications when streaming render is disabled", async function () {
    setAssistantStreamingRenderEnabled(false);
    setAcpConnectionAdapterFactoryForTests(async () => {
      harness.lastAdapter = new FakeAcpConnectionAdapter();
      harness.lastAdapter.streamingChunkCount = 100;
      return harness.lastAdapter;
    });
    let snapshotCount = 0;
    let streamingAssistantSnapshotCount = 0;
    const unsubscribe = subscribeAcpConversationSnapshots((snapshot) => {
      snapshotCount += 1;
      if (
        snapshot.items.some(
          (entry) =>
            entry.kind === "message" &&
            entry.role === "assistant" &&
            entry.state === "streaming",
        )
      ) {
        streamingAssistantSnapshotCount += 1;
      }
    });

    await sendAcpConversationPrompt({
      message: "stream many chunks without rendering each chunk",
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    unsubscribe();

    const assistant = (await readActiveTranscriptItems()).find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.equal(assistant?.text.length, 100);
    assert.equal(assistant?.state, "complete");
    assert.equal(streamingAssistantSnapshotCount, 0);
    assert.isBelow(snapshotCount, 20);
    assert.equal(
      (await readActiveTranscriptItems()).find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text.length,
      100,
    );
  });

  it("keeps ACP chat usage updates from leaking partial text when streaming render is disabled", async function () {
    setAssistantStreamingRenderEnabled(false);
    setAcpConnectionAdapterFactoryForTests(async () => {
      harness.lastAdapter = new FakeAcpConnectionAdapter();
      harness.lastAdapter.streamingChunkCount = 20;
      harness.lastAdapter.emitUsageAfterEachStreamingChunk = true;
      return harness.lastAdapter;
    });
    const partialLengths: number[] = [];
    const unsubscribe = subscribeAcpFrontendSnapshots((snapshot) => {
      const leakedStreaming = snapshot.activeSnapshot?.items.some(
        (entry) =>
          entry.kind === "message" &&
          entry.role === "assistant" &&
          entry.state === "streaming",
      );
      if (leakedStreaming) partialLengths.push(1);
    });

    await sendAcpConversationPrompt({
      message: "stream chunks with usage side channel disabled",
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    unsubscribe();

    assert.deepEqual(partialLengths, []);
    const assistant = (await readActiveTranscriptItems()).find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.equal(assistant?.text.length, 20);
    assert.equal(
      (await readActiveTranscriptItems()).find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text.length,
      20,
    );
  });

  it("shows ACP chat tool completion immediately when streaming render is disabled", async function () {
    setAssistantStreamingRenderEnabled(false);
    await reconnectAcpConversation();
    const sessionId = getAcpConversationSnapshot().sessionId;
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "held partial" },
      },
    } as any);
    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Read",
        status: "pending",
      },
    } as any);

    let visible = await readActiveTranscriptItems();
    assert.equal(
      getAcpFrontendSnapshot().activeSnapshot?.items.find(
        (entry) => entry.kind === "message" && entry.role === "assistant",
      )?.text,
      "held partial",
    );
    assert.isOk(
      getAcpFrontendSnapshot().activeSnapshot?.items.find(
        (entry) => entry.kind === "tool_call" && entry.toolCallId === "tool-1",
      ),
    );
    let tool = visible.find(
      (entry) => entry.kind === "tool_call" && entry.toolCallId === "tool-1",
    );
    assert.equal(tool?.kind, "tool_call");
    if (tool?.kind === "tool_call") {
      assert.equal(tool.state, "pending");
    }

    await harness.lastAdapter?.emitSessionUpdate({
      sessionId,
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-1",
        title: "Read",
        status: "completed",
        result: "ok",
      },
    } as any);

    visible = await readActiveTranscriptItems();
    tool = visible.find(
      (entry) => entry.kind === "tool_call" && entry.toolCallId === "tool-1",
    );
    assert.equal(tool?.kind, "tool_call");
    if (tool?.kind === "tool_call") {
      assert.equal(tool.state, "completed");
      assert.include(tool.resultSummary || "", "ok");
    }
  });

  it("streams ACP chat chunks naturally when streaming render is enabled", async function () {
    setAssistantStreamingRenderEnabled(true);
    setAcpConnectionAdapterFactoryForTests(async () => {
      harness.lastAdapter = new FakeAcpConnectionAdapter();
      harness.lastAdapter.streamingChunkCount = 20;
      harness.lastAdapter.streamingChunkDelayMs = 10;
      harness.lastAdapter.emitUsageAfterEachStreamingChunk = true;
      return harness.lastAdapter;
    });
    let streamingSnapshotCount = 0;
    const unsubscribe = subscribeAcpConversationSnapshots((snapshot) => {
      if (
        snapshot.items.some(
          (entry) =>
            entry.kind === "message" &&
            entry.role === "assistant" &&
            entry.state === "streaming",
        )
      ) {
        streamingSnapshotCount += 1;
      }
    });

    await sendAcpConversationPrompt({
      message: "stream chunks with usage side channel enabled",
    });
    await new Promise((resolve) => setTimeout(resolve, 240));
    unsubscribe();

    assert.isAtLeast(streamingSnapshotCount, 1);
    const assistant = (await readActiveTranscriptItems()).find(
      (entry) => entry.kind === "message" && entry.role === "assistant",
    );
    assert.equal(assistant?.text.length, 20);
  });

  it("does not fan out high-frequency diagnostics as one UI snapshot per trace", async function () {
    await reconnectAcpConversation();
    const before = getAcpConversationSnapshot();
    let snapshotCount = 0;
    const unsubscribe = subscribeAcpConversationSnapshots(() => {
      snapshotCount += 1;
    });

    harness.lastAdapter?.emitTraceDiagnostics(100);
    await new Promise((resolve) => setTimeout(resolve, 120));
    unsubscribe();

    const snapshot = getAcpConversationSnapshot();
    assert.isAtMost(snapshot.diagnostics.length, 40);
    assert.isBelow(snapshotCount, 20);
    assert.equal(snapshot.updatedAt, before.updatedAt);

    toggleAcpConversationStatusDetails();
    const requestId = `conversation:${snapshot.backendId}:${snapshot.conversationId}`;
    const persisted = getPluginTaskRequestEntry(
      PLUGIN_TASK_DOMAIN_ACP,
      requestId,
    );
    const payload = JSON.parse(String(persisted?.payload || "{}"));
    assert.notProperty(payload, "diagnostics");
    assert.notProperty(payload, "stderrTail");
    assert.notProperty(payload, "lastLifecycleEvent");
  });

  it("keeps trailing transcript updates in the active turn while cancellation is requested", async function () {
    await connectAcpConversation();
    const releasePrompt = harness.lastAdapter!.holdPrompt();
    harness.lastAdapter!.promptStopReason = "cancelled";
    const prompt = sendAcpConversationPrompt({ message: "Trailing update" });
    await waitForAcpConversationSnapshot(
      () => harness.lastAdapter!.prompts.length === 1,
    );
    await cancelAcpConversationPrompt();

    await harness.lastAdapter!.emitUpdate({
      sessionId: "session-1",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "final trailing text" },
      },
    });
    const requested = await waitForAcpConversationSnapshot((snapshot) =>
      snapshot.items.some(
        (item) =>
          item.kind === "message" && item.text === "final trailing text",
      ),
    );
    assert.equal(requested.promptInterruptState, "requested");
    assert.equal(requested.busy, true);

    releasePrompt();
    await prompt;
    const settled = getAcpConversationSnapshot();
    assert.equal(settled.promptInterruptState, "confirmed");
    const canonical = await readActiveTranscriptItems();
    assert.isTrue(
      canonical.some(
        (item) =>
          item.kind === "message" && item.text.includes("final trailing text"),
      ),
    );
  });

  it("publishes composer state when prompting resumes after cancellation", async function () {
    await connectAcpConversation();
    harness.lastAdapter!.promptStopReason = "cancelled";
    const releaseFirstPrompt = harness.lastAdapter!.holdPrompt();
    const firstPrompt = sendAcpConversationPrompt({ message: "First turn" });
    await waitForAcpConversationSnapshot(
      () => harness.lastAdapter!.prompts.length === 1,
    );
    await cancelAcpConversationPrompt();
    releaseFirstPrompt();
    await firstPrompt;
    assert.equal(
      getAcpConversationSnapshot().promptInterruptState,
      "confirmed",
    );

    const changes: AcpChatPanelSnapshotChange[] = [];
    const unsubscribe = subscribeAcpChatPanelSnapshots((change) => {
      changes.push(change);
    });
    harness.lastAdapter!.promptStopReason = "end_turn";
    const releaseSecondPrompt = harness.lastAdapter!.holdPrompt();
    const secondPrompt = sendAcpConversationPrompt({ message: "Continue" });
    try {
      const prompting = await waitForAcpConversationSnapshot(
        (snapshot) => snapshot.busy && snapshot.status === "prompting",
      );
      const owner = createAcpChatWorkspaceOwner(
        prompting.backendId,
        prompting.conversationId,
      );
      const composer = await readAcpChatWorkspacePublication({
        owner,
        publicationKind: "composer",
      });

      assert.equal(composer?.reply.status, "busy");
      assert.isTrue(
        changes.some(
          (change) =>
            change.kinds.includes("transcript-boundary") &&
            change.kinds.includes("status"),
        ),
      );
    } finally {
      unsubscribe();
      releaseSecondPrompt();
      await secondPrompt;
    }
  });

  it("persists ACP chat display mode and compact status expansion state", async function () {
    await startNewAcpConversation();
    setAcpConversationChatDisplayMode({
      mode: "bubble",
    });
    toggleAcpConversationStatusDetails({
      expanded: true,
    });

    let persisted = loadAcpConversationState(ACP_OPENCODE_BACKEND_ID);
    assert.equal(persisted.snapshot.chatDisplayMode, "bubble");
    assert.equal(persisted.snapshot.statusExpanded, true);

    resetAcpSessionManagerForTests();
    persisted = loadAcpConversationState(ACP_OPENCODE_BACKEND_ID);
    assert.equal(persisted.snapshot.chatDisplayMode, "bubble");
    assert.equal(persisted.snapshot.statusExpanded, true);
  });

  it("ignores leading whitespace-only assistant chunks before tool calls while preserving interior whitespace", async function () {
    setAssistantExecutionDisplayMode("live");
    useScriptedPrompt(async (adapter, args) => {
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Planning tool call" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "\n\n" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: { sessionUpdate: "tool_call", toolCallId: "tool-ws-1" },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "   " },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Hello" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "\n\n" },
        },
      });
      await adapter.emitSessionUpdate({
        sessionId: args.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "World" },
        },
      });
      return { stopReason: "end_turn" };
    });

    await sendAcpConversationPrompt({ message: "Whitespace test" });
    const items = await readActiveTranscriptItems();
    assert.deepEqual(
      items.map((item) => item.kind),
      ["message", "thought", "tool_call", "message"],
    );
    assert.equal((items[3] as { text?: string }).text, "Hello\n\nWorld");
  });
});
