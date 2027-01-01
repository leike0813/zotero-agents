import { Agent } from "@earendil-works/pi-agent-core";
import type {
  AgentMessage,
  AgentTool,
  StreamFn,
} from "@earendil-works/pi-agent-core";
import {
  createAssistantMessageEventStream,
  contentText,
  EventStream,
  getCurrentSystemPrompt,
  normalizeContext,
  type AssistantMessage,
  type AssistantMessageEventStream,
  type TranscriptContext,
  type Message,
  type Model,
  type TextContent,
  type Tool,
  type Usage,
} from "@earendil-works/pi-ai";
import type { JsonValue } from "../workflows/types";
// C18: the Runtime is a fact owner for turn and model invocation boundaries.
// It calls the audit module's own `record` directly with the owner identity its
// session already holds; it defines no audit schema and forwards no callback.
// The provider module owns transport only and never re-reports invocation
// boundaries. An observed failure is committed once to the canonical
// transcript and is not re-factored here — a failure is referenced by
// `failureId`, never re-described.
//
// This is a direct import on purpose: `record` is synchronous and
// non-throwing, so a turn seam needs no await, and piRuntimeAudit does not
// import this module, so there is no cycle.
import {
  record as recordPiRuntimeAudit,
  type PiRuntimeAuditContext,
  type PiRuntimeAuditFact,
} from "./piRuntimeAudit";
import {
  PI_PROVIDER_HARD_LIMIT_MS,
  PI_PROVIDER_INACTIVITY_MS,
} from "./piRuntimeLifecycle";
import {
  hasPiReportedUsage,
  estimatePiInvocationCost,
  readPiFrozenPricing,
  type PiUsageCompleteness,
  type PiUsageMeasurement,
  type PiCostState,
} from "../shared/piUsageContract";
import type { PiModelCost } from "../shared/piProviderContract";
import { rejectedPiToolCall } from "../shared/piToolGatewayContract";
import { piPreDispatchDetails } from "./piToolInputDiagnostics";
import {
  isPiModelFailureCode,
  PreparationError,
  type PiPreparationFailureCode,
  safePiFailureEvidence,
  type PiFailureEvidence,
  type PiModelFailureCode,
} from "../shared/piFailureContract";
export type { PiModelFailureCode } from "../shared/piFailureContract";

export class PiModelStreamFailure extends Error {
  constructor(
    readonly code: PiModelFailureCode,
    readonly unsupportedParameter?: string,
    readonly evidence?: PiFailureEvidence,
  ) {
    super(code);
    this.name = "PiModelStreamFailure";
  }
}

/**
 * Legacy text-only model seam. Kept for deterministic callers and tests that
 * need plain text deltas; the Agent path uses {@link PiRuntimeProviderSource}.
 */
export type PiRuntimeModelInput = {
  systemPrompt: string;
  messages: readonly { role: "user" | "assistant"; text: string }[];
  signal: AbortSignal;
};
export type PiRuntimeModelSource = (
  input: PiRuntimeModelInput,
) => AsyncIterable<string>;

export type PiRuntimeUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cacheWrite1h?: number;
  totalTokens: number;
  /**
   * Project estimate from the selection's frozen applicable rates. It is
   * separate from the SDK's own cost block, which reports only what the
   * provider priced and therefore reads as zero for every unmapped target.
   */
  costEstimate: number | null;
  costState: PiCostState;
  /** Whether the provider actually reported token facts for this invocation. */
  usageKnown: boolean;
  completeness: PiUsageCompleteness;
  /** Actual provider-reported fields; missing keys are not measured as zero. */
  measurement?: PiUsageMeasurement;
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    total: number;
  };
};

export type PiRuntimeStopReason =
  | "stop"
  | "length"
  | "toolUse"
  | "error"
  | "aborted"
  | "deferred"
  | "pending";

export type PiRuntimeToolCall = {
  callId: string;
  name: string;
  arguments: JsonValue;
};

/** Safe, model-visible resource reference already admitted for this owner. */
export type PiRuntimeResource = {
  kind: "snapshot" | "selection";
  ref: string;
  displayName?: string;
};

export type PiRuntimeMessage =
  | { role: "user"; text: string; resources?: readonly PiRuntimeResource[] }
  | {
      role: "assistant";
      text: string;
      thinking?: string;
      toolCalls?: readonly PiRuntimeToolCall[];
    }
  | {
      role: "tool";
      callId: string;
      name: string;
      text: string;
      isError: boolean;
    };

export type PiRuntimeToolOutcome = { text: string; isError?: boolean };
export type PiRuntimeTool = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  prepareArguments?(args: unknown): unknown;
  execute(input: {
    callId: string;
    name: string;
    arguments: unknown;
    signal: AbortSignal;
  }): Promise<PiRuntimeToolOutcome>;
};

export type PiRuntimeEffectCertainty =
  | "not_applicable"
  | "not_started"
  | "confirmed_none"
  | "confirmed_complete"
  | "confirmed_partial"
  | "unknown";

export type PiRuntimeToolResult = {
  callId: string;
  name: string;
  text: string;
  isError: boolean;
  effectCertainty?: PiRuntimeEffectCertainty;
  /** Structured owner failure identity. */
  failure?: { code: string; retryable: boolean };
};

export type PiRuntimeToolBatch = {
  turnId: string;
  assistantText: string;
  calls: readonly PiRuntimeToolCall[];
  /** Raw assistant tool calls, including SDK-rejected calls. */
  allCalls?: readonly PiRuntimeToolCall[];
  signal: AbortSignal;
};

/**
 * Whole-batch tool execution seam owned by the coordinator. Runs once per
 * assistant tool batch. Calls absent from `results` (or listed in `pending`) are
 * suspended: their result is withheld from events and the turn stops with
 * `waiting_permission` before any further model invocation.
 *
 * `waitingUser` stops the turn as `waiting_user` while the owner collects a
 * structured user answer; `suspendedRun` stops the turn as `suspended` when the
 * owner suspended the run for later continuation. Both withhold results and
 * issue no further model invocation.
 */
export type PiRuntimeToolBatchOutcome = {
  results: readonly PiRuntimeToolResult[];
  suspended?: boolean;
  waitingUser?: boolean;
  suspendedRun?: boolean;
  /** Opaque progress token; advance only for effective work, never pwd or prose. */
  progress?: string;
  pending?: readonly string[];
  /** Call ids whose effect could not be verified; the turn halts as state_unknown. */
  unknown?: readonly string[];
};
export type PiRuntimeExecuteTools = (
  batch: PiRuntimeToolBatch,
) => Promise<PiRuntimeToolBatchOutcome>;

export type PiRuntimeToolBlockDecision = { block: true; reason?: string };
export type PiRuntimeBeforeToolCall = (input: {
  turnId: string;
  assistantText: string;
  callId: string;
  name: string;
  arguments: unknown;
  signal: AbortSignal;
}) =>
  | Promise<PiRuntimeToolBlockDecision | void>
  | PiRuntimeToolBlockDecision
  | void;

export type PiRuntimeInvocationInput = {
  turnId: string;
  invocationId: string;
  invocationIndex: number;
  messages: readonly PiRuntimeMessage[];
  signal: AbortSignal;
};
export type PiRuntimeInvocationPlan = {
  systemPrompt?: string;
  messages?: readonly PiRuntimeMessage[];
  tools?: readonly PiRuntimeTool[];
};
export type PiRuntimePrepareInvocation = (
  input: PiRuntimeInvocationInput,
) => Promise<PiRuntimeInvocationPlan | void> | PiRuntimeInvocationPlan | void;

