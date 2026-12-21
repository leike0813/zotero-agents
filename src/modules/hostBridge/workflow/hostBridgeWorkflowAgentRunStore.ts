import type { HostBridgePermissionDecision } from "../permissions/hostBridgePermissionManager";
import type {
  HostBridgeWorkflowAgentApplyResult,
  HostBridgeWorkflowSelection,
} from "./hostBridgeWorkflowControl";
import type { WorkflowExecutionBinding } from "./hostBridgeWorkflowExecutionBinding";
import {
  getWorkflowExecutionReceiptForRecovery,
  type WorkflowExecutionReceipt,
} from "../../workflowExecution/workflowAgentExecution";
import { assertSelectionRef } from "../../selectionContext";
import {
  compareAndSetPluginTaskContextEntry,
  deletePluginTaskContextDomain,
  deletePluginTaskContextEntry,
  getPluginTaskContextEntry,
  listPluginTaskContextEntries,
  upsertPluginTaskContextEntry,
} from "../../pluginStateStore";
import { getTaskHistoryRetentionConfig } from "../../taskRetentionPolicy";

const DOMAIN = "host-bridge-agent-runs";
const RETENTION_MS = getTaskHistoryRetentionConfig().retentionMs;

export type HostBridgeAgentRunState =
  | "prepared"
  | "expired"
  | "preflighting"
  | "applying"
  | "succeeded"
  | "partial"
  | "failed"
  | "outcome_unknown"
  | "abandoned";

export type HostBridgeAgentRunPreparedRequest = {
  agentRequestId: string;
  requestIndex: number;
  taskName?: string;
  requestKind?: string;
  skillId?: string;
  namespace: string;
  resultJsonPath: string;
  bundlePath: string;
  request: unknown;
  definitionBinding?: WorkflowExecutionBinding;
  managedPi?: HostBridgeAgentRunPreparedRequest["managedAcp"];
  managedAcp?: {
    requestId: string;
    stepId?: string;
    effect: "workflow" | "step-output";
  };
  managedSkillRunner?: {
    runKey: string;
    stepId?: string;
    effect: "workflow" | "step-output";
  };
  executionRef?: string;
};

export type ManagedWorkflowExecutionAssignment =
  | {
      kind: "acp" | "builtin-pi";
      requestId: string;
      stepId?: string;
      effect: "workflow" | "step-output";
    }
  | {
      kind: "skillrunner-run";
      runKey: string;
      stepId?: string;
      effect: "workflow" | "step-output";
    };

export function managedWorkflowExecutionAssignment(
  request: Pick<
    HostBridgeAgentRunPreparedRequest,
    "managedAcp" | "managedSkillRunner" | "managedPi"
  >,
): ManagedWorkflowExecutionAssignment | null {
  if (request.managedPi) return { kind: "builtin-pi", ...request.managedPi };
  if (request.managedAcp) {
    return { kind: "acp", ...request.managedAcp };
  }
  if (request.managedSkillRunner) {
    return { kind: "skillrunner-run", ...request.managedSkillRunner };
  }
  return null;
}

export type HostBridgeAgentRunApplyReceipt = {
  schema: "host-bridge.agent-apply-receipt.v2";
  agentRunId: string;
  workflowId: string;
  status:
    | "preflight"
    | "applying"
    | "succeeded"
    | "partial"
    | "failed"
    | "outcome_unknown"
    | "abandoned";
  updatedAt: string;
  stateChange: "unchanged" | "changed" | "unknown";
  handleConsumption: "unconsumed" | "consumed" | "unknown";
  recoverable: boolean;
  results: Array<{
    agentRequestId: string;
    status: "pending" | "succeeded" | "failed" | "unknown";
    errorCode?: string;
    error?: string;
    objectRefs?: string[];
    safeNextAction?: string;
  }>;
};

