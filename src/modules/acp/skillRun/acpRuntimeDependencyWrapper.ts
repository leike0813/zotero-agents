import type { BackendInstance } from "../../../backends/types";
import { resolveAcpAgentFamily } from "./acpAgentFamilyResolver";
import {
  buildRuntimeCommandNestedArgs,
  buildRuntimeCommandLaunchPlan,
  getCachedRuntimeCommand,
  getPrimaryPythonCommand,
  getRuntimeCommandRegistrySnapshot,
  resolveRuntimeCommandForLaunch,
  type RuntimeCommandResolution,
} from "../../../platform/command";
import { buildSubprocessEnvironment } from "../../../platform/env";
import { isAbsolutePathLike } from "../../../platform/path";
import { executeOneShotSubprocess } from "../../../platform/subprocess";
import {
  BoundedWaitError,
  waitForBoundedPromise,
  type CancellationSignal,
} from "../../../utils/wait";
import {
  ACP_DEPENDENCY_PREPARATION_TIMEOUT_MS,
  createAcpDependencyPreparationScheduler,
} from "./acpRuntimeDependencyPreparation";

export type AcpRuntimeDependencyPlan = {
  dependencies: string[];
  probeRequired: boolean;
  wrapperMode: AcpRuntimeDependencyWrapperMode;
  wrappedBackend: BackendInstance;
  diagnostic?: {
    level: "info" | "warning" | "error";
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
};

export type AcpRuntimeDependencyWrapperMode = "disabled" | "probe-and-wrap";

export type AcpRuntimeDependencyProbe = (args: {
  dependencies: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  signal?: CancellationSignal;
  background?: boolean;
  noProject?: boolean;
}) => Promise<{
  ok: boolean;
  summary?: string;
  readiness?:
    | "uv_dependency_environment_ready"
    | "uv_dependency_resolution_failed"
    | "system_python_dependencies_ready"
    | "system_python_dependencies_missing"
    | "runtime_dependency_strategy_unavailable";
  strategy?: "uv" | "system-python" | "unavailable";
  details?: Record<string, unknown>;
}>;

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

export function resolveSkillRuntimeDependencies(runnerJson: unknown) {
  const runtime =
    runnerJson && typeof runnerJson === "object"
      ? (runnerJson as { runtime?: { dependencies?: unknown } }).runtime
      : null;
  if (!runtime || !Array.isArray(runtime.dependencies)) {
    return [] as string[];
  }
  return runtime.dependencies
    .map((entry) => normalizeString(entry))
    .filter(Boolean);
}

export class SkillPythonRuntimeError extends Error {
  readonly code = "skill_python_runtime_unavailable";

  constructor() {
    super("Unable to prepare the declared Python runtime");
    this.name = "SkillPythonRuntimeError";
  }
}

export function resolveSkillPythonRuntimeDeclaration(runnerJson: unknown) {
  if (!runnerJson || typeof runnerJson !== "object") {
    return undefined;
  }
  const runtime = (runnerJson as { runtime?: unknown }).runtime;
  if (!runtime || typeof runtime !== "object" || Array.isArray(runtime)) {
    return undefined;
  }
  const record = runtime as { language?: unknown; version?: unknown };
  if (normalizeString(record.language).toLowerCase() !== "python") {
    return undefined;
  }
  return {
    version: normalizeString(record.version),
    dependencies: resolveSkillRuntimeDependencies(runnerJson),
  };
}

function parsePythonVersionPrefix(value: unknown) {
  const text = normalizeString(value);
  if (!text) {
    return undefined;
  }
  if (!/^\d+(?:\.\d+){0,2}$/.test(text)) {
    throw new SkillPythonRuntimeError();
  }
  return text;
}

export function wrapAcpBackendWithUv(args: {
  backend: BackendInstance;
  dependencies: string[];
  resolvedCommand?: string;
}): BackendInstance {
  const dependencies = args.dependencies.map(normalizeString).filter(Boolean);
  if (dependencies.length === 0) {
    return { ...args.backend };
  }
  const backendLaunchArgs = buildRuntimeCommandNestedArgs({
    command: normalizeString(args.backend.command),
    resolvedCommand: args.resolvedCommand,
    commandArgs: args.backend.args || [],
  });
  const uvArgs = ["run", "--isolated"];
  for (const dependency of dependencies) {
    uvArgs.push("--with", dependency);
  }
  uvArgs.push("--", ...backendLaunchArgs);
  return {
    ...args.backend,
    command: "uv",
    args: uvArgs,
  };
}

function summarizeProbeText(value: unknown, fallback = "(empty)") {
  const compact = String(value || "")
    .replace(/\r/g, "\n")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
  if (!compact) {
    return fallback;
  }
  return compact.length > 300 ? `${compact.slice(0, 297)}...` : compact;
}

type ProbeResult = {
  ok: boolean;
  summary?: string;
  details?: Record<string, unknown>;
  stdout?: string;
};
let preparationScheduler =
  createAcpDependencyPreparationScheduler<ProbeResult>();

function stripProbeStdout(result: ProbeResult) {
  const publicResult = { ...result };
  delete publicResult.stdout;
  return publicResult;
}

export async function shutdownAcpRuntimeDependencyPreparation() {
  await preparationScheduler.shutdown();
}

export function startAcpRuntimeDependencyPreparation() {
  preparationScheduler = createAcpDependencyPreparationScheduler<ProbeResult>();
}

async function runDependencyProbeCommand(args: {
  label: "uv" | "Python";
  commandName: "uv" | "python";
  resolution: RuntimeCommandResolution;
  commandArgs: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  retryNonZeroExit?: boolean;
  signal?: CancellationSignal;
  background?: boolean;
}): Promise<ProbeResult> {
  const launchPlan = buildRuntimeCommandLaunchPlan({
    command: args.commandName,
    resolvedCommand: args.resolution.resolvedPath,
    commandArgs: args.commandArgs,
    resolution: args.resolution,
  });
  const environment = buildSubprocessEnvironment({
    ...(launchPlan.environment || {}),
    ...args.env,
  });
  const execute = async ({
    signal,
    deadline,
  }: {
    signal: CancellationSignal;
    deadline: number;
  }) => {
    const results: Awaited<ReturnType<typeof executeOneShotSubprocess>>[] = [];
    const attempt = () =>
      executeOneShotSubprocess({
        command: launchPlan.command,
        args: launchPlan.args,
        cwd: args.cwd,
        environment,
        timeoutMs: Math.max(1, deadline - Date.now()),
        signal,
        outputLimitChars: 16384,
        terminationGraceMs: 250,
        hidden: true,
      });
    results.push(await attempt());
    const first = results[0];
    if (
      args.retryNonZeroExit &&
      first.outcome === "exited" &&
      typeof first.exitCode === "number" &&
      first.exitCode !== 0 &&
      !signal.aborted &&
      Date.now() < deadline
    ) {
      results.push(await attempt());
    }
    const result = results[results.length - 1];
    const probeAttempts = results.map((attempt, index) => ({
      attempt: index + 1,
      adapter: attempt.adapter,
      outcome: attempt.outcome,
      exitCode: attempt.exitCode,
      stderrSummary: summarizeProbeText(attempt.stderr),
      stderrTail: attempt.stderr,
      stdoutTail: attempt.stdout,
      termination: attempt.termination,
    }));
    const details = { probeAttempts };
    if (result.outcome === "exited" && result.exitCode === 0) {
      return { ok: true, details, stdout: result.stdout };
    }
    if (result.outcome === "canceled" && Date.now() < deadline) {
      throw new BoundedWaitError({
        kind: "canceled",
        phase: "runtime-dependency-preparation",
      });
    }
    if (result.outcome === "timed_out" || result.outcome === "canceled") {
      return {
        ok: false,
        summary: `${args.label} dependency probe timed out after ${args.timeoutMs}ms`,
        details,
      };
    }
    if (result.outcome === "unavailable") {
      return {
        ok: false,
        summary: `No supported subprocess adapter is available for ${args.label} dependency probe`,
        details,
      };
    }
    return {
      ok: false,
      summary: `${args.label} dependency probe exited ${result.exitCode ?? "unknown"}: command=${launchPlan.commandLine}; stdout=${summarizeProbeText(result.stdout)}; ${probeAttempts
        .map(
          (attempt) =>
            `attempt ${attempt.attempt} adapter=${attempt.adapter || "unknown"} outcome=${attempt.outcome} exit=${attempt.exitCode ?? "unknown"} stderr=${attempt.stderrSummary}`,
        )
        .join("; ")}`,
      details,
    };
  };
  try {
    return await preparationScheduler.prepare(
      {
        command: launchPlan.command,
        args: launchPlan.args,
        cwd: args.cwd,
        environment,
      },
      execute,
      {
        signal: args.signal,
        background: args.background,
        timeoutMs: args.timeoutMs,
        timeoutGraceMs: 1100,
      },
    );
  } catch (error) {
    if (error instanceof BoundedWaitError && error.kind === "timed-out") {
      return {
        ok: false,
        summary: `${args.label} dependency preparation deadline exceeded after ${args.timeoutMs}ms`,
        details: { outcome: "timed_out", probeAttempts: [] },
      };
    }
    throw error;
  }
}

export async function defaultAcpRuntimeDependencyProbe(args: {
  dependencies: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  signal?: CancellationSignal;
  background?: boolean;
  noProject?: boolean;
}): ReturnType<AcpRuntimeDependencyProbe> {
  const uvCommand = getCachedRuntimeCommand("uv");
  if (uvCommand?.available && uvCommand.resolvedPath) {
    const result = stripProbeStdout(
      await probeDependenciesWithUv({
        ...args,
        uvCommand,
      }),
    );
    return {
      ...result,
      readiness: result.ok
        ? "uv_dependency_environment_ready"
        : "uv_dependency_resolution_failed",
      strategy: "uv",
      details: {
        uv: uvCommand,
        ...(result.details || {}),
      },
    };
  }
  const pythonCommand = getPrimaryPythonCommand();
  if (pythonCommand?.available && pythonCommand.resolvedPath) {
    const result = stripProbeStdout(
      await probeDependenciesWithSystemPython({
        ...args,
        pythonCommand,
      }),
    );
    return {
      ...result,
      readiness: result.ok
        ? "system_python_dependencies_ready"
        : "system_python_dependencies_missing",
      strategy: "system-python",
      details: {
        uv: uvCommand,
        python: pythonCommand,
        ...(result.details || {}),
      },
    };
  }
  return {
    ok: false,
    readiness: "runtime_dependency_strategy_unavailable",
    strategy: "unavailable",
    summary: buildRuntimeDependencyUnavailableMessage(args.dependencies),
    details: {
      uv: uvCommand,
      python: getRuntimeCommandRegistrySnapshot().primaryPython,
    },
  };
}

function readSkillPythonExecutable(stdoutRaw: unknown) {
  const stdout = String(stdoutRaw || "");
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index--) {
    try {
      const parsed = JSON.parse(lines[index]) as { executable?: unknown };
      const executable = normalizeString(parsed.executable);
      if (executable) {
        return executable;
      }
    } catch {
      // uv may emit non-JSON progress before the final runtime record.
    }
  }
  return "";
}

