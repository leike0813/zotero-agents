import { WORKSPACE_AUDIT_ROOTS } from "../../runtimeTreeManifest";
import { digestWorkflowJson } from "../../workflowExecution/managedSubmissionBundle";
import type { LoadedWorkflow } from "../../../workflows/types";
import {
  loadResolvedAcpSkillJson,
  resolveAcpSkillSchemaAsset,
  validateSkillSchemaInstance,
} from "../../acp/skillRun/acpSkillSchemaAssets";
import {
  scanPluginSkillRegistry,
  type PluginSkillRegistrySnapshot,
} from "../../workflow/catalog/pluginSkillRegistry";
import {
  readRuntimeTextFile,
  scanRuntimeTree,
  RUNTIME_TREE_POLICIES,
} from "../../runtimePersistence";
import {
  inspectRuntimeFileSource,
  digestRuntimeFileSource,
} from "../../runtimeFileTransfer";
import { collectOutputBundleArtifactPaths } from "../../workflowExecution/artifactManifest";
import type { BundleReader } from "../../workflowExecution/bundleIO";
import {
  managedWorkflowExecutionAssignment,
  type HostBridgeAgentRunPreparedRequest,
} from "./hostBridgeWorkflowAgentRunStore";
import { WORKFLOW_INPUT_MATERIALIZATION_BYTES } from "./hostBridgeWorkflowResources";

export type BoundInputFile = {
  size: number;
  agentRequestId?: string;
  sourcePath: string;
  bundlePath: string;
  sha256: string;
};
export type WorkflowExecutionBinding = {
  workflowId: string;
  stepId: string;
  definition: string;
  requestDigest: string;
  inputs: Array<{ path: string; sha256: string }>;
  skills: Array<{ id: string; checksum?: string }>;
  resultSkill?: string;
  outputSchema?: Record<string, unknown>;
  expectedArtifacts: string[];
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Workflows supplied in memory can be recovered only while their loaded apply function is still available.
const transientDefinitions = new WeakMap<
  LoadedWorkflow["hooks"]["applyResult"],
  string
>();
function definitionId(workflow: LoadedWorkflow) {
  if (workflow.contentDigest) return workflow.contentDigest;
  const hook = workflow.hooks.applyResult;
  let id = transientDefinitions.get(hook);
  if (!id) {
    id =
      "loaded-" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2);
    transientDefinitions.set(hook, id);
  }
  return id;
}

export async function bindWorkflowInputFiles(
  files: Array<{
    sourcePath: string;
    bundlePath: string;
    agentRequestId?: string;
  }>,
) {
  const bound: BoundInputFile[] = [];
  let total = 0;
  for (const file of files) {
    try {
      const source = await inspectRuntimeFileSource(file.sourcePath);
      total += source.size;
      if (total > WORKFLOW_INPUT_MATERIALIZATION_BYTES)
        throw Object.assign(
          new Error("Assigned inputs exceed the materialization budget"),
          { code: "workflow_resource_mismatch" },
        );
      const { sha256, bytesRead } = await digestRuntimeFileSource(source);
      if (bytesRead !== source.size)
        throw new Error("Assigned input changed during verification");
      bound.push({ ...file, sha256, size: source.size });
    } catch (cause) {
      if ((cause as { code?: string })?.code === "workflow_resource_mismatch")
        throw cause;
      throw Object.assign(
        new Error("Assigned workflow input is unavailable", { cause }),
        { code: "unavailable" },
      );
    }
  }
  return bound;
}