export type HostBridgeAgentRunRecord = {
  agentRunId: string;
  workflowId: string;
  selection: HostBridgeWorkflowSelection;
  state: HostBridgeAgentRunState;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  retentionExpiresAt: string;
  requests: HostBridgeAgentRunPreparedRequest[];
  executionOwner?: string;
  perStepDelivery?: boolean;
  inputFiles?: Array<{
    sourcePath: string;
    bundlePath: string;
    sha256: string;
    size?: number;
  }>;
  sealedAt?: string;
  renewedAt?: string;
  abandonedAt?: string;
  outcome?: "succeeded" | "partial" | "failed" | "outcome_unknown";
  error?: string;
  applyReceipt?: HostBridgeAgentRunApplyReceipt;
  acceptedBatch?: {
    uploadedFiles?: Record<string, string>;
    identities: Record<string, string>;
    paths: Record<string, string>;
    permission: HostBridgePermissionDecision;
    appliedAt: string;
  };
  batchResult?: HostBridgeWorkflowAgentApplyResult;
  revision?: number;
};

let sequence = 0;

function nowIso() {
  return new Date().toISOString();
}

function futureIso(from: string, durationMs = RETENTION_MS) {
  return new Date(Date.parse(from) + durationMs).toISOString();
}

function createAgentRunId() {
  sequence += 1;
  const random = Math.random().toString(36).slice(2, 10);
  return `agent-run-${Date.now().toString(36)}-${sequence.toString(36)}-${random}`;
}

function parseRecord(payload: string): HostBridgeAgentRunRecord | null {
  try {
    const record = JSON.parse(payload) as HostBridgeAgentRunRecord;
    return record?.agentRunId && record?.workflowId ? record : null;
  } catch {
    return null;
  }
}

function isCompletePortableItemRef(value: unknown): value is {
  libraryId: number;
  key: string;
} {
  try {
    assertSelectionRef(value);
    return true;
  } catch {
    return false;
  }
}

export function hasCompleteHostBridgeWorkflowSelection(
  selection: unknown,
): selection is HostBridgeWorkflowSelection {
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) {
    return false;
  }
  const value = selection as Record<string, unknown>;
  if (
    value.kind === "none" &&
    Object.keys(value).length === 1 &&
    Object.prototype.hasOwnProperty.call(value, "kind")
  ) {
    return true;
  }
  return (
    value.kind === "items" &&
    Object.keys(value).length === 2 &&
    Object.prototype.hasOwnProperty.call(value, "kind") &&
    Object.prototype.hasOwnProperty.call(value, "items") &&
    Array.isArray(value.items) &&
    value.items.length > 0 &&
    value.items.every(isCompletePortableItemRef)
  );
}

function entryFor(record: HostBridgeAgentRunRecord) {
  return {
    contextId: record.agentRunId,
    requestId: record.workflowId,
    backendId: "host-bridge",
    state: `${record.state}:${record.revision ?? 0}`,
    updatedAt: record.updatedAt,
    payload: JSON.stringify(record),
  };
}

function receiptNeedsRecovery(executionRef: string | undefined) {
  if (!executionRef) return false;
  try {
    return ["outcome_unknown", "repair_required"].includes(
      getWorkflowExecutionReceiptForRecovery(executionRef)?.status || "",
    );
  } catch {
    return true;
  }
}

export function agentRunNeedsRecovery(record: HostBridgeAgentRunRecord) {
  if (["preflighting", "applying", "outcome_unknown"].includes(record.state))
    return true;
  if (record.acceptedBatch)
    return (
      !record.batchResult ||
      Object.keys(record.acceptedBatch.identities).some((id) =>
        ["unknown", "accepted", "not_started"].includes(
          resolveAcceptedAgentBatchStep(record, id).status,
        ),
      )
    );
  return (
    record.applyReceipt?.results.some(
      (result) => result.status === "unknown",
    ) ||
    record.batchResult?.stateChange === "unknown" ||
    record.requests.some((request) =>
      receiptNeedsRecovery(request.executionRef),
    )
  );
}

function cleanupRetained(now = Date.now()) {
  for (const entry of listPluginTaskContextEntries(DOMAIN)) {
    const record = parseRecord(entry.payload);
    if (
      !record ||
      (Date.parse(record.retentionExpiresAt) <= now &&
        !agentRunNeedsRecovery(record))
    ) {
      deletePluginTaskContextEntry(DOMAIN, entry.contextId);
    }
  }
}