export type PiRuntimeProviderRequest = {
  onFailureEvidence?: (evidence: PiFailureEvidence) => void;
  sessionId: string;
  turnId: string;
  invocationId: string;
  model: Model<string>;
  context: TranscriptContext;
  signal: AbortSignal;
  /** Safe terminal evidence from a provider that observes native protocol events. */
  onProviderTerminal?: (terminal: PiProviderTerminal) => void;
  /** Opens a distinct canonical invocation before an eligible physical retry. */
  onProviderRetry?: (input: {
    terminal: PiProviderTerminal;
    usage: Usage;
    usageCompleteness: PiUsageCompleteness;
    usageMeasurement?: PiUsageMeasurement;
  }) => Promise<boolean>;
};
export type PiProviderTerminal =
  | { status: "completed"; responseId?: string }
  | {
      status: "incomplete";
      responseId?: string;
      reason?: "max_output_tokens" | "content_filter" | "other";
    }
  | {
      status: "failed";
      responseId?: string;
      requestId?: string;
      httpStatus?: number;
      code: PiModelFailureCode;
      unsupportedParameter?: string;
    }
  | { status: "missing"; code: "provider_terminal_missing" }
  | { status: "aborted"; code: "aborted" }
  | { status: "timeout"; code: "provider_timeout" };
/**
 * Conservative evidence that a reported usage is a real measurement. The SDK
 * cannot tell a genuinely all-zero invocation from an absent one, so a source
 * that cannot prove otherwise leaves the invocation explicitly unknown.
 */
export type PiRuntimeUsageEvidence = (usage: Usage) => boolean;
export type PiRuntimeProviderSource = {
  (
    request: PiRuntimeProviderRequest,
  ): AssistantMessageEventStream | Promise<AssistantMessageEventStream>;
  /**
   * Optional: a source that can distinguish a measured usage from a missing one
   * supplies it here. Absent means the Runtime cannot tell, and the cost of
   * every invocation stays unknown rather than being presented as free.
   */
  usageKnown?: PiRuntimeUsageEvidence;
  /** Distinguishes complete, partial, and absent provider measurements. */
  usageCompleteness?: (message: AssistantMessage) => PiUsageCompleteness;
  usageMeasurement?: (
    message: AssistantMessage,
  ) => PiUsageMeasurement | undefined;
};

export type PiTurnFailureCode =
  | Exclude<PiPreparationFailureCode, "recovery_required">
  | "model_failed"
  | "persistence_failed"
  | "runtime_failed"
  | "preparation_failed"
  | "agent_loop_limit_exceeded"
  | "policy_denied"
  | "invalid_request"
  | PiModelFailureCode;

export type PiTurnResult =
  | { status: "completed"; text: string }
  | { status: "waiting_permission" }
  | { status: "waiting_user" }
  | { status: "suspended" }
  | { status: "state_unknown" }
  | {
      status: "failed";
      failure: {
        code: PiTurnFailureCode;
        message: string;
        failureId?: string;
        evidence?: PiFailureEvidence;
      };
    }
  | { status: "canceled" };

export type PiRuntimeEvent = {
  sessionId: string;
  turnId: string;
  sequence: number;
} & (
  | {
      kind: "invocation_started";
      invocationId: string;
      invocationIndex: number;
    }
  | { kind: "text_delta"; invocationId: string; text: string }
  | { kind: "thinking_delta"; invocationId: string; text: string }
  | {
      kind: "assistant_message";
      invocationId: string;
      text: string;
      thinking: string;
      toolCalls: readonly PiRuntimeToolCall[];
      usage: PiRuntimeUsage;
      stopReason: PiRuntimeStopReason;
    }
  | {
      kind: "tool_result";
      callId: string;
      name: string;
      text: string;
      isError: boolean;
    }
  | {
      kind: "invocation_terminal";
      invocationId: string;
      stopReason: PiRuntimeStopReason;
      usage?: PiRuntimeUsage;
      providerTerminal?: PiProviderTerminal;
    }
  | { kind: "terminal"; result: PiTurnResult }
);

type PiRuntimeEventPayload =
  | {
      kind: "invocation_started";
      invocationId: string;
      invocationIndex: number;
    }
  | { kind: "text_delta"; invocationId: string; text: string }
  | { kind: "thinking_delta"; invocationId: string; text: string }
  | {
      kind: "assistant_message";
      invocationId: string;
      text: string;
      thinking: string;
      toolCalls: readonly PiRuntimeToolCall[];
      usage: PiRuntimeUsage;
      stopReason: PiRuntimeStopReason;
    }
  | {
      kind: "tool_result";
      callId: string;
      name: string;
      text: string;
      isError: boolean;
    }
  | {
      kind: "invocation_terminal";
      invocationId: string;
      stopReason: PiRuntimeStopReason;
      usage?: PiRuntimeUsage;
      providerTerminal?: PiProviderTerminal;
    }
  | { kind: "terminal"; result: PiTurnResult };

export type PiRuntimeTextTurnInput = {
  turnId: string;
  prompt: string;
  systemPrompt?: string;
};

export type PiRuntimeTurnInput = {
  turnId: string;
  messages: readonly PiRuntimeMessage[];
  systemPrompt?: string;
  tools?: readonly PiRuntimeTool[];
  prepareInvocation?: PiRuntimePrepareInvocation;
  beforeToolCall?: PiRuntimeBeforeToolCall;
  executeTools?: PiRuntimeExecuteTools;
  finishInvocation?: (
    calls: readonly PiRuntimeToolCall[],
  ) => Promise<"continue" | "end" | undefined>;
  loopGuard?: PiRuntimeLoopGuardInput;
  onEvent?: (event: PiRuntimeEvent) => Promise<void> | void;
  /** Actual provider completion; late evidence is separate from UI events. */
  onInvocationSettled?: (fact: {
    turnId: string;
    invocationId: string;
  }) => Promise<void> | void;
};

export type PiRuntimeTurn = {
  events: AsyncIterable<PiRuntimeEvent>;
  result: Promise<PiTurnResult>;
  /** Physical Agent completion; logical cancellation does not settle this. */
  settled: Promise<void | "unknown">;
  abort(): void;
  /** Owner-directed interrupt: settle as suspended so the same run can continue. */
  suspend(): void;
};

export interface PiRuntimeSession {
  runTurn(input: PiRuntimeTextTurnInput): PiRuntimeTurn;
  runTurn(input: PiRuntimeTurnInput): PiRuntimeTurn;
  dispose(): void;
}

export type PiRuntimeSessionOptions =
  | {
      sessionId: string;
      modelStream: PiRuntimeModelSource;
      audit?: PiRuntimeAuditContext;
    }
  | {
      sessionId: string;
      model: Model<string>;
      source: PiRuntimeProviderSource;
      audit?: PiRuntimeAuditContext;
      /**
       * The declared price frozen for this selection, or `null` when the
       * selection declares no applicable public API price. The SDK model's
       * cost block is a type artifact and is never used here: absent pricing
       * keeps every estimate unknown and is never read as a zero price.
       */
      pricing?: PiModelCost | null;
      usageKnown?: (message: AssistantMessage) => boolean;
      /** Deterministic timeout seam; production uses the fixed lifecycle limits. */
      providerTimeouts?: { inactivityMs: number; hardMs: number };
    };

export type PiRuntimeScriptedTurn = {
  text?: string;
  thinking?: string;
  toolCalls?: readonly PiRuntimeToolCall[];
  /** Token facts the provider really reported for this step. */
  usage?: Usage;
};

const EMPTY_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

const DEFAULT_TEXT_MODEL: Model<string> = {
  id: "runtime-text",
  name: "Runtime Text",
  api: "runtime-text",
  provider: "builtin-pi",
  baseUrl: "",
  reasoning: false,
  input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 0,
  maxTokens: 0,
};

function assistantMessage(
  model: Model<string>,
  content: AssistantMessage["content"],
  stopReason: AssistantMessage["stopReason"],
  errorMessage?: string,
  usage: Usage = EMPTY_USAGE,
): AssistantMessage {
  return {
    role: "assistant",
    content,
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage,
    stopReason,
    ...(errorMessage ? { errorMessage } : {}),
    timestamp: Date.now(),
  };
}

function failureStream(
  model: Model<string>,
  code: string,
  aborted = false,
): AssistantMessageEventStream {
  const stream = createAssistantMessageEventStream();
  stream.push({
    type: "start",
    partial: assistantMessage(model, [], "pending"),
  });
  stream.push({
    type: "error",
    reason: aborted ? "aborted" : "error",
    error: assistantMessage(model, [], aborted ? "aborted" : "error", code),
  });
  return stream;
}

