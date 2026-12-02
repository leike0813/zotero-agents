import type { BackendInstance } from "../../../backends/types";
import { joinPath } from "../../../utils/path";
import type { AcpAgentFamily } from "./acpAgentFamilyResolver";
import type { AcpSharedSkillCatalog } from "./acpSharedSkillCatalog";
import {
  ACP_SKILL_PATCH_TEMPLATES_BY_MODULE,
  loadAcpSkillPatchTemplate,
  renderAcpSkillPatchTemplate,
} from "./acpSkillPatchTemplates";
import type { AcpSkillRunnerWorkspace } from "./acpSkillRunnerWorkspace";
import { writeRuntimeTextFile } from "../../runtimePersistence";

export function workflowExecutionInstructions(executionRef: string) {
  return [
    "Call workflow_execution_acquire with executionRef " +
      JSON.stringify(executionRef) +
      " before starting the assigned Skill.",
    "Use its bound inputs, parameters, output schema and file channel. Submit business JSON with workflow_execution_submit_result. For artifacts, upload the complete bundle and submit its managed file handle.",
    "If submission is interrupted, call workflow_execution_get_submission on the same reference. Follow the receipt nextAction. Complete only on succeeded, revise only when authorized, and report execution failures with workflow_execution_report_failure.",
    "The Host receipt confirms delivery. In interactive mode, to request user input return __SKILL_DONE__ false with a message and ui_hints object.",
  ].join("\n");
}

type RunPromptContext = {
  workflowExecutionRef?: string;
  skillId: string;
  workspace: AcpSkillRunnerWorkspace;
  backend: BackendInstance;
  agentFamily: AcpAgentFamily;
  proxySkillRoots: string[];
  requestedSkillProxyPath?: string;
  sharedSkillCatalogPath: string;
  sharedSkillCatalog: AcpSharedSkillCatalog;
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function toPortablePath(path: string) {
  return normalizeString(path).replace(/\\/g, "/");
}

function resolveEngineWorkspaceDir(family: AcpAgentFamily) {
  if (family === "claude-code") {
    return "./.claude";
  }
  if (family === "gemini-cli") {
    return "./.gemini";
  }
  if (family === "qwen-code") {
    return "./.qwen";
  }
  if (family === "kilo") {
    return "./.kilo";
  }
  if (family === "codex") {
    return "./.codex";
  }
  return "./.agents";
}

function resolveEngineSkillsDir(family: AcpAgentFamily) {
  const workspaceDir = resolveEngineWorkspaceDir(family);
  return `${workspaceDir}/skills`;
}

function resolveInstructionFilename(family: AcpAgentFamily) {
  if (family === "hermes") {
    return "HERMES.md";
  }
  if (family === "claude-code") {
    return "CLAUDE.md";
  }
  if (family === "gemini-cli") {
    return "GEMINI.md";
  }
  return "AGENTS.md";
}

function renderHermesSkillList(context: RunPromptContext) {
  if (context.agentFamily !== "hermes") {
    return "";
  }
  const requested = context.sharedSkillCatalog.entriesById[context.skillId];
  const lines = [
    "",
    "## Hermes Agent Skills",
    "",
    "Hermes does not consume run-local project skill roots for this ACP Skills run.",
    "应按下方列表调用可用 Agent Skills。",
    "",
    "Current skill to execute:",
    `- ID: ${context.skillId}`,
    `- Description: ${requested?.description || ""}`,
    `- Catalog skill root: ${toPortablePath(
      requested?.catalogSkillRoot || "(unavailable)",
    )}`,
    `- SKILL.md: ${toPortablePath(requested?.skillMdPath || "(unavailable)")}`,
    "",
    "Available Agent Skills:",
  ];
  for (const entry of context.sharedSkillCatalog.entries) {
    lines.push(
      `- ID: ${entry.skillId}`,
      `  Description: ${entry.description || ""}`,
      `  Catalog skill root: ${toPortablePath(entry.catalogSkillRoot)}`,
      `  SKILL.md: ${toPortablePath(entry.skillMdPath)}`,
    );
  }
  return lines.join("\n");
}

function resolveSkillInvokeLine(family: AcpAgentFamily, skillId: string) {
  if (family === "claude-code") {
    return `/${skillId}`;
  }
  if (family === "gemini-cli") {
    return `/${skillId} invoke`;
  }
  if (family === "codex") {
    return `$${skillId}`;
  }
  return `Invoke skill named ${skillId}`;
}

function renderKeyValueLines(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "- (none)";
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) {
    return "- (none)";
  }
  return entries
    .map(
      ([key, val]) =>
        `- ${key}: ${typeof val === "string" ? val : JSON.stringify(val)}`,
    )
    .join("\n");
}

function resolvePromptInputAndParameter(request: unknown) {
  const payload =
    request && typeof request === "object" && !Array.isArray(request)
      ? (request as Record<string, unknown>)
      : {};
  const parameter =
    payload.parameter &&
    typeof payload.parameter === "object" &&
    !Array.isArray(payload.parameter)
      ? (payload.parameter as Record<string, unknown>)
      : {};
  return {
    input: payload.input || {},
    parameter,
  };
}

