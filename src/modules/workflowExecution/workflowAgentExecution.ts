import {
  compareAndSetPluginTaskContextEntry,
  deletePluginTaskContextEntry,
  getPluginTaskContextEntry,
  listPluginTaskContextEntries,
} from "../pluginStateStore";
import { getTaskHistoryRetentionConfig } from "../taskRetentionPolicy";
import {
  cleanupUnclaimedWorkflowBundles,
  disposeWorkflowSubmissionBundle,
  FAILED_SUBMISSION_RETENTION_MS,
} from "./managedSubmissionBundle";
import type { WorkflowSubmissionSlotCoordinator } from "../../jobQueue/workflowSubmissionQueueContracts";

const DOMAIN = "workflow-agent-execution.v1";

type ApplyStatus =
  | "succeeded"
  | "failed"
  | "canceled"
  | "outcome_unknown"
  | "repair_required";
type Status = "accepted" | "applying" | ApplyStatus;
type Action = "wait" | "revise" | "complete" | "stop" | "needs_user";

export type WorkflowExecutionReceipt = {
  executionRef: string;
  submissionId: string;
  status: Status;
  nextAction: Action;
  supersedes?: string;
  diagnostic?: string;
  evidence?: Record<string, unknown>;
};

type Submission = {
  receipt: WorkflowExecutionReceipt;
  identity?: string;
  resource?: unknown;
  releaseAfter?: number;
};

type ExecutionRecord = {
  revision: number;
  current: Submission;
  history: Submission[];
  failureReport?: { reason: string; details?: Record<string, unknown> };
};

function conflict(message: string) {
  return Object.assign(new Error(message), { code: "conflict" });
}

function read(ref: string): ExecutionRecord | undefined {
  const entry = getPluginTaskContextEntry(DOMAIN, ref);
  return entry ? JSON.parse(entry.payload) : undefined;
}

function store(
  ref: string,
  previous: ExecutionRecord | undefined,
  current: Submission,
  history = previous?.history || [],
  failureReport = previous?.failureReport,
) {
  const revision = (previous?.revision ?? 0) + 1;
  const result = compareAndSetPluginTaskContextEntry({
    domain: DOMAIN,
    contextId: ref,
    expectedStates: [previous ? String(previous.revision) : null],
    next: {
      contextId: ref,
      requestId: ref,
      backendId: DOMAIN,
      state: String(revision),
      updatedAt: new Date().toISOString(),
      payload: JSON.stringify({
        revision,
        current,
        history,
        failureReport,
      } satisfies ExecutionRecord),
    },
  });
  if (!result.updated) throw conflict("Execution changed during submission");
}

type ApplyOutcome = {
  status: ApplyStatus;
  diagnostic?: string;
  evidence?: Record<string, unknown>;
  // Only the domain that observed the effects can authorize a corrected submission.
  correction?: "safe-to-revise";
};

function nextAction(outcome: ApplyOutcome): Action {
  switch (outcome.status) {
    case "succeeded":
      return "complete";
    case "repair_required":
    case "outcome_unknown":
      return "needs_user";
    case "failed":
      return outcome.correction === "safe-to-revise" ? "revise" : "stop";
    case "canceled":
      return "stop";
  }
}

type PreparedResult<Resource> = {
  identity: string;
  resource: Resource;
  discard: () => Promise<void>;
};

type ExecutionAdapter<Context, Input, Resource> = {
  executionRef: string;
  authorize: (
    action:
      | "acquire"
      | "get_submission"
      | "submit_result"
      | "apply"
      | "report_failure",
  ) => Promise<Context>;
  prepare: (result: Input) => Promise<PreparedResult<Resource>>;
  verifyAccepted?: (resource: Resource, identity: string) => Promise<void>;
  apply: (resource: Resource, context: Context) => Promise<ApplyOutcome>;
  slot?: WorkflowSubmissionSlotCoordinator;
  retainForConsumer?: boolean;
};

const active = new Map<string, Promise<void>>();
const submissions = new Map<string, Set<Promise<void>>>();

export function getWorkflowExecutionReceiptForRecovery(ref: string) {
  return read(ref)?.current.receipt;
}

export type ManagedExecutionBundle = { kind: "managed-bundle"; path: string };

export async function getWorkflowExecutionBundleForConsumer(ref: string) {
  while (active.has(ref) || submissions.has(ref))
    await Promise.all([active.get(ref), ...(submissions.get(ref) || [])]);
  const current = read(ref)?.current;
  if (
    current?.receipt.status === "succeeded" &&
    isManagedBundle(current.resource)
  )
    return current.resource.path;
}