/**
 * One place where an invocation's usage becomes a project fact. A turn that
 * ran on the text-delta seam never received token facts, so its usage stays
 * explicitly unknown rather than reading as a free invocation.
 */
function normalizeUsage(
  usage: Usage,
  basis: {
    pricing?: PiModelCost | null;
    usageKnown: boolean;
    completeness?: PiUsageCompleteness;
    measurement?: PiUsageMeasurement;
  },
): PiRuntimeUsage {
  const cost = estimatePiInvocationCost({
    tokens: {
      input: usage.input,
      output: usage.output,
      cacheRead: usage.cacheRead,
      cacheWrite: usage.cacheWrite,
      ...(usage.cacheWrite1h !== undefined
        ? { cacheWrite1h: usage.cacheWrite1h }
        : {}),
      totalTokens: usage.totalTokens,
    },
    pricing: readPiFrozenPricing(basis.pricing),
    usageKnown: basis.usageKnown,
  });
  return {
    input: usage.input,
    output: usage.output,
    cacheRead: usage.cacheRead,
    cacheWrite: usage.cacheWrite,
    ...(usage.cacheWrite1h !== undefined
      ? { cacheWrite1h: usage.cacheWrite1h }
      : {}),
    totalTokens: usage.totalTokens,
    costEstimate: cost.estimate,
    costState: cost.state,
    usageKnown: basis.usageKnown,
    completeness:
      basis.completeness ?? (basis.usageKnown ? "complete" : "unknown"),
    ...(basis.measurement ? { measurement: { ...basis.measurement } } : {}),
    cost: {
      input: usage.cost.input,
      output: usage.cost.output,
      cacheRead: usage.cost.cacheRead,
      cacheWrite: usage.cost.cacheWrite,
      total: usage.cost.total,
    },
  };
}

export function unknownPiRuntimeUsage(): PiRuntimeUsage {
  return normalizeUsage(EMPTY_USAGE, { usageKnown: false });
}

function resourceText(resource: PiRuntimeResource): string {
  return resource.displayName
    ? resource.displayName + " (" + resource.ref + ")"
    : resource.ref;
}

function argumentsRecord(value: JsonValue): Record<string, JsonValue> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function toNativeUserContent(
  message: Extract<PiRuntimeMessage, { role: "user" }>,
): TextContent[] | string {
  const parts: TextContent[] = [];
  if (message.text) parts.push({ type: "text", text: message.text });
  for (const resource of message.resources ?? [])
    parts.push({ type: "text", text: resourceText(resource) });
  if (parts.length === 1 && parts[0].text === message.text) return message.text;
  return parts.length ? parts : "";
}

function toNativeMessage(
  message: PiRuntimeMessage,
  model: Model<string>,
): Message {
  if (message.role === "user")
    return {
      role: "user",
      content: toNativeUserContent(message),
      timestamp: Date.now(),
    };
  if (message.role === "tool")
    return {
      role: "toolResult",
      toolCallId: message.callId,
      toolName: message.name,
      content: message.text ? [{ type: "text", text: message.text }] : [],
      isError: message.isError,
      timestamp: Date.now(),
    };
  const content: AssistantMessage["content"] = [];
  if (message.thinking)
    content.push({ type: "thinking", thinking: message.thinking });
  if (message.text) content.push({ type: "text", text: message.text });
  for (const call of message.toolCalls ?? [])
    content.push({
      type: "toolCall",
      id: call.callId,
      name: call.name,
      arguments: argumentsRecord(call.arguments),
    });
  return assistantMessage(
    model,
    content,
    message.toolCalls?.length ? "toolUse" : "stop",
  );
}

function projectNativeMessage(
  message: AgentMessage,
): PiRuntimeMessage | undefined {
  if (message.role === "user")
    return { role: "user", text: contentText(message.content) };
  if (message.role === "toolResult")
    return {
      role: "tool",
      callId: message.toolCallId,
      name: message.toolName,
      text: contentText(message.content),
      isError: message.isError,
    };
  if (message.role !== "assistant") return undefined;
  const toolCalls: PiRuntimeToolCall[] = [];
  for (const block of message.content) {
    if (block.type !== "toolCall") continue;
    toolCalls.push({
      callId: block.id,
      name: block.name,
      arguments: (block.arguments ?? {}) as JsonValue,
    });
  }
  return {
    role: "assistant",
    text: contentText(message.content),
    ...(toolCalls.length ? { toolCalls } : {}),
  };
}

function thinkingText(content: AssistantMessage["content"]): string {
  return content
    .filter((block) => block.type === "thinking")
    .map((block) => block.thinking)
    .join("");
}

function toolCallsOf(
  content: AssistantMessage["content"],
): PiRuntimeToolCall[] {
  const calls: PiRuntimeToolCall[] = [];
  for (const block of content) {
    if (block.type !== "toolCall") continue;
    calls.push({
      callId: block.id,
      name: block.name,
      arguments: (block.arguments ?? {}) as JsonValue,
    });
  }
  return calls;
}

function nativeToolDefinition(
  tool: PiRuntimeTool,
  execute: AgentTool["execute"],
): AgentTool {
  return {
    name: tool.name,
    description: tool.description,
    label: tool.name,
    parameters: tool.schema as unknown as Tool["parameters"],
    ...(tool.prepareArguments
      ? {
          prepareArguments:
            tool.prepareArguments as unknown as AgentTool["prepareArguments"],
        }
      : {}),
    execute,
  };
}

function projectContextInput(
  context: TranscriptContext,
  signal: AbortSignal,
): PiRuntimeModelInput {
  const messages: PiRuntimeModelInput["messages"][number][] = [];
  for (const message of context.messages) {
    if (message.role === "user" || message.role === "assistant")
      messages.push({ role: message.role, text: contentText(message.content) });
  }
  return {
    systemPrompt: getCurrentSystemPrompt(context.messages),
    messages,
    signal,
  };
}

function streamFrom(modelStream: PiRuntimeModelSource): StreamFn {
  return (model, context, options) => {
    const stream = createAssistantMessageEventStream();
    const signal = options?.signal;
    if (!signal) {
      stream.push({
        type: "error",
        reason: "error",
        error: assistantMessage(
          model,
          [],
          "error",
          "runtime_signal_unavailable",
        ),
      });
      return stream;
    }
    void (async () => {
      let text = "";
      stream.push({
        type: "start",
        partial: assistantMessage(model, [], "pending"),
      });
      try {
        for await (const delta of modelStream(
          projectContextInput(context, signal),
        )) {
          if (signal.aborted) break;
          text += delta;
          stream.push({
            type: "text_delta",
            contentIndex: 0,
            delta,
            partial: assistantMessage(
              model,
              [{ type: "text", text }],
              "pending",
            ),
          });
        }
        if (signal.aborted)
          stream.push({
            type: "error",
            reason: "aborted",
            error: assistantMessage(model, [{ type: "text", text }], "aborted"),
          });
        else
          stream.push({
            type: "done",
            reason: "stop",
            message: assistantMessage(model, [{ type: "text", text }], "stop"),
          });
      } catch (error) {
        stream.push({
          type: "error",
          reason: "error",
          error: assistantMessage(
            model,
            [],
            "error",
            error instanceof PiModelStreamFailure ? error.code : "model_failed",
          ),
        });
      }
    })();
    return stream;
  };
}