function resolveSkillRunnerEngineId(family: AcpAgentFamily) {
  if (family === "claude-code") {
    return "claude";
  }
  if (family === "gemini-cli") {
    return "gemini";
  }
  if (family === "qwen-code") {
    return "qwen";
  }
  if (family === "kilo") {
    return "kilo";
  }
  return family;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function resolveRunnerEntrypointPrompt(args: {
  runnerJson?: Record<string, unknown>;
  engineId: string;
}) {
  const entrypoint = isRecord(args.runnerJson?.entrypoint)
    ? args.runnerJson?.entrypoint
    : undefined;
  const prompts = isRecord(entrypoint?.prompts)
    ? entrypoint?.prompts
    : undefined;
  const enginePrompt = prompts ? prompts[args.engineId] : undefined;
  if (typeof enginePrompt === "string" && enginePrompt.trim()) {
    return enginePrompt;
  }
  const commonPrompt = prompts ? prompts.common : undefined;
  if (typeof commonPrompt === "string" && commonPrompt.trim()) {
    return commonPrompt;
  }
  return "";
}

function resolveTemplateValue(path: string, context: Record<string, unknown>) {
  const normalized = normalizeString(path);
  if (!normalized) {
    return "";
  }
  const parts = normalized
    .split(".")
    .map((entry) => entry.trim())
    .filter(Boolean);
  let current: unknown = context;
  for (const part of parts) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return "";
    }
    current = (current as Record<string, unknown>)[part];
  }
  if (typeof current === "string") {
    return current;
  }
  if (typeof current === "number" || typeof current === "boolean") {
    return String(current);
  }
  if (typeof current === "undefined" || current === null) {
    return "";
  }
  return JSON.stringify(current);
}

function renderSimpleEntrypointTemplate(args: {
  template: string;
  context: Record<string, unknown>;
}) {
  return args.template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, expr) =>
    resolveTemplateValue(String(expr || ""), args.context),
  );
}

export async function materializeAcpRunExecutionInstructions(args: {
  context: RunPromptContext;
}) {
  if (args.context.workflowExecutionRef) {
    const path = joinPath(
      args.context.workspace.workspaceDir,
      resolveInstructionFilename(args.context.agentFamily),
    );
    await writeRuntimeTextFile(
      path,
      workflowExecutionInstructions(args.context.workflowExecutionRef) +
        renderHermesSkillList(args.context),
    );
    return path;
  }
  const template = await loadAcpSkillPatchTemplate(
    ACP_SKILL_PATCH_TEMPLATES_BY_MODULE.run_execution_instructions,
  );
  const rendered = renderAcpSkillPatchTemplate({
    template,
    replacements: {
      run_dir: toPortablePath(args.context.workspace.workspaceDir),
      engine_workspace_dir: resolveEngineWorkspaceDir(args.context.agentFamily),
      engine_skills_dir: resolveEngineSkillsDir(args.context.agentFamily),
    },
    requiredPlaceholders: [
      "run_dir",
      "engine_workspace_dir",
      "engine_skills_dir",
    ],
  });
  const path = joinPath(
    args.context.workspace.workspaceDir,
    resolveInstructionFilename(args.context.agentFamily),
  );
  await writeRuntimeTextFile(
    path,
    `${rendered}${renderHermesSkillList(args.context)}\n`,
  );
  return path;
}

export async function buildAcpSkillRunPrompt(args: {
  context: RunPromptContext;
  request: unknown;
  runnerJson?: Record<string, unknown>;
  inputContext?: Record<string, unknown>;
  parameterContext?: Record<string, unknown>;
}) {
  const resolved = resolvePromptInputAndParameter(args.request);
  const input = args.inputContext || resolved.input;
  const parameter = args.parameterContext || resolved.parameter;
  const engineId = resolveSkillRunnerEngineId(args.context.agentFamily);
  const entrypointPrompt = resolveRunnerEntrypointPrompt({
    runnerJson: args.runnerJson,
    engineId,
  });
  let body = "";
  if (entrypointPrompt) {
    body = renderSimpleEntrypointTemplate({
      template: entrypointPrompt,
      context: {
        input,
        parameter,
        skill: { id: args.context.skillId },
        skill_id: args.context.skillId,
        run_dir: toPortablePath(args.context.workspace.workspaceDir),
        engine_id: engineId,
        engine_workspace_dir: resolveEngineWorkspaceDir(
          args.context.agentFamily,
        ),
        engine_skills_dir: resolveEngineSkillsDir(args.context.agentFamily),
      },
    });
  } else {
    const bodyTemplate = await loadAcpSkillPatchTemplate(
      ACP_SKILL_PATCH_TEMPLATES_BY_MODULE.prompt_body_common,
    );
    body = renderAcpSkillPatchTemplate({
      template: bodyTemplate,
      replacements: {
        input_lines: renderKeyValueLines(input),
        parameter_lines: renderKeyValueLines(parameter),
      },
      requiredPlaceholders: ["input_lines", "parameter_lines"],
    });
  }
  return [
    resolveSkillInvokeLine(args.context.agentFamily, args.context.skillId),
    body,
    ...(args.context.workflowExecutionRef
      ? [workflowExecutionInstructions(args.context.workflowExecutionRef)]
      : []),
    "",
    "ACP run context:",
    `- Run workspace: ${toPortablePath(args.context.workspace.workspaceDir)}`,
    `- Input manifest: ${toPortablePath(args.context.workspace.inputManifestPath)}`,
    ...(args.context.agentFamily === "hermes"
      ? [
          `- Requested catalog skill root: ${toPortablePath(
            args.context.sharedSkillCatalog.entriesById[args.context.skillId]
              ?.catalogSkillRoot || "(unavailable)",
          )}`,
          `- Shared skill catalog: ${toPortablePath(args.context.sharedSkillCatalogPath)}`,
        ]
      : [
          `- Agent skill roots: ${args.context.proxySkillRoots
            .map(toPortablePath)
            .join(", ")}`,
          `- Requested skill proxy: ${toPortablePath(
            args.context.requestedSkillProxyPath || "(unavailable)",
          )}`,
          `- Shared skill catalog: ${toPortablePath(args.context.sharedSkillCatalogPath)}`,
        ]),
  ].join("\n");
}
