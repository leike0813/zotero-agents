import {
  ACP_BACKEND_TYPE,
  ACP_SKILL_RUN_REQUEST_KIND,
  BUILTIN_PI_BACKEND_TYPE,
  DEFAULT_BACKEND_TYPE,
} from "../../config/defaults";
import { normalizeNativeLocalPath } from "../../utils/path";
import { SkillRunnerHttpError } from "../../providers/skillrunner/errors";
import { resolveRuntimePathIdentity } from "../runtimePersistence";
import {
  buildHostBridgeSelectionBundlePath,
  buildSkillRunnerUploadMapping,
  buildSkillRunnerUploadRelativePath,
} from "../../providers/skillrunner/uploadMapping";
import { createWorkflowHostApi } from "../../workflows/hostApi";
import { assertSelectionRef } from "../selectionContext";
import type {
  ItemDetailDto,
  PortableItemRef,
  WorkflowHostApi,
} from "../../workflows/types";
import type { BackendInstance } from "../../backends/types";
import type {
  AcpSkillRunRequestV1,
  ProviderExecutionResult,
  SkillRunnerJobRequestV1,
  SkillRunnerSequenceRequestV1,
  SkillRunnerSequenceStepV1,
} from "../../providers/contracts";
import type { ProviderProgressEvent } from "../../providers/types";
import type { ProviderOrchestrationContext } from "../../providers/types";
import type { appendRuntimeLog } from "../runtimeLogManager";
import type { SkillRunnerSkillDisplayById } from "../skillRunner/run/skillRunnerSubmissionContext";
import {
  applySequenceRunEvent,
  getSequenceRunState,
  initializeSequenceRunState,
  resolveStepApplyFailureMode,
  type SequenceRunState,
  type SequenceDependencyPauseReason,
} from "./sequenceStateStore";
import { getDotPath } from "./valuePath";
import { applySkillRunnerRunEvent } from "../skillRunner/run/skillRunnerRunStore";
import { isNonRecoverableSkillRunnerFailure } from "../skillRunner/run/skillRunnerRecoverableState";
import { isDebugModeEnabled } from "../debugMode";
import { getAcpSkillRunRecord } from "../acp/skillRun/acpSkillRunStore";

export type ExecuteWithProvider = (args: {
  requestKind: string;
  request: unknown;
  backend: BackendInstance;
  providerOptions?: Record<string, unknown>;
  onProgress?: (event: ProviderProgressEvent) => void;
  orchestrationContext?: ProviderOrchestrationContext;
}) => Promise<ProviderExecutionResult>;

export type SequenceStepSucceededObserver = (args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  requestId: string;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
}) => void | Promise<void>;

export type SequenceStepLifecycleAdapter = {
  waitForOutcome?: (
    requestId: string,
  ) => Promise<ProviderExecutionResult | undefined>;
  claimStepApply?: (requestId: string) => Promise<void>;
  settleUnsuccessfulStep?: (requestId: string) => Promise<void>;
  settleStep: (
    args: Parameters<SequenceStepSucceededObserver>[0] & {
      finalStep: boolean;
      applyResultStatus?: "succeeded" | "failed" | "skipped";
    },
  ) => void | Promise<void>;
};

export type StepOutput = {
  stepId: string;
  requestId: string;
  output: unknown;
  result: ProviderExecutionResult;
  applyResult?: {
    status: "succeeded" | "failed" | "skipped";
    workflowId?: string;
    result?: unknown;
    error?: string;
    updatedAt?: string;
  };
};

export type ApplySequenceStepResult = (args: {
  sequenceRequest: SkillRunnerSequenceRequestV1;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  stepRequest: AcpSkillRunRequestV1 | SkillRunnerJobRequestV1;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
  applyWorkflowId: string;
  finalStep: boolean;
  workflowId: string;
  workflowLabel?: string;
  workflowRunId: string;
  jobId: string;
  sequenceSteps: Array<{
    step_id: string;
    request_id: string;
    output?: unknown;
    result?: ProviderExecutionResult;
  }>;
}) => Promise<unknown>;

type SequenceStepRequest = AcpSkillRunRequestV1 | SkillRunnerJobRequestV1;

type SkillRunnerWorkspaceFileBinding = {
  input_key: string;
  source_request_id: string;
  source_path: string;
  target_path: string;
};

type SequenceHostApi = Pick<WorkflowHostApi, "library">;

type SequenceAttachmentBinding = {
  token: string;
  path: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function cloneRecord(value: unknown) {
  return isRecord(value) ? { ...value } : {};
}

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function resolveSequenceHostApi(hostApi?: SequenceHostApi): SequenceHostApi {
  return (
    hostApi || createWorkflowHostApi({ interactionMode: "non_interactive" })
  );
}

function normalizeSequenceAttachmentPath(value: unknown) {
  return normalizePathForPrefix(normalizeNativeLocalPath(String(value || "")));
}

function sourceAttachmentRefsFromSequenceRequest(
  request: SkillRunnerSequenceRequestV1,
) {
  const refs = Array.isArray(request.sourceAttachmentRefs)
    ? request.sourceAttachmentRefs
    : [];
  refs.forEach(assertSelectionRef);
  return refs as PortableItemRef[];
}

async function resolveSequenceAttachmentBindings(args: {
  request: SkillRunnerSequenceRequestV1;
  hostApi?: SequenceHostApi;
  stepIndex?: number;
}) {
  const refs = sourceAttachmentRefsFromSequenceRequest(args.request);
  if (refs.length === 0) {
    return [] as SequenceAttachmentBinding[];
  }
  const hostApi = resolveSequenceHostApi(args.hostApi);
  const referencedTokens =
    typeof args.stepIndex === "number"
      ? new Set(
          collectSequenceInputStrings(
            args.request.steps[args.stepIndex]?.input,
          ),
        )
      : null;
  const bindings: SequenceAttachmentBinding[] = [];
  for (const ref of refs) {
    const token = buildHostBridgeSelectionBundlePath(ref);
    if (
      referencedTokens &&
      !referencedTokens.has(normalizePathForPrefix(token))
    ) {
      continue;
    }
    const detail: ItemDetailDto = await hostApi.library.getItemDetail({
      ...ref,
    });
    if (
      detail.kind !== "attachment" ||
      detail.item.file.state !== "available"
    ) {
      throw new Error("Workflow source attachment file is unavailable");
    }
    const path = normalizeNativeLocalPath(detail.item.file.path);
    if (!normalizeSequenceAttachmentPath(path)) {
      throw new Error("Workflow source attachment file is unavailable");
    }
    bindings.push({ token, path });
  }
  return bindings;
}

function collectSequenceInputStrings(value: unknown): string[] {
  if (typeof value === "string") {
    return [normalizePathForPrefix(value)];
  }
  if (Array.isArray(value)) {
    return value.flatMap(collectSequenceInputStrings);
  }
  if (isRecord(value)) {
    return Object.values(value).flatMap(collectSequenceInputStrings);
  }
  return [];
}

function mapSequenceInputValue(
  value: unknown,
  mapping: ReadonlyMap<string, string>,
  normalizeKey: (value: string) => string,
): unknown {
  if (typeof value === "string") {
    return mapping.get(normalizeKey(value)) || value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) =>
      mapSequenceInputValue(entry, mapping, normalizeKey),
    );
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      mapSequenceInputValue(entry, mapping, normalizeKey),
    ]),
  );
}

function mapSequenceRequestInputs(
  request: SkillRunnerSequenceRequestV1,
  mapping: ReadonlyMap<string, string>,
  normalizeKey: (value: string) => string,
) {
  if (mapping.size === 0) {
    return request;
  }
  return {
    ...request,
    steps: request.steps.map((step) => ({
      ...step,
      ...(step.input
        ? {
            input: mapSequenceInputValue(
              step.input,
              mapping,
              normalizeKey,
            ) as Record<string, unknown>,
          }
        : {}),
    })),
  } satisfies SkillRunnerSequenceRequestV1;
}

function projectSequenceRequestForDurability(
  request: SkillRunnerSequenceRequestV1,
  bindings: SequenceAttachmentBinding[],
) {
  if (bindings.length === 0) {
    return request;
  }
  const pathToToken = new Map<string, string>();
  for (const binding of bindings) {
    const pathKey = normalizeSequenceAttachmentPath(binding.path);
    if (!pathToToken.has(pathKey)) {
      pathToToken.set(pathKey, binding.token);
    }
  }
  return {
    ...mapSequenceRequestInputs(
      request,
      pathToToken,
      normalizeSequenceAttachmentPath,
    ),
    sourceAttachmentRefs: sourceAttachmentRefsFromSequenceRequest(request).map(
      (ref) => ({ ...ref }),
    ),
  } satisfies SkillRunnerSequenceRequestV1;
}

function resolveSequenceRequestForDispatch(
  request: SkillRunnerSequenceRequestV1,
  bindings: SequenceAttachmentBinding[],
  stepIndex?: number,
) {
  if (bindings.length === 0) {
    return request;
  }
  const tokenToPath = new Map(
    bindings.map((binding) => [
      normalizePathForPrefix(binding.token),
      binding.path,
    ]),
  );
  if (typeof stepIndex !== "number") {
    return mapSequenceRequestInputs(
      request,
      tokenToPath,
      normalizePathForPrefix,
    );
  }
  return {
    ...request,
    steps: request.steps.map((step, index) =>
      index === stepIndex && step.input
        ? {
            ...step,
            input: mapSequenceInputValue(
              step.input,
              tokenToPath,
              normalizePathForPrefix,
            ) as Record<string, unknown>,
          }
        : step,
    ),
  } satisfies SkillRunnerSequenceRequestV1;
}