export async function prepareSkillPythonRuntime(args: {
  runnerJson: unknown;
  cwd: string;
  signal?: CancellationSignal;
}): Promise<string | undefined> {
  const declaration = resolveSkillPythonRuntimeDeclaration(args.runnerJson);
  if (!declaration) {
    return undefined;
  }
  const version = parsePythonVersionPrefix(declaration.version);
  const dependencies = [
    ...new Set(declaration.dependencies.map(normalizeString).filter(Boolean)),
  ].sort();
  const uvCommand = getCachedRuntimeCommand("uv");
  const script = buildPythonDependencyProbeScript({
    dependencies,
    version,
    interpreter:
      uvCommand?.available && uvCommand.resolvedPath ? "uv" : "system",
  });
  const pythonCommand = getPrimaryPythonCommand();
  const timeoutMs = ACP_DEPENDENCY_PREPARATION_TIMEOUT_MS;
  let result: ProbeResult;
  try {
    if (uvCommand?.available && uvCommand.resolvedPath) {
      const uvArgs = ["run", "--no-project"];
      if (version) {
        uvArgs.push("--python", version);
      }
      for (const dependency of dependencies) {
        uvArgs.push("--with", dependency);
      }
      uvArgs.push("--with", "packaging");
      uvArgs.push("--", "python", "-I", "-c", script);
      result = await runDependencyProbeCommand({
        label: "uv",
        commandName: "uv",
        resolution: uvCommand,
        commandArgs: uvArgs,
        cwd: args.cwd,
        env: {},
        timeoutMs,
        retryNonZeroExit: true,
        signal: args.signal,
      });
    } else if (pythonCommand?.available && pythonCommand.resolvedPath) {
      result = await runDependencyProbeCommand({
        label: "Python",
        commandName: "python",
        resolution: pythonCommand,
        commandArgs: ["-c", script],
        cwd: args.cwd,
        env: {},
        timeoutMs,
        signal: args.signal,
      });
    } else {
      throw new SkillPythonRuntimeError();
    }
  } catch (error) {
    if (error instanceof BoundedWaitError && error.kind === "canceled") {
      throw error;
    }
    if (error instanceof SkillPythonRuntimeError) {
      throw error;
    }
    throw new SkillPythonRuntimeError();
  }
  const executable = result.ok ? readSkillPythonExecutable(result.stdout) : "";
  if (!isAbsolutePathLike(executable)) {
    throw new SkillPythonRuntimeError();
  }
  return executable;
}