function loadRecord(agentRunId: string) {
  const entry = getPluginTaskContextEntry(DOMAIN, agentRunId);
  const record = entry ? parseRecord(entry.payload) : null;
  return entry && record ? { entry, record } : null;
}

function expireRecordIfDue(
  loaded: ReturnType<typeof loadRecord>,
  now = Date.now(),
) {
  while (
    loaded?.record.state === "prepared" &&
    Date.parse(loaded.record.expiresAt) <= now
  ) {
    const current = loaded;
    const nowText = nowIso();
    const expired = {
      ...current.record,
      state: "expired" as const,
      updatedAt: nowText,
      retentionExpiresAt: futureIso(nowText),
      revision: (current.record.revision ?? 0) + 1,
    };
    const result = compareAndSetPluginTaskContextEntry({
      domain: DOMAIN,
      contextId: current.record.agentRunId,
      expectedStates: [current.entry.state],
      next: entryFor(expired),
    });
    if (!result.current) return null;
    loaded = loadRecord(current.record.agentRunId);
    if (result.updated) return loadRecord(current.record.agentRunId);
  }
  return loaded;
}

function readRecord(agentRunId: string) {
  return expireRecordIfDue(loadRecord(agentRunId))?.record ?? null;
}

function writeRecord(record: HostBridgeAgentRunRecord) {
  upsertPluginTaskContextEntry(DOMAIN, entryFor(record));
  return record;
}

function transition(args: {
  agentRunId: string;
  expectedStates: HostBridgeAgentRunState[];
  mutate: (
    record: HostBridgeAgentRunRecord,
    now: string,
  ) => HostBridgeAgentRunRecord | null;
}) {
  const loaded = expireRecordIfDue(loadRecord(args.agentRunId));
  if (!loaded || !args.expectedStates.includes(loaded.record.state))
    return null;
  const now = nowIso();
  const next = args.mutate(loaded.record, now);
  if (!next) return null;
  next.updatedAt = now;
  next.retentionExpiresAt = futureIso(now);
  next.revision = (loaded.record.revision ?? 0) + 1;
  const result = compareAndSetPluginTaskContextEntry({
    domain: DOMAIN,
    contextId: args.agentRunId,
    expectedStates: [loaded.entry.state],
    next: entryFor(next),
  });
  return result.updated && result.current
    ? parseRecord(result.current.payload)
    : null;
}

export function createHostBridgeAgentRunRecord(args: {
  workflowId: string;
  selection: HostBridgeWorkflowSelection;
  requests: HostBridgeAgentRunPreparedRequest[];
  executionOwner?: string;
  inputFiles?: HostBridgeAgentRunRecord["inputFiles"];
}): HostBridgeAgentRunRecord {
  cleanupRetained();
  const createdAt = nowIso();
  const agentRunId = createAgentRunId();
  const requests = args.requests.map((request) =>
    request.definitionBinding
      ? {
          ...request,
          executionRef: `${agentRunId}/${request.agentRequestId}`,
        }
      : request,
  );
  return writeRecord({
    agentRunId,
    workflowId: args.workflowId,
    selection: args.selection,
    state: "prepared",
    createdAt,
    updatedAt: createdAt,
    expiresAt: futureIso(createdAt),
    retentionExpiresAt: futureIso(createdAt),
    requests,
    ...(args.executionOwner ? { executionOwner: args.executionOwner } : {}),
    ...(args.inputFiles ? { inputFiles: args.inputFiles } : {}),
    revision: 0,
  });
}

export function getHostBridgeAgentRunRecord(agentRunId: string) {
  const record = readRecord(agentRunId);
  if (!record) return null;
  return record.state === "expired" ? null : record;
}

export function getExpiredHostBridgeAgentRunRecord(agentRunId: string) {
  const record = readRecord(agentRunId);
  if (!record) return null;
  return record.state === "expired" ? record : null;
}

export function acquireHostBridgeAgentRunApplyLease(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["prepared"],
    mutate: (record) =>
      record.perStepDelivery ? null : { ...record, state: "preflighting" },
  });
}

