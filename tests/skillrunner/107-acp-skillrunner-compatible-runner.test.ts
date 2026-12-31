import { assert } from "chai";
import { config } from "../../package.json";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { BackendInstance } from "../../src/backends/types";
import {
  ACP_OPENCODE_BACKEND_ID,
  ACP_SKILL_RUN_REQUEST_KIND,
} from "../../src/config/defaults";
import {
  buildAcpSkillRunPanelSnapshot,
  prepareAcpSkillRunPanelSnapshot,
  subscribeAcpSkillRunSnapshots,
} from "../helpers/acpSkillRunWorkspaceHarness";
import {
  buildAcpChatSkillInjectionPlan,
  buildAcpSkillInjectionPlan,
  defaultAcpSkillRootsForFamily,
  resolveAcpAgentFamily,
} from "../../src/modules/acp/skillRun/acpAgentFamilyResolver";
import {
  appendAcpSkillRunUserReply,
  flushAcpSkillRunRuntimeFileWritesForTests,
  getAcpSkillRunRecord,
  getAcpSkillRunTranscriptMirrorDiagnosticsForTests,
  hydrateAcpSkillRunTranscriptMirror,
  listAcpSkillRunSummaries,
  listAcpSkillRuns,
  projectAcpSkillRunOutputEnvelopeToTranscript,
  readAcpSkillRunTranscriptRegion,
  readAcpSkillRunTranscriptRegionFromMemoryForTests,
  recordAcpSkillRunSessionUpdate,
  reconcileAcpSkillRunWorkflowTasksOnStartup,
  resetAcpSkillRunsForTests,
  setAcpSkillRunRecoveryHandlerForTests,
  subscribeAcpSkillRunWorkspaceChanges,
  type AcpSkillRunWorkspaceChange,
  upsertAcpSkillRun,
} from "../../src/modules/acp/skillRun/acpSkillRunStore";
import { readAcpSkillRunOutputRevisions } from "../../src/modules/acp/skillRun/acpSkillRunPayloadStore";
import {
  pickAssistantInteractionFiles,
  resetAcpSkillRunInteractionFileFlowsForTests,
  stageAcpSkillRunInteractionFiles,
  submitAcpSkillRunInteractionFiles,
} from "../../src/modules/acp/skillRun/acpSkillRunInteractionFiles";
import { insertAcpSkillProxyPatchBlock } from "../../src/modules/acp/skillRun/acpSkillReferenceRewriter";
import {
  buildAcpRuntimeDependencyPlan,
  defaultAcpRuntimeDependencyProbe,
  wrapAcpBackendWithUv,
} from "../../src/modules/acp/skillRun/acpRuntimeDependencyWrapper";
import {
  AcpPromptFailureError,
  type AcpSkillRunnerDependencies,
  executeAcpSkillRunnerJob,
  recoverAcpSkillRunConversation,
  resolveAcpSkillRunEffectiveRuntimeOptions,
} from "../../src/modules/acp/skillRun/acpSkillRunnerOrchestrator";
import {
  applyHostBridgeCliEnvToBackend,
  materializeHostBridgeCliRunInjection,
} from "../../src/modules/hostBridge/cli/hostBridgeCliInjection";
import {
  acquisitionScopeFromPermission,
  hasAcquisitionGrant,
  revokeAcquisitionGrant,
} from "../../src/modules/zoteroHost/zoteroHostAcquisitionAuthority";
import {
  applySequenceRunEvent,
  initializeSequenceRunState,
} from "../../src/modules/workflowExecution/sequenceStateStore";
import {
  ACP_SKILL_PATCH_TEMPLATES,
  loadAcpSkillPatchTemplate,
} from "../../src/modules/acp/skillRun/acpSkillPatchTemplates";
import {
  ACP_RUNTIME_PROMPT_TEMPLATES,
  ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID,
  loadAcpRuntimePromptTemplate,
  renderAcpRuntimePromptTemplate,
} from "../../src/modules/acp/skillRun/acpRuntimePromptTemplates";
import { buildAcpStartupPromptPreamble } from "../../src/modules/acp/skillRun/acpStartupPromptPreambles";
import { rescanWorkflowRegistry } from "../../src/modules/workflow/catalog/workflowRuntime";
import {
  buildAcpSkillOutputRepairPrompt,
  validateAcpSkillFinalPayload,
} from "../../src/modules/acp/skillRun/acpSkillOutputValidator";
import { validateAcpSkillRunRequestAgainstSchemas } from "../../src/modules/acp/skillRun/acpSkillSchemaAssets";
import { resolveAcpSkillResultFileFallback } from "../../src/modules/acp/skillRun/acpSkillResultFileFallback";
import {
  createAcpSkillRunnerWorkspace,
  resetAcpWorkflowWorkspaceRegistryForTests,
} from "../../src/modules/acp/skillRun/acpSkillRunnerWorkspace";
import {
  appendAcpSkillRunAuditUpdate,
  flushAcpSkillRunAuditTrailWrites,
  flushAcpSkillRunAuditTrailWritesForTests,
  writeAcpSkillRunAuditFinalState,
} from "../../src/modules/acp/skillRun/acpSkillRunAuditTrail";
import { getBufferedWriteDiagnosticsForTests } from "../../src/modules/bufferedWriteCoordinator";
import {
  resetRuntimeCommandRegistryForTests,
  seedRuntimeCommandRegistryForTests,
} from "../../src/platform/command";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import { resolveProvider } from "../../src/providers/registry";
import type { AcpConnectionAdapter } from "../../src/modules/acp/transport/acpConnectionAdapter";
import {
  RequestError,
  type AcpSessionConfigOption,
  type RequestPermissionOutcome,
} from "../../src/modules/acpProtocol";
import { setAssistantExecutionDisplayMode } from "../../src/modules/assistant/publication/assistantExecutionDisplayPolicy";
import {
  ACP_SKILLS_WORKSPACE_ADAPTER,
  readAcpSkillRunWorkspaceRegions,
} from "../../src/modules/acp/skillRun/acpSkillsWorkspaceSurface";
import {
  createAcpSkillsWorkspaceOwner,
  createAssistantWorkspaceUnownedScope,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import {
  configureAssistantWorkspaceActionRouterShellHost,
  handleChildAction,
} from "../../src/modules/assistant/workspace/assistantWorkspaceActionRouter";
import type { AssistantWorkspaceTab } from "../../src/shared/assistantWireContract";
import { type AssistantWorkspaceHostRuntime } from "../../src/modules/assistant/workspace/assistantWorkspaceSidebar";
import { assistantWorkspaceTestPublication } from "../helpers/assistantWorkspacePublicationHarness";
import { createAssistantWorkspaceAcpChildHarness } from "../helpers/assistantWorkspaceAcpChildHarness";

const setAssistantStreamingRenderEnabled = (enabled: boolean) =>
  setAssistantExecutionDisplayMode(enabled ? "live" : "boundary");
import {
  listPluginRunEventStoreEntries,
  listPluginRunStoreEntries,
  resetPluginStateStoreForTests,
  upsertPluginRunStoreEntry,
} from "../../src/modules/pluginStateStore";
import {
  readAcpSkillRunTranscriptItems,
  readAcpSkillRunTranscriptPage,
} from "../../src/modules/acp/skillRun/acpSkillRunTranscriptStore";
import { listRuntimeLogs } from "../../src/modules/runtimeLogManager";
import {
  SKILL_RUN_FEEDBACK_ASSET_ID,
  listSkillRunFeedbackProducts,
  readProductAssetPreview,
} from "../../src/modules/workflow/catalog/workflowProductStore";
import {
  listActiveWorkflowTasks,
  listWorkflowTasks,
  recordWorkflowTaskUpdate,
  resetWorkflowTasks,
} from "../../src/modules/taskRuntime";
import type { JobRecord } from "../../src/jobQueue/manager";
import {
  cancelAcpSkillRun,
  archiveAcpSkillRun,
  connectAcpSkillRun,
  detachAcpSkillRunControllerAfterApplyResult,
  disconnectAcpSkillRun,
  endAcpSkillRunSession,
  interruptAcpSkillRunCurrentTurn,
  markAcpSkillRunApplyResult,
  replyAcpSkillRun,
  setAcpSkillRunMode,
  setAcpSkillRunModel,
  setAcpSkillRunReasoningEffort,
  shutdownAcpSkillRunConversations,
} from "../../src/modules/acp/skillRun/acpSkillRunActions";
import {
  getAcpSkillRunRuntimeCatalog,
  setAcpSkillRunRuntimeCatalog,
} from "../../src/modules/acp/skillRun/acpSkillRunRuntimeCatalog";
import {
  getSelectedAcpSkillRunRequestId,
  selectAcpSkillRun,
} from "../../src/modules/acp/skillRun/acpSkillRunWorkspaceSelection";
import {
  hasAcpSkillRunController,
  registerAcpSkillRunController,
} from "../../src/modules/acp/skillRun/acpSkillRunControllerRegistry";
import { isEligibleForPostTerminalAcpSkillRunConversation } from "../../src/modules/acp/skillRun/acpSkillRunStatus";
import {
  resolveAcpSkillRunPermissionRequest,
  setAcpSkillRunPermissionRequest,
} from "../../src/modules/acp/skillRun/acpSkillRunPermissionQueue";

async function mkTempRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-skillrunner-"));
}

async function readRunTranscriptItems(requestId: string) {
  return readCanonicalRunTranscriptItems(requestId);
}

async function readCanonicalRunTranscriptItems(requestId: string) {
  await flushAcpSkillRunRuntimeFileWritesForTests();
  const record = getAcpSkillRunRecord(requestId);
  const transcript = await readAcpSkillRunTranscriptItems({
    runtimeDir: record?.runtimeDir,
  });
  return transcript.items;
}

async function readRunOutputRevisions(requestId: string) {
  await flushAcpSkillRunRuntimeFileWritesForTests();
  const record = getAcpSkillRunRecord(requestId);
  return readAcpSkillRunOutputRevisions(record?.runtimeDir);
}

function formatPortablePathForTest(value: string) {
  return value.replace(/\\/g, "/");
}

async function waitForTextFile(filePath: string, pattern?: RegExp) {
  let latest = "";
  for (let index = 0; index < 40; index += 1) {
    try {
      latest = await fs.readFile(filePath, "utf8");
      if (!pattern || pattern.test(latest)) {
        return latest;
      }
    } catch {
      latest = "";
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return latest;
}

async function fileExists(filePath: unknown) {
  if (typeof filePath !== "string" || !filePath) {
    return false;
  }
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function parseNdjson(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function redefineGlobalProperty(key: string, value: unknown) {
  const runtime = globalThis as Record<string, unknown>;
  const previous = Object.getOwnPropertyDescriptor(runtime, key);
  Object.defineProperty(runtime, key, {
    value,
    writable: true,
    configurable: true,
  });
  return previous;
}

function restoreGlobalProperty(key: string, descriptor?: PropertyDescriptor) {
  const runtime = globalThis as Record<string, unknown>;
  if (!descriptor) {
    delete runtime[key];
    return;
  }
  Object.defineProperty(runtime, key, descriptor);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

configureAssistantWorkspaceActionRouterShellHost({
  logAssistantWorkspaceDebug() {},
  closeActiveSidebarHost() {
    return false;
  },
  normalizeTab: (value) =>
    String(value || "acp-skills") as AssistantWorkspaceTab,
  resolveCurrentShellWindow: () => null,
  isHostAlive: () => true,
});

function createAssistantWorkspaceDispatchHost() {
  return {
    activeTarget: "library",
    activeTab: "acp-skills",
    shell: {
      frame: null,
      frameWindow: {},
      loaded: true,
      ready: true,
    },
    readyTabs: new Set(["acp-skills"]),
    snapshotRevision: 0,
  } as unknown as AssistantWorkspaceHostRuntime;
}

const originalFsRm = fs.rm.bind(fs) as (...args: any[]) => Promise<void>;
(fs as unknown as { rm: (...args: any[]) => Promise<void> }).rm = async (
  ...args: any[]
) => {
  await flushAcpSkillRunRuntimeFileWritesForTests();
  return originalFsRm(...args);
};

async function waitForAcpSkillRun(
  requestId: string,
  predicate: (record: ReturnType<typeof getAcpSkillRunRecord>) => boolean,
  timeoutMs = 8000,
) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const record = getAcpSkillRunRecord(requestId);
    if (predicate(record)) {
      return record;
    }
    await delay(25);
  }
  assert.fail(`ACP skill run ${requestId} did not reach expected state`);
}

function makeAcpWorkflowTaskJob(args: {
  requestId: string;
  state?: JobRecord["state"];
  updatedAt?: string;
  workflowId?: string;
  backendId?: string;
}) {
  const updatedAt = args.updatedAt || "2026-05-23T01:00:00.000Z";
  return {
    id: "job-" + args.requestId,
    workflowId: args.workflowId || "demo-acp-workflow",
    request: {},
    meta: {
      runId: "run-" + args.requestId,
      workflowLabel: "Demo ACP Workflow",
      taskName: "Demo ACP Task",
      providerId: "acp",
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backendId: args.backendId || "backend-acp",
      backendType: "acp",
      requestId: args.requestId,
    },
    state: args.state || "running",
    createdAt: "2026-05-23T00:59:00.000Z",
    updatedAt,
  } satisfies JobRecord;
}

async function createSkill(
  root: string,
  args?: {
    dependencies?: string[];
    executionModes?: string[];
    declareSchemas?: boolean;
    mcpRequiredTools?: string[];
    skillId?: string;
    runtimeDefaultOptions?: Record<string, unknown>;
  },
) {
  const skillId = args?.skillId || "demo-skill";
  const skillDir = path.join(root, "skills", skillId);
  await fs.mkdir(path.join(skillDir, "assets"), { recursive: true });
  await fs.writeFile(
    path.join(skillDir, "SKILL.md"),
    [
      "---",
      `name: ${skillId}`,
      "---",
      "",
      "# Demo Skill",
      "",
      "Return structured output.",
      "",
    ].join("\n"),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "output.schema.json"),
    JSON.stringify({
      type: "object",
      required: ["ok"],
      properties: {
        ok: { const: true },
      },
      additionalProperties: true,
    }),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "runner.json"),
    JSON.stringify({
      id: skillId,
      execution_modes: args?.executionModes || ["auto"],
      runtime: {
        dependencies: args?.dependencies || [],
        ...(args?.runtimeDefaultOptions
          ? { default_options: args.runtimeDefaultOptions }
          : {}),
      },
      ...(args?.mcpRequiredTools
        ? {
            mcp: {
              required_tools: args.mcpRequiredTools,
            },
          }
        : {}),
      ...(args?.declareSchemas === false
        ? {}
        : {
            schemas: {
              output: "assets/output.schema.json",
            },
          }),
    }),
    "utf8",
  );
  return {
    skillDir,
    entry: {
      skillId,
      description: "Demo skill description",
      sourceKind: "user" as const,
      sourceDir: skillDir,
      skillMdPath: path.join(skillDir, "SKILL.md"),
      runnerJsonPath: path.join(skillDir, "assets", "runner.json"),
      checksum: "sha256:test",
      diagnostics: [],
    },
  };
}

async function createRecoveryApplyWorkflowRoot(
  root: string,
  args?: { finalSkillId?: string },
) {
  const workflowId = "recovered-sequence-apply-workflow";
  const finalSkillId = args?.finalSkillId || "topic-synthesis-finalize";
  const workflowsDir = path.join(root, "workflows");
  const workflowDir = path.join(workflowsDir, workflowId);
  await fs.mkdir(path.join(workflowDir, "hooks"), { recursive: true });
  await fs.writeFile(
    path.join(workflowDir, "workflow.json"),
    JSON.stringify({
      schemaVersion: 2,
      id: workflowId,
      label: "Recovered Sequence Apply Workflow",
      provider: "acp",
      trigger: { requiresSelection: false },
      inputs: {
        member: { kind: "selection" },
        grouping: { mode: "all" },
      },
      validateSelection: {
        select: { policy: "selection" },
        filters: [],
      },
      request: {
        kind: "skillrunner.sequence.v1",
        sequence: {
          steps: [
            {
              id: "finalize",
              skill_id: finalSkillId,
              mode: "interactive",
              workspace: "reuse-workflow",
            },
          ],
        },
      },
      result: { final_step_id: "finalize" },
      hooks: { applyResult: "hooks/applyResult.mjs" },
    }),
    "utf8",
  );
  await fs.writeFile(
    path.join(workflowDir, "hooks", "applyResult.mjs"),
    [
      "export async function applyResult({ manifest, runResult }) {",
      "  return { ok: true, workflowId: manifest.id, kind: runResult.resultJson?.kind || '' };",
      "}",
      "",
    ].join("\n"),
    "utf8",
  );
  return { workflowsDir, workflowId };
}

function createFinalOutputAdapter(resultJson: Record<string, unknown>) {
  let updateListener: ((event: any) => void | Promise<void>) | null = null;
  return {
    initialize: async () => ({
      authMethods: [],
      agentName: "fake",
      agentVersion: "1",
      commandLabel: "fake",
      commandLine: "fake",
      canLoadSession: true,
      canResumeSession: true,
      canUseHttpMcp: true,
      canUseSseMcp: false,
    }),
    onUpdate: (listener: (event: any) => void | Promise<void>) => {
      updateListener = listener;
      return () => {
        updateListener = null;
      };
    },
    onClose: () => () => undefined,
    onDiagnostics: () => () => undefined,
    onPermissionRequest: () => () => undefined,
    newSession: async () => ({ sessionId: "unused" }),
    loadSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    resumeSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    prompt: async ({ sessionId }: { sessionId: string }) => {
      await updateListener?.({
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: JSON.stringify({
              __SKILL_DONE__: true,
              ...resultJson,
            }),
          },
        },
      });
      return { stopReason: "end_turn" };
    },
    cancel: async () => undefined,
    setMode: async () => undefined,
    setModel: async () => undefined,
    authenticate: async () => undefined,
    close: async () => undefined,
  } satisfies AcpConnectionAdapter;
}

function createRejectedReasoningAdapter(args: {
  effortId: string;
  errorCode: number;
}) {
  const base = createFinalOutputAdapter({ ok: true });
  const configSelections: string[] = [];
  let promptCount = 0;
  return {
    adapter: {
      ...base,
      newSession: async () => ({
        sessionId: "session-rejected-configuration",
        configOptions: [
          {
            id: "reasoning",
            name: "Reasoning",
            type: "select" as const,
            category: "thought_level",
            currentValue: "none",
            options: [
              { value: "none", name: "None" },
              { value: "high", name: "High" },
            ],
          },
        ],
      }),
      prompt: async (request: { sessionId: string; message: string }) => {
        promptCount += 1;
        return base.prompt(request);
      },
      setConfigOption: async (request: {
        sessionId: string;
        category: string;
        value: string;
      }) => {
        configSelections.push(`${request.category}:${request.value}`);
        if (
          request.category === "thought_level" &&
          request.value === args.effortId
        ) {
          const error = new RequestError(args.errorCode, "Internal error", {
            details: "Invalid model reasoning",
          });
          Object.assign(error, {
            configurationRequest: {
              method: "session/set_config_option",
              configId: "reasoning",
              value: request.value,
            },
          });
          throw error;
        }
        return true;
      },
    } satisfies AcpConnectionAdapter,
    configSelections,
    getPromptCount: () => promptCount,
  };
}

function stagedSelectConfigOption(args: {
  id: string;
  category: string;
  currentValue: string;
  values: string[];
}): AcpSessionConfigOption {
  return {
    id: args.id,
    name: args.id,
    type: "select",
    category: args.category,
    currentValue: args.currentValue,
    options: args.values.map((value) => ({ value, name: value })),
  };
}

function createStagedRuntimeConfigAdapter(args: {
  initialConfigOptions: AcpSessionConfigOption[];
  updateConfigOptions?: (modelId: string) => AcpSessionConfigOption[] | null;
  setterMode?: "present" | "absent" | "false";
}) {
  const base = createFinalOutputAdapter({ ok: true });
  let updateListener: ((event: any) => void | Promise<void>) | null = null;
  const setModelCalls: string[] = [];
  const configSelections: string[] = [];
  let promptCount = 0;
  const adapter: AcpConnectionAdapter = {
    ...base,
    onUpdate: (listener: (event: any) => void | Promise<void>) => {
      const unsubscribeBase = base.onUpdate(listener);
      updateListener = listener;
      return () => {
        unsubscribeBase();
        if (updateListener === listener) {
          updateListener = null;
        }
      };
    },
    newSession: async () => ({
      sessionId: "session-staged-runtime-config",
      configOptions: args.initialConfigOptions,
    }),
    prompt: async (request: { sessionId: string; message: string }) => {
      promptCount += 1;
      return base.prompt(request);
    },
    setModel: async ({ modelId }: { sessionId: string; modelId: string }) => {
      setModelCalls.push(modelId);
      const configOptions = args.updateConfigOptions?.(modelId);
      if (configOptions) {
        await updateListener?.({
          sessionId: "session-staged-runtime-config",
          update: { sessionUpdate: "config_option_update", configOptions },
        });
      }
    },
  };
  if (args.setterMode !== "absent") {
    adapter.setConfigOption = async (request) => {
      configSelections.push(request.category + ":" + request.value);
      return args.setterMode !== "false";
    };
  }
  return {
    adapter,
    setModelCalls,
    configSelections,
    getPromptCount: () => promptCount,
  };
}

function readProviderProfileOptionFailureDetails(requestId: string) {
  const events = getAcpSkillRunRecord(requestId)?.events || [];
  const failure = [...events]
    .reverse()
    .find((entry) => entry.stage === "provider-profile-option-rejected");
  return failure?.details as Record<string, unknown> | undefined;
}

function createPromptStopAdapter(args: {
  stopReason?: string;
  assistantText?: string | ((promptCount: number) => string | undefined);
  updates?: any[] | ((promptCount: number) => any[]);
  promptError?: Error;
  cancelRequested?: boolean | ((promptCount: number) => boolean);
  backendError?: {
    message: string;
    name?: string;
    code?: string | number;
    data?: unknown;
    source?: "request_error" | "session_update" | "connection";
  };
}) {
  let updateListener: ((event: any) => void | Promise<void>) | null = null;
  let promptCount = 0;
  const adapter = {
    initialize: async () => ({
      authMethods: [],
      agentName: "fake",
      agentVersion: "1",
      commandLabel: "fake",
      commandLine: "fake",
      canLoadSession: true,
      canResumeSession: true,
      canUseHttpMcp: true,
      canUseSseMcp: false,
    }),
    onUpdate: (listener: (event: any) => void | Promise<void>) => {
      updateListener = listener;
      return () => {
        updateListener = null;
      };
    },
    onClose: () => () => undefined,
    onDiagnostics: () => () => undefined,
    onPermissionRequest: () => () => undefined,
    newSession: async () => ({ sessionId: "session-prompt-stop" }),
    loadSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    resumeSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    prompt: async ({ sessionId }: { sessionId: string }) => {
      promptCount += 1;
      if (args.promptError) {
        throw args.promptError;
      }
      const updates =
        typeof args.updates === "function"
          ? args.updates(promptCount)
          : args.updates || [];
      for (const update of updates) {
        await updateListener?.({
          sessionId,
          update,
        });
      }
      const assistantText =
        typeof args.assistantText === "function"
          ? args.assistantText(promptCount)
          : args.assistantText;
      if (typeof assistantText === "string") {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: assistantText,
            },
          },
        });
      }
      const cancelRequested =
        typeof args.cancelRequested === "function"
          ? args.cancelRequested(promptCount)
          : args.cancelRequested;
      return {
        stopReason: args.stopReason || "end_turn",
        cancelRequested,
        backendError: args.backendError,
      };
    },
    cancel: async () => undefined,
    setMode: async () => undefined,
    setModel: async () => undefined,
    authenticate: async () => undefined,
    close: async () => undefined,
  } satisfies AcpConnectionAdapter;
  return {
    adapter,
    getPromptCount: () => promptCount,
  };
}

function createDiagnosticBurstAdapter() {
  let updateListener: ((event: any) => void | Promise<void>) | null = null;
  let diagnosticListener: ((entry: any) => void | Promise<void>) | null = null;
  let resolvePromptStarted!: () => void;
  let resolvePromptRelease!: () => void;
  const promptStarted = new Promise<void>((resolve) => {
    resolvePromptStarted = resolve;
  });
  const promptRelease = new Promise<void>((resolve) => {
    resolvePromptRelease = resolve;
  });
  const adapter = {
    initialize: async () => ({
      authMethods: [],
      agentName: "fake",
      agentVersion: "1",
      commandLabel: "fake",
      commandLine: "fake",
      canLoadSession: true,
      canResumeSession: true,
      canUseHttpMcp: true,
      canUseSseMcp: false,
    }),
    onUpdate: (listener: (event: any) => void | Promise<void>) => {
      updateListener = listener;
      return () => {
        updateListener = null;
      };
    },
    onClose: () => () => undefined,
    onDiagnostics: (listener: (entry: any) => void | Promise<void>) => {
      diagnosticListener = listener;
      return () => {
        diagnosticListener = null;
      };
    },
    onPermissionRequest: () => () => undefined,
    newSession: async () => ({ sessionId: "session-diagnostic-burst" }),
    loadSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    resumeSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    prompt: async ({ sessionId }: { sessionId: string }) => {
      resolvePromptStarted();
      await promptRelease;
      await updateListener?.({
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
          },
        },
      });
      return { stopReason: "end_turn" };
    },
    cancel: async () => undefined,
    setMode: async () => undefined,
    setModel: async () => undefined,
    authenticate: async () => undefined,
    close: async () => undefined,
  } satisfies AcpConnectionAdapter;
  return {
    adapter,
    promptStarted,
    releasePrompt: () => resolvePromptRelease(),
    emitInfoDiagnostics: async (count: number) => {
      assert.isFunction(diagnosticListener);
      for (let index = 0; index < count; index += 1) {
        await diagnosticListener?.({
          id: `diagnostic-${index}`,
          ts: "2026-07-17T00:00:00.000Z",
          kind: "jsonrpc_trace",
          level: "info",
          message: "JSON-RPC trace",
          detail: `direction=in method=session/update index=${index}`,
        });
      }
    },
  };
}

async function runDemoAcpSkill(args: {
  root: string;
  entry: Awaited<ReturnType<typeof createSkill>>["entry"];
  adapter: AcpConnectionAdapter;
  backend?: BackendInstance;
  providerOptions?: Record<string, unknown>;
  createWorkspace?: AcpSkillRunnerDependencies["createWorkspace"];
  maxRepairRounds?: number;
}) {
  return executeAcpSkillRunnerJob({
    requestKind: ACP_SKILL_RUN_REQUEST_KIND,
    backend: args.backend || createBackend(),
    providerOptions: args.providerOptions,
    request: {
      kind: ACP_SKILL_RUN_REQUEST_KIND,
      skill_id: "demo-skill",
      fetch_type: "bundle",
    },
    dependencies: {
      scanRegistry: async () => ({
        entries: [args.entry],
        entriesById: { "demo-skill": args.entry },
        diagnostics: [],
      }),
      createWorkspace:
        args.createWorkspace ||
        ((workspaceArgs) =>
          createAcpSkillRunnerWorkspace({
            ...workspaceArgs,
            rootDir: args.root,
          })),
      createAdapter: async () => args.adapter,
      sharedSkillCatalogRootDir: path.join(args.root, "shared-catalog"),
      maxRepairRounds: args.maxRepairRounds,
    },
  });
}

function createRuntimeModelAdapter(args: {
  currentModelId?: string;
  setModelCalls: string[];
}) {
  let updateListener: ((event: any) => void | Promise<void>) | null = null;
  return {
    initialize: async () => ({
      authMethods: [],
      agentName: "fake",
      agentVersion: "1",
      commandLabel: "fake",
      commandLine: "fake",
      canLoadSession: true,
      canResumeSession: true,
      canUseHttpMcp: true,
      canUseSseMcp: false,
    }),
    onUpdate: (listener: (event: any) => void | Promise<void>) => {
      updateListener = listener;
      return () => {
        updateListener = null;
      };
    },
    onClose: () => () => undefined,
    onDiagnostics: () => () => undefined,
    onPermissionRequest: () => () => undefined,
    newSession: async () => ({
      sessionId: "session-runtime-model",
      models: {
        currentModelId: args.currentModelId || "",
        availableModels: [],
      },
    }),
    loadSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    resumeSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
    }),
    prompt: async ({ sessionId }: { sessionId: string }) => {
      await updateListener?.({
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
          },
        },
      });
      return { stopReason: "end_turn" };
    },
    cancel: async () => undefined,
    setMode: async () => undefined,
    setModel: async ({ modelId }: { sessionId: string; modelId: string }) => {
      args.setModelCalls.push(modelId);
    },
    authenticate: async () => undefined,
    close: async () => undefined,
  } satisfies AcpConnectionAdapter;
}

function createBackendWithRuntimeModels(args: {
  currentRawModelId: string;
  additionalRawModelIds?: string[];
}) {
  return createBackend({
    acp: {
      runtimeOptionsCache: {
        refreshedAt: "2026-06-12T00:00:00.000Z",
        modes: [],
        currentModeId: "",
        rawModels: [
          {
            id: args.currentRawModelId,
            label: args.currentRawModelId,
          },
          ...(args.additionalRawModelIds || []).map((modelId) => ({
            id: modelId,
            label: modelId,
          })),
          {
            id: "alibaba-coding-plan:qwen3.6-plus",
            label: "qwen3.6-plus",
          },
        ],
        currentRawModelId: args.currentRawModelId,
      },
    },
  });
}

async function createHostBridgeWrapperSkill(root: string) {
  const skillId = "zotero-bridge-cli";
  const skillDir = path.join(root, "skills_builtin", skillId);
  await fs.mkdir(path.join(skillDir, "assets"), { recursive: true });
  await fs.mkdir(path.join(skillDir, "references"), { recursive: true });
  await fs.writeFile(
    path.join(skillDir, "SKILL.md"),
    [
      "---",
      `name: ${skillId}`,
      "description: Host Bridge CLI wrapper",
      "---",
      "",
      "# Zotero Bridge CLI",
      "",
      "Read references/command-catalog.md.",
    ].join("\n"),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "references", "command-catalog.md"),
    "# Zotero Bridge command catalog\n",
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "output.schema.json"),
    JSON.stringify({ type: "object", additionalProperties: true }),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "runner.json"),
    JSON.stringify({
      id: skillId,
      execution_modes: ["auto"],
      schemas: { output: "assets/output.schema.json" },
    }),
    "utf8",
  );
  return {
    skillDir,
    entry: {
      skillId,
      description: "Host Bridge CLI wrapper",
      sourceKind: "builtin" as const,
      sourceDir: skillDir,
      skillMdPath: path.join(skillDir, "SKILL.md"),
      runnerJsonPath: path.join(skillDir, "assets", "runner.json"),
      checksum: "sha256:host-bridge-wrapper",
      diagnostics: [],
    },
  };
}

function createBackend(args: Partial<BackendInstance> = {}): BackendInstance {
  return {
    id: "acp-codex",
    displayName: "Codex ACP",
    type: "acp",
    baseUrl: "local://acp-codex",
    command: "npx",
    args: ["codex", "acp"],
    auth: { kind: "none" },
    ...args,
  };
}

function seedRecoveredRunBackendsForTests() {
  Zotero.Prefs.set(
    `${config.prefsPrefix}.backendsConfigJson`,
    JSON.stringify({
      schemaVersion: 2,
      backends: [
        createBackend({
          id: "backend-acp",
          displayName: "Test ACP",
          baseUrl: "local://backend-acp",
        }),
        createBackend({
          id: ACP_OPENCODE_BACKEND_ID,
          displayName: "OpenCode ACP",
          baseUrl: `local://${ACP_OPENCODE_BACKEND_ID}`,
          command: "opencode",
          args: ["acp"],
          acp: {
            agentFamily: "opencode",
          },
        }),
      ],
    }),
    true,
  );
}

describe("ACP SkillRunner-compatible runner", function () {
  beforeEach(function () {
    resetPluginStateStoreForTests();
    resetWorkflowTasks();
    resetAcpSkillRunsForTests();
    resetRuntimeCommandRegistryForTests();
    seedRecoveredRunBackendsForTests();
  });

  it("starts an ACP workflow without a global AbortController", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const abortControllerDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "AbortController",
    );
    try {
      Object.defineProperty(globalThis, "AbortController", {
        configurable: true,
        writable: true,
        value: undefined,
      });

      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter: createFinalOutputAdapter({ ok: true }),
      });

      assert.equal(result.status, "succeeded");
    } finally {
      if (abortControllerDescriptor) {
        Object.defineProperty(
          globalThis,
          "AbortController",
          abortControllerDescriptor,
        );
      } else {
        delete (globalThis as { AbortController?: unknown }).AbortController;
      }
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const errorCode of [-32601, -32602, -32603]) {
    const effortId = "high";
    it(`stops before prompting when explicit reasoning is rejected with ${errorCode}`, async function () {
      const root = await mkTempRoot();
      const { entry } = await createSkill(root);
      const { adapter, configSelections, getPromptCount } =
        createRejectedReasoningAdapter({
          effortId,
          errorCode,
        });
      try {
        let caught: unknown;
        try {
          await runDemoAcpSkill({
            root,
            entry,
            adapter,
            backend: createBackend({
              acp: {
                agentFamily: "kilo",
                runtimeOptionsCache: {
                  reasoningEfforts: [
                    { id: "high", label: "High" },
                    { id: "none", label: "None" },
                  ],
                  reasoningSource: "explicit",
                },
              },
            }),
            providerOptions: { acpReasoningEffort: effortId },
          });
        } catch (error) {
          caught = error;
        }
        assert.instanceOf(caught, Error);
        assert.include((caught as Error).message, "Invalid model reasoning");
        const diagnostic = (caught as AcpPromptFailureError).diagnostic;
        assert.equal(diagnostic.details.code, errorCode);
        assert.deepEqual(diagnostic.details.configurationRequest, {
          method: "session/set_config_option",
          configId: "reasoning",
          value: effortId,
        });
        assert.equal(getPromptCount(), 0);
        assert.deepEqual(configSelections, [`thought_level:${effortId}`]);
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    });
  }

  it("preserves backend reasoning errors", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, configSelections, getPromptCount } =
      createRejectedReasoningAdapter({
        effortId: "none",
        errorCode: -32000,
      });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({
          root,
          entry,
          adapter,
          backend: createBackend({
            acp: {
              agentFamily: "kilo",
              runtimeOptionsCache: {
                reasoningEfforts: [
                  { id: "high", label: "High" },
                  { id: "none", label: "None" },
                ],
                reasoningSource: "explicit",
              },
            },
          }),
          providerOptions: { acpReasoningEffort: "none" },
        });
      } catch (error) {
        caught = error;
      }
      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 0);
      assert.deepEqual(configSelections, ["thought_level:none"]);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a rejected raw MiniMax model value verbatim without prompting", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const requestedModelId = "m:minimax:MiniMax-M3.1-Flash-Preview:v:";
    const thinkingModelId = "m:minimax:MiniMax-M3.1-Flash-Preview:v:thinking";
    const setModelCalls: string[] = [];
    let promptCount = 0;
    let requestId = "";
    const base = createFinalOutputAdapter({ ok: true });
    const adapter = {
      ...base,
      newSession: async () => ({
        sessionId: "session-minimax-model",
        models: {
          currentModelId: thinkingModelId,
          availableModels: [
            { modelId: requestedModelId, name: "MiniMax M3.1 Flash" },
            { modelId: thinkingModelId, name: "MiniMax M3.1 Flash Thinking" },
          ],
        },
      }),
      prompt: async (request: { sessionId: string; message: string }) => {
        promptCount += 1;
        return base.prompt(request);
      },
      setModel: async ({ modelId }: { sessionId: string; modelId: string }) => {
        setModelCalls.push(modelId);
        throw new RequestError(-32603, "Internal error", {
          details: "Invalid model reasoning",
        });
      },
    } satisfies AcpConnectionAdapter;
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({
          root,
          entry,
          adapter,
          backend: createBackend(),
          providerOptions: { acpModelId: requestedModelId },
          createWorkspace: async (workspaceArgs) => {
            const workspace = await createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            });
            requestId = workspace.requestId;
            return workspace;
          },
        });
      } catch (error) {
        caught = error;
      }
      assert.instanceOf(caught, Error);
      assert.include((caught as Error).message, "Invalid model reasoning");
      assert.equal(
        (caught as AcpPromptFailureError).diagnostic.details.code,
        -32603,
      );
      assert.deepEqual(setModelCalls, [requestedModelId]);
      assert.equal(promptCount, 0);
      const record = getAcpSkillRunRecord(requestId);
      assert.equal(record?.acpModelId, thinkingModelId);
      assert.equal(record?.providerOptions?.acpModelId, requestedModelId);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects explicit reasoning when the selected model removes thought_level", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, setModelCalls, configSelections, getPromptCount } =
      createStagedRuntimeConfigAdapter({
        initialConfigOptions: [
          stagedSelectConfigOption({
            id: "model",
            category: "model",
            currentValue: "model-a",
            values: ["model-a", "model-b"],
          }),
          stagedSelectConfigOption({
            id: "reasoning",
            category: "thought_level",
            currentValue: "none",
            values: ["none", "high"],
          }),
        ],
        updateConfigOptions: () => [
          stagedSelectConfigOption({
            id: "model",
            category: "model",
            currentValue: "model-b",
            values: ["model-a", "model-b"],
          }),
        ],
      });
    let requestId = "";
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({
          root,
          entry,
          adapter,
          backend: createBackend(),
          providerOptions: {
            acpModelId: "model-b",
            acpReasoningEffort: "high",
          },
          createWorkspace: async (workspaceArgs) => {
            const workspace = await createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            });
            requestId = workspace.requestId;
            return workspace;
          },
        });
      } catch (error) {
        caught = error;
      }
      assert.instanceOf(caught, Error);
      assert.equal(
        (caught as AcpPromptFailureError).diagnostic.details.code,
        "provider_profile_option_unavailable",
      );
      assert.equal(getPromptCount(), 0);
      assert.deepEqual(setModelCalls, ["model-b"]);
      assert.deepEqual(configSelections, []);
      const details = readProviderProfileOptionFailureDetails(requestId);
      assert.equal(details?.optionKey, "acpReasoningEffort");
      assert.equal(details?.value, "high");
      assert.equal(details?.modelId, "model-b");
      assert.isString(details?.modeId);
      const record = getAcpSkillRunRecord(requestId);
      assert.equal(record?.providerOptions?.acpReasoningEffort, "high");
      assert.isUndefined(record?.acpReasoningEffort);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("applies explicit reasoning that only the selected model introduces", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, setModelCalls, configSelections, getPromptCount } =
      createStagedRuntimeConfigAdapter({
        initialConfigOptions: [
          stagedSelectConfigOption({
            id: "model",
            category: "model",
            currentValue: "model-a",
            values: ["model-a", "model-b"],
          }),
        ],
        updateConfigOptions: () => [
          stagedSelectConfigOption({
            id: "model",
            category: "model",
            currentValue: "model-b",
            values: ["model-a", "model-b"],
          }),
          stagedSelectConfigOption({
            id: "reasoning",
            category: "thought_level",
            currentValue: "none",
            values: ["none", "high"],
          }),
        ],
      });
    let requestId = "";
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend: createBackend(),
        providerOptions: { acpModelId: "model-b", acpReasoningEffort: "high" },
        createWorkspace: async (workspaceArgs) => {
          const workspace = await createAcpSkillRunnerWorkspace({
            ...workspaceArgs,
            rootDir: root,
          });
          requestId = workspace.requestId;
          return workspace;
        },
      });
      assert.equal(result.status, "succeeded");
      assert.deepEqual(setModelCalls, ["model-b"]);
      assert.deepEqual(configSelections, ["thought_level:high"]);
      assert.equal(getPromptCount(), 1);
      assert.equal(getAcpSkillRunRecord(requestId)?.acpReasoningEffort, "high");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const scenario of [
    {
      outcome: "applied",
      updatedReasoningValues: ["none", "low", "high"],
    },
    {
      outcome: "rejected",
      updatedReasoningValues: ["none", "low"],
    },
  ]) {
    it(
      "validates explicit reasoning against the selected model option set (" +
        scenario.outcome +
        ")",
      async function () {
        const root = await mkTempRoot();
        const { entry } = await createSkill(root);
        const { adapter, configSelections, getPromptCount } =
          createStagedRuntimeConfigAdapter({
            initialConfigOptions: [
              stagedSelectConfigOption({
                id: "model",
                category: "model",
                currentValue: "model-a",
                values: ["model-a", "model-b"],
              }),
              stagedSelectConfigOption({
                id: "reasoning",
                category: "thought_level",
                currentValue: "none",
                values: ["none", "high"],
              }),
            ],
            updateConfigOptions: () => [
              stagedSelectConfigOption({
                id: "model",
                category: "model",
                currentValue: "model-b",
                values: ["model-a", "model-b"],
              }),
              stagedSelectConfigOption({
                id: "reasoning",
                category: "thought_level",
                currentValue: "none",
                values: scenario.updatedReasoningValues,
              }),
            ],
          });
        let requestId = "";
        let caught: unknown;
        let status = "";
        try {
          const result = await runDemoAcpSkill({
            root,
            entry,
            adapter,
            backend: createBackend(),
            providerOptions: {
              acpModelId: "model-b",
              acpReasoningEffort: "high",
            },
            createWorkspace: async (workspaceArgs) => {
              const workspace = await createAcpSkillRunnerWorkspace({
                ...workspaceArgs,
                rootDir: root,
              });
              requestId = workspace.requestId;
              return workspace;
            },
          });
          status = result.status;
        } catch (error) {
          caught = error;
        } finally {
          await fs.rm(root, { recursive: true, force: true });
        }
        if (scenario.outcome === "applied") {
          assert.equal(status, "succeeded");
          assert.deepEqual(configSelections, ["thought_level:high"]);
          assert.equal(getPromptCount(), 1);
          assert.equal(
            getAcpSkillRunRecord(requestId)?.acpReasoningEffort,
            "high",
          );
          return;
        }
        assert.instanceOf(caught, Error);
        assert.equal(
          (caught as AcpPromptFailureError).diagnostic.details.code,
          "provider_profile_option_unavailable",
        );
        assert.deepEqual(configSelections, []);
        assert.equal(getPromptCount(), 0);
        const details = readProviderProfileOptionFailureDetails(requestId);
        assert.equal(details?.optionKey, "acpReasoningEffort");
        assert.equal(details?.value, "high");
        assert.equal(details?.modelId, "model-b");
      },
    );
  }

  for (const setterMode of ["absent", "false"] as const) {
    it(
      "reports an unavailable reasoning setter as a structured failure (" +
        setterMode +
        ")",
      async function () {
        const root = await mkTempRoot();
        const { entry } = await createSkill(root);
        const { adapter, configSelections, getPromptCount } =
          createStagedRuntimeConfigAdapter({
            setterMode,
            initialConfigOptions: [
              stagedSelectConfigOption({
                id: "model",
                category: "model",
                currentValue: "model-a",
                values: ["model-a", "model-b"],
              }),
              stagedSelectConfigOption({
                id: "reasoning",
                category: "thought_level",
                currentValue: "none",
                values: ["none", "high"],
              }),
            ],
            updateConfigOptions: () => [
              stagedSelectConfigOption({
                id: "model",
                category: "model",
                currentValue: "model-b",
                values: ["model-a", "model-b"],
              }),
              stagedSelectConfigOption({
                id: "reasoning",
                category: "thought_level",
                currentValue: "none",
                values: ["none", "high"],
              }),
            ],
          });
        let requestId = "";
        try {
          let caught: unknown;
          try {
            await runDemoAcpSkill({
              root,
              entry,
              adapter,
              backend: createBackend(),
              providerOptions: {
                acpModelId: "model-b",
                acpReasoningEffort: "high",
              },
              createWorkspace: async (workspaceArgs) => {
                const workspace = await createAcpSkillRunnerWorkspace({
                  ...workspaceArgs,
                  rootDir: root,
                });
                requestId = workspace.requestId;
                return workspace;
              },
            });
          } catch (error) {
            caught = error;
          }
          assert.instanceOf(caught, Error);
          assert.equal(
            (caught as AcpPromptFailureError).diagnostic.details.code,
            "provider_profile_option_unavailable",
          );
          assert.equal(getPromptCount(), 0);
          assert.deepEqual(
            configSelections,
            setterMode === "absent" ? [] : ["thought_level:high"],
          );
          const details = readProviderProfileOptionFailureDetails(requestId);
          assert.equal(details?.optionKey, "acpReasoningEffort");
          assert.equal(details?.value, "high");
          assert.equal(details?.modelId, "model-b");
        } finally {
          await fs.rm(root, { recursive: true, force: true });
        }
      },
    );
  }

  afterEach(async function () {
    await flushAcpSkillRunAuditTrailWritesForTests();
    setDebugModeOverrideForTests();
    setAssistantStreamingRenderEnabled(true);
    setAcpSkillRunRecoveryHandlerForTests(null);
    await shutdownAcpSkillRunConversations().catch(() => undefined);
    resetAcpWorkflowWorkspaceRegistryForTests();
    resetAcpSkillRunsForTests();
    resetWorkflowTasks();
    resetPluginStateStoreForTests();
    resetRuntimeCommandRegistryForTests();
  });

  it("keeps adapter diagnostic bursts out of canonical run persistence and publication", async function () {
    this.timeout(20_000);
    setDebugModeOverrideForTests(false);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const diagnosticAdapter = createDiagnosticBurstAdapter();
    let requestId = "";
    const changes: unknown[] = [];
    const unsubscribe = subscribeAcpSkillRunWorkspaceChanges((change) => {
      changes.push(change);
    });
    try {
      const runPromise = runDemoAcpSkill({
        root,
        entry,
        adapter: diagnosticAdapter.adapter,
        createWorkspace: async (workspaceArgs) => {
          const workspace = await createAcpSkillRunnerWorkspace({
            ...workspaceArgs,
            rootDir: root,
          });
          requestId = workspace.requestId;
          return workspace;
        },
      });
      await diagnosticAdapter.promptStarted;
      await flushAcpSkillRunRuntimeFileWritesForTests();
      await new Promise((resolve) => setTimeout(resolve, 30));
      changes.length = 0;

      const beforeRecord = getAcpSkillRunRecord(requestId);
      const beforeRunRow = listPluginRunStoreEntries("acp").find(
        (row) => row.requestId === requestId,
      );
      const beforeEventRows = listPluginRunEventStoreEntries({
        kind: "acp",
        runKey: beforeRunRow?.runKey || requestId,
      });
      const beforeProjection = {
        status: beforeRecord?.status,
        updatedAt: beforeRecord?.updatedAt,
        events: beforeRecord?.events,
        transcriptRevision: beforeRecord?.transcriptRevision,
        transcriptEventSeq: beforeRecord?.transcriptEventSeq,
        transcriptItemCount: beforeRecord?.transcriptItemCount,
        result: beforeRecord?.result,
        pendingPermission: beforeRecord?.pendingPermissionRequest,
        recoveryState: beforeRecord?.conversationRecoveryState,
      };

      await diagnosticAdapter.emitInfoDiagnostics(10_000);
      await new Promise((resolve) => setTimeout(resolve, 30));

      const afterRecord = getAcpSkillRunRecord(requestId);
      const afterRunRow = listPluginRunStoreEntries("acp").find(
        (row) => row.requestId === requestId,
      );
      const afterEventRows = listPluginRunEventStoreEntries({
        kind: "acp",
        runKey: afterRunRow?.runKey || requestId,
      });
      assert.deepEqual(
        {
          status: afterRecord?.status,
          updatedAt: afterRecord?.updatedAt,
          events: afterRecord?.events,
          transcriptRevision: afterRecord?.transcriptRevision,
          transcriptEventSeq: afterRecord?.transcriptEventSeq,
          transcriptItemCount: afterRecord?.transcriptItemCount,
          result: afterRecord?.result,
          pendingPermission: afterRecord?.pendingPermissionRequest,
          recoveryState: afterRecord?.conversationRecoveryState,
        },
        beforeProjection,
      );
      assert.deepEqual(afterRunRow, beforeRunRow);
      assert.deepEqual(afterEventRows, beforeEventRows);
      assert.deepEqual(changes, []);

      diagnosticAdapter.releasePrompt();
      const result = await runPromise;
      assert.equal(result.requestId, requestId);
      assert.equal(result.status, "succeeded");
      assert.equal(
        getAcpSkillRunRecord(requestId)?.outputConvergenceState,
        "final",
      );
    } finally {
      diagnosticAdapter.releasePrompt();
      unsubscribe();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("batches plugin-owned audit updates into one physical append", async function () {
    setDebugModeOverrideForTests(true);
    const root = await mkTempRoot();
    const runtimeDir = path.join(root, ".acp", "audit-burst.1");
    try {
      await Promise.all(
        Array.from({ length: 100 }, (_, index) =>
          appendAcpSkillRunAuditUpdate({
            requestId: "audit-burst",
            runtimeDir,
            event: {
              sessionId: "session-audit",
              update: {
                sessionUpdate: "usage_update",
                used: index,
                size: 100,
              },
            } as never,
          }),
        ),
      );

      await flushAcpSkillRunAuditTrailWrites(runtimeDir);

      const auditPath = path.join(runtimeDir, "acp-updates.ndjson");
      const lines = (await fs.readFile(auditPath, "utf8")).trim().split("\n");
      assert.lengthOf(lines, 100);
      const diagnostics = getBufferedWriteDiagnosticsForTests().find((entry) =>
        entry.key.endsWith("acp-updates.ndjson"),
      );
      assert.equal(diagnostics?.logicalEntries, 100);
      assert.equal(diagnostics?.physicalWriteCycles, 1);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const applyState of ["failed", "succeeded"] as const) {
    it(`keeps terminal ACP apply audit state when a close snapshot arrives late (${applyState})`, async function () {
      const root = await mkTempRoot();
      const requestId = "run-apply-audit-failure";
      const runtimeDir = path.join(root, ".acp", "apply-audit-failure.1");
      try {
        upsertAcpSkillRun({
          requestId,
          status: "running",
          backendStatus: "running",
          runtimeDir,
          sessionId: "session-apply-audit-failure",
          conversationState: "active",
          conversationRecoveryState: "connected",
          applyResultState: "pending",
        });

        await writeAcpSkillRunAuditFinalState({
          requestId,
          runtimeDir,
          status: "running",
          stderrText: "backend stderr before apply",
          transportLifecycle: {
            startedAt: "2026-10-20T00:00:00.000Z",
            exitCode: 1,
            exitSource: "natural-exit",
          },
        });
        markAcpSkillRunApplyResult({
          requestId,
          state: applyState,
          error: applyState === "failed" ? "apply exploded" : undefined,
        });
        await detachAcpSkillRunControllerAfterApplyResult({
          requestId,
          state: applyState,
        });
        await writeAcpSkillRunAuditFinalState({
          requestId,
          runtimeDir,
          status: "running",
          error: "stale close error",
        });

        const finalState = JSON.parse(
          await waitForTextFile(
            path.join(runtimeDir, "final-state.json"),
            /applyResultState/,
          ),
        );
        assert.equal(finalState.status, applyState);
        assert.equal(finalState.applyResultState, applyState);
        assert.equal(finalState.conversationState, "closed");
        if (applyState === "failed")
          assert.equal(finalState.error, "apply exploded");
        else assert.notProperty(finalState, "error");
        assert.include(
          finalState.stderr.preview,
          "backend stderr before apply",
        );
        assert.equal(finalState.transportLifecycle.exitSource, "natural-exit");
      } finally {
        await flushAcpSkillRunAuditTrailWritesForTests();
        await fs.rm(root, { recursive: true, force: true });
      }
    });
  }

  it("writes developer audit files under .acp for ACP skill runs", async function () {
    setDebugModeOverrideForTests(true);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter } = createPromptStopAdapter({
      updates: [
        {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          name: "demo.tool",
          status: "pending",
          rawInput: {
            authorization: "Bearer audit-tool-token",
            query: "find papers",
          },
        },
        {
          sessionUpdate: "usage_update",
          used: 12,
          size: 100,
        },
      ],
      assistantText: JSON.stringify({
        __SKILL_DONE__: true,
        ok: true,
      }),
    });
    let adapterFactoryArgs: any = null;

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend({
          env: {
            API_KEY: "backend-secret-key",
          },
        }),
        providerOptions: {
          apiKey: "provider-secret-key",
        },
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          input: {
            authorization: "Bearer audit-prompt-token",
            normal: "visible",
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (workspaceArgs) =>
            createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            }),
          createAdapter: async (adapterArgs) => {
            adapterFactoryArgs = adapterArgs;
            await adapterArgs.diagnosticCapture?.onAuditEvent?.({
              schema: "zotero-skills.acp.transport-audit.v1",
              ts: new Date().toISOString(),
              event: "adapter-test-audit",
              token: "transport-secret-token",
            });
            return adapter;
          },
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      await flushAcpSkillRunAuditTrailWritesForTests();
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(result.status, "succeeded");
      assert.equal(record?.auditTrail?.initialized, true);
      const files = record?.auditTrail?.files || {};
      assert.isString(files.readme);
      assert.isString(files.run);
      assert.isString(files.prompt);
      assert.isString(files.bridge);
      assert.isString(files.transport);
      assert.include(
        formatPortablePathForTest(files.run),
        "/.acp/demo-skill.1/run.json",
      );
      assert.include(
        formatPortablePathForTest(files.prompt),
        "/.acp/demo-skill.1/prompt.md",
      );
      assert.include(
        formatPortablePathForTest(files.finalState),
        "/.acp/demo-skill.1/final-state.json",
      );
      assert.include(
        formatPortablePathForTest(files.bridge),
        "/.acp/demo-skill.1/bridge.ndjson",
      );
      assert.include(
        formatPortablePathForTest(files.transport),
        "/.acp/demo-skill.1/transport.ndjson",
      );
      assert.equal(
        adapterFactoryArgs?.diagnosticCapture?.bridgeAuditFile,
        files.bridge,
      );

      const runJson = JSON.parse(await waitForTextFile(files.run));
      assert.equal(runJson.schema, "zotero-skills.acp.run-audit.v1");
      assert.equal(runJson.requestId, result.requestId);
      assert.equal(runJson.providerOptions.apiKey, "<redacted>");
      assert.include(
        formatPortablePathForTest(runJson.paths.runtimeDir),
        "/.acp/demo-skill.1",
      );

      const prompt = await waitForTextFile(files.prompt, /visible/);
      assert.include(prompt, "visible");
      assert.notInclude(prompt, "audit-prompt-token");
      assert.include(prompt, "<redacted>");

      const updatesText = await waitForTextFile(files.acpUpdates, /tool_call/);
      assert.notInclude(updatesText, "audit-tool-token");
      const updates = parseNdjson(updatesText);
      assert.isOk(updates.find((entry) => entry.updateKind === "tool_call"));
      assert.isOk(updates.find((entry) => entry.updateKind === "usage_update"));

      const timelineText = await waitForTextFile(
        files.timeline,
        /output-validation-succeeded/,
      );
      const timeline = parseNdjson(timelineText);
      assert.isOk(
        timeline.find((entry) => entry.stage === "workspace-created"),
      );
      assert.isOk(
        timeline.find((entry) => entry.stage === "output-validation-succeeded"),
      );

      const finalState = JSON.parse(
        await waitForTextFile(files.finalState, /running/),
      );
      assert.equal(finalState.schema, "zotero-skills.acp.final-state.v1");
      assert.equal(finalState.status, "running");
      assert.equal(finalState.applyResultState, "pending");

      markAcpSkillRunApplyResult({
        requestId: result.requestId,
        state: "succeeded",
      });
      await detachAcpSkillRunControllerAfterApplyResult({
        requestId: result.requestId,
        state: "succeeded",
      });
      const appliedFinalState = JSON.parse(
        await waitForTextFile(
          files.finalState,
          /"applyResultState": "succeeded"/,
        ),
      );
      assert.equal(appliedFinalState.status, "succeeded");
      assert.equal(appliedFinalState.applyResultState, "succeeded");
      assert.equal(appliedFinalState.conversationState, "closed");

      const transportAudit = await waitForTextFile(
        files.transport,
        /adapter-test-audit/,
      );
      assert.include(transportAudit, "adapter-test-audit");
      assert.notInclude(transportAudit, "transport-secret-token");
      assert.include(transportAudit, "<redacted>");

      const runtimeLogs = await waitForTextFile(
        files.runtimeLogs,
        /acp-skillrunner-start/,
      );
      assert.include(runtimeLogs, result.requestId);
    } finally {
      await flushAcpSkillRunAuditTrailWritesForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("skips high-volume ACP audit files when debug mode is disabled", async function () {
    setDebugModeOverrideForTests(false);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter } = createPromptStopAdapter({
      updates: [
        {
          sessionUpdate: "usage_update",
          used: 12,
          size: 100,
        },
      ],
      assistantText: JSON.stringify({
        __SKILL_DONE__: true,
        ok: true,
      }),
    });
    let adapterFactoryArgs: any = null;

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          input: {},
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (workspaceArgs) =>
            createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            }),
          createAdapter: async (adapterArgs) => {
            adapterFactoryArgs = adapterArgs;
            await adapterArgs.diagnosticCapture?.onAuditEvent?.({
              schema: "zotero-skills.acp.transport-audit.v1",
              ts: new Date().toISOString(),
              event: "adapter-test-audit",
            });
            return adapter;
          },
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      await flushAcpSkillRunAuditTrailWritesForTests();
      const record = getAcpSkillRunRecord(result.requestId);
      const files = record?.auditTrail?.files || {};

      assert.equal(result.status, "succeeded");
      assert.isUndefined(adapterFactoryArgs?.diagnosticCapture);
      assert.isFalse(await fileExists(files.timeline));
      assert.isFalse(await fileExists(files.acpUpdates));
      assert.isFalse(await fileExists(files.bridge));
      assert.isFalse(await fileExists(files.transport));
      assert.isTrue(await fileExists(files.run));
      assert.isTrue(await fileExists(files.finalState));
    } finally {
      await flushAcpSkillRunAuditTrailWritesForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("namespaces ACP audit runtime dirs in reused workspaces", async function () {
    const root = await mkTempRoot();
    const workflowRunId = "workflow-run-acp-audit-namespace";
    try {
      const prepare = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: "backend-acp",
        skillId: "prepare-skill",
        workflowId: "workflow",
        jobId: "job",
        workflowWorkspace: {
          mode: "new",
          workflowRunId,
        },
      });
      const core = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: "backend-acp",
        skillId: "core-skill",
        workflowId: "workflow",
        jobId: "job",
        workflowWorkspace: {
          mode: "reuse",
          workflowRunId,
        },
      });
      const finalize = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: "backend-acp",
        skillId: "finalize-skill",
        workflowId: "workflow",
        jobId: "job",
        workflowWorkspace: {
          mode: "reuse",
          workflowRunId,
        },
      });
      const repeatedCore = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: "backend-acp",
        skillId: "core-skill",
        workflowId: "workflow",
        jobId: "job",
        workflowWorkspace: {
          mode: "reuse",
          workflowRunId,
        },
      });

      assert.equal(core.workspaceDir, prepare.workspaceDir);
      assert.equal(finalize.workspaceDir, prepare.workspaceDir);
      assert.equal(repeatedCore.workspaceDir, prepare.workspaceDir);

      assert.include(
        formatPortablePathForTest(prepare.resultJsonPath),
        "/result/prepare-skill.1/result.json",
      );
      assert.include(
        formatPortablePathForTest(prepare.inputManifestPath),
        "/.acp/prepare-skill.1/input_manifest.json",
      );
      assert.include(
        formatPortablePathForTest(prepare.runtimeDir),
        "/.acp/prepare-skill.1",
      );
      assert.include(
        formatPortablePathForTest(core.runtimeDir),
        "/.acp/core-skill.1",
      );
      assert.include(
        formatPortablePathForTest(finalize.runtimeDir),
        "/.acp/finalize-skill.1",
      );
      assert.include(
        formatPortablePathForTest(repeatedCore.runtimeDir),
        "/.acp/core-skill.2",
      );
      assert.notEqual(core.runtimeDir, repeatedCore.runtimeDir);

      await fs.stat(path.join(prepare.workspaceDir, ".acp", "prepare-skill.1"));
      await fs.stat(path.join(prepare.workspaceDir, ".acp", "core-skill.1"));
      assert.isFalse(
        await fileExists(path.join(prepare.workspaceDir, ".audit")),
      );
      await fs.stat(path.join(prepare.workspaceDir, ".acp", "core-skill.2"));
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not fail ACP skill runs when .acp audit files cannot be written", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const runtimeFile = path.join(root, "runtime-file");
    await fs.writeFile(runtimeFile, "not a directory", "utf8");

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: async (workspaceArgs) => {
            const workspace = await createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            });
            return {
              ...workspace,
              runtimeDir: runtimeFile,
            };
          },
          createAdapter: async () => createFinalOutputAdapter({ ok: true }),
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(result.status, "succeeded");
      assert.equal(record?.auditTrail?.initialized, false);
      assert.match(
        record?.auditTrail?.lastError || "",
        /directory|file|exist/i,
      );
    } finally {
      await flushAcpSkillRunAuditTrailWritesForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("resolves agent families and builds family-specific and dynamic Chat skill roots", async function () {
    const root = await mkTempRoot();
    const codex = createBackend();
    assert.equal(resolveAcpAgentFamily(codex), "codex");
    assert.deepEqual(
      buildAcpSkillInjectionPlan({ backend: codex, workspaceDir: root })
        .skillRoots.map((entry) => entry.replace(/\\/g, "/"))
        .map((entry) => entry.slice(root.replace(/\\/g, "/").length + 1)),
      [".agents/skills", ".codex/skills"],
    );

    const claude = createBackend({
      id: "backend-acp-claude-code",
      command: "npx",
      args: ["@agentclientprotocol/claude-agent-acp@latest"],
    });
    assert.equal(resolveAcpAgentFamily(claude), "claude-code");

    const legacyClaude = createBackend({
      id: "backend-acp-legacy-claude-code",
      command: "npx",
      args: ["@zed-industries/claude-code-acp@latest"],
    });
    assert.equal(resolveAcpAgentFamily(legacyClaude), "claude-code");

    const kilo = createBackend({
      id: "backend-acp-kilo",
      command: "kilo",
      args: ["acp"],
    });
    assert.equal(resolveAcpAgentFamily(kilo), "kilo");
    assert.deepEqual(
      buildAcpSkillInjectionPlan({ backend: kilo, workspaceDir: root })
        .skillRoots.map((entry) => entry.replace(/\\/g, "/"))
        .map((entry) => entry.slice(root.replace(/\\/g, "/").length + 1)),
      [".agents/skills", ".kilo/skills"],
    );

    const overridden = createBackend({
      acp: {
        agentFamily: "qwen-code",
        skillRoots: [".custom/skills"],
      },
    });
    const plan = buildAcpSkillInjectionPlan({
      backend: overridden,
      workspaceDir: root,
    });
    assert.equal(plan.family, "qwen-code");
    assert.match(plan.skillRoots[0].replace(/\\/g, "/"), /\.custom\/skills$/);

    const expectedRootsByFamily = {
      codex: [".agents/skills", ".codex/skills"],
      "claude-code": [".agents/skills", ".claude/skills"],
      opencode: [".agents/skills", ".opencode/skills"],
      "gemini-cli": [".agents/skills", ".gemini/skills"],
      "qwen-code": [".agents/skills", ".qwen/skills"],
      kilo: [".agents/skills", ".kilo/skills"],
      codebuddy: [".agents/skills", ".codebuddy/skills"],
      "kimi-code": [".agents/skills", ".kimi-code/skills"],
      unknown: [".agents/skills"],
      hermes: [],
    } as const;
    for (const [family, expectedRoots] of Object.entries(
      expectedRootsByFamily,
    )) {
      assert.deepEqual(
        defaultAcpSkillRootsForFamily(
          family as keyof typeof expectedRootsByFamily,
        ),
        [...expectedRoots],
        family,
      );
    }

    const codebuddy = createBackend({
      id: "backend-acp-codebuddy",
      command: "cbc",
      args: ["--acp"],
      enabled: false,
    });
    assert.equal(resolveAcpAgentFamily(codebuddy), "codebuddy");
    assert.equal(
      resolveAcpAgentFamily(
        createBackend({
          id: "backend-acp-token-boundary",
          displayName: "Token Boundary ACP",
          command: "abcbc",
          args: [],
        }),
      ),
      "unknown",
    );
    const kimi = createBackend({
      id: "backend-acp-kimi",
      command: "kimi",
      args: ["acp"],
    });
    assert.equal(resolveAcpAgentFamily(kimi), "kimi-code");

    assert.deepEqual(
      buildAcpChatSkillInjectionPlan({
        backends: [overridden, codebuddy, kimi],
        workspaceDir: root,
      }).relativeSkillRoots,
      [
        ".agents/skills",
        ".qwen/skills",
        ".custom/skills",
        ".codebuddy/skills",
        ".kimi-code/skills",
      ],
    );
  });

  it("skips initial ACP model setting when the session already reports the target raw model", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const setModelCalls: string[] = [];
    const currentModelId = "alibaba-coding-plan:qwen3.7-plus";
    const adapter = createRuntimeModelAdapter({
      currentModelId,
      setModelCalls,
    });

    const result = await runDemoAcpSkill({
      root,
      entry,
      adapter,
      backend: createBackendWithRuntimeModels({
        currentRawModelId: currentModelId,
      }),
      providerOptions: {
        acpModelId: currentModelId,
      },
    });

    assert.equal(result.status, "succeeded");
    assert.deepEqual(setModelCalls, []);
  });

  it("keeps initial ACP model setting when the requested raw model differs from the session current model", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const setModelCalls: string[] = [];
    const adapter = createRuntimeModelAdapter({
      currentModelId: "alibaba-coding-plan:qwen3.7-plus",
      setModelCalls,
    });
    adapter.newSession = async () => ({
      sessionId: "session-runtime-model",
      models: {
        currentModelId: "alibaba-coding-plan:qwen3.7-plus",
        availableModels: [
          {
            modelId: "alibaba-coding-plan:qwen3.6-plus",
            name: "qwen3.6-plus",
          },
          {
            modelId: "alibaba-coding-plan:qwen3.7-plus",
            name: "qwen3.7-plus",
          },
        ],
      },
    });

    const result = await runDemoAcpSkill({
      root,
      entry,
      adapter,
      backend: createBackendWithRuntimeModels({
        currentRawModelId: "alibaba-coding-plan:qwen3.7-plus",
      }),
      providerOptions: {
        acpModelId: "alibaba-coding-plan:qwen3.6-plus",
      },
    });

    assert.equal(result.status, "succeeded");
    assert.deepEqual(setModelCalls, ["alibaba-coding-plan:qwen3.6-plus"]);
  });

  it("uses workflow i18n for ACP skill run skill names", async function () {
    this.timeout(5000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const workflowId = "localized-acp-skill-workflow";
    const workflowRoot = path.join(root, "workflows", workflowId);
    await fs.mkdir(path.join(workflowRoot, "hooks"), { recursive: true });
    await fs.writeFile(
      path.join(workflowRoot, "workflow.json"),
      JSON.stringify({
        schemaVersion: 2,
        id: workflowId,
        label: "Localized ACP Skill Workflow",
        provider: "acp",
        trigger: { requiresSelection: false },
        inputs: {
          member: { kind: "selection" },
          grouping: { mode: "all" },
        },
        validateSelection: {
          select: { policy: "selection" },
          filters: [],
        },
        request: {
          kind: "skillrunner.job.v1",
          create: {
            skill_id: "demo-skill",
            mode: "auto",
          },
        },
        i18n: {
          defaultLocale: "zh-CN",
          messages: {
            "zh-CN": {
              "skills.demo-skill.name": "本地化 ACP 技能",
            },
          },
        },
        hooks: {
          applyResult: "hooks/applyResult.mjs",
        },
      }),
      "utf8",
    );
    await fs.writeFile(
      path.join(workflowRoot, "hooks", "applyResult.mjs"),
      "export async function applyResult() { return { ok: true }; }\n",
      "utf8",
    );

    try {
      await rescanWorkflowRegistry({
        workflowsDir: path.join(root, "workflows"),
      });
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          parameter: {
            workflowId,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [{ ...entry, skillName: "Runner Demo Skill" }],
            entriesById: {
              "demo-skill": { ...entry, skillName: "Runner Demo Skill" },
            },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => createFinalOutputAdapter({ ok: true }),
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      assert.equal(result.status, "succeeded");
      assert.equal(
        getAcpSkillRunRecord(result.requestId)?.skillName,
        "本地化 ACP 技能",
      );
    } finally {
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("synthesizes ACP effective runtime hard timeout like SkillRunner", function () {
    const request = {
      kind: ACP_SKILL_RUN_REQUEST_KIND,
      skill_id: "demo-skill",
      runtime_options: {},
    };
    const runnerJson = {
      runtime: {
        default_options: {
          hard_timeout_seconds: 45,
          unknown_key: 1,
        },
      },
    };

    const fromRunner = resolveAcpSkillRunEffectiveRuntimeOptions({
      request,
      runnerJson,
    });
    assert.equal(fromRunner.hardTimeoutSeconds, 45);
    assert.equal(fromRunner.hardTimeoutSource, "runner");
    assert.notProperty(fromRunner.runtimeOptions, "unknown_key");
    assert.notProperty(request.runtime_options, "hard_timeout_seconds");

    const fromRequest = resolveAcpSkillRunEffectiveRuntimeOptions({
      request: {
        ...request,
        runtime_options: { hard_timeout_seconds: 9 },
      },
      runnerJson,
    });
    assert.equal(fromRequest.hardTimeoutSeconds, 9);
    assert.equal(fromRequest.hardTimeoutSource, "request");

    const fromProviderOption = resolveAcpSkillRunEffectiveRuntimeOptions({
      request,
      runnerJson,
      providerOptions: { hard_timeout_seconds: 7 },
    });
    assert.equal(fromProviderOption.hardTimeoutSeconds, 7);
    assert.equal(fromProviderOption.hardTimeoutSource, "request");

    const providerOptionWinsRequest = resolveAcpSkillRunEffectiveRuntimeOptions(
      {
        request: {
          ...request,
          runtime_options: { hard_timeout_seconds: 9 },
        },
        runnerJson,
        providerOptions: { hard_timeout_seconds: 7 },
      },
    );
    assert.equal(providerOptionWinsRequest.hardTimeoutSeconds, 7);
    assert.equal(providerOptionWinsRequest.hardTimeoutSource, "request");

    const fallback = resolveAcpSkillRunEffectiveRuntimeOptions({
      request: {
        ...request,
        runtime_options: { hard_timeout_seconds: "bad" },
      },
      runnerJson: {},
    });
    assert.equal(fallback.hardTimeoutSeconds, 1200);
    assert.equal(fallback.hardTimeoutSource, "default");
  });

  it("disconnects auto ACP skill runs recoverably when hard timeout expires", async function () {
    this.timeout(5000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
    });
    let cancelCount = 0;
    let closeCount = 0;
    let releasePrompt: (() => void) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-hard-timeout" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async () => {
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        cancelCount += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCount += 1;
        releasePrompt?.();
      },
    };

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "auto",
            hard_timeout_seconds: 1,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      const record = getAcpSkillRunRecord(result.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(result.status, "deferred");
      assert.equal(record?.status, "running");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.notEqual(record?.status, "failed");
      assert.notEqual(record?.status, "canceled");
      assert.equal(cancelCount, 1);
      assert.equal(closeCount, 1);
      assert.include(stages, "hard-timeout-disconnect-requested");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("starts initial ACP hard timeout after session setup reaches prompt", async function () {
    this.timeout(6000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let promptCount = 0;
    let cancelCount = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => {
        await delay(1200);
        return { sessionId: "session-slow-initial-setup" };
      },
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({
                __SKILL_DONE__: true,
                ok: true,
              }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => {
        cancelCount += 1;
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "auto",
            hard_timeout_seconds: 1,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      const record = getAcpSkillRunRecord(result.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(promptCount, 1);
      assert.equal(cancelCount, 0);
      assert.equal(record?.status, "running");
      assert.notInclude(stages, "hard-timeout-disconnect-requested");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("settles received ACP transcript before hard timeout disconnect cleanup", async function () {
    this.timeout(5000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let releasePrompt: (() => void) | null = null;
    const transcriptText = "received transcript before timeout";
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-timeout-transcript" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: transcriptText,
            },
          },
        });
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        releasePrompt?.();
      },
    };

    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "auto",
            hard_timeout_seconds: 1,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      const record = getAcpSkillRunRecord(result.requestId);
      const transcriptItems = await readRunTranscriptItems(result.requestId);
      const messageIndex = transcriptItems.findIndex(
        (item: any) =>
          item.kind === "message" &&
          item.role === "assistant" &&
          item.text === transcriptText,
      );
      const message = transcriptItems[messageIndex] as any;
      const noticeIndex = transcriptItems.findIndex(
        (item: any) =>
          item.kind === "status" && item.label === "hard-timeout-disconnect",
      );
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(result.status, "deferred");
      assert.equal(record?.conversationState, "closed");
      assert.equal(message?.state, "complete");
      assert.isAbove(noticeIndex, messageIndex);
      assert.include(stages, "hard-timeout-disconnect-requested");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("pauses ACP hard timeout while a permission request is pending and restarts after resolution", async function () {
    this.timeout(7000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
    });
    let permissionListener: ((request: any) => void | Promise<void>) | null =
      null;
    let requestId = "";
    let cancelCount = 0;
    let closeCount = 0;
    const promptWait = createDeferred();
    let execution: ReturnType<typeof executeAcpSkillRunnerJob> | null = null;
    let teardownStarted = false;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: (
        listener: (request: any) => void | Promise<void>,
      ) => {
        permissionListener = listener;
        return () => {
          permissionListener = null;
        };
      },
      newSession: async () => ({ sessionId: "session-permission-timeout" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        if (!teardownStarted) {
          await permissionListener?.({
            requestId: "permission-timeout-pause",
            sessionId,
            toolCallId: "tool-timeout-pause",
            toolTitle: "Run protected tool",
            source: "acp-tool-call",
            summary: "Run protected tool.",
            requestedAt: "2026-06-05T00:00:00.000Z",
            options: [
              {
                optionId: "approve",
                kind: "allow_once",
                name: "Approve",
              },
            ],
            resolve: () => undefined,
          });
        }
        await promptWait.promise;
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        cancelCount += 1;
        promptWait.resolve();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCount += 1;
        promptWait.resolve();
      },
    };

    try {
      execution = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "auto",
            hard_timeout_seconds: 1,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: async (workspaceArgs) => {
            const workspace = await createAcpSkillRunnerWorkspace({
              ...workspaceArgs,
              rootDir: root,
            });
            requestId = workspace.requestId;
            return workspace;
          },
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      await delay(1200);
      const pausedRecord = getAcpSkillRunRecord(requestId);
      const pausedStages = (pausedRecord?.events || []).map(
        (event) => event.stage,
      );
      assert.isOk(pausedRecord?.pendingPermission);
      assert.equal(cancelCount, 0);
      assert.equal(closeCount, 0);
      assert.notInclude(pausedStages, "hard-timeout-disconnect-requested");

      resolveAcpSkillRunPermissionRequest({
        runRequestId: requestId,
        permissionRequestId: "permission-timeout-pause",
        outcome: "selected",
        optionId: "approve",
      });

      const result = await execution;
      const resumedRecord = getAcpSkillRunRecord(result.requestId);
      const resumedStages = (resumedRecord?.events || []).map(
        (event) => event.stage,
      );
      assert.equal(result.status, "deferred");
      assert.equal(cancelCount, 1);
      assert.equal(closeCount, 1);
      assert.include(resumedStages, "hard-timeout-disconnect-requested");
      assert.isNull(resumedRecord?.pendingPermission || null);
    } finally {
      teardownStarted = true;
      const pendingPermission = requestId
        ? getAcpSkillRunRecord(requestId)?.pendingPermission
        : null;
      if (pendingPermission) {
        resolveAcpSkillRunPermissionRequest({
          runRequestId: requestId,
          permissionRequestId: pendingPermission.requestId,
          outcome: "cancelled",
        });
      }
      promptWait.resolve();
      await execution?.catch(() => undefined);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      await flushAcpSkillRunAuditTrailWritesForTests();
      await flushAcpSkillRunRuntimeFileWritesForTests();
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100,
      });
    }
  });

  it("removes terminal ACP skill runs from the active run projection", function () {
    recordWorkflowTaskUpdate(
      makeAcpWorkflowTaskJob({
        requestId: "acp-terminal-sync",
        state: "running",
      }),
    );
    assert.sameMembers(
      listActiveWorkflowTasks().map((entry) => entry.requestId),
      ["acp-terminal-sync"],
    );

    upsertAcpSkillRun({
      requestId: "acp-terminal-sync",
      backendId: "backend-acp",
      backendType: "acp",
      status: "succeeded",
    });

    assert.notInclude(
      listAcpSkillRunSummaries({ activeOnly: true }).map(
        (entry) => entry.requestId,
      ),
      "acp-terminal-sync",
    );
    const carrier = listWorkflowTasks().find(
      (entry) => entry.requestId === "acp-terminal-sync",
    );
    assert.equal(carrier?.state, "running");
  });

  it("keeps non-terminal ACP skill run state in the active run projection", function () {
    recordWorkflowTaskUpdate(
      makeAcpWorkflowTaskJob({
        requestId: "acp-waiting-sync",
        state: "running",
      }),
    );

    upsertAcpSkillRun({
      requestId: "acp-waiting-sync",
      backendId: "backend-acp",
      backendType: "acp",
      status: "waiting_user",
      conversationState: "closed",
      conversationRecoveryState: "available",
      connectionActionState: "idle",
      activePrompt: false,
    });

    const carrier = listWorkflowTasks().find(
      (entry) => entry.requestId === "acp-waiting-sync",
    );
    assert.equal(carrier?.state, "running");
    assert.include(
      listAcpSkillRunSummaries({ activeOnly: true }).map(
        (entry) => entry.requestId,
      ),
      "acp-waiting-sync",
    );
  });

  it("projects a disconnected waiting Skills run as waiting with resident reconnect controls", async function () {
    upsertAcpSkillRun({
      requestId: "acp-waiting-surface",
      backendId: "backend-acp",
      backendType: "acp",
      backendLabel: "ACP Backend",
      workspaceDir: "/workspace/acp-waiting-surface",
      sessionId: "session-waiting",
      status: "waiting_user",
      conversationState: "closed",
      conversationRecoveryState: "available",
      connectionActionState: "idle",
      activePrompt: false,
    });

    const regions = await readAcpSkillRunWorkspaceRegions({
      requestId: "acp-waiting-surface",
      kinds: ["owner-control", "composer", "owner-presentation"],
    });

    assert.deepInclude(regions["owner-control"]?.connection, {
      connected: false,
      canConnect: true,
      canDisconnect: false,
    });
    assert.equal(regions["owner-control"]?.hint.kind, "waiting_user");
    assert.equal(regions.composer?.reply.status, "disabled");
    assert.deepEqual(regions["owner-presentation"]?.metadata, [
      { fieldId: "backend", value: "ACP Backend" },
      { fieldId: "workspace", value: "/workspace/acp-waiting-surface" },
    ]);
  });

  it("projects an interrupted connected Skills turn as waiting for a reply", async function () {
    upsertAcpSkillRun({
      requestId: "acp-interrupted-surface",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-interrupted",
      status: "running",
      conversationState: "active",
      conversationRecoveryState: "connected",
      connectionActionState: "idle",
      replyState: "idle",
      promptInterruptState: "forced",
      activePrompt: false,
    });

    const regions = await readAcpSkillRunWorkspaceRegions({
      requestId: "acp-interrupted-surface",
      kinds: ["owner-control", "composer"],
    });

    assert.equal(regions["owner-control"]?.hint.kind, "waiting_user");
    assert.equal(regions.composer?.reply.status, "enabled");
  });

  it("keeps both sequence skill and workflow roles in the Skills subtitle when their labels match", async function () {
    upsertAcpSkillRun({
      requestId: "acp-sequence-subtitle",
      backendId: "backend-acp",
      backendType: "acp",
      status: "waiting_user",
      skillName: "📊 文献分析",
      workflowLabel: "📊 文献分析",
      sequenceStepId: "digest",
      sequenceStepIndex: 0,
    });
    selectAcpSkillRun("acp-sequence-subtitle");

    const regions = await readAcpSkillRunWorkspaceRegions({
      requestId: "acp-sequence-subtitle",
      kinds: ["owner-presentation"],
    });
    const navigation = await ACP_SKILLS_WORKSPACE_ADAPTER.readOwnerNavigation();
    const expectedSubtitle = "1️⃣ 📊 文献分析/📊 文献分析";

    assert.equal(regions["owner-presentation"]?.subtitle, expectedSubtitle);
    assert.equal(
      navigation.entries.find(
        (entry) => entry.owner.requestId === "acp-sequence-subtitle",
      )?.subtitle,
      expectedSubtitle,
    );
  });

  it("removes archived ACP skill runs from the active run projection", function () {
    recordWorkflowTaskUpdate(
      makeAcpWorkflowTaskJob({
        requestId: "acp-archived-sync",
        state: "running",
      }),
    );
    upsertAcpSkillRun({
      requestId: "acp-archived-sync",
      backendId: "backend-acp",
      backendType: "acp",
      status: "running",
    });

    upsertAcpSkillRun({
      requestId: "acp-archived-sync",
      archivedAt: "2026-05-23T01:01:00.000Z",
    });

    assert.notInclude(
      listAcpSkillRunSummaries({ activeOnly: true }).map(
        (entry) => entry.requestId,
      ),
      "acp-archived-sync",
    );
  });

  it("cleans recoverable ACP skill run carrier rows on startup", function () {
    recordWorkflowTaskUpdate(
      makeAcpWorkflowTaskJob({
        requestId: "acp-recoverable-startup",
        state: "running",
      }),
    );
    upsertAcpSkillRun({
      requestId: "acp-recoverable-startup",
      backendId: "backend-acp",
      backendType: "acp",
      status: "running",
      conversationState: "active",
      conversationRecoveryState: "connected",
      activePrompt: true,
    });

    const result = reconcileAcpSkillRunWorkflowTasksOnStartup();

    assert.equal(result.recoverableCount, 1);
    assert.equal(result.failedCount, 0);
    assert.deepEqual(listActiveWorkflowTasks(), []);
    const run = getAcpSkillRunRecord("acp-recoverable-startup");
    assert.equal(run?.status, "running");
    assert.equal(run?.conversationState, "closed");
    assert.equal(run?.conversationRecoveryState, "available");
    assert.equal(run?.activePrompt, false);
  });

  it("fails non-recoverable ACP skill run workflow tasks on startup", function () {
    recordWorkflowTaskUpdate(
      makeAcpWorkflowTaskJob({
        requestId: "acp-nonrecoverable-startup",
        state: "running",
      }),
    );
    upsertAcpSkillRun({
      requestId: "acp-nonrecoverable-startup",
      backendId: "backend-acp",
      backendType: "acp",
      status: "running",
      conversationRecoveryState: "unavailable",
    });

    const result = reconcileAcpSkillRunWorkflowTasksOnStartup();

    assert.equal(result.failedCount, 1);
    assert.deepEqual(
      listActiveWorkflowTasks().map((entry) => entry.requestId),
      [],
    );
    const run = getAcpSkillRunRecord("acp-nonrecoverable-startup");
    assert.equal(run?.status, "failed");
    const task = listWorkflowTasks().find(
      (entry) => entry.requestId === "acp-nonrecoverable-startup",
    );
    assert.isUndefined(task);
  });

  it("fails a non-recoverable workflow run when its transient task row is absent on startup", function () {
    upsertAcpSkillRun({
      requestId: "acp-orphaned-startup",
      backendId: "backend-acp",
      backendType: "acp",
      workflowId: "debug-apply-single-result",
      status: "running",
      conversationState: "starting",
      conversationRecoveryState: "unavailable",
    });

    const result = reconcileAcpSkillRunWorkflowTasksOnStartup();

    assert.equal(result.failedCount, 1);
    const run = getAcpSkillRunRecord("acp-orphaned-startup");
    assert.equal(run?.status, "failed");
    const recoveryEvents = run?.events.filter(
      (event) => event.stage === "startup-recovery-unavailable",
    );
    assert.lengthOf(recoveryEvents || [], 1);
    assert.equal(recoveryEvents?.[0].details?.reason, "startup_reconcile");
  });

  it("migrates legacy recoverable failed ACP run records on hydrate", function () {
    const updatedAt = "2026-06-12T08:00:00.000Z";
    upsertPluginRunStoreEntry("acp", {
      runKey: "acp-legacy-recoverable-failed",
      requestId: "acp-legacy-recoverable-failed",
      backendId: "backend-acp",
      state: "failed",
      updatedAt,
      payload: JSON.stringify({
        requestId: "acp-legacy-recoverable-failed",
        status: "failed",
        backendStatus: "failed",
        backendId: "backend-acp",
        backendType: "acp",
        sessionId: "session-legacy",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "pending",
        createdAt: updatedAt,
        updatedAt,
        events: [],
      }),
    });

    const record = getAcpSkillRunRecord("acp-legacy-recoverable-failed");

    assert.equal(record?.status, "failed_retriable");
    assert.equal(record?.backendStatus, "failed_retriable");
    assert.include(
      listAcpSkillRuns({ activeOnly: true }).map((run) => run.requestId),
      "acp-legacy-recoverable-failed",
    );
    assert.include(
      (record?.events || []).map((event) => event.stage),
      "legacy-status-migrated",
    );
  });

  it("keeps legacy terminal failed sessions failed and independently recoverable", function () {
    const updatedAt = "2026-06-12T08:00:00.000Z";
    upsertPluginRunStoreEntry("acp", {
      runKey: "acp-legacy-terminal-failed",
      requestId: "acp-legacy-terminal-failed",
      backendId: "backend-acp",
      state: "failed",
      updatedAt,
      payload: JSON.stringify({
        requestId: "acp-legacy-terminal-failed",
        status: "failed",
        backendStatus: "failed",
        backendId: "backend-acp",
        backendType: "acp",
        sessionId: "session-legacy-terminal",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "failed",
        error: "original terminal failure",
        createdAt: updatedAt,
        updatedAt,
        events: [],
      }),
    });

    const record = getAcpSkillRunRecord("acp-legacy-terminal-failed");

    assert.equal(record?.status, "failed");
    assert.equal(record?.backendStatus, "failed");
    assert.equal(record?.error, "original terminal failure");
    assert.isTrue(isEligibleForPostTerminalAcpSkillRunConversation(record));
    assert.notInclude(
      (record?.events || []).map((event) => event.stage),
      "legacy-status-migrated",
    );
  });

  it("normalizes stale terminal conversation activity on startup", function () {
    upsertAcpSkillRun({
      requestId: "acp-terminal-startup-cleanup",
      backendId: "backend-acp",
      backendType: "acp",
      status: "succeeded",
      backendStatus: "succeeded",
      sessionId: "session-terminal-startup",
      conversationState: "active",
      conversationRecoveryState: "connected",
      connectionActionState: "connecting",
      activePrompt: true,
      replyState: "accepted",
      promptInterruptState: "requested",
      applyResultState: "succeeded",
      appliedAt: "2026-08-08T00:00:00.000Z",
      resultJson: { stable: true },
    });

    reconcileAcpSkillRunWorkflowTasksOnStartup();

    const record = getAcpSkillRunRecord("acp-terminal-startup-cleanup");
    assert.equal(record?.status, "succeeded");
    assert.equal(record?.backendStatus, "succeeded");
    assert.equal(record?.applyResultState, "succeeded");
    assert.equal(record?.appliedAt, "2026-08-08T00:00:00.000Z");
    assert.equal(record?.conversationState, "closed");
    assert.equal(record?.conversationRecoveryState, "available");
    assert.equal(record?.connectionActionState, "idle");
    assert.equal(record?.replyState, "idle");
    assert.equal(record?.promptInterruptState, "idle");
    assert.equal(record?.activePrompt, false);
  });

  it("keeps ACP skill run listing stable by creation time and interrupts without canceling the run", async function () {
    upsertAcpSkillRun({
      requestId: "run-old",
      skillId: "demo-skill",
      taskName: "Older",
      status: "running",
      createdAt: "2026-05-15T08:00:00.000Z",
      updatedAt: "2026-05-15T08:10:00.000Z",
    });
    upsertAcpSkillRun({
      requestId: "run-new",
      skillId: "demo-skill",
      taskName: "Newer",
      status: "running",
      activePrompt: true,
      createdAt: "2026-05-15T09:00:00.000Z",
      updatedAt: "2026-05-15T09:00:00.000Z",
    });
    upsertAcpSkillRun({
      requestId: "run-old",
      updatedAt: "2026-05-15T10:00:00.000Z",
      event: { stage: "transcript-update", message: "Updated", level: "info" },
    });
    assert.deepEqual(
      listAcpSkillRuns().map((entry) => entry.requestId),
      ["run-new", "run-old"],
    );

    let canceled = false;
    let interrupted = false;
    registerAcpSkillRunController("run-new", {
      cancel: async () => {
        canceled = true;
      },
      interruptTurn: async () => {
        interrupted = true;
        upsertAcpSkillRun({
          requestId: "run-new",
          conversationState: "closed",
          conversationRecoveryState: "available",
          promptInterruptState: "requested",
          event: {
            stage: "interrupt-requested",
            message: "Interrupt requested.",
            level: "warn",
          },
        });
      },
    });
    await interruptAcpSkillRunCurrentTurn("run-new");
    const interruptedRun = getAcpSkillRunRecord("run-new");
    assert.isFalse(canceled);
    assert.isTrue(interrupted);
    assert.equal(interruptedRun?.status, "running");
    assert.equal(interruptedRun?.activePrompt, true);
    assert.equal(interruptedRun?.promptInterruptState, "requested");
    assert.equal(interruptedRun?.conversationState, "closed");
    assert.equal(interruptedRun?.conversationRecoveryState, "available");
    assert.equal(interruptedRun?.events.at(-1)?.stage, "interrupt-requested");
    assert.isUndefined(interruptedRun?.removedAt);
  });

  it("ignores current-turn interrupt for an idle connected ACP skill run", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-idle-connected-interrupt",
      skillId: "demo-skill",
      taskName: "Idle Connected",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-idle-connected",
      activePrompt: false,
      replyState: "idle",
      conversationState: "active",
      conversationRecoveryState: "connected",
      connectionActionState: "idle",
    });
    let cancelCalls = 0;
    let interruptCalls = 0;
    registerAcpSkillRunController("run-idle-connected-interrupt", {
      cancel: async () => {
        cancelCalls += 1;
      },
      interruptTurn: async () => {
        interruptCalls += 1;
      },
    });

    await interruptAcpSkillRunCurrentTurn("run-idle-connected-interrupt");

    const record = getAcpSkillRunRecord("run-idle-connected-interrupt");
    const stages = (record?.events || []).map((event) => event.stage);
    const ignored = (record?.events || []).find(
      (event) => event.stage === "interrupt-ignored",
    );
    assert.equal(cancelCalls, 0);
    assert.equal(interruptCalls, 0);
    assert.equal(record?.status, "running");
    assert.equal(record?.activePrompt, false);
    assert.equal(record?.replyState, "idle");
    assert.equal(record?.conversationState, "active");
    assert.equal(record?.conversationRecoveryState, "connected");
    assert.equal(record?.connectionActionState, "idle");
    assert.notInclude(stages, "interrupt-requested");
    assert.equal(ignored?.level, "warn");
    assert.deepInclude(ignored?.details || {}, {
      activePrompt: false,
      replyState: "idle",
      conversationRecoveryState: "connected",
    });
  });

  it("keeps a cancelled active prompt out of output repair", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let resolvePromptStarted: () => void = () => undefined;
    let resolvePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-interrupt" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "Working on the skill.",
            },
          },
        });
        await new Promise<void>((resolve) => {
          resolvePrompt = resolve;
          resolvePromptStarted();
        });
        return { stopReason: "cancelled" };
      },
      cancel: async () => {
        cancelCalls += 1;
        resolvePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };

    const runPromise = executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "result",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
        createAdapter: async () => fakeAdapter,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    await promptStarted;

    const requestId = listAcpSkillRuns()[0]?.requestId || "";
    assert.isNotEmpty(requestId);
    assert.equal(getAcpSkillRunRecord(requestId)?.activePrompt, true);

    await interruptAcpSkillRunCurrentTurn(requestId);
    const result = await runPromise;
    const record = getAcpSkillRunRecord(requestId);
    const stages = (record?.events || []).map((event) => event.stage);

    assert.equal(cancelCalls, 1);
    assert.equal(closeCalls, 0);
    assert.equal(result.status, "deferred");
    assert.equal(
      (result as { backendStatus?: string }).backendStatus,
      "waiting_user",
    );
    assert.deepInclude(result.responseJson as Record<string, unknown>, {
      provider: "acp",
      requestId,
      status: "interrupted",
    });
    assert.equal(record?.status, "waiting_user");
    assert.equal(record?.activePrompt, false);
    assert.equal(record?.replyState, "idle");
    assert.equal(record?.conversationState, "active");
    assert.equal(record?.conversationRecoveryState, "connected");
    assert.equal(record?.promptInterruptState, "confirmed");
    assert.include(stages, "interrupt-confirmed");
    assert.notInclude(stages, "output-validation-failed");
    assert.notInclude(stages, "repair-started");
    assert.isUndefined(record?.removedAt);
  });

  it("force-stops an unresponsive skill prompt and terminates an unrecoverable run", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      getSessionRecoveryCapabilities: () => ({
        canLoadSession: false,
        canResumeSession: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-force-interrupt" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async () => {
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };

    const runPromise = executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "result",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
        createAdapter: async () => fakeAdapter,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        promptInterruptGraceMs: 5,
      },
    });
    await promptStarted;
    const requestId = listAcpSkillRuns()[0]?.requestId || "";
    await interruptAcpSkillRunCurrentTurn(requestId);
    assert.equal(getAcpSkillRunRecord(requestId)?.activePrompt, true);
    assert.equal(
      getAcpSkillRunRecord(requestId)?.promptInterruptState,
      "requested",
    );

    for (let index = 0; index < 40; index += 1) {
      if (getAcpSkillRunRecord(requestId)?.promptInterruptState === "forced") {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const forced = getAcpSkillRunRecord(requestId);
    assert.equal(forced?.promptInterruptState, "forced");
    assert.equal(forced?.status, "canceled");
    assert.equal(forced?.conversationState, "closed");
    assert.equal(forced?.conversationRecoveryState, "unsupported");
    assert.equal(closeCalls, 1);

    releasePrompt?.();
    const result = await runPromise;
    assert.equal(result.status, "canceled");
    assert.equal(
      getAcpSkillRunRecord(requestId)?.promptInterruptState,
      "forced",
    );
  });

  it("cancels an active ACP skill prompt as a terminal task cancel", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let cancelCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-cancel-task" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async () => {
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    try {
      const runPromise = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await promptStarted;
      const requestId = listAcpSkillRuns()[0]?.requestId || "";

      await cancelAcpSkillRun(requestId);
      const result = await runPromise;
      const record = getAcpSkillRunRecord(requestId);

      assert.equal(cancelCalls, 1);
      assert.equal(result.status, "canceled");
      assert.deepInclude(result.responseJson as Record<string, unknown>, {
        provider: "acp",
        requestId,
        status: "canceled",
      });
      assert.equal(record?.status, "canceled");
      assert.equal(record?.activePrompt, false);
      assert.equal(record?.replyState, "idle");
      assert.equal(record?.conversationState, "ended");
      assert.equal(record?.conversationRecoveryState, "unavailable");
    } finally {
      releasePrompt?.();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("publishes canceled before a stalled controller cleanup finishes", async function () {
    this.timeout(5000);
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-cancel-stalled-controller",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-cancel-stalled-controller",
      activePrompt: true,
      conversationState: "active",
      conversationRecoveryState: "connected",
    });
    registerAcpSkillRunController("run-cancel-stalled-controller", {
      cancel: async () => new Promise(() => undefined),
    });

    const startedAt = Date.now();
    const cancellation = cancelAcpSkillRun("run-cancel-stalled-controller");
    assert.equal(
      getAcpSkillRunRecord("run-cancel-stalled-controller")?.status,
      "canceled",
    );
    await cancellation;

    assert.isBelow(Date.now() - startedAt, 2800);
    const record = getAcpSkillRunRecord("run-cancel-stalled-controller");
    assert.equal(record?.conversationState, "ended");
    assert.equal(record?.conversationRecoveryState, "unavailable");
    assert.isFalse(hasAcpSkillRunController("run-cancel-stalled-controller"));
    assert.include(
      (record?.events || []).map((event) => event.stage),
      "cancel-cleanup-timeout",
    );
  });

  it("ignores stale assistant text returned after current turn cancel", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let promptCalls = 0;
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-interrupt-return" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCalls += 1;
        if (promptCalls === 1) {
          await updateListener?.({
            sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              content: {
                type: "text",
                text: "not valid json after cancel",
              },
            },
          });
          resolvePromptStarted();
          await new Promise<void>((resolve) => {
            releasePrompt = resolve;
          });
          return { stopReason: "cancelled" };
        }
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ ok: true, __SKILL_DONE__: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };

    try {
      const runPromise = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await promptStarted;
      const requestId = listAcpSkillRuns()[0]?.requestId || "";

      await interruptAcpSkillRunCurrentTurn(requestId);
      const result = await runPromise;
      const record = getAcpSkillRunRecord(requestId);
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "deferred");
      assert.equal(
        (result as { backendStatus?: string }).backendStatus,
        "waiting_user",
      );
      assert.deepInclude(result.responseJson as Record<string, unknown>, {
        status: "interrupted",
      });
      assert.equal(record?.status, "waiting_user");
      assert.equal(record?.conversationRecoveryState, "connected");
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 0);
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "result-file-fallback-skipped");
      assert.notInclude(stages, "repair-started");

      await replyAcpSkillRun({
        requestId,
        message: "continue after turn cancel",
      });
      assert.equal(promptCalls, 2);
      assert.equal(getAcpSkillRunRecord(requestId)?.replyState, "idle");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails recoverably without output repair when end_turn returns no assistant output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({ root, entry, adapter });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "failed_retriable");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.repairRounds, 0);
      assert.deepEqual(
        await readRunOutputRevisions(record?.requestId || ""),
        [],
      );
      assert.include(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
      const transcriptItems = await readRunTranscriptItems(
        record?.requestId || "",
      );
      assert.isTrue(
        transcriptItems.some(
          (item) =>
            item.kind === "status" && item.label === "acp-prompt-no-output",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("treats bookkeeping ACP updates as no prompt output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: [
        {
          sessionUpdate: "usage_update",
          used: 0,
          size: 1000000,
        },
      ],
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({ root, entry, adapter });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "failed_retriable");
      assert.equal(record?.repairRounds, 0);
      assert.deepEqual(
        await readRunOutputRevisions(record?.requestId || ""),
        [],
      );
      assert.include(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("accepts adapter-projected Claude raw SDK assistant text after empty standard chunks", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: [
        {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: "",
          },
        },
      ],
      assistantText: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 0);
      assert.equal(record?.validationStatus, "valid");
      assert.notInclude(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("repairs invalid adapter-projected Claude raw SDK assistant text", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: [
        {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: "",
          },
        },
      ],
      assistantText: (promptCount) =>
        promptCount === 1
          ? "non-contract fallback text"
          : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 2);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 1);
      assert.include(stages, "output-validation-failed");
      assert.include(stages, "repair-started");
      assert.notInclude(stages, "acp-prompt-no-output");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("uses output repair when empty end_turn had observable ACP activity", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: (promptCount) =>
        promptCount === 1
          ? [
              {
                sessionUpdate: "agent_thought_chunk",
                content: {
                  type: "text",
                  text: "I inspected the source material.",
                },
              },
              {
                sessionUpdate: "plan",
                entries: [
                  {
                    content: "Confirm next step with structured output",
                    status: "in_progress",
                  },
                ],
              },
            ]
          : [],
      assistantText: (promptCount) =>
        promptCount === 2
          ? JSON.stringify({ __SKILL_DONE__: true, ok: true })
          : undefined,
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 2);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 1);
      assert.include(stages, "output-validation-failed");
      assert.include(stages, "repair-started");
      assert.notInclude(stages, "acp-prompt-no-output");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("logs assistant output context when final output validation fails", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const assistantText = "plain non-contract output from backend";
    const { adapter } = createPromptStopAdapter({
      stopReason: "end_turn",
      assistantText,
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({
          root,
          entry,
          adapter,
          maxRepairRounds: 0,
        });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const failureLog = listRuntimeLogs({
        requestId: record?.requestId,
        component: "acp-skillrunner",
        operation: "execute",
        levels: ["error"],
      }).find((entry) => entry.stage === "output-validation-failed");
      const details = (failureLog?.details || {}) as Record<string, unknown>;

      assert.instanceOf(caught, Error);
      assert.isOk(failureLog);
      assert.include(String(details.assistantTextTail || ""), assistantText);
      assert.equal(details.assistantTextChars, assistantText.length);
      assert.equal(details.stopReason, "end_turn");
      assert.equal(details.observedAcpActivity, true);
      assert.isAbove(
        Array.isArray(details.errors) ? details.errors.length : 0,
        0,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const stopReason of [
    "max_tokens",
    "max_turn_requests",
    "refusal",
    "cancelled",
  ]) {
    it(`fails recoverably without output repair when ACP stopReason is ${stopReason}`, async function () {
      const root = await mkTempRoot();
      const { entry } = await createSkill(root);
      const { adapter, getPromptCount } = createPromptStopAdapter({
        stopReason,
        assistantText: "partial non-contract output",
      });
      try {
        let caught: unknown;
        try {
          await runDemoAcpSkill({ root, entry, adapter });
        } catch (error) {
          caught = error;
        }
        const record = listAcpSkillRuns()[0];
        const stages = (record?.events || []).map((event) => event.stage);

        assert.instanceOf(caught, Error);
        assert.equal(getPromptCount(), 1);
        assert.equal(record?.status, "failed_retriable");
        assert.equal(record?.conversationState, "closed");
        assert.equal(record?.conversationRecoveryState, "available");
        assert.equal(record?.repairRounds, 0);
        assert.deepEqual(
          await readRunOutputRevisions(record?.requestId || ""),
          [],
        );
        assert.include(stages, "acp-prompt-stopped");
        assert.notInclude(stages, "output-validation-failed");
        assert.notInclude(stages, "repair-started");
        assert.equal(
          (record?.events || []).find(
            (event) => event.stage === "acp-prompt-stopped",
          )?.details?.stopReason,
          stopReason,
        );
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    });
  }

  it("fails recoverably without output repair when ACP prompt raises a request error", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      promptError: new RequestError(-32000, "backend prompt failed", {
        reason: "provider",
      }),
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({ root, entry, adapter });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "failed_retriable");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.repairRounds, 0);
      assert.deepEqual(
        await readRunOutputRevisions(record?.requestId || ""),
        [],
      );
      assert.include(stages, "acp-prompt-failed");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
      assert.equal(
        (record?.events || []).find(
          (event) => event.stage === "acp-prompt-failed",
        )?.details?.code,
        -32000,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails recoverably without output repair when adapter exposes backend prompt error without assistant output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      backendError: {
        message: "backend stream failed",
        name: "BackendStreamError",
        code: "stream_error",
        source: "session_update",
      },
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({ root, entry, adapter });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "failed_retriable");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.repairRounds, 0);
      assert.deepEqual(
        await readRunOutputRevisions(record?.requestId || ""),
        [],
      );
      assert.include(stages, "acp-prompt-failed");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
      const transcriptItems = await readRunTranscriptItems(
        record?.requestId || "",
      );
      assert.isTrue(
        transcriptItems.some(
          (item) =>
            item.kind === "status" && item.label === "acp-prompt-failed",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not let session update backend diagnostics override valid assistant output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      assistantText: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
      backendError: {
        message: "backend stream failed",
        name: "BackendStreamError",
        code: "stream_error",
        source: "session_update",
      },
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 0);
      assert.notInclude(stages, "acp-prompt-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps failed ACP tool updates output-governed when final JSON is valid", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: [
        {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "read",
          status: "pending",
        },
        {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          title: "read",
          status: "failed",
          rawOutput: {
            error: "File not found",
          },
        },
      ],
      assistantText: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 0);
      assert.notInclude(stages, "acp-prompt-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("repairs invalid assistant output after failed ACP tool updates", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: (promptCount) =>
        promptCount === 1
          ? [
              {
                sessionUpdate: "tool_call",
                toolCallId: "tool-1",
                title: "glob",
                status: "pending",
              },
              {
                sessionUpdate: "tool_call_update",
                toolCallId: "tool-1",
                title: "glob",
                status: "failed",
                rawOutput: {
                  error: "ripgrep execution failed",
                },
              },
            ]
          : [],
      assistantText: (promptCount) =>
        promptCount === 1
          ? "not valid JSON"
          : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
    });
    try {
      const result = await runDemoAcpSkill({ root, entry, adapter });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 2);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 1);
      assert.include(stages, "output-validation-failed");
      assert.include(stages, "repair-started");
      assert.notInclude(stages, "acp-prompt-failed");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails recoverably without output repair when ACP prompt connection closes", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      promptError: new Error("ACP connection closed"),
    });
    try {
      let caught: unknown;
      try {
        await runDemoAcpSkill({ root, entry, adapter });
      } catch (error) {
        caught = error;
      }
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "failed_retriable");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.repairRounds, 0);
      assert.deepEqual(
        await readRunOutputRevisions(record?.requestId || ""),
        [],
      );
      assert.include(stages, "acp-prompt-failed");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("recovers valid result files before failing an empty end_turn prompt", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        createWorkspace: async (workspaceArgs) => {
          const workspace = await createAcpSkillRunnerWorkspace({
            ...workspaceArgs,
            rootDir: root,
          });
          await fs.writeFile(
            path.join(workspace.workspaceDir, "demo-skill.result.json"),
            JSON.stringify({ ok: true }),
            "utf8",
          );
          return workspace;
        },
      });
      const record = listAcpSkillRuns()[0];
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "succeeded");
      assert.equal(getPromptCount(), 1);
      assert.equal(record?.status, "running");
      assert.equal(record?.repairRounds, 0);
      assert.include(stages, "result-file-fallback-succeeded");
      assert.notInclude(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("builds Skill-Runner-aligned ACP repair prompts with target contract details", function () {
    const prompt = buildAcpSkillOutputRepairPrompt({
      executionMode: "interactive",
      errors: ["pending output requires ui_hints object"],
      repairRound: 1,
      maxRepairRounds: 3,
      outputContractDetails: [
        "### Output Contract Details",
        "#### Pending Branch Contract",
        "- `ui_hints.options`: optional array for choose_one.",
      ].join("\n"),
    });
    assert.include(
      prompt,
      "Your previous output did not satisfy the Skill Runner output contract.",
    );
    assert.notInclude(prompt, "Previous candidate:");
    assert.notInclude(prompt, '{"ui_hints":{"choices":[]}}');
    assert.include(prompt, "Validation errors:");
    assert.include(prompt, "- pending output requires ui_hints object");
    assert.include(prompt, "Target output contract details:");
    assert.include(prompt, "`ui_hints.options`");
    assert.include(
      prompt,
      "Do not hand-write the runner-owned result JSON path.",
    );
    assert.include(prompt, "runtime-generated file is allowed");
    assert.include(prompt, "Do not output explanations.");
    assert.include(prompt, "Do not output Markdown fences.");
    assert.notInclude(prompt, "Repair round 1 of 3");
    assert.notInclude(prompt, "Do not use tool calls for this repair");
  });

  it("loads ACP Skill patch templates from packaged asset files", async function () {
    assert.isAtLeast(ACP_SKILL_PATCH_TEMPLATES.length, 9);
    for (const template of ACP_SKILL_PATCH_TEMPLATES) {
      const content = await loadAcpSkillPatchTemplate(template);
      assert.isNotEmpty(content, template.filename);
    }
    const materializerSource = await fs.readFile(
      path.join(
        process.cwd(),
        "src/modules/acp/skillRun/acpThinProxySkillMaterializer.ts",
      ),
      "utf8",
    );
    assert.notInclude(
      materializerSource,
      "This skill is running in interactive mode. A human operator is available and may respond when needed.",
    );
    assert.notInclude(
      materializerSource,
      "To ensure system compatibility, you MUST operate as a headless data provider",
    );
    assert.notInclude(
      materializerSource,
      "The directives below are injected by the runtime execution environment",
    );
  });

  it("loads ACP runtime prompt templates separately from ACP Skill patch templates", async function () {
    assert.sameMembers(
      ACP_RUNTIME_PROMPT_TEMPLATES.map((template) => template.id),
      [
        "acp_chat_startup_preamble",
        "acp_chat_workspace_agents",
        "acp_skills_startup_preamble",
        "mcp_required_guard",
        "recovered_continuation_guard",
        "interaction_file_reply",
      ],
    );
    for (const template of ACP_RUNTIME_PROMPT_TEMPLATES) {
      const content = await loadAcpRuntimePromptTemplate(template);
      assert.isNotEmpty(content, template.filename);
    }
    const chatWorkspaceInstructions = await loadAcpRuntimePromptTemplate(
      ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID.acp_chat_workspace_agents,
    );
    assert.include(chatWorkspaceInstructions, "shared ACP Chat workspace");
    assert.include(chatWorkspaceInstructions, "outside this workspace");

    const guardPrompt = renderAcpRuntimePromptTemplate({
      template: await loadAcpRuntimePromptTemplate(
        ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID.mcp_required_guard,
      ),
      replacements: {
        REQUIRED_TOOLS_INLINE: "topics.list",
      },
      requiredPlaceholders: ["REQUIRED_TOOLS_INLINE"],
    });
    assert.include(
      guardPrompt,
      "The host has already completed MCP availability preflight",
    );
    assert.include(guardPrompt, "Required MCP tools: topics.list");

    const chatStartupPrompt = renderAcpRuntimePromptTemplate({
      template: await loadAcpRuntimePromptTemplate(
        ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID.acp_chat_startup_preamble,
      ),
      replacements: {
        HOST_BRIDGE_SKILL_ID: "zotero-bridge-cli",
        INSTRUCTION_FILE: "AGENTS.md",
        SURFACE: "ACP Chat",
        WORKSPACE_DIR: "workspace",
      },
      requiredPlaceholders: [
        "HOST_BRIDGE_SKILL_ID",
        "INSTRUCTION_FILE",
        "SURFACE",
        "WORKSPACE_DIR",
      ],
    });
    assert.include(chatStartupPrompt, "ACP Chat assistant");
    assert.include(chatStartupPrompt, "zotero-bridge-cli");
    assert.include(
      chatStartupPrompt,
      "if a file path appears mojibake or a path lookup fails, do not stop",
    );
    assert.include(chatStartupPrompt, "Unicode-capable directory listing");
    assert.include(
      chatStartupPrompt,
      "without guessing or transliterating the name",
    );
    assert.include(
      chatStartupPrompt,
      "When Windows PowerShell invokes a command-line tool or script",
    );
    assert.include(chatStartupPrompt, "supports an `@file` argument form");
    assert.include(
      chatStartupPrompt,
      "instead of inline command-line values to reduce shell quoting and escaping errors",
    );
    assert.notInclude(chatStartupPrompt, "Agent family");
    const familyIndependentChatStartup = await buildAcpStartupPromptPreamble({
      surface: "acp-chat",
      workspaceDir: "workspace",
      instructionFile: "CLAUDE.md",
    });
    assert.include(familyIndependentChatStartup, "AGENTS.md");
    assert.include(
      familyIndependentChatStartup,
      "Read and follow the runtime instruction file before acting",
    );
    assert.notInclude(familyIndependentChatStartup, "CLAUDE.md");

    const skillsStartupPrompt = renderAcpRuntimePromptTemplate({
      template: await loadAcpRuntimePromptTemplate(
        ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID.acp_skills_startup_preamble,
      ),
      replacements: {
        HOST_BRIDGE_SKILL_ID: "zotero-bridge-cli",
        INSTRUCTION_FILE: "AGENTS.md",
        SURFACE: "ACP Skills",
        WORKSPACE_DIR: "workspace",
      },
      requiredPlaceholders: [
        "HOST_BRIDGE_SKILL_ID",
        "INSTRUCTION_FILE",
        "SURFACE",
        "WORKSPACE_DIR",
      ],
    });
    assert.include(skillsStartupPrompt, "ACP Skills run executor");
    assert.include(skillsStartupPrompt, "zotero-bridge-cli");
    assert.include(
      skillsStartupPrompt,
      "if a file path appears mojibake or a path lookup fails, do not stop",
    );
    assert.include(skillsStartupPrompt, "Unicode-capable directory listing");
    assert.include(
      skillsStartupPrompt,
      "without guessing or transliterating the name",
    );
    assert.include(
      skillsStartupPrompt,
      "When Windows PowerShell invokes a command-line tool or script",
    );
    assert.include(skillsStartupPrompt, "supports an `@file` argument form");
    assert.include(
      skillsStartupPrompt,
      "instead of inline command-line values to reduce shell quoting and escaping errors",
    );
    assert.notInclude(skillsStartupPrompt, "Agent family");

    const continuationPrompt = renderAcpRuntimePromptTemplate({
      template: await loadAcpRuntimePromptTemplate(
        ACP_RUNTIME_PROMPT_TEMPLATES_BY_ID.recovered_continuation_guard,
      ),
      replacements: {
        EXECUTION_MODE: "interactive",
        INPUT_MANIFEST_PATH: "input.json",
        OUTPUT_BRANCH_INSTRUCTION: "- Return the pending or final branch.",
        REQUESTED_SKILL_ID: "demo-skill",
        RESULT_JSON_PATH: "result/demo-skill.1/result.json",
        USER_MESSAGE: "continue",
        WORKSPACE_DIR: "workspace",
      },
      requiredPlaceholders: [
        "EXECUTION_MODE",
        "INPUT_MANIFEST_PATH",
        "OUTPUT_BRANCH_INSTRUCTION",
        "REQUESTED_SKILL_ID",
        "RESULT_JSON_PATH",
        "USER_MESSAGE",
        "WORKSPACE_DIR",
      ],
    });
    assert.include(continuationPrompt, "ACP Skills continuation guard");
    assert.include(continuationPrompt, "same remote ACP session");
    assert.include(continuationPrompt, "continue");
  });

  it("materializes Host Bridge CLI run profile, runtime README, and env without leaking token", async function () {
    const root = await mkTempRoot();
    const cliPath = path.join(
      root,
      "bin",
      process.platform === "win32" ? "zotero-bridge.exe" : "zotero-bridge",
    );
    await fs.mkdir(path.dirname(cliPath), { recursive: true });
    await fs.writeFile(cliPath, "", "utf8");

    const injection = await materializeHostBridgeCliRunInjection({
      workspaceDir: root,
      requestId: "run-host-bridge-cli",
      ensureServer: async () => ({
        status: "running",
        protocol: "host-bridge.v2",
        host: "127.0.0.1",
        port: 26570,
        endpoint: "http://127.0.0.1:26570/bridge/v2",
        bindMode: "loopback",
        lanEnabled: false,
        portMode: "random",
        pinPortEnabled: false,
        pinnedPort: 26570,
        supervised: true,
        restartCount: 0,
        lastRecoveryReason: "",
        authRequired: true,
        tokenMasked: "secret...oken",
        lastRequestMethod: "",
        lastResponseStatus: 0,
        lastError: "",
        requestCount: 0,
        updatedAt: "2026-05-20T00:00:00.000Z",
      }),
      getToken: () => "secret-token",
      resolveCli: async () => ({
        available: true,
        binaryPath: cliPath,
        cliDir: path.dirname(cliPath),
        source: "env",
      }),
    });

    const profile = JSON.parse(
      await fs.readFile(injection.profilePath, "utf8"),
    );
    const readme = await fs.readFile(injection.readmePath, "utf8");

    assert.isTrue(injection.available);
    assert.isTrue(injection.taskRestAvailable);
    assert.isFalse(injection.autoApproveWrites);
    assert.strictEqual(profile.auth.tokenEnv, "ZOTERO_BRIDGE_TOKEN");
    assert.strictEqual(profile.scope.kind, "acp-skill-run");
    assert.isUndefined(profile.scope.autoApproveWrites);
    assert.notInclude(JSON.stringify(profile), "secret-token");
    assert.include(
      readme,
      "Host Bridge CLI guidance is provided by the built-in `zotero-bridge-cli` wrapper skill.",
    );
    assert.include(readme, "references/command-catalog.md");
    assert.notInclude(readme, "zotero-bridge item search");
    assert.notInclude(readme, "secret-token");
    assert.notEqual(injection.env.ZOTERO_BRIDGE_TOKEN, "secret-token");
    assert.equal(
      injection.env.ZOTERO_BRIDGE_ENDPOINT,
      "http://127.0.0.1:26570/bridge/v2",
    );
    await injection.revokeTaskCredential?.();
    assert.isString(injection.shimDir);
    const shellShimPath = path.join(injection.shimDir || "", "zotero-bridge");
    const shellShim = await fs.readFile(shellShimPath, "utf8");
    const cmdShim = await fs.readFile(
      path.join(injection.shimDir || "", "zotero-bridge.cmd"),
      "utf8",
    );
    assert.include(shellShim, formatPortablePathForTest(cliPath));
    assert.include(cmdShim, cliPath);
    if (process.platform !== "win32") {
      const shellShimMode = (await fs.stat(shellShimPath)).mode;
      assert.notEqual(
        shellShimMode & 0o100,
        0,
        "the Host Bridge shell shim must be executable by its owner",
      );
    }
    assert.include(injection.env.PATH, injection.shimDir || "");
    assert.include(injection.env.PATH, path.dirname(cliPath));
    assert.strictEqual(injection.env.Path, injection.env.PATH);

    const wrapped = applyHostBridgeCliEnvToBackend({
      backend: createBackend({
        env: {
          PATH: "existing-path",
        },
      }),
      injection,
    });
    assert.include(wrapped.env?.PATH || "", path.dirname(cliPath));
    assert.include(wrapped.env?.PATH || "", injection.shimDir || "");
    assert.include(wrapped.env?.PATH || "", "existing-path");
    assert.strictEqual(wrapped.env?.Path, wrapped.env?.PATH);

    const previousPath = process.env.PATH;
    process.env.PATH = "system-path";
    try {
      const inheritedPathWrapped = applyHostBridgeCliEnvToBackend({
        backend: createBackend({ env: {} }),
        injection,
      });
      assert.include(
        inheritedPathWrapped.env?.PATH || "",
        path.dirname(cliPath),
      );
      assert.include(inheritedPathWrapped.env?.PATH || "", "system-path");
      assert.strictEqual(
        inheritedPathWrapped.env?.Path,
        inheritedPathWrapped.env?.PATH,
      );
    } finally {
      if (typeof previousPath === "string") {
        process.env.PATH = previousPath;
      } else {
        delete process.env.PATH;
      }
    }
  });

  it("materializes Host Bridge CLI auto-approve write scope when requested", async function () {
    const root = await mkTempRoot();
    const injection = await materializeHostBridgeCliRunInjection({
      workspaceDir: root,
      requestId: "run-auto-approve-writes",
      autoApproveWrites: true,
      ensureServer: async () =>
        ({
          status: "running",
          protocol: "host-bridge.v2",
          host: "127.0.0.1",
          port: 26570,
          endpoint: "http://127.0.0.1:26570/bridge/v2",
          bindMode: "loopback",
          lanEnabled: false,
          portMode: "random",
          pinPortEnabled: false,
          pinnedPort: 26570,
          supervised: true,
          restartCount: 0,
          lastRecoveryReason: "",
          authRequired: true,
          tokenMasked: "secret...oken",
          lastRequestMethod: "",
          lastResponseStatus: 0,
          lastError: "",
          requestCount: 0,
          updatedAt: "2026-05-20T00:00:00.000Z",
        }) as any,
      getToken: () => "secret-token",
      resolveCli: async () => ({
        available: false,
        code: "cli_binary_unavailable",
        message: "missing",
        checkedPaths: [],
      }),
    });

    const profile = JSON.parse(
      await fs.readFile(injection.profilePath, "utf8"),
    );
    const readme = await fs.readFile(injection.readmePath, "utf8");

    assert.strictEqual(profile.scope.requestId, "run-auto-approve-writes");
    assert.isTrue(profile.scope.autoApproveWrites);
    assert.isTrue(injection.autoApproveWrites);
    assert.include(readme, "Auto-approve Zotero writes for this run: enabled.");
  });

  it("materializes an ACP acquisition grant with write auto-approval disabled", async function () {
    const root = await mkTempRoot();
    let grantId: string | undefined;
    try {
      upsertAcpSkillRun({
        requestId: "run-acquisition-enabled",
        status: "running",
        backendId: "acp-backend",
        backendType: "acp",
      });
      const injection = await materializeHostBridgeCliRunInjection({
        workspaceDir: root,
        requestId: "run-acquisition-enabled",
        acquisition: true,
        ensureServer: async () =>
          ({
            status: "running",
            endpoint: "http://127.0.0.1:26570/bridge/v2",
          }) as any,
        getToken: () => "secret-token",
        resolveCli: async () => ({
          available: true,
          binaryPath: path.join(root, "zotero-bridge"),
          cliDir: root,
          source: "env",
        }),
      });
      const profile = JSON.parse(
        await fs.readFile(injection.profilePath, "utf8"),
      );
      grantId = profile.scope.acquisitionGrantId;
      assert.isFalse(injection.autoApproveWrites);
      assert.isUndefined(profile.scope.autoApproveWrites);
      assert.isString(grantId);
      assert.equal(profile.scope.kind, "acp-skill-run");
      assert.isTrue(
        hasAcquisitionGrant(acquisitionScopeFromPermission(profile.scope)),
      );
    } finally {
      if (grantId) revokeAcquisitionGrant(grantId);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("revokes an ACP acquisition grant when Host Bridge CLI setup fails", async function () {
    const root = await mkTempRoot();
    let grantId: string | undefined;
    try {
      await fs.mkdir(path.join(root, ".zotero-bridge", "README.md"), {
        recursive: true,
      });
      let setupError: unknown;
      try {
        await materializeHostBridgeCliRunInjection({
          workspaceDir: root,
          requestId: "run-acquisition-setup-failure",
          acquisition: true,
          ensureServer: async () =>
            ({
              status: "running",
              endpoint: "http://127.0.0.1:26570/bridge/v2",
            }) as any,
          getToken: () => "secret-token",
          resolveCli: async () => ({
            available: true,
            binaryPath: path.join(root, "zotero-bridge"),
            cliDir: root,
            source: "env",
          }),
        });
      } catch (error) {
        setupError = error;
      }
      assert.instanceOf(setupError, Error);
      const profile = JSON.parse(
        await fs.readFile(
          path.join(root, ".zotero-bridge", "profile.json"),
          "utf8",
        ),
      );
      grantId = profile.scope.acquisitionGrantId;
      assert.isString(grantId);
      assert.isFalse(
        hasAcquisitionGrant(acquisitionScopeFromPermission(profile.scope)),
      );
    } finally {
      if (grantId) revokeAcquisitionGrant(grantId);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("inserts ACP proxy patch after YAML frontmatter, including CRLF frontmatter", function () {
    const content = [
      "---\r\n",
      "name: Demo Skill\r\n",
      "---\r\n",
      "# Demo Skill\r\n",
      "\r\n",
      "Return structured output.\r\n",
    ].join("");
    const patched = insertAcpSkillProxyPatchBlock({
      rewrittenSkillMd: content,
      headerPatchBlock:
        "<!-- zotero-skills-acp-thin-proxy:start -->\nRESOURCE\n<!-- zotero-skills-acp-thin-proxy:end -->",
      footerPatchBlock:
        "<!-- zotero-skills-acp-runtime-patch:start -->\nRUNTIME\n<!-- zotero-skills-acp-runtime-patch:end -->",
    });

    assert.match(
      patched,
      /^---\r?\nname: Demo Skill\r?\n---\r?\n\r?\n<!-- zotero-skills-acp-thin-proxy:start -->/,
    );
    assert.isBelow(
      patched.indexOf("<!-- zotero-skills-acp-thin-proxy:start -->"),
      patched.indexOf("# Demo Skill"),
    );
    assert.isBelow(
      patched.indexOf("# Demo Skill"),
      patched.indexOf("<!-- zotero-skills-acp-runtime-patch:start -->"),
    );
  });

  it("falls back to assets/output.schema.json when runner.json omits schemas.output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, { declareSchemas: false });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-fallback-schema" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    const proxySkillMd = await fs.readFile(
      path.join(
        getAcpSkillRunRecord(result.requestId)?.requestedSkillProxyPath || "",
        "SKILL.md",
      ),
      "utf8",
    );
    assert.include(proxySkillMd, "Output schema path:");
    assert.include(
      proxySkillMd.replace(/\\/g, "/"),
      "/assets/output.schema.json",
    );
    assert.include(
      proxySkillMd,
      "| `ok` | const true | yes | Must equal true. |",
    );
    assert.notInclude(proxySkillMd, "Output schema path: (not declared)");
    assert.notInclude(
      proxySkillMd,
      "| `(schema)` | object | yes | Final payload must satisfy the output schema. |",
    );
  });

  it("validates final output against default assets/output.schema.json", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root, { declareSchemas: false });
      const runnerJson = JSON.parse(
        await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
      );

      const invalid = await validateAcpSkillFinalPayload({
        payload: {},
        runnerJson,
        primarySkillDir: skillDir,
      });
      const valid = await validateAcpSkillFinalPayload({
        payload: { ok: true },
        runnerJson,
        primarySkillDir: skillDir,
      });

      assert.isFalse(invalid.ok);
      assert.include(invalid.errors.join("\n"), "required");
      assert.isTrue(valid.ok);
      assert.include(
        formatPortablePathForTest(valid.schemaPath || ""),
        "/assets/output.schema.json",
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("isolates output rules and errors across runs sharing a schema id", async function () {
    const schema = {
      $id: "https://example.test/skill-output",
      type: "object",
      properties: { result: { enum: ["first"] } },
      required: ["result"],
    };
    const check = (result: string) =>
      validateAcpSkillFinalPayload({
        runnerJson: {},
        primarySkillDir: "",
        outputSchema: schema,
        payload: { result },
      });
    const rejected = await check("second");
    assert.isFalse(rejected.ok);
    assert.isTrue((await check("first")).ok);
    schema.properties.result.enum[0] = "second";
    assert.isFalse((await check("first")).ok);
    assert.isTrue((await check("second")).ok);
    assert.isNotEmpty(rejected.errors);
  });

  it("validates ACP artifact-manifest output files as flat manifests", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root);
      const runnerJson = JSON.parse(
        await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
      );
      await fs.writeFile(
        path.join(skillDir, "assets", "output.schema.json"),
        JSON.stringify({
          type: "object",
          required: ["ok", "artifact_manifest_path"],
          additionalProperties: false,
          properties: {
            ok: { const: true },
            artifact_manifest_path: {
              type: "string",
              "x-type": "artifact-manifest",
              "x-role": "artifact-manifest",
            },
          },
        }),
        "utf8",
      );

      const manifestPath = path.join(
        root,
        "workspace",
        "result",
        "artifacts.json",
      );
      const nested = await validateAcpSkillFinalPayload({
        payload: {
          ok: true,
          artifact_manifest_path: manifestPath,
        },
        runnerJson,
        primarySkillDir: skillDir,
        readArtifactText: async () =>
          JSON.stringify({
            artifacts: {
              digest: { path: path.join(root, "workspace", "result", "d.md") },
            },
          }),
      });
      const flat = await validateAcpSkillFinalPayload({
        payload: {
          ok: true,
          artifact_manifest_path: manifestPath,
        },
        runnerJson,
        primarySkillDir: skillDir,
        readArtifactText: async () =>
          JSON.stringify({
            digest: path.join(root, "workspace", "result", "d.md"),
            notes: "result/notes.md",
          }),
      });

      assert.isFalse(nested.ok);
      assert.include(
        nested.errors.join("\n"),
        "artifact_manifest_path.artifacts",
      );
      assert.isTrue(flat.ok, flat.errors.join("; "));
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("falls back from an invalid declared output schema path", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root);
      const runnerJson = {
        id: "demo-skill",
        schemas: { output: "../outside.schema.json" },
      };

      const validation = await validateAcpSkillFinalPayload({
        payload: { ok: true },
        runnerJson,
        primarySkillDir: skillDir,
      });

      assert.isTrue(validation.ok);
      assert.include(
        formatPortablePathForTest(validation.schemaPath || ""),
        "/assets/output.schema.json",
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails final output validation when no output schema can be resolved", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root, { declareSchemas: false });
      await fs.rm(path.join(skillDir, "assets", "output.schema.json"));
      const runnerJson = JSON.parse(
        await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
      );

      const validation = await validateAcpSkillFinalPayload({
        payload: { ok: true },
        runnerJson,
        primarySkillDir: skillDir,
      });

      assert.isFalse(validation.ok);
      assert.include(validation.errors.join("\n"), "output schema is missing");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects literature-analysis selected markdown representative image without markdown_src_hint", async function () {
    const skillDir = path.join(
      process.cwd(),
      "skills_builtin",
      "literature-analysis",
    );
    const runnerJson = JSON.parse(
      await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
    );

    const validation = await validateAcpSkillFinalPayload({
      payload: {
        digest_path: "digest.md",
        references_path: "references.json",
        citation_analysis_path: "citation-analysis.json",
        provenance: { generated_at: "2026-05-22T00:00:00.000Z" },
        warnings: [],
        error: null,
        representative_image: {
          status: "selected",
          source_kind: "markdown_image_ref",
          label: "Figure 1",
          caption_quote: "overview",
          selection_reason: "representative overview",
          confidence: "medium",
        },
      },
      runnerJson,
      primarySkillDir: skillDir,
    });

    assert.isFalse(validation.ok);
    assert.include(validation.errors.join("\n"), "markdown_src_hint");
  });

  it("validates ACP request input and parameter schemas with local file paths", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root);
      const sourcePath = path.join(root, "paper.md");
      await fs.writeFile(sourcePath, "# Paper\n", "utf8");
      await fs.writeFile(
        path.join(skillDir, "assets", "input.schema.json"),
        JSON.stringify({
          type: "object",
          required: ["source_path", "note"],
          properties: {
            source_path: { type: "string", "x-input-source": "file" },
            note: { type: "string", "x-input-source": "inline" },
          },
          additionalProperties: false,
        }),
        "utf8",
      );
      await fs.writeFile(
        path.join(skillDir, "assets", "parameter.schema.json"),
        JSON.stringify({
          type: "object",
          required: ["language"],
          properties: {
            language: { type: "string" },
            metadata: {
              type: "object",
              properties: {
                "required~field/name": { type: "string" },
              },
              required: ["required~field/name"],
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        }),
        "utf8",
      );
      const runnerJson = JSON.parse(
        await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
      );

      const valid = await validateAcpSkillRunRequestAgainstSchemas({
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          input: { source_path: sourcePath, note: "inline note" },
          parameter: { language: "zh-CN" },
        },
        runnerJson,
        skillDir,
        workspaceDir: root,
      });
      const invalid = await validateAcpSkillRunRequestAgainstSchemas({
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          input: {
            source_path: "inputs/source_path/paper.md",
            note: "inline note",
          },
          parameter: { language: "zh-CN" },
        },
        runnerJson,
        skillDir,
        workspaceDir: root,
      });
      const unexpectedParameter =
        await validateAcpSkillRunRequestAgainstSchemas({
          request: {
            kind: ACP_SKILL_RUN_REQUEST_KIND,
            skill_id: "demo-skill",
            input: { source_path: sourcePath, note: "inline note" },
            parameter: {
              language: "zh-CN",
              "unexpected~field/value": "do-not-echo-this-value",
            },
          },
          runnerJson,
          skillDir,
          workspaceDir: root,
        });
      const missingParameter = await validateAcpSkillRunRequestAgainstSchemas({
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          input: { source_path: sourcePath, note: "inline note" },
          parameter: {},
        },
        runnerJson,
        skillDir,
        workspaceDir: root,
      });
      const emptyPropertyParameter =
        await validateAcpSkillRunRequestAgainstSchemas({
          request: {
            kind: ACP_SKILL_RUN_REQUEST_KIND,
            skill_id: "demo-skill",
            input: { source_path: sourcePath, note: "inline note" },
            parameter: {
              language: "zh-CN",
              metadata: { "": "do-not-echo-empty-key-value" },
            },
          },
          runnerJson,
          skillDir,
          workspaceDir: root,
        });

      assert.isTrue(valid.ok);
      assert.deepEqual(valid.inputContext, {
        source_path: sourcePath,
        note: "inline note",
      });
      assert.deepEqual(valid.parameterContext, { language: "zh-CN" });
      assert.isFalse(invalid.ok);
      assert.include(invalid.errors.join("\n"), "absolute local path");
      assert.isFalse(unexpectedParameter.ok);
      assert.include(
        unexpectedParameter.errors.join("\n"),
        "/unexpected~0field~1value",
      );
      assert.notInclude(
        unexpectedParameter.errors.join("\n"),
        "do-not-echo-this-value",
      );
      assert.isFalse(missingParameter.ok);
      assert.include(missingParameter.errors.join("\n"), "/language");
      assert.isFalse(emptyPropertyParameter.ok);
      assert.include(emptyPropertyParameter.errors.join("\n"), "/metadata/");
      assert.include(
        emptyPropertyParameter.errors.join("\n"),
        "/metadata/required~0field~1name",
      );
      assert.notInclude(
        emptyPropertyParameter.errors.join("\n"),
        "do-not-echo-empty-key-value",
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("recovers valid output from package result-file fallback", async function () {
    const root = await mkTempRoot();
    try {
      const { skillDir } = await createSkill(root);
      const runnerJson = JSON.parse(
        await fs.readFile(path.join(skillDir, "assets", "runner.json"), "utf8"),
      );
      await fs.writeFile(
        path.join(root, "demo-skill.result.json"),
        JSON.stringify({ ok: true }),
        "utf8",
      );

      const fallback = await resolveAcpSkillResultFileFallback({
        skillId: "demo-skill",
        runnerJson,
        workspaceDir: root,
        validator: (payload) =>
          validateAcpSkillFinalPayload({
            payload,
            runnerJson,
            primarySkillDir: skillDir,
          }),
      });

      assert.deepEqual(fallback.payload, { ok: true });
      assert.equal(
        fallback.warnings.at(-1)?.code,
        "OUTPUT_RECOVERED_FROM_RESULT_FILE",
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("wraps workflow ACP launch with uv only when dependencies exist", async function () {
    const backend = createBackend({
      command: "npx",
      args: ["codex", "acp"],
      env: { FOO: "bar" },
    });
    assert.deepEqual(
      wrapAcpBackendWithUv({ backend, dependencies: [] }),
      backend,
    );
    const wrapped = wrapAcpBackendWithUv({
      backend,
      dependencies: ["pandas", "numpy==2.0.0"],
    });
    assert.equal(wrapped.command, "uv");
    assert.deepEqual(wrapped.args?.slice(0, 7), [
      "run",
      "--isolated",
      "--with",
      "pandas",
      "--with",
      "numpy==2.0.0",
      "--",
    ]);
    const nestedArgs = wrapped.args?.slice(7) || [];
    if (process.platform === "win32") {
      assert.match(
        nestedArgs[0] || "",
        /(?:^|[\\/])(?:pwsh|powershell)(?:\.exe)?$/i,
      );
      assert.include(nestedArgs, "-Command");
      assert.include(nestedArgs.at(-1) || "", "'npx'");
      assert.include(nestedArgs.at(-1) || "", "'codex'");
      assert.include(nestedArgs.at(-1) || "", "'acp'");
    } else {
      assert.deepEqual(nestedArgs, ["npx", "codex", "acp"]);
    }
    assert.deepEqual(wrapped.env, { FOO: "bar" });
    const wrappedPs1Resolution = wrapAcpBackendWithUv({
      backend,
      dependencies: ["pandas"],
      resolvedCommand: "C:\\Program Files\\nodejs\\npx.ps1",
    });
    assert.deepEqual(wrappedPs1Resolution.args?.slice(0, 5), [
      "run",
      "--isolated",
      "--with",
      "pandas",
      "--",
    ]);
    const ps1NestedArgs = wrappedPs1Resolution.args?.slice(5) || [];
    if (process.platform === "win32") {
      assert.match(
        ps1NestedArgs[0] || "",
        /(?:^|[\\/])(?:pwsh|powershell)(?:\.exe)?$/i,
      );
      assert.include(ps1NestedArgs, "-File");
      assert.include(ps1NestedArgs, "C:\\Program Files\\nodejs\\npx.ps1");
      assert.deepEqual(ps1NestedArgs.slice(-2), ["codex", "acp"]);
    } else {
      assert.deepEqual(ps1NestedArgs, [
        "C:\\Program Files\\nodejs\\npx.ps1",
        "codex",
        "acp",
      ]);
    }
  });

  it("does not wrap dependency plan by default when ACP uv wrapper is disabled", async function () {
    const plan = await buildAcpRuntimeDependencyPlan({
      backend: createBackend(),
      cwd: await mkTempRoot(),
      runnerJson: {
        runtime: {
          dependencies: ["missing-lib"],
        },
      },
      probe: async () => ({ ok: false, summary: "uv missing" }),
    });
    assert.equal(plan.wrapperMode, "disabled");
    assert.equal(plan.probeRequired, false);
    assert.equal(
      plan.diagnostic?.code,
      "runtime_dependencies_wrapper_disabled",
    );
    assert.equal(plan.wrappedBackend.command, "npx");
  });

  it("does not run runner-declared MCP preflight by default when HTTP MCP is unavailable", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      mcpRequiredTools: ["topics.list"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let newSessionCount = 0;
    let promptCount = 0;
    let mcpPreflightCalled = false;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: false,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => {
        newSessionCount += 1;
        return { sessionId: "session-should-not-start" };
      },
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        mcpPreflight: async () => {
          mcpPreflightCalled = true;
          throw new Error("MCP preflight should be disabled by default");
        },
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    assert.equal(result.status, "succeeded");
    assert.isFalse(mcpPreflightCalled);
    assert.equal(newSessionCount, 1);
    assert.equal(promptCount, 1);
    const run = listAcpSkillRuns()[0];
    assert.equal(run.status, "running");
    assert.isFalse(
      run.events.some((event) => event.stage === "mcp-preflight-failed"),
    );
    const hostAccess = run.events.find(
      (event) => event.stage === "host-access-mode",
    );
    assert.deepInclude(hostAccess?.details as any, {
      primary: "host_bridge_cli",
      mcpCompatibility: "disabled_by_default",
    });
  });

  it("does not block default runs when declared MCP tools are missing", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      mcpRequiredTools: ["topics.missing_tool"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let newSessionCount = 0;
    let promptCount = 0;
    let mcpPreflightCalled = false;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => {
        newSessionCount += 1;
        return { sessionId: "session-should-not-start" };
      },
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        mcpPreflight: async () => {
          mcpPreflightCalled = true;
          throw new Error("MCP preflight should be disabled by default");
        },
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    assert.equal(result.status, "succeeded");
    assert.isFalse(mcpPreflightCalled);
    assert.equal(newSessionCount, 1);
    assert.equal(promptCount, 1);
    const run = listAcpSkillRuns()[0];
    assert.equal(run.status, "running");
    assert.isFalse(
      run.events.some((event) => event.stage === "mcp-preflight-failed"),
    );
  });

  it("records workflow-declared MCP tools without preflight or guarded business prompt by default", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const { entry: wrapperEntry } = await createHostBridgeWrapperSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const promptMessages: string[] = [];
    const order: string[] = [];
    let mcpPreflightCalled = false;
    let hostBridgeInjectionCalled = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-workflow-mcp" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId, message }) => {
        order.push("prompt");
        promptMessages.push(message);
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
        runtime_options: {
          workflow_mcp: {
            required_tools: ["topics.list", "paper_artifacts.export_filtered"],
          },
          zotero_host_access: {
            auto_approve_writes: true,
          },
        },
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry, wrapperEntry],
          entriesById: {
            "demo-skill": entry,
            "zotero-bridge-cli": wrapperEntry,
          },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        mcpPreflight: async () => {
          mcpPreflightCalled = true;
          throw new Error("MCP preflight should be disabled by default");
        },
        hostBridgeCliInjection: async (input) => {
          assert.isTrue(input.autoApproveWrites);
          hostBridgeInjectionCalled += 1;
          return {
            available: true,
            endpoint: "http://127.0.0.1:26570/bridge/v2",
            tokenMasked: "token",
            profilePath: ".zotero-bridge/profile.json",
            readmePath: ".zotero-bridge/README.md",
            pathInjected: true,
            autoApproveWrites: true,
            env: {
              ZOTERO_BRIDGE_PROFILE: ".zotero-bridge/profile.json",
              ZOTERO_BRIDGE_TOKEN: "secret",
            },
          };
        },
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });

    assert.equal(result.status, "succeeded");
    assert.equal(hostBridgeInjectionCalled, 1);
    assert.isFalse(mcpPreflightCalled);
    assert.deepEqual(order, ["prompt"]);
    assert.lengthOf(promptMessages, 1);
    assert.notInclude(
      promptMessages[0],
      "The host has already completed MCP availability preflight",
    );
    assert.notInclude(promptMessages[0], "Do not search MCP configuration");
    assert.include(promptMessages[0], "demo-skill");
    assert.notInclude(promptMessages[0], "[Zotero Host Bridge CLI]");
    const preparedRun = getAcpSkillRunRecord(result.requestId);
    const response = {
      workspaceDir: (result as { workspaceDir?: string }).workspaceDir,
      sharedSkillCatalogPath: preparedRun?.sharedSkillCatalogPath,
    };
    const runInstructions = await fs.readFile(
      path.join(response.workspaceDir || "", "AGENTS.md"),
      "utf8",
    );
    assert.notInclude(runInstructions, "[Zotero Host Bridge CLI]");
    const wrapperSkill = await fs.readFile(
      path.join(
        response.workspaceDir || "",
        ".codex",
        "skills",
        "zotero-bridge-cli",
        "SKILL.md",
      ),
      "utf8",
    );
    const wrapperReference = await fs.readFile(
      path.join(
        response.sharedSkillCatalogPath || "",
        "skills",
        "zotero-bridge-cli",
        "references",
        "command-catalog.md",
      ),
      "utf8",
    );
    assert.include(wrapperSkill, "Zotero Bridge CLI");
    assert.include(wrapperReference, "Zotero Bridge command catalog");
    const run = listAcpSkillRuns().find(
      (entry) => entry.requestId === result.requestId,
    );
    assert.isTrue(run?.hostBridgeCli?.autoApproveWrites);
    const hostAccess = run?.events.find(
      (event) => event.stage === "host-access-mode",
    );
    assert.deepEqual((hostAccess?.details as any)?.requiredMcpTools, [
      "topics.list",
      "paper_artifacts.export_filtered",
    ]);
    assert.equal(
      (hostAccess?.details as any)?.mcpCompatibility,
      "disabled_by_default",
    );
  });

  it("skips Host Bridge materialization and env when Zotero host access is disabled", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const promptMessages: string[] = [];
    let hostBridgeInjectionCalled = false;
    let launchedBackend: BackendInstance | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-host-disabled" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId, message }) => {
        promptMessages.push(message);
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };

    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
        runtime_options: {
          zotero_host_access: {
            required: false,
          },
        },
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async (args) => {
          launchedBackend = args.backend;
          return fakeAdapter;
        },
        hostBridgeCliInjection: async () => {
          hostBridgeInjectionCalled = true;
          throw new Error("Host Bridge injection should be disabled");
        },
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });

    assert.equal(result.status, "succeeded");
    assert.isFalse(hostBridgeInjectionCalled);
    assert.notProperty(launchedBackend?.env || {}, "ZOTERO_BRIDGE_PROFILE");
    assert.notInclude(promptMessages[0] || "", "[Zotero Host Bridge CLI]");
    const response = {
      workspaceDir: (result as { workspaceDir?: string }).workspaceDir,
    };
    let bridgeDirExists = true;
    try {
      await fs.stat(path.join(response.workspaceDir || "", ".zotero-bridge"));
    } catch {
      bridgeDirExists = false;
    }
    assert.isFalse(bridgeDirExists);
    const runInstructions = await fs.readFile(
      path.join(response.workspaceDir || "", "AGENTS.md"),
      "utf8",
    );
    assert.notInclude(runInstructions, "Host Bridge CLI");
    const run = listAcpSkillRuns().find(
      (entry) => entry.requestId === result.requestId,
    );
    const hostAccess = run?.events.find(
      (event) => event.stage === "host-access-mode",
    );
    assert.equal((hostAccess?.details as any)?.status, "disabled");
    assert.isFalse((hostAccess?.details as any)?.zoteroHostAccess?.required);
  });

  it("fails dependency plan when explicit uv probe-and-wrap mode fails", async function () {
    const plan = await buildAcpRuntimeDependencyPlan({
      backend: createBackend(),
      cwd: await mkTempRoot(),
      mode: "probe-and-wrap",
      runnerJson: {
        runtime: {
          dependencies: ["missing-lib"],
        },
      },
      probe: async () => ({ ok: false, summary: "uv missing" }),
    });
    assert.equal(plan.wrapperMode, "probe-and-wrap");
    assert.equal(
      plan.diagnostic?.code,
      "runtime_dependencies_injection_failed",
    );
    assert.equal(plan.wrappedBackend.command, "npx");
  });

  it("cancels a run waiting for dependency preparation before a late result can launch its adapter", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, { dependencies: ["pandas"] });
    let requestId = "";
    let releaseProbe: ((result: { ok: boolean }) => void) | undefined;
    let resolveProbeStarted: () => void = () => undefined;
    const probeStarted = new Promise<void>((resolve) => {
      resolveProbeStarted = resolve;
    });
    let adapterCalls = 0;
    try {
      const runPromise = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        onProgress: (event) => {
          if (event.type === "request-created") requestId = event.requestId;
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          dependencyProbe: async ({ signal }) => {
            resolveProbeStarted();
            return new Promise((resolve) => {
              releaseProbe = resolve;
              signal?.addEventListener("abort", () => undefined, {
                once: true,
              });
            });
          },
          createAdapter: async () => {
            adapterCalls += 1;
            throw new Error("canceled dependency preparation launched adapter");
          },
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      await probeStarted;
      await cancelAcpSkillRun(requestId);
      const result = await runPromise;
      assert.equal(result.status, "canceled");
      releaseProbe?.({ ok: true });
      await Promise.resolve();
      assert.equal(adapterCalls, 0);
    } finally {
      releaseProbe?.({ ok: true });
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("records failed dependency preparation as an error in run diagnostics", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, { dependencies: ["pandas"] });
    let requestId = "";
    let adapterCalls = 0;
    try {
      let preparationError: unknown;
      try {
        await executeAcpSkillRunnerJob({
          requestKind: ACP_SKILL_RUN_REQUEST_KIND,
          backend: createBackend(),
          request: {
            kind: ACP_SKILL_RUN_REQUEST_KIND,
            skill_id: "demo-skill",
            fetch_type: "result",
          },
          onProgress: (event) => {
            if (event.type === "request-created") requestId = event.requestId;
          },
          dependencies: {
            scanRegistry: async () => ({
              entries: [entry],
              entriesById: { "demo-skill": entry },
              diagnostics: [],
            }),
            createWorkspace: (args) =>
              createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            dependencyProbe: async () => ({
              ok: false,
              summary: "probe failed",
            }),
            createAdapter: async () => {
              adapterCalls += 1;
              throw new Error("failed dependency preparation launched adapter");
            },
            sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
          },
        });
      } catch (error) {
        preparationError = error;
      }

      assert.instanceOf(preparationError, Error);
      const record = getAcpSkillRunRecord(requestId);
      const dependencyEvent = record?.events.find(
        (event) => event.stage === "runtime-dependencies-resolved",
      );
      assert.equal(record?.runtimeDependencyStatus, "failed");
      assert.equal(dependencyEvent?.level, "error");
      assert.match(String(dependencyEvent?.message || ""), /probe failed/i);
      assert.equal(adapterCalls, 0);
    } finally {
      await flushAcpSkillRunRuntimeFileWritesForTests();
      await flushAcpSkillRunAuditTrailWritesForTests();
      await flushAcpSkillRunRuntimeFileWritesForTests();
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100,
      });
    }
  });

  it("does not probe runtime command strategy when dependencies are absent", async function () {
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: false,
          checkedCandidates: ["missing-uv"],
          diagnostic: "uv unavailable",
        },
      },
    });
    let probeCalled = false;
    const plan = await buildAcpRuntimeDependencyPlan({
      backend: createBackend(),
      cwd: await mkTempRoot(),
      mode: "probe-and-wrap",
      runnerJson: {
        runtime: {
          dependencies: [],
        },
      },
      probe: async () => {
        probeCalled = true;
        return { ok: false };
      },
    });
    assert.isFalse(probeCalled);
    assert.equal(plan.probeRequired, false);
    assert.equal(plan.wrappedBackend.command, "npx");
  });

  it("falls back to unchanged backend when uv is unavailable and system Python has dependencies", async function () {
    const root = await mkTempRoot();
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: false,
          checkedCandidates: ["missing-uv"],
          diagnostic: "uv unavailable",
        },
        python: {
          command: "python",
          available: true,
          resolvedPath: "C:\\Python313\\python.exe",
          source: "path",
          checkedCandidates: ["C:\\Python313\\python.exe"],
        },
      },
      primaryPython: {
        command: "python",
        available: true,
        resolvedPath: "C:\\Python313\\python.exe",
        source: "path",
        checkedCandidates: ["C:\\Python313\\python.exe"],
      },
    });
    const calls: Array<{ command: string; args?: string[] }> = [];
    const previousZotero = redefineGlobalProperty("Zotero", {
      Utilities: {
        Internal: {
          subprocess: async (command: string, args?: string[]) => {
            calls.push({ command, args });
            return "";
          },
        },
      },
    });
    try {
      const plan = await buildAcpRuntimeDependencyPlan({
        backend: createBackend(),
        cwd: root,
        mode: "probe-and-wrap",
        runnerJson: {
          runtime: {
            dependencies: ["pandas"],
          },
        },
      });
      assert.equal(plan.wrappedBackend.command, "npx");
      assert.equal(
        plan.diagnostic?.details?.readiness,
        "system_python_dependencies_ready",
      );
      assert.equal(plan.diagnostic?.details?.strategy, "system-python");
      assert.equal(calls[0]?.command, "C:\\Python313\\python.exe");
      assert.deepEqual(calls[0]?.args?.slice(0, 1), ["-c"]);
    } finally {
      restoreGlobalProperty("Zotero", previousZotero);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails with system_python_dependencies_missing when Python lacks declared dependencies", async function () {
    const root = await mkTempRoot();
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: false,
          checkedCandidates: ["missing-uv"],
          diagnostic: "uv unavailable",
        },
        python: {
          command: "python",
          available: true,
          resolvedPath: "python",
          source: "path",
          checkedCandidates: ["python"],
        },
      },
      primaryPython: {
        command: "python",
        available: true,
        resolvedPath: "python",
        source: "path",
        checkedCandidates: ["python"],
      },
    });
    const previousZotero = redefineGlobalProperty("Zotero", {
      Utilities: {
        Internal: {
          subprocess: async () => {
            throw new Error("missing runtime dependencies: pandas");
          },
        },
      },
    });
    try {
      const plan = await buildAcpRuntimeDependencyPlan({
        backend: createBackend(),
        cwd: root,
        mode: "probe-and-wrap",
        runnerJson: {
          runtime: {
            dependencies: ["pandas"],
          },
        },
      });
      assert.equal(
        plan.diagnostic?.code,
        "runtime_dependencies_injection_failed",
      );
      assert.equal(
        plan.diagnostic?.details?.readiness,
        "system_python_dependencies_missing",
      );
      assert.equal(plan.wrappedBackend.command, "npx");
    } finally {
      restoreGlobalProperty("Zotero", previousZotero);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails with runtime_dependency_strategy_unavailable when uv and Python are unavailable", async function () {
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: false,
          checkedCandidates: ["missing-uv"],
          diagnostic: "uv unavailable",
        },
        python: {
          command: "python",
          available: false,
          checkedCandidates: ["missing-python"],
          diagnostic: "python unavailable",
        },
      },
    });
    const plan = await buildAcpRuntimeDependencyPlan({
      backend: createBackend(),
      cwd: await mkTempRoot(),
      mode: "probe-and-wrap",
      runnerJson: {
        runtime: {
          dependencies: ["pandas"],
        },
      },
    });
    assert.equal(
      plan.diagnostic?.code,
      "runtime_dependencies_injection_failed",
    );
    assert.equal(
      plan.diagnostic?.details?.readiness,
      "runtime_dependency_strategy_unavailable",
    );
    assert.include(plan.diagnostic?.message || "", "Install uv");
  });

  it("does not fall back to Python when uv is available but dependency preparation fails", async function () {
    const root = await mkTempRoot();
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "uv",
          source: "path",
          checkedCandidates: ["uv"],
        },
        python: {
          command: "python",
          available: true,
          resolvedPath: "python",
          source: "path",
          checkedCandidates: ["python"],
        },
      },
      primaryPython: {
        command: "python",
        available: true,
        resolvedPath: "python",
        source: "path",
        checkedCandidates: ["python"],
      },
    });
    const calls: Array<{ command: string; args?: string[] }> = [];
    const previousZotero = redefineGlobalProperty("Zotero", {
      Utilities: {
        Internal: {
          subprocess: async (command: string, args?: string[]) => {
            calls.push({ command, args });
            throw new Error("No matching distribution found");
          },
        },
      },
    });
    try {
      const plan = await buildAcpRuntimeDependencyPlan({
        backend: createBackend(),
        cwd: root,
        mode: "probe-and-wrap",
        runnerJson: {
          runtime: {
            dependencies: ["missing-lib"],
          },
        },
      });
      assert.equal(
        plan.diagnostic?.details?.readiness,
        "uv_dependency_resolution_failed",
      );
      assert.equal(calls.length, 1);
      assert.equal(calls[0].command, "uv");
    } finally {
      restoreGlobalProperty("Zotero", previousZotero);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("wraps dependency plan only in explicit uv probe-and-wrap mode", async function () {
    const plan = await buildAcpRuntimeDependencyPlan({
      backend: createBackend(),
      cwd: await mkTempRoot(),
      mode: "probe-and-wrap",
      runnerJson: {
        runtime: {
          dependencies: ["pandas"],
        },
      },
      probe: async () => ({ ok: true }),
    });
    assert.equal(plan.wrapperMode, "probe-and-wrap");
    assert.equal(plan.diagnostic?.code, "runtime_dependencies_injection_ready");
    assert.equal(plan.wrappedBackend.command, "uv");
  });

  it("keeps Hermes backend command unchanged when runtime dependency probe succeeds", async function () {
    const backend = createBackend({
      id: "acp-hermes",
      displayName: "Hermes ACP",
      command: "hermes",
      args: ["acp"],
      acp: {
        agentFamily: "hermes",
      },
    });
    const plan = await buildAcpRuntimeDependencyPlan({
      backend,
      cwd: await mkTempRoot(),
      mode: "probe-and-wrap",
      runnerJson: {
        runtime: {
          dependencies: ["pymupdf4llm"],
        },
      },
      probe: async () => ({
        ok: true,
        readiness: "uv_dependency_environment_ready",
        strategy: "uv",
      }),
    });
    assert.deepEqual(plan.dependencies, ["pymupdf4llm"]);
    assert.isTrue(plan.probeRequired);
    assert.equal(plan.wrapperMode, "probe-and-wrap");
    assert.deepEqual(plan.wrappedBackend, backend);
    assert.equal(
      plan.diagnostic?.code,
      "runtime_dependencies_backend_wrapper_bypassed",
    );
    assert.equal(plan.diagnostic?.details?.strategy, "uv");
    assert.equal(plan.diagnostic?.details?.agentFamily, "hermes");
  });

  it("resolves the original ACP command before passing it to uv", async function () {
    const root = await mkTempRoot();
    const previousZotero = redefineGlobalProperty("Zotero", {
      isWin: true,
    });
    const previousIOUtils = redefineGlobalProperty("IOUtils", {
      exists: async (targetPath: string) =>
        /C:\\Program Files\\nodejs\\npx\.cmd$/i.test(targetPath),
    });
    try {
      const plan = await buildAcpRuntimeDependencyPlan({
        backend: createBackend({
          command: "npx",
          args: ["codex", "acp"],
        }),
        cwd: root,
        mode: "probe-and-wrap",
        runnerJson: {
          runtime: {
            dependencies: ["pandas"],
          },
        },
        probe: async () => ({ ok: true }),
      });

      assert.equal(plan.wrappedBackend.command, "uv");
      assert.deepEqual(plan.wrappedBackend.args?.slice(0, 5), [
        "run",
        "--isolated",
        "--with",
        "pandas",
        "--",
      ]);
      assert.match(plan.wrappedBackend.args?.[5] || "", /cmd\.exe$/i);
      assert.deepEqual(plan.wrappedBackend.args?.slice(6, 9), [
        "/d",
        "/s",
        "/c",
      ]);
      const nestedCommandLine = plan.wrappedBackend.args?.[9] || "";
      assert.include(nestedCommandLine, "C:\\Program Files\\nodejs\\npx.cmd");
      assert.include(nestedCommandLine, "codex");
      assert.include(nestedCommandLine, "acp");
    } finally {
      restoreGlobalProperty("IOUtils", previousIOUtils);
      restoreGlobalProperty("Zotero", previousZotero);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("retries one non-zero uv dependency probe and preserves terminal evidence", async function () {
    const root = await mkTempRoot();
    const resolvedUvPath = path.join(
      root,
      process.platform === "win32" ? "uv.cmd" : "uv",
    );
    await fs.writeFile(resolvedUvPath, "", "utf8");
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: resolvedUvPath,
          source: "pathSearch",
          checkedCandidates: [`pathSearch:${resolvedUvPath}`],
        },
      },
    });
    const calls: Array<{
      command: string;
      arguments?: string[];
      environment?: Record<string, string>;
      environmentAppend?: boolean;
      workdir?: string;
    }> = [];
    let exitCodes = [2, 0];
    let stderrTexts = ["uv cache lock", ""];
    let launchFailure = false;
    const previousChromeUtils = redefineGlobalProperty("ChromeUtils", {
      import: () => ({
        Subprocess: {
          pathSearch: async (command: string) =>
            command === "uv" ? resolvedUvPath : null,
          call: async (args: {
            command: string;
            arguments?: string[];
            environment?: Record<string, string>;
            environmentAppend?: boolean;
            workdir?: string;
          }) => {
            calls.push(args);
            if (launchFailure) {
              throw new Error("uv launch failed");
            }
            const attempt = calls.length;
            let stderrRead = false;
            return {
              stdout: { readString: async () => "" },
              stderr: {
                readString: async () => {
                  if (stderrRead) return "";
                  stderrRead = true;
                  return stderrTexts[attempt - 1] || "";
                },
              },
              wait: async () => ({ exitCode: exitCodes[attempt - 1] }),
              kill: () => undefined,
            };
          },
        },
      }),
    });
    try {
      const result = await defaultAcpRuntimeDependencyProbe({
        dependencies: ["pandas"],
        cwd: root,
        env: { FOO: "bar" },
        timeoutMs: 1000,
      });
      assert.equal(result.ok, true);
      assert.lengthOf(calls, 2);
      const probeAttempts = result.details?.probeAttempts as Array<{
        attempt: number;
        adapter: string;
        outcome: string;
        exitCode: number;
        stderrSummary: string;
      }>;
      assert.lengthOf(probeAttempts, 2);
      assert.deepInclude(probeAttempts[0], {
        attempt: 1,
        adapter: "mozilla",
        outcome: "exited",
        exitCode: 2,
      });
      assert.include(probeAttempts[0].stderrSummary, "cache lock");
      assert.deepInclude(probeAttempts[1], {
        attempt: 2,
        adapter: "mozilla",
        outcome: "exited",
        exitCode: 0,
      });
      if (process.platform === "win32") {
        assert.match(calls[0].command, /cmd\.exe$/i);
        assert.deepEqual(calls[0].arguments?.slice(0, 3), ["/d", "/s", "/c"]);
        const commandLine = calls[0].arguments?.[3] || "";
        for (const token of [
          resolvedUvPath,
          "run",
          "--isolated",
          "--with",
          "pandas",
          "python",
          "--version",
        ]) {
          assert.include(commandLine, `"${token}"`);
        }
      } else {
        assert.equal(calls[0].command, resolvedUvPath);
        assert.deepEqual(calls[0].arguments, [
          "run",
          "--isolated",
          "--with",
          "pandas",
          "--",
          "python",
          "--version",
        ]);
      }
      assert.equal(calls[0].environment?.FOO, "bar");
      assert.equal(calls[0].environmentAppend, true);

      calls.length = 0;
      exitCodes = [2, 3];
      stderrTexts = ["first uv failure", "second uv failure"];
      const failed = await defaultAcpRuntimeDependencyProbe({
        dependencies: ["pandas"],
        cwd: root,
        env: { FOO: "bar" },
        timeoutMs: 1000,
      });
      assert.equal(failed.ok, false);
      assert.lengthOf(calls, 2);
      const failedAttempts = failed.details?.probeAttempts as Array<{
        stderrSummary: string;
      }>;
      assert.lengthOf(failedAttempts, 2);
      assert.include(failedAttempts[0].stderrSummary, "first uv failure");
      assert.include(failedAttempts[1].stderrSummary, "second uv failure");
      assert.include(failed.summary, "first uv failure");
      assert.include(failed.summary, "second uv failure");

      calls.length = 0;
      launchFailure = true;
      const launchFailed = await defaultAcpRuntimeDependencyProbe({
        dependencies: ["pandas"],
        cwd: root,
        env: { FOO: "bar" },
        timeoutMs: 1000,
      });
      assert.equal(launchFailed.ok, false);
      assert.lengthOf(calls, 1);
    } finally {
      restoreGlobalProperty("ChromeUtils", previousChromeUtils);
    }
  });

  it("resolves uv from user-local bin for Zotero internal subprocess probes", async function () {
    const root = await mkTempRoot();
    const previousUserProfile = process.env.USERPROFILE;
    process.env.USERPROFILE = "C:\\Users\\tester";
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "C:\\Users\\tester\\.local\\bin\\uv.exe",
          source: "windows-user-local",
          checkedCandidates: ["C:\\Users\\tester\\.local\\bin\\uv.exe"],
        },
      },
    });
    const calls: Array<{ command: string; args?: string[] }> = [];
    const previousZotero = redefineGlobalProperty("Zotero", {
      isWin: true,
      Utilities: {
        Internal: {
          subprocess: async (command: string, args?: string[]) => {
            calls.push({ command, args });
            if (/powershell|pwsh/i.test(command)) {
              throw new Error(
                "PowerShell path search intentionally unavailable",
              );
            }
            return "Python 3.13.0";
          },
        },
      },
    });
    const previousIOUtils = redefineGlobalProperty("IOUtils", {
      exists: async (targetPath: string) =>
        /C:\\Users\\tester\\.local\\bin\\uv\.exe$/i.test(targetPath),
    });
    try {
      const result = await defaultAcpRuntimeDependencyProbe({
        dependencies: ["pandas"],
        cwd: root,
        env: {},
        timeoutMs: 1000,
      });

      assert.equal(result.ok, true);
      assert.isAtLeast(calls.length, 1);
      const probeCall = calls[calls.length - 1];
      assert.equal(probeCall.command, "C:\\Users\\tester\\.local\\bin\\uv.exe");
      assert.deepEqual(probeCall.args, [
        "run",
        "--isolated",
        "--with",
        "pandas",
        "--",
        "python",
        "--version",
      ]);
    } finally {
      if (previousUserProfile === undefined) {
        delete process.env.USERPROFILE;
      } else {
        process.env.USERPROFILE = previousUserProfile;
      }
      restoreGlobalProperty("IOUtils", previousIOUtils);
      restoreGlobalProperty("Zotero", previousZotero);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("allows acp.skill.run.v1 to resolve to ACP provider for ACP backend", function () {
    const provider = resolveProvider({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
    });
    assert.equal(provider.id, "acp");
  });

  it("keeps physical ACP skill run workspace short and independent from task labels", async function () {
    const root = await mkTempRoot();
    try {
      const workspace = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: "backend-acp-claude-code-acp-e29l768mbmft",
        skillId: "literature-analysis",
        workflowId: "literature-analysis",
        jobId: "Lin 等 - 2021 - DETR for crowd pedestrian detection.md",
      });

      const normalized = workspace.workspaceDir.replace(/\\/g, "/");
      assert.match(normalized, /\/acp-skill-[^/]+$/);
      assert.notInclude(normalized, "backend-acp-claude-code");
      assert.notInclude(normalized, "literature-analysis");
      assert.notInclude(normalized, "DETR-for-crowd");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("exposes and resolves ACP permission requests through the run store", async function () {
    const root = await mkTempRoot();
    let resolved: unknown = null;
    try {
      upsertAcpSkillRun({
        requestId: "run-permission",
        status: "waiting_user",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
      });
      setAcpSkillRunPermissionRequest("run-permission", {
        requestId: "permission-1",
        sessionId: "session-1",
        toolCallId: "tool-1",
        toolTitle: "Run shell command",
        requestedAt: "2026-04-28T00:00:00.000Z",
        options: [
          {
            optionId: "approve",
            kind: "allow_once",
            name: "Approve",
          },
        ],
        resolve: (outcome) => {
          resolved = outcome;
        },
      });
      const pending = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-permission",
      }).selectedRun;
      assert.equal(pending?.pendingPermission?.requestId, "permission-1");
      assert.equal(pending?.pendingPermission?.toolTitle, "Run shell command");
      const pendingPermissionItems = (
        await readRunTranscriptItems("run-permission")
      ).filter((item: any) => item.kind === "permission");
      assert.lengthOf(pendingPermissionItems, 1);
      assert.equal((pendingPermissionItems[0] as any).status, "pending");
      assert.equal(
        (pendingPermissionItems[0] as any).summary,
        "Run shell command",
      );

      resolveAcpSkillRunPermissionRequest({
        runRequestId: "run-permission",
        permissionRequestId: "permission-1",
        outcome: "selected",
        optionId: "approve",
      });
      assert.deepEqual(resolved, {
        outcome: "selected",
        optionId: "approve",
      });
      const resolvedSnapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-permission",
      }).selectedRun;
      assert.isNull(resolvedSnapshot?.pendingPermission);
      const resolvedTranscriptItems =
        await readRunTranscriptItems("run-permission");
      const resolvedPermissionItems = resolvedTranscriptItems.filter(
        (item: any) => item.kind === "permission",
      );
      assert.lengthOf(resolvedPermissionItems, 1);
      assert.equal((resolvedPermissionItems[0] as any).status, "approved");
      assert.isFalse(
        resolvedTranscriptItems.some(
          (item: any) =>
            item.kind === "status" && item.label === "permission-resolved",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("serializes overlapping ACP permission requests per run", function () {
    upsertAcpSkillRun({
      requestId: "run-permission-queue",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
    });
    const outcomes: Record<string, unknown> = {};
    const permissionRequest = (requestId: string) => ({
      requestId,
      sessionId: "session-queue",
      toolCallId: `tool-${requestId}`,
      toolTitle: `Permission ${requestId}`,
      requestedAt: "2026-07-28T00:00:00.000Z",
      options: [
        {
          optionId: "approve",
          kind: "allow_once",
          name: "Approve",
        },
      ],
      resolve: (outcome: RequestPermissionOutcome) => {
        outcomes[requestId] = outcome;
      },
    });
    setAcpSkillRunPermissionRequest(
      "run-permission-queue",
      permissionRequest("permission-1"),
    );
    setAcpSkillRunPermissionRequest(
      "run-permission-queue",
      permissionRequest("permission-2"),
    );

    assert.equal(
      getAcpSkillRunRecord("run-permission-queue")?.pendingPermission
        ?.requestId,
      "permission-1",
    );
    assert.throws(() =>
      resolveAcpSkillRunPermissionRequest({
        runRequestId: "run-permission-queue",
        permissionRequestId: "permission-2",
        outcome: "cancelled",
      }),
    );
    assert.deepEqual(outcomes, {});

    resolveAcpSkillRunPermissionRequest({
      runRequestId: "run-permission-queue",
      permissionRequestId: "permission-1",
      outcome: "selected",
      optionId: "approve",
    });
    assert.deepEqual(outcomes["permission-1"], {
      outcome: "selected",
      optionId: "approve",
    });
    assert.equal(
      getAcpSkillRunRecord("run-permission-queue")?.pendingPermission
        ?.requestId,
      "permission-2",
    );

    resolveAcpSkillRunPermissionRequest({
      runRequestId: "run-permission-queue",
      permissionRequestId: "permission-2",
      outcome: "cancelled",
    });
    assert.deepEqual(outcomes["permission-2"], { outcome: "cancelled" });
    assert.isNull(
      getAcpSkillRunRecord("run-permission-queue")?.pendingPermission || null,
    );
  });

  it("cancels every queued permission when an ACP run controller is removed", function () {
    upsertAcpSkillRun({
      requestId: "run-permission-teardown",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
    });
    registerAcpSkillRunController("run-permission-teardown", {
      cancel: async () => undefined,
    });
    const outcomes: unknown[] = [];
    for (const requestId of ["permission-a", "permission-b"]) {
      setAcpSkillRunPermissionRequest("run-permission-teardown", {
        requestId,
        sessionId: "session-teardown",
        toolCallId: `tool-${requestId}`,
        toolTitle: requestId,
        requestedAt: "2026-07-28T00:00:00.000Z",
        options: [],
        resolve: (outcome) => outcomes.push(outcome),
      });
    }

    registerAcpSkillRunController("run-permission-teardown", null);

    assert.deepEqual(outcomes, [
      { outcome: "cancelled" },
      { outcome: "cancelled" },
    ]);
    assert.isNull(
      getAcpSkillRunRecord("run-permission-teardown")?.pendingPermission ||
        null,
    );
  });

  it("auto-approves ACP tool permission requests when the runtime option is enabled", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    try {
      async function runScenario(args: {
        source?: string;
        options: Array<{ optionId: string; kind: string; name: string }>;
        expectedAutoOptionId?: string;
      }) {
        let updateListener: ((event: any) => void | Promise<void>) | null =
          null;
        let permissionListener:
          | ((request: any) => void | Promise<void>)
          | null = null;
        let requestId = "";
        let resolvedOutcome: unknown = null;
        let pendingBeforeManualCancel: unknown = null;
        let pendingSnapshotCount = 0;
        const unsubscribeSnapshots = subscribeAcpSkillRunSnapshots(() => {
          if (!requestId) {
            return;
          }
          if (getAcpSkillRunRecord(requestId)?.pendingPermission) {
            pendingSnapshotCount += 1;
          }
        });
        const fakeAdapter: AcpConnectionAdapter = {
          initialize: async () => ({
            authMethods: [],
            agentName: "fake",
            agentVersion: "1",
            commandLabel: "fake",
            commandLine: "fake",
            canLoadSession: false,
            canResumeSession: false,
            canUseHttpMcp: true,
            canUseSseMcp: false,
          }),
          onUpdate: (listener: (event: any) => void | Promise<void>) => {
            updateListener = listener;
            return () => {
              updateListener = null;
            };
          },
          onClose: () => () => undefined,
          onDiagnostics: () => () => undefined,
          onPermissionRequest: (
            listener: (request: any) => void | Promise<void>,
          ) => {
            permissionListener = listener;
            return () => {
              permissionListener = null;
            };
          },
          newSession: async () => ({
            sessionId: `session-${args.options[0].optionId}`,
          }),
          loadSession: async () => ({ sessionId: "loaded" }),
          resumeSession: async () => ({ sessionId: "resumed" }),
          prompt: async ({ sessionId }) => {
            let resolvePermission: ((outcome: any) => void) | undefined;
            const outcomePromise = new Promise((resolve) => {
              resolvePermission = (outcome) => {
                resolvedOutcome = outcome;
                resolve(outcome);
              };
            });
            await permissionListener?.({
              requestId: `permission-${args.options[0].optionId}`,
              sessionId,
              toolCallId: "tool-1",
              toolTitle: "Run tool",
              source: args.source || "acp-tool-call",
              summary: "Run tool with permission.",
              requestedAt: "2026-06-05T00:00:00.000Z",
              options: args.options,
              resolve: resolvePermission,
            });
            if (args.expectedAutoOptionId) {
              assert.deepEqual(await outcomePromise, {
                outcome: "selected",
                optionId: args.expectedAutoOptionId,
              });
            } else {
              pendingBeforeManualCancel =
                getAcpSkillRunRecord(requestId)?.pendingPermission || null;
              resolvePermission?.({ outcome: "cancelled" });
              await outcomePromise;
            }
            await updateListener?.({
              sessionId,
              update: {
                sessionUpdate: "agent_message_chunk",
                content: {
                  type: "text",
                  text: JSON.stringify({ __SKILL_DONE__: true, ok: true }),
                },
              },
            });
            return { stopReason: "end_turn" };
          },
          cancel: async () => undefined,
          setMode: async () => undefined,
          setModel: async () => undefined,
          authenticate: async () => undefined,
          close: async () => undefined,
        };

        try {
          await executeAcpSkillRunnerJob({
            requestKind: ACP_SKILL_RUN_REQUEST_KIND,
            backend: createBackend(),
            request: {
              kind: ACP_SKILL_RUN_REQUEST_KIND,
              skill_id: "demo-skill",
              fetch_type: "bundle",
            },
            providerOptions: {
              autoApproveAcpPermissions: true,
            },
            dependencies: {
              scanRegistry: async () => ({
                entries: [entry],
                entriesById: { "demo-skill": entry },
                diagnostics: [],
              }),
              createWorkspace: async (workspaceArgs) => {
                const workspace = await createAcpSkillRunnerWorkspace({
                  ...workspaceArgs,
                  rootDir: root,
                });
                requestId = workspace.requestId;
                return workspace;
              },
              createAdapter: async () => fakeAdapter,
              sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
            },
          });
        } finally {
          unsubscribeSnapshots();
        }

        if (args.expectedAutoOptionId) {
          assert.deepEqual(resolvedOutcome, {
            outcome: "selected",
            optionId: args.expectedAutoOptionId,
          });
          assert.equal(pendingSnapshotCount, 0);
          buildAcpSkillRunPanelSnapshot({ selectedRequestId: requestId });
          const permissionItems = (
            await readRunTranscriptItems(requestId)
          ).filter((item: any) => item.kind === "permission");
          assert.equal((permissionItems[0] as any)?.status, "approved");
          assert.isNull(
            getAcpSkillRunRecord(requestId)?.pendingPermission || null,
          );
        } else {
          assert.isOk(pendingBeforeManualCancel);
          assert.isAbove(pendingSnapshotCount, 0);
          assert.deepEqual(resolvedOutcome, { outcome: "cancelled" });
        }
      }

      await runScenario({
        options: [
          { optionId: "backend-id-1", kind: "allow_once", name: "Allow" },
        ],
        expectedAutoOptionId: "backend-id-1",
      });
      await runScenario({
        options: [
          {
            optionId: "always-session",
            kind: "allow_always",
            name: "Always Allow Bash(python script.py)",
          },
          { optionId: "once-session", kind: "allow_once", name: "Allow" },
        ],
        expectedAutoOptionId: "once-session",
      });
      await runScenario({
        options: [
          {
            optionId: "always-session",
            kind: "allow_always",
            name: "Always Allow Bash(python script.py)",
          },
        ],
        expectedAutoOptionId: "always-session",
      });
      await runScenario({
        options: [{ optionId: "deny", kind: "deny", name: "Deny" }],
      });
      await runScenario({
        options: [
          { optionId: "approve", kind: "reject_once", name: "Allow" },
          {
            optionId: "always_allow",
            kind: "always_allow",
            name: "Always Allow Bash(python script.py)",
          },
        ],
      });
      await runScenario({
        source: "zotero-mcp-write",
        options: [{ optionId: "approve", kind: "allow_once", name: "Approve" }],
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("cancels pending ACP permissions on controller removal and ignores stale actions", async function () {
    const root = await mkTempRoot();
    let resolved: RequestPermissionOutcome | null = null;
    try {
      upsertAcpSkillRun({
        requestId: "run-stale-permission",
        status: "running",
        activePrompt: true,
        conversationState: "active",
        conversationRecoveryState: "connected",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
      });
      setAcpSkillRunPermissionRequest("run-stale-permission", {
        requestId: "permission-stale",
        sessionId: "session-stale",
        toolCallId: "tool-stale",
        toolTitle: "Run stale command",
        requestedAt: "2026-04-28T00:00:00.000Z",
        options: [
          {
            optionId: "approve",
            kind: "allow_once",
            name: "Approve",
          },
        ],
        resolve: (outcome) => {
          resolved = outcome;
        },
      });
      registerAcpSkillRunController("run-stale-permission", null);

      assert.doesNotThrow(() =>
        resolveAcpSkillRunPermissionRequest({
          runRequestId: "run-stale-permission",
          permissionRequestId: "permission-stale",
          outcome: "selected",
          optionId: "approve",
        }),
      );

      const record = getAcpSkillRunRecord("run-stale-permission");
      assert.deepEqual(resolved, { outcome: "cancelled" });
      assert.isNull(record?.pendingPermission);
      assert.equal(record?.status, "waiting_user");
      assert.isFalse(record?.activePrompt);
      assert.equal(record?.replyState, "idle");
      const permissionItems = (
        await readRunTranscriptItems("run-stale-permission")
      ).filter((item: any) => item.kind === "permission");
      assert.lengthOf(permissionItems, 1);
      assert.equal((permissionItems[0] as any).status, "cancelled");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("drops stale recovered permission prompts when a run reconnects", function () {
    setAcpSkillRunPermissionRequest("run-stale-reconnect", {
      requestId: "permission-reconnect",
      sessionId: "session-reconnect",
      toolCallId: "tool-reconnect",
      toolTitle: "Reconnect command",
      requestedAt: "2026-04-28T00:00:00.000Z",
      options: [
        {
          optionId: "approve",
          kind: "allow_once",
          name: "Approve",
        },
      ],
      resolve: () => undefined,
    });
    upsertAcpSkillRun({
      requestId: "run-stale-reconnect",
      status: "running",
      activePrompt: true,
    });
    registerAcpSkillRunController("run-stale-reconnect", null);

    registerAcpSkillRunController("run-stale-reconnect", {
      cancel: async () => undefined,
      reply: async () => undefined,
      disconnect: async () => undefined,
    });

    const record = getAcpSkillRunRecord("run-stale-reconnect");
    assert.isNull(record?.pendingPermission);
    assert.equal(record?.status, "waiting_user");
    assert.isFalse(record?.activePrompt);
    assert.equal(record?.conversationRecoveryState, "connected");
  });

  it("allows mode changes while frozen runtime configuration rejects model changes", async function () {
    const frozenStates = [
      { suffix: "active", activePrompt: true },
      { suffix: "preparing", activePrompt: false },
    ];

    for (const state of frozenStates) {
      const requestId = `run-runtime-${state.suffix}`;
      const sessionId = `session-runtime-${state.suffix}`;
      const modeSelections: string[] = [];
      const modelSelections: string[] = [];
      upsertAcpSkillRun({
        requestId,
        status: "running",
        sessionId,
        conversationState: "active",
        conversationRecoveryState: "connected",
        activePrompt: state.activePrompt,
        acpModeId: "code",
        acpModelId: "gpt-5",
        acpReasoningEffort: "medium",
        acpRawModelId: "gpt-5@medium",
      });
      setAcpSkillRunRuntimeCatalog(requestId, {
        modeOptions: [
          { id: "code", label: "Code" },
          { id: "plan", label: "Plan" },
        ],
        modelOptions: [
          { id: "gpt-5@medium", label: "GPT-5 Medium" },
          { id: "gpt-5@high", label: "GPT-5 High" },
        ],
        displayModelOptions: [{ id: "gpt-5", label: "GPT-5" }],
        reasoningEffortOptions: [
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
        ],
      });
      registerAcpSkillRunController(requestId, {
        cancel: async () => undefined,
        setMode: async ({ sessionId: selectedSessionId, modeId }) => {
          modeSelections.push(`${selectedSessionId}:${modeId}`);
        },
        setModel: async ({ sessionId: selectedSessionId, modelId }) => {
          modelSelections.push(`${selectedSessionId}:${modelId}`);
        },
      });

      await setAcpSkillRunMode({ requestId, modeId: "plan" });
      assert.deepEqual(modeSelections, [`${sessionId}:plan`], state.suffix);
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpModeId,
        "plan",
        state.suffix,
      );

      for (const change of [
        () => setAcpSkillRunModel({ requestId, modelId: "gpt-5" }),
        () => setAcpSkillRunReasoningEffort({ requestId, effortId: "high" }),
      ]) {
        try {
          await change();
          assert.fail(
            `expected ${state.suffix} model configuration change to be rejected`,
          );
        } catch (error) {
          assert.include(
            error instanceof Error ? error.message : String(error),
            "configuration is frozen",
            state.suffix,
          );
        }
      }
      assert.deepEqual(modelSelections, [], state.suffix);
    }
  });

  it("maps model configuration changes in editable idle states", async function () {
    for (const status of ["waiting_user", "failed_retriable"] as const) {
      const requestId = `run-runtime-idle-${status}`;
      const sessionId = `session-runtime-idle-${status}`;
      const modelSelections: string[] = [];
      const configSelections: string[] = [];
      upsertAcpSkillRun({
        requestId,
        status,
        sessionId,
        conversationState: "active",
        conversationRecoveryState: "connected",
        activePrompt: false,
        acpModeId: "code",
        acpModelId: "gpt-5@medium",
        acpReasoningEffort: "medium",
        acpRawModelId: "gpt-5@medium",
      });
      setAcpSkillRunRuntimeCatalog(requestId, {
        modeOptions: [{ id: "code", label: "Code" }],
        modelOptions: [
          { id: "gpt-5@medium", label: "GPT-5 Medium" },
          { id: "gpt-5@high", label: "GPT-5 High" },
          { id: "claude-4@default", label: "Claude 4 Default" },
          { id: "claude-4@high", label: "Claude 4 High" },
        ],
        reasoningEffortOptions: [
          { id: "default", label: "Default" },
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
        ],
        reasoningSource: "explicit",
      });
      registerAcpSkillRunController(requestId, {
        cancel: async () => undefined,
        setModel: async ({ sessionId: selectedSessionId, modelId }) => {
          modelSelections.push(`${selectedSessionId}:${modelId}`);
        },
        setConfigOption: async ({ category, value }) => {
          configSelections.push(`${category}:${value}`);
          return true;
        },
      });

      await setAcpSkillRunReasoningEffort({ requestId, effortId: "high" });
      assert.deepEqual(configSelections, ["thought_level:high"], status);
      assert.deepEqual(modelSelections, [], status);
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpReasoningEffort,
        "high",
        status,
      );
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpModelId,
        "gpt-5@medium",
        status,
      );

      await setAcpSkillRunModel({ requestId, modelId: "claude-4@high" });
      assert.deepEqual(modelSelections, [`${sessionId}:claude-4@high`], status);
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpModelId,
        "claude-4@high",
        status,
      );
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpReasoningEffort,
        "high",
        status,
      );
      assert.equal(
        getAcpSkillRunRecord(requestId)?.acpRawModelId,
        "claude-4@high",
        status,
      );
    }
  });

  it("rejects catalog-external runtime actions before controller transport", async function () {
    const requestId = "run-runtime-invalid-action";
    const transported: string[] = [];
    upsertAcpSkillRun({
      requestId,
      status: "waiting_user",
      sessionId: "session-runtime-invalid-action",
      conversationState: "active",
      conversationRecoveryState: "connected",
      activePrompt: false,
      acpModeId: "code",
      acpModelId: "model-a",
      acpRawModelId: "model-a",
      acpReasoningEffort: "low",
    });
    setAcpSkillRunRuntimeCatalog(requestId, {
      modeOptions: [{ id: "code", label: "Code" }],
      modelOptions: [{ id: "model-a", label: "Model A" }],
      displayModelOptions: [{ id: "model-a", label: "Model A" }],
      reasoningEffortOptions: [{ id: "low", label: "Low" }],
      reasoningSource: "explicit",
    });
    registerAcpSkillRunController(requestId, {
      cancel: async () => undefined,
      setMode: async ({ modeId }) => {
        transported.push(`mode:${modeId}`);
      },
      setModel: async ({ modelId }) => {
        transported.push(`model:${modelId}`);
      },
      setConfigOption: async ({ category, value }) => {
        transported.push(`${category}:${value}`);
        return true;
      },
    });

    for (const action of [
      () => setAcpSkillRunMode({ requestId, modeId: "plan" }),
      () => setAcpSkillRunModel({ requestId, modelId: "model-b" }),
      () => setAcpSkillRunReasoningEffort({ requestId, effortId: "high" }),
    ]) {
      let caught: unknown;
      try {
        await action();
      } catch (error) {
        caught = error;
      }
      assert.instanceOf(caught, Error);
    }
    assert.deepEqual(transported, []);
    const record = getAcpSkillRunRecord(requestId);
    assert.equal(record?.acpModeId, "code");
    assert.equal(record?.acpModelId, "model-a");
    assert.equal(record?.acpRawModelId, "model-a");
    assert.equal(record?.acpReasoningEffort, "low");
  });

  it("routes independent Skills reasoning through thought_level without folding plain models", async function () {
    const requestId = "run-runtime-independent-reasoning";
    const sessionId = "session-runtime-independent-reasoning";
    const modelSelections: string[] = [];
    const configSelections: string[] = [];
    upsertAcpSkillRun({
      requestId,
      status: "waiting_user",
      sessionId,
      conversationState: "active",
      conversationRecoveryState: "connected",
      activePrompt: false,
      acpModelId: "model-a",
      acpRawModelId: "model-a",
      acpReasoningEffort: "low",
    });
    setAcpSkillRunRuntimeCatalog(requestId, {
      modelOptions: [
        { id: "model-a", label: "Model A" },
        { id: "model-b", label: "Model B" },
      ],
      displayModelOptions: [
        { id: "model-a", label: "Model A" },
        { id: "model-b", label: "Model B" },
      ],
      reasoningEffortOptions: [
        { id: "low", label: "Low" },
        { id: "high", label: "High" },
      ],
      reasoningSource: "explicit",
    });
    registerAcpSkillRunController(requestId, {
      cancel: async () => undefined,
      setModel: async ({ modelId }) => {
        modelSelections.push(modelId);
      },
      setConfigOption: async ({ category, value }) => {
        configSelections.push(`${category}:${value}`);
        return true;
      },
    });

    await setAcpSkillRunModel({ requestId, modelId: "model-b" });
    assert.deepEqual(modelSelections, ["model-b"]);
    assert.equal(getAcpSkillRunRecord(requestId)?.acpModelId, "model-b");
    assert.equal(getAcpSkillRunRecord(requestId)?.acpReasoningEffort, "low");

    await setAcpSkillRunReasoningEffort({ requestId, effortId: "high" });
    assert.deepEqual(configSelections, ["thought_level:high"]);
    assert.equal(getAcpSkillRunRecord(requestId)?.acpModelId, "model-b");
    assert.equal(getAcpSkillRunRecord(requestId)?.acpReasoningEffort, "high");
  });

  it("exposes stored model and reasoning options on the idle connected Skills composer", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-composer-options",
      status: "waiting_user",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-composer-options",
      conversationState: "active",
      conversationRecoveryState: "connected",
      activePrompt: false,
      replyState: "idle",
      acpModelId: "gpt-5@medium",
      acpRawModelId: "gpt-5@medium",
      acpReasoningEffort: "medium",
    });
    setAcpSkillRunRuntimeCatalog("run-composer-options", {
      modeOptions: [{ id: "code", label: "Code" }],
      modelOptions: [
        { id: "gpt-5@medium", label: "GPT-5 Medium" },
        { id: "gpt-5@high", label: "GPT-5 High" },
      ],
      reasoningEffortOptions: [
        { id: "medium", label: "Medium" },
        { id: "high", label: "High" },
      ],
      reasoningSource: "explicit",
    });

    const regions = await readAcpSkillRunWorkspaceRegions({
      requestId: "run-composer-options",
      kinds: ["composer"],
    });

    const modeGroup = regions.composer?.runtimeOptions?.mode;
    const modelGroup = regions.composer?.runtimeOptions?.model;
    const reasoningGroup = regions.composer?.runtimeOptions?.reasoningEffort;
    assert.isTrue(modeGroup?.enabled);
    assert.isTrue(modelGroup?.enabled);
    assert.deepEqual(
      modelGroup?.options.map((entry) => entry.optionId),
      ["gpt-5@medium", "gpt-5@high"],
    );
    assert.equal(modelGroup?.selectedOptionId, "gpt-5@medium");
    assert.isTrue(reasoningGroup?.enabled);
    assert.deepEqual(
      reasoningGroup?.options.map((entry) => entry.optionId),
      ["medium", "high"],
    );
    assert.equal(reasoningGroup?.selectedOptionId, "medium");
  });

  it("keeps current runtime options visible while model configuration is frozen", async function () {
    const promptingStates = [
      {
        suffix: "active",
        status: "running" as const,
        activePrompt: true,
        replyState: "idle" as const,
      },
      {
        suffix: "submitted",
        status: "running" as const,
        activePrompt: false,
        replyState: "submitted" as const,
      },
      {
        suffix: "accepted",
        status: "running" as const,
        activePrompt: false,
        replyState: "accepted" as const,
      },
      {
        suffix: "queued",
        status: "queued" as const,
        activePrompt: false,
        replyState: "idle" as const,
      },
      {
        suffix: "preparing",
        status: "running" as const,
        activePrompt: false,
        replyState: "idle" as const,
      },
      {
        suffix: "repairing",
        status: "repairing" as const,
        activePrompt: false,
        replyState: "idle" as const,
      },
    ];

    for (const state of promptingStates) {
      resetAcpSkillRunsForTests();
      const requestId = `run-composer-options-${state.suffix}`;
      upsertAcpSkillRun({
        requestId,
        status: state.status,
        backendId: "backend-acp",
        backendType: "acp",
        sessionId: `session-composer-options-${state.suffix}`,
        conversationState: "active",
        conversationRecoveryState: "connected",
        activePrompt: state.activePrompt,
        replyState: state.replyState,
        acpModelId: "gpt-5@medium",
        acpRawModelId: "gpt-5@medium",
        acpReasoningEffort: "medium",
      });
      setAcpSkillRunRuntimeCatalog(requestId, {
        modeOptions: [{ id: "code", label: "Code" }],
        modelOptions: [
          { id: "gpt-5@medium", label: "GPT-5 Medium" },
          { id: "gpt-5@high", label: "GPT-5 High" },
        ],
        reasoningEffortOptions: [
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
        ],
        reasoningSource: "explicit",
      });

      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId,
        kinds: ["composer"],
      });
      const modeGroup = regions.composer?.runtimeOptions?.mode;
      const modelGroup = regions.composer?.runtimeOptions?.model;
      const reasoningGroup = regions.composer?.runtimeOptions?.reasoningEffort;

      assert.isTrue(modeGroup?.enabled, state.suffix);
      assert.isFalse(modelGroup?.enabled, state.suffix);
      assert.deepEqual(
        modelGroup?.options.map((entry) => entry.optionId),
        ["gpt-5@medium", "gpt-5@high"],
        state.suffix,
      );
      assert.equal(modelGroup?.selectedOptionId, "gpt-5@medium", state.suffix);
      assert.isFalse(reasoningGroup?.enabled, state.suffix);
      assert.deepEqual(
        reasoningGroup?.options.map((entry) => entry.optionId),
        ["medium", "high"],
        state.suffix,
      );
      assert.equal(reasoningGroup?.selectedOptionId, "medium", state.suffix);
    }
  });

  it("derives Skills runtime options from the session models when the backend cache is cold", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const adapter = createRuntimeModelAdapter({
      currentModelId: "gpt-5@medium",
      setModelCalls: [],
    });
    adapter.newSession = async () => ({
      sessionId: "session-cold-cache",
      models: {
        currentModelId: "gpt-5@medium",
        availableModels: [
          { modelId: "gpt-5@medium", name: "GPT-5 Medium" },
          { modelId: "gpt-5@high", name: "GPT-5 High" },
        ],
      },
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend: createBackend(),
      });

      const options = getAcpSkillRunRuntimeCatalog(result.requestId);
      assert.deepEqual(
        (options?.displayModelOptions || []).map((entry) => entry.id),
        ["gpt-5@medium", "gpt-5@high"],
      );
      assert.deepEqual(
        (options?.reasoningEffortOptions || []).map((entry) => entry.id),
        [],
      );
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(record?.acpModelId, "gpt-5@medium");
      assert.equal(record?.acpRawModelId, "gpt-5@medium");
      assert.isUndefined(record?.acpReasoningEffort);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not invent a Skills current selection from the first handshake option", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const setModelCalls: string[] = [];
    const adapter = createRuntimeModelAdapter({
      currentModelId: "",
      setModelCalls,
    });
    adapter.newSession = async () => ({
      sessionId: "session-without-current",
      models: {
        currentModelId: "",
        availableModels: [
          { modelId: "gpt-5@medium", name: "GPT-5 Medium" },
          { modelId: "gpt-5@high", name: "GPT-5 High" },
        ],
      },
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend: createBackend(),
      });

      assert.deepEqual(setModelCalls, []);
      const record = getAcpSkillRunRecord(result.requestId);
      assert.isUndefined(record?.acpModelId);
      assert.isUndefined(record?.acpRawModelId);
      assert.isUndefined(record?.acpReasoningEffort);
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: result.requestId,
        kinds: ["composer"],
      });
      assert.isNull(
        regions.composer?.runtimeOptions?.model.selectedOptionId || null,
      );
      assert.isNull(
        regions.composer?.runtimeOptions?.reasoningEffort.selectedOptionId ||
          null,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("initializes Skills selection from a real handshake current missing from its catalog", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const setModelCalls: string[] = [];
    const adapter = createRuntimeModelAdapter({
      currentModelId: "gpt-5@high",
      setModelCalls,
    });
    adapter.newSession = async () => ({
      sessionId: "session-current-outside-catalog",
      models: {
        currentModelId: "gpt-5@high",
        availableModels: [{ modelId: "gpt-5@medium", name: "GPT-5 Medium" }],
      },
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend: createBackend(),
      });

      assert.deepEqual(setModelCalls, []);
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(record?.acpModelId, "gpt-5@high");
      assert.equal(record?.acpRawModelId, "gpt-5@high");
      assert.isUndefined(record?.acpReasoningEffort);
      assert.deepEqual(
        (
          getAcpSkillRunRuntimeCatalog(result.requestId)?.modelOptions || []
        ).map((entry) => entry.id),
        ["gpt-5@medium", "gpt-5@high"],
      );
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: result.requestId,
        kinds: ["composer"],
      });
      assert.equal(
        regions.composer?.runtimeOptions?.model.selectedOptionId,
        "gpt-5@high",
      );
      assert.isNull(
        regions.composer?.runtimeOptions?.reasoningEffort.selectedOptionId ||
          null,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("derives Skills runtime options from session config options when the backend cache is cold", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const adapter = createRuntimeModelAdapter({
      currentModelId: "",
      setModelCalls: [],
    });
    adapter.newSession = async () => ({
      sessionId: "session-config-options",
      configOptions: [
        {
          id: "mode",
          name: "Mode",
          type: "select",
          currentValue: "code",
          options: [
            { value: "code", name: "Code" },
            { value: "plan", name: "Plan" },
          ],
        },
        {
          id: "model",
          name: "Model",
          type: "select",
          currentValue: "gpt-5@high",
          options: [
            { value: "gpt-5@medium", name: "GPT-5 Medium" },
            { value: "gpt-5@high", name: "GPT-5 High" },
          ],
        },
      ],
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend: createBackend(),
      });

      const options = getAcpSkillRunRuntimeCatalog(result.requestId);
      assert.deepEqual(
        (options?.modeOptions || []).map((entry) => entry.id),
        ["code", "plan"],
      );
      assert.deepEqual(
        (options?.displayModelOptions || []).map((entry) => entry.id),
        ["gpt-5@medium", "gpt-5@high"],
      );
      assert.deepEqual(
        (options?.reasoningEffortOptions || []).map((entry) => entry.id),
        [],
      );
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(record?.acpModeId, "code");
      assert.equal(record?.acpModelId, "gpt-5@high");
      assert.equal(record?.acpRawModelId, "gpt-5@high");
      assert.isUndefined(record?.acpReasoningEffort);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps submitted Skills runtime selections authoritative over live session defaults", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    const setModelCalls: string[] = [];
    const adapter = createRuntimeModelAdapter({
      currentModelId: "gpt-5@high",
      setModelCalls,
    });
    adapter.newSession = async () => ({
      sessionId: "session-live-current",
      models: {
        currentModelId: "gpt-5@high",
        availableModels: [
          { modelId: "gpt-5@medium", name: "GPT-5 Medium" },
          { modelId: "gpt-5@high", name: "GPT-5 High" },
          { modelId: "claude-4@medium", name: "Claude 4 Medium" },
          { modelId: "claude-4@high", name: "Claude 4 High" },
        ],
      },
    });
    const backend = createBackend({
      acp: {
        runtimeOptionsCache: {
          refreshedAt: "2026-07-20T00:00:00.000Z",
          modes: [],
          currentModeId: "",
          rawModels: [
            { id: "gpt-5@medium", label: "GPT-5 Medium" },
            { id: "gpt-5@high", label: "GPT-5 High" },
            { id: "claude-4@medium", label: "Claude 4 Medium" },
            { id: "claude-4@high", label: "Claude 4 High" },
          ],
          currentRawModelId: "gpt-5@high",
        },
      },
    });
    try {
      const result = await runDemoAcpSkill({
        root,
        entry,
        adapter,
        backend,
        providerOptions: {
          acpModelId: "claude-4@medium",
        },
      });
      const options = getAcpSkillRunRuntimeCatalog(result.requestId);
      assert.deepEqual(
        (options?.displayModelOptions || []).map((entry) => entry.id),
        ["gpt-5@medium", "gpt-5@high", "claude-4@medium", "claude-4@high"],
      );
      assert.deepEqual(setModelCalls, ["claude-4@medium"]);
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(record?.acpModelId, "claude-4@medium");
      assert.equal(record?.acpRawModelId, "claude-4@medium");
      assert.isUndefined(record?.acpReasoningEffort);
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: result.requestId,
        kinds: ["composer"],
      });
      assert.equal(
        regions.composer?.runtimeOptions?.model.selectedOptionId,
        "claude-4@medium",
      );
      assert.isNull(
        regions.composer?.runtimeOptions?.reasoningEffort.selectedOptionId ||
          null,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("restores persisted Skills runtime selections instead of resume defaults", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "runtime-recovery",
    });
    const setModelCalls: string[] = [];
    const configSelections: string[] = [];
    const adapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({
        sessionId,
        models: {
          currentModelId: "gpt-5@high",
          availableModels: [
            { modelId: "gpt-5@medium", name: "GPT-5 Medium" },
            { modelId: "gpt-5@high", name: "GPT-5 High" },
          ],
        },
      }),
      prompt: async () => ({ stopReason: "end_turn" }),
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async ({ modelId }) => {
        setModelCalls.push(modelId);
      },
      setConfigOption: async ({ category, value }) => {
        configSelections.push(`${category}:${value}`);
        return true;
      },
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: "backend-acp",
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-runtime-recovery",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        providerOptions: { acpModelId: "gpt-5@medium" },
        acpModelId: "gpt-5@medium",
        acpRawModelId: "gpt-5@medium",
        pendingInteraction: {
          message: "Need user input.",
          uiHints: { prompt: "Reply" },
          candidateText: '{"__SKILL_DONE__":false}',
        },
      });

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "connect",
        dependencies: {
          createAdapter: async () => adapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });

      assert.deepEqual(setModelCalls, ["gpt-5@medium"]);
      assert.deepEqual(configSelections, []);
      const record = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(record?.acpModelId, "gpt-5@medium");
      assert.equal(record?.acpRawModelId, "gpt-5@medium");
      assert.isUndefined(record?.acpReasoningEffort);
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: workspace.requestId,
        kinds: ["composer"],
      });
      assert.equal(
        regions.composer?.runtimeOptions?.model.selectedOptionId,
        "gpt-5@medium",
      );
      assert.isNull(
        regions.composer?.runtimeOptions?.reasoningEffort.selectedOptionId ||
          null,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("marks tool updates with output payload as completed when ACP omits status", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-tool-output",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
      });
      recordAcpSkillRunSessionUpdate("run-tool-output", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "Run command",
          status: "pending",
          input: { command: "echo ok" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-tool-output", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          output: { ok: true },
        },
      } as any);

      const tool = (await readRunTranscriptItems("run-tool-output")).find(
        (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
      );
      assert.equal(tool?.kind, "tool_call");
      if (tool?.kind === "tool_call") {
        assert.equal(tool.state, "completed");
        assert.include(tool.resultSummary || "", "ok");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("projects ACP Skills tool display fields through the shared contract", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-tool-display",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
      });
      recordAcpSkillRunSessionUpdate("run-tool-display", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          name: "read_file",
          title: "Reading configuration",
          kind: "read",
          status: "pending",
          rawInput: { path: "config.json", limit: 20 },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-tool-display", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          status: "completed",
          content: [
            {
              type: "content",
              content: { type: "text", text: "Finished" },
            },
          ],
        },
      } as any);

      const tool = (await readRunTranscriptItems("run-tool-display")).find(
        (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
      );
      assert.equal(tool?.kind, "tool_call");
      if (tool?.kind === "tool_call") {
        assert.equal(tool.toolName, "read_file");
        assert.equal(tool.title, "Reading configuration");
        assert.equal(tool.toolKind, "read");
        assert.equal(tool.inputSummary, '{"path":"config.json","limit":20}');
        assert.equal(tool.resultSummary, "Finished");
        assert.equal(tool.summary, undefined);
        assert.equal(tool.state, "completed");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps panel snapshot selection reads from mutating the globally selected ACP skill run", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-selected-original",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      taskName: "Original run",
    });
    upsertAcpSkillRun({
      requestId: "run-readonly-target",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      taskName: "Readonly target",
    });
    await selectAcpSkillRun("run-selected-original");

    const targetSnapshot = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: "run-readonly-target",
    });
    assert.equal(targetSnapshot.selectedRun?.requestId, "run-readonly-target");
    assert.equal(
      buildAcpSkillRunPanelSnapshot({}).selectedRun?.requestId,
      "run-selected-original",
    );
  });

  it("keeps pending ACP Skills workspace changes partitioned by request id", function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-owner-a",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
    });
    upsertAcpSkillRun({
      requestId: "run-owner-b",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
    });
    const changes: AcpSkillRunWorkspaceChange[] = [];
    const unsubscribe = subscribeAcpSkillRunWorkspaceChanges((change) => {
      changes.push(change);
    });
    try {
      const cases = [
        {
          label: "workspace activity",
          trigger() {
            upsertAcpSkillRun({
              requestId: "run-owner-b",
              event: {
                stage: "workspace-activity",
                message: "result/output.json",
                level: "info",
                details: { relativePath: "result/output.json" },
              },
            });
          },
        },
        {
          label: "permission request",
          trigger() {
            setAcpSkillRunPermissionRequest("run-owner-b", {
              requestId: "permission-owner-b",
              sessionId: "session-b",
              toolCallId: "tool-owner-b",
              toolTitle: "Background tool",
              requestedAt: "2026-07-20T00:00:00.000Z",
              options: [],
              resolve() {},
            });
          },
        },
      ];
      for (const [index, testCase] of cases.entries()) {
        changes.length = 0;
        recordAcpSkillRunSessionUpdate("run-owner-a", {
          sessionId: "session-a",
          update: {
            sessionUpdate: "usage_update",
            used: 10 + index,
            size: 100,
          },
        } as any);
        testCase.trigger();

        assert.deepEqual(
          changes.map((change) => change.requestIds),
          [["run-owner-a"], ["run-owner-b"]],
          testCase.label,
        );
        assert.isUndefined(changes[0]?.transcriptEvents, testCase.label);
        assert.isNotEmpty(changes[1]?.transcriptEvents || [], testCase.label);
      }
    } finally {
      unsubscribe();
    }
  });

  it("surfaces workspace activity as visible status while ACP prompt is active", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-workspace-activity",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
        event: {
          stage: "workspace-activity",
          message:
            "Workspace file updated while agent is working: digest_payload.json",
          level: "info",
          details: {
            path: "D:/runtime/acp/skill-runs/run-1/result/digest_payload.json",
            relativePath: "result/digest_payload.json",
          },
        },
      });

      const statusItem = (
        await readRunTranscriptItems("run-workspace-activity")
      ).find(
        (item) => item.kind === "status" && item.label === "workspace-activity",
      );
      assert.equal(statusItem?.kind, "status");
      if (statusItem?.kind === "status") {
        assert.equal(
          (statusItem as any).details?.relativePath,
          "result/digest_payload.json",
        );
        assert.equal(statusItem.text, "result/digest_payload.json");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps assistant streaming message contiguous around workspace activity", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stream-workspace-activity",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-stream-workspace-activity", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "first " },
        },
      } as any);
      upsertAcpSkillRun({
        requestId: "run-stream-workspace-activity",
        event: {
          stage: "workspace-activity",
          message: "result/output.json",
          level: "info",
          details: { relativePath: "result/output.json" },
        },
      });
      recordAcpSkillRunSessionUpdate("run-stream-workspace-activity", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "second" },
        },
      } as any);

      const transcript = await readRunTranscriptItems(
        "run-stream-workspace-activity",
      );
      const assistantMessages = transcript.filter(
        (item) => item.kind === "message" && item.role === "assistant",
      );
      assert.lengthOf(assistantMessages, 1);
      assert.equal(assistantMessages[0].text, "first second");
      assert.isTrue(
        transcript.some(
          (item) =>
            item.kind === "status" && item.label === "workspace-activity",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps run updatedAt stable while appending streaming text chunks", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stream-updated-at-stable",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
        updatedAt: "2026-06-18T00:00:00.000Z",
      });
      recordAcpSkillRunSessionUpdate("run-stream-updated-at-stable", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "first " },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-updated-at-stable", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "second" },
        },
      } as any);

      const run = getAcpSkillRunRecord("run-stream-updated-at-stable");
      assert.equal(run?.updatedAt, "2026-06-18T00:00:00.000Z");
      const assistantMessages = (
        await readRunTranscriptItems("run-stream-updated-at-stable")
      ).filter((item) => item.kind === "message" && item.role === "assistant");
      assert.lengthOf(assistantMessages, 1);
      assert.equal(assistantMessages[0].text, "first second");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("coalesces ACP Skills assistant message chunks across tool_call_update side-channels", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stream-tool-update-side-channel",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-stream-tool-update-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "I'll read the batch file" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-tool-update-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          title: "Read",
          status: "completed",
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-tool-update-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          title: "Read",
          status: "completed",
          output: "done",
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-tool-update-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: " first." },
        },
      } as any);

      const transcript = await readRunTranscriptItems(
        "run-stream-tool-update-side-channel",
      );
      const assistantMessages = transcript.filter(
        (item) => item.kind === "message" && item.role === "assistant",
      );
      assert.lengthOf(assistantMessages, 1);
      assert.equal(
        assistantMessages[0].text,
        "I'll read the batch file first.",
      );
      assert.isTrue(
        transcript.some(
          (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps tool calls as assistant streaming message boundaries around workspace activity", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stream-tool-boundary",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-stream-tool-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "first thinking" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-tool-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "Edit file",
          status: "pending",
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-tool-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "second " },
        },
      } as any);
      upsertAcpSkillRun({
        requestId: "run-stream-tool-boundary",
        event: {
          stage: "workspace-activity",
          message: "runtime/file.json",
          level: "info",
          details: { relativePath: "runtime/file.json" },
        },
      });
      recordAcpSkillRunSessionUpdate("run-stream-tool-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "thinking" },
        },
      } as any);

      const transcript = await readRunTranscriptItems(
        "run-stream-tool-boundary",
      );
      const assistantMessages = transcript.filter(
        (item) => item.kind === "message" && item.role === "assistant",
      );
      assert.lengthOf(assistantMessages, 2);
      assert.equal(assistantMessages[0].text, "first thinking");
      assert.equal(assistantMessages[0].state, "complete");
      assert.equal(assistantMessages[1].text, "second thinking");
      assert.isTrue(
        transcript.some(
          (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
        ),
      );
      assert.isTrue(
        transcript.some(
          (item) =>
            item.kind === "status" && item.label === "workspace-activity",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not coalesce ACP Skills assistant chunks across a user turn", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stream-user-boundary",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp"),
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-stream-user-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "First assistant region." },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-user-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "user_message_chunk",
          content: { type: "text", text: "User turn." },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-stream-user-boundary", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Second assistant region." },
        },
      } as any);

      const assistantMessages = (
        await readRunTranscriptItems("run-stream-user-boundary")
      ).filter((item) => item.kind === "message" && item.role === "assistant");
      assert.lengthOf(assistantMessages, 2);
      assert.deepEqual(
        assistantMessages.map((item) => item.text),
        ["First assistant region.", "Second assistant region."],
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps low-signal ACP skill success events out of transcript", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      for (const stage of [
        "acp-session-created",
        "acp-prompt-finished",
        "output-validation-succeeded",
        "recovered-output-validation-succeeded",
        "repair-validation-succeeded",
      ]) {
        upsertAcpSkillRun({
          requestId: "run-noise",
          status: "running",
          backendId: "backend-acp",
          backendType: "acp",
          workspaceDir: root,
          runtimeDir: path.join(root, ".acp"),
          event: {
            stage,
            message: `${stage} message`,
            level: "info",
          },
        });
      }
      const transcript = await readRunTranscriptItems("run-noise");
      assert.isFalse(
        transcript.some(
          (item: any) =>
            item.kind === "status" &&
            [
              "acp-session-created",
              "acp-prompt-finished",
              "output-validation-succeeded",
              "recovered-output-validation-succeeded",
              "repair-validation-succeeded",
            ].includes(item.label),
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps ACP Skills run lists metadata-only while selected snapshots carry transcript items", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-lightweight-list-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-a"),
        workflowLabel: "Workflow A",
        taskName: "Task A",
        event: {
          stage: "created",
          message: "Created run A.",
          level: "info",
        },
      });
      recordAcpSkillRunSessionUpdate("run-lightweight-list-a", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Thinking A" },
        },
      } as any);
      upsertAcpSkillRun({
        requestId: "run-lightweight-list-b",
        status: "failed",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-b"),
        workflowLabel: "Workflow B",
        taskName: "Task B",
        event: {
          stage: "failed",
          message: "Failed run B.",
          level: "error",
        },
      });

      const snapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-lightweight-list-a",
      });
      assert.equal(snapshot.selectedRun?.requestId, "run-lightweight-list-a");
      assert.isAtLeast(snapshot.selectedRun?.events.length || 0, 1);
      assert.notProperty(snapshot.selectedRun as any, "transcriptItems");
      assert.isArray(snapshot.transcriptRegion.page?.items);
      assert.notProperty(snapshot.selectedRun as any, "outputRevisions");
      const transcript = await readRunTranscriptItems("run-lightweight-list-a");
      assert.isAtLeast(transcript.length, 1);
      const listed = snapshot.runs.find(
        (run) => run.requestId === "run-lightweight-list-a",
      ) as any;
      assert.equal(listed.workflowLabel, "Workflow A");
      assert.equal(listed.taskName, "Task A");
      assert.notProperty(listed, "transcriptItems");
      assert.notProperty(listed, "events");
      assert.notProperty(listed, "outputRevisions");
      assert.notProperty(listed, "resultJson");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("serves prompt-active selected snapshots from memory while JSONL persistence is blocked", async function () {
    const root = await mkTempRoot();
    const runtimeDir = path.join(root, ".acp");
    const blockedIndexPath = path.normalize(
      path.join(runtimeDir, "transcript.index.json"),
    );
    const blockedWriteStarted = createDeferred<void>();
    const releaseBlockedWrite = createDeferred<void>();
    const previousIOUtils = redefineGlobalProperty("IOUtils", {
      writeUTF8: async (targetPath: string, content: string) => {
        if (path.normalize(targetPath) === blockedIndexPath) {
          blockedWriteStarted.resolve();
          await releaseBlockedWrite.promise;
        }
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, content, "utf8");
      },
    });
    let blockedFlush: Promise<void> | null = null;
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-live-mirror",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-live-mirror", {
        sessionId: "session-live",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Mirror text" },
        },
      } as any);
      blockedFlush = flushAcpSkillRunRuntimeFileWritesForTests();
      await blockedWriteStarted.promise;

      const snapshot = await Promise.race([
        prepareAcpSkillRunPanelSnapshot({
          selectedRequestId: "run-live-mirror",
        }),
        delay(250).then(() => "timeout" as const),
      ]);
      if (snapshot === "timeout") {
        throw new Error(
          "Prompt-active transcript snapshot waited for JSONL persistence.",
        );
      }

      assert.equal(snapshot.selectedRun?.requestId, "run-live-mirror");
      assert.isTrue(
        (snapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("Mirror text"),
        ),
      );
      const diagnostics =
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-live-mirror");
      assert.isTrue(diagnostics.mirrorLoaded);
    } finally {
      releaseBlockedWrite.resolve();
      await blockedFlush;
      restoreGlobalProperty("IOUtils", previousIOUtils);
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps lifecycle-open non-foreground transcript mirrors after prompt stop", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-release-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-release-a", {
        sessionId: "session-a",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "persisted transcript" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      assert.isTrue(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-release-a")
          .mirrorLoaded,
      );

      upsertAcpSkillRun({
        requestId: "run-release-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-release-b");
      upsertAcpSkillRun({
        requestId: "run-release-a",
        activePrompt: false,
        applyResultState: "pending",
      });

      const retained =
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-release-a");
      assert.isTrue(retained.mirrorLoaded);
      assert.isAtLeast(retained.itemCount, 1);

      await selectAcpSkillRun("run-release-a");
      const snapshot = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-release-a",
      });

      assert.equal(snapshot.selectedRun?.requestId, "run-release-a");
      assert.isTrue(
        (snapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("persisted transcript"),
        ),
      );
      const hydrated =
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-release-a");
      assert.isTrue(hydrated.mirrorLoaded);
      assert.isAtLeast(hydrated.itemCount, 1);
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("releases lifecycle-settled non-foreground transcript mirrors and hydrates in the background when selected again", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-release-settled-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-release-settled-a", {
        sessionId: "session-a",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "persisted transcript" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-release-settled-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-release-settled-b");
      upsertAcpSkillRun({
        requestId: "run-release-settled-a",
        status: "succeeded",
        activePrompt: false,
      });

      const released = getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
        "run-release-settled-a",
      );
      assert.isFalse(released.mirrorLoaded);
      assert.equal(released.itemCount, 0);
      assert.isTrue(released.needsHydrate);

      upsertAcpSkillRun({
        requestId: "run-release-settled-a",
        event: {
          stage: "apply-pending",
          message: "Apply is settling.",
          level: "info",
        },
      });
      const afterEvent = getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
        "run-release-settled-a",
      );
      assert.isFalse(afterEvent.mirrorLoaded);
      assert.isTrue(afterEvent.needsHydrate);

      await selectAcpSkillRun("run-release-settled-a");
      const readySnapshot = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-release-settled-a",
      });
      assert.equal(
        readySnapshot.selectedRun?.requestId,
        "run-release-settled-a",
      );
      assert.equal(readySnapshot.transcriptRegion.status, "ready");
      assert.isTrue(
        (readySnapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("persisted transcript"),
        ),
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps lifecycle-open transcript mirror before appending recovered reply transcript", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-recover-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-recover-a", {
        sessionId: "session-recover",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "old transcript " },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-recover-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-recover-b");
      upsertAcpSkillRun({
        requestId: "run-recover-a",
        activePrompt: false,
        applyResultState: "pending",
      });
      assert.isTrue(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-recover-a")
          .mirrorLoaded,
      );

      upsertAcpSkillRun({
        requestId: "run-recover-a",
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-recover-a", {
        sessionId: "session-recover",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "new transcript" },
        },
      } as any);

      const snapshot = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-recover-a",
      });
      assert.isTrue(
        (snapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("old transcript new transcript"),
        ),
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("returns a selected completed run transcript page before full cold mirror hydrate completes", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-partial-complete-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-partial-complete-a", {
        sessionId: "session-partial",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "old persisted " },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();

      upsertAcpSkillRun({
        requestId: "run-partial-complete-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-partial-complete-b");
      upsertAcpSkillRun({
        requestId: "run-partial-complete-a",
        status: "succeeded",
        activePrompt: false,
      });
      assert.isFalse(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
          "run-partial-complete-a",
        ).mirrorLoaded,
      );

      upsertAcpSkillRun({
        requestId: "run-partial-complete-a",
        status: "succeeded",
        activePrompt: false,
      });
      await selectAcpSkillRun("run-partial-complete-a");
      assert.isUndefined(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
          "run-partial-complete-a",
        ).hydrateState,
      );

      const loadingSnapshot = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-partial-complete-a",
        transcriptReadMode: "loading-first",
      });
      assert.equal(
        loadingSnapshot.selectedRun?.requestId,
        "run-partial-complete-a",
      );
      assert.equal(loadingSnapshot.transcriptRegion.status, "loading");
      assert.isNull(loadingSnapshot.transcriptRegion.page);
      assert.isUndefined(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
          "run-partial-complete-a",
        ).hydrateState,
      );

      const snapshot = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-partial-complete-a",
        transcriptReadMode: "page-first",
      });
      assert.equal(snapshot.transcriptRegion.status, "ready");
      assert.isTrue(
        (snapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("old persisted"),
        ),
      );
      const warmed = getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
        "run-partial-complete-a",
      );
      assert.isAtMost(warmed.coldMirrorCacheSize, 10);
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("reads ACP Skills transcript page items with many indexed event ranges", async function () {
    const root = await mkTempRoot();
    const runtimeDir = path.join(root, ".acp");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-indexed-ranges",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-indexed-ranges", {
        sessionId: "session-indexed-ranges",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "start" },
        },
      } as any);
      for (let index = 0; index < 40; index += 1) {
        recordAcpSkillRunSessionUpdate("run-indexed-ranges", {
          sessionId: "session-indexed-ranges",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: ` chunk-${index}` },
          },
        } as any);
      }
      await flushAcpSkillRunRuntimeFileWritesForTests();

      const page = await readAcpSkillRunTranscriptPage({
        runtimeDir,
        cursor: 0,
        limit: 1,
      });

      assert.equal(page.items.length, 1);
      const item = page.items[0];
      assert.equal(item.kind, "message");
      assert.include(String((item as any).text || ""), "start chunk-0");
      assert.include(String((item as any).text || ""), "chunk-39");
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps ACP Skills live transcript mirrors pinned while cold mirrors use a 10 slot LRU", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-lru-live",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-live"),
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-lru-live", {
        sessionId: "session-lru-live",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "live mirror" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();

      for (let index = 0; index < 11; index += 1) {
        const requestId = `run-lru-cold-${index}`;
        upsertAcpSkillRun({
          requestId,
          status: "running",
          backendId: "backend-acp",
          backendType: "acp",
          workspaceDir: root,
          runtimeDir: path.join(root, `.acp-cold-${index}`),
          activePrompt: true,
        });
        recordAcpSkillRunSessionUpdate(requestId, {
          sessionId: `session-lru-cold-${index}`,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: `cold mirror ${index}` },
          },
        } as any);
        await flushAcpSkillRunRuntimeFileWritesForTests();
        upsertAcpSkillRun({
          requestId,
          status: "succeeded",
          activePrompt: false,
        });
        await hydrateAcpSkillRunTranscriptMirror(requestId);
      }

      assert.isTrue(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-lru-live")
          .mirrorLoaded,
      );
      assert.isFalse(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-lru-cold-0")
          .mirrorLoaded,
      );
      assert.isTrue(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-lru-cold-10")
          .mirrorLoaded,
      );
      assert.equal(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-lru-cold-10")
          .coldMirrorCacheSize,
        10,
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("emits a request-scoped transcript change when direct hydrate settles", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    const changes: any[] = [];
    let unsubscribe = () => undefined;
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-direct-hydrate-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-direct-hydrate-a", {
        sessionId: "session-direct-hydrate",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "direct hydrate transcript" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-direct-hydrate-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-direct-hydrate-b");
      upsertAcpSkillRun({
        requestId: "run-direct-hydrate-a",
        status: "succeeded",
        activePrompt: false,
      });
      assert.isFalse(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
          "run-direct-hydrate-a",
        ).mirrorLoaded,
      );

      unsubscribe = subscribeAcpSkillRunSnapshots((change) => {
        changes.push(change);
      });
      const page = await hydrateAcpSkillRunTranscriptMirror(
        "run-direct-hydrate-a",
      );

      assert.isTrue(
        (page?.items || []).some(
          (item) =>
            item.kind === "message" &&
            String(item.text || "").includes("direct hydrate transcript"),
        ),
      );
      assert.isTrue(
        changes.some(
          (change) =>
            (change?.requestIds || []).includes("run-direct-hydrate-a") &&
            (change?.kinds || []).includes("transcript"),
        ),
      );
    } finally {
      unsubscribe();
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps hydrate completion notification owned by the original hydrate promise", async function () {
    const root = await mkTempRoot();
    const runtimeA = path.join(root, ".acp-a");
    const runtimeB = path.join(root, ".acp-b");
    const changes: any[] = [];
    let unsubscribe = () => undefined;
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-coalesced-hydrate-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeA,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-coalesced-hydrate-a", {
        sessionId: "session-coalesced-hydrate",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "coalesced hydrate transcript" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-coalesced-hydrate-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: runtimeB,
        activePrompt: true,
      });
      await selectAcpSkillRun("run-coalesced-hydrate-b");
      upsertAcpSkillRun({
        requestId: "run-coalesced-hydrate-a",
        status: "succeeded",
        activePrompt: false,
      });

      unsubscribe = subscribeAcpSkillRunSnapshots((change) => {
        changes.push(change);
      });
      const first = hydrateAcpSkillRunTranscriptMirror(
        "run-coalesced-hydrate-a",
      );
      const prepared = await prepareAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-coalesced-hydrate-a",
      });
      const second = hydrateAcpSkillRunTranscriptMirror(
        "run-coalesced-hydrate-a",
      );
      await Promise.all([first, second]);
      const snapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-coalesced-hydrate-a",
      });

      assert.equal(prepared.selectedRun?.requestId, "run-coalesced-hydrate-a");
      assert.equal(snapshot.transcriptRegion.status, "ready");
      assert.isTrue(
        (snapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("coalesced hydrate transcript"),
        ),
      );
      assert.isTrue(
        changes.some(
          (change) =>
            (change?.requestIds || []).includes("run-coalesced-hydrate-a") &&
            (change?.kinds || []).includes("transcript"),
        ),
      );
    } finally {
      unsubscribe();
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("materializes the implicit ACP Skills selection before transcript hydrate settles", async function () {
    const root = await mkTempRoot();
    const runtimeDir = path.join(root, ".acp");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-implicit-selection",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir,
        activePrompt: true,
      });
      recordAcpSkillRunSessionUpdate("run-implicit-selection", {
        sessionId: "session-implicit",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "implicit persisted transcript" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-implicit-selection",
        status: "succeeded",
        activePrompt: false,
      });
      await selectAcpSkillRun("");

      assert.equal(getSelectedAcpSkillRunRequestId(), "");
      assert.isFalse(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests(
          "run-implicit-selection",
        ).mirrorLoaded,
      );

      const readySnapshot = await prepareAcpSkillRunPanelSnapshot();
      assert.equal(
        readySnapshot.selectedRun?.requestId,
        "run-implicit-selection",
      );
      assert.equal(getSelectedAcpSkillRunRequestId(), "run-implicit-selection");
      assert.equal(readySnapshot.transcriptRegion.status, "ready");
      assert.equal(
        readySnapshot.transcriptRegion.page?.pageKey,
        "run-implicit-selection\ntail:80",
      );
      assert.isTrue(
        (readySnapshot.transcriptRegion.page?.items || []).some(
          (item) =>
            item.itemKind === "message" &&
            String(item.text || "").includes("implicit persisted transcript"),
        ),
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("restores an implicit ACP Skills selection through the production workspace surface", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-workspace-implicit-a",
        status: "succeeded",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-a"),
        activePrompt: false,
      });
      upsertAcpSkillRun({
        requestId: "run-workspace-implicit-b",
        status: "succeeded",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-b"),
        activePrompt: false,
      });
      await selectAcpSkillRun("");

      assert.equal(getSelectedAcpSkillRunRequestId(), "");

      assert.equal(
        ACP_SKILLS_WORKSPACE_ADAPTER.selectedOwner()?.requestId,
        "run-workspace-implicit-b",
      );
      assert.equal(
        getSelectedAcpSkillRunRequestId(),
        "run-workspace-implicit-b",
      );

      const navigation =
        await ACP_SKILLS_WORKSPACE_ADAPTER.readOwnerNavigation();
      assert.equal(
        navigation.selectedOwner?.requestId,
        "run-workspace-implicit-b",
      );

      await selectAcpSkillRun("run-workspace-implicit-a");
      assert.equal(
        ACP_SKILLS_WORKSPACE_ADAPTER.selectedOwner()?.requestId,
        "run-workspace-implicit-a",
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("projects boundary-mode visibility on cold ACP Skills transcript store reads", async function () {
    const root = await mkTempRoot();
    const runtimeDir = path.join(root, ".acp");
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-cold-boundary",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir,
        activePrompt: true,
      });
      appendAcpSkillRunUserReply({
        requestId: "run-cold-boundary",
        message: "visible user turn",
      });
      recordAcpSkillRunSessionUpdate("run-cold-boundary", {
        sessionId: "session-cold-boundary",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "in-flight assistant draft" },
        },
      } as any);
      await flushAcpSkillRunRuntimeFileWritesForTests();
      upsertAcpSkillRun({
        requestId: "run-cold-boundary",
        status: "succeeded",
        activePrompt: false,
      });
      await selectAcpSkillRun("");
      assert.isFalse(
        getAcpSkillRunTranscriptMirrorDiagnosticsForTests("run-cold-boundary")
          .mirrorLoaded,
      );

      setAssistantStreamingRenderEnabled(false);
      const boundaryRegion = await readAcpSkillRunTranscriptRegion({
        requestId: "run-cold-boundary",
        transcriptReadMode: "page-first",
      });
      assert.equal(boundaryRegion.status, "ready");
      assert.equal(boundaryRegion.page?.totalVisibleItemCount, 1);
      assert.isFalse(
        (boundaryRegion.page?.items || []).some((item) =>
          String((item as any).text || "").includes(
            "in-flight assistant draft",
          ),
        ),
      );

      setAssistantStreamingRenderEnabled(true);
      const liveRegion = await readAcpSkillRunTranscriptRegion({
        requestId: "run-cold-boundary",
        transcriptReadMode: "page-first",
      });
      assert.equal(liveRegion.page?.totalVisibleItemCount, 2);
      assert.isTrue(
        (liveRegion.page?.items || []).some((item) =>
          String((item as any).text || "").includes(
            "in-flight assistant draft",
          ),
        ),
      );
    } finally {
      setAssistantStreamingRenderEnabled(true);
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not use a stale transcript page request for another selected run", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    try {
      upsertAcpSkillRun({
        requestId: "run-stale-page-a",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-a"),
        activePrompt: true,
      });
      appendAcpSkillRunUserReply({
        requestId: "run-stale-page-a",
        message: "stale page transcript A",
      });
      upsertAcpSkillRun({
        requestId: "run-stale-page-b",
        status: "running",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir: root,
        runtimeDir: path.join(root, ".acp-b"),
        activePrompt: true,
      });
      appendAcpSkillRunUserReply({
        requestId: "run-stale-page-b",
        message: "current transcript B",
      });
      await selectAcpSkillRun("run-stale-page-b");

      const snapshot = await prepareAcpSkillRunPanelSnapshot({
        transcriptPage: {
          requestId: "run-stale-page-a",
          cursor: 0,
          limit: 80,
        },
      });

      assert.equal(snapshot.selectedRun?.requestId, "run-stale-page-b");
      assert.equal(getSelectedAcpSkillRunRequestId(), "run-stale-page-b");
      assert.notEqual(
        snapshot.transcriptRegion.page?.pageKey,
        "run-stale-page-a",
      );
      assert.isFalse(
        (snapshot.transcriptRegion.page?.items || []).some((item) =>
          String((item as any).text || "").includes("stale page transcript A"),
        ),
      );
    } finally {
      resetAcpSkillRunsForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("streams ACP skill text updates naturally without dropping transcript data", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-coalesced-updates",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
    });
    let notifications = 0;
    const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
      notifications += 1;
    });
    try {
      recordAcpSkillRunSessionUpdate("run-coalesced-updates", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "A" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-coalesced-updates", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "B" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-coalesced-updates", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "C" },
        },
      } as any);
      assert.equal(notifications, 3);
      const transcript = await readRunTranscriptItems("run-coalesced-updates");
      const thought = transcript.find((item) => item.kind === "thought");
      assert.equal(thought?.kind, "thought");
      if (thought?.kind === "thought") {
        assert.equal(thought.text, "ABC");
      }
      const visibleSnapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-coalesced-updates",
      });
      assert.notProperty(visibleSnapshot.selectedRun as any, "transcriptItems");
      assert.isArray(visibleSnapshot.transcriptRegion.page?.items);
    } finally {
      unsubscribe();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps silent ACP Skills process updates memory-only and projects one final envelope", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    setAssistantExecutionDisplayMode("silent");
    upsertAcpSkillRun({
      requestId: "run-silent",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
      activePrompt: true,
    });
    let notifications = 0;
    const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
      notifications += 1;
    });
    try {
      for (const update of [
        {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "hidden" },
        },
        {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: " continuation" },
        },
        { sessionUpdate: "tool_call", toolCallId: "tool-1" },
        { sessionUpdate: "plan", entries: [] },
        { sessionUpdate: "usage_update", used: 1, size: 10 },
      ]) {
        recordAcpSkillRunSessionUpdate("run-silent", {
          sessionId: "session-1",
          update,
        } as any);
      }
      upsertAcpSkillRun({
        requestId: "run-silent",
        persistMode: "trailing",
        event: {
          stage: "workspace-activity",
          message: "hidden activity",
          level: "info",
        },
      });
      assert.equal(notifications, 2);
      assert.deepEqual(await readRunTranscriptItems("run-silent"), []);
      const active = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-silent",
      });
      assert.deepEqual(active.messageCounts?.current, {
        assistant: 1,
        thought: 0,
        tool: 1,
      });
      assert.equal(active.transcriptRegion.page?.totalVisibleItemCount, 0);

      projectAcpSkillRunOutputEnvelopeToTranscript({
        requestId: "run-silent",
        kind: "final",
        resultJson: { ok: true },
      });
      const finalItems = await readRunTranscriptItems("run-silent");
      assert.equal(
        finalItems.filter(
          (item) => item.kind === "message" && item.role === "assistant",
        ).length,
        1,
      );
    } finally {
      unsubscribe();
      setAssistantExecutionDisplayMode("live");
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("suppresses ACP Skills text chunk notifications until a boundary when streaming render is disabled", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    setAssistantStreamingRenderEnabled(false);
    upsertAcpSkillRun({
      requestId: "run-streaming-render-disabled",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
    });
    let notifications = 0;
    const notificationKinds: string[][] = [];
    const transcriptBoundaries: string[] = [];
    const unsubscribe = subscribeAcpSkillRunSnapshots((change) => {
      notifications += 1;
      notificationKinds.push([...(change?.kinds || [])]);
      transcriptBoundaries.push(
        ...(change?.transcriptEvents || []).map((event) => event.boundary),
      );
    });
    try {
      recordAcpSkillRunSessionUpdate("run-streaming-render-disabled", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "A" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-streaming-render-disabled", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "B" },
        },
      } as any);
      await delay(120);
      assert.equal(notifications, 1);
      assert.deepEqual(notificationKinds, [["progress"]]);
      assert.deepEqual(transcriptBoundaries, []);

      recordAcpSkillRunSessionUpdate("run-streaming-render-disabled", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "Read",
          status: "pending",
        },
      } as any);
      await delay(120);
      assert.equal(notifications, 2);
      assert.include(notificationKinds[1], "transcript");
      assert.include(notificationKinds[1], "progress");
      assert.include(transcriptBoundaries, "text-continuation");
      assert.include(transcriptBoundaries, "hard-boundary");

      const transcript = await readRunTranscriptItems(
        "run-streaming-render-disabled",
      );
      const message = transcript.find(
        (item) => item.kind === "message" && item.role === "assistant",
      );
      assert.equal(message?.kind, "message");
      if (message?.kind === "message") {
        assert.equal(message.text, "AB");
        assert.equal(message.state, "complete");
      }
      assert.isTrue(transcript.some((item) => item.kind === "tool_call"));
    } finally {
      unsubscribe();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps ACP Skills usage updates on the direct selected-run transcript snapshot", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    setAssistantStreamingRenderEnabled(false);
    upsertAcpSkillRun({
      requestId: "run-streaming-usage-side-channel",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
    });
    try {
      recordAcpSkillRunSessionUpdate("run-streaming-usage-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "visible thinking" },
        },
      } as any);
      const thoughtOnlySnapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-usage-side-channel",
      });
      assert.isUndefined(
        (thoughtOnlySnapshot.transcriptRegion.page?.items || []).find(
          (item) =>
            item.itemKind === "thought" && item.text === "visible thinking",
        ),
      );

      recordAcpSkillRunSessionUpdate("run-streaming-usage-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "partial" },
        },
      } as any);
      recordAcpSkillRunSessionUpdate("run-streaming-usage-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "usage_update",
          used: 5,
          size: 100,
        },
      } as any);
      await delay(120);

      const canonicalTranscript = await readCanonicalRunTranscriptItems(
        "run-streaming-usage-side-channel",
      );
      const canonicalMessage = canonicalTranscript.find(
        (item) => item.kind === "message" && item.role === "assistant",
      );
      assert.equal(canonicalMessage?.kind, "message");
      if (canonicalMessage?.kind === "message") {
        assert.equal(canonicalMessage.text, "partial");
        assert.equal(canonicalMessage.state, "streaming");
      }

      const beforeBoundary = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-usage-side-channel",
      });
      assert.notProperty(beforeBoundary.selectedRun as any, "transcriptItems");
      assert.isArray(beforeBoundary.transcriptRegion.page?.items);
      assert.isUndefined(
        (beforeBoundary.transcriptRegion.page?.items || []).find(
          (item) =>
            item.itemKind === "message" &&
            item.role === "assistant" &&
            item.text === "partial",
        ),
      );
      assert.isOk(
        (beforeBoundary.transcriptRegion.page?.items || []).find(
          (item) =>
            item.itemKind === "thought" && item.text === "visible thinking",
        ) as unknown,
      );

      recordAcpSkillRunSessionUpdate("run-streaming-usage-side-channel", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "Read",
          status: "pending",
        },
      } as any);

      const afterBoundary = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-usage-side-channel",
      });
      assert.notProperty(afterBoundary.selectedRun as any, "transcriptItems");
      assert.isArray(afterBoundary.transcriptRegion.page?.items);
      const visibleMessage = (
        afterBoundary.transcriptRegion.page?.items || []
      ).find(
        (item) => item.itemKind === "message" && item.role === "assistant",
      );
      assert.equal(visibleMessage?.itemKind, "message");
      if (visibleMessage?.itemKind === "message") {
        assert.equal(visibleMessage.text, "partial");
        assert.equal(visibleMessage.status, "complete");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("shows ACP Skills workspace activity immediately on the direct selected-run transcript snapshot", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    setAssistantStreamingRenderEnabled(false);
    upsertAcpSkillRun({
      requestId: "run-streaming-workspace-activity-disabled",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
      activePrompt: true,
    });
    try {
      recordAcpSkillRunSessionUpdate(
        "run-streaming-workspace-activity-disabled",
        {
          sessionId: "session-1",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "held partial" },
          },
        } as any,
      );
      upsertAcpSkillRun({
        requestId: "run-streaming-workspace-activity-disabled",
        event: {
          stage: "workspace-activity",
          message: "result/output.json",
          level: "info",
          details: { relativePath: "result/output.json" },
        },
      });

      const visibleSnapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-workspace-activity-disabled",
      });
      assert.notProperty(visibleSnapshot.selectedRun as any, "transcriptItems");
      assert.isArray(visibleSnapshot.transcriptRegion.page?.items);
      const visible = visibleSnapshot.transcriptRegion.page?.items || [];
      assert.isUndefined(
        visible.find(
          (item) =>
            item.itemKind === "message" &&
            item.role === "assistant" &&
            item.text === "held partial",
        ),
      );
      const activity = visible.find(
        (item) =>
          item.itemKind === "status" && item.label === "workspace-activity",
      );
      assert.equal(activity?.itemKind, "status");
      if (activity?.itemKind === "status") {
        assert.equal(activity.text, "result/output.json");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("shows ACP Skills tool completion immediately when streaming render is disabled", async function () {
    const root = await mkTempRoot();
    resetAcpSkillRunsForTests();
    setAssistantStreamingRenderEnabled(false);
    upsertAcpSkillRun({
      requestId: "run-streaming-tool-update-disabled",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: root,
      runtimeDir: path.join(root, ".acp"),
    });
    try {
      recordAcpSkillRunSessionUpdate("run-streaming-tool-update-disabled", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "Read",
          status: "pending",
        },
      } as any);
      buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-tool-update-disabled",
      });
      let visibleTool = (
        await readRunTranscriptItems("run-streaming-tool-update-disabled")
      ).find(
        (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
      );
      assert.equal(visibleTool?.kind, "tool_call");
      if (visibleTool?.kind === "tool_call") {
        assert.equal(visibleTool.state, "pending");
      }

      recordAcpSkillRunSessionUpdate("run-streaming-tool-update-disabled", {
        sessionId: "session-1",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          title: "Read",
          status: "completed",
          result: "ok",
        },
      } as any);
      buildAcpSkillRunPanelSnapshot({
        selectedRequestId: "run-streaming-tool-update-disabled",
      });
      visibleTool = (
        await readRunTranscriptItems("run-streaming-tool-update-disabled")
      ).find(
        (item) => item.kind === "tool_call" && item.toolCallId === "tool-1",
      );
      assert.equal(visibleTool?.kind, "tool_call");
      if (visibleTool?.kind === "tool_call") {
        assert.equal(visibleTool.state, "completed");
        assert.include(visibleTool.resultSummary || "", "ok");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("records reply visibility and recovers a missing controller before reply", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-recover-reply",
      status: "waiting_user",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-1",
      conversationState: "closed",
      conversationRecoveryState: "available",
    });
    let recovered = false;
    let replied = "";
    setAcpSkillRunRecoveryHandlerForTests(async ({ requestId, reason }) => {
      assert.equal(requestId, "run-recover-reply");
      assert.equal(reason, "reply");
      recovered = true;
      registerAcpSkillRunController(requestId, {
        cancel: async () => undefined,
        reply: async (message) => {
          replied = message;
        },
        disconnect: async () => undefined,
      });
    });

    await replyAcpSkillRun({
      requestId: "run-recover-reply",
      message: "continue",
    });

    const record = getAcpSkillRunRecord("run-recover-reply");
    assert.isTrue(recovered);
    assert.equal(replied, "continue");
    assert.equal(record?.replyState, "idle");
    assert.includeMembers(
      (record?.events || []).map((event) => event.stage),
      ["reply-submitted", "reply-accepted"],
    );
  });

  it("continues an interrupted live run through a second waiting turn without a token", async function () {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const firstPromptStarted = createDeferred();
    const firstPromptRelease = createDeferred();
    const thirdPromptStarted = createDeferred();
    const thirdPromptRelease = createDeferred();
    let promptCount = 0;
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const promptMessages: string[] = [];
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-two-waiting-turns" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId, message }) => {
        promptCount += 1;
        promptMessages.push(message);
        if (promptCount === 1) {
          firstPromptStarted.resolve();
          await firstPromptRelease.promise;
          return { stopReason: "cancelled", cancelRequested: true };
        }
        if (promptCount === 2) {
          await updateListener?.({
            sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              content: {
                type: "text",
                text: JSON.stringify({
                  __SKILL_DONE__: false,
                  message: "Need a second answer.",
                  ui_hints: {
                    kind: "open_text",
                    prompt: "Provide the second answer.",
                  },
                }),
              },
            },
          });
          return { stopReason: "end_turn" };
        }
        thirdPromptStarted.resolve();
        await thirdPromptRelease.promise;
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        if (promptCount === 1) firstPromptRelease.resolve();
        if (promptCount === 3) thirdPromptRelease.resolve();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    let requestId = "";
    const execution = executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "result",
        runtime_options: { execution_mode: "interactive" },
      },
      onProgress: (event) => {
        if (event.type === "request-created") {
          requestId = String(event.requestId);
        }
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    try {
      resetAcpSkillRunsForTests();
      await firstPromptStarted.promise;
      assert.isNotEmpty(requestId);
      await interruptAcpSkillRunCurrentTurn(requestId);
      const deferred = await execution;
      assert.equal(deferred.status, "deferred");
      assert.equal(deferred.backendStatus, "waiting_user");

      const firstReply = replyAcpSkillRun({
        requestId,
        displayMessage: "First visible reply",
        promptMessage: "first transport reply",
      });
      await waitForAcpSkillRun(
        requestId,
        (record) =>
          record?.status === "waiting_user" &&
          record.pendingInteraction?.message === "Need a second answer.",
      );
      const secondReply = replyAcpSkillRun({
        requestId,
        displayMessage: "Second visible reply",
        promptMessage: "second transport reply",
      });
      await Promise.all([secondReply, thirdPromptStarted.promise]);
      await interruptAcpSkillRunCurrentTurn(requestId);
      await firstReply;

      assert.equal(promptCount, 3);
      assert.deepEqual(promptMessages.slice(1), [
        "first transport reply",
        "second transport reply",
      ]);
      const userMessages = readAcpSkillRunTranscriptRegionFromMemoryForTests({
        requestId,
      }).page.items.filter(
        (item) => item.itemKind === "message" && item.role === "user",
      );
      assert.deepEqual(
        userMessages.slice(-2).map((item) => item.text),
        ["First visible reply", "Second visible reply"],
      );
    } finally {
      await shutdownAcpSkillRunConversations().catch(() => undefined);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("routes ACP Skills composer continuation through child, host, and the same ACP session", async function () {
    this.timeout(20_000);
    for (const trigger of ["click", "keyboard"] as const) {
      resetAcpSkillRunsForTests();
      const root = await mkTempRoot();
      const { entry } = await createSkill(root, {
        executionModes: ["interactive"],
      });
      let updateListener: ((event: any) => void | Promise<void>) | null = null;
      const promptSessions: string[] = [];
      const promptMessages: string[] = [];
      const fakeAdapter: AcpConnectionAdapter = {
        initialize: async () => ({
          authMethods: [],
          agentName: "composer-continuation-fixture",
          agentVersion: "1",
          commandLabel: "fixture",
          commandLine: "fixture",
          canLoadSession: false,
          canResumeSession: false,
          canUseHttpMcp: true,
          canUseSseMcp: false,
        }),
        onUpdate: (listener) => {
          updateListener = listener;
          return () => {
            updateListener = null;
          };
        },
        onClose: () => () => undefined,
        onDiagnostics: () => () => undefined,
        onPermissionRequest: () => () => undefined,
        newSession: async () => ({ sessionId: "session-composer-e2e" }),
        loadSession: async () => ({ sessionId: "loaded" }),
        resumeSession: async () => ({ sessionId: "resumed" }),
        prompt: async ({ sessionId, message }) => {
          promptSessions.push(sessionId);
          promptMessages.push(message);
          await updateListener?.({
            sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              content: {
                type: "text",
                text: JSON.stringify(
                  promptMessages.length === 1
                    ? {
                        __SKILL_DONE__: false,
                        message: "Need a composer reply.",
                        ui_hints: {
                          kind: "open_text",
                          prompt: "Reply in the composer.",
                        },
                      }
                    : { __SKILL_DONE__: true, ok: true },
                ),
              },
            },
          });
          return { stopReason: "end_turn" };
        },
        cancel: async () => undefined,
        setMode: async () => undefined,
        setModel: async () => undefined,
        authenticate: async () => undefined,
        close: async () => undefined,
      };
      let requestId = "";
      const execution = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "bundle",
          runtime_options: { execution_mode: "interactive" },
        },
        onProgress: (event) => {
          if (event.type === "request-created") {
            requestId = String(event.requestId || "");
          }
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      let child:
        | ReturnType<typeof createAssistantWorkspaceAcpChildHarness>
        | undefined;
      try {
        const requestStartedAt = Date.now();
        while (!requestId && Date.now() - requestStartedAt < 8_000) {
          await delay(25);
        }
        assert.isNotEmpty(requestId, `${trigger}: request was not created`);
        await waitForAcpSkillRun(
          requestId,
          (record) =>
            record?.status === "waiting_user" &&
            record.pendingInteraction?.message === "Need a composer reply.",
        );
        await selectAcpSkillRun(requestId);
        const owner = createAcpSkillsWorkspaceOwner(requestId);
        const [navigation, regions] = await Promise.all([
          ACP_SKILLS_WORKSPACE_ADAPTER.readOwnerNavigation(),
          readAcpSkillRunWorkspaceRegions({
            requestId,
            kinds: ["owner-control", "composer"],
          }),
        ]);
        child = createAssistantWorkspaceAcpChildHarness("acp-skills");
        let deliverySequence = 0;
        const publish = (
          kind: "owner-navigation" | "owner-control" | "composer",
          publicationOwner:
            | typeof owner
            | ReturnType<typeof createAssistantWorkspaceUnownedScope>,
          payload: any,
        ) => {
          deliverySequence += 1;
          child?.runtime.applyPublication(
            assistantWorkspaceTestPublication({
              owner: publicationOwner,
              kind,
              payload,
              publicationId: `composer-${trigger}-${deliverySequence}`,
              deliverySequence,
            }),
          );
        };
        publish(
          "owner-navigation",
          createAssistantWorkspaceUnownedScope("acp-skills"),
          navigation,
        );
        publish("owner-control", owner, regions["owner-control"]);
        publish("composer", owner, regions.composer);

        const input = child.replyInput();
        const button = child.replyButton();
        assert.ok(input, `${trigger}: composer input was not rendered`);
        assert.ok(button, `${trigger}: composer button was not rendered`);
        const reply = `Continue via ${trigger}`;
        input.value = reply;
        const actionCountBeforeReply = child.actions.length;
        if (trigger === "click") {
          button.click();
        } else {
          const KeyboardEventCtor =
            input.ownerDocument.defaultView!.KeyboardEvent;
          input.dispatchEvent(
            new KeyboardEventCtor("keydown", {
              key: "Enter",
              ctrlKey: true,
              metaKey: false,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        const envelope = child.actions
          .slice(actionCountBeforeReply)
          .find((entry) => entry.action === "reply-run");
        assert.ok(envelope, `${trigger}: child did not emit reply-run`);
        assert.deepEqual(Object.keys(envelope).sort(), [
          "action",
          "actionId",
          "owner",
          "payload",
          "source",
        ]);
        assert.deepEqual(envelope.payload, { message: reply });
        assert.deepEqual(envelope.owner, owner);

        if (trigger === "click") {
          await handleChildAction(
            createAssistantWorkspaceDispatchHost(),
            "library",
            {
              ...envelope,
              owner: createAcpSkillsWorkspaceOwner("stale-request"),
            } as any,
          );
          assert.lengthOf(promptMessages, 1);
          assert.equal(getAcpSkillRunRecord(requestId)?.status, "waiting_user");
        }

        await handleChildAction(
          createAssistantWorkspaceDispatchHost(),
          "library",
          envelope as any,
        );
        const result = await execution;
        assert.equal(result.status, "succeeded");
        assert.deepEqual(promptSessions, [
          "session-composer-e2e",
          "session-composer-e2e",
        ]);
        assert.equal(promptMessages[1], reply);
        const userMessages = readAcpSkillRunTranscriptRegionFromMemoryForTests({
          requestId,
        }).page.items.filter(
          (item) => item.itemKind === "message" && item.role === "user",
        );
        assert.equal(userMessages.at(-1)?.text, reply);
      } finally {
        child?.dispose();
        await shutdownAcpSkillRunConversations().catch(() => undefined);
        await fs.rm(root, { recursive: true, force: true });
      }
    }
  });

  it("atomically stages flat collision-safe ACP interaction files without source-path leakage", async function () {
    const root = await mkTempRoot();
    try {
      const workspaceDir = path.join(root, "w".repeat(90), "x".repeat(90));
      const firstDir = path.join(root, "source-a");
      const secondDir = path.join(root, "source-b");
      await fs.mkdir(firstDir, { recursive: true });
      await fs.mkdir(secondDir, { recursive: true });
      const firstPath = path.join(firstDir, "paper.pdf");
      const secondPath = path.join(secondDir, "paper.pdf");
      await fs.writeFile(firstPath, "first");
      await fs.writeFile(secondPath, "second");

      const staged = await stageAcpSkillRunInteractionFiles({
        requestId: `request-${"x".repeat(300)}`,
        workspaceDir,
        submissionKey: "abc12345",
        selections: [
          {
            slot: "primary",
            sourcePath: firstPath,
            displayName: "文献".repeat(100) + ".pdf",
          },
          {
            slot: "secondary",
            sourcePath: secondPath,
            displayName: "paper.pdf",
          },
        ],
      });

      assert.match(
        staged.directoryRelativePath,
        /^\.acp-inputs\/[a-f0-9]{12}-abc12345$/,
      );
      assert.deepEqual(
        staged.files.map((entry) => entry.relativePath.split("/").length),
        [3, 3],
      );
      assert.deepEqual(
        staged.files.map((entry) => path.posix.basename(entry.relativePath)),
        ["f1.pdf", "f2.pdf"],
      );
      assert.equal(
        await fs.readFile(
          path.join(workspaceDir, staged.files[0].relativePath),
          "utf8",
        ),
        "first",
      );
      assert.equal(staged.files[0].displayName, "文献".repeat(100) + ".pdf");
      const manifest = await fs.readFile(
        path.join(staged.directoryPath, "manifest.json"),
        "utf8",
      );
      assert.notInclude(manifest, firstPath);
      assert.notInclude(manifest, secondPath);
      assert.notInclude(manifest, staged.directoryPath);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("applies required and optional cancellation semantics to sequential file picking", async function () {
    const slots = [
      { name: "primary", required: true, hint: null, accept: ".pdf" },
      { name: "notes", required: false, hint: null, accept: null },
    ];
    const requiredCancelled = await pickAssistantInteractionFiles({
      slots,
      pickFile: async () => null,
    });
    assert.deepEqual(requiredCancelled, {
      status: "cancelled",
      selections: [],
    });

    let pickIndex = 0;
    const optionalSkipped = await pickAssistantInteractionFiles({
      slots,
      pickFile: async () => ["/tmp/paper.pdf", null][pickIndex++] || null,
    });
    assert.equal(optionalSkipped.status, "selected");
    assert.deepEqual(optionalSkipped.selections, [
      {
        slot: "primary",
        sourcePath: "/tmp/paper.pdf",
        displayName: "paper.pdf",
      },
    ]);
  });

  it("cleans a temporary staging directory after a copy source fails", async function () {
    const root = await mkTempRoot();
    try {
      const workspaceDir = path.join(root, "workspace");
      let caught: unknown;
      try {
        await stageAcpSkillRunInteractionFiles({
          requestId: "request-copy-failure",
          workspaceDir,
          submissionKey: "deadbeef",
          selections: [
            {
              slot: "primary",
              sourcePath: path.join(root, "missing.pdf"),
              displayName: "missing.pdf",
            },
          ],
        });
      } catch (error) {
        caught = error;
      }
      assert.ok(caught);
      let temporaryDirectoryExists = true;
      try {
        await fs.stat(path.join(workspaceDir, ".acp-inputs", ".tmp-deadbeef"));
      } catch {
        temporaryDirectoryExists = false;
      }
      assert.isFalse(temporaryDirectoryExists);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("revalidates file waiting state and permits only one picker per request", async function () {
    resetAcpSkillRunsForTests();
    resetAcpSkillRunInteractionFileFlowsForTests();
    const requestId = "run-file-flow-guard";
    upsertAcpSkillRun({
      requestId,
      status: "waiting_user",
      backendId: "backend-acp",
      backendType: "acp",
      workspaceDir: "/tmp/file-flow-workspace",
      pendingInteraction: {
        message: "Upload",
        uiHints: { kind: "upload_files" },
      },
    });
    let releasePicker: ((value: string | null) => void) | undefined;
    const picker = new Promise<string | null>((resolve) => {
      releasePicker = resolve;
    });
    const staleFlow = submitAcpSkillRunInteractionFiles({
      requestId,
      slots: [{ name: "primary", required: true, hint: null, accept: null }],
      pickFile: async () => picker,
    });
    upsertAcpSkillRun({ requestId, status: "running" });
    releasePicker?.("/tmp/should-not-stage.pdf");
    let staleError: unknown;
    try {
      await staleFlow;
    } catch (error) {
      staleError = error;
    }
    assert.instanceOf(staleError, Error);

    upsertAcpSkillRun({ requestId, status: "waiting_user" });
    let releaseCurrentPicker: ((value: string | null) => void) | undefined;
    const currentPicker = new Promise<string | null>((resolve) => {
      releaseCurrentPicker = resolve;
    });
    const first = submitAcpSkillRunInteractionFiles({
      requestId,
      slots: [{ name: "primary", required: true, hint: null, accept: null }],
      pickFile: async () => currentPicker,
    });
    const duplicate = await submitAcpSkillRunInteractionFiles({
      requestId,
      slots: [{ name: "primary", required: true, hint: null, accept: null }],
      pickFile: async () => "/tmp/should-not-open.pdf",
    });
    assert.deepEqual(duplicate, { status: "in-flight" });
    releaseCurrentPicker?.(null);
    assert.deepEqual(await first, { status: "cancelled" });
  });

  it("retains promoted ACP files when continuation fails after staging", async function () {
    const root = await mkTempRoot();
    try {
      resetAcpSkillRunsForTests();
      resetAcpSkillRunInteractionFileFlowsForTests();
      const requestId = "run-file-recovery";
      const workspaceDir = path.join(root, "workspace");
      const sourcePath = path.join(root, "paper.pdf");
      await fs.writeFile(sourcePath, "recovery input");
      upsertAcpSkillRun({
        requestId,
        status: "waiting_user",
        backendId: "backend-acp",
        backendType: "acp",
        workspaceDir,
        sessionId: "session-recovery",
        conversationState: "active",
        conversationRecoveryState: "connected",
        pendingInteraction: {
          message: "Upload",
          uiHints: { kind: "upload_files" },
        },
      });
      registerAcpSkillRunController(requestId, {
        cancel: async () => undefined,
        replyRequest: async () => {
          throw new Error("transport lost after acceptance");
        },
      });
      let caught: unknown;
      try {
        await submitAcpSkillRunInteractionFiles({
          requestId,
          slots: [
            { name: "primary", required: true, hint: null, accept: ".pdf" },
          ],
          pickFile: async () => sourcePath,
        });
      } catch (error) {
        caught = error;
      }
      assert.match(String(caught), /transport lost after acceptance/);
      const entries = await fs.readdir(path.join(workspaceDir, ".acp-inputs"));
      const promoted = entries.filter((entry) => !entry.startsWith(".tmp-"));
      assert.lengthOf(promoted, 1);
      assert.include(
        await fs.readdir(path.join(workspaceDir, ".acp-inputs", promoted[0])),
        "manifest.json",
      );
      assert.equal(getAcpSkillRunRecord(requestId)?.replyState, "rejected");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("publishes a submitting Skills composer while an accepted reply is active", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-active-reply",
      status: "waiting_user",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-1",
      conversationState: "active",
      conversationRecoveryState: "connected",
      replyState: "idle",
      promptInterruptState: "confirmed",
    });
    let releaseReply: (() => void) | undefined;
    const replyHeld = new Promise<void>((resolve) => {
      releaseReply = resolve;
    });
    let replyCalls = 0;
    registerAcpSkillRunController("run-active-reply", {
      cancel: async () => undefined,
      reply: async () => {
        replyCalls += 1;
        await replyHeld;
      },
      disconnect: async () => undefined,
    });
    const changes: Array<{ kinds?: readonly string[] }> = [];
    const unsubscribe = subscribeAcpSkillRunWorkspaceChanges((change) => {
      changes.push(change);
    });

    const reply = replyAcpSkillRun({
      requestId: "run-active-reply",
      message: "continue",
    });
    try {
      while (
        getAcpSkillRunRecord("run-active-reply")?.replyState !== "accepted"
      ) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: "run-active-reply",
        kinds: ["composer"],
      });

      assert.equal(regions.composer?.reply.status, "submitting");
      assert.equal(replyCalls, 1);
      assert.isTrue(changes.some((change) => change.kinds?.includes("run")));
    } finally {
      unsubscribe();
      releaseReply?.();
      await reply;
    }
  });

  it("rejects continuation replies for terminal canceled ACP runs", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-canceled-continue",
      status: "canceled",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-closed",
      conversationState: "active",
      conversationRecoveryState: "connected",
      error: "File Closed",
      conversationError: "File Closed",
      lastRecoveryError: "File Closed",
      replyError: "File Closed",
    });
    let replied = "";
    registerAcpSkillRunController("run-canceled-continue", {
      cancel: async () => undefined,
      reply: async (message) => {
        replied = message;
      },
      disconnect: async () => undefined,
    });

    let caught: unknown;
    try {
      await replyAcpSkillRun({
        requestId: "run-canceled-continue",
        message: "continue with the next step",
      });
    } catch (error) {
      caught = error;
    }

    const record = getAcpSkillRunRecord("run-canceled-continue");
    assert.instanceOf(caught, Error);
    assert.equal(replied, "");
    assert.equal(record?.status, "canceled");
    assert.equal(record?.conversationState, "active");
    assert.equal(record?.conversationRecoveryState, "connected");
    assert.equal(record?.error, "File Closed");
    assert.equal(record?.conversationError, "File Closed");
    assert.isUndefined(record?.lastRecoveryError);
    assert.equal(record?.replyError, "File Closed");
  });

  it("allows a recoverable failed pending run to submit a reply", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-failed-pending-reply",
      status: "failed_retriable",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-1",
      conversationState: "closed",
      conversationRecoveryState: "available",
      applyResultState: "pending",
      pendingInteraction: {
        message: "Need more information.",
        uiHints: {
          prompt: "Please answer.",
        },
        candidateText: '{"__SKILL_DONE__":false}',
      },
    });
    let recovered = false;
    let replied = "";
    setAcpSkillRunRecoveryHandlerForTests(async ({ requestId, reason }) => {
      assert.equal(requestId, "run-failed-pending-reply");
      assert.equal(reason, "reply");
      recovered = true;
      registerAcpSkillRunController(requestId, {
        cancel: async () => undefined,
        reply: async (message) => {
          replied = message;
        },
        disconnect: async () => undefined,
      });
    });

    await replyAcpSkillRun({
      requestId: "run-failed-pending-reply",
      message: "more context",
    });

    const record = getAcpSkillRunRecord("run-failed-pending-reply");
    assert.isTrue(recovered);
    assert.equal(replied, "more context");
    assert.equal(record?.replyState, "idle");
    assert.includeMembers(
      (record?.events || []).map((event) => event.stage),
      ["reply-submitted", "reply-accepted"],
    );
  });

  it("reapplies Host Bridge CLI env before creating a recovered adapter", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-host-bridge-recovery",
    });
    const { adapter } = createPromptStopAdapter({
      assistantText:
        '{"__SKILL_DONE__":false,"message":"Continue","ui_hints":{}}',
    });
    const shimDir = path.join(workspace.workspaceDir, ".zotero-bridge", "bin");
    const cliDir = path.join(root, "host-bridge-cli");
    const profilePath = path.join(
      workspace.workspaceDir,
      ".zotero-bridge",
      "profile.json",
    );
    const recoveryToken = "recovery-secret-token";
    let launchedBackend: BackendInstance | undefined;
    let injectionArgs:
      | {
          executionOnly?: boolean;
          workspaceDir: string;
          requestId: string;
          autoApproveWrites?: boolean;
        }
      | undefined;
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: "backend-acp",
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-host-bridge",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "bundle",
          runtime_options: {
            zotero_host_access: {
              auto_approve_writes: true,
            },
          },
        },
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        pendingInteraction: {
          message: "Need user input.",
          uiHints: { prompt: "Reply" },
          candidateText: '{"__SKILL_DONE__":false}',
        },
      });

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          hostBridgeCliInjection: async (args) => {
            injectionArgs = args;
            const injectedPath = [shimDir, cliDir].join(path.delimiter);
            return {
              available: true,
              endpoint: "http://127.0.0.1:26570/bridge/v2",
              tokenMasked: "reco...oken",
              profilePath,
              readmePath: path.join(
                workspace.workspaceDir,
                ".zotero-bridge",
                "README.md",
              ),
              shimDir,
              cliDir,
              binaryPath: path.join(cliDir, "zotero-bridge"),
              binarySource: "env",
              pathInjected: true,
              autoApproveWrites: true,
              env: {
                ZOTERO_BRIDGE_PROFILE: profilePath,
                ZOTERO_BRIDGE_TOKEN: recoveryToken,
                PATH: injectedPath,
                Path: injectedPath,
              },
            };
          },
          createAdapter: async (args) => {
            launchedBackend = args.backend;
            return adapter;
          },
          dependencyProbe: async () => ({ ok: true }),
        },
      });

      assert.deepEqual(injectionArgs, {
        workspaceDir: workspace.workspaceDir,
        requestId: workspace.requestId,
        executionOnly: false,
        autoApproveWrites: true,
        acquisition: false,
      });
      assert.strictEqual(
        launchedBackend?.env?.ZOTERO_BRIDGE_PROFILE,
        profilePath,
      );
      assert.strictEqual(
        launchedBackend?.env?.ZOTERO_BRIDGE_TOKEN,
        recoveryToken,
      );
      assert.include(launchedBackend?.env?.PATH || "", shimDir);
      assert.include(launchedBackend?.env?.PATH || "", cliDir);
      assert.strictEqual(
        launchedBackend?.env?.Path,
        launchedBackend?.env?.PATH,
      );
      assert.notInclude(
        JSON.stringify(getAcpSkillRunRecord(workspace.requestId)),
        recoveryToken,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps Host Bridge CLI disabled when a recovered request disables host access", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-host-bridge-recovery-disabled",
    });
    const { adapter } = createPromptStopAdapter({
      assistantText:
        '{"__SKILL_DONE__":false,"message":"Continue","ui_hints":{}}',
    });
    let injectionCalls = 0;
    let launchedBackend: BackendInstance | undefined;
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: "backend-acp",
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-host-bridge-disabled",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "bundle",
          runtime_options: {
            zotero_host_access: {
              required: false,
            },
          },
        },
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        pendingInteraction: {
          message: "Need user input.",
          uiHints: { prompt: "Reply" },
          candidateText: '{"__SKILL_DONE__":false}',
        },
      });

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          hostBridgeCliInjection: async () => {
            injectionCalls += 1;
            throw new Error("disabled host access must not materialize a CLI");
          },
          createAdapter: async (args) => {
            launchedBackend = args.backend;
            return adapter;
          },
          dependencyProbe: async () => ({ ok: true }),
        },
      });

      assert.strictEqual(injectionCalls, 0);
      assert.notProperty(launchedBackend?.env || {}, "ZOTERO_BRIDGE_PROFILE");
      assert.notProperty(launchedBackend?.env || {}, "ZOTERO_BRIDGE_TOKEN");
      assert.isFalse(
        getAcpSkillRunRecord(workspace.requestId)?.hostBridgeCli?.available,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("wraps recovered workflow replies with a continuation guard", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    let capturedMessage = "";
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let diagnosticListener:
      | ((entry: {
          kind: "info" | "stderr" | "lifecycle";
          message: string;
          data?: unknown;
        }) => void)
      | null = null;
    let unsubscribeWorkspaceChanges: (() => void) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: (listener) => {
        diagnosticListener = listener;
        return () => {
          diagnosticListener = null;
        };
      },
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async ({ sessionId, message }) => {
        capturedMessage = message;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({
                __SKILL_DONE__: false,
                message: "Still need input.",
                ui_hints: { prompt: "Continue?" },
              }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        pendingInteraction: {
          message: "Need user input.",
          uiHints: { prompt: "Reply" },
          candidateText: '{"__SKILL_DONE__":false}',
        },
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      const workspaceChanges: unknown[] = [];
      unsubscribeWorkspaceChanges = subscribeAcpSkillRunWorkspaceChanges(
        (change) => workspaceChanges.push(change),
      );
      const beforeRecord = getAcpSkillRunRecord(workspace.requestId);
      const beforeRunRow = listPluginRunStoreEntries("acp").find(
        (row) => row.requestId === workspace.requestId,
      );
      const beforeEventRows = listPluginRunEventStoreEntries({
        kind: "acp",
        runKey: beforeRunRow?.runKey || workspace.requestId,
      });
      diagnosticListener?.({
        kind: "info",
        message: "recovered adapter diagnostic",
        data: { token: "must-not-enter-canonical-state" },
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.deepEqual(getAcpSkillRunRecord(workspace.requestId), beforeRecord);
      assert.deepEqual(
        listPluginRunStoreEntries("acp").find(
          (row) => row.requestId === workspace.requestId,
        ),
        beforeRunRow,
      );
      assert.deepEqual(
        listPluginRunEventStoreEntries({
          kind: "acp",
          runKey: beforeRunRow?.runKey || workspace.requestId,
        }),
        beforeEventRows,
      );
      assert.deepEqual(workspaceChanges, []);
      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue from here",
      });

      assert.include(capturedMessage, "ACP Skills continuation guard");
      assert.include(capturedMessage, "same remote ACP session");
      assert.include(capturedMessage, "Do not restart the task");
      assert.include(capturedMessage, "return exactly one JSON object");
      assert.include(capturedMessage, "`__SKILL_DONE__: false`");
      assert.include(capturedMessage, "`ui_hints`");
      assert.include(capturedMessage, "`ui_hints.options`");
      assert.include(capturedMessage, "Do not hand-write");
      assert.include(capturedMessage, "runtime render action");
      assert.include(capturedMessage, "Do not output explanations.");
      assert.include(capturedMessage, "Do not output Markdown fences.");
      assert.include(capturedMessage, "continue from here");
    } finally {
      unsubscribeWorkspaceChanges?.();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  async function exerciseLatePiResult(
    this: Mocha.Context,
    action: "connect" | "reconnect" | "cancel",
  ) {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
      skillId: "topic-synthesis-finalize",
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "topic-synthesis-finalize",
      workflowId: "topic-synthesis-finalize",
      jobId: "job-finalize-auto",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root);
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    const promptMessages: string[] = [];
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async ({ sessionId, message }) => {
        promptMessages.push(message);
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "session_info_update",
            _meta: { piAcp: { running: false, queueDepth: 0 } },
          },
        });
        return {
          stopReason: "end_turn",
          piSession: true,
          observedAcpActivity: true,
        };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      recordWorkflowTaskUpdate(
        makeAcpWorkflowTaskJob({
          requestId: workspace.requestId,
          workflowId: recoveryWorkflow.workflowId,
          backendId: ACP_OPENCODE_BACKEND_ID,
          state: "running",
        }),
      );
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        workflowId: "topic-synthesis-finalize",
        skillId: "topic-synthesis-finalize",
        requestedSkillId: "topic-synthesis-finalize",
        sessionId: "session-recovered-auto-final",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["auto"],
          runtime: { default_options: { hard_timeout_seconds: 60 } },
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "auto",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "pending",
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
        },
      });
      setAcpSkillRunRecoveryHandlerForTests(({ requestId, reason }) =>
        recoverAcpSkillRunConversation({
          requestId,
          reason,
          dependencies: {
            createAdapter: async () => fakeAdapter,
            dependencyProbe: async () => ({ ok: true }),
          },
        }),
      );

      const resultName = "topic-synthesis-finalize.result.json";
      const resultFile = path.join(workspace.workspaceDir, resultName);
      const payload = JSON.stringify({ kind: "auto_recovered", ok: true });
      await fs.mkdir(path.join(workspace.workspaceDir, "nested"));
      await fs.writeFile(
        path.join(workspace.workspaceDir, "nested", resultName),
        payload,
      );
      await fs.writeFile(resultFile, payload);
      await fs.utimes(resultFile, new Date(0), new Date(0));
      await connectAcpSkillRun(workspace.requestId);
      const waiting = await waitForAcpSkillRun(workspace.requestId, (record) =>
        Boolean(
          record?.events.some(
            (event) => event.stage === "acp-prompt-no-output",
          ),
        ),
      );
      assert.equal(waiting?.status, "failed_retriable");
      assert.equal(waiting?.repairRounds, 0);
      const regions = await readAcpSkillRunWorkspaceRegions({
        requestId: workspace.requestId,
        kinds: ["owner-control", "composer"],
      });
      assert.isTrue(regions["owner-control"]?.connection.connected);
      assert.isTrue(regions["owner-control"]?.connection.canConnect);
      assert.equal(regions.composer?.reply.status, "disabled");
      await connectAcpSkillRun(workspace.requestId);
      assert.lengthOf(promptMessages, 1);
      await fs.writeFile(resultFile, payload);
      assert.equal(
        getAcpSkillRunRecord(workspace.requestId)?.applyResultState,
        "pending",
      );
      if (action === "cancel") {
        await cancelAcpSkillRun(workspace.requestId);
        await connectAcpSkillRun(workspace.requestId).catch(() => undefined);
        assert.equal(
          getAcpSkillRunRecord(workspace.requestId)?.status,
          "canceled",
        );
        assert.lengthOf(promptMessages, 1);
        const stat = await fs
          .stat(workspace.resultJsonPath)
          .catch((error) => error);
        assert.propertyVal(stat, "code", "ENOENT");
        return;
      }
      if (action === "reconnect") {
        await disconnectAcpSkillRun(workspace.requestId);
        await connectAcpSkillRun(workspace.requestId);
      } else {
        await Promise.all([
          connectAcpSkillRun(workspace.requestId),
          connectAcpSkillRun(workspace.requestId),
        ]);
      }
      const recovered = await waitForAcpSkillRun(
        workspace.requestId,
        (record) => record?.applyResultState === "succeeded",
      );
      const stages = (recovered?.events || []).map((event) => event.stage);
      assert.equal(recovered?.status, "succeeded");
      assert.equal(recovered?.applyResultState, "succeeded");
      assert.lengthOf(promptMessages, 1);
      assert.include(promptMessages[0], "ACP Skills continuation guard");
      assert.include(
        promptMessages[0],
        "Continue the interrupted ACP Skills workflow",
      );
      assert.include(stages, "recovered-auto-continuation-started");
      assert.include(stages, "recovered-output-validation-succeeded");
      assert.lengthOf(
        stages.filter(
          (stage) => stage === "recovered-output-validation-succeeded",
        ),
        1,
      );
      const recoveredTranscript = await readRunTranscriptItems(
        workspace.requestId,
      );
      assert.isFalse(
        recoveredTranscript.some(
          (item: any) =>
            item.kind === "message" &&
            item.role === "user" &&
            item.text.includes("Continue the interrupted ACP Skills workflow"),
        ),
      );
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      setAcpSkillRunRecoveryHandlerForTests(null);
      await disconnectAcpSkillRun(workspace.requestId).catch(() => undefined);
      await fs.rm(root, { recursive: true, force: true });
    }
  }

  it("continues a recoverable Pi run from late files only on explicit connect", async function () {
    await exerciseLatePiResult.call(this, "connect");
  });

  it("keeps a canceled Pi run closed even when its late result is available", async function () {
    await exerciseLatePiResult.call(this, "cancel");
  });

  it("adopts a late Pi result after the previous connection was released", async function () {
    await exerciseLatePiResult.call(this, "reconnect");
  });

  it("does not auto-continue a detached recoverable run with pending user interaction", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-pending-connect",
    });
    let promptCount = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async () => {
        promptCount += 1;
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-pending",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        pendingInteraction: {
          message: "Need user input.",
          uiHints: { prompt: "Reply" },
          candidateText: '{"__SKILL_DONE__":false}',
        },
      });
      setAcpSkillRunRecoveryHandlerForTests(({ requestId, reason }) =>
        recoverAcpSkillRunConversation({
          requestId,
          reason,
          dependencies: {
            createAdapter: async () => fakeAdapter,
            dependencyProbe: async () => ({ ok: true }),
          },
        }),
      );

      await connectAcpSkillRun(workspace.requestId);
      await delay(50);

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(promptCount, 0);
      assert.equal(recovered?.status, "waiting_user");
      assert.equal(recovered?.conversationState, "active");
      assert.equal(recovered?.conversationRecoveryState, "connected");
      assert.equal(recovered?.pendingInteraction?.message, "Need user input.");
    } finally {
      setAcpSkillRunRecoveryHandlerForTests(null);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("restarts hard timeout for automatic continuation after reconnect", async function () {
    this.timeout(5000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["auto"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-reconnect-hard-timeout",
    });
    let releasePrompt: (() => void) | null = null;
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async () => {
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
        releasePrompt?.();
      },
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        workflowId: "demo-skill",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-reconnect-hard-timeout",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["auto"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "auto",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "pending",
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "auto",
            hard_timeout_seconds: 1,
          },
        },
      });
      setAcpSkillRunRecoveryHandlerForTests(({ requestId, reason }) =>
        recoverAcpSkillRunConversation({
          requestId,
          reason,
          dependencies: {
            createAdapter: async () => fakeAdapter,
            dependencyProbe: async () => ({ ok: true }),
          },
        }),
      );

      await connectAcpSkillRun(workspace.requestId);
      for (let index = 0; index < 50; index += 1) {
        const record = getAcpSkillRunRecord(workspace.requestId);
        const stages = (record?.events || []).map((event) => event.stage);
        if (stages.includes("disconnect-completed")) {
          break;
        }
        await delay(25);
      }

      const record = getAcpSkillRunRecord(workspace.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 1);
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.include(stages, "recovered-auto-continuation-started");
      assert.include(stages, "hard-timeout-disconnect-requested");
      assert.include(stages, "disconnect-completed");
    } finally {
      setAcpSkillRunRecoveryHandlerForTests(null);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("runs output repair after a recovered workflow reply returns invalid output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    let promptCount = 0;
    const promptMessages: string[] = [];
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async ({ sessionId, message }) => {
        promptCount += 1;
        promptMessages.push(message);
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount === 1
                  ? "not valid json"
                  : JSON.stringify({
                      __SKILL_DONE__: false,
                      message: "Need one more recovered answer.",
                      ui_hints: {
                        prompt: "Continue recovered task?",
                        options: ["continue"],
                      },
                    }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-repair",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
          maxRepairRounds: 3,
        },
      });

      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue after restart",
      });

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(promptCount, 2);
      assert.equal(recovered?.status, "waiting_user");
      assert.equal(recovered?.repairRounds, 1);
      assert.equal(recovered?.validationStatus, "pending");
      assert.equal(recovered?.outputConvergenceState, "pending");
      assert.equal(
        recovered?.pendingInteraction?.message,
        "Need one more recovered answer.",
      );
      assert.include(promptMessages[0] || "", "continue after restart");
      assert.include(promptMessages[1] || "", "ACP Skills continuation guard");
      assert.include(
        promptMessages[1] || "",
        "Your previous output did not satisfy the Skill Runner output contract.",
      );
      assert.deepEqual(
        (await readRunOutputRevisions(workspace.requestId)).map(
          (entry) => entry.status,
        ),
        ["invalid", "pending"],
      );
      assert.includeMembers(
        (recovered?.events || []).map((event) => event.stage),
        [
          "recovered-output-validation-failed",
          "repair-started",
          "waiting-user",
        ],
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("fails recovered workflow replies recoverably without repair on empty end_turn", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
    });
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-empty",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => adapter,
          dependencyProbe: async () => ({ ok: true }),
          maxRepairRounds: 3,
        },
      });

      let caught: unknown;
      try {
        await replyAcpSkillRun({
          requestId: workspace.requestId,
          message: "continue after restart",
        });
      } catch (error) {
        caught = error;
      }

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      const stages = (recovered?.events || []).map((event) => event.stage);
      assert.instanceOf(caught, Error);
      assert.equal(getPromptCount(), 1);
      assert.equal(recovered?.status, "failed_retriable");
      assert.equal(recovered?.conversationState, "closed");
      assert.equal(recovered?.conversationRecoveryState, "available");
      assert.equal(recovered?.repairRounds, 0);
      assert.deepEqual(await readRunOutputRevisions(workspace.requestId), []);
      assert.include(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "recovered-output-validation-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const preparationOutcome of ["failure", "cancel"] as const) {
    it(`keeps recovered dependency ${preparationOutcome} status and diagnostics aligned`, async function () {
      const root = await mkTempRoot();
      const { entry } = await createSkill(root, { dependencies: ["pandas"] });
      const workspace = await createAcpSkillRunnerWorkspace({
        rootDir: root,
        backendId: ACP_OPENCODE_BACKEND_ID,
        skillId: "demo-skill",
        workflowId: "demo-skill",
        jobId: "job-recovery-dependency-failure",
      });
      let adapterCalls = 0;
      let signalStarted!: () => void;
      const probeStarted = new Promise<void>((resolve) => {
        signalStarted = resolve;
      });
      let releaseProbe: ((result: { ok: boolean }) => void) | undefined;
      try {
        resetAcpSkillRunsForTests();
        upsertAcpSkillRun({
          requestId: workspace.requestId,
          status: "failed_retriable",
          backendId: ACP_OPENCODE_BACKEND_ID,
          backendType: "acp",
          skillId: "demo-skill",
          requestedSkillId: "demo-skill",
          sessionId: "session-recovery-dependency-failure",
          workspaceDir: workspace.workspaceDir,
          runtimeDir: workspace.runtimeDir,
          inputManifestPath: workspace.inputManifestPath,
          resultJsonPath: workspace.resultJsonPath,
          primarySkillDir: entry.sourceDir,
          runnerJson: {
            runtime: { dependencies: ["pandas"] },
            execution_modes: ["interactive"],
            schemas: { output: "assets/output.schema.json" },
          },
          executionMode: "interactive",
          conversationState: "closed",
          conversationRecoveryState: "available",
        });
        let recoveryError: unknown;
        try {
          const recovery = recoverAcpSkillRunConversation({
            requestId: workspace.requestId,
            reason: "reply",
            dependencies: {
              dependencyProbe: async () => {
                signalStarted();
                if (preparationOutcome === "failure")
                  return { ok: false, summary: "recovery probe failed" };
                return new Promise<{ ok: boolean }>((resolve) => {
                  releaseProbe = resolve;
                });
              },
              hostBridgeCliInjection: async () => ({
                available: true,
                endpoint: "http://127.0.0.1:26570/bridge/v2",
                tokenMasked: "token",
                profilePath: path.join(
                  workspace.workspaceDir,
                  ".zotero-bridge/profile.json",
                ),
                readmePath: path.join(
                  workspace.workspaceDir,
                  ".zotero-bridge/README.md",
                ),
                pathInjected: true,
                env: {
                  ZOTERO_BRIDGE_PROFILE: path.join(
                    workspace.workspaceDir,
                    ".zotero-bridge/profile.json",
                  ),
                  ZOTERO_BRIDGE_TOKEN: "secret",
                },
              }),
              createAdapter: async () => {
                adapterCalls += 1;
                throw new Error("failed recovery preparation launched adapter");
              },
            },
          }).catch((error) => {
            recoveryError = error;
          });
          if (preparationOutcome === "cancel") {
            await probeStarted;
            await cancelAcpSkillRun(workspace.requestId);
          }
          await recovery;
          releaseProbe?.({ ok: true });
          await Promise.resolve();
        } catch (error) {
          recoveryError = error;
        }

        const record = getAcpSkillRunRecord(workspace.requestId);
        const resultEvent = record?.events.find(
          (event) => event.stage === "runtime-dependencies-resolved",
        );
        assert.instanceOf(recoveryError, Error);
        if (preparationOutcome === "cancel") {
          assert.equal(record?.status, "canceled");
          assert.notEqual(record?.runtimeDependencyStatus, "ready");
        } else {
          assert.equal(record?.runtimeDependencyStatus, "failed");
          assert.deepEqual(record?.runtimeDependencies, ["pandas"]);
          assert.match(
            String(record?.runtimeDependencyError || ""),
            /recovery probe failed/i,
          );
          assert.equal(resultEvent?.level, "error");
        }
        assert.equal(adapterCalls, 0);
      } finally {
        releaseProbe?.({ ok: true });
        await flushAcpSkillRunRuntimeFileWritesForTests();
        await flushAcpSkillRunAuditTrailWritesForTests();
        await fs.rm(root, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 100,
        });
      }
    });
  }

  it("does not treat a local cancelRequested flag as backend cancellation", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      cancelRequested: true,
      assistantText:
        '{"__SKILL_DONE__":false,"message":"Continue","ui_hints":{}}',
    });
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-cancel-end-turn",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => adapter,
          dependencyProbe: async () => ({ ok: true }),
          maxRepairRounds: 3,
        },
      });

      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue after restart",
      });

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      const stages = (recovered?.events || []).map((event) => event.stage);
      assert.equal(getPromptCount(), 1);
      assert.equal(recovered?.status, "waiting_user");
      assert.equal(recovered?.conversationState, "active");
      assert.equal(recovered?.conversationRecoveryState, "connected");
      assert.equal(recovered?.activePrompt, false);
      assert.equal(recovered?.replyState, "idle");
      assert.equal(recovered?.repairRounds, 0);
      assert.equal(recovered?.promptInterruptState, "idle");
      assert.notInclude(stages, "interrupt-confirmed");
      assert.notInclude(stages, "acp-prompt-no-output");
      assert.notInclude(stages, "recovered-output-validation-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("repairs recovered workflow replies when empty end_turn had observable ACP activity", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    const { adapter, getPromptCount } = createPromptStopAdapter({
      stopReason: "end_turn",
      updates: (promptCount) =>
        promptCount === 1
          ? [
              {
                sessionUpdate: "tool_call",
                toolCallId: "tool-1",
                title: "Inspect source",
                status: "pending",
                name: "inspect_source",
                input: {},
              },
              {
                sessionUpdate: "tool_call_update",
                toolCallId: "tool-1",
                title: "Inspect source",
                status: "completed",
                output: { ok: true },
              },
            ]
          : [],
      assistantText: (promptCount) =>
        promptCount === 2
          ? JSON.stringify({
              __SKILL_DONE__: false,
              message: "Need one more recovered answer.",
              ui_hints: {
                prompt: "Continue recovered task?",
                options: ["continue"],
              },
            })
          : undefined,
    });
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-empty-with-activity",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => adapter,
          dependencyProbe: async () => ({ ok: true }),
          maxRepairRounds: 3,
        },
      });

      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue after restart",
      });

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      const stages = (recovered?.events || []).map((event) => event.stage);
      assert.equal(getPromptCount(), 2);
      assert.equal(recovered?.status, "waiting_user");
      assert.equal(recovered?.repairRounds, 1);
      assert.equal(recovered?.validationStatus, "pending");
      assert.include(stages, "recovered-output-validation-failed");
      assert.include(stages, "repair-started");
      assert.notInclude(stages, "acp-prompt-no-output");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("records parent workflow identity from host orchestration context for sequence steps", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "topic-synthesis-finalize",
    });
    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
          parameter: { language: "zh-CN" },
        },
        orchestrationContext: {
          workflowId: "create-topic-synthesis",
          workflowLabel: "Create Topic Synthesis",
          workflowRunId: "workflow-run-create-1",
          jobId: "job-create-1",
          sequenceStepId: "finalize",
          finalStepId: "finalize",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "topic-synthesis-finalize": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => createFinalOutputAdapter({ ok: true }),
          dependencyProbe: async () => ({ ok: true }),
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });

      assert.equal(result.status, "succeeded");
      const record = getAcpSkillRunRecord(result.requestId);
      assert.equal(record?.workflowId, "create-topic-synthesis");
      assert.equal(record?.workflowLabel, "Create Topic Synthesis");
      assert.equal(record?.runId, "workflow-run-create-1");
      assert.equal(record?.jobId, "job-create-1");
      assert.equal(record?.skillId, "topic-synthesis-finalize");
      assert.equal(
        (record?.requestPayload as { parameter?: Record<string, unknown> })
          ?.parameter?.workflowId,
        undefined,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("recovers sequence final-step apply from workflow task ownership when stored workflow id is the skill id", async function () {
    this.timeout(6000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "topic-synthesis-finalize",
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "topic-synthesis-finalize",
      workflowId: "topic-synthesis-finalize",
      jobId: "job-finalize",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root);
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
    try {
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      recordWorkflowTaskUpdate(
        makeAcpWorkflowTaskJob({
          requestId: workspace.requestId,
          workflowId: recoveryWorkflow.workflowId,
          backendId: ACP_OPENCODE_BACKEND_ID,
          state: "running",
        }),
      );
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        workflowId: "topic-synthesis-finalize",
        skillId: "topic-synthesis-finalize",
        requestedSkillId: "topic-synthesis-finalize",
        sessionId: "session-recovered-finalize",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "pending",
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
        },
      });
      resetAcpWorkflowWorkspaceRegistryForTests();

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => createFinalOutputAdapter({ ok: true }),
          dependencyProbe: async () => ({ ok: true }),
        },
      });
      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue finalize",
      });

      const recovered = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(recovered?.status, "succeeded");
      assert.equal(recovered?.applyResultState, "succeeded");
      assert.equal(recovered?.workflowId, "topic-synthesis-finalize");
      assert.includeMembers(
        (recovered?.events || []).map((event) => event.stage),
        ["recovered-output-validation-succeeded", "apply-succeeded"],
      );
      assert.equal(
        listWorkflowTasks().find(
          (task) => task.requestId === workspace.requestId,
        )?.state,
        "succeeded",
      );
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("continues downstream sequence steps after a recovered non-final step succeeds", async function () {
    this.timeout(6000);
    const root = await mkTempRoot();
    const prepare = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "prepare-skill",
    });
    const core = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "core-skill",
    });
    const finalize = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "finalize-skill",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root, {
      finalSkillId: "finalize-skill",
    });
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
    const backend = createBackend({ id: ACP_OPENCODE_BACKEND_ID });
    const workflowRunId = "workflow-run-sequence-recovery";
    const jobId = "job-sequence-recovery";
    const sequenceRequest = {
      kind: "skillrunner.sequence.v1" as const,
      steps: [
        {
          id: "prepare",
          skill_id: "prepare-skill",
          mode: "interactive",
          workspace: "new" as const,
        },
        {
          id: "core",
          skill_id: "core-skill",
          mode: "interactive",
          workspace: "reuse-workflow" as const,
        },
        {
          id: "finalize",
          skill_id: "finalize-skill",
          mode: "interactive",
          workspace: "reuse-workflow" as const,
        },
      ],
      final_step_id: "finalize",
    };
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: ACP_OPENCODE_BACKEND_ID,
      skillId: "prepare-skill",
      workflowId: recoveryWorkflow.workflowId,
      jobId,
      workflowWorkspace: {
        mode: "new",
        workflowRunId,
      },
    });
    const adapterOutputs = [
      { ok: true, step: "prepare" },
      { ok: true, step: "core" },
      { ok: true, step: "finalize" },
    ];
    const foregroundSelectedRequestIds: string[] = [];
    const foregroundOpenedRequestIds: string[] = [];
    try {
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      initializeSequenceRunState({
        request: sequenceRequest,
        backend,
        providerOptions: { mode: "sequence-test" },
        workflowId: recoveryWorkflow.workflowId,
        workflowLabel: "Recovered Sequence Apply Workflow",
        workflowRunId,
        jobId,
      });
      applySequenceRunEvent({
        type: "sequence.step.request_created",
        sequenceRunId: workflowRunId,
        stepIndex: 0,
        requestId: workspace.requestId,
      });
      recordWorkflowTaskUpdate(
        makeAcpWorkflowTaskJob({
          requestId: workspace.requestId,
          workflowId: recoveryWorkflow.workflowId,
          backendId: ACP_OPENCODE_BACKEND_ID,
          state: "running",
        }),
      );
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        workflowId: recoveryWorkflow.workflowId,
        workflowLabel: "Recovered Sequence Apply Workflow",
        runId: workflowRunId,
        jobId,
        sequenceStepId: "prepare",
        sequenceFinalStepId: "finalize",
        skillId: "prepare-skill",
        requestedSkillId: "prepare-skill",
        sessionId: "session-recovered-prepare",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: prepare.entry.sourceDir,
        runnerJson: {
          execution_modes: ["interactive"],
          schemas: { output: "assets/output.schema.json" },
        },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        applyResultState: "pending",
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "prepare-skill",
          fetch_type: "result",
        },
      });

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          scanRegistry: async () => ({
            entries: [prepare.entry, core.entry, finalize.entry],
            entriesById: {
              "prepare-skill": prepare.entry,
              "core-skill": core.entry,
              "finalize-skill": finalize.entry,
            },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () =>
            createFinalOutputAdapter(adapterOutputs.shift() || { ok: true }),
          dependencyProbe: async () => ({ ok: true }),
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
          acpSkillRunForeground: {
            selectAcpSkillRun: (requestId) => {
              foregroundSelectedRequestIds.push(requestId);
              selectAcpSkillRun(requestId);
            },
            openAssistantWorkspaceSidebar: async (input) => {
              foregroundOpenedRequestIds.push(
                String(input?.requestId || "").trim(),
              );
              return true;
            },
          },
        },
      });
      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue prepare",
      });

      const runs = listAcpSkillRuns();
      const coreRun = runs.find((run) => run.sequenceStepId === "core");
      const finalizeRun = runs.find((run) => run.sequenceStepId === "finalize");
      assert.equal(
        getAcpSkillRunRecord(workspace.requestId)?.status,
        "succeeded",
      );
      assert.equal(
        getAcpSkillRunRecord(workspace.requestId)?.applyResultState,
        "succeeded",
      );
      assert.equal(coreRun?.status, "succeeded");
      assert.equal(finalizeRun?.status, "succeeded");
      assert.isFalse(hasAcpSkillRunController(workspace.requestId));
      assert.isFalse(hasAcpSkillRunController(coreRun?.requestId || ""));
      assert.isFalse(hasAcpSkillRunController(finalizeRun?.requestId || ""));
      assert.equal(coreRun?.workspaceDir, workspace.workspaceDir);
      assert.equal(finalizeRun?.workspaceDir, workspace.workspaceDir);
      assert.deepEqual(foregroundSelectedRequestIds, [
        coreRun?.requestId,
        finalizeRun?.requestId,
      ]);
      assert.deepEqual(foregroundOpenedRequestIds, [
        coreRun?.requestId,
        finalizeRun?.requestId,
      ]);
      assert.equal(
        buildAcpSkillRunPanelSnapshot({}).selectedRun?.requestId,
        finalizeRun?.requestId,
      );
      assert.equal(finalizeRun?.applyResultState, "succeeded");
      assert.equal(coreRun?.workflowId, recoveryWorkflow.workflowId);
      assert.equal(finalizeRun?.workflowId, recoveryWorkflow.workflowId);
      assert.equal(coreRun?.sequenceFinalStepId, "finalize");
      assert.equal(finalizeRun?.skillId, "finalize-skill");
      assert.include(
        formatPortablePathForTest(coreRun?.runtimeDir || ""),
        "/.acp/core-skill.1",
      );
      assert.include(
        formatPortablePathForTest(finalizeRun?.runtimeDir || ""),
        "/.acp/finalize-skill.1",
      );
      assert.notEqual(coreRun?.runtimeDir, finalizeRun?.runtimeDir);
      await flushAcpSkillRunAuditTrailWritesForTests();
      const coreRunJson = JSON.parse(
        await waitForTextFile(coreRun?.auditTrail?.files.run || ""),
      );
      const finalizeRunJson = JSON.parse(
        await waitForTextFile(finalizeRun?.auditTrail?.files.run || ""),
      );
      assert.equal(coreRunJson.requestId, coreRun?.requestId);
      assert.equal(finalizeRunJson.requestId, finalizeRun?.requestId);
      assert.include(
        formatPortablePathForTest(coreRun?.auditTrail?.files.run || ""),
        "/.acp/core-skill.1/run.json",
      );
      assert.include(
        formatPortablePathForTest(finalizeRun?.auditTrail?.files.run || ""),
        "/.acp/finalize-skill.1/run.json",
      );
      assert.equal(
        listWorkflowTasks().find(
          (task) => task.requestId === workspace.requestId,
        )?.state,
        "succeeded",
      );
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("starts a fresh recovered prompt after a previous reply rejected", async function () {
    const root = await mkTempRoot();
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job",
    });
    let promptCalls = 0;
    let resolveSecondPromptStarted: (() => void) | null = null;
    let releaseSecondPrompt: (() => void) | null = null;
    const secondPromptStarted = new Promise<void>((resolve) => {
      resolveSecondPromptStarted = resolve;
    });
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async () => {
        promptCalls += 1;
        if (promptCalls === 1) {
          throw new Error("first recovered prompt failed");
        }
        resolveSecondPromptStarted?.();
        await new Promise<void>((resolve) => {
          releaseSecondPrompt = resolve;
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "failed_retriable",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-chain",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });

      try {
        await replyAcpSkillRun({
          requestId: workspace.requestId,
          message: "first",
        });
        assert.fail("expected first recovered reply to fail");
      } catch (error) {
        assert.include(
          error instanceof Error ? error.message : String(error),
          "first recovered prompt failed",
        );
      }

      const failedRecord = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(failedRecord?.status, "failed_retriable");
      assert.equal(failedRecord?.activePrompt, false);
      assert.equal(failedRecord?.replyState, "rejected");

      const secondReply = replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "second",
      });
      await secondPromptStarted;

      const resumedRecord = getAcpSkillRunRecord(workspace.requestId);
      const resumedRegions = await readAcpSkillRunWorkspaceRegions({
        requestId: workspace.requestId,
        kinds: ["owner-control"],
      });
      assert.equal(resumedRecord?.status, "running");
      assert.equal(resumedRecord?.activePrompt, true);
      assert.equal(resumedRecord?.replyState, "accepted");
      assert.equal(resumedRecord?.promptInterruptState, "idle");
      assert.equal(resumedRegions["owner-control"]?.status, "running");
      assert.equal(resumedRegions["owner-control"]?.hint.kind, "running");

      releaseSecondPrompt?.();
      await secondReply;

      assert.equal(promptCalls, 2);
      const settledRecord = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(settledRecord?.status, "waiting_user");
      assert.equal(settledRecord?.activePrompt, false);
      assert.equal(settledRecord?.replyState, "idle");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("uses conversation-only settlement for explicitly recovered terminal sessions", async function () {
    const root = await mkTempRoot();
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-workflow",
      jobId: "job-terminal-conversation",
    });
    const prompts: string[] = [];
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener) => {
        updateListener = listener;
        return () => undefined;
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async ({ message }) => {
        prompts.push(message);
        await updateListener?.({
          sessionId: "session-terminal-recovered",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                prompts.length === 1
                  ? "ordinary answer"
                  : '{"__SKILL_DONE__":true,"result":"transcript only"}',
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "succeeded",
        backendStatus: "succeeded",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        workflowId: "demo-workflow",
        skillId: "demo-skill",
        sessionId: "session-terminal-recovered",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        conversationState: "closed",
        conversationRecoveryState: "available",
        outputConvergenceState: "final",
        validationStatus: "valid",
        applyResultState: "succeeded",
        appliedAt: "2026-08-08T00:00:00.000Z",
        resultJson: { stable: true },
      });
      const before = getAcpSkillRunRecord(workspace.requestId)!;
      const revisionsBefore = await readRunOutputRevisions(workspace.requestId);

      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "connect",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });
      assert.deepEqual(prompts, [], "Connect must not send a prompt");

      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "plain follow-up",
      });
      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "completion-shaped follow-up",
      });

      const after = getAcpSkillRunRecord(workspace.requestId)!;
      assert.deepEqual(prompts, [
        "plain follow-up",
        "completion-shaped follow-up",
      ]);
      assert.equal(after.status, before.status);
      assert.equal(after.backendStatus, before.backendStatus);
      assert.equal(after.applyResultState, before.applyResultState);
      assert.equal(after.appliedAt, before.appliedAt);
      assert.deepEqual(after.resultJson, before.resultJson);
      assert.equal(after.outputConvergenceState, before.outputConvergenceState);
      assert.deepEqual(
        await readRunOutputRevisions(workspace.requestId),
        revisionsBefore,
      );
      assert.notInclude(
        after.events.map((event) => event.stage),
        "recovered-output-validation-succeeded",
      );
    } finally {
      await disconnectAcpSkillRun(workspace.requestId).catch(() => undefined);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("connect and disconnect actions recover then detach without ending session", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-connect",
      status: "succeeded",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-1",
      conversationState: "closed",
      conversationRecoveryState: "available",
    });
    let disconnected = false;
    setAcpSkillRunRecoveryHandlerForTests(async ({ requestId, reason }) => {
      assert.equal(requestId, "run-connect");
      assert.equal(reason, "connect");
      registerAcpSkillRunController(
        requestId,
        {
          cancel: async () => undefined,
          reply: async () => undefined,
          disconnect: async () => {
            disconnected = true;
          },
        },
        undefined,
        "post-terminal-conversation",
      );
    });

    await connectAcpSkillRun("run-connect");
    assert.equal(
      getAcpSkillRunRecord("run-connect")?.conversationRecoveryState,
      "connected",
    );

    await disconnectAcpSkillRun("run-connect");
    const record = getAcpSkillRunRecord("run-connect");
    assert.isTrue(disconnected);
    assert.equal(record?.conversationState, "closed");
    assert.equal(record?.conversationRecoveryState, "available");
  });

  it("requires explicit terminal Connect and freezes workflow evidence across replies", async function () {
    resetAcpSkillRunsForTests();
    const requestId = "run-terminal-conversation";
    const replies: string[] = [];
    upsertAcpSkillRun({
      requestId,
      status: "failed",
      backendStatus: "failed",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-terminal-conversation",
      conversationState: "closed",
      conversationRecoveryState: "available",
      applyResultState: "failed",
      resultJson: { stable: true },
      error: "original apply failure",
      outputConvergenceState: "final",
    });
    const before = getAcpSkillRunRecord(requestId)!;
    assert.isTrue(isEligibleForPostTerminalAcpSkillRunConversation(before));
    try {
      await replyAcpSkillRun({ requestId, message: "must connect first" });
      assert.fail("expected detached terminal reply to be rejected");
    } catch (error) {
      assert.match(String(error), /connect/i);
    }
    setAcpSkillRunRecoveryHandlerForTests(async ({ reason }) => {
      assert.equal(reason, "connect");
      registerAcpSkillRunController(
        requestId,
        {
          cancel: async () => undefined,
          reply: async (message) => {
            replies.push(message);
          },
          disconnect: async () => undefined,
        },
        undefined,
        "post-terminal-conversation",
      );
    });

    await connectAcpSkillRun(requestId);
    await replyAcpSkillRun({ requestId, message: "ordinary prose" });
    await replyAcpSkillRun({
      requestId,
      message: '{"__SKILL_DONE__":true,"result":"ignored"}',
    });

    const after = getAcpSkillRunRecord(requestId)!;
    assert.deepEqual(replies, [
      "ordinary prose",
      '{"__SKILL_DONE__":true,"result":"ignored"}',
    ]);
    assert.equal(after.status, before.status);
    assert.equal(after.backendStatus, before.backendStatus);
    assert.equal(after.applyResultState, before.applyResultState);
    assert.deepEqual(after.resultJson, before.resultJson);
    assert.equal(after.outputConvergenceState, before.outputConvergenceState);
    assert.equal(after.error, "original apply failure");
    assert.equal(after.conversationRecoveryState, "connected");

    assert.throws(() => archiveAcpSkillRun(requestId), /disconnect.*archiv/i);
    await disconnectAcpSkillRun(requestId);
    assert.doesNotThrow(() => archiveAcpSkillRun(requestId));
  });

  it("does not accept terminal replies through a workflow-purpose controller", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-terminal-controller-race",
      status: "succeeded",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-terminal-controller-race",
      conversationState: "active",
      conversationRecoveryState: "connected",
      applyResultState: "succeeded",
    });
    registerAcpSkillRunController("run-terminal-controller-race", {
      cancel: async () => undefined,
      reply: async () => undefined,
    });

    try {
      await replyAcpSkillRun({
        requestId: "run-terminal-controller-race",
        message: "too early",
      });
      assert.fail("expected workflow controller terminal reply rejection");
    } catch (error) {
      assert.match(String(error), /connect/i);
    }
  });

  it("settles disconnect state and releases controller when detach rejects", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-disconnect-reject",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-disconnect-reject",
      activePrompt: true,
      connectionActionState: "idle",
      conversationState: "active",
      conversationRecoveryState: "connected",
    });
    registerAcpSkillRunController("run-disconnect-reject", {
      cancel: async () => undefined,
      disconnect: async () => {
        throw new Error("adapter close failed");
      },
    });

    await disconnectAcpSkillRun("run-disconnect-reject");

    const record = getAcpSkillRunRecord("run-disconnect-reject");
    const detachError = (record?.events || []).find(
      (event) => event.stage === "disconnect-detach-error",
    );
    assert.equal(record?.connectionActionState, "idle");
    assert.equal(record?.conversationState, "closed");
    assert.equal(record?.conversationRecoveryState, "available");
    assert.equal(record?.activePrompt, false);
    assert.isFalse(hasAcpSkillRunController("run-disconnect-reject"));
    assert.equal(detachError?.level, "warn");
    assert.equal(detachError?.details?.error, "adapter close failed");
  });

  it("bounds a stalled disconnect and preserves remote recovery", async function () {
    this.timeout(5000);
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-disconnect-stalled",
      status: "waiting_user",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-disconnect-stalled",
      activePrompt: false,
      connectionActionState: "idle",
      conversationState: "active",
      conversationRecoveryState: "connected",
    });
    registerAcpSkillRunController("run-disconnect-stalled", {
      cancel: async () => undefined,
      disconnect: async () => new Promise(() => undefined),
    });

    const startedAt = Date.now();
    await disconnectAcpSkillRun("run-disconnect-stalled");

    assert.isBelow(Date.now() - startedAt, 2800);
    const record = getAcpSkillRunRecord("run-disconnect-stalled");
    assert.equal(record?.status, "waiting_user");
    assert.equal(record?.conversationState, "closed");
    assert.equal(record?.conversationRecoveryState, "available");
    assert.isFalse(hasAcpSkillRunController("run-disconnect-stalled"));
    assert.include(
      (record?.events || []).map((event) => event.stage),
      "disconnect-detach-error",
    );
  });

  it("does not mark connect succeeded after recovery already detached the session", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-connect-timeout",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-connect-timeout",
      conversationState: "closed",
      conversationRecoveryState: "available",
    });
    setAcpSkillRunRecoveryHandlerForTests(async ({ requestId, reason }) => {
      assert.equal(requestId, "run-connect-timeout");
      assert.equal(reason, "connect");
      upsertAcpSkillRun({
        requestId,
        activePrompt: false,
        conversationState: "closed",
        conversationRecoveryState: "available",
        connectionActionState: "idle",
        event: {
          stage: "disconnect-completed",
          message: "ACP skill run local connection detached.",
          level: "info",
          details: { recovered: true },
        },
      });
    });

    try {
      await connectAcpSkillRun("run-connect-timeout");

      const record = getAcpSkillRunRecord("run-connect-timeout");
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.include(stages, "disconnect-completed");
      assert.notInclude(stages, "connect-succeeded");
    } finally {
      setAcpSkillRunRecoveryHandlerForTests(null);
    }
  });

  it("keeps a cancelled recovered prompt out of convergence", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-recovered-interrupt",
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "late text after interrupt" },
          },
        });
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled" };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-interrupt",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });
      const replyPromise = replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue recovered prompt",
      });
      await promptStarted;

      await interruptAcpSkillRunCurrentTurn(workspace.requestId);
      await replyPromise;

      const record = getAcpSkillRunRecord(workspace.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 0);
      assert.equal(record?.conversationState, "active");
      assert.equal(record?.conversationRecoveryState, "connected");
      assert.equal(record?.activePrompt, false);
      assert.equal(record?.status, "waiting_user");
      assert.notEqual(record?.status, "canceled");
      assert.include(stages, "interrupt-requested");
      assert.include(stages, "interrupt-confirmed");
      assert.equal(record?.promptInterruptState, "confirmed");
      assert.notInclude(stages, "recovered-output-validation-failed");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("force-stops an unresponsive recovered prompt as recoverable", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-recovered-force-interrupt",
    });
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async () => {
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
        releasePrompt?.();
      },
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-force-interrupt",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
          promptInterruptGraceMs: 5,
        },
      });
      const replyPromise = replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue recovered prompt",
      });
      await promptStarted;
      await interruptAcpSkillRunCurrentTurn(workspace.requestId);
      await replyPromise;

      for (let index = 0; index < 40; index += 1) {
        if (
          getAcpSkillRunRecord(workspace.requestId)?.conversationState ===
          "closed"
        ) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const record = getAcpSkillRunRecord(workspace.requestId);
      assert.equal(record?.promptInterruptState, "forced");
      assert.equal(record?.status, "waiting_user");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.activePrompt, false);
      assert.equal(closeCalls, 1);
      assert.include(
        (record?.events || []).map((event) => event.stage),
        "interrupt-forced",
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("disconnects a recovered active prompt recoverably when hard timeout expires", async function () {
    this.timeout(5000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    const workspace = await createAcpSkillRunnerWorkspace({
      rootDir: root,
      backendId: "backend-acp",
      skillId: "demo-skill",
      workflowId: "demo-skill",
      jobId: "job-recovered-hard-timeout",
    });
    let releasePrompt: (() => void) | null = null;
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: true,
        canResumeSession: true,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: () => () => undefined,
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "unused" }),
      loadSession: async ({ sessionId }) => ({ sessionId }),
      resumeSession: async ({ sessionId }) => ({ sessionId }),
      prompt: async () => {
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled", cancelRequested: true };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
        releasePrompt?.();
      },
    };
    try {
      resetAcpSkillRunsForTests();
      upsertAcpSkillRun({
        requestId: workspace.requestId,
        status: "waiting_user",
        backendId: ACP_OPENCODE_BACKEND_ID,
        backendType: "acp",
        skillId: "demo-skill",
        requestedSkillId: "demo-skill",
        sessionId: "session-recovered-hard-timeout",
        workspaceDir: workspace.workspaceDir,
        runtimeDir: workspace.runtimeDir,
        inputManifestPath: workspace.inputManifestPath,
        resultJsonPath: workspace.resultJsonPath,
        primarySkillDir: entry.sourceDir,
        runnerJson: { execution_modes: ["interactive"] },
        executionMode: "interactive",
        conversationState: "closed",
        conversationRecoveryState: "available",
        requestPayload: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "interactive",
            hard_timeout_seconds: 1,
          },
        },
      });
      await recoverAcpSkillRunConversation({
        requestId: workspace.requestId,
        reason: "reply",
        dependencies: {
          createAdapter: async () => fakeAdapter,
          dependencyProbe: async () => ({ ok: true }),
        },
      });

      await replyAcpSkillRun({
        requestId: workspace.requestId,
        message: "continue recovered prompt",
      });

      const record = getAcpSkillRunRecord(workspace.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 1);
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.notEqual(record?.status, "failed");
      assert.notEqual(record?.status, "canceled");
      assert.include(stages, "hard-timeout-disconnect-requested");
      assert.include(stages, "disconnect-completed");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("disconnects an active ACP skill prompt without validating stale output", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-disconnect-active" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "not valid json after disconnect",
            },
          },
        });
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled" };
      },
      cancel: async () => {
        cancelCalls += 1;
        releasePrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };

    try {
      const runPromise = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await promptStarted;
      const requestId = listAcpSkillRuns()[0]?.requestId || "";

      await disconnectAcpSkillRun(requestId);
      const result = await runPromise;
      const record = getAcpSkillRunRecord(requestId);
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "deferred");
      assert.equal(result.backendStatus, "running");
      assert.deepInclude(result.responseJson as Record<string, unknown>, {
        status: "disconnected",
      });
      assert.equal(record?.status, "running");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 1);
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "result-file-fallback-skipped");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("disconnects an active ACP skill prompt even when cancel rejects", async function () {
    resetAcpSkillRunsForTests();
    const root = await mkTempRoot();
    const { entry } = await createSkill(root);
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let resolvePromptStarted: () => void = () => undefined;
    let releasePrompt: (() => void) | null = null;
    const promptStarted = new Promise<void>((resolve) => {
      resolvePromptStarted = resolve;
    });
    let cancelCalls = 0;
    let closeCalls = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-disconnect-reject" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "ignored after disconnect cancel failure",
            },
          },
        });
        resolvePromptStarted();
        await new Promise<void>((resolve) => {
          releasePrompt = resolve;
        });
        return { stopReason: "cancelled" };
      },
      cancel: async () => {
        cancelCalls += 1;
        throw new Error("cancel notification failed");
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
        releasePrompt?.();
      },
    };

    try {
      const runPromise = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await promptStarted;
      const requestId = listAcpSkillRuns()[0]?.requestId || "";

      await disconnectAcpSkillRun(requestId);
      const result = await runPromise;
      const record = getAcpSkillRunRecord(requestId);
      const stages = (record?.events || []).map((event) => event.stage);

      assert.equal(result.status, "deferred");
      assert.equal(result.backendStatus, "running");
      assert.deepInclude(result.responseJson as Record<string, unknown>, {
        status: "disconnected",
      });
      assert.equal(record?.status, "running");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.connectionActionState, "idle");
      assert.equal(cancelCalls, 1);
      assert.equal(closeCalls, 1);
      assert.include(stages, "disconnect-cancel-failed");
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "result-file-fallback-skipped");
      assert.notInclude(stages, "repair-started");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("cancels and hides a detached recoverable run without requiring a live controller", async function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-detached-cancel",
      status: "running",
      backendId: "backend-acp",
      backendType: "acp",
      sessionId: "session-detached",
      conversationState: "closed",
      conversationRecoveryState: "available",
    });

    await cancelAcpSkillRun("run-detached-cancel");

    const record = getAcpSkillRunRecord("run-detached-cancel");
    assert.equal(record?.status, "canceled");
    assert.equal(record?.conversationState, "ended");
    assert.equal(record?.conversationRecoveryState, "unavailable");
    assert.isString(record?.removedAt);
    const snapshot = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: "run-detached-cancel",
    });
    assert.isUndefined(snapshot.selectedRun);
    assert.isFalse(
      snapshot.runs.some((run) => run.requestId === "run-detached-cancel"),
    );
  });

  it("archives terminal ACP skill runs without deleting persisted diagnostics", function () {
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "run-terminal-archive",
      status: "succeeded",
      backendId: "backend-acp",
      backendType: "acp",
      conversationState: "ended",
      conversationRecoveryState: "unavailable",
      event: {
        stage: "finished",
        message: "Finished.",
        level: "info",
      },
    });

    archiveAcpSkillRun("run-terminal-archive");

    const record = getAcpSkillRunRecord("run-terminal-archive");
    assert.equal(record?.status, "succeeded");
    assert.isString(record?.archivedAt);
    assert.isString(record?.removedAt);
    assert.isAtLeast(record?.events.length || 0, 2);
    const snapshot = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: "run-terminal-archive",
    });
    assert.isUndefined(snapshot.selectedRun);
    assert.isFalse(
      snapshot.runs.some((run) => run.requestId === "run-terminal-archive"),
    );
  });

  it("materializes skill, repairs invalid turn output, and returns provider result", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, { dependencies: ["pandas"] });
    let promptCount = 0;
    let newSessionCount = 0;
    let closeCount = 0;
    const promptSessionIds: string[] = [];
    const promptMessages: string[] = [];
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let launchedBackend: BackendInstance | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => {
        newSessionCount += 1;
        return { sessionId: "session-shared" };
      },
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId, message }) => {
        promptSessionIds.push(sessionId);
        promptMessages.push(message);
        promptCount += 1;
        await updateListener?.({
          sessionId: `session-${promptCount}`,
          update: {
            sessionUpdate: "agent_thought_chunk",
            content: { type: "text", text: "I will run the skill." },
          },
        });
        await updateListener?.({
          sessionId: `session-${promptCount}`,
          update: {
            sessionUpdate: "tool_call",
            toolCallId: "tool-1",
            title: "Run skill",
            status: "pending",
            name: "run_skill",
            input: { skill: "demo-skill" },
          },
        });
        await updateListener?.({
          sessionId: `session-${promptCount}`,
          update: {
            sessionUpdate: "plan",
            entries: [
              { content: "Generate structured result", status: "in_progress" },
            ],
          },
        });
        await updateListener?.({
          sessionId: `session-${promptCount}`,
          update: {
            sessionUpdate: "tool_call_update",
            toolCallId: "tool-1",
            title: "Run skill",
            status: "completed",
            output: { ok: true },
          },
        });
        await updateListener?.({
          sessionId: `session-${promptCount}`,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount === 1
                  ? "This is not JSON."
                  : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCount += 1;
      },
    };
    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async (args) => {
          launchedBackend = args.backend;
          return fakeAdapter;
        },
        dependencyProbe: async () => ({ ok: true }),
        maxRepairRounds: 3,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    assert.equal(result.status, "succeeded");
    assert.equal(result.fetchType, "result");
    assert.equal((result.resultJson as { ok?: boolean }).ok, true);
    assert.equal(promptCount, 2);
    assert.equal(newSessionCount, 1);
    assert.deepEqual(promptSessionIds, ["session-shared", "session-shared"]);
    assert.equal(closeCount, 0);
    assert.equal(launchedBackend?.command, "uv");
    assert.deepEqual(launchedBackend?.args?.slice(0, 5), [
      "run",
      "--isolated",
      "--with",
      "pandas",
      "--",
    ]);
    const launchedNestedArgs = launchedBackend?.args?.slice(5) || [];
    const launchedNestedText = launchedNestedArgs.join("\n");
    assert.match(launchedNestedText, /npx/i);
    assert.include(launchedNestedText, "codex");
    assert.include(launchedNestedText, "acp");
    if (
      process.platform === "win32" &&
      /(?:^|[\\/])(?:pwsh|powershell)(?:\.exe)?$/i.test(
        launchedNestedArgs[0] || "",
      )
    ) {
      assert.isTrue(
        launchedNestedArgs.includes("-File") ||
          launchedNestedArgs.includes("-Command"),
      );
    }
    const preparedRun = getAcpSkillRunRecord(result.requestId);
    const response = {
      workspaceDir: (result as { workspaceDir?: string }).workspaceDir,
      requestedSkillProxyPath: preparedRun?.requestedSkillProxyPath,
    };
    assert.deepEqual(preparedRun?.runtimeDependencies, ["pandas"]);
    assert.equal(
      (result.responseJson as { result?: { resolution?: string } }).result
        ?.resolution,
      "workflow-result-context",
    );
    assert.isString((result as { resultJsonPath?: string }).resultJsonPath);
    assert.isString((result as { workspaceDir?: string }).workspaceDir);
    assert.isAtLeast(preparedRun?.skillRoots?.length || 0, 1);
    assert.isString(preparedRun?.sharedSkillCatalogPath);
    assert.equal(preparedRun?.proxySkillCount, 2);
    assert.isAtLeast(preparedRun?.proxySkillRoots?.length || 0, 1);
    assert.isString(preparedRun?.requestedSkillProxyPath);
    assert.isString(
      (
        preparedRun?.events.find(
          (entry) => entry.stage === "run-instructions-materialized",
        )?.details as { path?: string } | undefined
      )?.path,
    );
    assert.include(
      promptMessages[0] || "",
      "[Zotero Agents ACP Skills startup context]",
    );
    assert.include(promptMessages[0] || "", "ACP Skills run executor");
    assert.include(promptMessages[0] || "", "zotero-bridge-cli");
    assert.include(promptMessages[0] || "", "$demo-skill");
    assert.include(promptMessages[0] || "", "# Inputs");
    assert.include(promptMessages[0] || "", "# Parameters");
    assert.include(promptMessages[0] || "", "ACP run context:");
    assert.include(promptMessages[0] || "", "Requested skill proxy:");
    assert.notInclude(
      promptMessages[0] || "",
      "Target output contract details:",
    );
    assert.include(
      promptMessages[1] || "",
      "Your previous output did not satisfy the Skill Runner output contract.",
    );
    assert.notInclude(
      promptMessages[1] || "",
      "[Zotero Agents ACP Skills startup context]",
    );
    const runInstructions = await fs.readFile(
      path.join(response.workspaceDir || "", "AGENTS.md"),
      "utf8",
    );
    assert.include(runInstructions, "# Run Execution Instructions");
    assert.include(runInstructions, "Engine workspace directory: `./.codex`");
    assert.include(
      runInstructions,
      "Engine skill directory: `./.codex/skills`",
    );
    assert.include(runInstructions, "runtime-patched `SKILL.md`");
    const proxySkillMd = await fs.readFile(
      path.join(response.requestedSkillProxyPath || "", "SKILL.md"),
      "utf8",
    );
    const resourceIndex = proxySkillMd.indexOf(
      "## Zotero Agents ACP Thin Proxy Resource Mapping",
    );
    const originalBodyIndex = proxySkillMd.indexOf("# Demo Skill");
    const runtimeIndex = proxySkillMd.indexOf("Runtime Enforcement");
    const outputIndex = proxySkillMd.indexOf("## Output Format Contract");
    const detailsIndex = proxySkillMd.indexOf("### Output Contract Details");
    const modeIndex = proxySkillMd.indexOf(
      "## Execution Mode: AUTO (Non-Interactive)",
    );
    assert.isTrue(
      [
        resourceIndex,
        originalBodyIndex,
        runtimeIndex,
        outputIndex,
        detailsIndex,
        modeIndex,
      ].every((index) => index >= 0),
      proxySkillMd,
    );
    assert.isBelow(resourceIndex, originalBodyIndex);
    assert.isBelow(originalBodyIndex, runtimeIndex);
    assert.isBelow(runtimeIndex, outputIndex);
    assert.isBelow(outputIndex, detailsIndex);
    assert.isBelow(detailsIndex, modeIndex);
    assert.notInclude(proxySkillMd, "Proxy mode:");
    assert.notInclude(proxySkillMd, "Input manifest:");
    assert.notInclude(proxySkillMd, "Runner result envelope path:");
    assert.notInclude(
      proxySkillMd,
      "Do not write the runner result envelope yourself.",
    );
    assert.notInclude(
      proxySkillMd,
      "Put additional artifacts under the run workspace",
    );
    assert.include(proxySkillMd, "Shared catalog skill root:");
    assert.include(
      proxySkillMd,
      "- Resource root assets: `<shared catalog skill root>/assets`",
    );
    assert.notInclude(proxySkillMd, "## Runtime Output Overrides");
    assert.notInclude(proxySkillMd, "## Execution Mode: INTERACTIVE");
    assert.include(proxySkillMd, "`__SKILL_DONE__`");
    assert.include(proxySkillMd, "Markdown code fences");
    const panelSnapshot = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: result.requestId,
    });
    assert.isObject(panelSnapshot.mcpServer);
    assert.isObject(panelSnapshot.mcpHealth);
    assert.equal(panelSnapshot.selectedRun?.requestId, result.requestId);
    assert.equal(panelSnapshot.selectedRun?.status, "running");
    assert.equal(panelSnapshot.selectedRun?.workflowId, "demo-skill");
    assert.equal(panelSnapshot.selectedRun?.conversationState, "active");
    assert.equal(panelSnapshot.selectedRun?.applyResultState, "pending");
    assert.equal(panelSnapshot.selectedRun?.agentFamily, "codex");
    assert.deepEqual(panelSnapshot.selectedRun?.runtimeDependencies, [
      "pandas",
    ]);
    assert.isString(panelSnapshot.selectedRun?.sharedSkillCatalogPath);
    assert.equal(panelSnapshot.selectedRun?.proxySkillCount, 2);
    assert.isString(panelSnapshot.selectedRun?.requestedSkillProxyPath);
    assert.equal(panelSnapshot.selectedRun?.repairRounds, 1);
    assert.equal(panelSnapshot.selectedRun?.validationStatus, "valid");
    assert.notProperty(panelSnapshot.selectedRun as any, "outputRevisions");
    assert.notProperty(panelSnapshot.selectedRun as any, "transcriptItems");
    assert.isArray(panelSnapshot.transcriptRegion.page?.items);
    const outputRevisions = await readRunOutputRevisions(result.requestId);
    assert.deepEqual(
      outputRevisions.map((entry) => entry.status),
      ["invalid", "final"],
    );
    assert.include(
      outputRevisions[0]?.candidateText || "",
      "This is not JSON.",
    );
    assert.include(outputRevisions[1]?.candidateText || "", "ok");
    assert.isAtLeast(panelSnapshot.selectedRun?.skillRoots?.length || 0, 1);
    assert.isAtLeast(panelSnapshot.selectedRun?.events.length || 0, 5);
    const transcript = await readRunTranscriptItems(result.requestId);
    assert.isAtLeast(transcript.length, 3);
    assert.isTrue(transcript.some((item) => item.kind === "thought"));
    assert.isTrue(transcript.some((item) => item.kind === "message"));
    const assistantMessages = transcript.filter(
      (item) => item.kind === "message" && item.role === "assistant",
    );
    assert.isTrue(
      assistantMessages.some((item) => item.text.includes("- ok: true")),
    );
    assert.isFalse(
      assistantMessages.some((item) => item.text.includes("```json")),
    );
    assert.isFalse(
      assistantMessages.some((item) => item.text.includes("__SKILL_DONE__")),
    );
    assert.isFalse(
      assistantMessages.some((item) => item.text.includes("This is not JSON.")),
    );
    assert.isTrue(assistantMessages.some((item) => item.revision?.count === 2));
    const toolRows = transcript.filter((item) => item.kind === "tool_call");
    assert.lengthOf(toolRows, 1);
    assert.equal(toolRows[0].state, "completed");
    assert.equal(toolRows[0].inputSummary, '{"skill":"demo-skill"}');
    assert.equal(
      panelSnapshot.selectedRun?.planEntries?.[0]?.content,
      "Generate structured result",
    );

    let rejectedReply: unknown;
    try {
      await replyAcpSkillRun({
        requestId: result.requestId,
        message: "Explain the generated digest.",
      });
    } catch (error) {
      rejectedReply = error;
    }
    assert.instanceOf(rejectedReply, Error);
    assert.equal(promptCount, 2);
    assert.deepEqual(promptSessionIds, ["session-shared", "session-shared"]);
    assert.equal(closeCount, 0);

    await endAcpSkillRunSession(result.requestId);
    assert.equal(closeCount, 1);
    const ended = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: result.requestId,
    }).selectedRun;
    assert.equal(ended?.status, "running");
    assert.equal(ended?.conversationState, "ended");
  });

  it("keeps interactive pending turn out of apply until a final reply arrives", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    let promptCount = 0;
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const promptSessionIds: string[] = [];
    const promptModelIds: string[] = [];
    const setModelCalls: string[] = [];
    let currentModelId = "gpt-5@high";
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({
        sessionId: "session-interactive",
        models: {
          currentModelId,
          availableModels: [
            { modelId: "gpt-5@medium", name: "GPT-5 Medium" },
            { modelId: "gpt-5@high", name: "GPT-5 High" },
          ],
        },
      }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptSessionIds.push(sessionId);
        promptModelIds.push(currentModelId);
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount < 3
                  ? JSON.stringify({
                      __SKILL_DONE__: false,
                      message: "Need user confirmation.",
                      ui_hints: {
                        kind: "confirm",
                        prompt: "Confirm completion?",
                        hint: "Choose an option or type a reply.",
                        options: ["Please finish."],
                      },
                    })
                  : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async ({ modelId }) => {
        currentModelId = modelId;
        setModelCalls.push(modelId);
      },
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    let capturedWaiting: NonNullable<
      ReturnType<typeof buildAcpSkillRunPanelSnapshot>["selectedRun"]
    > | null = null;
    let handledWaitingTurns = 0;
    let changedComposerModel = "";
    let autoReplyError: Error | null = null;
    const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
      const snapshot = buildAcpSkillRunPanelSnapshot({});
      const waitingSummary = snapshot.runs.find(
        (entry) => entry.status === "waiting_user",
      );
      const waiting = waitingSummary
        ? buildAcpSkillRunPanelSnapshot({
            selectedRequestId: waitingSummary.requestId,
          }).selectedRun
        : snapshot.selectedRun;
      if (
        handledWaitingTurns >= 2 ||
        promptCount <= handledWaitingTurns ||
        waiting?.status !== "waiting_user"
      ) {
        return;
      }
      handledWaitingTurns += 1;
      const waitingTurn = handledWaitingTurns;
      if (waitingTurn === 1) {
        capturedWaiting = waiting;
      }
      void (async () => {
        if (waitingTurn === 2) {
          await setAcpSkillRunModel({
            requestId: waiting.requestId || "",
            modelId: "gpt-5@high",
          });
          const regions = await readAcpSkillRunWorkspaceRegions({
            requestId: waiting.requestId || "",
            kinds: ["composer"],
          });
          changedComposerModel =
            regions.composer?.runtimeOptions?.model.selectedOptionId || "";
        }
        await replyAcpSkillRun({
          requestId: waiting.requestId || "",
          message:
            waitingTurn === 1
              ? "Please continue."
              : "Please finish with high reasoning.",
        });
      })().catch((error) => {
        autoReplyError =
          error instanceof Error ? error : new Error(String(error));
      });
    });
    const runPromise = executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackendWithRuntimeModels({
        currentRawModelId: "gpt-5@high",
        additionalRawModelIds: ["gpt-5@medium"],
      }),
      providerOptions: {
        acpModelId: "gpt-5@medium",
      },
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
        runtime_options: { execution_mode: "interactive" },
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    });
    const result = await runPromise.finally(() => unsubscribe());
    if (autoReplyError) throw autoReplyError;
    assert.equal(capturedWaiting?.status, "waiting_user");
    assert.equal(capturedWaiting?.conversationState, "active");
    assert.equal(capturedWaiting?.applyResultState, undefined);
    assert.deepEqual(capturedWaiting?.pendingInteraction?.uiHints, {
      kind: "confirm",
      prompt: "Confirm completion?",
      hint: "Choose an option or type a reply.",
      options: ["Please finish."],
    });
    const pendingProxySkillMd = await fs.readFile(
      path.join(
        getAcpSkillRunRecord(result.requestId)?.requestedSkillProxyPath || "",
        "SKILL.md",
      ),
      "utf8",
    );
    assert.include(pendingProxySkillMd, "## Execution Mode: INTERACTIVE");
    assert.notInclude(
      pendingProxySkillMd,
      "## Execution Mode: AUTO (Non-Interactive)",
    );
    assert.include(pendingProxySkillMd, "Pending Branch Contract");
    assert.include(pendingProxySkillMd, "Supported `ui_hints.kind` values");
    assert.include(
      pendingProxySkillMd,
      "`open_text | choose_one | confirm | upload_files`",
    );
    assert.include(pendingProxySkillMd, "`ui_hints.options`");
    assert.include(pendingProxySkillMd, '"kind": "choose_one"');
    assert.include(pendingProxySkillMd, '"label": "Continue"');
    assert.include(pendingProxySkillMd, '"value": "continue"');
    assert.notInclude(pendingProxySkillMd, "## Runtime Output Overrides");
    const transcriptAfterInteractiveReply = await readRunTranscriptItems(
      result.requestId,
    );
    const pendingAssistantMessages = transcriptAfterInteractiveReply.filter(
      (item) => item.kind === "message" && item.role === "assistant",
    );
    assert.isTrue(
      pendingAssistantMessages.some(
        (item) => item.text === "Need user confirmation.",
      ),
    );
    assert.isFalse(
      pendingAssistantMessages.some((item) =>
        item.text.includes("__SKILL_DONE__"),
      ),
    );
    assert.isFalse(
      pendingAssistantMessages.some((item) => item.text.includes("ui_hints")),
    );
    assert.equal(capturedWaiting?.outputRevisionCount, 1);
    assert.isTrue(
      pendingAssistantMessages.some((item) => item.revision?.count === 1),
    );
    assert.equal(result.status, "succeeded");
    assert.equal((result.resultJson as { ok?: boolean }).ok, true);
    assert.deepEqual(promptSessionIds, [
      "session-interactive",
      "session-interactive",
      "session-interactive",
    ]);
    assert.deepEqual(setModelCalls, ["gpt-5@medium", "gpt-5@high"]);
    assert.deepEqual(promptModelIds, [
      "gpt-5@medium",
      "gpt-5@medium",
      "gpt-5@high",
    ]);
    assert.equal(changedComposerModel, "gpt-5@high");
    const composer = await readAcpSkillRunWorkspaceRegions({
      requestId: result.requestId,
      kinds: ["composer"],
    });
    assert.equal(
      composer.composer?.runtimeOptions?.model.selectedOptionId,
      "gpt-5@high",
    );
    assert.isNull(
      composer.composer?.runtimeOptions?.reasoningEffort.selectedOptionId ||
        null,
    );
    const finishedSnapshot = buildAcpSkillRunPanelSnapshot({
      selectedRequestId: result.requestId,
    });
    const finished = finishedSnapshot.selectedRun;
    assert.equal(finished?.status, "running");
    assert.equal(finished?.conversationState, "active");
    assert.equal(finished?.applyResultState, "pending");
    assert.equal(finished?.pendingInteraction, undefined);
    assert.notProperty(finished as any, "transcriptItems");
    assert.isArray(finishedSnapshot.transcriptRegion.page?.items);
    assert.notProperty(finished as any, "outputRevisions");
    const finalAssistantMessages = transcriptAfterInteractiveReply.filter(
      (item) => item.kind === "message" && item.role === "assistant",
    );
    assert.isTrue(
      finalAssistantMessages.some((item) => item.text.includes("- ok: true")),
    );
    assert.isFalse(
      finalAssistantMessages.some((item) => item.text.includes("```json")),
    );
    assert.isFalse(
      finalAssistantMessages.some((item) =>
        item.text.includes("__SKILL_DONE__"),
      ),
    );
    assert.deepEqual(
      (await readRunOutputRevisions(result.requestId)).map(
        (entry) => entry.status,
      ),
      ["pending", "pending", "final"],
    );
    assert.isTrue(
      await fs
        .access(finished?.resultJsonPath || "")
        .then(() => true)
        .catch(() => false),
    );
  });

  it("pauses interactive hard timeout while waiting for user reply and restarts next turn", async function () {
    this.timeout(6000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let promptCount = 0;
    let cancelCount = 0;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-interactive-timeout" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount === 1
                  ? JSON.stringify({
                      __SKILL_DONE__: false,
                      message: "Need user confirmation.",
                    })
                  : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => {
        cancelCount += 1;
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    let replied = false;
    let replyError: Error | null = null;
    const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
      const waiting = buildAcpSkillRunPanelSnapshot({}).runs.find(
        (entry) => entry.status === "waiting_user",
      );
      if (!waiting || replied) {
        return;
      }
      replied = true;
      setTimeout(() => {
        void replyAcpSkillRun({
          requestId: waiting.requestId,
          message: "Continue.",
        }).catch((error) => {
          replyError =
            error instanceof Error ? error : new Error(String(error));
        });
      }, 1300);
    });
    try {
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "interactive",
            hard_timeout_seconds: 1,
          },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      if (replyError) throw replyError;
      assert.equal(result.status, "succeeded");
      assert.equal(promptCount, 2);
      assert.equal(cancelCount, 0);
      const record = getAcpSkillRunRecord(result.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.notInclude(stages, "hard-timeout-disconnect-requested");
    } finally {
      unsubscribe();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a waiting interactive ACP skill run deferred when Zotero shutdown detaches the session", async function () {
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-shutdown-pending" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({
                __SKILL_DONE__: false,
                message: "Need user confirmation before final output.",
                ui_hints: {
                  kind: "confirm",
                  prompt: "Confirm?",
                  hint: "Reply to continue.",
                },
              }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    let capturedWaiting: NonNullable<
      ReturnType<typeof buildAcpSkillRunPanelSnapshot>["selectedRun"]
    > | null = null;
    let shutdownStarted = false;
    let shutdownError: Error | null = null;
    try {
      resetAcpSkillRunsForTests();
      const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
        const snapshot = buildAcpSkillRunPanelSnapshot({});
        const waitingSummary = snapshot.runs.find(
          (entry) => entry.status === "waiting_user",
        );
        if (!waitingSummary || shutdownStarted) {
          return;
        }
        const waiting = buildAcpSkillRunPanelSnapshot({
          selectedRequestId: waitingSummary.requestId,
        }).selectedRun;
        if (waiting?.status !== "waiting_user") {
          return;
        }
        shutdownStarted = true;
        capturedWaiting = waiting;
        void shutdownAcpSkillRunConversations().catch((error) => {
          shutdownError =
            error instanceof Error ? error : new Error(String(error));
        });
      });
      const result = await executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend: createBackend(),
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "demo-skill",
          fetch_type: "result",
          runtime_options: { execution_mode: "interactive" },
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "demo-skill": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      }).finally(() => unsubscribe());
      if (shutdownError) throw shutdownError;

      const record = getAcpSkillRunRecord(result.requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(result.status, "deferred");
      assert.equal(result.requestId, record?.requestId);
      assert.equal(result.backendStatus, "waiting_user");
      assert.equal(record?.status, "waiting_user");
      assert.equal(record?.conversationState, "closed");
      assert.equal(record?.conversationRecoveryState, "available");
      assert.equal(record?.activePrompt, false);
      assert.equal(record?.replyState, "idle");
      assert.equal(record?.outputConvergenceState, "pending");
      assert.equal(record?.applyResultState, undefined);
      assert.equal(
        record?.pendingInteraction?.message,
        "Need user confirmation before final output.",
      );
      assert.equal(capturedWaiting?.status, "waiting_user");
      assert.include(stages, "conversation-detached");
      assert.notInclude(stages, "succeeded");
      assert.notInclude(stages, "apply-succeeded");
    } finally {
      await shutdownAcpSkillRunConversations().catch(() => undefined);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("bounds ACP skill run shutdown when controller disconnect never settles", async function () {
    this.timeout(5000);
    resetAcpSkillRunsForTests();
    upsertAcpSkillRun({
      requestId: "acp-shutdown-stalled-controller",
      backendId: "backend-acp",
      backendType: "acp",
      status: "waiting_user",
      conversationState: "active",
      conversationRecoveryState: "connected",
      connectionActionState: "idle",
      activePrompt: true,
      sessionId: "session-stalled",
    });
    let disconnectCalled = 0;
    registerAcpSkillRunController("acp-shutdown-stalled-controller", {
      cancel: async () => undefined,
      disconnect: async () => {
        disconnectCalled += 1;
        await new Promise(() => undefined);
      },
    });

    const startedAt = Date.now();
    await shutdownAcpSkillRunConversations();

    assert.isBelow(Date.now() - startedAt, 2800);
    assert.equal(disconnectCalled, 1);
    const record = getAcpSkillRunRecord("acp-shutdown-stalled-controller");
    assert.equal(record?.status, "waiting_user");
    assert.equal(record?.activePrompt, false);
    assert.equal(record?.conversationState, "closed");
    assert.equal(record?.conversationRecoveryState, "available");
    assert.equal(record?.connectionActionState, "idle");
    assert.include(
      (record?.events || []).map((event) => event.stage),
      "conversation-detach-timeout",
    );
  });

  it("converges a live deferred reply final output and continues sequence apply", async function () {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "topic-synthesis-finalize",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root);
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    const backend = createBackend({ id: ACP_OPENCODE_BACKEND_ID });
    const workflowRunId = "workflow-run-live-deferred-final";
    const jobId = "job-live-deferred-final";
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let promptCount = 0;
    let resolveFirstPromptStarted: (() => void) | null = null;
    let resolveCancelledPrompt: (() => void) | null = null;
    const firstPromptStarted = new Promise<void>((resolve) => {
      resolveFirstPromptStarted = resolve;
    });
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-live-deferred-final" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        if (promptCount === 1) {
          resolveFirstPromptStarted?.();
          await new Promise<void>((resolve) => {
            resolveCancelledPrompt = resolve;
          });
          return { stopReason: "cancelled", cancelRequested: true };
        }
        const resultJsonPath =
          getAcpSkillRunRecord(requestId)?.resultJsonPath || "";
        if (resultJsonPath) {
          await fs.mkdir(path.dirname(resultJsonPath), { recursive: true });
          await fs.writeFile(
            path.join(path.dirname(resultJsonPath), "_skill_run_feedback.md"),
            "## Recovered live reply feedback\n\nDetached continuation reached apply.",
            "utf8",
          );
        }
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: JSON.stringify({
                __SKILL_DONE__: true,
                kind: "live_deferred_final",
                ok: true,
              }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => {
        resolveCancelledPrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    const sequenceRequest = {
      kind: "skillrunner.sequence.v1" as const,
      steps: [
        {
          id: "finalize",
          skill_id: "topic-synthesis-finalize",
          mode: "interactive",
          workspace: "reuse-workflow" as const,
        },
      ],
      final_step_id: "finalize",
    };
    let requestId = "";
    try {
      resetAcpSkillRunsForTests();
      resetWorkflowTasks();
      process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      initializeSequenceRunState({
        request: sequenceRequest,
        backend,
        providerOptions: { mode: "live-deferred-final-test" },
        workflowId: recoveryWorkflow.workflowId,
        workflowLabel: "Recovered Sequence Apply Workflow",
        workflowRunId,
        jobId,
      });
      const execution = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend,
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
          runtime_options: {
            execution_mode: "interactive",
            collect_skill_run_feedback: true,
          },
        },
        orchestrationContext: {
          workflowId: recoveryWorkflow.workflowId,
          workflowLabel: "Recovered Sequence Apply Workflow",
          workflowRunId,
          jobId,
          sequenceStepId: "finalize",
          finalStepId: "finalize",
        },
        onProgress: (event) => {
          if (event.type !== "request-created") {
            return;
          }
          requestId = String(event.requestId);
          applySequenceRunEvent({
            type: "sequence.step.request_created",
            sequenceRunId: workflowRunId,
            stepIndex: 0,
            requestId,
          });
          recordWorkflowTaskUpdate(
            makeAcpWorkflowTaskJob({
              requestId,
              workflowId: recoveryWorkflow.workflowId,
              backendId: ACP_OPENCODE_BACKEND_ID,
              state: "running",
            }),
          );
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "topic-synthesis-finalize": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await firstPromptStarted;
      assert.isNotEmpty(requestId);
      await interruptAcpSkillRunCurrentTurn(requestId);
      const deferred = await execution;
      assert.equal(deferred.status, "deferred");
      assert.equal(deferred.backendStatus, "waiting_user");

      await replyAcpSkillRun({
        requestId,
        message: "continue to final",
      });

      const finishedSnapshot = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: requestId,
      });
      const finished = finishedSnapshot.selectedRun;
      assert.equal(finished?.status, "succeeded");
      assert.equal(finished?.applyResultState, "succeeded");
      assert.equal(finished?.outputConvergenceState, "final");
      assert.deepEqual(
        (await readRunOutputRevisions(requestId)).map((entry) => entry.status),
        ["final"],
      );
      assert.notProperty(finished as any, "outputRevisions");
      assert.notProperty(finished as any, "transcriptItems");
      assert.isArray(finishedSnapshot.transcriptRegion.page?.items);
      const assistantMessages = (
        await readRunTranscriptItems(requestId)
      ).filter((item) => item.kind === "message" && item.role === "assistant");
      assert.isTrue(
        assistantMessages.some((item) =>
          item.text.includes("- kind: live_deferred_final"),
        ),
      );
      assert.isFalse(
        assistantMessages.some((item) => item.text.includes("```json")),
      );
      assert.isFalse(
        assistantMessages.some((item) => item.text.includes("__SKILL_DONE__")),
      );
      assert.equal(
        listWorkflowTasks().find((task) => task.requestId === requestId)?.state,
        "succeeded",
      );
      const feedbackProducts = listSkillRunFeedbackProducts(
        "topic-synthesis-finalize",
      );
      assert.lengthOf(feedbackProducts, 1);
      assert.equal(feedbackProducts[0].metadata.requestId, requestId);
      assert.equal(feedbackProducts[0].metadata.sequenceStepId, "finalize");
      const feedbackPreview = await readProductAssetPreview(
        feedbackProducts[0].productId,
        SKILL_RUN_FEEDBACK_ASSET_ID,
      );
      assert.include(
        feedbackPreview.text,
        "Detached continuation reached apply",
      );
      assert.equal(promptCount, 2);
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      await shutdownAcpSkillRunConversations().catch(() => undefined);
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("repairs invalid output from a live deferred reply before sequence apply", async function () {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "topic-synthesis-finalize",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root);
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    const backend = createBackend({ id: ACP_OPENCODE_BACKEND_ID });
    const workflowRunId = "workflow-run-live-deferred-repair";
    const jobId = "job-live-deferred-repair";
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let promptCount = 0;
    let resolveFirstPromptStarted: (() => void) | null = null;
    let resolveCancelledPrompt: (() => void) | null = null;
    const firstPromptStarted = new Promise<void>((resolve) => {
      resolveFirstPromptStarted = resolve;
    });
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-live-deferred-repair" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        if (promptCount === 1) {
          resolveFirstPromptStarted?.();
          await new Promise<void>((resolve) => {
            resolveCancelledPrompt = resolve;
          });
          return { stopReason: "cancelled", cancelRequested: true };
        }
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount === 2
                  ? "not valid json"
                  : JSON.stringify({
                      __SKILL_DONE__: true,
                      kind: "live_deferred_repaired",
                      ok: true,
                    }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => {
        resolveCancelledPrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    const sequenceRequest = {
      kind: "skillrunner.sequence.v1" as const,
      steps: [
        {
          id: "finalize",
          skill_id: "topic-synthesis-finalize",
          mode: "interactive",
          workspace: "reuse-workflow" as const,
        },
      ],
      final_step_id: "finalize",
    };
    let requestId = "";
    try {
      resetAcpSkillRunsForTests();
      resetWorkflowTasks();
      process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      initializeSequenceRunState({
        request: sequenceRequest,
        backend,
        providerOptions: { mode: "live-deferred-repair-test" },
        workflowId: recoveryWorkflow.workflowId,
        workflowLabel: "Recovered Sequence Apply Workflow",
        workflowRunId,
        jobId,
      });
      const execution = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend,
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
          runtime_options: { execution_mode: "interactive" },
        },
        orchestrationContext: {
          workflowId: recoveryWorkflow.workflowId,
          workflowLabel: "Recovered Sequence Apply Workflow",
          workflowRunId,
          jobId,
          sequenceStepId: "finalize",
          finalStepId: "finalize",
        },
        onProgress: (event) => {
          if (event.type !== "request-created") {
            return;
          }
          requestId = String(event.requestId);
          applySequenceRunEvent({
            type: "sequence.step.request_created",
            sequenceRunId: workflowRunId,
            stepIndex: 0,
            requestId,
          });
          recordWorkflowTaskUpdate(
            makeAcpWorkflowTaskJob({
              requestId,
              workflowId: recoveryWorkflow.workflowId,
              backendId: ACP_OPENCODE_BACKEND_ID,
              state: "running",
            }),
          );
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "topic-synthesis-finalize": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          maxRepairRounds: 2,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await firstPromptStarted;
      assert.isNotEmpty(requestId);
      await interruptAcpSkillRunCurrentTurn(requestId);
      const deferred = await execution;
      assert.equal(deferred.status, "deferred");
      assert.equal(deferred.backendStatus, "waiting_user");

      await replyAcpSkillRun({
        requestId,
        message: "continue and repair",
      });

      const finished = buildAcpSkillRunPanelSnapshot({
        selectedRequestId: requestId,
      }).selectedRun;
      assert.equal(finished?.status, "succeeded");
      assert.equal(finished?.applyResultState, "succeeded");
      assert.equal(finished?.repairRounds, 1);
      assert.deepEqual(
        (await readRunOutputRevisions(requestId)).map((entry) => entry.status),
        ["invalid", "final"],
      );
      assert.equal(
        listWorkflowTasks().find((task) => task.requestId === requestId)?.state,
        "succeeded",
      );
      assert.equal(promptCount, 3);
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      await shutdownAcpSkillRunConversations().catch(() => undefined);
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a cancelled live deferred reply out of output repair", async function () {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
      skillId: "topic-synthesis-finalize",
    });
    const recoveryWorkflow = await createRecoveryApplyWorkflowRoot(root);
    const previousWorkflowDir = process.env.ZOTERO_TEST_WORKFLOW_DIR;
    const backend = createBackend({ id: ACP_OPENCODE_BACKEND_ID });
    const workflowRunId = "workflow-run-live-deferred-interrupt";
    const jobId = "job-live-deferred-interrupt";
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let promptCount = 0;
    let closeCalls = 0;
    let resolveFirstPromptStarted: (() => void) | null = null;
    let releaseFirstPrompt: (() => void) | null = null;
    let resolveReplyPromptStarted: (() => void) | null = null;
    let releaseReplyPrompt: (() => void) | null = null;
    const firstPromptStarted = new Promise<void>((resolve) => {
      resolveFirstPromptStarted = resolve;
    });
    const replyPromptStarted = new Promise<void>((resolve) => {
      resolveReplyPromptStarted = resolve;
    });
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({
        sessionId: "session-live-deferred-interrupt",
      }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        if (promptCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstPrompt = resolve;
            resolveFirstPromptStarted?.();
          });
          return { stopReason: "cancelled", cancelRequested: true };
        }
        if (promptCount !== 2) {
          throw new Error("Interrupted detached reply must not start repair.");
        }
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "not valid json after interrupt" },
          },
        });
        await new Promise<void>((resolve) => {
          releaseReplyPrompt = resolve;
          resolveReplyPromptStarted?.();
        });
        return { stopReason: "cancelled" };
      },
      cancel: async () => {
        if (promptCount === 1) {
          releaseFirstPrompt?.();
          return;
        }
        releaseReplyPrompt?.();
      },
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    };
    const sequenceRequest = {
      kind: "skillrunner.sequence.v1" as const,
      steps: [
        {
          id: "finalize",
          skill_id: "topic-synthesis-finalize",
          mode: "interactive",
          workspace: "reuse-workflow" as const,
        },
      ],
      final_step_id: "finalize",
    };
    let requestId = "";
    try {
      resetAcpSkillRunsForTests();
      resetWorkflowTasks();
      process.env.ZOTERO_TEST_WORKFLOW_DIR = recoveryWorkflow.workflowsDir;
      await rescanWorkflowRegistry({
        workflowsDir: recoveryWorkflow.workflowsDir,
      });
      initializeSequenceRunState({
        request: sequenceRequest,
        backend,
        providerOptions: { mode: "live-deferred-interrupt-test" },
        workflowId: recoveryWorkflow.workflowId,
        workflowLabel: "Recovered Sequence Apply Workflow",
        workflowRunId,
        jobId,
      });
      const execution = executeAcpSkillRunnerJob({
        requestKind: ACP_SKILL_RUN_REQUEST_KIND,
        backend,
        request: {
          kind: ACP_SKILL_RUN_REQUEST_KIND,
          skill_id: "topic-synthesis-finalize",
          fetch_type: "result",
          runtime_options: { execution_mode: "interactive" },
        },
        orchestrationContext: {
          workflowId: recoveryWorkflow.workflowId,
          workflowLabel: "Recovered Sequence Apply Workflow",
          workflowRunId,
          jobId,
          sequenceStepId: "finalize",
          finalStepId: "finalize",
        },
        onProgress: (event) => {
          if (event.type !== "request-created") return;
          requestId = String(event.requestId);
          applySequenceRunEvent({
            type: "sequence.step.request_created",
            sequenceRunId: workflowRunId,
            stepIndex: 0,
            requestId,
          });
          recordWorkflowTaskUpdate(
            makeAcpWorkflowTaskJob({
              requestId,
              workflowId: recoveryWorkflow.workflowId,
              backendId: ACP_OPENCODE_BACKEND_ID,
              state: "running",
            }),
          );
        },
        dependencies: {
          scanRegistry: async () => ({
            entries: [entry],
            entriesById: { "topic-synthesis-finalize": entry },
            diagnostics: [],
          }),
          createWorkspace: (args) =>
            import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
              (mod) =>
                mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
            ),
          createAdapter: async () => fakeAdapter,
          maxRepairRounds: 2,
          sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
        },
      });
      await firstPromptStarted;
      assert.isNotEmpty(requestId);
      await interruptAcpSkillRunCurrentTurn(requestId);
      const deferred = await execution;
      assert.equal(deferred.status, "deferred");
      assert.equal(deferred.backendStatus, "waiting_user");

      const replyPromise = replyAcpSkillRun({
        requestId,
        message: "continue but interrupt this reply",
      });
      await replyPromptStarted;
      const resumedRecord = getAcpSkillRunRecord(requestId);
      const resumedRegions = await readAcpSkillRunWorkspaceRegions({
        requestId,
        kinds: ["owner-control"],
      });
      assert.equal(resumedRecord?.status, "running");
      assert.equal(resumedRecord?.activePrompt, true);
      assert.equal(resumedRecord?.replyState, "accepted");
      assert.equal(resumedRecord?.promptInterruptState, "idle");
      assert.equal(resumedRegions["owner-control"]?.status, "running");
      assert.equal(resumedRegions["owner-control"]?.hint.kind, "running");
      await interruptAcpSkillRunCurrentTurn(requestId);
      await replyPromise;

      const record = getAcpSkillRunRecord(requestId);
      const stages = (record?.events || []).map((event) => event.stage);
      assert.equal(promptCount, 2);
      assert.equal(closeCalls, 0);
      assert.equal(record?.status, "waiting_user");
      assert.equal(record?.activePrompt, false);
      assert.equal(record?.replyState, "idle");
      assert.equal(record?.conversationState, "active");
      assert.equal(record?.conversationRecoveryState, "connected");
      assert.equal(record?.promptInterruptState, "confirmed");
      assert.equal(record?.repairRounds, 0);
      assert.notEqual(record?.applyResultState, "succeeded");
      assert.deepEqual(await readRunOutputRevisions(requestId), []);
      assert.lengthOf(
        stages.filter((stage) => stage === "interrupt-confirmed"),
        2,
      );
      assert.notInclude(stages, "output-validation-failed");
      assert.notInclude(stages, "repair-started");
      assert.notInclude(stages, "apply-succeeded");
      assert.notInclude(stages, "succeeded");
      assert.equal(
        listWorkflowTasks().find((task) => task.requestId === requestId)?.state,
        "running",
      );
    } finally {
      if (typeof previousWorkflowDir === "string") {
        process.env.ZOTERO_TEST_WORKFLOW_DIR = previousWorkflowDir;
      } else {
        delete process.env.ZOTERO_TEST_WORKFLOW_DIR;
      }
      await shutdownAcpSkillRunConversations().catch(() => undefined);
      await rescanWorkflowRegistry();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("allows a repair round to converge to pending without completing the workflow", async function () {
    this.timeout(10000);
    const root = await mkTempRoot();
    const { entry } = await createSkill(root, {
      executionModes: ["interactive"],
    });
    let promptCount = 0;
    let updateListener: ((event: any) => void | Promise<void>) | null = null;
    let capturedWaiting: NonNullable<
      ReturnType<typeof buildAcpSkillRunPanelSnapshot>["selectedRun"]
    > | null = null;
    const fakeAdapter: AcpConnectionAdapter = {
      initialize: async () => ({
        authMethods: [],
        agentName: "fake",
        agentVersion: "1",
        commandLabel: "fake",
        commandLine: "fake",
        canLoadSession: false,
        canResumeSession: false,
        canUseHttpMcp: true,
        canUseSseMcp: false,
      }),
      onUpdate: (listener: (event: any) => void | Promise<void>) => {
        updateListener = listener;
        return () => {
          updateListener = null;
        };
      },
      onClose: () => () => undefined,
      onDiagnostics: () => () => undefined,
      onPermissionRequest: () => () => undefined,
      newSession: async () => ({ sessionId: "session-repair-pending" }),
      loadSession: async () => ({ sessionId: "loaded" }),
      resumeSession: async () => ({ sessionId: "resumed" }),
      prompt: async ({ sessionId }) => {
        promptCount += 1;
        await updateListener?.({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text:
                promptCount === 1
                  ? "not valid json"
                  : promptCount === 2
                    ? JSON.stringify({
                        __SKILL_DONE__: false,
                        message: "Need one more answer.",
                        ui_hints: {
                          prompt: "One more answer?",
                          options: ["continue"],
                        },
                      })
                    : JSON.stringify({ __SKILL_DONE__: true, ok: true }),
            },
          },
        });
        return { stopReason: "end_turn" };
      },
      cancel: async () => undefined,
      setMode: async () => undefined,
      setModel: async () => undefined,
      authenticate: async () => undefined,
      close: async () => undefined,
    };
    let autoReplied = false;
    const unsubscribe = subscribeAcpSkillRunSnapshots(() => {
      const waiting = buildAcpSkillRunPanelSnapshot({}).selectedRun;
      if (autoReplied || waiting?.status !== "waiting_user") return;
      autoReplied = true;
      capturedWaiting = waiting;
      void replyAcpSkillRun({
        requestId: waiting.requestId,
        message: "continue",
      });
    });
    const result = await executeAcpSkillRunnerJob({
      requestKind: ACP_SKILL_RUN_REQUEST_KIND,
      backend: createBackend(),
      request: {
        kind: ACP_SKILL_RUN_REQUEST_KIND,
        skill_id: "demo-skill",
        fetch_type: "bundle",
        runtime_options: { execution_mode: "interactive" },
      },
      dependencies: {
        scanRegistry: async () => ({
          entries: [entry],
          entriesById: { "demo-skill": entry },
          diagnostics: [],
        }),
        createWorkspace: (args) =>
          import("../../src/modules/acp/skillRun/acpSkillRunnerWorkspace").then(
            (mod) =>
              mod.createAcpSkillRunnerWorkspace({ ...args, rootDir: root }),
          ),
        createAdapter: async () => fakeAdapter,
        maxRepairRounds: 3,
        sharedSkillCatalogRootDir: path.join(root, "shared-catalog"),
      },
    }).finally(() => unsubscribe());
    assert.equal(capturedWaiting?.status, "waiting_user");
    assert.equal(capturedWaiting?.repairRounds, 1);
    assert.equal(capturedWaiting?.applyResultState, undefined);
    assert.equal(capturedWaiting?.resultJson, undefined);
    assert.equal(
      capturedWaiting?.pendingInteraction?.message,
      "Need one more answer.",
    );
    assert.equal(capturedWaiting?.outputRevisionCount, 2);
    assert.notProperty(capturedWaiting as any, "outputRevisions");
    assert.notProperty(capturedWaiting as any, "transcriptItems");
    const waitingMessages = (
      await readRunTranscriptItems(capturedWaiting?.requestId || "")
    ).filter((item) => item.kind === "message" && item.role === "assistant");
    assert.isFalse(
      waitingMessages.some((item) => item.text.includes("not valid json")),
    );
    assert.isTrue(waitingMessages.some((item) => item.revision?.count === 2));
    assert.equal(result.status, "succeeded");
    assert.equal(promptCount, 3);
  });
});