export async function buildWorkflowExecutionBinding(
  workflow: LoadedWorkflow,
  prepared: HostBridgeAgentRunPreparedRequest,
  files: BoundInputFile[] = [],
  registry?: PluginSkillRegistrySnapshot,
): Promise<WorkflowExecutionBinding> {
  const managed = managedWorkflowExecutionAssignment(prepared);
  const request = record(prepared.request);
  const steps = Array.isArray(request.steps) ? request.steps.map(record) : [];
  const finalId =
    request.final_step_id ?? workflow.manifest.result?.final_step_id;
  const final = finalId
    ? steps.find((step) => step.id === finalId)
    : steps[steps.length - 1];
  const resultSkill =
    typeof final?.skill_id === "string" ? final.skill_id : prepared.skillId;
  const ids = Array.from(
    new Set(
      [...steps.map((step) => step.skill_id), resultSkill].filter(
        (id): id is string => typeof id === "string" && !!id,
      ),
    ),
  );
  const catalog = ids.length
    ? (registry ?? (await scanPluginSkillRegistry()))
    : undefined;
  const skill = resultSkill && catalog?.entriesById[resultSkill];
  let outputSchema: Record<string, unknown> | undefined;
  if (skill) {
    const runnerJson = JSON.parse(
      await readRuntimeTextFile(skill.runnerJsonPath),
    );
    outputSchema = await loadResolvedAcpSkillJson(
      await resolveAcpSkillSchemaAsset({
        skillDir: skill.sourceDir,
        runnerJson,
        schemaKey: "output",
      }),
    );
  }
  return {
    workflowId: workflow.manifest.id,
    stepId:
      managed?.stepId ??
      (typeof final?.id === "string" ? final.id : prepared.agentRequestId),
    definition: await digestWorkflowJson([
      workflow.packageId,
      definitionId(workflow),
      workflow.manifest,
    ]),
    requestDigest: await digestWorkflowJson(prepared.request),
    inputs: files
      .filter(
        (file) =>
          !file.agentRequestId ||
          file.agentRequestId === prepared.agentRequestId,
      )
      .map((file) => ({
        path: file.bundlePath,
        sha256: file.sha256,
      })),
    skills: ids.map((id) => ({
      id,
      checksum: catalog?.entriesById[id]?.checksum,
    })),
    resultSkill,
    outputSchema,
    expectedArtifacts:
      managed?.effect === "step-output"
        ? []
        : (workflow.manifest.result?.expects?.artifacts ?? []),
  };
}

export async function validateWorkflowSubmissionResult(
  binding: WorkflowExecutionBinding,
  result: unknown,
  reader: BundleReader,
) {
  if (
    binding.skills.some((skill) => !skill.checksum) ||
    (binding.resultSkill && !binding.outputSchema)
  ) {
    throw Object.assign(
      new Error("The assigned Skill or result contract is unavailable"),
      { code: "unavailable" },
    );
  }
  const invalid = (message: string) =>
    Object.assign(new Error(message), { code: "invalid_bundle" });
  const raw = record(result);
  const { artifacts, ...business } = raw;
  if (
    artifacts !== undefined &&
    (!Array.isArray(artifacts) ||
      !artifacts.every((path) => typeof path === "string"))
  )
    throw invalid("Invalid bundle artifact list");
  const paths = new Set<string>([
    ...(artifacts ?? []),
    ...binding.expectedArtifacts,
  ]);
  if (binding.outputSchema) {
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw invalid("The Skill requires an object result");
    const errors = validateSkillSchemaInstance({
      schema: binding.outputSchema,
      payload: business,
      prefix: "result",
    });
    if (errors.length) throw invalid(errors.join("; "));
    const fields = await collectOutputBundleArtifactPaths({
      outputSchema: binding.outputSchema,
      output: business,
      readArtifactText: reader.readText.bind(reader),
    });
    if (!fields.ok)
      throw invalid(fields.diagnostics.map((d) => d.message).join("; "));
    fields.paths.forEach((path) => paths.add(path));
  }
  if (!paths.size) return;
  const dir = await reader.getExtractedDir?.();
  if (!dir) throw invalid("Managed bundle entries unavailable");
  // Sealed submissions can declare artifacts under result/, unlike workspace fallback scans.
  const tree = await scanRuntimeTree(dir, {
    ...RUNTIME_TREE_POLICIES["agent-run-bundle"],
    excludedRootDirectories: WORKSPACE_AUDIT_ROOTS,
  });
  if (tree.issues.length) throw invalid("Incomplete managed bundle");
  const files = new Set(
    tree.entries
      .filter((entry) => entry.kind === "file")
      .map((entry) => entry.relativePath),
  );
  for (const path of paths)
    if (!files.has(path))
      throw invalid("Missing or invalid declared artifact: " + path);
}