export function claimPerStepWorkflowDelivery(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["prepared"],
    mutate: (record) => ({ ...record, perStepDelivery: true }),
  });
}

export function releaseHostBridgeAgentRunApplyLease(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["preflighting"],
    mutate: (record) => ({ ...record, state: "prepared" }),
  });
}

function receiptFor(
  record: HostBridgeAgentRunRecord,
  receipt: Omit<HostBridgeAgentRunApplyReceipt, "schema" | "updatedAt">,
  updatedAt: string,
): HostBridgeAgentRunApplyReceipt {
  return {
    schema: "host-bridge.agent-apply-receipt.v2",
    ...receipt,
    agentRunId: record.agentRunId,
    workflowId: record.workflowId,
    updatedAt,
  };
}

export function sealHostBridgeAgentRunRecord(
  agentRunId: string,
  receipt?: Omit<HostBridgeAgentRunApplyReceipt, "schema" | "updatedAt">,
  acceptedBatch?: HostBridgeAgentRunRecord["acceptedBatch"],
) {
  return transition({
    agentRunId,
    expectedStates: ["preflighting"],
    mutate: (record, now) => ({
      ...record,
      state: "applying",
      sealedAt: record.sealedAt || now,
      ...(receipt ? { applyReceipt: receiptFor(record, receipt, now) } : {}),
      ...(acceptedBatch ? { acceptedBatch } : {}),
    }),
  });
}

export function renewHostBridgeAgentRunRecord(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["prepared", "expired"],
    mutate: (record, now) => ({
      ...record,
      state: "prepared",
      expiresAt: futureIso(now),
      renewedAt: now,
    }),
  });
}

export function abandonHostBridgeAgentRunRecord(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["prepared", "expired"],
    mutate: (record, now) => ({
      ...record,
      state: "abandoned",
      abandonedAt: now,
      applyReceipt: {
        schema: "host-bridge.agent-apply-receipt.v2",
        agentRunId: record.agentRunId,
        workflowId: record.workflowId,
        status: "abandoned",
        updatedAt: now,
        stateChange: "unchanged",
        handleConsumption: "consumed",
        recoverable: false,
        results: [],
      },
    }),
  });
}

export function finishHostBridgeAgentRunRecord(args: {
  agentRunId: string;
  outcome: "succeeded" | "partial" | "failed" | "outcome_unknown";
  receipt?: Omit<HostBridgeAgentRunApplyReceipt, "schema" | "updatedAt">;
  batchResult?: HostBridgeWorkflowAgentApplyResult;
  error?: string;
}) {
  return transition({
    agentRunId: args.agentRunId,
    expectedStates: ["applying"],
    mutate: (record, now) => ({
      ...record,
      state: args.outcome,
      outcome: args.outcome,
      ...(args.error ? { error: args.error } : {}),
      ...(args.batchResult ? { batchResult: args.batchResult } : {}),
      ...(args.receipt
        ? {
            applyReceipt: receiptFor(
              record,
              { ...args.receipt, status: args.outcome },
              now,
            ),
          }
        : record.applyReceipt
          ? {
              applyReceipt: {
                ...record.applyReceipt,
                status: args.outcome,
                updatedAt: now,
              },
            }
          : {}),
    }),
  });
}

export function recordHostBridgeAgentRunApplyReceipt(
  agentRunId: string,
  receipt: Omit<HostBridgeAgentRunApplyReceipt, "schema" | "updatedAt">,
) {
  const updated = transition({
    agentRunId,
    expectedStates: ["prepared", "expired", "preflighting", "applying"],
    mutate: (record, now) => ({
      ...record,
      applyReceipt: receiptFor(record, receipt, now),
    }),
  });
  return updated?.applyReceipt ?? null;
}