function isAbsoluteLocalPath(value: string) {
  const text = normalizeString(value).replace(/\\/g, "/");
  return /^[A-Za-z]:\//.test(text) || text.startsWith("/");
}

function buildSequenceStepProgressContext(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  stepRequest: SequenceStepRequest;
}) {
  const stepState = args.state.steps[args.stepIndex];
  return {
    sequenceStepId: args.step.id,
    sequenceStepIndex: args.stepIndex,
    sequenceStepSkillId: args.step.skill_id,
    sequenceStepSkillName: normalizeString(stepState?.skillName) || undefined,
    sequenceStepRequest: args.stepRequest,
    sequenceStepTaskName:
      normalizeString((args.stepRequest as { taskName?: unknown }).taskName) ||
      `${args.state.workflowLabel || args.state.workflowId} / ${args.step.id}`,
    sequenceFinalStepId: args.state.request.final_step_id,
    workflowRunId: args.state.workflowRunId,
    sequenceJobId: args.state.jobId,
  };
}

function normalizeStepExecutionMode(value: unknown) {
  const normalized = normalizeString(value).toLowerCase();
  if (normalized === "auto" || normalized === "interactive") {
    return normalized;
  }
  return "";
}

function nowIso() {
  return new Date().toISOString();
}

function parseJsonPointer(pointer: string) {
  const normalized = normalizeString(pointer);
  if (!normalized || !normalized.startsWith("/")) {
    throw new Error("handoff target must be a JSON Pointer");
  }
  return normalized
    .split("/")
    .slice(1)
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .filter((part) => part.length > 0);
}

