// Built-in Agent provider icon mapping and custom provider letter-badge fallback.
//
// ChatGPT subscriptions use the official OpenAI brand icon; built-in API key
// providers use their bundled official SVG icon from
// addon/content/icons/provider-icons/; custom endpoints and unknown providers
// fall back to a deterministic leading-character badge matching the shared
// harness letter palette.

export type PiProviderIconSpec = {
  brandId: string;
  iconFile: string;
  monoDark: boolean;
  providers: readonly string[];
};

export const PI_PROVIDER_ICON_SPECS: readonly PiProviderIconSpec[] = [
  {
    brandId: "openai",
    iconFile: "openai.svg",
    monoDark: true,
    providers: ["openai", "openai-codex"],
  },
  {
    brandId: "anthropic",
    iconFile: "anthropic.svg",
    monoDark: true,
    providers: ["anthropic"],
  },
  {
    brandId: "google",
    iconFile: "google.svg",
    monoDark: false,
    providers: ["google", "google-vertex"],
  },
  {
    brandId: "deepseek",
    iconFile: "deepseek.svg",
    monoDark: false,
    providers: ["deepseek"],
  },
  {
    brandId: "xai",
    iconFile: "xai.svg",
    monoDark: true,
    providers: ["xai"],
  },
  {
    brandId: "minimax",
    iconFile: "minimax.svg",
    monoDark: false,
    providers: ["minimax", "minimax-cn"],
  },
  {
    brandId: "moonshot",
    iconFile: "moonshot.svg",
    monoDark: true,
    providers: ["moonshotai", "moonshotai-cn"],
  },
  {
    brandId: "kimi",
    iconFile: "kimi.svg",
    monoDark: false,
    providers: ["kimi-coding"],
  },
  {
    brandId: "qwen",
    iconFile: "qwen.svg",
    monoDark: false,
    providers: [
      "qwen-token-plan",
      "qwen-token-plan-cn",
      "qwen-token-plan-individual",
    ],
  },
  {
    brandId: "zai",
    iconFile: "zai.svg",
    monoDark: true,
    providers: ["zai", "zai-coding-cn"],
  },
  {
    brandId: "xiaomi",
    iconFile: "xiaomi.svg",
    monoDark: true,
    providers: [
      "xiaomi",
      "xiaomi-token-plan-ams",
      "xiaomi-token-plan-cn",
      "xiaomi-token-plan-sgp",
    ],
  },
  {
    brandId: "ant-ling",
    iconFile: "ant-ling.svg",
    monoDark: false,
    providers: ["ant-ling"],
  },
  {
    brandId: "meta",
    iconFile: "meta.svg",
    monoDark: false,
    providers: ["meta"],
  },
  {
    brandId: "mistral",
    iconFile: "mistral.svg",
    monoDark: false,
    providers: ["mistral"],
  },
  {
    brandId: "openrouter",
    iconFile: "openrouter.svg",
    monoDark: true,
    providers: ["openrouter"],
  },
  {
    brandId: "groq",
    iconFile: "groq.svg",
    monoDark: true,
    providers: ["groq"],
  },
  {
    brandId: "fireworks",
    iconFile: "fireworks.svg",
    monoDark: false,
    providers: ["fireworks"],
  },
  {
    brandId: "together",
    iconFile: "together.svg",
    monoDark: false,
    providers: ["together"],
  },
  {
    brandId: "cerebras",
    iconFile: "cerebras.svg",
    monoDark: false,
    providers: ["cerebras"],
  },
  {
    brandId: "baseten",
    iconFile: "baseten.svg",
    monoDark: true,
    providers: ["baseten"],
  },
  {
    brandId: "huggingface",
    iconFile: "huggingface.svg",
    monoDark: false,
    providers: ["huggingface"],
  },
  {
    brandId: "nvidia",
    iconFile: "nvidia.svg",
    monoDark: false,
    providers: ["nvidia"],
  },
  {
    brandId: "azure",
    iconFile: "azure.svg",
    monoDark: false,
    providers: ["azure"],
  },
  {
    brandId: "bedrock",
    iconFile: "bedrock.svg",
    monoDark: false,
    providers: ["amazon-bedrock"],
  },
  {
    brandId: "cloudflare",
    iconFile: "cloudflare.svg",
    monoDark: false,
    providers: ["cloudflare-ai-gateway", "cloudflare-workers-ai"],
  },
  {
    brandId: "vercel",
    iconFile: "vercel.svg",
    monoDark: true,
    providers: ["vercel-ai-gateway"],
  },
  {
    brandId: "github-copilot",
    iconFile: "github-copilot.svg",
    monoDark: true,
    providers: ["github-copilot"],
  },
  {
    brandId: "opencode",
    iconFile: "opencode.svg",
    monoDark: true,
    providers: ["opencode", "opencode-go"],
  },
];

export const PI_PROVIDER_LETTER_PALETTE_COUNT = 7;

export const DEFAULT_PI_PROVIDER_ICON_BASE_PATH = "../icons/provider-icons";

const SPEC_BY_PROVIDER = new Map<string, PiProviderIconSpec>();
for (const spec of PI_PROVIDER_ICON_SPECS) {
  for (const provider of spec.providers) {
    SPEC_BY_PROVIDER.set(provider.toLowerCase(), spec);
  }
}

const OPENAI_SPEC = SPEC_BY_PROVIDER.get("openai")!;

export type PiProviderIconDescriptor =
  | {
      kind: "asset";
      brandId: string;
      iconFile: string;
      src: string;
      monoDark: boolean;
    }
  | {
      kind: "letter";
      letter: string;
      paletteIndex: number;
    };

export function extractProviderBadgeLetter(source: unknown): string {
  const clean = String(source ?? "").trim();
  const match = clean.match(/[A-Za-z0-9\u4e00-\u9fff]/);
  return match ? match[0].toUpperCase() : "?";
}

export function providerPaletteIndexForKey(source: unknown): number {
  const text = String(source ?? "").trim() || "x";
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash % PI_PROVIDER_LETTER_PALETTE_COUNT;
}

export function resolvePiProviderIcon(input: {
  kind: string;
  provider?: string;
  label?: string;
  basePath?: string;
}): PiProviderIconDescriptor {
  const basePath = (
    input.basePath ?? DEFAULT_PI_PROVIDER_ICON_BASE_PATH
  ).replace(/\/+$/, "");

  if (input.kind === "chatgpt") {
    return {
      kind: "asset",
      brandId: OPENAI_SPEC.brandId,
      iconFile: OPENAI_SPEC.iconFile,
      src: `${basePath}/${OPENAI_SPEC.iconFile}`,
      monoDark: OPENAI_SPEC.monoDark,
    };
  }

  if (input.kind !== "custom") {
    const providerKey = String(input.provider ?? "")
      .trim()
      .toLowerCase();
    const matched = SPEC_BY_PROVIDER.get(providerKey);
    if (matched) {
      return {
        kind: "asset",
        brandId: matched.brandId,
        iconFile: matched.iconFile,
        src: `${basePath}/${matched.iconFile}`,
        monoDark: matched.monoDark,
      };
    }
  }

  const label = String(input.label ?? "").trim();
  const provider = String(input.provider ?? "").trim();
  const source = label || provider || "C";
  return {
    kind: "letter",
    letter: extractProviderBadgeLetter(source),
    paletteIndex: providerPaletteIndexForKey(label || provider),
  };
}