export function getHostBridgeAgentRunApplyReceipt(agentRunId: string) {
  const record = readRecord(agentRunId);
  if (!record) return null;
  return (
    record.applyReceipt || {
      schema: "host-bridge.agent-apply-receipt.v2",
      agentRunId: record.agentRunId,
      workflowId: record.workflowId,
      status: "preflight",
      updatedAt: record.createdAt,
      stateChange: "unchanged",
      handleConsumption: record.sealedAt ? "consumed" : "unconsumed",
      recoverable: !record.sealedAt,
      results: [],
    }
  );
}

export type HostBridgeAgentBatchProjection = {
  outcome: NonNullable<HostBridgeAgentRunRecord["outcome"]>;
  applyReceipt: HostBridgeAgentRunApplyReceipt;
  batchResult: HostBridgeWorkflowAgentApplyResult;
};

export type HostBridgeAgentBatchStepStatus =
  | "succeeded"
  | "failed"
  | "unknown"
  | "accepted"
  | "not_started";

export type HostBridgeAgentBatchStepResolution = {
  status: HostBridgeAgentBatchStepStatus;
  source: "execution" | "applyReceipt" | "batchResult" | "none";
  receipt?: WorkflowExecutionReceipt;
  reason?: "receipt_read_failed" | "missing_evidence";
  error?: string;
};

function resolveHistoricalBatchResultStep(
  record: HostBridgeAgentRunRecord,
  agentRequestId: string,
): HostBridgeAgentBatchStepResolution | null {
  const result = record.batchResult?.results.find(
    (candidate) => candidate.agentRequestId === agentRequestId,
  );
  if (!result) return null;
  if (result.succeeded) {
    return { status: "succeeded", source: "batchResult" };
  }
  const batchResult = record.batchResult!;
  if (batchResult.stateChange === "unchanged") {
    return { status: "failed", source: "batchResult" };
  }
  return { status: "unknown", source: "batchResult" };
}

export function resolveAcceptedAgentBatchStep(
  record: HostBridgeAgentRunRecord,
  agentRequestId: string,
): HostBridgeAgentBatchStepResolution {
  const request = record.requests.find(
    (candidate) => candidate.agentRequestId === agentRequestId,
  );
  let receipt: WorkflowExecutionReceipt | undefined;
  let receiptReadError: string | undefined;
  try {
    receipt = request?.executionRef
      ? getWorkflowExecutionReceiptForRecovery(request.executionRef)
      : undefined;
  } catch (error) {
    receiptReadError = String(error);
  }

  const persisted = record.applyReceipt?.results.find(
    (candidate) => candidate.agentRequestId === agentRequestId,
  );
  const historicalStatus =
    persisted?.status === "succeeded" ||
    persisted?.status === "failed" ||
    persisted?.status === "unknown"
      ? persisted.status
      : null;

  if (historicalStatus === "succeeded" || receipt?.status === "succeeded") {
    return {
      status: "succeeded",
      source: historicalStatus === "succeeded" ? "applyReceipt" : "execution",
      ...(receipt ? { receipt } : {}),
    };
  }
  if (
    historicalStatus === "failed" ||
    receipt?.status === "failed" ||
    receipt?.status === "canceled"
  ) {
    return {
      status: "failed",
      source: historicalStatus === "failed" ? "applyReceipt" : "execution",
      ...(receipt ? { receipt } : {}),
    };
  }
  if (historicalStatus === "unknown") {
    return {
      status: "unknown",
      source: "applyReceipt",
      ...(receipt ? { receipt } : {}),
    };
  }
  const historicalResult = resolveHistoricalBatchResultStep(
    record,
    agentRequestId,
  );
  if (
    historicalResult?.status === "succeeded" ||
    historicalResult?.status === "failed"
  ) {
    return historicalResult;
  }
  if (receiptReadError) {
    return {
      status: "unknown",
      source: "execution",
      reason: "receipt_read_failed",
      error: "Workflow execution receipt could not be read safely",
    };
  }
  if (receipt?.status === "accepted") {
    return { status: "accepted", source: "execution", receipt };
  }
  if (receipt) {
    return { status: "unknown", source: "execution", receipt };
  }
  if (persisted?.status === "pending") {
    return { status: "not_started", source: "applyReceipt" };
  }
  if (historicalResult) return historicalResult;
  return {
    status: "unknown",
    source: "none",
    reason: "missing_evidence",
    error: "Workflow execution has no durable receipt or pending state",
  };
}