function getJsonPointer(source: unknown, pointer: string) {
  const normalized = normalizeString(pointer);
  if (!normalized || normalized === "/") {
    return source;
  }
  let current = source as unknown;
  for (const part of parseJsonPointer(pointer)) {
    if (
      !isRecord(current) ||
      !Object.prototype.hasOwnProperty.call(current, part)
    ) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

function getHandoffSourceValue(source: unknown, path: string) {
  const normalized = normalizeString(path);
  if (!normalized || normalized === "$") {
    return source;
  }
  if (normalized.startsWith("/")) {
    return getJsonPointer(source, normalized);
  }
  return getDotPath(source, normalized);
}

function setNestedPath(
  target: Record<string, unknown>,
  parts: string[],
  value: unknown,
) {
  if (parts.length === 0) {
    throw new Error("handoff target path must be non-empty");
  }
  let current = target;
  for (let index = 0; index < parts.length - 1; index++) {
    const part = parts[index];
    const existing = current[part];
    if (!isRecord(existing)) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
}

function resolveHandoffTarget(target: string) {
  const parts = parseJsonPointer(target);
  const scope = parts[0];
  const path = parts.slice(1);
  if ((scope !== "input" && scope !== "parameter") || path.length === 0) {
    throw new Error(
      "handoff target must point under /input/<key> or /parameter/<key>",
    );
  }
  return {
    scope: scope as "input" | "parameter",
    path,
  };
}

function resolveStepOutput(result: ProviderExecutionResult) {
  if (typeof result.resultJson !== "undefined") {
    return result.resultJson;
  }
  if (result.status === "succeeded") {
    throw new Error(
      `skillrunner.sequence.v1 step '${result.requestId}' did not expose resultJson`,
    );
  }
  return result.responseJson;
}

function resolveBackendTerminalStatus(
  result: ProviderExecutionResult,
): "succeeded" | "failed" | "canceled" {
  const backendStatus = normalizeString(result.backendStatus);
  const status = isRecord(result.responseJson)
    ? normalizeString(result.responseJson.status)
    : "";
  if (
    backendStatus === "succeeded" ||
    backendStatus === "failed" ||
    backendStatus === "canceled"
  ) {
    return backendStatus;
  }
  if (status === "succeeded" || status === "failed" || status === "canceled") {
    return status;
  }
  return result.status === "failed"
    ? "failed"
    : result.status === "canceled"
      ? "canceled"
      : "succeeded";
}

function isWorkspaceMissingResponse(response: unknown) {
  if (!isRecord(response)) return false;
  const detail = isRecord(response.error)
    ? response.error
    : isRecord(response.detail)
      ? response.detail
      : {};
  const code = normalizeString(
    detail.code || response.error_code || response.code,
  ).toLowerCase();
  return code === "workspace_missing" || code === "workspace_not_found";
}

function lastSuccessfulSequenceStep(outputsByStep: Map<string, StepOutput>) {
  return Array.from(outputsByStep.values())
    .reverse()
    .find(
      (
        entry,
      ): entry is StepOutput & {
        result: Extract<ProviderExecutionResult, { status: "succeeded" }>;
      } => entry.result.status === "succeeded",
    );
}

function buildWorkspaceDependencyDeferredResult(args: {
  sequenceState: SequenceRunState;
  stepIndex: number;
  backendStatus: "succeeded" | "failed" | "canceled";
  requestId?: string;
  error?: string;
}): Extract<ProviderExecutionResult, { status: "deferred" }> {
  return {
    status: "deferred",
    requestId:
      normalizeString(args.requestId) ||
      args.sequenceState.steps[args.stepIndex]?.requestId ||
      args.sequenceState.rootRequestId ||
      args.sequenceState.sequenceRunId,
    fetchType: "result",
    backendStatus: args.backendStatus,
    detachReason: "workspace_dependency",
    responseJson: {
      reason: "workspace_dependency",
      stepId: args.sequenceState.request.steps[args.stepIndex]?.id,
      backendStatus: args.backendStatus,
      error: args.error,
    },
  };
}

export function pauseFailedSequenceWorkspaceStep(args: {
  sequenceState: SequenceRunState;
  stepResult: ProviderExecutionResult;
  stepIndex?: number;
}) {
  if (
    args.sequenceState.backendType !== DEFAULT_BACKEND_TYPE ||
    args.stepResult.status !== "failed"
  )
    return false;
  const stepIndex =
    args.stepIndex ??
    args.sequenceState.steps.findIndex(
      (step) => step.requestId === args.stepResult.requestId,
    );
  const step = args.sequenceState.request.steps[stepIndex];
  const declaredWorkspace =
    step?.workspace || (stepIndex === 0 ? "new" : "reuse-workflow");
  if (
    stepIndex < 1 ||
    declaredWorkspace !== "reuse-workflow" ||
    !args.stepResult.workflowExecutionRef ||
    !isWorkspaceMissingResponse(args.stepResult.responseJson)
  ) {
    return false;
  }
  const outputsByStep = outputsByStepFromState(args.sequenceState);
  for (const priorStep of args.sequenceState.steps.slice(stepIndex)) {
    outputsByStep.delete(priorStep.stepId);
  }
  const previousOutput = lastSuccessfulSequenceStep(outputsByStep);
  if (!previousOutput) return false;
  return pauseWorkspaceDependency({
    sequenceState: args.sequenceState,
    stepIndex,
    backendStatus: resolveBackendTerminalStatus(args.stepResult),
    requestId: args.stepResult.requestId,
    error: args.stepResult.error,
    reason: "workspace_missing",
    blockedByStepId: previousOutput.stepId,
    stepResult: args.stepResult,
  });
}

function pauseWorkspaceDependency(
  args: Parameters<typeof buildWorkspaceDependencyDeferredResult>[0] & {
    reason: SequenceDependencyPauseReason;
    blockedByStepId: string;
    stepResult?: ProviderExecutionResult;
  },
) {
  applySequenceRunEvent({
    type: "sequence.run.waiting_dependency",
    sequenceRunId: args.sequenceState.sequenceRunId,
    stepId: args.sequenceState.steps[args.stepIndex].stepId,
    reason: args.reason,
    blockedByStepId: args.blockedByStepId,
    backendStatus: args.backendStatus,
    requestId: args.requestId,
    error: args.error,
    ...(args.stepResult
      ? { stepIndex: args.stepIndex, stepResult: args.stepResult }
      : {}),
  });
  return buildWorkspaceDependencyDeferredResult(args);
}

async function applyHandoffBindings(args: {
  step: SkillRunnerSequenceStepV1;
  previousStepId: string;
  outputsByStep: Map<string, StepOutput>;
  input: Record<string, unknown>;
  parameter: Record<string, unknown>;
  backendType?: string;
  workspaceMode: "new" | "reuse";
}) {
  const fileBindings: SkillRunnerWorkspaceFileBinding[] = [];
  const handoff = args.step.handoff;
  if (!handoff || !Array.isArray(handoff.bindings)) {
    return fileBindings;
  }
  for (let index = 0; index < handoff.bindings.length; index++) {
    const binding = handoff.bindings[index];
    const required = binding.required !== false;
    const target = resolveHandoffTarget(binding.target);
    if (
      binding.kind === "file" &&
      (target.scope !== "input" || target.path.length !== 1)
    ) {
      throw new Error(
        `sequence step '${args.step.id}' file handoff binding ${index} must target /input/<key>`,
      );
    }
    let value: unknown;
    let sourceOutput: StepOutput | undefined;
    let sourceStep = "";
    if (Object.prototype.hasOwnProperty.call(binding, "value")) {
      value = binding.value;
    } else {
      sourceStep = normalizeString(binding.step) || args.previousStepId;
      if (!sourceStep) {
        if (required) {
          throw new Error(
            `sequence step '${args.step.id}' handoff binding ${index} has no source step`,
          );
        }
        continue;
      }
      sourceOutput = args.outputsByStep.get(sourceStep);
      if (typeof sourceOutput?.output === "undefined") {
        if (required) {
          throw new Error(
            `sequence step '${args.step.id}' requires handoff from '${sourceStep}', but no output is available`,
          );
        }
        continue;
      }
      value = getHandoffSourceValue(sourceOutput.output, binding.source || "$");
    }
    if (typeof value === "undefined" && required) {
      throw new Error(
        `sequence step '${args.step.id}' missing handoff source '${binding.source || "$"}' for target '${binding.target}'`,
      );
    }
    if (typeof value === "undefined") {
      continue;
    }
    const acpBundle =
      args.backendType === ACP_BACKEND_TYPE &&
      binding.kind === "file" &&
      sourceOutput?.result.status === "succeeded" &&
      sourceOutput.result.workflowExecutionRef
        ? normalizeString(sourceOutput.result.bundleDir)
        : undefined;
    if (
      (args.backendType === BUILTIN_PI_BACKEND_TYPE ||
        acpBundle !== undefined) &&
      sourceOutput &&
      (binding.kind === "file" ||
        (target.scope === "input" &&
          target.path.length === 1 &&
          typeof value === "string" &&
          isAbsoluteLocalPath(value)))
    ) {
      const path = normalizeString(value);
      if (!path && !required) continue;
      value = (
        await resolveRuntimePathIdentity({
          root: acpBundle ?? resolveResultWorkspaceDir(sourceOutput.result),
          path: path.replace(/^\.\//, ""),
        })
      ).path;
    } else if (binding.kind === "file") {
      const filePath = normalizeString(value);
      if (!filePath && required) {
        throw new Error(
          `sequence step '${args.step.id}' file handoff target '${binding.target}' must resolve to a non-empty local path`,
        );
      }
      const inputKey = target.path[0];
      const isSkillRunner =
        normalizeString(args.backendType) === DEFAULT_BACKEND_TYPE;
      if (
        isSkillRunner &&
        args.workspaceMode === "reuse" &&
        sourceOutput?.requestId
      ) {
        const sourcePath = normalizeSkillRunnerWorkspaceSourcePath({
          value: filePath,
          result: sourceOutput.result,
          stepId: sourceStep,
          target: binding.target,
        });
        const targetPath = buildSkillRunnerUploadRelativePath(
          inputKey,
          sourcePath,
        );
        value = targetPath;
        fileBindings.push({
          input_key: inputKey,
          source_request_id: sourceOutput.requestId,
          source_path: sourcePath,
          target_path: targetPath,
        });
      } else {
        value = normalizeNativeLocalPath(filePath);
      }
    }
    if (target.scope === "input") {
      setNestedPath(args.input, target.path, value);
    } else {
      setNestedPath(args.parameter, target.path, value);
    }
  }
  return fileBindings;
}

function stepWorkspaceMode(step: SkillRunnerSequenceStepV1, index: number) {
  return (step.workspace || (index === 0 ? "new" : "reuse-workflow")) ===
    "reuse-workflow"
    ? "reuse"
    : "new";
}

async function buildStepRequest(args: {
  sequence: SkillRunnerSequenceRequestV1;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  workflowRunId: string;
  previousStepId: string;
  outputsByStep: Map<string, StepOutput>;
  backendType?: string;
  workspaceRequestId?: string;
}): Promise<SequenceStepRequest> {
  const input = cloneRecord(args.step.input);
  const parameter = {
    ...cloneRecord(args.sequence.parameter),
    ...cloneRecord(args.step.parameter),
  };
  const workspaceMode = stepWorkspaceMode(args.step, args.stepIndex);
  let skillRunnerFileBindings: SkillRunnerWorkspaceFileBinding[] = [];
  if (args.stepIndex > 0) {
    skillRunnerFileBindings = await applyHandoffBindings({
      step: args.step,
      previousStepId: args.previousStepId,
      outputsByStep: args.outputsByStep,
      input,
      parameter,
      backendType: args.backendType,
      workspaceMode,
    });
  }
  const runtimeOptions = cloneRecord(args.sequence.runtime_options);
  delete runtimeOptions.workflow_workspace;
  const stepMode = normalizeStepExecutionMode(args.step.mode);
  if (!stepMode) {
    throw new Error(`sequence step '${args.step.id}' requires mode`);
  }
  runtimeOptions.execution_mode = stepMode;
  const sharedMeta = {
    ...(args.sequence.taskName
      ? { taskName: `${args.sequence.taskName} / ${args.step.id}` }
      : {}),
    ...(Array.isArray(args.sequence.sourceAttachmentRefs)
      ? {
          sourceAttachmentRefs: args.sequence.sourceAttachmentRefs.map(
            (ref) => ({ ...ref }),
          ),
        }
      : {}),
    ...(args.sequence.targetParentRef
      ? { targetParentRef: { ...args.sequence.targetParentRef } }
      : {}),
    ...(Object.keys(input).length > 0 ? { input } : {}),
    ...(Object.keys(parameter).length > 0 ? { parameter } : {}),
    runtime_options: runtimeOptions,
    ...(args.sequence.poll ? { poll: { ...args.sequence.poll } } : {}),
    fetch_type: args.step.fetch_type || "result",
  };
  if (
    args.backendType === DEFAULT_BACKEND_TYPE ||
    args.backendType === BUILTIN_PI_BACKEND_TYPE
  ) {
    if (
      args.backendType === DEFAULT_BACKEND_TYPE &&
      workspaceMode === "reuse"
    ) {
      const requestId = normalizeString(args.workspaceRequestId);
      if (!requestId) {
        throw new Error(
          `sequence step '${args.step.id}' requires a reusable SkillRunner request_id`,
        );
      }
      runtimeOptions.workspace = {
        mode: "reuse",
        request_id: requestId,
        ...(skillRunnerFileBindings.length > 0
          ? { file_bindings: skillRunnerFileBindings }
          : {}),
      };
    } else {
      delete runtimeOptions.workspace;
    }
    const uploadMapping = buildSkillRunnerUploadMapping(input);
    return {
      kind: "skillrunner.job.v1",
      skill_id: args.step.skill_id,
      ...sharedMeta,
      ...(uploadMapping.upload_files.length > 0
        ? { upload_files: uploadMapping.upload_files }
        : {}),
      input: uploadMapping.input,
    } satisfies SkillRunnerJobRequestV1;
  }
  runtimeOptions.workspace = {
    mode: workspaceMode,
    workflow_run_id: args.workflowRunId,
  };
  return {
    kind: ACP_SKILL_RUN_REQUEST_KIND,
    skill_id: args.step.skill_id,
    ...sharedMeta,
  };
}

function normalizePathForPrefix(value: string) {
  return normalizeString(value)
    .replace(/^file:\/\/+/, "")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/\/+$/, "");
}

function getNestedString(source: unknown, path: string[]) {
  let current = source;
  for (const segment of path) {
    if (!isRecord(current)) {
      return "";
    }
    current = current[segment];
  }
  return normalizeString(current);
}

function resolveResultWorkspaceDir(result: ProviderExecutionResult) {
  const direct = "workspaceDir" in result ? result.workspaceDir : undefined;
  return (
    normalizeString(direct) ||
    getNestedString(result.responseJson, ["workspaceDir"]) ||
    getNestedString(result.responseJson, ["workspace_dir"])
  );
}

function normalizeWorkspaceRelativePath(value: string) {
  const normalized = normalizeString(value)
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/\/+/g, "/")
    .replace(/^\/+/, "");
  const segments = normalized.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    return "";
  }
  return segments.join("/");
}

function normalizeSkillRunnerWorkspaceSourcePath(args: {
  value: string;
  result: ProviderExecutionResult;
  stepId: string;
  target: string;
}) {
  const raw = normalizeString(args.value);
  if (!raw) {
    return "";
  }
  const normalizedRaw = normalizePathForPrefix(raw);
  const workspaceDir = normalizePathForPrefix(
    resolveResultWorkspaceDir(args.result),
  );
  if (isAbsoluteLocalPath(raw)) {
    if (workspaceDir && normalizedRaw.startsWith(`${workspaceDir}/`)) {
      const relative = normalizeWorkspaceRelativePath(
        normalizedRaw.slice(workspaceDir.length + 1),
      );
      if (relative) {
        return relative;
      }
    }
    throw new Error(
      `sequence step '${args.stepId}' file handoff source for '${args.target}' must be workspace-relative for SkillRunner reuse`,
    );
  }
  const relative = normalizeWorkspaceRelativePath(raw);
  if (!relative) {
    throw new Error(
      `sequence step '${args.stepId}' file handoff source for '${args.target}' contains invalid path segments`,
    );
  }
  return relative;
}

function outputsByStepFromState(state: SequenceRunState) {
  const outputsByStep = new Map<string, StepOutput>();
  for (const step of state.steps) {
    if (
      step.status === "succeeded" &&
      step.requestId &&
      step.result &&
      typeof step.output !== "undefined"
    ) {
      outputsByStep.set(step.stepId, {
        stepId: step.stepId,
        requestId: step.requestId,
        output: step.output,
        result: step.result,
        applyResult: step.applyResult
          ? {
              status: step.applyResult.status,
              workflowId: step.applyResult.workflowId,
              result: step.applyResult.result,
              error: step.applyResult.error,
              updatedAt: step.applyResult.updatedAt,
            }
          : undefined,
      });
    }
  }
  return outputsByStep;
}

function findPreviousStepId(args: {
  state: SequenceRunState;
  startIndex: number;
  outputsByStep: Map<string, StepOutput>;
}) {
  for (let index = args.startIndex - 1; index >= 0; index--) {
    const step = args.state.steps[index];
    if (step && args.outputsByStep.has(step.stepId)) {
      return step.stepId;
    }
  }
  return "";
}

function findReusableSkillRunnerRequestId(args: {
  state: SequenceRunState;
  startIndex: number;
  outputsByStep: Map<string, StepOutput>;
}) {
  const previous = args.state.steps[args.startIndex - 1];
  if (
    previous?.status === "succeeded" &&
    previous.backendStatus &&
    previous.backendStatus !== "succeeded"
  ) {
    return "";
  }
  for (let index = args.startIndex - 1; index >= 0; index--) {
    const step = args.state.steps[index];
    if (!step || !args.outputsByStep.has(step.stepId)) {
      continue;
    }
    const requestId = normalizeString(step.requestId);
    if (requestId) {
      return requestId;
    }
  }
  return "";
}

function resolveStepRequestKind(backendType: string) {
  return backendType === DEFAULT_BACKEND_TYPE ||
    backendType === BUILTIN_PI_BACKEND_TYPE
    ? "skillrunner.job.v1"
    : ACP_SKILL_RUN_REQUEST_KIND;
}

function resolveStepWorkspaceMode(request: SequenceStepRequest) {
  const workspace =
    request.runtime_options && isRecord(request.runtime_options.workspace)
      ? request.runtime_options.workspace
      : null;
  return normalizeString(workspace?.mode);
}

function sequenceStepsMetadata(outputsByStep: Map<string, StepOutput>) {
  return Array.from(outputsByStep.values()).map((entry) => ({
    step_id: entry.stepId,
    request_id: entry.requestId,
  }));
}

function buildSequenceDeferredResult(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  requestId: string;
  stepResult: Extract<ProviderExecutionResult, { status: "deferred" }>;
  outputsByStep: Map<string, StepOutput>;
}) {
  const responseJson = cloneRecord(args.stepResult.responseJson);
  const existingSequence = cloneRecord(responseJson.sequence);
  return {
    ...args.stepResult,
    requestId: args.requestId || args.stepResult.requestId,
    responseJson: {
      ...responseJson,
      sequence: {
        ...existingSequence,
        workflow_run_id: args.state.workflowRunId,
        final_step_id: args.state.request.final_step_id,
        steps: sequenceStepsMetadata(args.outputsByStep),
        pending_step_id: args.step.id,
        pending_step_index: args.stepIndex,
        pending_step_job_id: `${args.state.jobId}:${args.step.id}`,
      },
    },
  } satisfies Extract<ProviderExecutionResult, { status: "deferred" }>;
}

