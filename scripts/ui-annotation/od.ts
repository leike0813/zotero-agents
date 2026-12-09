import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";

export type OdRunOutput = { exitCode: number; stdout: string; stderr: string };

export type OdRunner = (
  args: string[],
  options?: { stdin?: string },
) => Promise<OdRunOutput>;

export type OdFailure = { code: string; message: string; exitCode: number };

export type OdResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: OdFailure };

export type OdComment = {
  id: string;
  filePath?: string;
  elementId?: string;
  selector?: string;
  label?: string;
  text?: string;
  note?: string;
  status?: string;
  anchorState?: string;
  htmlHint?: string;
  position?: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  };
  attachments?: unknown;
  [key: string]: unknown;
};

export type OdProjectInfo = {
  id: string;
  name?: string;
  entryFile?: string | null;
  resolvedDir?: string | null;
  metadata?: { baseDir?: string; entryFile?: string } | null;
  [key: string]: unknown;
};

/** Exit codes the Open Design CLI reserves for recoverable failures. */
const OD_EXIT_CODES: Record<number, string> = {
  64: "daemon-not-running",
  65: "plugin-not-found",
  66: "capabilities-required",
  67: "missing-input",
  68: "project-not-found",
  69: "run-not-found",
  70: "provider-not-configured",
  71: "plugin-requires-daemon",
  72: "snapshot-stale",
  73: "genui-surface-awaiting",
  74: "desktop-auth-pending",
  75: "desktop-import-token-rejected",
};

const WINDOWS_DAEMON_CLI_RELATIVE_PATH =
  "Programs\\Open Design\\resources\\app\\prebundled\\daemon\\daemon-cli.mjs";

const DARWIN_DAEMON_CLI_RELATIVE_PATH =
  "/Applications/Open Design.app/Contents/Resources/app/prebundled/daemon/daemon-cli.mjs";

const LINUX_DAEMON_CLI_RELATIVE_PATH =
  "/opt/Open Design/resources/app/prebundled/daemon/daemon-cli.mjs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Slice the balanced JSON object that starts at `start`. */
function sliceJsonObject(text: string, start: number): string {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }
  return "";
}

/** Read a `{"error":{"code","message"}}` envelope out of CLI output. */
function extractErrorEnvelope(
  text: string,
): { code: string; message: string } | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const candidates: string[] = [];
  if (isRecord(tryParseJson(trimmed))) {
    candidates.push(trimmed);
  }
  let marker = trimmed.indexOf('"error"');
  while (marker !== -1) {
    const start = trimmed.lastIndexOf("{", marker);
    const slice = start === -1 ? "" : sliceJsonObject(trimmed, start);
    if (slice) {
      candidates.push(slice);
    }
    marker = trimmed.indexOf('"error"', marker + 1);
  }
  for (const candidate of candidates) {
    const parsed = tryParseJson(candidate);
    if (!isRecord(parsed) || !isRecord(parsed.error)) {
      continue;
    }
    const code = parsed.error.code;
    if (typeof code !== "string" || !code) {
      continue;
    }
    const message = parsed.error.message;
    return { code, message: typeof message === "string" ? message : "" };
  }
  return null;
}

function odCliCandidates(
  env: Record<string, string | undefined>,
  platform: string,
): string[] {
  if (platform === "win32") {
    const userProfile = env.USERPROFILE ?? env.HOME ?? os.homedir();
    const localAppData = env.LOCALAPPDATA ?? userProfile + "\\AppData\\Local";
    const programFiles = env.ProgramFiles ?? "C:\\Program Files";
    return [
      localAppData + "\\" + WINDOWS_DAEMON_CLI_RELATIVE_PATH,
      programFiles +
        "\\Open Design\\resources\\app\\prebundled\\daemon\\daemon-cli.mjs",
    ];
  }
  if (platform === "darwin") {
    const home = env.HOME ?? os.homedir();
    return [
      DARWIN_DAEMON_CLI_RELATIVE_PATH,
      home +
        "/Applications/Open Design.app/Contents/Resources/app/prebundled" +
        "/daemon/daemon-cli.mjs",
    ];
  }
  const home = env.HOME ?? os.homedir();
  return [
    LINUX_DAEMON_CLI_RELATIVE_PATH,
    home +
      "/.local/share/Open Design/resources/app/prebundled/daemon" +
      "/daemon-cli.mjs",
  ];
}

/**
 * Pure: build argv for a subcommand + flags. Boolean true => bare flag;
 * false/undefined => omitted; strings => `--flag value`.
 */
export function buildOdArgs(
  command: string[],
  flags?: Record<string, string | boolean | undefined>,
): string[] {
  const args = [...command];
  if (!flags) {
    return args;
  }
  for (const [name, value] of Object.entries(flags)) {
    if (value === undefined || value === false) {
      continue;
    }
    if (value === true) {
      args.push("--" + name);
      continue;
    }
    args.push("--" + name, value);
  }
  return args;
}