async function probeDependenciesWithUv(args: {
  dependencies: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  uvCommand: RuntimeCommandResolution;
  signal?: CancellationSignal;
  background?: boolean;
  noProject?: boolean;
}): Promise<ProbeResult> {
  const uvArgs = ["run", "--isolated"];
  if (args.noProject) uvArgs.push("--no-project");
  for (const dependency of [
    ...new Set(args.dependencies.map(normalizeString).filter(Boolean)),
  ].sort()) {
    uvArgs.push("--with", dependency);
  }
  uvArgs.push("--", "python", "--version");
  const uvCommand = normalizeString(args.uvCommand.resolvedPath);
  if (!uvCommand) {
    return {
      ok: false,
      summary: "uv command is unavailable for ACP runtime dependency probe",
    };
  }
  return runDependencyProbeCommand({
    label: "uv",
    commandName: "uv",
    resolution: args.uvCommand,
    commandArgs: uvArgs,
    cwd: args.cwd,
    env: args.env,
    timeoutMs: args.timeoutMs,
    retryNonZeroExit: true,
    signal: args.signal,
    background: args.background,
  });
}

function buildPythonDependencyProbeScript(args: {
  dependencies: string[];
  version?: string;
  interpreter?: "uv" | "system";
}) {
  const versionParts = args.version
    ? args.version.split(".").map((part) => Number.parseInt(part, 10))
    : [];
  return [
    "import importlib.metadata as m",
    "import importlib.util as u",
    "import sys",
    `deps=${JSON.stringify(args.dependencies)}`,
    ...(versionParts.length > 0
      ? [
          `version_parts=(${versionParts.join(",")},)`,
          "if tuple(sys.version_info[:len(version_parts)]) != version_parts:",
          "    raise SystemExit('python version mismatch')",
        ]
      : []),
    "missing=[]",
    "try:",
    "    from packaging.requirements import Requirement",
    "except Exception:",
    "    Requirement=None",
    "def fallback_name(raw):",
    "    import re",
    "    match=re.match(r'^([A-Za-z0-9_.-]+)', raw.strip())",
    "    return match.group(1) if match else ''",
    "for raw in deps:",
    "    dep=raw.strip()",
    "    name=fallback_name(dep)",
    "    spec=None",
    "    if Requirement is not None:",
    "        try:",
    "            req=Requirement(dep)",
    "            name=req.name",
    "            spec=req.specifier",
    "        except Exception:",
    "            missing.append(dep)",
    "            continue",
    "    elif any(token in dep for token in ['<','>','=','!','~','[',';']):",
    "        missing.append(dep+' (packaging is required to verify this requirement)')",
    "        continue",
    "    ok=True",
    "    try:",
    "        version=m.version(name)",
    "        if spec is not None and str(spec) and version not in spec:",
    "            ok=False",
    "    except Exception:",
    "        ok=u.find_spec(name.replace('-', '_')) is not None",
    "    if not ok:",
    "        missing.append(dep)",
    "if missing:",
    "    raise SystemExit('missing runtime dependencies: '+', '.join(missing))",
    // uv may launch a temporary overlay. Use the venv holding the resolved packages.
    ...(args.interpreter === "uv"
      ? [
          "from pathlib import Path",
          "import packaging",
          "for root in Path(packaging.__file__).parents:",
          "    if (root / 'pyvenv.cfg').is_file():",
          "        executable = root / ('Scripts/python.exe' if sys.platform == 'win32' else 'bin/python')",
          "        if not executable.is_file(): raise SystemExit('missing cached interpreter')",
          "        break",
          "else: executable = sys.executable",
        ]
      : []),
    ...(args.interpreter
      ? [
          "import json",
          `print(json.dumps({"executable": ${args.interpreter === "uv" ? "str(executable)" : "sys.executable"}}))`,
        ]
      : []),
  ].join("\n");
}