function sequenceStepsWithOutputs(outputsByStep: Map<string, StepOutput>) {
  return Array.from(outputsByStep.values()).map((entry) => ({
    step_id: entry.stepId,
    request_id: entry.requestId,
    output: entry.output,
    result: entry.result,
    ...(entry.applyResult
      ? {
          apply_result: {
            status: entry.applyResult.status,
            workflow_id: entry.applyResult.workflowId,
            error: entry.applyResult.error,
            result: entry.applyResult.result,
            updated_at: entry.applyResult.updatedAt,
          },
        }
      : {}),
  }));
}

function resolveStepApplyWorkflowId(step: SkillRunnerSequenceStepV1) {
  if (!step.apply_result) {
    return "";
  }
  return normalizeString(step.apply_result.workflow_id) || step.skill_id;
}

function stringifyUnknownError(error: unknown) {
  if (error instanceof Error) {
    return error.message || error.name || "unknown error";
  }
  if (!error || typeof error !== "object") {
    return String(error || "unknown error");
  }
  const record = error as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  try {
    const serialized = JSON.stringify(error);
    if (serialized === "{}") return "unknown object error";
    return serialized;
  } catch {
    return "unknown object error";
  }
}

function sequenceStepApplyEventType(
  state: "running" | "succeeded" | "failed" | "skipped",
) {
  if (state === "running") {
    return "apply.started";
  }
  if (state === "succeeded") {
    return "apply.succeeded";
  }
  if (state === "failed") {
    return "apply.failed";
  }
  return "apply.skipped";
}

function syncSkillRunnerSequenceStepApplyState(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  backend: BackendInstance;
  requestId: string;
  applyState: "running" | "succeeded" | "failed" | "skipped";
  applyWorkflowId?: string;
  error?: string;
  source: string;
  reason?: string;
}) {
  if (normalizeString(args.backend.type) !== DEFAULT_BACKEND_TYPE) {
    return;
  }
  const requestId = normalizeString(args.requestId);
  if (!requestId) {
    return;
  }
  const eventType =
    args.applyState === "running"
      ? "apply.started"
      : args.applyState === "succeeded"
        ? "apply.succeeded"
        : args.applyState === "failed"
          ? "apply.failed"
          : "apply.skipped";
  applySkillRunnerRunEvent({
    type: eventType,
    backendId: args.backend.id,
    requestId,
    error: args.error,
    updatedAt: nowIso(),
    source: args.source,
    payload: {
      source: args.source,
      sequenceRunId: args.state.sequenceRunId,
      workflowRunId: args.state.workflowRunId,
      stepId: args.step.id,
      stepIndex: args.stepIndex,
      applyWorkflowId: normalizeString(args.applyWorkflowId) || undefined,
      reason: normalizeString(args.reason) || undefined,
    },
  } as any);
}

async function applySequenceStepIfNeeded(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  stepRequest: SequenceStepRequest;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
  outputsByStep: Map<string, StepOutput>;
  backend: BackendInstance;
  appendRuntimeLog: typeof appendRuntimeLog;
  applySequenceStepResult?: ApplySequenceStepResult;
  syncSkillRunnerRunApplyState?: boolean;
}) {
  const applyWorkflowId = resolveStepApplyWorkflowId(args.step);
  const shouldSyncRunApplyState = args.syncSkillRunnerRunApplyState !== false;
  if (!applyWorkflowId) {
    if (shouldSyncRunApplyState) {
      syncSkillRunnerSequenceStepApplyState({
        state: args.state,
        step: args.step,
        stepIndex: args.stepIndex,
        backend: args.backend,
        requestId: args.stepResult.requestId,
        applyState: "skipped",
        source: "workflowExecution.sequenceRuntime.stepApplySkipped",
        reason: "no-apply-result",
      });
    }
    return;
  }
  const existing = args.state.steps[args.stepIndex]?.applyResult;
  if (existing?.status === "succeeded") {
    const current = args.outputsByStep.get(args.step.id);
    if (current) {
      args.outputsByStep.set(args.step.id, {
        ...current,
        applyResult: existing,
      });
    }
    if (shouldSyncRunApplyState) {
      syncSkillRunnerSequenceStepApplyState({
        state: args.state,
        step: args.step,
        stepIndex: args.stepIndex,
        backend: args.backend,
        requestId: args.stepResult.requestId,
        applyState: "succeeded",
        applyWorkflowId: existing.workflowId || applyWorkflowId,
        source: "workflowExecution.sequenceRuntime.stepApplyExisting",
      });
    }
    return;
  }
  if (!args.applySequenceStepResult) {
    const updated = applySequenceRunEvent({
      type: "sequence.step.apply_result",
      sequenceRunId: args.state.sequenceRunId,
      stepIndex: args.stepIndex,
      workflowId: applyWorkflowId,
      status: "skipped",
      error: "sequence step apply callback unavailable",
    });
    const applyResult = updated.steps[args.stepIndex]?.applyResult;
    const current = args.outputsByStep.get(args.step.id);
    if (current && applyResult) {
      args.outputsByStep.set(args.step.id, { ...current, applyResult });
    }
    if (shouldSyncRunApplyState) {
      syncSkillRunnerSequenceStepApplyState({
        state: args.state,
        step: args.step,
        stepIndex: args.stepIndex,
        backend: args.backend,
        requestId: args.stepResult.requestId,
        applyState: "skipped",
        applyWorkflowId,
        error: applyResult?.error || "sequence step apply callback unavailable",
        source: "workflowExecution.sequenceRuntime.stepApplyUnavailable",
      });
    }
    return;
  }
  args.appendRuntimeLog({
    level: "info",
    scope: "job",
    workflowId: args.state.workflowId,
    backendId: args.backend.id,
    backendType: args.backend.type,
    jobId: args.state.jobId,
    requestId: args.stepResult.requestId,
    stage: "sequence-step-apply-start",
    message: "skillrunner sequence step applyResult started",
    details: {
      stepId: args.step.id,
      skillId: args.step.skill_id,
      applyWorkflowId,
    },
  });
  if (shouldSyncRunApplyState) {
    syncSkillRunnerSequenceStepApplyState({
      state: args.state,
      step: args.step,
      stepIndex: args.stepIndex,
      backend: args.backend,
      requestId: args.stepResult.requestId,
      applyState: "running",
      applyWorkflowId,
      source: "workflowExecution.sequenceRuntime.stepApply",
    });
  }
  try {
    const result = await args.applySequenceStepResult({
      sequenceRequest: args.state.request,
      step: args.step,
      stepIndex: args.stepIndex,
      stepRequest: args.stepRequest,
      stepResult: args.stepResult,
      output: args.output,
      applyWorkflowId,
      finalStep: args.step.id === args.state.request.final_step_id,
      workflowId: args.state.workflowId,
      workflowLabel: args.state.workflowLabel,
      workflowRunId: args.state.workflowRunId,
      jobId: args.state.jobId,
      sequenceSteps: sequenceStepsWithOutputs(args.outputsByStep),
    });
    const updated = applySequenceRunEvent({
      type: "sequence.step.apply_result",
      sequenceRunId: args.state.sequenceRunId,
      stepIndex: args.stepIndex,
      workflowId: applyWorkflowId,
      status: "succeeded",
      result,
    });
    const applyResult = updated.steps[args.stepIndex]?.applyResult;
    const current = args.outputsByStep.get(args.step.id);
    if (current && applyResult) {
      args.outputsByStep.set(args.step.id, { ...current, applyResult });
    }
    if (shouldSyncRunApplyState) {
      syncSkillRunnerSequenceStepApplyState({
        state: args.state,
        step: args.step,
        stepIndex: args.stepIndex,
        backend: args.backend,
        requestId: args.stepResult.requestId,
        applyState: "succeeded",
        applyWorkflowId,
        source: "workflowExecution.sequenceRuntime.stepApply",
      });
    }
    args.appendRuntimeLog({
      level: "info",
      scope: "job",
      workflowId: args.state.workflowId,
      backendId: args.backend.id,
      backendType: args.backend.type,
      jobId: args.state.jobId,
      requestId: args.stepResult.requestId,
      stage: "sequence-step-apply-succeeded",
      message: "skillrunner sequence step applyResult succeeded",
      details: {
        stepId: args.step.id,
        applyWorkflowId,
      },
    });
  } catch (error) {
    const message = stringifyUnknownError(error);
    const updated = applySequenceRunEvent({
      type: "sequence.step.apply_result",
      sequenceRunId: args.state.sequenceRunId,
      stepIndex: args.stepIndex,
      workflowId: applyWorkflowId,
      status: "failed",
      error: message,
    });
    const applyResult = updated.steps[args.stepIndex]?.applyResult;
    const current = args.outputsByStep.get(args.step.id);
    if (current && applyResult) {
      args.outputsByStep.set(args.step.id, { ...current, applyResult });
    }
    if (shouldSyncRunApplyState) {
      syncSkillRunnerSequenceStepApplyState({
        state: args.state,
        step: args.step,
        stepIndex: args.stepIndex,
        backend: args.backend,
        requestId: args.stepResult.requestId,
        applyState: "failed",
        applyWorkflowId,
        error: message,
        source: "workflowExecution.sequenceRuntime.stepApply",
      });
    }
    args.appendRuntimeLog({
      level: "error",
      scope: "job",
      workflowId: args.state.workflowId,
      backendId: args.backend.id,
      backendType: args.backend.type,
      jobId: args.state.jobId,
      requestId: args.stepResult.requestId,
      stage: "sequence-step-apply-failed",
      message: "skillrunner sequence step applyResult failed",
      details: {
        stepId: args.step.id,
        applyWorkflowId,
        reason: message,
      },
    });
    if (resolveStepApplyFailureMode(args.step) === "fail_sequence") {
      throw error;
    }
  }
}

