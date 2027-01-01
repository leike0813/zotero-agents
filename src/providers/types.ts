import type { BackendInstance } from "../backends/types";
import type { ProviderExecutionResult } from "./contracts";
import type { AcpRuntimeSemanticTraceContext } from "../modules/acp/diagnostics/acpRuntimeSemanticTraceRecorder";

export type ProviderProgressEventRequestCreated = {
  type: "request-created";
  requestId: string;
};

export type ProviderProgressEventRequestCreating = {
  type: "request-creating";
};

export type ProviderProgressEventRequestUploading = {
  type: "request-uploading";
  requestId: string;
};

export type ProviderProgressEventRequestReady = {
  type: "request-ready";
  requestId: string;
};

export type ProviderProgressEventSequenceStep = {
  type:
    | "sequence-step-started"
    | "sequence-step-succeeded"
    | "sequence-step-deferred"
    | "sequence-step-failed"
    | "sequence-step-canceled"
    | string;
  requestId?: string;
  sequenceStepId: string;
  sequenceStepIndex?: number;
  sequenceStepSkillId?: string;
  sequenceStepSkillName?: string;
  sequenceStepTaskName?: string;
  sequenceJobId?: string;
  workflowRunId?: string;
  sequenceStepRequest?: unknown;
  [key: string]: unknown;
};

export type ProviderProgressEvent =
  | ProviderProgressEventRequestCreating
  | ProviderProgressEventRequestCreated
  | ProviderProgressEventRequestUploading
  | ProviderProgressEventRequestReady
  | ProviderProgressEventSequenceStep
  | {
      type: string;
      [key: string]: unknown;
    };

export type ProviderOrchestrationContext = {
  prepareWorkflowExecution?: (requestId: string) => Promise<string>;
  requireSkillRunnerWorkflowDelivery?: boolean;
  /** Workflow execution ceiling; a builtin-pi run may only lower its active budget. */
  executionBudgetMs?: number;
  workflowId?: string;
  workflowLabel?: string;
  workflowRunId?: string;
  parentWorkflowRunId?: string;
  semanticTraceContext?: AcpRuntimeSemanticTraceContext;
  jobId?: string;
  submissionId?: string;
  submissionUnitId?: string;
  sequenceStepId?: string;
  sequenceStepIndex?: number;
  skillId?: string;
  sequenceWorkspaceMode?: "new" | "reuse";
  finalStepId?: string;
  /**
   * Original Workflow reservation identity of a recovered builtin-pi run, so
   * the Pi owner can rejoin its existing submission slot instead of opening a
   * second pool. Scalars only; the queue stays authoritative for the slot.
   */
  workflowSubmissionId?: string;
  workflowSubmissionUnitId?: string;
};

export type ProviderSupportsArgs = {
  requestKind: string;
  backend: BackendInstance;
};

export type ProviderExecuteArgs = {
  /** Host admission from the workflow manifest, outside the provider request. */
  workflowAcquisition?: true;
  workflowHostAccessRequired?: boolean;
  requestKind: string;
  request: unknown;
  backend: BackendInstance;
  providerOptions?: Record<string, unknown>;
  onProgress?: (event: ProviderProgressEvent) => void;
  orchestrationContext?: ProviderOrchestrationContext;
};

export type ProviderRuntimeOptionType = "string" | "number" | "boolean";

export type ProviderRuntimeOptionSchemaEntry = {
  type: ProviderRuntimeOptionType;
  retention?: "workflow" | "backend";
  title?: string;
  description?: string;
  placeholder?: string;
  default?: unknown;
  enum?: string[];
  disabled?: boolean;
};

export type ProviderRuntimeOptionSchema = Record<
  string,
  ProviderRuntimeOptionSchemaEntry
>;

export type Provider = {
  id: string;
  requiresBackendProfile?: boolean;
  supports: (args: ProviderSupportsArgs) => boolean;
  execute: (args: ProviderExecuteArgs) => Promise<ProviderExecutionResult>;
  getRuntimeOptionSchema?: () => ProviderRuntimeOptionSchema;
  getRuntimeOptionEnumValues?: (args: {
    key: string;
    options: Record<string, unknown>;
    backend?: BackendInstance;
  }) => string[];
  normalizeRuntimeOptions?: (
    options: unknown,
    backend?: BackendInstance,
  ) => Record<string, unknown>;
};