function invocationIndex(invocationId: string): number {
  const value = Number(invocationId.slice(invocationId.lastIndexOf(":") + 1));
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Deterministic structured source for tests: each invocation consumes one
 * scripted step by index, emitting text/thinking deltas and/or tool calls.
 */
export function createPiTextProviderSource(options: {
  steps: readonly PiRuntimeScriptedTurn[];
  model?: Model<string>;
}): { model: Model<string>; source: PiRuntimeProviderSource } {
  const model = options.model ?? DEFAULT_TEXT_MODEL;
  // A scripted step that declares a usage is the evidence for it. A step that
  // declares none leaves the invocation unknown rather than reporting a free
  // zero it never measured.
  let measured: Usage | undefined;
  const source: PiRuntimeProviderSource = ({ invocationId: id }) => {
    const index = invocationIndex(id);
    const step =
      options.steps[Math.min(index, Math.max(options.steps.length - 1, 0))] ??
      {};
    const content: AssistantMessage["content"] = [];
    if (step.thinking)
      content.push({ type: "thinking", thinking: step.thinking });
    if (step.text) content.push({ type: "text", text: step.text });
    for (const call of step.toolCalls ?? [])
      content.push({
        type: "toolCall",
        id: call.callId,
        name: call.name,
        arguments: argumentsRecord(call.arguments),
      });
    const toolUse = (step.toolCalls?.length ?? 0) > 0;
    const stopReason = toolUse ? ("toolUse" as const) : ("stop" as const);
    const stream = createAssistantMessageEventStream();
    measured = step.usage;
    stream.push({
      type: "start",
      partial: assistantMessage(model, [], "pending"),
    });
    if (step.text)
      stream.push({
        type: "text_delta",
        contentIndex: 0,
        delta: step.text,
        partial: assistantMessage(model, content, "pending"),
      });
    stream.push({
      type: "done",
      reason: stopReason,
      message: assistantMessage(
        model,
        content,
        stopReason,
        undefined,
        measured,
      ),
    });
    return stream;
  };
  source.usageKnown = (usage) => !!measured && usage === measured;
  return { model, source };
}

/** Cycle detection scans repeated tool cycles of length one through this bound. */
export const PI_RUNTIME_LOOP_GUARD_MAX_CYCLE_LENGTH = 5;
/** A deterministic cycle stops the run once it repeats this many times. */
export const PI_RUNTIME_LOOP_GUARD_CYCLE_REPEATS = 5;
const PI_RUNTIME_LOOP_GUARD_STALL_BATCHES = 5;

/** Recent tool batches survive owner waits and restarts. */
export type PiRuntimeLoopGuardState = {
  cycles: string[];
  /** One consecutive same-tool, same-code rejection run without progress. */
  stall?: {
    tool: string;
    code: string;
    batches: number;
    progress?: string;
  };
};

export type PiRuntimeLoopGuardInput = {
  state: PiRuntimeLoopGuardState;
  persist?: (state: PiRuntimeLoopGuardState) => Promise<void> | void;
};

export type PiRuntimeLoopGuard = {
  readonly state: PiRuntimeLoopGuardState;
  /** A repeated cycle or same-tool rejection stall reached its stop bound. */
  isCycleBlocked(): boolean;
  /** Records the executed batch fingerprint that feeds cycle detection. */
  recordToolBatch(batch: PiRuntimeLoopGuardBatch): Promise<void>;
};

/**
 * Executed tool batch facts that form one deterministic fingerprint. The
 * fingerprint carries tool names, normalized arguments, per-call result
 * category and the owner's progress digest, so a genuine change of result or
 * progress breaks a cycle instead of being counted as a repeat.
 */
export type PiRuntimeLoopGuardBatch = {
  calls: readonly PiRuntimeToolCall[];
  results: readonly PiRuntimeToolResult[];
  /** Opaque effective-work token; a change breaks cycles and rejection stalls. */
  progress?: string;
};

/**
 * Determines whether the recent tool batch signatures already contain a
 * deterministic cycle of length one through five repeated five times. Only the
 * runtime's own recorded batch facts feed the check; streamed text never does.
 */
function repeatedToolCycle(cycles: readonly string[]): boolean {
  const repeats = PI_RUNTIME_LOOP_GUARD_CYCLE_REPEATS;
  for (
    let length = 1;
    length <= PI_RUNTIME_LOOP_GUARD_MAX_CYCLE_LENGTH;
    length++
  ) {
    const span = length * repeats;
    if (cycles.length < span) continue;
    const start = cycles.length - span;
    let repeated = true;
    for (let offset = 0; offset < span; offset++) {
      if (cycles[start + offset] !== cycles[start + (offset % length)]) {
        repeated = false;
        break;
      }
    }
    if (repeated) return true;
  }
  return false;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object")
    return JSON.stringify(value) ?? "null";
  if (Array.isArray(value))
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  const record = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonicalJson(record[key]))
      .join(",") +
    "}"
  );
}

/** Deterministic result category of one settled tool call. */
function toolResultCategory(result: PiRuntimeToolResult | undefined): string {
  if (!result) return "withheld";
  const certainty = result.effectCertainty ?? "not_applicable";
  return (result.isError ? "error" : "ok") + ":" + certainty;
}

const STALL_FAILURE_CODES = new Set(["policy_denied", "invalid_request"]);

function stalledFailureCode(
  result: PiRuntimeToolResult | undefined,
): string | undefined {
  return result?.isError &&
    result.failure?.retryable === false &&
    STALL_FAILURE_CODES.has(result.failure.code)
    ? result.failure.code
    : undefined;
}

function isNoProgressToolCall(call: PiRuntimeToolCall): boolean {
  const name = call.name.toLowerCase();
  if (name === "pwd") return true;
  if (name !== "powershell" && name !== "bash") return false;
  const command =
    call.arguments &&
    typeof call.arguments === "object" &&
    !Array.isArray(call.arguments) &&
    typeof call.arguments.command === "string"
      ? call.arguments.command.trim().toLowerCase()
      : "";
  return ["pwd", "get-location", "true", "false"].includes(command);
}

function batchMadeProgress(batch: PiRuntimeLoopGuardBatch): boolean {
  const byCall = new Map(
    batch.results.map((result) => [result.callId, result]),
  );
  return batch.calls.some((call) => {
    if (isNoProgressToolCall(call)) return false;
    const result = byCall.get(call.callId);
    return (
      !!result &&
      !result.isError &&
      result.effectCertainty !== "unknown" &&
      result.effectCertainty !== "not_started"
    );
  });
}

function rejectionStall(
  batch: PiRuntimeLoopGuardBatch,
): { tool: string; code: string } | undefined {
  const byCall = new Map(
    batch.results.map((result) => [result.callId, result]),
  );
  const rejected = batch.calls.flatMap((call) => {
    const code = stalledFailureCode(byCall.get(call.callId));
    return code ? [{ tool: call.name, code }] : [];
  });
  if (!rejected.length) return undefined;
  const tools = new Set(rejected.map((item) => item.tool));
  const codes = new Set(rejected.map((item) => item.code));
  return tools.size === 1 && codes.size === 1
    ? { tool: rejected[0].tool, code: rejected[0].code }
    : undefined;
}

/** Deterministic identity of one executed tool batch. */
function toolBatchFingerprint(batch: PiRuntimeLoopGuardBatch): string {
  if (!batch.calls.length) return "";
  const byCall = new Map(
    batch.results.map((result) => [result.callId, result]),
  );
  const entries = batch.calls.map((call) => [
    call.name,
    canonicalJson(call.arguments),
    toolResultCategory(byCall.get(call.callId)),
  ]);
  return JSON.stringify([entries, batch.progress ?? ""]);
}

export function createPiRuntimeLoopGuard(
  input?: PiRuntimeLoopGuardInput,
): PiRuntimeLoopGuard {
  const state: PiRuntimeLoopGuardState = input?.state ?? { cycles: [] };
  if (!Array.isArray(state.cycles)) state.cycles = [];
  return {
    state,
    isCycleBlocked: () =>
      repeatedToolCycle(state.cycles) ||
      (state.stall?.batches ?? 0) >= PI_RUNTIME_LOOP_GUARD_STALL_BATCHES,
    recordToolBatch: async (batch) => {
      const signature = toolBatchFingerprint(batch);
      if (signature) {
        state.cycles.push(signature);
        const ceiling =
          PI_RUNTIME_LOOP_GUARD_MAX_CYCLE_LENGTH *
          PI_RUNTIME_LOOP_GUARD_CYCLE_REPEATS;
        if (state.cycles.length > ceiling)
          state.cycles.splice(0, state.cycles.length - ceiling);
      }
      const stall = state.stall;
      const changed =
        batchMadeProgress(batch) ||
        (stall &&
          batch.progress !== undefined &&
          batch.progress !== stall.progress);
      if (changed) {
        delete state.stall;
      } else {
        const rejected = rejectionStall(batch);
        if (
          rejected &&
          stall?.tool === rejected.tool &&
          stall.code === rejected.code
        )
          stall.batches += 1;
        else if (rejected)
          state.stall = {
            ...rejected,
            batches: 1,
            ...(batch.progress !== undefined
              ? { progress: batch.progress }
              : {}),
          };
      }
      await input?.persist?.(state);
    },
  };
}

