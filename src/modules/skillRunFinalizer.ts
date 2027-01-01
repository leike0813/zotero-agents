import { sha256PrefixedHex } from "../utils/sha256";
import { readRuntimeTextFileStrict } from "./runtimePersistence";
import { validateAcpSkillFinalPayload } from "./acp/skillRun/acpSkillOutputValidator";
import { writeAcpSkillRunnerResultEnvelope } from "./acp/skillRun/acpSkillOutputConvergence";
import type { PreparedSkillRun } from "./skillRunPreparation";
import {
  collectOutputArtifactFields,
  workspaceManifestCopy,
} from "./workflowExecution/artifactManifest";

// Backend-neutral Skill Run finalizer (issue #21 resolution). It is the single
// trust seam for output Schema validation, result ownership and the sanitized
// execution receipt. The real Skill output travels on the ProviderExecutionResult
// output channel; the receipt never copies it and never carries local paths,
// provider raw responses, transcript/assistant text, tool args or apply state.

export const SKILL_RUN_RESPONSE_SCHEMA = "zotero-agents.skill-run-response.v1";
export const SKILL_RUN_PROTOCOL_VERSION = "v1" as const;

export type SkillRunResponseStatus =
  | "succeeded"
  | "deferred"
  | "failed"
  | "canceled";

export type SkillRunFailurePhase =
  | "prepare"
  | "dispatch"
  | "execute"
  | "finalize"
  | "continuation"
  | "recovery";

export type SkillRunFailureCategory =
  | "contract"
  | "configuration"
  | "authorization"
  | "capability"
  | "transport"
  | "execution"
  | "output_validation"
  | "resource_limit"
  | "state_unknown"
  | "recovery_required";

export type SkillRunRetryability =
  | "none"
  | "reconcile_same_request"
  | "after_user_action"
  | "new_attempt";

export type SkillRunReceiptError = {
  phase: SkillRunFailurePhase;
  category: SkillRunFailureCategory;
  code: string;
  retryability: SkillRunRetryability;
  message?: string;
};

// Sanitized execution receipt. It intentionally carries only stable identity,
// status, fetch type, an opaque result reference and redacted provenance.
export type SkillRunResponseEnvelope = {
  schema: typeof SKILL_RUN_RESPONSE_SCHEMA;
  status: SkillRunResponseStatus;
  requestId: string;
  backend: { id: string; type: string };
  fetchType: "bundle" | "result";
  result: {
    resolution: "workflow-result-context";
    digest?: string;
    artifactCount: number;
  };
  provenance: {
    protocolVersion: string;
    preparedSnapshotDigest?: string;
    skillId?: string;
    repairRounds?: number;
  };
  error?: SkillRunReceiptError;
};

export type SkillRunSubmissionValidation = {
  manifestCopies?: ReadonlyMap<string, string>;
  ok: boolean;
  artifactFailure?: string;
  resultJson?: Record<string, unknown>;
  errors: string[];
  schemaPath?: string;
  artifactRefs: string[];
};