/**
 * Pure: locate the daemon-cli.mjs entry. Order: env OD_CLI_ENTRY (if it
 * exists) -> per-platform candidate install dirs -> null.
 */
export function resolveOdCliEntry(
  options: {
    env?: Record<string, string | undefined>;
    platform?: string;
    exists?: (candidate: string) => boolean;
  } = {},
): string | null {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const exists =
    options.exists ?? ((candidate: string) => existsSync(candidate));
  const override = env.OD_CLI_ENTRY;
  if (override && exists(override)) {
    return override;
  }
  for (const candidate of odCliCandidates(env, platform)) {
    if (exists(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Pure: map a finished CLI invocation to a failure. The JSON error envelope
 * wins over the exit-code table; unknown exit codes become `od-unknown`.
 */
export function mapOdFailure(output: OdRunOutput): OdFailure {
  const envelope =
    extractErrorEnvelope(output.stdout) ?? extractErrorEnvelope(output.stderr);
  if (envelope) {
    return {
      code: envelope.code,
      message: envelope.message,
      exitCode: output.exitCode,
    };
  }
  const known = OD_EXIT_CODES[output.exitCode];
  if (known) {
    return {
      code: known,
      message:
        "Open Design CLI exited with code " +
        output.exitCode +
        " (" +
        known +
        ").",
      exitCode: output.exitCode,
    };
  }
  return {
    code: "od-unknown",
    message: "Open Design CLI exited with code " + output.exitCode + ".",
    exitCode: output.exitCode,
  };
}

/** Pure: parse JSON stdout; invalid JSON yields a failure result. */
export function parseOdJson<T>(stdout: string): OdResult<T> {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return {
      ok: false,
      failure: {
        code: "od-invalid-json",
        message: "Open Design CLI returned an empty payload.",
        exitCode: 0,
      },
    };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) as T };
  } catch (error) {
    return {
      ok: false,
      failure: {
        code: "od-invalid-json",
        message:
          "Open Design CLI returned a non-JSON payload: " +
          (error instanceof Error ? error.message : String(error)),
        exitCode: 0,
      },
    };
  }
}

export type OdClientOptions = {
  runner?: OdRunner;
  cliEntry?: string | null;
  daemonUrl?: string;
};

function createSpawnRunner(cliEntry: string): OdRunner {
  return (args, options) =>
    new Promise<OdRunOutput>((resolve, reject) => {
      const child = spawn(process.execPath, [cliEntry, ...args], {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        stdout += chunk;
      });
      child.stderr?.on("data", (chunk: string) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code, signal) => {
        resolve({
          exitCode: typeof code === "number" ? code : signal ? 1 : 0,
          stdout,
          stderr,
        });
      });
      const stdin = options?.stdin;
      if (stdin === undefined) {
        child.stdin?.end();
      } else {
        child.stdin?.on("error", () => undefined);
        child.stdin?.end(stdin);
      }
    });
}

/**
 * Client for the Open Design daemon CLI. Every method resolves to an
 * `OdResult`; daemon and CLI failures never reject.
 */