function isManagedBundle(
  resource: unknown,
): resource is ManagedExecutionBundle {
  return (
    typeof resource === "object" &&
    resource !== null &&
    "kind" in resource &&
    resource.kind === "managed-bundle" &&
    "path" in resource &&
    typeof resource.path === "string"
  );
}

async function releaseDueResources(ref: string, now: number) {
  const original = read(ref);
  if (!original) return;
  for (const entry of [...original.history, original.current]) {
    if (
      entry.releaseAfter === undefined ||
      entry.releaseAfter > now ||
      !isManagedBundle(entry.resource)
    )
      continue;
    await disposeWorkflowSubmissionBundle(entry.resource.path);
    const record = read(ref);
    if (!record) return;
    const clear = (item: Submission) =>
      item.receipt.submissionId === entry.receipt.submissionId
        ? { ...item, resource: undefined, releaseAfter: undefined }
        : item;
    store(ref, record, clear(record.current), record.history.map(clear));
  }
}

export async function cleanupWorkflowAgentExecutionRetention(
  now: number,
  acceptedBatchPaths: string[],
) {
  const cutoff = now - getTaskHistoryRetentionConfig().retentionMs;
  const claimed = new Set(acceptedBatchPaths);
  for (const entry of listPluginTaskContextEntries(DOMAIN)) {
    const ref = entry.contextId;
    const original: ExecutionRecord = JSON.parse(entry.payload);
    for (const { resource } of [original.current, ...original.history]) {
      if (isManagedBundle(resource)) claimed.add(resource.path);
    }
    if (active.has(ref)) continue;
    await releaseDueResources(ref, now);
    const current = getPluginTaskContextEntry(DOMAIN, ref);
    if (!current || Date.parse(current.updatedAt) > cutoff) continue;
    const record: ExecutionRecord = JSON.parse(current.payload);
    if (
      [record.current, ...record.history].every(
        ({ receipt, resource }) =>
          ["succeeded", "failed", "canceled"].includes(receipt.status) &&
          !isManagedBundle(resource),
      )
    ) {
      deletePluginTaskContextEntry(DOMAIN, ref);
    }
  }
  await cleanupUnclaimedWorkflowBundles(now, claimed);
}

export function recoverWorkflowAgentExecutions() {
  for (const entry of listPluginTaskContextEntries(DOMAIN)) {
    const ref = entry.contextId;
    if (active.has(ref)) continue;
    const record = read(ref);
    if (record?.current.receipt.status !== "applying") continue;
    store(ref, record, {
      ...record.current,
      receipt: {
        ...record.current.receipt,
        status: "outcome_unknown",
        nextAction: "needs_user",
      },
    });
  }
}