export function projectAcceptedAgentBatch(
  record: HostBridgeAgentRunRecord,
  diagnostics?: ReadonlyMap<string, string>,
  warnings: string[] = [],
): HostBridgeAgentBatchProjection {
  const batch = record.acceptedBatch!;
  const ids = Object.keys(batch.identities);
  const perRequest: HostBridgeWorkflowAgentApplyResult["results"] = [];
  const receipts: HostBridgeAgentRunApplyReceipt["results"] = [];
  const projectedWarnings = [...warnings];
  let succeeded = 0;
  let unknown = 0;

  for (const agentRequestId of ids) {
    const prepared = record.requests.find(
      (request) => request.agentRequestId === agentRequestId,
    );
    const resolution = resolveAcceptedAgentBatchStep(record, agentRequestId);
    const receipt = resolution.receipt;
    const didSucceed = resolution.status === "succeeded";
    const knownFailure = resolution.status === "failed";
    const didResolve = didSucceed || knownFailure;
    if (didSucceed) succeeded += 1;
    if (!didResolve) unknown += 1;

    const messages = receipt?.evidence?.warnings;
    const stepWarnings = Array.isArray(messages) ? messages.map(String) : [];
    projectedWarnings.push(
      ...stepWarnings.map((message) => `${agentRequestId}: ${message}`),
    );
    const diagnostic = diagnostics?.get(agentRequestId);
    if (diagnostic) {
      projectedWarnings.push(`${agentRequestId}: ${diagnostic}`);
    }
    const previous = record.applyReceipt?.results.find(
      (result) => result.agentRequestId === agentRequestId,
    );
    const previousBatchResult = record.batchResult?.results.find(
      (result) => result.agentRequestId === agentRequestId,
    );
    const error = !didSucceed
      ? diagnostic ||
        receipt?.diagnostic ||
        resolution.error ||
        previous?.error ||
        previousBatchResult?.error ||
        (knownFailure
          ? "Workflow execution failed"
          : resolution.status === "not_started"
            ? "Workflow execution has not started"
            : "Workflow execution outcome requires manual reconciliation")
      : undefined;
    const nextAction =
      previous?.safeNextAction ||
      receipt?.nextAction ||
      (knownFailure ? "stop" : "needs_user");
    perRequest.push({
      agentRequestId,
      requestIndex: prepared?.requestIndex ?? 0,
      namespace: prepared?.namespace || "",
      succeeded: didSucceed,
      warningCount: stepWarnings.length,
      errorCount: didSucceed ? Number(receipt?.evidence?.errorCount || 0) : 1,
      ...(error ? { error } : {}),
    });
    receipts.push({
      agentRequestId,
      status:
        resolution.status === "not_started" || resolution.status === "accepted"
          ? "pending"
          : didSucceed
            ? "succeeded"
            : didResolve
              ? "failed"
              : "unknown",
      ...(previous?.errorCode ? { errorCode: previous.errorCode } : {}),
      ...(error ? { error } : {}),
      ...(previous?.objectRefs ? { objectRefs: previous.objectRefs } : {}),
      ...(!didSucceed ? { safeNextAction: nextAction } : {}),
    });
  }

  const total = ids.length;
  const stateChange: HostBridgeAgentRunApplyReceipt["stateChange"] = succeeded
    ? "changed"
    : unknown
      ? "unknown"
      : "unchanged";
  const outcome: HostBridgeAgentBatchProjection["outcome"] =
    succeeded === total
      ? "succeeded"
      : succeeded
        ? "partial"
        : unknown
          ? "outcome_unknown"
          : "failed";
  const batchResult: HostBridgeWorkflowAgentApplyResult = {
    agentRunId: record.agentRunId,
    workflowId: record.workflowId,
    appliedAt: batch.appliedAt,
    permission: batch.permission,
    summary: { total, succeeded, failed: total - succeeded },
    results: perRequest,
    warnings: projectedWarnings,
    stateChange,
    handleConsumption: "consumed",
  };
  return {
    outcome,
    applyReceipt: {
      schema: "host-bridge.agent-apply-receipt.v2" as const,
      agentRunId: record.agentRunId,
      workflowId: record.workflowId,
      status: outcome,
      updatedAt: record.updatedAt,
      stateChange,
      handleConsumption: "consumed" as const,
      recoverable: false,
      results: receipts,
    } satisfies HostBridgeAgentRunApplyReceipt,
    batchResult,
  };
}