async function probeDependenciesWithSystemPython(args: {
  dependencies: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  pythonCommand: RuntimeCommandResolution;
  signal?: CancellationSignal;
  background?: boolean;
}): Promise<ProbeResult> {
  const pythonCommand = normalizeString(args.pythonCommand.resolvedPath);
  if (!pythonCommand) {
    return {
      ok: false,
      summary: "Python command is unavailable for runtime dependency probe",
    };
  }
  const pythonArgs = [
    "-c",
    buildPythonDependencyProbeScript({ dependencies: args.dependencies }),
  ];
  return runDependencyProbeCommand({
    label: "Python",
    commandName: "python",
    resolution: args.pythonCommand,
    commandArgs: pythonArgs,
    cwd: args.cwd,
    env: args.env,
    timeoutMs: args.timeoutMs,
    signal: args.signal,
    background: args.background,
  });
}

function buildRuntimeDependencyUnavailableMessage(dependencies: string[]) {
  return [
    `Runtime dependencies are required but no supported dependency strategy is available: ${dependencies.join(", ")}`,
    "Install uv or install the dependencies into the detected Python environment.",
    'Windows uv install: powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"',
  ].join(" ");
}

function buildRuntimeDependencyFailureMessage(args: {
  dependencies: string[];
  result: Awaited<ReturnType<AcpRuntimeDependencyProbe>>;
}) {
  if (args.result.summary) {
    return args.result.summary;
  }
  if (args.result.readiness === "uv_dependency_resolution_failed") {
    return `uv could not prepare runtime.dependencies: ${args.dependencies.join(", ")}`;
  }
  if (args.result.readiness === "system_python_dependencies_missing") {
    return `The detected Python environment is missing runtime.dependencies: ${args.dependencies.join(", ")}`;
  }
  return buildRuntimeDependencyUnavailableMessage(args.dependencies);
}