async function settleSequenceStepLifecycle(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  requestId: string;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
  lifecycle?: SequenceStepLifecycleAdapter;
}) {
  const latestState =
    getSequenceRunState(args.state.sequenceRunId) || args.state;
  if (latestState.steps[args.stepIndex]?.lifecycleSettledAt) {
    return;
  }
  const event = {
    state: latestState,
    step: args.step,
    stepIndex: args.stepIndex,
    requestId: args.requestId,
    stepResult: args.stepResult,
    output: args.output,
  };
  await args.lifecycle?.settleStep({
    ...event,
    finalStep: args.step.id === latestState.request.final_step_id,
    applyResultStatus: latestState.steps[args.stepIndex]?.applyResult?.status,
  });
  applySequenceRunEvent({
    type: "sequence.step.lifecycle_settled",
    sequenceRunId: latestState.sequenceRunId,
    stepIndex: args.stepIndex,
  });
}

async function applyAndSettleSuccessfulSequenceStep(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  stepRequest: SequenceStepRequest;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
  outputsByStep: Map<string, StepOutput>;
  backend: BackendInstance;
  appendRuntimeLog: typeof appendRuntimeLog;
  applySequenceStepResult?: ApplySequenceStepResult;
  lifecycle?: SequenceStepLifecycleAdapter;
  syncSkillRunnerRunApplyState?: boolean;
}) {
  let applyError: unknown;
  if (
    args.step.apply_result &&
    !args.state.steps[args.stepIndex]?.applyResult
  ) {
    await args.lifecycle?.claimStepApply?.(args.stepResult.requestId);
  }
  try {
    await applySequenceStepIfNeeded({
      state: args.state,
      step: args.step,
      stepIndex: args.stepIndex,
      stepRequest: args.stepRequest,
      stepResult: args.stepResult,
      output: args.output,
      outputsByStep: args.outputsByStep,
      backend: args.backend,
      appendRuntimeLog: args.appendRuntimeLog,
      applySequenceStepResult: args.applySequenceStepResult,
      syncSkillRunnerRunApplyState: args.syncSkillRunnerRunApplyState,
    });
  } catch (error) {
    applyError = error;
  }
  await settleSequenceStepLifecycle({
    state: args.state,
    step: args.step,
    stepIndex: args.stepIndex,
    requestId: args.stepResult.requestId,
    stepResult: args.stepResult,
    output: args.output,
    lifecycle: args.lifecycle,
  });
  if (applyError) {
    throw applyError;
  }
}

async function advanceSuccessfulSequenceStep(args: {
  state: SequenceRunState;
  step: SkillRunnerSequenceStepV1;
  stepIndex: number;
  stepRequest: SequenceStepRequest;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  output: unknown;
  outputsByStep: Map<string, StepOutput>;
  backend: BackendInstance;
  appendRuntimeLog: typeof appendRuntimeLog;
  applySequenceStepResult?: ApplySequenceStepResult;
  lifecycle?: SequenceStepLifecycleAdapter;
}) {
  await applyAndSettleSuccessfulSequenceStep(args);
  args.appendRuntimeLog({
    level: "info",
    scope: "job",
    workflowId: args.state.workflowId,
    backendId: args.backend.id,
    backendType: args.backend.type,
    jobId: args.state.jobId,
    requestId: args.stepResult.requestId,
    stage: "sequence-step-finished",
    message: "skillrunner sequence step finished",
    details: {
      stepId: args.step.id,
      finalStep: args.step.id === args.state.request.final_step_id,
    },
  });
  const latestState =
    getSequenceRunState(args.state.sequenceRunId) || args.state;
  const terminalStepId = latestState.terminalStepId;
  if (latestState.status !== "completed" || !terminalStepId) {
    return null;
  }
  const shortCircuited = terminalStepId !== args.state.request.final_step_id;
  if (shortCircuited) {
    args.appendRuntimeLog({
      level: "info",
      scope: "job",
      workflowId: args.state.workflowId,
      backendId: args.backend.id,
      backendType: args.backend.type,
      jobId: args.state.jobId,
      requestId: args.stepResult.requestId,
      stage: "sequence-short-circuit",
      message: "skillrunner sequence short-circuited",
      details: {
        stepId: args.step.id,
        declaredFinalStepId: args.state.request.final_step_id,
      },
    });
  }
  return buildSequenceResult({
    finalResult: {
      ...args.stepResult,
      resultJson: args.output,
    },
    workflowRunId: args.state.workflowRunId,
    finalStepId: args.state.request.final_step_id,
    outputsByStep: args.outputsByStep,
    shortCircuitStepId: shortCircuited ? args.step.id : undefined,
  });
}

function buildSequenceResult(args: {
  finalResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  workflowRunId: string;
  finalStepId: string;
  outputsByStep: Map<string, StepOutput>;
  shortCircuitStepId?: string;
}) {
  const shortCircuitStepId = normalizeString(args.shortCircuitStepId);
  const sequenceMetadata = {
    workflow_run_id: args.workflowRunId,
    final_step_id: args.finalStepId,
    terminal_step_id: shortCircuitStepId || args.finalStepId,
    ...(shortCircuitStepId
      ? {
          short_circuited: true,
          short_circuit_step_id: shortCircuitStepId,
          declared_final_step_id: args.finalStepId,
        }
      : {}),
  };
  return {
    ...args.finalResult,
    sequence: {
      ...sequenceMetadata,
      steps: sequenceStepsWithOutputs(args.outputsByStep),
    },
    responseJson: {
      ...(isRecord(args.finalResult.responseJson)
        ? args.finalResult.responseJson
        : {}),
      sequence: {
        ...sequenceMetadata,
        steps: sequenceStepsMetadata(args.outputsByStep),
      },
    },
  } satisfies ProviderExecutionResult;
}

export function sequenceTerminalStepOwnsApply(args: {
  request: unknown;
  result: {
    sequence?: {
      terminal_step_id?: string;
      short_circuit_step_id?: string;
      final_step_id?: string;
    };
  };
}) {
  if (
    !isRecord(args.request) ||
    normalizeString(args.request.kind) !== "skillrunner.sequence.v1"
  ) {
    return false;
  }
  const steps = Array.isArray(args.request.steps) ? args.request.steps : [];
  const terminalStepId =
    normalizeString(args.result.sequence?.terminal_step_id) ||
    normalizeString(args.result.sequence?.short_circuit_step_id) ||
    normalizeString(args.result.sequence?.final_step_id) ||
    normalizeString(args.request.final_step_id);
  const terminalStep = steps.find(
    (step) => isRecord(step) && normalizeString(step.id) === terminalStepId,
  );
  return isRecord(terminalStep) && isRecord(terminalStep.apply_result);
}

