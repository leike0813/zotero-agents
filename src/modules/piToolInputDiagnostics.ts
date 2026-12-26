import Ajv2020, { type ErrorObject } from "ajv/dist/2020";
import type { JsonValue } from "../workflows/types";
import {
  isPiFailureCode,
  isPiOperationFailureCode,
} from "../shared/piFailureContract";

const SAFE_FAILURE_CODE = /^[a-z][a-z0-9_]{1,127}$/;

/** Bounds an executor-returned failure code to a safe identifier. */
export function piSafeFailureCode(
  value: unknown,
  fallback = "execution_failed",
): string {
  return typeof value === "string" && SAFE_FAILURE_CODE.test(value)
    ? value
    : fallback;
}

/** Recovers only a bounded project failure code from a thrown error. */
export function piThrownFailureCode(
  error: unknown,
  fallback = "execution_failed",
): string {
  const candidates: unknown[] = [];
  if (error && typeof error === "object") {
    candidates.push((error as { code?: unknown }).code);
    if (error instanceof Error) candidates.push(error.message);
  } else if (typeof error === "string") candidates.push(error);
  for (const candidate of candidates) {
    if (
      typeof candidate === "string" &&
      SAFE_FAILURE_CODE.test(candidate) &&
      (isPiFailureCode(candidate) || isPiOperationFailureCode(candidate))
    )
      return candidate;
  }
  return fallback;
}

export function piSubagentWriteTarget(scope?: {
  temporary?: boolean;
  paths?: string[];
  libraryIds?: number[];
}) {
  if (scope?.temporary === true) return "temporary";
  if (Array.isArray(scope?.paths) && scope.paths.length) return "paths";
  if (Array.isArray(scope?.libraryIds) && scope.libraryIds.length)
    return "libraryIds";
}

export function piInputIssues(
  errors: ErrorObject[] | null | undefined,
  toolName?: string,
  args?: unknown,
) {
  if (toolName === "subagent") {
    const tasks = (args as { tasks?: unknown })?.tasks;
    if (Array.isArray(tasks)) {
      const issues: JsonValue[] = [];
      for (const [i, task] of tasks.slice(0, 16).entries()) {
        if ((task?.mode ?? "readonly") !== "readonly") continue;
        const key = piSubagentWriteTarget(task?.scope);
        if (key)
          issues.push({
            field: `/tasks/${i}/scope/${key}`,
            rule: "readonly_write_scope",
          });
        if (issues.length === 6) break;
      }
      if (issues.length)
        return {
          issues,
          reason: "readonly_write_scope",
          suggestion:
            "Omit scope for readonly tasks. temporary=true grants write access to private scratch files.",
        };
    }
  }
  // Dictionary keys and additional properties may contain private values.
  const issues: JsonValue[] = [];
  for (const error of errors ?? []) {
    const { keyword: rule, params, schemaPath, instancePath } = error;
    const parts = instancePath.split("/").slice(1, 9);
    if (rule === "required") parts.push(params.missingProperty);
    const field = parts
      .map((part) =>
        /^(?:\d{1,6}|[a-zA-Z_][\w-]{0,63})$/.test(part) &&
        (/^\d+$/.test(part) ||
          schemaPath.includes("/properties/" + part + "/") ||
          (rule === "required" && part === params.missingProperty))
          ? "/" + part
          : "/*",
      )
      .join("");
    issues.push({
      field,
      rule,
      ...(typeof params.limit === "number" ? { limit: params.limit } : {}),
      ...(rule === "type" && typeof params.type === "string"
        ? { expected: params.type.slice(0, 64) }
        : {}),
    });
    if (issues.length === 6) break;
  }
  return {
    issues,
    reason: "schema_mismatch",
    suggestion:
      "Correct the indicated fields using the tool schema before calling again.",
  };
}

export function piPreDispatchDetails(
  schema: object,
  args: unknown,
  toolName: string,
) {
  try {
    const validate = new Ajv2020({
      strict: false,
      allErrors: true,
      logger: false,
    }).compile(schema);
    if (!validate(args)) return piInputIssues(validate.errors, toolName, args);
  } catch {
    // A provider may have rejected a schema dialect we cannot revalidate.
  }
  return {
    reason: "arguments_rejected",
    suggestion:
      "Check the argument types and required fields against the declared schema.",
  };
}
