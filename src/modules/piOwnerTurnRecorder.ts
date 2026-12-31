import type { PiRuntimeEvent } from "./piRuntime";
import type { PiTranscriptEntry, PiTranscriptInput } from "./piTranscriptStore";
import type { JsonValue } from "../workflows/types";
import { sha256PrefixedHex } from "../utils/sha256";

/** Canonical event conversion shared by both owners; lifecycle and UI stay with them. */
export function createPiOwnerTurnRecorder(input: {
  turnId: string;
  commit: (facts: PiTranscriptInput[]) => Promise<PiTranscriptEntry[]>;
}) {
  const openInvocations = new Set<string>();
  const persistedMessages = new Set<string>();
  let sequence = 0;
  let tail: Promise<unknown> = Promise.resolve();
  const serialize = <T>(work: () => Promise<T>) => {
    const pending = tail.then(work);
    tail = pending.catch(() => undefined);
    return pending;
  };
  const fact = (
    kind: string,
    payload: unknown,
    entryId?: string,
  ): PiTranscriptInput => ({
    entryId: entryId ?? `${input.turnId}:record:${++sequence}:${kind}`,
    turnId: input.turnId,
    kind,
    payload: JSON.parse(JSON.stringify(payload)) as JsonValue,
  });
  return {
    openInvocations,
    settled(invocationId: string) {
      return serialize(async () => {
        await input.commit([
          fact("model_invocation_settled", {
            invocationId,
            physicalOutcome: "settled",
          }),
        ]);
        openInvocations.delete(invocationId);
      });
    },
    record(
      event: PiRuntimeEvent,
      visible: { itemId: string; thoughtId?: string; text: string },
    ) {
      return serialize(async () => {
        const facts: PiTranscriptInput[] = [];
        if (
          (event.kind === "invocation_terminal" ||
            (event.kind === "terminal" &&
              event.result.status !== "completed")) &&
          visible.text &&
          !persistedMessages.has(visible.itemId)
        )
          facts.push(
            fact(
              "message",
              {
                role: "assistant",
                text: visible.text,
                status: "incomplete-visible",
              },
              visible.itemId,
            ),
          );
        if (event.kind === "invocation_started") {
          facts.push(
            fact("model_invocation_started", {
              invocationId: event.invocationId,
            }),
          );
        } else if (event.kind === "assistant_message") {
          const toolCalls = await Promise.all(
            event.toolCalls.map(async (call) => {
              const argumentsDigest = await sha256PrefixedHex(
                new TextEncoder().encode(JSON.stringify(call.arguments)),
              );
              if (!argumentsDigest) throw new Error("pi_hash_unavailable");
              return { ...call, argumentsDigest };
            }),
          );
          if (event.thinking && event.thinking.trim())
            facts.push(
              fact("thought", { text: event.thinking }, visible.thoughtId),
            );
          facts.push(
            fact(
              "message",
              {
                role: "assistant",
                text: event.text,
                toolCalls,
                usage: event.usage,
                invocationId: event.invocationId,
                purpose: "main",
              },
              visible.itemId,
            ),
          );
        } else if (event.kind === "invocation_terminal") {
          facts.push(
            fact("model_invocation_terminal", {
              invocationId: event.invocationId,
              stopReason: event.stopReason,
              ...(event.providerTerminal
                ? { providerTerminal: event.providerTerminal }
                : {}),
              ...(event.usage ? { usage: event.usage, purpose: "main" } : {}),
            }),
          );
        }
        if (!facts.length) return [];
        const entries = await input.commit(facts);
        if (entries.some((entry) => entry.kind === "message"))
          persistedMessages.add(visible.itemId);
        if (event.kind === "invocation_started")
          openInvocations.add(event.invocationId);
        if (event.kind === "invocation_terminal")
          openInvocations.delete(event.invocationId);
        return entries;
      });
    },
  };
}