function buildTerminalSequenceResultFromState(state: SequenceRunState) {
  const outputsByStep = outputsByStepFromState(state);
  const terminalStepId =
    normalizeString(state.terminalStepId) || state.request.final_step_id;
  const terminalOutput = outputsByStep.get(terminalStepId);
  if (!terminalOutput || terminalOutput.result.status !== "succeeded") {
    throw new Error(
      `sequence terminal result is unavailable: sequenceRunId=${state.sequenceRunId}; terminalStepId=${terminalStepId}`,
    );
  }
  const shortCircuited = terminalStepId !== state.request.final_step_id;
  return buildSequenceResult({
    finalResult: {
      ...terminalOutput.result,
      resultJson: terminalOutput.output,
    },
    workflowRunId: state.workflowRunId,
    finalStepId: state.request.final_step_id,
    outputsByStep,
    shortCircuitStepId: shortCircuited ? terminalStepId : undefined,
  });
}

type AcceptCompletedSequenceStepArgs = {
  sequenceRunId: string;
  stepIndex: number;
  stepResult: Extract<ProviderExecutionResult, { status: "succeeded" }>;
  backend: BackendInstance;
  hostApi?: SequenceHostApi;
  providerOptions?: Record<string, unknown>;
  executeWithProvider: ExecuteWithProvider;
  applySequenceStepResult?: ApplySequenceStepResult;
  appendRuntimeLog: typeof appendRuntimeLog;
  lifecycle?: SequenceStepLifecycleAdapter;
  onProgress?: (event: ProviderProgressEvent) => void;
  onSequenceStepSucceeded?: SequenceStepSucceededObserver;
  submissionId?: string;
  submissionUnitId?: string;
  prepareWorkflowExecution?: (args: {
    runKey: string;
    request: SequenceStepRequest;
    stepId: string;
  }) => Promise<string>;
};

const completedSequenceStepAcceptanceInFlight = new Map<
  string,
  Promise<ProviderExecutionResult>
>();

async function acceptCompletedSequenceStepNow(
  args: AcceptCompletedSequenceStepArgs,
) {
  let state = getSequenceRunState(args.sequenceRunId);
  if (!state) {
    throw new Error(`sequence run state not found: ${args.sequenceRunId}`);
  }
  const step = state.request.steps[args.stepIndex];
  const stepState = state.steps[args.stepIndex];
  if (!step || !stepState) {
    throw new Error(
      `sequence step not found: sequenceRunId=${state.sequenceRunId}; stepIndex=${args.stepIndex}`,
    );
  }
  const requestId = normalizeString(args.stepResult.requestId);
  const existingRequestId = normalizeString(stepState.requestId);
  if (existingRequestId && existingRequestId !== requestId) {
    throw new Error(
      `sequence step request identity conflict: sequenceRunId=${state.sequenceRunId}; stepIndex=${args.stepIndex}; existingRequestId=${existingRequestId}; requestId=${requestId}`,
    );
  }
  const pause = state.dependencyPause;
  if (state.status === "waiting_dependency" && pause?.backendStatus) {
    return buildWorkspaceDependencyDeferredResult({
      sequenceState: state,
      stepIndex: state.steps.findIndex((s) => s.stepId === pause.stepId),
      requestId: pause.requestId || requestId,
      backendStatus: pause.backendStatus,
      error: pause.error,
    });
  }
  if (
    state.status === "completed" &&
    (state.backendType !== BUILTIN_PI_BACKEND_TYPE ||
      stepState.lifecycleSettledAt)
  ) {
    return buildTerminalSequenceResultFromState(state);
  }
  if (state.status === "failed" || state.status === "canceled") {
    throw new Error(
      `sequence run is already terminal: sequenceRunId=${state.sequenceRunId}; status=${state.status}`,
    );
  }
  const output = resolveStepOutput(args.stepResult);
  if (stepState.status !== "succeeded") {
    applySequenceRunEvent({
      type: "sequence.step.succeeded",
      sequenceRunId: state.sequenceRunId,
      stepIndex: args.stepIndex,
      requestId,
      output,
      result: args.stepResult,
      backendStatus: resolveBackendTerminalStatus(args.stepResult),
    });
    state = getSequenceRunState(state.sequenceRunId) || state;
    await args.onSequenceStepSucceeded?.({
      state,
      step,
      stepIndex: args.stepIndex,
      requestId,
      stepResult: args.stepResult,
      output,
    });
  }
  const outputsByStep = outputsByStepFromState(state);
  const stepRequest = await buildStepRequest({
    sequence: state.request,
    step,
    stepIndex: args.stepIndex,
    workflowRunId: state.workflowRunId,
    previousStepId: findPreviousStepId({
      state,
      startIndex: args.stepIndex,
      outputsByStep,
    }),
    outputsByStep,
    backendType: normalizeString(args.backend.type),
    workspaceRequestId: findReusableSkillRunnerRequestId({
      state,
      startIndex: args.stepIndex,
      outputsByStep,
    }),
  });
  args.onProgress?.({
    type: "sequence-step-succeeded",
    requestId,
    backendStatus: args.stepResult.backendStatus,
    ...buildSequenceStepProgressContext({
      state,
      step,
      stepIndex: args.stepIndex,
      stepRequest,
    }),
  });
  const terminalResult = await advanceSuccessfulSequenceStep({
    state,
    step,
    stepIndex: args.stepIndex,
    stepRequest,
    stepResult: args.stepResult,
    output,
    outputsByStep,
    backend: args.backend,
    appendRuntimeLog: args.appendRuntimeLog,
    applySequenceStepResult: args.applySequenceStepResult,
    lifecycle: args.lifecycle,
  });
  state = getSequenceRunState(state.sequenceRunId) || state;
  if (terminalResult) {
    return terminalResult;
  }
  const nextStepState = state.steps[args.stepIndex + 1];
  const nextStep = state.request.steps[args.stepIndex + 1];
  if (nextStepState?.requestId && nextStep) {
    const deferredResult: Extract<
      ProviderExecutionResult,
      { status: "deferred" }
    > =
      nextStepState.result?.status === "deferred"
        ? nextStepState.result
        : {
            status: "deferred",
            requestId: nextStepState.requestId,
            fetchType: "result",
            backendStatus: "running",
            continuationOwner: "recovery",
          };
    return buildSequenceDeferredResult({
      state,
      step: nextStep,
      stepIndex: args.stepIndex + 1,
      requestId: nextStepState.requestId,
      stepResult: deferredResult,
      outputsByStep,
    });
  }
  return continueSequenceFromIndex({
    sequenceRunId: state.sequenceRunId,
    startIndex: args.stepIndex + 1,
    backend: args.backend,
    hostApi: args.hostApi,
    providerOptions: args.providerOptions || state.providerOptions,
    executeWithProvider: args.executeWithProvider,
    applySequenceStepResult: args.applySequenceStepResult,
    appendRuntimeLog: args.appendRuntimeLog,
    onProgress: args.onProgress,
    lifecycle: args.lifecycle,
    submissionId: args.submissionId,
    submissionUnitId: args.submissionUnitId,
    prepareWorkflowExecution: args.prepareWorkflowExecution,
  });
}

export function acceptCompletedSequenceStep(
  args: AcceptCompletedSequenceStepArgs,
) {
  const sequenceRunId = normalizeString(args.sequenceRunId);
  const previous = completedSequenceStepAcceptanceInFlight.get(sequenceRunId);
  const accept = () =>
    acceptCompletedSequenceStepNow({
      ...args,
      sequenceRunId,
    });
  const task = (
    previous ? previous.catch(() => undefined).then(accept) : accept()
  ).finally(() => {
    if (completedSequenceStepAcceptanceInFlight.get(sequenceRunId) === task) {
      completedSequenceStepAcceptanceInFlight.delete(sequenceRunId);
    }
  });
  completedSequenceStepAcceptanceInFlight.set(sequenceRunId, task);
  return task;
}