export function createOdClient(options: OdClientOptions = {}) {
  const cliEntry =
    options.cliEntry === undefined ? resolveOdCliEntry() : options.cliEntry;
  const runner =
    options.runner ?? (cliEntry ? createSpawnRunner(cliEntry) : null);

  async function runCommand(
    args: string[],
    stdin?: string,
  ): Promise<OdResult<OdRunOutput>> {
    if (!cliEntry || !runner) {
      return {
        ok: false,
        failure: {
          code: "od-cli-not-found",
          message:
            "The Open Design CLI entry could not be resolved on this machine.",
          exitCode: 0,
        },
      };
    }
    const fullArgs = options.daemonUrl
      ? [...args, "--daemon-url", options.daemonUrl]
      : args;
    let output: OdRunOutput;
    try {
      output = await runner(
        fullArgs,
        stdin === undefined ? undefined : { stdin },
      );
    } catch (error) {
      return {
        ok: false,
        failure: {
          code: "od-spawn-failed",
          message:
            "The Open Design CLI could not be started: " +
            (error instanceof Error ? error.message : String(error)),
          exitCode: 0,
        },
      };
    }
    if (output.exitCode !== 0) {
      return { ok: false, failure: mapOdFailure(output) };
    }
    return { ok: true, data: output };
  }

  async function runJson(
    args: string[],
    stdin?: string,
  ): Promise<OdResult<unknown>> {
    const result = await runCommand(args, stdin);
    if (!result.ok) {
      return result;
    }
    return parseOdJson<unknown>(result.data.stdout);
  }

  return {
    async status(): Promise<OdResult<unknown>> {
      const result = await runCommand(["status"]);
      if (!result.ok) {
        return result;
      }
      const parsed = parseOdJson<unknown>(result.data.stdout);
      if (parsed.ok) {
        return parsed;
      }
      return { ok: true, data: result.data.stdout.trim() };
    },

    async projectList(): Promise<OdResult<{ projects?: OdProjectInfo[] }>> {
      const result = await runJson(
        buildOdArgs(["project", "list"], { json: true }),
      );
      if (!result.ok) {
        return result;
      }
      if (Array.isArray(result.data)) {
        return { ok: true, data: { projects: result.data as OdProjectInfo[] } };
      }
      const record = isRecord(result.data) ? result.data : {};
      const projects = Array.isArray(record.projects)
        ? (record.projects as OdProjectInfo[])
        : undefined;
      return { ok: true, data: projects ? { projects } : {} };
    },

    async projectInfo(
      projectId: string,
    ): Promise<OdResult<{ project?: OdProjectInfo } & OdProjectInfo>> {
      const result = await runJson(
        buildOdArgs(["project", "info", projectId], { json: true }),
      );
      if (!result.ok) {
        return result;
      }
      const record = isRecord(result.data) ? result.data : {};
      const nested = isRecord(record.project)
        ? (record.project as OdProjectInfo)
        : undefined;
      const project = nested ?? (record as OdProjectInfo);
      return {
        ok: true,
        data: { ...record, ...project, project } as {
          project?: OdProjectInfo;
        } & OdProjectInfo,
      };
    },

    async importFolder(
      folderPath: string,
      importOptions: { name?: string } = {},
    ): Promise<
      OdResult<{ project?: { id?: string }; conversationId?: string }>
    > {
      const result = await runJson(
        buildOdArgs(["project", "import-folder", folderPath], {
          name: importOptions.name,
          json: true,
        }),
      );
      if (!result.ok) {
        return result;
      }
      const record = isRecord(result.data) ? result.data : {};
      return {
        ok: true,
        data: {
          project: isRecord(record.project)
            ? (record.project as { id?: string })
            : undefined,
          conversationId:
            typeof record.conversationId === "string"
              ? record.conversationId
              : undefined,
        },
      };
    },

    async conversationList(
      projectId: string,
    ): Promise<
      OdResult<{ conversations?: Array<{ id: string; title?: string }> }>
    > {
      const result = await runJson(
        buildOdArgs(["conversation", "list", projectId], { json: true }),
      );
      if (!result.ok) {
        return result;
      }
      if (Array.isArray(result.data)) {
        return {
          ok: true,
          data: { conversations: result.data as Array<{ id: string }> },
        };
      }
      const record = isRecord(result.data) ? result.data : {};
      const conversations = Array.isArray(record.conversations)
        ? (record.conversations as Array<{ id: string; title?: string }>)
        : undefined;
      return { ok: true, data: conversations ? { conversations } : {} };
    },

    async conversationNew(
      projectId: string,
      newOptions: { title?: string } = {},
    ): Promise<OdResult<{ conversation?: { id?: string }; id?: string }>> {
      const result = await runJson(
        buildOdArgs(["conversation", "new", projectId], {
          title: newOptions.title,
          json: true,
        }),
      );
      if (!result.ok) {
        return result;
      }
      const record = isRecord(result.data) ? result.data : {};
      return {
        ok: true,
        data: {
          conversation: isRecord(record.conversation)
            ? (record.conversation as { id?: string })
            : undefined,
          id: typeof record.id === "string" ? record.id : undefined,
        },
      };
    },

    async filesPrepareComments(
      projectId: string,
      relPath: string,
      expectedSource: string,
    ): Promise<
      OdResult<{
        preparedTargets?: number;
        changed?: boolean;
        version?: { id?: string };
      }>
    > {
      const result = await runJson(
        buildOdArgs(["files", "prepare-comments", projectId, relPath], {
          "prompt-file": "-",
          json: true,
        }),
        expectedSource,
      );
      if (!result.ok) {
        return result;
      }
      const record = isRecord(result.data) ? result.data : {};
      return {
        ok: true,
        data: {
          preparedTargets:
            typeof record.preparedTargets === "number"
              ? record.preparedTargets
              : undefined,
          changed:
            typeof record.changed === "boolean" ? record.changed : undefined,
          version: isRecord(record.version)
            ? (record.version as { id?: string })
            : undefined,
        },
      };
    },

    async commentPull(
      projectId: string,
      conversationId: string,
    ): Promise<OdResult<{ comments?: OdComment[] }>> {
      const result = await runJson(
        buildOdArgs(["comment", "pull", projectId, conversationId], {
          json: true,
        }),
      );
      if (!result.ok) {
        return result;
      }
      const record = isRecord(result.data) ? result.data : {};
      const comments = Array.isArray(record.comments)
        ? (record.comments as OdComment[])
        : [];
      return { ok: true, data: { comments } };
    },

    async commentStatus(
      projectId: string,
      conversationId: string,
      commentId: string,
      status: string,
    ): Promise<OdResult<unknown>> {
      return runJson(
        buildOdArgs(
          ["comment", "status", projectId, conversationId, commentId],
          { status, json: true },
        ),
      );
    },
  };
}
