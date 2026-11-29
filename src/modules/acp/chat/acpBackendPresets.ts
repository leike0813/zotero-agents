import type { BackendInstance } from "../../../backends/types";
import {
  ACP_BACKEND_TYPE,
  ACP_OPENCODE_ARGS,
  ACP_OPENCODE_COMMAND,
  ACP_OPENCODE_DISPLAY_NAME,
} from "../../../config/defaults";
import { joinPath } from "../../../utils/path";
import {
  ensureRuntimeDirectory,
  getRuntimePersistencePaths,
} from "../../runtimePersistence";

export type AcpBackendPresetId =
  | "opencode-v2"
  | "opencode"
  | "codex"
  | "claude-code"
  | "gemini-cli"
  | "hermes"
  | "qwen-code"
  | "github-copilot"
  | "qoder-cli"
  | "cursor-agent-acp"
  | "deepagents"
  | "auggie"
  | "kilo"
  | "cline"
  | "codebuddy"
  | "grok"
  | "cursor"
  | "kimi-code"
  | "minimax-code"
  | "mistral-vibe"
  | "openhands"
  | "deepseek-harness"
  | "factory-droid"
  | "goose"
  | "junie"
  | "kiro-cli"
  | "pi-acp"
  | "amp-acp"
  | "oh-my-pi"
  | "antigravity"
  | "bob"
  | "devin"
  | "autohand"
  | "costrict"
  | "prime-agent"
  | "sourcecraft-code-assistant"
  | "trae-cli"
  | "command-code";

export type AcpBackendPresetOptions = {
  useNpx?: boolean;
  isolated?: boolean;
};

export type AcpBackendPresetIsolation = {
  envKey?: string;
  env?: Array<{
    key: string;
    pathSuffix?: string;
  }>;
  args?: Array<{
    flag: string;
    pathSuffix?: string;
  }>;
};

type AcpBackendPresetAgentFamily = NonNullable<
  NonNullable<BackendInstance["acp"]>["agentFamily"]
>;

export type AcpBackendPreset = {
  id: AcpBackendPresetId;
  profileIdBase?: string;
  displayName: string;
  bareCommand: string;
  bareArgs: string[];
  npxPackage?: string;
  npxArgs?: string[];
  defaultEnv?: Record<string, string>;
  defaultUseNpx: boolean;
  supportsNpx: boolean;
  agentFamily: AcpBackendPresetAgentFamily;
  isolation?: AcpBackendPresetIsolation;
};

const ACP_ISOLATED_ENV_ROOT = "acp-backend-environments";
const ACP_PRESET_DENY_QUESTION_CONFIG_CONTENT =
  '{"permission":{"question":"deny"}}';
const ACP_OPENCODE_V2_DENY_QUESTION_CONFIG_CONTENT =
  '{"permissions":[{"action":"question","resource":"*","effect":"deny"}]}';