export async function buildAcpRuntimeDependencyPlan(args: {
  backend: BackendInstance;
  runnerJson: unknown;
  cwd: string;
  mode?: AcpRuntimeDependencyWrapperMode;
  probe?: AcpRuntimeDependencyProbe;
  timeoutMs?: number;
  signal?: CancellationSignal;
}): Promise<AcpRuntimeDependencyPlan> {
  const dependencies = resolveSkillRuntimeDependencies(args.runnerJson);
  const wrapperMode = args.mode || "disabled";
  if (dependencies.length === 0) {
    return {
      dependencies,
      probeRequired: false,
      wrapperMode,
      wrappedBackend: { ...args.backend },
    };
  }
  if (wrapperMode === "disabled") {
    return {
      dependencies,
      probeRequired: false,
      wrapperMode,
      wrappedBackend: { ...args.backend },
      diagnostic: {
        level: "warning",
        code: "runtime_dependencies_wrapper_disabled",
        message:
          "ACP SkillRunner-compatible uv dependency wrapper is disabled; launching the ACP backend command unchanged.",
      },
    };
  }
  const env = { ...(args.backend.env || {}) };
  const probe = args.probe || defaultAcpRuntimeDependencyProbe;
  const timeoutMs = args.timeoutMs ?? ACP_DEPENDENCY_PREPARATION_TIMEOUT_MS;
  if (args.signal?.aborted)
    throw new BoundedWaitError({
      kind: "canceled",
      phase: "runtime-dependency-preparation",
    });
  let result: Awaited<ReturnType<AcpRuntimeDependencyProbe>>;
  try {
    result = await waitForBoundedPromise(
      probe({
        dependencies,
        cwd: args.cwd,
        env,
        timeoutMs,
        signal: args.signal,
      }),
      {
        signal: args.signal,
        timeoutMs: timeoutMs + 1500,
        phase: "runtime-dependency-preparation",
      },
    );
  } catch (error) {
    if (!(error instanceof BoundedWaitError) || error.kind !== "timed-out")
      throw error;
    result = {
      ok: false,
      summary: `Runtime dependency preparation deadline exceeded after ${timeoutMs}ms`,
      details: { outcome: "timed_out" },
    };
  }
  if (!result.ok) {
    return {
      dependencies,
      probeRequired: true,
      wrapperMode,
      wrappedBackend: { ...args.backend },
      diagnostic: {
        level: "error",
        code: "runtime_dependencies_injection_failed",
        message: buildRuntimeDependencyFailureMessage({
          dependencies,
          result,
        }),
        details: {
          readiness: result.readiness,
          strategy: result.strategy,
          ...(result.details || {}),
        },
      },
    };
  }
  const agentFamily = resolveAcpAgentFamily(args.backend);
  if (agentFamily === "hermes") {
    return {
      dependencies,
      probeRequired: true,
      wrapperMode,
      wrappedBackend: { ...args.backend },
      diagnostic: {
        level: "info",
        code: "runtime_dependencies_backend_wrapper_bypassed",
        message:
          "ACP workflow launch will use the configured Hermes backend command; uv backend wrapping is bypassed because Hermes owns its Python runtime",
        details: {
          readiness: result.readiness || "uv_dependency_environment_ready",
          strategy: result.strategy || "uv",
          agentFamily,
          ...(result.details || {}),
        },
      },
    };
  }
  if (result.strategy === "system-python") {
    return {
      dependencies,
      probeRequired: true,
      wrapperMode,
      wrappedBackend: { ...args.backend },
      diagnostic: {
        level: "info",
        code: "runtime_dependencies_system_python_ready",
        message: `ACP workflow launch will use the configured backend; detected Python already provides ${dependencies.length} runtime dependencies`,
        details: {
          readiness: result.readiness || "system_python_dependencies_ready",
          strategy: "system-python",
          ...(result.details || {}),
        },
      },
    };
  }
  return {
    dependencies,
    probeRequired: true,
    wrapperMode,
    wrappedBackend: wrapAcpBackendWithUv({
      backend: args.backend,
      dependencies,
      resolvedCommand: await resolveRuntimeCommandForLaunch(
        normalizeString(args.backend.command),
      ),
    }),
    diagnostic: {
      level: "info",
      code: "runtime_dependencies_injection_ready",
      message: `ACP workflow launch will use uv for ${dependencies.length} runtime dependencies`,
      details: {
        readiness: result.readiness || "uv_dependency_environment_ready",
        strategy: "uv",
        ...(result.details || {}),
      },
    },
  };
}
