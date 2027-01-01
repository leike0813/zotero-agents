import Ajv, { type ValidateFunction } from "ajv";
import { joinPath, normalizeNativeLocalPath } from "../../../utils/path";
import {
  loadResolvedAcpSkillJson,
  resolveAcpSkillSchemaAsset,
} from "./acpSkillSchemaAssets";
import { readRuntimeTextFile } from "../../runtimePersistence";
import { collectOutputBundleArtifactPaths } from "../../workflowExecution/artifactManifest";

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function normalizeSlashes(value: string) {
  return normalizeString(value).replace(/\\/g, "/");
}

function isAbsolutePath(value: string) {
  const normalized = normalizeSlashes(value);
  return /^[A-Za-z]:\//.test(normalized) || normalized.startsWith("/");
}

function normalizeRelativeArtifactPath(value: string) {
  return normalizeSlashes(value)
    .replace(/^\.\/+/, "")
    .split("/")
    .filter((segment) => segment && segment !== ".")
    .join("/");
}

async function readWorkspaceArtifactText(args: {
  workspaceDir?: string;
  rawPath: string;
}) {
  const rawPath = normalizeString(args.rawPath);
  if (isAbsolutePath(rawPath)) {
    return readRuntimeTextFile(normalizeNativeLocalPath(rawPath));
  }
  const workspaceDir = normalizeString(args.workspaceDir);
  if (!workspaceDir) {
    throw new Error(`workspaceDir is required to read ${rawPath}`);
  }
  return readRuntimeTextFile(
    joinPath(workspaceDir, normalizeRelativeArtifactPath(rawPath)),
  );
}

export type AcpSkillOutputValidationResult = {
  ok: boolean;
  artifactFailure?: string;
  resultJson?: unknown;
  errors: string[];
  schemaPath?: string;
  artifactPaths?: string[];
};

// Consecutive runs often use fresh copies of the same JSON document.
let lastOutputSchema: { key: string; validate: ValidateFunction } | undefined;

function outputValidator(schema: object) {
  let cacheable = true;
  const key = JSON.stringify(schema, (_, value) => {
    if (
      typeof value === "undefined" ||
      typeof value === "function" ||
      typeof value === "symbol" ||
      (typeof value === "number" && !Number.isFinite(value))
    )
      cacheable = false;
    return value;
  });
  cacheable = cacheable && !!key && key.length <= 65_536;
  if (cacheable && lastOutputSchema?.key === key)
    return lastOutputSchema.validate;
  const ajv = new Ajv({ allErrors: true, strict: false, logger: false });
  // Ajv may retain references into the schema. Keep the cached copy private.
  const validate = ajv.compile(cacheable ? JSON.parse(key) : schema);
  if (cacheable) lastOutputSchema = { key, validate };
  return validate;
}

export async function validateAcpSkillFinalPayload(args: {
  allowAbsolutePaths?: boolean;
  payload: unknown;
  runnerJson: Record<string, unknown>;
  primarySkillDir: string;
  workspaceDir?: string;
  /** Frozen output Schema from a Prepared Skill Run snapshot; skips discovery. */
  outputSchema?: unknown;
  outputSchemaPath?: string;
  readArtifactText?: (path: string) => Promise<string> | string;
}): Promise<AcpSkillOutputValidationResult> {
  const resultJson = args.payload;
  if (
    !resultJson ||
    typeof resultJson !== "object" ||
    Array.isArray(resultJson)
  ) {
    return {
      ok: false,
      resultJson,
      errors: ["final output must be a JSON object"],
    };
  }
  let schema: unknown;
  let schemaPath: string;
  if (typeof args.outputSchema !== "undefined") {
    schema = args.outputSchema;
    schemaPath = args.outputSchemaPath || "";
    if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
      return {
        ok: false,
        resultJson,
        errors: ["output schema must be a JSON object"],
      };
    }
  } else {
    const resolution = await resolveAcpSkillSchemaAsset({
      runnerJson: args.runnerJson,
      skillDir: args.primarySkillDir,
      schemaKey: "output",
    });
    schemaPath = resolution.path || "";
    if (!schemaPath) {
      return {
        ok: false,
        resultJson,
        errors: [
          `output schema is missing: ${
            resolution.fallbackRelpath ||
            resolution.declaredRelpath ||
            "assets/output.schema.json"
          }`,
        ],
      };
    }
    try {
      schema = await loadResolvedAcpSkillJson(resolution);
      if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
        throw new Error("output schema must be a JSON object");
      }
    } catch (error) {
      return {
        ok: false,
        resultJson,
        schemaPath,
        errors: [
          `output schema is missing or invalid JSON: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ],
      };
    }
  }
  const validate = outputValidator(schema);
  if (validate(resultJson)) {
    const artifactValidation = await collectOutputBundleArtifactPaths({
      output: resultJson,
      outputSchema: schema,
      allowAbsolutePaths: args.allowAbsolutePaths ?? true,
      readArtifactText:
        args.readArtifactText ||
        ((path) =>
          readWorkspaceArtifactText({
            workspaceDir: args.workspaceDir,
            rawPath: path,
          })),
    });
    if (!artifactValidation.ok) {
      return {
        ok: false,
        resultJson,
        schemaPath,
        artifactFailure: artifactValidation.diagnostics[0]?.code,
        errors: artifactValidation.diagnostics.map((entry) =>
          [entry.path ? `${entry.path}:` : "", entry.message || entry.code]
            .filter(Boolean)
            .join(" "),
        ),
      };
    }
    return {
      ok: true,
      resultJson,
      schemaPath,
      errors: [],
      artifactPaths: artifactValidation.paths,
    };
  }
  const errors = validate.errors;
  validate.errors = null;
  return {
    ok: false,
    resultJson,
    schemaPath,
    errors: (errors || []).map((entry) => {
      const path = entry.instancePath || "/";
      return `${path} ${entry.message || "is invalid"}`;
    }),
  };
}

export function buildAcpSkillOutputRepairPrompt(args: {
  executionMode: string;
  errors: string[];
  repairRound: number;
  maxRepairRounds: number;
  outputContractDetails?: string;
}) {
  const isInteractive =
    String(args.executionMode || "")
      .trim()
      .toLowerCase() === "interactive";
  const lines = [
    "Your previous output did not satisfy the Skill Runner output contract.",
    "",
    "Validation errors:",
    ...(args.errors.length > 0
      ? args.errors
      : ["Unknown validation error"]
    ).map((entry) => `- ${entry}`),
    "",
    isInteractive
      ? "Return exactly one JSON object matching either the pending branch (`__SKILL_DONE__ = false` with `message` and `ui_hints`) or the final branch (`__SKILL_DONE__ = true` plus the final output fields)."
      : "Return exactly one final JSON object with `__SKILL_DONE__ = true` plus the final output fields.",
    "Do not hand-write the runner-owned result JSON path. If the active SKILL.md explicitly requires a package-local runtime render action to create its own result file, that runtime-generated file is allowed; otherwise the runner creates the result envelope after final payload validation succeeds.",
    "Do not output explanations.",
    "Do not output Markdown fences.",
  ];
  const outputContractDetails = String(args.outputContractDetails || "").trim();
  if (outputContractDetails) {
    lines.push("", "Target output contract details:", outputContractDetails);
  }
  return lines.join("\n");
}