export class PiRuntime {
  openSession(options: PiRuntimeSessionOptions): PiRuntimeSession {
    const { sessionId } = options;
    if (!sessionId.trim()) throw new Error("session_id_required");
    const audit = options.audit;
    // The context is only the owner identity this session already holds, so
    // there is no callback to forward and no audit schema here: the audit
    // module owns admission and storage. `record` is synchronous and
    // non-throwing, so recording never adds latency to a turn; where a
    // canonical owner callback is involved, the record happens after that
    // callback is awaited, never instead of it.
    const auditRecord = (
      fact: Omit<PiRuntimeAuditFact, "owner" | "root" | "workspaceDir">,
    ) => {
      if (!audit) return;
      recordPiRuntimeAudit({ ...fact, ...audit });
    };
    const textStream =
      "modelStream" in options ? options.modelStream : undefined;
    const model = "source" in options ? options.model : DEFAULT_TEXT_MODEL;
    const source = "source" in options ? options.source : undefined;
    // Usage is only "known" when the source can prove it measured one. The
    // legacy text-delta seam reports none, and a source without evidence cannot
    // tell an absent usage from an all-zero one, so both stay unknown.
    const usageBasis = {
      pricing: "pricing" in options ? (options.pricing ?? null) : null,
      usageKnown: (message: AssistantMessage) =>
        ("usageKnown" in options && options.usageKnown
          ? options.usageKnown(message)
          : source?.usageKnown
            ? source.usageKnown(message.usage)
            : !!source && hasPiReportedUsage(message.usage)) === true,
      completeness: (message: AssistantMessage): PiUsageCompleteness =>
        source?.usageCompleteness?.(message) ??
        (("usageKnown" in options && options.usageKnown
          ? options.usageKnown(message)
          : source?.usageKnown
            ? source.usageKnown(message.usage)
            : !!source && hasPiReportedUsage(message.usage)) === true
          ? "complete"
          : "unknown"),
      measurement: (
        message: AssistantMessage,
      ): PiUsageMeasurement | undefined => source?.usageMeasurement?.(message),
    };
    const agentSource: PiRuntimeProviderSource | undefined = source
      ? source
      : textStream
        ? (request) =>
            streamFrom(textStream)(request.model, request.context, {
              signal: request.signal,
            })
        : undefined;
    const agent = new Agent({
      sessionId,
      initialState: { model, tools: [], systemPrompt: "" },
      streamFn: () => failureStream(model, "runtime_failed"),
    });
    agent.toolExecution = "parallel";
    let disposed = false;
    let active = false;
    let activeAbort: (() => void) | null = null;

    const emitInto = async (
      events: EventStream<PiRuntimeEvent, PiTurnResult>,
      turnId: string,
      counter: { sequence: number },
      payload: PiRuntimeEventPayload,
      onEvent?: (event: PiRuntimeEvent) => Promise<void> | void,
    ) => {
      const event = {
        ...payload,
        sessionId,
        turnId,
        sequence: ++counter.sequence,
      } as PiRuntimeEvent;
      if (onEvent) await onEvent(event);
      events.push(event);
      return event;
    };

    const textTurn = (input: PiRuntimeTextTurnInput): PiRuntimeTurn => {
      if (disposed) throw new Error("session_disposed");
      if (active) throw new Error("owner_busy");
      if (!input.turnId.trim()) throw new Error("turn_id_required");
      if (!textStream) throw new Error("session_mode_invalid");
      active = true;
      auditRecord({
        operation: "turn.started",
        origin: "runtime",
        correlation: {
          sessionId,
          turnId: input.turnId,
          invocationId: input.turnId + ":invocation:0",
        },
      });
      agent.state.model = DEFAULT_TEXT_MODEL;
      agent.state.messages = normalizeContext({
        systemPrompt: input.systemPrompt ?? "",
        messages: agent.state.messages.filter(
          (message) => message.role !== "system",
        ) as Message[],
      }).messages;
      agent.state.tools = [];
      agent.streamFunction = streamFrom(textStream);
      agent.transformContext = undefined;
      agent.beforeToolCall = undefined;
      agent.prepareRequest = undefined;
      agent.finishTurn = undefined;
      const events = new EventStream<PiRuntimeEvent, PiTurnResult>(
        (event) => event.kind === "terminal",
        (event) =>
          event.kind === "terminal" ? event.result : { status: "canceled" },
      );
      const counter = { sequence: 0 };
      const invocationId = input.turnId + ":invocation:0";
      let terminal = false;
      let text = "";
      let nativeFailure = false;
      let nativeFailureCode: PiTurnFailureCode = "model_failed";
      const emit = (payload: PiRuntimeEventPayload) =>
        emitInto(events, input.turnId, counter, payload);
      const finish = async (result: PiTurnResult) => {
        if (terminal) return;
        terminal = true;
        auditRecord({
          operation: "turn.terminal",
          origin: "runtime",
          correlation: {
            sessionId,
            turnId: input.turnId,
            invocationId: input.turnId + ":invocation:0",
          },
          attributes: { status: result.status },
        });
        await emit({ kind: "terminal", result });
      };
      const unsubscribe = agent.subscribe(async (event) => {
        if (terminal) return;
        if (
          event.type === "message_update" &&
          event.assistantMessageEvent.type === "text_delta"
        ) {
          const delta = event.assistantMessageEvent.delta;
          text += delta;
          await emit({ kind: "text_delta", invocationId, text: delta });
        } else if (
          event.type === "message_end" &&
          event.message.role === "assistant"
        ) {
          nativeFailure = event.message.stopReason === "error";
          if (
            nativeFailure &&
            event.message.errorMessage &&
            isPiModelFailureCode(event.message.errorMessage)
          )
            nativeFailureCode = event.message.errorMessage as PiTurnFailureCode;
        }
      });
      const abort = () => {
        if (terminal) return;
        finish({ status: "canceled" });
        agent.abort();
      };
      const suspend = () => {
        if (terminal) return;
        finish({ status: "suspended" });
        agent.abort();
      };
      activeAbort = abort;
      const settle = (result: PiTurnResult) => {
        unsubscribe();
        active = false;
        activeAbort = null;
        finish(result);
      };
      const settled = agent.prompt(input.prompt).then(
        () =>
          settle(
            nativeFailure
              ? {
                  status: "failed",
                  failure: {
                    code: nativeFailureCode,
                    message: "Model execution failed",
                  },
                }
              : { status: "completed", text },
          ),
        () =>
          settle({
            status: "failed",
            failure: {
              code: "runtime_failed",
              message: "Runtime execution failed",
            },
          }),
      );
      return { events, result: events.result(), settled, abort, suspend };
    };

    const agentTurn = (input: PiRuntimeTurnInput): PiRuntimeTurn => {
      if (disposed) throw new Error("session_disposed");
      if (active) throw new Error("owner_busy");
      if (!input.turnId.trim()) throw new Error("turn_id_required");
      if (!agentSource) throw new Error("session_mode_invalid");
      active = true;
      auditRecord({
        operation: "turn.started",
        origin: "runtime",
        correlation: { sessionId, turnId: input.turnId },
      });
      const events = new EventStream<PiRuntimeEvent, PiTurnResult>(
        (event) => event.kind === "terminal",
        (event) =>
          event.kind === "terminal" ? event.result : { status: "canceled" },
      );
      const counter = { sequence: 0 };
      let terminal = false;
      let nativeFailure = false;
      let nativeFailureCode: PiTurnFailureCode = "model_failed";
      let prepareFailed = false;
      let evidence: PiFailureEvidence | undefined;
      const loopGuard = createPiRuntimeLoopGuard(input.loopGuard);
      let invocationCount = 0;
      let invocationId = "";
      let providerTerminal: PiProviderTerminal | undefined;
      let finalText = "";
      let batchAssistant: AssistantMessage | undefined;
      let batchCalls: PiRuntimeToolCall[] = [];
      let batchResults = new Map<string, PiRuntimeToolResult>();
      let batchPromise: Promise<void> | undefined;
      let batchSuspended = false;
      let batchWaitingUser = false;
      let batchSuspendedRun = false;
      let batchUnknown = false;
      let batchText = "";
      let suppressed = new Set<string>();
      const preflightObserved = new Set<string>();
      const preDispatchFailures = new Map<string, string>();
      let invocationCalls: PiRuntimeToolCall[] = [];
      let truncated = false;
      let invocationTools: readonly Tool[] = [];
      const sanitizePreDispatchResults = (messages: AgentMessage[]) =>
        messages.map((message) => {
          if (message.role !== "toolResult" || !message.isError) return message;
          const text = preDispatchFailures.get(message.toolCallId);
          return text
            ? {
                ...message,
                content: [{ type: "text" as const, text }],
                details: {},
              }
            : message;
        });
      let invocationStarted = false;
      let invocationSettled = false;
      let invocationSuppressed = false;
      let invocationIndexValue = 0;
      let suppressing = false;
      let suspending = false;
      let guardBlocked = false;
      let failure: PiTurnFailureCode | undefined;
      let persistenceFailed = false;
      const physicalProviders: Promise<void | "unknown">[] = [];
      const persistenceResult = (): PiTurnResult => ({
        status: "failed",
        failure: {
          code: "persistence_failed",
          message: "Canonical persistence failed",
        },
      });
      const emit = async (payload: PiRuntimeEventPayload) => {
        try {
          if (persistenceFailed) throw new Error("persistence_failed");
          return await emitInto(
            events,
            input.turnId,
            counter,
            payload,
            input.onEvent,
          );
        } catch {
          persistenceFailed = true;
          failure = "persistence_failed";
          agent.abort();
          throw new Error("persistence_failed");
        }
      };
      const finish = async (result: PiTurnResult) => {
        if (terminal) return;
        terminal = true;
        try {
          if (
            result.status === "failed" &&
            evidence &&
            result.failure.code !== "persistence_failed"
          )
            result = { ...result, failure: { ...result.failure, evidence } };
          await emit({ kind: "terminal", result });
          auditRecord({
            operation: "turn.terminal",
            origin: "runtime",
            correlation: {
              sessionId,
              turnId: input.turnId,
              ...(invocationId ? { invocationId } : {}),
            },
            attributes: { status: result.status },
          });
        } catch {
          // Completion must remain observable even when its canonical sink fails.
          await emitInto(events, input.turnId, counter, {
            kind: "terminal",
            result: persistenceResult(),
          });
        }
      };
      const beginBatch = (assistant: AssistantMessage) => {
        if (batchAssistant === assistant) return;
        batchAssistant = assistant;
        batchCalls = [];
        batchResults = new Map();
        batchPromise = undefined;
        batchSuspended = false;
        batchWaitingUser = false;
        batchSuspendedRun = false;
        batchUnknown = false;
        suppressed = new Set();
        batchText = contentText(assistant.content);
      };
      const ensureBatch = (signal: AbortSignal) =>
        (batchPromise ??= (async () => {
          if (persistenceFailed) throw new Error("persistence_failed");
          const calls = batchCalls.slice();
          const outcome = await input.executeTools!({
            turnId: input.turnId,
            assistantText: batchText,
            calls,
            allCalls: invocationCalls,
            signal,
          });
          for (const result of outcome.results)
            batchResults.set(result.callId, result);
          try {
            // The Skill Run records the settled batch after its last permission decision.
            if (!outcome.suspended)
              await loopGuard.recordToolBatch({
                calls,
                results: outcome.results,
                progress: outcome.progress,
              });
          } catch {
            failure = "persistence_failed";
          }
          const outstanding =
            (outcome.pending?.length ?? 0) > 0 ||
            calls.some((call) => !batchResults.has(call.callId));
          batchWaitingUser = outcome.waitingUser === true;
          batchSuspendedRun = outcome.suspendedRun === true;
          batchSuspended =
            (outcome.suspended === true || outstanding) &&
            !batchWaitingUser &&
            !batchSuspendedRun;
          batchUnknown =
            (outcome.unknown?.length ?? 0) > 0 ||
            outcome.results.some(
              (result) => result.effectCertainty === "unknown",
            );
        })());
      const toolExecute =
        (tool: PiRuntimeTool): AgentTool["execute"] =>
        async (callId, params, signal) => {
          if (persistenceFailed) throw new Error("persistence_failed");
          const name = tool.name;
          const abortSignal = signal ?? agent.signal!;
          if (!input.executeTools) {
            const outcome = await tool.execute({
              callId,
              name,
              arguments: params,
              signal: abortSignal,
            });
            return {
              content: outcome.text
                ? [{ type: "text" as const, text: outcome.text }]
                : [],
              details: {},
              isError: outcome.isError === true,
            };
          }
          await ensureBatch(abortSignal);
          const result = batchResults.get(callId);
          if (!result) {
            suppressed.add(callId);
            return { content: [], details: {}, isError: false };
          }
          return {
            content: result.text
              ? [{ type: "text" as const, text: result.text }]
              : [],
            details: {},
            isError: result.isError,
          };
        };
      agent.state.model = model;
      agent.state.tools = (input.tools ?? []).map((tool) =>
        nativeToolDefinition(tool, toolExecute(tool)),
      );
      agent.state.messages = normalizeContext({
        systemPrompt: input.systemPrompt ?? "",
        messages: input.messages.length
          ? input.messages.map((message) => toNativeMessage(message, model))
          : [{ role: "user", content: "", timestamp: Date.now() }],
        tools: agent.state.tools,
      }).messages;
      agent.prepareRequest = async ({ context }, signal) => {
        const index = invocationCount++;
        invocationId = input.turnId + ":invocation:" + index;
        invocationIndexValue = index;
        evidence = undefined;
        invocationStarted = false;
        invocationSettled = false;
        providerTerminal = undefined;
        invocationSuppressed = false;
        prepareFailed = false;
        guardBlocked = false;
        if (suppressing || suspending) return;
        invocationTools = context.tools ?? [];
        if (preDispatchFailures.size)
          context.messages = sanitizePreDispatchResults(context.messages);
        if (loopGuard.isCycleBlocked()) {
          guardBlocked = true;
          const stall = loopGuard.state.stall;
          failure =
            stall &&
            stall.batches >= PI_RUNTIME_LOOP_GUARD_STALL_BATCHES &&
            (stall.code === "policy_denied" || stall.code === "invalid_request")
              ? stall.code
              : "agent_loop_limit_exceeded";
          invocationSuppressed = true;
          return;
        }
        if (!input.prepareInvocation) return;
        try {
          const plan = await input.prepareInvocation({
            turnId: input.turnId,
            invocationId,
            invocationIndex: index,
            messages: context.messages
              .map(projectNativeMessage)
              .filter((message): message is PiRuntimeMessage => !!message),
            signal: signal ?? agent.signal!,
          });
          if (!plan) return;
          const tools = plan.tools
            ? plan.tools.map((tool) =>
                nativeToolDefinition(tool, toolExecute(tool)),
              )
            : context.tools;
          invocationTools = tools ?? [];
          // SDK system/tool deltas are transient. Each prepared request owns a
          // fresh declaration set while canonical user/assistant/tool history stays intact.
          return {
            context: {
              messages: normalizeContext({
                systemPrompt:
                  plan.systemPrompt ?? getCurrentSystemPrompt(context.messages),
                messages: plan.messages
                  ? plan.messages.map((message) =>
                      toNativeMessage(message, model),
                    )
                  : (context.messages.filter(
                      (message) => message.role !== "system",
                    ) as Message[]),
                tools,
              }).messages,
              tools,
            },
          };
        } catch (error) {
          evidence = safePiFailureEvidence({
            stage: "preparation",
            invocationId,
            exceptionType: error instanceof Error ? error.name : undefined,
          });
          prepareFailed = true;
          invocationSuppressed = true;
          const code =
            error instanceof PiModelStreamFailure ||
            error instanceof PreparationError
              ? error.code
              : "preparation_failed";
          failure = code === "recovery_required" ? "preparation_failed" : code;
        }
      };
      agent.streamFunction = async (streamModel, context, streamOptions) => {
        const signal = streamOptions?.signal ?? agent.signal;
        if (suppressing || suspending || signal?.aborted)
          return failureStream(streamModel, "aborted", true);
        if (prepareFailed)
          return failureStream(streamModel, failure ?? "preparation_failed");
        if (guardBlocked)
          return failureStream(
            streamModel,
            failure ?? "agent_loop_limit_exceeded",
          );
        if (!signal) {
          invocationSuppressed = true;
          failure = "provider_stream_error";
          return failureStream(streamModel, "provider_stream_error");
        }
        invocationStarted = true;
        invocationSettled = false;
        await emit({
          kind: "invocation_started",
          invocationId,
          invocationIndex: invocationIndexValue,
        });
        if (signal.aborted || terminal)
          return failureStream(streamModel, "aborted", true);
        // The owner has observed invocation_started through its canonical
        // event callback; only now does the structural fact exist.
        auditRecord({
          operation: "model.invocation_started",
          origin: "provider",
          correlation: { sessionId, turnId: input.turnId, invocationId },
          attributes: { count: invocationIndexValue + 1 },
        });
        try {
          const forwarded = createAssistantMessageEventStream();
          const providerContext = preDispatchFailures.size
            ? {
                ...context,
                messages: sanitizePreDispatchResults(context.messages),
              }
            : context;
          const abortStream = () =>
            forwarded.push({
              type: "error",
              reason: "aborted",
              error: assistantMessage(streamModel, [], "aborted"),
            });
          signal.addEventListener("abort", abortStream, { once: true });
          const limits =
            "providerTimeouts" in options
              ? options.providerTimeouts
              : undefined;
          let inactiveTimer: ReturnType<typeof setTimeout> | undefined;
          const expire = () => {
            if (terminal) return;
            failure = "provider_timeout";
            providerTerminal = {
              status: "timeout",
              code: "provider_timeout",
            };
            suppressing = true;
            forwarded.push({
              type: "error",
              reason: "error",
              error: assistantMessage(
                streamModel,
                [],
                "error",
                "provider_timeout",
              ),
            });
            void finish({
              status: "failed",
              failure: {
                code: "provider_timeout",
                message: "Provider execution timed out",
              },
            });
            agent.abort();
          };
          const activity = () => {
            clearTimeout(inactiveTimer);
            inactiveTimer = setTimeout(
              expire,
              limits?.inactivityMs ?? PI_PROVIDER_INACTIVITY_MS,
            );
          };
          activity();
          const hardTimer = setTimeout(
            expire,
            limits?.hardMs ?? PI_PROVIDER_HARD_LIMIT_MS,
          );
          const physical = (async () => {
            try {
              const provider = await agentSource!({
                sessionId,
                turnId: input.turnId,
                invocationId,
                model: streamModel,
                context: providerContext,
                signal,
                onFailureEvidence: (observed) => {
                  const safe = safePiFailureEvidence({
                    ...observed,
                    invocationId,
                  });
                  if (safe) evidence = { ...safe, ...evidence };
                },
                onProviderTerminal: (terminalEvidence) => {
                  providerTerminal = terminalEvidence;
                  if (terminalEvidence.status === "failed") {
                    const { httpStatus, requestId, unsupportedParameter } =
                      terminalEvidence;
                    evidence = safePiFailureEvidence({
                      stage: httpStatus ? "http" : "response",
                      ...evidence,
                      invocationId,
                      ...(httpStatus && { httpStatus }),
                      ...(requestId && { requestId }),
                      ...(unsupportedParameter && {
                        cause: "unsupported_parameter",
                        parameter: unsupportedParameter,
                      }),
                    });
                  } else if (terminalEvidence.status === "incomplete") {
                    const { reason } = terminalEvidence;
                    evidence = safePiFailureEvidence({
                      stage: "response",
                      ...evidence,
                      invocationId,
                      cause:
                        reason === "max_output_tokens"
                          ? "output_limit"
                          : reason,
                    });
                  }
                },
                onProviderRetry: async ({
                  terminal: priorTerminal,
                  usage: priorUsage,
                  usageCompleteness,
                  usageMeasurement,
                }) => {
                  if (signal.aborted || terminal || invocationSettled)
                    return false;
                  const priorId = invocationId;
                  invocationSettled = true;
                  await emit({
                    kind: "invocation_terminal",
                    invocationId: priorId,
                    stopReason: "error",
                    usage: normalizeUsage(priorUsage, {
                      pricing: usageBasis.pricing,
                      usageKnown: usageCompleteness !== "unknown",
                      completeness: usageCompleteness,
                      measurement: usageMeasurement,
                    }),
                    providerTerminal: priorTerminal,
                  });
                  auditRecord({
                    operation: "model.invocation_terminal",
                    origin: "provider",
                    correlation: {
                      sessionId,
                      turnId: input.turnId,
                      invocationId: priorId,
                    },
                    attributes: {
                      reason: "error",
                      retry: invocationCount,
                    },
                  });
                  if (input.onInvocationSettled)
                    await Promise.resolve(
                      input.onInvocationSettled({
                        turnId: input.turnId,
                        invocationId: priorId,
                      }),
                    );
                  const nextIndex = invocationCount++;
                  invocationIndexValue = nextIndex;
                  evidence = undefined;
                  invocationId = input.turnId + ":invocation:" + nextIndex;
                  providerTerminal = undefined;
                  invocationStarted = true;
                  invocationSettled = false;
                  await emit({
                    kind: "invocation_started",
                    invocationId,
                    invocationIndex: nextIndex,
                  });
                  auditRecord({
                    operation: "model.invocation_started",
                    origin: "provider",
                    correlation: {
                      sessionId,
                      turnId: input.turnId,
                      invocationId,
                    },
                    attributes: {
                      count: nextIndex + 1,
                      retry: nextIndex,
                    },
                  });
                  return true;
                },
              });
              for await (const event of provider) {
                if (terminal || signal.aborted) continue;
                activity();
                forwarded.push(event);
              }
            } catch (error) {
              evidence = safePiFailureEvidence({
                stage: "provider",
                exceptionType: error instanceof Error ? error.name : undefined,
                ...(error instanceof PiModelStreamFailure &&
                  error.unsupportedParameter && {
                    cause: "unsupported_parameter",
                    parameter: error.unsupportedParameter,
                  }),
                ...(error instanceof PiModelStreamFailure && error.evidence),
                ...evidence,
                invocationId,
              });
              if (!terminal)
                forwarded.push({
                  type: "error",
                  reason: "error",
                  error: assistantMessage(
                    streamModel,
                    [],
                    "error",
                    error instanceof PiModelStreamFailure
                      ? error.code
                      : "model_failed",
                  ),
                });
            } finally {
              signal.removeEventListener("abort", abortStream);
              clearTimeout(inactiveTimer);
              clearTimeout(hardTimer);
              // The provider actually finished, which is the physical fact
              // this hook reports. Gating on `terminal` skipped exactly the
              // abort and suspend paths where a caller most needs to know the
              // child is gone, and let a turn invent physical settlement from
              // its own logical result instead.
              if (input.onInvocationSettled)
                await Promise.resolve(
                  input.onInvocationSettled({
                    turnId: input.turnId,
                    invocationId,
                  }),
                );
            }
          })();
          physicalProviders.push(physical.catch(() => "unknown" as const));
          return forwarded;
        } catch (error) {
          evidence ??= safePiFailureEvidence({
            stage: "stream_init",
            invocationId,
            exceptionType: error instanceof Error ? error.name : undefined,
          });
          if (error instanceof PiModelStreamFailure)
            return failureStream(streamModel, error.code, signal.aborted);
          return failureStream(streamModel, "model_failed", signal.aborted);
        }
      };
      agent.beforeToolCall = async (context) => {
        beginBatch(context.assistantMessage);
        const call = context.toolCall;
        preflightObserved.add(call.id);
        if (input.beforeToolCall) {
          const decision = await input.beforeToolCall({
            turnId: input.turnId,
            assistantText: batchText,
            callId: call.id,
            name: call.name,
            arguments: context.args,
            signal: agent.signal!,
          });
          if (decision?.block) return { block: true, reason: decision.reason };
        }
        batchCalls.push({
          callId: call.id,
          name: call.name,
          arguments: context.args as JsonValue,
        });
        return undefined;
      };
      agent.finishTurn = async (turn) => {
        if (
          suppressing ||
          suspending ||
          failure ||
          guardBlocked ||
          batchSuspended ||
          batchUnknown ||
          batchWaitingUser ||
          batchSuspendedRun ||
          turn.message.stopReason === "error" ||
          turn.message.stopReason === "aborted"
        )
          return { action: "end" };
        if (!input.finishInvocation) return undefined;
        try {
          const action = await input.finishInvocation(invocationCalls);
          return action ? { action } : undefined;
        } catch {
          persistenceFailed = true;
          failure = "persistence_failed";
          return { action: "end" };
        }
      };
      const unsubscribe = agent.subscribe(async (event) => {
        if (terminal || (suppressing && event.type !== "tool_execution_end"))
          return;
        if (event.type === "message_update") {
          const update = event.assistantMessageEvent;
          if (update.type === "text_delta")
            await emit({
              kind: "text_delta",
              invocationId,
              text: update.delta,
            });
          else if (update.type === "thinking_delta")
            await emit({
              kind: "thinking_delta",
              invocationId,
              text: update.delta,
            });
        } else if (
          event.type === "message_end" &&
          event.message.role === "assistant"
        ) {
          if (invocationSuppressed) return;
          const message = event.message;
          preflightObserved.clear();
          invocationCalls = toolCallsOf(message.content);
          truncated = message.stopReason === "length";
          nativeFailure = message.stopReason === "error";
          if (
            nativeFailure &&
            message.errorMessage &&
            isPiModelFailureCode(message.errorMessage)
          )
            nativeFailureCode = message.errorMessage as PiTurnFailureCode;
          if (nativeFailure && !failure) failure = nativeFailureCode;
          const text = contentText(message.content);
          if (text) finalText = text;
          const usage = normalizeUsage(message.usage, {
            pricing: usageBasis.pricing,
            usageKnown: usageBasis.usageKnown(message),
            completeness: usageBasis.completeness(message),
            measurement: usageBasis.measurement(message),
          });
          if (
            message.stopReason !== "error" &&
            message.stopReason !== "aborted"
          )
            await emit({
              kind: "assistant_message",
              invocationId,
              text,
              thinking: thinkingText(message.content),
              toolCalls: invocationCalls,
              usage,
              stopReason: message.stopReason as PiRuntimeStopReason,
            });
          if (invocationStarted && !invocationSettled) {
            invocationSettled = true;
            await emit({
              kind: "invocation_terminal",
              invocationId,
              stopReason: message.stopReason as PiRuntimeStopReason,
              ...(message.stopReason === "error" ||
              message.stopReason === "aborted"
                ? { usage }
                : {}),
              ...(providerTerminal ? { providerTerminal } : {}),
            });
            auditRecord({
              operation: "model.invocation_terminal",
              origin: "provider",
              correlation: { sessionId, turnId: input.turnId, invocationId },
              attributes: { reason: message.stopReason },
            });
          }
        } else if (event.type === "tool_execution_end") {
          if (suppressed.has(event.toolCallId)) return;
          let text = contentText(event.result?.content ?? []);
          if (
            input.executeTools &&
            event.isError &&
            !preflightObserved.has(event.toolCallId)
          ) {
            const tool = invocationTools.find(
              (item) => item.name === event.toolName,
            );
            const call = invocationCalls.find(
              (item) => item.callId === event.toolCallId,
            );
            text = JSON.stringify(
              rejectedPiToolCall(
                { callId: event.toolCallId, name: event.toolName },
                truncated || tool
                  ? "invalid_request"
                  : "capability_unavailable",
                truncated
                  ? {
                      reason: "truncated",
                      suggestion: "Send a shorter complete tool call.",
                    }
                  : tool
                    ? piPreDispatchDetails(
                        tool.parameters,
                        call?.arguments,
                        event.toolName,
                      )
                    : {
                        reason: "undeclared_tool",
                        suggestion: "Choose a tool from the current catalog.",
                      },
              ),
            );
            preDispatchFailures.set(event.toolCallId, text);
          }
          await emit({
            kind: "tool_result",
            callId: event.toolCallId,
            name: event.toolName,
            text,
            isError: event.isError,
          });
        }
      });
      const abort = () => {
        if (terminal || suppressing || suspending) return;
        suppressing = true;
        void finish({ status: "canceled" });
        agent.abort();
      };
      const suspend = () => {
        if (terminal || suppressing || suspending) return;
        suspending = true;
        void finish({ status: "suspended" });
        agent.abort();
      };
      activeAbort = abort;
      const settle = async (result: PiTurnResult) => {
        unsubscribe();
        if (!suppressing && !suspending) {
          active = false;
          activeAbort = null;
        }
        try {
          if (!terminal && invocationStarted && !invocationSettled) {
            invocationSettled = true;
            await emit({
              kind: "invocation_terminal",
              invocationId,
              stopReason: "aborted",
              usage: normalizeUsage(EMPTY_USAGE, {
                pricing: usageBasis.pricing,
                usageKnown: false,
              }),
              ...(providerTerminal ? { providerTerminal } : {}),
            });
            auditRecord({
              operation: "model.invocation_terminal",
              origin: "provider",
              correlation: { sessionId, turnId: input.turnId, invocationId },
              attributes: { reason: "aborted" },
            });
          }
        } catch {
          result = persistenceResult();
        }
        await finish(persistenceFailed ? persistenceResult() : result);
      };
      // Even the SDK's error stream needs the clock.
      const logicalAgentCompletion =
        typeof performance === "undefined" ||
        typeof performance.now !== "function"
          ? settle({
              status: "failed",
              failure: {
                code: "runtime_capability_missing",
                message: "Runtime clock unavailable",
                evidence: {
                  stage: "stream_init",
                  capability: "performance.now",
                },
              },
            })
          : agent.continue().then(
              () =>
                settle(
                  suspending
                    ? { status: "suspended" }
                    : suppressing
                      ? { status: "canceled" }
                      : failure
                        ? {
                            status: "failed",
                            failure: {
                              code: failure,
                              message: "Turn execution failed",
                            },
                          }
                        : nativeFailure
                          ? {
                              status: "failed",
                              failure: {
                                code: nativeFailureCode,
                                message: "Model execution failed",
                              },
                            }
                          : batchUnknown
                            ? { status: "state_unknown" }
                            : batchSuspended
                              ? { status: "waiting_permission" }
                              : batchWaitingUser
                                ? { status: "waiting_user" }
                                : batchSuspendedRun
                                  ? { status: "suspended" }
                                  : { status: "completed", text: finalText },
                ),
              () =>
                settle(
                  suspending
                    ? { status: "suspended" }
                    : suppressing
                      ? { status: "canceled" }
                      : failure
                        ? {
                            status: "failed",
                            failure: {
                              code: failure,
                              message: "Turn execution failed",
                            },
                          }
                        : {
                            status: "failed",
                            failure: {
                              code: "runtime_failed",
                              message: "Runtime execution failed",
                            },
                          },
                ),
            );
      const settled = logicalAgentCompletion.then(async () => {
        const outcomes = await Promise.all(physicalProviders);
        if (outcomes.includes("unknown")) return "unknown" as const;
        active = false;
        activeAbort = null;
      });
      return { events, result: events.result(), settled, abort, suspend };
    };

    return {
      runTurn(
        input: PiRuntimeTextTurnInput | PiRuntimeTurnInput,
      ): PiRuntimeTurn {
        return "prompt" in input ? textTurn(input) : agentTurn(input);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        activeAbort?.();
      },
    };
  }
}