async function executeSequenceFromState(args: {
  state: SequenceRunState;
  startIndex: number;
  backend: BackendInstance;
  hostApi?: SequenceHostApi;
  providerOptions?: Record<string, unknown>;
  executeWithProvider: ExecuteWithProvider;
  applySequenceStepResult?: ApplySequenceStepResult;
  appendRuntimeLog: typeof appendRuntimeLog;
  onProgress?: (event: ProviderProgressEvent) => void;
  onSequenceStepSucceeded?: SequenceStepSucceededObserver;
  lifecycle?: SequenceStepLifecycleAdapter;
  parentWorkflowRunId?: string;
  semanticTraceContext?: ProviderOrchestrationContext["semanticTraceContext"];
  submissionId?: string;
  submissionUnitId?: string;
  prepareWorkflowExecution?: AcceptCompletedSequenceStepArgs["prepareWorkflowExecution"];
}): Promise<ProviderExecutionResult> {
  const backendType = normalizeString(args.backend.type);
  if (
    backendType !== ACP_BACKEND_TYPE &&
    backendType !== DEFAULT_BACKEND_TYPE &&
    backendType !== BUILTIN_PI_BACKEND_TYPE
  ) {
    throw new Error(
      `Unsupported sequence backend: ${backendType || "unknown"}`,
    );
  }
  const stepRequestKind = resolveStepRequestKind(backendType);
  let state = getSequenceRunState(args.state.sequenceRunId) || args.state;
  const outputsByStep = outputsByStepFromState(state);
  let previousStepId = findPreviousStepId({
    state,
    startIndex: args.startIndex,
    outputsByStep,
  });
  let workspaceRequestId = findReusableSkillRunnerRequestId({
    state,
    startIndex: args.startIndex,
    outputsByStep,
  });
  for (
    let index = args.startIndex;
    index < state.request.steps.length;
    index++
  ) {
    state = getSequenceRunState(state.sequenceRunId) || state;
    const step = state.request.steps[index];
    const declaredWorkspace =
      step.workspace || (index === 0 ? "new" : "reuse-workflow");
    const previousStepState = state.steps[index - 1];
    if (
      backendType === DEFAULT_BACKEND_TYPE &&
      declaredWorkspace === "reuse-workflow" &&
      previousStepState?.status === "succeeded" &&
      !!previousStepState.backendStatus &&
      previousStepState.backendStatus !== "succeeded"
    ) {
      const previousOutput = lastSuccessfulSequenceStep(outputsByStep);
      if (!previousOutput) {
        throw new Error(
          `sequence step '${step.id}' cannot pause without a preceding successful step`,
        );
      }
      return pauseWorkspaceDependency({
        sequenceState: state,
        stepIndex: index,
        requestId: previousOutput.requestId,
        reason: "previous_backend_not_succeeded",
        blockedByStepId: previousStepState.stepId,
        backendStatus: previousStepState.backendStatus,
      });
    }
    applySequenceRunEvent({
      type: "sequence.step.started",
      sequenceRunId: state.sequenceRunId,
      stepIndex: index,
    });
    state = getSequenceRunState(state.sequenceRunId) || state;
    const sourceBindings = await resolveSequenceAttachmentBindings({
      request: state.request,
      hostApi: args.hostApi,
      stepIndex: index,
    });
    const requestForDispatch = resolveSequenceRequestForDispatch(
      state.request,
      sourceBindings,
      index,
    );
    const dispatchStep = requestForDispatch.steps[index] || step;
    const stepRequest = await buildStepRequest({
      sequence: requestForDispatch,
      step: dispatchStep,
      stepIndex: index,
      workflowRunId: state.workflowRunId,
      previousStepId,
      outputsByStep,
      backendType,
      workspaceRequestId,
    });
    const stepProgressContext = buildSequenceStepProgressContext({
      state,
      step,
      stepIndex: index,
      stepRequest,
    });
    args.appendRuntimeLog({
      level: "info",
      scope: "job",
      workflowId: state.workflowId,
      backendId: args.backend.id,
      backendType: args.backend.type,
      jobId: state.jobId,
      stage: "sequence-step-start",
      message: "skillrunner sequence step started",
      details: {
        stepId: step.id,
        skillId: step.skill_id,
        workspaceMode: resolveStepWorkspaceMode(stepRequest),
      },
    });
    args.onProgress?.({
      type: "sequence-step-started",
      ...stepProgressContext,
    });
    let progressRequestId = "";
    let stepResult: ProviderExecutionResult;
    try {
      const orchestrationContext: ProviderOrchestrationContext = {
        workflowId: state.workflowId,
        workflowLabel: state.workflowLabel,
        workflowRunId: state.workflowRunId,
        jobId: `${state.jobId}:${step.id}`,
        sequenceStepId: step.id,
        sequenceStepIndex: index,
        skillId: step.skill_id,
        ...(backendType === BUILTIN_PI_BACKEND_TYPE
          ? { sequenceWorkspaceMode: stepWorkspaceMode(step, index) }
          : {}),
        finalStepId: args.state.request.final_step_id,
        submissionId: args.submissionId,
        submissionUnitId: args.submissionUnitId,
      };
      if (
        backendType === DEFAULT_BACKEND_TYPE &&
        !!lastSuccessfulSequenceStep(outputsByStep)?.result.workflowExecutionRef
      ) {
        Object.assign(orchestrationContext, {
          requireSkillRunnerWorkflowDelivery: true,
          ...(args.prepareWorkflowExecution
            ? {
                prepareWorkflowExecution: (runKey: string) =>
                  args.prepareWorkflowExecution!({
                    runKey,
                    request: stepRequest,
                    stepId: step.id,
                  }),
              }
            : {}),
        });
      }
      if (
        __acp_runtime_semantic_trace_recorder_enabled__ &&
        (typeof __debug_mode__ === "undefined"
          ? isDebugModeEnabled()
          : __debug_mode__)
      ) {
        if (args.parentWorkflowRunId) {
          orchestrationContext.parentWorkflowRunId = args.parentWorkflowRunId;
        }
        if (args.semanticTraceContext) {
          orchestrationContext.semanticTraceContext = args.semanticTraceContext;
        }
      }
      stepResult = await args.executeWithProvider({
        requestKind: stepRequestKind,
        request: stepRequest,
        backend: args.backend,
        providerOptions: args.providerOptions,
        orchestrationContext,
        onProgress: (event) => {
          if (event.type === "request-created") {
            progressRequestId = normalizeString(event.requestId);
            applySequenceRunEvent({
              type: "sequence.step.request_created",
              sequenceRunId: state.sequenceRunId,
              stepIndex: index,
              requestId: progressRequestId,
            });
          }
          args.onProgress?.({
            ...event,
            ...stepProgressContext,
          });
        },
      });
    } catch (error) {
      const message = stringifyUnknownError(error);
      if (
        backendType === DEFAULT_BACKEND_TYPE &&
        declaredWorkspace === "reuse-workflow" &&
        !progressRequestId &&
        error instanceof SkillRunnerHttpError &&
        error.path === "/v1/jobs" &&
        isWorkspaceMissingResponse(error.body)
      ) {
        const previous = lastSuccessfulSequenceStep(outputsByStep);
        if (previous?.result.workflowExecutionRef)
          return pauseWorkspaceDependency({
            sequenceState: state,
            stepIndex: index,
            reason: "workspace_missing",
            blockedByStepId: previous.stepId,
            requestId: previous.requestId,
            backendStatus: resolveBackendTerminalStatus(previous.result),
            error: message,
          });
      }
      if (
        normalizeString(args.backend.type) === ACP_BACKEND_TYPE &&
        progressRequestId
      ) {
        const acpRecord = getAcpSkillRunRecord(progressRequestId);
        if (
          acpRecord?.status === "failed" ||
          acpRecord?.status === "canceled"
        ) {
          applySequenceRunEvent({
            type: "sequence.step.terminal",
            sequenceRunId: state.sequenceRunId,
            stepIndex: index,
            requestId: progressRequestId,
            status: acpRecord.status,
            error: acpRecord.error || message,
          });
          args.onProgress?.({
            type:
              acpRecord.status === "canceled"
                ? "sequence-step-canceled"
                : "sequence-step-failed",
            requestId: progressRequestId,
            error: acpRecord.error || message,
            ...stepProgressContext,
          });
          throw error;
        }
        if (acpRecord?.status === "failed_retriable") {
          const recoveryResult = buildSequenceDeferredResult({
            state,
            step,
            stepIndex: index,
            requestId: progressRequestId,
            stepResult: {
              status: "deferred",
              requestId: progressRequestId,
              fetchType: "bundle",
              backendStatus: "running",
              detachReason: "waiting",
              continuationOwner: "recovery",
            },
            outputsByStep,
          });
          applySequenceRunEvent({
            type: "sequence.step.waiting",
            sequenceRunId: state.sequenceRunId,
            stepIndex: index,
            requestId: progressRequestId,
            result: recoveryResult,
          });
          args.onProgress?.({
            type: "sequence-step-deferred",
            requestId: progressRequestId,
            backendStatus: "running",
            detachReason: "waiting",
            error: acpRecord.error || message,
            ...stepProgressContext,
          });
          return recoveryResult;
        }
      }
      if (
        normalizeString(args.backend.type) === DEFAULT_BACKEND_TYPE &&
        progressRequestId &&
        !isNonRecoverableSkillRunnerFailure(error)
      ) {
        const observerFailureResult = buildSequenceDeferredResult({
          state,
          step,
          stepIndex: index,
          requestId: progressRequestId,
          stepResult: {
            status: "deferred",
            requestId: progressRequestId,
            fetchType: "bundle",
            backendStatus: "running",
            detachReason: "observer_failure",
            continuationOwner: "recovery",
          },
          outputsByStep,
        });
        applySequenceRunEvent({
          type: "sequence.step.waiting",
          sequenceRunId: state.sequenceRunId,
          stepIndex: index,
          requestId: progressRequestId,
          result: observerFailureResult,
        });
        args.onProgress?.({
          type: "sequence-step-deferred",
          requestId: progressRequestId,
          backendStatus: "running",
          detachReason: "observer_failure",
          error: message,
          ...stepProgressContext,
        });
        return observerFailureResult;
      }
      applySequenceRunEvent({
        type: "sequence.step.terminal",
        sequenceRunId: state.sequenceRunId,
        stepIndex: index,
        requestId: progressRequestId,
        status: "failed",
        error: message,
      });
      args.onProgress?.({
        type: "sequence-step-failed",
        requestId: progressRequestId,
        error: message,
        ...stepProgressContext,
      });
      throw error;
    }
    const resultRequestId =
      normalizeString(stepResult.requestId) || progressRequestId;
    if (stepResult.status === "deferred") {
      const sequenceDeferredResult = buildSequenceDeferredResult({
        state,
        step,
        stepIndex: index,
        requestId: resultRequestId,
        stepResult,
        outputsByStep,
      });
      applySequenceRunEvent({
        type: "sequence.step.waiting",
        sequenceRunId: state.sequenceRunId,
        stepIndex: index,
        requestId: resultRequestId,
        result: sequenceDeferredResult,
      });
      args.onProgress?.({
        type: "sequence-step-deferred",
        requestId: resultRequestId,
        backendStatus: stepResult.backendStatus,
        ...stepProgressContext,
      });
      const resumed = await args.lifecycle?.waitForOutcome?.(resultRequestId);
      if (!resumed || resumed.status === "deferred")
        return sequenceDeferredResult;
      stepResult = resumed;
      applySequenceRunEvent({
        type: "sequence.run.continuing",
        sequenceRunId: args.state.sequenceRunId,
      });
    }
    if (stepResult.status !== "succeeded") {
      const terminalError =
        stepResult.status === "failed"
          ? stepResult.error || `sequence step '${step.id}' failed`
          : `sequence step '${step.id}' canceled`;
      const pause = pauseFailedSequenceWorkspaceStep({
        sequenceState: state,
        stepResult,
        stepIndex: index,
      });
      if (pause) return pause;
      applySequenceRunEvent({
        type: "sequence.step.terminal",
        sequenceRunId: state.sequenceRunId,
        stepIndex: index,
        requestId: resultRequestId,
        status: stepResult.status === "canceled" ? "canceled" : "failed",
        error: terminalError,
      });
      await args.lifecycle?.settleUnsuccessfulStep?.(resultRequestId);
      args.onProgress?.({
        type:
          stepResult.status === "canceled"
            ? "sequence-step-canceled"
            : "sequence-step-failed",
        requestId: resultRequestId,
        error: stepResult.status === "failed" ? terminalError : undefined,
        backendStatus: stepResult.backendStatus,
        ...stepProgressContext,
      });
      throw new Error(
        `skillrunner.sequence.v1 step '${step.id}' did not succeed; status=${String(stepResult.status || "unknown")}`,
      );
    }
    const output = resolveStepOutput(stepResult);
    outputsByStep.set(step.id, {
      stepId: step.id,
      requestId: stepResult.requestId,
      output,
      result: stepResult,
    });
    applySequenceRunEvent({
      type: "sequence.step.succeeded",
      sequenceRunId: state.sequenceRunId,
      stepIndex: index,
      requestId: stepResult.requestId,
      output,
      result: stepResult,
      backendStatus: resolveBackendTerminalStatus(stepResult),
    });
    state = getSequenceRunState(state.sequenceRunId) || state;
    await args.onSequenceStepSucceeded?.({
      state,
      step,
      stepIndex: index,
      requestId: stepResult.requestId,
      stepResult,
      output,
    });
    args.onProgress?.({
      type: "sequence-step-succeeded",
      requestId: stepResult.requestId,
      backendStatus: stepResult.backendStatus,
      ...stepProgressContext,
    });
    const terminalResult = await advanceSuccessfulSequenceStep({
      state,
      step,
      stepIndex: index,
      stepRequest,
      stepResult,
      output,
      outputsByStep,
      backend: args.backend,
      appendRuntimeLog: args.appendRuntimeLog,
      applySequenceStepResult: args.applySequenceStepResult,
      lifecycle: args.lifecycle,
    });
    if (terminalResult) {
      return terminalResult;
    }
    previousStepId = step.id;
    workspaceRequestId =
      normalizeString(stepResult.requestId) || workspaceRequestId;
  }
  applySequenceRunEvent({
    type: "sequence.run.terminal",
    sequenceRunId: state.sequenceRunId,
    status: "failed",
    error: `skillrunner.sequence.v1 final step '${state.request.final_step_id}' did not run`,
  });
  throw new Error(
    `skillrunner.sequence.v1 final step '${state.request.final_step_id}' did not run`,
  );
}