// The adapter is constructed by the Host for one assignment, with fresh authorization on each call.
export function openWorkflowAgentExecution<Context, Input, Resource>(
  adapter: ExecutionAdapter<Context, Input, Resource>,
) {
  const ref = adapter.executionRef;

  async function processAccepted(resuming: boolean) {
    const initial = read(ref);
    if (initial?.current.receipt.status !== "accepted") return;
    if (resuming && adapter.verifyAccepted) {
      if (!initial.current.identity)
        throw conflict("Missing accepted result identity");
      await adapter.verifyAccepted(
        initial.current.resource as Resource,
        initial.current.identity,
      );
    }
    // A queued slot may be granted after authorization, input or definition changes.
    if (adapter.slot && !(await adapter.slot.ensureSlot("host-apply")))
      throw conflict("Host apply admission canceled");
    const context = await adapter.authorize("apply");
    const record = read(ref);
    if (
      record?.current.receipt.status !== "accepted" ||
      record.current.receipt.submissionId !==
        initial.current.receipt.submissionId
    )
      return;
    const submission = record.current;
    store(ref, record, {
      ...submission,
      receipt: { ...submission.receipt, status: "applying" },
    });
    let outcome: ApplyOutcome;
    try {
      outcome = await adapter.apply(submission.resource as Resource, context);
    } catch (error) {
      outcome = { status: "outcome_unknown", diagnostic: String(error) };
    }
    const applying = read(ref);
    if (
      applying?.current.receipt.status !== "applying" ||
      applying.current.receipt.submissionId !== submission.receipt.submissionId
    )
      throw conflict("Apply lease changed");
    const { status, diagnostic, evidence } = outcome;
    store(ref, applying, {
      ...submission,
      ...(status === "succeeded"
        ? {
            releaseAfter:
              Date.now() +
              (adapter.retainForConsumer
                ? getTaskHistoryRetentionConfig().retentionMs
                : 0),
          }
        : status === "failed" || status === "canceled"
          ? { releaseAfter: Date.now() + FAILED_SUBMISSION_RETENTION_MS }
          : {}),
      receipt: {
        ...submission.receipt,
        status,
        nextAction: nextAction(outcome),
        diagnostic,
        evidence,
      },
    });
  }

  function startProcessing(resuming = false) {
    const existing = active.get(ref);
    if (existing) return existing;
    const work = processAccepted(resuming)
      .catch((error) => {
        // Admission failed before effect. Preserve custody for explicit revalidation and recovery.
        const record = read(ref);
        if (record?.current.receipt.status === "accepted") {
          store(ref, record, {
            ...record.current,
            receipt: {
              ...record.current.receipt,
              diagnostic: String(error),
              nextAction: "needs_user",
            },
          });
        } else {
          throw error;
        }
      })
      .finally(() => active.delete(ref));
    active.set(ref, work);
    // A disconnected submitter may have no waiter. Durable state is authoritative on reconnection.
    void work.catch(() => {});
    return work;
  }

  async function getSubmission() {
    await adapter.authorize("get_submission");
    return read(ref)?.current.receipt;
  }

  return {
    async acquire() {
      const context = await adapter.authorize("acquire");
      return { context, receipt: read(ref)?.current.receipt };
    },
    getSubmission,
    async releaseConsumedResult() {
      const record = read(ref);
      if (
        record?.current.receipt.status !== "succeeded" ||
        !isManagedBundle(record.current.resource)
      )
        return;
      await releaseDueResources(ref, Date.now());
    },
    async submitResult(input: Input) {
      await adapter.authorize("submit_result");
      let finish!: () => void;
      const pending = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const pendingSubmissions = submissions.get(ref) || new Set();
      pendingSubmissions.add(pending);
      submissions.set(ref, pendingSubmissions);
      let prepared: PreparedResult<Resource> | undefined;
      let retained = false;
      try {
        prepared = await adapter.prepare(input);
        const identity = prepared.identity;
        await adapter.authorize("submit_result");
        const record = read(ref);
        const duplicate = [record?.current, ...(record?.history || [])].find(
          (entry) => entry?.identity === identity,
        );
        if (duplicate) {
          if (
            adapter.verifyAccepted &&
            duplicate === record?.current &&
            duplicate.receipt.status === "accepted" &&
            duplicate.receipt.nextAction === "wait"
          )
            startProcessing(true);
          return duplicate.receipt;
        }
        if (record && record.current.receipt.nextAction !== "revise")
          throw conflict(
            "This attempt has no authorization for a different result",
          );
        const history = record ? [...record.history, record.current] : [];
        const receipt: WorkflowExecutionReceipt = {
          executionRef: ref,
          submissionId: ref + "/" + (history.length + 1),
          status: "accepted",
          nextAction: "wait",
          ...(record
            ? { supersedes: record.current.receipt.submissionId }
            : {}),
        };
        try {
          store(
            ref,
            record,
            {
              identity: prepared.identity,
              resource: prepared.resource,
              receipt,
            },
            history,
          );
        } catch (error) {
          const winner = read(ref)?.current;
          if (winner?.identity === prepared.identity) return winner.receipt;
          throw error;
        }
        retained = true;
        startProcessing();
        return receipt;
      } finally {
        try {
          if (!retained && prepared) await prepared.discard();
        } finally {
          pendingSubmissions.delete(pending);
          if (pendingSubmissions.size === 0) submissions.delete(ref);
          finish();
        }
      }
    },
    async waitForProcessing() {
      await active.get(ref);
      return getSubmission();
    },
    async resumeAccepted() {
      await adapter.authorize("apply");
      await startProcessing(true);
      return getSubmission();
    },
    async reportFailure(reason: string, details?: Record<string, unknown>) {
      await adapter.authorize("report_failure");
      const record = read(ref);
      if (!reason.trim())
        throw Object.assign(new Error("Failure reason is required"), {
          code: "invalid_request",
        });
      const submission = record?.current ?? {
        receipt: {
          executionRef: ref,
          submissionId: ref + "/failure",
          status: "failed" as const,
          nextAction: "stop" as const,
          diagnostic: reason,
        },
      };
      store(ref, record, submission, record?.history, { reason, details });
      return submission.receipt;
    },
  };
}
