// Built-in ACP Harness icon mapping and custom backend letter-badge fallback.
//
// Preset backend IDs follow the naming contract in
// src/modules/acp/chat/acpBackendPresets.ts (`acp-<presetId>` or
// `profileIdBase`, with optional `-npx` / `-isolated` / instance suffixes).
// Custom user-defined backends fall back to an uppercase leading character
// badge with a deterministic palette index styled via CSS light/dark tokens.

export type AcpHarnessIconSpec = {
  presetId: string;
  iconFile: string | null;
  monoDark: boolean;
  profileIdBases?: readonly string[];
};

export const ACP_HARNESS_ICON_SPECS: readonly AcpHarnessIconSpec[] = [
  {
    presetId: "opencode-v2",
    iconFile: "opencode.svg",
    monoDark: true,
    profileIdBases: ["acp-opencode2", "acp-opencode-v2"],
  },
  { presetId: "codex", iconFile: "codex.svg", monoDark: true },
  { presetId: "claude-code", iconFile: "claude-code.svg", monoDark: false },
  { presetId: "gemini-cli", iconFile: "gemini-cli.svg", monoDark: false },
  { presetId: "hermes", iconFile: "hermes.png", monoDark: false },
  { presetId: "qwen-code", iconFile: "qwen-code.svg", monoDark: false },
  {
    presetId: "github-copilot",
    iconFile: "github-copilot.svg",
    monoDark: true,
  },
  { presetId: "qoder-cli", iconFile: "qoder-cli.svg", monoDark: false },
  { presetId: "cursor-agent-acp", iconFile: "cursor.svg", monoDark: true },
  { presetId: "deepagents", iconFile: "deepagents.svg", monoDark: false },
  { presetId: "auggie", iconFile: "auggie.svg", monoDark: true },
  { presetId: "kilo", iconFile: "kilo.svg", monoDark: true },
  { presetId: "cline", iconFile: "cline.svg", monoDark: true },
  { presetId: "codebuddy", iconFile: "codebuddy.svg", monoDark: false },
  { presetId: "grok", iconFile: "grok.svg", monoDark: true },
  { presetId: "cursor", iconFile: "cursor.svg", monoDark: true },
  { presetId: "kimi-code", iconFile: "kimi-code.svg", monoDark: false },
  { presetId: "minimax-code", iconFile: "minimax-code.svg", monoDark: false },
  { presetId: "mistral-vibe", iconFile: "mistral-vibe.svg", monoDark: false },
  { presetId: "openhands", iconFile: "openhands.svg", monoDark: false },
  {
    presetId: "deepseek-harness",
    iconFile: "deepseek-harness.svg",
    monoDark: false,
  },
  {
    presetId: "factory-droid",
    iconFile: "factory-droid.svg",
    monoDark: false,
  },
  { presetId: "goose", iconFile: "goose.svg", monoDark: true },
  { presetId: "junie", iconFile: "junie.svg", monoDark: false },
  { presetId: "kiro-cli", iconFile: "kiro-cli.svg", monoDark: true },
  { presetId: "pi-acp", iconFile: "pi-acp.svg", monoDark: false },
  { presetId: "amp-acp", iconFile: "amp-acp.svg", monoDark: true },
  { presetId: "oh-my-pi", iconFile: "oh-my-pi.svg", monoDark: false },
  { presetId: "antigravity", iconFile: "antigravity.svg", monoDark: false },
  { presetId: "bob", iconFile: "bob.svg", monoDark: true },
  { presetId: "devin", iconFile: "devin.svg", monoDark: false },
  { presetId: "autohand", iconFile: "autohand.svg", monoDark: false },
  { presetId: "costrict", iconFile: "costrict.png", monoDark: false },
  { presetId: "prime-agent", iconFile: "prime-agent.ico", monoDark: false },
  {
    presetId: "sourcecraft-code-assistant",
    iconFile: "sourcecraft-code-assistant.svg",
    monoDark: true,
  },
  { presetId: "trae-cli", iconFile: "trae-cli.svg", monoDark: false },
  { presetId: "command-code", iconFile: null, monoDark: false },
  { presetId: "opencode", iconFile: "opencode.svg", monoDark: true },
];

