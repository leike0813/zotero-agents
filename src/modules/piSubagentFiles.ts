import type { JsonValue } from "../workflows/types";
import type { PiGatewayToolDefinition } from "./piToolGateway";
import { joinPath } from "../utils/path";
import { WORKSPACE_AUDIT_ROOTS } from "./runtimeTreeManifest";
import { createPiTrustedNativeExecution } from "./piTrustedNativeExecution";
import {
  assertManagedRelativePath,
  reserveRuntimeTemporaryDirectory,
  type RuntimeTemporaryDirectory,
} from "./runtimePersistence";

type Workspace = Awaited<
  ReturnType<
    typeof import("./piTrustedNativeExecution").createPiTrustedNativeExecution
  >
>;

function normalize(raw: string) {
  const value = raw.replace(/\\/g, "/").replace(/\/$/, "");
  if (value === ".") return ".";
  if (!value) throw new Error("pi_path_invalid");
  const parts = value.split("/").filter((part) => part !== ".");
  try {
    if (assertManagedRelativePath(parts.join("/")) !== parts.join("/"))
      throw new Error("pi_path_invalid");
  } catch {
    throw new Error("pi_path_invalid");
  }
  if (
    parts.some(
      (part) =>
        part === ".." ||
        part === ".git" ||
        part === ".owner" ||
        WORKSPACE_AUDIT_ROOTS.includes(part),
    )
  )
    throw new Error("pi_path_invalid");
  return parts.join("/");
}

export async function preparePiSubagentFiles(
  workspace: Workspace,
  scope: { paths: string[]; temporary: boolean },
  phase: "preview" | "execute",
): Promise<{
  definitions: PiGatewayToolDefinition[];
  paths: string[];
  cleanup: () => Promise<void>;
}> {
  const paths = [...new Set(scope.paths.map(normalize))];
  if (phase === "preview")
    return { definitions: [], paths, cleanup: async () => undefined };

  let reservation: RuntimeTemporaryDirectory | undefined;
  if (scope.temporary) {
    reservation = await reserveRuntimeTemporaryDirectory({
      category: "pi-subagent-files",
      relativePaths: [{ path: ".owner", kind: "directory" }],
      policy: "native",
    });
  }
  const root = workspace.workspaceRoot;
  const temporaryWorkspace = reservation
    ? await createPiTrustedNativeExecution({
        workspaceRoot: reservation.path,
        ownerRoot: joinPath(reservation.path, ".owner"),
        mode: "restricted",
      }).catch(async (error) => {
        await reservation?.cleanup();
        throw error;
      })
    : undefined;
  // Both native workspaces revalidate the path at classification and execution.
  let closed = false;
  function route(
    tool: PiGatewayToolDefinition,
    input: Record<string, JsonValue>,
  ) {
    if (closed) throw new Error("pi_path_invalid");
    const raw = input.path ?? ".";
    if (typeof raw !== "string") throw new Error("pi_path_invalid");
    if (tool.name === "read" && raw.startsWith("managed:"))
      return { selected: tool, path: raw, temporary: false, allowed: true };
    const temporary = raw.startsWith("tmp:/");
    const selected = temporary
      ? temporaryWorkspace?.definitions.find((item) => item.name === tool.name)
      : tool;
    if (!selected) throw new Error("pi_path_invalid");
    const relative = normalize(temporary ? raw.slice(5) || "." : raw);
    const base = temporary ? reservation!.path : root;
    const allowed =
      temporary ||
      !["write", "edit"].includes(tool.name) ||
      paths.some(
        (grant) => grant === relative || relative.startsWith(grant + "/"),
      );
    return {
      selected,
      path: relative === "." ? base : joinPath(base, relative),
      temporary,
      allowed,
    };
  }
  const definitions = workspace.definitions
    .filter(
      (tool) =>
        ["read", "ls", "grep", "find"].includes(tool.name) ||
        (["write", "edit"].includes(tool.name) &&
          (paths.length > 0 || scope.temporary)),
    )
    .map<PiGatewayToolDefinition>((tool) => ({
      ...tool,
      classify: async (args) => {
        const input = args as Record<string, JsonValue>;
        const { selected, path } = route(tool, input);
        const claims = await selected.classify({ ...input, path });
        return { ...claims, authorizationKeys: [workspace.outputResourceKey] };
      },
      execute: async (args, context) => {
        const input = args as Record<string, JsonValue>;
        const { selected, path, temporary, allowed } = route(tool, input);
        if (!allowed)
          return {
            status: "failed",
            effectCertainty: "confirmed_none",
            code: "pi_path_invalid",
          };
        const result = await selected.execute({ ...input, path }, context);
        if (
          temporary &&
          result.status === "completed" &&
          result.value &&
          typeof result.value === "object" &&
          !Array.isArray(result.value)
        ) {
          const value = result.value as Record<string, JsonValue>;
          const base = (input.path as string).replace(/\/$/, "");
          const logical = (entry: string) => {
            const relative =
              reservation &&
              entry
                .replace(/\\/g, "/")
                .startsWith(reservation.path.replace(/\\/g, "/") + "/")
                ? entry
                    .replace(/\\/g, "/")
                    .slice(reservation.path.replace(/\\/g, "/").length + 1)
                : entry;
            return `${base === "tmp:" || base === "tmp:/" ? "tmp:/" : `${base}/`}${relative}`;
          };
          if (Array.isArray(value.entries))
            value.entries = value.entries.map((entry) =>
              typeof entry === "string" ? logical(entry) : entry,
            );
          if (Array.isArray(value.paths))
            value.paths = value.paths.map((entry) =>
              typeof entry === "string" ? logical(entry) : entry,
            );
          if (Array.isArray(value.matches))
            value.matches = value.matches.map((match) =>
              match && typeof match === "object" && "path" in match
                ? { ...match, path: logical(String(match.path)) }
                : match,
            );
        }
        return result;
      },
    }));
  return {
    definitions,
    paths,
    cleanup: async () => {
      closed = true;
      await reservation?.cleanup();
    },
  };
}