export type SkillRunFinalizationResult =
  | {
      ok: true;
      resultJson: Record<string, unknown>;
      resultJsonPath: string;
      workspaceDir: string;
      resultDigest: string;
      artifacts: string[];
      manifestCopies?: ReadonlyMap<string, string>;
      responseJson: SkillRunResponseEnvelope;
      schemaPath?: string;
    }
  | {
      ok: false;
      errors: string[];
      schemaPath?: string;
      artifactRefs: string[];
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function sanitizeArtifactRefs(refs: string[]): string[] {
  return refs
    .map((ref) =>
      String(ref || "")
        .replace(/\\/g, "/")
        .trim(),
    )
    .filter((ref) => ref && !ref.startsWith("/") && !/^[A-Za-z]:\//.test(ref))
    .sort();
}

async function digestOf(value: unknown): Promise<string> {
  return (
    (await sha256PrefixedHex(
      new TextEncoder().encode(JSON.stringify(value)),
    )) || ""
  );
}

// Early submit validation for the Built-in Pi runtime. Pi rejects a candidate
// payload before its own sealing while sharing the exact ACP output contract,
// so validation rules and stable codes keep one source of truth.
export async function validateSkillRunSubmission(args: {
  allowAbsolutePaths?: boolean;
  payload: unknown;
  runnerJson?: Record<string, unknown>;
  primarySkillDir?: string;
  workspaceDir?: string;
  outputSchema?: unknown;
  outputSchemaPath?: string;
  resolveArtifactFile?: (path: string) => Promise<string>;
  readArtifactText?: (path: string) => Promise<string> | string;
  /** When given, all contract inputs come from the frozen snapshot. */
  prepared?: PreparedSkillRun;
}): Promise<SkillRunSubmissionValidation> {
  const prepared = args.prepared;
  const frozenSchema = prepared?.schemas.output;
  // A snapshot is the authority for the dynamic output Schema on both the early
  // and final paths: when a Prepared Skill Run is supplied without one, fail
  // closed instead of re-discovering a possibly newer Schema from disk.
  if (
    prepared &&
    !frozenSchema?.document &&
    typeof args.outputSchema === "undefined"
  ) {
    return {
      ok: false,
      errors: ["output schema is missing from the prepared skill run snapshot"],
      artifactRefs: [],
    };
  }
  const resolveFile = args.resolveArtifactFile;
  const workspaceDir = prepared?.workspace.workspaceDir || args.workspaceDir;
  const outputSchema = frozenSchema?.document ?? args.outputSchema;
  const copies = new Map<string, string>();
  const localManifests =
    args.allowAbsolutePaths === false && resolveFile && workspaceDir
      ? collectOutputArtifactFields(outputSchema).map(
          (field) => field.managedManifestPath,
        )
      : [];
  const validation = await validateAcpSkillFinalPayload({
    allowAbsolutePaths: args.allowAbsolutePaths,
    payload: args.payload,
    runnerJson: prepared?.runnerJson || args.runnerJson || {},
    primarySkillDir: prepared?.primarySkillDir || args.primarySkillDir || "",
    workspaceDir,
    outputSchema,
    outputSchemaPath: frozenSchema?.path ?? args.outputSchemaPath,
    readArtifactText: resolveFile
      ? async (path) => {
          const text = await readRuntimeTextFileStrict(await resolveFile(path));
          if (!workspaceDir || !localManifests.includes(path)) return text;
          const copy = workspaceManifestCopy(text, workspaceDir);
          copies.set(path, copy);
          return copy;
        }
      : args.readArtifactText,
  });
  const artifactRefs = sanitizeArtifactRefs(validation.artifactPaths || []);
  if (!validation.ok || !isRecord(validation.resultJson)) {
    return {
      ok: false,
      errors: validation.errors,
      ...(validation.artifactFailure
        ? { artifactFailure: validation.artifactFailure }
        : {}),
      ...(validation.schemaPath ? { schemaPath: validation.schemaPath } : {}),
      artifactRefs,
    };
  }
  // Check original paths, including absolute references omitted from receipts.
  if (resolveFile) {
    try {
      for (const path of validation.artifactPaths ?? [])
        await resolveFile(path);
    } catch {
      return {
        ok: false,
        artifactFailure: "artifact_unavailable",
        errors: ["Referenced artifact is not a public workspace file."],
        artifactRefs: [],
      };
    }
  }
  return {
    ok: true,
    resultJson: { ...validation.resultJson },
    ...(copies.size ? { manifestCopies: copies } : {}),
    errors: [],
    ...(validation.schemaPath ? { schemaPath: validation.schemaPath } : {}),
    artifactRefs,
  };
}

// Versioned execution receipt for any terminal status. Failed receipts carry
// the stable error object; the receipt never mirrors the Skill output.
export function buildSkillRunResponseEnvelope(args: {
  status: SkillRunResponseStatus;
  requestId: string;
  backend: { id: string; type: string };
  fetchType?: "bundle" | "result";
  resultDigest?: string;
  artifactCount?: number;
  preparedSnapshotDigest?: string;
  skillId?: string;
  repairRounds?: number;
  error?: SkillRunReceiptError;
}): SkillRunResponseEnvelope {
  return {
    schema: SKILL_RUN_RESPONSE_SCHEMA,
    status: args.status,
    requestId: args.requestId,
    backend: { id: args.backend.id, type: args.backend.type },
    fetchType: args.fetchType ?? "result",
    result: {
      resolution: "workflow-result-context",
      ...(args.resultDigest ? { digest: args.resultDigest } : {}),
      artifactCount: Math.max(
        0,
        Math.floor(Number(args.artifactCount || 0) || 0),
      ),
    },
    provenance: {
      protocolVersion: SKILL_RUN_PROTOCOL_VERSION,
      ...(args.preparedSnapshotDigest
        ? { preparedSnapshotDigest: args.preparedSnapshotDigest }
        : {}),
      ...(args.skillId ? { skillId: args.skillId } : {}),
      ...(typeof args.repairRounds === "number"
        ? { repairRounds: args.repairRounds }
        : {}),
    },
    ...(args.error ? { error: { ...args.error } } : {}),
  };
}

export async function finalizeSkillRun(args: {
  allowAbsolutePaths?: boolean;
  prepared: PreparedSkillRun;
  payload: unknown;
  backend: { id: string; type: string };
  fetchType?: "bundle" | "result";
  repairRounds?: number;
  resolveArtifactFile?: (path: string) => Promise<string>;
  readArtifactText?: (path: string) => Promise<string> | string;
}): Promise<SkillRunFinalizationResult> {
  const { prepared } = args;
  const validation = await validateSkillRunSubmission({
    allowAbsolutePaths: args.allowAbsolutePaths,
    payload: args.payload,
    prepared,
    resolveArtifactFile: args.resolveArtifactFile,
    readArtifactText: args.readArtifactText,
  });
  if (!validation.ok || !validation.resultJson) {
    return {
      ok: false,
      errors: validation.errors,
      ...(validation.schemaPath ? { schemaPath: validation.schemaPath } : {}),
      artifactRefs: validation.artifactRefs,
    };
  }
  const resultJsonPath = prepared.workspace.resultJsonPath;
  await writeAcpSkillRunnerResultEnvelope({
    resultJsonPath,
    resultJson: validation.resultJson,
  });
  const resultDigest = await digestOf(validation.resultJson);
  return {
    ok: true,
    resultJson: validation.resultJson,
    resultJsonPath,
    workspaceDir: prepared.workspace.workspaceDir,
    resultDigest,
    artifacts: validation.artifactRefs,
    ...(validation.manifestCopies
      ? { manifestCopies: validation.manifestCopies }
      : {}),
    ...(validation.schemaPath ? { schemaPath: validation.schemaPath } : {}),
    responseJson: buildSkillRunResponseEnvelope({
      status: "succeeded",
      requestId: prepared.requestId,
      backend: args.backend,
      fetchType: args.fetchType ?? "result",
      resultDigest,
      artifactCount: validation.artifactRefs.length,
      preparedSnapshotDigest: prepared.provenance.snapshotDigest,
      skillId: prepared.skillId,
      repairRounds: args.repairRounds,
    }),
  };
}