export const ACP_HARNESS_LETTER_PALETTE_COUNT = 7;

export const DEFAULT_HARNESS_ICON_BASE_PATH = "../icons/harness-icons";

type PrefixCandidate = {
  prefix: string;
  spec: AcpHarnessIconSpec;
};

const PREFIX_CANDIDATES: readonly PrefixCandidate[] = ACP_HARNESS_ICON_SPECS.flatMap(
  (spec) => {
    const bases = spec.profileIdBases?.length
      ? spec.profileIdBases
      : [`acp-${spec.presetId}`];
    return bases.map((prefix) => ({
      prefix: prefix.toLowerCase(),
      spec,
    }));
  },
).sort((a, b) => b.prefix.length - a.prefix.length);

export type AcpHarnessIconDescriptor =
  | {
      kind: "asset";
      presetId: string;
      iconFile: string;
      src: string;
      monoDark: boolean;
    }
  | {
      kind: "letter";
      presetId: string | null;
      letter: string;
      paletteIndex: number;
    };

const INTERNAL_BACKEND_ID_PREFIX_RE =
  /^(?:backend-(?:acp|skillrunner|generic-http|http)-|backend-|acp-)/i;

function stripInternalBackendIdPrefix(sourceId: string): string {
  return sourceId.replace(INTERNAL_BACKEND_ID_PREFIX_RE, "").trim();
}

export function matchAcpHarnessPresetSpec(
  backendId: unknown,
): AcpHarnessIconSpec | null {
  const normalized = String(backendId ?? "")
    .trim()
    .toLowerCase()
    .replace(/^backend-/, "");
  if (!normalized) return null;
  for (const candidate of PREFIX_CANDIDATES) {
    if (
      normalized === candidate.prefix ||
      normalized.startsWith(`${candidate.prefix}-`)
    ) {
      return candidate.spec;
    }
  }
  return null;
}

export function extractHarnessBadgeLetter(sourceId: unknown): string {
  const clean = String(sourceId ?? "").trim();
  const match = clean.match(/[A-Za-z0-9\u4e00-\u9fff]/);
  return match ? match[0].toUpperCase() : "?";
}

export function harnessPaletteIndexForId(sourceId: unknown): number {
  const text = String(sourceId ?? "").trim() || "x";
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash % ACP_HARNESS_LETTER_PALETTE_COUNT;
}

export function resolveAcpHarnessIcon(
  backendId: unknown,
  options?: { basePath?: string; label?: string },
): AcpHarnessIconDescriptor {
  const id = String(backendId ?? "").trim();
  const matched = matchAcpHarnessPresetSpec(id);
  if (matched && matched.iconFile) {
    const basePath = (
      options?.basePath ?? DEFAULT_HARNESS_ICON_BASE_PATH
    ).replace(/\/+$/, "");
    return {
      kind: "asset",
      presetId: matched.presetId,
      iconFile: matched.iconFile,
      src: `${basePath}/${matched.iconFile}`,
      monoDark: matched.monoDark,
    };
  }
  const cleanLabel = String(options?.label ?? "").trim();
  const usableLabel = cleanLabel && cleanLabel !== "-" ? cleanLabel : "";
  const strippedId = stripInternalBackendIdPrefix(id);
  const letterSource = matched
    ? matched.presetId
    : usableLabel || strippedId || id;
  return {
    kind: "letter",
    presetId: matched ? matched.presetId : null,
    letter: extractHarnessBadgeLetter(letterSource),
    paletteIndex: harnessPaletteIndexForId(id || letterSource),
  };
}