export const ACP_BACKEND_PRESETS: readonly AcpBackendPreset[] = [
  {
    id: "opencode-v2",
    profileIdBase: "acp-opencode2",
    displayName: "OpenCode ACP",
    bareCommand: "opencode2",
    bareArgs: ["acp"],
    npxArgs: ["--package", "@opencode/cli@2", "opencode2", "acp"],
    defaultEnv: {
      OPENCODE_CONFIG_CONTENT: ACP_OPENCODE_V2_DENY_QUESTION_CONFIG_CONTENT,
    },
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "opencode2",
    isolation: {
      envKey: "OPENCODE_CONFIG_DIR",
    },
  },
  {
    id: "codex",
    displayName: "Codex ACP",
    bareCommand: "codex-acp",
    bareArgs: [],
    npxPackage: "@agentclientprotocol/codex-acp@latest",
    npxArgs: [],
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "codex",
    isolation: {
      envKey: "CODEX_HOME",
    },
  },
  {
    id: "claude-code",
    displayName: "Claude Code ACP",
    bareCommand: "claude-agent-acp",
    bareArgs: [],
    npxPackage: "@agentclientprotocol/claude-agent-acp@latest",
    npxArgs: [],
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "claude-code",
    isolation: {
      envKey: "CLAUDE_CONFIG_DIR",
    },
  },
  {
    id: "gemini-cli",
    displayName: "Gemini CLI ACP",
    bareCommand: "gemini",
    bareArgs: ["--acp"],
    npxPackage: "@google/gemini-cli@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "gemini-cli",
    isolation: {
      envKey: "GEMINI_CLI_HOME",
    },
  },
  {
    id: "hermes",
    displayName: "Hermes ACP",
    bareCommand: "hermes",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "hermes",
    isolation: {
      envKey: "HERMES_HOME",
    },
  },
  {
    id: "qwen-code",
    displayName: "Qwen Code ACP",
    bareCommand: "qwen",
    bareArgs: ["--acp"],
    npxPackage: "@qwen-code/qwen-code@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "qwen-code",
    isolation: {
      envKey: "QWEN_HOME",
    },
  },
  {
    id: "github-copilot",
    displayName: "GitHub Copilot ACP",
    bareCommand: "copilot",
    bareArgs: ["--acp", "--stdio"],
    npxPackage: "@github/copilot@latest",
    npxArgs: ["--acp", "--stdio"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "COPILOT_HOME",
    },
  },
  {
    id: "qoder-cli",
    displayName: "Qoder CLI ACP",
    bareCommand: "qoder",
    bareArgs: ["--acp"],
    npxPackage: "@qoder-ai/qodercli@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "QODER_CONFIG_DIR",
    },
  },
  {
    id: "cursor-agent-acp",
    displayName: "Cursor Agent ACP",
    bareCommand: "cursor-agent-acp",
    bareArgs: [],
    npxPackage: "@blowmage/cursor-agent-acp@latest",
    npxArgs: [],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      args: [{ flag: "--session-dir" }],
    },
  },
  {
    id: "deepagents",
    displayName: "DeepAgents ACP",
    bareCommand: "deepagents-acp",
    bareArgs: [],
    npxPackage: "deepagents-acp@latest",
    npxArgs: [],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "auggie",
    displayName: "Auggie ACP",
    bareCommand: "auggie",
    bareArgs: ["--acp"],
    npxPackage: "@augmentcode/auggie@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "kilo",
    displayName: "Kilo ACP",
    bareCommand: "kilo",
    bareArgs: ["acp"],
    npxPackage: "@kilocode/cli@latest",
    npxArgs: ["acp"],
    defaultEnv: {
      KILO_CONFIG_CONTENT: ACP_PRESET_DENY_QUESTION_CONFIG_CONTENT,
    },
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "kilo",
    isolation: {
      env: [
        { key: "XDG_CONFIG_HOME", pathSuffix: "config" },
        { key: "XDG_DATA_HOME", pathSuffix: "data" },
        { key: "XDG_CACHE_HOME", pathSuffix: "cache" },
      ],
    },
  },
  {
    id: "cline",
    displayName: "Cline ACP",
    bareCommand: "cline",
    bareArgs: ["--acp"],
    npxPackage: "cline@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "CLINE_DIR",
    },
  },
  {
    id: "codebuddy",
    displayName: "CodeBuddy ACP",
    bareCommand: "codebuddy",
    bareArgs: ["--acp"],
    npxPackage: "@tencent-ai/codebuddy-code@latest",
    npxArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "codebuddy",
    isolation: {
      envKey: "CODEBUDDY_CONFIG_DIR",
    },
  },
  {
    id: "grok",
    displayName: "Grok ACP",
    bareCommand: "grok",
    bareArgs: ["agent", "stdio"],
    npxPackage: "@xai-official/grok@latest",
    npxArgs: ["agent", "stdio"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "GROK_HOME",
    },
  },
  {
    id: "cursor",
    displayName: "Cursor ACP",
    bareCommand: "agent",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
    isolation: {
      envKey: "CURSOR_CONFIG_DIR",
    },
  },
  {
    id: "kimi-code",
    displayName: "Kimi Code ACP",
    bareCommand: "kimi",
    bareArgs: ["acp"],
    npxPackage: "@moonshot-ai/kimi-code@latest",
    npxArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "kimi-code",
    isolation: {
      envKey: "KIMI_CODE_HOME",
    },
  },
  {
    id: "minimax-code",
    displayName: "MiniMax Code ACP",
    bareCommand: "mcode",
    bareArgs: ["acp"],
    npxArgs: ["--package", "@minimax-ai/code@latest", "mcode", "acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "MINIMAX_DATA_DIR",
    },
  },
  {
    id: "mistral-vibe",
    displayName: "Mistral Vibe ACP",
    bareCommand: "vibe-acp",
    bareArgs: [],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
    isolation: {
      envKey: "VIBE_HOME",
    },
  },
  {
    id: "openhands",
    displayName: "OpenHands ACP",
    bareCommand: "openhands",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
    isolation: {
      env: [
        { key: "OPENHANDS_PERSISTENCE_DIR" },
        { key: "OPENHANDS_CONVERSATIONS_DIR", pathSuffix: "conversations" },
      ],
    },
  },
  {
    id: "deepseek-harness",
    displayName: "DeepSeek Harness ACP",
    bareCommand: "dsh",
    bareArgs: ["--profile", "acp"],
    npxPackage: "@deepseek-ai/dsh@latest",
    npxArgs: ["--profile", "acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "DSH_HOME",
    },
  },
  {
    id: "factory-droid",
    displayName: "Factory Droid ACP",
    bareCommand: "droid",
    bareArgs: ["exec", "--output-format", "acp-daemon"],
    npxPackage: "droid@latest",
    npxArgs: ["exec", "--output-format", "acp-daemon"],
    defaultEnv: {
      DROID_DISABLE_AUTO_UPDATE: "true",
      FACTORY_DROID_AUTO_UPDATE_ENABLED: "false",
    },
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "goose",
    displayName: "Goose ACP",
    bareCommand: "goose",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
    isolation: {
      envKey: "GOOSE_PATH_ROOT",
    },
  },
  {
    id: "junie",
    displayName: "Junie ACP",
    bareCommand: "junie",
    bareArgs: ["--acp=true"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
    isolation: {
      envKey: "JUNIE_HOME",
    },
  },
  {
    id: "kiro-cli",
    displayName: "Kiro CLI ACP",
    bareCommand: "kiro-cli",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "pi-acp",
    displayName: "Pi ACP",
    bareCommand: "pi-acp",
    bareArgs: [],
    npxPackage: "pi-acp@latest",
    npxArgs: [],
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "PI_CODING_AGENT_DIR",
    },
  },
  {
    id: "amp-acp",
    displayName: "Amp ACP",
    bareCommand: "amp-acp",
    bareArgs: [],
    npxPackage: "amp-acp@latest",
    npxArgs: [],
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "unknown",
    isolation: {
      envKey: "AMP_ACP_STATE_DIR",
    },
  },
  {
    id: "oh-my-pi",
    displayName: "Oh My Pi ACP",
    bareCommand: "omp",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "antigravity",
    displayName: "Antigravity CLI ACP",
    bareCommand: "agy",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "bob",
    displayName: "IBM Bob ACP",
    bareCommand: "bob",
    bareArgs: ["acp"],
    npxPackage: "@ibm/bob@latest",
    npxArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "devin",
    displayName: "Devin ACP",
    bareCommand: "devin",
    bareArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "autohand",
    displayName: "Autohand ACP",
    bareCommand: "autohand",
    bareArgs: ["--acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "costrict",
    displayName: "CoStrict ACP",
    bareCommand: "cs",
    bareArgs: ["acp"],
    npxPackage: "@costrict/cs@latest",
    npxArgs: ["acp"],
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "prime-agent",
    displayName: "Prime Agent ACP",
    bareCommand: "prime-agent",
    bareArgs: ["--mode", "acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "sourcecraft-code-assistant",
    displayName: "SourceCraft Code Assistant ACP",
    bareCommand: "src",
    bareArgs: ["code", "--", "acp"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "trae-cli",
    displayName: "TRAE CLI ACP (China)",
    bareCommand: "traecli",
    bareArgs: ["acp", "serve"],
    defaultUseNpx: false,
    supportsNpx: false,
    agentFamily: "unknown",
  },
  {
    id: "command-code",
    displayName: "Command Code ACP",
    bareCommand: "cmdc",
    bareArgs: ["acp"],
    npxArgs: ["--package", "command-code@latest", "cmdc", "acp"],
    defaultUseNpx: true,
    supportsNpx: true,
    agentFamily: "unknown",
  },
  {
    id: "opencode",
    displayName: ACP_OPENCODE_DISPLAY_NAME,
    bareCommand: ACP_OPENCODE_COMMAND,
    bareArgs: [...ACP_OPENCODE_ARGS],
    npxPackage: "opencode-ai@1",
    npxArgs: ["acp"],
    defaultEnv: {
      OPENCODE_CONFIG_CONTENT: ACP_PRESET_DENY_QUESTION_CONFIG_CONTENT,
    },
    defaultUseNpx: false,
    supportsNpx: true,
    agentFamily: "opencode",
    isolation: {
      envKey: "OPENCODE_CONFIG_DIR",
    },
  },
];

function hasIsolationRule(preset: AcpBackendPreset) {
  return (
    typeof preset.isolation?.envKey === "string" ||
    (Array.isArray(preset.isolation?.env) && preset.isolation.env.length > 0) ||
    (Array.isArray(preset.isolation?.args) && preset.isolation.args.length > 0)
  );
}

function matchesAcpBackendPresetProfileId(
  preset: AcpBackendPreset,
  backendId: string,
) {
  // Saved modern OpenCode profiles may keep acp-opencode-v2 ids; never migrate them.
  return (
    backendId.startsWith(preset.profileIdBase || `acp-${preset.id}`) ||
    backendId.startsWith(`acp-${preset.id}`)
  );
}

function normalizePresetOptions(
  preset: AcpBackendPreset,
  options: AcpBackendPresetOptions = {},
) {
  const useNpx =
    options.useNpx === undefined
      ? preset.defaultUseNpx
      : options.useNpx === true;
  const isolated = options.isolated === true && hasIsolationRule(preset);
  return {
    useNpx: useNpx && preset.supportsNpx,
    isolated,
  };
}

export function listAcpBackendPresets() {
  return [...ACP_BACKEND_PRESETS];
}

export function findAcpBackendPreset(id: string) {
  const normalized = String(id || "").trim();
  return ACP_BACKEND_PRESETS.find((preset) => preset.id === normalized);
}

export function buildAcpBackendPresetProfileId(
  presetOrId: AcpBackendPreset | string,
  options: AcpBackendPresetOptions = {},
) {
  const preset =
    typeof presetOrId === "string"
      ? findAcpBackendPreset(presetOrId)
      : presetOrId;
  if (!preset) {
    throw new Error(`Unknown ACP backend preset: ${String(presetOrId)}`);
  }
  const normalized = normalizePresetOptions(preset, options);
  const suffixes = [
    normalized.useNpx ? "npx" : "",
    normalized.isolated ? "isolated" : "",
  ].filter(Boolean);
  const base = preset.profileIdBase || `acp-${preset.id}`;
  return `${base}${suffixes.length > 0 ? `-${suffixes.join("-")}` : ""}`;
}

export function buildAcpBackendPresetDisplayName(
  presetOrId: AcpBackendPreset | string,
  options: AcpBackendPresetOptions = {},
) {
  const preset =
    typeof presetOrId === "string"
      ? findAcpBackendPreset(presetOrId)
      : presetOrId;
  if (!preset) {
    throw new Error(`Unknown ACP backend preset: ${String(presetOrId)}`);
  }
  const normalized = normalizePresetOptions(preset, options);
  let displayName = preset.displayName;
  if (normalized.useNpx) {
    displayName += " (npm)";
  }
  if (normalized.isolated) {
    displayName += normalized.useNpx ? "(Isolated)" : " (Isolated)";
  }
  return displayName;
}

export function getAcpBackendIsolatedEnvironmentPath(backendId: string) {
  return joinPath(getAcpBackendIsolatedEnvironmentRoot(), backendId);
}

export function getAcpBackendIsolatedEnvironmentRoot() {
  return joinPath(getRuntimePersistencePaths().dataDir, ACP_ISOLATED_ENV_ROOT);
}

function buildAcpBackendPresetIsolationEnv(
  preset: AcpBackendPreset,
  backendId: string,
  isolated: boolean,
) {
  if (!isolated || !preset.isolation) {
    return {};
  }
  const root = getAcpBackendIsolatedEnvironmentPath(backendId);
  const env: Record<string, string> = {};
  if (preset.isolation.envKey) {
    env[preset.isolation.envKey] = root;
  }
  for (const entry of preset.isolation.env || []) {
    const key = String(entry.key || "").trim();
    if (!key) {
      continue;
    }
    env[key] = entry.pathSuffix ? joinPath(root, entry.pathSuffix) : root;
  }
  return env;
}

function buildAcpBackendPresetEnv(
  preset: AcpBackendPreset,
  backendId: string,
  isolated: boolean,
) {
  return {
    ...(preset.defaultEnv || {}),
    ...buildAcpBackendPresetIsolationEnv(preset, backendId, isolated),
  };
}

function buildAcpBackendPresetIsolationArgs(
  preset: AcpBackendPreset,
  backendId: string,
  isolated: boolean,
) {
  if (!isolated || !Array.isArray(preset.isolation?.args)) {
    return [];
  }
  const root = getAcpBackendIsolatedEnvironmentPath(backendId);
  return preset.isolation.args.flatMap((entry) => {
    const flag = String(entry.flag || "").trim();
    if (!flag) {
      return [];
    }
    const path = entry.pathSuffix ? joinPath(root, entry.pathSuffix) : root;
    return [flag, path];
  });
}

function buildAcpBackendPresetNpxArgs(
  preset: AcpBackendPreset,
  isolationArgs: string[],
) {
  const rest = [
    String(preset.npxPackage || ""),
    ...(preset.npxArgs || []),
    ...isolationArgs,
  ].filter(Boolean);
  return rest.some((entry) => entry === "-y" || entry === "--yes")
    ? rest
    : ["-y", ...rest];
}

export function createAcpBackendFromPresetOptions(
  presetOrId: AcpBackendPreset | string,
  options: AcpBackendPresetOptions = {},
): BackendInstance {
  const preset =
    typeof presetOrId === "string"
      ? findAcpBackendPreset(presetOrId)
      : presetOrId;
  if (!preset) {
    throw new Error(`Unknown ACP backend preset: ${String(presetOrId)}`);
  }
  const normalized = normalizePresetOptions(preset, options);
  const id = buildAcpBackendPresetProfileId(preset, normalized);
  const env = buildAcpBackendPresetEnv(preset, id, normalized.isolated);
  const isolationArgs = buildAcpBackendPresetIsolationArgs(
    preset,
    id,
    normalized.isolated,
  );
  const args = normalized.useNpx
    ? buildAcpBackendPresetNpxArgs(preset, isolationArgs)
    : [...preset.bareArgs, ...isolationArgs];
  return {
    id,
    displayName: buildAcpBackendPresetDisplayName(preset, normalized),
    type: ACP_BACKEND_TYPE,
    baseUrl: `local://${id}`,
    command: normalized.useNpx ? "npx" : preset.bareCommand,
    args,
    auth: {
      kind: "none",
    },
    ...(Object.keys(env).length > 0 ? { env } : {}),
    acp: {
      agentFamily: preset.agentFamily,
    },
  };
}

export function createAcpBackendFromPreset(
  presetOrId: AcpBackendPreset | string,
): BackendInstance {
  return createAcpBackendFromPresetOptions(presetOrId);
}

export async function ensureManagedAcpBackendEnvironmentDirectories(
  backends: BackendInstance[],
) {
  for (const backend of backends) {
    const preset = ACP_BACKEND_PRESETS.find(
      (entry) =>
        hasIsolationRule(entry) &&
        matchesAcpBackendPresetProfileId(entry, backend.id),
    );
    if (!preset) {
      continue;
    }
    const expectedEnv = buildAcpBackendPresetIsolationEnv(
      preset,
      backend.id,
      true,
    );
    for (const [key, path] of Object.entries(expectedEnv)) {
      if (backend.env?.[key] === path) {
        await ensureRuntimeDirectory(path);
      }
    }
    const expectedArgs = buildAcpBackendPresetIsolationArgs(
      preset,
      backend.id,
      true,
    );
    for (let index = 1; index < expectedArgs.length; index += 2) {
      const path = expectedArgs[index];
      if ((backend.args || []).includes(path)) {
        await ensureRuntimeDirectory(path);
      }
    }
  }
}

export const acpBackendPresetInternalsForTests = {
  normalizePresetOptions,
};