export async function executeSkillRunnerSequence(args: {
  request: SkillRunnerSequenceRequestV1;
  hostApi?: SequenceHostApi;
  backend: BackendInstance;
  providerOptions?: Record<string, unknown>;
  skillDisplayById?: SkillRunnerSkillDisplayById;
  workflowId: string;
  workflowLabel?: string;
  workflowRunId: string;
  jobId: string;
  submissionId?: string;
  submissionUnitId?: string;
  executeWithProvider: ExecuteWithProvider;
  applySequenceStepResult?: ApplySequenceStepResult;
  appendRuntimeLog: typeof appendRuntimeLog;
  onProgress?: (event: ProviderProgressEvent) => void;
  onSequenceStepSucceeded?: SequenceStepSucceededObserver;
  lifecycle?: SequenceStepLifecycleAdapter;
  parentWorkflowRunId?: string;
  semanticTraceContext?: ProviderOrchestrationContext["semanticTraceContext"];
}) {
  const sourceBindings = await resolveSequenceAttachmentBindings({
    request: args.request,
    hostApi: args.hostApi,
  });
  const durableRequest = projectSequenceRequestForDurability(
    args.request,
    sourceBindings,
  );
  const state = initializeSequenceRunState({
    request: durableRequest,
    backend: args.backend,
    providerOptions: args.providerOptions,
    workflowId: args.workflowId,
    workflowLabel: args.workflowLabel,
    workflowRunId: args.workflowRunId,
    jobId: args.jobId,
    skillDisplayById: args.skillDisplayById,
  });
  const executionArgs: Parameters<typeof executeSequenceFromState>[0] = {
    state,
    startIndex: 0,
    backend: args.backend,
    hostApi: args.hostApi,
    providerOptions: args.providerOptions,
    executeWithProvider: args.executeWithProvider,
    applySequenceStepResult: args.applySequenceStepResult,
    appendRuntimeLog: args.appendRuntimeLog,
    onProgress: args.onProgress,
    onSequenceStepSucceeded: args.onSequenceStepSucceeded,
    lifecycle: args.lifecycle,
    submissionId: args.submissionId,
    submissionUnitId: args.submissionUnitId,
  };
  if (
    __acp_runtime_semantic_trace_recorder_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    args.semanticTraceContext
  ) {
    executionArgs.parentWorkflowRunId = args.parentWorkflowRunId;
    executionArgs.semanticTraceContext = args.semanticTraceContext;
  }
  const execution = executeSequenceFromState(executionArgs);
  if (state.backendType !== BUILTIN_PI_BACKEND_TYPE) return execution;
  return execution.catch((error) => {
    applySequenceRunEvent({
      type: "sequence.run.terminal",
      sequenceRunId: state.sequenceRunId,
      status: "failed",
      error: stringifyUnknownError(error),
    });
    throw error;
  });
}

async function continueSequenceFromIndex(args: {
  sequenceRunId: string;
  startIndex: number;
  backend: BackendInstance;
  hostApi?: SequenceHostApi;
  providerOptions?: Record<string, unknown>;
  executeWithProvider: ExecuteWithProvider;
  applySequenceStepResult?: ApplySequenceStepResult;
  appendRuntimeLog: typeof appendRuntimeLog;
  onProgress?: (event: ProviderProgressEvent) => void;
  onSequenceStepSucceeded?: SequenceStepSucceededObserver;
  lifecycle?: SequenceStepLifecycleAdapter;
  parentWorkflowRunId?: string;
  semanticTraceContext?: ProviderOrchestrationContext["semanticTraceContext"];
  submissionId?: string;
  submissionUnitId?: string;
  prepareWorkflowExecution?: AcceptCompletedSequenceStepArgs["prepareWorkflowExecution"];
}) {
  let state = getSequenceRunState(args.sequenceRunId);
  if (!state) {
    throw new Error(`sequence run state not found: ${args.sequenceRunId}`);
  }
  if (state.status === "completed") {
    return buildTerminalSequenceResultFromState(state);
  }
  if (state.status === "failed" || state.status === "canceled") {
    throw new Error(
      `sequence run is already terminal: sequenceRunId=${state.sequenceRunId}; status=${state.status}`,
    );
  }
  applySequenceRunEvent({
    type: "sequence.run.continuing",
    sequenceRunId: args.sequenceRunId,
  });
  state = getSequenceRunState(args.sequenceRunId) || state;
  const executionArgs: Parameters<typeof executeSequenceFromState>[0] = {
    state,
    startIndex: args.startIndex,
    backend: args.backend,
    hostApi: args.hostApi,
    providerOptions: args.providerOptions || state.providerOptions,
    executeWithProvider: args.executeWithProvider,
    applySequenceStepResult: args.applySequenceStepResult,
    appendRuntimeLog: args.appendRuntimeLog,
    onProgress: args.onProgress,
    onSequenceStepSucceeded: args.onSequenceStepSucceeded,
    lifecycle: args.lifecycle,
    submissionId: args.submissionId,
    submissionUnitId: args.submissionUnitId,
    prepareWorkflowExecution: args.prepareWorkflowExecution,
  };
  if (
    __acp_runtime_semantic_trace_recorder_enabled__ &&
    (typeof __debug_mode__ === "undefined"
      ? isDebugModeEnabled()
      : __debug_mode__) &&
    args.semanticTraceContext
  ) {
    executionArgs.parentWorkflowRunId = args.parentWorkflowRunId;
    executionArgs.semanticTraceContext = args.semanticTraceContext;
  }
  return executeSequenceFromState(executionArgs);
}