export function recoverHostBridgeAgentRunStoreAfterRestart() {
  cleanupRetained();
  for (const entry of listPluginTaskContextEntries(DOMAIN)) {
    const record = parseRecord(entry.payload);
    if (!record) continue;
    if (record.state === "preflighting") {
      releaseHostBridgeAgentRunApplyLease(record.agentRunId);
    } else if (record.state === "applying" && record.acceptedBatch) {
      transition({
        agentRunId: record.agentRunId,
        expectedStates: ["applying"],
        mutate: (current, now) => {
          const recovered = projectAcceptedAgentBatch(current);
          const unresolved = recovered.applyReceipt.results.some(
            (result) =>
              result.status === "unknown" || result.status === "pending",
          );
          return {
            ...current,
            state: recovered.outcome,
            outcome: recovered.outcome,
            applyReceipt: {
              ...recovered.applyReceipt,
              updatedAt: now,
            },
            ...(!unresolved ? { batchResult: recovered.batchResult } : {}),
          };
        },
      });
    } else if (record.state === "applying") {
      transition({
        agentRunId: record.agentRunId,
        expectedStates: ["applying"],
        mutate: (current, now) => ({
          ...current,
          state: "outcome_unknown",
          applyReceipt: {
            schema: "host-bridge.agent-apply-receipt.v2",
            agentRunId: current.agentRunId,
            workflowId: current.workflowId,
            status: "outcome_unknown",
            updatedAt: now,
            stateChange: "unknown",
            handleConsumption: "consumed",
            recoverable: false,
            results:
              current.applyReceipt?.results.map((result) =>
                result.status === "pending"
                  ? { ...result, status: "unknown" as const }
                  : result,
              ) || [],
          },
        }),
      });
    }
  }
}

export function resumeAcceptedHostBridgeAgentRunRecord(agentRunId: string) {
  return transition({
    agentRunId,
    expectedStates: ["outcome_unknown", "partial"],
    mutate: (record, now) => {
      if (!record.sealedAt || !record.acceptedBatch) return null;
      const canResume = Object.keys(record.acceptedBatch.identities).some(
        (agentRequestId) =>
          ["accepted", "not_started"].includes(
            resolveAcceptedAgentBatchStep(record, agentRequestId).status,
          ),
      );
      if (!canResume) return null;
      const {
        outcome: _outcome,
        batchResult: _batchResult,
        ...current
      } = record;
      return {
        ...current,
        state: "applying",
        applyReceipt: {
          ...(record.applyReceipt || {
            schema: "host-bridge.agent-apply-receipt.v2" as const,
            agentRunId: record.agentRunId,
            workflowId: record.workflowId,
            stateChange: "unknown" as const,
            handleConsumption: "consumed" as const,
            recoverable: false,
            results: Object.keys(record.acceptedBatch.identities).map(
              (agentRequestId) => ({
                agentRequestId,
                status: "unknown" as const,
                safeNextAction: "needs_user",
              }),
            ),
          }),
          status: "applying",
          updatedAt: now,
        },
      };
    },
  });
}

export function resetHostBridgeAgentRunStoreForTests() {
  deletePluginTaskContextDomain(DOMAIN);
  sequence = 0;
}

export function getAcceptedAgentBatchPaths() {
  return listPluginTaskContextEntries(DOMAIN).flatMap((entry) => {
    const record: HostBridgeAgentRunRecord = JSON.parse(entry.payload);
    return Object.values(record.acceptedBatch?.paths ?? {});
  });
}

export const hostBridgeAgentRunStoreInternalsForTests = {
  DOMAIN,
  RETENTION_MS,
  cleanupRetained,
};
